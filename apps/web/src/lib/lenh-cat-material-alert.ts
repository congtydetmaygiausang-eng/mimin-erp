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
  isShortage: boolean;
  trangThai: "du" | "thieu" | "chua_co_ma";
  ghiChuChiTiet?: string;
  summaryText: string;
};

export type LenhCatMaterialShortageSummary = {
  hasShortage: boolean;
  vaiCount: number;
  boCount: number;
  nvtCount: number;
  totalCount: number;
  tongVaiCanKg: number;
  tongVaiConCanKg: number;
  totalVaiSkus: number;
  totalBoItems: number;
  totalNvtItems: number;
  items: MaterialShortageEntry[];
  allItems: MaterialShortageEntry[];
};

const EMPTY_SUMMARY: LenhCatMaterialShortageSummary = {
  hasShortage: false,
  vaiCount: 0,
  boCount: 0,
  nvtCount: 0,
  totalCount: 0,
  tongVaiCanKg: 0,
  tongVaiConCanKg: 0,
  totalVaiSkus: 0,
  totalBoItems: 0,
  totalNvtItems: 0,
  items: [],
  allItems: [],
};

const roundAlertQty = (value: number, precision = 3): number => {
  const factor = Math.pow(10, precision);
  return Math.round((Number(value) || 0) * factor) / factor;
};

const formatAlertQty = (value: number): string =>
  new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 3 }).format(value);

function lookupDeductedQty(map: Record<string, number> | undefined, sku: string): number {
  if (!map || !sku) return 0;
  if (typeof map[sku] === "number") return map[sku];
  const upper = sku.trim().toUpperCase();
  for (const [k, v] of Object.entries(map)) {
    if (k.trim().toUpperCase() === upper) return Number(v) || 0;
  }
  return 0;
}

function toMaterialEntry(
  line: VatTuKhoLine,
  nhomLabel: "Vải" | "Bo" | "Phụ liệu",
  deductedMap?: Record<string, number>
): MaterialShortageEntry | null {
  const precision = line.nhom === "vai" ? 3 : 2;
  const canDung = roundAlertQty(line.canDung, precision);
  if (canDung <= 0) return null;

  const daTru = roundAlertQty(lookupDeductedQty(deductedMap, line.sku), precision);
  const conCan = roundAlertQty(Math.max(0, canDung - daTru), precision);
  const tonKho = roundAlertQty(line.tonKho, precision);
  const matchedInKho = line.matchedInKho;

  const isShortage = conCan > 0 && (!matchedInKho || tonKho + 0.0005 < conCan);
  const trangThai: "du" | "thieu" | "chua_co_ma" = !isShortage
    ? "du"
    : matchedInKho
    ? "thieu"
    : "chua_co_ma";

  const thieu = isShortage
    ? matchedInKho
      ? roundAlertQty(Math.max(0, conCan - tonKho), precision)
      : conCan
    : 0;

  const labelName = line.sku ? `${line.tenVT} (${line.sku})` : line.tenVT;
  const summaryText =
    conCan <= 0
      ? `${labelName}: Đã xuất đủ ${formatAlertQty(canDung)} ${line.dvt}`
      : !isShortage
      ? `${labelName}: Đủ ${formatAlertQty(conCan)} ${line.dvt} (Tồn ${formatAlertQty(tonKho)})`
      : matchedInKho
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
    isShortage,
    trangThai,
    ghiChuChiTiet: line.ghiChuChiTiet,
    summaryText,
  };
}

/**
 * Đánh giá đầy đủ Vải (tới 3 chữ số thập phân kg), Bo cổ và Phụ liệu cho một Lệnh cắt so với tồn kho hiện tại:
 * - Bỏ qua lệnh đã `HoanThanh` hoặc đã ẩn (`daAn`).
 * - `allItems` chứa toàn bộ vật tư của lệnh cắt (cả Đủ lẫn Thiếu, sắp xếp món Thiếu lên đầu).
 * - `items` và `hasShortage` chỉ phản ánh các mục còn thiếu sau khi đã trừ `khoDaTru` / `phuLieuDaTru`.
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

  const rawAll: MaterialShortageEntry[] = [];
  for (const line of analysis.vaiItems) {
    const entry = toMaterialEntry(line, "Vải", lenhCat.khoDaTru);
    if (entry) rawAll.push(entry);
  }
  for (const line of analysis.boItems) {
    const entry = toMaterialEntry(line, "Bo", lenhCat.phuLieuDaTru);
    if (entry) rawAll.push(entry);
  }
  for (const line of analysis.nvtItems) {
    const entry = toMaterialEntry(line, "Phụ liệu", lenhCat.phuLieuDaTru);
    if (entry) rawAll.push(entry);
  }

  // Sắp xếp trong từng nhóm: Thiếu / Chưa có trong kho lên đầu, Đủ ở dưới
  const allItems = [...rawAll].sort((a, b) => Number(b.isShortage) - Number(a.isShortage));
  const items = allItems.filter((item) => item.isShortage);

  const vaiAll = allItems.filter((i) => i.nhom === "vai");
  const boAll = allItems.filter((i) => i.nhom === "bo");
  const nvtAll = allItems.filter((i) => i.nhom === "nvt");

  const vaiCount = items.filter((i) => i.nhom === "vai").length;
  const boCount = items.filter((i) => i.nhom === "bo").length;
  const nvtCount = items.filter((i) => i.nhom === "nvt").length;

  const tongVaiCanKg = roundAlertQty(
    vaiAll.reduce((sum, item) => sum + item.canDung, 0),
    3
  );
  const tongVaiConCanKg = roundAlertQty(
    vaiAll.reduce((sum, item) => sum + item.conCan, 0),
    3
  );

  return {
    hasShortage: items.length > 0,
    vaiCount,
    boCount,
    nvtCount,
    totalCount: items.length,
    tongVaiCanKg,
    tongVaiConCanKg,
    totalVaiSkus: vaiAll.length,
    totalBoItems: boAll.length,
    totalNvtItems: nvtAll.length,
    items,
    allItems,
  };
}
