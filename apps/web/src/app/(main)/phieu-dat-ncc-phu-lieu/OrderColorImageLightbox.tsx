"use client";

import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Palette, Scissors, Sparkles, X, ZoomIn } from "lucide-react";
import { formatVND } from "@/lib/data/real-data";
import { ColorSwatchBadge } from "./ColorSwatchBadge";
import { CollarPreviewImg } from "./CollarPreviewImg";
import type { OrderItemVisualGalleryEntry } from "./phieu-dat-ncc-utils";

interface OrderColorImageLightboxProps {
  open: boolean;
  onClose: () => void;
  maPhieu: string;
  entries: OrderItemVisualGalleryEntry[];
  initialIndex?: number;
}

export function OrderColorImageLightbox({
  open,
  onClose,
  maPhieu,
  entries,
  initialIndex = 0,
}: OrderColorImageLightboxProps) {
  const [activeIndex, setActiveIndex] = useState(initialIndex);
  const [focusMode, setFocusMode] = useState<"both" | "garment" | "collar">("both");
  const [collarSourceOverride, setCollarSourceOverride] = useState<"auto" | "crop" | "kho">("auto");

  useEffect(() => {
    if (!open) return;
    setActiveIndex(Math.max(0, Math.min(initialIndex, Math.max(0, entries.length - 1))));
    setFocusMode("both");
    setCollarSourceOverride("auto");
  }, [open, initialIndex, entries.length]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (entries.length > 1 && e.key === "ArrowLeft") {
        setActiveIndex((prev) => (prev - 1 + entries.length) % entries.length);
      }
      if (entries.length > 1 && e.key === "ArrowRight") {
        setActiveIndex((prev) => (prev + 1) % entries.length);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, entries.length, onClose]);

  if (!open || entries.length === 0) return null;

  const safeIdx = Math.max(0, Math.min(activeIndex, entries.length - 1));
  const current = entries[safeIdx];
  const hasRealKhoCollar =
    Boolean(current.collarImage) && !current.collarImage.startsWith("data:image/svg+xml");
  const effectiveUseCrop =
    collarSourceOverride === "crop"
      ? Boolean(current.garmentImage)
      : collarSourceOverride === "kho"
      ? false
      : current.useCollarCropFromGarment;
  const hasCollarPanel = effectiveUseCrop ? Boolean(current.garmentImage) : Boolean(current.collarImage);
  const hasBothImages = Boolean(current.garmentImage) && hasCollarPanel;

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[10060] bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[94vh] flex flex-col rounded-2xl sm:rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="bg-gradient-to-r from-[#0F3D4C] to-[#0D6B68] text-white px-4 py-3 sm:px-5 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/15 text-[11px] font-mono font-bold">
                {maPhieu}
              </span>
              {current.lenhCatId && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-teal-400/25 text-teal-100 text-[11px] font-bold">
                  <Scissors className="h-3 w-3" />
                  <span className="font-mono">{current.lenhCatId}</span>
                  {current.productLabel && <span>· {current.productLabel}</span>}
                </span>
              )}
              <span className="text-xs font-semibold text-teal-100">
                Màu {safeIdx + 1} / {entries.length}
              </span>
            </div>

            <div className="flex items-center gap-2 mt-1.5 flex-wrap">
              <span className="font-mono text-xs font-black px-2 py-0.5 rounded bg-amber-300 text-slate-950">
                {current.displaySku}
              </span>
              <span className="text-sm sm:text-base font-extrabold truncate">
                {current.colorMeta.displayColorName}
              </span>
              <span className="text-xs font-mono font-bold text-emerald-200">
                · {current.soLuong.toLocaleString("vi-VN")} {current.donVi} ({formatVND(current.thanhTienMua)})
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-white/15 hover:bg-white/25 text-white transition cursor-pointer shrink-0"
            aria-label="Đóng ảnh phóng to"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Toggle focus khi có đủ cả Ảnh Màu Áo & Ảnh Bo Cổ */}
        <div className="px-4 py-2 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 flex-wrap">
            <ColorSwatchBadge
              maVatTu={current.maVatTu}
              tenVatTu={current.tenVatTu}
              mauSac={current.mauSac}
              quyCach={current.quyCach}
              size="md"
            />
            {current.quyCach && (
              <span className="text-xs text-slate-600 dark:text-slate-300">
                {current.quyCach}
              </span>
            )}
          </div>

          {hasBothImages && (
            <div className="inline-flex rounded-xl bg-slate-200/80 dark:bg-slate-900 p-0.5 text-[11px] font-bold">
              <button
                type="button"
                onClick={() => setFocusMode("both")}
                className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                  focusMode === "both"
                    ? "bg-white dark:bg-slate-700 text-[#0F3D4C] dark:text-white shadow-2xs"
                    : "text-slate-600 dark:text-slate-400"
                }`}
              >
                Song song Áo &amp; Bo
              </button>
              <button
                type="button"
                onClick={() => setFocusMode("garment")}
                className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                  focusMode === "garment"
                    ? "bg-white dark:bg-slate-700 text-[#0F3D4C] dark:text-white shadow-2xs"
                    : "text-slate-600 dark:text-slate-400"
                }`}
              >
                Phóng to Màu Áo
              </button>
              <button
                type="button"
                onClick={() => setFocusMode("collar")}
                className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                  focusMode === "collar"
                    ? "bg-white dark:bg-slate-700 text-[#0F3D4C] dark:text-white shadow-2xs"
                    : "text-slate-600 dark:text-slate-400"
                }`}
              >
                Phóng to Bo Cổ
              </button>
            </div>
          )}
        </div>

        {/* Main Viewer */}
        <div className="relative flex-1 overflow-y-auto p-3 sm:p-5 bg-slate-100 dark:bg-slate-950 flex items-center justify-center">
          {entries.length > 1 && (
            <button
              type="button"
              onClick={() => setActiveIndex((prev) => (prev - 1 + entries.length) % entries.length)}
              className="absolute left-2 sm:left-4 top-1/2 -translate-y-1/2 z-10 p-2 sm:p-2.5 rounded-full bg-white/90 hover:bg-white text-slate-800 shadow-lg border border-slate-200 transition cursor-pointer"
              aria-label="Màu trước"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
          )}

          {entries.length > 1 && (
            <button
              type="button"
              onClick={() => setActiveIndex((prev) => (prev + 1) % entries.length)}
              className="absolute right-2 sm:right-4 top-1/2 -translate-y-1/2 z-10 p-2 sm:p-2.5 rounded-full bg-white/90 hover:bg-white text-slate-800 shadow-lg border border-slate-200 transition cursor-pointer"
              aria-label="Màu tiếp theo"
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          )}

          <div
            className={`w-full grid gap-3 sm:gap-4 ${
              hasBothImages && focusMode === "both" ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-1 max-w-2xl"
            }`}
          >
            {(focusMode === "both" || focusMode === "garment" || !hasBothImages) && current.garmentImage && (
              <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden shadow-sm">
                <div className="px-3 py-2 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs font-extrabold text-[#0F3D4C] dark:text-teal-300 bg-teal-50/50 dark:bg-teal-950/30">
                  <span className="inline-flex items-center gap-1.5">
                    <Palette className="h-3.5 w-3.5" /> Ảnh Màu Áo Mẫu
                  </span>
                  {hasBothImages && focusMode === "both" && (
                    <button
                      type="button"
                      onClick={() => setFocusMode("garment")}
                      className="inline-flex items-center gap-1 text-[11px] text-teal-700 hover:underline cursor-pointer"
                    >
                      <ZoomIn className="h-3 w-3" /> Phóng lớn
                    </button>
                  )}
                </div>
                <div className="p-2 flex items-center justify-center bg-slate-50 dark:bg-slate-950">
                  <img
                    src={current.garmentImage}
                    alt={`Màu áo ${current.colorMeta.displayColorName}`}
                    className={`w-full object-contain rounded-xl ${
                      focusMode === "garment" ? "max-h-[60vh]" : "max-h-[46vh]"
                    }`}
                  />
                </div>
              </div>
            )}

            {(focusMode === "both" || focusMode === "collar" || !current.garmentImage) && hasCollarPanel && (
              <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden shadow-sm">
                <div className="px-3 py-2 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 text-xs font-extrabold text-emerald-800 dark:text-emerald-300 bg-emerald-50/50 dark:bg-emerald-950/30">
                  <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
                    <Sparkles className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">
                      {effectiveUseCrop ? "Cổ Áo Cắt Từ Ảnh Mẫu" : "Ảnh Mẫu Bo Cổ / Phụ Liệu"}
                    </span>
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {current.garmentImage && hasRealKhoCollar && (
                      <button
                        type="button"
                        onClick={() =>
                          setCollarSourceOverride((prev) =>
                            (prev === "crop" || (prev === "auto" && current.useCollarCropFromGarment)) ? "kho" : "crop"
                          )
                        }
                        className="px-2 py-0.5 rounded-md bg-white dark:bg-slate-800 border border-emerald-200 text-[10.5px] font-bold text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100 cursor-pointer"
                      >
                        {effectiveUseCrop ? "Xem Bo Kho" : "Cắt từ ảnh áo"}
                      </button>
                    )}
                    {hasBothImages && focusMode === "both" && (
                      <button
                        type="button"
                        onClick={() => setFocusMode("collar")}
                        className="inline-flex items-center gap-1 text-[11px] text-emerald-700 hover:underline cursor-pointer"
                      >
                        <ZoomIn className="h-3 w-3" /> Phóng lớn
                      </button>
                    )}
                  </div>
                </div>
                <div className="p-2 flex items-center justify-center bg-slate-50 dark:bg-slate-950">
                  <div
                    className={`w-full rounded-xl overflow-hidden flex items-center justify-center ${
                      focusMode === "collar" ? "h-[56vh]" : "h-[42vh]"
                    }`}
                  >
                    <CollarPreviewImg
                      garmentUrl={current.garmentImage}
                      fallbackCollarUrl={current.collarImage}
                      preferCroppedCollar={effectiveUseCrop}
                      alt={`Bo cổ ${current.colorMeta.displayColorName}`}
                      className="h-full w-full object-contain rounded-xl"
                    />
                  </div>
                </div>
              </div>
            )}

            {!current.garmentImage && !hasCollarPanel && (
              <div
                className="rounded-2xl border border-slate-200 dark:border-slate-700 p-10 text-center space-y-2"
                style={{
                  backgroundColor: current.colorMeta.primaryHex,
                  color: current.colorMeta.isLight ? "#0f172a" : "#ffffff",
                }}
              >
                <div className="text-lg font-black">{current.colorMeta.displayColorName}</div>
                <div className="text-xs opacity-85">
                  {current.tenVatTu} · {current.soLuong.toLocaleString("vi-VN")} {current.donVi}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Thumbnail Strip tất cả các màu trong đơn */}
        {entries.length > 1 && (
          <div className="px-4 py-2.5 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2 overflow-x-auto shrink-0">
            {entries.map((item, idx) => {
              const active = idx === safeIdx;
              const thumb = item.garmentImage || item.collarImage || item.primaryThumb;
              return (
                <button
                  key={`${item.itemId}-strip-${idx}`}
                  type="button"
                  onClick={() => setActiveIndex(idx)}
                  className={`flex items-center gap-2 px-2 py-1.5 rounded-xl border text-left transition shrink-0 cursor-pointer ${
                    active
                      ? "bg-teal-50 dark:bg-teal-950/40 border-[#0F3D4C] ring-2 ring-[#0F3D4C]/25"
                      : "bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 hover:bg-slate-100"
                  }`}
                >
                  {thumb ? (
                    <img
                      src={thumb}
                      alt={item.colorMeta.displayColorName}
                      className="h-9 w-9 rounded-lg object-cover border border-slate-200 shrink-0"
                    />
                  ) : (
                    <span
                      className="h-9 w-9 rounded-lg border border-slate-300 shrink-0"
                      style={{ backgroundColor: item.colorMeta.primaryHex }}
                    />
                  )}
                  <div className="min-w-0 max-w-[130px]">
                    <div className="text-[11px] font-black text-slate-800 dark:text-slate-100 truncate">
                      {item.colorMeta.displayColorName}
                    </div>
                    <div className="text-[10px] font-mono text-slate-500 truncate">
                      {item.displaySku} · {item.soLuong} {item.donVi}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
