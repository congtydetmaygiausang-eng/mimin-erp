import type { PhieuDatNccLineItem, PhieuDatNccPhuLieu, TrangThaiPhieuDatNcc } from "../../../lib/data/phieu-dat-ncc";
import { KHO_VAT_TU } from "../../../lib/data/real-data";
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
