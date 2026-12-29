"use client";

import React, { createContext, useContext, useState } from "react";
import { Calendar, Package, Shirt, Hash, Users, WalletCards, Maximize2, Eye, EyeOff, Edit2, Printer, CheckSquare, CheckCircle2, AlertTriangle, Play, ArrowRight, Trash2, ClipboardList, Calculator, Wallet, MessageSquare } from "lucide-react";
import { LenhCatCommentPanel } from "./LenhCatCommentPanel";
import { useLenhCatComments } from "@/lib/use-lenh-cat-comments";
import ImageLightbox from "@/components/ui/ImageLightbox";
import type { LenhCat, MauVai, CongDoanItem, TrangThaiCongDoan } from "@/lib/data/lenh-cat-store";
import { LOAI_SP_LABELS } from "@/lib/data/lenh-cat-store";
import { useNhanSu, resolveTenNhanSu } from "@/lib/data/nhan-su-store";
import { DateDisplay } from "./DateDisplay";
import { useKho } from "@/lib/data/kho-store";
import { tinhGiaVonLenhCat } from "@/lib/gia-von-lenh-cat";
import { LenhCatSummaryModal, type LenhCatSummaryView } from "@/app/(main)/lenh-cat/components/LenhCatSummaryModal";
import ChonPhieuInModal from "./ChonPhieuInModal";
import { resolveLenhCatImage, resolveSpCode, isChuyenNhietOrder, type StageKey } from "./LenhCatTableView";
import { resolveInTheuCellState } from "@/lib/in-theu-display";
import { computeStageColorEntryProgress } from "@/lib/stage-color-progress";
import { getStageMissingSupplementInfo, type StageTransferBlocker } from "@/lib/stage-transition";

export interface StageCardActions {
  stage: StageKey;
  getTransferCheckPCs?: (lc: LenhCat) => CongDoanItem[];
  onActionClick?: (lc: LenhCat) => void;
  onNhapSLClick?: (lc: LenhCat) => void;
  onReceiveStageClick?: (lc: LenhCat) => void;
  canReceiveStage?: (lc: LenhCat) => boolean;
  onTransferStageClick?: (lc: LenhCat) => void;
  canShowTransferButton?: (lc: LenhCat) => boolean;
  getTransferBlockerForOrder?: (lc: LenhCat) => StageTransferBlocker | null;
  onTransferBlockedClick?: (lc: LenhCat, blocker: StageTransferBlocker) => void;
  getNextStageLabel?: (lc: LenhCat) => string | undefined;
  extraActionLabel?: string;
  onExtraActionClick?: (lc: LenhCat) => void;
  onToggleHideClick?: (lc: LenhCat) => void;
  onDeleteClick?: (lc: LenhCat) => void;
}

export const StageCardActionsContext = createContext<StageCardActions | null>(null);

interface Props {
  lc: LenhCat;
  onColorClick?: (mau: MauVai, mauIdx?: number) => void;
  renderStatus?: React.ReactNode;
  bangChungSlot?: React.ReactNode;
  children?: React.ReactNode;
  /** Mở lại đúng form Lệnh Cắt đầy đủ (giống bên Danh Sách Lệnh Cắt) để xem/sửa toàn bộ
   * thông tin — các trang "Việc của tôi" trước đây chỉ có nút xem size/tiến độ công đoạn,
   * không có cách nào xem lại chi tiết đầy đủ lệnh cắt (sản phẩm, vải, sơ đồ, gia công...). */
  onXemChiTiet?: () => void;
}

export function LenhCatCardV2({ lc, onColorClick, renderStatus, children, bangChungSlot, onXemChiTiet }: Props) {
  const [zoomLogo, setZoomLogo] = useState<string | null>(null);
  const [printModalOpen, setPrintModalOpen] = useState(false);
  const stageActions = useContext(StageCardActionsContext);
  const { list: dsNhanSu } = useNhanSu();
  const { giaoDich } = useKho();
  const [summaryView, setSummaryView] = useState<LenhCatSummaryView | null>(null);
  const [showComments, setShowComments] = useState(false);
  const { commentsByOrder } = useLenhCatComments();
  const commentCount = (commentsByOrder[lc.id] || []).length;
  const mainImg = resolveLenhCatImage(lc);
  const spCode = resolveSpCode(lc);
  const isChuyenNhiet = isChuyenNhietOrder(lc, spCode);
  const ketQuaGiaVon = tinhGiaVonLenhCat(lc, giaoDich);
  const giaVon1SP = ketQuaGiaVon.giaVon1SP;
  const checkStagePCs = stageActions?.getTransferCheckPCs ? stageActions.getTransferCheckPCs(lc) : undefined;
  const colorProgress = computeStageColorEntryProgress({
    lc,
    stage: stageActions?.stage || "lenh-cat",
    checkPCs: checkStagePCs,
  });
  const missingSupplement =
    stageActions?.stage && stageActions.stage !== "lenh-cat" && stageActions.stage !== "hoan-thien" && stageActions.stage !== "qc"
      ? getStageMissingSupplementInfo(lc, checkStagePCs)
      : { count: 0, missingIndices: [], firstMissingIdx: -1, missingColorNames: [] };
  const missingSupplementSet = new Set(missingSupplement.missingIndices);

  // Find Nguoi Phu Trach SX
  const ptCode = lc.phuTrachSX || "";
  const ptInfo = dsNhanSu.find(nv => nv.maNV === ptCode || nv.hoTen === ptCode);
  const ptDisplayName = resolveTenNhanSu(ptCode, dsNhanSu);
  const tongNguoiPhuTrach = new Set((lc.phanCong || []).filter((pc) => pc.nguoiMa || pc.nguoiTen).map((pc) => pc.nguoiMa || pc.nguoiTen)).size;
  const ptPhone = ptInfo?.sdt;

  return (
    <div className="bg-white rounded-3xl border-2 border-slate-300 shadow-sm overflow-hidden flex flex-col transition-all hover:border-teal-400 hover:shadow-md">

      {/* PHẦN ĐẦU CARD: BỐ CỤC HIỂN THỊ RÕ ẢNH BÌA SẢN PHẨM & THÔNG TIN CHUNG */}
      <div className="p-4 sm:p-5 bg-white border-b border-slate-200 flex flex-col md:flex-row gap-4 sm:gap-5 items-start">

        {/* ẢNH BÌA SẢN PHẨM (Khung chữ nhật đứng 3:4 vừa vặn, không chiếm hết trang) */}
        <div
          onClick={() => mainImg && setZoomLogo(mainImg)}
          className="w-36 sm:w-44 md:w-48 aspect-[3/4] max-h-[250px] shrink-0 bg-slate-100 rounded-xl border border-slate-200/90 relative overflow-hidden group cursor-pointer shadow-2xs hover:shadow-md transition-all self-center md:self-start"
          title="Nhấp để xem ảnh bìa phóng to"
        >
          {mainImg ? (
            <>
              <img
                loading="lazy"
                decoding="async"
                src={mainImg}
                alt={lc.tenSP}
                className="w-full h-full object-cover object-top transition-transform duration-700 group-hover:scale-105"
                onError={(e) => {
                  if (lc.maSP && !e.currentTarget.src.includes(`/product-models/${lc.maSP}.png`)) {
                    e.currentTarget.src = `/product-models/${lc.maSP}.png`;
                  }
                }}
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-black/20 opacity-0 group-hover:opacity-100 transition-opacity flex items-end justify-between p-3.5 text-white">
                <span className="text-xs font-bold flex items-center gap-1.5 bg-black/50 backdrop-blur-md px-3 py-1.5 rounded-full border border-white/20">
                  <Maximize2 className="w-3.5 h-3.5" /> Xem phóng to ảnh bìa
                </span>
              </div>
              <div className="absolute top-3 left-3">
                <span className="text-[10px] font-black tracking-wider uppercase bg-black/60 text-white backdrop-blur-md px-2.5 py-1 rounded-full border border-white/20 shadow-sm flex items-center gap-1">
                  📸 Ảnh bìa
                </span>
              </div>

              {/* ĐÓNG DẤU GHI MÃ SẢN PHẨM Ở DƯỚI ẢNH BÌA NHƯ LÚC ĐẦU (trừ 13 mã in chuyển nhiệt vì đã có sẵn mã trong ảnh gốc) */}
              {spCode && !isChuyenNhiet && (
                <div className="absolute bottom-3 left-3 z-10 pointer-events-none">
                  <span className="text-xs font-mono font-black tracking-wider uppercase bg-black/85 text-amber-300 backdrop-blur-md px-3 py-1.5 rounded-lg border border-amber-400/60 shadow-lg flex items-center gap-1.5">
                    🏷️ MÃ SP: {spCode}
                  </span>
                </div>
              )}
            </>
          ) : (
            <div className="absolute inset-0 flex flex-col items-center justify-center text-slate-300 gap-2">
              <Shirt className="w-10 h-10 opacity-40" />
              <span className="font-bold tracking-widest uppercase text-xs">CHƯA CÓ ẢNH BÌA</span>
            </div>
          )}
        </div>

        {/* THÔNG TIN CHI TIẾT & CHỈ SỐ CỦA ĐƠN HÀNG */}
        <div className="flex-1 flex flex-col justify-between gap-5 min-w-0 w-full">

          {/* Hàng 1: Mã lệnh cắt, Trạng thái & Thanh thao tác đồng bộ gọn đẹp trên mobile */}
          <div className="flex flex-col gap-2.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center flex-wrap gap-2">
                <span className="font-black text-teal-800 font-mono text-sm bg-teal-50 px-3 py-1.5 rounded-lg border border-teal-200/80 shadow-2xs tracking-wide">
                  {lc.id}
                </span>
                {renderStatus}
                {!stageActions && onXemChiTiet && (
                  <button
                    type="button"
                    onClick={onXemChiTiet}
                    className="flex items-center gap-1.5 py-1.5 px-3 bg-sky-50 border border-sky-200/80 text-sky-700 rounded-full shadow-2xs hover:shadow hover:bg-sky-100 hover:border-sky-300 transition-all cursor-pointer text-[11px] font-bold"
                    title="Xem chi tiết đầy đủ lệnh cắt (sản phẩm, vải, sơ đồ, gia công...)"
                  >
                    <Eye className="w-3.5 h-3.5" /> Xem chi tiết
                  </button>
                )}
              </div>

              {stageActions && (
                <div className="flex items-center gap-1.5 shrink-0">
                  {(stageActions.onActionClick || onXemChiTiet) && (
                    <button
                      type="button"
                      onClick={() => (stageActions.onActionClick ? stageActions.onActionClick(lc) : onXemChiTiet?.())}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 font-bold text-xs shadow-2xs transition-all cursor-pointer"
                      title="Xem và chỉnh sửa Lệnh Cắt"
                    >
                      <Edit2 className="w-3.5 h-3.5 text-slate-600" />
                      <span>Sửa</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setPrintModalOpen(true)}
                    className="inline-flex items-center justify-center p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 hover:text-slate-900 border border-slate-200 transition-colors cursor-pointer"
                    title="In phiếu A4 (Lệnh Cắt / Kiểm Đếm)"
                  >
                    <Printer className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowComments((v) => !v)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-bold transition-colors cursor-pointer ${
                      showComments
                        ? "bg-teal-600 text-white border-teal-600"
                        : commentCount > 0
                        ? "bg-teal-50 text-teal-800 border-teal-200 hover:bg-teal-100"
                        : "bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200"
                    }`}
                    title="Mở bình luận & tag @ nhân sự"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>({commentCount})</span>
                  </button>
                  {stageActions.onToggleHideClick && (
                    <button
                      type="button"
                      onClick={() => stageActions.onToggleHideClick!(lc)}
                      className={`inline-flex items-center gap-1 p-1.5 rounded-lg border font-bold text-xs transition-all cursor-pointer ${
                        lc.daAn
                          ? "bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-200"
                          : "bg-amber-50 hover:bg-amber-100 text-amber-700 border-amber-200"
                      }`}
                      title={lc.daAn ? `Hiện lại lệnh cắt ${lc.id}` : `Ẩn lệnh cắt ${lc.id}`}
                    >
                      {lc.daAn ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                    </button>
                  )}
                  {stageActions.onDeleteClick && (
                    <button
                      type="button"
                      onClick={() => stageActions.onDeleteClick!(lc)}
                      className="inline-flex items-center gap-1 p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 font-bold text-xs shadow-2xs transition-all cursor-pointer"
                      title={`Xóa lệnh cắt ${lc.id}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className="flex items-center flex-wrap gap-1.5">
              {stageActions && (
                <>
                  {stageActions.onReceiveStageClick && stageActions.canReceiveStage?.(lc) && (
                    <button
                      type="button"
                      onClick={() => stageActions.onReceiveStageClick!(lc)}
                      className="flex-1 sm:flex-initial justify-center min-h-[36px] inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold text-xs shadow-2xs transition-colors cursor-pointer"
                      title="Nhận việc bắt đầu khâu này"
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>Nhận việc</span>
                    </button>
                  )}
                  {(stageActions.onNhapSLClick || (lc.dsMau?.[0] && onColorClick)) && (() => {
                    const { status, enteredColorsCount, totalColors, firstUnenteredIdx } = colorProgress;
                    const hasSupplement = missingSupplement.count > 0;
                    const isComplete = !hasSupplement && status === "complete";
                    const isPartial = !hasSupplement && status === "partial";
                    const label = hasSupplement
                      ? `Bổ sung (${missingSupplement.count} màu)`
                      : isComplete
                      ? totalColors > 1
                        ? `Đã nhập (${enteredColorsCount}/${totalColors})`
                        : "Đã nhập SL"
                      : isPartial
                      ? `Nhập tiếp (${enteredColorsCount}/${totalColors})`
                      : "Nhập SL";
                    const btnClasses = hasSupplement
                      ? "bg-amber-500 hover:bg-amber-600 text-white"
                      : isComplete
                      ? "bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-300"
                      : isPartial
                      ? "bg-amber-500 hover:bg-amber-600 text-white"
                      : "bg-teal-600 hover:bg-teal-700 text-white";
                    return (
                    <button
                      type="button"
                      onClick={() => {
                        if (stageActions.onNhapSLClick) stageActions.onNhapSLClick(lc);
                        else {
                          const targetIdx =
                            missingSupplement.firstMissingIdx >= 0
                              ? missingSupplement.firstMissingIdx
                              : firstUnenteredIdx >= 0
                              ? firstUnenteredIdx
                              : 0;
                          const targetMau = lc.dsMau?.[targetIdx] || lc.dsMau?.[0];
                          if (targetMau && onColorClick) onColorClick(targetMau, targetIdx);
                        }
                      }}
                      className={`flex-1 sm:flex-initial justify-center min-h-[36px] inline-flex items-center gap-1 px-3 py-1.5 rounded-xl font-bold text-xs shadow-2xs transition-colors cursor-pointer whitespace-nowrap ${btnClasses}`}
                      title={
                        hasSupplement
                          ? `Còn ${missingSupplement.count} màu đang 0 (${missingSupplement.missingColorNames.join(", ")}) chưa nhập ở khâu sau - Bấm để nhập bổ sung`
                          : isComplete
                          ? `Đã nhập đủ SL (${enteredColorsCount}/${totalColors} màu) - Bấm để xem/sửa`
                          : isPartial
                          ? `Đã nhập ${enteredColorsCount}/${totalColors} màu - Bấm để nhập tiếp`
                          : "Nhập số lượng & tỷ lệ size"
                      }
                    >
                      {hasSupplement ? <AlertTriangle className="w-3.5 h-3.5" /> : isComplete ? <CheckCircle2 className="w-3.5 h-3.5" /> : <CheckSquare className="w-3.5 h-3.5" />}
                      <span>{label}</span>
                    </button>
                    );
                  })()}
                  {stageActions.extraActionLabel && stageActions.onExtraActionClick && (
                    <button
                      type="button"
                      onClick={() => stageActions.onExtraActionClick!(lc)}
                      className="flex-1 sm:flex-initial justify-center min-h-[36px] inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shadow-2xs transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <ClipboardList className="w-3.5 h-3.5" />
                      <span>{stageActions.extraActionLabel}</span>
                    </button>
                  )}
                  {stageActions.onTransferStageClick && stageActions.canShowTransferButton?.(lc) ? (() => {
                    const nextLabel = stageActions.getNextStageLabel?.(lc);
                    return (
                      <button
                        type="button"
                        onClick={() => stageActions.onTransferStageClick!(lc)}
                        className="flex-1 sm:flex-initial justify-center min-h-[36px] inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-indigo-600 hover:from-emerald-700 hover:to-indigo-700 text-white font-bold text-xs shadow-2xs transition-all cursor-pointer whitespace-nowrap"
                        title={`Chuyển sang khâu kế tiếp: ${nextLabel || "Khâu sau"}`}
                      >
                        <ArrowRight className="w-3.5 h-3.5" />
                        <span>{nextLabel ? `→ ${nextLabel}` : "Chuyển khâu"}</span>
                      </button>
                    );
                  })() : (() => {
                    const blocker = stageActions.getTransferBlockerForOrder?.(lc);
                    if (!blocker || !stageActions.onTransferBlockedClick) return null;
                    return (
                      <button
                        type="button"
                        onClick={() => stageActions.onTransferBlockedClick!(lc, blocker)}
                        className="flex-1 sm:flex-initial justify-center min-h-[36px] inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300 font-bold text-xs shadow-2xs transition-all cursor-pointer whitespace-nowrap"
                        title={blocker.reason}
                      >
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                        <span>
                          {blocker.canAutoSyncMissingUpstream
                            ? `Khớp ${blocker.upstreamPC?.tenCongDoan || "khâu trước"} → ${blocker.nextLabel}`
                            : `Vượt SL ${blocker.upstreamPC?.tenCongDoan || "trước"}`}
                        </span>
                      </button>
                    );
                  })()}
                </>
              )}

              <button
                type="button"
                onClick={() => setSummaryView("owners")}
                className="flex items-center gap-1.5 py-1.5 px-2.5 bg-slate-50 border border-slate-200/80 rounded-full shadow-2xs hover:shadow hover:bg-white hover:border-slate-300 transition-all cursor-pointer group"
              >
                <div className="w-4 h-4 rounded-full bg-slate-100 text-slate-600 flex items-center justify-center overflow-hidden shrink-0 border border-slate-200 group-hover:bg-teal-600 group-hover:text-white transition-colors">
                  <Users className="w-2.5 h-2.5" />
                </div>
                <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider group-hover:text-teal-700 transition-colors">Phụ trách:</span>
                <span className="font-black text-slate-800 text-xs group-hover:text-teal-800 transition-colors">
                  {tongNguoiPhuTrach > 0 ? `${tongNguoiPhuTrach} người` : "Chưa phân công"}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setSummaryView("cost")}
                className="inline-flex items-center gap-1 py-1.5 px-2.5 bg-amber-50 border border-amber-200/80 text-amber-700 rounded-full hover:bg-amber-100 transition-all cursor-pointer text-[11px] font-bold"
                title="Xem bảng tính giá vốn"
              >
                <Calculator className="w-3 h-3" /> Giá vốn
              </button>
              <button
                type="button"
                onClick={() => setSummaryView("debt")}
                className="inline-flex items-center gap-1 py-1.5 px-2.5 bg-rose-50 border border-rose-200/80 text-rose-700 rounded-full hover:bg-rose-100 transition-all cursor-pointer text-[11px] font-bold"
                title="Xem công nợ gia công"
              >
                <Wallet className="w-3 h-3" /> Công nợ
              </button>
            </div>
          </div>

          {/* Hàng 2: Tên sản phẩm & Mã/Loại */}
          <div>
            <h2 className="text-xl md:text-2xl font-extrabold text-slate-900 leading-tight mb-2 group-hover:text-teal-700 transition-colors drop-shadow-2xs">
              {lc.tenSP}
            </h2>
            <div className="flex items-center flex-wrap gap-2.5 text-xs font-semibold">
              <div className="flex items-center gap-1.5 bg-slate-50 px-2.5 py-1.5 rounded-lg border border-slate-200/80 shadow-2xs">
                <span className="uppercase text-[9px] text-slate-400 tracking-wider">Mã SP:</span>
                <span className="text-slate-800 font-mono font-bold">{lc.maSP || "---"}</span>
              </div>
              <div className="flex items-center gap-1.5 bg-slate-50 px-2.5 py-1.5 rounded-lg border border-slate-200/80 shadow-2xs">
                <span className="uppercase text-[9px] text-slate-400 tracking-wider">Loại:</span>
                <span className="text-slate-800">{LOAI_SP_LABELS[lc.loaiSP] || lc.loaiSP || "---"}</span>
              </div>
            </div>
          </div>

          {/* Hàng 3: Khối 4 chỉ số KPI chính */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
            <div className="flex flex-col items-center justify-center bg-teal-50/70 border border-teal-100 rounded-xl py-3 px-3 shadow-2xs hover:shadow hover:bg-teal-50 transition-all">
              <span className="text-teal-700 flex items-center gap-1 text-[9px] uppercase font-bold tracking-wider mb-1.5">
                <Hash className="w-3.5 h-3.5 shrink-0" /> <span className="truncate">Tổng SL</span>
              </span>
              <span className="font-black text-2xl md:text-3xl text-teal-900 leading-none truncate font-mono">
                {lc.tongSL?.toLocaleString() || "0"}
              </span>
            </div>
            <div className="flex flex-col items-center justify-center bg-slate-50 border border-slate-200/70 rounded-xl py-3 px-3 shadow-sm hover:shadow hover:bg-slate-100/60 transition-all">
              <span className="text-slate-500 flex items-center gap-1 text-[9px] uppercase font-bold tracking-widest mb-1.5">
                <Shirt className="w-3.5 h-3.5 shrink-0" /> <span className="truncate">Tỷ lệ</span>
              </span>
              <span className="font-black text-lg md:text-xl text-slate-800 leading-none truncate">
                {lc.tiLeSize || "-"}
              </span>
            </div>
            <div className={`flex flex-col items-center justify-center rounded-xl border py-3 px-3 shadow-sm ${giaVon1SP > 0 ? "border-amber-200 bg-amber-50/80" : "border-rose-200 bg-rose-50/80"}`}>
              <span className={`flex items-center gap-1 text-[9px] uppercase font-bold tracking-widest mb-1.5 ${giaVon1SP > 0 ? "text-amber-700" : "text-rose-600"}`}>
                <WalletCards className="w-3.5 h-3.5 shrink-0" /> Giá vốn/SP
              </span>
              <span className={`font-black text-base md:text-lg leading-none whitespace-nowrap ${giaVon1SP > 0 ? "text-amber-900" : "text-rose-700"}`}>
                {giaVon1SP > 0 ? `${giaVon1SP.toLocaleString("vi-VN")}đ` : "Thiếu dữ liệu"}
              </span>
              {ketQuaGiaVon.nguon === "tinh-lai" && <span className="mt-1 text-[9px] font-semibold text-amber-700">Tính lại từ kho</span>}
            </div>
            <div className="flex flex-col items-center justify-center bg-rose-50/80 border border-rose-100 rounded-xl py-3 px-3 shadow-sm hover:shadow hover:bg-rose-50 transition-all">
              <span className="text-rose-500 flex items-center gap-1 text-[9px] uppercase font-bold tracking-widest mb-1.5">
                <Calendar className="w-3.5 h-3.5 shrink-0" /> <span className="truncate">Hạn giao</span>
              </span>
              <span className="font-black text-lg md:text-xl text-rose-700 leading-none truncate">
                <DateDisplay value={lc.hanHoanThanh} format="dd/MM" />
              </span>
            </div>
          </div>

          {/* Trạng thái / Logo In/Thêu */}
          {(() => {
            const inTheuState = resolveInTheuCellState(lc);
            if (inTheuState.status === "has_logo") {
              return (
                <div className="flex items-center gap-3 pt-2 border-t border-slate-100">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Logo In/Thêu:</span>
                  <div
                    className="w-11 h-11 rounded-lg border-2 border-slate-200 bg-slate-50 cursor-pointer overflow-hidden shadow-sm hover:border-sky-400 transition-colors shrink-0"
                    onClick={() => setZoomLogo(inTheuState.logoUrl)}
                  >
                    <img src={inTheuState.logoUrl} className="w-full h-full object-cover" alt="Hình in thêu" />
                  </div>
                  {lc.ghiChuInTheu && (
                    <span className="text-[11px] text-slate-600 max-w-sm leading-tight">
                      <strong className="font-bold">Ghi chú in/thêu:</strong> {lc.ghiChuInTheu}
                    </span>
                  )}
                </div>
              );
            }
            if (inTheuState.status === "missing_logo") {
              return (
                <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">In / Thêu:</span>
                  <span className="inline-flex items-center px-2 py-0.5 rounded bg-orange-50 text-orange-700 border border-orange-200 text-[11px] font-semibold">
                    {inTheuState.stageLabel} · Chưa có mẫu
                  </span>
                </div>
              );
            }
            return (
              <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">In / Thêu:</span>
                <span className="inline-flex items-center px-2 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200 text-[11px] font-semibold">
                  Không có in / thêu
                </span>
              </div>
            );
          })()}

        </div>
      </div>

      {/* TIẾN TRÌNH ĐƠN HÀNG (FULL CHIỀU RỘNG CARD) */}
      {lc.phanCong && lc.phanCong.length > 0 && (
        <div className="px-6 py-5 bg-white border-b border-slate-100 overflow-x-auto scrollbar-thin scrollbar-thumb-slate-200">
          <div className="flex items-center gap-2 mb-6">
            <span className="w-1.5 h-4 bg-teal-500 rounded-full"></span>
            <span className="text-[11px] font-black text-slate-700 uppercase tracking-widest">Tiến trình đơn hàng</span>
          </div>
          <div className="flex items-start min-w-full relative px-2 sm:px-4">
            <div className="flex items-start justify-between w-full relative z-10">
              {[...lc.phanCong].sort((a, b) => {
                const STAGE_ORDER = ["cat", "in", "theu", "in_theu", "may_ao", "may_quan", "may", "qc", "khuy_nut", "ui", "dong_goi", "nhap_kho"];
                const aRank = STAGE_ORDER.findIndex(k => (a.id || "").toLowerCase().includes(k));
                const bRank = STAGE_ORDER.findIndex(k => (b.id || "").toLowerCase().includes(k));
                return (aRank >= 0 ? aRank : 999) - (bRank >= 0 ? bRank : 999);
              }).map((pc, i, arr) => {
                const tt = (pc.trangThaiCD as any) || "cho_giao";
                const isCompleted = tt === "hoan_thanh" || tt === "cho_qc";
                const isWorking = tt === "dang_lam";
                const isError = tt === "co_loi";

                let dotColor = "bg-slate-200 border-white";
                let textColor = "text-slate-400";
                let lineColor = "bg-slate-100";

                if (isCompleted) { dotColor = "bg-emerald-500 border-emerald-100 text-white"; textColor = "text-emerald-700 font-bold"; lineColor = "bg-emerald-500"; }
                else if (isWorking) { dotColor = "bg-teal-500 border-teal-100 text-white shadow-[0_0_12px_rgba(20,184,166,0.4)]"; textColor = "text-teal-700 font-black"; lineColor = "bg-slate-200 bg-gradient-to-r from-teal-500 to-slate-200"; }
                else if (isError) { dotColor = "bg-rose-500 border-rose-100 text-white"; textColor = "text-rose-600 font-bold"; }

                return (
                  <div key={pc.id} className="flex-1 flex flex-col items-center relative group min-w-0 sm:min-w-[70px]">
                    {/* Connecting Line */}
                    {i < arr.length - 1 && (
                      <div className={`absolute top-[11px] left-[50%] w-full h-[4px] rounded-full z-0 ${lineColor} transition-colors duration-500`} />
                    )}

                    <div className="relative flex items-center justify-center mb-2.5 h-[26px]">
                      {isWorking && <div className="absolute inset-0 rounded-full bg-teal-400 animate-ping opacity-30" style={{ transform: 'scale(2.2)' }} />}
                      <div className={`w-[22px] h-[22px] rounded-full border-[3px] box-content z-10 transition-all duration-300 flex items-center justify-center ${dotColor}`}>
                        {isCompleted && <svg className="w-3.5 h-3.5 stroke-current stroke-[3]" fill="none" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7"></path></svg>}
                      </div>
                    </div>

                    <div className={`text-center leading-tight text-[9px] sm:text-[10px] max-w-[60px] sm:max-w-none transition-all duration-300 ${textColor} ${isWorking ? 'scale-110 -translate-y-0.5' : ''} flex flex-col items-center gap-1`}>
                      <span>{pc.tenCongDoan}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* DANH SÁCH MÀU (FULL CHIỀU RỘNG CARD) */}
      <div className="p-6 bg-slate-50 border-b border-slate-100">
        <div className="flex items-center justify-between flex-wrap gap-2 mb-4">
          <div className="flex items-center gap-2">
            <span className="w-1.5 h-4 bg-teal-500 rounded-full"></span>
            <span className="text-[11px] font-black text-slate-700 uppercase tracking-widest">
              Danh sách màu ({lc.dsMau?.length || 0})
            </span>
          </div>
          {colorProgress.totalColors > 0 && (
            <span
              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                colorProgress.status === "complete"
                  ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                  : colorProgress.status === "partial"
                  ? "bg-amber-50 text-amber-700 border-amber-200"
                  : "bg-slate-100 text-slate-600 border-slate-200"
              }`}
            >
              {colorProgress.status === "complete" && <CheckCircle2 className="w-3.5 h-3.5" />}
              {colorProgress.status === "complete"
                ? `Đã nhập đủ ${colorProgress.enteredColorsCount}/${colorProgress.totalColors} màu`
                : `Đã nhập ${colorProgress.enteredColorsCount}/${colorProgress.totalColors} màu`}
            </span>
          )}
        </div>
        <div className="flex flex-wrap justify-center sm:justify-start gap-4 sm:gap-5">
          {lc.dsMau?.map((mau, idx) => {
            const hasAoQuan = lc.loaiSP?.includes("Bo");
            const colorStatus = colorProgress.perColor[idx];
            const needsSupplement = missingSupplementSet.has(idx);
            return (
              <div key={idx} className="flex flex-col w-[150px] sm:w-[140px] group cursor-pointer" onClick={(e) => {
                if ((e.target as HTMLElement).closest('button')) return;
                onColorClick?.(mau, idx);
              }}>
                <div className={`w-full aspect-[4/5] rounded-2xl overflow-hidden shadow-sm transition-all duration-300 bg-white relative flex ${
                  needsSupplement
                    ? "border-2 border-amber-500 ring-2 ring-amber-200/80 group-hover:shadow-md"
                    : colorStatus?.entered
                    ? "border-2 border-emerald-500 ring-2 ring-emerald-200/70 group-hover:shadow-md"
                    : colorStatus?.partial
                    ? "border-2 border-amber-400 group-hover:shadow-md"
                    : "border border-slate-200/60 group-hover:border-sky-300 group-hover:shadow-md"
                }`}>
                  {hasAoQuan ? (
                    <>
                      <div className="relative h-full w-[55%] skew-x-[-8deg] -ml-[5%] overflow-hidden border-r-[3px] border-white z-10 shadow-[2px_0_10px_rgba(0,0,0,0.1)]">
                        <div className="w-[120%] h-full skew-x-[8deg] ml-[5%]">
                          {mau.img ? (
                            <img loading="lazy" decoding="async" src={mau.img} alt={mau.ten} className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-500" />
                          ) : (
                            <div className="w-full h-full bg-slate-100 flex items-center justify-center text-slate-300 font-bold text-[9px]">ÁO</div>
                          )}
                        </div>
                      </div>
                      <div className="relative h-full w-[55%] skew-x-[-8deg] overflow-hidden -mr-[5%] bg-slate-100">
                        <div className="w-[120%] h-full skew-x-[8deg] -ml-[15%]">
                          {(mau as any).imgQuan ? (
                            <img loading="lazy" decoding="async" src={(mau as any).imgQuan} alt={mau.ten} className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-500" />
                          ) : (
                            <div className="w-full h-full bg-slate-200 flex items-center justify-center text-slate-400 font-bold text-[9px]">QUẦN</div>
                          )}
                        </div>
                      </div>
                    </>
                  ) : (
                    <div className="relative h-full w-full">
                      {mau.img ? (
                        <img loading="lazy" decoding="async" src={mau.img} alt={mau.ten} className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-700" />
                      ) : (
                        <div className="absolute inset-0 flex items-center justify-center text-slate-300 bg-slate-50">
                          <span className="text-[10px] font-bold tracking-wider">NO IMG</span>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Floating badge for Color Name */}
                  {needsSupplement ? (
                    <div className="absolute top-2 right-2 bg-amber-600 text-white px-2 py-0.5 rounded-full shadow-sm font-black text-[10px] flex items-center gap-1 z-20">
                      <AlertTriangle className="w-3 h-3" /> Thiếu SL
                    </div>
                  ) : colorStatus?.entered ? (
                    <div className="absolute top-2 right-2 bg-emerald-600 text-white px-2 py-0.5 rounded-full shadow-sm font-black text-[10px] flex items-center gap-1 z-20">
                      <CheckCircle2 className="w-3 h-3" /> Đã nhập
                    </div>
                  ) : null}
                  <div className="absolute bottom-2.5 left-1/2 -translate-x-1/2 bg-white/95 backdrop-blur-sm px-3.5 py-1 rounded-full shadow-sm font-black text-slate-800 text-xs border border-white whitespace-nowrap z-20 transition-all group-hover:-translate-y-1 group-hover:shadow-md">
                    {mau.ten}
                  </div>
                </div>

                {/* Button Nhập số lượng */}
                <div className="mt-3 w-full text-center">
                  <button
                    onClick={() => onColorClick?.(mau, idx)}
                    className={`inline-flex items-center justify-center gap-1 text-[10px] font-bold px-3 py-1.5 rounded-lg transition-colors w-full border shadow-sm ${
                      needsSupplement
                        ? "bg-amber-50 text-amber-800 border-amber-400 hover:bg-amber-100"
                        : colorStatus?.entered
                        ? "bg-emerald-50 text-emerald-700 border-emerald-300 hover:bg-emerald-100"
                        : colorStatus?.partial
                        ? "bg-amber-50 text-amber-800 border-amber-300 hover:bg-amber-100"
                        : "text-sky-600 bg-white border-sky-200 group-hover:bg-sky-500 group-hover:text-white group-hover:border-sky-500"
                    }`}
                  >
                    {needsSupplement ? (
                      <>
                        <AlertTriangle className="w-3 h-3" /> Bổ sung màu thiếu
                      </>
                    ) : colorStatus?.entered ? (
                      <>
                        <CheckCircle2 className="w-3 h-3" /> Đã nhập ({colorStatus.totalDat.toLocaleString()} SP)
                      </>
                    ) : colorStatus?.partial ? (
                      `Nhập tiếp (${colorStatus.savedStageCount}/${colorStatus.expectedStageCount} vế)`
                    ) : (
                      "Nhập số lượng"
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {bangChungSlot && (
          <div className="mt-8 border-t border-slate-200/60 pt-6">
            {bangChungSlot}
          </div>
        )}
      </div>

      {/* TIẾN ĐỘ CHI TIẾT & CÔNG VIỆC CON (CHILDREN) */}
      {children && (
        <div className="px-6 py-5 bg-white">
          {children}
        </div>
      )}

      {showComments && (
        <div className="px-6 py-4 bg-slate-50/70 border-t border-slate-200/80">
          <LenhCatCommentPanel
            lc={lc}
            stage={stageActions?.stage || "lenh-cat"}
            onClose={() => setShowComments(false)}
          />
        </div>
      )}

      {zoomLogo && (
        <ImageLightbox src={zoomLogo} alt={`Hình In/Thêu - ${lc.tenSP}`} onClose={() => setZoomLogo(null)} />
      )}
      {summaryView && <LenhCatSummaryModal lc={lc} view={summaryView} onClose={() => setSummaryView(null)} />}
      <ChonPhieuInModal open={printModalOpen} onClose={() => setPrintModalOpen(false)} lenhCat={lc} />
    </div>
  );
}
