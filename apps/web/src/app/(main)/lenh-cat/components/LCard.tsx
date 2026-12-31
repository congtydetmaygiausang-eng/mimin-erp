// ============ LENH CAT CARD + STAT CARD ============
// Tach tu page.tsx (2026-08-05 - toi uu B.7)

import React, { ReactNode } from "react";
import { Package, Shirt, Calendar, Calculator, AlertCircle, Edit3, Trash2, CheckCircle2, ArrowRight, UsersRound, Image as ImageIcon, Wallet, Printer, Copy, Eye, EyeOff, CheckSquare, MessageSquare } from "lucide-react";
import { LenhCatCommentPanel } from "@/components/ui/LenhCatCommentPanel";
import { useLenhCatComments } from "@/lib/use-lenh-cat-comments";
import { formatVND } from "@/lib/data/real-data";
import { DateDisplay } from "@/components/ui";
import { TRANG_THAI_LC_LABELS, TRANG_THAI_LC_STYLE, LOAI_SP_LABELS, type LenhCat, type TrangThaiLenhCat } from "@/lib/data/lenh-cat-store";
import { BrandLogoBadge } from "@/components/ui/BrandLogoBadge";
import { LenhCatColorCards } from "@/components/ui/LenhCatColorCards";
import { GiaCongModal } from "@/components/modals/GiaCongModal";
import { TyLeSizeModal } from "@/components/modals/TyLeSizeModal";
import { useState } from "react";
import { LenhCatSummaryModal, type LenhCatSummaryView } from "./LenhCatSummaryModal";
import {
  computeLenhCatCostSummary,
  computeLenhCatDebtSummary,
  computeLenhCatOwnersSummary,
} from "./lenh-cat-summary-utils";
import { summarizeLenhCatWorkflowProgress } from "@/lib/lenh-cat-list-helpers";
import { usePhanCong } from "@/lib/data/cong-no-store";
import { useNhanSu } from "@/lib/data/nhan-su-store";
import { useDoiTac } from "@/lib/data/doi-tac-store";
import ChonPhieuInModal from "@/components/ui/ChonPhieuInModal";

// ============ STAT CARD ============
export function StatCard({ icon, label, value, sub, color }: {
  icon: ReactNode;
  label: string;
  value: string;
  sub?: string;
  color: "violet" | "amber" | "emerald" | "sky";
}) {
  const colorMap: Record<string, { bg: string, text: string, icon: string, iconBg: string, value: string }> = {
    violet: { bg: "bg-white", text: "text-slate-500", icon: "text-violet-600", iconBg: "bg-violet-100", value: "text-slate-800" },
    amber: { bg: "bg-white", text: "text-slate-500", icon: "text-amber-600", iconBg: "bg-amber-100", value: "text-slate-800" },
    emerald: { bg: "bg-white", text: "text-slate-500", icon: "text-emerald-600", iconBg: "bg-emerald-100", value: "text-emerald-700" },
    sky: { bg: "bg-white", text: "text-slate-500", icon: "text-sky-600", iconBg: "bg-sky-100", value: "text-sky-700" },
  };
  const config = colorMap[color] || colorMap.sky;
  
  return (
    <div className={`rounded-xl p-3 py-2.5 shadow-sm border border-slate-200/60 ${config.bg} flex items-center gap-2.5 transition-all hover:shadow-md hover:border-slate-300`}>
      <div className={`w-9 h-9 shrink-0 rounded-lg flex items-center justify-center ${config.iconBg} ${config.icon}`}>
        {/* We assume the icon passed has w-4 h-4, but we can style the container to make it pop */}
        <div className="[&>svg]:w-4 [&>svg]:h-4">
          {icon}
        </div>
      </div>
      <div className="min-w-0 flex-1">
        <div className={`text-[9px] font-bold uppercase tracking-wider ${config.text} mb-0.5 truncate`}>
          {label}
        </div>
        <div className={`text-lg xl:text-xl font-black tabular-nums ${config.value} leading-none`}>
          {value}
        </div>
        {sub && (
          <div className="text-[9px] text-slate-400 mt-0.5 font-medium truncate">
            {sub}
          </div>
        )}
      </div>
    </div>
  );
}

export function LenhCatCard({ lc, onEdit, onDelete, onDuplicate, onChangeStatus, onSaveGiaCong, onSaveTyLe, selected, onToggleSelect, onToggleHide }: {
  lc: LenhCat;
  onEdit?: () => void;
  onDelete?: () => void;
  onDuplicate?: () => void;
  onChangeStatus?: (tt: TrangThaiLenhCat) => void;
  selected?: boolean;
  onToggleSelect?: () => void;
  onToggleHide?: () => void;
  // newDsMau: GiaCongModal có gửi kèm dsMau đã sửa (chi tiết size theo màu).
  // Trước đây prop này chỉ khai 2 tham số và callback bên dưới cũng chỉ truyền 2,
  // nên dsMau bị rơi mất -> tongSLThucTeAo/Quan không bao giờ được cập nhật.
  onSaveGiaCong?: (slThucTe: number, dsPhanCong: any, newDsMau?: any[]) => void;
  onSaveTyLe?: (mauIdx: number, newTyLe: any, tongDuCat?: number, fixedPhanCong?: any) => void;
}) {
  const s = TRANG_THAI_LC_STYLE[lc.trangThai] || { bg: "bg-slate-100", color: "text-slate-600" };
  const isLate = lc.hanHoanThanh < new Date().toISOString().split("T")[0] && lc.trangThai !== "HoanThanh";
  const isBo = lc.loaiSP?.toLowerCase().includes("bo");
  const isQuanOnly = lc.loaiSP === "Quan" || (lc.loaiSP?.toLowerCase().includes("quan") && !isBo);
  const isAo = !isQuanOnly && (lc.loaiSP?.toLowerCase().includes("ao") || isBo);
  const isTransferred = lc.trangThai === "ChuyenTiep";
  // isQuan đúng khi là hàng Bộ (BoTru, BoCoTron) hoặc Quần đơn (Quan)
  const isQuan = !!isBo || !!isQuanOnly;

  const [modalGiaCong, setModalGiaCong] = useState<"ao" | "quan" | null>(null);
  const [modalTyLeMauIdx, setModalTyLeMauIdx] = useState<number | null>(null);
  const [summaryView, setSummaryView] = useState<LenhCatSummaryView | null>(null);
  const [printModalOpen, setPrintModalOpen] = useState(false);
  const [showComments, setShowComments] = useState(false);
  const { commentsByOrder } = useLenhCatComments();
  const commentCount = (commentsByOrder[lc.id] || []).length;

  // Kiểm tra khâu Cắt đã có số liệu chưa (dựa vào tyLeSizeChiTiet của tất cả màu)
  // Nếu cắt chưa nhập: khoá nút Gia Công và TyLeSize các khâu sau
  const catDaNhap = (lc.dsMau || []).some(mau => {
    const catKey = Object.keys(mau.tyLeSizeChiTiet || {}).find(k => k.toLowerCase().includes("cat") || (lc.phanCong?.find(p => p.id === k)?.tenCongDoan || "").toLowerCase().includes("cắt"));
    if (!catKey) return false;
    return (mau.tyLeSizeChiTiet![catKey] || []).reduce((s, sz) => s + (sz.sl || 0), 0) > 0;
  });

  // Helper tìm người phụ trách cắt + dữ liệu chuẩn cho 3 mục Phụ trách / Giá vốn / Công nợ
  const { layTheoLenh } = usePhanCong();
  const { list: nhanSu } = useNhanSu();
  const { list: doiTac } = useDoiTac();
  const pcCat = lc.phanCong?.find(p => p.tenCongDoan?.toLowerCase().includes("cắt"));
  const thoCat = pcCat?.nguoiTen || <span className="italic text-slate-400">Chưa giao</span>;
  const ownersSummary = computeLenhCatOwnersSummary(lc, nhanSu, doiTac);
  const costSummary = computeLenhCatCostSummary(lc);
  const debtSummary = computeLenhCatDebtSummary(lc, layTheoLenh(lc.id));
  const workflowProgress = summarizeLenhCatWorkflowProgress(lc);

  const [showColors, setShowColors] = useState(false);

  return (
    <div className={`bg-white rounded-2xl sm:rounded-3xl border shadow-sm overflow-hidden transition-all duration-300 flex flex-col mb-4 ${selected ? "border-teal-500 ring-2 ring-teal-300" : isLate ? "border-rose-300 ring-2 ring-rose-200" : "border-slate-200/80 hover:shadow-xl hover:border-slate-300"}`}>

      {/* HEADER: ID, Status, Actions (Responsive trên PWA mobile, không che nút) */}
      <div className={`px-3.5 py-3.5 sm:px-5 sm:py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border-b border-current/10 ${s.bg}`}>
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          {onToggleSelect && (
            <input
              type="checkbox"
              checked={Boolean(selected)}
              onChange={onToggleSelect}
              aria-label={`Chọn lệnh cắt ${lc.id}`}
              className="w-4.5 h-4.5 rounded border-slate-300 text-teal-600 focus:ring-teal-500 cursor-pointer shrink-0"
            />
          )}
          <span className="text-sm sm:text-base font-black text-teal-800 tabular-nums tracking-wide px-2.5 py-1 bg-white/75 rounded-lg shadow-xs border border-teal-100 shrink-0">{lc.id}</span>
          <span className={`text-[11px] sm:text-xs px-2.5 py-1 rounded-lg font-bold ${s.bg} ${s.color} border border-current/20 shadow-xs shrink-0`}>
            {TRANG_THAI_LC_LABELS[lc.trangThai]}
          </span>
          <span
            className={`text-[11px] sm:text-xs px-2.5 py-1 rounded-lg font-bold bg-white/90 border border-slate-200 shadow-xs shrink-0 ${
              workflowProgress.statusKind === "hoan_tat"
                ? "text-emerald-700"
                : workflowProgress.statusKind === "co_loi"
                ? "text-rose-700"
                : workflowProgress.statusKind === "dang_lam"
                ? "text-teal-700"
                : workflowProgress.statusKind === "cho_qc"
                ? "text-amber-700"
                : "text-slate-700"
            }`}
            title={`Tiến độ công đoạn: ${workflowProgress.doneCount}/${workflowProgress.totalCount} (${workflowProgress.percent}%)`}
          >
            {workflowProgress.currentLabel}
            {workflowProgress.totalCount > 0 ? ` (${workflowProgress.doneCount}/${workflowProgress.totalCount})` : ""}
          </span>
          {isLate && <span className="inline-flex items-center gap-1 text-[11px] sm:text-xs font-bold text-rose-600 bg-rose-50 px-2.5 py-1 rounded-lg border border-rose-200 shadow-xs shrink-0"><AlertCircle className="w-3.5 h-3.5"/> Trễ hạn</span>}
        </div>
        
        <div className="flex flex-wrap items-center justify-between sm:justify-end gap-1.5 w-full sm:w-auto">
          {onChangeStatus && (
            <select
              value={lc.trangThai}
              onChange={(e) => onChangeStatus(e.target.value as TrangThaiLenhCat)}
              className="flex-1 min-w-[115px] sm:flex-none sm:mr-1 px-2.5 py-2 rounded-lg border border-slate-200 bg-white/75 font-bold text-slate-700 text-xs sm:text-sm focus:ring-2 focus:ring-teal-500/30 cursor-pointer hover:bg-white transition-colors"
            >
              {(["Nhap", "DaTao", "DangCat", "HoanThanh", "ChuyenTiep"] as TrangThaiLenhCat[]).map((tt) => (
                <option key={tt} value={tt}>{TRANG_THAI_LC_LABELS[tt]}</option>
              ))}
            </select>
          )}
          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            {onEdit && (
              <button onClick={onEdit} className="p-2 sm:p-2.5 rounded-lg bg-white/70 border border-slate-200 hover:bg-white text-slate-700 transition-all shadow-xs group" title="Xem/Sửa">
                <Edit3 className="w-4 h-4 sm:w-5 sm:h-5 group-hover:text-sky-600" />
              </button>
            )}
            {onDuplicate && (
              <button
                type="button"
                onClick={onDuplicate}
                className="p-2 sm:p-2.5 rounded-lg bg-white/70 border border-slate-200 hover:bg-white text-slate-700 transition-all shadow-xs group"
                title="Nhân bản lệnh cắt (giữ sản phẩm/màu/vải/công đoạn, reset về Bản nháp)"
              >
                <Copy className="w-4 h-4 sm:w-5 sm:h-5 group-hover:text-violet-600" />
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (lc.dsMau && lc.dsMau.length > 0) setModalTyLeMauIdx(0);
                else onEdit?.();
              }}
              className="inline-flex items-center gap-1 px-2.5 sm:px-3 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-bold text-xs shadow-xs transition-all whitespace-nowrap"
              title="Nhập số lượng & tỷ lệ size"
            >
              <CheckSquare className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              <span>Nhập SL</span>
            </button>
            <button
              type="button"
              onClick={() => setPrintModalOpen(true)}
              className="p-2 sm:p-2.5 rounded-lg bg-white/70 border border-slate-200 hover:bg-white text-slate-700 transition-all shadow-xs group"
              title="In phiếu A4 (Lệnh Cắt / Kiểm Đếm)"
            >
              <Printer className="w-4 h-4 sm:w-5 sm:h-5 group-hover:text-teal-600" />
            </button>
            {onToggleHide && (
              <button
                type="button"
                onClick={onToggleHide}
                className={`p-2 sm:p-2.5 rounded-lg border transition-all shadow-xs ${
                  lc.daAn
                    ? "bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100"
                    : "bg-amber-50 border-amber-200 text-amber-700 hover:bg-amber-100"
                }`}
                title={lc.daAn ? "Hiện lại lệnh cắt" : "Ẩn lệnh cắt"}
              >
                {lc.daAn ? <Eye className="w-4 h-4 sm:w-5 sm:h-5" /> : <EyeOff className="w-4 h-4 sm:w-5 sm:h-5" />}
              </button>
            )}
            {onDelete && (
              <button onClick={onDelete} className="p-2 sm:p-2.5 rounded-lg bg-rose-50/70 border border-rose-100 text-rose-500 hover:bg-rose-100 hover:text-rose-700 hover:border-rose-300 transition-all shadow-xs" title="Xóa lệnh cắt">
                <Trash2 className="w-4 h-4 sm:w-5 sm:h-5" />
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="flex flex-col p-3.5 sm:p-5">
        
        {/* INFO ROW: Name, Code, Total, Deadline */}
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-3.5 md:gap-4 mb-4">
          <div className="flex-1 min-w-0">
            <h3 className="font-extrabold text-lg sm:text-xl md:text-2xl text-slate-900 leading-snug mb-2 cursor-pointer hover:text-teal-700 transition-colors break-words" onClick={onEdit}>
              {lc.tenSP}
            </h3>
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-slate-600 text-xs font-semibold bg-slate-100 border border-slate-200/80">
                {LOAI_SP_LABELS[lc.loaiSP] || "Sản phẩm"}
              </span>
              <BrandLogoBadge thuongHieu={lc.thuongHieu} size="sm" />
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-slate-500 text-xs font-medium bg-slate-100 border border-slate-200/80">
                Mã: <span className="font-bold text-slate-800 ml-1">{lc.maSP || "---"}</span>
              </span>
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-slate-500 text-xs font-medium bg-slate-100 border border-slate-200/80">
                Thợ cắt: <span className="font-bold text-slate-800 ml-1">{thoCat}</span>
              </span>
            </div>
          </div>
          
          <div className="grid grid-cols-2 sm:flex items-center gap-4 sm:gap-5 border-t md:border-t-0 pt-3 md:pt-0 shrink-0">
            <div className="sm:text-right">
              <div className="text-[11px] font-semibold text-slate-400 mb-0.5">Tổng SL</div>
              <div className="text-2xl md:text-3xl font-extrabold tracking-tight tabular-nums text-teal-800 leading-none">{(lc.tongSL || 0).toLocaleString()}</div>
            </div>
            <div className="hidden sm:block w-px h-10 bg-slate-200 mx-1"></div>
            <div className="text-right">
              <div className="text-[11px] font-semibold text-slate-400 mb-0.5 flex items-center justify-end gap-1">Hạn chót</div>
              <div className={`text-base sm:text-lg font-bold tabular-nums leading-none ${isLate ? 'text-rose-600' : 'text-slate-800'}`}>
                <DateDisplay value={lc.hanHoanThanh} format="dd/MM/yyyy" showRelative={false} />
              </div>
            </div>
          </div>
        </div>

        {/* COLORS & IMAGES (Gọn khung, không tràn mép mobile) */}
        <div className="bg-slate-50 rounded-2xl p-2.5 sm:p-3.5 mb-4 border border-slate-100">
          <div className="flex items-center justify-between mb-2 px-1 sm:px-0">
             <div className="text-xs font-bold text-slate-600 flex items-center gap-1.5">
               <span>🎨</span> Phân bổ Màu & Size ({lc.dsMau?.length || 0})
             </div>
          </div>
          <div>
             <LenhCatColorCards lc={lc} compact onClickColor={(idx) => setModalTyLeMauIdx(idx)} />
          </div>
        </div>

        {/* PROGRESS BAR (Cuộn ngang mượt trên mobile để tên công đoạn không bị chồng/cắt chữ) */}
        <div className="w-full bg-white rounded-2xl p-3.5 sm:p-5 border border-slate-100 shadow-sm relative overflow-hidden mb-2">
          {lc.phanCong && lc.phanCong.length > 0 ? (
            <div className="w-full overflow-x-auto pb-2 no-scrollbar tab-scroll-mobile">
              <div className="flex items-center justify-between gap-2 mb-5">
                <div className="flex items-center gap-2">
                  <span className="w-1.5 h-4 bg-teal-500 rounded-full"></span>
                  <span className="text-xs font-extrabold text-slate-700">Tiến trình đơn hàng</span>
                </div>
                <span className="text-[10px] font-semibold text-slate-400 sm:hidden">Vuốt ngang xem →</span>
              </div>
              <div className="flex items-start min-w-[600px] sm:min-w-full relative px-2 sm:px-4">
                <div className="flex items-start justify-between w-full relative z-10">
                  {[...lc.phanCong].sort((a, b) => {
                    const STAGE_ORDER = ["cat", "in", "theu", "in_theu", "may_ao", "may_quan", "may", "qc", "khuy_nut", "ui", "dong_goi", "nhap_kho"];
                    const aRank = STAGE_ORDER.findIndex(k => (a.id || "").toLowerCase().includes(k));
                    const bRank = STAGE_ORDER.findIndex(k => (b.id || "").toLowerCase().includes(k));
                    return (aRank >= 0 ? aRank : 999) - (bRank >= 0 ? bRank : 999);
                  }).map((pc, i, arr) => {
                    const tt = (pc.trangThaiCD as any) || "cho_giao";
                    const isCompleted = tt === "hoan_thanh";
                    const isWorking = tt === "dang_lam";
                    const isQCWaiting = tt === "cho_qc";
                    const isError = tt === "co_loi";
                    
                    let dotColor = "bg-slate-200 border-white";
                    let textColor = "text-slate-400";
                    let lineColor = "bg-slate-100";
                    
                    if (isCompleted) { dotColor = "bg-emerald-500 border-emerald-100 text-white"; textColor = "text-emerald-700 font-bold"; lineColor = "bg-emerald-500"; }
                    else if (isWorking) { dotColor = "bg-teal-500 border-teal-100 text-white shadow-[0_0_12px_rgba(20,184,166,0.4)]"; textColor = "text-teal-700 font-black"; lineColor = "bg-slate-200 bg-gradient-to-r from-teal-500 to-slate-200"; }
                    else if (isQCWaiting) { dotColor = "bg-amber-400 border-amber-100 text-white"; textColor = "text-amber-600 font-bold"; }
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
                        
                        <div className={`text-center leading-snug text-[10px] px-1 transition-all duration-300 ${textColor} ${isWorking ? 'scale-105 -translate-y-0.5' : ''} flex flex-col items-center gap-1`}>
                          <span>{pc.tenCongDoan}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : (
            <div className="text-center text-slate-400 text-sm font-medium italic py-3">
              Chưa thiết lập tiến trình
            </div>
          )}
        </div>
      </div>

      {/* FOOTER ACTIONS */}
      <div className="px-4 sm:px-6 py-4 bg-slate-50/90 border-t border-slate-200/70 flex flex-col xl:flex-row items-stretch xl:items-center justify-between gap-3 mt-auto">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 flex-1">
          {/* Pill 1: Phụ trách */}
          <button
            type="button"
            onClick={() => setSummaryView("owners")}
            className="text-left px-3.5 py-2.5 rounded-2xl bg-white border border-slate-200/90 hover:border-teal-400 hover:shadow-sm transition-all cursor-pointer group"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 group-hover:text-teal-700">
                <UsersRound className="w-3.5 h-3.5 text-teal-600 shrink-0" />
                <span>Phụ trách</span>
              </span>
              <span className="rounded-full bg-teal-50 border border-teal-200 px-2 py-0.5 text-[10px] font-bold text-teal-700 tabular-nums">
                {ownersSummary.assignedCount}/{ownersSummary.totalStages} khâu
              </span>
            </div>
            <div className="mt-1 flex items-baseline justify-between gap-2">
              <span className="text-sm font-extrabold tracking-tight tabular-nums text-slate-900 truncate">
                {ownersSummary.uniqueOwners} người/xưởng
              </span>
              {ownersSummary.leadName && (
                <span className="text-[11px] font-medium text-slate-400 truncate max-w-[110px]">
                  {ownersSummary.leadName}
                </span>
              )}
            </div>
          </button>

          {/* Pill 2: Giá vốn */}
          <button
            type="button"
            onClick={() => setSummaryView("cost")}
            className="text-left px-3.5 py-2.5 rounded-2xl bg-white border border-slate-200/90 hover:border-teal-400 hover:shadow-sm transition-all cursor-pointer group"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 group-hover:text-teal-700">
                <Calculator className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                <span>Giá vốn</span>
              </span>
              <span className="rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[10px] font-bold text-amber-700 tabular-nums">
                {formatVND(costSummary.giaVon1SP)}/SP
              </span>
            </div>
            <div className="mt-1 text-sm font-extrabold tracking-tight tabular-nums text-slate-900 truncate">
              {formatVND(costSummary.tongGiaVon)}
            </div>
          </button>

          {/* Pill 3: Công nợ */}
          <button
            type="button"
            onClick={() => setSummaryView("debt")}
            className="text-left px-3.5 py-2.5 rounded-2xl bg-white border border-slate-200/90 hover:border-teal-400 hover:shadow-sm transition-all cursor-pointer group"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 group-hover:text-teal-700">
                <Wallet className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                <span>Công nợ</span>
              </span>
              <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold tabular-nums ${
                debtSummary.tongConNo > 0
                  ? "bg-rose-50 text-rose-700 border-rose-200"
                  : "bg-emerald-50 text-emerald-700 border-emerald-200"
              }`}>
                {debtSummary.tongConNo > 0 ? "Còn nợ" : "Đã trả đủ"}
              </span>
            </div>
            <div className="mt-1 flex items-baseline justify-between gap-2">
              <span className={`text-sm font-extrabold tracking-tight tabular-nums truncate ${
                debtSummary.tongConNo > 0 ? "text-rose-600" : "text-emerald-700"
              }`}>
                {formatVND(debtSummary.tongConNo)}
              </span>
              <span className="text-[11px] font-medium text-slate-400 tabular-nums shrink-0">
                Tổng {formatVND(debtSummary.tongTienCong)}
              </span>
            </div>
          </button>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0">
          {isAo && (
            <button onClick={() => catDaNhap && setModalGiaCong("ao")} disabled={!catDaNhap} className={`flex-1 sm:flex-none justify-center px-5 py-2.5 border rounded-xl text-xs font-bold transition-all shadow-sm flex items-center gap-2 ${catDaNhap ? "bg-violet-600 border-violet-600 text-white hover:bg-violet-700" : "bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed"}`}>
              {!catDaNhap && "🔒 "} Gia công áo
            </button>
          )}
          {isQuan && (
            <button onClick={() => catDaNhap && setModalGiaCong("quan")} disabled={!catDaNhap} className={`flex-1 sm:flex-none justify-center px-5 py-2.5 border rounded-xl text-xs font-bold transition-all shadow-sm flex items-center gap-2 ${catDaNhap ? "bg-emerald-600 border-emerald-600 text-white hover:bg-emerald-700" : "bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed"}`}>
              {!catDaNhap && "🔒 "} Gia công quần
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowComments((v) => !v)}
            className={`flex-1 sm:flex-none justify-center px-4 py-2.5 border rounded-xl text-xs font-bold transition-all shadow-sm flex items-center gap-1.5 ${
              showComments
                ? "bg-teal-600 border-teal-600 text-white"
                : commentCount > 0
                ? "bg-teal-50 border-teal-200 text-teal-800 hover:bg-teal-100"
                : "bg-white border-slate-200 text-slate-700 hover:bg-slate-100"
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5" />
            <span>Bình luận ({commentCount})</span>
          </button>
        </div>
      </div>

      {showComments && (
        <div className="px-4 sm:px-6 pb-4 bg-slate-50/90 border-t border-slate-200/70 pt-3">
          <LenhCatCommentPanel lc={lc} stage="lenh-cat" onClose={() => setShowComments(false)} />
        </div>
      )}

      {/* Modals */}
      {modalGiaCong && (
        <GiaCongModal
          lc={lc}
          type={modalGiaCong}
          onClose={() => setModalGiaCong(null)}
          onSave={(slThucTe, dsPhanCong, newDsMau) => {
            if (onSaveGiaCong) onSaveGiaCong(slThucTe, dsPhanCong, newDsMau);
          }}
        />
      )}

      {modalTyLeMauIdx !== null && (
        <TyLeSizeModal
          lc={lc}
          mauIdx={modalTyLeMauIdx}
          onClose={() => setModalTyLeMauIdx(null)}
          onSave={(mauIdx, newTyLe, tongDuCat, fixedPhanCong) => {
            if (onSaveTyLe) onSaveTyLe(mauIdx, newTyLe, tongDuCat, fixedPhanCong);
          }}
        />
      )}

      {summaryView && <LenhCatSummaryModal lc={lc} view={summaryView} onClose={() => setSummaryView(null)} />}

      <ChonPhieuInModal
        open={printModalOpen}
        onClose={() => setPrintModalOpen(false)}
        lenhCat={lc}
      />
    </div>
  );
}
