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
  return /\bui\b/.test(name) || id === "ui";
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

export function previousProductionStages(stages: CongDoanItem[], current: StageIdentity[], mau: MauVai) {
  const boundary = Math.min(...current.map(productionStageRank));
  if (!current.length || boundary === 99) return [];
  return stages.filter(stage => {
    const sizes = mau.tyLeSizeChiTiet?.[stage.id];
    const saved = stage.chiTietMau?.some(color => color.mau === mau.ten);
    return productionStageRank(stage) < boundary && !current.some(pc => pc.id === stage.id)
      && (saved || sizes?.some(size => size.sl > 0));
  }).sort((a, b) => productionStageRank(a) - productionStageRank(b));
}
