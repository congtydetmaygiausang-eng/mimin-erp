import {
  isStandardBoSku,
  isStandardNutSku,
  type KhoAccessoryItem,
} from "./accessory-utils";
import {
  formatBoCoSocOrderLabel,
  isStripedBoMaterial,
  matchStripedBoInKho,
  type BoCoSocMetadata,
} from "../../../lib/bo-soc-builder";

export type ProductTypeKey = "AoCoTron" | "AoTru" | "BoCoTron" | "BoTru";

export type BomPartType = "ao" | "quan" | "chung";

export type BomTargetType = "sku" | "group_bo" | "group_nut";

export interface ProductBomItem {
  id: string;
  loaiSP: ProductTypeKey;
  targetType: BomTargetType;
  maVT: string;
  tenVTThamChieu: string;
  boPhan: BomPartType;
  soLuong1SP: number;
  dvtMacDinh: string;
  batBuoc: boolean;
  ghiChu: string;
  thuTu: number;
}

export interface ProductTypeDef {
  key: ProductTypeKey;
  label: string;
  shortLabel: string;
  description: string;
  hasPants: boolean;
  hasCollarAndButton: boolean;
  accentClass: string;
  badgeClass: string;
}

export const PRODUCT_TYPE_DEFS: Record<ProductTypeKey, ProductTypeDef> = {
  AoCoTron: {
    key: "AoCoTron",
    label: "Áo Cổ Tròn",
    shortLabel: "Áo Tròn",
    description: "Áo thun cổ tròn (không bo cổ dệt, không nút, không vật tư quần)",
    hasPants: false,
    hasCollarAndButton: false,
    accentClass: "border-sky-200 bg-sky-50/70 text-sky-900",
    badgeClass: "bg-sky-100 text-sky-800 border-sky-200",
  },
  AoTru: {
    key: "AoTru",
    label: "Áo Cổ Trụ",
    shortLabel: "Áo Trụ",
    description: "Áo Polo cổ trụ (gồm Bo cổ + Nút theo màu, giấy cổ vuông, không vật tư quần)",
    hasPants: false,
    hasCollarAndButton: true,
    accentClass: "border-teal-200 bg-teal-50/70 text-teal-900",
    badgeClass: "bg-teal-100 text-teal-800 border-teal-200",
  },
  BoCoTron: {
    key: "BoCoTron",
    label: "Bộ Cổ Tròn",
    shortLabel: "Bộ Tròn",
    description: "Bộ Áo Cổ Tròn + Quần (có vật tư quần: thun, dây kéo; không bo cổ/nút)",
    hasPants: true,
    hasCollarAndButton: false,
    accentClass: "border-indigo-200 bg-indigo-50/70 text-indigo-900",
    badgeClass: "bg-indigo-100 text-indigo-800 border-indigo-200",
  },
  BoTru: {
    key: "BoTru",
    label: "Bộ Cổ Trụ",
    shortLabel: "Bộ Trụ",
    description: "Bộ Áo Cổ Trụ + Quần (đầy đủ Bo cổ, Nút theo màu + vật tư quần)",
    hasPants: true,
    hasCollarAndButton: true,
    accentClass: "border-emerald-200 bg-emerald-50/70 text-emerald-900",
    badgeClass: "bg-emerald-100 text-emerald-800 border-emerald-200",
  },
};

export const PRODUCT_TYPE_ORDER: ProductTypeKey[] = [
  "AoCoTron",
  "AoTru",
  "BoCoTron",
  "BoTru",
];

export const BOM_PART_LABELS: Record<BomPartType, string> = {
  ao: "Phần Áo",
  quan: "Phần Quần",
  chung: "Đóng gói & Chung",
};

export const GROUP_BO_SKU = "GROUP:BO";
export const GROUP_NUT_SKU = "GROUP:NUT";

export type KhoReconciliationStatus =
  | "ok"
  | "low_stock"
  | "out_of_stock"
  | "missing_in_kho";

export interface ReconciledBomRow {
  bom: ProductBomItem;
  status: KhoReconciliationStatus;
  matchedItem: KhoAccessoryItem | null;
  groupItems: KhoAccessoryItem[];
  displayName: string;
  displayCode: string;
  loaiKho: string;
  dvt: string;
  donGiaKho: number;
  tonKho: number;
  inStockVariantCount: number;
  totalVariantCount: number;
  costPerProduct: number;
  requiredForBatch: number;
  shortfallForBatch: number;
  totalCostForBatch: number;
  maxProducibleUnits: number | null;
  scopeWarning: string | null;
}

export interface ProductBomSummary {
  loaiSP: ProductTypeKey;
  totalItems: number;
  aoCount: number;
  quanCount: number;
  chungCount: number;
  matchedKhoCount: number;
  missingKhoCount: number;
  outOfStockCount: number;
  shortfallItemCount: number;
  costPerProduct: number;
  totalBatchCost: number;
  maxProducibleUnits: number | null;
  limitingItemName: string | null;
}

export interface SupabaseBomRow {
  id: string;
  loai_sp: string;
  target_type: string;
  ma_vt: string;
  ten_vt_tham_chieu: string;
  bo_phan: string;
  so_luong_1_sp: number | string;
  dvt_mac_dinh: string;
  bat_buoc: boolean;
  ghi_chu: string;
  thu_tu: number;
}

function stripAccents(value: string): string {
  return (value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .trim();
}

export function isBoInventoryItem(item: Pick<KhoAccessoryItem, "maVT" | "tenVT" | "loai">): boolean {
  const sku = (item.maVT || "").trim().toUpperCase();
  if (isStandardBoSku(sku) || sku.startsWith("BO-")) return true;
  const loai = stripAccents(item.loai || "");
  const ten = stripAccents(item.tenVT || "");
  return loai.includes("bo co") || ten.startsWith("bo co");
}

export function isNutInventoryItem(item: Pick<KhoAccessoryItem, "maVT" | "tenVT" | "loai">): boolean {
  const sku = (item.maVT || "").trim().toUpperCase();
  if (isStandardNutSku(sku) || sku.startsWith("NUT-")) return true;
  const loai = stripAccents(item.loai || "");
  const ten = stripAccents(item.tenVT || "");
  return loai === "nut" || loai.includes("nut / cuc") || ten.startsWith("nut -") || ten.startsWith("nut ao");
}

export function classifyKhoItemRole(item: Pick<KhoAccessoryItem, "maVT" | "tenVT" | "loai">): {
  isBo: boolean;
  isNut: boolean;
  isPantsOnly: boolean;
  isCollarShirtOnly: boolean;
  isRoundNeckPaper: boolean;
  isSquareNeckPaper: boolean;
} {
  const sku = (item.maVT || "").trim().toUpperCase();
  const text = `${stripAccents(sku)} ${stripAccents(item.tenVT || "")} ${stripAccents(item.loai || "")}`;

  const isBo = isBoInventoryItem(item);
  const isNut = isNutInventoryItem(item);

  const isPantsOnly =
    sku === "DAYKEO" ||
    sku === "THUNQUAN" ||
    sku === "DAYLUON" ||
    sku === "TUILOT" ||
    text.includes("day keo") ||
    text.includes("daykeo") ||
    text.includes("khoa keo") ||
    text.includes("thun quan") ||
    text.includes("thunquan") ||
    text.includes("thun lung") ||
    text.includes("lung thun") ||
    text.includes("cap quan") ||
    text.includes("day luon") ||
    text.includes("day rut") ||
    text.includes("tui lot");

  const isRoundNeckPaper =
    sku === "GIAYCOTRON" || text.includes("giay co tron");

  const isSquareNeckPaper =
    sku === "GIAYCOVUONG" || text.includes("giay co vuong");

  const isCollarShirtOnly =
    isBo ||
    isNut ||
    isSquareNeckPaper ||
    sku === "EPKEOTRU" ||
    text.includes("ep keo tru") ||
    text.includes("keo tru");

  return {
    isBo,
    isNut,
    isPantsOnly,
    isCollarShirtOnly,
    isRoundNeckPaper,
    isSquareNeckPaper,
  };
}

/**
 * Computes weighted or representative unit price for a group of color-matched items (Bo/Nut).
 * Prefers positive prices, and averages distinct prices (or takes the common mode) cleanly.
 */
function resolveGroupUnitPrice(items: KhoAccessoryItem[]): number {
  if (items.length === 0) return 0;
  const priced = items.filter((item) => Number(item.donGia) > 0);
  const source = priced.length > 0 ? priced : items;
  const sum = source.reduce((acc, item) => acc + (Number(item.donGia) || 0), 0);
  return Math.round(sum / source.length);
}

function resolveGroupDvt(items: KhoAccessoryItem[], fallback: string): string {
  const firstWithDvt = items.find((item) => (item.dvt || "").trim().length > 0);
  return firstWithDvt?.dvt || fallback || "bộ";
}

export function findInKhoBySkuOrKeywords(
  inventory: KhoAccessoryItem[],
  preferredSkus: string[],
  keywords: string[]
): KhoAccessoryItem | null {
  let firstExact: KhoAccessoryItem | null = null;
  for (const sku of preferredSkus) {
    const target = sku.trim().toUpperCase();
    const exact = inventory.find(
      (item) =>
        (item.maVT || "").trim().toUpperCase() === target ||
        (item.maMoi || "").trim().toUpperCase() === target
    );
    if (exact) {
      if ((Number(exact.tonKho) || 0) > 0) return exact;
      if (!firstExact) firstExact = exact;
    }
  }

  let firstKeywordMatch: KhoAccessoryItem | null = null;
  for (const kw of keywords) {
    const normKw = stripAccents(kw);
    if (!normKw) continue;
    const matches = inventory.filter((item) => {
      if (isBoInventoryItem(item) || isNutInventoryItem(item)) return false;
      const haystack = `${stripAccents(item.maVT)} ${stripAccents(item.maMoi || "")} ${stripAccents(item.tenVT)} ${stripAccents(item.tenChuan || "")}`;
      return haystack.includes(normKw);
    });
    const stocked = matches.find((item) => (Number(item.tonKho) || 0) > 0);
    if (stocked) return stocked;
    if (!firstKeywordMatch && matches.length > 0) firstKeywordMatch = matches[0];
  }

  return firstExact || firstKeywordMatch;
}

interface SkuResolverRule {
  canonicalCodes: string[];
  preferredSkus: string[];
  keywords: string[];
}

const STANDARD_ACCESSORY_RULES: SkuResolverRule[] = [
  { canonicalCodes: ["EPKEOTRU"], preferredSkus: ["EPKEOTRU"], keywords: ["ep keo tru", "keo tru", "ep keo"] },
  { canonicalCodes: ["EPNHAN", "PL-111"], preferredSkus: ["PL-111", "EPNHAN"], keywords: ["nhan size ep", "ep nhan", "nhan ep", "nhan size"] },
  { canonicalCodes: ["THEBAI", "PL-114", "TB-MIN"], preferredSkus: ["PL-114", "THEBAI", "TB-MIN"], keywords: ["the bai", "hang tag", "tag giay"] },
  { canonicalCodes: ["THUNQUAN", "PL-110", "TQ"], preferredSkus: ["PL-110", "THUNQUAN", "TQ"], keywords: ["thun quan", "day thun quan", "thun lung", "lung thun", "cap quan"] },
  { canonicalCodes: ["TUILOT", "PL-113"], preferredSkus: ["PL-113", "TUILOT"], keywords: ["tui lot", "vai lot tui", "lot tui"] },
  { canonicalCodes: ["BOCZIP", "PL-112"], preferredSkus: ["PL-112", "BOCZIP"], keywords: ["boc zip", "tui zip"] },
  { canonicalCodes: ["BAOBI_GIAY", "BOCTRANG", "BOCMIN", "BOCMYLE", "BOCKIENGDEN"], preferredSkus: ["BAOBI_GIAY", "BOCTRANG", "PL-112", "BOCMIN", "BOCMYLE", "BOCKIENGDEN", "BOCZIP"], keywords: ["bao bi + giay", "bao bi", "boc trang", "boc min", "boc my le", "boc kieng", "tui pe", "tui bong", "bich bong", "tui dong goi"] },
  { canonicalCodes: ["DAYKEO", "DK"], preferredSkus: ["DAYKEO", "DK"], keywords: ["day keo", "khoa keo", "daykeo"] },
  { canonicalCodes: ["DAYXOMAC", "DXM"], preferredSkus: ["DAYXOMAC", "DXM"], keywords: ["day xo mac", "day xo", "xo mac", "day treo mac"] },
  { canonicalCodes: ["GIAYCOTRON", "GCT"], preferredSkus: ["GIAYCOTRON", "GCT"], keywords: ["giay co tron", "giay tron", "lot co tron"] },
  { canonicalCodes: ["GIAYCOVUONG", "GCV"], preferredSkus: ["GIAYCOVUONG", "GCV"], keywords: ["giay co tru", "giay co vuong", "lot co tru", "lot co vuong"] },
];

export function resolveAccessoryItemInKho(
  skuOrCode: string | undefined,
  nameHint: string | undefined,
  inventory: KhoAccessoryItem[]
): KhoAccessoryItem | null {
  if (inventory.length === 0) return null;
  const upperCode = (skuOrCode || "").trim().toUpperCase();
  const exact = upperCode
    ? inventory.find(
        (item) =>
          (item.maVT || "").trim().toUpperCase() === upperCode ||
          (item.maMoi || "").trim().toUpperCase() === upperCode
      )
    : undefined;
  // Luôn giữ đúng mã vật tư có thật trong Kho nếu mã BOM khớp trực tiếp — kể cả khi tồn kho = 0,
  // tuyệt đối không tự ý đổi sang mã/tên khác (vd: không tự đổi BAOBI_GIAY sang Bọc Zip PL-112).
  if (exact) {
    return exact;
  }

  const normName = stripAccents(nameHint || "");
  for (const rule of STANDARD_ACCESSORY_RULES) {
    const codeMatched =
      rule.canonicalCodes.includes(upperCode) ||
      rule.canonicalCodes.some((c) => upperCode.endsWith(`-${c}`));
    const nameMatched = rule.keywords.some((kw) => normName.includes(stripAccents(kw)));
    if (codeMatched || nameMatched) {
      const found = findInKhoBySkuOrKeywords(inventory, rule.preferredSkus, rule.keywords);
      if (found) return found;
    }
  }

  return null;
}

export function buildBomItemId(
  loaiSP: ProductTypeKey,
  targetType: BomTargetType,
  maVT: string
): string {
  const cleanSku = maVT.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "_");
  return `BOM-${loaiSP}-${targetType === "sku" ? cleanSku : targetType.toUpperCase()}`;
}

/**
 * Generates default BOM lines for a single product type by strictly reconciling
 * against the actual items present in `inventory` (no phantom SKUs invented).
 */
export function buildDefaultBomForProductType(
  loaiSP: ProductTypeKey,
  inventory: KhoAccessoryItem[]
): ProductBomItem[] {
  const def = PRODUCT_TYPE_DEFS[loaiSP];
  const boItems = inventory.filter(isBoInventoryItem);
  const nutItems = inventory.filter(isNutInventoryItem);

  const giayCoTron = resolveAccessoryItemInKho("GIAYCOTRON", "Giấy cổ tròn", inventory);
  const giayCoVuong = resolveAccessoryItemInKho("GIAYCOVUONG", "Giấy cổ trụ", inventory);
  const theBai = resolveAccessoryItemInKho("THEBAI", "Thẻ bài", inventory);
  const dayXoMac = resolveAccessoryItemInKho("DAYXOMAC", "Dây xỏ mác", inventory);
  const baoBi = resolveAccessoryItemInKho("BAOBI_GIAY", "Bao bì + Giấy", inventory);
  const thunQuan = resolveAccessoryItemInKho("THUNQUAN", "Thun quần", inventory);
  const dayKeo = resolveAccessoryItemInKho("DAYKEO", "Dây kéo", inventory);
  const tuiLot = resolveAccessoryItemInKho("TUILOT", "Túi lót", inventory);

  const rows: ProductBomItem[] = [];
  let order = 1;

  const pushSku = (
    item: KhoAccessoryItem | null,
    boPhan: BomPartType,
    soLuong1SP: number,
    ghiChu: string,
    batBuoc = true
  ) => {
    if (!item) return;
    rows.push({
      id: buildBomItemId(loaiSP, "sku", item.maVT),
      loaiSP,
      targetType: "sku",
      maVT: item.maVT,
      tenVTThamChieu: item.tenVT,
      boPhan,
      soLuong1SP,
      dvtMacDinh: item.dvt || "sp",
      batBuoc,
      ghiChu,
      thuTu: order++,
    });
  };

  if (def.hasCollarAndButton) {
    if (boItems.length > 0) {
      rows.push({
        id: buildBomItemId(loaiSP, "group_bo", GROUP_BO_SKU),
        loaiSP,
        targetType: "group_bo",
        maVT: GROUP_BO_SKU,
        tenVTThamChieu: `Bo cổ theo màu (${boItems.length} màu trong kho)`,
        boPhan: "ao",
        soLuong1SP: 1,
        dvtMacDinh: resolveGroupDvt(boItems, "bộ"),
        batBuoc: true,
        ghiChu: "Đối chiếu nhóm Bo cổ theo màu áo/phối trong Kho phụ liệu",
        thuTu: order++,
      });
    }
    if (nutItems.length > 0) {
      rows.push({
        id: buildBomItemId(loaiSP, "group_nut", GROUP_NUT_SKU),
        loaiSP,
        targetType: "group_nut",
        maVT: GROUP_NUT_SKU,
        tenVTThamChieu: `Nút áo theo màu (${nutItems.length} màu trong kho)`,
        boPhan: "ao",
        soLuong1SP: 1,
        dvtMacDinh: resolveGroupDvt(nutItems, "bộ"),
        batBuoc: true,
        ghiChu: "Đối chiếu nhóm Nút trụ theo màu vải trong Kho phụ liệu",
        thuTu: order++,
      });
    }
    pushSku(giayCoVuong, "chung", 1, "Giấy lót giữ form cổ trụ khi gấp/đóng gói");
  } else {
    pushSku(giayCoTron, "chung", 1, "Giấy lót gập cổ tròn khi đóng gói");
  }

  if (def.hasPants) {
    pushSku(thunQuan, "quan", 1, "Thun lưng quần (chỉ xuất cho xưởng May Quần)");
    pushSku(dayKeo, "quan", 2, "Dây kéo túi quần (2 dây kéo/quần — chỉ xuất cho xưởng May Quần)");
    pushSku(tuiLot, "quan", 1, "Túi lót quần (nếu mẫu có túi)");
  }

  pushSku(theBai, "chung", 1, "Thẻ bài / tem gắn thành phẩm");
  pushSku(dayXoMac, "chung", 1, "Dây xỏ gắn thẻ bài");
  pushSku(baoBi, "chung", 1, "Bao bì đóng gói thành phẩm");

  return rows;
}

/**
 * Generates initial BOM dataset for all 4 standard MIMIN product types
 * reconciled against current warehouse inventory.
 */
export function buildDefaultBomFromInventory(inventory: KhoAccessoryItem[]): ProductBomItem[] {
  return PRODUCT_TYPE_ORDER.flatMap((loaiSP) => buildDefaultBomForProductType(loaiSP, inventory));
}

export function getScopeWarning(
  loaiSP: ProductTypeKey,
  targetType: BomTargetType,
  matchedItem: KhoAccessoryItem | null
): string | null {
  const def = PRODUCT_TYPE_DEFS[loaiSP];
  if (!def.hasCollarAndButton && (targetType === "group_bo" || targetType === "group_nut")) {
    return `${def.shortLabel} thông thường không dùng Bo cổ / Nút trụ`;
  }
  if (!matchedItem) return null;

  const role = classifyKhoItemRole(matchedItem);
  if (!def.hasPants && role.isPantsOnly) {
    return `${def.shortLabel} không có quần, không nên gắn vật tư quần`;
  }
  if (!def.hasCollarAndButton && role.isCollarShirtOnly) {
    return `${def.shortLabel} không phải hàng cổ trụ`;
  }
  if (def.hasCollarAndButton && role.isRoundNeckPaper) {
    return `${def.shortLabel} dùng Giấy cổ vuông thay vì Giấy cổ tròn`;
  }
  return null;
}

/**
 * Reconciles a single BOM item with real-time `inventory` stock, pricing, and batch quantity.
 */
export function reconcileBomItemWithInventory(
  bom: ProductBomItem,
  inventory: KhoAccessoryItem[],
  batchQty: number
): ReconciledBomRow {
  const safeBatch = Math.max(0, Number(batchQty) || 0);
  const safeRate = Math.max(0, Number(bom.soLuong1SP) || 0);
  const requiredForBatch = Number((safeRate * safeBatch).toFixed(4));

  if (bom.targetType === "group_bo" || bom.targetType === "group_nut") {
    const isBo = bom.targetType === "group_bo";
    const groupItems = inventory.filter(isBo ? isBoInventoryItem : isNutInventoryItem);
    const totalStock = groupItems.reduce((sum, item) => sum + Math.max(0, Number(item.tonKho) || 0), 0);
    const inStockVariantCount = groupItems.filter((item) => (Number(item.tonKho) || 0) > 0).length;
    const donGiaKho = resolveGroupUnitPrice(groupItems);
    const dvt = resolveGroupDvt(groupItems, bom.dvtMacDinh || "bộ");
    const shortfallForBatch = Math.max(0, Number((requiredForBatch - totalStock).toFixed(4)));
    const maxProducibleUnits = safeRate > 0 ? Math.floor(totalStock / safeRate) : null;

    let status: KhoReconciliationStatus = "ok";
    if (groupItems.length === 0) {
      status = "missing_in_kho";
    } else if (totalStock <= 0) {
      status = "out_of_stock";
    } else if (shortfallForBatch > 0) {
      status = "low_stock";
    }

    return {
      bom,
      status,
      matchedItem: null,
      groupItems,
      displayName: isBo
        ? `Bo cổ theo màu (${groupItems.length} màu)`
        : `Nút áo theo màu (${groupItems.length} màu)`,
      displayCode: isBo ? "BO-01..28" : "NUT-01..28",
      loaiKho: isBo ? "Bo cổ" : "Nút",
      dvt,
      donGiaKho,
      tonKho: totalStock,
      inStockVariantCount,
      totalVariantCount: groupItems.length,
      costPerProduct: Number((safeRate * donGiaKho).toFixed(2)),
      requiredForBatch,
      shortfallForBatch,
      totalCostForBatch: Math.round(requiredForBatch * donGiaKho),
      maxProducibleUnits,
      scopeWarning: getScopeWarning(bom.loaiSP, bom.targetType, null),
    };
  }

  const matchedItem = resolveAccessoryItemInKho(bom.maVT, bom.tenVTThamChieu, inventory);

  if (!matchedItem) {
    return {
      bom,
      status: "missing_in_kho",
      matchedItem: null,
      groupItems: [],
      displayName: bom.tenVTThamChieu || bom.maVT,
      displayCode: bom.maVT,
      loaiKho: "Chưa khớp kho",
      dvt: bom.dvtMacDinh || "sp",
      donGiaKho: 0,
      tonKho: 0,
      inStockVariantCount: 0,
      totalVariantCount: 0,
      costPerProduct: 0,
      requiredForBatch,
      shortfallForBatch: requiredForBatch,
      totalCostForBatch: 0,
      maxProducibleUnits: 0,
      scopeWarning: getScopeWarning(bom.loaiSP, bom.targetType, null),
    };
  }

  const donGiaKho = Math.max(0, Number(matchedItem.donGia) || 0);
  const tonKho = Math.max(0, Number(matchedItem.tonKho) || 0);
  const tonToiThieu = Math.max(0, Number(matchedItem.tonToiThieu) || 0);
  const shortfallForBatch = Math.max(0, Number((requiredForBatch - tonKho).toFixed(4)));
  const maxProducibleUnits = safeRate > 0 ? Math.floor(tonKho / safeRate) : null;

  let status: KhoReconciliationStatus = "ok";
  if (tonKho <= 0) {
    status = "out_of_stock";
  } else if (shortfallForBatch > 0 || (tonToiThieu > 0 && tonKho < tonToiThieu)) {
    status = "low_stock";
  }

  return {
    bom,
    status,
    matchedItem,
    groupItems: [],
    displayName: matchedItem.tenVT || bom.tenVTThamChieu || bom.maVT,
    displayCode: matchedItem.maVT,
    loaiKho: matchedItem.loai || "Phụ liệu",
    dvt: matchedItem.dvt || bom.dvtMacDinh || "sp",
    donGiaKho,
    tonKho,
    inStockVariantCount: tonKho > 0 ? 1 : 0,
    totalVariantCount: 1,
    costPerProduct: Number((safeRate * donGiaKho).toFixed(2)),
    requiredForBatch,
    shortfallForBatch,
    totalCostForBatch: Math.round(requiredForBatch * donGiaKho),
    maxProducibleUnits,
    scopeWarning: getScopeWarning(bom.loaiSP, bom.targetType, matchedItem),
  };
}

export function summarizeProductBom(
  loaiSP: ProductTypeKey,
  bomItems: ProductBomItem[],
  inventory: KhoAccessoryItem[],
  batchQty: number
): { rows: ReconciledBomRow[]; summary: ProductBomSummary } {
  const scoped = bomItems
    .filter((item) => item.loaiSP === loaiSP)
    .sort((a, b) => a.thuTu - b.thuTu || a.id.localeCompare(b.id));

  const rows = scoped.map((item) => reconcileBomItemWithInventory(item, inventory, batchQty));

  let aoCount = 0;
  let quanCount = 0;
  let chungCount = 0;
  let matchedKhoCount = 0;
  let missingKhoCount = 0;
  let outOfStockCount = 0;
  let shortfallItemCount = 0;
  let costPerProduct = 0;
  let totalBatchCost = 0;
  let maxProducibleUnits: number | null = null;
  let limitingItemName: string | null = null;

  for (const row of rows) {
    if (row.bom.boPhan === "ao") aoCount += 1;
    else if (row.bom.boPhan === "quan") quanCount += 1;
    else chungCount += 1;

    if (row.status === "missing_in_kho") {
      missingKhoCount += 1;
    } else {
      matchedKhoCount += 1;
    }

    if (row.status === "out_of_stock") outOfStockCount += 1;
    if (row.shortfallForBatch > 0) shortfallItemCount += 1;

    costPerProduct += row.costPerProduct;
    totalBatchCost += row.totalCostForBatch;

    if (row.bom.batBuoc && row.maxProducibleUnits !== null) {
      if (maxProducibleUnits === null || row.maxProducibleUnits < maxProducibleUnits) {
        maxProducibleUnits = row.maxProducibleUnits;
        limitingItemName = row.displayName;
      }
    }
  }

  return {
    rows,
    summary: {
      loaiSP,
      totalItems: rows.length,
      aoCount,
      quanCount,
      chungCount,
      matchedKhoCount,
      missingKhoCount,
      outOfStockCount,
      shortfallItemCount,
      costPerProduct: Math.round(costPerProduct),
      totalBatchCost: Math.round(totalBatchCost),
      maxProducibleUnits,
      limitingItemName,
    },
  };
}

/**
 * Lists real kho items not yet assigned to a given `loaiSP` BOM (excluding redundant
 * individual BO-01..28 / NUT-01..28 rows when the corresponding color group is already used,
 * unless the user wants to inspect or pick individual variants).
 */
export function findUnassignedKhoItems(
  loaiSP: ProductTypeKey,
  bomItems: ProductBomItem[],
  inventory: KhoAccessoryItem[]
): KhoAccessoryItem[] {
  const scoped = bomItems.filter((item) => item.loaiSP === loaiSP);
  const assignedSkus = new Set(
    scoped.filter((item) => item.targetType === "sku").map((item) => item.maVT.trim().toUpperCase())
  );
  const hasGroupBo = scoped.some((item) => item.targetType === "group_bo");
  const hasGroupNut = scoped.some((item) => item.targetType === "group_nut");
  const def = PRODUCT_TYPE_DEFS[loaiSP];

  return inventory.filter((item) => {
    const sku = (item.maVT || "").trim().toUpperCase();
    if (!sku || assignedSkus.has(sku)) return false;

    const role = classifyKhoItemRole(item);
    if (role.isBo && (hasGroupBo || !def.hasCollarAndButton)) return false;
    if (role.isNut && (hasGroupNut || !def.hasCollarAndButton)) return false;
    if (!def.hasPants && role.isPantsOnly) return false;
    if (!def.hasCollarAndButton && role.isCollarShirtOnly) return false;
    if (def.hasCollarAndButton && role.isRoundNeckPaper) return false;

    return true;
  });
}

export function normalizeBomItem(raw: unknown, fallbackOrder = 0): ProductBomItem | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const loaiSP = String(r.loaiSP ?? r.loai_sp ?? "").trim() as ProductTypeKey;
  if (!PRODUCT_TYPE_ORDER.includes(loaiSP)) return null;

  const rawTarget = String(r.targetType ?? r.target_type ?? "sku").trim();
  const targetType: BomTargetType =
    rawTarget === "group_bo" || rawTarget === "group_nut" ? rawTarget : "sku";

  const maVT = String(r.maVT ?? r.ma_vt ?? "").trim();
  if (!maVT) return null;

  const rawPart = String(r.boPhan ?? r.bo_phan ?? "chung").trim();
  const boPhan: BomPartType =
    rawPart === "ao" || rawPart === "quan" || rawPart === "chung" ? rawPart : "chung";

  const soLuongRaw = Number(r.soLuong1SP ?? r.so_luong_1_sp ?? 1);
  const soLuong1SP = Number.isFinite(soLuongRaw) && soLuongRaw >= 0 ? soLuongRaw : 1;

  const thuTuRaw = Number(r.thuTu ?? r.thu_tu ?? fallbackOrder);
  const thuTu = Number.isFinite(thuTuRaw) ? Math.trunc(thuTuRaw) : fallbackOrder;

  const id = String(r.id ?? "").trim() || buildBomItemId(loaiSP, targetType, maVT);

  return {
    id,
    loaiSP,
    targetType,
    maVT,
    tenVTThamChieu: String(r.tenVTThamChieu ?? r.ten_vt_tham_chieu ?? maVT).trim(),
    boPhan,
    soLuong1SP,
    dvtMacDinh: String(r.dvtMacDinh ?? r.dvt_mac_dinh ?? "sp").trim() || "sp",
    batBuoc: r.batBuoc === undefined ? true : Boolean(r.batBuoc ?? r.bat_buoc),
    ghiChu: String(r.ghiChu ?? r.ghi_chu ?? "").trim(),
    thuTu,
  };
}

export function toSupabaseBomRow(item: ProductBomItem): SupabaseBomRow {
  return {
    id: item.id,
    loai_sp: item.loaiSP,
    target_type: item.targetType,
    ma_vt: item.maVT,
    ten_vt_tham_chieu: item.tenVTThamChieu,
    bo_phan: item.boPhan,
    so_luong_1_sp: item.soLuong1SP,
    dvt_mac_dinh: item.dvtMacDinh,
    bat_buoc: item.batBuoc,
    ghi_chu: item.ghiChu,
    thu_tu: item.thuTu,
  };
}

export function fromSupabaseBomRow(row: Partial<SupabaseBomRow>, fallbackOrder = 0): ProductBomItem | null {
  return normalizeBomItem(
    {
      id: row.id,
      loaiSP: row.loai_sp,
      targetType: row.target_type,
      maVT: row.ma_vt,
      tenVTThamChieu: row.ten_vt_tham_chieu,
      boPhan: row.bo_phan,
      soLuong1SP: row.so_luong_1_sp,
      dvtMacDinh: row.dvt_mac_dinh,
      batBuoc: row.bat_buoc,
      ghiChu: row.ghi_chu,
      thuTu: row.thu_tu,
    },
    fallbackOrder
  );
}

export function mapLoaiSPToProductTypeKey(loaiSP?: string): ProductTypeKey | null {
  const s = (loaiSP || "").trim();
  if (s === "AoCoTron") return "AoCoTron";
  if (s === "AoTru" || s === "AoPolo") return "AoTru";
  if (s === "BoCoTron") return "BoCoTron";
  if (s === "BoTru") return "BoTru";
  return null;
}

export interface BomColorInput {
  ten?: string;
  maVai?: string;
  maVaiQuan?: string;
  mauPhoi?: string[];
  mauPhoiQuan?: string[];
  boCoTheoMau?: "ao" | "phoiAo" | "quan" | "phoiQuan" | "boSoc";
  boCoSoc?: Partial<BoCoSocMetadata>;
  slDuKien?: number;
  slThucTe?: number;
}

export interface BomLenhCatPhuLieuRow {
  maPL: string;
  tenPL: string;
  soLuong: number;
  donGia: number;
  dvt: string;
  apDungCho: "ao" | "quan" | "chung";
  mauIdx?: number;
}

export function matchColorVariantInKho(
  variants: KhoAccessoryItem[],
  colorName: string,
  fabricSku: string
): KhoAccessoryItem | null {
  if (variants.length === 0) return null;

  const vaiMatch = (fabricSku || "").trim().toUpperCase().match(/^VAI-(\d+)$/);
  if (vaiMatch) {
    const num = vaiMatch[1].padStart(2, "0");
    const byNum = variants.find((v) => {
      const upper = (v.maVT || "").trim().toUpperCase();
      return upper === `BO-${num}` || upper === `NUT-${num}`;
    });
    if (byNum) return byNum;
  }

  const target = stripAccents(colorName);
  if (!target) return null;

  const extractVariantColor = (v: KhoAccessoryItem): string => {
    const rawColor = stripAccents(v.mauSac || "");
    if (rawColor) return rawColor;
    return stripAccents(v.tenVT || "")
      .replace(/^(bo co tron\s*-\s*|bo co\s*-\s*|bo\s+|nut\s*-\s*|nut\s+)/, "")
      .trim();
  };

  const pickBest = (candidates: KhoAccessoryItem[]): KhoAccessoryItem | null => {
    if (candidates.length === 0) return null;
    const standardPrefix = candidates.find((v) => {
      const upper = (v.maVT || "").trim().toUpperCase();
      return upper.startsWith("BO-") || upper.startsWith("NUT-");
    });
    const inStock = candidates.find((v) => (Number(v.tonKho) || 0) > 0);
    // Prefer standard BO-/NUT- if it has stock; otherwise prefer stocked PL-* before zero-stock standard
    if (standardPrefix && (Number(standardPrefix.tonKho) || 0) > 0) return standardPrefix;
    return inStock || standardPrefix || candidates[0];
  };

  const exactColorMatches = variants.filter((v) => extractVariantColor(v) === target);
  if (exactColorMatches.length > 0) return pickBest(exactColorMatches);

  // Fallback: strip trailing numeric dye code (e.g. "kem 029" -> "kem") if no exact match
  const baseTarget = target.replace(/\s+\d+[a-z]*$/, "").trim();
  if (baseTarget && baseTarget !== target) {
    const baseMatches = variants.filter((v) => extractVariantColor(v) === baseTarget);
    if (baseMatches.length > 0) return pickBest(baseMatches);
  }

  const partial = variants.filter((v) => {
    const vColor = extractVariantColor(v);
    const vName = stripAccents(v.tenVT || "");
    return (vColor && (vColor.includes(target) || target.includes(vColor))) || vName.includes(target);
  });
  return pickBest(partial);
}

/**
 * Expands the configured 4-product-type BOM (from Kho Phu Lieu / Supabase)
 * into concrete `LenhCatPhuLieu` rows for a Cutting Order (`LenhCatModal`).
 * - `group_bo` and `group_nut` automatically resolve matching color variants (`BO-xx`, `NUT-xx`)
 *   against `dsMau` with `mauIdx` so outsource slips display per-color Bo/Nut accurately.
 * - `boPhan` preserves exact `"ao" | "quan" | "chung"` separation so sewing slips only print
 *   the workshop's own materials while packing items still count into Lệnh Cắt COGS.
 */
export function buildLenhCatPhuLieuFromBom(params: {
  loaiSP?: string;
  tongSL: number;
  dsMau: BomColorInput[];
  khoVaiList?: Array<{ maVT: string; tenVT?: string; mauSac?: string; tenChuan?: string }>;
  khoPhuLieuList: KhoAccessoryItem[];
  bomItems?: ProductBomItem[];
  hasBomConfig?: boolean;
}): BomLenhCatPhuLieuRow[] {
  const {
    loaiSP,
    tongSL,
    dsMau,
    khoVaiList = [],
    khoPhuLieuList,
    bomItems = [],
    hasBomConfig = false,
  } = params;

  const productType = mapLoaiSPToProductTypeKey(loaiSP);
  const safeTongSL = Math.max(0, Number(tongSL) || 0);

  let activeBom: ProductBomItem[] = [];
  if (productType) {
    const savedForType = bomItems
      .filter((item) => item.loaiSP === productType)
      .sort((a, b) => a.thuTu - b.thuTu || a.id.localeCompare(b.id));
    activeBom = hasBomConfig ? savedForType : buildDefaultBomForProductType(productType, khoPhuLieuList);
  } else {
    // PhuKien / Quần lẻ fallback: chỉ lấy vật tư quần & đóng gói thật từ Kho
    const pants = resolveAccessoryItemInKho("THUNQUAN", "Thun quần", khoPhuLieuList);
    const zipper = resolveAccessoryItemInKho("DAYKEO", "Dây kéo", khoPhuLieuList);
    const tag = resolveAccessoryItemInKho("THEBAI", "Thẻ bài", khoPhuLieuList);
    const bag = resolveAccessoryItemInKho("BAOBI_GIAY", "Bao bì + Giấy", khoPhuLieuList);
    const fallback: BomLenhCatPhuLieuRow[] = [];
    if (pants) fallback.push({ maPL: pants.maVT, tenPL: pants.tenVT, soLuong: safeTongSL, donGia: Number(pants.donGia) || 0, dvt: pants.dvt || "sp", apDungCho: "quan" });
    if (zipper) fallback.push({ maPL: zipper.maVT, tenPL: zipper.tenVT, soLuong: safeTongSL, donGia: Number(zipper.donGia) || 0, dvt: zipper.dvt || "sp", apDungCho: "quan" });
    if (tag) fallback.push({ maPL: tag.maVT, tenPL: tag.tenVT, soLuong: safeTongSL, donGia: Number(tag.donGia) || 0, dvt: tag.dvt || "sp", apDungCho: "chung" });
    if (bag) fallback.push({ maPL: bag.maVT, tenPL: bag.tenVT, soLuong: safeTongSL, donGia: Number(bag.donGia) || 0, dvt: bag.dvt || "sp", apDungCho: "chung" });
    return fallback;
  }

  const rows: BomLenhCatPhuLieuRow[] = [];
  const boVariants = khoPhuLieuList.filter(isBoInventoryItem);
  const nutVariants = khoPhuLieuList.filter(isNutInventoryItem);

  const resolveColorTarget = (mau: BomColorInput, useBoCoSource: boolean): { colorName: string; fabricSku: string } => {
    if (useBoCoSource && mau.boCoTheoMau) {
      if (mau.boCoTheoMau === "phoiAo") return { colorName: mau.mauPhoi?.[0] || mau.ten || "", fabricSku: "" };
      if (mau.boCoTheoMau === "quan") {
        const v = khoVaiList.find((x) => x.maVT === mau.maVaiQuan);
        return {
          colorName: v?.mauSac || v?.tenChuan || v?.tenVT || "",
          fabricSku: mau.maVaiQuan || "",
        };
      }
      if (mau.boCoTheoMau === "phoiQuan") {
        return { colorName: mau.mauPhoiQuan?.[0] || mau.mauPhoi?.[0] || "", fabricSku: "" };
      }
    }
    return { colorName: mau.ten || "", fabricSku: mau.maVai || "" };
  };

  for (const bom of activeBom) {
    const rate = Math.max(0, Number(bom.soLuong1SP) || 0);
    const apDungCho: "ao" | "quan" | "chung" = bom.boPhan;

    if (bom.targetType === "group_bo" || bom.targetType === "group_nut") {
      const isBo = bom.targetType === "group_bo";
      const variants = isBo ? boVariants : nutVariants;
      const fallbackPrice = resolveGroupUnitPrice(variants);
      const fallbackDvt = resolveGroupDvt(variants, bom.dvtMacDinh || "bộ");

      const validColors = (dsMau || []).filter(
        (m) => Boolean((m.ten || "").trim() || (m.maVai || "").trim() || m.boCoTheoMau)
      );

      if (validColors.length > 0 && variants.length > 0) {
        let addedPerColor = 0;
        dsMau.forEach((mau, idx) => {
          const isStripedChoice = isBo && mau.boCoTheoMau === "boSoc" && mau.boCoSoc?.coSoc;
          const { colorName, fabricSku } = resolveColorTarget(mau, isBo);
          if (!isStripedChoice && !colorName && !fabricSku) return;
          const matched = isStripedChoice
            ? matchStripedBoInKho(variants, mau.boCoSoc)
            : matchColorVariantInKho(variants, colorName, fabricSku);
          const colorQtyBase =
            Number(mau.slThucTe || mau.slDuKien || 0) ||
            (safeTongSL > 0 ? Math.round(safeTongSL / Math.max(1, validColors.length)) : 0);
          const qty = Math.max(0, Number((colorQtyBase * rate).toFixed(2)));
          if (matched) {
            rows.push({
              maPL: matched.maVT,
              tenPL: matched.tenVT,
              soLuong: qty,
              donGia: Number(matched.donGia) || fallbackPrice,
              dvt: matched.dvt || fallbackDvt,
              apDungCho,
              mauIdx: idx,
            });
            addedPerColor += 1;
          } else {
            const stripedName = isStripedChoice ? formatBoCoSocOrderLabel(mau.boCoSoc) : "";
            const rep = variants[0];
            rows.push({
              maPL: isStripedChoice ? `BOCO-AUTO-${idx}` : rep ? rep.maVT : bom.maVT,
              tenPL: stripedName || `${isBo ? "Bo cổ" : "Nút"} - ${colorName || `Màu ${idx + 1}`}`,
              soLuong: qty,
              donGia: fallbackPrice,
              dvt: fallbackDvt,
              apDungCho,
              mauIdx: idx,
            });
            addedPerColor += 1;
          }
        });
        if (addedPerColor > 0) continue;
      }

      const rep = variants[0];
      rows.push({
        maPL: rep ? rep.maVT : bom.maVT,
        tenPL: rep ? rep.tenVT : bom.tenVTThamChieu,
        soLuong: Math.max(0, Number((safeTongSL * rate).toFixed(2))),
        donGia: rep ? Number(rep.donGia) || fallbackPrice : fallbackPrice,
        dvt: fallbackDvt,
        apDungCho,
      });
      continue;
    }

    const matchedKho = resolveAccessoryItemInKho(bom.maVT, bom.tenVTThamChieu, khoPhuLieuList);
    rows.push({
      maPL: matchedKho ? matchedKho.maVT : bom.maVT,
      tenPL: matchedKho ? matchedKho.tenVT : bom.tenVTThamChieu || bom.maVT,
      soLuong: Math.max(0, Number((safeTongSL * rate).toFixed(2))),
      donGia: matchedKho ? Number(matchedKho.donGia) || 0 : 0,
      dvt: matchedKho ? matchedKho.dvt || bom.dvtMacDinh : bom.dvtMacDinh,
      apDungCho,
    });
  }

  return rows;
}

/**
 * Resolves Lệnh Cắt accessories strictly from Bảng vật tư 4 mẫu SP whenever BOM
 * is configured for `AoCoTron` / `AoTru` / `BoCoTron` / `BoTru` — without injecting
 * or removing extra items outside the configured BOM.
 */
export type BrandKey = "ManPJ" | "Polomimin";

export function isDayKeoBomOrRow(item: {
  maVT?: string;
  maPL?: string;
  tenVTThamChieu?: string;
  tenPL?: string;
  apDungCho?: string;
  boPhan?: string;
}): boolean {
  const scope = item.apDungCho || item.boPhan;
  if (scope && scope !== "quan") return false;
  const code = String(item.maVT || item.maPL || "").trim().toUpperCase();
  const norm = stripAccents(String(item.tenVTThamChieu || item.tenPL || ""));
  if (code === "DAYKEO" || code === "DK") return true;
  return norm.includes("day keo") || norm.includes("khoa keo") || norm.includes("daykeo");
}

/**
 * Nâng cấp định mức legacy (version < 2): Bộ Tròn và Bộ Trụ sử dụng 2 dây kéo / 1 quần.
 */
export function upgradeLegacyBoZipperRate(items: ProductBomItem[]): {
  items: ProductBomItem[];
  changed: boolean;
} {
  if (!Array.isArray(items) || items.length === 0) {
    return { items: [], changed: false };
  }
  let changed = false;
  const next = items.map((item) => {
    if (
      (item.loaiSP === "BoCoTron" || item.loaiSP === "BoTru") &&
      isDayKeoBomOrRow(item) &&
      Number(item.soLuong1SP) === 1
    ) {
      changed = true;
      return {
        ...item,
        soLuong1SP: 2,
      };
    }
    return item;
  });
  return { items: changed ? next : items, changed };
}

export function isPackagingBomOrRow(item: {
  maVT?: string;
  maPL?: string;
  tenVTThamChieu?: string;
  tenPL?: string;
  apDungCho?: string;
  boPhan?: string;
}): boolean {
  const scope = item.apDungCho || item.boPhan;
  if (scope && scope !== "chung") return false;
  const code = String(item.maVT || item.maPL || "").trim().toUpperCase();
  const norm = stripAccents(String(item.tenVTThamChieu || item.tenPL || ""));
  if (norm.includes("giay co") || norm.includes("the bai") || norm.includes("day xo")) {
    return false;
  }
  const explicitCodes = new Set(["BAOBI_GIAY", "PL-115", "PL-112", "BOCMIN", "BOCTRANG", "BOCKIENGDEN", "BOCZIP"]);
  if (explicitCodes.has(code)) return true;
  return norm.includes("bao bi");
}

export function isBrandSizeLabelBomOrRow(item: {
  maVT?: string;
  maPL?: string;
  tenVTThamChieu?: string;
  tenPL?: string;
  apDungCho?: string;
  boPhan?: string;
}): boolean {
  const scope = item.apDungCho || item.boPhan;
  if (scope && scope !== "ao") return false;
  const code = String(item.maVT || item.maPL || "").trim().toUpperCase();
  const norm = stripAccents(String(item.tenVTThamChieu || item.tenPL || ""));
  if (
    norm.includes("the bai") ||
    norm.includes("day xo") ||
    norm.includes("ep keo") ||
    norm.includes("bao bi") ||
    norm.includes("giay")
  ) {
    return false;
  }
  if (code === "PL-111" || code === "EPNHAN") return true;
  return norm.includes("nhan size") || norm.includes("ep nhan") || norm.includes("nhan ep");
}

export function isBrandHangtagBomOrRow(item: {
  maVT?: string;
  maPL?: string;
  tenVTThamChieu?: string;
  tenPL?: string;
  apDungCho?: string;
  boPhan?: string;
}): boolean {
  const scope = item.apDungCho || item.boPhan;
  if (scope && scope !== "chung") return false;
  const code = String(item.maVT || item.maPL || "").trim().toUpperCase();
  const norm = stripAccents(String(item.tenVTThamChieu || item.tenPL || ""));
  if (
    norm.includes("giay co") ||
    norm.includes("bao bi") ||
    norm.includes("nhan size") ||
    norm.includes("ep nhan") ||
    norm.includes("nhan ep") ||
    norm.includes("day xo") ||
    norm.includes("ep keo") ||
    norm.includes("thun quan") ||
    norm.includes("day keo")
  ) {
    return false;
  }
  const explicitCodes = new Set(["PL-114", "PL-117", "THEBAI", "TB-MIN"]);
  if (explicitCodes.has(code)) return true;
  return norm.includes("the bai");
}

function findBrandAccessoryInKho(
  thuongHieu: BrandKey,
  inventory: KhoAccessoryItem[],
  matcher: (normTen: string, normLoai: string) => boolean,
  fallbackSkus: string[]
): KhoAccessoryItem | null {
  if (!Array.isArray(inventory) || inventory.length === 0) return null;
  const brandNeedles =
    thuongHieu === "ManPJ" ? ["manpj", "man pj"] : ["polomimin"];

  const matches = inventory.filter((item) => {
    const normTen = stripAccents(`${item.tenVT || ""} ${item.tenChuan || ""}`);
    const normLoai = stripAccents(item.loai || "");
    return matcher(normTen, normLoai) && brandNeedles.some((needle) => normTen.includes(needle));
  });

  if (matches.length > 0) {
    return matches.find((m) => (Number(m.tonKho) || 0) > 0) || matches[0];
  }

  for (const sku of fallbackSkus) {
    const found = inventory.find((item) => (item.maVT || "").trim().toUpperCase() === sku);
    if (found) return found;
  }
  return null;
}

export function findBrandSizeLabelInKho(
  thuongHieu: BrandKey,
  inventory: KhoAccessoryItem[]
): KhoAccessoryItem | null {
  return findBrandAccessoryInKho(
    thuongHieu,
    inventory,
    (normTen, normLoai) => {
      const isLabel =
        normTen.includes("nhan size") ||
        normTen.includes("nhan ep") ||
        normTen.includes("ep nhan") ||
        normLoai.includes("nhan");
      const excluded =
        normTen.includes("bao bi") || normTen.includes("the bai") || normTen.includes("day xo");
      return !excluded && isLabel;
    },
    [thuongHieu === "ManPJ" ? "PL-116" : "PL-111"]
  );
}

export function findBrandPackagingInKho(
  thuongHieu: BrandKey,
  inventory: KhoAccessoryItem[]
): KhoAccessoryItem | null {
  return findBrandAccessoryInKho(
    thuongHieu,
    inventory,
    (normTen, normLoai) => normTen.includes("bao bi") || normLoai.includes("bao bi"),
    thuongHieu === "Polomimin" ? ["BAOBI_GIAY"] : ["PL-115"]
  );
}

export function findBrandHangtagInKho(
  thuongHieu: BrandKey,
  inventory: KhoAccessoryItem[]
): KhoAccessoryItem | null {
  return findBrandAccessoryInKho(
    thuongHieu,
    inventory,
    (normTen) => {
      const excluded =
        normTen.includes("bao bi") ||
        normTen.includes("nhan size") ||
        normTen.includes("ep nhan") ||
        normTen.includes("nhan ep") ||
        normTen.includes("day xo");
      return !excluded && normTen.includes("the bai");
    },
    thuongHieu === "ManPJ" ? ["PL-117"] : ["PL-114", "THEBAI"]
  );
}

export function applyBrandPackagingToPhuLieu<
  T extends {
    maPL: string;
    tenPL: string;
    soLuong: number;
    donGia: number;
    dvt: string;
    apDungCho?: "ao" | "quan" | "chung";
  }
>(
  rows: T[],
  thuongHieu: BrandKey | "" | undefined,
  khoPhuLieuList: KhoAccessoryItem[]
): T[] {
  if (!thuongHieu || !Array.isArray(rows) || rows.length === 0) return rows;
  const targetPkg = findBrandPackagingInKho(thuongHieu, khoPhuLieuList);
  const targetSizeLabel = findBrandSizeLabelInKho(thuongHieu, khoPhuLieuList);
  const targetHangtag = findBrandHangtagInKho(thuongHieu, khoPhuLieuList);
  if (!targetPkg && !targetSizeLabel && !targetHangtag) return rows;

  let changed = false;
  const replaceWithTarget = (
    row: T,
    target: KhoAccessoryItem,
    nextScope: "ao" | "quan" | "chung",
    defaultDvt: string
  ): T => {
    const nextPrice = Number(target.donGia) > 0 ? Number(target.donGia) : row.donGia;
    const nextDvt = target.dvt || row.dvt || defaultDvt;
    const targetScope = row.apDungCho === nextScope ? row.apDungCho : nextScope;
    if (
      row.maPL === target.maVT &&
      row.tenPL === target.tenVT &&
      row.donGia === nextPrice &&
      row.dvt === nextDvt &&
      row.apDungCho === targetScope
    ) {
      return row;
    }
    changed = true;
    return {
      ...row,
      maPL: target.maVT,
      tenPL: target.tenVT,
      donGia: nextPrice,
      dvt: nextDvt,
      apDungCho: targetScope,
    };
  };

  const next = rows.map((row) => {
    if (targetPkg && isPackagingBomOrRow(row)) {
      return replaceWithTarget(row, targetPkg, "chung", "sp");
    }
    if (targetHangtag && isBrandHangtagBomOrRow(row)) {
      return replaceWithTarget(row, targetHangtag, "chung", "cái");
    }
    if (targetSizeLabel && isBrandSizeLabelBomOrRow(row)) {
      return replaceWithTarget(row, targetSizeLabel, row.apDungCho || "ao", "cái");
    }
    return row;
  });

  return changed ? next : rows;
}

export function resolveStrictBomLenhCatPhuLieu(params: {
  loaiSP?: string;
  tongSL: number;
  dsMau: BomColorInput[];
  khoVaiList?: Array<{ maVT: string; tenVT?: string; mauSac?: string; tenChuan?: string }>;
  khoPhuLieuList: KhoAccessoryItem[];
  bomItems?: ProductBomItem[];
  hasBomConfig?: boolean;
  fallbackCatalog?: KhoAccessoryItem[];
  thuongHieu?: BrandKey | "";
}): BomLenhCatPhuLieuRow[] {
  const {
    loaiSP,
    tongSL,
    dsMau,
    khoVaiList = [],
    khoPhuLieuList,
    bomItems = [],
    hasBomConfig = false,
    fallbackCatalog = [],
    thuongHieu,
  } = params;

  const productType = mapLoaiSPToProductTypeKey(loaiSP);
  const bomForType = productType
    ? bomItems.filter((item) => item.loaiSP === productType)
    : [];

  if (productType && hasBomConfig && bomForType.length > 0) {
    const strictRows = buildLenhCatPhuLieuFromBom({
      loaiSP,
      tongSL,
      dsMau,
      khoVaiList,
      khoPhuLieuList,
      bomItems,
      hasBomConfig: true,
    });
    return applyBrandPackagingToPhuLieu(strictRows, thuongHieu, khoPhuLieuList);
  }

  const baseRows = buildLenhCatPhuLieuFromBom({
    loaiSP,
    tongSL,
    dsMau,
    khoVaiList,
    khoPhuLieuList,
    bomItems,
    hasBomConfig: false,
  });
  const withPressing = applyShirtPressingDefaults(baseRows, loaiSP, tongSL, khoPhuLieuList);
  const withDefaults = applyLenhCatAccessoryDefaults(
    withPressing,
    loaiSP,
    tongSL,
    khoPhuLieuList,
    fallbackCatalog
  );
  return applyBrandPackagingToPhuLieu(withDefaults, thuongHieu, khoPhuLieuList);
}

/**
 * Syncs order-quantity changes and color/Bo/Nut quantity updates against the exact
 * `soLuong1SP` multipliers defined in Bảng vật tư 4 mẫu SP (e.g. DAYKEO = 2/sp, NUT = 2/sp).
 */
export function syncStrictBomQuantitiesAndColors<
  T extends {
    maPL: string;
    tenPL: string;
    soLuong: number;
    donGia: number;
    dvt: string;
    apDungCho?: "ao" | "quan" | "chung";
    mauIdx?: number;
  }
>(params: {
  currentRows: T[];
  loaiSP?: string;
  prevTongSL: number;
  nextTongSL: number;
  dsMau: BomColorInput[];
  khoVaiList?: Array<{ maVT: string; tenVT?: string; mauSac?: string; tenChuan?: string }>;
  khoPhuLieuList: KhoAccessoryItem[];
  bomItems?: ProductBomItem[];
  hasBomConfig?: boolean;
  syncColorGroups?: boolean;
}): T[] {
  const {
    currentRows,
    loaiSP,
    prevTongSL,
    nextTongSL,
    dsMau,
    khoVaiList = [],
    khoPhuLieuList,
    bomItems = [],
    hasBomConfig = false,
    syncColorGroups = false,
  } = params;

  const productType = mapLoaiSPToProductTypeKey(loaiSP);
  const scopedBom = productType && hasBomConfig
    ? bomItems.filter((item) => item.loaiSP === productType)
    : [];
  const safePrev = Math.max(0, Number(prevTongSL) || 0);
  const safeNext = Math.max(0, Number(nextTongSL) || 0);

  const findRateForRow = (row: T): number | null => {
    if (scopedBom.length === 0) return null;
    const upperMa = (row.maPL || "").trim().toUpperCase();
    const normTen = stripAccents(row.tenPL || "");

    if (isBoInventoryItem({ maVT: row.maPL, tenVT: row.tenPL, loai: "" })) {
      const boBom = scopedBom.find((b) => b.targetType === "group_bo");
      return boBom ? Math.max(0, Number(boBom.soLuong1SP) || 0) : null;
    }
    if (isNutInventoryItem({ maVT: row.maPL, tenVT: row.tenPL, loai: "" })) {
      const nutBom = scopedBom.find((b) => b.targetType === "group_nut");
      return nutBom ? Math.max(0, Number(nutBom.soLuong1SP) || 0) : null;
    }

    if (isPackagingBomOrRow(row)) {
      const pkgBom = scopedBom.find((b) => b.targetType === "sku" && isPackagingBomOrRow(b));
      if (pkgBom) return Math.max(0, Number(pkgBom.soLuong1SP) || 0);
    }

    if (isBrandSizeLabelBomOrRow(row)) {
      const labelBom = scopedBom.find((b) => b.targetType === "sku" && isBrandSizeLabelBomOrRow(b));
      if (labelBom) return Math.max(0, Number(labelBom.soLuong1SP) || 0);
    }

    if (isBrandHangtagBomOrRow(row)) {
      const tagBom = scopedBom.find((b) => b.targetType === "sku" && isBrandHangtagBomOrRow(b));
      if (tagBom) return Math.max(0, Number(tagBom.soLuong1SP) || 0);
    }

    if (isDayKeoBomOrRow(row)) {
      const dkBom = scopedBom.find((b) => b.targetType === "sku" && isDayKeoBomOrRow(b));
      if (dkBom) return Math.max(0, Number(dkBom.soLuong1SP) || 0);
    }

    const matchedBom = scopedBom.find((b) => {
      if (b.targetType !== "sku") return false;
      if (row.apDungCho && b.boPhan !== row.apDungCho) return false;
      if ((b.maVT || "").trim().toUpperCase() === upperMa) return true;
      const resolved = resolveAccessoryItemInKho(b.maVT, b.tenVTThamChieu, khoPhuLieuList);
      if (resolved && resolved.maVT.trim().toUpperCase() === upperMa) return true;
      const normRef = stripAccents(b.tenVTThamChieu || "");
      return Boolean(normTen && normRef && (normTen === normRef || normTen.includes(normRef)));
    });
    return matchedBom ? Math.max(0, Number(matchedBom.soLuong1SP) || 0) : null;
  };

  // Rebuild dynamic color-matched BO/NUT rows from BOM if group_bo / group_nut exist in BOM
  const hasGroupBoOrNutInBom =
    syncColorGroups &&
    scopedBom.some((b) => b.targetType === "group_bo" || b.targetType === "group_nut");
  const bomColorRows = hasGroupBoOrNutInBom
    ? buildLenhCatPhuLieuFromBom({
        loaiSP,
        tongSL: safeNext,
        dsMau,
        khoVaiList,
        khoPhuLieuList,
        bomItems,
        hasBomConfig: true,
      }).filter((r) =>
        isBoInventoryItem({ maVT: r.maPL, tenVT: r.tenPL, loai: "" }) ||
        isNutInventoryItem({ maVT: r.maPL, tenVT: r.tenPL, loai: "" })
      )
    : [];

  let nextRows: T[] = currentRows;

  if (hasGroupBoOrNutInBom) {
    const nonGroupRows = currentRows.filter(
      (r) =>
        !isBoInventoryItem({ maVT: r.maPL, tenVT: r.tenPL, loai: "" }) &&
        !isNutInventoryItem({ maVT: r.maPL, tenVT: r.tenPL, loai: "" }) &&
        !(typeof r.maPL === "string" && r.maPL.startsWith("BOCO-AUTO-"))
    );
    const bomBoRows = bomColorRows.filter((r) =>
      isBoInventoryItem({ maVT: r.maPL, tenVT: r.tenPL, loai: "" })
    ) as unknown as T[];
    const bomNutRows = bomColorRows.filter((r) =>
      isNutInventoryItem({ maVT: r.maPL, tenVT: r.tenPL, loai: "" })
    ) as unknown as T[];
    nextRows = [...bomBoRows, ...bomNutRows, ...nonGroupRows];
  }

  return nextRows.map((row) => {
    // Per-color rows were already computed accurately from dsMau above
    if (
      hasGroupBoOrNutInBom &&
      (isBoInventoryItem({ maVT: row.maPL, tenVT: row.tenPL, loai: "" }) ||
        isNutInventoryItem({ maVT: row.maPL, tenVT: row.tenPL, loai: "" }))
    ) {
      return row;
    }

    const explicitRate = findRateForRow(row);
    const isOrderWideStandardRow =
      explicitRate !== null ||
      isEpKeoTruRow(row) ||
      isEpNhanRow(row) ||
      row.apDungCho === "chung" ||
      row.apDungCho === "quan";

    if (!isOrderWideStandardRow || safePrev === safeNext) {
      if (explicitRate !== null && Number(row.soLuong) === 0 && safeNext > 0) {
        return { ...row, soLuong: Number((safeNext * explicitRate).toFixed(2)) };
      }
      return row;
    }

    const defaultRate =
      (productType === "BoCoTron" || productType === "BoTru") && isDayKeoBomOrRow(row) ? 2 : 1;
    const rate = explicitRate ?? defaultRate;
    const prevExpected = Number((safePrev * rate).toFixed(2));
    const currentQty = Number(row.soLuong) || 0;
    if (currentQty === 0 || Math.abs(currentQty - prevExpected) < 0.01) {
      const nextQty = Number((safeNext * rate).toFixed(2));
      if (currentQty !== nextQty) {
        return { ...row, soLuong: nextQty };
      }
    }
    return row;
  });
}

export const DEFAULT_PRESSING_PRICES = {
  EPKEOTRU: 300,
  EPNHAN: 300,
} as const;

export function isEpKeoTruRow(row: { maPL?: string; tenPL?: string }): boolean {
  const code = (row.maPL || "").trim().toUpperCase();
  const name = stripAccents(row.tenPL || "");
  return code === "EPKEOTRU" || name.includes("ep keo tru") || name.includes("epkeotru");
}

export function isEpNhanRow(row: { maPL?: string; tenPL?: string }): boolean {
  const code = (row.maPL || "").trim().toUpperCase();
  const name = stripAccents(row.tenPL || "");
  if (name.includes("giay") || name.includes("the bai") || name.includes("bao bi")) {
    return false;
  }
  return (
    code === "EPNHAN" ||
    code === "PL-111" ||
    name.includes("ep nhan") ||
    name.includes("epnhan") ||
    name.includes("nhan size ep")
  );
}

function findPressingItemInKho(
  sku: "EPKEOTRU" | "EPNHAN",
  khoPhuLieuList: KhoAccessoryItem[]
): KhoAccessoryItem | null {
  const preferredSkus = sku === "EPNHAN" ? ["EPNHAN", "PL-111"] : ["EPKEOTRU"];
  const keywords =
    sku === "EPNHAN"
      ? ["ep nhan", "nhan size ep", "nhan ep"]
      : ["ep keo tru", "keo tru"];
  return findInKhoBySkuOrKeywords(khoPhuLieuList, preferredSkus, keywords);
}

/**
 * Bảo đảm quy tắc mặc định Vật tư ÁO theo loại sản phẩm trong Lệnh cắt:
 * - Áo trụ / Bộ trụ / Áo Polo: Vật tư áo phải bao gồm EPKEOTRU và EPNHAN.
 * - Áo tròn / Bộ tròn: Vật tư áo chỉ cần EPNHAN, không cần EPKEOTRU.
 * - Liên kết trực tiếp vào mã vật tư thật trong Kho phụ liệu (nếu có, vd PL-111 / EPKEOTRU)
 *   và luôn gán số lượng theo tổng SL cắt dự kiến khi số lượng hiện tại bằng 0.
 */
export function applyShirtPressingDefaults<
  T extends {
    maPL: string;
    tenPL: string;
    soLuong: number;
    donGia: number;
    dvt: string;
    apDungCho?: "ao" | "quan" | "chung";
  }
>(
  rows: T[],
  loaiSP?: string,
  tongSL = 0,
  khoPhuLieuList: KhoAccessoryItem[] = [],
  options?: { removeUnneededEpKeoTru?: boolean; addMissing?: boolean }
): T[] {
  const productType = mapLoaiSPToProductTypeKey(loaiSP);
  if (!productType) return rows;

  const needsEpKeoTru = productType === "AoTru" || productType === "BoTru";
  const removeUnneeded = options?.removeUnneededEpKeoTru !== false;
  const addMissing = options?.addMissing !== false;
  const safeSL = Math.max(0, Number(tongSL) || 0);

  const resolvePressingItem = (
    sku: "EPKEOTRU" | "EPNHAN",
    defaultTen: string
  ): T => {
    const matchedKho = findPressingItemInKho(sku, khoPhuLieuList);
    const defaultPrice = DEFAULT_PRESSING_PRICES[sku];
    return {
      maPL: matchedKho ? matchedKho.maVT : sku,
      tenPL: matchedKho ? matchedKho.tenVT : defaultTen,
      soLuong: safeSL,
      donGia: matchedKho && Number(matchedKho.donGia) > 0 ? Number(matchedKho.donGia) : defaultPrice,
      dvt: matchedKho?.dvt || "cái",
      apDungCho: "ao",
    } as T;
  };

  let next = rows
    .filter((row) => (needsEpKeoTru || !removeUnneeded ? true : !isEpKeoTruRow(row)))
    .map((row) => {
      if (isEpKeoTruRow(row) || isEpNhanRow(row)) {
        const sku: "EPKEOTRU" | "EPNHAN" = isEpKeoTruRow(row) ? "EPKEOTRU" : "EPNHAN";
        const matchedKho = findPressingItemInKho(sku, khoPhuLieuList);
        const defaultPrice = DEFAULT_PRESSING_PRICES[sku];
        const hasCurrentSkuInKho = khoPhuLieuList.some(
          (k) => (k.maVT || "").trim().toUpperCase() === (row.maPL || "").trim().toUpperCase()
        );
        const shouldUpgradeSku = Boolean(matchedKho && !hasCurrentSkuInKho);
        const nextSoLuong = (Number(row.soLuong) || 0) === 0 && safeSL > 0 ? safeSL : row.soLuong;
        const resolvedPrice =
          shouldUpgradeSku && matchedKho && Number(matchedKho.donGia) > 0
            ? Number(matchedKho.donGia)
            : Number(row.donGia) > 0
              ? row.donGia
              : matchedKho && Number(matchedKho.donGia) > 0
                ? Number(matchedKho.donGia)
                : defaultPrice;

        return {
          ...row,
          maPL: shouldUpgradeSku && matchedKho ? matchedKho.maVT : row.maPL,
          tenPL: shouldUpgradeSku && matchedKho ? matchedKho.tenVT : row.tenPL,
          dvt: shouldUpgradeSku && matchedKho ? (matchedKho.dvt || row.dvt) : row.dvt,
          soLuong: nextSoLuong,
          apDungCho: "ao" as const,
          donGia: resolvedPrice,
        };
      }
      return row;
    });

  if (addMissing) {
    const extraToAdd: T[] = [];
    if (needsEpKeoTru && !next.some(isEpKeoTruRow)) {
      extraToAdd.push(resolvePressingItem("EPKEOTRU", "Ép keo trụ"));
    }
    if (!next.some(isEpNhanRow)) {
      extraToAdd.push(resolvePressingItem("EPNHAN", "Nhãn size ép / Ép nhãn"));
    }

    if (extraToAdd.length > 0) {
      next = [...next, ...extraToAdd];
    }
  }

  return next;
}

/**
 * Bảo đảm khi bấm "Điền mặc định" trong Lệnh cắt, bộ vật tư chuẩn theo loại SP
 * luôn có đủ các nhóm bắt buộc kể cả khi Kho phụ liệu live hoặc BOM đã lưu chưa
 * nhập đủ mã (vd: thiếu Dây kéo ở Bộ Tròn/Bộ Trụ hoặc thiếu nhóm Đóng gói & Chung).
 * Luôn ưu tiên khớp mã thật + đơn giá/ĐVT trong `khoPhuLieuList`, nếu chưa có
 * mới fallback sang `fallbackCatalog` (KHO_VAT_TU) / chuẩn mặc định để giữ nguyên
 * tách phiếu Áo / Quần / Đóng gói và tính đủ giá vốn.
 */
export function applyLenhCatAccessoryDefaults<
  T extends {
    maPL: string;
    tenPL: string;
    soLuong: number;
    donGia: number;
    dvt: string;
    apDungCho?: "ao" | "quan" | "chung";
  }
>(
  rows: T[],
  loaiSP?: string,
  tongSL = 0,
  khoPhuLieuList: KhoAccessoryItem[] = [],
  fallbackCatalog: KhoAccessoryItem[] = [],
  options?: { preferRealKhoOnly?: boolean; bomItems?: ProductBomItem[] }
): T[] {
  const productType = mapLoaiSPToProductTypeKey(loaiSP);
  const normLoai = stripAccents(loaiSP || "");
  if (!productType && !normLoai.includes("quan")) return rows;

  const def = productType ? PRODUCT_TYPE_DEFS[productType] : null;
  const needsPants = def ? def.hasPants : normLoai.includes("quan") || normLoai.includes("bo");
  const needsCollarSquare = def ? def.hasCollarAndButton : normLoai.includes("tru") || normLoai.includes("polo");
  const safeSL = Math.max(0, Number(tongSL) || 0);
  const preferRealKhoOnly = Boolean(options?.preferRealKhoOnly);
  const bomForType = productType && options?.bomItems
    ? options.bomItems.filter((item) => item.loaiSP === productType)
    : [];

  const hasMatchingRow = (codes: string[], keywords: string[], scope?: "quan" | "chung") =>
    rows.some((r) => {
      if (scope && r.apDungCho && r.apDungCho !== scope) return false;
      const upper = (r.maPL || "").trim().toUpperCase();
      const normName = stripAccents(r.tenPL || "");
      return (
        codes.some((c) => upper === c || upper.endsWith(`-${c}`)) ||
        keywords.some((kw) => normName.includes(stripAccents(kw)))
      );
    });

  const resolveOrFallback = (params: {
    sku: string;
    defaultTen: string;
    defaultDvt: string;
    defaultDonGia: number;
    apDungCho: "quan" | "chung";
    defaultRate?: number;
  }): T | null => {
    const { sku, defaultTen, defaultDvt, defaultDonGia, apDungCho, defaultRate = 1 } = params;
    const matchedLive = resolveAccessoryItemInKho(sku, defaultTen, khoPhuLieuList);
    if (matchedLive) {
      const matchedPrice = Number(matchedLive.donGia) || 0;
      const bomRate = bomForType.find(
        (b) => (b.maVT || "").trim().toUpperCase() === matchedLive.maVT.trim().toUpperCase()
      )?.soLuong1SP;
      const rate = Number.isFinite(bomRate) && Number(bomRate) > 0 ? Number(bomRate) : defaultRate;
      const qty = Math.max(0, Number((safeSL * rate).toFixed(2)));
      return {
        maPL: matchedLive.maVT,
        tenPL: matchedLive.tenVT,
        soLuong: qty,
        donGia: matchedPrice > 0 ? matchedPrice : defaultDonGia,
        dvt: matchedLive.dvt || defaultDvt,
        apDungCho,
      } as T;
    }

    if (preferRealKhoOnly) {
      return null;
    }

    const fallbackQty = Math.max(0, Number((safeSL * defaultRate).toFixed(2)));
    const matchedCatalog = resolveAccessoryItemInKho(sku, defaultTen, fallbackCatalog);
    if (matchedCatalog) {
      const catPrice = Number(matchedCatalog.donGia) || 0;
      return {
        maPL: matchedCatalog.maVT,
        tenPL: matchedCatalog.tenVT,
        soLuong: fallbackQty,
        donGia: catPrice > 0 ? catPrice : defaultDonGia,
        dvt: matchedCatalog.dvt || defaultDvt,
        apDungCho,
      } as T;
    }

    return {
      maPL: sku,
      tenPL: defaultTen,
      soLuong: fallbackQty,
      donGia: defaultDonGia,
      dvt: defaultDvt,
      apDungCho,
    } as T;
  };

  const extraRows: T[] = [];
  const pushResolved = (resolved: T | null) => {
    if (!resolved) return;
    const upperResolved = (resolved.maPL || "").trim().toUpperCase();
    const alreadyExists = [...rows, ...extraRows].some(
      (r) =>
        (!resolved.apDungCho || !r.apDungCho || r.apDungCho === resolved.apDungCho) &&
        (r.maPL || "").trim().toUpperCase() === upperResolved
    );
    if (!alreadyExists) extraRows.push(resolved);
  };

  if (needsPants) {
    if (!hasMatchingRow(["THUNQUAN", "PL-110", "TQ"], ["thun quan", "day thun quan", "thun lung", "lung thun", "cap quan"], "quan")) {
      pushResolved(
        resolveOrFallback({
          sku: "THUNQUAN",
          defaultTen: "Thun quần",
          defaultDvt: "sp",
          defaultDonGia: 1500,
          apDungCho: "quan",
        })
      );
    }
    if (!hasMatchingRow(["DAYKEO", "DK"], ["day keo", "khoa keo", "daykeo"], "quan")) {
      pushResolved(
        resolveOrFallback({
          sku: "DAYKEO",
          defaultTen: "Dây kéo",
          defaultDvt: "sp",
          defaultDonGia: 1400,
          apDungCho: "quan",
          defaultRate: 2,
        })
      );
    }
  }

  // Đóng gói & Chung cho cả Áo / Bộ
  if (productType) {
    if (needsCollarSquare) {
      if (!hasMatchingRow(["GIAYCOVUONG", "GCV", "GIAYCOTRON", "GCT"], ["giay co", "lot co tru", "lot co vuong"], "chung")) {
        pushResolved(
          resolveOrFallback({
            sku: "GIAYCOVUONG",
            defaultTen: "Giấy cổ vuông",
            defaultDvt: "sp",
            defaultDonGia: 300,
            apDungCho: "chung",
          })
        );
      }
    } else if (!hasMatchingRow(["GIAYCOTRON", "GCT", "GIAYCOVUONG", "GCV"], ["giay co", "giay tron", "lot co tron"], "chung")) {
      pushResolved(
        resolveOrFallback({
          sku: "GIAYCOTRON",
          defaultTen: "Giấy cổ tròn",
          defaultDvt: "sp",
          defaultDonGia: 300,
          apDungCho: "chung",
        })
      );
    }

    if (!hasMatchingRow(["THEBAI", "PL-114", "TB-MIN"], ["the bai", "hang tag", "tag giay"], "chung")) {
      pushResolved(
        resolveOrFallback({
          sku: "THEBAI",
          defaultTen: "Thẻ bài",
          defaultDvt: "sp",
          defaultDonGia: 700,
          apDungCho: "chung",
        })
      );
    }

    if (!hasMatchingRow(["DAYXOMAC", "DXM"], ["day xo", "xo mac", "day treo mac"], "chung")) {
      pushResolved(
        resolveOrFallback({
          sku: "DAYXOMAC",
          defaultTen: "Dây xỏ mác",
          defaultDvt: "sp",
          defaultDonGia: 200,
          apDungCho: "chung",
        })
      );
    }

    if (
      !hasMatchingRow(
        ["BAOBI_GIAY", "BOCTRANG", "BOCMIN", "BOCMYLE", "BOCKIENGDEN", "PL-112", "BOCZIP"],
        ["bao bi", "boc ", "tui zip", "tui pe", "bich bong", "tui dong goi"],
        "chung"
      )
    ) {
      pushResolved(
        resolveOrFallback({
          sku: "BAOBI_GIAY",
          defaultTen: "Bao bì + Giấy",
          defaultDvt: "sp",
          defaultDonGia: 700,
          apDungCho: "chung",
        })
      );
    }
  }

  return extraRows.length > 0 ? [...rows, ...extraRows] : rows;
}

/**
 * Nâng cấp toàn bộ các dòng phụ liệu có mã cũ / mã ngoài kho (THEBAI -> PL-114,
 * THUNQUAN -> PL-110, EPNHAN -> PL-111, BOCO-AUTO/NUT-AUTO -> BO-.../NUT-..., v.v.)
 * về đúng mã thật & đơn giá hiện hành trong Kho phụ liệu của xưởng (kể cả qua BOM 4 mẫu SP).
 */
export function reconcileDsPhuLieuWithKho<
  T extends {
    maPL: string;
    tenPL: string;
    soLuong: number;
    donGia: number;
    dvt: string;
    apDungCho?: "ao" | "quan" | "chung";
    mauIdx?: number;
  }
>(
  rows: T[],
  khoPhuLieuList: KhoAccessoryItem[],
  dsMau: BomColorInput[] = [],
  options?: { loaiSP?: string; bomItems?: ProductBomItem[] }
): T[] {
  if (!Array.isArray(rows) || rows.length === 0 || khoPhuLieuList.length === 0) {
    return rows;
  }
  const boVariants = khoPhuLieuList.filter(isBoInventoryItem);
  const nutVariants = khoPhuLieuList.filter(isNutInventoryItem);
  const productType = mapLoaiSPToProductTypeKey(options?.loaiSP);
  const scopedBom = productType && options?.bomItems
    ? options.bomItems.filter((item) => item.loaiSP === productType && item.targetType === "sku")
    : [];

  let changed = false;
  const next = rows.map((row) => {
    const upperMa = (row.maPL || "").trim().toUpperCase();
    const normTen = stripAccents(row.tenPL || "");
    const mauObj = row.mauIdx !== undefined ? dsMau[row.mauIdx] : undefined;
    const isRowForStripedCollar =
      (upperMa.startsWith("BOCO-") || isBoInventoryItem({ maVT: row.maPL, tenVT: row.tenPL, loai: "Bo cổ" })) &&
      (mauObj?.boCoTheoMau === "boSoc" || isStripedBoMaterial({ maMau: row.maPL, tenMau: row.tenPL }));

    if (isRowForStripedCollar) {
      const matchedStriped = mauObj?.boCoSoc?.coSoc
        ? matchStripedBoInKho(boVariants, mauObj.boCoSoc)
        : null;
      if (matchedStriped) {
        if (
          upperMa !== matchedStriped.maVT.toUpperCase() ||
          row.tenPL !== matchedStriped.tenVT
        ) {
          changed = true;
          return {
            ...row,
            maPL: matchedStriped.maVT,
            tenPL: matchedStriped.tenVT,
            dvt: matchedStriped.dvt || row.dvt,
            donGia: Number(matchedStriped.donGia) || row.donGia,
          };
        }
        return row;
      }

      const stripedLabel =
        mauObj?.boCoSoc?.coSoc
          ? formatBoCoSocOrderLabel(mauObj.boCoSoc) || row.tenPL
          : row.tenPL;
      const autoCode =
        row.mauIdx !== undefined ? `BOCO-AUTO-${row.mauIdx}` : upperMa.startsWith("BOCO-") ? row.maPL : "BOCO-AUTO";
      const currentIsRealNonStriped =
        Boolean(upperMa && khoPhuLieuList.some((k) => (k.maVT || "").trim().toUpperCase() === upperMa)) &&
        !isStripedBoMaterial({ maMau: row.maPL, tenMau: row.tenPL });
      if (currentIsRealNonStriped || (stripedLabel && row.tenPL !== stripedLabel)) {
        changed = true;
        return {
          ...row,
          maPL: currentIsRealNonStriped ? autoCode : row.maPL || autoCode,
          tenPL: stripedLabel || row.tenPL,
          dvt: row.dvt || "bộ",
        };
      }
      return row;
    }

    const existingExact = upperMa
      ? khoPhuLieuList.find((k) => (k.maVT || "").trim().toUpperCase() === upperMa)
      : undefined;
    if (existingExact) {
      if ((Number(row.donGia) || 0) <= 0 && Number(existingExact.donGia) > 0) {
        changed = true;
        return { ...row, donGia: Number(existingExact.donGia) };
      }
      return row;
    }

    let matched: KhoAccessoryItem | null = null;

    if (upperMa.startsWith("BOCO-") || normTen.startsWith("bo co") || normTen === "bo co") {
      const colorHint =
        row.mauIdx !== undefined && dsMau[row.mauIdx]
          ? dsMau[row.mauIdx]?.ten || ""
          : (row.tenPL || "").replace(/^bo\s*c[oổ]\s*(?:trơn)?\s*-?\s*/i, "").trim();
      const fabricSku = row.mauIdx !== undefined ? dsMau[row.mauIdx]?.maVai || "" : "";
      matched = matchColorVariantInKho(boVariants, colorHint, fabricSku) || boVariants[0] || null;
    } else if (upperMa.startsWith("NUT-") || normTen.startsWith("nut ")) {
      const colorHint =
        row.mauIdx !== undefined && dsMau[row.mauIdx]
          ? dsMau[row.mauIdx]?.ten || ""
          : (row.tenPL || "").replace(/^n[uú]t\s*-?\s*/i, "").trim();
      const fabricSku = row.mauIdx !== undefined ? dsMau[row.mauIdx]?.maVai || "" : "";
      matched = matchColorVariantInKho(nutVariants, colorHint, fabricSku) || nutVariants[0] || null;
    } else {
      matched = resolveAccessoryItemInKho(row.maPL, row.tenPL, khoPhuLieuList);
      if (!matched && scopedBom.length > 0) {
        const bomMatch = scopedBom.find((b) => {
          if (row.apDungCho && b.boPhan !== row.apDungCho) return false;
          const normBom = stripAccents(b.tenVTThamChieu || "");
          return (
            (upperMa && (b.maVT || "").trim().toUpperCase() === upperMa) ||
            (normTen && normBom && (normBom.includes(normTen) || normTen.includes(normBom)))
          );
        });
        if (bomMatch) {
          matched = resolveAccessoryItemInKho(bomMatch.maVT, bomMatch.tenVTThamChieu, khoPhuLieuList);
        }
      }
    }

    if (!matched) return row;

    const matchedPrice = Number(matched.donGia) || 0;
    const nextPrice = matchedPrice > 0 ? matchedPrice : row.donGia;
    changed = true;
    return {
      ...row,
      maPL: matched.maVT,
      tenPL: matched.tenVT,
      dvt: matched.dvt || row.dvt,
      donGia: nextPrice,
    };
  });

  return changed ? next : rows;
}

export interface LenhCatCogsSummary {
  isBo: boolean;
  effectiveSL: number;
  tongTienVai: number;
  binhQuanVai: number;
  tongTienPhuLieu: number;
  binhQuanPhuLieu: number;
  activePhuLieuCount: number;
  giaCong1SP: number;
  tongChiPhiCoDinh: number;
  giaVonBinhQuan: number;
}

export function calculateLenhCatCogsSummary(params: {
  loaiSP?: string;
  tongSL?: number | string;
  dsMau: Array<{
    maVai?: string;
    slDuKien?: number;
    dinhMuc?: number;
    donGiaVai?: number;
    maVaiQuan?: string;
    dinhMucQuan?: number;
    donGiaVaiQuan?: number;
  }>;
  dsPhuLieu: Array<{
    soLuong?: number;
    donGia?: number;
    apDungCho?: "ao" | "quan" | "chung";
  }>;
  visiblePhanCong: Array<{ donGia?: number | string } | null | undefined>;
  chiPhiCoDinh: Record<string, number | string>;
  khoVaiList?: Array<{ maVT?: string; donGia?: number }>;
}): LenhCatCogsSummary {
  const {
    loaiSP,
    tongSL,
    dsMau = [],
    dsPhuLieu = [],
    visiblePhanCong = [],
    chiPhiCoDinh = {},
    khoVaiList = [],
  } = params;

  const ptKey = mapLoaiSPToProductTypeKey(loaiSP);
  const isBo = ptKey === "BoCoTron" || ptKey === "BoTru" || stripAccents(loaiSP || "").includes("bo");
  let tongTienVai = 0;

  for (const m of dsMau) {
    const qty = Number(m.slDuKien) || 0;
    const dmAo = Number(m.dinhMuc) || 0;
    if (m.maVai && qty > 0 && dmAo > 0) {
      const vAo = khoVaiList.find((x) => x.maVT === m.maVai);
      const dgAo = (m.donGiaVai !== undefined && m.donGiaVai !== null && Number(m.donGiaVai) > 0)
        ? Number(m.donGiaVai)
        : (Number(vAo?.donGia) || 0);
      tongTienVai += qty * dmAo * dgAo;
    }
    const dmQuan = Number(m.dinhMucQuan) || 0;
    if (isBo && m.maVaiQuan && qty > 0 && dmQuan > 0) {
      const vQuan = khoVaiList.find((x) => x.maVT === m.maVaiQuan);
      const dgQuan = (m.donGiaVaiQuan !== undefined && m.donGiaVaiQuan !== null && Number(m.donGiaVaiQuan) > 0)
        ? Number(m.donGiaVaiQuan)
        : (Number(vQuan?.donGia) || 0);
      tongTienVai += qty * dmQuan * dgQuan;
    }
  }

  const activePhuLieu = dsPhuLieu.filter((p) => isBo || p.apDungCho !== "quan");
  const tongTienPhuLieu = activePhuLieu.reduce(
    (s, p) => s + (Number(p.soLuong) || 0) * (Number(p.donGia) || 0),
    0
  );

  const tongSLColors = dsMau.reduce((s, m) => s + (Number(m.slDuKien) || 0), 0);
  const effectiveSL = Math.max(1, tongSLColors > 0 ? tongSLColors : (Number(tongSL) || 0));

  const giaCong1SP = visiblePhanCong.reduce(
    (s, kh) => s + (kh ? (Number(kh.donGia) || 0) : 0),
    0
  );
  const tongChiPhiCoDinh = Object.values(chiPhiCoDinh).reduce<number>(
    (sum, val) => sum + (Number(val) || 0),
    0
  );

  const binhQuanVai = tongTienVai / effectiveSL;
  const binhQuanPhuLieu = tongTienPhuLieu / effectiveSL;
  const giaVonBinhQuan = binhQuanVai + binhQuanPhuLieu + giaCong1SP + tongChiPhiCoDinh;

  return {
    isBo,
    effectiveSL,
    tongTienVai,
    binhQuanVai,
    tongTienPhuLieu,
    binhQuanPhuLieu,
    activePhuLieuCount: activePhuLieu.length,
    giaCong1SP,
    tongChiPhiCoDinh,
    giaVonBinhQuan,
  };
}
