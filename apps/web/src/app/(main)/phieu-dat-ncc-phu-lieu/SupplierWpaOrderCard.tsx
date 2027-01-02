"use client";

import { useState } from "react";
import {
  AlertTriangle,
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Eye,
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
  resolveOrderColorGallery,
  type AccessoryVisualEntry,
  type LenhCatLookupLite,
  type OrderItemVisualGalleryEntry,
} from "./phieu-dat-ncc-utils";

function getSupplierPrimaryCtaLabel(nextStep: TrangThaiPhieuDatNcc): string {
  if (nextStep === "NCC xác nhận") return "Nhận & Xác nhận đơn";
  if (nextStep === "Đã giao") return "Giao hàng (Kèm bằng chứng nếu có)";
  if (nextStep === "Hoàn thành") return "Xác nhận hoàn thành";
  return `Chuyển sang ${getSupplierDisplayStatusLabel(nextStep)}`;
}

interface SupplierWpaOrderCardProps {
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

/**
 * Card đơn đặt hàng đồng bộ chuẩn WPA Mobile dành cho User Nhà Cung Cấp:
 * - Hiển thị đầy đủ các màu sắc + ảnh mẫu + chấm màu/sọc bo rõ ràng
 * - Thanh tiến độ tối giản 4 bước: Chờ nhận -> Xác nhận -> Giao hàng -> Hoàn thành
 * - Hỗ trợ đính kèm & xem bằng chứng giao hàng (nếu có)
 */
export function SupplierWpaOrderCard({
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
}: SupplierWpaOrderCardProps) {
  const [showAllColors, setShowAllColors] = useState(false);

  const items = getNormalizedOrderItems(order);
  const gallery = resolveOrderColorGallery(order, dsLenhCat, visualLookup);
  const totalQty = items.reduce((s, it) => s + (Number(it.soLuong) || 0), 0);
  const totalBuy = getOrderBuyAmount(order);
  const boSummary = getOrderBoSummary(order);
  const lcDetail = getOrderLenhCatDetail(order, dsLenhCat);
  const deadline = getDeliveryDeadlineInfo(order.ngayGiao, order.trangThai, todayStr);
  const defects = getOrderDefectSummary(order);
  const isNewOrder = order.trangThai === "Đã gửi NCC";
  const statusClass =
    PHIEU_DAT_STATUS_COLORS[order.trangThai] || "bg-slate-100 text-slate-700 border-slate-200";

  const visibleGallery = showAllColors || gallery.length <= 6 ? gallery : gallery.slice(0, 6);
  const hiddenCount = Math.max(0, gallery.length - visibleGallery.length);
  const stepIndex = Math.max(0, getSupplierStageIndex(order.trangThai));
  const statusDisplayLabel = getSupplierDisplayStatusLabel(order.trangThai);
  const proofFiles = order.chungTuGiaoHang?.hinhAnh || [];
  const proofNote = order.chungTuGiaoHang?.ghiChu || "";
  const hasDeliveryProof = proofFiles.length > 0 || Boolean(proofNote);
  const canAttachProof = order.trangThai === "Đã giao" || order.trangThai === "Hoàn thành";

  return (
    <article
      className={`bg-white dark:bg-slate-900 rounded-2xl sm:rounded-3xl border-2 shadow-sm hover:shadow-md transition-all flex flex-col overflow-hidden ${
        isNewOrder
          ? "border-blue-400 dark:border-blue-600 ring-2 ring-blue-500/15"
          : defects.hasOpenDefect || deadline.isOverdue
          ? "border-rose-300 dark:border-rose-800"
          : isHighlighted
          ? "border-sky-400 ring-2 ring-sky-400/20"
          : "border-slate-200/90 dark:border-slate-800"
      }`}
    >
      {/* 1. HEADER THẺ WPA */}
      <div
        onClick={() => onOpenDetails(order)}
        className={`px-4 py-3.5 border-b cursor-pointer flex items-start justify-between gap-2.5 ${
          isNewOrder
            ? "bg-gradient-to-r from-blue-50 via-sky-50/70 to-teal-50/50 dark:from-blue-950/40 dark:to-slate-900 border-blue-200/80"
            : "bg-slate-50/80 dark:bg-slate-800/40 border-slate-200/70 dark:border-slate-800"
        }`}
      >
        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-1.5 flex-wrap">
            {isNewOrder && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[10px] font-black uppercase tracking-wide shadow-2xs">
                <Sparkles className="h-2.5 w-2.5" /> MỚI
              </span>
            )}
            <span className="font-mono font-black text-xs sm:text-sm text-[#0F3D4C] dark:text-teal-300">
              {order.maPhieu}
            </span>
            {boSummary.isBoOrder && (
              <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded-md bg-amber-100 text-amber-800 border border-amber-200">
                Đơn Bo · {items.length} màu
              </span>
            )}
          </div>

          {/* Lệnh cắt & Sản phẩm */}
          <div className="flex items-center gap-1.5 flex-wrap">
            {lcDetail.groups.map((g) => (
              <span
                key={`${order.id}-wpa-lc-${g.lenhCatId}`}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-200 border border-teal-200/80 text-[11px] font-bold"
              >
                <Scissors className="h-3 w-3 shrink-0" />
                <span className="font-mono">{g.lenhCatId}</span>
                {(g.maSP || g.tenSP) && (
                  <span className="text-slate-600 dark:text-slate-300 font-semibold truncate max-w-[140px]">
                    · {g.maSP || g.tenSP}
                  </span>
                )}
              </span>
            ))}
            <span className="inline-flex items-center gap-1 text-[11px] text-slate-500 font-medium">
              <Calendar className="h-3 w-3" /> Đặt: {order.ngayDat}
            </span>
          </div>
        </div>

        <div className="flex flex-col items-end gap-1 shrink-0">
          <span className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-extrabold border ${statusClass}`}>
            {statusDisplayLabel}
          </span>
          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${
              deadline.isOverdue
                ? "bg-rose-100 text-rose-700 border-rose-200"
                : deadline.state === "delivered"
                ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                : "bg-white text-slate-600 border-slate-200"
            }`}
          >
            {deadline.isOverdue && <AlertTriangle className="h-2.5 w-2.5" />}
            Hạn: {order.ngayGiao || "---"}
          </span>
        </div>
      </div>

      {/* 2. DANH SÁCH MÀU SẮC & VẬT TƯ HIỂN THỊ RÕ RÀNG */}
      <div className="p-3.5 sm:p-4 space-y-2.5 flex-1">
        <div className="flex items-center justify-between text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
          <span>Chi tiết màu &amp; số lượng ({items.length} dòng)</span>
          <span className="font-mono text-teal-700 dark:text-teal-300">
            Tổng: {totalQty.toLocaleString("vi-VN")} {items[0]?.donVi || order.donVi}
          </span>
        </div>

        <div className="space-y-1.5">
          {visibleGallery.map((g, idx) => {
            const hasDual =
              Boolean(g.garmentImage) &&
              Boolean(g.collarImage) &&
              g.garmentImage !== g.collarImage;
            return (
              <div
                key={`${order.id}-wpa-line-${g.itemId || idx}`}
                onClick={() => onOpenDetails(order)}
                className="flex items-center justify-between gap-2.5 rounded-xl bg-slate-50/90 dark:bg-slate-800/45 border border-slate-200/80 dark:border-slate-700/70 px-2.5 py-2 hover:bg-teal-50/40 transition cursor-pointer"
              >
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <div
                    className="flex items-center gap-1 shrink-0"
                    onClick={(e) => {
                      if (!onZoomColorGallery) return;
                      e.stopPropagation();
                      onZoomColorGallery(order.maPhieu, gallery, idx);
                    }}
                  >
                    <div className="relative">
                      <MaterialThumbnail
                        maMau={g.maVatTu}
                        tenMau={g.tenVatTu}
                        category={g.category}
                        loai={g.loai}
                        mauSac={g.mauSac}
                        hinhAnh={g.garmentImage || g.collarImage}
                        size="sm"
                        zoomTitle="Bấm để phóng to ảnh màu áo"
                        onClick={
                          onZoomColorGallery
                            ? (e) => {
                                e.stopPropagation();
                                onZoomColorGallery(order.maPhieu, gallery, idx);
                              }
                            : undefined
                        }
                      />
                      {onZoomColorGallery && (
                        <span className="pointer-events-none absolute -bottom-1 -right-1 rounded-full bg-[#0F3D4C] text-white p-0.5 shadow-xs">
                          <ZoomIn className="h-2 w-2" />
                        </span>
                      )}
                    </div>
                    {hasDual && (
                      g.useCollarCropFromGarment && g.garmentImage ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            if (!onZoomColorGallery) return;
                            e.stopPropagation();
                            onZoomColorGallery(order.maPhieu, gallery, idx);
                          }}
                          title="Cổ áo cắt từ ảnh mẫu (bấm để phóng to)"
                          className="h-10 w-10 rounded-xl overflow-hidden border border-emerald-200 bg-white cursor-zoom-in shrink-0"
                        >
                          <CollarPreviewImg
                            garmentUrl={g.garmentImage}
                            fallbackCollarUrl={g.collarImage}
                            preferCroppedCollar
                            alt={`Cổ ${g.colorMeta.displayColorName}`}
                            className="h-full w-full object-cover"
                          />
                        </button>
                      ) : (
                        <MaterialThumbnail
                          maMau={g.maVatTu}
                          tenMau={g.tenVatTu}
                          category="bo_co"
                          loai="Bo cổ"
                          mauSac={g.mauSac}
                          hinhAnh={g.collarImage}
                          size="sm"
                          className="opacity-95"
                          zoomTitle="Ảnh Bo cổ"
                          onClick={
                            onZoomColorGallery
                              ? (e) => {
                                  e.stopPropagation();
                                  onZoomColorGallery(order.maPhieu, gallery, idx);
                                }
                              : undefined
                          }
                        />
                      )
                    )}
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-mono text-[10.5px] font-black px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 text-teal-800 dark:text-teal-300 shrink-0">
                        {g.displaySku}
                      </span>
                      <ColorSwatchBadge
                        maVatTu={g.maVatTu}
                        tenVatTu={g.tenVatTu}
                        mauSac={g.mauSac}
                        quyCach={g.quyCach}
                      />
                    </div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-300 truncate">
                      {g.tenVatTu}
                    </div>
                  </div>
                </div>

                <div className="text-right shrink-0">
                  <div className="font-mono text-xs sm:text-sm font-black text-slate-900 dark:text-white">
                    {g.soLuong.toLocaleString("vi-VN")} {g.donVi}
                  </div>
                  <div className="font-mono text-[10.5px] font-bold text-emerald-700 dark:text-emerald-400">
                    {formatVND(g.thanhTienMua)}
                  </div>
                </div>
              </div>
            );
          })}

          {hiddenCount > 0 && (
            <button
              type="button"
              onClick={() => setShowAllColors(true)}
              className="w-full py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
            >
              <ChevronDown className="h-3.5 w-3.5" /> Xem thêm {hiddenCount} màu còn lại
            </button>
          )}
          {showAllColors && items.length > 6 && (
            <button
              type="button"
              onClick={() => setShowAllColors(false)}
              className="w-full py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
            >
              <ChevronUp className="h-3.5 w-3.5" /> Thu gọn danh sách màu
            </button>
          )}
        </div>

        {/* Chi tiết lỗi & khấu trừ công nợ hiển thị trực tiếp cho NCC */}
        {defects.totalDefects > 0 && (
          <div
            onClick={() => onOpenDefectModal(order)}
            className={`w-full text-left rounded-xl border p-2.5 space-y-1.5 text-xs transition cursor-pointer ${
              defects.hasOpenDefect
                ? "bg-rose-50 hover:bg-rose-100/90 border-rose-300 text-rose-900"
                : defects.totalDeductionAmount > 0
                ? "bg-amber-50 hover:bg-amber-100/80 border-amber-200 text-amber-900"
                : "bg-emerald-50 hover:bg-emerald-100 border-emerald-200 text-emerald-800"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-extrabold min-w-0">
                <Wrench className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">
                  {defects.hasOpenDefect
                    ? `${defects.openDefects} lỗi từ MIMIN (${defects.openDefectUnits} ${items[0]?.donVi || "bộ"})`
                    : `${defects.resolvedDefects} lỗi đã xử lý (${defects.totalDefectUnits} ${items[0]?.donVi || "bộ"})`}
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {defects.totalDeductionAmount > 0 && (
                  <span className="px-1.5 py-0.5 rounded bg-rose-600 text-white font-mono text-[10.5px] font-black">
                    -{formatVND(defects.totalDeductionAmount)}
                  </span>
                )}
                <span className="text-[11px] font-black underline">Xử lý →</span>
              </div>
            </div>

            <div className="space-y-1">
              {defects.financialLogs.slice(0, 2).map((d) => (
                <div
                  key={d.id}
                  className="flex items-center justify-between gap-2 rounded-lg bg-white/85 dark:bg-slate-900/70 px-2 py-1 text-[11px] border border-black/5"
                >
                  <div className="min-w-0 truncate">
                    {d.maVatTu && <span className="font-mono font-bold mr-1">[{d.maVatTu}]</span>}
                    <span className="font-semibold">{d.loaiLoi}</span>
                    {d.mauSac && <span className="text-slate-500 ml-1">· {d.mauSac}</span>}
                  </div>
                  <div className="shrink-0 font-mono font-bold text-rose-700">
                    {d.soLuongLoi} {items[0]?.donVi || "SP"}
                    {d.resolvedTienTru > 0 && (
                      <span className="ml-1 text-slate-500">
                        ({d.isDeducted ? `-${formatVND(d.resolvedTienTru)}` : "Đã bù"})
                      </span>
                    )}
                  </div>
                </div>
              ))}
              {defects.financialLogs.length > 2 && (
                <div className="text-[10.5px] font-semibold opacity-80 pl-1">
                  +{defects.financialLogs.length - 2} dòng lỗi khác (bấm để xem chi tiết)
                </div>
              )}
            </div>
          </div>
        )}

        {/* Thanh 4 công đoạn tối giản chuẩn WPA: Chờ nhận -> Xác nhận -> Giao hàng -> Hoàn thành */}
        <div className="pt-2 pb-0.5">
          <div className="relative px-2">
            {/* Đường nối nền */}
            <div className="pointer-events-none absolute top-3 left-[12.5%] right-[12.5%] h-0.5 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-emerald-500 to-[#0F3D4C] transition-all duration-300"
                style={{ width: `${Math.round((stepIndex / (SUPPLIER_STAGE_STEPS.length - 1)) * 100)}%` }}
              />
            </div>

            <div className="relative grid grid-cols-4 gap-1">
              {SUPPLIER_STAGE_STEPS.map((st, idx) => {
                const done = idx < stepIndex || (idx === 3 && order.trangThai === "Hoàn thành");
                const current = idx === stepIndex && !done;
                return (
                  <div key={st.key} className="flex flex-col items-center gap-1 text-center">
                    <span
                      className={`h-6 w-6 rounded-full flex items-center justify-center text-[10px] font-black transition-all ${
                        done
                          ? "bg-emerald-500 text-white shadow-2xs"
                          : current
                          ? "bg-[#0F3D4C] text-white ring-4 ring-teal-500/20 shadow-xs"
                          : "bg-white dark:bg-slate-900 text-slate-400 border-2 border-slate-200 dark:border-slate-700"
                      }`}
                    >
                      {done ? <Check className="h-3.5 w-3.5 stroke-[3]" /> : idx + 1}
                    </span>
                    <span
                      className={`text-[10.5px] leading-tight truncate max-w-full ${
                        current
                          ? "font-black text-[#0F3D4C] dark:text-teal-300"
                          : done
                          ? "font-bold text-emerald-700 dark:text-emerald-400"
                          : "font-semibold text-slate-400 dark:text-slate-500"
                      }`}
                    >
                      {st.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Bằng chứng giao hàng (nếu có) hoặc nút bổ sung khi đã giao */}
        {(hasDeliveryProof || (canAttachProof && onOpenDeliveryProof)) && (
          <div className="rounded-xl bg-teal-50/75 dark:bg-teal-950/25 border border-teal-200/80 dark:border-teal-800/60 px-3 py-2 space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="font-extrabold text-teal-800 dark:text-teal-200 inline-flex items-center gap-1.5">
                <Camera className="h-3.5 w-3.5 text-teal-600 shrink-0" />
                <span>
                  {hasDeliveryProof
                    ? `Bằng chứng giao hàng${proofFiles.length > 0 ? ` (${proofFiles.length} ảnh)` : ""}`
                    : "Bằng chứng giao hàng"}
                </span>
              </span>
              {onOpenDeliveryProof && canAttachProof && (
                <button
                  type="button"
                  onClick={() => onOpenDeliveryProof(order, "update_proof")}
                  className="text-[10.5px] font-bold text-[#0F3D4C] dark:text-teal-300 hover:underline cursor-pointer shrink-0"
                >
                  {hasDeliveryProof ? "Bổ sung" : "+ Thêm ảnh"}
                </button>
              )}
            </div>

            {proofFiles.length > 0 && (
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                {proofFiles.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() =>
                      onZoomProofImage
                        ? onZoomProofImage(f.dataUrl, `${order.maPhieu} · Bằng chứng giao hàng`)
                        : onOpenDetails(order)
                    }
                    className="h-10 w-10 rounded-lg overflow-hidden border border-teal-200 bg-white shrink-0 hover:ring-2 hover:ring-teal-500 transition cursor-zoom-in"
                    title="Bấm xem ảnh bằng chứng giao hàng"
                  >
                    <img src={f.dataUrl} alt={f.name} className="h-full w-full object-cover" />
                  </button>
                ))}
              </div>
            )}

            {proofNote && (
              <div className="text-[11px] text-slate-600 dark:text-slate-300 line-clamp-2">
                {proofNote}
              </div>
            )}
          </div>
        )}
      </div>

      {/* 3. FOOTER TÀI CHÍNH + CỤM NÚT BẤM CHUYÊN NGHIỆP WPA MOBILE */}
      <div className="p-3.5 sm:p-4 bg-slate-50/90 dark:bg-slate-800/30 border-t border-slate-200/80 dark:border-slate-800 space-y-2.5">
        <div className="flex items-center justify-between gap-2 text-xs">
          <div className="text-slate-500 flex items-center gap-1 truncate">
            <Truck className="h-3.5 w-3.5 text-teal-600 shrink-0" />
            <span className="truncate">{order.diaChiGiao || "Kho phụ liệu MIMIN"}</span>
          </div>
          <div className="text-right shrink-0">
            <span className="text-[10.5px] text-slate-500 mr-1.5">
              {defects.totalDeductionAmount > 0 ? "Sau trừ lỗi:" : "Thành tiền:"}
            </span>
            {defects.totalDeductionAmount > 0 && (
              <span className="font-mono text-[11px] text-slate-400 line-through mr-1.5">
                {formatVND(totalBuy)}
              </span>
            )}
            <span className="font-mono font-black text-base text-emerald-700 dark:text-emerald-400">
              {formatVND(defects.totalDeductionAmount > 0 ? defects.netOrderAmount : totalBuy)}
            </span>
          </div>
        </div>

        {/* Nút bước tiếp theo to rõ trên mobile */}
        {nextStep && (
          <button
            type="button"
            onClick={() => {
              if (nextStep === "Đã giao" && onOpenDeliveryProof) {
                onOpenDeliveryProof(order, "deliver");
              } else {
                onAdvanceStep(order, nextStep);
              }
            }}
            className={`w-full py-2.5 px-4 rounded-xl text-xs sm:text-sm font-black text-white shadow-sm flex items-center justify-center gap-2 transition active:scale-[0.99] cursor-pointer ${
              nextStep === "NCC xác nhận"
                ? "bg-gradient-to-r from-[#0F3D4C] to-emerald-600 hover:from-[#0c323f] hover:to-emerald-700"
                : nextStep === "Đã giao"
                ? "bg-gradient-to-r from-sky-600 to-teal-600 hover:from-sky-700 hover:to-teal-700"
                : "bg-gradient-to-r from-emerald-600 to-teal-700 hover:from-emerald-700 hover:to-teal-800"
            }`}
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{getSupplierPrimaryCtaLabel(nextStep)}</span>
          </button>
        )}

        {/* Hàng 3 nút đồng bộ kích thước: In phiếu · Xử lý lỗi · Chi tiết */}
        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => onPrintOrder(order)}
            className="py-2 px-2 rounded-xl bg-white dark:bg-slate-900 hover:bg-emerald-50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
          >
            <Printer className="h-3.5 w-3.5 shrink-0" />
            <span>In phiếu</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenDefectModal(order)}
            className={`py-2 px-2 rounded-xl border text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition cursor-pointer ${
              defects.hasOpenDefect
                ? "bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-300"
                : "bg-white dark:bg-slate-900 hover:bg-amber-50 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800"
            }`}
          >
            <Wrench className="h-3.5 w-3.5 shrink-0" />
            <span>
              {defects.openDefects > 0 ? `Lỗi (${defects.openDefects})` : "Xử lý lỗi"}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onOpenDetails(order)}
            className="py-2 px-2 rounded-xl bg-white dark:bg-slate-900 hover:bg-sky-50 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800 text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
          >
            <Eye className="h-3.5 w-3.5 shrink-0" />
            <span>Chi tiết</span>
          </button>
        </div>
      </div>
    </article>
  );
}
