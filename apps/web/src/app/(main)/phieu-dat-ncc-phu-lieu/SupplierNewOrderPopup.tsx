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
  ZoomIn,
} from "lucide-react";
import type { PhieuDatNccPhuLieu } from "@/lib/data/phieu-dat-ncc";
import { formatVND } from "@/lib/data/real-data";
import { MaterialThumbnail } from "./material-thumbnail";
import { ColorSwatchBadge } from "./ColorSwatchBadge";
import { OrderColorImageLightbox } from "./OrderColorImageLightbox";
import { PhieuDatPrintPreviewModal } from "./PhieuDatPrintPreviewModal";
import { CollarPreviewImg } from "./CollarPreviewImg";
import {
  getDeliveryDeadlineInfo,
  getNormalizedOrderItems,
  getOrderBuyAmount,
  getOrderLenhCatDetail,
  getTodayIsoDate,
  readLiveAccessoryVisualLookup,
  resolveOrderColorGallery,
  type LenhCatLookupLite,
} from "./phieu-dat-ncc-utils";

interface SupplierNewOrderPopupProps {
  open: boolean;
  newOrders: PhieuDatNccPhuLieu[];
  supplierName: string;
  nccInfo?: {
    ten_ncc?: string | null;
    sdt?: string | null;
    dia_chi?: string | null;
    nguoi_lh?: string | null;
    mst?: string | null;
  } | null;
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
  const [zoomIndex, setZoomIndex] = useState<number | null>(null);
  const [showPrintModal, setShowPrintModal] = useState(false);

  const visualLookup = useMemo(() => readLiveAccessoryVisualLookup(), [newOrders]);
  const todayStr = getTodayIsoDate();

  if (!open || newOrders.length === 0) return null;

  const safeIdx = Math.min(activeIndex, newOrders.length - 1);
  const current = newOrders[safeIdx];
  const items = getNormalizedOrderItems(current);
  const gallery = resolveOrderColorGallery(current, lenhCatList, visualLookup);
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

  return (
    <>
      <div
        role="dialog"
        aria-modal="true"
        className="fixed inset-0 z-[10040] flex items-end sm:items-center justify-center bg-slate-950/65 backdrop-blur-xs p-2 sm:p-4 animate-in fade-in duration-150"
        onClick={onDismissAll}
      >
        <div
          className="w-full max-w-[420px] max-h-[90vh] flex flex-col rounded-3xl bg-white dark:bg-slate-900 border-2 border-teal-200 dark:border-slate-700 shadow-2xl overflow-hidden animate-in zoom-in-95 duration-150"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header Popup đồng bộ kích thước chuẩn thẻ WPA Mobile */}
          <div className="bg-gradient-to-r from-[#0F3D4C] via-[#0D6B68] to-emerald-600 px-4 py-3 text-white shrink-0">
            <div className="flex items-start justify-between gap-2.5">
              <div className="flex items-start gap-2.5 min-w-0">
                <div className="relative p-2 rounded-xl bg-amber-400 text-slate-950 shadow-sm shrink-0">
                  <BellRing className="h-4 w-4 animate-bounce" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-300 text-slate-950 text-[10px] font-black uppercase tracking-wider">
                      <Sparkles className="h-2.5 w-2.5" /> Đơn mới ({newOrders.length})
                    </span>
                    <span className="text-[10.5px] font-semibold text-teal-100 truncate max-w-[165px]">
                      {supplierName}
                    </span>
                  </div>
                  <h2 className="text-sm font-black mt-1 font-mono tracking-tight truncate">
                    {current.maPhieu}
                  </h2>
                </div>
              </div>

              <button
                type="button"
                onClick={onDismissAll}
                className="p-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white transition cursor-pointer shrink-0"
                aria-label="Đóng thông báo đơn mới"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {newOrders.length > 1 && (
              <div className="mt-2.5 flex items-center justify-between gap-2 bg-black/20 rounded-xl px-2.5 py-1 text-[11px]">
                <button
                  type="button"
                  onClick={() => setActiveIndex((prev) => (prev - 1 + newOrders.length) % newOrders.length)}
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-lg hover:bg-white/15 font-bold cursor-pointer"
                >
                  <ChevronLeft className="h-3.5 w-3.5" /> Trước
                </button>
                <span className="font-bold text-amber-200">
                  Đơn {safeIdx + 1} / {newOrders.length} chờ nhận
                </span>
                <button
                  type="button"
                  onClick={() => setActiveIndex((prev) => (prev + 1) % newOrders.length)}
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-lg hover:bg-white/15 font-bold cursor-pointer"
                >
                  Tiếp <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>

          {/* Nội dung chi tiết đơn hàng mới đồng bộ bố cục card WPA Mobile */}
          <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
            {/* Thông tin nhanh 3 ô ngang gọn vừa khung WPA mobile */}
            <div className="grid grid-cols-3 gap-1.5">
              <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 px-2.5 py-2">
                <div className="text-[9.5px] font-bold uppercase text-emerald-700 dark:text-emerald-300 truncate">
                  Giá trị đơn
                </div>
                <div className="text-xs sm:text-sm font-black font-mono text-emerald-800 dark:text-emerald-200 mt-0.5 truncate">
                  {formatVND(totalBuy)}
                </div>
              </div>
              <div className="rounded-xl bg-sky-50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800 px-2.5 py-2">
                <div className="text-[9.5px] font-bold uppercase text-sky-700 dark:text-sky-300 truncate">
                  Tổng SL
                </div>
                <div className="text-xs sm:text-sm font-black font-mono text-sky-900 dark:text-sky-100 mt-0.5 truncate">
                  {totalQty.toLocaleString("vi-VN")} {items[0]?.donVi || current.donVi || "bộ"}
                </div>
              </div>
              <div
                className={`rounded-xl border px-2.5 py-2 ${
                  deadline.isOverdue
                    ? "bg-rose-50 border-rose-200 text-rose-800"
                    : "bg-amber-50 border-amber-200 text-amber-900"
                }`}
              >
                <div className="text-[9.5px] font-bold uppercase flex items-center gap-1 truncate">
                  {deadline.isOverdue ? (
                    <AlertTriangle className="h-2.5 w-2.5 shrink-0" />
                  ) : (
                    <CalendarClock className="h-2.5 w-2.5 shrink-0" />
                  )}
                  <span className="truncate">Hạn giao</span>
                </div>
                <div className="text-xs font-black font-mono mt-0.5 truncate">
                  {current.ngayGiao || "---"}
                </div>
                <div className="text-[9.5px] font-semibold opacity-80 truncate">{deadline.label}</div>
              </div>
            </div>

            {/* Lệnh cắt liên kết */}
            {lcDetail.groups.length > 0 && (
              <div className="rounded-xl bg-teal-50/70 dark:bg-teal-950/20 border border-teal-200 dark:border-teal-800 px-2.5 py-2 space-y-1">
                <div className="text-[10.5px] font-extrabold text-teal-800 dark:text-teal-300 flex items-center gap-1">
                  <Scissors className="h-3 w-3 shrink-0" />
                  <span>Lệnh cắt &amp; SP ({lcDetail.groups.length})</span>
                </div>
                <div className="flex flex-wrap gap-1">
                  {lcDetail.groups.map((g) => (
                    <span
                      key={`popup-lc-${g.lenhCatId}`}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white dark:bg-slate-900 border border-teal-200 text-[11px] font-bold text-slate-800 dark:text-slate-100"
                    >
                      <span className="font-mono text-teal-700">{g.lenhCatId}</span>
                      {(g.maSP || g.tenSP) && (
                        <span className="text-slate-600 dark:text-slate-300 truncate max-w-[180px]">
                          · {[g.maSP, g.tenSP].filter(Boolean).join(" - ")}
                        </span>
                      )}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Danh sách màu áo + Bo cổ gọn chuẩn thẻ WPA Mobile */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-extrabold text-slate-600 dark:text-slate-300 flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1 uppercase tracking-wider">
                  <Package className="h-3.5 w-3.5 text-teal-600" />
                  Màu &amp; Bo cổ ({gallery.length} màu)
                </span>
                <span className="text-[10px] font-semibold text-teal-700 dark:text-teal-300 inline-flex items-center gap-0.5">
                  <ZoomIn className="h-2.5 w-2.5" /> Bấm ảnh xem lớn
                </span>
              </div>

              <div className="space-y-1.5">
                {gallery.map((g, idx) => {
                  const hasDual =
                    Boolean(g.garmentImage) &&
                    Boolean(g.collarImage) &&
                    g.garmentImage !== g.collarImage;
                  return (
                    <div
                      key={`${current.id}-pop-item-${g.itemId || idx}`}
                      className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/85 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-800/45 px-2.5 py-2 hover:border-teal-300 transition"
                    >
                      <div className="flex items-center gap-2 min-w-0 flex-1">
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => setZoomIndex(idx)}
                            title="Bấm xem ảnh màu áo & bo cổ cỡ lớn"
                            className="group relative cursor-zoom-in rounded-xl focus:outline-none"
                          >
                            <MaterialThumbnail
                              maMau={g.maVatTu}
                              tenMau={g.tenVatTu}
                              category={g.category}
                              loai={g.loai}
                              mauSac={g.mauSac}
                              hinhAnh={g.garmentImage || g.collarImage}
                              size="sm"
                              className="ring-1 ring-slate-200 group-hover:ring-2 group-hover:ring-[#0F3D4C] transition"
                            />
                            <span className="absolute -bottom-1 -right-1 rounded-full bg-[#0F3D4C] text-white p-0.5 shadow-xs">
                              <ZoomIn className="h-2 w-2" />
                            </span>
                          </button>

                          {hasDual && (
                            <button
                              type="button"
                              onClick={() => setZoomIndex(idx)}
                              title={g.useCollarCropFromGarment ? "Cổ áo cắt từ ảnh mẫu" : "Ảnh mẫu Bo cổ"}
                              className="cursor-zoom-in rounded-xl shrink-0"
                            >
                              {g.useCollarCropFromGarment && g.garmentImage ? (
                                <div className="h-10 w-10 rounded-xl overflow-hidden border border-emerald-200 bg-white">
                                  <CollarPreviewImg
                                    garmentUrl={g.garmentImage}
                                    fallbackCollarUrl={g.collarImage}
                                    preferCroppedCollar
                                    alt={`Cổ ${g.colorMeta.displayColorName}`}
                                    className="h-full w-full object-cover"
                                  />
                                </div>
                              ) : (
                                <MaterialThumbnail
                                  maMau={g.maVatTu}
                                  tenMau={g.tenVatTu}
                                  category="bo_co"
                                  loai="Bo cổ"
                                  mauSac={g.mauSac}
                                  hinhAnh={g.collarImage}
                                  size="sm"
                                  className="ring-1 ring-emerald-200"
                                />
                              )}
                            </button>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => setZoomIndex(idx)}
                          className="min-w-0 flex-1 space-y-0.5 text-left cursor-pointer"
                        >
                          <div className="flex items-center gap-1 flex-wrap">
                            <span className="font-mono text-[10px] font-black px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 text-teal-800 dark:text-teal-300">
                              {g.displaySku}
                            </span>
                            <ColorSwatchBadge
                              maVatTu={g.maVatTu}
                              tenVatTu={g.tenVatTu}
                              mauSac={g.mauSac}
                              quyCach={g.quyCach}
                            />
                          </div>
                          <div className="text-[11px] font-medium text-slate-600 dark:text-slate-300 truncate">
                            {g.tenVatTu}
                          </div>
                        </button>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-mono text-xs font-black text-slate-900 dark:text-white">
                          {g.soLuong.toLocaleString("vi-VN")} {g.donVi}
                        </div>
                        <div className="font-mono text-[10.5px] font-bold text-emerald-700 dark:text-emerald-400">
                          {formatVND(g.thanhTienMua)}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {current.ghiChu && (
              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 px-3 py-2 text-[11px] text-slate-600 dark:text-slate-300">
                <b>Ghi chú từ MIMIN:</b> {current.ghiChu}
              </div>
            )}
          </div>

          {/* Footer Action Bar đồng bộ nút WPA Mobile */}
          <div className="p-3.5 bg-slate-50 dark:bg-slate-850 border-t border-slate-200 dark:border-slate-800 space-y-2 shrink-0">
            <button
              type="button"
              disabled={acceptingId === current.id}
              onClick={handleConfirmAccept}
              className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-[#0F3D4C] to-emerald-600 hover:from-[#0c323f] hover:to-emerald-700 disabled:opacity-60 text-white font-black text-xs sm:text-sm shadow-sm flex items-center justify-center gap-2 transition active:scale-[0.99] cursor-pointer"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>
                {acceptingId === current.id ? "Đang xác nhận..." : "Nhận & Xác nhận đơn ngay"}
              </span>
            </button>

            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setShowPrintModal(true)}
                className="py-2 px-2 rounded-xl bg-white hover:bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-bold flex items-center justify-center gap-1 transition cursor-pointer"
              >
                <Printer className="h-3.5 w-3.5 shrink-0" />
                <span>In phiếu</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onDismissAll();
                  onViewDetails(current);
                }}
                className="py-2 px-2 rounded-xl bg-white hover:bg-sky-50 text-sky-700 border border-sky-200 text-xs font-bold flex items-center justify-center gap-1 transition cursor-pointer"
              >
                <Eye className="h-3.5 w-3.5 shrink-0" />
                <span>Chi tiết</span>
              </button>
              <button
                type="button"
                onClick={onDismissAll}
                className="py-2 px-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 text-xs font-bold flex items-center justify-center gap-1 transition cursor-pointer"
              >
                <span>Để sau</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      <OrderColorImageLightbox
        open={zoomIndex !== null}
        onClose={() => setZoomIndex(null)}
        maPhieu={current.maPhieu}
        entries={gallery}
        initialIndex={zoomIndex ?? 0}
      />

      <PhieuDatPrintPreviewModal
        open={showPrintModal}
        onClose={() => setShowPrintModal(false)}
        order={current}
        target="ncc"
        supplier={nccInfo}
        lenhCatList={lenhCatList}
        visualLookup={visualLookup}
      />
    </>
  );
}
