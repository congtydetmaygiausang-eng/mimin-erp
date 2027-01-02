import type { PhieuDatNccLineItem, PhieuDatNccLoiLog, PhieuDatNccPhuLieu, TrangThaiPhieuDatNcc } from "../../../lib/data/phieu-dat-ncc";
import { KHO_VAT_TU, formatVND } from "../../../lib/data/real-data";
import { extractPoLenhCatIds } from "../../../lib/dieu-phoi-vat-tu";
import { BO_CO_OFFICIAL_CATALOG } from "../../../lib/data/bo-co-images";
import { FABRIC_HEX_BY_CODE, resolveKnownKhoVaiColorHex } from "../../../lib/fabric-color-palette";
import { getFabricSwatchImage, isMismatchedLegacySwatch } from "../../../lib/fabric-swatches";
import { readCachedAccessoryInventory, readImagesAccessoryCache } from "../../../lib/kho-phu-lieu-deduct";
import type { KhoAccessoryItem } from "../kho-phu-lieu/accessory-utils";

export interface SupplierLabelInput {
  ma_ncc: string;
  ten_ncc?: string | null;
  sdt?: string | null;
}

export const PHIEU_DAT_STATUS_COLORS: Record<TrangThaiPhieuDatNcc, string> = {
  "Nháp": "bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700",
  "Đã gửi NCC": "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800",
  "NCC xác nhận": "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800",
  "Đang dệt": "bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800",
  "Hoàn thành": "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800",
  "Đã giao": "bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-950/50 dark:text-teal-300 dark:border-teal-800",
  "Đã hủy": "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800",
};

export function normalizeTextVi(value: string | null | undefined): string {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .trim();
}

export function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function parseIsoDayUtc(value: string | null | undefined): number | null {
  const match = String(value || "").trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!year || month < 1 || month > 12 || day < 1 || day > 31) return null;
  return Date.UTC(year, month - 1, day);
}

export type DeliveryDeadlineState =
  | "delivered"
  | "cancelled"
  | "overdue"
  | "due_today"
  | "due_soon"
  | "on_track"
  | "unknown";

export interface DeliveryDeadlineInfo {
  state: DeliveryDeadlineState;
  isOverdue: boolean;
  isUndelivered: boolean;
  daysOverdue: number;
  daysRemaining: number;
  label: string;
}

export function getDeliveryDeadlineInfo(
  ngayGiao: string | null | undefined,
  trangThai: TrangThaiPhieuDatNcc,
  todayStr: string = getTodayIsoDate()
): DeliveryDeadlineInfo {
  if (trangThai === "Đã giao") {
    return {
      state: "delivered",
      isOverdue: false,
      isUndelivered: false,
      daysOverdue: 0,
      daysRemaining: 0,
      label: "Đã giao đủ",
    };
  }
  if (trangThai === "Đã hủy") {
    return {
      state: "cancelled",
      isOverdue: false,
      isUndelivered: false,
      daysOverdue: 0,
      daysRemaining: 0,
      label: "Đã hủy",
    };
  }

  const dueMs = parseIsoDayUtc(ngayGiao);
  const todayMs = parseIsoDayUtc(todayStr);
  if (dueMs === null || todayMs === null) {
    return {
      state: "unknown",
      isOverdue: false,
      isUndelivered: true,
      daysOverdue: 0,
      daysRemaining: 0,
      label: "Chưa rõ hạn giao",
    };
  }

  const diffDays = Math.round((dueMs - todayMs) / 86_400_000);
  if (diffDays < 0) {
    const overdueDays = Math.abs(diffDays);
    return {
      state: "overdue",
      isOverdue: true,
      isUndelivered: true,
      daysOverdue: overdueDays,
      daysRemaining: 0,
      label: `Quá hạn ${overdueDays} ngày`,
    };
  }
  if (diffDays === 0) {
    return {
      state: "due_today",
      isOverdue: false,
      isUndelivered: true,
      daysOverdue: 0,
      daysRemaining: 0,
      label: "Đến hạn giao hôm nay",
    };
  }
  if (diffDays <= 2) {
    return {
      state: "due_soon",
      isOverdue: false,
      isUndelivered: true,
      daysOverdue: 0,
      daysRemaining: diffDays,
      label: `Sắp đến hạn (còn ${diffDays} ngày)`,
    };
  }
  return {
    state: "on_track",
    isOverdue: false,
    isUndelivered: true,
    daysOverdue: 0,
    daysRemaining: diffDays,
    label: `Còn ${diffDays} ngày`,
  };
}

export function isBoMaterialItem(item: {
  maVatTu?: string | null;
  tenVatTu?: string | null;
}): boolean {
  const code = String(item.maVatTu || "").trim().toUpperCase();
  const normName = normalizeTextVi(item.tenVatTu);

  if (
    normName.includes("bao bi") ||
    normName.includes("giay co") ||
    normName.includes("the bai") ||
    normName.includes("day xo") ||
    normName.includes("nut ") ||
    code.startsWith("NUT-") ||
    code.startsWith("PL-") ||
    code.startsWith("VAI-")
  ) {
    return false;
  }

  if (code.startsWith("BO-") || code.startsWith("BT-") || code === "BO") {
    return true;
  }

  return (
    normName === "bo" ||
    /^bo(\s|-|$)/.test(normName) ||
    normName.includes("bo co") ||
    normName.includes("bo tron") ||
    normName.includes("bo tru") ||
    normName.includes("det bo")
  );
}

export function getNormalizedOrderItems(order: PhieuDatNccPhuLieu): PhieuDatNccLineItem[] {
  if (Array.isArray(order.items) && order.items.length > 0) {
    return order.items;
  }
  return [
    {
      id: `${order.id}-main`,
      maVatTu: order.maVatTu || "",
      tenVatTu: order.tenVatTu || "",
      mauSac: order.mauSac || "",
      quyCach: order.quyCach || "",
      donVi: order.donVi || "cái",
      soLuong: Number(order.soLuong) || 0,
      donGiaMua: Number(order.donGiaMua) || 0,
      donGiaBan: Number(order.donGiaBan) || 0,
      hinhAnh: order.hinhAnh?.[0]?.dataUrl || "",
    },
  ];
}

export function getOrderBoSummary(order: PhieuDatNccPhuLieu) {
  const items = getNormalizedOrderItems(order);
  const boItems = items.filter((item) => isBoMaterialItem(item));
  const totalBoQty = boItems.reduce((sum, item) => sum + (Number(item.soLuong) || 0), 0);
  const boCodes = Array.from(
    new Set(boItems.map((item) => String(item.maVatTu || "").trim()).filter(Boolean))
  );
  return {
    isBoOrder: boItems.length > 0,
    boItems,
    boCodes,
    totalBoQty,
  };
}

export function formatSupplierOptionLabel(ncc: SupplierLabelInput): string {
  const ten = (ncc.ten_ncc || ncc.ma_ncc || "").trim();
  const phone = (ncc.sdt || "").trim();
  return phone ? `${ten} — SĐT: ${phone} (${ncc.ma_ncc})` : `${ten} (${ncc.ma_ncc})`;
}

export function getOrderBuyAmount(order: PhieuDatNccPhuLieu): number {
  if (Array.isArray(order.items) && order.items.length > 0) {
    return order.items.reduce((sum, item) => sum + (Number(item.soLuong) || 0) * (Number(item.donGiaMua) || 0), 0);
  }
  return (Number(order.soLuong) || 0) * (Number(order.donGiaMua) || 0);
}

export function isInternalMiminOrder(order: Pick<PhieuDatNccPhuLieu, "maKhachHang">): boolean {
  const kh = String(order.maKhachHang || "").trim().toUpperCase();
  return !kh || kh === "POLOMIMIN" || kh === "MIMIN";
}

export function getOrderProfitAmount(order: PhieuDatNccPhuLieu): number | null {
  if (isInternalMiminOrder(order)) return null;
  const items = getNormalizedOrderItems(order);
  const doanhThu = items.reduce((sum, item) => sum + (Number(item.soLuong) || 0) * (Number(item.donGiaBan) || 0), 0);
  const tienMua = getOrderBuyAmount(order);
  const giaVon = tienMua + (Number(order.phiVanChuyen) || 0) + (Number(order.chiPhiKhac) || 0);
  return doanhThu - giaVon;
}

export function buildPartnerReminderMessage(params: {
  order: PhieuDatNccPhuLieu;
  supplierName: string;
  todayStr?: string;
}): string {
  const { order, supplierName, todayStr = getTodayIsoDate() } = params;
  const deadline = getDeliveryDeadlineInfo(order.ngayGiao, order.trangThai, todayStr);
  const items = getNormalizedOrderItems(order);
  const materialSummary = items
    .map((it) => `${it.maVatTu ? `${it.maVatTu} - ` : ""}${it.tenVatTu} (${(it.soLuong || 0).toLocaleString("vi-VN")} ${it.donVi || "sp"})`)
    .join(", ");
  const urgencyText = deadline.isOverdue
    ? `đã quá hạn ${deadline.daysOverdue} ngày`
    : deadline.state === "due_today"
    ? "đến hạn giao hôm nay"
    : `hạn giao ${order.ngayGiao || "chưa rõ"}`;
  const buyTotal = getOrderBuyAmount(order);

  const buyTotalText = `${Math.round(buyTotal).toLocaleString("vi-VN")} đ`;

  return `Chào ${supplierName || order.maNcc}, bên MIMIN xin nhắc tiến độ đơn ${order.maPhieu} (${materialSummary}, tổng ${buyTotalText}) — hạn giao ${order.ngayGiao || "---"} (${urgencyText}). Nhờ anh/chị kiểm tra và phản hồi giúp bên em lịch giao hàng cụ thể nhé!`;
}

export interface AccessoryVisualEntry {
  sku: string;
  tenVT: string;
  mauSac: string;
  loai: string;
  hinhAnh: string;
  category: "bo_co" | "nut" | "kho_vai" | "phu_lieu";
}

function inferCategoryFromKho(
  sku: string,
  tenVT: string,
  loai: string
): AccessoryVisualEntry["category"] {
  const m = sku.trim().toUpperCase();
  const l = loai.toLowerCase();
  const t = tenVT.toLowerCase();
  if (l.includes("vải") || l.includes("vai") || m.startsWith("VAI-") || m.startsWith("V-")) {
    return "kho_vai";
  }
  if (m.startsWith("BO-") || m.startsWith("BT-") || l.includes("bo") || t.startsWith("bo ")) {
    return "bo_co";
  }
  if (m.startsWith("NUT-") || m.startsWith("N-") || l.includes("nút") || l.includes("nut") || t.startsWith("nút ")) {
    return "nut";
  }
  return "phu_lieu";
}

export function buildAccessoryVisualLookup(
  items: Pick<KhoAccessoryItem, "maVT" | "tenVT" | "mauSac" | "loai" | "hinhAnh">[],
  cachedImages: Record<string, string> = {}
): Map<string, AccessoryVisualEntry> {
  const map = new Map<string, AccessoryVisualEntry>();

  const register = (raw: Pick<KhoAccessoryItem, "maVT" | "tenVT" | "mauSac" | "loai" | "hinhAnh">) => {
    const sku = String(raw.maVT || "").trim();
    if (!sku) return;
    const skuUpper = sku.toUpperCase();
    const tenVT = String(raw.tenVT || sku);
    const mauSac = String(raw.mauSac || "").trim();
    const loai = String(raw.loai || "Phụ liệu");
    const category = inferCategoryFromKho(sku, tenVT, loai);
    const colorHint = mauSac || tenVT;

    let img = cachedImages[sku] || cachedImages[skuUpper] || raw.hinhAnh || "";
    if (img && isMismatchedLegacySwatch(img, colorHint, sku)) {
      img = "";
    }
    if (!img && (category === "bo_co" || category === "nut" || category === "kho_vai")) {
      img = getFabricSwatchImage(colorHint, sku);
    }

    const entry: AccessoryVisualEntry = { sku, tenVT, mauSac, loai, hinhAnh: img, category };
    map.set(skuUpper, entry);
    const normName = normalizeTextVi(tenVT);
    if (normName && !map.has(`NAME:${normName}`)) {
      map.set(`NAME:${normName}`, entry);
    }
  };

  for (const item of KHO_VAT_TU) register(item);
  for (const item of items) register(item);
  return map;
}

export function readLiveAccessoryVisualLookup(): Map<string, AccessoryVisualEntry> {
  const cachedItems = readCachedAccessoryInventory(KHO_VAT_TU);
  const cachedImages = readImagesAccessoryCache();
  return buildAccessoryVisualLookup(cachedItems, cachedImages);
}

export function resolveOrderItemAccessoryVisual(
  item: { maVatTu?: string | null; tenVatTu?: string | null; mauSac?: string | null; quyCach?: string | null; hinhAnh?: string | null },
  lookup: Map<string, AccessoryVisualEntry>
): { hinhAnh: string; mauSac: string; category: AccessoryVisualEntry["category"]; loai: string } {
  const skuUpper = String(item.maVatTu || "").trim().toUpperCase();
  const normName = normalizeTextVi(item.tenVatTu);
  const found =
    (skuUpper ? lookup.get(skuUpper) : undefined) ||
    (normName ? lookup.get(`NAME:${normName}`) : undefined);

  const category =
    found?.category ||
    inferCategoryFromKho(skuUpper, String(item.tenVatTu || ""), String(item.quyCach || ""));
  const mauSac = String(item.mauSac || "").trim() || found?.mauSac || "";
  const loai = found?.loai || String(item.quyCach || "");

  let hinhAnh = found?.hinhAnh || String(item.hinhAnh || "").trim();
  if (!hinhAnh && (category === "bo_co" || category === "nut" || category === "kho_vai")) {
    hinhAnh = getFabricSwatchImage(mauSac || String(item.tenVatTu || ""), skuUpper);
  }
  return { hinhAnh, mauSac, category, loai };
}

export interface LenhCatLookupLite {
  id: string;
  maSP?: string | null;
  tenSP?: string | null;
  hanHoanThanh?: string | null;
}

export interface OrderLenhCatMaterialLine {
  maVatTu: string;
  tenVatTu: string;
  mauSac: string;
  quyCach: string;
  donVi: string;
  soLuong: number;
  isBo: boolean;
  lenhCatId?: string;
}

export interface OrderLenhCatGroup {
  lenhCatId: string;
  maSP: string;
  tenSP: string;
  hanHoanThanh: string;
  items: OrderLenhCatMaterialLine[];
  boItems: OrderLenhCatMaterialLine[];
  totalBoQty: number;
}

export interface OrderLenhCatDetailResult {
  lenhCatIds: string[];
  groups: OrderLenhCatGroup[];
  allItems: OrderLenhCatMaterialLine[];
  allBoItems: OrderLenhCatMaterialLine[];
  totalBoQty: number;
}

function toOrderMaterialLine(
  item: PhieuDatNccLineItem,
  lenhCatId?: string
): OrderLenhCatMaterialLine {
  return {
    maVatTu: String(item.maVatTu || "").trim(),
    tenVatTu: String(item.tenVatTu || "").trim(),
    mauSac: String(item.mauSac || "").trim(),
    quyCach: String(item.quyCach || "").trim(),
    donVi: String(item.donVi || "cái").trim(),
    soLuong: Number(item.soLuong) || 0,
    isBo: isBoMaterialItem(item),
    ...(lenhCatId ? { lenhCatId } : {}),
  };
}

/**
 * Tổng hợp rõ ràng mã lệnh cắt liên kết và danh sách từng Bo / vật tư đã đặt cho mỗi lệnh cắt.
 */
export function getOrderLenhCatDetail(
  order: PhieuDatNccPhuLieu,
  lenhCatList?: ReadonlyArray<LenhCatLookupLite>
): OrderLenhCatDetailResult {
  const lenhCatIds = extractPoLenhCatIds(order);
  const items = getNormalizedOrderItems(order);
  const singleLcId = lenhCatIds.length === 1 ? lenhCatIds[0] : undefined;

  const findLcMeta = (lcId: string) =>
    lenhCatList?.find((lc) => String(lc.id || "").trim().toUpperCase() === lcId);

  const breakdowns = Array.isArray(order.lenhCatBreakdowns) ? order.lenhCatBreakdowns : [];

  const groups: OrderLenhCatGroup[] = lenhCatIds.map((lcId) => {
    const matchedLc = findLcMeta(lcId);
    const lcBreakdowns = breakdowns.filter(
      (b) => String(b.lenhCatId || "").trim().toUpperCase() === lcId
    );
    const bdTenSP = lcBreakdowns.find((b) => b.tenSP)?.tenSP || "";

    let groupItems: OrderLenhCatMaterialLine[] = [];
    if (lcBreakdowns.length > 0) {
      groupItems = lcBreakdowns.map((b) => {
        const bSku = String(b.sku || "").trim().toUpperCase();
        const bColor = normalizeTextVi(b.mauSac);
        const matchedItem =
          items.find(
            (it) =>
              String(it.maVatTu || "").trim().toUpperCase() === bSku &&
              (!bColor || normalizeTextVi(it.mauSac) === bColor)
          ) ||
          items.find((it) => String(it.maVatTu || "").trim().toUpperCase() === bSku);

        const maVatTu = String(b.sku || matchedItem?.maVatTu || "").trim();
        const tenVatTu = String(b.tenVT || matchedItem?.tenVatTu || maVatTu).trim();
        const mauSac = String(b.mauSac || matchedItem?.mauSac || "").trim();
        const isBo = isBoMaterialItem({ maVatTu, tenVatTu });
        return {
          maVatTu,
          tenVatTu,
          mauSac,
          quyCach: String(matchedItem?.quyCach || (isBo ? "Bo cổ" : "")).trim(),
          donVi: String(matchedItem?.donVi || (isBo ? "bộ" : "cái")).trim(),
          soLuong: Number(b.soLuong) || 0,
          isBo,
          lenhCatId: lcId,
        };
      });
    } else if (lenhCatIds.length === 1) {
      groupItems = items.map((it) => toOrderMaterialLine(it, lcId));
    }

    const boItems = groupItems.filter((it) => it.isBo);
    return {
      lenhCatId: lcId,
      maSP: String(matchedLc?.maSP || (lenhCatIds.length === 1 ? order.maSanPhamLC || "" : "")).trim(),
      tenSP: String(matchedLc?.tenSP || bdTenSP || (lenhCatIds.length === 1 ? order.tenSanPhamLC || "" : "")).trim(),
      hanHoanThanh: String(matchedLc?.hanHoanThanh || (lenhCatIds.length === 1 ? order.hanHoanThanhLC || "" : "")).trim(),
      items: groupItems,
      boItems,
      totalBoQty: boItems.reduce((sum, it) => sum + it.soLuong, 0),
    };
  });

  const itemLcMap = new Map<string, string[]>();
  for (const g of groups) {
    for (const gi of g.items) {
      const k = `${gi.maVatTu.toUpperCase()}__${normalizeTextVi(gi.mauSac)}`;
      const existing = itemLcMap.get(k) || [];
      if (!existing.includes(g.lenhCatId)) {
        itemLcMap.set(k, [...existing, g.lenhCatId]);
      }
    }
  }

  const allItems: OrderLenhCatMaterialLine[] = items.map((it) => {
    const skuKey = `${String(it.maVatTu || "").trim().toUpperCase()}__${normalizeTextVi(it.mauSac)}`;
    const matchedLcs = itemLcMap.get(skuKey);
    const resolvedLc = matchedLcs?.length ? matchedLcs.join(", ") : singleLcId;
    return toOrderMaterialLine(it, resolvedLc);
  });

  const allBoItems = allItems.filter((it) => it.isBo);
  const totalBoQty = allBoItems.reduce((sum, it) => sum + it.soLuong, 0);

  return {
    lenhCatIds,
    groups,
    allItems,
    allBoItems,
    totalBoQty,
  };
}

/** Rút gọn tên hiển thị 1 dòng vật tư/bo cho danh sách bảng & thẻ, không làm mất màu hoặc số lượng. */
export function formatOrderMaterialShortLabel(line: {
  maVatTu?: string | null;
  tenVatTu?: string | null;
  mauSac?: string | null;
  soLuong?: number;
  donVi?: string | null;
}): string {
  const code = String(line.maVatTu || "").trim();
  const name = String(line.tenVatTu || "").trim();
  const color = String(line.mauSac || "").trim();
  const qty = (Number(line.soLuong) || 0).toLocaleString("vi-VN");
  const unit = String(line.donVi || "bộ").trim();
  const normName = normalizeTextVi(name);
  const normColor = normalizeTextVi(color);
  const titlePart = color && !normName.includes(normColor)
    ? `${name || code} · ${color}`
    : name || color || code;
  return `${code ? `[${code}] ` : ""}${titlePart} — ${qty} ${unit}`;
}

export interface ColorSwatchMeta {
  displayColorName: string;
  primaryHex: string;
  stripeHex?: string;
  isStriped: boolean;
  isLight: boolean;
  nenName?: string;
  socName?: string;
}

const BO_CATALOG_VAI_BY_SKU = new Map<string, string>(
  BO_CO_OFFICIAL_CATALOG.map((b) => [b.maBo.toUpperCase(), b.maVai.toUpperCase()])
);

function isHexVeryLight(hex: string): boolean {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return (r * 299 + g * 587 + b * 114) / 1000 >= 225;
}

function resolveColorHexFromLabel(text: string, skuHint?: string): string {
  const skuUp = String(skuHint || "").trim().toUpperCase();
  const mappedVai = BO_CATALOG_VAI_BY_SKU.get(skuUp);
  if (mappedVai && FABRIC_HEX_BY_CODE[mappedVai] && !text.trim()) {
    return FABRIC_HEX_BY_CODE[mappedVai];
  }
  const resolved = resolveKnownKhoVaiColorHex({
    maVT: mappedVai || skuUp,
    maMoi: mappedVai,
    tenVT: text,
    tenChuan: text,
    mauSac: text,
    mauChuan: text,
  });
  return resolved || "#94A3B8";
}

/**
 * Giải mã màu sắc rõ ràng cho từng dòng Bo cổ / Phụ liệu (hỗ trợ cả Bo trơn & Bo cổ sọc Nền/Sọc).
 */
export function resolveColorSwatchMeta(input: {
  maVatTu?: string | null;
  tenVatTu?: string | null;
  mauSac?: string | null;
  quyCach?: string | null;
}): ColorSwatchMeta {
  const rawColor = String(input.mauSac || "").trim();
  const rawName = String(input.tenVatTu || "").trim();
  const rawSpec = String(input.quyCach || "").trim();
  const skuUp = String(input.maVatTu || "").trim().toUpperCase();
  const combined = [rawColor, rawSpec, rawName].filter(Boolean).join(" · ");

  const nenMatch = combined.match(/Nền\s*:?\s*([^·|\n,]+)/i);
  const socMatch = combined.match(/(?:Màu\s*sọc(?:\s*trên\s*bo)?|Sọc)\s*:?\s*([^·|\n,]+)/i);
  const isStriped =
    skuUp.startsWith("BO-SOC") ||
    skuUp.includes("-SOC") ||
    Boolean(nenMatch && socMatch) ||
    normalizeTextVi(combined).includes("bo soc") ||
    normalizeTextVi(combined).includes("co soc");

  if (isStriped && (nenMatch || socMatch)) {
    const nenName = String(nenMatch?.[1] || rawColor || "Nền").trim();
    const socName = String(socMatch?.[1] || "").trim();
    const primaryHex = resolveColorHexFromLabel(nenName, skuUp);
    const stripeHex = socName ? resolveColorHexFromLabel(socName) : undefined;
    return {
      displayColorName: rawColor || (socName ? `Nền ${nenName} · Sọc ${socName}` : nenName),
      primaryHex,
      stripeHex,
      isStriped: true,
      isLight: isHexVeryLight(primaryHex),
      nenName,
      socName: socName || undefined,
    };
  }

  const cleanedTitleColor = rawName
    .replace(/^(bo\s*cổ\s*(trơn|trụ)?\s*[-–:]\s*|bo\s*trơn\s*[-–:]?\s*|nút\s*[-–:]\s*)/i, "")
    .trim();
  const displayColorName = rawColor || cleanedTitleColor || rawName || skuUp || "Chưa rõ màu";
  const primaryHex = resolveColorHexFromLabel(`${rawColor} ${rawName}`, skuUp);
  return {
    displayColorName,
    primaryHex,
    isStriped: false,
    isLight: isHexVeryLight(primaryHex),
  };
}

export interface OrderDefectSummary {
  totalDefects: number;
  openDefects: number;
  resolvedDefects: number;
  totalDefectUnits: number;
  openDefectUnits: number;
  hasOpenDefect: boolean;
  logs: PhieuDatNccLoiLog[];
}

export function getOrderDefectSummary(order: Pick<PhieuDatNccPhuLieu, "loiPhatSinh">): OrderDefectSummary {
  const logs = Array.isArray(order.loiPhatSinh) ? order.loiPhatSinh : [];
  let openDefects = 0;
  let resolvedDefects = 0;
  let totalDefectUnits = 0;
  let openDefectUnits = 0;

  for (const log of logs) {
    const qty = Math.max(0, Number(log.soLuongLoi) || 0);
    totalDefectUnits += qty;
    if (log.trangThai === "da_khac_phuc") {
      resolvedDefects += 1;
    } else {
      openDefects += 1;
      openDefectUnits += qty;
    }
  }

  return {
    totalDefects: logs.length,
    openDefects,
    resolvedDefects,
    totalDefectUnits,
    openDefectUnits,
    hasOpenDefect: openDefects > 0,
    logs,
  };
}

export type SupplierDashboardPeriod = "all" | "month" | "today";

export interface SupplierDashboardStats {
  period: SupplierDashboardPeriod;
  totalOrders: number;
  newWaitingCount: number;
  confirmedCount: number;
  weavingCount: number;
  inProgressCount: number;
  completedCount: number;
  deliveredCount: number;
  completedDeliveredCount: number;
  overdueCount: number;
  realizedRevenue: number;
  inProgressRevenue: number;
  totalRevenue: number;
  totalQuantity: number;
  deliveredQuantity: number;
  openDefectCount: number;
  resolvedDefectCount: number;
  defectUnitsCount: number;
  ordersWithOpenDefectCount: number;
  completionRatePct: number;
}

export function computeSupplierDashboardStats(
  orders: ReadonlyArray<PhieuDatNccPhuLieu>,
  options?: { period?: SupplierDashboardPeriod; todayStr?: string }
): SupplierDashboardStats {
  const period = options?.period || "all";
  const todayStr = options?.todayStr || getTodayIsoDate();
  const monthPrefix = todayStr.slice(0, 7);

  const filtered = orders.filter((order) => {
    if (order.trangThai === "Đã hủy") return false;
    if (period === "today") return String(order.ngayDat || "").startsWith(todayStr);
    if (period === "month") return String(order.ngayDat || "").startsWith(monthPrefix);
    return true;
  });

  let newWaitingCount = 0;
  let confirmedCount = 0;
  let weavingCount = 0;
  let completedCount = 0;
  let deliveredCount = 0;
  let overdueCount = 0;
  let realizedRevenue = 0;
  let inProgressRevenue = 0;
  let totalRevenue = 0;
  let totalQuantity = 0;
  let deliveredQuantity = 0;
  let openDefectCount = 0;
  let resolvedDefectCount = 0;
  let defectUnitsCount = 0;
  let ordersWithOpenDefectCount = 0;

  for (const order of filtered) {
    const amount = getOrderBuyAmount(order);
    const items = getNormalizedOrderItems(order);
    const qty = items.reduce((sum, it) => sum + (Number(it.soLuong) || 0), 0);
    const deadline = getDeliveryDeadlineInfo(order.ngayGiao, order.trangThai, todayStr);
    const defects = getOrderDefectSummary(order);

    totalRevenue += amount;
    totalQuantity += qty;

    if (order.trangThai === "Đã gửi NCC" || order.trangThai === "Nháp") {
      newWaitingCount += 1;
      inProgressRevenue += amount;
    } else if (order.trangThai === "NCC xác nhận") {
      confirmedCount += 1;
      inProgressRevenue += amount;
    } else if (order.trangThai === "Đang dệt") {
      weavingCount += 1;
      inProgressRevenue += amount;
    } else if (order.trangThai === "Hoàn thành") {
      completedCount += 1;
      realizedRevenue += amount;
      deliveredQuantity += qty;
    } else if (order.trangThai === "Đã giao") {
      deliveredCount += 1;
      realizedRevenue += amount;
      deliveredQuantity += qty;
    }

    if (deadline.isOverdue) overdueCount += 1;
    openDefectCount += defects.openDefects;
    resolvedDefectCount += defects.resolvedDefects;
    defectUnitsCount += defects.totalDefectUnits;
    if (defects.hasOpenDefect) ordersWithOpenDefectCount += 1;
  }

  const inProgressCount = confirmedCount + weavingCount;
  const completedDeliveredCount = completedCount + deliveredCount;
  const completionRatePct =
    filtered.length > 0 ? Math.round((completedDeliveredCount / filtered.length) * 100) : 0;

  return {
    period,
    totalOrders: filtered.length,
    newWaitingCount,
    confirmedCount,
    weavingCount,
    inProgressCount,
    completedCount,
    deliveredCount,
    completedDeliveredCount,
    overdueCount,
    realizedRevenue,
    inProgressRevenue,
    totalRevenue,
    totalQuantity,
    deliveredQuantity,
    openDefectCount,
    resolvedDefectCount,
    defectUnitsCount,
    ordersWithOpenDefectCount,
    completionRatePct,
  };
}

function escapeHtml(value: string): string {
  return value.replace(
    /[&<>'"]/g,
    (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" })[char] || char
  );
}

/**
 * Tạo HTML in phiếu thống nhất (kèm rõ Mã Lệnh Cắt, Tên SP, chấm màu từng dòng Bo & thông tin xử lý lỗi nếu có).
 */
export function buildPhieuDatPrintHtml(params: {
  order: PhieuDatNccPhuLieu;
  target: "ncc" | "customer";
  supplier?: { ten_ncc?: string | null; sdt?: string | null; dia_chi?: string | null } | null;
  customer?: { ten?: string | null; sdt?: string | null; diaChi?: string | null } | null;
  subtotal: number;
  vatAmount?: number;
  imageUrl?: string;
  lenhCatList?: ReadonlyArray<LenhCatLookupLite>;
}): string {
  const { order, target, supplier, customer, subtotal, vatAmount = 0, imageUrl = "", lenhCatList } = params;
  const isSupplier = target === "ncc";
  const items = getNormalizedOrderItems(order);
  const lcDetail = getOrderLenhCatDetail(order, lenhCatList);
  const defects = getOrderDefectSummary(order);
  const hasLc = lcDetail.lenhCatIds.length > 0;
  const isMultiLc = lcDetail.lenhCatIds.length > 1;
  const singleLcId = lcDetail.lenhCatIds.length === 1 ? lcDetail.lenhCatIds[0] : "";

  const itemLcLookup = new Map<string, string>();
  for (const li of lcDetail.allItems) {
    const k = `${li.maVatTu.toUpperCase()}__${normalizeTextVi(li.mauSac)}`;
    if (li.lenhCatId) itemLcLookup.set(k, li.lenhCatId);
  }

  const totalQty = items.reduce((sum, it) => sum + (Number(it.soLuong) || 0), 0);
  const totalUnitLabel = items[0]?.donVi || order.donVi || "bộ";

  const itemRows = items
    .map((item) => {
      const unitPrice = isSupplier ? Number(item.donGiaMua) || 0 : Number(item.donGiaBan) || 0;
      const qty = Number(item.soLuong) || 0;
      const k = `${String(item.maVatTu || "").trim().toUpperCase()}__${normalizeTextVi(item.mauSac)}`;
      const lineLc = itemLcLookup.get(k) || singleLcId;
      const colorMeta = resolveColorSwatchMeta(item);
      const swatchHtml = colorMeta.isStriped && colorMeta.stripeHex
        ? `<span class="swatch-pair" style="background:${colorMeta.primaryHex}"><span class="swatch-stripe" style="background:${colorMeta.stripeHex}"></span></span>`
        : `<span class="swatch-dot" style="background:${colorMeta.primaryHex};${colorMeta.isLight ? "border:1.5px solid #94a3b8;" : ""}"></span>`;
      const lcCell = isMultiLc
        ? `<td class="nowrap"><span class="lc-pill">${escapeHtml(lineLc || "—")}</span></td>`
        : "";
      return `<tr>${lcCell}<td><b>${escapeHtml(item.maVatTu || "—")}</b><br><span class="item-name">${escapeHtml(item.tenVatTu || "")}</span></td><td><div class="color-row">${swatchHtml}<b>${escapeHtml(colorMeta.displayColorName)}</b></div><div class="muted">${escapeHtml(item.quyCach || "Theo mẫu đính kèm")}</div></td><td class="right nowrap"><b>${qty.toLocaleString("vi-VN")}</b> ${escapeHtml(item.donVi || "cái")}</td><td class="right nowrap">${formatVND(unitPrice)}</td><td class="right nowrap"><b>${formatVND(qty * unitPrice)}</b></td></tr>`;
    })
    .join("");

  // Khối thông tin Lệnh cắt đặt cạnh Nhà cung cấp (grid 2 cột gọn, không lặp thông tin nhiều lần)
  const lcInfoBoxHtml = hasLc
    ? `<div class="box lc-box">
        <b>LỆNH CẮT &amp; ĐƠN HÀNG LIÊN KẾT (${lcDetail.lenhCatIds.length} lệnh${lcDetail.allBoItems.length > 0 ? ` · ${lcDetail.totalBoQty.toLocaleString("vi-VN")} bộ Bo` : ""})</b>
        <div class="lc-compact-list">
          ${lcDetail.groups
            .map((g) => {
              const spInfo = [g.maSP, g.tenSP].filter(Boolean).join(" · ");
              const listToShow = g.boItems.length > 0 ? g.boItems : g.items;
              const compactItemsText = isMultiLc && listToShow.length > 0
                ? listToShow
                    .map((b) => `${b.maVatTu || "BO"}${b.mauSac ? ` (${b.mauSac})` : ""}: ${b.soLuong.toLocaleString("vi-VN")}`)
                    .join(", ")
                : "";
              return `<div class="lc-line"><span class="lc-pill">${escapeHtml(g.lenhCatId)}</span>${spInfo ? ` <b>${escapeHtml(spInfo)}</b>` : ""}${g.hanHoanThanh ? ` <span class="muted">· Hạn: ${escapeHtml(g.hanHoanThanh)}</span>` : ""}${compactItemsText ? `<div class="muted" style="margin-top:2px">↳ ${escapeHtml(compactItemsText)}</div>` : ""}</div>`;
            })
            .join("")}
        </div>
      </div>`
    : "";

  const defectBoxHtml = defects.totalDefects > 0
    ? `<div class="box defect-box">
        <b>GHI NHẬN &amp; XỬ LÝ LỖI (${defects.openDefects} chờ/đang xử lý · ${defects.resolvedDefects} đã khắc phục)</b>
        <div class="lc-compact-list">
          ${defects.logs
            .map((d) => {
              const stLabel = d.trangThai === "da_khac_phuc" ? "Đã khắc phục" : d.trangThai === "dang_xu_ly" ? "Đang xử lý" : "Chờ xử lý";
              return `<div>• <b>${escapeHtml(d.loaiLoi)}</b>${d.soLuongLoi ? ` (${d.soLuongLoi} ${escapeHtml(totalUnitLabel)})` : ""}${d.mauSac ? ` · Màu: ${escapeHtml(d.mauSac)}` : ""} — <i>${escapeHtml(stLabel)}</i>${d.moTa ? `: ${escapeHtml(d.moTa)}` : ""}${d.cachXuLy ? ` → Xử lý: ${escapeHtml(d.cachXuLy)}` : ""}</div>`;
            })
            .join("")}
        </div>
      </div>`
    : "";

  const vat = isSupplier ? 0 : vatAmount;
  // Số cột trước [Số lượng]: [Lệnh cắt (nếu isMultiLc)] + [Mẫu vật tư] + [Màu / Quy cách] => 3 hoặc 2
  const colSpanBeforeQty = isMultiLc ? 3 : 2;

  return `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(order.maPhieu)}</title><style>
    body{font-family:Arial,sans-serif;color:#17202a;margin:24px;font-size:12.5px}
    header{display:flex;justify-content:space-between;align-items:flex-start;gap:16px;border-bottom:3px solid #059669;padding-bottom:12px}
    h1{font-size:20px;margin:3px 0 4px;color:#047857}
    .muted{color:#64748b;font-size:11.5px}
    .item-name{font-size:11.5px;color:#334155}
    .nowrap{white-space:nowrap}
    .meta-right{text-align:right;white-space:nowrap;flex-shrink:0;font-size:12px;line-height:1.55}
    .info-grid{display:grid;grid-template-columns:${hasLc ? "1fr 1fr" : "1fr"};gap:12px;margin-top:12px}
    .box{border:1px solid #cbd5e1;border-radius:10px;padding:10px 12px;margin-top:12px}
    .info-grid .box{margin-top:0}
    .lc-box{background:#f0fdfa;border-color:#99f6e4}
    .defect-box{background:#fff7ed;border-color:#fdba74}
    .lc-compact-list{margin-top:6px;display:flex;flex-direction:column;gap:4px;font-size:11.5px}
    .lc-line{line-height:1.4}
    .lc-pill{display:inline-block;background:#ccfbf1;color:#115e59;border:1px solid #5eead4;border-radius:5px;padding:1px 6px;font-family:monospace;font-size:11px;font-weight:bold;white-space:nowrap}
    .color-row{display:flex;align-items:center;gap:6px;margin-bottom:2px}
    .swatch-dot{display:inline-block;width:13px;height:13px;border-radius:999px;vertical-align:middle;flex-shrink:0;border:1px solid rgba(15,23,42,0.18)}
    .swatch-pair{display:inline-flex;align-items:center;justify-content:center;width:18px;height:13px;border-radius:4px;border:1px solid rgba(15,23,42,0.22);overflow:hidden;flex-shrink:0}
    .swatch-stripe{display:block;width:100%;height:4px}
    table{width:100%;border-collapse:collapse;margin-top:14px}
    th,td{border:1px solid #cbd5e1;padding:7px 9px;text-align:left;vertical-align:top}
    th{background:#ecfdf5;font-size:11.5px}
    tfoot td{background:#f8fafc;font-weight:bold}
    .right{text-align:right}
    .total{font-size:16px;font-weight:bold;color:#047857;margin-top:3px}
    .bottom-grid{display:grid;grid-template-columns:${imageUrl ? "auto 1fr" : "1fr"};gap:12px;align-items:stretch;margin-top:12px}
    .bottom-grid .box{margin-top:0}
    .photo{max-width:150px;max-height:110px;border-radius:6px;margin-top:6px;object-fit:cover;border:1px solid #e2e8f0}
    .signatures{display:grid;grid-template-columns:1fr 1fr;text-align:center;margin-top:28px;gap:60px}
    .note{white-space:pre-wrap}
    @media print{button{display:none}body{margin:10mm}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
  </style></head><body>
    <header>
      <div>
        <div class="muted">MIMIN ERP · QUẢN LÝ SẢN XUẤT</div>
        <h1>${isSupplier ? "LỆNH ĐẶT NHÀ CUNG CẤP &amp; SẢN XUẤT VẬT TƯ" : "PHIẾU XÁC NHẬN ĐẶT HÀNG"}</h1>
        <div class="muted">Mã phiếu: <b>${escapeHtml(order.maPhieu)}</b></div>
      </div>
      <div class="meta-right">
        <div><b>Ngày đặt: ${escapeHtml(order.ngayDat || "---")}</b></div>
        <div>Hạn giao: <b>${escapeHtml(order.ngayGiao || "---")}</b></div>
      </div>
    </header>
    <div class="info-grid">
      <div class="box">
        <b>${isSupplier ? "NHÀ CUNG CẤP / XƯỞNG DỆT" : "KHÁCH HÀNG / XƯỞNG MAY"}</b>
        <div style="margin-top:4px"><b>${escapeHtml(isSupplier ? supplier?.ten_ncc || order.maNcc : customer?.ten || order.maKhachHang)}</b></div>
        <div class="muted">SĐT: ${escapeHtml(isSupplier ? supplier?.sdt || "Chưa có" : customer?.sdt || "Chưa có")}</div>
        <div class="muted">Địa chỉ: ${escapeHtml(isSupplier ? supplier?.dia_chi || "Theo thỏa thuận" : customer?.diaChi || order.diaChiGiao || "")}</div>
        ${isSupplier ? `<div class="muted">Nơi giao hàng: ${escapeHtml(order.diaChiGiao || "Kho phụ liệu MIMIN")}</div>` : ""}
      </div>
      ${lcInfoBoxHtml}
    </div>
    <table>
      <thead>
        <tr>
          ${isMultiLc ? "<th>Lệnh cắt</th>" : ""}
          <th>Mẫu vật tư</th>
          <th>Màu sắc / Quy cách</th>
          <th class="right">Số lượng</th>
          <th class="right">Đơn giá</th>
          <th class="right">Thành tiền</th>
        </tr>
      </thead>
      <tbody>${itemRows}</tbody>
      <tfoot>
        <tr>
          <td colspan="${colSpanBeforeQty}">Tổng cộng (${items.length} dòng vật tư)</td>
          <td class="right nowrap">${totalQty.toLocaleString("vi-VN")} ${escapeHtml(totalUnitLabel)}</td>
          <td class="right"></td>
          <td class="right nowrap">${formatVND(subtotal)}</td>
        </tr>
      </tfoot>
    </table>
    <div class="bottom-grid">
      ${imageUrl ? `<div class="box"><b>Hình mẫu vật tư</b><br><img class="photo" src="${escapeHtml(imageUrl)}" alt="Hình mẫu"></div>` : ""}
      <div style="display:flex;flex-direction:column;gap:10px;justify-content:space-between">
        <div class="box right">
          <div>Tạm tính: <b>${formatVND(subtotal)}</b></div>
          ${
            !isSupplier
              ? `<div>VAT ${order.thueVat}%: <b>${formatVND(vat)}</b></div><div class="total">Tổng thanh toán: ${formatVND(subtotal + vat)}</div>`
              : `<div class="total">Tổng giá trị đặt hàng: ${formatVND(subtotal)}</div>`
          }
        </div>
        <div class="box note"><b>Ghi chú:</b> ${escapeHtml(order.ghiChu || "Không có ghi chú thêm.")}</div>
      </div>
    </div>
    ${defectBoxHtml}
    <div class="signatures">
      <div><b>${isSupplier ? "ĐẠI DIỆN MIMIN ĐẶT HÀNG" : "ĐẠI DIỆN MIMIN"}</b><p class="muted">Ký và ghi rõ họ tên</p></div>
      <div><b>${isSupplier ? "XÁC NHẬN CỦA NHÀ CUNG CẤP" : "XÁC NHẬN CỦA KHÁCH HÀNG"}</b><p class="muted">Ký và ghi rõ họ tên</p></div>
    </div>
    <script>window.onload=()=>window.print()</script>
  </body></html>`;
}

/** Mở cửa sổ in ẩn dùng chung để NCC hoặc kế toán in trực tiếp từ bất kỳ thẻ/modal nào. */
export function triggerPrintPhieuDatOrder(params: {
  order: PhieuDatNccPhuLieu;
  target: "ncc" | "customer";
  supplier?: { ten_ncc?: string | null; sdt?: string | null; dia_chi?: string | null } | null;
  customer?: { ten?: string | null; sdt?: string | null; diaChi?: string | null } | null;
  lenhCatList?: ReadonlyArray<LenhCatLookupLite>;
  visualLookup?: Map<string, AccessoryVisualEntry>;
}): boolean {
  if (typeof document === "undefined") return false;
  const { order, target, supplier, customer, lenhCatList, visualLookup } = params;
  const items = getNormalizedOrderItems(order);
  const isSupplier = target === "ncc";
  const subtotal = items.reduce(
    (sum, item) => sum + (Number(item.soLuong) || 0) * (isSupplier ? Number(item.donGiaMua) || 0 : Number(item.donGiaBan) || 0),
    0
  );
  const doanhThu = items.reduce((sum, item) => sum + (Number(item.soLuong) || 0) * (Number(item.donGiaBan) || 0), 0);
  const vatAmount = isSupplier ? 0 : (doanhThu * Number(order.thueVat || 0)) / 100;
  const firstItem = items[0];
  const resolvedLookup = visualLookup || readLiveAccessoryVisualLookup();
  const firstVis = firstItem ? resolveOrderItemAccessoryVisual(firstItem, resolvedLookup) : null;
  const imageUrl = order.hinhAnh?.[0]?.dataUrl || firstVis?.hinhAnh || firstItem?.hinhAnh || "";

  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.style.position = "fixed";
  frame.style.right = "0";
  frame.style.bottom = "0";
  frame.style.width = "0";
  frame.style.height = "0";
  frame.style.border = "0";
  document.body.appendChild(frame);
  const popup = frame.contentWindow;
  if (!popup) {
    frame.remove();
    return false;
  }

  popup.document.write(
    buildPhieuDatPrintHtml({
      order,
      target,
      supplier,
      customer,
      subtotal,
      vatAmount,
      imageUrl,
      lenhCatList,
    })
  );
  popup.document.close();
  window.setTimeout(() => frame.remove(), 60_000);
  return true;
}
