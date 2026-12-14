"use client";

import React, { useState, useEffect } from "react";
import { Lock, X, CheckCircle2, AlertTriangle, Save, Clock, ArrowRight } from "lucide-react";
import { toast } from "sonner";
import type { LenhCat, MauVai, CongDoanItem } from "@/lib/data/lenh-cat-store";
import { TRANG_THAI_CD_LABELS } from "@/lib/data/lenh-cat-store";
import { isInTheuStage, productionStageRank, previousProductionStages } from "@/lib/production-stage-order";
import { buildInTheuInitialInputsFromCut, findColorEntryByIdxOrName } from "@/lib/in-theu-logic";
import {
  buildDownstreamInitialInputsFromPrereq,
  getStageColorEditState,
  getStageMissingSupplementInfo,
  getStageTransferBlocker,
} from "@/lib/stage-transition";
import { congDoanKeTiep, laHangBo, tongHopChuyenKhauTheoMau } from "@/lib/data/cong-doan-helper";
import { resolveInTheuScopeSummary, summarizeBoMayBranches, summarizeBoQcBranches, summarizeBoUiBranches } from "@/lib/bo-delivery-status";
import { applyStageColorEntries, filterMeaningfulStageColorEntries, type StageColorEntry } from "@/lib/stage-color-input";
import { computeStageColorEntryProgress, getStageCardSavedState } from "@/lib/stage-color-progress";
import { BoComponentPill } from "./BoComponentCards";
import type { ChiTietMauInput } from "./KhaiBaoSoLuongTheoMau";

interface Props {
  isOpen: boolean;
  onClose: () => void;
  lc: LenhCat;
  mau: MauVai | null;
  mauIndex?: number;
  currentPCs: CongDoanItem[]; // The PCs that the user is currently working on (can edit)
  onSave: (pcId: string, data: ChiTietMauInput) => void;
  onSaveBatch?: (
    entries: { pcId: string; mauIdx?: number; data: ChiTietMauInput }[],
    options?: { background?: boolean }
  ) => Promise<boolean>;
  historyStage?: string;
  onNextColor?: (nextMau: MauVai, nextIndex?: number) => void;
  transferTargetStagePC?: CongDoanItem;
  onCompleteStage?: (updatedLc: LenhCat, forceRecordDefect?: boolean) => Promise<boolean | void> | boolean | void;
}

function sortPCsByStage(phanCong: CongDoanItem[] | undefined) {
  return [...(phanCong || [])].sort((a, b) => productionStageRank(a) - productionStageRank(b));
}

function tongSizes(sizes: { size: string; sl: number }[] | undefined) {
  return (sizes || []).reduce((s, x) => s + (x.sl || 0), 0);
}

export function ChiTietMauHistoryModal({ isOpen, onClose, lc, mau, mauIndex, currentPCs, onSave, onSaveBatch, historyStage, onNextColor, transferTargetStagePC, onCompleteStage }: Props) {
  const [saving, setSaving] = useState(false);
  const [editedStageIds, setEditedStageIds] = useState<Set<string>>(() => new Set());
  const hasEditedCurrent = editedStageIds.size > 0;
  const markStageEdited = (pcId: string) => {
    setEditedStageIds(prev => {
      if (prev.has(pcId)) return prev;
      const next = new Set(prev);
      next.add(pcId);
      return next;
    });
  };
  // Chi tiết theo size cho các khâu hiện tại (editable)
  const [sizeInputs, setSizeInputs] = useState<Record<string, { size: string; sl: number }[]>>({});
  // SL Nhận (tổng, editable) cho các khâu hiện tại
  const [nhanInputs, setNhanInputs] = useState<Record<string, number>>({});
  // Cinema mode image zoom
  const [zoomedImg, setZoomedImg] = useState<{ src1: string; src2?: string } | null>(null);
  const isBoOrder = laHangBo(lc);
  const boMaySummary = historyStage === "may" ? summarizeBoMayBranches(lc) : null;
  const boQcSummary = historyStage === "qc" ? summarizeBoQcBranches(lc) : null;
  const boUiSummary = historyStage === "ui" ? summarizeBoUiBranches(lc) : null;
  const inTheuScope = resolveInTheuScopeSummary(lc);
  // Realtime can replace lc/mau/currentPCs while the user is typing. Only a
  // different color or editable stage selection should initialize the draft.
  const currentPCKey = currentPCs.map(pc => pc.id).join("|");
  const resolvedMauIndex = (() => {
    const ds = lc.dsMau || [];
    if (!mau || ds.length === 0) return -1;
    if (typeof mauIndex === "number" && mauIndex >= 0 && mauIndex < ds.length) return mauIndex;
    const byRef = ds.indexOf(mau);
    if (byRef >= 0) return byRef;
    if (mau.maSKU || mau.maVai) {
      const byIdentity = ds.findIndex(m => m.ten === mau.ten && (m.maSKU || "") === (mau.maSKU || "") && (m.maVai || "") === (mau.maVai || ""));
      if (byIdentity >= 0) return byIdentity;
    }
    return ds.findIndex(m => m.ten === mau.ten);
  })();

  useEffect(() => {
    if (isOpen && mau) {
      const sortedPCs = sortPCsByStage(lc.phanCong);
      const newSizeInputs: Record<string, { size: string; sl: number }[]> = {};
      const newNhanInputs: Record<string, number> = {};

      currentPCs.forEach(pc => {
        const existingSizes = mau.tyLeSizeChiTiet?.[pc.id];
        const savedColorEntry = findColorEntryByIdxOrName(pc.chiTietMau, resolvedMauIndex, mau.ten);
        const existingSum = tongSizes(existingSizes);
        const stageRank = productionStageRank(pc);
        if (existingSizes && existingSizes.length > 0 && (existingSum > 0 || savedColorEntry || stageRank === 0)) {
          newSizeInputs[pc.id] = existingSizes.map(s => ({ ...s }));
          newNhanInputs[pc.id] = savedColorEntry?.soLuongNhan ?? existingSum;
          return;
        }

        const myIdx = sortedPCs.findIndex(p => p.id === pc.id);
        const isQuan = stageRank <= 5 && (pc.id.includes("quan") || pc.tenCongDoan?.toLowerCase().includes("quần"));
        let template = (isQuan ? mau.phanBoSizeQuan : mau.phanBoSize);
        if (!template || template.length === 0) template = mau.phanBoSize || [];
        if (template.length === 0 && myIdx > 0) {
          for (let i = myIdx - 1; i >= 0; i--) {
            const pSizes = mau.tyLeSizeChiTiet?.[sortedPCs[i].id];
            if (pSizes && pSizes.length > 0) {
              template = pSizes;
              break;
            }
          }
        }
        if (template.length === 0 && mau.tyLeSizeChiTiet) {
          const someSizes = Object.values(mau.tyLeSizeChiTiet).find(s => s && s.length > 0);
          if (someSizes) template = someSizes;
        }

        // Khâu In/Thêu: Auto-Cascade lấy bằng số lượng cắt (nếu chưa lưu số liệu In/Thêu)
        if (isInTheuStage(pc) && !savedColorEntry) {
          const cascaded = buildInTheuInitialInputsFromCut({
            lc,
            mau,
            mauIdx: resolvedMauIndex,
            pc,
            templateSizes: existingSizes && existingSizes.length > 0 ? existingSizes : template,
          });
          newSizeInputs[pc.id] = cascaded.sizes;
          newNhanInputs[pc.id] = cascaded.slNhan;
          return;
        }

        // Khâu Tổ Cắt: giữ mặc định phân bổ kế hoạch
        if (stageRank === 0) {
          newSizeInputs[pc.id] = template.map(s => ({ size: s.size, sl: s.sl || 0 }));
          newNhanInputs[pc.id] = tongSizes(mau.phanBoSize);
          return;
        }

        // Các khâu sau In/Thêu (Tổ May, Khuy nút, Tổ Ủi, Đóng gói): SL Nhận lấy từ khâu tiền quyết thật
        const prefilled = buildDownstreamInitialInputsFromPrereq({
          lc,
          mau,
          mauIdx: resolvedMauIndex,
          pc,
          templateSizes: existingSizes && existingSizes.length > 0 ? existingSizes : template,
        });
        newSizeInputs[pc.id] = template.map(s => ({ size: s.size, sl: 0 }));
        newNhanInputs[pc.id] = prefilled.slNhan > 0
          ? prefilled.slNhan
          : (Number(savedColorEntry?.soLuongNhan) || 0);
      });

      setSizeInputs(newSizeInputs);
      setNhanInputs(newNhanInputs);
      setEditedStageIds(new Set());
    }
  }, [isOpen, lc.id, mau?.ten, resolvedMauIndex, currentPCKey]);

  if (!isOpen || !mau) return null;

  const historyPCs = previousProductionStages(lc.phanCong || [],
    historyStage ? [{ id: historyStage, tenCongDoan: "" }] : currentPCs, mau, resolvedMauIndex)
    .filter(pc => !currentPCs.some(current => current.id === pc.id));

  const handleSizeChange = (pcId: string, sizeIdx: number, sl: number) => {
    markStageEdited(pcId);
    setSizeInputs(prev => {
      const next = { ...prev, [pcId]: [...(prev[pcId] || [])] };
      if (next[pcId][sizeIdx]) next[pcId][sizeIdx] = { ...next[pcId][sizeIdx], sl };
      return next;
    });
  };

  const currentMauIndex = resolvedMauIndex;
  const isLastMau = currentMauIndex >= 0 && currentMauIndex === (lc.dsMau?.length || 1) - 1;
  const nextMauIndex = (!isLastMau && currentMauIndex >= 0) ? currentMauIndex + 1 : -1;
  const nextMau = nextMauIndex >= 0 ? lc.dsMau?.[nextMauIndex] : null;
  const primaryPC = transferTargetStagePC || currentPCs[0];
  const isQcMode = historyStage === "qc";
  const resolvedProgressStage =
    historyStage ||
    (currentPCs[0] && productionStageRank(currentPCs[0]) === 0
      ? "cat"
      : currentPCs[0] && isInTheuStage(currentPCs[0])
      ? "in-theu"
      : "may");
  const colorProgress = computeStageColorEntryProgress({
    lc,
    stage: resolvedProgressStage,
    checkPCs: currentPCs,
  });
  const currentColorProgress = currentMauIndex >= 0 ? colorProgress.perColor[currentMauIndex] : undefined;
  const missingSupplementInfo = getStageMissingSupplementInfo(lc, currentPCs);
  const supplementIndexSet = new Set(missingSupplementInfo.missingIndices);
  const nextMissingIdx =
    missingSupplementInfo.missingIndices.find((idx) => idx > currentMauIndex) ??
    missingSupplementInfo.missingIndices.find((idx) => idx !== currentMauIndex) ??
    -1;
  const nextMissingMau = nextMissingIdx >= 0 ? lc.dsMau?.[nextMissingIdx] : null;

  const getPcEditState = (pc: CongDoanItem) =>
    isQcMode
      ? {
          editable: true,
          mode: "normal" as const,
          isMissingOnStage: false,
          downstreamEnteredColor: false,
        }
      : getStageColorEditState({ lc, pc, mau, mauIdx: currentMauIndex });

  const editablePCs = currentPCs.filter((pc) => getPcEditState(pc).editable);
  const hasEditablePC = editablePCs.length > 0;
  const isSupplementOnlyMode =
    hasEditablePC && editablePCs.every((pc) => getPcEditState(pc).mode === "supplement_missing");

  const buildDraftEntries = () =>
    editablePCs.map(pc => {
      const sizes = sizeInputs[pc.id] || [];
      const soLuongDat = tongSizes(sizes);
      const soLuongNhan = nhanInputs[pc.id] ?? soLuongDat;
      return {
        pcId: pc.id,
        mauIdx: currentMauIndex >= 0 ? currentMauIndex : undefined,
        data: {
          mau: mau.ten,
          ...(currentMauIndex >= 0 ? { mauIdx: currentMauIndex } : {}),
          soLuongNhan,
          soLuongDat,
          soLuongLoi: Math.max(0, soLuongNhan - soLuongDat),
          sizes,
          ...(isQcMode ? { qcSaved: true } : {}),
        },
      };
    });

  // Chỉ hiện nút Chuyển khâu khi người dùng ĐÃ nhập xong đủ SL cho tất cả các màu của khâu hiện tại
  // (Riêng Hàng Bộ có nhánh song song May Áo/May Quần hoặc In+Thêu hoặc QC về 1 vế trước: cho phép xác nhận từng vế đã nhập đủ màu)
  const draftEntriesPreview = filterMeaningfulStageColorEntries({
    entries: buildDraftEntries(),
    currentPCs: editablePCs,
    editedStageIds,
    mauIdx: currentMauIndex,
    tenMau: mau.ten,
  });
  const draftLcPreview = draftEntriesPreview.length > 0 ? applyStageColorEntries(lc, draftEntriesPreview).lc : lc;
  const isParallelBranchStage = historyStage === "may" || historyStage === "in_theu" || historyStage === "in-theu";
  const pendingQcPCs =
    historyStage === "qc"
      ? currentPCs.filter((pc) => pc.trangThaiCD === "cho_qc" || pc.trangThaiCD === "co_loi")
      : [];
  const checkSourcePCs =
    historyStage === "qc" && pendingQcPCs.length > 0
      ? pendingQcPCs
      : currentPCs.filter((pc) => pc.trangThaiCD !== "hoan_thanh");
  const readyTransferPCs = checkSourcePCs.filter(pc => {
    const entry = draftEntriesPreview.find(e => e.pcId === pc.id);
    const wasSavedBefore = Boolean(pc.chiTietMau?.some((c: any) =>
      typeof c.mauIdx === "number" && currentMauIndex >= 0 ? c.mauIdx === currentMauIndex : c.mau === mau.ten
    ));
    const isDownstream = productionStageRank(pc) > 0;
    const currentColorValid = entry
      ? (entry.data.soLuongDat > 0 || (isDownstream ? (wasSavedBefore || hasEditedCurrent) : wasSavedBefore))
      : false;
    if (!currentColorValid) return false;
    const updatedPc = (draftLcPreview.phanCong || []).find(p => p.id === pc.id) || pc;
    const sum = tongHopChuyenKhauTheoMau(draftLcPreview, updatedPc);
    return sum.ok && sum.daNhapDuMau;
  });
  const isPartialQcMode = Boolean(historyStage === "qc" && boQcSummary && !boQcSummary.bothDelivered);
  const transferPC =
    transferTargetStagePC ||
    ((isParallelBranchStage || isPartialQcMode) && readyTransferPCs.length > 0 ? readyTransferPCs[0] : primaryPC);
  const nextStageInfo = transferPC ? congDoanKeTiep(lc, transferPC) : null;
  const stageAlreadyDone =
    historyStage === "qc"
      ? transferTargetStagePC?.trangThaiCD === "hoan_thanh"
      : transferPC?.trangThaiCD === "hoan_thanh";
  const allColorsComplete =
    !stageAlreadyDone &&
    checkSourcePCs.length > 0 &&
    (isParallelBranchStage || isPartialQcMode
      ? readyTransferPCs.length > 0
      : readyTransferPCs.length === checkSourcePCs.length);
  const canTransferInModal =
    allColorsComplete &&
    (historyStage !== "qc" || !nextMau || !onNextColor || isPartialQcMode);
  const modalTransferBlocker =
    !canTransferInModal && !stageAlreadyDone && onCompleteStage
      ? getStageTransferBlocker({
          lc: draftLcPreview,
          stage: resolvedProgressStage,
          tt: (checkSourcePCs[0]?.trangThaiCD as any) || "dang_lam",
          checkPCs: checkSourcePCs,
        })
      : null;

  const hasInvalidDraftEntries = (entries: StageColorEntry[]) =>
    entries.some(
      ({ data }) =>
        data.soLuongNhan < 0 ||
        (data.sizes || []).some(size => size.sl < 0) ||
        data.soLuongDat > data.soLuongNhan
    );

  const handleSaveAll = async (options?: { background?: boolean }): Promise<boolean> => {
    if (!hasEditablePC) return true;
    if (isSupplementOnlyMode && !hasEditedCurrent) return true;
    const entries = filterMeaningfulStageColorEntries({
      entries: buildDraftEntries(),
      currentPCs: editablePCs,
      editedStageIds,
      mauIdx: currentMauIndex,
      tenMau: mau.ten,
    });
    if (entries.length === 0) return true;
    if (hasInvalidDraftEntries(entries)) {
      window.alert("Số lượng phải không âm và tổng Đạt không được lớn hơn SL Nhận.");
      return false;
    }
    const zeroStages = entries.filter(
      ({ pcId, data }) => editedStageIds.has(pcId) && data.soLuongNhan > 0 && data.soLuongDat === 0
    );
    if (zeroStages.length > 0) {
      const stageNames = zeroStages.map(e => editablePCs.find(p => p.id === e.pcId)?.tenCongDoan || "Khâu này").join(", ");
      const msg = `Khâu [${stageNames}] có Tổng Đạt bằng 0. Toàn bộ SL Nhận của khâu này sẽ bị ghi là LỖI. Anh có chắc muốn lưu không?`;
      if (!window.confirm(msg)) {
        return false;
      }
    }
    if (onSaveBatch) return onSaveBatch(entries, options);
    entries.forEach(({ pcId, data }) => onSave(pcId, data));
    return true;
  };

  const saveAndNavigate = async (next: boolean) => {
    if (saving) return;
    setSaving(true);
    try {
      if (!await handleSaveAll({ background: next })) return;
      if (next && nextMau && nextMauIndex >= 0 && onNextColor) onNextColor(nextMau, nextMauIndex);
      else onClose();
    } finally {
      setSaving(false);
    }
  };
  const handleSaveAndClose = () => saveAndNavigate(false);
  const handleSaveAndNext = () => saveAndNavigate(true);
  const handleJumpToColor = async (targetMau: MauVai, targetIdx: number) => {
    if (!onNextColor || targetIdx === currentMauIndex || saving) return;
    if (hasEditedCurrent) {
      setSaving(true);
      try {
        if (!await handleSaveAll({ background: true })) return;
      } finally {
        setSaving(false);
      }
    }
    onNextColor(targetMau, targetIdx);
  };

  const handleSaveAndTransfer = async () => {
    if (saving || !onCompleteStage || !transferPC) return;
    setSaving(true);
    try {
      const entries = filterMeaningfulStageColorEntries({
        entries: buildDraftEntries(),
        currentPCs,
        editedStageIds,
        mauIdx: currentMauIndex,
        tenMau: mau.ten,
      });
      if (entries.length === 0) {
        window.alert("Chưa có số lượng nhập cho khâu hiện tại.");
        return;
      }
      if (hasInvalidDraftEntries(entries)) {
        window.alert("Số lượng phải không âm và tổng Đạt không được lớn hơn SL Nhận.");
        return;
      }
      const { lc: draftLc } = applyStageColorEntries(lc, entries);
      const summaryTargetPC = historyStage === "qc" ? (readyTransferPCs[0] || checkSourcePCs[0] || transferPC) : transferPC;
      const draftPc = (draftLc.phanCong || []).find(p => p.id === summaryTargetPC.id) || summaryTargetPC;
      const summary = tongHopChuyenKhauTheoMau(draftLc, draftPc);

      if (!summary.ok) {
        window.alert(summary.loi || "Chưa đủ điều kiện chuyển khâu.");
        return;
      }
      if (!summary.daNhapDuMau) {
        const msg = `Còn ${summary.mauChuaNhap.length} màu chưa nhập (${summary.mauChuaNhap.join(", ")}).\nNếu chuyển khâu ngay sang [${nextStageInfo?.label || "khâu tiếp theo"}], hệ thống sẽ ghi nhận ${summary.slLoi.toLocaleString("vi-VN")} SP thiếu thành LỖI của khâu này.\nAnh có chắc muốn chuyển khâu không?`;
        if (!window.confirm(msg)) return;
      }

      const saved = onSaveBatch ? await onSaveBatch(entries) : (entries.forEach(({ pcId, data }) => onSave(pcId, data)), true);
      if (!saved) return;

      const transferred = await onCompleteStage(draftLc, !summary.daNhapDuMau);
      if (transferred !== false) {
        onClose();
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm animate-fade-in">
      <div className="bg-white rounded-3xl w-full max-w-2xl md:max-w-5xl max-h-[90vh] overflow-hidden flex flex-col shadow-2xl animate-scale-in">

        {/* Header */}
        <div className="flex items-center justify-between p-6 border-b border-slate-100 bg-white relative z-10">
          <div className="flex items-center gap-5">
            <div 
              className="w-16 h-16 rounded-2xl overflow-hidden border border-slate-200 shrink-0 bg-slate-50 flex cursor-pointer group relative shadow-sm"
              onClick={() => {
                const src1 = mau.img || "";
                const src2 = isBoOrder && (mau as any).imgQuan ? (mau as any).imgQuan : undefined;
                if (src1 || src2) setZoomedImg({ src1, src2 });
              }}
              title="Bấm để xem ảnh lớn"
            >
              <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center z-10">
                <span className="text-white text-[10px] font-bold tracking-widest">ZOOM</span>
              </div>
              <div className={`relative h-full ${isBoOrder ? "w-1/2 border-r border-slate-200" : "w-full"}`}>
                {mau.img ? (
                  <img src={mau.img} alt={mau.ten} className="w-full h-full object-cover" />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-[8px] font-bold text-slate-300 text-center bg-slate-50">NO IMG{isBoOrder ? <br/> : ""} {isBoOrder ? "ÁO" : ""}</div>
                )}
              </div>
              {isBoOrder && (
                <div className="relative h-full w-1/2">
                  {(mau as any).imgQuan ? (
                    <img src={(mau as any).imgQuan} alt={mau.ten} className="w-full h-full object-cover" />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-[8px] font-bold text-slate-300 text-center bg-slate-50">NO IMG<br/>QUẦN</div>
                  )}
                </div>
              )}
            </div>
            <div className="flex flex-col">
              <div className="flex items-center flex-wrap gap-2 mb-0.5">
                <span className="text-[10px] uppercase font-black tracking-widest text-slate-400">
                  Chi tiết màu{currentMauIndex >= 0 && (lc.dsMau?.length || 0) > 1 ? ` (${currentMauIndex + 1}/${lc.dsMau?.length})` : ""}
                </span>
                {colorProgress.totalColors > 0 && (
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black border ${
                      colorProgress.status === "complete"
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                        : colorProgress.status === "partial"
                        ? "bg-amber-50 text-amber-700 border-amber-200"
                        : "bg-slate-100 text-slate-600 border-slate-200"
                    }`}
                  >
                    {colorProgress.status === "complete" && <CheckCircle2 className="w-3 h-3" />}
                    {colorProgress.status === "complete"
                      ? `Đã nhập đủ ${colorProgress.enteredColorsCount}/${colorProgress.totalColors} màu`
                      : colorProgress.enteredColorsCount > 0
                      ? `Đã nhập ${colorProgress.enteredColorsCount}/${colorProgress.totalColors} màu`
                      : `Chưa nhập SL (0/${colorProgress.totalColors} màu)`}
                  </span>
                )}
              </div>
              <h2 className="text-[22px] md:text-2xl font-black text-slate-800 leading-none mb-2">
                <span className="bg-gradient-to-r from-teal-600 to-sky-600 bg-clip-text text-transparent drop-shadow-sm">
                  {(mau.ten || "").trim() || `Màu #${resolvedMauIndex + 1} (chưa đặt tên)`}
                </span>
              </h2>
              <div className="flex items-center flex-wrap gap-2 text-[10px] md:text-sm font-bold tracking-wide">
                <span className="bg-slate-50 text-slate-600 px-2.5 py-0.5 md:px-3 md:py-1 rounded md:rounded-md border border-slate-200 shadow-sm">Mã vải: <span className="text-slate-800">{mau.maVai || "---"}</span></span>
                <span className="bg-sky-50 text-sky-700 px-2.5 py-0.5 md:px-3 md:py-1 rounded md:rounded-md border border-sky-100 shadow-sm">Lệnh: {lc.id}</span>
                {currentMauIndex >= 0 && supplementIndexSet.has(currentMauIndex) ? (
                  <span
                    className="inline-flex items-center gap-1 bg-amber-50 text-amber-800 px-2.5 py-0.5 md:px-3 md:py-1 rounded md:rounded-md border border-amber-300 shadow-sm"
                    title="Màu này đang là 0 Đạt và khâu sau chưa nhập — anh có thể nhập bổ sung ngay."
                  >
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    Màu thiếu (0 Đạt) · Mở bổ sung
                  </span>
                ) : currentColorProgress?.entered ? (
                  <span
                    className="inline-flex items-center gap-1 bg-emerald-50 text-emerald-700 px-2.5 py-0.5 md:px-3 md:py-1 rounded md:rounded-md border border-emerald-200 shadow-sm"
                    title="Số lượng của màu này đã được lưu trước đó. Anh có thể xem lại hoặc sửa nếu cần."
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    Đã nhập SL màu này ({currentColorProgress.totalDat.toLocaleString()} Đạt)
                  </span>
                ) : currentColorProgress?.partial ? (
                  <span className="inline-flex items-center gap-1 bg-amber-50 text-amber-700 px-2.5 py-0.5 md:px-3 md:py-1 rounded md:rounded-md border border-amber-200 shadow-sm">
                    <Clock className="w-3.5 h-3.5 shrink-0" />
                    Đã nhập {currentColorProgress.savedStageCount}/{currentColorProgress.expectedStageCount} khâu của màu này
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 bg-amber-50/70 text-amber-700 px-2.5 py-0.5 md:px-3 md:py-1 rounded md:rounded-md border border-amber-200/80 shadow-sm">
                    Chưa lưu SL màu này
                  </span>
                )}
              </div>
            </div>
          </div>
          <button disabled={saving} onClick={onClose} className="w-10 h-10 rounded-full bg-slate-50 hover:bg-slate-100 flex items-center justify-center text-slate-500 hover:text-slate-700 transition-colors border border-slate-200/60 shadow-sm">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Thanh tiến độ các màu (nhận biết ngay màu nào đã nhập / chưa nhập) */}
        {(lc.dsMau?.length || 0) > 1 && (
          <div className="px-6 py-2.5 bg-slate-50/90 border-b border-slate-100 flex items-center gap-2 overflow-x-auto no-scrollbar">
            <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 shrink-0">
              Các màu:
            </span>
            {lc.dsMau!.map((colorItem, cIdx) => {
              const itemProgress = colorProgress.perColor[cIdx];
              const isActive = cIdx === currentMauIndex;
              const needsSupplement = supplementIndexSet.has(cIdx);
              const isEntered = !needsSupplement && Boolean(itemProgress?.entered);
              const isPartial = !needsSupplement && Boolean(itemProgress?.partial);
              const label = (colorItem.ten || "").trim() || `Màu #${cIdx + 1}`;
              return (
                <button
                  key={`${label}-${cIdx}`}
                  type="button"
                  disabled={saving || !onNextColor}
                  onClick={() => void handleJumpToColor(colorItem, cIdx)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px] font-bold border transition shrink-0 ${
                    isActive
                      ? needsSupplement
                        ? "bg-amber-600 text-white border-amber-600 shadow-sm ring-2 ring-amber-200"
                        : isEntered
                        ? "bg-emerald-600 text-white border-emerald-600 shadow-sm ring-2 ring-emerald-200"
                        : "bg-teal-600 text-white border-teal-600 shadow-sm ring-2 ring-teal-200"
                      : needsSupplement
                      ? "bg-amber-50 text-amber-800 border-amber-400 hover:bg-amber-100"
                      : isEntered
                      ? "bg-emerald-50 text-emerald-800 border-emerald-300 hover:bg-emerald-100"
                      : isPartial
                      ? "bg-amber-50 text-amber-800 border-amber-300 hover:bg-amber-100"
                      : "bg-white text-slate-600 border-slate-200 hover:border-teal-300"
                  } ${onNextColor ? "cursor-pointer" : "cursor-default"}`}
                  title={
                    needsSupplement
                      ? `${label}: Màu thiếu (0 Đạt) - Bấm để nhập bổ sung`
                      : isEntered
                      ? `${label}: Đã nhập SL (${itemProgress.totalDat.toLocaleString()} Đạt)`
                      : isPartial
                      ? `${label}: Mới nhập ${itemProgress.savedStageCount}/${itemProgress.expectedStageCount} vế`
                      : `${label}: Chưa nhập SL`
                  }
                >
                  {isEntered ? (
                    <CheckCircle2 className={`w-3.5 h-3.5 shrink-0 ${isActive ? "text-white" : "text-emerald-600"}`} />
                  ) : needsSupplement ? (
                    <AlertTriangle className={`w-3.5 h-3.5 shrink-0 ${isActive ? "text-white" : "text-amber-600"}`} />
                  ) : (
                    <span className={`text-[10px] font-mono ${isActive ? "text-white/90" : "text-slate-400"}`}>
                      {cIdx + 1}.
                    </span>
                  )}
                  <span className="max-w-[120px] truncate">{label}</span>
                  {needsSupplement && (
                    <span className={`text-[10px] font-mono ${isActive ? "text-amber-100" : "text-amber-700"}`}>
                      (Thiếu)
                    </span>
                  )}
                  {isEntered && (
                    <span className={`text-[10px] font-mono ${isActive ? "text-emerald-100" : "text-emerald-700"}`}>
                      ({itemProgress.totalDat.toLocaleString()})
                    </span>
                  )}
                  {isPartial && !isActive && (
                    <span className="text-[10px] font-mono text-amber-700">
                      ({itemProgress.savedStageCount}/{itemProgress.expectedStageCount})
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">

          {/* Lịch sử */}
          {historyPCs.length > 0 ? (
            <div>
              <div className="flex items-center gap-2 mb-4 md:mb-6">
                <span className="w-1.5 h-4 md:h-5 bg-teal-500 rounded-full"></span>
                <span className="text-[11px] md:text-sm font-black text-slate-700 uppercase tracking-widest">Lịch sử các khâu trước</span>
              </div>
              <div className="flex flex-col gap-3 md:gap-4 pb-2">
                {historyPCs.map(pc => {
                  const sizes = mau.tyLeSizeChiTiet?.[pc.id];
                  const data = findColorEntryByIdxOrName(pc.chiTietMau, resolvedMauIndex, mau.ten);

                  if (sizes && sizes.length > 0) {
                    const tong = tongSizes(sizes);
                    return (
                      <div key={pc.id} className="w-full bg-white border border-slate-200 rounded-2xl p-4 md:p-5 shadow-sm hover:shadow transition-shadow">
                        <div className="flex items-center justify-between gap-2 mb-3 md:mb-4">
                          <div>
                            <div className="font-black text-sm md:text-lg text-slate-800 leading-tight">{pc.tenCongDoan}</div>
                            <div className="text-[10px] md:text-sm font-bold text-slate-400 uppercase tracking-wide mt-0.5 md:mt-1.5">{pc.nguoiTen}</div>
                          </div>
                          <div className="flex flex-col items-end">
                            <span className="text-[9px] md:text-xs uppercase font-bold text-slate-400 tracking-wider">Đạt</span>
                            <span className="text-lg md:text-2xl font-black text-emerald-600 leading-none">{tong.toLocaleString()}</span>
                          </div>
                        </div>
                        <div className="flex flex-wrap gap-1.5 md:gap-3 mt-2 md:mt-4">
                          {sizes.map((s, i) => (
                            <span key={i} className="text-[10px] md:text-sm font-black bg-slate-50 border border-slate-100 rounded-md px-1.5 py-0.5 md:px-3 md:py-1.5 text-slate-500">
                              {s.size}: <span className="text-slate-800">{s.sl}</span>
                            </span>
                          ))}
                        </div>
                      </div>
                    );
                  }

                  if (!data) return null;
                  return (
                    <div key={pc.id} className="w-full bg-white border border-slate-200 rounded-2xl p-4 md:p-5 shadow-sm hover:shadow transition-shadow flex flex-col justify-between">
                      <div className="mb-3 md:mb-4">
                        <div className="font-black text-sm md:text-lg text-slate-800 leading-tight">{pc.tenCongDoan}</div>
                        <div className="text-[10px] md:text-sm font-bold text-slate-400 uppercase tracking-wide mt-0.5 md:mt-1.5">{pc.nguoiTen}</div>
                      </div>
                      <div className="flex items-center gap-3 text-xs md:text-base font-bold bg-slate-50 p-2 md:p-4 rounded-xl">
                        <div className="flex flex-col flex-1 items-center justify-center">
                          <span className="text-[9px] md:text-xs uppercase text-slate-400">Nhận</span>
                          <span className="text-slate-700 md:text-2xl">{data.soLuongNhan.toLocaleString()}</span>
                        </div>
                        <div className="w-px h-6 md:h-10 bg-slate-200"></div>
                        <div className="flex flex-col flex-1 items-center justify-center">
                          <span className="text-[9px] md:text-xs uppercase text-emerald-500">Đạt</span>
                          <span className="text-emerald-600 md:text-2xl">{data.soLuongDat.toLocaleString()}</span>
                        </div>
                        {data.soLuongLoi > 0 && (
                          <>
                            <div className="w-px h-6 md:h-10 bg-slate-200"></div>
                            <div className="flex flex-col flex-1 items-center justify-center">
                              <span className="text-[9px] md:text-xs uppercase text-rose-400">Lỗi</span>
                              <span className="text-rose-600 md:text-2xl">{data.soLuongLoi.toLocaleString()}</span>
                            </div>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div>
              <div className="flex items-center gap-2 mb-4 md:mb-6">
                <span className="w-1.5 h-4 md:h-5 bg-teal-500 rounded-full"></span>
                <span className="text-[11px] md:text-sm font-black text-slate-700 uppercase tracking-widest">Lịch sử các khâu trước</span>
              </div>
              <div className="text-sm md:text-base font-medium text-slate-400 bg-slate-50 p-4 rounded-2xl border border-slate-200 border-dashed text-center">
                Chưa có khâu nào nhập liệu cho màu này.
              </div>
            </div>
          )}

          <hr className="border-slate-100" />

          {/* Form Nhập Liệu cho Khâu Hiện Tại - theo từng size */}
          {(currentPCs.length > 0 || boMaySummary || boQcSummary || boUiSummary) && (
            <div>
              <div className="flex items-center gap-2 mb-4 mt-2">
                <span className="w-1.5 h-4 bg-teal-500 rounded-full"></span>
                <span className="text-[11px] font-black text-slate-700 uppercase tracking-widest">Khâu hiện tại</span>
              </div>

              {boQcSummary && (
                <div className="mb-5 grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {([boQcSummary.quan, boQcSummary.ao] as const).map((branch) => {
                    const isQuanBranch = branch.component === "quan";
                    return (
                      <div
                        key={branch.pc.id}
                        className={`rounded-2xl border px-4 py-3 flex flex-col gap-1 ${
                          branch.checked
                            ? "bg-emerald-50/70 border-emerald-200 text-emerald-900"
                            : branch.arrived
                            ? "bg-sky-50/70 border-sky-200 text-slate-800"
                            : "bg-amber-50/70 border-amber-200 text-amber-900"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-black uppercase tracking-wider inline-flex items-center gap-1.5">
                            <BoComponentPill component={branch.component} />
                            <span>{branch.pc.tenCongDoan}</span>
                          </span>
                          <span className="text-[11px] font-bold text-slate-500 truncate max-w-[160px]" title={branch.contractorName}>
                            {branch.contractorName}
                          </span>
                        </div>
                        <div className={`text-xs font-bold ${branch.checked ? "text-emerald-700" : branch.arrived ? "text-sky-700" : "text-amber-700"}`}>
                          {branch.checked ? `✅ ${branch.qcLabel}` : branch.arrived ? `✓ ${branch.qcLabel} (Có thể kiểm trước)` : `⏳ ${branch.qcLabel}`}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {boUiSummary && (
                <div className="mb-5 grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {([boUiSummary.quan, boUiSummary.ao] as const).map((branch) => {
                    const isQuanBranch = branch.component === "quan";
                    const statusLabel = !branch.ready
                      ? `⏳ Chờ ${branch.waitingPrereqLabels.join(" / ") || "QC"}`
                      : branch.status === "hoan_thanh"
                      ? `✅ Hoàn thành (${(Number(branch.pc.soLuongHoanThanh) || 0).toLocaleString("vi-VN")} Đạt)`
                      : `💨 ${TRANG_THAI_CD_LABELS[branch.status] || branch.status}`;
                    return (
                      <div
                        key={branch.pc.id}
                        className={`rounded-2xl border px-4 py-3 flex flex-col gap-1 ${
                          branch.status === "hoan_thanh"
                            ? "bg-emerald-50/70 border-emerald-200 text-emerald-900"
                            : isQuanBranch
                            ? "bg-amber-50/40 border-amber-200 text-slate-800"
                            : "bg-sky-50/50 border-sky-200 text-slate-800"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-black uppercase tracking-wider inline-flex items-center gap-1.5">
                            <BoComponentPill component={branch.component} />
                            <span>{branch.pc.tenCongDoan}</span>
                          </span>
                          <span className="text-[11px] font-bold text-slate-500 truncate max-w-[160px]" title={branch.contractorName}>
                            {branch.contractorName}
                          </span>
                        </div>
                        <div className={`text-xs font-bold ${branch.status === "hoan_thanh" ? "text-emerald-700" : !branch.ready ? "text-amber-700" : "text-teal-700"}`}>
                          {statusLabel}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {boMaySummary && (
                <div className="mb-5 grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {([boMaySummary.quan, boMaySummary.ao] as const).map((branch) => {
                    const isQuanBranch = branch.component === "quan";
                    const waitingText = !branch.ready
                      ? `⏳ Đang ở ${branch.waitingPrereqLabels.join(" / ") || "In/Thêu"} · Xong về mới giao gia công may`
                      : branch.status === "cho_qc" || branch.status === "hoan_thanh"
                      ? `✅ ${TRANG_THAI_CD_LABELS[branch.status] || branch.status}`
                      : `🔓 Đang ở Tổ May (${TRANG_THAI_CD_LABELS[branch.status] || branch.status})`;
                    return (
                      <div
                        key={branch.pc.id}
                        className={`rounded-2xl border px-4 py-3 flex flex-col gap-1 ${
                          !branch.ready
                            ? "bg-amber-50/70 border-amber-200/80 text-amber-900"
                            : isQuanBranch
                            ? "bg-amber-50/30 border-amber-200 text-slate-800"
                            : "bg-sky-50/40 border-sky-200 text-slate-800"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-black uppercase tracking-wider inline-flex items-center gap-1.5">
                            <BoComponentPill component={branch.component} />
                            <span>{branch.pc.tenCongDoan}</span>
                          </span>
                          <span className="text-[11px] font-bold text-slate-500 truncate max-w-[160px]" title={branch.contractorName}>
                            {branch.contractorName}
                          </span>
                        </div>
                        <div className={`text-xs font-bold ${!branch.ready ? "text-amber-700" : "text-teal-700"}`}>
                          {waitingText}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {currentPCs.length > 0 && (
              <>
              {/* Hướng dẫn nhập liệu */}
              <div className="mb-6 bg-gradient-to-r from-blue-50 to-indigo-50/50 border border-blue-100/60 rounded-2xl p-4 shadow-[0_2px_10px_rgb(59,130,246,0.05)] relative overflow-hidden">
                <div className="absolute top-0 left-0 w-1.5 h-full bg-gradient-to-b from-blue-400 to-indigo-500"></div>
                <h4 className="text-sm font-black text-indigo-800 mb-2 flex items-center gap-2">
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-indigo-100 text-indigo-600 text-xs">💡</span> 
                  Hướng dẫn nhập số liệu
                </h4>
                <ul className="text-[13px] text-indigo-900/80 space-y-1.5 pl-7 list-disc font-medium leading-relaxed">
                  <li>Vui lòng kiểm đếm và nhập chính xác <strong className="text-indigo-700 bg-indigo-100/50 px-1 rounded">số lượng ĐẠT</strong> vào từng ô Size tương ứng.</li>
                  <li><strong className="text-indigo-700 bg-indigo-100/50 px-1 rounded">SL Nhận</strong> là số hàng thực tế xưởng nhận được từ khâu trước.</li>
                  <li>Nếu tổng số Đạt ít hơn SL Nhận, hệ thống sẽ <strong className="text-rose-600 bg-rose-50 px-1 rounded">tự động tính ra SL Lỗi</strong>.</li>
                </ul>
              </div>

              <div className="space-y-5">
                {currentPCs.map(pc => {
                  const sizes = sizeInputs[pc.id] || [];
                  const tongDat = tongSizes(sizes);
                  const soLuongNhan = nhanInputs[pc.id] ?? tongDat;
                  const soLuongLoi = Math.max(0, soLuongNhan - tongDat);
                  const isHoanThanh = pc.trangThaiCD === "hoan_thanh";
                  const pcEditState = getPcEditState(pc);
                  const savedCardForSummary = findColorEntryByIdxOrName(pc.chiTietMau, currentMauIndex, mau.ten);
                  const displayLockedNhan = !pcEditState.editable && savedCardForSummary ? (Number(savedCardForSummary.soLuongNhan) || 0) : soLuongNhan;
                  const displayLockedDat = !pcEditState.editable && savedCardForSummary ? (Number(savedCardForSummary.soLuongDat) || 0) : tongDat;
                  const displayLockedLoi = !pcEditState.editable && savedCardForSummary ? (Number(savedCardForSummary.soLuongLoi) || 0) : soLuongLoi;
                  
                  // Phân biệt màu sắc Áo vs Quần
                  const isQuan = pc.id.includes("quan") || pc.tenCongDoan?.toLowerCase().includes("quần");
                  const isAo = pc.id.includes("ao") || pc.tenCongDoan?.toLowerCase().includes("áo");
                  
                  let themeClasses = "border-slate-200 bg-white";
                  
                  if (isQuan) {
                    themeClasses = "border-amber-200 bg-amber-50/20";
                  } else if (isAo) {
                    themeClasses = "border-sky-200 bg-sky-50/20";
                  }

                  return (
                    <div key={pc.id} className={`border rounded-3xl p-5 md:p-6 shadow-[0_4px_20px_rgb(0,0,0,0.03)] hover:shadow-lg transition-all duration-300 relative overflow-hidden ${themeClasses}`}>
                      {/* Top Bar */}
                      <div className="flex flex-col sm:flex-row sm:items-center gap-4 mb-6 border-b border-slate-100 pb-5">
                        <div 
                          className="w-16 h-16 rounded-2xl overflow-hidden bg-slate-50 shrink-0 border border-slate-200 shadow-sm relative cursor-pointer group"
                          onClick={() => {
                            const imgSrc = pc.id.includes("quan") && isBoOrder ? (mau as any).imgQuan : mau.img;
                            if (imgSrc) setZoomedImg({ src1: imgSrc });
                          }}
                          title="Bấm để xem ảnh lớn"
                        >
                          <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center z-10">
                            <span className="text-white text-[10px] font-bold tracking-widest">ZOOM</span>
                          </div>
                          {pc.id.includes("quan") && isBoOrder ? (
                            (mau as any).imgQuan ? (
                              <img src={(mau as any).imgQuan} alt="quần" className="w-full h-full object-cover" />
                            ) : (
                              <div className="absolute inset-0 flex items-center justify-center text-[10px] font-bold text-slate-400 bg-slate-50">NO IMG</div>
                            )
                          ) : (
                            mau.img ? (
                              <img src={mau.img} alt="áo" className="w-full h-full object-cover" />
                            ) : (
                              <div className="absolute inset-0 flex items-center justify-center text-[10px] font-bold text-slate-400 bg-slate-50">NO IMG</div>
                            )
                          )}
                        </div>
                        
                        <div className="flex-1">
                          <div className="text-xl font-black text-slate-800 leading-none mb-1.5 flex items-center gap-2 flex-wrap">
                            <span>{pc.tenCongDoan}</span>
                            {isBoOrder && isQuan && (
                              <BoComponentPill component="quan" label="Thẻ Quần" />
                            )}
                            {isBoOrder && isAo && !isQuan && (
                              <BoComponentPill component="ao" label="Thẻ Áo" />
                            )}
                            {isInTheuStage(pc) && inTheuScope && (
                              <span
                                title={inTheuScope.tooltip}
                                className={`px-2 py-0.5 rounded-full border text-[10px] font-black uppercase tracking-wider ${
                                  inTheuScope.scope === "ao"
                                    ? "bg-sky-100 text-sky-800 border-sky-300"
                                    : inTheuScope.scope === "quan"
                                    ? "bg-amber-100 text-amber-800 border-amber-300"
                                    : "bg-slate-100 text-slate-700 border-slate-300"
                                }`}
                              >
                                {inTheuScope.badgeLabel}
                                {inTheuScope.subHint ? ` · ${inTheuScope.subHint}` : ""}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wide">{pc.nguoiTen || "Chưa giao"}</div>
                          <div className="mt-2 flex items-center flex-wrap gap-2">
                            <span className="px-2.5 py-0.5 rounded border border-teal-200/60 bg-teal-50 text-teal-700 text-[10px] font-black uppercase tracking-widest shadow-sm">
                              Màu: {(mau.ten || "").trim() || `#${resolvedMauIndex + 1}`}
                            </span>
                            {isHoanThanh && (
                              <span className="px-2.5 py-0.5 rounded border border-emerald-200 bg-emerald-100 text-emerald-700 text-[10px] font-black uppercase tracking-widest flex items-center gap-1">
                                <CheckCircle2 className="w-3 h-3" /> HOÀN THÀNH
                              </span>
                            )}
                            {pcEditState.mode === "supplement_missing" && (
                              <span className="px-2.5 py-0.5 rounded border border-amber-300 bg-amber-100 text-amber-800 text-[10px] font-black uppercase tracking-widest">
                                🔓 Bổ sung màu thiếu (Khâu sau chưa nhập)
                              </span>
                            )}
                            {(() => {
                              const cardSaved = getStageCardSavedState({
                                pc,
                                mau,
                                mauIdx: resolvedMauIndex,
                                tenMau: mau.ten || "",
                                isQcMode,
                              });
                              if (cardSaved.saved && !isHoanThanh) {
                                return (
                                  <span className="px-2.5 py-0.5 rounded border border-emerald-300 bg-emerald-50 text-emerald-700 text-[10px] font-black uppercase tracking-widest flex items-center gap-1">
                                    <CheckCircle2 className="w-3 h-3" /> Đã nhập SL ({cardSaved.soLuongDat.toLocaleString()} Đạt)
                                  </span>
                                );
                              }
                              if (!cardSaved.saved && cardSaved.fromPrevStageOnly) {
                                return (
                                  <span className="px-2.5 py-0.5 rounded border border-amber-300 bg-amber-50 text-amber-800 text-[10px] font-black uppercase tracking-widest">
                                    Tổ May giao {cardSaved.soLuongDat.toLocaleString()} · QC chưa lưu
                                  </span>
                                );
                              }
                              if (!cardSaved.saved && isInTheuStage(pc)) {
                                return (
                                  <span className="px-2.5 py-0.5 rounded border border-amber-200 bg-amber-50 text-amber-700 text-[10px] font-black uppercase tracking-widest">
                                    Tự điền từ Cắt · Chưa lưu
                                  </span>
                                );
                              }
                              if (!cardSaved.saved) {
                                return (
                                  <span className="px-2.5 py-0.5 rounded border border-slate-200 bg-slate-100 text-slate-600 text-[10px] font-black uppercase tracking-widest">
                                    Chưa nhập SL
                                  </span>
                                );
                              }
                              return null;
                            })()}
                          </div>
                        </div>
                        
                        <div className="flex flex-col items-start sm:items-end gap-1.5">
                          <div className="flex flex-col items-start sm:items-end bg-slate-50 px-4 py-2 rounded-2xl border border-slate-100">
                            <span className="text-[10px] uppercase font-black text-slate-400 tracking-widest mb-1">Tổng đạt</span>
                            <span className="text-emerald-600 text-3xl font-black leading-none">{tongDat.toLocaleString()}</span>
                          </div>
                          {pcEditState.editable && productionStageRank(pc) === 0 && (
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => {
                                const planList = (isQuan && mau.phanBoSizeQuan?.length ? mau.phanBoSizeQuan : mau.phanBoSize) || [];
                                const planSum = tongSizes(planList);
                                if (planSum <= 0) {
                                  toast.warning("Màu này trong Lệnh cắt chưa có số lượng theo size.");
                                  return;
                                }
                                markStageEdited(pc.id);
                                setSizeInputs(prev => ({
                                  ...prev,
                                  [pc.id]: planList.map(s => ({ size: s.size, sl: Number(s.sl) || 0 })),
                                }));
                                setNhanInputs(prev => ({ ...prev, [pc.id]: planSum }));
                                toast.success(`Đã lấy SL từ Lệnh cắt (${planSum.toLocaleString()} SP).`);
                              }}
                              className="text-[11px] font-bold text-teal-700 bg-teal-50 hover:bg-teal-100 border border-teal-200 px-2.5 py-1 rounded-lg transition"
                              title="Sao chép số lượng theo size vừa cập nhật trong Lệnh cắt"
                            >
                              ↻ Lấy bằng SL Lệnh cắt
                            </button>
                          )}
                          {pcEditState.editable && isInTheuStage(pc) && (
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => {
                                const cascaded = buildInTheuInitialInputsFromCut({
                                  lc,
                                  mau,
                                  mauIdx: resolvedMauIndex,
                                  pc,
                                  templateSizes: sizes,
                                  allowPlanFallback: true,
                                });
                                if (cascaded.slNhan <= 0) {
                                  toast.warning("Màu này chưa có SL ở Tổ Cắt và Lệnh cắt (đang bằng 0).");
                                  return;
                                }
                                markStageEdited(pc.id);
                                setSizeInputs(prev => ({ ...prev, [pc.id]: cascaded.sizes }));
                                setNhanInputs(prev => ({ ...prev, [pc.id]: cascaded.slNhan }));
                                if (cascaded.source === "planned") {
                                  toast.info(
                                    `Màu ${(mau.ten || "").trim() || `#${resolvedMauIndex + 1}`} chưa nhập cắt thực tế ở Tổ Cắt — đã lấy tạm theo SL kế hoạch Lệnh cắt (${cascaded.slNhan.toLocaleString()} SP). Nhớ bấm Lưu!`
                                  );
                                } else {
                                  toast.success(`Đã lấy bằng SL Cắt (${cascaded.slNhan.toLocaleString()} SP).`);
                                }
                              }}
                              className="text-[11px] font-bold text-purple-700 bg-purple-50 hover:bg-purple-100 border border-purple-200 px-2.5 py-1 rounded-lg transition"
                              title="Sao chép lại đúng số lượng theo size từ Tổ Cắt (hoặc kế hoạch Lệnh cắt nếu Tổ Cắt chưa nhập màu này)"
                            >
                              ↻ Lấy bằng SL Cắt
                            </button>
                          )}
                          {pcEditState.editable && !isInTheuStage(pc) && productionStageRank(pc) > 0 && (
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => {
                                const prefilled = buildDownstreamInitialInputsFromPrereq({
                                  lc,
                                  mau,
                                  mauIdx: resolvedMauIndex,
                                  pc,
                                  templateSizes: sizes,
                                });
                                if (prefilled.slNhan <= 0) {
                                  toast.warning("Khâu trước chưa có số lượng cho màu này.");
                                  return;
                                }
                                markStageEdited(pc.id);
                                setSizeInputs(prev => ({ ...prev, [pc.id]: prefilled.sizes }));
                                setNhanInputs(prev => ({ ...prev, [pc.id]: prefilled.slNhan }));
                                toast.success(`Đã lấy bằng SL khâu trước (${prefilled.slNhan.toLocaleString()} SP).`);
                              }}
                              className="text-[11px] font-bold text-teal-700 bg-teal-50 hover:bg-teal-100 border border-teal-200 px-2.5 py-1 rounded-lg transition"
                              title="Sao chép số lượng từng size từ khâu tiền quyết liền trước"
                            >
                              ↻ Lấy bằng SL khâu trước
                            </button>
                          )}
                        </div>
                      </div>

                      {!pcEditState.editable ? (
                        <div className={`flex flex-col items-center justify-center py-6 px-4 rounded-2xl border border-dashed text-center ${
                          pcEditState.mode === "locked_downstream"
                            ? "bg-amber-50/60 border-amber-200"
                            : "bg-emerald-50/50 border-emerald-100"
                        }`}>
                          <div className={`w-12 h-12 rounded-full flex items-center justify-center mb-3 ${
                            pcEditState.mode === "locked_downstream" ? "bg-amber-100" : "bg-emerald-100"
                          }`}>
                            {pcEditState.mode === "locked_downstream" ? (
                              <Lock className="w-6 h-6 text-amber-700" />
                            ) : (
                              <CheckCircle2 className="w-6 h-6 text-emerald-600" />
                            )}
                          </div>
                          <div className={`font-black text-base md:text-lg ${
                            pcEditState.mode === "locked_downstream" ? "text-amber-900" : "text-emerald-800"
                          }`}>
                            {pcEditState.mode === "locked_downstream"
                              ? "Đã khóa bảo vệ (Khâu sau đang chạy màu này)"
                              : "Khâu này đã hoàn thành"}
                          </div>
                          {pcEditState.lockedReason && (
                            <div className="text-xs font-medium text-slate-600 max-w-md mt-1">
                              {pcEditState.lockedReason}
                            </div>
                          )}
                          <div className={`text-sm font-bold mt-2 ${
                            pcEditState.mode === "locked_downstream" ? "text-amber-800" : "text-emerald-600/80"
                          }`}>
                            SL Nhận: {displayLockedNhan.toLocaleString()} | SL Đạt: {displayLockedDat.toLocaleString()} {displayLockedLoi > 0 ? `| SL Lỗi: ${displayLockedLoi.toLocaleString()}` : ""}
                          </div>
                          {nextMissingMau && nextMissingIdx >= 0 && onNextColor && (
                            <button
                              type="button"
                              onClick={() => void handleJumpToColor(nextMissingMau, nextMissingIdx)}
                              className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-black shadow-sm transition"
                            >
                              <ArrowRight className="w-3.5 h-3.5" />
                              Mở màu thiếu tiếp theo ({(nextMissingMau.ten || "").trim() || `#${nextMissingIdx + 1}`})
                            </button>
                          )}
                        </div>
                      ) : (
                        <>
                          {/* Size grid */}
                      {sizes.length > 0 ? (
                        <div className="flex flex-wrap gap-3 mb-6">
                          {sizes.map((sz, sIdx) => (
                            <div key={sIdx} className="flex flex-col items-center flex-1 min-w-[70px] max-w-[90px]">
                              <span className="text-[11px] font-black text-slate-500 mb-1.5 uppercase tracking-wide">{sz.size}</span>
                              <input
                                disabled={saving}
                                type="number"
                                value={sz.sl || ""}
                                onChange={e => handleSizeChange(pc.id, sIdx, parseInt(e.target.value) || 0)}
                                onFocus={e => e.target.select()}
                                className="w-full px-1 py-3 text-center border-[3px] border-emerald-100 bg-emerald-50/30 rounded-xl focus:ring-0 focus:border-emerald-400 outline-none text-xl font-black text-emerald-700 transition-colors shadow-sm"
                                min="0"
                              />
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="text-xs text-slate-400 italic mb-6">Màu này chưa có phân bổ size ban đầu.</div>
                      )}

                      {/* KPI Blocks for Nhận & Lỗi */}
                      <div className="flex gap-4 items-stretch flex-col sm:flex-row">
                        <div className="flex-1 bg-sky-50/50 border border-sky-100 rounded-2xl p-4 flex flex-col justify-center">
                          <label className="block text-[10px] uppercase font-black tracking-widest text-sky-600/70 mb-2">SL Nhận</label>
                          <input
                            disabled={saving}
                            type="number"
                            className="w-full bg-white border border-sky-200 rounded-xl px-4 py-2 text-sky-900 font-black text-2xl focus:ring-2 focus:ring-sky-500/30 outline-none transition-shadow shadow-sm"
                            value={soLuongNhan || ""}
                            onChange={e => {
                              markStageEdited(pc.id);
                              setNhanInputs(prev => ({ ...prev, [pc.id]: parseInt(e.target.value) || 0 }));
                            }}
                          />
                        </div>
                        {(() => {
                          const wasSavedCard = Boolean(findColorEntryByIdxOrName(pc.chiTietMau, currentMauIndex, mau.ten));
                          const isUntouchedBlank =
                            productionStageRank(pc) > 0 &&
                            tongDat === 0 &&
                            !wasSavedCard &&
                            !editedStageIds.has(pc.id);
                          return (
                            <div className={`flex-1 rounded-2xl p-4 flex flex-col justify-center border ${
                              isUntouchedBlank
                                ? "bg-slate-50/70 border-slate-200"
                                : "bg-rose-50/50 border-rose-100"
                            }`}>
                              <label className={`block text-[10px] uppercase font-black tracking-widest mb-2 flex items-center gap-1.5 ${
                                isUntouchedBlank ? "text-slate-500" : "text-rose-500/80"
                              }`}>
                                <AlertTriangle className="w-3.5 h-3.5" /> SL Lỗi (Tự tính)
                              </label>
                              <div className={`w-full bg-white rounded-xl px-4 py-2.5 font-black shadow-sm flex items-center border ${
                                isUntouchedBlank
                                  ? "border-slate-200 text-slate-400 text-sm"
                                  : "border-rose-200 text-rose-700 text-2xl"
                              }`}>
                                {isUntouchedBlank ? "Chưa nhập SL (chưa tính lỗi)" : soLuongLoi.toLocaleString()}
                              </div>
                            </div>
                          );
                        })()}
                      </div>
                      </>
                    )}
                    </div>
                  );
                })}
              </div>
              </>
              )}
            </div>
          )}

        </div>

        {/* Cảnh báo rõ nếu đã nhập đủ màu nhưng đang bị kẹt điều kiện chuyển khâu */}
        {modalTransferBlocker && (
          <div className="mx-5 mt-3 rounded-2xl border border-amber-300 bg-amber-50/90 px-4 py-3 text-xs text-amber-900 flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="font-black">Chưa chuyển ngay sang {modalTransferBlocker.nextLabel} được: {modalTransferBlocker.reason}</div>
              {modalTransferBlocker.canAutoSyncMissingUpstream && modalTransferBlocker.upstreamPC && (
                <div className="text-[11px] font-medium text-amber-800">
                  Khâu trước ({modalTransferBlocker.upstreamPC.tenCongDoan}) hiện đang thiếu {modalTransferBlocker.missingColorIndices.length} màu ({modalTransferBlocker.missingColorNames.join(", ")}). Anh bấm <strong>Lưu & Đóng</strong> rồi bấm nút <strong>Khớp {modalTransferBlocker.upstreamPC.tenCongDoan} → {modalTransferBlocker.nextLabel}</strong> ngay trên bảng để đồng bộ và chuyển khâu ngay.
                </div>
              )}
            </div>
          </div>
        )}

        {/* Footer */}
        {currentPCs.length > 0 && (
          <div className="p-5 border-t border-slate-100 bg-slate-50 flex flex-col-reverse sm:flex-row justify-end gap-3 rounded-b-3xl">
            <button disabled={saving} onClick={onClose} className="px-6 py-3 rounded-2xl font-bold text-slate-600 hover:bg-slate-200 transition">
              {hasEditablePC ? "Hủy" : "Đóng"}
            </button>
            {!hasEditablePC ? (
              nextMissingMau && nextMissingIdx >= 0 && onNextColor && (
                <button
                  disabled={saving}
                  onClick={() => void handleJumpToColor(nextMissingMau, nextMissingIdx)}
                  className="px-6 py-3 bg-amber-600 hover:bg-amber-700 text-white rounded-2xl font-black flex items-center justify-center gap-2 transition shadow-lg shadow-amber-500/25"
                >
                  <ArrowRight className="w-4 h-4" /> Bổ sung màu thiếu ({(nextMissingMau.ten || "").trim() || `#${nextMissingIdx + 1}`})
                </button>
              )
            ) : (
            <div className="flex flex-col sm:flex-row gap-3">
              <button
                disabled={saving} onClick={handleSaveAndClose}
                className="px-6 py-3 bg-white border-2 border-teal-600 text-teal-700 hover:bg-teal-50 rounded-2xl font-black flex items-center justify-center gap-2 transition shadow-sm"
              >
                <Save className="w-4 h-4" /> {isSupplementOnlyMode ? "Lưu bổ sung & Đóng" : "Lưu & Đóng"}
              </button>
              
              {onNextColor && nextMau ? (
                <button
                  disabled={saving} onClick={handleSaveAndNext}
                  className="px-6 py-3 bg-teal-600 hover:bg-teal-700 text-white rounded-2xl font-black flex items-center justify-center gap-2 transition shadow-lg shadow-teal-500/30"
                >
                  <ArrowRight className="w-4 h-4" /> {isSupplementOnlyMode ? "Lưu bổ sung & Tiếp" : "Lưu & Tiếp"} ({nextMau.ten}{nextMau.ten === mau.ten ? ` #${nextMauIndex + 1}` : ""})
                </button>
              ) : onNextColor && isLastMau ? (
                <button
                  disabled={saving} onClick={handleSaveAndClose}
                  className="px-6 py-3 bg-teal-600 hover:bg-teal-700 text-white rounded-2xl font-black flex items-center justify-center gap-2 transition shadow-lg shadow-teal-500/30"
                >
                  <CheckCircle2 className="w-4 h-4" /> {isSupplementOnlyMode ? "Lưu bổ sung màu cuối" : "Hoàn tất màu cuối"}
                </button>
              ) : (
                <button
                  disabled={saving} onClick={handleSaveAndClose}
                  className="px-6 py-3 bg-teal-600 hover:bg-teal-700 text-white rounded-2xl font-black flex items-center justify-center gap-2 transition shadow-lg shadow-teal-500/30"
                >
                  <Save className="w-4 h-4" /> {isSupplementOnlyMode ? "Lưu bổ sung" : "Lưu thông tin"}
                </button>
              )}

              {onCompleteStage && nextStageInfo && canTransferInModal && (
                <button
                  disabled={saving}
                  onClick={handleSaveAndTransfer}
                  className="px-6 py-3 bg-gradient-to-r from-emerald-600 to-indigo-600 hover:from-emerald-700 hover:to-indigo-700 text-white rounded-2xl font-black flex items-center justify-center gap-2 transition shadow-lg shadow-emerald-500/25"
                  title={`Lưu và chuyển ngay sang khâu kế tiếp: ${nextStageInfo.label}`}
                >
                  <ArrowRight className="w-4 h-4" />
                  <span>
                    {isPartialQcMode && readyTransferPCs.length > 0
                      ? `✓ Kiểm xong (${readyTransferPCs[0].tenCongDoan}) · Đợi ${boQcSummary?.ao.arrived ? "Quần" : "Áo"} về`
                      : isParallelBranchStage && currentPCs.length > 1 && readyTransferPCs.length === 1
                      ? `Chuyển (${readyTransferPCs[0].tenCongDoan}) → ${nextStageInfo.label}`
                      : `Chuyển → ${nextStageInfo.label}`}
                  </span>
                </button>
              )}
            </div>
            )}
          </div>
        )}

      </div>

      {/* Cinema Mode Image Zoom */}
      {zoomedImg && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/90 p-4 md:p-8 animate-fade-in backdrop-blur-sm" onClick={() => setZoomedImg(null)}>
          <button 
            className="absolute top-4 right-4 md:top-8 md:right-8 w-12 h-12 flex items-center justify-center bg-white/10 hover:bg-white/20 rounded-full text-white transition-colors"
            onClick={(e) => { e.stopPropagation(); setZoomedImg(null); }}
          >
            <X className="w-6 h-6" />
          </button>
          
          <div 
            className="flex flex-col md:flex-row items-center justify-center gap-4 md:gap-8 max-w-full max-h-full"
            onClick={e => e.stopPropagation()}
          >
            {zoomedImg.src1 && (
              <img src={zoomedImg.src1} alt="Preview" className="max-w-full md:max-w-[45vw] max-h-[40vh] md:max-h-[85vh] object-contain rounded-2xl shadow-2xl" />
            )}
            {zoomedImg.src2 && (
              <img src={zoomedImg.src2} alt="Preview 2" className="max-w-full md:max-w-[45vw] max-h-[40vh] md:max-h-[85vh] object-contain rounded-2xl shadow-2xl" />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
