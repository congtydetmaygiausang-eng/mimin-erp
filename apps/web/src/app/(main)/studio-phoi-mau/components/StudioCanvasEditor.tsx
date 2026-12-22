"use client";

import { useEffect, useRef, useState } from "react";
import {
  Wand2,
  Paintbrush,
  Eraser,
  Scissors,
  RotateCcw,
  RotateCw,
  Eye,
  ZoomIn,
  ZoomOut,
  Sparkles,
  Scan,
  MinusCircle,
  PlusCircle,
  Loader2,
  Trash2,
} from "lucide-react";
import type { GarmentLayer } from "@/lib/studio-phoi-mau-engine";
import type { SamPromptPoint } from "@/lib/garment-ai-segmenter";

export type StudioToolMode =
  | "wand"
  | "sam_exclude"
  | "sam_include"
  | "brush"
  | "erase_to_body"
  | "bg_erase"
  | "bg_restore";

interface StudioCanvasEditorProps {
  width: number;
  height: number;
  sourceRgba: Uint8ClampedArray;
  renderedRgba: Uint8ClampedArray;
  layerMap: Int16Array;
  layers: GarmentLayer[];
  activeLayerIndex: number;
  activeTool: StudioToolMode;
  onToolChange: (tool: StudioToolMode) => void;
  wandTolerance: number;
  onWandToleranceChange: (v: number) => void;
  wandContiguous: boolean;
  onWandContiguousChange: (v: boolean) => void;
  brushRadius: number;
  onBrushRadiusChange: (v: number) => void;
  showOriginal: boolean;
  onShowOriginalChange: (v: boolean) => void;
  showLayerOutline: boolean;
  onShowLayerOutlineChange: (v: boolean) => void;
  transparentPreview: boolean;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onCanvasClick: (x: number, y: number) => void;
  onBrushStroke: (points: { x: number; y: number }[]) => void;
  samAvailable: boolean;
  samBusy: boolean;
  useSamWand: boolean;
  onUseSamWandChange: (v: boolean) => void;
  samUserPoints: SamPromptPoint[];
  onClearSamUserPoints: () => void;
}

const TOOL_ITEMS: {
  key: StudioToolMode;
  label: string;
  title: string;
  icon: typeof Wand2;
}[] = [
  {
    key: "wand",
    label: "Chọn 1 chạm",
    title: "Bấm vào bo cổ, sọc vai, thân hoặc logo để gán vào Layer đang chọn",
    icon: Wand2,
  },
  {
    key: "sam_exclude",
    label: "SAM Cắt thừa (-)",
    title: "Chạm 1 điểm vào gối, tai nghe, vali hoặc cảnh thừa — Meta SlimSAM tự cắt bay cả mảng",
    icon: MinusCircle,
  },
  {
    key: "sam_include",
    label: "SAM Giữ thêm (+)",
    title: "Chạm 1 điểm vào phần áo/quần bị lẹm mất — Meta SlimSAM tự lấy lại chuẩn đường may",
    icon: PlusCircle,
  },
  {
    key: "brush",
    label: "Cọ thêm (+)",
    title: "Vẽ thêm pixel vào Layer đang chọn",
    icon: Paintbrush,
  },
  {
    key: "erase_to_body",
    label: "Trả về Thân",
    title: "Tẩy vùng chọn nhầm quay lại Layer Thân & Tay (Vải chính)",
    icon: Eraser,
  },
  {
    key: "bg_erase",
    label: "Cọ xóa nền",
    title: "Kéo hoặc chạm vào vùng bóng xám / nền thừa để xóa sạch",
    icon: Scissors,
  },
  {
    key: "bg_restore",
    label: "Cọ khôi phục",
    title: "Kéo hoặc chạm vào phần áo bị lẹm mất để khôi phục lại",
    icon: Sparkles,
  },
];

export function StudioCanvasEditor({
  width,
  height,
  sourceRgba,
  renderedRgba,
  layerMap,
  layers,
  activeLayerIndex,
  activeTool,
  onToolChange,
  wandTolerance,
  onWandToleranceChange,
  wandContiguous,
  onWandContiguousChange,
  brushRadius,
  onBrushRadiusChange,
  showOriginal,
  onShowOriginalChange,
  showLayerOutline,
  onShowLayerOutlineChange,
  transparentPreview,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onCanvasClick,
  onBrushStroke,
  samAvailable,
  samBusy,
  useSamWand,
  onUseSamWandChange,
  samUserPoints,
  onClearSamUserPoints,
}: StudioCanvasEditorProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const overlayRef = useRef<HTMLCanvasElement | null>(null);
  const drawingPointsRef = useRef<{ x: number; y: number }[]>([]);
  const isPointerDownRef = useRef(false);
  const [zoom, setZoom] = useState(1);

  // Paint main preview pixels
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || width <= 0 || height <= 0) return;
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const src = showOriginal ? sourceRgba : renderedRgba;
    if (src.length !== width * height * 4) return;
    const copy = new Uint8ClampedArray(src.length);
    copy.set(src);
    const imgData = new ImageData(copy, width, height);
    ctx.putImageData(imgData, 0, 0);
  }, [width, height, sourceRgba, renderedRgba, showOriginal]);

  // Paint active layer outline + crisp SAM interactive prompt pins
  useEffect(() => {
    const overlay = overlayRef.current;
    if (!overlay || width <= 0 || height <= 0) return;
    overlay.width = width;
    overlay.height = height;
    const ctx = overlay.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, width, height);

    if (
      showLayerOutline &&
      !showOriginal &&
      activeLayerIndex >= 0 &&
      activeLayerIndex < layers.length
    ) {
      const img = ctx.createImageData(width, height);
      const data = img.data;
      for (let y = 1; y < height - 1; y++) {
        for (let x = 1; x < width - 1; x++) {
          const idx = y * width + x;
          if (layerMap[idx] !== activeLayerIndex) continue;
          const isEdge =
            layerMap[idx - 1] !== activeLayerIndex ||
            layerMap[idx + 1] !== activeLayerIndex ||
            layerMap[idx - width] !== activeLayerIndex ||
            layerMap[idx + width] !== activeLayerIndex;
          const o = idx * 4;
          if (isEdge) {
            data[o] = 15;
            data[o + 1] = 118;
            data[o + 2] = 110;
            data[o + 3] = 235;
          } else {
            data[o] = 20;
            data[o + 1] = 184;
            data[o + 2] = 166;
            data[o + 3] = 56;
          }
        }
      }
      ctx.putImageData(img, 0, 0);
    }

    // Draw interactive SAM prompt marker pins
    if (samUserPoints.length > 0) {
      const pinRadius = Math.max(7, Math.round(Math.max(width, height) * 0.014));
      const strokeW = Math.max(2, Math.round(pinRadius * 0.25));
      for (const pt of samUserPoints) {
        const isPositive = pt.label === 1;
        ctx.save();
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pinRadius, 0, Math.PI * 2);
        ctx.fillStyle = isPositive ? "#059669" : "#e11d48";
        ctx.fill();
        ctx.lineWidth = strokeW;
        ctx.strokeStyle = "#ffffff";
        ctx.stroke();

        // Crisp + / - glyph
        const half = pinRadius * 0.48;
        ctx.beginPath();
        ctx.lineWidth = strokeW;
        ctx.lineCap = "round";
        ctx.strokeStyle = "#ffffff";
        ctx.moveTo(pt.x - half, pt.y);
        ctx.lineTo(pt.x + half, pt.y);
        if (isPositive) {
          ctx.moveTo(pt.x, pt.y - half);
          ctx.lineTo(pt.x, pt.y + half);
        }
        ctx.stroke();
        ctx.restore();
      }
    }
  }, [
    width,
    height,
    layerMap,
    activeLayerIndex,
    layers.length,
    showLayerOutline,
    showOriginal,
    samUserPoints,
  ]);

  const toCanvasCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const x = Math.round(((e.clientX - rect.left) / Math.max(1, rect.width)) * width);
    const y = Math.round(((e.clientY - rect.top) / Math.max(1, rect.height)) * height);
    return {
      x: Math.max(0, Math.min(width - 1, x)),
      y: Math.max(0, Math.min(height - 1, y)),
    };
  };

  const isBrushTool =
    activeTool === "brush" ||
    activeTool === "erase_to_body" ||
    activeTool === "bg_erase" ||
    activeTool === "bg_restore";

  const isSamPointTool = activeTool === "sam_exclude" || activeTool === "sam_include";

  const getBrushPreviewColor = () => {
    if (activeTool === "bg_erase" || activeTool === "erase_to_body") {
      return "rgba(244,63,94,0.42)";
    }
    if (activeTool === "bg_restore") {
      return "rgba(16,185,129,0.42)";
    }
    return "rgba(20,184,166,0.45)";
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (samBusy) return;
    if (e.button !== 0 && e.pointerType === "mouse") return;
    const pt = toCanvasCoords(e);
    if (isBrushTool) {
      e.currentTarget.setPointerCapture(e.pointerId);
      isPointerDownRef.current = true;
      drawingPointsRef.current = [pt];
      const ov = overlayRef.current?.getContext("2d");
      if (ov) {
        ov.fillStyle = getBrushPreviewColor();
        ov.beginPath();
        ov.arc(pt.x, pt.y, brushRadius, 0, Math.PI * 2);
        ov.fill();
      }
    } else {
      onCanvasClick(pt.x, pt.y);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isPointerDownRef.current || !isBrushTool) return;
    const pt = toCanvasCoords(e);
    const pts = drawingPointsRef.current;
    const last = pts[pts.length - 1];
    if (last && Math.hypot(pt.x - last.x, pt.y - last.y) < 2) return;
    pts.push(pt);
    const ov = overlayRef.current?.getContext("2d");
    if (ov) {
      ov.fillStyle = getBrushPreviewColor();
      ov.beginPath();
      ov.arc(pt.x, pt.y, brushRadius, 0, Math.PI * 2);
      ov.fill();
    }
  };

  const finishStroke = () => {
    if (!isPointerDownRef.current) return;
    isPointerDownRef.current = false;
    const pts = drawingPointsRef.current;
    drawingPointsRef.current = [];
    if (pts.length > 0) onBrushStroke(pts);
  };

  const activeLayerName = layers[activeLayerIndex]?.name || "Chưa chọn layer";
  const showWandTolerance =
    activeTool === "wand" && (!useSamWand || !samAvailable || !wandContiguous);

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-xs overflow-hidden flex flex-col">
      {/* Tool Rail */}
      <div className="p-2.5 sm:p-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-800/50 space-y-2.5">
        <div className="tab-scroll-mobile items-center gap-1.5 pb-0.5">
          {TOOL_ITEMS.map((tool) => {
            const Icon = tool.icon;
            const active = activeTool === tool.key;
            const isExclude = tool.key === "sam_exclude";
            const isInclude = tool.key === "sam_include";
            const activeClass = isExclude
              ? "bg-rose-600 text-white border-rose-600 shadow-xs"
              : isInclude
                ? "bg-emerald-600 text-white border-emerald-600 shadow-xs"
                : "bg-teal-700 text-white border-teal-700 shadow-xs";
            return (
              <button
                key={tool.key}
                type="button"
                title={
                  (isExclude || isInclude) && !samAvailable
                    ? "SlimSAM chưa sẵn sàng — vẫn có thể bấm để xóa/khôi phục theo vùng màu"
                    : tool.title
                }
                onClick={() => onToolChange(tool.key)}
                className={`min-h-[36px] inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer whitespace-nowrap shrink-0 ${
                  active
                    ? activeClass
                    : "bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-teal-50 dark:hover:bg-teal-950/30"
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{tool.label}</span>
              </button>
            );
          })}
        </div>

        {/* Contextual Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <div className="flex flex-wrap items-center gap-2">
            {activeTool === "wand" && (
              <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-200/80 dark:bg-slate-800 border border-slate-300/60 dark:border-slate-700">
                <button
                  type="button"
                  disabled={!samAvailable}
                  onClick={() => onUseSamWandChange(true)}
                  title={
                    samAvailable
                      ? "Dùng Meta SlimSAM cắt chi tiết theo đường may"
                      : "SlimSAM chưa sẵn sàng trên ảnh này"
                  }
                  className={`px-2 py-1 rounded-md font-bold cursor-pointer transition disabled:opacity-40 disabled:cursor-not-allowed ${
                    useSamWand && samAvailable
                      ? "bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 shadow-2xs"
                      : "text-slate-500"
                  }`}
                >
                  SAM AI
                </button>
                <button
                  type="button"
                  onClick={() => onUseSamWandChange(false)}
                  title="Chọn vùng theo khoảng cách màu CIELAB"
                  className={`px-2 py-1 rounded-md font-bold cursor-pointer transition ${
                    !useSamWand || !samAvailable
                      ? "bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-300 shadow-2xs"
                      : "text-slate-500"
                  }`}
                >
                  Màu CIELAB
                </button>
              </div>
            )}

            {activeTool === "wand" && (
              <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-200/80 dark:bg-slate-800 border border-slate-300/60 dark:border-slate-700">
                <button
                  type="button"
                  onClick={() => onWandContiguousChange(true)}
                  className={`px-2 py-1 rounded-md font-bold cursor-pointer transition ${
                    wandContiguous
                      ? "bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-300 shadow-2xs"
                      : "text-slate-500"
                  }`}
                >
                  Liền kề
                </button>
                <button
                  type="button"
                  onClick={() => onWandContiguousChange(false)}
                  className={`px-2 py-1 rounded-md font-bold cursor-pointer transition ${
                    !wandContiguous
                      ? "bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-300 shadow-2xs"
                      : "text-slate-500"
                  }`}
                  title="Chọn tất cả pixel cùng màu trên áo (VD: chọn cả 2 sọc vai cùng lúc)"
                >
                  Cùng màu
                </button>
              </div>
            )}

            {showWandTolerance && (
              <label className="inline-flex items-center gap-1.5 font-semibold text-slate-600 dark:text-slate-300">
                <span>Độ nhạy:</span>
                <input
                  type="range"
                  min={4}
                  max={55}
                  value={wandTolerance}
                  onChange={(e) => onWandToleranceChange(Number(e.target.value))}
                  className="w-20 accent-teal-600"
                />
                <span className="font-mono font-bold text-teal-700 dark:text-teal-300 w-6">
                  {wandTolerance}
                </span>
              </label>
            )}

            {isSamPointTool && (
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`font-semibold ${
                    activeTool === "sam_exclude"
                      ? "text-rose-700 dark:text-rose-300"
                      : "text-emerald-700 dark:text-emerald-300"
                  }`}
                >
                  {samAvailable
                    ? activeTool === "sam_exclude"
                      ? "Chạm 1 điểm vào gối / tai nghe / cảnh thừa — SAM tự cắt sạch cả mảng"
                      : "Chạm 1 điểm vào góc áo bị hụt để SAM lấy lại"
                    : activeTool === "sam_exclude"
                      ? "SlimSAM chưa tải — bấm sẽ xóa nhanh theo màu lân cận"
                      : "SlimSAM chưa tải — bấm sẽ khôi phục theo màu lân cận"}
                </span>
                {samUserPoints.length > 0 && (
                  <button
                    type="button"
                    disabled={samBusy}
                    onClick={onClearSamUserPoints}
                    className="px-2 py-1 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Xóa {samUserPoints.length} điểm SAM</span>
                  </button>
                )}
              </div>
            )}

            {isBrushTool && (
              <label className="inline-flex items-center gap-1.5 font-semibold text-slate-600 dark:text-slate-300">
                <span>Cỡ cọ:</span>
                <input
                  type="range"
                  min={4}
                  max={48}
                  value={brushRadius}
                  onChange={(e) => onBrushRadiusChange(Number(e.target.value))}
                  className="w-24 accent-teal-600"
                />
                <span className="font-mono font-bold text-teal-700 dark:text-teal-300 w-8">
                  {brushRadius}px
                </span>
              </label>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1">
            {!isSamPointTool && samUserPoints.length > 0 && (
              <button
                type="button"
                disabled={samBusy}
                onClick={onClearSamUserPoints}
                title="Xóa toàn bộ điểm SAM thủ công và quay lại mặt nạ tự động"
                className="px-2 py-1 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
              >
                <Trash2 className="w-3 h-3" />
                <span>Xóa {samUserPoints.length} điểm</span>
              </button>
            )}
            <button
              type="button"
              onClick={onUndo}
              disabled={!canUndo}
              title="Hoàn tác"
              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 disabled:opacity-35 cursor-pointer hover:bg-slate-100"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onRedo}
              disabled={!canRedo}
              title="Làm lại"
              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 disabled:opacity-35 cursor-pointer hover:bg-slate-100"
            >
              <RotateCw className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onShowLayerOutlineChange(!showLayerOutline)}
              title="Hiện/ẩn viền vùng Layer đang chọn"
              className={`px-2 py-1 rounded-lg border font-bold inline-flex items-center gap-1 cursor-pointer transition ${
                showLayerOutline
                  ? "bg-teal-50 text-teal-800 border-teal-300 dark:bg-teal-950/50 dark:text-teal-300"
                  : "bg-white dark:bg-slate-900 text-slate-500 border-slate-200 dark:border-slate-700"
              }`}
            >
              <Scan className="w-3.5 h-3.5" />
              <span>Viền</span>
            </button>
            <button
              type="button"
              onClick={() => onShowOriginalChange(!showOriginal)}
              title="So sánh với ảnh gốc chưa đổi màu"
              className={`px-2 py-1 rounded-lg border font-bold inline-flex items-center gap-1 cursor-pointer transition ${
                showOriginal
                  ? "bg-amber-500 text-white border-amber-500"
                  : "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700"
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              <span>{showOriginal ? "Ảnh gốc" : "So sánh"}</span>
            </button>
            <div className="inline-flex items-center gap-0.5 ml-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-1 py-0.5">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.5, Math.round((z - 0.25) * 100) / 100))}
                className="p-0.5 hover:bg-slate-100 dark:hover:bg-slate-800 rounded cursor-pointer"
                aria-label="Thu nhỏ"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <span className="font-mono font-bold text-[10.5px] px-1 min-w-[36px] text-center">
                {Math.round(zoom * 100)}%
              </span>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(2.5, Math.round((z + 0.25) * 100) / 100))}
                className="p-0.5 hover:bg-slate-100 dark:hover:bg-slate-800 rounded cursor-pointer"
                aria-label="Phóng to"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Canvas Viewport */}
      <div
        className="relative overflow-auto flex items-center justify-center p-3 sm:p-5 min-h-[340px] sm:min-h-[460px] max-h-[72vh]"
        style={
          transparentPreview
            ? {
                backgroundImage:
                  "linear-gradient(45deg, #e2e8f0 25%, transparent 25%), linear-gradient(-45deg, #e2e8f0 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #e2e8f0 75%), linear-gradient(-45deg, transparent 75%, #e2e8f0 75%)",
                backgroundSize: "18px 18px",
                backgroundPosition: "0 0, 0 9px, 9px -9px, -9px 0px",
                backgroundColor: "#f1f5f9",
              }
            : { backgroundColor: "#ffffff" }
        }
      >
        {samBusy && (
          <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-900/90 text-white text-xs font-bold shadow-md backdrop-blur-xs">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-300" />
            <span>Meta SlimSAM đang xử lý vùng chọn...</span>
          </div>
        )}

        <div
          className="relative rounded-lg overflow-hidden select-none drop-shadow-[0_6px_18px_rgba(15,23,42,0.14)]"
          style={{
            width: `${Math.round(zoom * 100)}%`,
            maxWidth: `${Math.round(width * zoom)}px`,
          }}
        >
          <canvas
            ref={canvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={finishStroke}
            onPointerCancel={finishStroke}
            onPointerLeave={finishStroke}
            style={{ touchAction: isBrushTool ? "none" : "manipulation" }}
            className={`block w-full h-auto ${
              samBusy
                ? "cursor-wait"
                : activeTool === "wand" || isSamPointTool
                  ? "cursor-crosshair"
                  : isBrushTool
                    ? "cursor-cell"
                    : "cursor-pointer"
            }`}
          />
          <canvas
            ref={overlayRef}
            className="absolute inset-0 w-full h-full pointer-events-none"
          />
        </div>
      </div>

      {/* Footer status strip */}
      <div className="px-3 py-2 border-t border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-800/50 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-300">
        <div>
          Layer đang chọn:{" "}
          <b className="text-teal-700 dark:text-teal-300">{activeLayerName}</b>
          <span className="text-slate-400 mx-1.5">·</span>
          <span className="font-mono">
            {width}×{height}px
          </span>
          {samAvailable && (
            <>
              <span className="text-slate-400 mx-1.5">·</span>
              <span className="font-bold text-indigo-700 dark:text-indigo-300">SlimSAM sẵn sàng</span>
            </>
          )}
        </div>
        <div className="text-slate-500 dark:text-slate-400">
          {activeTool === "wand"
            ? useSamWand && samAvailable && wandContiguous
              ? "Chạm vào sọc vai, bo cổ hoặc logo — SAM AI tự cắt sát đường may"
              : "Chạm vào chi tiết trên áo để gán vào Layer đang chọn"
            : activeTool === "sam_exclude"
              ? "Chạm 1 điểm vào vật thể thừa để SAM cắt sạch"
              : activeTool === "sam_include"
                ? "Chạm 1 điểm vào phần áo bị thiếu để SAM khôi phục"
                : activeTool === "brush"
                  ? "Kéo giữ để tô thêm vùng vào Layer đang chọn"
                  : activeTool === "erase_to_body"
                    ? "Kéo giữ để trả vùng nhầm về Thân & Tay"
                    : activeTool === "bg_erase"
                      ? "Kéo giữ hoặc bấm vào bóng xám / nền thừa để xóa sạch"
                      : "Kéo giữ hoặc bấm vào phần áo bị lẹm mất để khôi phục lại"}
        </div>
      </div>
    </div>
  );
}
