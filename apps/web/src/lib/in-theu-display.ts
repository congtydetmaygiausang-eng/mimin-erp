import type { LenhCat, PhanCongGiaCong } from "./data/lenh-cat-store";

export type InTheuCellState =
  | { status: "has_logo"; logoUrl: string; stageLabel: string }
  | { status: "missing_logo"; logoUrl: ""; stageLabel: string }
  | { status: "none"; logoUrl: ""; stageLabel: "Không có in / thêu" };

export function parseInTheuLogoUrl(rawValue?: string | null): string {
  if (!rawValue) return "";
  const raw = String(rawValue).trim();
  if (!raw) return "";
  if (raw.startsWith("/") || raw.startsWith("http") || raw.startsWith("data:")) {
    return raw;
  }
  try {
    const parsed = JSON.parse(raw);
    if (typeof parsed === "string") return parsed.trim();
    if (parsed && typeof parsed.url === "string") return parsed.url.trim();
  } catch {
    return raw;
  }
  return "";
}

export function isInTheuStageEntry(stage?: Pick<PhanCongGiaCong[number], "id" | "tenCongDoan"> | null): boolean {
  if (!stage) return false;
  const id = String(stage.id || "").trim().toLowerCase();
  const ten = String(stage.tenCongDoan || "").trim().toLowerCase();

  if (id === "in" || id === "theu" || id === "dap" || id.startsWith("in_theu")) {
    return true;
  }
  if (
    ten.includes("thêu") ||
    ten.includes("theu") ||
    ten.includes("dập") ||
    ten.includes("chuyển nhiệt") ||
    ten.includes("in/thêu") ||
    ten.includes("in thêu")
  ) {
    return true;
  }
  // Khớp từ độc lập "in" (VD: "In", "In Áo", "In Quần") và tránh khớp nhầm "Định" / "Tinh"
  return /(?:^|[\s/_\-,])in(?:$|[\s/_\-,])/i.test(ten);
}

export function resolveInTheuCellState(
  lc: Pick<LenhCat, "phanCong" | "hinhMauInTheu" | "fileGocInTheu" | "ghiChuInTheu">
): InTheuCellState {
  const logoUrl = parseInTheuLogoUrl(lc.hinhMauInTheu);
  const stage = (lc.phanCong || []).find((pc) => isInTheuStageEntry(pc));
  const stageLabel = stage?.tenCongDoan?.trim() || "In / Thêu";

  if (logoUrl) {
    return { status: "has_logo", logoUrl, stageLabel };
  }

  const hasFileOrNote = Boolean(lc.fileGocInTheu?.trim()) || Boolean(lc.ghiChuInTheu?.trim());
  if (stage || hasFileOrNote) {
    return { status: "missing_logo", logoUrl: "", stageLabel };
  }

  return { status: "none", logoUrl: "", stageLabel: "Không có in / thêu" };
}
