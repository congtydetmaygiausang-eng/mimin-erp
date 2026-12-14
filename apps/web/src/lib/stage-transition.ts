import type { CongDoanItem, LenhCat, MauVai, TrangThaiCongDoan } from "./data/lenh-cat-store";
import {
  congDoanKeTiep,
  congDoanTienQuyet,
  congDoanTruoc,
  laHangBo,
  sanSangChoCongDoan,
  soLuongDatCuaCongDoan,
  tongHopChuyenKhauTheoMau,
  tranSoLuong,
  type CongDoanKeTiepResult,
  type KetQuaChuyenKhauTheoMau,
} from "./data/cong-doan-helper";
import { findColorEntryByIdxOrName } from "./in-theu-logic";
import { isCuttingStage, productionStageRank } from "./production-stage-order";
import { applyStageColorEntries, type StageColorEntry } from "./stage-color-input";
import { computeToCatMetrics } from "./to-cat-logic";

export interface StageTransferPlan {
  ok: boolean;
  error?: string;
  cancelled?: boolean;
  summary: KetQuaChuyenKhauTheoMau;
  nextInfo: CongDoanKeTiepResult;
  patchData?: {
    trangThaiCD: TrangThaiCongDoan;
    soLuongHoanThanh: number;
    soLuongDatCuoi: number;
    soLuongLoi: number;
    chiTietMau: NonNullable<CongDoanItem["chiTietMau"]>;
    thanhTien: number;
    conLai: number;
    catChiTiet?: any;
    lichSuNhapSL: {
      ngay: string;
      nguoiNhap?: string;
      soLuong: number;
      loai: "hoan_thanh";
      ghiChu: string;
    }[];
  };
}

/**
 * Chuẩn bị dữ liệu chuyển khâu chuẩn cho mọi công đoạn (Tổ Cắt -> In/Thêu -> Tổ May -> Khuy nút -> Tổ Ủi -> Đóng gói).
 * - Đủ màu & đủ SL: ghi nhận SL Đạt, SL Lỗi = 0 và chuyển sang khâu kế tiếp thực có trong lệnh cắt.
 * - Đủ màu nhưng SL Đạt < SL Nhận (hoặc thiếu màu đã được xác nhận): ghi nhận phần thiếu vào soLuongLoi của khâu hiện tại và chuyển khâu.
 */
export function prepareStageTransfer(options: {
  lc: LenhCat;
  pc: CongDoanItem;
  nextStatus?: TrangThaiCongDoan;
  forceRecordMissingAsDefect?: boolean;
  userName?: string;
  confirmFn?: (message: string) => boolean;
}): StageTransferPlan {
  const { lc, pc, nextStatus = "hoan_thanh", forceRecordMissingAsDefect = false, userName, confirmFn } = options;
  const nextInfo = congDoanKeTiep(lc, pc);
  const summary = tongHopChuyenKhauTheoMau(lc, pc);

  if (!summary.ok) {
    return {
      ok: false,
      error: summary.loi || "Chưa đủ dữ liệu số lượng để chuyển khâu.",
      summary,
      nextInfo,
    };
  }

  if (!forceRecordMissingAsDefect && !summary.daNhapDuMau) {
    const promptMsg =
      `Còn ${summary.mauChuaNhap.length} màu chưa nhập (${summary.mauChuaNhap.join(", ")}).\n` +
      `Nếu chuyển khâu ngay sang [${nextInfo.label}], phần chưa nhập sẽ được ghi nhận là LỖI (${summary.slLoi.toLocaleString("vi-VN")} SP) của khâu này.\n` +
      `Anh có chắc muốn chuyển khâu không?`;
    if (confirmFn && !confirmFn(promptMsg)) {
      return {
        ok: false,
        cancelled: true,
        summary,
        nextInfo,
      };
    }
  }

  const today = new Date().toISOString().slice(0, 10);
  const donGia = Number(pc.donGia) || 0;
  const thanhTien = summary.slDat * donGia;
  const daThanhToan = Number(pc.daThanhToan) || 0;

  const isCat = isCuttingStage(pc);
  const nextCatChiTiet = isCat
    ? {
        nhanLieu: "hoan_thanh",
        traiVai: "hoan_thanh",
        catHang: "hoan_thanh",
        epNhan: "hoan_thanh",
        epKeo: (pc as any)?.catChiTiet?.epKeo || "khong_can",
      }
    : undefined;

  return {
    ok: true,
    summary,
    nextInfo,
    patchData: {
      trangThaiCD: nextStatus,
      soLuongHoanThanh: summary.slDat,
      soLuongDatCuoi: summary.slDat,
      soLuongLoi: summary.slLoi,
      chiTietMau: summary.chiTietMauDayDu,
      thanhTien,
      conLai: thanhTien - daThanhToan,
      ...(nextCatChiTiet ? { catChiTiet: nextCatChiTiet } : {}),
      lichSuNhapSL: [
        {
          ngay: today,
          nguoiNhap: userName,
          soLuong: summary.slDat,
          loai: "hoan_thanh",
          ghiChu: `Chuyển → ${nextInfo.label} (Đạt ${summary.slDat}${summary.slLoi > 0 ? `, Lỗi ${summary.slLoi}` : ""})`,
        },
      ],
    },
  };
}

/**
 * Kiểm tra toàn bộ khâu kế tiếp thực tế của `pc` (theo thứ tự quy trình, không phụ thuộc vị trí mảng)
 * đã bắt đầu nhận việc hay chưa, để cho phép Sửa SL an toàn.
 */
export function isNextStageNotStarted(lc: LenhCat, pc: CongDoanItem): boolean {
  const nextStages = congDoanKeTiep(lc, pc).stages;
  if (!nextStages || nextStages.length === 0) return true;
  return nextStages.every(
    (s) => !s.trangThaiCD || s.trangThaiCD === "cho_giao" || s.trangThaiCD === "chua_bat_dau"
  );
}

/**
 * Điều kiện hiển thị nút "Chuyển" trên bảng StageWorkList / LenhCatTableView:
 * Dùng chung 1 nguồn chân lý, hỗ trợ rẽ nhánh song song ở cả In/Thêu lẫn Tổ May.
 */
export function canStageTransferReady(args: {
  lc: LenhCat;
  stage: string;
  tt: TrangThaiCongDoan;
  checkPCs?: CongDoanItem[] | null;
}): boolean {
  const { lc, stage, tt, checkPCs } = args;
  if (stage === "lenh-cat" || stage === "hoan-thien" || !checkPCs || checkPCs.length === 0) {
    return false;
  }

  if (stage === "qc") {
    if (tt === "hoan_thanh") return false;
    if (laHangBo(lc) || checkPCs.length > 1) {
      if (checkPCs.length < 2) return false;
      const allDelivered = checkPCs.every(
        (p) => p.trangThaiCD === "cho_qc" || p.trangThaiCD === "hoan_thanh"
      );
      if (allDelivered) {
        return checkPCs.every((p) => {
          const sum = tongHopChuyenKhauTheoMau(lc, p);
          return sum.ok && sum.daNhapDuMau;
        });
      }
      // Hàng Bộ về 1 vế trước (VD: Quần cho_qc, Áo đang may): cho QC kiểm xong vế đã về
      return checkPCs.some((p) => {
        if (p.trangThaiCD !== "cho_qc" && p.trangThaiCD !== "co_loi") return false;
        const sum = tongHopChuyenKhauTheoMau(lc, p);
        return sum.ok && sum.daNhapDuMau;
      });
    }
    return checkPCs.every((p) => {
      const sum = tongHopChuyenKhauTheoMau(lc, p);
      return sum.ok && sum.daNhapDuMau;
    });
  }

  if (tt !== "dang_lam") return false;

  if (stage === "may") {
    return checkPCs.some((p) => {
      if (!sanSangChoCongDoan(lc, p) || p.trangThaiCD !== "dang_lam") return false;
      const sum = tongHopChuyenKhauTheoMau(lc, p);
      return sum.ok && sum.daNhapDuMau;
    });
  }

  if ((stage === "in-theu" || stage === "ui") && checkPCs.length > 1) {
    return checkPCs.some((p) => {
      if (p.trangThaiCD !== "dang_lam") return false;
      const sum = tongHopChuyenKhauTheoMau(lc, p);
      return sum.ok && sum.daNhapDuMau;
    });
  }

  return checkPCs.every((p) => {
    const sum = tongHopChuyenKhauTheoMau(lc, p);
    return sum.ok && sum.daNhapDuMau;
  });
}

function collectSizeMapsFromStages(
  stages: CongDoanItem[],
  mau: MauVai,
): Array<Record<string, number>> {
  const maps: Array<Record<string, number>> = [];
  for (const st of stages) {
    const prevSizes = mau.tyLeSizeChiTiet?.[st.id];
    if (Array.isArray(prevSizes) && prevSizes.length > 0) {
      const sum = prevSizes.reduce((s, r) => s + (Number(r?.sl) || 0), 0);
      if (sum > 0) {
        const map: Record<string, number> = {};
        for (const r of prevSizes) {
          map[r.size] = Number(r?.sl) || 0;
        }
        maps.push(map);
      }
    }
  }
  return maps;
}

function collectDatCountsFromStages(
  stages: CongDoanItem[],
  mau: MauVai,
  mauIdx: number,
): number[] {
  const counts: number[] = [];
  for (const st of stages) {
    const ct = findColorEntryByIdxOrName(st.chiTietMau, mauIdx, mau.ten);
    if (ct && Number(ct.soLuongDat) > 0) {
      counts.push(Number(ct.soLuongDat));
    }
  }
  return counts;
}

/**
 * Lấy số lượng nhận và tỷ lệ size gợi ý cho mọi công đoạn sau Cắt
 * (In/Thêu, Tổ May, Khuy nút, Tổ Ủi, Đóng gói nhập kho):
 * - Ưu tiên khâu tiền quyết trực tiếp qua `congDoanTienQuyet` (ghép min theo size nếu có nhánh song song như May Áo + May Quần).
 * - Nếu khâu tiền quyết chỉ có tổng Đạt theo màu (`chiTietMau`), lấy `slNhan` theo số đó.
 * - Nếu khâu liền trước chưa nhập liệu, lùi về các khâu rank thấp hơn gần nhất có số liệu thật; KHÔNG fallback về `phanBoSize` kế hoạch.
 */
export function buildDownstreamInitialInputsFromPrereq(args: {
  lc: LenhCat;
  mau: MauVai;
  mauIdx: number;
  pc: CongDoanItem;
  templateSizes: { size: string; sl?: number }[];
}): {
  slNhan: number;
  sizes: { size: string; sl: number }[];
} {
  const { lc, mau, mauIdx, pc, templateSizes } = args;
  const zeroSizes = () => templateSizes.map((s) => ({ size: s.size, sl: 0 }));

  const prereqs = congDoanTienQuyet(lc, pc);
  const directSizeMaps = collectSizeMapsFromStages(prereqs, mau);
  if (directSizeMaps.length > 0) {
    const sizes = templateSizes.map((s) => ({
      size: s.size,
      sl: Math.min(...directSizeMaps.map((m) => m[s.size] ?? 0)),
    }));
    const slNhan = sizes.reduce((sum, r) => sum + r.sl, 0);
    return { slNhan, sizes };
  }

  const directCounts = collectDatCountsFromStages(prereqs, mau, mauIdx);
  if (directCounts.length > 0) {
    return {
      slNhan: Math.min(...directCounts),
      sizes: zeroSizes(),
    };
  }

  const targetRank = productionStageRank(pc);
  const earlierStages = (lc.phanCong || [])
    .filter((s) => s.id !== pc.id && productionStageRank(s) < targetRank);
  const ranksDesc = Array.from(new Set(earlierStages.map(productionStageRank))).sort((a, b) => b - a);

  for (const r of ranksDesc) {
    const atRank = earlierStages.filter((s) => productionStageRank(s) === r);
    const rankSizeMaps = collectSizeMapsFromStages(atRank, mau);
    if (rankSizeMaps.length > 0) {
      const sizes = templateSizes.map((s) => ({
        size: s.size,
        sl: Math.min(...rankSizeMaps.map((m) => m[s.size] ?? 0)),
      }));
      return {
        slNhan: sizes.reduce((sum, row) => sum + row.sl, 0),
        sizes,
      };
    }
    const rankCounts = collectDatCountsFromStages(atRank, mau, mauIdx);
    if (rankCounts.length > 0) {
      return {
        slNhan: Math.min(...rankCounts),
        sizes: zeroSizes(),
      };
    }
  }

  return {
    slNhan: Number(mau.slThucTe) || 0,
    sizes: zeroSizes(),
  };
}

/**
 * Lấy số lượng nhận từng size cho Tổ May từ khâu tiền quyết (In/Thêu tương ứng hoặc Cắt):
 * Với Set Bộ có `in_theu_ao`, May áo lấy từ In Áo còn May quần lấy thẳng từ Cắt.
 * Nếu có nhiều khâu tiền quyết song song (vd: In + Thêu), lấy giá trị min từng size.
 */
export function buildMayInitialInputsFromPrereq(args: {
  lc: LenhCat;
  mau: MauVai;
  mauIdx: number;
  pc: CongDoanItem;
  templateSizes: { size: string; sl?: number }[];
}): {
  slNhan: number;
  sizes: { size: string; sl: number }[];
} {
  return buildDownstreamInitialInputsFromPrereq(args);
}

export interface StageColorEditState {
  editable: boolean;
  mode: "normal" | "supplement_missing" | "locked_done" | "locked_downstream";
  isMissingOnStage: boolean;
  downstreamEnteredColor: boolean;
  lockedReason?: string;
}

export interface StageMissingSupplementInfo {
  count: number;
  missingIndices: number[];
  firstMissingIdx: number;
  missingColorNames: string[];
}

function sumStageColorSizes(sizes?: Array<{ size: string; sl?: number }>): number {
  if (!Array.isArray(sizes)) return 0;
  return sizes.reduce((sum, r) => sum + (Number(r?.sl) || 0), 0);
}

/**
 * Kiểm tra khâu kế tiếp của `pc` đã chốt lệnh (`cho_qc` / `hoan_thanh`) hoặc đã có số liệu riêng cho màu `mauIdx`.
 * Nếu màu này khâu sau ĐÃ chạy/nhập -> giữ khóa bảo vệ ở khâu trước để không làm lệch dữ liệu đang may/kiểm.
 */
export function hasDownstreamStageEnteredColor(
  lc: LenhCat,
  pc: CongDoanItem,
  mau: MauVai,
  mauIdx: number
): boolean {
  const nextStages = congDoanKeTiep(lc, pc).stages;
  if (!nextStages || nextStages.length === 0) return false;
  const tenMau = mau?.ten || "";
  return nextStages.some((nextPc) => {
    if (nextPc.trangThaiCD === "hoan_thanh" || nextPc.trangThaiCD === "cho_qc") {
      return true;
    }
    const nextEntry = findColorEntryByIdxOrName(
      nextPc.chiTietMau as Array<{ mau?: string; mauIdx?: number; soLuongDat?: number; qcSaved?: boolean }> | undefined,
      mauIdx,
      tenMau
    );
    if (nextEntry && ((Number(nextEntry.soLuongDat) || 0) > 0 || Boolean(nextEntry.qcSaved))) {
      return true;
    }
    if (sumStageColorSizes(mau?.tyLeSizeChiTiet?.[nextPc.id]) > 0) {
      return true;
    }
    return false;
  });
}

/**
 * Xác định màu `mauIdx` ở công đoạn `pc` đang bị thiếu (chưa có entry hoặc số lượng Đạt bằng 0).
 */
export function isColorMissingOrZeroOnStage(
  pc: CongDoanItem,
  mau: MauVai,
  mauIdx: number
): boolean {
  const entry = findColorEntryByIdxOrName(
    pc?.chiTietMau as Array<{ mau?: string; mauIdx?: number; soLuongDat?: number }> | undefined,
    mauIdx,
    mau?.ten || ""
  );
  if (entry) {
    return (Number(entry.soLuongDat) || 0) === 0;
  }
  if (isCuttingStage(pc)) {
    const sizeSum = sumStageColorSizes(mau?.tyLeSizeChiTiet?.[pc.id || "cat"]);
    const slThucTe = Number(mau?.slThucTe) || 0;
    return sizeSum === 0 && slThucTe === 0;
  }
  return true;
}

export function isDownstreamStageClosed(lc: LenhCat, pc: CongDoanItem): boolean {
  const nextStages = congDoanKeTiep(lc, pc).stages;
  if (!nextStages || nextStages.length === 0) return false;
  return nextStages.some(
    (nextPc) => nextPc.trangThaiCD === "hoan_thanh" || nextPc.trangThaiCD === "cho_qc"
  );
}

/**
 * Phương án 1: Cho phép mở nhập bổ sung RIÊNG cho màu chưa có số lượng (0 Đạt) ở khâu đã `hoan_thanh`,
 * miễn là khâu sau chưa chốt lệnh (`cho_qc` / `hoan_thanh`); giữ khóa bảo vệ với các màu đã có SL mà khâu sau đang chạy.
 */
export function getStageColorEditState(args: {
  lc: LenhCat;
  pc: CongDoanItem;
  mau: MauVai;
  mauIdx: number;
}): StageColorEditState {
  const { lc, pc, mau, mauIdx } = args;
  const isMissingOnStage = isColorMissingOrZeroOnStage(pc, mau, mauIdx);
  const downstreamEnteredColor = hasDownstreamStageEnteredColor(lc, pc, mau, mauIdx);
  const downstreamClosed = isDownstreamStageClosed(lc, pc);

  if (pc.trangThaiCD !== "hoan_thanh") {
    return {
      editable: true,
      mode: "normal",
      isMissingOnStage,
      downstreamEnteredColor,
    };
  }

  if (isMissingOnStage && !downstreamClosed) {
    return {
      editable: true,
      mode: "supplement_missing",
      isMissingOnStage: true,
      downstreamEnteredColor,
    };
  }

  if (downstreamEnteredColor || downstreamClosed) {
    return {
      editable: false,
      mode: "locked_downstream",
      isMissingOnStage,
      downstreamEnteredColor: true,
      lockedReason: "Khâu sau đã nhập hoặc đã chốt số liệu cho màu này nên hệ thống giữ khóa bảo vệ.",
    };
  }

  return {
    editable: false,
    mode: "locked_done",
    isMissingOnStage,
    downstreamEnteredColor: false,
    lockedReason: "Khâu này đã hoàn thành. Bấm \"✏️ Sửa SL\" nếu khâu sau chưa bắt đầu.",
  };
}

export function getSupplementableMissingColorIndices(
  lc: LenhCat,
  pc: CongDoanItem
): number[] {
  if (pc.trangThaiCD !== "hoan_thanh") return [];
  const dsMau = Array.isArray(lc?.dsMau) ? lc.dsMau : [];
  const indices: number[] = [];
  for (let i = 0; i < dsMau.length; i++) {
    const mau = dsMau[i];
    if (!mau) continue;
    const state = getStageColorEditState({ lc, pc, mau, mauIdx: i });
    if (state.mode === "supplement_missing") {
      indices.push(i);
    }
  }
  return indices;
}

export function getStageMissingSupplementInfo(
  lc: LenhCat,
  checkPCs?: CongDoanItem[] | null
): StageMissingSupplementInfo {
  const dsMau = Array.isArray(lc?.dsMau) ? lc.dsMau : [];
  const pcs = (checkPCs || []).filter((pc) => pc.trangThaiCD === "hoan_thanh");
  if (pcs.length === 0 || dsMau.length === 0) {
    return { count: 0, missingIndices: [], firstMissingIdx: -1, missingColorNames: [] };
  }
  const indexSet = new Set<number>();
  for (const pc of pcs) {
    for (const idx of getSupplementableMissingColorIndices(lc, pc)) {
      indexSet.add(idx);
    }
  }
  const missingIndices = Array.from(indexSet).sort((a, b) => a - b);
  return {
    count: missingIndices.length,
    missingIndices,
    firstMissingIdx: missingIndices.length > 0 ? missingIndices[0]! : -1,
    missingColorNames: missingIndices.map((idx) => (dsMau[idx]?.ten || "").trim() || `Màu #${idx + 1}`),
  };
}

export function shouldIncludeCompletedPCForColorModal(
  lc: LenhCat,
  pc: CongDoanItem
): boolean {
  return pc.trangThaiCD === "hoan_thanh" && getSupplementableMissingColorIndices(lc, pc).length > 0;
}

export interface StageTransferBlocker {
  blocked: true;
  reason: string;
  pc: CongDoanItem;
  upstreamPC?: CongDoanItem;
  nextLabel: string;
  canAutoSyncMissingUpstream: boolean;
  missingColorIndices: number[];
  missingColorNames: string[];
  upstreamCurrentTotal: number;
  upstreamAfterSyncTotal: number;
  enteredSum: number;
}

/**
 * Phát hiện khi khâu hiện tại đã nhập đủ SL các màu (`Đã nhập X/X`) nhưng chưa hiện nút chuyển khâu
 * do bị chặn bởi quy tắc kiểm tra (phổ biến nhất: khâu trước chưa nhập đủ màu nên trần < SL khâu hiện tại).
 */
export function getStageTransferBlocker(args: {
  lc: LenhCat;
  stage: string;
  tt: TrangThaiCongDoan;
  checkPCs?: CongDoanItem[] | null;
}): StageTransferBlocker | null {
  const { lc, stage, tt, checkPCs } = args;
  if (
    stage === "lenh-cat" ||
    stage === "hoan-thien" ||
    stage === "qc" ||
    tt !== "dang_lam" ||
    !checkPCs ||
    checkPCs.length === 0
  ) {
    return null;
  }
  if (canStageTransferReady({ lc, stage, tt, checkPCs })) return null;

  const dsMau = Array.isArray(lc.dsMau) ? lc.dsMau : [];
  for (const pc of checkPCs) {
    if (!sanSangChoCongDoan(lc, pc) || pc.trangThaiCD !== "dang_lam") continue;
    const sum = tongHopChuyenKhauTheoMau(lc, pc);
    if (!sum.daNhapDuMau || sum.ok) continue;

    const reason = sum.loi || "Chưa đủ điều kiện chuyển khâu.";
    const upstreamPC = congDoanTruoc(lc, pc);
    const nextLabel = congDoanKeTiep(lc, pc).label || "Khâu sau";
    const enteredSum = sum.slDat + sum.slLoi;
    const upstreamCurrentTotal =
      (upstreamPC ? soLuongDatCuaCongDoan(lc, upstreamPC) : null) ??
      tranSoLuong(lc, pc) ??
      0;

    const missingColorIndices: number[] = [];
    const missingColorNames: string[] = [];
    let addedQty = 0;

    if (upstreamPC && upstreamPC.trangThaiCD === "hoan_thanh" && dsMau.length > 0) {
      dsMau.forEach((mau, idx) => {
        if (!isColorMissingOrZeroOnStage(upstreamPC, mau, idx)) return;
        const curEntry = findColorEntryByIdxOrName(pc.chiTietMau, idx, mau.ten || "");
        const curSizesSum = sumStageColorSizes(mau.tyLeSizeChiTiet?.[pc.id]);
        const qty = curEntry
          ? (Number(curEntry.soLuongDat) || 0) + (Number(curEntry.soLuongLoi) || 0)
          : curSizesSum;
        if (qty > 0) {
          missingColorIndices.push(idx);
          missingColorNames.push((mau.ten || "").trim() || `Màu #${idx + 1}`);
          addedQty += qty;
        }
      });
    }

    const upstreamAfterSyncTotal = upstreamCurrentTotal + addedQty;
    const canAutoSyncMissingUpstream =
      Boolean(upstreamPC && upstreamPC.trangThaiCD === "hoan_thanh") &&
      missingColorIndices.length > 0 &&
      upstreamAfterSyncTotal >= enteredSum;

    return {
      blocked: true,
      reason,
      pc,
      upstreamPC,
      nextLabel,
      canAutoSyncMissingUpstream,
      missingColorIndices,
      missingColorNames,
      upstreamCurrentTotal,
      upstreamAfterSyncTotal,
      enteredSum,
    };
  }

  return null;
}

/**
 * Đồng bộ bổ sung các màu còn 0/chưa nhập ở `upstreamPC` (VD: Cắt áo mới nhập 3/5 màu = 648)
 * bằng số lượng thực tế đã nhập ở `currentPC` (VD: Tổ May 5/5 màu = 1080) để nâng trần đúng thực tế.
 */
export function syncMissingUpstreamColorsForTransfer(args: {
  lc: LenhCat;
  upstreamPC: CongDoanItem;
  currentPC: CongDoanItem;
}): LenhCat {
  const { lc, upstreamPC, currentPC } = args;
  const dsMau = Array.isArray(lc.dsMau) ? lc.dsMau : [];
  const entries: StageColorEntry[] = [];
  const updatedSlByIdx = new Map<number, number>();

  dsMau.forEach((mau, idx) => {
    if (!isColorMissingOrZeroOnStage(upstreamPC, mau, idx)) return;
    const curEntry = findColorEntryByIdxOrName(currentPC.chiTietMau, idx, mau.ten || "");
    const curSizes = mau.tyLeSizeChiTiet?.[currentPC.id];
    const sizesCopy =
      Array.isArray(curSizes) && curSizes.length > 0
        ? curSizes.map((r) => ({ size: r.size, sl: Number(r.sl) || 0 }))
        : undefined;
    const sizesSum = sumStageColorSizes(sizesCopy);
    const qty = curEntry
      ? Math.max(
          (Number(curEntry.soLuongDat) || 0) + (Number(curEntry.soLuongLoi) || 0),
          sizesSum
        )
      : sizesSum;
    if (qty <= 0) return;

    updatedSlByIdx.set(idx, qty);
    entries.push({
      pcId: upstreamPC.id,
      mauIdx: idx,
      data: {
        mau: mau.ten || "",
        mauIdx: idx,
        soLuongNhan: qty,
        soLuongDat: qty,
        soLuongLoi: 0,
        ...(sizesCopy ? { sizes: sizesCopy } : {}),
      },
    });
  });

  if (entries.length === 0) return lc;

  const { lc: appliedLc } = applyStageColorEntries(lc, entries);
  if (!isCuttingStage(upstreamPC)) {
    return appliedLc;
  }

  const nextDsMau = (appliedLc.dsMau || []).map((mau, idx) => {
    const added = updatedSlByIdx.get(idx);
    if (added === undefined) return mau;
    return { ...mau, slThucTe: added };
  });
  const catStage = appliedLc.phanCong?.find((p) => p.id === upstreamPC.id) || upstreamPC;
  const metrics = computeToCatMetrics({ ...appliedLc, dsMau: nextDsMau }, catStage);
  return {
    ...appliedLc,
    dsMau: nextDsMau,
    tongSLThucTe: metrics.slCatThucTe,
  };
}
