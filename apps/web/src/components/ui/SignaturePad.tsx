"use client";

import { useEffect, useRef, useState } from "react";
import { RotateCcw, PenTool } from "lucide-react";

export interface SignaturePadProps {
  label?: string;
  signerName?: string;
  value?: string;
  onChange?: (dataUrl: string) => void;
  onSave?: (signature: string) => void;
  onClear?: () => void;
  className?: string;
  height?: number;
  required?: boolean;
  readOnly?: boolean;
}

/**
 * Ô ký tay bằng HTML5 Canvas hỗ trợ cả chuột máy tính và cảm ứng mobile/tablet.
 * Tương thích cả API mới (`label`, `onChange`, `signerName`) lẫn API cũ (`onSave`, `onClear`, `readOnly`, `className`).
 */
export function SignaturePad({
  label,
  signerName,
  value = "",
  onChange,
  onSave,
  onClear,
  className,
  height = 136,
  required = false,
  readOnly = false,
}: SignaturePadProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);
  const lastEmittedRef = useRef<string>("");
  const [hasStroke, setHasStroke] = useState<boolean>(Boolean(value));

  const notifySignature = (dataUrl: string) => {
    lastEmittedRef.current = dataUrl;
    onChange?.(dataUrl);
    onSave?.(dataUrl);
  };

  useEffect(() => {
    setHasStroke(Boolean(value));
    if (value && value === lastEmittedRef.current) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    if (!value) {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      return;
    }

    const img = new Image();
    if (/^https?:\/\//i.test(value)) {
      img.crossOrigin = "anonymous";
    }
    img.onload = () => {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    };
    img.src = value;
  }, [value]);

  const getPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / Math.max(rect.width, 1);
    const scaleY = canvas.height / Math.max(rect.height, 1);
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (readOnly) return;
    e.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(e.pointerId);
    drawingRef.current = true;
    const pt = getPoint(e);
    lastPointRef.current = pt;

    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.beginPath();
      ctx.fillStyle = "#0f172a";
      ctx.arc(pt.x, pt.y, 1.5, 0, Math.PI * 2);
      ctx.fill();
    }
    setHasStroke(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (readOnly || !drawingRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    const prev = lastPointRef.current;
    if (!canvas || !ctx || !prev) return;

    const pt = getPoint(e);
    ctx.beginPath();
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 2.6;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.moveTo(prev.x, prev.y);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();

    lastPointRef.current = pt;
    setHasStroke(true);
  };

  const commitCanvas = () => {
    if (readOnly || !drawingRef.current) return;
    drawingRef.current = false;
    lastPointRef.current = null;
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      const pngUrl = canvas.toDataURL("image/png");
      notifySignature(pngUrl);
    } catch {
      // ignore canvas taint errors
    }
  };

  const handleClear = () => {
    if (readOnly) return;
    const canvas = canvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
    }
    drawingRef.current = false;
    lastPointRef.current = null;
    setHasStroke(false);
    onClear?.();
    notifySignature("");
  };

  return (
    <div className={`space-y-1.5 ${className || ""}`}>
      {(label || !readOnly) && (
        <div className="flex items-center justify-between gap-2">
          {label ? (
            <label className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
              <PenTool className="w-3.5 h-3.5 text-teal-600" />
              <span>{label}</span>
              {required && <span className="text-rose-500">*</span>}
              {signerName ? (
                <span className="font-normal text-[11px] text-slate-500">
                  ({signerName})
                </span>
              ) : null}
            </label>
          ) : (
            <span />
          )}
          {!readOnly && (
            <button
              type="button"
              onClick={handleClear}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-rose-600 px-2 py-0.5 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/30 transition cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Ký lại</span>
            </button>
          )}
        </div>
      )}

      <div className="relative rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 bg-white overflow-hidden">
        {!hasStroke && !readOnly && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-xs text-slate-400 select-none">
            Ký tay trực tiếp vào ô này...
          </div>
        )}
        <canvas
          ref={canvasRef}
          width={520}
          height={Math.round(height * 1.4)}
          style={{ height: `${height}px` }}
          className={`w-full touch-none block ${readOnly ? "cursor-default" : "cursor-crosshair"}`}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={commitCanvas}
          onPointerCancel={commitCanvas}
          onPointerLeave={commitCanvas}
        />
      </div>
    </div>
  );
}
