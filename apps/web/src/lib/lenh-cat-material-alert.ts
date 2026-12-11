import type { LenhCat } from "./data/lenh-cat-store";
import { phanTichVatTuLenhCat, type KhoVatTuInput, type VatTuKhoLine } from "./dieu-phoi-vat-tu";

export type MaterialShortageGroup = "vai" | "bo" | "nvt";

export type MaterialShortageEntry = {
  nhom: MaterialShortageGroup;
  nhomLabel: "Vải" | "Bo" | "Phụ liệu";
  sku: string;
  tenVT: string;
  dvt: string;
  canDung: number;
  daTru: number;
  conCan: number;
  tonKho: number;
  thieu: number;
  matchedInKho: boolean;
  summaryText: string;
};

export type LenhCatMaterialShortageSummary = {
  hasShortage: boolean;
  vaiCount: number;
  boCount: number;
  nvtCount: number;
  totalCount: number;
  items: MaterialShortageEntry[];
};

const EMPTY_SUMMARY: LenhCatMaterialShortageSummary = {
  hasShortage: false,
  vaiCount: 0,
  boCount: 0,
  nvtCount: 0,
  totalCount: 0,
  items: [],
};

const roundAlertQty = (value: number, precision = 3): number => {
  const factor = Math.pow(10, precision);
  return Math.round((Number(value) || 0) * factor) / factor;
};

const formatAlertQty = (value: number): string =>
  new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 2 }).format(value);

function lookupDeductedQty(map: Record<string, number> | undefined, sku: string): number {
  if (!map || !sku) return 0;
  if (typeof map[sku] === "number") return map[sku];
  const upper = sku.trim().toUpperCase();
  for (const [k, v] of Object.entries(map)) {
    if (k.trim().toUpperCase() === upper) return Number(v) || 0;
  }
  return 0;
}

function toShortageEntry(
  line: VatTuKhoLine,
  nhomLabel: "Vải" | "Bo" | "Phụ liệu",
  deductedMap?: Record<string, number>
): MaterialShortageEntry | null {
  const canDung = roundAlertQty(line.canDung, 2);
  if (canDung <= 0) return null;

  const daTru = roundAlertQty(lookupDeductedQty(deductedMap, line.sku), 2);
  const conCan = roundAlertQty(Math.max(0, canDung - daTru), 2);
  if (conCan <= 0) return null;

  const tonKho = roundAlertQty(line.tonKho, 2);
  const matchedInKho = line.matchedInKho;

  // Đủ tồn kho cho phần còn cần xuất -> không thiếu
  if (matchedInKho && tonKho + 0.001 >= conCan) return null;

  const thieu = matchedInKho ? roundAlertQty(Math.max(0, conCan - tonKho), 2) : conCan;
  const labelName = line.sku ? `${line.tenVT} (${line.sku})` : line.tenVT;
  const summaryText = matchedInKho
    ? `${labelName}: Thiếu ${formatAlertQty(thieu)} ${line.dvt} (Cần ${formatAlertQty(conCan)}, tồn ${formatAlertQty(tonKho)})`
    : `${labelName}: Chưa có trong kho (Cần ${formatAlertQty(conCan)} ${line.dvt})`;

  return {
    nhom: line.nhom,
    nhomLabel,
    sku: line.sku,
    tenVT: line.tenVT,
    dvt: line.dvt,
    canDung,
    daTru,
    conCan,
    tonKho,
    thieu,
    matchedInKho,
    summaryText,
  };
}

/**
 * Đánh giá thiếu Vải, Bo cổ và Phụ liệu cho một Lệnh cắt so với tồn kho hiện tại:
 * - Bỏ qua lệnh đã `HoanThanh` hoặc đã ẩn (`daAn`).
 * - Tự động trừ phần đã xuất kho (`khoDaTru` cho Vải, `phuLieuDaTru` cho Bo/Phụ liệu) để
 *   không báo thiếu giả cho lệnh đang ở Tổ Cắt đã xuất đủ vật tư.
 */
export type LenhCatWithDeductedStock = LenhCat & {
  khoDaTru?: Record<string, number>;
  phuLieuDaTru?: Record<string, number>;
};

export function evaluateLenhCatMaterialShortage(
  lenhCat: LenhCatWithDeductedStock,
  params: {
    khoVaiList: KhoVatTuInput[];
    khoPhuLieuList: KhoVatTuInput[];
  }
): LenhCatMaterialShortageSummary {
  if (!lenhCat || lenhCat.daAn || lenhCat.trangThai === "HoanThanh") {
    return EMPTY_SUMMARY;
  }

  const { khoVaiList, khoPhuLieuList } = params;
  if (khoVaiList.length === 0 && khoPhuLieuList.length === 0) {
    return EMPTY_SUMMARY;
  }

  const analysis = phanTichVatTuLenhCat(lenhCat, {
    khoVaiList,
    khoPhuLieuList,
    nhaCungCapList: [],
  });

  const items: MaterialShortageEntry[] = [];
  for (const line of analysis.vaiItems) {
    const entry = toShortageEntry(line, "Vải", lenhCat.khoDaTru);
    if (entry) items.push(entry);
  }
  for (const line of analysis.boItems) {
    const entry = toShortageEntry(line, "Bo", lenhCat.phuLieuDaTru);
    if (entry) items.push(entry);
  }
  for (const line of analysis.nvtItems) {
    const entry = toShortageEntry(line, "Phụ liệu", lenhCat.phuLieuDaTru);
    if (entry) items.push(entry);
  }

  if (items.length === 0) return EMPTY_SUMMARY;

  const vaiCount = items.filter((i) => i.nhom === "vai").length;
  const boCount = items.filter((i) => i.nhom === "bo").length;
  const nvtCount = items.filter((i) => i.nhom === "nvt").length;

  return {
    hasShortage: true,
    vaiCount,
    boCount,
    nvtCount,
    totalCount: items.length,
    items,
  };
}
