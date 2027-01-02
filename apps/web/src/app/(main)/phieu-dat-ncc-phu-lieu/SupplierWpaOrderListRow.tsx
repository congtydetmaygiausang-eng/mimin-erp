"use client";

import React, { useState } from "react";
import {
  AlertTriangle,
  Building2,
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock,
  Eye,
  FileText,
  MapPin,
  Printer,
  Scissors,
  Sparkles,
  Truck,
  Wrench,
  ZoomIn,
} from "lucide-react";
import type { PhieuDatNccPhuLieu, TrangThaiPhieuDatNcc } from "@/lib/data/phieu-dat-ncc";
import { formatVND } from "@/lib/data/real-data";
import { MaterialThumbnail } from "./material-thumbnail";
import { ColorSwatchBadge } from "./ColorSwatchBadge";
import { CollarPreviewImg } from "./CollarPreviewImg";
import {
  PHIEU_DAT_STATUS_COLORS,
  SUPPLIER_STAGE_STEPS,
  getDeliveryDeadlineInfo,
  getNormalizedOrderItems,
  getOrderBoSummary,
  getOrderBuyAmount,
  getOrderDefectSummary,
  getOrderLenhCatDetail,
  getSupplierDisplayStatusLabel,
  getSupplierStageIndex,
  isInternalMiminOrder,
  resolveOrderColorGallery,
  type AccessoryVisualEntry,
  type LenhCatLookupLite,
  type OrderItemVisualGalleryEntry,
} from "./phieu-dat-ncc-utils";

export interface SupplierWpaOrderListRowProps {
  order: PhieuDatNccPhuLieu;
  todayStr: string;
  isHighlighted?: boolean;
  nextStep: TrangThaiPhieuDatNcc | null;
  dsLenhCat: ReadonlyArray<LenhCatLookupLite>;
  visualLookup: Map<string, AccessoryVisualEntry>;
  onAdvanceStep: (order: PhieuDatNccPhuLieu, nextStep: TrangThaiPhieuDatNcc) => void;
  onOpenDeliveryProof?: (order: PhieuDatNccPhuLieu, mode: "deliver" | "update_proof") => void;
  onPrintOrder: (order: PhieuDatNccPhuLieu) => void;
  onOpenDefectModal: (order: PhieuDatNccPhuLieu) => void;
  onOpenDetails: (order: PhieuDatNccPhuLieu) => void;
  onZoomColorGallery?: (maPhieu: string, entries: OrderItemVisualGalleryEntry[], index: number) => void;
  onZoomProofImage?: (url: string, caption: string) => void;
}

const INITIAL_VISIBLE_ITEMS = 6;

/**
 * Hàng hiển thị Danh Sách đơn hàng chuyên dụng cho Cổng NCC (WPA).
 * Thiết kế 2 cột rõ ràng: Trái là chi tiết màu sắc + mẫu cổ + đơn giá từng dòng,
 * Phải là nơi nhận, đối soát thành tiền/trừ lỗi, chứng từ giao hàng & nút thao tác 4 bước.
 */
export function SupplierWpaOrderListRow({
  order,
  todayStr,
  isHighlighted = false,
  nextStep,
  dsLenhCat,
  visualLookup,
  onAdvanceStep,
  onOpenDeliveryProof,
  onPrintOrder,
  onOpenDefectModal,
  onOpenDetails,
  onZoomColorGallery,
  onZoomProofImage,
}: SupplierWpaOrderListRowProps) {
  const [showAllColors, setShowAllColors] = useState(false);

  const items = getNormalizedOrderItems(order);
  const gallery = resolveOrderColorGallery(order, dsLenhCat, visualLookup);
  const totalQty = items.reduce((sum, it) => sum + (Number(it.soLuong) || 0), 0);
  const totalBuy = getOrderBuyAmount(order);
  const boSummary = getOrderBoSummary(order);
  const lcDetail = getOrderLenhCatDetail(order, dsLenhCat);
  const deadline = getDeliveryDeadlineInfo(order.ngayGiao, order.trangThai, todayStr);
  const defects = getOrderDefectSummary(order);

  const isNewOrder = order.trangThai === "Đã gửi NCC";
  const stageIdx = getSupplierStageIndex(order.trangThai);
  const displayStatus = getSupplierDisplayStatusLabel(order.trangThai);
  const isInternal = isInternalMiminOrder(order);
  const unitLabel = items[0]?.donVi || order.donVi || "bộ";

  const visibleGallery = showAllColors ? gallery : gallery.slice(0, INITIAL_VISIBLE_ITEMS);
  const hiddenCount = Math.max(0, gallery.length - visibleGallery.length);

  const proofImages = order.chungTuGiaoHang?.hinhAnh || [];
  const proofNote = String(order.chungTuGiaoHang?.ghiChu || "").trim();
  const boColorCount =
    new Set(boSummary.boItems.map((it) => `${it.maVatTu}__${it.mauSac}`)).size ||
    boSummary.boItems.length;
  const canManageProof =
    order.trangThai === "Đã giao" || order.trangThai === "Hoàn thành" || proofImages.length > 0;

  const containerRing = isHighlighted
    ? "border-emerald-500 ring-2 ring-emerald-400/35 shadow-md"
    : defects.hasOpenDefect
      ? "border-rose-300/90 dark:border-rose-800/80 shadow-xs"
      : isNewOrder
        ? "border-amber-300/90 dark:border-amber-700/70 shadow-xs"
        : deadline.isOverdue
          ? "border-rose-200 dark:border-rose-800/70 shadow-xs"
          : "border-slate-200/90 dark:border-slate-800 shadow-xs hover:border-teal-300 dark:hover:border-teal-700";

  const renderPrimaryCta = () => {
    if (!nextStep) {
      return (
        <div className="w-full py-2.5 px-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs font-black flex items-center justify-center gap-1.5">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>Đã hoàn tất đơn hàng</span>
        </div>
      );
    }

    if (nextStep === "NCC xác nhận") {
      return (
        <button
          type="button"
          onClick={() => onAdvanceStep(order, nextStep)}
          className="w-full py-2.5 px-3.5 rounded-xl bg-gradient-to-r from-[#0F3D4C] to-emerald-600 hover:from-[#0a2d38] hover:to-emerald-700 text-white text-xs font-black flex items-center justify-center gap-1.5 shadow-sm transition cursor-pointer active:scale-[0.99]"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>Nhận đơn & Xác nhận</span>
        </button>
      );
    }

    if (nextStep === "Đã giao") {
      return (
        <button
          type="button"
          onClick={() =>
            onOpenDeliveryProof
              ? onOpenDeliveryProof(order, "deliver")
              : onAdvanceStep(order, "Đã giao")
          }
          className="w-full py-2.5 px-3.5 rounded-xl bg-gradient-to-r from-[#0F3D4C] to-teal-600 hover:from-[#0a2d38] hover:to-teal-700 text-white text-xs font-black flex items-center justify-center gap-1.5 shadow-sm transition cursor-pointer active:scale-[0.99]"
        >
          <Truck className="w-4 h-4 shrink-0" />
          <span>Giao hàng · Bằng chứng</span>
        </button>
      );
    }

    return (
      <button
        type="button"
        onClick={() => onAdvanceStep(order, nextStep)}
        className="w-full py-2.5 px-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black flex items-center justify-center gap-1.5 shadow-sm transition cursor-pointer active:scale-[0.99]"
      >
        <Check className="w-4 h-4 shrink-0" />
        <span>Xác nhận Hoàn thành</span>
      </button>
    );
  };

  return (
    <article
      className={`rounded-2xl bg-white dark:bg-slate-900 border overflow-hidden transition-all ${containerRing}`}
    >
      {/* Dải đầu phiếu: Mã phiếu, trạng thái 4 bước, lệnh cắt & hạn giao */}
      <div
        className={`px-4 py-3 border-b flex flex-wrap items-center justify-between gap-3 ${
          isNewOrder
            ? "bg-amber-50/75 dark:bg-amber-950/20 border-amber-200/80 dark:border-amber-800/50"
            : defects.hasOpenDefect
              ? "bg-rose-50/60 dark:bg-rose-950/20 border-rose-200/80 dark:border-rose-900/50"
              : "bg-slate-50/80 dark:bg-slate-800/50 border-slate-200/80 dark:border-slate-800"
        }`}
      >
        {/* Nhóm trái: Mã đơn, badge trạng thái, loại đơn, lệnh cắt */}
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          {isNewOrder && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-500 text-white shadow-2xs shrink-0 animate-pulse">
              <Sparkles className="h-2.5 w-2.5" /> MỚI
            </span>
          )}

          <button
            type="button"
            onClick={() => onOpenDetails(order)}
            className="font-mono text-sm font-black text-[#0F3D4C] dark:text-emerald-300 hover:underline cursor-pointer"
            title="Xem chi tiết phiếu đặt hàng"
          >
            {order.maPhieu}
          </button>

          <span
            className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-black whitespace-nowrap ${
              PHIEU_DAT_STATUS_COLORS[order.trangThai] || "bg-slate-100 text-slate-700"
            }`}
          >
            {displayStatus}
          </span>

          {boSummary.isBoOrder && (
            <span className="inline-flex items-center px-2 py-0.5 rounded-lg text-[11px] font-bold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 whitespace-nowrap">
              Đơn Bo · {boColorCount} màu · {totalQty.toLocaleString("vi-VN")} {unitLabel}
            </span>
          )}

          {lcDetail.groups.map((grp) => {
            const productLabel = [grp.maSP, grp.tenSP].filter(Boolean).join(" · ");
            return (
              <span
                key={grp.lenhCatId}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-bold bg-teal-50 dark:bg-teal-950/40 text-teal-800 dark:text-teal-300 border border-teal-200/80 dark:border-teal-800 whitespace-nowrap"
                title={productLabel || grp.lenhCatId}
              >
                <Scissors className="w-3 h-3 shrink-0" />
                <span className="font-mono">{grp.lenhCatId}</span>
                {productLabel && (
                  <span className="text-teal-700/90 dark:text-teal-200 font-semibold max-w-[200px] truncate">
                    · {productLabel}
                  </span>
                )}
              </span>
            );
          })}

          {lcDetail.groups.length === 0 && (order.maSanPhamLC || order.tenSanPhamLC) && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700">
              {[order.maSanPhamLC, order.tenSanPhamLC].filter(Boolean).join(" · ")}
            </span>
          )}

          {/* Badge hạn giao */}
          {deadline.isOverdue ? (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-black bg-rose-100 text-rose-700 border border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800 whitespace-nowrap">
              <AlertTriangle className="w-3 h-3 shrink-0" />
              Trễ {deadline.daysOverdue} ngày
            </span>
          ) : deadline.state === "due_today" ? (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-black bg-rose-100 text-rose-700 border border-rose-200 whitespace-nowrap">
              <Clock className="w-3 h-3 shrink-0" />
              Giao hôm nay
            </span>
          ) : deadline.state === "due_soon" ? (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800 border border-amber-200 whitespace-nowrap">
              <Clock className="w-3 h-3 shrink-0" />
              Còn {deadline.daysRemaining} ngày
            </span>
          ) : !deadline.isUndelivered ? (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-700 border border-emerald-200 whitespace-nowrap">
              <Check className="w-3 h-3 shrink-0" />
              {displayStatus}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 whitespace-nowrap">
              Còn {deadline.daysRemaining} ngày
            </span>
          )}

          {defects.totalDefects > 0 && (
            <button
              type="button"
              onClick={() => onOpenDefectModal(order)}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-black border cursor-pointer transition whitespace-nowrap ${
                defects.hasOpenDefect
                  ? "bg-rose-600 text-white border-rose-600 hover:bg-rose-700"
                  : "bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100"
              }`}
              title="Xem & xử lý lỗi"
            >
              <Wrench className="w-3 h-3 shrink-0" />
              {defects.openDefects > 0
                ? `${defects.openDefects} lỗi (${defects.openDefectUnits} SP)`
                : `${defects.totalDefects} lỗi đã xử lý`}
            </button>
          )}
        </div>

        {/* Nhóm phải: Thanh tiến độ 4 bước tinh gọn + Ngày đặt / Hạn giao */}
        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <div className="hidden sm:flex items-center gap-1 bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-700 rounded-xl px-2 py-1">
            {SUPPLIER_STAGE_STEPS.map((st, idx) => {
              const isDone = stageIdx > idx || (idx === 3 && order.trangThai === "Hoàn thành");
              const isCurrent = stageIdx === idx && !isDone;
              return (
                <React.Fragment key={st.key}>
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10.5px] font-bold whitespace-nowrap transition ${
                      isCurrent
                        ? "bg-[#0F3D4C] text-white shadow-2xs"
                        : isDone
                          ? "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300"
                          : "text-slate-400 dark:text-slate-500"
                    }`}
                  >
                    {isDone && <Check className="w-2.5 h-2.5 shrink-0" />}
                    <span>{st.label}</span>
                  </span>
                  {idx < SUPPLIER_STAGE_STEPS.length - 1 && (
                    <ChevronRight className="w-3 h-3 text-slate-300 dark:text-slate-600 shrink-0" />
                  )}
                </React.Fragment>
              );
            })}
          </div>

          <div className="flex items-center gap-2 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
            <span className="inline-flex items-center gap-1">
              <Calendar className="w-3.5 h-3.5 text-slate-400" />
              Đặt: <b className="font-mono text-slate-800 dark:text-slate-100">{order.ngayDat || "---"}</b>
            </span>
            <span className="text-slate-300 dark:text-slate-700">·</span>
            <span className={deadline.isOverdue ? "text-rose-600 dark:text-rose-400 font-bold" : ""}>
              Hạn: <b className="font-mono">{order.ngayGiao || "---"}</b>
            </span>
          </div>
        </div>
      </div>

      {/* Thân phiếu 2 cột rõ ràng */}
      <div className="p-4 grid grid-cols-1 xl:grid-cols-[1fr_310px] gap-4">
        {/* CỘT TRÁI: CHI TIẾT MÀU SẮC, ẢNH ÁO/BO, ĐƠN GIÁ & SỐ LƯỢNG */}
        <div className="min-w-0 flex flex-col justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Chi tiết vật tư & màu sắc ({gallery.length} dòng)
                </span>
                <span className="text-[11px] text-slate-400 dark:text-slate-500 hidden sm:inline">
                  · Bấm ảnh để phóng to áo & cổ bo
                </span>
              </div>
              <span className="font-mono text-xs font-black text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/40 px-2.5 py-0.5 rounded-lg border border-teal-200/80 dark:border-teal-800">
                Tổng SL: {totalQty.toLocaleString("vi-VN")} {unitLabel}
              </span>
            </div>

            {/* Lưới 2 cột cân đối cho từng dòng màu bo */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {visibleGallery.map((g, idx) => {
                const hasDual = Boolean(g.garmentImage && (g.useCollarCropFromGarment || g.collarImage));
                const unitPrice = Number(g.donGiaMua) || 0;
                return (
                  <div
                    key={g.itemId}
                    className="flex items-center justify-between gap-2.5 rounded-xl bg-slate-50/85 dark:bg-slate-800/45 border border-slate-200/85 dark:border-slate-700/75 px-3 py-2 hover:border-teal-300 dark:hover:border-teal-700 transition"
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      {/* Cặp ảnh Áo mẫu + Cổ bo cắt trực tiếp */}
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => onZoomColorGallery?.(order.maPhieu, gallery, idx)}
                          className="relative group cursor-zoom-in rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500"
                          title="Phóng to ảnh màu áo"
                        >
                          <MaterialThumbnail
                            maMau={g.maVatTu}
                            tenMau={g.tenVatTu}
                            category={g.category}
                            loai={g.loai}
                            mauSac={g.mauSac}
                            hinhAnh={g.garmentImage || g.collarImage}
                            size="sm"
                          />
                          <span className="pointer-events-none absolute -bottom-1 -right-1 rounded-full bg-[#0F3D4C] text-white p-0.5 shadow-xs opacity-90 group-hover:opacity-100">
                            <ZoomIn className="h-2 w-2" />
                          </span>
                        </button>

                        {hasDual && (
                          <button
                            type="button"
                            onClick={() => onZoomColorGallery?.(order.maPhieu, gallery, idx)}
                            className="cursor-zoom-in rounded-xl shrink-0 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                            title="Xem ảnh mẫu cổ bo"
                          >
                            {g.useCollarCropFromGarment && g.garmentImage ? (
                              <div className="h-10 w-10 rounded-xl overflow-hidden border border-emerald-200 dark:border-emerald-700 bg-white">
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

                      {/* Mã vật tư + Ô màu + Tên mô tả */}
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center gap-1 flex-wrap">
                          <span className="font-mono font-black text-[10.5px] px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-teal-800 dark:text-teal-300 shrink-0">
                            {g.displaySku}
                          </span>
                          <ColorSwatchBadge
                            maVatTu={g.maVatTu}
                            tenVatTu={g.tenVatTu}
                            mauSac={g.mauSac}
                            quyCach={g.quyCach}
                          />
                        </div>
                        <div
                          className="text-[11.5px] font-semibold text-slate-700 dark:text-slate-200 truncate"
                          title={g.tenVatTu}
                        >
                          {g.tenVatTu}
                        </div>
                      </div>
                    </div>

                    {/* Số lượng + Đơn giá + Thành tiền dòng */}
                    <div className="text-right shrink-0 pl-1">
                      <div className="font-mono text-xs font-black text-slate-900 dark:text-white whitespace-nowrap">
                        {g.soLuong.toLocaleString("vi-VN")} {g.donVi}
                      </div>
                      <div className="font-mono text-[10.5px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {unitPrice > 0 ? `${formatVND(unitPrice)}/đv` : "Chưa có ĐG"}
                      </div>
                      <div className="font-mono text-[11px] font-extrabold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                        {formatVND(g.thanhTienMua)}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {(hiddenCount > 0 || showAllColors) && gallery.length > INITIAL_VISIBLE_ITEMS && (
              <div className="mt-2">
                <button
                  type="button"
                  onClick={() => setShowAllColors((prev) => !prev)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold text-[#0F3D4C] dark:text-emerald-300 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 transition cursor-pointer"
                >
                  {showAllColors ? (
                    <>
                      <ChevronUp className="w-3.5 h-3.5" />
                      <span>Thu gọn bớt màu</span>
                    </>
                  ) : (
                    <>
                      <ChevronDown className="w-3.5 h-3.5" />
                      <span>Xem thêm {hiddenCount} màu còn lại ({gallery.length} dòng)</span>
                    </>
                  )}
                </button>
              </div>
            )}
          </div>

          {/* Ghi chú đơn & Tóm tắt Lỗi (nếu có) */}
          {(order.ghiChu || defects.totalDefects > 0) && (
            <div className="space-y-2 pt-1">
              {order.ghiChu && (
                <div className="flex items-start gap-1.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200/70 dark:border-amber-800/40 px-3 py-1.5 text-[11.5px] text-amber-900 dark:text-amber-200">
                  <FileText className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-600" />
                  <span>
                    <b>Ghi chú MIMIN:</b> {order.ghiChu}
                  </span>
                </div>
              )}

              {defects.totalDefects > 0 && (
                <div
                  className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-[11.5px] ${
                    defects.hasOpenDefect
                      ? "bg-rose-50/90 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800 text-rose-900 dark:text-rose-200"
                      : "bg-emerald-50/80 dark:bg-emerald-950/25 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200"
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <AlertTriangle
                      className={`w-4 h-4 shrink-0 ${
                        defects.hasOpenDefect ? "text-rose-600" : "text-emerald-600"
                      }`}
                    />
                    <span className="font-bold">
                      {defects.openDefects > 0
                        ? `${defects.openDefects} lỗi đang mở (${defects.openDefectUnits.toLocaleString("vi-VN")} SP)`
                        : `${defects.totalDefects} lỗi đã ghi nhận (${defects.totalDefectUnits.toLocaleString("vi-VN")} SP)`}
                    </span>
                    {defects.totalDeductionAmount > 0 && (
                      <span className="font-mono font-black text-rose-700 dark:text-rose-300 bg-white/80 dark:bg-slate-900/80 px-2 py-0.5 rounded-md border border-rose-200 dark:border-rose-800">
                        Trừ công nợ: -{formatVND(defects.totalDeductionAmount)}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenDefectModal(order)}
                    className="font-black underline cursor-pointer shrink-0 hover:opacity-80"
                  >
                    Xem & phản hồi →
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* CỘT PHẢI: NƠI NHẬN, ĐỐI SOÁT CÔNG NỢ, BẰNG CHỨNG & THAO TÁC */}
        <div className="xl:border-l xl:border-slate-200/80 dark:xl:border-slate-800 xl:pl-4 flex flex-col justify-between gap-3 pt-3 xl:pt-0 border-t xl:border-t-0 border-slate-100 dark:border-slate-800">
          <div className="space-y-2.5">
            {/* Nơi nhận / Mục đích */}
            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/70 px-3 py-2">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-0.5">
                Đơn vị nhận hàng
              </div>
              {isInternal ? (
                <div className="flex items-center gap-1.5 text-xs font-bold text-[#0F3D4C] dark:text-teal-300">
                  <Building2 className="w-3.5 h-3.5 shrink-0" />
                  <span>Kho phụ liệu MIMIN (Nội bộ)</span>
                </div>
              ) : (
                <div className="space-y-0.5">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-100">
                    <MapPin className="w-3.5 h-3.5 shrink-0 text-emerald-600" />
                    <span className="truncate">
                      {order.giaoThangKhach ? "Giao thẳng khách hàng" : "Đơn đặt theo khách"} ({order.maKhachHang || "KH"})
                    </span>
                  </div>
                  {order.diaChiGiao && (
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-1 pl-5">
                      {order.diaChiGiao}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Khối Đối soát tiền hàng & trừ lỗi */}
            <div className="rounded-xl bg-emerald-50/70 dark:bg-emerald-950/25 border border-emerald-200/85 dark:border-emerald-800/60 px-3 py-2.5 space-y-1">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-slate-600 dark:text-slate-300">Giá trị đơn hàng</span>
                <span
                  className={`font-mono font-bold ${
                    defects.totalDeductionAmount > 0
                      ? "text-slate-500 line-through"
                      : "text-sm font-black text-emerald-700 dark:text-emerald-300"
                  }`}
                >
                  {formatVND(totalBuy)}
                </span>
              </div>

              {defects.totalDeductionAmount > 0 && (
                <>
                  <div className="flex items-center justify-between gap-2 text-[11.5px]">
                    <span className="font-semibold text-rose-700 dark:text-rose-300">
                      Trừ lỗi ({defects.totalDefectUnits} SP)
                    </span>
                    <span className="font-mono font-bold text-rose-600 dark:text-rose-400">
                      -{formatVND(defects.totalDeductionAmount)}
                    </span>
                  </div>
                  <div className="pt-1 border-t border-emerald-200/70 dark:border-emerald-800/60 flex items-center justify-between gap-2">
                    <span className="text-xs font-black text-emerald-800 dark:text-emerald-200">
                      Thực nhận dự kiến
                    </span>
                    <span className="font-mono text-sm font-black text-emerald-700 dark:text-emerald-300">
                      {formatVND(defects.netOrderAmount)}
                    </span>
                  </div>
                </>
              )}
            </div>

            {/* Bằng chứng giao hàng (nếu có hoặc đã giao) */}
            {canManageProof && (
              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/70 px-3 py-2 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-700 dark:text-slate-200">
                    <Camera className="w-3.5 h-3.5 text-teal-600" />
                    Bằng chứng ({proofImages.length})
                  </span>
                  {onOpenDeliveryProof && (
                    <button
                      type="button"
                      onClick={() => onOpenDeliveryProof(order, "update_proof")}
                      className="text-[11px] font-bold text-teal-700 dark:text-teal-300 hover:underline cursor-pointer"
                    >
                      {proofImages.length > 0 ? "+ Bổ sung" : "+ Thêm ảnh"}
                    </button>
                  )}
                </div>

                {proofImages.length > 0 ? (
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {proofImages.slice(0, 4).map((file, idx) => (
                      <button
                        key={file.id || `${file.name}-${idx}`}
                        type="button"
                        onClick={() =>
                          onZoomProofImage?.(
                            file.dataUrl,
                            `Bằng chứng giao hàng ${order.maPhieu} (#${idx + 1})`
                          )
                        }
                        className="h-9 w-9 rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 bg-white hover:ring-2 hover:ring-teal-500 cursor-zoom-in transition"
                        title="Phóng to ảnh giao hàng"
                      >
                        <img
                          src={file.dataUrl}
                          alt={file.name || `Bằng chứng ${idx + 1}`}
                          className="h-full w-full object-cover"
                        />
                      </button>
                    ))}
                    {proofImages.length > 4 && (
                      <span className="text-[10.5px] font-bold text-slate-500 px-1.5">
                        +{proofImages.length - 4} ảnh
                      </span>
                    )}
                  </div>
                ) : (
                  <div className="text-[11px] text-slate-400">
                    Chưa đính kèm ảnh/chứng từ giao hàng
                  </div>
                )}

                {proofNote && (
                  <div className="text-[10.5px] text-slate-500 dark:text-slate-400 line-clamp-2">
                    {proofNote}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Nhóm nút thao tác */}
          <div className="space-y-2 pt-1">
            {renderPrimaryCta()}

            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={() => onPrintOrder(order)}
                className="py-1.5 px-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-bold flex items-center justify-center gap-1 transition cursor-pointer"
                title="In phiếu đặt hàng"
              >
                <Printer className="w-3.5 h-3.5 shrink-0" />
                <span>In phiếu</span>
              </button>

              <button
                type="button"
                onClick={() => onOpenDefectModal(order)}
                className={`py-1.5 px-2 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1 border transition cursor-pointer ${
                  defects.hasOpenDefect
                    ? "bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800"
                    : "bg-amber-50/80 hover:bg-amber-100 text-amber-800 border-amber-200/80 dark:bg-amber-950/30 dark:text-amber-300 dark:border-amber-800"
                }`}
                title="Xem & xử lý lỗi"
              >
                <Wrench className="w-3.5 h-3.5 shrink-0" />
                <span>{defects.totalDefects > 0 ? `Lỗi (${defects.totalDefects})` : "Lỗi"}</span>
              </button>

              <button
                type="button"
                onClick={() => onOpenDetails(order)}
                className="py-1.5 px-2 rounded-xl bg-teal-50/80 hover:bg-teal-100 text-teal-800 border border-teal-200/80 dark:bg-teal-950/30 dark:text-teal-300 dark:border-teal-800 text-[11px] font-bold flex items-center justify-center gap-1 transition cursor-pointer"
                title="Xem chi tiết đầy đủ"
              >
                <Eye className="w-3.5 h-3.5 shrink-0" />
                <span>Chi tiết</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </article>
  );
}
