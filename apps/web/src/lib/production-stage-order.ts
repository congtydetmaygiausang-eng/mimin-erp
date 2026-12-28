import type { CongDoanItem, MauVai } from "./data/lenh-cat-store";

type StageIdentity = Pick<CongDoanItem, "id" | "tenCongDoan">;
const normalize = (value: string) =>
  (value || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d");

const compactId = (id?: string) => normalize(id || "").replace(/[_\s-]/g, "");

export const isCuttingStage = (stage: StageIdentity) => {
  const name = normalize(stage.tenCongDoan || "");
  const id = compactId(stage.id);
  return name.includes("cat") || id.startsWith("cat");
};

export const isInTheuStage = (stage: StageIdentity) => {
  const name = normalize(stage.tenCongDoan || "");
  const id = compactId(stage.id);
  return /\bin\b|theu|intd|dap/.test(name) || /^(in|theu|dap)/.test(id);
};

export const isMayStage = (stage: StageIdentity) => {
  const name = normalize(stage.tenCongDoan || "");
  const id = compactId(stage.id);
  return name.includes("may") || id.startsWith("may");
};

export const isQCStage = (stage: StageIdentity) => {
  const name = normalize(stage.tenCongDoan || "");
  const id = compactId(stage.id);
  return /\bqc\b|kiem tra|kiem hang/.test(name) || id === "qc";
};

export const isKhuyNutStage = (stage: StageIdentity) => {
  const name = normalize(stage.tenCongDoan || "");
  const id = compactId(stage.id);
  return /khuy|nut/.test(name) || id.startsWith("khuy");
};

export const isUiStage = (stage: StageIdentity) => {
  const name = normalize(stage.tenCongDoan || "");
  const id = compactId(stage.id);
  return /\bui\b/.test(name) || id === "ui" || id.startsWith("uiao") || id.startsWith("uiquan");
};

export const isDongGoiStage = (stage: StageIdentity) => {
  const name = normalize(stage.tenCongDoan || "");
  const id = compactId(stage.id);
  return /dong goi|gap|bao bi/.test(name) || id === "donggoi";
};

export const isNhapKhoStage = (stage: StageIdentity) => {
  const name = normalize(stage.tenCongDoan || "");
  const id = compactId(stage.id);
  return name.includes("nhap kho") || id === "nhapkho";
};

export type BoComponentTarget = "ao" | "quan" | "bo";

/**
 * Xác định công đoạn In/Thêu đang áp dụng cho Áo, Quần, hay Nguyên bộ.
 * Với Set Bộ: "Chỉ Áo" (`in_theu_ao`) không chặn nhánh May quần; "Chỉ Quần" (`in_theu_quan`) không chặn May áo.
 */
export function getInTheuTarget(stage?: StageIdentity | null): BoComponentTarget {
  if (!stage) return "bo";
  const id = compactId(stage.id);
  const name = normalize(stage.tenCongDoan || "");
  if (id.endsWith("ao") || (/\bao\b/.test(name) && !/\bquan\b/.test(name) && !/\bbo\b/.test(name))) {
    return "ao";
  }
  if (id.endsWith("quan") || (/\bquan\b/.test(name) && !/\bao\b/.test(name) && !/\bbo\b/.test(name))) {
    return "quan";
  }
  return "bo";
}

export function getInTheuTargetLabel(target: BoComponentTarget): string {
  if (target === "ao") return "Chỉ Áo";
  if (target === "quan") return "Chỉ Quần";
  return "Nguyên bộ";
}

/** Xác định công đoạn May thuộc vế Áo, Quần, hay chung cả Bộ. */
export function getMayComponent(stage?: StageIdentity | null): BoComponentTarget {
  if (!stage || !isMayStage(stage)) return "bo";
  const id = compactId(stage.id);
  const name = normalize(stage.tenCongDoan || "");
  if (id.includes("mayao") || id.endsWith("ao") || (/\bao\b/.test(name) && !/\bquan\b/.test(name))) {
    return "ao";
  }
  if (id.includes("mayquan") || id.endsWith("quan") || (/\bquan\b/.test(name) && !/\bao\b/.test(name))) {
    return "quan";
  }
  return "bo";
}

/** Xác định công đoạn Tổ Ủi thuộc vế Áo, Quần, hay chung cả Bộ. */
export function getUiComponent(stage?: StageIdentity | null): BoComponentTarget {
  if (!stage || !isUiStage(stage)) return "bo";
  const id = compactId(stage.id);
  const name = normalize(stage.tenCongDoan || "");
  if (id.includes("uiao") || id.endsWith("ao") || (/\bao\b/.test(name) && !/\bquan\b/.test(name))) {
    return "ao";
  }
  if (id.includes("uiquan") || id.endsWith("quan") || (/\bquan\b/.test(name) && !/\bao\b/.test(name))) {
    return "quan";
  }
  return "bo";
}

export function resolvePlanSizeRowsForColor(
  mau: Pick<MauVai, "slDuKien" | "slThucTe" | "phanBoSize" | "phanBoSizeQuan">,
  isQuan: boolean
): { size: string; sl: number }[] {
  const aoSizes = Array.isArray(mau.phanBoSize) ? mau.phanBoSize : [];
  if (!isQuan) return aoSizes;
  const quanSizes = Array.isArray(mau.phanBoSizeQuan) ? mau.phanBoSizeQuan : [];
  if (quanSizes.length === 0) return aoSizes;
  if (aoSizes.length === 0) return quanSizes;

  const sumSizes = (rows: { size: string; sl: number }[]) =>
    rows.reduce((sum, row) => sum + (Number(row?.sl) || 0), 0);

  const expectedQty =
    Number(mau.slThucTe) > 0
      ? Number(mau.slThucTe)
      : Number(mau.slDuKien) > 0
        ? Number(mau.slDuKien)
        : 0;
  if (expectedQty <= 0) return quanSizes;

  const aoSum = sumSizes(aoSizes);
  const quanSum = sumSizes(quanSizes);
  if (quanSum !== expectedQty && aoSum === expectedQty) {
    return aoSizes;
  }
  if (
    quanSum !== expectedQty &&
    aoSum > 0 &&
    Math.abs(aoSum - expectedQty) < Math.abs(quanSum - expectedQty)
  ) {
    return aoSizes;
  }
  return quanSizes;
}

export function productionStageRank(stage: StageIdentity): number {
  // Names also identify assignments whose IDs are generated rather than stage codes.
  if (isCuttingStage(stage)) return 0;
  if (isInTheuStage(stage)) return 1;
  if (isMayStage(stage)) return 2;
  if (isQCStage(stage)) return 3;
  if (isKhuyNutStage(stage)) return 4;
  if (isUiStage(stage)) return 5;
  if (isDongGoiStage(stage)) return 6;
  if (isNhapKhoStage(stage)) return 7;
  return 99;
}

export function previousProductionStages(
  stages: CongDoanItem[],
  current: StageIdentity[],
  mau: MauVai,
  mauIdx?: number
) {
  const boundary = Math.min(...current.map(productionStageRank));
  if (!current.length || boundary === 99) return [];
  const cleanMauTen = (mau.ten || "").trim();
  return stages.filter(stage => {
    const sizes = mau.tyLeSizeChiTiet?.[stage.id];
    const saved = stage.chiTietMau?.some((color: any) => {
      if (typeof mauIdx === "number" && mauIdx >= 0 && typeof color.mauIdx === "number") {
        return color.mauIdx === mauIdx;
      }
      return cleanMauTen !== "" && (color.mau || "").trim() === cleanMauTen;
    });
    const completedWholeStage =
      stage.trangThaiCD === "hoan_thanh" &&
      Number(stage.soLuongHoanThanh) > 0 &&
      (!stage.chiTietMau || stage.chiTietMau.length === 0);
    return productionStageRank(stage) < boundary && !current.some(pc => pc.id === stage.id)
      && (saved || sizes?.some(size => size.sl > 0) || completedWholeStage);
  }).sort((a, b) => productionStageRank(a) - productionStageRank(b));
}
