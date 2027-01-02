"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowUpDown, CheckCircle2, Download, FileText, Layers, Palette, Percent, Printer } from "lucide-react";
import { toast } from "sonner";
import { ResponsiveModal } from "@/components/ui/ResponsiveModal";
import type { LenhCat } from "@/lib/data/lenh-cat-store";
import { formatVND } from "@/lib/data/real-data";
import {
  buildBatchQuotationHtml,
  buildBatchQuotationTitleDefault,
  computeBatchQuotationData,
} from "@/lib/lenh-cat-bao-gia-pdf";

interface KhoVaiRefItem {
  maVT?: string;
  donGia?: number;
  mauSac?: string;
  tenVT?: string;
}

interface LenhCatBaoGiaPdfModalProps {
  open: boolean;
  onClose: () => void;
  selectedOrders: LenhCat[];
  khoVaiList?: KhoVaiRefItem[];
}

function buildDefaultDocNumber(count: number): string {
  const datePart = new Date().toISOString().slice(0, 10).replaceAll("-", "");
  return `BG-GV-${datePart}-${String(Math.max(1, count)).padStart(2, "0")}`;
}

function resolveRawOrderThumb(lc: LenhCat): string {
  if (lc.hinhAnh && typeof lc.hinhAnh === "string" && !lc.hinhAnh.includes("/phieu-cat/")) {
    return lc.hinhAnh;
  }
  const cogsImg = (lc.bangCOGS as { hinhAnh?: string } | undefined)?.hinhAnh;
  if (cogsImg && typeof cogsImg === "string" && !cogsImg.includes("/phieu-cat/")) {
    return cogsImg;
  }
  const mauImg = lc.dsMau?.find((m) => m.img && typeof m.img === "string" && !m.img.includes("/phieu-cat/"))?.img;
  if (mauImg) return mauImg;
  if (lc.maSP) {
    const clean = String(lc.maSP).trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "");
    if (clean) return `/product-models/${clean}.png`;
  }
  return "";
}

async function waitForIframeImages(doc: Document): Promise<void> {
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

export function LenhCatBaoGiaPdfModal({
  open,
  onClose,
  selectedOrders,
  khoVaiList = [],
}: LenhCatBaoGiaPdfModalProps) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const [sortAscByMaSP, setSortAscByMaSP] = useState(true);
  const [title, setTitle] = useState("");
  const [docNumber, setDocNumber] = useState("");
  const [customerLabel, setCustomerLabel] = useState("");
  const [profitMarginInput, setProfitMarginInput] = useState("0");
  const [includeColorTable, setIncludeColorTable] = useState(true);
  const [isPrinting, setIsPrinting] = useState(false);

  const orderedOrders = useMemo(() => {
    const list = [...selectedOrders];
    if (sortAscByMaSP) {
      list.sort((a, b) =>
        String(a.maSP || a.id).localeCompare(String(b.maSP || b.id), "vi", {
          numeric: true,
          sensitivity: "base",
        })
      );
    }
    return list;
  }, [selectedOrders, sortAscByMaSP]);

  const selectionSignature = useMemo(
    () => orderedOrders.map((o) => `${o.id}:${o.maSP}`).join("|"),
    [orderedOrders]
  );

  useEffect(() => {
    if (!open || orderedOrders.length === 0) return;
    setTitle(buildBatchQuotationTitleDefault(orderedOrders));
    setDocNumber(buildDefaultDocNumber(orderedOrders.length));
  }, [open, selectionSignature, orderedOrders]);

  const profitMarginPct = useMemo(() => {
    const parsed = Number(profitMarginInput);
    if (!Number.isFinite(parsed) || parsed < 0) return 0;
    return Math.min(500, parsed);
  }, [profitMarginInput]);

  const origin = typeof window !== "undefined" ? window.location.origin : "";

  const imageUrlOverrides = useMemo(() => {
    const map: Record<string, string> = {};
    for (const lc of orderedOrders) {
      const raw = resolveRawOrderThumb(lc);
      if (!raw) continue;
      if (raw.startsWith("/") && !raw.startsWith("//") && origin) {
        map[lc.id] = `${origin}${raw}`;
      } else {
        map[lc.id] = raw;
      }
    }
    return map;
  }, [orderedOrders, origin]);

  const summary = useMemo(
    () =>
      computeBatchQuotationData(orderedOrders, {
        profitMarginPct,
        imageUrlOverrides,
        khoVaiList,
      }),
    [orderedOrders, profitMarginPct, imageUrlOverrides, khoVaiList]
  );

  const html = useMemo(() => {
    if (orderedOrders.length === 0) return "";
    return buildBatchQuotationHtml(summary, {
      docNumber: docNumber.trim() || buildDefaultDocNumber(orderedOrders.length),
      title: title.trim() || buildBatchQuotationTitleDefault(orderedOrders),
      customerLabel: customerLabel.trim() || undefined,
      includeColorTable,
      profitMarginPct,
      logoUrl: origin ? `${origin}/company/logo-polomimin.jpg` : "/company/logo-polomimin.jpg",
      crBadgeUrl: origin ? `${origin}/company/vtri-cr-14526089.png` : "/company/vtri-cr-14526089.png",
      imageUrlOverrides,
      khoVaiList,
    });
  }, [
    orderedOrders,
    summary,
    docNumber,
    title,
    customerLabel,
    includeColorTable,
    profitMarginPct,
    origin,
    imageUrlOverrides,
    khoVaiList,
  ]);

  const handlePrintPdf = async () => {
    if (!html || isPrinting) return;
    setIsPrinting(true);
    try {
      const win = iframeRef.current?.contentWindow;
      if (win && win.document) {
        await waitForIframeImages(win.document);
        win.focus();
        win.print();
        toast.info("Chọn 'Save as PDF' (Khổ ngang A4 Landscape, Bật Background graphics) để lưu file .pdf.");
        return;
      }

      const fallbackWin = window.open("", "_blank", "width=1280,height=900");
      if (!fallbackWin) {
        toast.error("Trình duyệt đang chặn popup. Anh bật cho phép popup hoặc bấm Tải HTML In A4.");
        return;
      }
      fallbackWin.document.open();
      fallbackWin.document.write(html);
      fallbackWin.document.close();
      await waitForIframeImages(fallbackWin.document);
      fallbackWin.focus();
      fallbackWin.print();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không thể mở hộp thoại in PDF.");
    } finally {
      setIsPrinting(false);
    }
  };

  const handleDownloadHtml = () => {
    if (!html) return;
    const safeName = (docNumber.trim() || "Bao_Gia_Gia_Von").replace(/[^a-zA-Z0-9_-]+/g, "_");
    const blob = new Blob([html], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${safeName}.html`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    toast.success(`Đã tải xuống ${safeName}.html (mở bằng Chrome → Ctrl+P → Save as PDF).`);
  };

  if (!open) return null;

  const hasProfit = profitMarginPct > 0;

  return (
    <ResponsiveModal
      open={open}
      onClose={onClose}
      maxWidth="7xl"
      fullScreenMobile
      title={
        <div className="flex items-center gap-2.5">
          <span className="w-8 h-8 rounded-xl bg-[#0F3D4C] text-white flex items-center justify-center shadow-xs">
            <FileText className="w-4 h-4" />
          </span>
          <div>
            <div className="text-sm md:text-base font-extrabold text-slate-900 dark:text-slate-100">
              Xuất File Báo Giá PDF ({summary.totalOrders} Lệnh Cắt)
            </div>
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Chuẩn mẫu A4 Landscape POLOMIMIN® · Đầy đủ màu sắc biến thể &amp; cơ cấu giá vốn
            </div>
          </div>
        </div>
      }
    >
      <div className="flex flex-col gap-3 p-3 md:p-4 max-h-[86vh]">
        {/* Cấu hình nhanh chứng từ */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
          <div className="lg:col-span-5">
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1">
              Tiêu đề bảng báo giá
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="BẢNG BÁO GIÁ CƠ CẤU GIÁ VỐN..."
              className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0F3D4C]/30"
            />
          </div>

          <div className="lg:col-span-2">
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1">
              Số chứng từ
            </label>
            <input
              type="text"
              value={docNumber}
              onChange={(e) => setDocNumber(e.target.value)}
              placeholder="BG-GV-..."
              className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs font-mono font-bold text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0F3D4C]/30"
            />
          </div>

          <div className="lg:col-span-3">
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1">
              Khách hàng / Ghi chú
            </label>
            <input
              type="text"
              value={customerLabel}
              onChange={(e) => setCustomerLabel(e.target.value)}
              placeholder="VD: Gửi khách sỉ / Nội bộ..."
              className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0F3D4C]/30"
            />
          </div>

          <div className="lg:col-span-2">
            <label className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1">
              <Percent className="w-3 h-3 text-teal-600" />
              Biên lợi nhuận (%)
            </label>
            <input
              type="number"
              min={0}
              max={500}
              step={1}
              value={profitMarginInput}
              onChange={(e) => setProfitMarginInput(e.target.value)}
              className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs font-bold text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0F3D4C]/30"
            />
          </div>

          <div className="lg:col-span-12 flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-200/80 dark:border-slate-700/80">
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={includeColorTable}
                  onChange={(e) => setIncludeColorTable(e.target.checked)}
                  className="rounded border-slate-300 text-[#0F3D4C] focus:ring-[#0F3D4C]"
                />
                <Palette className="w-3.5 h-3.5 text-teal-600" />
                Kèm Bảng Mục II đối chiếu chi tiết {summary.totalColorsCount} màu vải
              </label>

              <button
                type="button"
                onClick={() => setSortAscByMaSP((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <ArrowUpDown className="w-3.5 h-3.5 text-[#0F3D4C] dark:text-teal-400" />
                {sortAscByMaSP ? "Thứ tự: Tăng dần theo Mã SP" : "Thứ tự: Theo danh sách chọn"}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleDownloadHtml}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Tải HTML In A4
              </button>
              <button
                type="button"
                disabled={isPrinting || orderedOrders.length === 0}
                onClick={handlePrintPdf}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-extrabold bg-[#0F3D4C] hover:bg-[#125263] text-white shadow-sm disabled:opacity-50 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                {isPrinting ? "Đang chuẩn bị bản in..." : "In / Xuất File .PDF"}
              </button>
            </div>
          </div>
        </div>

        {/* 5 KPI Cards tổng hợp nhanh */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          <div className="px-3 py-2 rounded-xl bg-teal-50/70 dark:bg-teal-950/30 border border-teal-200 dark:border-teal-800">
            <div className="text-[10px] font-bold uppercase text-teal-700 dark:text-teal-300 flex items-center gap-1">
              <Layers className="w-3 h-3" /> Số mã đã chọn
            </div>
            <div className="text-sm font-black text-teal-900 dark:text-teal-100 mt-0.5">
              {summary.totalOrders} mã
            </div>
          </div>

          <div className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
            <div className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">
              Tổng SL &amp; Biến thể màu
            </div>
            <div className="text-sm font-black text-slate-900 dark:text-slate-100 mt-0.5">
              {summary.totalSl.toLocaleString("vi-VN")} SP · {summary.totalColorsCount} màu
            </div>
          </div>

          <div className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
            <div className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">
              Tổng giá vốn cả lô
            </div>
            <div className="text-sm font-black text-slate-900 dark:text-slate-100 mt-0.5">
              {formatVND(summary.grandTotalCogs)}
            </div>
          </div>

          <div className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
            <div className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">
              Giá vốn bình quân / 1 SP
            </div>
            <div className="text-sm font-black text-[#0F3D4C] dark:text-teal-300 mt-0.5">
              {formatVND(summary.avgCogsPerSp)}
            </div>
          </div>

          <div className="px-3 py-2 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800">
            <div className="text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-300 flex items-center gap-1">
              <CheckCircle2 className="w-3 h-3" /> {hasProfit ? `Tổng báo giá (+${profitMarginPct}%)` : "Tổng tiền gia công"}
            </div>
            <div className="text-sm font-black text-emerald-900 dark:text-emerald-100 mt-0.5">
              {formatVND(hasProfit ? summary.grandTotalSale : summary.totalTienGiaCong)}
            </div>
          </div>
        </div>

        {/* Khung xem trước bản in A4 */}
        <div className="flex-1 min-h-[420px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-200/70 dark:bg-slate-900 overflow-hidden shadow-inner">
          <iframe
            ref={iframeRef}
            srcDoc={html}
            title="Xem trước Báo Giá Giá Vốn PDF"
            className="w-full h-[54vh] min-h-[420px] bg-white border-0"
          />
        </div>
      </div>
    </ResponsiveModal>
  );
}
