import type { PhieuDatNccLineItem, PhieuDatNccPhuLieu, TrangThaiPhieuDatNcc } from "../../../lib/data/phieu-dat-ncc";
import { KHO_VAT_TU, formatVND } from "../../../lib/data/real-data";
import { extractPoLenhCatIds } from "../../../lib/dieu-phoi-vat-tu";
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

function escapeHtml(value: string): string {
  return value.replace(
    /[&<>'"]/g,
    (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" })[char] || char
  );
}

/**
 * Tạo HTML in phiếu thống nhất (kèm rõ Mã Lệnh Cắt, Tên SP, và danh sách Bo đã đặt).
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
  const hasLc = lcDetail.lenhCatIds.length > 0;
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
      const lcCell = hasLc
        ? `<td><span class="lc-pill">${escapeHtml(lineLc || "—")}</span></td>`
        : "";
      return `<tr>${lcCell}<td><b>${escapeHtml(item.maVatTu || "—")}</b><br>${escapeHtml(item.tenVatTu || "")}</td><td>${escapeHtml(item.mauSac || "—")}<br><span class="muted">${escapeHtml(item.quyCach || "Theo mẫu đính kèm")}</span></td><td class="right nowrap"><b>${qty.toLocaleString("vi-VN")}</b> ${escapeHtml(item.donVi || "cái")}</td><td class="right nowrap">${formatVND(unitPrice)}</td><td class="right nowrap"><b>${formatVND(qty * unitPrice)}</b></td></tr>`;
    })
    .join("");

  const headerLcBadge = hasLc
    ? `<div class="lc-header-row">${lcDetail.groups
        .map((g) => {
          const spLabel = [g.maSP, g.tenSP].filter(Boolean).join(" · ");
          return `<span class="lc-pill">Lệnh cắt: <b>${escapeHtml(g.lenhCatId)}</b>${spLabel ? ` (${escapeHtml(spLabel)})` : ""}</span>`;
        })
        .join(" ")}</div>`
    : "";

  const lcSectionHtml = hasLc
    ? `<div class="box lc-box">
        <div class="lc-title">THÔNG TIN LỆNH CẮT &amp; DANH SÁCH BO ĐÃ ĐẶT (${lcDetail.lenhCatIds.length} lệnh cắt${lcDetail.allBoItems.length > 0 ? ` · ${lcDetail.allBoItems.length} dòng Bo · ${lcDetail.totalBoQty.toLocaleString("vi-VN")} bộ` : ""})</div>
        ${lcDetail.groups
          .map((g) => {
            const spInfo = [g.maSP, g.tenSP].filter(Boolean).join(" — ");
            const listToShow = g.boItems.length > 0 ? g.boItems : g.items;
            const chips =
              listToShow.length > 0
                ? listToShow
                    .map(
                      (b) =>
                        `<span class="bo-chip"><b>${escapeHtml(b.maVatTu || "BO")}</b>${b.mauSac ? ` · ${escapeHtml(b.mauSac)}` : ""}: <b>${b.soLuong.toLocaleString("vi-VN")} ${escapeHtml(b.donVi)}</b></span>`
                    )
                    .join(" ")
                : `<span class="muted">Đặt vật tư cho lệnh ${escapeHtml(g.lenhCatId)}</span>`;
            return `<div class="lc-group-row"><div><span class="lc-pill">${escapeHtml(g.lenhCatId)}</span>${spInfo ? ` <b>${escapeHtml(spInfo)}</b>` : ""}${g.totalBoQty > 0 ? ` <span class="muted">(${g.totalBoQty.toLocaleString("vi-VN")} bộ Bo)</span>` : ""}</div><div class="bo-chip-list">${chips}</div></div>`;
          })
          .join("")}
      </div>`
    : "";

  const vat = isSupplier ? 0 : vatAmount;
  const colSpanBeforePrice = hasLc ? 4 : 3;

  return `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(order.maPhieu)}</title><style>
    body{font-family:Arial,sans-serif;color:#17202a;margin:32px;font-size:13px}
    header{display:flex;justify-content:space-between;align-items:flex-start;gap:20px;border-bottom:3px solid #059669;padding-bottom:16px}
    h1{font-size:21px;margin:4px 0 6px;color:#047857}
    .muted{color:#64748b;font-size:12px}
    .nowrap{white-space:nowrap}
    .meta-right{text-align:right;white-space:nowrap;flex-shrink:0;font-size:12.5px;line-height:1.6}
    .box{border:1px solid #cbd5e1;border-radius:10px;padding:12px 14px;margin-top:14px}
    .lc-header-row{margin-top:6px;display:flex;flex-wrap:wrap;gap:6px}
    .lc-box{background:#f0fdfa;border-color:#99f6e4}
    .lc-title{font-weight:bold;font-size:12px;color:#0f766e;margin-bottom:8px;text-transform:uppercase;letter-spacing:0.3px}
    .lc-group-row{padding:6px 0;border-top:1px dashed #99f6e4}
    .lc-group-row:first-of-type{border-top:none;padding-top:0}
    .lc-pill{display:inline-block;background:#ccfbf1;color:#115e59;border:1px solid #5eead4;border-radius:6px;padding:2px 7px;font-family:monospace;font-size:11.5px;font-weight:bold;white-space:nowrap}
    .bo-chip-list{margin-top:5px;display:flex;flex-wrap:wrap;gap:5px}
    .bo-chip{display:inline-block;background:#ffffff;color:#0f172a;border:1px solid #cbd5e1;border-radius:6px;padding:2px 8px;font-size:11.5px}
    table{width:100%;border-collapse:collapse;margin-top:16px}
    th,td{border:1px solid #cbd5e1;padding:8px 10px;text-align:left;vertical-align:top}
    th{background:#ecfdf5;font-size:12px}
    tfoot td{background:#f8fafc;font-weight:bold}
    .right{text-align:right}
    .total{font-size:17px;font-weight:bold;color:#047857;margin-top:4px}
    .photo{max-width:220px;max-height:160px;border-radius:8px;margin-top:10px}
    .signatures{display:grid;grid-template-columns:1fr 1fr;text-align:center;margin-top:42px;gap:70px}
    .note{white-space:pre-wrap}
    @media print{button{display:none}body{margin:12mm}}
  </style></head><body>
    <header>
      <div>
        <div class="muted">MIMIN ERP · QUẢN LÝ SẢN XUẤT</div>
        <h1>${isSupplier ? "LỆNH ĐẶT NHÀ CUNG CẤP &amp; SẢN XUẤT VẬT TƯ" : "PHIẾU XÁC NHẬN ĐẶT HÀNG"}</h1>
        <div class="muted">Mã phiếu: <b>${escapeHtml(order.maPhieu)}</b></div>
        ${headerLcBadge}
      </div>
      <div class="meta-right">
        <div><b>Ngày đặt: ${escapeHtml(order.ngayDat || "---")}</b></div>
        <div>Hạn giao: <b>${escapeHtml(order.ngayGiao || "---")}</b></div>
      </div>
    </header>
    <div class="box">
      <b>${isSupplier ? "NHÀ CUNG CẤP / XƯỞNG DỆT" : "KHÁCH HÀNG / XƯỞNG MAY"}</b>
      <div style="margin-top:4px"><b>${escapeHtml(isSupplier ? supplier?.ten_ncc || order.maNcc : customer?.ten || order.maKhachHang)}</b></div>
      <div class="muted">SĐT: ${escapeHtml(isSupplier ? supplier?.sdt || "Chưa có" : customer?.sdt || "Chưa có")}</div>
      <div class="muted">Địa chỉ: ${escapeHtml(isSupplier ? supplier?.dia_chi || "Theo thỏa thuận" : customer?.diaChi || order.diaChiGiao || "")}</div>
      ${isSupplier ? `<div class="muted">Nơi giao hàng: ${escapeHtml(order.diaChiGiao || "Kho phụ liệu MIMIN")}</div>` : ""}
    </div>
    ${lcSectionHtml}
    <table>
      <thead>
        <tr>
          ${hasLc ? "<th>Lệnh cắt</th>" : ""}
          <th>Mẫu vật tư</th>
          <th>Màu / Quy cách</th>
          <th class="right">Số lượng</th>
          <th class="right">Đơn giá</th>
          <th class="right">Thành tiền</th>
        </tr>
      </thead>
      <tbody>${itemRows}</tbody>
      <tfoot>
        <tr>
          <td colspan="${colSpanBeforePrice}">Tổng cộng (${items.length} dòng vật tư)</td>
          <td class="right nowrap">${totalQty.toLocaleString("vi-VN")} ${escapeHtml(totalUnitLabel)}</td>
          <td class="right"></td>
          <td class="right nowrap">${formatVND(subtotal)}</td>
        </tr>
      </tfoot>
    </table>
    ${imageUrl ? `<div class="box"><b>Hình mẫu vật tư:</b><br><img class="photo" src="${escapeHtml(imageUrl)}" alt="Hình mẫu"></div>` : ""}
    <div class="box right">
      <div>Tạm tính: <b>${formatVND(subtotal)}</b></div>
      ${
        !isSupplier
          ? `<div>VAT ${order.thueVat}%: <b>${formatVND(vat)}</b></div><div class="total">Tổng thanh toán: ${formatVND(subtotal + vat)}</div>`
          : `<div class="total">Tổng giá trị đặt hàng: ${formatVND(subtotal)}</div>`
      }
    </div>
    <div class="box note"><b>Ghi chú:</b> ${escapeHtml(order.ghiChu || "Không có ghi chú thêm.")}</div>
    <div class="signatures">
      <div><b>${isSupplier ? "ĐẠI DIỆN MIMIN ĐẶT HÀNG" : "ĐẠI DIỆN MIMIN"}</b><p class="muted">Ký và ghi rõ họ tên</p></div>
      <div><b>${isSupplier ? "XÁC NHẬN CỦA NHÀ CUNG CẤP" : "XÁC NHẬN CỦA KHÁCH HÀNG"}</b><p class="muted">Ký và ghi rõ họ tên</p></div>
    </div>
    <script>window.onload=()=>window.print()</script>
  </body></html>`;
}
