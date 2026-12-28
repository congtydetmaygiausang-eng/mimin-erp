"use client";

import { LOCAL_ACCOUNT_MODE } from "@/lib/local-account-mode";
import { localActiveAccount } from "@/lib/local-account-store";
import { canAccessStage } from "@/lib/account-access";
import { can } from "@/lib/permissions";


// ============ UI TỔ MAY (/ui-may-to) ============
// Trang dành riêng cho tổ may áo + may quần
// Nhận bán thành phẩm từ Cắt/In/Thêu, cập nhật tiến độ may

import { useStageColorInput } from "@/lib/use-stage-color-input";
import React, { useState } from "react";
import { Shirt, CheckCircle2, Clock, AlertTriangle, Package, ArrowRight, RotateCcw, BarChart3 } from "lucide-react";
import { toast } from "sonner";
import { useLenhCat, TRANG_THAI_CD_LABELS, TRANG_THAI_CD_STYLE, type TrangThaiCongDoan, type LenhCat } from "@/lib/data/lenh-cat-store";
import { congDoanTienQuyet, kiemTraTruocHoanThanh, sanSangChoCongDoan, tongHopChuyenKhauTheoMau } from "@/lib/data/cong-doan-helper";
import { isCuttingStage, isMayStage } from "@/lib/production-stage-order";
import { countStageWaitingQC, isOrderStageEligible, resolveEffectiveStageStatus, summarizeStageKpiCounts } from "@/lib/lenh-cat-complete";
import {
  getSupplementableMissingColorIndices,
  isNextStageNotStarted,
  prepareStageTransfer,
  shouldIncludeCompletedPCForColorModal,
} from "@/lib/stage-transition";
import { LenhCatCardV2, ChiTietMauHistoryModal, StageWorkList, type ChiTietMauInput } from "@/components/ui";
import { BoComponentPill } from "@/components/ui/BoComponentCards";
import { BoWaitingReminderButton } from "@/components/ui/BoWaitingReminderButton";
import { LenhCatModal } from "@/components/LenhCatModal";
import ImageLightbox from "@/components/ui/ImageLightbox";
import { UploadBangChungModal } from "@/components/modals/UploadBangChungModal";
import { useSession } from "@/components/session-provider";
import { StageQrScanButton } from "@/components/StageQrScanModal";
import { isOutsourcePartnerUser, isStageAssignedToUser, shouldFilterByAssignedUser } from "@/lib/stage-user-filter";
import { SanLuongGiaCongTab } from "./components/SanLuongGiaCongTab";

const MAY_KEYS = ["mayAo", "mayQuan", "may"];

export default function UiMayPage() {
  const { selectedMau, setSelectedMau, handleSaveColorBatch } = useStageColorInput();
  const [uploadModal, setUploadModal] = useState<{ lc: any; pc: any } | null>(null);
  const [editingPC, setEditingPC] = useState<string | null>(null);
  const { dsLenhCat, capNhatCongDoan, suaLenhCat } = useLenhCat();
  const [mauInputs, setMauInputs] = useState<Record<string, Record<string, ChiTietMauInput>>>({});
  const [lyDoLoi, setLyDoLoi] = useState<Record<string, string>>({});
  const [viewDetailId, setViewDetailId] = useState<string | null>(null);
  const { user } = useSession();

  function getMayPC(lc: any) {
    return lc.phanCong?.filter((pc: any) => {
      const isMay = isMayStage(pc);
      
      // Nếu là công nhân thì chỉ thấy việc của mình
      // Quản lý/tổ trưởng thấy tất cả

      if (LOCAL_ACCOUNT_MODE) return isMay && canAccessStage(localActiveAccount(), pc, "view", can);
      if (shouldFilterByAssignedUser(user)) {
        return isMay && isStageAssignedToUser(pc, user);
      }
      return isMay;
    }) || [];
  }

  const [zoomImage, setZoomImage] = useState<string | null>(null);
  
  // Lọc LC có công đoạn may CỦA TÔI và các khâu trước (Cắt, In/Thêu) đã hoàn thành, hoặc toàn lệnh đã HoanThanh
  const lcCoMay = dsLenhCat.filter(lc => isOrderStageEligible(lc, getMayPC(lc)));
  const mayKpi = summarizeStageKpiCounts(lcCoMay, getMayPC);
  const mayChoQCCount = countStageWaitingQC(lcCoMay, getMayPC);
  const pendingMayCount = Math.max(0, lcCoMay.length - mayKpi.hoanThanh);

  function getCatTT(lc: any) {
    const catPC = lc.phanCong?.find((pc: any) => isCuttingStage(pc)) as any;
    return catPC?.trangThaiCD ?? "cho_giao";
  }

  async function handleChuyenKhau(lcTarget: LenhCat, forceRecordDefect = false): Promise<boolean> {
    const mayPCs = getMayPC(lcTarget);
    const activePCs = mayPCs.filter(
      (p: any) =>
        (!p.trangThaiCD || p.trangThaiCD === "dang_lam" || p.trangThaiCD === "cho_giao") &&
        sanSangChoCongDoan(lcTarget, p)
    );
    if (activePCs.length === 0) {
      toast.info("Các khâu May hiện tại chưa đủ điều kiện mở khóa từ khâu trước.");
      return false;
    }

    // Nếu Set Bộ có cả May áo và May quần chạy song song: chỉ chuyển các vế đã nhập đủ SL,
    // không ép chuyển hoặc báo lỗi vế gia công kia chưa may xong.
    const readyWithData =
      activePCs.length > 1
        ? activePCs.filter((p: any) => {
            const sum = tongHopChuyenKhauTheoMau(lcTarget, p);
            return sum.ok && sum.daNhapDuMau;
          })
        : [];
    const targetPCs = readyWithData.length > 0 ? readyWithData : activePCs;

    let anyTransferred = false;
    for (const pc of targetPCs) {
      const plan = prepareStageTransfer({
        lc: lcTarget,
        pc,
        nextStatus: "cho_qc",
        forceRecordMissingAsDefect: forceRecordDefect,
        userName: user?.name,
        confirmFn: (msg) => window.confirm(msg),
      });
      if (!plan.ok || !plan.patchData) {
        if (!plan.cancelled && plan.error) toast.error(plan.error, { duration: 6000 });
        if (!anyTransferred) return false;
        break;
      }
      const ok = await capNhatCongDoan(lcTarget.id, pc.id, plan.patchData);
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

  async function handleNhanHang(lc: any, pc: any) {
    await capNhatCongDoan(lc.id, pc.id, { trangThaiCD: "dang_lam" });
    toast.success(`👕 Nhận hàng may: ${lc.id} – ${pc.tenCongDoan}`);
  }

  async function handleHoanThanh(lc: any, pc: any, bangChungURLs?: string[], chuKyUrl?: string) {
    const liveLc = dsLenhCat.find((item) => item.id === lc.id) || lc;
    const livePc = liveLc.phanCong?.find((p: any) => p.id === pc.id) || pc;
    const plan = prepareStageTransfer({
      lc: liveLc,
      pc: livePc,
      nextStatus: "cho_qc",
      forceRecordMissingAsDefect: false,
      userName: user?.name,
      confirmFn: (msg) => window.confirm(msg),
    });
    if (!plan.ok || !plan.patchData) {
      if (!plan.cancelled && plan.error) toast.error(plan.error, { duration: 6000 });
      return;
    }
    const ok = await capNhatCongDoan(liveLc.id, livePc.id, {
      ...plan.patchData,
      ...(bangChungURLs !== undefined ? { bangChungURLs } : {}),
      ...(chuKyUrl !== undefined ? { chuKy: chuKyUrl } : {}),
    });
    if (!ok) return;
    toast.success(
      `✅ Đã giao QC: ${livePc.tenCongDoan} – ${plan.summary.slDat.toLocaleString("vi-VN")} SP đạt` +
        (plan.summary.slLoi > 0 ? `, ${plan.summary.slLoi.toLocaleString("vi-VN")} SP lỗi` : "")
    );
    setUploadModal(null);
  }

  // Tổ May sửa xong hàng QC trả về → trả lại QC lần 2
  function handleSuaXong(lc: any, pc: any) {
    const slLoi = pc.soLuongLoi || 0;
    if (slLoi <= 0) {
      toast.error("Không có sản phẩm lỗi nào cần sửa");
      return;
    }
    const today = new Date().toISOString().slice(0, 10);
    const slSuaXongMoi = (pc.soLuongSuaXong || 0) + slLoi;

    capNhatCongDoan(lc.id, pc.id, {
      trangThaiCD: "cho_qc",
      soLuongSuaXong: slSuaXongMoi,
      soLuongLoi: 0,
      lichSuNhapSL: [{ ngay: today, nguoiNhap: user?.name, soLuong: slLoi, loai: "sua_loi" as const, ghiChu: `Sửa xong ${slLoi} SP → Trả lại QC` }],
    } as any);
    toast.success(`🔧 Sửa xong: ${pc.tenCongDoan} – ${slLoi} SP → Chuyển QC kiểm lại`);
  }

  return (
    <div className="space-y-5 animate-fade-in">
      {/* Transparent Glassmorphism Header Card */}
      <div className="bg-white/30 backdrop-blur-md border border-white/50 shadow-sm rounded-3xl p-5 mb-5 space-y-4">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div>
            <h1 className="text-2xl md:text-3xl font-black flex items-center gap-2 text-slate-800 drop-shadow-sm">
              <Shirt className="w-7 h-7 text-violet-600" /> Tổ May – Công việc
            </h1>
            <p className="text-sm font-bold text-slate-600 mt-1">
              {pendingMayCount} lệnh đang chờ / đang may
              {mayChoQCCount > 0 ? ` · ${mayChoQCCount} chờ QC` : ""}
              {mayKpi.hoanThanh > 0 ? ` (${mayKpi.hoanThanh} đã hoàn thành)` : ""}
            </p>
          </div>
          <StageQrScanButton scope="may" label="Quét QR Tổ May" />
        </div>

        {/* KPI */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {[
            { label: "Đang may", value: mayKpi.dangLam, color: "text-amber-600", sub: mayChoQCCount > 0 ? `${mayChoQCCount} chờ QC` : undefined },
            { label: "Chờ nhận", value: mayKpi.choNhan, color: "text-slate-700" },
            { label: "Hoàn thành", value: mayKpi.hoanThanh, color: "text-emerald-700" },
            { label: "Có lỗi", value: mayKpi.coLoi, color: "text-rose-700" },
          ].map(k => (
            <div key={k.label} className="bg-white/80 backdrop-blur-sm rounded-2xl border border-white p-4 shadow-sm transition hover:scale-[1.02]">
              <div className="text-xs font-bold text-slate-500 uppercase tracking-wide">{k.label}</div>
              <div className={`text-2xl font-black mt-1 ${k.color}`}>{k.value}</div>
              {k.sub && <div className="text-[11px] font-bold text-indigo-600 mt-0.5">{k.sub}</div>}
            </div>
          ))}
        </div>
      </div>

            <StageWorkList
        data={lcCoMay}
        stage="may"
        stageKeyword="may"
        getStagePC={(lc) => {
          const list = getMayPC(lc);
          return (
            list.find((p: any) => sanSangChoCongDoan(lc, p) && p.trangThaiCD === "dang_lam") ||
            list.find((p: any) => sanSangChoCongDoan(lc, p) && (!p.trangThaiCD || p.trangThaiCD === "cho_giao")) ||
            list.find((p: any) => sanSangChoCongDoan(lc, p)) ||
            list[0]
          );
        }}
        getTransferCheckPCs={(lc) => getMayPC(lc)}
        onColorClick={(lc, mau, mauIdx) => setSelectedMau({ lc, mau, mauIdx })}
        onActionClick={can(user?.role, "lenh-cat", "view") ? (lc) => setViewDetailId(lc.id) : undefined}
        onReceiveStageClick={(lc) => {
          const pending = getMayPC(lc).filter(
            (p: any) => sanSangChoCongDoan(lc, p) && (!p.trangThaiCD || p.trangThaiCD === "cho_giao" || p.trangThaiCD === "chua_bat_dau")
          );
          if (pending.length === 0) {
            toast.info("Các khâu May hiện tại chưa mở khóa từ khâu trước.");
            return;
          }
          pending.forEach((p: any) => { void handleNhanHang(lc, p); });
        }}
        onTransferStageClick={(lc) => { void handleChuyenKhau(lc); }}
        emptyMessage="Chưa có việc may nào được giao"
        extraTabs={
          isOutsourcePartnerUser(user)
            ? []
            : [
                {
                  key: "san_luong_gia_cong",
                  label: "Sản lượng gia công",
                  icon: <BarChart3 className="w-4 h-4" />,
                  content: <SanLuongGiaCongTab dsLenhCat={dsLenhCat} scope="MAY_ONLY" defaultGroup="MAY" />,
                },
              ]
        }
        renderCard={(lc) => {

            const catTT = getCatTT(lc);
            const mayPCs = getMayPC(lc);
            const catDone = catTT === "hoan_thanh";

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
                    <BoWaitingReminderButton lc={lc} stage="may" />
                  </div>
                }
                bangChungSlot={
                  (() => {
                    const completedPCs = mayPCs.filter((pc: any) => pc.bangChungURLs?.length > 0 || pc.chuKy);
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
                {/* Các công đoạn May */}
                <div className="space-y-3">
                  <div className="flex items-center gap-2 mb-4">
                    <span className="w-1.5 h-4 bg-teal-500 rounded-full"></span>
                    <span className="text-[11px] font-black text-slate-700 uppercase tracking-widest">Tiến độ chi tiết</span>
                  </div>
                  {mayPCs.map((pc: any) => {
                    const tt = resolveEffectiveStageStatus(lc, pc);
                    const style = TRANG_THAI_CD_STYLE[tt] || TRANG_THAI_CD_STYLE["cho_giao"];
                    const bgStyle = tt === "dang_lam" ? "bg-gradient-to-br from-[#fffef5] to-[#fffcd4] border-amber-200/60 shadow-sm" : style.bg;
                    const stageReady = sanSangChoCongDoan(lc, pc);
                    const blockingNames = !stageReady
                      ? congDoanTienQuyet(lc, pc)
                          .filter((req: any) => req?.trangThaiCD !== "hoan_thanh")
                          .map((req: any) => req.tenCongDoan || req.id)
                      : [];

                    const isQuanBranch = pc.id?.toLowerCase().includes("quan") || pc.tenCongDoan?.toLowerCase().includes("quần");
                    const isAoBranch = pc.id?.toLowerCase().includes("ao") || pc.tenCongDoan?.toLowerCase().includes("áo");
                    const branchCardTone = isQuanBranch
                      ? "border-amber-200 bg-amber-50/35"
                      : isAoBranch
                      ? "border-sky-200 bg-sky-50/35"
                      : "";

                    return (
                      <div key={pc.id} className={`rounded-2xl border p-5 ${branchCardTone || `${bgStyle} border-current/20`} transition-all duration-300 hover:shadow-md`}>
                        <div className="flex items-start justify-between mb-3">
                          <div>
                            <div className="font-black text-slate-800 flex items-center gap-2 flex-wrap">
                              {(isQuanBranch || isAoBranch) && (
                                <BoComponentPill component={isQuanBranch ? "quan" : "ao"} />
                              )}
                              <span>{pc.tenCongDoan}</span>
                            </div>
                            <div className="text-xs text-slate-500 mt-0.5">{pc.nguoiTen || "Chưa giao"} · {(pc.soLuong || lc.tongSL)?.toLocaleString()} SP</div>
                          </div>
                          <span className={`text-xs px-2.5 py-1 rounded-full font-bold ${style.text} bg-white/70 border`}>
                            {TRANG_THAI_CD_LABELS[tt]}
                          </span>
                        </div>

                        {/* Buttons */}
                        <div className="flex flex-col sm:flex-row gap-2">
                          {tt === "cho_giao" && (
                            <button onClick={() => handleNhanHang(lc, pc)}
                                    disabled={!stageReady}
                                    className="flex-1 py-2.5 rounded-xl bg-teal-500 text-white font-bold text-sm hover:bg-teal-600 transition-colors flex items-center justify-center gap-1.5 shadow-sm shadow-teal-200 disabled:opacity-50 disabled:cursor-not-allowed">
                              {stageReady
                                ? "Nhận máy & Bắt đầu làm"
                                : `Chờ ${blockingNames.length > 0 ? blockingNames.join(" / ") : "khâu trước"} xong`}
                            </button>
                          )}
                          
                          {tt === "dang_lam" && (() => {
                            const isEditing = editingPC === pc.id;
                            const hasEvidence = pc.bangChungURLs?.length > 0 || pc.chuKy;
                            const isReSubmitting = isEditing || hasEvidence;
                            return (
                              <div className="flex-1 flex flex-col gap-2">
                                {isEditing && (
                                  <div className="flex items-center justify-center gap-2 py-2 px-3 bg-amber-50/80 border border-amber-200/60 rounded-lg text-amber-700 text-[12px] font-medium shadow-sm transition-all duration-300">
                                    <span className="relative flex h-2 w-2 shrink-0">
                                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75"></span>
                                      <span className="relative inline-flex rounded-full h-2 w-2 bg-amber-500"></span>
                                    </span>
                                    <span>Chế độ sửa số lượng: Vui lòng sửa ở <strong>form phía trên</strong>.</span>
                                  </div>
                                )}
                                <button onClick={() => {
                                  if (isEditing) setEditingPC(null);
                                  
                                  if (isReSubmitting) {
                                    // Đã có bằng chứng/chữ ký hoặc đang trong chế độ sửa -> Báo hoàn thành luôn không cần hỏi lại chữ ký
                                    handleHoanThanh(lc, pc, pc.bangChungURLs, pc.chuKy);
                                  } else {
                                    // Lần đầu hoàn thành -> Bật modal yêu cầu bằng chứng
                                    setUploadModal({ lc, pc });
                                  }
                                }}
                                  className={`flex-1 py-2.5 rounded-xl text-white font-bold text-sm transition-colors flex items-center justify-center gap-1.5 shadow-sm ${isEditing ? "bg-amber-500 hover:bg-amber-600 shadow-amber-200" : "bg-emerald-500 hover:bg-emerald-600 shadow-emerald-200"}`}>
                                  <CheckCircle2 className="w-5 h-5 relative z-10" /> 
                                  <span className="relative z-10 tracking-wide uppercase text-sm">{isEditing ? "Lưu SL đã sửa & Báo QC" : "Báo hoàn thành"}</span>
                                </button>
                              </div>
                            );
                          })()}
                          {(tt === "cho_qc" || tt === "hoan_thanh") && (() => {
                            const nextStageNotStarted = isNextStageNotStarted(lc, pc);
                            const isWaitingQC = tt === "cho_qc";
                            const missingIndices = tt === "hoan_thanh" ? getSupplementableMissingColorIndices(lc, pc) : [];

                            return (
                              <div className="flex flex-col gap-1.5 w-full">
                                <div className={`flex-1 py-2 px-3 rounded-xl border text-sm flex flex-wrap items-center justify-between gap-2 shadow-sm ${isWaitingQC ? "bg-indigo-50 border-indigo-200" : "bg-emerald-50 border-emerald-200"}`}>
                                  <div className={`flex items-center gap-2 font-bold ${isWaitingQC ? "text-indigo-700" : "text-emerald-700"}`}>
                                    {isWaitingQC ? <Clock className="w-4 h-4" /> : <CheckCircle2 className="w-4 h-4" />}
                                    {isWaitingQC ? "Chờ QC" : "Xong"} {pc.soLuongHoanThanh ?? pc.soLuong ?? lc.tongSL} SP
                                    {pc.soLuongLoi > 0 && <span className="text-rose-500 text-xs ml-2">({pc.soLuongLoi} lỗi)</span>}
                                  </div>
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    {missingIndices.length > 0 && lc.dsMau?.[missingIndices[0]] && (
                                      <button
                                        onClick={() => {
                                          const idx = missingIndices[0]!;
                                          const targetMau = lc.dsMau?.[idx];
                                          if (targetMau) setSelectedMau({ lc, mau: targetMau, mauIdx: idx });
                                        }}
                                        className="px-3 py-1.5 bg-amber-500 border border-amber-600 text-white font-bold rounded-lg shadow-sm hover:bg-amber-600 active:scale-95 transition-all text-[11px] whitespace-nowrap flex items-center gap-1"
                                      >
                                        ✏️ Bổ sung màu thiếu ({missingIndices.length})
                                      </button>
                                    )}
                                    {nextStageNotStarted && (
                                      <button 
                                        onClick={() => {
                                          setEditingPC(pc.id);
                                          capNhatCongDoan(lc.id, pc.id, { trangThaiCD: "dang_lam" });
                                          toast.info("Đã mở lại khâu May. Bạn có thể sửa số lượng rồi bấm Hoàn thành lại.");
                                        }}
                                        className="px-3 py-1.5 bg-white border border-emerald-200 text-emerald-600 font-bold rounded-lg shadow-sm hover:bg-emerald-100 active:scale-95 transition-all text-[11px] whitespace-nowrap flex items-center gap-1"
                                      >
                                        ✏️ Sửa SL
                                      </button>
                                    )}
                                  </div>
                                </div>
                                {!isWaitingQC && !nextStageNotStarted && (
                                  <div className="flex items-center justify-center gap-1.5 text-xs font-black text-indigo-600 bg-indigo-50 border border-indigo-200 py-1.5 rounded-lg shadow-sm animate-pulse">
                                    🚀 Đã chuyển sang khâu kế tiếp
                                  </div>
                                )}
                              </div>
                            );
                          })()}
                          {tt === "co_loi" && (
                            <div className="space-y-2 w-full">
                              <div className="px-3 py-2 bg-rose-50 border border-rose-200 rounded-lg">
                                <div className="text-xs font-bold text-rose-700 flex items-center gap-1.5 mb-1">
                                  <AlertTriangle className="w-3.5 h-3.5" /> QC trả lỗi: {pc.soLuongLoi || 0} SP cần sửa
                                </div>
                                {pc.lyDoLoi && <div className="text-[10px] text-rose-600">{pc.lyDoLoi}</div>}
                              </div>
                              <div className="flex flex-col sm:flex-row gap-2">
                                <button onClick={() => handleNhanHang(lc, pc)}
                                  className="flex-1 py-2.5 rounded-xl bg-amber-500 text-white font-bold text-sm hover:bg-amber-600 transition-colors flex items-center justify-center gap-1.5 shadow-sm shadow-amber-200">
                                  🔧 Bắt đầu sửa lỗi
                                </button>
                                <button onClick={() => handleSuaXong(lc, pc)}
                                  className="flex-1 py-2.5 rounded-xl bg-emerald-500 text-white font-bold text-sm hover:bg-emerald-600 transition-colors flex items-center justify-center gap-1.5 shadow-sm shadow-emerald-200">
                                  ✅ Sửa xong → Trả QC
                                </button>
                              </div>
                            </div>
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
          currentPCs={getMayPC(selectedMau.lc).filter((pc: any) =>
            sanSangChoCongDoan(selectedMau.lc, pc) &&
            (!pc.trangThaiCD ||
              pc.trangThaiCD === "cho_giao" ||
              pc.trangThaiCD === "dang_lam" ||
              shouldIncludeCompletedPCForColorModal(selectedMau.lc, pc))
          )}
          onSave={(pcId, data) => { void handleSaveColorBatch([{ pcId, mauIdx: selectedMau.mauIdx, data }]); }}
          onSaveBatch={handleSaveColorBatch}
          historyStage="may"
          onNextColor={(nextMau, nextIdx) => setSelectedMau(prev => prev ? {
            lc: prev.lc,
            mau: (typeof nextIdx === "number" ? prev.lc.dsMau?.[nextIdx] : undefined) || nextMau,
            mauIdx: nextIdx,
          } : null)}
          onCompleteStage={(updatedLc, forceDefect) => handleChuyenKhau(updatedLc, Boolean(forceDefect))}
        />
      )}

      {/* Modal Upload Bằng chứng */}
      <UploadBangChungModal 
        open={!!uploadModal}
        onClose={() => setUploadModal(null)}
        onConfirm={(urls, chuKyUrl) => {
          if (uploadModal) handleHoanThanh(uploadModal.lc, uploadModal.pc, urls, chuKyUrl);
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
