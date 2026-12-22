"use client";

import { useEffect, useRef, useState } from "react";
import { RotateCcw, Play, Pause, ZoomIn, ZoomOut, Move3d } from "lucide-react";

interface Studio3DCanvasProps {
  width: number;
  height: number;
  renderedRgba: Uint8ClampedArray;
}

const VERTEX_SHADER_SRC = `
  attribute vec3 aPosition;
  attribute vec3 aNormal;
  attribute vec2 aTexCoord;

  uniform mat4 uMvpMatrix;
  uniform mat3 uNormalMatrix;

  varying vec2 vTexCoord;
  varying vec3 vNormal;

  void main() {
    vTexCoord = aTexCoord;
    vNormal = normalize(uNormalMatrix * aNormal);
    gl_Position = uMvpMatrix * vec4(aPosition, 1.0);
  }
`;

const FRAGMENT_SHADER_SRC = `
  precision mediump float;

  uniform sampler2D uTexture;
  uniform vec3 uLightDir;

  varying vec2 vTexCoord;
  varying vec3 vNormal;

  void main() {
    vec4 tex = texture2D(uTexture, vTexCoord);
    if (tex.a < 0.06) discard;

    vec3 n = normalize(gl_FrontFacing ? vNormal : -vNormal);
    float diff = max(dot(n, normalize(uLightDir)), 0.0);
    float rim = pow(1.0 - max(n.z, 0.0), 2.2) * 0.16;

    // Gentle front/back lighting so full 360 spin stays clear and studio-bright
    float shade = gl_FrontFacing
      ? (0.78 + 0.28 * diff + rim)
      : (0.64 + 0.24 * diff + rim * 0.6);

    gl_FragColor = vec4(clamp(tex.rgb * shade, 0.0, 1.0), tex.a);
  }
`;

function compileShader(
  gl: WebGLRenderingContext,
  type: number,
  source: string
): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

function buildSculptedGarmentMesh(
  cols: number,
  rows: number,
  aspect: number
): {
  positions: Float32Array;
  normals: Float32Array;
  texCoords: Float32Array;
  indices: Uint16Array;
} {
  const halfH = aspect >= 1 ? 1 / aspect : 1;
  const halfW = aspect >= 1 ? 1 : aspect;

  const heightAt = (u: number, v: number): number => {
    const chest = Math.cos(u * Math.PI * 0.5);
    const torso = 0.68 + 0.32 * Math.cos(v * Math.PI * 0.46);
    const depth = 0.22 * Math.max(0, chest) * torso;
    return depth;
  };

  const vertCount = (cols + 1) * (rows + 1);
  const positions = new Float32Array(vertCount * 3);
  const normals = new Float32Array(vertCount * 3);
  const texCoords = new Float32Array(vertCount * 2);

  let ptr = 0;
  let uvPtr = 0;
  const eps = 0.02;

  for (let r = 0; r <= rows; r++) {
    const t = r / rows;
    const v = 1 - t * 2; // top (+1) to bottom (-1)
    for (let c = 0; c <= cols; c++) {
      const s = c / cols;
      const u = s * 2 - 1; // left (-1) to right (+1)

      const x = u * halfW;
      const y = v * halfH;
      const z = heightAt(u, v);

      // Finite-difference surface normal for smooth studio shading
      const dzdu = (heightAt(u + eps, v) - heightAt(u - eps, v)) / (2 * eps * halfW);
      const dzdv = (heightAt(u, v + eps) - heightAt(u, v - eps)) / (2 * eps * halfH);
      const nx = -dzdu;
      const ny = -dzdv;
      const nz = 1;
      const len = Math.hypot(nx, ny, nz) || 1;

      positions[ptr] = x;
      positions[ptr + 1] = y;
      positions[ptr + 2] = z;
      normals[ptr] = nx / len;
      normals[ptr + 1] = ny / len;
      normals[ptr + 2] = nz / len;
      ptr += 3;

      texCoords[uvPtr] = s;
      texCoords[uvPtr + 1] = t; // canvas row 0 is top
      uvPtr += 2;
    }
  }

  const indices = new Uint16Array(cols * rows * 6);
  let iPtr = 0;
  const stride = cols + 1;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const a = r * stride + c;
      const b = a + 1;
      const d = (r + 1) * stride + c;
      const e = d + 1;
      indices[iPtr++] = a;
      indices[iPtr++] = d;
      indices[iPtr++] = b;
      indices[iPtr++] = b;
      indices[iPtr++] = d;
      indices[iPtr++] = e;
    }
  }

  return { positions, normals, texCoords, indices };
}

function buildMvpAndNormalMatrix(
  yawDeg: number,
  pitchDeg: number,
  zoom: number,
  viewportAspect: number
): { mvp: Float32Array; normalMat: Float32Array } {
  const ry = (yawDeg * Math.PI) / 180;
  const rx = (pitchDeg * Math.PI) / 180;
  const cy = Math.cos(ry);
  const sy = Math.sin(ry);
  const cx = Math.cos(rx);
  const sx = Math.sin(rx);

  // Model rotation: Rx * Ry
  const r00 = cy;
  const r01 = 0;
  const r02 = sy;
  const r10 = sx * sy;
  const r11 = cx;
  const r12 = -sx * cy;
  const r20 = -cx * sy;
  const r21 = sx;
  const r22 = cx * cy;

  // Perspective projection (column-major)
  const fov = (38 * Math.PI) / 180;
  const f = 1 / Math.tan(fov / 2);
  const near = 0.2;
  const far = 30;
  const nf = 1 / (near - far);
  const p00 = f / Math.max(0.2, viewportAspect);
  const p11 = f;
  const p22 = (far + near) * nf;
  const p32 = 2 * far * near * nf;

  const tz = -3.45 / Math.max(0.5, zoom);

  // Multiply P * T(0,0,tz) * R (column-major output)
  const mvp = new Float32Array(16);
  mvp[0] = p00 * r00;
  mvp[1] = p11 * r10;
  mvp[2] = p22 * r20;
  mvp[3] = -r20;

  mvp[4] = p00 * r01;
  mvp[5] = p11 * r11;
  mvp[6] = p22 * r21;
  mvp[7] = -r21;

  mvp[8] = p00 * r02;
  mvp[9] = p11 * r12;
  mvp[10] = p22 * r22;
  mvp[11] = -r22;

  mvp[12] = 0;
  mvp[13] = 0;
  mvp[14] = p22 * tz + p32;
  mvp[15] = -tz;

  const normalMat = new Float32Array([
    r00, r10, r20,
    r01, r11, r21,
    r02, r12, r22,
  ]);

  return { mvp, normalMat };
}

export function Studio3DCanvas({ width, height, renderedRgba }: Studio3DCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const glCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const cssCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const [yaw, setYaw] = useState(0);
  const [pitch, setPitch] = useState(0);
  const [zoom, setZoom] = useState(1.1);
  const [autoSpin, setAutoSpin] = useState(false);
  const [webglOk, setWebglOk] = useState(true);

  const dragRef = useRef<{ active: boolean; startX: number; startY: number; startYaw: number; startPitch: number }>({
    active: false,
    startX: 0,
    startY: 0,
    startYaw: 0,
    startPitch: 0,
  });

  const glStateRef = useRef<{
    gl: WebGLRenderingContext;
    program: WebGLProgram;
    texture: WebGLTexture;
    indexCount: number;
    uMvp: WebGLUniformLocation | null;
    uNormal: WebGLUniformLocation | null;
    uLight: WebGLUniformLocation | null;
  } | null>(null);

  // Non-passive mouse-wheel zoom inside 3D viewport
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
      setZoom((prev) => Math.max(0.6, Math.min(4.0, Math.round(prev * factor * 100) / 100)));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  // Optional 360° turntable auto-rotation
  useEffect(() => {
    if (!autoSpin) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(64, now - last);
      last = now;
      setYaw((y) => (y + dt * 0.04) % 360);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [autoSpin]);

  // Initialize WebGL sculpted mesh
  useEffect(() => {
    const canvas = glCanvasRef.current;
    if (!canvas || width <= 0 || height <= 0) return;

    const gl = canvas.getContext("webgl", { alpha: true, antialias: true, premultipliedAlpha: false });
    if (!gl) {
      setWebglOk(false);
      return;
    }

    const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER_SRC);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SRC);
    if (!vs || !fs) {
      setWebglOk(false);
      return;
    }

    const program = gl.createProgram();
    if (!program) {
      setWebglOk(false);
      return;
    }
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      setWebglOk(false);
      return;
    }

    gl.useProgram(program);
    const mesh = buildSculptedGarmentMesh(36, 44, width / Math.max(1, height));

    const bindAttr = (name: string, data: Float32Array, size: number) => {
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      const loc = gl.getAttribLocation(program, name);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
      return buf;
    };

    const posBuf = bindAttr("aPosition", mesh.positions, 3);
    const normBuf = bindAttr("aNormal", mesh.normals, 3);
    const uvBuf = bindAttr("aTexCoord", mesh.texCoords, 2);

    const idxBuf = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);

    const texture = gl.createTexture();
    if (!texture) {
      setWebglOk(false);
      return;
    }
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.clearColor(0, 0, 0, 0);

    glStateRef.current = {
      gl,
      program,
      texture,
      indexCount: mesh.indices.length,
      uMvp: gl.getUniformLocation(program, "uMvpMatrix"),
      uNormal: gl.getUniformLocation(program, "uNormalMatrix"),
      uLight: gl.getUniformLocation(program, "uLightDir"),
    };
    setWebglOk(true);

    return () => {
      gl.deleteTexture(texture);
      gl.deleteBuffer(posBuf);
      gl.deleteBuffer(normBuf);
      gl.deleteBuffer(uvBuf);
      gl.deleteBuffer(idxBuf);
      gl.deleteProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      glStateRef.current = null;
    };
  }, [width, height]);

  // Upload live RGBA texture whenever colorways change
  useEffect(() => {
    if (renderedRgba.length !== width * height * 4) return;
    if (webglOk && glStateRef.current) {
      const { gl, texture } = glStateRef.current;
      const copy = new Uint8Array(renderedRgba.length);
      copy.set(renderedRgba);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, copy);
    } else if (cssCanvasRef.current) {
      const cv = cssCanvasRef.current;
      cv.width = width;
      cv.height = height;
      const ctx = cv.getContext("2d");
      if (ctx) {
        const copy = new Uint8ClampedArray(renderedRgba.length);
        copy.set(renderedRgba);
        ctx.putImageData(new ImageData(copy, width, height), 0, 0);
      }
    }
  }, [renderedRgba, width, height, webglOk]);

  // Draw 3D frame on angle / zoom / texture updates
  useEffect(() => {
    const state = glStateRef.current;
    const canvas = glCanvasRef.current;
    if (!webglOk || !state || !canvas) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const rect = canvas.getBoundingClientRect();
    const dw = Math.max(1, Math.round(rect.width * dpr));
    const dh = Math.max(1, Math.round(rect.height * dpr));
    if (canvas.width !== dw || canvas.height !== dh) {
      canvas.width = dw;
      canvas.height = dh;
    }

    const { gl, program, indexCount, uMvp, uNormal, uLight } = state;
    gl.viewport(0, 0, dw, dh);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(program);

    const { mvp, normalMat } = buildMvpAndNormalMatrix(yaw, pitch, zoom, dw / dh);
    gl.uniformMatrix4fv(uMvp, false, mvp);
    gl.uniformMatrix3fv(uNormal, false, normalMat);
    gl.uniform3f(uLight, 0.45, 0.55, 0.9);
    gl.drawElements(gl.TRIANGLES, indexCount, gl.UNSIGNED_SHORT, 0);
  }, [yaw, pitch, zoom, renderedRgba, webglOk]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    setAutoSpin(false);
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      startYaw: yaw,
      startPitch: pitch,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    setYaw((dragRef.current.startYaw + dx * 0.55 + 360) % 360);
    setPitch(Math.max(-55, Math.min(55, dragRef.current.startPitch + dy * 0.4)));
  };

  const handlePointerUp = () => {
    dragRef.current.active = false;
  };

  const displayYaw = Math.round(((yaw + 180) % 360) - 180);

  return (
    <div
      ref={containerRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      style={{
        touchAction: "none",
        backgroundImage:
          "radial-gradient(circle at 50% 42%, #f8fafc 0%, #e2e8f0 70%, #cbd5e1 100%)",
      }}
      className="relative w-full h-[460px] sm:h-[520px] select-none cursor-grab active:cursor-grabbing overflow-hidden flex items-center justify-center"
    >
      {webglOk ? (
        <canvas ref={glCanvasRef} className="w-full h-full block" />
      ) : (
        <div
          style={{
            perspective: "1000px",
          }}
          className="w-full h-full flex items-center justify-center"
        >
          <canvas
            ref={cssCanvasRef}
            style={{
              transform: `rotateX(${-pitch}deg) rotateY(${yaw}deg) scale(${zoom})`,
              transformStyle: "preserve-3d",
              filter: "drop-shadow(0 16px 26px rgba(15,23,42,0.22))",
            }}
            className="max-h-[82%] max-w-[82%] w-auto h-auto rounded-lg"
          />
        </div>
      )}

      {/* Floating 3D hint pill */}
      <div className="pointer-events-none absolute top-3 left-3 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-900/75 text-white text-[11px] font-bold backdrop-blur-xs">
        <Move3d className="w-3.5 h-3.5 text-cyan-300" />
        <span>Kéo để xoay 3D · Lăn chuột để zoom</span>
        <span className="font-mono text-cyan-200 ml-1">
          Y:{displayYaw}° · X:{Math.round(pitch)}°
        </span>
      </div>

      {/* Floating 3D toolbar */}
      <div
        onPointerDown={(e) => e.stopPropagation()}
        className="absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-1.5 px-2 py-1.5 rounded-2xl bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-700 shadow-lg text-[11px]"
      >
        <button
          type="button"
          onClick={() => setAutoSpin((s) => !s)}
          className={`px-2.5 py-1 rounded-xl font-bold inline-flex items-center gap-1 cursor-pointer transition ${
            autoSpin
              ? "bg-indigo-600 text-white"
              : "bg-slate-100 hover:bg-indigo-50 text-slate-700"
          }`}
        >
          {autoSpin ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
          <span>{autoSpin ? "Dừng xoay" : "Tự xoay 360°"}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setAutoSpin(false);
            setYaw(0);
            setPitch(0);
            setZoom(1.1);
          }}
          className="px-2.5 py-1 rounded-xl font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 inline-flex items-center gap-1 cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Đặt lại góc</span>
        </button>

        <div className="inline-flex items-center gap-0.5 pl-1 border-l border-slate-200">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.6, Math.round((z - 0.2) * 100) / 100))}
            className="p-1 rounded-lg hover:bg-slate-100 cursor-pointer"
            aria-label="Thu nhỏ 3D"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <span className="font-mono font-bold w-10 text-center">{Math.round(zoom * 100)}%</span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(4.0, Math.round((z + 0.2) * 100) / 100))}
            className="p-1 rounded-lg hover:bg-slate-100 cursor-pointer"
            aria-label="Phóng to 3D"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
