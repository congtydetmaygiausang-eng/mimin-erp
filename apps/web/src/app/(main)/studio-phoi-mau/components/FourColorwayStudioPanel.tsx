"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Copy,
  Download,
  FileCode2,
  Grid2x2,
  Sparkles,
  Image as ImageIcon,
  CheckCircle2,
  AlertTriangle,
} from "lucide-react";
import { toast } from "sonner";
import type { StudioFabricSwatch } from "@/lib/fabric-color-palette";
import {
  compositeRecoloredGarmentOnOriginal,
  exportLayersToCorelSvg,
  recolorGarment25D,
  type ColorwaySlot,
  type FabricWeaveType,
  type GarmentLayer,
  type NormalizedCropRect,
} from "@/lib/studio-phoi-mau-engine";

interface FourColorwayStudioPanelProps {
  width: number;
  height: number;
  sourceRgba: Uint8ClampedArray;
  fgMask: Uint8Array;
  layerMap: Int16Array;
  layers: GarmentLayer[];
  fabricCatalog: StudioFabricSwatch[];
  colorways: ColorwaySlot[];
  activeColorwayIndex: number;
  onSelectColorway: (idx: number) => void;
  onUpdateColorwayTitle: (idx: number, title: string) => void;
  onAutoPairContrasts: () => void;
  shadingStrength: number;
  weave: FabricWeaveType;
  weaveIntensity: number;
  productCode: string;
  onProductCodeChange: (v: string) => void;
  brandName: string;
  onBrandNameChange: (v: string) => void;
  exportBg: "white" | "transparent" | "original";
  onExportBgChange: (v: "white" | "transparent" | "original") => void;
  originalBgFrame?: {
    rgba: Uint8ClampedArray;
    width: number;
    height: number;
    cropBox: NormalizedCropRect | null;
  } | null;
  resolveAssignmentHex: (codeOrHex: string | undefined) => string | undefined;
  resolveAssignmentSwatch: (codeOrHex: string | undefined) => StudioFabricSwatch | undefined;
}

function ColorwayPreviewCanvas({
  width,
  height,
  rgba,
  transparentBg,
}: {
  width: number;
  height: number;
  rgba: Uint8ClampedArray;
  transparentBg: boolean;
}) {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || width <= 0 || height <= 0 || rgba.length !== width * height * 4) return;
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const copy = new Uint8ClampedArray(rgba.length);
    copy.set(rgba);
    ctx.putImageData(new ImageData(copy, width, height), 0, 0);
  }, [width, height, rgba]);

  return (
    <div
      className="relative aspect-square w-full rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 flex items-center justify-center p-2"
      style={
        transparentBg
          ? {
              backgroundImage:
                "linear-gradient(45deg, #e2e8f0 25%, transparent 25%), linear-gradient(-45deg, #e2e8f0 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #e2e8f0 75%), linear-gradient(-45deg, transparent 75%, #e2e8f0 75%)",
              backgroundSize: "14px 14px",
              backgroundPosition: "0 0, 0 7px, 7px -7px, -7px 0px",
              backgroundColor: "#f8fafc",
            }
          : { backgroundColor: "#ffffff" }
      }
    >
      <canvas ref={ref} className="max-w-full max-h-full w-auto h-auto object-contain" />
    </div>
  );
}

function triggerDownload(url: string, filename: string) {
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export function FourColorwayStudioPanel({
  width,
  height,
  sourceRgba,
  fgMask,
  layerMap,
  layers,
  colorways,
  activeColorwayIndex,
  onSelectColorway,
  onUpdateColorwayTitle,
  onAutoPairContrasts,
  shadingStrength,
  weave,
  weaveIntensity,
  productCode,
  onProductCodeChange,
  brandName,
  onBrandNameChange,
  exportBg,
  onExportBgChange,
  originalBgFrame,
  resolveAssignmentHex,
  resolveAssignmentSwatch,
}: FourColorwayStudioPanelProps) {
  const [exporting, setExporting] = useState(false);

  const useOriginalBgExport = exportBg === "original" && Boolean(originalBgFrame);
  const renderW = useOriginalBgExport && originalBgFrame ? originalBgFrame.width : width;
  const renderH = useOriginalBgExport && originalBgFrame ? originalBgFrame.height : height;

  const renderedColorways = useMemo(() => {
    const bgHex = exportBg === "white" ? "#FFFFFF" : null;
    return colorways.map((cw) => {
      const hexMap: Record<string, string | null> = {};
      for (const layer of layers) {
        hexMap[layer.id] = resolveAssignmentHex(cw.assignments[layer.id]) ?? null;
      }
      const garmentRgba = recolorGarment25D(
        sourceRgba,
        fgMask,
        layerMap,
        layers,
        hexMap,
        width,
        height,
        {
          shadingStrength,
          weave,
          weaveIntensity,
          backgroundHex: useOriginalBgExport ? null : bgHex,
        }
      );
      const rgba =
        useOriginalBgExport && originalBgFrame
          ? compositeRecoloredGarmentOnOriginal(
              originalBgFrame.rgba,
              originalBgFrame.width,
              originalBgFrame.height,
              garmentRgba,
              fgMask,
              width,
              height,
              originalBgFrame.cropBox
            )
          : garmentRgba;
      return { cw, hexMap, rgba };
    });
  }, [
    colorways,
    layers,
    sourceRgba,
    fgMask,
    layerMap,
    width,
    height,
    shadingStrength,
    weave,
    weaveIntensity,
    exportBg,
    useOriginalBgExport,
    originalBgFrame,
    resolveAssignmentHex,
  ]);

  const handleExportSinglePng = () => {
    const active = renderedColorways[activeColorwayIndex];
    if (!active) return;
    const canvas = document.createElement("canvas");
    canvas.width = renderW;
    canvas.height = renderH;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const copy = new Uint8ClampedArray(active.rgba.length);
    copy.set(active.rgba);
    ctx.putImageData(new ImageData(copy, renderW, renderH), 0, 0);
    const code = (productCode || "MAU").trim().replace(/\s+/g, "-");
    const cwSlug = active.cw.title.trim().replace(/\s+/g, "-").toLowerCase();
    triggerDownload(canvas.toDataURL("image/png"), `${code}-${cwSlug}.png`);
    toast.success(`Đã tải ảnh PNG: ${active.cw.title}`);
  };

  const handleExportGridPng = () => {
    setExporting(true);
    try {
      const SIZE = 2000;
      const outCanvas = document.createElement("canvas");
      outCanvas.width = SIZE;
      outCanvas.height = SIZE;
      const ctx = outCanvas.getContext("2d");
      if (!ctx) return;

      if (exportBg !== "transparent") {
        ctx.fillStyle = "#F8FAFC";
        ctx.fillRect(0, 0, SIZE, SIZE);
      }

      // Header band
      ctx.fillStyle = "#0F172A";
      ctx.font = "900 44px Inter, Arial, sans-serif";
      ctx.textAlign = "left";
      ctx.fillText((brandName || "POLOMIMIN").toUpperCase(), 72, 92);

      const codeText = (productCode || "07").trim();
      ctx.fillStyle = "#0F766E";
      ctx.fillRect(SIZE - 260, 42, 188, 66);
      ctx.fillStyle = "#FFFFFF";
      ctx.font = "900 38px Inter, Arial, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(`MÃ ${codeText}`, SIZE - 166, 88);

      // 2x2 cards
      const padX = 72;
      const topY = 140;
      const gap = 36;
      const cellW = (SIZE - padX * 2 - gap) / 2;
      const cellH = (SIZE - topY - 72 - gap) / 2;

      const tmp = document.createElement("canvas");
      tmp.width = renderW;
      tmp.height = renderH;
      const tCtx = tmp.getContext("2d");
      if (!tCtx) return;

      renderedColorways.slice(0, 4).forEach((entry, idx) => {
        const col = idx % 2;
        const row = Math.floor(idx / 2);
        const x = padX + col * (cellW + gap);
        const y = topY + row * (cellH + gap);

        // Card container
        ctx.fillStyle = exportBg !== "transparent" ? "#FFFFFF" : "rgba(255,255,255,0.02)";
        ctx.strokeStyle = "#E2E8F0";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.roundRect(x, y, cellW, cellH, 28);
        ctx.fill();
        if (exportBg !== "transparent") ctx.stroke();

        // Draw garment centered inside cell
        const copy = new Uint8ClampedArray(entry.rgba.length);
        copy.set(entry.rgba);
        tCtx.putImageData(new ImageData(copy, renderW, renderH), 0, 0);

        const availW = cellW - 80;
        const availH = cellH - 130;
        const scale = Math.min(availW / renderW, availH / renderH);
        const dw = renderW * scale;
        const dh = renderH * scale;
        const dx = x + (cellW - dw) / 2;
        const dy = y + 28 + (availH - dh) / 2;
        ctx.drawImage(tmp, dx, dy, dw, dh);

        // Index badge
        ctx.fillStyle = "#0F172A";
        ctx.beginPath();
        ctx.arc(x + 48, y + 48, 24, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#FFFFFF";
        ctx.font = "800 26px Inter, Arial, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(String(idx + 1), x + 48, y + 57);

        // Caption
        ctx.fillStyle = "#0F172A";
        ctx.font = "800 32px Inter, Arial, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(entry.cw.title || `Màu ${idx + 1}`, x + cellW / 2, y + cellH - 42);
      });

      const fileCode = codeText.replace(/\s+/g, "-");
      triggerDownload(outCanvas.toDataURL("image/png"), `${(brandName || "POLOMIMIN").toUpperCase()}-${fileCode}-4-MAU.png`);
      toast.success("Đã xuất ảnh Studio ghép 4 màu (2000×2000 PNG)!");
    } finally {
      setExporting(false);
    }
  };

  const handleExportCorelSvg = () => {
    const active = renderedColorways[activeColorwayIndex];
    if (!active) return;

    // Optional soft shading overlay generated from grayscale source
    const shadeCanvas = document.createElement("canvas");
    shadeCanvas.width = width;
    shadeCanvas.height = height;
    const sCtx = shadeCanvas.getContext("2d");
    let shadingDataUrl: string | undefined;
    if (sCtx) {
      const shadeBuf = new Uint8ClampedArray(width * height * 4);
      for (let i = 0; i < width * height; i++) {
        const o = i * 4;
        if (fgMask[i] === 0) continue;
        const lum = Math.round(
          0.299 * sourceRgba[o] + 0.587 * sourceRgba[o + 1] + 0.114 * sourceRgba[o + 2]
        );
        shadeBuf[o] = lum;
        shadeBuf[o + 1] = lum;
        shadeBuf[o + 2] = lum;
        shadeBuf[o + 3] = fgMask[i];
      }
      sCtx.putImageData(new ImageData(shadeBuf, width, height), 0, 0);
      shadingDataUrl = shadeCanvas.toDataURL("image/png");
    }

    const svg = exportLayersToCorelSvg(layerMap, width, height, layers, active.hexMap, {
      title: `${brandName || "POLOMIMIN"} ${productCode || "07"} - ${active.cw.title}`,
      widthMm: 210,
      simplifyEpsilon: 1.2,
      smoothPasses: 1,
      includeShadingDataUrl: shadingDataUrl,
    });
    const blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const code = (productCode || "07").trim().replace(/\s+/g, "-");
    const slug = active.cw.title.trim().replace(/\s+/g, "-").toLowerCase();
    triggerDownload(url, `${code}-${slug}-corel.svg`);
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    toast.success("Đã xuất file SVG phân lớp mở trực tiếp trong CorelDRAW!");
  };

  const handleCopyBom = async () => {
    const lines: string[] = [
      `BẢNG KÊ PHỐI MÀU KHO VẢI — ${brandName || "POLOMIMIN"} MÃ ${productCode || "07"}`,
    ];
    colorways.forEach((cw, idx) => {
      lines.push(`\n${idx + 1}. ${cw.title}`);
      layers.forEach((l) => {
        if (!l.visible) return;
        const assign = cw.assignments[l.id];
        if (l.locked) {
          lines.push(`   - ${l.name}: Giữ nguyên mẫu gốc`);
          return;
        }
        const sw = resolveAssignmentSwatch(assign);
        if (sw) {
          lines.push(
            `   - ${l.name}: ${sw.maMoi} (${sw.tenChuan} · ${sw.hex} · Tồn ${sw.tonKho} kg)`
          );
        } else if (assign) {
          lines.push(`   - ${l.name}: Màu tùy chọn (${assign})`);
        } else {
          lines.push(`   - ${l.name}: Giữ gốc`);
        }
      });
    });

    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      toast.success("Đã copy bảng kê phối màu kho vải!");
    } catch {
      toast.error("Không copy được tự động — vui lòng kiểm tra quyền trình duyệt.");
    }
  };

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-xs p-3.5 sm:p-5 space-y-4">
      {/* Header + Export controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="space-y-0.5">
          <h2 className="text-sm sm:text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
            <Grid2x2 className="w-4 h-4 text-teal-600 shrink-0" />
            <span>Bộ phối 4 màu Studio &amp; Xuất SVG CorelDRAW</span>
          </h2>
          <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
            Bấm chọn từng ô áo bên dưới để gán màu từ <b>Kho Vải</b> ở bảng bên phải · Xuất 1 chạm ảnh catalog 4 màu hoặc file vector `.SVG` tách lớp cho CorelDRAW.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={brandName}
            onChange={(e) => onBrandNameChange(e.target.value)}
            placeholder="Thương hiệu"
            className="min-h-[38px] w-32 px-2.5 py-1.5 rounded-xl text-xs font-bold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
          />
          <input
            type="text"
            value={productCode}
            onChange={(e) => onProductCodeChange(e.target.value)}
            placeholder="Mã SP (VD: 07)"
            className="min-h-[38px] w-28 px-2.5 py-1.5 rounded-xl text-xs font-mono font-bold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
          />
          <div className="inline-flex items-center p-0.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px]">
            <button
              type="button"
              onClick={() => onExportBgChange("white")}
              className={`px-2.5 py-1.5 rounded-lg font-bold cursor-pointer ${
                exportBg === "white"
                  ? "bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-300 shadow-2xs"
                  : "text-slate-500"
              }`}
            >
              Nền trắng
            </button>
            <button
              type="button"
              onClick={() => onExportBgChange("transparent")}
              className={`px-2.5 py-1.5 rounded-lg font-bold cursor-pointer ${
                exportBg === "transparent"
                  ? "bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-300 shadow-2xs"
                  : "text-slate-500"
              }`}
            >
              Trong suốt
            </button>
            <button
              type="button"
              disabled={!originalBgFrame}
              onClick={() => onExportBgChange("original")}
              title="Giữ nguyên người mẫu & nền ảnh gốc, chỉ đổi màu chiếc áo"
              className={`px-2.5 py-1.5 rounded-lg font-bold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                exportBg === "original"
                  ? "bg-emerald-600 text-white shadow-2xs"
                  : "text-slate-500 hover:text-emerald-700"
              }`}
            >
              Nền gốc
            </button>
          </div>
        </div>
      </div>

      {/* Action Buttons */}
      <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onAutoPairContrasts}
          className="min-h-[40px] justify-center inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-200 border border-indigo-200 dark:border-indigo-800 text-xs font-bold cursor-pointer"
        >
          <Sparkles className="w-4 h-4 shrink-0" />
          <span>Tự gợi ý phối bo/sọc</span>
        </button>
        <button
          type="button"
          onClick={handleExportGridPng}
          disabled={exporting}
          className="min-h-[40px] justify-center inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold shadow-xs cursor-pointer disabled:opacity-60"
        >
          <ImageIcon className="w-4 h-4 shrink-0" />
          <span>Tải ghép 4 màu PNG</span>
        </button>
        <button
          type="button"
          onClick={handleExportSinglePng}
          className="min-h-[40px] justify-center inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
        >
          <Download className="w-4 h-4 shrink-0" />
          <span>Tải áo đang chọn PNG</span>
        </button>
        <button
          type="button"
          onClick={handleExportCorelSvg}
          className="min-h-[40px] justify-center inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white dark:bg-white dark:text-slate-900 text-xs font-bold cursor-pointer"
        >
          <FileCode2 className="w-4 h-4 shrink-0" />
          <span>Xuất SVG CorelDRAW</span>
        </button>
        <button
          type="button"
          onClick={() => void handleCopyBom()}
          className="col-span-2 sm:col-span-1 min-h-[40px] justify-center inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 text-xs font-bold cursor-pointer"
        >
          <Copy className="w-3.5 h-3.5 shrink-0" />
          <span>Copy bảng kê kho vải</span>
        </button>
      </div>

      {/* 4 Colorway Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
        {renderedColorways.map(({ cw, rgba }, idx) => {
          const isActive = idx === activeColorwayIndex;
          return (
            <div
              key={cw.id}
              onClick={() => onSelectColorway(idx)}
              className={`rounded-2xl p-2.5 border-2 transition cursor-pointer space-y-2 ${
                isActive
                  ? "border-teal-600 bg-teal-50/50 dark:bg-teal-950/25 shadow-sm"
                  : "border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/30 hover:border-teal-300"
              }`}
            >
              <div className="flex items-center justify-between gap-1.5">
                <span
                  className={`inline-flex items-center gap-1 text-[11px] font-black px-2 py-0.5 rounded-full ${
                    isActive
                      ? "bg-teal-700 text-white"
                      : "bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200"
                  }`}
                >
                  <span>Áo {idx + 1}</span>
                  {isActive && <CheckCircle2 className="w-3 h-3" />}
                </span>
                <span className="text-[10px] font-mono font-bold text-slate-400">
                  MÃ {productCode || "07"}
                </span>
              </div>

              <ColorwayPreviewCanvas
                width={renderW}
                height={renderH}
                rgba={rgba}
                transparentBg={exportBg === "transparent"}
              />

              <input
                type="text"
                value={cw.title}
                onClick={(e) => e.stopPropagation()}
                onChange={(e) => onUpdateColorwayTitle(idx, e.target.value)}
                className="w-full px-2 py-1 rounded-lg text-xs font-bold text-center bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
              />
            </div>
          );
        })}
      </div>

      {/* BOM Summary Table */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
        <div className="px-3 py-2 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-700 text-[11px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300">
          Bảng kê phối màu Kho Vải theo từng chi tiết (4 áo)
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 divide-y md:divide-y-0 md:divide-x divide-slate-200 dark:divide-slate-700 text-[11px]">
          {colorways.map((cw, idx) => (
            <div key={cw.id} className="p-2.5 space-y-1.5">
              <div className="font-black text-slate-800 dark:text-white flex items-center justify-between">
                <span>
                  {idx + 1}. {cw.title}
                </span>
              </div>
              {layers
                .filter((l) => l.visible)
                .map((layer) => {
                  const assign = cw.assignments[layer.id];
                  const sw = resolveAssignmentSwatch(assign);
                  const hex = resolveAssignmentHex(assign) || layer.previewColor;
                  return (
                    <div
                      key={layer.id}
                      className="flex items-center justify-between gap-1.5 text-[10.5px]"
                    >
                      <span className="text-slate-500 dark:text-slate-400 truncate max-w-[95px]">
                        {layer.name}:
                      </span>
                      {layer.locked ? (
                        <span className="font-semibold text-slate-400">Giữ gốc</span>
                      ) : sw ? (
                        <span className="inline-flex items-center gap-1 font-bold text-slate-800 dark:text-slate-200 truncate">
                          <span
                            className="w-2.5 h-2.5 rounded-full border border-black/15 shrink-0"
                            style={{ backgroundColor: hex }}
                          />
                          <span className="font-mono">{sw.maMoi}</span>
                          {sw.tonKho <= 0 && (
                            <AlertTriangle
                              className="w-3 h-3 text-amber-500 shrink-0"
                              aria-label="Hết tồn kho"
                            />
                          )}
                        </span>
                      ) : (
                        <span className="text-slate-400 italic">Mặc định</span>
                      )}
                    </div>
                  );
                })}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
