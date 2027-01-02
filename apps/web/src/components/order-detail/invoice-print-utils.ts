import type { Order, OrderItem, ThuongHieuOrder } from "./types";
import { LOAI_DON_HANG_LABELS } from "./types";

export interface InvoiceProductColorLookup {
  ten?: string;
  maSKU?: string;
  img?: string;
}

export interface InvoiceProductLookup {
  id?: string;
  maSP?: string;
  tenSP?: string;
  loaiSP?: string;
  thuongHieu?: string;
  tiLeSize?: string;
  hinhAnh?: string;
  dsMau?: InvoiceProductColorLookup[];
}

export interface InvoiceLenhCatLookup {
  id?: string;
  maSP?: string;
  tenSP?: string;
  loaiSP?: string;
  thuongHieu?: string;
  tiLeSize?: string;
  dsMau?: InvoiceProductColorLookup[];
}

export interface InvoiceGroupedVariant {
  mauTen?: string;
  size?: string;
  soLuong: number;
}

export interface InvoiceGroupedRow {
  key: string;
  spTen: string;
  displayCode: string;
  sku?: string;
  thumbImg: string;
  loaiSpLabel: string;
  thuongHieu?: ThuongHieuOrder;
  lotColors: string[];
  tiLeSize?: string;
  fallbackClassification: string;
  donGia: number;
  soLuong: number;
  thanhTien: number;
  variants: InvoiceGroupedVariant[];
  hasExplicitVariants: boolean;
}

const LOAI_SP_LABELS: Record<string, string> = {
  AoTru: "Áo Trụ",
  AoCoTron: "Áo Cổ Tròn",
  BoTru: "Bộ Trụ",
  BoCoTron: "Bộ Cổ Tròn",
  AoPolo: "Áo Polo",
  Quan: "Quần",
  PhuKien: "Phụ Kiện",
};

function stripAccents(value: string): string {
  return value
    .replace(/đ/g, "d")
    .replace(/Đ/g, "d")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
}

function cleanAlphaNum(value?: string): string {
  if (!value) return "";
  return stripAccents(value)
    .replace(/[^a-z0-9]/g, "")
    .toUpperCase();
}

function isCustomSpId(spId?: string): boolean {
  const norm = (spId || "").trim().toUpperCase();
  return !norm || norm === "CUSTOM";
}

function normalizeThuongHieu(value?: string): ThuongHieuOrder | undefined {
  const raw = (value || "").trim().toLowerCase().replace(/\s+/g, "");
  if (!raw) return undefined;
  if (raw === "manpj" || raw.includes("manpj")) return "ManPJ";
  if (raw === "polomimin" || raw.includes("polo")) return "Polomimin";
  return undefined;
}

/**
 * Formats a product type code (or detects garment category from product title).
 */
export function resolveInvoiceLoaiSpLabel(
  explicitLoaiSP?: string,
  productName?: string
): string {
  if (explicitLoaiSP) {
    const trimmed = explicitLoaiSP.trim();
    if (LOAI_SP_LABELS[trimmed]) return LOAI_SP_LABELS[trimmed];
    if (trimmed) return trimmed;
  }

  const checkStr = (productName || "").trim().toLowerCase();
  const checkAscii = stripAccents(productName || "");
  if (!checkStr) return "";

  if (checkStr.includes("bộ polo") || checkAscii.includes("bo polo")) return "Bộ Trụ";
  if (checkStr.includes("bộ tròn") || checkStr.includes("bộ cổ tròn") || checkAscii.includes("bo tron") || checkAscii.includes("bo co tron")) {
    return "Bộ Cổ Tròn";
  }
  if (checkStr.includes("bộ trụ") || checkAscii.includes("bo tru") || checkStr.includes("bộ thể thao") || checkAscii.includes("bo the thao")) {
    return "Bộ Trụ";
  }
  if (checkStr.includes("áo polo") || checkAscii.includes("ao polo")) return "Áo Trụ";
  if (checkStr.includes("áo trụ") || checkStr.includes("cổ trụ") || checkAscii.includes("ao tru") || checkAscii.includes("co tru")) {
    return "Áo Trụ";
  }
  if (checkStr.includes("áo tròn") || checkStr.includes("áo cổ tròn") || checkStr.includes("cổ tròn") || checkAscii.includes("ao tron") || checkAscii.includes("co tron")) {
    return "Áo Cổ Tròn";
  }
  if (checkStr.includes("quần") || checkAscii.includes("quan")) return "Quần";
  if (checkStr.includes("phụ kiện") || checkAscii.includes("phu kien") || checkStr.includes("bo cổ") || checkAscii.includes("bo co")) {
    return "Phụ Kiện";
  }
  if (checkStr.includes("bộ ") || checkStr.startsWith("bộ") || checkAscii.startsWith("bo ")) return "Bộ Trụ";
  if (checkStr.includes("áo ") || checkStr.startsWith("áo") || checkAscii.startsWith("ao ")) return "Áo Cổ Tròn";
  return "";
}

function findMatchingSanPham(
  item: OrderItem,
  spList?: InvoiceProductLookup[]
): InvoiceProductLookup | undefined {
  if (!spList || spList.length === 0) return undefined;
  const spId = isCustomSpId(item.spId) ? "" : item.spId.trim().toUpperCase();
  const skuClean = cleanAlphaNum(item.sku);
  const spTenNorm = stripAccents(item.spTen || "");

  for (const sp of spList) {
    const idNorm = (sp.id || "").trim().toUpperCase();
    const maNorm = (sp.maSP || "").trim().toUpperCase();
    if (spId && (idNorm === spId || maNorm === spId)) return sp;
  }

  if (skuClean.length >= 3) {
    const bySku = spList.find(
      (sp) => cleanAlphaNum(sp.maSP) === skuClean || cleanAlphaNum(sp.id) === skuClean
    );
    if (bySku) return bySku;
  }

  if (spTenNorm && !spId && skuClean.length < 3) {
    return spList.find((sp) => sp.tenSP && stripAccents(sp.tenSP) === spTenNorm);
  }
  return undefined;
}

function findMatchingLenhCat(
  item: OrderItem,
  lenhCatList?: InvoiceLenhCatLookup[]
): InvoiceLenhCatLookup | undefined {
  if (!lenhCatList || lenhCatList.length === 0) return undefined;

  const targetCode = !isCustomSpId(item.spId)
    ? item.spId.trim()
    : (item.sku || "").trim();
  const targetClean = cleanAlphaNum(targetCode);
  const itemTenNorm = stripAccents(item.spTen || "");

  if (targetClean.length >= 3) {
    // 1. Exact alphanumeric match on maSP or id (e.g. "Trang-01" === "TRANG 01")
    const exactMatch = lenhCatList.find(
      (lc) =>
        cleanAlphaNum(lc.maSP) === targetClean ||
        cleanAlphaNum(lc.id) === targetClean
    );
    if (exactMatch) return exactMatch;

    // 2. Prefix match (e.g. "Trang-02" matches "TRANG 02-HÀNG ĐẶT")
    const prefixCandidates = lenhCatList.filter((lc) => {
      const lcClean = cleanAlphaNum(lc.maSP);
      return lcClean.startsWith(targetClean) && targetClean.length >= 5;
    });
    if (prefixCandidates.length === 1) return prefixCandidates[0];
    if (prefixCandidates.length > 1 && itemTenNorm) {
      const nameAligned = prefixCandidates.find(
        (lc) => lc.tenSP && stripAccents(lc.tenSP) === itemTenNorm
      );
      if (nameAligned) return nameAligned;
    }
    // Explicit SKU/code was provided; do not fall back to generic name match
    return undefined;
  }

  if (itemTenNorm) {
    const byName = lenhCatList.filter(
      (lc) => lc.tenSP && stripAccents(lc.tenSP) === itemTenNorm
    );
    if (byName.length === 1) return byName[0];
  }

  return undefined;
}

function pickColorImage(
  colors: InvoiceProductColorLookup[] | undefined,
  targetMauTen?: string
): string {
  if (!Array.isArray(colors) || colors.length === 0) return "";
  if (targetMauTen) {
    const target = stripAccents(targetMauTen);
    const matched = colors.find((c) => c.ten && stripAccents(c.ten) === target && c.img);
    if (matched?.img) return matched.img;
  }
  const firstWithImg = colors.find((c) => Boolean(c.img && c.img.trim()));
  return firstWithImg?.img?.trim() || "";
}

function resolveItemThumb(
  item: OrderItem,
  matchedSp?: InvoiceProductLookup,
  matchedLc?: InvoiceLenhCatLookup
): string {
  if (item.mauImg && item.mauImg.trim()) return item.mauImg.trim();

  const spColorImg = pickColorImage(matchedSp?.dsMau, item.mauTen);
  if (spColorImg) return spColorImg;
  if (matchedSp?.hinhAnh && matchedSp.hinhAnh.trim()) return matchedSp.hinhAnh.trim();

  const lcColorImg = pickColorImage(matchedLc?.dsMau, item.mauTen);
  if (lcColorImg) return lcColorImg;

  return "";
}

function collectColorNames(
  matchedLc?: InvoiceLenhCatLookup,
  matchedSp?: InvoiceProductLookup
): string[] {
  const source =
    matchedLc?.dsMau && matchedLc.dsMau.length > 0
      ? matchedLc.dsMau
      : matchedSp?.dsMau || [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const c of source) {
    const name = (c.ten || "").trim();
    if (!name) continue;
    const key = stripAccents(name);
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(name);
  }
  return result;
}

/**
 * Groups `Order.items` into display rows for A4 invoice printing, resolving
 * product thumbnails, real SKU/product codes (hiding "CUSTOM"), garment category
 * classification, brand, and color/size lot metadata.
 */
export function groupOrderItemsForInvoice(
  order: Pick<Order, "items" | "loaiDonHang" | "loaiDon" | "thuongHieu">,
  options?: {
    spList?: InvoiceProductLookup[];
    lenhCatList?: InvoiceLenhCatLookup[];
  }
): InvoiceGroupedRow[] {
  const items = Array.isArray(order.items) ? order.items : [];
  if (items.length === 0) return [];

  const orderTypeKey = order.loaiDonHang || order.loaiDon || "ban-le";
  const orderTypeLabel = LOAI_DON_HANG_LABELS[orderTypeKey] || "Đơn hàng";
  const defaultBrand = normalizeThuongHieu(order.thuongHieu);

  interface MutableEntry {
    key: string;
    spTen: string;
    displayCode: string;
    sku?: string;
    thumbImg: string;
    loaiSpLabel: string;
    thuongHieu?: ThuongHieuOrder;
    lotColors: string[];
    tiLeSize?: string;
    donGia: number;
    soLuong: number;
    thanhTien: number;
    variants: InvoiceGroupedVariant[];
  }

  const groupedMap = new Map<string, MutableEntry>();

  for (const item of items) {
    const matchedSp = findMatchingSanPham(item, options?.spList);
    const matchedLc = findMatchingLenhCat(item, options?.lenhCatList);

    const spTen = (item.spTen || matchedSp?.tenSP || matchedLc?.tenSP || item.sku || "Sản phẩm").trim();
    const skuTrimmed = (item.sku || "").trim();
    const customFlag = isCustomSpId(item.spId);

    const displayCode = !customFlag
      ? item.spId.trim()
      : skuTrimmed || (matchedLc?.maSP || "").trim() || (matchedSp?.maSP || "").trim();

    const identityKey = !customFlag
      ? item.spId.trim().toUpperCase()
      : skuTrimmed
        ? `CUSTOM::${skuTrimmed.toUpperCase()}`
        : `CUSTOM::${(item.spTen || item.id || "").trim().toUpperCase()}`;

    const itemBrand =
      normalizeThuongHieu(item.thuongHieuSP) ||
      normalizeThuongHieu(matchedSp?.thuongHieu) ||
      normalizeThuongHieu(matchedLc?.thuongHieu) ||
      defaultBrand;

    const unitPrice = Number(item.donGia) || 0;
    const qty = Number(item.soLuong) || 0;
    const amount = Number(item.thanhTien) || qty * unitPrice;

    const groupKey = `${identityKey}__${unitPrice}__${itemBrand || ""}`;
    const thumbImg = resolveItemThumb(item, matchedSp, matchedLc);
    const loaiSpLabel = resolveInvoiceLoaiSpLabel(
      matchedSp?.loaiSP || matchedLc?.loaiSP,
      spTen
    );
    const discoveredColors = collectColorNames(matchedLc, matchedSp);
    const discoveredSizeRatio = (matchedLc?.tiLeSize || matchedSp?.tiLeSize || "").trim() || undefined;

    const variant: InvoiceGroupedVariant = {
      mauTen: item.mauTen?.trim() || undefined,
      size: item.size?.trim() || undefined,
      soLuong: qty,
    };

    const existing = groupedMap.get(groupKey);
    if (!existing) {
      groupedMap.set(groupKey, {
        key: groupKey,
        spTen,
        displayCode,
        sku: skuTrimmed && skuTrimmed.toUpperCase() !== displayCode.toUpperCase() ? skuTrimmed : undefined,
        thumbImg,
        loaiSpLabel,
        thuongHieu: itemBrand,
        lotColors: discoveredColors,
        tiLeSize: discoveredSizeRatio,
        donGia: unitPrice,
        soLuong: qty,
        thanhTien: amount,
        variants: [variant],
      });
    } else {
      existing.soLuong += qty;
      existing.thanhTien += amount;
      existing.variants.push(variant);
      if (!existing.thumbImg && thumbImg) existing.thumbImg = thumbImg;
      if (!existing.loaiSpLabel && loaiSpLabel) existing.loaiSpLabel = loaiSpLabel;
      if (!existing.tiLeSize && discoveredSizeRatio) existing.tiLeSize = discoveredSizeRatio;
      if (existing.lotColors.length === 0 && discoveredColors.length > 0) {
        existing.lotColors = discoveredColors;
      }
    }
  }

  return Array.from(groupedMap.values()).map((entry) => {
    const hasExplicitVariants = entry.variants.some(
      (v) => Boolean(v.mauTen || v.size)
    );
    const fallbackClassification =
      entry.lotColors.length > 0
        ? `${entry.lotColors.length} màu${entry.tiLeSize ? ` · TL ${entry.tiLeSize}` : " · Đủ size"}`
        : `${orderTypeLabel} · Đủ màu, đủ size`;

    return {
      key: entry.key,
      spTen: entry.spTen,
      displayCode: entry.displayCode,
      sku: entry.sku,
      thumbImg: entry.thumbImg,
      loaiSpLabel: entry.loaiSpLabel,
      thuongHieu: entry.thuongHieu,
      lotColors: entry.lotColors,
      tiLeSize: entry.tiLeSize,
      fallbackClassification,
      donGia: entry.donGia,
      soLuong: entry.soLuong,
      thanhTien: entry.thanhTien,
      variants: entry.variants,
      hasExplicitVariants,
    };
  });
}
