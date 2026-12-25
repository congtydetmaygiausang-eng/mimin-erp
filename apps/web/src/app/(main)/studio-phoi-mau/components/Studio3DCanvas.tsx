"use client";

import { useEffect, useRef, useState } from "react";
import {
  RotateCcw,
  Play,
  Pause,
  ZoomIn,
  ZoomOut,
  Move3d,
  Upload,
  X,
  Sun,
  Moon,
  Eye,
} from "lucide-react";

type LightingPreset = "studio" | "showroom" | "inspect";

interface Studio3DCanvasProps {
  width: number;
  height: number;
  renderedRgba: Uint8ClampedArray;
  backWidth?: number;
  backHeight?: number;
  backRenderedRgba?: Uint8ClampedArray;
  hasCustomBackPhoto?: boolean;
  onUploadBackPhoto?: (file: File) => void;
  onClearCustomBackPhoto?: () => void;
}

const GARMENT_VERTEX_SHADER = `
  attribute vec3 aPosition;
  attribute vec3 aNormal;
  attribute vec2 aTexCoord;
  attribute float aSide;

  uniform mat4 uMvpMatrix;
  uniform mat3 uNormalMatrix;

  varying vec2 vTexCoord;
  varying vec3 vNormal;
  varying float vSide;

  void main() {
    vTexCoord = aTexCoord;
    vNormal = normalize(uNormalMatrix * aNormal);
    vSide = aSide;
    gl_Position = uMvpMatrix * vec4(aPosition, 1.0);
  }
`;

const GARMENT_FRAGMENT_SHADER = `
  precision mediump float;

  uniform sampler2D uFrontTex;
  uniform sampler2D uBackTex;
  uniform vec3 uKeyLight;
  uniform vec3 uFillLight;
  uniform float uAmbient;
  uniform float uDiffuseGain;
  uniform float uRimGain;

  varying vec2 vTexCoord;
  varying vec3 vNormal;
  varying float vSide;

  void main() {
    vec2 frontUv = vTexCoord;
    vec2 backUv = vec2(1.0 - vTexCoord.x, vTexCoord.y);
    vec4 tex = vSide < 0.5
      ? texture2D(uFrontTex, frontUv)
      : texture2D(uBackTex, backUv);
    if (tex.a < 0.05) discard;

    vec3 n = normalize(vNormal);
    float keyDiff = max(dot(n, normalize(uKeyLight)), 0.0);
    float fillDiff = max(dot(n, normalize(uFillLight)), 0.0);
    float fresnel = pow(1.0 - clamp(abs(n.z), 0.0, 1.0), 2.1);

    float shade = uAmbient + uDiffuseGain * (0.72 * keyDiff + 0.28 * fillDiff) + uRimGain * fresnel;
    vec3 lit = clamp(tex.rgb * shade, 0.0, 1.0);
    gl_FragColor = vec4(lit, 1.0);
  }
`;

const STAGE_VERTEX_SHADER = `
  attribute vec3 aPosition;
  attribute vec2 aUv;

  uniform mat4 uMvpMatrix;

  varying vec2 vUv;

  void main() {
    vUv = aUv;
    gl_Position = uMvpMatrix * vec4(aPosition, 1.0);
  }
`;

const STAGE_FRAGMENT_SHADER = `
  precision mediump float;

  uniform float uDarkTheme;
  varying vec2 vUv;

  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float dist = length(p);
    if (dist > 1.0) discard;

    // Turntable rings + architectural CLO 3D floor grid
    vec2 gridUv = abs(fract(vUv * 18.0 - 0.5) - 0.5) / 0.05;
    float gridLine = 1.0 - min(min(gridUv.x, gridUv.y), 1.0);

    float outerRing = smoothstep(0.95, 0.92, dist) * smoothstep(0.87, 0.90, dist);
    float innerRing = smoothstep(0.56, 0.54, dist) * smoothstep(0.51, 0.53, dist);
    float contactShadow = exp(-dist * dist * 5.5) * 0.28;
    float fade = 1.0 - smoothstep(0.65, 1.0, dist);

    vec3 baseCol = uDarkTheme > 0.5
      ? vec3(0.11, 0.14, 0.20)
      : vec3(0.86, 0.89, 0.93);
    vec3 lineCol = uDarkTheme > 0.5
      ? vec3(0.32, 0.44, 0.62)
      : vec3(0.55, 0.63, 0.72);
    vec3 ringCol = vec3(0.08, 0.72, 0.65);

    vec3 col = mix(baseCol, lineCol, gridLine * 0.45);
    col = mix(col, ringCol, clamp(outerRing * 0.7 + innerRing * 0.4, 0.0, 1.0));
    col *= (1.0 - contactShadow);

    float alpha = clamp((0.68 * fade) + outerRing * 0.45, 0.0, 0.9);
    gl_FragColor = vec4(col, alpha);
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

function linkProgram(
  gl: WebGLRenderingContext,
  vsSource: string,
  fsSource: string
): WebGLProgram | null {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSource);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSource);
  if (!vs || !fs) return null;
  const program = gl.createProgram();
  if (!program) return null;
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return null;
  }
  return program;
}

/**
 * Dilates garment foreground RGB & solid alpha 4px outward onto transparent border texels
 * so bilinear WebGL texture sampling at perimeter z=0 seam vertices NEVER picks up dark/empty alpha.
 */
function prepareSeamSafeTextureRgba(
  rgba: Uint8ClampedArray,
  w: number,
  h: number
): Uint8Array {
  const out = new Uint8Array(rgba.length);
  out.set(rgba);
  if (w <= 2 || h <= 2 || rgba.length !== w * h * 4) return out;

  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
    [1, 1],
    [-1, 1],
    [1, -1],
    [-1, -1],
  ];

  let curAlpha = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    curAlpha[i] = out[i * 4 + 3];
    if (curAlpha[i] >= 120) {
      out[i * 4 + 3] = 255;
    }
  }

  for (let pass = 0; pass < 4; pass++) {
    const nextAlpha = new Uint8Array(curAlpha);
    const snap = new Uint8Array(out);
    for (let y = 1; y < h - 1; y++) {
      const rowOff = y * w;
      for (let x = 1; x < w - 1; x++) {
        const idx = rowOff + x;
        if (curAlpha[idx] >= 120) continue;
        let sr = 0;
        let sg = 0;
        let sb = 0;
        let n = 0;
        for (const [dx, dy] of dirs) {
          const nIdx = (y + dy) * w + (x + dx);
          if (curAlpha[nIdx] >= 120) {
            const no = nIdx * 4;
            sr += snap[no];
            sg += snap[no + 1];
            sb += snap[no + 2];
            n++;
          }
        }
        if (n > 0) {
          const o = idx * 4;
          out[o] = Math.round(sr / n);
          out[o + 1] = Math.round(sg / n);
          out[o + 2] = Math.round(sb / n);
          out[o + 3] = 255;
          nextAlpha[idx] = 255;
        }
      }
    }
    curAlpha = nextAlpha;
  }

  return out;
}

/**
 * Builds a 100% watertight, contour-snapped 2-manifold volumetric CLO 3D mesh from the real silhouette:
 * - No fragment-shader perimeter holes or side-seam sawtooth gaps at Y=90°
 * - Every boundary vertex sits smoothly on the smoothed outer garment contour at z = 0 shared by Front & Back
 * - Smooth C1 volume dome (no sharp cliff edge) + rounded perimeter edge normals
 */
function buildWatertightGarmentMesh(
  rgba: Uint8ClampedArray,
  srcW: number,
  srcH: number,
  cols: number,
  rows: number,
  aspect: number
): {
  positions: Float32Array;
  normals: Float32Array;
  texCoords: Float32Array;
  sides: Float32Array;
  indices: Uint16Array;
} {
  const halfH = aspect >= 1 ? 1 / aspect : 1;
  const halfW = aspect >= 1 ? 1 : aspect;
  const gw = cols + 1;
  const gh = rows + 1;
  const shellVerts = gw * gh;

  const inFg = new Uint8Array(shellVerts);
  const alphaGrid = new Float32Array(shellVerts);
  const hasRgba = srcW > 0 && srcH > 0 && rgba.length === srcW * srcH * 4;

  // 1. Sample 3x3 averaged alpha per vertex so diagonal edges never alias into single-pixel teeth
  for (let r = 0; r <= rows; r++) {
    const sy = Math.min(srcH - 1, Math.round((r / rows) * (srcH - 1)));
    for (let c = 0; c <= cols; c++) {
      const gi = r * gw + c;
      if (!hasRgba) {
        inFg[gi] = r > 1 && r < rows - 1 && c > 1 && c < cols - 1 ? 1 : 0;
        alphaGrid[gi] = inFg[gi] ? 1 : 0;
        continue;
      }
      if (r === 0 || r === rows || c === 0 || c === cols) {
        inFg[gi] = 0;
        alphaGrid[gi] = 0;
        continue;
      }
      const sx = Math.min(srcW - 1, Math.round((c / cols) * (srcW - 1)));
      let sumA = 0;
      let cnt = 0;
      for (let ky = -1; ky <= 1; ky++) {
        const py = Math.max(0, Math.min(srcH - 1, sy + ky));
        for (let kx = -1; kx <= 1; kx++) {
          const px = Math.max(0, Math.min(srcW - 1, sx + kx));
          sumA += rgba[(py * srcW + px) * 4 + 3];
          cnt++;
        }
      }
      const avgA = sumA / (cnt * 255);
      alphaGrid[gi] = avgA;
      inFg[gi] = avgA >= 0.34 ? 1 : 0;
    }
  }

  // Clean isolated single spikes / bridge diagonal crossings so triangles are 100% manifold
  for (let r = 1; r < rows; r++) {
    for (let c = 1; c < cols; c++) {
      const gi = r * gw + c;
      if (!inFg[gi]) continue;
      const nCount =
        inFg[gi - 1] + inFg[gi + 1] + inFg[gi - gw] + inFg[gi + gw];
      if (nCount <= 1) inFg[gi] = 0;
    }
  }

  // 2. Identify boundary chain vertices (inFg === 1 touching any non-fg 8-neighbor)
  const isBoundary = new Uint8Array(shellVerts);
  for (let r = 1; r < rows; r++) {
    for (let c = 1; c < cols; c++) {
      const gi = r * gw + c;
      if (!inFg[gi]) continue;
      let touchesOut = false;
      for (let ky = -1; ky <= 1 && !touchesOut; ky++) {
        for (let kx = -1; kx <= 1; kx++) {
          if (kx === 0 && ky === 0) continue;
          if (!inFg[(r + ky) * gw + (c + kx)]) {
            touchesOut = true;
            break;
          }
        }
      }
      if (touchesOut) isBoundary[gi] = 1;
    }
  }

  // 3. Smooth boundary (x, y) positions tangentially twice to erase pixel-grid staircase along sleeve/side curves
  const vx = new Float32Array(shellVerts);
  const vy = new Float32Array(shellVerts);
  for (let r = 0; r <= rows; r++) {
    const v = 1 - (r / rows) * 2;
    for (let c = 0; c <= cols; c++) {
      const u = (c / cols) * 2 - 1;
      const gi = r * gw + c;
      vx[gi] = u * halfW;
      vy[gi] = v * halfH;
    }
  }

  for (let pass = 0; pass < 3; pass++) {
    const nextX = new Float32Array(vx);
    const nextY = new Float32Array(vy);
    for (let r = 1; r < rows; r++) {
      for (let c = 1; c < cols; c++) {
        const gi = r * gw + c;
        if (!isBoundary[gi]) continue;
        let sx = vx[gi] * 2;
        let sy = vy[gi] * 2;
        let wSum = 2;
        for (let ky = -1; ky <= 1; ky++) {
          for (let kx = -1; kx <= 1; kx++) {
            if (kx === 0 && ky === 0) continue;
            const nIdx = (r + ky) * gw + (c + kx);
            if (isBoundary[nIdx]) {
              sx += vx[nIdx];
              sy += vy[nIdx];
              wSum += 1;
            }
          }
        }
        nextX[gi] = sx / wSum;
        nextY[gi] = sy / wSum;
      }
    }
    vx.set(nextX);
    vy.set(nextY);
  }

  // 4. Compute smooth C1 volumetric depth field pinned to z = 0 on ALL boundary vertices
  const dist = new Float32Array(shellVerts);
  const INF = 1e6;
  for (let i = 0; i < shellVerts; i++) {
    dist[i] = inFg[i] && !isBoundary[i] ? INF : 0;
  }

  const D1 = 1.0;
  const D2 = 1.414;
  for (let r = 1; r < rows; r++) {
    for (let c = 1; c < cols; c++) {
      const i = r * gw + c;
      if (!inFg[i] || isBoundary[i]) continue;
      let d = dist[i];
      d = Math.min(d, dist[i - 1] + D1);
      d = Math.min(d, dist[i - gw] + D1);
      d = Math.min(d, dist[i - gw - 1] + D2);
      d = Math.min(d, dist[i - gw + 1] + D2);
      dist[i] = d;
    }
  }
  for (let r = rows - 1; r >= 1; r--) {
    for (let c = cols - 1; c >= 1; c--) {
      const i = r * gw + c;
      if (!inFg[i] || isBoundary[i]) continue;
      let d = dist[i];
      d = Math.min(d, dist[i + 1] + D1);
      d = Math.min(d, dist[i + gw] + D1);
      d = Math.min(d, dist[i + gw + 1] + D2);
      d = Math.min(d, dist[i + gw - 1] + D2);
      dist[i] = d;
    }
  }

  let maxD = 1;
  for (let i = 0; i < shellVerts; i++) {
    if (dist[i] > maxD && dist[i] < INF) maxD = dist[i];
  }

  let depthField = new Float32Array(shellVerts);
  for (let r = 0; r <= rows; r++) {
    const vNorm = 1 - Math.abs((r / rows) * 2 - 1) * 0.24;
    for (let c = 0; c <= cols; c++) {
      const i = r * gw + c;
      if (!inFg[i] || isBoundary[i]) {
        depthField[i] = 0;
        continue;
      }
      const norm = Math.min(1, dist[i] / Math.max(8, maxD * 0.92));
      // Smooth Hermite/quadratic ease instead of vertical sqrt cliff so 90° side profile stays silky smooth
      const dome = norm * (1.75 - 0.75 * norm);
      depthField[i] = 0.165 * dome * vNorm;
    }
  }

  for (let pass = 0; pass < 4; pass++) {
    const next = new Float32Array(depthField);
    for (let r = 1; r < rows; r++) {
      for (let c = 1; c < cols; c++) {
        const i = r * gw + c;
        if (!inFg[i] || isBoundary[i]) {
          next[i] = 0;
          continue;
        }
        next[i] =
          (depthField[i] * 4 +
            depthField[i - 1] * 2 +
            depthField[i + 1] * 2 +
            depthField[i - gw] * 2 +
            depthField[i + gw] * 2 +
            depthField[i - gw - 1] +
            depthField[i - gw + 1] +
            depthField[i + gw - 1] +
            depthField[i + gw + 1]) /
          16;
      }
    }
    depthField = next;
  }

  // 5. Write watertight Front & Back shells (sharing exact contour positions & z = 0 perimeter seam)
  const positions = new Float32Array(shellVerts * 2 * 3);
  const normals = new Float32Array(shellVerts * 2 * 3);
  const texCoords = new Float32Array(shellVerts * 2 * 2);
  const sides = new Float32Array(shellVerts * 2);

  const cellW = (2 * halfW) / cols;
  const cellH = (2 * halfH) / rows;
  const texelU = 1 / Math.max(2, cols);
  const texelV = 1 / Math.max(2, rows);

  const writeShell = (isBack: boolean) => {
    const vertOffset = isBack ? shellVerts : 0;
    const zSign = isBack ? -1 : 1;
    const shellScale = isBack ? 0.94 : 1.02;

    for (let r = 0; r <= rows; r++) {
      const tBase = r / rows;
      for (let c = 0; c <= cols; c++) {
        const sBase = c / cols;
        const gi = r * gw + c;
        const vi = vertOffset + gi;

        const x = vx[gi];
        const y = vy[gi];
        const z = zSign * depthField[gi] * shellScale;

        const cL = Math.max(0, c - 1);
        const cR = Math.min(cols, c + 1);
        const rU = Math.max(0, r - 1);
        const rD = Math.min(rows, r + 1);
        const dzdx =
          ((depthField[r * gw + cR] - depthField[r * gw + cL]) * shellScale) /
          Math.max(1e-4, (cR - cL) * cellW);
        const dzdy =
          ((depthField[rU * gw + c] - depthField[rD * gw + c]) * shellScale) /
          Math.max(1e-4, (rD - rU) * cellH);

        let nx = -dzdx * zSign;
        let ny = -dzdy * zSign;
        let nz = zSign;

        // Pull boundary UVs gently inward 0.4 texel toward interior so perimeter seam always reads pure garment RGB
        let s = (x / (2 * halfW)) + 0.5;
        let t = 0.5 - (y / (2 * halfH));
        if (isBoundary[gi]) {
          let dirX = 0;
          let dirY = 0;
          if (c < cols && inFg[gi + 1] && !isBoundary[gi + 1]) dirX += 1;
          if (c > 0 && inFg[gi - 1] && !isBoundary[gi - 1]) dirX -= 1;
          if (r < rows && inFg[gi + gw] && !isBoundary[gi + gw]) dirY += 1;
          if (r > 0 && inFg[gi - gw] && !isBoundary[gi - gw]) dirY -= 1;
          s = Math.max(0, Math.min(1, sBase + dirX * texelU * 0.45));
          t = Math.max(0, Math.min(1, tBase + dirY * texelV * 0.45));
          // Soft rounded seam normal at contour edge
          nx = (nx - dirX * 0.35);
          ny = (ny + dirY * 0.35);
          nz = zSign * 0.85;
        }

        const len = Math.hypot(nx, ny, nz) || 1;
        const pPtr = vi * 3;
        positions[pPtr] = x;
        positions[pPtr + 1] = y;
        positions[pPtr + 2] = z;

        normals[pPtr] = nx / len;
        normals[pPtr + 1] = ny / len;
        normals[pPtr + 2] = nz / len;

        const uvPtr = vi * 2;
        texCoords[uvPtr] = s;
        texCoords[uvPtr + 1] = t;
        sides[vi] = isBack ? 1.0 : 0.0;
      }
    }
  };

  writeShell(false);
  writeShell(true);

  // 6. Emit ONLY triangles whose all 3 vertices are inside inFg (handles 4-corner quads & 3-corner boundary triangles seamlessly!)
  const idxList: number[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const a = r * gw + c;
      const b = a + 1;
      const d = (r + 1) * gw + c;
      const e = d + 1;
      const fa = inFg[a];
      const fb = inFg[b];
      const fd = inFg[d];
      const fe = inFg[e];
      const sum = fa + fb + fd + fe;
      if (sum < 3) continue;

      if (sum === 4) {
        // Front shell
        idxList.push(a, d, b, b, d, e);
        // Back shell (reversed winding)
        const ba = shellVerts + a;
        const bb = shellVerts + b;
        const bd = shellVerts + d;
        const be = shellVerts + e;
        idxList.push(ba, bb, bd, bb, be, bd);
      } else {
        // Exactly 3 corners inside foreground -> 1 clean boundary triangle hugging the perimeter edge!
        if (!fa) {
          idxList.push(b, d, e);
          idxList.push(shellVerts + b, shellVerts + e, shellVerts + d);
        } else if (!fb) {
          idxList.push(a, d, e);
          idxList.push(shellVerts + a, shellVerts + e, shellVerts + d);
        } else if (!fd) {
          idxList.push(a, e, b);
          idxList.push(shellVerts + a, shellVerts + b, shellVerts + e);
        } else {
          idxList.push(a, d, b);
          idxList.push(shellVerts + a, shellVerts + b, shellVerts + d);
        }
      }
    }
  }

  return {
    positions,
    normals,
    texCoords,
    sides,
    indices: new Uint16Array(idxList),
  };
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

  const r00 = cy;
  const r01 = 0;
  const r02 = sy;
  const r10 = sx * sy;
  const r11 = cx;
  const r12 = -sx * cy;
  const r20 = -cx * sy;
  const r21 = sx;
  const r22 = cx * cy;

  const fov = (36 * Math.PI) / 180;
  const f = 1 / Math.tan(fov / 2);
  const near = 0.2;
  const far = 30;
  const nf = 1 / (near - far);
  const p00 = f / Math.max(0.2, viewportAspect);
  const p11 = f;
  const p22 = (far + near) * nf;
  const p32 = 2 * far * near * nf;

  const tz = -3.65 / Math.max(0.5, zoom);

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

  const normalMat = new Float32Array([r00, r10, r20, r01, r11, r21, r02, r12, r22]);

  return { mvp, normalMat };
}

export function Studio3DCanvas({
  width,
  height,
  renderedRgba,
  backWidth,
  backHeight,
  backRenderedRgba,
  hasCustomBackPhoto = false,
  onUploadBackPhoto,
  onClearCustomBackPhoto,
}: Studio3DCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const glCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const cssCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const backUploadRef = useRef<HTMLInputElement | null>(null);

  const [yaw, setYaw] = useState(0);
  const [pitch, setPitch] = useState(6);
  const [zoom, setZoom] = useState(1.08);
  const [targetYaw, setTargetYaw] = useState<number | null>(null);
  const [targetPitch, setTargetPitch] = useState<number | null>(null);
  const [autoSpin, setAutoSpin] = useState(false);
  const [lightingPreset, setLightingPreset] = useState<LightingPreset>("studio");
  const [webglOk, setWebglOk] = useState(true);

  const dragRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    startYaw: number;
    startPitch: number;
  }>({
    active: false,
    startX: 0,
    startY: 0,
    startYaw: 0,
    startPitch: 0,
  });

  const glStateRef = useRef<{
    gl: WebGLRenderingContext;
    garmentProgram: WebGLProgram;
    stageProgram: WebGLProgram;
    frontTex: WebGLTexture;
    backTex: WebGLTexture;
    posBuf: WebGLBuffer | null;
    normBuf: WebGLBuffer | null;
    uvBuf: WebGLBuffer | null;
    sideBuf: WebGLBuffer | null;
    idxBuf: WebGLBuffer | null;
    stagePosBuf: WebGLBuffer | null;
    stageUvBuf: WebGLBuffer | null;
    indexCount: number;
    gLocs: {
      pos: number;
      norm: number;
      uv: number;
      side: number;
      mvp: WebGLUniformLocation | null;
      normal: WebGLUniformLocation | null;
      frontTex: WebGLUniformLocation | null;
      backTex: WebGLUniformLocation | null;
      keyLight: WebGLUniformLocation | null;
      fillLight: WebGLUniformLocation | null;
      ambient: WebGLUniformLocation | null;
      diffuseGain: WebGLUniformLocation | null;
      rimGain: WebGLUniformLocation | null;
    };
    sLocs: {
      pos: number;
      uv: number;
      mvp: WebGLUniformLocation | null;
      darkTheme: WebGLUniformLocation | null;
    };
  } | null>(null);

  const meshSignatureRef = useRef<string>("");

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
      setYaw((y) => (y + dt * 0.045) % 360);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [autoSpin]);

  // Smoothly animate camera when quick-preset angle buttons are clicked
  useEffect(() => {
    if (targetYaw === null && targetPitch === null) return;
    let raf = 0;
    const step = () => {
      let doneYaw = true;
      let donePitch = true;
      setYaw((curr) => {
        if (targetYaw === null) return curr;
        let diff = ((targetYaw - curr + 540) % 360) - 180;
        if (Math.abs(diff) < 0.6) return targetYaw;
        doneYaw = false;
        return (curr + diff * 0.22 + 360) % 360;
      });
      setPitch((curr) => {
        if (targetPitch === null) return curr;
        const diff = targetPitch - curr;
        if (Math.abs(diff) < 0.4) return targetPitch;
        donePitch = false;
        return curr + diff * 0.22;
      });
      if (doneYaw && donePitch) {
        setTargetYaw(null);
        setTargetPitch(null);
        return;
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [targetYaw, targetPitch]);

  // Initialize WebGL CLO 3D programs & floor turntable stage
  useEffect(() => {
    const canvas = glCanvasRef.current;
    if (!canvas || width <= 0 || height <= 0) return;

    const gl = canvas.getContext("webgl", {
      alpha: true,
      antialias: true,
      premultipliedAlpha: false,
    });
    if (!gl) {
      setWebglOk(false);
      return;
    }

    const garmentProgram = linkProgram(gl, GARMENT_VERTEX_SHADER, GARMENT_FRAGMENT_SHADER);
    const stageProgram = linkProgram(gl, STAGE_VERTEX_SHADER, STAGE_FRAGMENT_SHADER);
    if (!garmentProgram || !stageProgram) {
      setWebglOk(false);
      return;
    }

    const frontTex = gl.createTexture();
    const backTex = gl.createTexture();
    if (!frontTex || !backTex) {
      setWebglOk(false);
      return;
    }

    for (const tex of [frontTex, backTex]) {
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    }

    const posBuf = gl.createBuffer();
    const normBuf = gl.createBuffer();
    const uvBuf = gl.createBuffer();
    const sideBuf = gl.createBuffer();
    const idxBuf = gl.createBuffer();

    const aspect = width / Math.max(1, height);
    const halfH = aspect >= 1 ? 1 / aspect : 1;
    const floorY = -halfH - 0.04;
    const floorSize = 1.25;

    const stagePosBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, stagePosBuf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([
        -floorSize, floorY, -floorSize,
        floorSize, floorY, -floorSize,
        -floorSize, floorY, floorSize,
        floorSize, floorY, -floorSize,
        floorSize, floorY, floorSize,
        -floorSize, floorY, floorSize,
      ]),
      gl.STATIC_DRAW
    );

    const stageUvBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, stageUvBuf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([0, 0, 1, 0, 0, 1, 1, 0, 1, 1, 0, 1]),
      gl.STATIC_DRAW
    );

    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.clearColor(0, 0, 0, 0);

    glStateRef.current = {
      gl,
      garmentProgram,
      stageProgram,
      frontTex,
      backTex,
      posBuf,
      normBuf,
      uvBuf,
      sideBuf,
      idxBuf,
      stagePosBuf,
      stageUvBuf,
      indexCount: 0,
      gLocs: {
        pos: gl.getAttribLocation(garmentProgram, "aPosition"),
        norm: gl.getAttribLocation(garmentProgram, "aNormal"),
        uv: gl.getAttribLocation(garmentProgram, "aTexCoord"),
        side: gl.getAttribLocation(garmentProgram, "aSide"),
        mvp: gl.getUniformLocation(garmentProgram, "uMvpMatrix"),
        normal: gl.getUniformLocation(garmentProgram, "uNormalMatrix"),
        frontTex: gl.getUniformLocation(garmentProgram, "uFrontTex"),
        backTex: gl.getUniformLocation(garmentProgram, "uBackTex"),
        keyLight: gl.getUniformLocation(garmentProgram, "uKeyLight"),
        fillLight: gl.getUniformLocation(garmentProgram, "uFillLight"),
        ambient: gl.getUniformLocation(garmentProgram, "uAmbient"),
        diffuseGain: gl.getUniformLocation(garmentProgram, "uDiffuseGain"),
        rimGain: gl.getUniformLocation(garmentProgram, "uRimGain"),
      },
      sLocs: {
        pos: gl.getAttribLocation(stageProgram, "aPosition"),
        uv: gl.getAttribLocation(stageProgram, "aUv"),
        mvp: gl.getUniformLocation(stageProgram, "uMvpMatrix"),
        darkTheme: gl.getUniformLocation(stageProgram, "uDarkTheme"),
      },
    };
    meshSignatureRef.current = "";
    setWebglOk(true);

    return () => {
      gl.deleteTexture(frontTex);
      gl.deleteTexture(backTex);
      gl.deleteBuffer(posBuf);
      gl.deleteBuffer(normBuf);
      gl.deleteBuffer(uvBuf);
      gl.deleteBuffer(sideBuf);
      gl.deleteBuffer(idxBuf);
      gl.deleteBuffer(stagePosBuf);
      gl.deleteBuffer(stageUvBuf);
      gl.deleteProgram(garmentProgram);
      gl.deleteProgram(stageProgram);
      glStateRef.current = null;
    };
  }, [width, height]);

  // Upload volumetric silhouette mesh + live Front & Back RGBA textures
  useEffect(() => {
    if (renderedRgba.length !== width * height * 4) return;

    const effectiveBackW = backWidth && backWidth > 0 ? backWidth : width;
    const effectiveBackH = backHeight && backHeight > 0 ? backHeight : height;
    const effectiveBackRgba =
      backRenderedRgba && backRenderedRgba.length === effectiveBackW * effectiveBackH * 4
        ? backRenderedRgba
        : renderedRgba;

    if (webglOk && glStateRef.current) {
      const state = glStateRef.current;
      const { gl, frontTex, backTex } = state;

      // Rebuild closed watertight 3D silhouette mesh when dimensions or silhouette alpha change
      let alphaHash = 2166136261;
      const stride = Math.max(1, Math.floor((width * height) / 256));
      for (let p = 0; p < width * height; p += stride) {
        alphaHash = Math.imul(alphaHash ^ (renderedRgba[p * 4 + 3] > 64 ? 1 : 0), 16777619);
      }
      const sig = `${width}x${height}:${alphaHash >>> 0}`;
      if (meshSignatureRef.current !== sig) {
        const cols = 120;
        const rows = 156;
        const mesh = buildWatertightGarmentMesh(
          renderedRgba,
          width,
          height,
          cols,
          rows,
          width / Math.max(1, height)
        );

        gl.bindBuffer(gl.ARRAY_BUFFER, state.posBuf);
        gl.bufferData(gl.ARRAY_BUFFER, mesh.positions, gl.STATIC_DRAW);

        gl.bindBuffer(gl.ARRAY_BUFFER, state.normBuf);
        gl.bufferData(gl.ARRAY_BUFFER, mesh.normals, gl.STATIC_DRAW);

        gl.bindBuffer(gl.ARRAY_BUFFER, state.uvBuf);
        gl.bufferData(gl.ARRAY_BUFFER, mesh.texCoords, gl.STATIC_DRAW);

        gl.bindBuffer(gl.ARRAY_BUFFER, state.sideBuf);
        gl.bufferData(gl.ARRAY_BUFFER, mesh.sides, gl.STATIC_DRAW);

        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, state.idxBuf);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);

        state.indexCount = mesh.indices.length;
        meshSignatureRef.current = sig;
      }

      const fCopy = prepareSeamSafeTextureRgba(renderedRgba, width, height);
      gl.bindTexture(gl.TEXTURE_2D, frontTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, fCopy);

      const bCopy = prepareSeamSafeTextureRgba(effectiveBackRgba, effectiveBackW, effectiveBackH);
      gl.bindTexture(gl.TEXTURE_2D, backTex);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        effectiveBackW,
        effectiveBackH,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        bCopy
      );
    } else if (cssCanvasRef.current) {
      const displayYawNorm = Math.abs(((yaw + 180) % 360) - 180);
      const showBackCss = displayYawNorm > 90;
      const srcW = showBackCss ? effectiveBackW : width;
      const srcH = showBackCss ? effectiveBackH : height;
      const srcBuf = showBackCss ? effectiveBackRgba : renderedRgba;
      const cv = cssCanvasRef.current;
      cv.width = srcW;
      cv.height = srcH;
      const ctx = cv.getContext("2d");
      if (ctx) {
        const copy = new Uint8ClampedArray(srcBuf.length);
        copy.set(srcBuf);
        ctx.putImageData(new ImageData(copy, srcW, srcH), 0, 0);
      }
    }
  }, [renderedRgba, backRenderedRgba, width, height, backWidth, backHeight, webglOk, yaw]);

  // Draw CLO 3D viewport frame (Stage grid + Dual-sided volumetric garment)
  useEffect(() => {
    const state = glStateRef.current;
    const canvas = glCanvasRef.current;
    if (!webglOk || !state || !canvas || state.indexCount === 0) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const rect = canvas.getBoundingClientRect();
    const dw = Math.max(1, Math.round(rect.width * dpr));
    const dh = Math.max(1, Math.round(rect.height * dpr));
    if (canvas.width !== dw || canvas.height !== dh) {
      canvas.width = dw;
      canvas.height = dh;
    }

    const { gl, garmentProgram, stageProgram, frontTex, backTex, gLocs, sLocs, indexCount } = state;
    gl.viewport(0, 0, dw, dh);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    const { mvp, normalMat } = buildMvpAndNormalMatrix(yaw, pitch, zoom, dw / dh);

    // 1. Draw Studio Turntable Floor Grid
    gl.disable(gl.CULL_FACE);
    gl.useProgram(stageProgram);
    gl.bindBuffer(gl.ARRAY_BUFFER, state.stagePosBuf);
    gl.enableVertexAttribArray(sLocs.pos);
    gl.vertexAttribPointer(sLocs.pos, 3, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, state.stageUvBuf);
    gl.enableVertexAttribArray(sLocs.uv);
    gl.vertexAttribPointer(sLocs.uv, 2, gl.FLOAT, false, 0, 0);

    gl.uniformMatrix4fv(sLocs.mvp, false, mvp);
    gl.uniform1f(sLocs.darkTheme, lightingPreset === "showroom" ? 1.0 : 0.0);
    gl.drawArrays(gl.TRIANGLES, 0, 6);

    // 2. Draw Closed Dual-Shell Volumetric Garment (Front + Back)
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.useProgram(garmentProgram);

    gl.bindBuffer(gl.ARRAY_BUFFER, state.posBuf);
    gl.enableVertexAttribArray(gLocs.pos);
    gl.vertexAttribPointer(gLocs.pos, 3, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, state.normBuf);
    gl.enableVertexAttribArray(gLocs.norm);
    gl.vertexAttribPointer(gLocs.norm, 3, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, state.uvBuf);
    gl.enableVertexAttribArray(gLocs.uv);
    gl.vertexAttribPointer(gLocs.uv, 2, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, state.sideBuf);
    gl.enableVertexAttribArray(gLocs.side);
    gl.vertexAttribPointer(gLocs.side, 1, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, state.idxBuf);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, frontTex);
    gl.uniform1i(gLocs.frontTex, 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, backTex);
    gl.uniform1i(gLocs.backTex, 1);

    gl.uniformMatrix4fv(gLocs.mvp, false, mvp);
    gl.uniformMatrix3fv(gLocs.normal, false, normalMat);

    if (lightingPreset === "showroom") {
      gl.uniform3f(gLocs.keyLight, 0.55, 0.65, 0.85);
      gl.uniform3f(gLocs.fillLight, -0.5, -0.1, 0.45);
      gl.uniform1f(gLocs.ambient, 0.68);
      gl.uniform1f(gLocs.diffuseGain, 0.36);
      gl.uniform1f(gLocs.rimGain, 0.22);
    } else if (lightingPreset === "inspect") {
      gl.uniform3f(gLocs.keyLight, 0.35, 0.8, 0.75);
      gl.uniform3f(gLocs.fillLight, -0.65, 0.2, 0.55);
      gl.uniform1f(gLocs.ambient, 0.74);
      gl.uniform1f(gLocs.diffuseGain, 0.34);
      gl.uniform1f(gLocs.rimGain, 0.14);
    } else {
      gl.uniform3f(gLocs.keyLight, 0.42, 0.58, 0.92);
      gl.uniform3f(gLocs.fillLight, -0.45, 0.25, 0.6);
      gl.uniform1f(gLocs.ambient, 0.82);
      gl.uniform1f(gLocs.diffuseGain, 0.24);
      gl.uniform1f(gLocs.rimGain, 0.12);
    }

    gl.drawElements(gl.TRIANGLES, indexCount, gl.UNSIGNED_SHORT, 0);
  }, [yaw, pitch, zoom, renderedRgba, backRenderedRgba, lightingPreset, webglOk]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    setAutoSpin(false);
    setTargetYaw(null);
    setTargetPitch(null);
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

  const jumpToView = (nextYaw: number, nextPitch = 6) => {
    setAutoSpin(false);
    setTargetYaw(nextYaw);
    setTargetPitch(nextPitch);
  };

  const displayYaw = Math.round(((yaw + 180) % 360) - 180);
  const absYaw = Math.abs(displayYaw);
  const orientationLabel =
    absYaw > 125
      ? hasCustomBackPhoto
        ? "MẶT SAU (ẢNH THẬT)"
        : "MẶT SAU (THÂN SAU · ĐỒNG BỘ KHO VẢI)"
      : absYaw >= 55
        ? "GÓC HÔNG (CẠNH SƯỜN 3D)"
        : "MẶT TRƯỚC (THÂN TRƯỚC)";

  const stageBgStyle =
    lightingPreset === "showroom"
      ? "radial-gradient(circle at 50% 38%, #1e293b 0%, #0f172a 72%, #020617 100%)"
      : lightingPreset === "inspect"
        ? "radial-gradient(circle at 50% 40%, #eef2ff 0%, #dbeafe 65%, #cbd5e1 100%)"
        : "radial-gradient(circle at 50% 42%, #ffffff 0%, #eef2f7 68%, #d5dde7 100%)";

  return (
    <div
      ref={containerRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      style={{
        touchAction: "none",
        backgroundImage: stageBgStyle,
      }}
      className="relative w-full h-[490px] sm:h-[550px] select-none cursor-grab active:cursor-grabbing overflow-hidden flex items-center justify-center"
    >
      <input
        ref={backUploadRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f && onUploadBackPhoto) onUploadBackPhoto(f);
          e.target.value = "";
        }}
      />

      {webglOk ? (
        <canvas ref={glCanvasRef} className="w-full h-full block" />
      ) : (
        <div
          style={{ perspective: "1000px" }}
          className="w-full h-full flex items-center justify-center"
        >
          <canvas
            ref={cssCanvasRef}
            style={{
              transform: `rotateX(${-pitch}deg) rotateY(${absYaw > 90 ? yaw - 180 : yaw}deg) scale(${zoom})`,
              transformStyle: "preserve-3d",
              filter: "drop-shadow(0 16px 26px rgba(15,23,42,0.22))",
            }}
            className="max-h-[82%] max-w-[82%] w-auto h-auto rounded-lg"
          />
        </div>
      )}

      {/* Top Left Orientation Badge (CLO 3D Viewport HUD) */}
      <div className="pointer-events-none absolute top-3 left-3 flex flex-wrap items-center gap-1.5">
        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-950/80 text-white text-[11px] font-bold backdrop-blur-xs border border-white/10">
          <Move3d className="w-3.5 h-3.5 text-cyan-300" />
          <span className={absYaw > 125 ? "text-amber-300" : "text-emerald-300"}>
            {orientationLabel}
          </span>
          <span className="font-mono text-slate-300 ml-1">
            Y:{displayYaw}° · X:{Math.round(pitch)}°
          </span>
        </div>
      </div>

      {/* Top Right Studio Lighting & Real Back Upload Controls */}
      <div
        onPointerDown={(e) => e.stopPropagation()}
        className="absolute top-3 right-3 flex flex-wrap items-center gap-1.5"
      >
        <div className="inline-flex items-center p-0.5 rounded-xl bg-white/90 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-700 shadow-sm text-[10.5px] font-bold">
          <button
            type="button"
            onClick={() => setLightingPreset("studio")}
            className={`px-2 py-1 rounded-lg inline-flex items-center gap-1 cursor-pointer ${
              lightingPreset === "studio"
                ? "bg-teal-600 text-white"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <Sun className="w-3 h-3" /> Studio
          </button>
          <button
            type="button"
            onClick={() => setLightingPreset("showroom")}
            className={`px-2 py-1 rounded-lg inline-flex items-center gap-1 cursor-pointer ${
              lightingPreset === "showroom"
                ? "bg-slate-900 text-amber-300"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <Moon className="w-3 h-3" /> Showroom
          </button>
          <button
            type="button"
            onClick={() => setLightingPreset("inspect")}
            className={`px-2 py-1 rounded-lg inline-flex items-center gap-1 cursor-pointer ${
              lightingPreset === "inspect"
                ? "bg-indigo-600 text-white"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <Eye className="w-3 h-3" /> Soi biên
          </button>
        </div>

        {onUploadBackPhoto && (
          <div className="inline-flex items-center gap-1">
            <button
              type="button"
              onClick={() => backUploadRef.current?.click()}
              title="Tải ảnh chụp Mặt Sau thật (nếu áo có hình in/họa tiết riêng ở lưng)"
              className="px-2.5 py-1.5 rounded-xl bg-white/95 hover:bg-amber-50 text-slate-800 border border-slate-200 shadow-sm text-[10.5px] font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <Upload className="w-3 h-3 text-amber-600" />
              <span>{hasCustomBackPhoto ? "Đổi ảnh sau" : "Tải ảnh Mặt Sau"}</span>
            </button>
            {hasCustomBackPhoto && onClearCustomBackPhoto && (
              <button
                type="button"
                onClick={onClearCustomBackPhoto}
                title="Quay lại Mặt Sau tự động đồng bộ Kho Vải"
                className="p-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 shadow-sm cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Bottom Floating CLO 3D Camera & Turnaround Bar */}
      <div
        onPointerDown={(e) => e.stopPropagation()}
        className="absolute bottom-3 left-1/2 -translate-x-1/2 max-w-[96%] flex flex-wrap items-center justify-center gap-1 px-2.5 py-1.5 rounded-2xl bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-700 shadow-lg text-[11px]"
      >
        <div className="inline-flex items-center gap-1 pr-1.5 border-r border-slate-200 dark:border-slate-700">
          <button
            type="button"
            onClick={() => jumpToView(0, 4)}
            className={`px-2 py-1 rounded-lg font-bold cursor-pointer ${
              absYaw <= 20 ? "bg-teal-600 text-white" : "bg-slate-100 hover:bg-slate-200 text-slate-700"
            }`}
          >
            Trước (0°)
          </button>
          <button
            type="button"
            onClick={() => jumpToView(35, 8)}
            className={`px-2 py-1 rounded-lg font-bold cursor-pointer ${
              displayYaw > 20 && displayYaw <= 60
                ? "bg-teal-600 text-white"
                : "bg-slate-100 hover:bg-slate-200 text-slate-700"
            }`}
          >
            3/4
          </button>
          <button
            type="button"
            onClick={() => jumpToView(90, 5)}
            className={`px-2 py-1 rounded-lg font-bold cursor-pointer ${
              absYaw > 60 && absYaw < 125
                ? "bg-teal-600 text-white"
                : "bg-slate-100 hover:bg-slate-200 text-slate-700"
            }`}
          >
            Hông (90°)
          </button>
          <button
            type="button"
            onClick={() => jumpToView(180, 5)}
            className={`px-2 py-1 rounded-lg font-bold cursor-pointer ${
              absYaw >= 125 ? "bg-amber-600 text-white" : "bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200"
            }`}
          >
            Thân Sau (180°)
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            setTargetYaw(null);
            setTargetPitch(null);
            setAutoSpin((s) => !s);
          }}
          className={`px-2.5 py-1 rounded-xl font-bold inline-flex items-center gap-1 cursor-pointer transition ${
            autoSpin
              ? "bg-indigo-600 text-white"
              : "bg-slate-100 hover:bg-indigo-50 text-slate-700"
          }`}
        >
          {autoSpin ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
          <span>{autoSpin ? "Dừng" : "Xoay 360°"}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setAutoSpin(false);
            setZoom(1.08);
            jumpToView(0, 6);
          }}
          className="px-2 py-1 rounded-xl font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 inline-flex items-center gap-1 cursor-pointer"
          title="Đặt lại góc nhìn"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>

        <div className="inline-flex items-center gap-0.5 pl-1 border-l border-slate-200 dark:border-slate-700">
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
