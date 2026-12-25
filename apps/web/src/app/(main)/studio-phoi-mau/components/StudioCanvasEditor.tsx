"use client";

import { useEffect, useRef, useState } from "react";
import {
  MousePointerClick,
  PlusSquare,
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
  Hand,
  Box,
  Image as ImageIcon,
  Maximize2,
} from "lucide-react";
import {
  mapFullFramePointToGarment,
  type GarmentLayer,
  type NormalizedCropRect,
} from "@/lib/studio-phoi-mau-engine";
import type { SamPromptPoint } from "@/lib/garment-ai-segmenter";
import { Studio3DCanvas } from "./Studio3DCanvas";

export type StudioToolMode =
  | "pick"
  | "split_new"
  | "wand"
  | "brush"
  | "erase_to_body"
  | "sam_exclude"
  | "sam_include"
  | "bg_erase"
  | "bg_restore"
  | "pan";

interface StudioCanvasEditorProps {
  width: number;
  height: number;
  sourceRgba: Uint8ClampedArray;
  renderedRgba: Uint8ClampedArray;
  layerMap: Int16Array;
  layers: GarmentLayer[];
  activeLayerIndex: number;
  highlightedLayerIndex: number | null;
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
  viewMode: "2d" | "3d";
  onViewModeChange: (mode: "2d" | "3d") => void;
  showOriginalBg: boolean;
  onShowOriginalBgChange: (v: boolean) => void;
  originalBgComposite?: {
    width: number;
    height: number;
    rgba: Uint8ClampedArray;
    fullOrigRgba: Uint8ClampedArray;
    cropBox: NormalizedCropRect | null;
  } | null;
  backWidth?: number;
  backHeight?: number;
  backRenderedRgba?: Uint8ClampedArray;
  hasCustomBackPhoto?: boolean;
  onUploadBackPhoto?: (file: File) => void;
  onClearCustomBackPhoto?: () => void;
}

const PRIMARY_TOOLS: {
  key: StudioToolMode;
  label: string;
  title: string;
  icon: typeof Wand2;
}[] = [
  {
    key: "pick",
    label: "Chọn để phối màu",
    title: "Chế độ an toàn: chỉ & bấm vào từng phần áo để chọn đúng layer, sau đó chọn màu Kho Vải bên phải (không sợ bấm nhầm đè mất layer)",
    icon: MousePointerClick,
  },
  {
    key: "split_new",
    label: "Tách chi tiết mới",
    title: "Bấm vào bo tay, sọc vai, túi hoặc chi tiết chưa tách riêng để tách thành Layer mới ngay",
    icon: PlusSquare,
  },
  {
    key: "wand",
    label: "Gán vào layer",
    title: "Bấm vào vùng khác để gộp vào Layer đang chọn ở bảng bên phải",
    icon: Wand2,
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
];

const MASK_TOOLS: {
  key: StudioToolMode;
  label: string;
  title: string;
  icon: typeof Wand2;
}[] = [
  {
    key: "sam_exclude",
    label: "SAM Cắt thừa (-)",
    title: "Chạm 1 điểm vào gối, tai nghe, vali hoặc cảnh thừa — Meta SlimSAM cắt sạch cả mảng",
    icon: MinusCircle,
  },
  {
    key: "sam_include",
    label: "SAM Giữ thêm (+)",
    title: "Chạm 1 điểm vào phần áo/quần bị lẹm mất — Meta SlimSAM khôi phục lại",
    icon: PlusCircle,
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
  {
    key: "pan",
    label: "Kéo ảnh",
    title: "Kéo giữ để di chuyển ảnh khi đã zoom cận (hoặc giữ phím Space)",
    icon: Hand,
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
  highlightedLayerIndex,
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
  viewMode,
  onViewModeChange,
  showOriginalBg,
  onShowOriginalBgChange,
  originalBgComposite,
  backWidth,
  backHeight,
  backRenderedRgba,
  hasCustomBackPhoto,
  onUploadBackPhoto,
  onClearCustomBackPhoto,
}: StudioCanvasEditorProps) {
  const isBgCompositeActive =
    showOriginalBg && Boolean(originalBgComposite) && viewMode === "2d";
  const displayWidth =
    isBgCompositeActive && originalBgComposite ? originalBgComposite.width : width;
  const displayHeight =
    isBgCompositeActive && originalBgComposite ? originalBgComposite.height : height;
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const overlayRef = useRef<HTMLCanvasElement | null>(null);
  const drawingPointsRef = useRef<{ x: number; y: number }[]>([]);
  const isPointerDownRef = useRef(false);
  const panDragRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    scrollLeft: number;
    scrollTop: number;
  }>({ active: false, startX: 0, startY: 0, scrollLeft: 0, scrollTop: 0 });

  const [zoom, setZoom] = useState(1);
  const [spacePressed, setSpacePressed] = useState(false);
  const [hoveredLayerIndex, setHoveredLayerIndex] = useState<number | null>(null);

  // Track Spacebar for quick temporary drag-panning when zoomed in
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.code === "Space" && !e.repeat) {
        e.preventDefault();
        setSpacePressed(true);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === "Space") setSpacePressed(false);
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, []);

  // Non-passive mouse-wheel zoom up to 500% without scrolling page
  useEffect(() => {
    const el = viewportRef.current;
    if (!el || viewMode !== "2d") return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
      setZoom((prev) => {
        const next = Math.max(0.5, Math.min(5.0, Math.round(prev * factor * 100) / 100));
        return next;
      });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [viewMode]);

  // Paint main preview pixels
  useEffect(() => {
    if (viewMode !== "2d") return;
    const canvas = canvasRef.current;
    if (!canvas || displayWidth <= 0 || displayHeight <= 0) return;
    canvas.width = displayWidth;
    canvas.height = displayHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const src =
      isBgCompositeActive && originalBgComposite
        ? showOriginal
          ? originalBgComposite.fullOrigRgba
          : originalBgComposite.rgba
        : showOriginal
          ? sourceRgba
          : renderedRgba;
    if (src.length !== displayWidth * displayHeight * 4) return;
    const copy = new Uint8ClampedArray(src.length);
    copy.set(src);
    ctx.putImageData(new ImageData(copy, displayWidth, displayHeight), 0, 0);
  }, [
    displayWidth,
    displayHeight,
    isBgCompositeActive,
    originalBgComposite,
    sourceRgba,
    renderedRgba,
    showOriginal,
    viewMode,
  ]);

  // Determine which layer to outline live on overlay
  const previewLayerIndex =
    highlightedLayerIndex !== null && highlightedLayerIndex >= 0 && highlightedLayerIndex < layers.length
      ? highlightedLayerIndex
      : activeTool === "pick" && hoveredLayerIndex !== null && hoveredLayerIndex < layers.length
        ? hoveredLayerIndex
        : showLayerOutline && activeLayerIndex >= 0 && activeLayerIndex < layers.length
          ? activeLayerIndex
          : null;

  // Paint crisp luminous outline for hovered/active layer + SAM interactive prompt pins
  useEffect(() => {
    if (viewMode !== "2d") return;
    const overlay = overlayRef.current;
    if (!overlay || displayWidth <= 0 || displayHeight <= 0) return;
    overlay.width = displayWidth;
    overlay.height = displayHeight;
    const ctx = overlay.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, displayWidth, displayHeight);

    if (previewLayerIndex !== null && !showOriginal && width > 0 && height > 0) {
      const isHoverHighlight =
        highlightedLayerIndex === previewLayerIndex ||
        (activeTool === "pick" && hoveredLayerIndex === previewLayerIndex);
      const img = ctx.createImageData(displayWidth, displayHeight);
      const data = img.data;

      if (isBgCompositeActive && originalBgComposite) {
        const crop = originalBgComposite.cropBox;
        const sx = crop ? Math.max(0, Math.floor(crop.x0 * displayWidth)) : 0;
        const sy = crop ? Math.max(0, Math.floor(crop.y0 * displayHeight)) : 0;
        const sw = crop
          ? Math.max(1, Math.min(displayWidth - sx, Math.ceil((crop.x1 - crop.x0) * displayWidth)))
          : displayWidth;
        const sh = crop
          ? Math.max(1, Math.min(displayHeight - sy, Math.ceil((crop.y1 - crop.y0) * displayHeight)))
          : displayHeight;

        for (let fy = sy; fy < sy + sh; fy++) {
          for (let fx = sx; fx < sx + sw; fx++) {
            const mapped = mapFullFramePointToGarment(
              fx,
              fy,
              displayWidth,
              displayHeight,
              width,
              height,
              crop
            );
            if (!mapped) continue;
            if (mapped.x <= 0 || mapped.x >= width - 1 || mapped.y <= 0 || mapped.y >= height - 1) {
              continue;
            }
            const gIdx = mapped.y * width + mapped.x;
            if (layerMap[gIdx] !== previewLayerIndex) continue;
            const isEdge =
              layerMap[gIdx - 1] !== previewLayerIndex ||
              layerMap[gIdx + 1] !== previewLayerIndex ||
              layerMap[gIdx - width] !== previewLayerIndex ||
              layerMap[gIdx + width] !== previewLayerIndex;
            const o = (fy * displayWidth + fx) * 4;
            if (isEdge) {
              data[o] = isHoverHighlight ? 6 : 15;
              data[o + 1] = isHoverHighlight ? 182 : 118;
              data[o + 2] = isHoverHighlight ? 212 : 110;
              data[o + 3] = 245;
            } else {
              data[o] = isHoverHighlight ? 34 : 20;
              data[o + 1] = isHoverHighlight ? 211 : 184;
              data[o + 2] = isHoverHighlight ? 238 : 166;
              data[o + 3] = isHoverHighlight ? 68 : 44;
            }
          }
        }
      } else {
        for (let y = 1; y < height - 1; y++) {
          for (let x = 1; x < width - 1; x++) {
            const idx = y * width + x;
            if (layerMap[idx] !== previewLayerIndex) continue;
            const isEdge =
              layerMap[idx - 1] !== previewLayerIndex ||
              layerMap[idx + 1] !== previewLayerIndex ||
              layerMap[idx - width] !== previewLayerIndex ||
              layerMap[idx + width] !== previewLayerIndex;
            const o = idx * 4;
            if (isEdge) {
              data[o] = isHoverHighlight ? 6 : 15;
              data[o + 1] = isHoverHighlight ? 182 : 118;
              data[o + 2] = isHoverHighlight ? 212 : 110;
              data[o + 3] = 245;
            } else {
              data[o] = isHoverHighlight ? 34 : 20;
              data[o + 1] = isHoverHighlight ? 211 : 184;
              data[o + 2] = isHoverHighlight ? 238 : 166;
              data[o + 3] = isHoverHighlight ? 68 : 44;
            }
          }
        }
      }
      ctx.putImageData(img, 0, 0);
    }

    // Draw interactive SAM prompt marker pins (mapped back to full-frame when Nền gốc is active)
    if (samUserPoints.length > 0 && width > 0 && height > 0) {
      const pinRadius = Math.max(7, Math.round(Math.max(displayWidth, displayHeight) * 0.014));
      const strokeW = Math.max(2, Math.round(pinRadius * 0.25));
      const crop = isBgCompositeActive && originalBgComposite ? originalBgComposite.cropBox : null;
      const sx = crop ? Math.max(0, Math.floor(crop.x0 * displayWidth)) : 0;
      const sy = crop ? Math.max(0, Math.floor(crop.y0 * displayHeight)) : 0;
      const sw = crop
        ? Math.max(1, Math.min(displayWidth - sx, Math.ceil((crop.x1 - crop.x0) * displayWidth)))
        : displayWidth;
      const sh = crop
        ? Math.max(1, Math.min(displayHeight - sy, Math.ceil((crop.y1 - crop.y0) * displayHeight)))
        : displayHeight;

      for (const pt of samUserPoints) {
        const px = isBgCompositeActive ? sx + ((pt.x + 0.5) / width) * sw : pt.x;
        const py = isBgCompositeActive ? sy + ((pt.y + 0.5) / height) * sh : pt.y;
        const isPositive = pt.label === 1;
        ctx.save();
        ctx.beginPath();
        ctx.arc(px, py, pinRadius, 0, Math.PI * 2);
        ctx.fillStyle = isPositive ? "#059669" : "#e11d48";
        ctx.fill();
        ctx.lineWidth = strokeW;
        ctx.strokeStyle = "#ffffff";
        ctx.stroke();

        const half = pinRadius * 0.48;
        ctx.beginPath();
        ctx.lineWidth = strokeW;
        ctx.lineCap = "round";
        ctx.strokeStyle = "#ffffff";
        ctx.moveTo(px - half, py);
        ctx.lineTo(px + half, py);
        if (isPositive) {
          ctx.moveTo(px, py - half);
          ctx.lineTo(px, py + half);
        }
        ctx.stroke();
        ctx.restore();
      }
    }
  }, [
    width,
    height,
    displayWidth,
    displayHeight,
    isBgCompositeActive,
    originalBgComposite,
    layerMap,
    previewLayerIndex,
    highlightedLayerIndex,
    hoveredLayerIndex,
    activeTool,
    showOriginal,
    samUserPoints,
    viewMode,
  ]);

  const toCanvasCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: -1, y: -1 };
    const rect = canvas.getBoundingClientRect();
    const dx = Math.round(((e.clientX - rect.left) / Math.max(1, rect.width)) * displayWidth);
    const dy = Math.round(((e.clientY - rect.top) / Math.max(1, rect.height)) * displayHeight);
    if (isBgCompositeActive && originalBgComposite) {
      const mapped = mapFullFramePointToGarment(
        dx,
        dy,
        displayWidth,
        displayHeight,
        width,
        height,
        originalBgComposite.cropBox
      );
      return mapped ?? { x: -1, y: -1 };
    }
    return {
      x: Math.max(0, Math.min(width - 1, dx)),
      y: Math.max(0, Math.min(height - 1, dy)),
    };
  };

  const isBrushTool =
    activeTool === "brush" ||
    activeTool === "erase_to_body" ||
    activeTool === "bg_erase" ||
    activeTool === "bg_restore";
  const isWandLikeTool = activeTool === "wand" || activeTool === "split_new";
  const isSamPointTool = activeTool === "sam_exclude" || activeTool === "sam_include";
  const isPanMode = activeTool === "pan" || spacePressed;

  const getBrushPreviewColor = () => {
    if (activeTool === "bg_erase" || activeTool === "erase_to_body") {
      return "rgba(244,63,94,0.42)";
    }
    if (activeTool === "bg_restore") {
      return "rgba(16,185,129,0.42)";
    }
    return "rgba(20,184,166,0.45)";
  };

  const handleViewportPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (viewMode !== "2d") return;
    if (isPanMode || e.button === 1) {
      const vp = viewportRef.current;
      if (!vp) return;
      e.preventDefault();
      panDragRef.current = {
        active: true,
        startX: e.clientX,
        startY: e.clientY,
        scrollLeft: vp.scrollLeft,
        scrollTop: vp.scrollTop,
      };
      e.currentTarget.setPointerCapture(e.pointerId);
    }
  };

  const handleViewportPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!panDragRef.current.active) return;
    const vp = viewportRef.current;
    if (!vp) return;
    vp.scrollLeft = panDragRef.current.scrollLeft - (e.clientX - panDragRef.current.startX);
    vp.scrollTop = panDragRef.current.scrollTop - (e.clientY - panDragRef.current.startY);
  };

  const handleViewportPointerUp = () => {
    panDragRef.current.active = false;
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (isPanMode || e.button === 1 || samBusy) return;
    if (e.button !== 0 && e.pointerType === "mouse") return;
    const pt = toCanvasCoords(e);
    if (pt.x < 0 || pt.y < 0) return;
    if (isBrushTool) {
      e.currentTarget.setPointerCapture(e.pointerId);
      isPointerDownRef.current = true;
      drawingPointsRef.current = [pt];
      if (!isBgCompositeActive) {
        const ov = overlayRef.current?.getContext("2d");
        if (ov) {
          ov.fillStyle = getBrushPreviewColor();
          ov.beginPath();
          ov.arc(pt.x, pt.y, brushRadius, 0, Math.PI * 2);
          ov.fill();
        }
      }
    } else {
      onCanvasClick(pt.x, pt.y);
    }
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (isPanMode || panDragRef.current.active) return;
    const pt = toCanvasCoords(e);
    if (pt.x < 0 || pt.y < 0) {
      if (hoveredLayerIndex !== null) setHoveredLayerIndex(null);
      return;
    }
    if (isPointerDownRef.current && isBrushTool) {
      const pts = drawingPointsRef.current;
      const last = pts[pts.length - 1];
      if (last && Math.hypot(pt.x - last.x, pt.y - last.y) < 2) return;
      pts.push(pt);
      if (!isBgCompositeActive) {
        const ov = overlayRef.current?.getContext("2d");
        if (ov) {
          ov.fillStyle = getBrushPreviewColor();
          ov.beginPath();
          ov.arc(pt.x, pt.y, brushRadius, 0, Math.PI * 2);
          ov.fill();
        }
      }
      return;
    }

    if (activeTool === "pick" && width > 0 && height > 0) {
      const lid = layerMap[pt.y * width + pt.x];
      const nextHover = lid >= 0 && lid < layers.length ? lid : null;
      if (nextHover !== hoveredLayerIndex) setHoveredLayerIndex(nextHover);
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
  const hoveredLayer = hoveredLayerIndex !== null ? layers[hoveredLayerIndex] : null;
  const showWandTolerance =
    isWandLikeTool && (!useSamWand || !samAvailable || !wandContiguous);

  const renderToolBtn = (tool: (typeof PRIMARY_TOOLS)[number]) => {
    const Icon = tool.icon;
    const active = activeTool === tool.key && viewMode === "2d";
    const isExclude = tool.key === "sam_exclude";
    const isInclude = tool.key === "sam_include";
    const isPick = tool.key === "pick";
    const isSplit = tool.key === "split_new";
    const activeClass = isExclude
      ? "bg-rose-600 text-white border-rose-600 shadow-xs"
      : isInclude
        ? "bg-emerald-600 text-white border-emerald-600 shadow-xs"
        : isPick
          ? "bg-cyan-700 text-white border-cyan-700 shadow-xs"
          : isSplit
            ? "bg-indigo-600 text-white border-indigo-600 shadow-xs"
            : "bg-teal-700 text-white border-teal-700 shadow-xs";

    return (
      <button
        key={tool.key}
        type="button"
        title={tool.title}
        onClick={() => {
          onViewModeChange("2d");
          onToolChange(tool.key);
        }}
        className={`min-h-[34px] inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11.5px] font-bold border transition cursor-pointer whitespace-nowrap shrink-0 ${
          active
            ? activeClass
            : "bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-teal-50 dark:hover:bg-teal-950/30"
        }`}
      >
        <Icon className="w-3.5 h-3.5 shrink-0" />
        <span>{tool.label}</span>
      </button>
    );
  };

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-xs overflow-hidden flex flex-col">
      {/* Tool Rail + 2D/3D Mode Switch */}
      <div className="p-2.5 sm:p-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-800/50 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="tab-scroll-mobile items-center gap-1.5 pb-0.5 flex-1 min-w-0">
            {PRIMARY_TOOLS.map(renderToolBtn)}
          </div>

          {/* Crisp 2D / 3D Switch */}
          <div className="inline-flex items-center p-0.5 rounded-xl bg-slate-200/90 dark:bg-slate-800 border border-slate-300/70 dark:border-slate-700 shrink-0">
            <button
              type="button"
              onClick={() => onViewModeChange("2d")}
              className={`px-2.5 py-1.5 rounded-lg text-[11.5px] font-black inline-flex items-center gap-1 cursor-pointer transition ${
                viewMode === "2d"
                  ? "bg-white dark:bg-slate-900 text-teal-800 dark:text-teal-300 shadow-xs"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              <ImageIcon className="w-3.5 h-3.5" />
              <span>2D</span>
            </button>
            <button
              type="button"
              onClick={() => onViewModeChange("3d")}
              className={`px-2.5 py-1.5 rounded-lg text-[11.5px] font-black inline-flex items-center gap-1 cursor-pointer transition ${
                viewMode === "3d"
                  ? "bg-indigo-600 text-white shadow-xs"
                  : "text-slate-600 dark:text-slate-300 hover:text-indigo-700"
              }`}
            >
              <Box className="w-3.5 h-3.5" />
              <span>Xoay 3D</span>
            </button>
          </div>
        </div>

        {/* Secondary Mask & Pan Tools (only shown in 2D) */}
        {viewMode === "2d" && (
          <div className="tab-scroll-mobile items-center gap-1.5 pb-0.5 pt-1 border-t border-slate-200/70 dark:border-slate-700/70">
            <span className="text-[10px] font-black uppercase tracking-wide text-slate-400 mr-1 shrink-0">
              Sửa nền &amp; kéo:
            </span>
            {MASK_TOOLS.map(renderToolBtn)}
          </div>
        )}

        {/* Contextual Controls (2D only) */}
        {viewMode === "2d" && (
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] pt-0.5">
            <div className="flex flex-wrap items-center gap-2">
              {activeTool === "pick" && (
                <span className="font-semibold text-cyan-800 dark:text-cyan-300">
                  Chế độ an toàn: rê chuột để xem vùng chi tiết, bấm để chọn rồi chọn màu Kho Vải bên phải.
                </span>
              )}

              {isWandLikeTool && (
                <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-200/80 dark:bg-slate-800 border border-slate-300/60 dark:border-slate-700">
                  <button
                    type="button"
                    disabled={!samAvailable}
                    onClick={() => onUseSamWandChange(true)}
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

              {isWandLikeTool && (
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
                <span
                  className={`font-semibold ${
                    activeTool === "sam_exclude"
                      ? "text-rose-700 dark:text-rose-300"
                      : "text-emerald-700 dark:text-emerald-300"
                  }`}
                >
                  {activeTool === "sam_exclude"
                    ? "Chạm 1 điểm vào gối / tai nghe / cảnh thừa — SAM cắt bỏ cục bộ"
                    : "Chạm 1 điểm vào góc áo bị hụt để SAM khôi phục cục bộ"}
                </span>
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
              {samUserPoints.length > 0 && (
                <button
                  type="button"
                  disabled={samBusy}
                  onClick={onClearSamUserPoints}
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
                onClick={() => onShowOriginalBgChange(!showOriginalBg)}
                title="Bật để hiển thị lại toàn bộ nền & người mẫu gốc kèm chiếc áo đã đổi màu Kho Vải"
                className={`px-2 py-1 rounded-lg border font-bold inline-flex items-center gap-1 cursor-pointer transition ${
                  showOriginalBg
                    ? "bg-emerald-600 text-white border-emerald-600 shadow-xs"
                    : "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-emerald-400"
                }`}
              >
                <ImageIcon className="w-3.5 h-3.5" />
                <span>{showOriginalBg ? "Hiện nền gốc" : "Nền gốc"}</span>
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
                <span
                  title="Lăn chuột trên ảnh để zoom cận từ 50% đến 500%"
                  className="font-mono font-bold text-[10.5px] px-1 min-w-[40px] text-center"
                >
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(5.0, Math.round((z + 0.25) * 100) / 100))}
                  className="p-0.5 hover:bg-slate-100 dark:hover:bg-slate-800 rounded cursor-pointer"
                  aria-label="Phóng to"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setZoom(1)}
                  title="Vừa khung (100%)"
                  className="p-0.5 hover:bg-slate-100 dark:hover:bg-slate-800 rounded cursor-pointer text-slate-500"
                  aria-label="Vừa khung"
                >
                  <Maximize2 className="w-3 h-3" />
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Main Viewport: 2D Editor or Interactive WebGL 3D Viewer */}
      {viewMode === "3d" ? (
        <Studio3DCanvas
          width={width}
          height={height}
          renderedRgba={renderedRgba}
          backWidth={backWidth}
          backHeight={backHeight}
          backRenderedRgba={backRenderedRgba}
          hasCustomBackPhoto={hasCustomBackPhoto}
          onUploadBackPhoto={onUploadBackPhoto}
          onClearCustomBackPhoto={onClearCustomBackPhoto}
        />
      ) : (
        <div
          ref={viewportRef}
          onPointerDown={handleViewportPointerDown}
          onPointerMove={handleViewportPointerMove}
          onPointerUp={handleViewportPointerUp}
          onPointerCancel={handleViewportPointerUp}
          onPointerLeave={() => {
            handleViewportPointerUp();
            setHoveredLayerIndex(null);
          }}
          className={`relative overflow-auto flex items-center justify-center p-3 sm:p-5 min-h-[360px] sm:min-h-[480px] max-h-[72vh] ${
            isPanMode ? "cursor-grab active:cursor-grabbing" : ""
          }`}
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
            <div className="sticky top-2 z-20 mx-auto -mb-10 w-fit inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-900/90 text-white text-xs font-bold shadow-md backdrop-blur-xs">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-300" />
              <span>Meta SlimSAM đang xử lý vùng chọn...</span>
            </div>
          )}

          {activeTool === "pick" && hoveredLayer && !showOriginal && (
            <div className="pointer-events-none fixed sm:absolute top-3 left-3 z-20 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-900/85 text-white text-[11px] font-bold shadow-md">
              <span
                className="w-2.5 h-2.5 rounded-full border border-white/70 shrink-0"
                style={{ backgroundColor: hoveredLayer.previewColor }}
              />
              <span>
                Đang chỉ: <b className="text-cyan-300">{hoveredLayer.name}</b>
                {hoveredLayer.locked ? " (Đang khóa gốc)" : " · Bấm để chọn & đổi màu"}
              </span>
            </div>
          )}

          <div
            className="relative rounded-lg overflow-hidden select-none drop-shadow-[0_6px_18px_rgba(15,23,42,0.14)] shrink-0"
            style={{
              width: `${Math.round(zoom * 100)}%`,
              maxWidth: `${Math.round(displayWidth * zoom)}px`,
            }}
          >
            <canvas
              ref={canvasRef}
              onPointerDown={handleCanvasPointerDown}
              onPointerMove={handleCanvasPointerMove}
              onPointerUp={finishStroke}
              onPointerCancel={finishStroke}
              onPointerLeave={finishStroke}
              style={{
                touchAction: isBrushTool || isPanMode ? "none" : "manipulation",
                imageRendering: zoom >= 3.5 ? "pixelated" : "auto",
              }}
              className={`block w-full h-auto ${
                isPanMode
                  ? "cursor-grab active:cursor-grabbing"
                  : samBusy
                    ? "cursor-wait"
                    : activeTool === "pick"
                      ? "cursor-pointer"
                      : isWandLikeTool || isSamPointTool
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
      )}

      {/* Footer status strip */}
      <div className="px-3 py-2 border-t border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-800/50 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-300">
        <div>
          Layer đang chọn:{" "}
          <b className="text-teal-700 dark:text-teal-300">{activeLayerName}</b>
          <span className="text-slate-400 mx-1.5">·</span>
          <span className="font-mono">
            {displayWidth}×{displayHeight}px
          </span>
          {isBgCompositeActive && (
            <>
              <span className="text-slate-400 mx-1.5">·</span>
              <span className="font-bold text-emerald-700 dark:text-emerald-300">
                Đang ghép lên nền gốc ({displayWidth}×{displayHeight}px)
              </span>
            </>
          )}
          {samAvailable && viewMode === "2d" && (
            <>
              <span className="text-slate-400 mx-1.5">·</span>
              <span className="font-bold text-indigo-700 dark:text-indigo-300">SlimSAM sẵn sàng</span>
            </>
          )}
        </div>
        <div className="text-slate-500 dark:text-slate-400">
          {viewMode === "3d"
            ? "Kéo xoay 3D · Lăn chuột zoom · Đổi màu Kho Vải cập nhật trực tiếp"
            : "Lăn chuột để zoom 50–500% · Giữ Space + kéo để di chuyển ảnh"}
        </div>
      </div>
    </div>
  );
}
