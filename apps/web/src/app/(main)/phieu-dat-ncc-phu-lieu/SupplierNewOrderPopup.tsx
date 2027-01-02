"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  BellRing,
  CalendarClock,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eye,
  Package,
  Printer,
  Scissors,
  Sparkles,
  X,
} from "lucide-react";
import { toast } from "sonner";
import type { PhieuDatNccPhuLieu } from "@/lib/data/phieu-dat-ncc";
import { formatVND } from "@/lib/data/real-data";
import { MaterialThumbnail } from "./material-thumbnail";
import { ColorSwatchBadge } from "./ColorSwatchBadge";
import {
  getDeliveryDeadlineInfo,
  getNormalizedOrderItems,
  getOrderBuyAmount,
  getOrderLenhCatDetail,
  getTodayIsoDate,
  readLiveAccessoryVisualLookup,
  resolveOrderItemAccessoryVisual,
  triggerPrintPhieuDatOrder,
  type LenhCatLookupLite,
} from "./phieu-dat-ncc-utils";

interface SupplierNewOrderPopupProps {
  open: boolean;
  newOrders: PhieuDatNccPhuLieu[];
  supplierName: string;
  nccInfo?: { ten_ncc?: string | null; sdt?: string | null; dia_chi?: string | null } | null;
  lenhCatList: ReadonlyArray<LenhCatLookupLite>;
  onAcceptOrder: (order: PhieuDatNccPhuLieu) => Promise<void>;
  onViewDetails: (order: PhieuDatNccPhuLieu) => void;
  onDismissAll: () => void;
}

export function SupplierNewOrderPopup({
  open,
  newOrders,
  supplierName,
  nccInfo,
  lenhCatList,
  onAcceptOrder,
  onViewDetails,
  onDismissAll,
}: SupplierNewOrderPopupProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [acceptingId, setAcceptingId] = useState<string | null>(null);

  const visualLookup = useMemo(() => readLiveAccessoryVisualLookup(), [newOrders]);
  const todayStr = getTodayIsoDate();

  if (!open || newOrders.length === 0) return null;

  const safeIdx = Math.min(activeIndex, newOrders.length - 1);
  const current = newOrders[safeIdx];
  const items = getNormalizedOrderItems(current);
  const lcDetail = getOrderLenhCatDetail(current, lenhCatList);
  const totalBuy = getOrderBuyAmount(current);
  const totalQty = items.reduce((s, it) => s + (Number(it.soLuong) || 0), 0);
  const deadline = getDeliveryDeadlineInfo(current.ngayGiao, current.trangThai, todayStr);

  const handleConfirmAccept = async () => {
    setAcceptingId(current.id);
    try {
      await onAcceptOrder(current);
      if (newOrders.length <= 1) {
        onDismissAll();
      } else if (safeIdx >= newOrders.length - 1) {
        setActiveIndex(0);
      }
    } finally {
      setAcceptingId(null);
    }
  };

  const handlePrint = () => {
    const ok = triggerPrintPhieuDatOrder({
      order: current,
      target: "ncc",
      supplier: nccInfo,
      lenhCatList,
      visualLookup,
    });
    if (!ok) toast.error("Không khởi tạo được bản in phiếu");
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[10040] flex items-end sm:items-center justify-center bg-slate-950/65 backdrop-blur-xs p-0 sm:p-4 animate-in fade-in duration-150"
      onClick={onDismissAll}
    >
      <div
        className="w-full sm:max-w-2xl max-h-[92vh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-white dark:bg-slate-900 border border-teal-200 dark:border-slate-700 shadow-2xl overflow-hidden animate-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header Popup nổi bật kiểu WPA */}
        <div className="bg-gradient-to-r from-[#0F3D4C] via-[#0D6B68] to-emerald-600 px-4 py-4 sm:px-6 text-white shrink-0">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <div className="relative p-2.5 rounded-2xl bg-amber-400 text-slate-950 shadow-md shrink-0">
                <BellRing className="h-5 w-5 animate-bounce" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-300 text-slate-950 text-[10.5px] font-black uppercase tracking-wider">
                    <Sparkles className="h-3 w-3" /> Đơn đặt hàng mới ({newOrders.length})
                  </span>
                  <span className="text-[11px] font-semibold text-teal-100 truncate">
                    Gửi tới {supplierName}
                  </span>
                </div>
                <h2 className="text-base sm:text-lg font-black mt-1 font-mono tracking-tight truncate">
                  {current.maPhieu}
                </h2>
              </div>
            </div>

            <button
              type="button"
              onClick={onDismissAll}
              className="p-2 rounded-xl bg-white/15 hover:bg-white/25 text-white transition cursor-pointer shrink-0"
              aria-label="Đóng thông báo đơn mới"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {newOrders.length > 1 && (
            <div className="mt-3 flex items-center justify-between gap-2 bg-black/20 rounded-xl px-3 py-1.5 text-xs">
              <button
                type="button"
                onClick={() => setActiveIndex((prev) => (prev - 1 + newOrders.length) % newOrders.length)}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-white/15 font-bold cursor-pointer"
              >
                <ChevronLeft className="h-3.5 w-3.5" /> Trước
              </button>
              <span className="font-bold text-amber-200">
                Đơn {safeIdx + 1} / {newOrders.length} chờ nhận
              </span>
              <button
                type="button"
                onClick={() => setActiveIndex((prev) => (prev + 1) % newOrders.length)}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-white/15 font-bold cursor-pointer"
              >
                Tiếp <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* Nội dung chi tiết đơn hàng mới */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {/* Thông tin nhanh + Giá trị + Hạn giao */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            <div className="rounded-2xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 p-3">
              <div className="text-[10.5px] font-bold uppercase text-emerald-700 dark:text-emerald-300">
                Giá trị đơn
              </div>
              <div className="text-base sm:text-lg font-black font-mono text-emerald-800 dark:text-emerald-200 mt-0.5">
                {formatVND(totalBuy)}
              </div>
            </div>
            <div className="rounded-2xl bg-sky-50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800 p-3">
              <div className="text-[10.5px] font-bold uppercase text-sky-700 dark:text-sky-300">
                Tổng số lượng
              </div>
              <div className="text-base sm:text-lg font-black font-mono text-sky-900 dark:text-sky-100 mt-0.5">
                {totalQty.toLocaleString("vi-VN")} {items[0]?.donVi || current.donVi || "bộ"}
              </div>
            </div>
            <div
              className={`col-span-2 sm:col-span-1 rounded-2xl border p-3 ${
                deadline.isOverdue
                  ? "bg-rose-50 border-rose-200 text-rose-800"
                  : "bg-amber-50 border-amber-200 text-amber-900"
              }`}
            >
              <div className="text-[10.5px] font-bold uppercase flex items-center gap-1">
                {deadline.isOverdue ? (
                  <AlertTriangle className="h-3 w-3" />
                ) : (
                  <CalendarClock className="h-3 w-3" />
                )}
                Hạn giao MIMIN
              </div>
              <div className="text-sm sm:text-base font-black font-mono mt-0.5">
                {current.ngayGiao || "---"}
              </div>
              <div className="text-[10.5px] font-semibold opacity-80">{deadline.label}</div>
            </div>
          </div>

          {/* Lệnh cắt liên kết */}
          {lcDetail.groups.length > 0 && (
            <div className="rounded-2xl bg-teal-50/70 dark:bg-teal-950/20 border border-teal-200 dark:border-teal-800 p-3 space-y-1.5">
              <div className="text-xs font-extrabold text-teal-800 dark:text-teal-300 flex items-center gap-1.5">
                <Scissors className="h-3.5 w-3.5" />
                <span>Lệnh cắt &amp; Mã sản phẩm liên kết ({lcDetail.groups.length})</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {lcDetail.groups.map((g) => (
                  <span
                    key={`popup-lc-${g.lenhCatId}`}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white dark:bg-slate-900 border border-teal-200 text-xs font-bold text-slate-800 dark:text-slate-100"
                  >
                    <span className="font-mono text-teal-700">{g.lenhCatId}</span>
                    {(g.maSP || g.tenSP) && (
                      <span className="text-slate-600 dark:text-slate-300">
                        · {[g.maSP, g.tenSP].filter(Boolean).join(" - ")}
                      </span>
                    )}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Danh sách đầy đủ các màu & phụ liệu trong đơn mới */}
          <div className="space-y-2">
            <div className="text-xs font-extrabold text-slate-700 dark:text-slate-200 flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5">
                <Package className="h-4 w-4 text-teal-600" />
                Chi tiết màu sắc &amp; số lượng đặt ({items.length} mục)
              </span>
              <span className="text-[11px] font-medium text-slate-500">
                Giao về: {current.diaChiGiao || "Kho phụ liệu MIMIN"}
              </span>
            </div>

            <div className="space-y-2">
              {items.map((item, idx) => {
                const vis = resolveOrderItemAccessoryVisual(item, visualLookup);
                const qty = Number(item.soLuong) || 0;
                const lineAmount = qty * (Number(item.donGiaMua) || 0);
                return (
                  <div
                    key={`${current.id}-pop-item-${item.id || idx}`}
                    className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/40 p-2.5"
                  >
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <MaterialThumbnail
                        maMau={item.maVatTu}
                        tenMau={item.tenVatTu}
                        category={vis.category}
                        loai={vis.loai}
                        mauSac={vis.mauSac}
                        hinhAnh={vis.hinhAnh}
                        size="sm"
                      />
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-mono text-[11px] font-black px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 text-teal-800 dark:text-teal-300">
                            {item.maVatTu || "VT"}
                          </span>
                          <ColorSwatchBadge
                            maVatTu={item.maVatTu}
                            tenVatTu={item.tenVatTu}
                            mauSac={vis.mauSac || item.mauSac}
                            quyCach={item.quyCach}
                          />
                        </div>
                        <div className="text-xs font-semibold text-slate-700 dark:text-slate-200 truncate">
                          {item.tenVatTu}
                        </div>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-mono text-sm font-black text-slate-900 dark:text-white">
                        {qty.toLocaleString("vi-VN")} {item.donVi}
                      </div>
                      <div className="font-mono text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                        {formatVND(lineAmount)}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {current.ghiChu && (
            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 p-3 text-xs text-slate-600 dark:text-slate-300">
              <b>Ghi chú từ MIMIN:</b> {current.ghiChu}
            </div>
          )}
        </div>

        {/* Footer Action Bar chuẩn WPA Mobile - nút to, rõ, dễ chạm */}
        <div className="p-4 sm:px-6 bg-slate-50 dark:bg-slate-850 border-t border-slate-200 dark:border-slate-800 space-y-2.5 shrink-0">
          <button
            type="button"
            disabled={acceptingId === current.id}
            onClick={handleConfirmAccept}
            className="w-full py-3 px-4 rounded-2xl bg-gradient-to-r from-[#0F3D4C] to-emerald-600 hover:from-[#0c323f] hover:to-emerald-700 disabled:opacity-60 text-white font-black text-sm shadow-md flex items-center justify-center gap-2 transition active:scale-[0.99] cursor-pointer"
          >
            <CheckCircle2 className="h-5 w-5" />
            <span>
              {acceptingId === current.id ? "Đang xác nhận nhận đơn..." : "Nhận đơn & Xác nhận sản xuất ngay"}
            </span>
          </button>

          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="py-2.5 px-2 rounded-xl bg-white hover:bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer"
            >
              <Printer className="h-4 w-4 shrink-0" />
              <span>In phiếu</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onDismissAll();
                onViewDetails(current);
              }}
              className="py-2.5 px-2 rounded-xl bg-white hover:bg-sky-50 text-sky-700 border border-sky-200 text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer"
            >
              <Eye className="h-4 w-4 shrink-0" />
              <span>Chi tiết</span>
            </button>
            <button
              type="button"
              onClick={onDismissAll}
              className="py-2.5 px-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer"
            >
              <span>Để sau</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
