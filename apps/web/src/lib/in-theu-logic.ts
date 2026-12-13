import type { ChiTietMauCongDoan } from "./data/cong-doan-helper";
import type {
  CongDoanItem,
  LenhCat,
  MauVai,
  TrangThaiCongDoan,
} from "./data/lenh-cat-store";
import { resolveInTheuCellState } from "./in-theu-display";
import { isCuttingStage, isInTheuStage } from "./production-stage-order";
import { computeToCatMetrics } from "./to-cat-logic";

export type InTheuQuickFilterKey =
  | "ALL"
  | "cho_nhan"
  | "dang_lam"
  | "san_sang_chuyen"
  | "thieu_mau_in";

/**
 * Chuẩn hóa trạng thái khâu In/Thêu:
 * Nếu `pc.trangThaiCD` còn trống (`undefined` hoặc `"chua_bat_dau"`), chỉ trả về
 * `"hoan_thanh"` khi `lc.trangThai === "HoanThanh"`, còn lại luôn là `"cho_giao"`
 * (tuyệt đối không tự suy diễn thành `"dang_lam"` chỉ vì `lc.trangThai === "DangCat"`).
 */
export function resolveInTheuStageStatus(
  lc: Pick<LenhCat, "trangThai">,
  pc?: Pick<CongDoanItem, "trangThaiCD"> | null
): TrangThaiCongDoan {
  if (lc.trangThai === "HoanThanh") return "hoan_thanh";
  const rawTT = pc?.trangThaiCD as TrangThaiCongDoan | undefined;
  if (
    rawTT === "dang_lam" ||
    rawTT === "hoan_thanh" ||
    rawTT === "cho_qc" ||
    rawTT === "co_loi" ||
    rawTT === "cho_giao"
  ) {
    return rawTT;
  }
  return "cho_giao";
}

/**
 * Trạng thái tổng hợp cho trường hợp 1 lệnh có nhiều nhánh In/Thêu song song (vd: In + Thêu).
 */
export function resolveOverallInTheuStatus(
  lc: Pick<LenhCat, "trangThai">,
  intdPCs: CongDoanItem[]
): TrangThaiCongDoan {
  if (!intdPCs || intdPCs.length === 0) return "cho_giao";
  const statuses = intdPCs.map((pc) => resolveInTheuStageStatus(lc, pc));
  if (statuses.some((s) => s === "co_loi")) return "co_loi";
  if (statuses.every((s) => s === "hoan_thanh")) return "hoan_thanh";
  if (statuses.some((s) => s === "dang_lam")) return "dang_lam";
  if (statuses.some((s) => s === "cho_qc")) return "cho_qc";
  return "cho_giao";
}

/**
 * Chọn khâu In/Thêu đại diện để hiển thị ở bảng (ưu tiên khâu chưa hoàn thành).
 */
export function pickPrimaryInTheuPC(
  lc: Pick<LenhCat, "trangThai">,
  intdPCs: CongDoanItem[]
): CongDoanItem | undefined {
  if (!intdPCs || intdPCs.length === 0) return undefined;
  return (
    intdPCs.find((pc) => resolveInTheuStageStatus(lc, pc) !== "hoan_thanh") ||
    intdPCs[0]
  );
}

/**
 * Chỉ lệnh đã qua trạng thái Bản nháp / Chưa chuyển tiếp mới được phép vào Tổ In/Thêu.
 */
export function isOrderEligibleForInTheu(
  lc: Pick<LenhCat, "daAn" | "trangThai">
): boolean {
  if (lc.daAn) return false;
  if (!lc.trangThai || lc.trangThai === "Nhap" || lc.trangThai === "DaTao") {
    return false;
  }
  return true;
}

/**
 * Tìm dòng khai báo theo màu ưu tiên khớp `mauIdx` trước, sau đó mới fallback theo tên màu.
 */
export function findColorEntryByIdxOrName<
  T extends { mau?: string; mauIdx?: number }
>(chiTietList: T[] | undefined, mauIdx: number, tenMau?: string | null): T | undefined {
  const list = Array.isArray(chiTietList) ? chiTietList : [];
  if (mauIdx >= 0) {
    const byIdx = list.find(
      (c) => typeof c.mauIdx === "number" && c.mauIdx === mauIdx
    );
    if (byIdx) return byIdx;
  }
  const cleanName = (tenMau || "").trim();
  if (cleanName) {
    return list.find(
      (c) => typeof c.mauIdx !== "number" && (c.mau || "").trim() === cleanName
    );
  }
  return undefined;
}

function scalePlanSizesToTarget(
  planSizes: Array<{ size: string; sl?: number }>,
  targetQty: number
): { size: string; sl: number }[] {
  const clean = planSizes.map((s) => ({ size: s.size, sl: Number(s.sl) || 0 }));
  const total = clean.reduce((sum, s) => sum + s.sl, 0);
  if (clean.length === 0 || total <= 0) return clean.map((s) => ({ size: s.size, sl: 0 }));
  if (total === targetQty) return clean;
  const exact = clean.map((s) => (s.sl / total) * targetQty);
  const floored = exact.map((v) => Math.floor(v));
  let remainder = targetQty - floored.reduce((a, b) => a + b, 0);
  const byFraction = exact
    .map((v, idx) => ({ idx, frac: v - floored[idx] }))
    .sort((a, b) => b.frac - a.frac);
  for (let i = 0; i < byFraction.length && remainder > 0; i++) {
    floored[byFraction[i].idx] += 1;
    remainder -= 1;
  }
  return clean.map((s, idx) => ({ size: s.size, sl: floored[idx] }));
}

export type InTheuCutCascadeSource = "cut_sizes" | "cut_total" | "planned" | "none";

/**
 * Auto-Cascade từ Tổ Cắt sang Tổ In/Thêu ("Lấy bằng số lượng cắt"):
 * - Mặc định (`allowPlanFallback = false`): chỉ lấy từ số liệu Tổ Cắt thật (`tyLeSizeChiTiet` / `chiTietMau` / `slThucTe`),
 *   tuyệt đối không tự điền `phanBoSize` khi mở màu mới để giữ nguyên quy trình Single Source of Truth.
 * - Khi bấm nút "Lấy bằng SL Cắt" (`allowPlanFallback = true`): nếu màu mới chỉnh/thêm trong Lệnh cắt chưa có SL Tổ Cắt thật,
 *   cho phép lấy theo `phanBoSize` / `slDuKien` từ Lệnh cắt.
 */
export function buildInTheuInitialInputsFromCut(args: {
  lc: Pick<LenhCat, "phanCong">;
  mau: MauVai;
  mauIdx: number;
  pc: CongDoanItem;
  templateSizes: { size: string; sl?: number }[];
  allowPlanFallback?: boolean;
}): {
  slNhan: number;
  sizes: { size: string; sl: number }[];
  cascadedFromCut: boolean;
  source: InTheuCutCascadeSource;
} {
  const { lc, mau, mauIdx, pc, templateSizes, allowPlanFallback = false } = args;
  const zeroSizes = templateSizes.map((s) => ({ size: s.size, sl: 0 }));

  if (!isInTheuStage(pc)) {
    return { slNhan: 0, sizes: zeroSizes, cascadedFromCut: false, source: "none" };
  }

  const cutStages = (lc.phanCong || []).filter((s) => isCuttingStage(s));
  const candidateKeys = [
    ...cutStages.map((s) => s.id),
    "cat",
    ...Object.keys(mau.tyLeSizeChiTiet || {}).filter((k) =>
      k.toLowerCase().includes("cat")
    ),
  ];

  for (const key of candidateKeys) {
    if (!key) continue;
    const catSizes = mau.tyLeSizeChiTiet?.[key];
    if (Array.isArray(catSizes) && catSizes.length > 0) {
      const sum = catSizes.reduce((s, r) => s + (Number(r?.sl) || 0), 0);
      if (sum > 0) {
        return {
          slNhan: sum,
          sizes: catSizes.map((r) => ({ size: r.size, sl: Number(r?.sl) || 0 })),
          cascadedFromCut: true,
          source: "cut_sizes",
        };
      }
    }
  }

  const isQuan = pc.id.includes("quan") || pc.tenCongDoan?.toLowerCase().includes("quần");
  const planSizes =
    isQuan && Array.isArray(mau.phanBoSizeQuan) && mau.phanBoSizeQuan.length > 0
      ? mau.phanBoSizeQuan
      : Array.isArray(mau.phanBoSize) && mau.phanBoSize.length > 0
      ? mau.phanBoSize
      : templateSizes;

  for (const cutStage of cutStages) {
    const ct = findColorEntryByIdxOrName(
      cutStage.chiTietMau,
      mauIdx,
      mau.ten
    );
    const dat = Number(ct?.soLuongDat) || 0;
    if (dat > 0) {
      const scaled = scalePlanSizesToTarget(planSizes, dat);
      return {
        slNhan: dat,
        sizes: scaled.some((s) => s.sl > 0) ? scaled : zeroSizes,
        cascadedFromCut: false,
        source: "cut_total",
      };
    }
  }

  const fallbackMauTT = Number(mau.slThucTe) || 0;
  if (fallbackMauTT > 0) {
    const scaled = scalePlanSizesToTarget(planSizes, fallbackMauTT);
    return {
      slNhan: fallbackMauTT,
      sizes: scaled.some((s) => s.sl > 0) ? scaled : zeroSizes,
      cascadedFromCut: false,
      source: "cut_total",
    };
  }

  if (allowPlanFallback) {
    const planSum = planSizes.reduce((s, r) => s + (Number(r?.sl) || 0), 0);
    if (planSum > 0) {
      return {
        slNhan: planSum,
        sizes: planSizes.map((r) => ({ size: r.size, sl: Number(r?.sl) || 0 })),
        cascadedFromCut: false,
        source: "planned",
      };
    }
    const slDuKien = Number(mau.slDuKien) || 0;
    if (slDuKien > 0) {
      return {
        slNhan: slDuKien,
        sizes: zeroSizes,
        cascadedFromCut: false,
        source: "planned",
      };
    }
  }

  return { slNhan: 0, sizes: zeroSizes, cascadedFromCut: false, source: "none" };
}

/**
 * Cảnh báo khi Tổ Cắt chuyển tiếp sang In/Thêu mà lệnh đang thiếu mẫu In/Thêu hoặc thiếu tên màu.
 */
export function buildForwardToInTheuWarning(
  lc: Pick<
    LenhCat,
    | "id"
    | "dsMau"
    | "phanCong"
    | "tongSL"
    | "tongSLThucTe"
    | "hinhMauInTheu"
    | "fileGocInTheu"
    | "ghiChuInTheu"
  >,
  nextStages: CongDoanItem[]
): string | null {
  if (!nextStages.some((s) => isInTheuStage(s))) return null;
  const warnings: string[] = [];
  const inTheuState = resolveInTheuCellState(lc);
  if (inTheuState.status === "missing_logo") {
    warnings.push("chưa có hình mẫu In/Thêu (In/Thêu · Chưa có mẫu)");
  }
  const catMetrics = computeToCatMetrics(lc);
  if (catMetrics.emptyColorNamesCount > 0) {
    warnings.push(`còn ${catMetrics.emptyColorNamesCount} màu chưa đặt tên màu`);
  }
  if (warnings.length === 0) return null;
  return (
    `Cảnh báo lệnh ${lc.id}: ${warnings.join(" và ")}.\n` +
    `Xưởng In/Thêu có thể bị nhầm mẫu hoặc nhầm màu khi nhận hàng.\n` +
    `Anh có chắc chắn muốn chuyển sang In/Thêu ngay không?`
  );
}

/**
 * Tính tổng SL Đạt / Lỗi của các khâu In/Thêu thuộc 1 lệnh.
 * Nếu lệnh có 2 nhánh song song (vd: In + Thêu), lấy bottleneck (min Đạt) và tổng lỗi thực tế để phản ánh đúng tiến độ bàn giao cho Tổ May.
 */
export function computeInTheuMetrics(
  lc: LenhCat,
  intdPCs: CongDoanItem[]
): {
  slHoanThanh: number;
  slLoi: number;
  tt: TrangThaiCongDoan;
  hasMissingLogo: boolean;
  emptyColorNamesCount: number;
} {
  const tt = resolveOverallInTheuStatus(lc, intdPCs);
  const inTheuState = resolveInTheuCellState(lc);
  const catMetrics = computeToCatMetrics(lc);

  const stageOutputs = intdPCs.map((pc) => {
    const chiTiet = Array.isArray(pc.chiTietMau) ? pc.chiTietMau : [];
    const ctDat = chiTiet.reduce((s, c) => s + (Number(c.soLuongDat) || 0), 0);
    const ctLoi = chiTiet.reduce((s, c) => s + (Number(c.soLuongLoi) || 0), 0);
    const dat =
      typeof pc.soLuongHoanThanh === "number" && pc.soLuongHoanThanh > 0
        ? pc.soLuongHoanThanh
        : ctDat > 0
          ? ctDat
          : resolveInTheuStageStatus(lc, pc) === "hoan_thanh"
            ? pc.soLuong || catMetrics.slCatThucTe || lc.tongSL
            : 0;
    const loi =
      typeof pc.soLuongLoi === "number" && pc.soLuongLoi > 0
        ? pc.soLuongLoi
        : ctLoi;
    return { dat, loi };
  });

  const nonZeroDat = stageOutputs.map((o) => o.dat).filter((d) => d > 0);
  const slHoanThanh =
    stageOutputs.length <= 1
      ? stageOutputs[0]?.dat || 0
      : nonZeroDat.length === stageOutputs.length
        ? Math.min(...nonZeroDat)
        : stageOutputs.reduce((s, o) => s + o.dat, 0) > 0
          ? Math.min(...stageOutputs.map((o) => o.dat))
          : 0;

  const slLoi = stageOutputs.reduce((s, o) => s + o.loi, 0);

  return {
    slHoanThanh,
    slLoi,
    tt,
    hasMissingLogo: inTheuState.status === "missing_logo",
    emptyColorNamesCount: catMetrics.emptyColorNamesCount,
  };
}

export function matchesInTheuQuickFilter(
  filter: InTheuQuickFilterKey,
  params: {
    tt: TrangThaiCongDoan;
    canTransfer: boolean;
    hasMissingLogo: boolean;
  }
): boolean {
  if (filter === "ALL") return true;
  if (filter === "cho_nhan") return params.tt === "cho_giao";
  if (filter === "san_sang_chuyen")
    return params.tt === "dang_lam" && params.canTransfer;
  if (filter === "dang_lam")
    return params.tt === "dang_lam" && !params.canTransfer;
  if (filter === "thieu_mau_in") return params.hasMissingLogo;
  return true;
}

export type { ChiTietMauCongDoan };
