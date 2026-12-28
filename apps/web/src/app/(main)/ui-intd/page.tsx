"use client";

import { LOCAL_ACCOUNT_MODE } from "@/lib/local-account-mode";
import { localActiveAccount } from "@/lib/local-account-store";
import { canAccessStage } from "@/lib/account-access";
import { can } from "@/lib/permissions";


// ============ UI GIA CÔNG IN THÊU (/ui-intd) ============
// Trang dành riêng cho bộ phận In / Thêu
// Nhận bán thành phẩm từ Cắt, hoàn thành chuyển cho May

import { useStageColorInput } from "@/lib/use-stage-color-input";
import React, { useState } from "react";
import { Palette, CheckCircle2, Clock, AlertTriangle, Package, BarChart3 } from "lucide-react";
import { toast } from "sonner";
import { useLenhCat, TRANG_THAI_CD_LABELS, TRANG_THAI_CD_STYLE, type TrangThaiCongDoan, type LenhCat } from "@/lib/data/lenh-cat-store";
import { kiemTraTruocHoanThanh, laHangBo, sanSangChoCongDoan, tongHopChuyenKhauTheoMau } from "@/lib/data/cong-doan-helper";
import { getInTheuTarget, getInTheuTargetLabel, isCuttingStage, isInTheuStage } from "@/lib/production-stage-order";
import { summarizeStageKpiCounts } from "@/lib/lenh-cat-complete";
import {
  getSupplementableMissingColorIndices,
  isNextStageNotStarted,
  prepareStageTransfer,
  shouldIncludeCompletedPCForColorModal,
} from "@/lib/stage-transition";
import {
  isOrderEligibleForInTheu,
  pickPrimaryInTheuPC,
  resolveInTheuStageStatus,
  resolveOverallInTheuStatus,
} from "@/lib/in-theu-logic";
import { resolveInTheuCellState } from "@/lib/in-theu-display";
import { computeToCatMetrics } from "@/lib/to-cat-logic";
import { LenhCatCardV2, ChiTietMauHistoryModal, StageWorkList } from "@/components/ui";
import { BoWaitingReminderButton } from "@/components/ui/BoWaitingReminderButton";
import { LenhCatModal } from "@/components/LenhCatModal";
import ImageLightbox from "@/components/ui/ImageLightbox";
import { UploadBangChungModal } from "@/components/modals/UploadBangChungModal";
import { useSession } from "@/components/session-provider";
import { StageQrScanButton } from "@/components/StageQrScanModal";
import { isOutsourcePartnerUser, isStageAssignedToUser, shouldFilterByAssignedUser } from "@/lib/stage-user-filter";
import { SanLuongGiaCongTab } from "../to-may-work/components/SanLuongGiaCongTab";

const INTD_KEYS = ["in", "theu", "dap", "inAo", "theuAo", "in_theu", "in_theu_ao", "in_theu_quan"];

export default function UiInTheuPage() {
  const { selectedMau, setSelectedMau, handleSaveColorBatch } = useStageColorInput();
  const [uploadModal, setUploadModal] = useState<{ lc: any; pc: any } | null>(null);
  const [editingPC, setEditingPC] = useState<string | null>(null);
  const { dsLenhCat, capNhatCongDoan, suaLenhCat } = useLenhCat();
  const { user } = useSession();
  const [zoomImage, setZoomImage] = useState<string | null>(null);
  const [viewDetailId, setViewDetailId] = useState<string | null>(null);

  function getIntdPC(lc: any) {
    return lc.phanCong?.filter((pc: any) => {
      const isIntd = isInTheuStage(pc);
      
      // Nếu là công nhân thì chỉ thấy việc của mình
      // Còn quản lý/tổ trưởng thì thấy hết (cả những việc chưa phân cho ai)

      if (LOCAL_ACCOUNT_MODE) return isIntd && canAccessStage(localActiveAccount(), pc, "view", can);
      if (shouldFilterByAssignedUser(user)) {
        return isIntd && isStageAssignedToUser(pc, user);
      }
      return isIntd;
    }) || [];
  }

  // Ổ KHÓA: Chỉ hiển thị Lệnh cắt đã qua Nhập/DaTao, có khâu In/Thêu, và Cắt ĐÃ XONG (hoặc toàn lệnh đã HoanThanh -> nằm trong Đã hoàn thành)
  const lcCoIntd = dsLenhCat.filter(isOrderEligibleForInTheu).filter(lc => {
    const intdPCs = getIntdPC(lc);
    if (intdPCs.length === 0) return false;
    if (lc.trangThai === "HoanThanh") return true;
    return intdPCs.some((pc: any) => sanSangChoCongDoan(lc, pc));
  });
  const intdKpi = summarizeStageKpiCounts(lcCoIntd, getIntdPC);
  const pendingIntdCount = Math.max(0, lcCoIntd.length - intdKpi.hoanThanh);

  function getCatTT(lc: any) {
    const catPC = lc.phanCong?.find((pc: any) => isCuttingStage(pc)) as any;
    return catPC?.trangThaiCD ?? "cho_giao";
  }

  async function handleChuyenKhau(
    lcTarget: LenhCat,
    pcTarget?: any,
    forceRecordDefect = false,
    evidence?: { bangChungURLs?: string[]; chuKy?: string }
  ): Promise<boolean> {
    const liveLc = dsLenhCat.find((item) => item.id === lcTarget.id) || lcTarget;
    const intdPCs = getIntdPC(liveLc);
    const activePCs = pcTarget
      ? [intdPCs.find((p: any) => p.id === pcTarget.id) || pcTarget]
      : intdPCs.filter((p: any) => {
          const st = resolveInTheuStageStatus(liveLc, p);
          return st === "dang_lam" || st === "cho_giao";
        });
    if (activePCs.length === 0) return false;

    // Nếu 1 lệnh có nhiều nhánh In/Thêu song song (vd: In + Thêu), chỉ chuyển các nhánh đã nhập SL khi bấm từ bảng/modal
    const readyWithData =
      !pcTarget && activePCs.length > 1
        ? activePCs.filter((p: any) => {
            const sum = tongHopChuyenKhauTheoMau(liveLc, p);
            return sum.ok && (forceRecordDefect || sum.daNhapDuMau);
          })
        : [];
    const targetPCs = readyWithData.length > 0 ? readyWithData : activePCs;

    let anyTransferred = false;
    for (const pc of targetPCs) {
      const plan = prepareStageTransfer({
        lc: liveLc,
        pc,
        nextStatus: "hoan_thanh",
        forceRecordMissingAsDefect: forceRecordDefect,
        userName: user?.name,
        confirmFn: (msg) => window.confirm(msg),
      });
      if (!plan.ok || !plan.patchData) {
        if (!plan.cancelled && plan.error) toast.error(plan.error, { duration: 6000 });
        if (!anyTransferred) return false;
        break;
      }
      const ok = await capNhatCongDoan(liveLc.id, pc.id, {
        ...plan.patchData,
        ...(evidence?.bangChungURLs !== undefined ? { bangChungURLs: evidence.bangChungURLs } : {}),
        ...(evidence?.chuKy !== undefined ? { chuKy: evidence.chuKy } : {}),
      });
      if (!ok) {
        if (!anyTransferred) return false;
        break;
      }
      toast.success(
        `✅ ${pc.tenCongDoan} xong ${plan.summary.slDat.toLocaleString("vi-VN")} SP` +
          (plan.summary.slLoi > 0 ? ` (Lỗi: ${plan.summary.slLoi.toLocaleString("vi-VN")} SP)` : "") +
          ` → Đã chuyển sang ${plan.nextInfo.label}!`
      );
      anyTransferred = true;
    }
    return anyTransferred;
  }

  async function handleNhanHang(lc: LenhCat, targetPcs?: any[]) {
    const today = new Date().toISOString().slice(0, 10);
    const listToReceive = targetPcs && targetPcs.length > 0
      ? targetPcs
      : getIntdPC(lc).filter((p: any) => {
          const st = resolveInTheuStageStatus(lc, p);
          return st === "cho_giao" || st === "co_loi";
        });
    if (listToReceive.length === 0) return;

    const receiveIds = new Set(listToReceive.map((p: any) => p.id));
    if (user) {
      const nextPhanCong = (lc.phanCong || []).map((p: any) =>
        receiveIds.has(p.id)
          ? {
              ...p,
              trangThaiCD: "dang_lam" as TrangThaiCongDoan,
              ngayNhanViec: p.ngayNhanViec || today,
            }
          : p
      );
      await suaLenhCat(lc.id, { phanCong: nextPhanCong }, user as any);
    } else {
      for (const p of listToReceive) {
        await capNhatCongDoan(lc.id, p.id, { trangThaiCD: "dang_lam" });
      }
    }
    const labels = listToReceive.map((p: any) => p.tenCongDoan).join(", ");
    toast.success(`🎨 Nhận hàng In/Thêu: ${lc.id} – ${labels}`);
  }

  return (
    <div className="space-y-5 animate-fade-in">
      {/* Transparent Glassmorphism Header Card */}
      <div className="bg-white/30 backdrop-blur-md border border-white/50 shadow-sm rounded-3xl p-5 mb-5 space-y-4">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div>
            <h1 className="text-2xl md:text-3xl font-black flex items-center gap-2 text-slate-800 drop-shadow-sm">
              <Palette className="w-7 h-7 text-violet-600" /> Tổ In / Thêu – Công việc
            </h1>
            <p className="text-sm font-bold text-slate-600 mt-1">
              {pendingIntdCount} lệnh đang chờ / đang làm
              {intdKpi.hoanThanh > 0 ? ` (${intdKpi.hoanThanh} đã hoàn thành)` : ""}
            </p>
          </div>
          <StageQrScanButton scope="in_theu" label="Quét QR In / Thêu" />
        </div>

        {/* KPI */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {[
            { label: "Đang làm", value: intdKpi.dangLam, color: "text-amber-600" },
            { label: "Chờ nhận", value: intdKpi.choNhan, color: "text-sky-600" },
            { label: "Hoàn thành", value: intdKpi.hoanThanh, color: "text-emerald-700" },
            { label: "Có lỗi", value: intdKpi.coLoi, color: "text-rose-700" },
          ].map(k => (
            <div key={k.label} className="bg-white/80 backdrop-blur-sm rounded-2xl border border-white p-4 shadow-sm transition hover:scale-[1.02]">
              <div className="text-xs font-bold text-slate-500 uppercase tracking-wide">{k.label}</div>
              <div className={`text-2xl font-black mt-1 ${k.color}`}>{k.value}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Bảng danh sách và Tab trạng thái */}
      <StageWorkList
        data={lcCoIntd}
        stage="in-theu"
        stageKeyword="in"
        getStagePC={(lc) => pickPrimaryInTheuPC(lc, getIntdPC(lc))}
        getTransferCheckPCs={(lc) => getIntdPC(lc)}
        onColorClick={(lc, mau, mauIdx) => setSelectedMau({ lc, mau, mauIdx })}
        onActionClick={can(user?.role, "lenh-cat", "view") ? (lc) => setViewDetailId(lc.id) : undefined}
        onReceiveStageClick={(lc) => { void handleNhanHang(lc); }}
        onTransferStageClick={(lc) => { void handleChuyenKhau(lc); }}
        emptyMessage="Tuyệt vời! Bạn đã hoàn thành tất cả công việc In / Thêu"
        extraTabs={
          isOutsourcePartnerUser(user)
            ? []
            : [
                {
                  key: "san_luong_gia_cong",
                  label: "Sản lượng gia công",
                  icon: <BarChart3 className="w-4 h-4" />,
                  content: <SanLuongGiaCongTab dsLenhCat={dsLenhCat} scope="IN_THEU_ONLY" defaultGroup="ALL_IN_THEU" />,
                },
              ]
        }
        renderCard={(lc) => {

            const intdPCs = getIntdPC(lc);
            const catTT = getCatTT(lc);
            const catDone = catTT === "hoan_thanh";
            const inTheuState = resolveInTheuCellState(lc);
            const catMetrics = computeToCatMetrics(lc);

            return (
              <LenhCatCardV2
                key={lc.id}
                lc={lc}
                onColorClick={(mau, mauIdx) => setSelectedMau({ lc, mau, mauIdx })}
                onXemChiTiet={can(user?.role, "lenh-cat", "view") ? () => setViewDetailId(lc.id) : undefined}
                renderStatus={
                  <div className="flex flex-wrap items-center gap-2">
                    {!catDone && (
                      <div className="px-3 py-1 bg-amber-50 border border-amber-200 text-xs text-amber-700 font-bold flex items-center gap-1.5 rounded-full">
                        <Clock className="w-3 h-3" /> Chờ Tổ Cắt ({TRANG_THAI_CD_LABELS[catTT as TrangThaiCongDoan] || "Chờ giao"})
                      </div>
                    )}
                    {inTheuState.status === "missing_logo" && (
                      <div className="px-2.5 py-1 bg-orange-50 border border-orange-200 text-[11px] text-orange-700 font-bold flex items-center gap-1 rounded-full">
                        <AlertTriangle className="w-3 h-3" /> Chưa có mẫu In/Thêu
                      </div>
                    )}
                    {catMetrics.emptyColorNamesCount > 0 && (
                      <div className="px-2.5 py-1 bg-amber-50 border border-amber-200 text-[11px] text-amber-700 font-bold flex items-center gap-1 rounded-full">
                        <AlertTriangle className="w-3 h-3" /> Thiếu tên {catMetrics.emptyColorNamesCount} màu
                      </div>
                    )}
                    <BoWaitingReminderButton lc={lc} />
                  </div>
                }
                bangChungSlot={
                  (() => {
                    const completedPCs = intdPCs.filter((pc: any) => pc.bangChungURLs?.length > 0 || pc.chuKy);
                    if (completedPCs.length === 0) return null;
                    return (
                      <div>
                        <div className="flex items-center gap-2 mb-4">
                          <span className="w-1.5 h-4 bg-blue-500 rounded-full"></span>
                          <span className="text-[11px] font-black text-slate-700 uppercase tracking-widest">Bằng chứng & Chữ ký ({completedPCs.length})</span>
                        </div>
                        <div className="flex flex-wrap justify-center sm:justify-start gap-4 sm:gap-5">
                          {completedPCs.map((pc: any, idx: number) => {
                             return (
                               <React.Fragment key={idx}>
                                 {pc.bangChungURLs?.map((url: string, i: number) => (
                                    <div key={`img-${idx}-${i}`} className="flex flex-col w-[150px] sm:w-[140px] group cursor-pointer" onClick={() => setZoomImage(url)}>
                                      <div className="w-full aspect-[4/5] rounded-2xl overflow-hidden shadow-sm border border-slate-200/60 group-hover:border-sky-300 group-hover:shadow-md transition-all duration-300 bg-white relative">
                                        <img src={url} className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-700" />
                                        <div className="absolute bottom-2.5 left-1/2 -translate-x-1/2 bg-white/95 backdrop-blur-sm px-3.5 py-1 rounded-full shadow-sm font-black text-slate-800 text-[10px] border border-white whitespace-nowrap z-20 transition-all group-hover:-translate-y-1 group-hover:shadow-md">
                                          Ảnh {pc.tenCongDoan}
                                        </div>
                                      </div>
                                    </div>
                                 ))}
                                 {pc.chuKy && (
                                    <div key={`chuKy-${idx}`} className="flex flex-col w-[150px] sm:w-[140px] group cursor-pointer" onClick={() => setZoomImage(pc.chuKy)}>
                                      <div className="w-full aspect-[4/5] rounded-2xl overflow-hidden shadow-sm border border-slate-200/60 border-dashed group-hover:border-sky-300 group-hover:shadow-md transition-all duration-300 bg-slate-50 relative p-4 flex flex-col items-center justify-center">
                                        <img src={pc.chuKy} className="w-full object-contain mix-blend-multiply group-hover:scale-110 transition-transform duration-700" />
                                        <div className="absolute bottom-2.5 left-1/2 -translate-x-1/2 bg-white/95 backdrop-blur-sm px-3.5 py-1 rounded-full shadow-sm font-black text-slate-800 text-[10px] border border-white whitespace-nowrap z-20 transition-all group-hover:-translate-y-1 group-hover:shadow-md">
                                          Chữ ký ({pc.nguoiTen || pc.nguoiMa})
                                        </div>
                                      </div>
                                    </div>
                                 )}
                               </React.Fragment>
                             )
                          })}
                        </div>
                      </div>
                    );
                  })()
                }
              >
                <div className="space-y-3">
                  <div className="flex items-center gap-2 mb-4">
                    <span className="w-1.5 h-4 bg-teal-500 rounded-full"></span>
                    <span className="text-[11px] font-black text-slate-700 uppercase tracking-widest">Tiến độ chi tiết</span>
                  </div>
                  {intdPCs.map((pc: any) => {
                    const tt = resolveInTheuStageStatus(lc, pc);
                    const style = TRANG_THAI_CD_STYLE[tt] || TRANG_THAI_CD_STYLE["cho_giao"];
                    const scopeTarget = getInTheuTarget(pc);
                    const showScopeBadge = laHangBo(lc);

                    return (
                      <div key={pc.id} className={`rounded-xl border p-4 ${style.bg} border-current/20`}>
                        <div className="flex items-start justify-between mb-3">
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-black text-slate-800">{pc.tenCongDoan}</span>
                              {showScopeBadge && (
                                <span className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full border ${
                                  scopeTarget === "ao"
                                    ? "bg-sky-50 text-sky-700 border-sky-200"
                                    : scopeTarget === "quan"
                                      ? "bg-indigo-50 text-indigo-700 border-indigo-200"
                                      : "bg-orange-50 text-orange-700 border-orange-200"
                                }`}>
                                  In/Thêu: {getInTheuTargetLabel(scopeTarget)}
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-slate-500">{pc.nguoiTen || "Chưa giao"} · {(pc.soLuong || lc.tongSL)?.toLocaleString()} SP</div>
                          </div>
                          <span className={`text-xs px-2.5 py-1 rounded-full font-bold ${style.text} bg-white/70 border`}>
                            {TRANG_THAI_CD_LABELS[tt]}
                          </span>
                        </div>

                        {/* Buttons */}
                        <div className="flex flex-col sm:flex-row gap-2">
                          {tt === "cho_giao" && (
                            <button onClick={() => { void handleNhanHang(lc, [pc]); }}
                              className="flex-1 py-2.5 rounded-xl bg-purple-500 text-white font-bold text-sm hover:bg-purple-600 transition-colors flex items-center justify-center gap-1.5 shadow-sm shadow-purple-200">
                              <Package className="w-4 h-4" /> Nhận hàng In/Thêu
                            </button>
                          )}
                          {tt === "dang_lam" && (() => {
                            const isEditing = editingPC === pc.id;
                            const hasEvidence = (pc.bangChungURLs?.length || 0) > 0 || Boolean(pc.chuKy);
                            const isReSubmitting = isEditing || hasEvidence;
                            return (
                              <div className="flex-1 flex flex-col gap-2">
                                {isEditing && (
                                  <div className="flex items-center justify-center gap-2 py-2 px-3 bg-amber-50/80 border border-amber-200/60 rounded-lg text-amber-700 text-[12px] font-medium shadow-sm transition-all duration-300">
                                    <span className="relative flex h-2 w-2 shrink-0">
                                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75"></span>
                                      <span className="relative inline-flex rounded-full h-2 w-2 bg-amber-500"></span>
                                    </span>
                                    <span>Chế độ sửa số lượng: Vui lòng bấm vào <strong>Màu Áo</strong> ở trên để cập nhật.</span>
                                  </div>
                                )}
                                <div className="flex gap-2">
                                  <button
                                    onClick={() => {
                                      const latestLc = dsLenhCat.find(item => item.id === lc.id) || lc;
                                      const latestPc = latestLc.phanCong?.find((p: any) => p.id === pc.id) || pc;
                                      if (isReSubmitting) {
                                        if (isEditing) setEditingPC(null);
                                        void handleChuyenKhau(latestLc, latestPc, false, {
                                          bangChungURLs: latestPc.bangChungURLs || [],
                                          chuKy: latestPc.chuKy || "",
                                        });
                                      } else {
                                        const kiemTra = kiemTraTruocHoanThanh(latestLc, latestPc);
                                        if (!kiemTra.ok) {
                                          toast.error(kiemTra.loi || "Vui lòng nhập số lượng từng màu trước khi hoàn thành.", { duration: 6000 });
                                          return;
                                        }
                                        setUploadModal({ lc: latestLc, pc: latestPc });
                                      }
                                    }}
                                    className={`flex-1 py-2.5 rounded-xl text-white font-bold text-sm hover:bg-emerald-600 transition-colors flex items-center justify-center gap-1.5 shadow-sm shadow-emerald-200 ${isEditing ? 'bg-rose-500 hover:bg-rose-600' : 'bg-emerald-500 hover:bg-emerald-600'}`}
                                  >
                                    <CheckCircle2 className="w-4 h-4" /> {isEditing ? 'Lưu SL đã sửa & Đóng' : 'Hoàn thành & Chuyển tiếp'}
                                  </button>
                                  {!isEditing && (
                                    <button onClick={() => capNhatCongDoan(lc.id, pc.id, { trangThaiCD: "co_loi" })}
                                      className="px-4 py-2.5 rounded-xl bg-rose-50 border border-rose-200 hover:bg-rose-100 text-rose-600 font-bold text-sm transition-colors shadow-sm">
                                      <AlertTriangle className="w-4 h-4" />
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })()}
                          {tt === "hoan_thanh" && (() => {
                            const nextStageNotStarted = isNextStageNotStarted(lc, pc);
                            const missingIndices = getSupplementableMissingColorIndices(lc, pc);
                            
                            return (
                              <div className="flex-1 flex flex-wrap gap-2">
                                <div className="flex-1 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 font-bold text-sm flex items-center justify-center gap-2">
                                  <CheckCircle2 className="w-4 h-4" />
                                  Xong {pc.soLuongHoanThanh ?? pc.soLuong ?? lc.tongSL} SP
                                  {pc.soLuongLoi > 0 && <span className="text-rose-500 text-xs ml-2">({pc.soLuongLoi} lỗi)</span>}
                                </div>
                                {missingIndices.length > 0 && lc.dsMau?.[missingIndices[0]] && (
                                  <button
                                    onClick={() => {
                                      const idx = missingIndices[0]!;
                                      const targetMau = lc.dsMau?.[idx];
                                      if (targetMau) setSelectedMau({ lc, mau: targetMau, mauIdx: idx });
                                    }}
                                    className="px-3 py-1.5 bg-amber-500 border border-amber-600 text-white font-bold rounded-lg shadow-sm hover:bg-amber-600 active:scale-95 transition-all text-[11px] whitespace-nowrap flex items-center gap-1"
                                    title="Mở nhập bổ sung riêng các màu đang bằng 0 (giữ khóa bảo vệ màu khâu sau đang chạy)"
                                  >
                                    ✏️ Bổ sung màu thiếu ({missingIndices.length})
                                  </button>
                                )}
                                {nextStageNotStarted && (
                                  <button
                                    onClick={() => {
                                      setEditingPC(pc.id);
                                      capNhatCongDoan(lc.id, pc.id, { trangThaiCD: "dang_lam" });
                                      toast.info("Đã mở lại khâu In/Thêu. Vui lòng bấm vào từng màu ở trên để sửa số lượng, sau đó bấm Hoàn thành lại.");
                                    }}
                                    className="px-3 py-1.5 bg-white border border-emerald-200 text-emerald-600 font-bold rounded-lg shadow-sm hover:bg-emerald-100 active:scale-95 transition-all text-[11px] whitespace-nowrap flex items-center gap-1"
                                  >
                                    ✏️ Sửa SL
                                  </button>
                                )}
                              </div>
                            );
                          })()}
                          {tt === "co_loi" && (
                            <button onClick={() => { void handleNhanHang(lc, [pc]); }}
                              className="flex-1 py-2.5 rounded-xl bg-amber-500 text-white font-bold text-sm hover:bg-amber-600 transition-colors flex items-center justify-center gap-1.5 shadow-sm shadow-amber-200">
                              <Clock className="w-4 h-4" /> Làm lại
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </LenhCatCardV2>
            );
        }}
      />
      
{/* Modal nhập liệu cho màu */}
      {selectedMau && (
        <ChiTietMauHistoryModal
          isOpen={!!selectedMau}

          onClose={() => setSelectedMau(null)}
          lc={selectedMau.lc}
          mau={selectedMau.mau}
          mauIndex={selectedMau.mauIdx}
          currentPCs={getIntdPC(selectedMau.lc).filter((pc: any) => {
            const st = resolveInTheuStageStatus(selectedMau.lc, pc);
            return (
              st === "cho_giao" ||
              st === "dang_lam" ||
              (st === "hoan_thanh" && shouldIncludeCompletedPCForColorModal(selectedMau.lc, pc))
            );
          })}
          onSave={(pcId, data) => { void handleSaveColorBatch([{ pcId, mauIdx: selectedMau.mauIdx, data }]); }}
          onSaveBatch={handleSaveColorBatch}
          historyStage="in_theu"
          onNextColor={(nextMau, nextIdx) => setSelectedMau(prev => prev ? {
            lc: prev.lc,
            mau: (typeof nextIdx === "number" ? prev.lc.dsMau?.[nextIdx] : undefined) || nextMau,
            mauIdx: nextIdx,
          } : null)}
          onCompleteStage={(updatedLc, forceDefect) => handleChuyenKhau(updatedLc, undefined, Boolean(forceDefect))}
        />
      )}

      {/* Modal Upload Bằng chứng */}
      <UploadBangChungModal 
        open={!!uploadModal}
        onClose={() => setUploadModal(null)}
        onConfirm={async (urls, chuKyUrl) => {
          if (uploadModal) {
            const ok = await handleChuyenKhau(uploadModal.lc, uploadModal.pc, false, {
              bangChungURLs: urls,
              chuKy: chuKyUrl,
            });
            if (ok) setUploadModal(null);
          }
        }}
        existingUrls={uploadModal?.pc?.bangChungURLs}
        existingChuKy={uploadModal?.pc?.chuKy}
      />

      {/* Lightbox for Evidence Images */}
      {zoomImage && (
        <ImageLightbox src={zoomImage} onClose={() => setZoomImage(null)} />
      )}

      {viewDetailId && (
        <LenhCatModal isOpen editId={viewDetailId} onClose={() => setViewDetailId(null)} />
      )}
    </div>
  );
}
