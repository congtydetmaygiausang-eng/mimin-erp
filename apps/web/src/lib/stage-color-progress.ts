import type { CongDoanItem, LenhCat, MauVai } from "./data/lenh-cat-store";
import { sanSangChoCongDoan } from "./data/cong-doan-helper";
import { expandBoUiStages } from "./bo-delivery-status";
import { findColorEntryByIdxOrName } from "./in-theu-logic";
import { isInTheuStage, isMayStage, isUiStage, productionStageRank } from "./production-stage-order";

export type StageColorProgressStatus = "none" | "partial" | "complete";

export interface StageColorProgressItem {
  mauIdx: number;
  ten: string;
  entered: boolean;
  partial: boolean;
  fromPrevStageOnly: boolean;
  totalDat: number;
  totalNhan: number;
  totalLoi: number;
  savedStageCount: number;
  expectedStageCount: number;
}

export interface StageColorProgressSummary {
  totalColors: number;
  enteredColorsCount: number;
  partialColorsCount: number;
  status: StageColorProgressStatus;
  firstUnenteredIdx: number;
  perColor: StageColorProgressItem[];
}

function sumSizes(sizes?: Array<{ size: string; sl: number }>): number {
  if (!Array.isArray(sizes)) return 0;
  return sizes.reduce((sum, row) => sum + (Number(row?.sl) || 0), 0);
}

export interface StageCardSavedState {
  saved: boolean;
  fromPrevStageOnly: boolean;
  soLuongDat: number;
  soLuongNhan: number;
  soLuongLoi: number;
}

/**
 * Xác định 1 màu cụ thể ở 1 công đoạn đã được lưu SL thật hay chưa.
 * - Tổ Cắt: đã có entry trong chiTietMau hoặc có size thực tế / slThucTe > 0.
 * - QC: chỉ tính đã lưu khi đã hoàn thành, đã có lịch sử kiểm QC hoặc đã bấm lưu trên màn QC (qcSaved).
 * - Các khâu khác (In/Thêu, Tổ May, Khuy nút, Ủi, Đóng gói, Hoàn thiện): chỉ tính khi đã lưu vào chiTietMau (không tính bản tự điền/preview).
 */
export function getStageCardSavedState(args: {
  pc?: Partial<CongDoanItem> & { lichSuQC?: unknown[] };
  mau?: Partial<MauVai>;
  mauIdx: number;
  tenMau: string;
  isQcMode?: boolean;
}): StageCardSavedState {
  const { pc, mau, mauIdx, tenMau, isQcMode = false } = args;
  const entry = findColorEntryByIdxOrName(pc?.chiTietMau as Array<{ mau?: string; mauIdx?: number; soLuongDat?: number; soLuongNhan?: number; soLuongLoi?: number; qcSaved?: boolean }> | undefined, mauIdx, tenMau);
  const rank = pc ? productionStageRank({ id: pc.id || "", tenCongDoan: pc.tenCongDoan || "" }) : 0;

  if (isQcMode) {
    const qcConfirmed =
      pc?.trangThaiCD === "hoan_thanh" ||
      (Array.isArray(pc?.lichSuQC) && pc.lichSuQC.length > 0) ||
      Boolean(entry?.qcSaved);
    const dat = Number(entry?.soLuongDat) || 0;
    const nhan = Number(entry?.soLuongNhan) || 0;
    const loi = Number(entry?.soLuongLoi) || 0;
    if (qcConfirmed) {
      return { saved: true, fromPrevStageOnly: false, soLuongDat: dat, soLuongNhan: nhan, soLuongLoi: loi };
    }
    return {
      saved: false,
      fromPrevStageOnly: Boolean(entry),
      soLuongDat: dat,
      soLuongNhan: nhan,
      soLuongLoi: loi,
    };
  }

  if (rank === 0) {
    const pcId = pc?.id || "cat";
    const sizeSum = sumSizes(mau?.tyLeSizeChiTiet?.[pcId]);
    const slThucTe = Number(mau?.slThucTe) || 0;
    if (entry) {
      return {
        saved: true,
        fromPrevStageOnly: false,
        soLuongDat: Number(entry.soLuongDat) || sizeSum || slThucTe,
        soLuongNhan: Number(entry.soLuongNhan) || sizeSum || slThucTe,
        soLuongLoi: Number(entry.soLuongLoi) || 0,
      };
    }
    if (sizeSum > 0 || slThucTe > 0) {
      const qty = sizeSum || slThucTe;
      return { saved: true, fromPrevStageOnly: false, soLuongDat: qty, soLuongNhan: qty, soLuongLoi: 0 };
    }
    return { saved: false, fromPrevStageOnly: false, soLuongDat: 0, soLuongNhan: 0, soLuongLoi: 0 };
  }

  if (entry) {
    return {
      saved: true,
      fromPrevStageOnly: false,
      soLuongDat: Number(entry.soLuongDat) || 0,
      soLuongNhan: Number(entry.soLuongNhan) || 0,
      soLuongLoi: Number(entry.soLuongLoi) || 0,
    };
  }
  return { saved: false, fromPrevStageOnly: false, soLuongDat: 0, soLuongNhan: 0, soLuongLoi: 0 };
}

function resolveTargetPCs(lc: LenhCat, stage: string, checkPCs?: CongDoanItem[]): CongDoanItem[] {
  if (checkPCs && checkPCs.length > 0) return checkPCs;
  const list = lc.phanCong || [];
  if (stage === "cat" || stage === "lenh-cat") {
    const catPc = list.find((p) => productionStageRank(p) === 0);
    return [catPc || ({ id: "cat", tenCongDoan: "Cắt" } as CongDoanItem)];
  }
  if (stage === "in-theu" || stage === "in_theu") {
    return list.filter((p) => isInTheuStage(p));
  }
  if (stage === "may") {
    const readyMay = list.filter((p) => isMayStage(p) && sanSangChoCongDoan(lc, p));
    return readyMay.length > 0 ? readyMay : list.filter((p) => isMayStage(p));
  }
  if (stage === "qc") {
    const qcTargets = list.filter(
      (p) => isMayStage(p) && (p.trangThaiCD === "cho_qc" || p.trangThaiCD === "co_loi" || p.trangThaiCD === "hoan_thanh")
    );
    return qcTargets.length > 0 ? qcTargets : list.filter((p) => isMayStage(p));
  }
  if (stage === "khuy-nut") {
    return list.filter((p) => p.id === "khuy_nut" || p.tenCongDoan?.toLowerCase().includes("khuy"));
  }
  if (stage === "ui") {
    const expandedUi = expandBoUiStages(lc);
    if (expandedUi) {
      const uiStages = list.filter((p) => isUiStage(p));
      if (!expandedUi.usedVirtualSplit || !uiStages.every((p) => p.trangThaiCD === "hoan_thanh")) {
        return [expandedUi.uiAo, expandedUi.uiQuan];
      }
    }
    return list.filter((p) => isUiStage(p));
  }
  if (stage === "dong-goi") {
    return list.filter((p) => p.id === "dong_goi" || p.tenCongDoan?.toLowerCase().includes("đóng gói"));
  }
  if (stage === "hoan-thien") {
    return list.filter((p) => productionStageRank(p) >= 6);
  }
  return [];
}

/**
 * Tổng hợp tiến độ đã nhập SL theo từng màu cho 1 lệnh cắt ở khâu hiện tại.
 */
export function computeStageColorEntryProgress(args: {
  lc: LenhCat;
  stage: string;
  checkPCs?: CongDoanItem[];
}): StageColorProgressSummary {
  const { lc, stage, checkPCs } = args;
  const dsMau = Array.isArray(lc.dsMau) ? lc.dsMau : [];
  const targetPCs = resolveTargetPCs(lc, stage, checkPCs);
  const isQcMode = stage === "qc";

  const perColor: StageColorProgressItem[] = dsMau.map((mau, mauIdx) => {
    const ten = (mau.ten || "").trim() || `Màu #${mauIdx + 1}`;
    if (targetPCs.length === 0) {
      return {
        mauIdx,
        ten,
        entered: false,
        partial: false,
        fromPrevStageOnly: false,
        totalDat: 0,
        totalNhan: 0,
        totalLoi: 0,
        savedStageCount: 0,
        expectedStageCount: 0,
      };
    }

    const states = targetPCs.map((pc) =>
      getStageCardSavedState({
        pc,
        mau,
        mauIdx,
        tenMau: mau.ten || "",
        isQcMode,
      })
    );
    const savedStageCount = states.filter((s) => s.saved).length;
    const expectedStageCount = targetPCs.length;
    const entered = savedStageCount === expectedStageCount;
    const partial = savedStageCount > 0 && savedStageCount < expectedStageCount;
    const fromPrevStageOnly = !entered && !partial && states.some((s) => s.fromPrevStageOnly);

    const relevantStates = savedStageCount > 0 ? states.filter((s) => s.saved) : states;
    const totalDat = relevantStates.reduce((sum, s) => sum + s.soLuongDat, 0);
    const totalNhan = relevantStates.reduce((sum, s) => sum + s.soLuongNhan, 0);
    const totalLoi = relevantStates.reduce((sum, s) => sum + s.soLuongLoi, 0);

    return {
      mauIdx,
      ten,
      entered,
      partial,
      fromPrevStageOnly,
      totalDat,
      totalNhan,
      totalLoi,
      savedStageCount,
      expectedStageCount,
    };
  });

  const totalColors = dsMau.length;
  const enteredColorsCount = perColor.filter((item) => item.entered).length;
  const partialColorsCount = perColor.filter((item) => item.partial).length;
  const firstUnenteredIdx = perColor.findIndex((item) => !item.entered);
  const status: StageColorProgressStatus =
    totalColors === 0 || (enteredColorsCount === 0 && partialColorsCount === 0)
      ? "none"
      : enteredColorsCount === totalColors
      ? "complete"
      : "partial";

  return {
    totalColors,
    enteredColorsCount,
    partialColorsCount,
    status,
    firstUnenteredIdx,
    perColor,
  };
}
