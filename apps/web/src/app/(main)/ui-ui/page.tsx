"use client";

import { LOCAL_ACCOUNT_MODE } from "@/lib/local-account-mode";
import { localActiveAccount } from "@/lib/local-account-store";
import { canAccessStage } from "@/lib/account-access";
import { can } from "@/lib/permissions";


// ============ UI ỦI (/ui-ui) ============
// Nhận hàng từ Khuy nút (hoặc QC đạt), Ủi phẳng, giao Đóng gói

import { useStageColorInput } from "@/lib/use-stage-color-input";
import { useState } from "react";
import { CheckCircle2, Wind, Package } from "lucide-react";
import { toast } from "sonner";
import { useLenhCat, TRANG_THAI_CD_LABELS, TRANG_THAI_CD_STYLE, type TrangThaiCongDoan, type LenhCat } from "@/lib/data/lenh-cat-store";
import { kiemTraTruocHoanThanh, sanSangChoCongDoan } from "@/lib/data/cong-doan-helper";
import { expandBoUiStages, normalizeBoUiPhanCong } from "@/lib/bo-delivery-status";
import { isUiStage } from "@/lib/production-stage-order";
import { isOrderStageEligible, resolveEffectiveStageStatus, summarizeStageKpiCounts } from "@/lib/lenh-cat-complete";
import {
  getSupplementableMissingColorIndices,
  isNextStageNotStarted,
  prepareStageTransfer,
  shouldIncludeCompletedPCForColorModal,
} from "@/lib/stage-transition";
import { LenhCatCardV2, ChiTietMauHistoryModal, StageWorkList } from "@/components/ui";
import { LenhCatModal } from "@/components/LenhCatModal";
import ImageLightbox from "@/components/ui/ImageLightbox";
import { UploadBangChungModal } from "@/components/modals/UploadBangChungModal";
import { useSession } from "@/components/session-provider";
import { isStageAssignedToUser, shouldFilterByAssignedUser } from "@/lib/stage-user-filter";
import React from "react";

export default function UiUiPage() {
  const { selectedMau, setSelectedMau, handleSaveColorBatch } = useStageColorInput();
  const [uploadModal, setUploadModal] = useState<{ lc: any; pc: any } | null>(null);
  const [zoomImage, setZoomImage] = useState<string | null>(null);
  const [editingPC, setEditingPC] = useState<string | null>(null);
  const [viewDetailId, setViewDetailId] = useState<string | null>(null);
  const { dsLenhCat, capNhatCongDoan, suaLenhCat } = useLenhCat();

  const { user } = useSession();

  function getHTPC(lc: any) {
    const rawList = lc.phanCong?.filter((pc: any) => isUiStage(pc)) || [];
    const expandedUi = expandBoUiStages(lc);
    const uiList =
      expandedUi && (!expandedUi.usedVirtualSplit || !rawList.every((p: any) => p.trangThaiCD === "hoan_thanh"))
        ? [expandedUi.uiAo, expandedUi.uiQuan]
        : rawList;

    return uiList.filter((pc: any) => {
      // Nếu là công nhân thì chỉ thấy việc của mình
      // Quản lý/tổ trưởng thấy tất cả
      if (LOCAL_ACCOUNT_MODE) return canAccessStage(localActiveAccount(), pc, "view", can);
      if (shouldFilterByAssignedUser(user)) {
        return isStageAssignedToUser(pc, user);
      }
      return true;
    });
  }

  // LC chờ Ủi: khâu liền trước (Khuy nút -> QC -> May) đã hoàn thành, hoặc toàn lệnh đã HoanThanh
  const lcHT = dsLenhCat.filter(lc => isOrderStageEligible(lc, getHTPC(lc)));
  const htKpi = summarizeStageKpiCounts(lcHT, getHTPC);



  async function handleNhanHang(lc: any, pc: any) {
    const normalizedLc = normalizeBoUiPhanCong(lc);
    if (normalizedLc !== lc) {
      const nextPhanCong = (normalizedLc.phanCong || []).map((p: any) =>
        p.id === pc.id ? { ...p, trangThaiCD: "dang_lam" as const } : p
      );
      await suaLenhCat(lc.id, { phanCong: nextPhanCong }, user as any);
    } else {
      await capNhatCongDoan(lc.id, pc.id, { trangThaiCD: "dang_lam" });
    }
    toast.success(`💨 Nhận hàng ủi: ${lc.id} – ${pc.tenCongDoan}`);
  }

  async function handleReceiveStage(lc: any) {
    const pendingPCs = getHTPC(lc).filter((p: any) => !p.trangThaiCD || p.trangThaiCD === "cho_giao");
    if (pendingPCs.length === 0) return;
    const normalizedLc = normalizeBoUiPhanCong(lc);
    const pendingIds = new Set(pendingPCs.map((p: any) => p.id));
    const nextPhanCong = (normalizedLc.phanCong || []).map((p: any) =>
      pendingIds.has(p.id) ? { ...p, trangThaiCD: "dang_lam" as const } : p
    );
    await suaLenhCat(lc.id, { phanCong: nextPhanCong }, user as any);
    toast.success(`💨 Đã nhận việc Ủi: ${lc.id} (${pendingPCs.map((p: any) => p.tenCongDoan).join(" & ")})`);
  }

  async function handleXong(lc: any, pc: any, bangChungURLs?: string[], chuKyUrl?: string) {
    const normalizedLc = normalizeBoUiPhanCong(lc);
    const targetPc = (normalizedLc.phanCong || []).find((p: any) => p.id === pc.id) || pc;
    // Bắt buộc khai báo đạt/lỗi theo màu + chặn số vượt khâu trước.
    const kiemTra = kiemTraTruocHoanThanh(normalizedLc, targetPc);
    if (!kiemTra.ok) {
      toast.error(kiemTra.loi!, { duration: 6000 });
      return;
    }
    const { slDat, slLoi } = kiemTra;

    const thanhTienDat = slDat * (targetPc.donGia || 0);
    const nextPhanCong = (normalizedLc.phanCong || []).map((p: any) =>
      p.id === targetPc.id
        ? {
            ...p,
            trangThaiCD: "hoan_thanh" as const,
            soLuongHoanThanh: slDat,
            soLuongLoi: slLoi,
            bangChungURLs,
            chuKy: chuKyUrl,
            thanhTien: thanhTienDat,
            conLai: thanhTienDat - (p.daThanhToan || 0),
          }
        : p
    );

    try {
      await suaLenhCat(lc.id, { phanCong: nextPhanCong }, user as any);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Không thể cập nhật khâu Ủi");
      return;
    }

    // Nếu tất cả công đoạn Ủi đã xong → báo chờ Đóng gói
    const allPCs = getHTPC({ ...normalizedLc, phanCong: nextPhanCong });
    const allDone = allPCs.every((p: any) => p.trangThaiCD === "hoan_thanh");
    if (allDone) {
      toast.success(`🎉 ${lc.id} hoàn thành toàn bộ khâu Ủi – Đang chờ Đóng Gói!`);
    } else {
      toast.success(`✅ Xong ${targetPc.tenCongDoan}: ${slDat} Đạt (Lỗi: ${slLoi})`);
    }
    setUploadModal(null);
  }

  async function handleChuyenKhau(lcTarget: LenhCat, forceRecordDefect = false): Promise<boolean> {
    const normalizedLc = normalizeBoUiPhanCong(lcTarget);
    const activePCs = getHTPC(normalizedLc).filter((p: any) => !p.trangThaiCD || p.trangThaiCD === "dang_lam" || p.trangThaiCD === "cho_giao");
    if (activePCs.length === 0) return false;
    const readyPCs = activePCs.filter((p: any) => sanSangChoCongDoan(normalizedLc, p));
    if (readyPCs.length === 0) {
      toast.error("Khâu liền trước chưa hoàn thành xong nên chưa thể chuyển khâu Tổ Ủi.");
      return false;
    }

    const fullyEnteredPCs = readyPCs.filter((pc: any) => {
      const plan = prepareStageTransfer({ lc: normalizedLc, pc, nextStatus: "hoan_thanh", forceRecordMissingAsDefect: false });
      return plan.summary.ok && plan.summary.daNhapDuMau;
    });

    const targetsToTransfer =
      !forceRecordDefect && fullyEnteredPCs.length > 0 && fullyEnteredPCs.length < readyPCs.length
        ? fullyEnteredPCs
        : readyPCs;

    let workingPhanCong = [...(normalizedLc.phanCong || [])];
    const messages: string[] = [];

    for (const pc of targetsToTransfer) {
      const plan = prepareStageTransfer({
        lc: { ...normalizedLc, phanCong: workingPhanCong },
        pc,
        nextStatus: "hoan_thanh",
        forceRecordMissingAsDefect: forceRecordDefect,
        userName: user?.name,
        confirmFn: (msg) => window.confirm(msg),
      });
      if (!plan.ok || !plan.patchData) {
        if (!plan.cancelled && plan.error) toast.error(plan.error, { duration: 6000 });
        return false;
      }
      workingPhanCong = workingPhanCong.map((p: any) =>
        p.id === pc.id ? { ...p, ...plan.patchData } : p
      );
      messages.push(
        `✅ ${pc.tenCongDoan} xong ${plan.summary.slDat.toLocaleString("vi-VN")} SP` +
          (plan.summary.slLoi > 0 ? ` (Lỗi: ${plan.summary.slLoi.toLocaleString("vi-VN")} SP)` : "") +
          ` → Đã chuyển sang ${plan.nextInfo.label}!`
      );
    }

    try {
      await suaLenhCat(normalizedLc.id, { phanCong: workingPhanCong }, user as any);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Không thể chuyển khâu Tổ Ủi");
      return false;
    }
    messages.forEach((m) => toast.success(m));
    return true;
  }

  return (
    <div className="space-y-5 animate-fade-in">
      {/* Transparent Glassmorphism Header Card */}
      <div className="bg-white/30 backdrop-blur-md border border-white/50 shadow-sm rounded-3xl p-5 mb-5 space-y-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-black flex items-center gap-2 text-slate-800 drop-shadow-sm">
            <Wind className="w-7 h-7 text-sky-600" /> Tổ Ủi – Việc của tôi
          </h1>
          <p className="text-sm font-bold text-slate-600 mt-1">{lcHT.length} lô đang cần Ủi phẳng</p>
        </div>

        {/* KPI */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {[
            { label: "Đang làm", value: htKpi.dangLam, color: "text-amber-700" },
            { label: "Chờ nhận", value: htKpi.choNhan, color: "text-slate-800" },
            { label: "Hoàn thành", value: htKpi.hoanThanh, color: "text-emerald-700" },
            { label: "Có lỗi", value: htKpi.coLoi, color: "text-rose-700" },
          ].map(k => (
            <div key={k.label} className="bg-white/80 backdrop-blur-sm rounded-2xl border border-white p-4 shadow-sm transition hover:scale-[1.02]">
              <div className="text-xs font-bold text-slate-500 uppercase tracking-wide">{k.label}</div>
              <div className={`text-2xl font-black mt-1 ${k.color}`}>{k.value}</div>
            </div>
          ))}
        </div>
      </div>

            <StageWorkList
        data={lcHT}
        stage="ui"
        stageKeyword="ui"
        getStagePC={(lc) => getHTPC(lc)?.[0]}
        getTransferCheckPCs={(lc) => getHTPC(lc)}
        onColorClick={(lc, mau, mauIdx) => setSelectedMau({ lc, mau, mauIdx })}
        onActionClick={(lc) => setViewDetailId(lc.id)}
        onReceiveStageClick={(lc) => { void handleReceiveStage(lc); }}
        onTransferStageClick={(lc) => { void handleChuyenKhau(lc); }}
        emptyMessage="Không có việc Ủi nào"
        renderCard={(lc) => {

            const htPCs = getHTPC(lc);
            const isLCDone = lc.trangThai === "HoanThanh";

            return (
              <LenhCatCardV2
                key={lc.id}
                lc={lc}
                onColorClick={(mau, mauIdx) => setSelectedMau({ lc, mau, mauIdx })}
                onXemChiTiet={() => setViewDetailId(lc.id)}
                renderStatus={
                  isLCDone ? (
                    <span className="text-xs bg-emerald-500 text-white font-bold px-3 py-1 rounded-full flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3" /> HOÀN THÀNH
                    </span>
                  ) : null
                }
                bangChungSlot={
                  (() => {
                    const completedPCs = htPCs.filter((pc: any) => pc.bangChungURLs?.length > 0 || pc.chuKy);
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
                  {htPCs.map((pc: any) => {
                    const tt = resolveEffectiveStageStatus(lc, pc);
                    const style = TRANG_THAI_CD_STYLE[tt] || TRANG_THAI_CD_STYLE["cho_giao"];

                    return (
                      <div key={pc.id} className={`rounded-xl border p-4 ${style.bg} border-current/20`}>
                        <div className="flex items-center justify-between mb-3">
                          <div>
                            <div className="font-black text-slate-800">{pc.tenCongDoan}</div>
                            <div className="text-xs text-slate-500">{pc.nguoiTen || "Chưa giao"}</div>
                          </div>
                          <span className={`text-xs px-2.5 py-1 rounded-full font-bold bg-white/70 border ${style.text}`}>
                            {TRANG_THAI_CD_LABELS[tt]}
                          </span>
                        </div>

                        <div className="flex flex-col sm:flex-row gap-2">
                          {tt === "cho_giao" && (
                            <button onClick={() => handleNhanHang(lc, pc)}
                              className="flex-1 py-2.5 rounded-xl bg-sky-500 text-white font-bold text-sm hover:bg-sky-600 transition-colors flex items-center justify-center gap-1.5 shadow-sm shadow-sky-200">
                              <Package className="w-4 h-4" /> Nhận hàng
                            </button>
                          )}
                          {tt === "dang_lam" && (() => {
                            const isEditing = editingPC === pc.id || pc.bangChungURLs?.length > 0 || pc.chuKy;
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
                                <button 
                                  onClick={() => {
                                    if (isEditing) {
                                      setEditingPC(null);
                                      handleXong(lc, pc, pc.bangChungURLs, pc.chuKy);
                                    } else {
                                      setUploadModal({ lc, pc });
                                    }
                                  }}
                                  className={`flex-1 py-2.5 rounded-xl text-white font-bold text-sm transition-colors flex items-center justify-center gap-1.5 shadow-sm ${isEditing ? "bg-rose-500 hover:bg-rose-600 shadow-rose-200" : "bg-emerald-500 hover:bg-emerald-600 shadow-emerald-200"}`}
                                >
                                  <CheckCircle2 className="w-4 h-4" /> 
                                  {isEditing ? "Lưu SL đã sửa & Đóng lại" : "Hoàn thành & Chuyển Đóng Gói"}
                                </button>
                              </div>
                            );
                          })()}
                          {tt === "hoan_thanh" && (() => {
                            const nextStageNotStarted = isNextStageNotStarted(lc, pc);

                            return (
                              <div className="flex-1 py-2 px-3 rounded-xl bg-emerald-50 border border-emerald-200 text-sm flex items-center justify-between gap-2">
                                <div className="flex flex-col justify-center gap-1">
                                  <div className="flex items-center gap-2 font-bold text-emerald-700">
                                    <CheckCircle2 className="w-4 h-4" /> Xong: {pc.soLuongHoanThanh ?? (pc.soLuong || lc.tongSL)} Đạt
                                  </div>
                                  {(pc.soLuongLoi > 0) && (
                                    <div className="text-xs text-rose-600 font-semibold pl-6">
                                      ⚠️ Lỗi: {pc.soLuongLoi} SP
                                    </div>
                                  )}
                                </div>
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  {(() => {
                                    const missingIndices = getSupplementableMissingColorIndices(lc, pc);
                                    return missingIndices.length > 0 && lc.dsMau?.[missingIndices[0]] ? (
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
                                    ) : null;
                                  })()}
                                  {nextStageNotStarted && (
                                    <button 
                                      onClick={() => {
                                        setEditingPC(pc.id);
                                        capNhatCongDoan(lc.id, pc.id, { trangThaiCD: "dang_lam" });
                                        toast.info("Đã mở lại khâu Ủi. Vui lòng bấm vào từng màu ở trên để sửa số lượng, sau đó bấm Hoàn thành lại.");
                                      }}
                                      className="px-3 py-1.5 bg-white border border-emerald-200 text-emerald-600 font-bold rounded-lg shadow-sm hover:bg-emerald-100 active:scale-95 transition-all text-[11px] whitespace-nowrap flex items-center gap-1"
                                    >
                                      ✏️ Sửa SL
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })()}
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
          currentPCs={getHTPC(selectedMau.lc).filter((pc: any) =>
            !pc.trangThaiCD ||
            pc.trangThaiCD === "cho_giao" ||
            pc.trangThaiCD === "dang_lam" ||
            shouldIncludeCompletedPCForColorModal(selectedMau.lc, pc)
          )}
          onSave={(pcId, data) => { void handleSaveColorBatch([{ pcId, mauIdx: selectedMau.mauIdx, data }]); }}
          onSaveBatch={handleSaveColorBatch}
          historyStage="ui"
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
          if (uploadModal) handleXong(uploadModal.lc, uploadModal.pc, urls, chuKyUrl);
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
