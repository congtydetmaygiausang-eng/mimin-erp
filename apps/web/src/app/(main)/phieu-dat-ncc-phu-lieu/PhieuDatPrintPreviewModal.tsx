"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Download, FileText, Printer, X } from "lucide-react";
import { toast } from "sonner";
import type { PhieuDatNccPhuLieu } from "@/lib/data/phieu-dat-ncc";
import { formatVND } from "@/lib/data/real-data";
import { cropCollarDataUrlFromUrl } from "@/lib/collar-crop-engine";
import {
  buildPhieuDatPrintHtml,
  getNormalizedOrderItems,
  readLiveAccessoryVisualLookup,
  resolveOrderColorGallery,
  type AccessoryVisualEntry,
  type LenhCatLookupLite,
  type PrintPaperSize,
} from "./phieu-dat-ncc-utils";

interface PhieuDatPrintPreviewModalProps {
  open: boolean;
  onClose: () => void;
  order: PhieuDatNccPhuLieu | null;
  target?: "ncc" | "customer";
  supplier?: {
    ten_ncc?: string | null;
    sdt?: string | null;
    dia_chi?: string | null;
    nguoi_lh?: string | null;
    mst?: string | null;
  } | null;
  customer?: { ten?: string | null; sdt?: string | null; diaChi?: string | null } | null;
  lenhCatList?: ReadonlyArray<LenhCatLookupLite>;
  visualLookup?: Map<string, AccessoryVisualEntry>;
  initialPaperSize?: PrintPaperSize;
}

const PAPER_OPTIONS: Array<{ size: PrintPaperSize; label: string; desc: string; frameWidthClass: string }> = [
  { size: "A4", label: "A4 Chuẩn (210×297mm)", desc: "Đầy đủ bảng & ảnh lớn", frameWidthClass: "max-w-[820px]" },
  { size: "A5", label: "A5 Gọn (148×210mm)", desc: "Vừa nửa tờ A4, không hở trắng", frameWidthClass: "max-w-[600px]" },
  { size: "A6", label: "A6 Tem Phiếu (105×148mm)", desc: "In tem / phiếu giao xưởng", frameWidthClass: "max-w-[440px]" },
];

async function waitForPrintImages(doc: Document): Promise<void> {
  const imgs = Array.from(doc.images || []);
  if (imgs.length === 0) return;
  await Promise.race([
    Promise.all(
      imgs.map((img) => {
        if (img.complete) return Promise.resolve();
        return new Promise<void>((resolve) => {
          const done = () => resolve();
          img.addEventListener("load", done, { once: true });
          img.addEventListener("error", done, { once: true });
        });
      })
    ),
    new Promise<void>((resolve) => setTimeout(resolve, 1800)),
  ]);
}

export function PhieuDatPrintPreviewModal({
  open,
  onClose,
  order,
  target = "ncc",
  supplier,
  customer,
  lenhCatList,
  visualLookup,
  initialPaperSize = "A4",
}: PhieuDatPrintPreviewModalProps) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const [paperSize, setPaperSize] = useState<PrintPaperSize>(initialPaperSize);
  const [isPrinting, setIsPrinting] = useState(false);
  const [croppedCollarOverrides, setCroppedCollarOverrides] = useState<Record<number, string>>({});

  const originUrl = typeof window !== "undefined" ? window.location.origin : "";
  const resolvedLookup = useMemo(
    () => visualLookup || (typeof window !== "undefined" ? readLiveAccessoryVisualLookup() : new Map()),
    [visualLookup]
  );

  useEffect(() => {
    if (!open || !order) {
      setCroppedCollarOverrides({});
      return;
    }
    let active = true;
    const gallery = resolveOrderColorGallery(order, lenhCatList, resolvedLookup);
    const cropTargets = gallery.filter((g) => g.useCollarCropFromGarment && g.garmentImage);
    if (cropTargets.length === 0) {
      setCroppedCollarOverrides({});
      return;
    }
    void Promise.all(
      cropTargets.map(async (g) => {
        const uri = await cropCollarDataUrlFromUrl(g.garmentImage);
        return [g.index, uri] as const;
      })
    ).then((pairs) => {
      if (!active) return;
      const next: Record<number, string> = {};
      for (const [idx, uri] of pairs) {
        if (uri) next[idx] = uri;
      }
      setCroppedCollarOverrides(next);
    });
    return () => {
      active = false;
    };
  }, [open, order, lenhCatList, resolvedLookup]);

  const { previewHtml, totalQty, subtotal, colorCount } = useMemo(() => {
    if (!order) {
      return { previewHtml: "", totalQty: 0, subtotal: 0, colorCount: 0 };
    }
    const items = getNormalizedOrderItems(order);
    const isSupplier = target === "ncc";
    const sub = items.reduce(
      (sum, it) => sum + (Number(it.soLuong) || 0) * (isSupplier ? Number(it.donGiaMua) || 0 : Number(it.donGiaBan) || 0),
      0
    );
    const doanhThu = items.reduce((sum, it) => sum + (Number(it.soLuong) || 0) * (Number(it.donGiaBan) || 0), 0);
    const vatAmount = isSupplier ? 0 : (doanhThu * Number(order.thueVat || 0)) / 100;
    const qty = items.reduce((sum, it) => sum + (Number(it.soLuong) || 0), 0);
    const gallery = resolveOrderColorGallery(order, lenhCatList, resolvedLookup);
    const rawHtml = buildPhieuDatPrintHtml({
      order,
      target,
      supplier,
      customer,
      subtotal: sub,
      vatAmount,
      lenhCatList,
      visualLookup: resolvedLookup,
      paperSize,
      originUrl,
      croppedCollarOverrides,
    });
    // Tắt auto-print trong bản xem trước iframe; chỉ gọi print khi bấm nút In Phiếu Ngay
    const cleanPreviewHtml = rawHtml.replace(/<script>[\s\S]*?<\/script>/gi, "");

    return {
      previewHtml: cleanPreviewHtml,
      totalQty: qty,
      subtotal: sub,
      colorCount: gallery.length,
    };
  }, [order, target, supplier, customer, lenhCatList, resolvedLookup, paperSize, originUrl, croppedCollarOverrides]);

  if (!open || !order) return null;

  const activePaperMeta = PAPER_OPTIONS.find((p) => p.size === paperSize) || PAPER_OPTIONS[0];

  const handlePrintNow = async () => {
    if (!previewHtml || isPrinting) return;
    setIsPrinting(true);
    try {
      const win = iframeRef.current?.contentWindow;
      if (win && win.document) {
        await waitForPrintImages(win.document);
        win.focus();
        win.print();
        toast.info(`Đã mở in chuẩn ${paperSize}. Anh chọn khổ giấy ${paperSize} trong hộp thoại máy in nhé.`);
        return;
      }
      const fallbackWin = window.open("", "_blank", "width=1000,height=900");
      if (!fallbackWin) {
        toast.error("Trình duyệt đang chặn popup. Anh bấm Tải HTML hoặc cho phép popup.");
        return;
      }
      fallbackWin.document.open();
      fallbackWin.document.write(previewHtml);
      fallbackWin.document.close();
      await waitForPrintImages(fallbackWin.document);
      fallbackWin.focus();
      fallbackWin.print();
    } finally {
      setIsPrinting(false);
    }
  };

  const handleDownloadHtml = () => {
    if (!previewHtml) return;
    const safeCode = (order.maPhieu || "Phieu_Dat_NCC").replace(/[^a-zA-Z0-9_-]+/g, "_");
    const blob = new Blob([previewHtml], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${safeCode}_${paperSize}.html`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    toast.success(`Đã tải ${safeCode}_${paperSize}.html`);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[10055] bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl max-h-[94vh] flex flex-col rounded-2xl sm:rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="bg-gradient-to-r from-[#0F3D4C] to-emerald-700 text-white px-4 py-3.5 sm:px-6 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <span className="p-2 rounded-xl bg-white/15 shrink-0">
              <FileText className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <div className="text-sm sm:text-base font-black truncate">
                In Phiếu Đặt NCC · {order.maPhieu}
              </div>
              <div className="text-[11px] text-teal-100 truncate">
                {colorCount} màu đầy đủ ảnh áo &amp; bo · {totalQty.toLocaleString("vi-VN")} {order.donVi} · {formatVND(subtotal)}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-white/15 hover:bg-white/25 text-white cursor-pointer shrink-0"
            aria-label="Đóng xem trước in"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Thanh chọn khổ giấy A4 / A5 / A6 */}
        <div className="px-4 py-3 bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex flex-wrap items-center gap-2">
            {PAPER_OPTIONS.map((opt) => {
              const active = opt.size === paperSize;
              return (
                <button
                  key={opt.size}
                  type="button"
                  onClick={() => setPaperSize(opt.size)}
                  className={`px-3 py-1.5 rounded-xl border text-left transition cursor-pointer ${
                    active
                      ? "bg-[#0F3D4C] text-white border-[#0F3D4C] shadow-xs"
                      : "bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100"
                  }`}
                >
                  <div className="text-xs font-black">{opt.label}</div>
                  <div className={`text-[10px] ${active ? "text-teal-200" : "text-slate-500"}`}>{opt.desc}</div>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleDownloadHtml}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Tải HTML</span>
            </button>
            <button
              type="button"
              disabled={isPrinting}
              onClick={handlePrintNow}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black shadow-sm disabled:opacity-50 cursor-pointer"
            >
              <Printer className="h-4 w-4" />
              <span>{isPrinting ? "Đang mở in..." : `In Phiếu ${paperSize}`}</span>
            </button>
          </div>
        </div>

        {/* Khung xem trước đúng tỷ lệ khổ giấy */}
        <div className="flex-1 overflow-y-auto bg-slate-200/80 dark:bg-slate-950 p-3 sm:p-5 flex justify-center">
          <div
            className={`w-full ${activePaperMeta.frameWidthClass} bg-white rounded-xl shadow-xl border border-slate-300 overflow-hidden transition-all`}
          >
            <iframe
              ref={iframeRef}
              srcDoc={previewHtml}
              title={`Xem trước phiếu in ${paperSize}`}
              className="w-full h-[64vh] min-h-[460px] bg-white border-0"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
