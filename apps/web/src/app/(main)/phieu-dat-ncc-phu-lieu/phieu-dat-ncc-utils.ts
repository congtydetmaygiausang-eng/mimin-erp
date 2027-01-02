import type { PhieuDatNccLineItem, PhieuDatNccLoiLog, PhieuDatNccPhuLieu, TrangThaiPhieuDatNcc } from "../../../lib/data/phieu-dat-ncc";
import { KHO_VAT_TU, formatVND } from "../../../lib/data/real-data";
import { extractPoLenhCatIds } from "../../../lib/dieu-phoi-vat-tu";
import { BO_CO_IMAGE_BY_SKU, BO_CO_OFFICIAL_CATALOG, resolveBoCoCatalogImage } from "../../../lib/data/bo-co-images";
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
  if (trangThai === "Đã giao" || trangThai === "Hoàn thành") {
    return {
      state: "delivered",
      isOverdue: false,
      isUndelivered: false,
      daysOverdue: 0,
      daysRemaining: 0,
      label: trangThai === "Hoàn thành" ? "Đã hoàn thành" : "Đã giao hàng",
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
    if (!img && category === "bo_co") {
      img =
        resolveBoCoCatalogImage({ maVT: sku, tenVT, loai, mauSac }) ||
        BO_CO_IMAGE_BY_SKU[skuUpper] ||
        "";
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

export function sanitizeDisplaySku(sku?: string | null): string {
  const raw = String(sku || "").trim();
  if (!raw) return "";
  if (/^bo::/i.test(raw)) {
    return /soc|sọc/i.test(raw) ? "BO-SỌC" : "";
  }
  return raw;
}

function isCollarOrSwatchImage(url?: string | null): boolean {
  const s = String(url || "").trim().toLowerCase();
  if (!s) return false;
  return (
    s.includes("/company/bo-co/") ||
    s.includes("/swatches/") ||
    s.includes("swatch_vai-")
  );
}

function buildStripedCollarSvgDataUri(meta: ColorSwatchMeta): string {
  const bg = meta.primaryHex || "#FFFFFF";
  const stripe = meta.stripeHex || "#111827";
  const strokeColor = meta.isLight ? "#94A3B8" : "rgba(15,23,42,0.22)";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 84"><rect width="120" height="84" rx="10" fill="#F8FAFC"/><rect x="8" y="14" width="104" height="56" rx="8" fill="${bg}" stroke="${strokeColor}" stroke-width="2"/><rect x="8" y="54" width="104" height="6" fill="${stripe}"/><line x1="20" y1="16" x2="20" y2="52" stroke="${strokeColor}" stroke-opacity="0.22" stroke-width="1"/><line x1="40" y1="16" x2="40" y2="52" stroke="${strokeColor}" stroke-opacity="0.22" stroke-width="1"/><line x1="60" y1="16" x2="60" y2="52" stroke="${strokeColor}" stroke-opacity="0.22" stroke-width="1"/><line x1="80" y1="16" x2="80" y2="52" stroke="${strokeColor}" stroke-opacity="0.22" stroke-width="1"/><line x1="100" y1="16" x2="100" y2="52" stroke="${strokeColor}" stroke-opacity="0.22" stroke-width="1"/></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export function resolveOrderItemAccessoryVisual(
  item: { maVatTu?: string | null; tenVatTu?: string | null; mauSac?: string | null; quyCach?: string | null; hinhAnh?: string | null },
  lookup: Map<string, AccessoryVisualEntry>
): { hinhAnh: string; mauSac: string; category: AccessoryVisualEntry["category"]; loai: string } {
  const rawSku = String(item.maVatTu || "").trim();
  const cleanSku = sanitizeDisplaySku(rawSku);
  const skuUpper = cleanSku.toUpperCase();
  const normName = normalizeTextVi(item.tenVatTu);
  const found =
    (skuUpper ? lookup.get(skuUpper) : undefined) ||
    (normName ? lookup.get(`NAME:${normName}`) : undefined);

  const category =
    found?.category ||
    inferCategoryFromKho(skuUpper || rawSku, String(item.tenVatTu || ""), String(item.quyCach || ""));
  const mauSac = String(item.mauSac || "").trim() || found?.mauSac || "";
  const loai = found?.loai || String(item.quyCach || "");
  const colorMeta = resolveColorSwatchMeta({
    maVatTu: cleanSku || rawSku,
    tenVatTu: item.tenVatTu,
    mauSac,
    quyCach: item.quyCach,
  });

  let hinhAnh = found?.hinhAnh || "";
  if (!hinhAnh && item.hinhAnh && isCollarOrSwatchImage(item.hinhAnh)) {
    hinhAnh = String(item.hinhAnh).trim();
  }
  if (category === "bo_co" && colorMeta.isStriped && !hinhAnh) {
    hinhAnh = buildStripedCollarSvgDataUri(colorMeta);
  }
  if (!hinhAnh && category === "bo_co") {
    hinhAnh =
      resolveBoCoCatalogImage({
        maVT: skuUpper,
        tenVT: String(item.tenVatTu || ""),
        loai,
        mauSac,
      }) ||
      BO_CO_IMAGE_BY_SKU[skuUpper] ||
      "";
  }
  if (!hinhAnh && String(item.hinhAnh || "").trim() && !colorMeta.isStriped) {
    hinhAnh = String(item.hinhAnh).trim();
  }
  if (!hinhAnh && (category === "bo_co" || category === "nut" || category === "kho_vai")) {
    hinhAnh = colorMeta.isStriped
      ? buildStripedCollarSvgDataUri(colorMeta)
      : getFabricSwatchImage(mauSac || String(item.tenVatTu || ""), skuUpper);
  }
  return { hinhAnh, mauSac, category, loai };
}

export interface LenhCatMauLookupLite {
  ten?: string | null;
  maSKU?: string | null;
  maVai?: string | null;
  img?: string | null;
  imgQuan?: string | null;
  mauPhoi?: ReadonlyArray<string> | null;
  boCoTheoMau?: string | null;
  boCoSoc?: {
    coSoc?: boolean;
    mauNen?: string | null;
    mauSoc?: string | null;
    soSoc?: string | null;
  } | null;
}

export interface LenhCatLookupLite {
  id: string;
  maSP?: string | null;
  tenSP?: string | null;
  hanHoanThanh?: string | null;
  hinhAnh?: string | null;
  dsMau?: ReadonlyArray<LenhCatMauLookupLite> | null;
}

export interface OrderItemVisualGalleryEntry {
  itemId: string;
  index: number;
  maVatTu: string;
  displaySku: string;
  tenVatTu: string;
  mauSac: string;
  quyCach: string;
  donVi: string;
  soLuong: number;
  donGiaMua: number;
  thanhTienMua: number;
  category: AccessoryVisualEntry["category"];
  loai: string;
  garmentImage: string;
  collarImage: string;
  primaryThumb: string;
  useCollarCropFromGarment: boolean;
  lenhCatId: string;
  productLabel: string;
  colorMeta: ColorSwatchMeta;
}

function normalizeColorToken(value?: string | null): string {
  return normalizeTextVi(value)
    .replace(/^(bo\s*co\s*(tron|tru|soc)?\s*[-–:]\s*|bo\s*tron\s*[-–:]?\s*|nut\s*[-–:]\s*|nen\s+)/i, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function matchGarmentPhotoFromOrderAttachments(
  item: {
    maVatTu?: string | null;
    tenVatTu?: string | null;
    mauSac?: string | null;
    quyCach?: string | null;
  },
  orderMedia?: PhieuDatNccPhuLieu["hinhAnh"]
): string {
  const media = Array.isArray(orderMedia) ? orderMedia : [];
  if (media.length === 0) return "";
  const colorMeta = resolveColorSwatchMeta(item);
  const tokens = [
    normalizeColorToken(colorMeta.nenName),
    normalizeColorToken(colorMeta.displayColorName),
    normalizeColorToken(item.mauSac),
    normalizeColorToken(item.tenVatTu),
  ].filter(Boolean);

  for (let j = 0; j < media.length; j++) {
    const file = media[j];
    const nameNorm = normalizeColorToken(String(file?.name || "").replace(/\.[a-z0-9]+$/i, ""));
    const url = String(file?.dataUrl || "").trim();
    if (!url) continue;

    const isMatch = tokens.some((tok) => tok && (nameNorm === tok || nameNorm.includes(tok) || tok.includes(nameNorm)));
    if (!isMatch) continue;

    // Trường hợp đặt Bo từ Điều phối: file "Bo Cổ..." đi kèm ngay sau đó file "Ao-<Tên màu áo>"
    if (!isCollarOrSwatchImage(url) && !nameNorm.includes("bo co") && !nameNorm.includes("bo tron")) {
      return url;
    }
    const nextFile = media[j + 1];
    const nextUrl = String(nextFile?.dataUrl || "").trim();
    const nextName = String(nextFile?.name || "").trim();
    if (nextUrl && !isCollarOrSwatchImage(nextUrl) && /^ao[\s_-]/i.test(nextName)) {
      return nextUrl;
    }
  }
  return "";
}

function matchGarmentColorPhotoFromLenhCat(
  item: {
    maVatTu?: string | null;
    tenVatTu?: string | null;
    mauSac?: string | null;
    quyCach?: string | null;
    hinhAnh?: string | null;
  },
  linkedLenhCats: ReadonlyArray<LenhCatLookupLite>,
  orderMedia?: PhieuDatNccPhuLieu["hinhAnh"]
): { garmentImage: string; matchedLc?: LenhCatLookupLite } {
  const colorMeta = resolveColorSwatchMeta(item);
  const itemColorTokens = [
    normalizeColorToken(colorMeta.nenName),
    normalizeColorToken(colorMeta.displayColorName),
    normalizeColorToken(item.mauSac),
    normalizeColorToken(item.tenVatTu),
  ].filter(Boolean);
  const itemSocToken = normalizeColorToken(colorMeta.socName);

  // 1. Ưu tiên cặp [Bo... -> Ao-...] lưu sẵn trong order.hinhAnh (chuẩn xác kể cả khi Lệnh cắt lọc theo quyền)
  const pairedAttachmentImg = matchGarmentPhotoFromOrderAttachments(item, orderMedia);
  if (pairedAttachmentImg) {
    return { garmentImage: pairedAttachmentImg, matchedLc: linkedLenhCats[0] };
  }

  // 2. Nếu bản thân dòng vật tư đã lưu trực tiếp ảnh áo thật (không phải ảnh Bo/swatch)
  const stored = String(item.hinhAnh || "").trim();
  if (stored && !isCollarOrSwatchImage(stored) && !stored.startsWith("data:image/svg+xml")) {
    return { garmentImage: stored, matchedLc: linkedLenhCats[0] };
  }

  // 3. Đối chiếu danh sách màu dsMau trên Lệnh cắt liên kết
  let bestScore = 0;
  let bestImg = "";
  let bestLc: LenhCatLookupLite | undefined = linkedLenhCats[0];

  for (const lc of linkedLenhCats) {
    const dsMau = Array.isArray(lc.dsMau) ? lc.dsMau : [];
    for (const mau of dsMau) {
      const candidateImg = String(mau.img || mau.imgQuan || "").trim();
      if (!candidateImg) continue;
      let score = 0;

      if (colorMeta.isStriped && mau.boCoSoc?.coSoc) {
        const mNen = normalizeColorToken(mau.boCoSoc.mauNen);
        const mSoc = normalizeColorToken(mau.boCoSoc.mauSoc);
        if (mNen && itemColorTokens.some((t) => t === mNen || t.includes(mNen) || mNen.includes(t))) {
          score += 5;
        }
        if (mSoc && itemSocToken && (mSoc === itemSocToken || mSoc.includes(itemSocToken) || itemSocToken.includes(mSoc))) {
          score += 5;
        }
      }

      const phoiTokens = Array.isArray(mau.mauPhoi)
        ? mau.mauPhoi.map((p: string) => normalizeColorToken(p)).filter(Boolean)
        : [];
      const mauTokens = [
        normalizeColorToken(mau.ten),
        normalizeColorToken(mau.maSKU),
        ...phoiTokens,
      ].filter(Boolean);

      for (const itTok of itemColorTokens) {
        for (const mTok of mauTokens) {
          if (itTok === mTok) {
            score = Math.max(score, 10);
          } else if (
            itTok.length >= 4 &&
            mTok.length >= 4 &&
            (itTok.includes(mTok) || mTok.includes(itTok))
          ) {
            score = Math.max(score, 6);
          }
        }
      }

      if (score > bestScore) {
        bestScore = score;
        bestImg = candidateImg;
        bestLc = lc;
      }
    }
  }

  if (bestImg) {
    return { garmentImage: bestImg, matchedLc: bestLc };
  }

  for (const lc of linkedLenhCats) {
    const fallback = String(lc.hinhAnh || lc.dsMau?.find((m) => m.img || m.imgQuan)?.img || "").trim();
    if (fallback && !fallback.includes("/phieu-cat/")) {
      return { garmentImage: fallback, matchedLc: lc };
    }
  }

  return { garmentImage: "", matchedLc: bestLc };
}

/**
 * Trích xuất cặp ảnh [Ảnh màu áo từ Lệnh cắt] + [Ảnh mẫu Bo/Phụ liệu] cho toàn bộ các dòng trong đơn hàng.
 */
export function resolveOrderColorGallery(
  order: PhieuDatNccPhuLieu,
  lenhCatList?: ReadonlyArray<LenhCatLookupLite>,
  visualLookup?: Map<string, AccessoryVisualEntry>
): OrderItemVisualGalleryEntry[] {
  const items = getNormalizedOrderItems(order);
  const lookup = visualLookup || new Map<string, AccessoryVisualEntry>();
  const lcDetail = getOrderLenhCatDetail(order, lenhCatList);
  const linkedLcs: LenhCatLookupLite[] = [];

  for (const lcId of lcDetail.lenhCatIds) {
    const found = lenhCatList?.find((lc) => String(lc.id || "").trim().toUpperCase() === lcId);
    if (found) linkedLcs.push(found);
  }

  const itemLcLookup = new Map<string, { lenhCatId: string; productLabel: string }>();
  for (const g of lcDetail.groups) {
    const productLabel = [g.maSP, g.tenSP].filter(Boolean).join(" · ");
    for (const gi of g.items) {
      const k = `${gi.maVatTu.toUpperCase()}__${normalizeTextVi(gi.mauSac)}`;
      if (!itemLcLookup.has(k)) {
        itemLcLookup.set(k, { lenhCatId: g.lenhCatId, productLabel });
      }
    }
  }

  return items.map((item, idx) => {
    const displaySku = sanitizeDisplaySku(item.maVatTu);
    const vis = resolveOrderItemAccessoryVisual(item, lookup);
    const collarImage = vis.hinhAnh || "";
    const k = `${(displaySku || String(item.maVatTu || "").trim()).toUpperCase()}__${normalizeTextVi(item.mauSac)}`;
    const matchedLcMeta = itemLcLookup.get(k);
    const preferredLcId = matchedLcMeta?.lenhCatId || lcDetail.lenhCatIds[0] || "";
    const scopedLcs =
      preferredLcId && linkedLcs.length > 1
        ? [
            ...linkedLcs.filter((l) => String(l.id || "").trim().toUpperCase() === preferredLcId),
            ...linkedLcs.filter((l) => String(l.id || "").trim().toUpperCase() !== preferredLcId),
          ]
        : linkedLcs;

    const { garmentImage, matchedLc } = matchGarmentColorPhotoFromLenhCat(item, scopedLcs, order.hinhAnh);
    const productLabel =
      matchedLcMeta?.productLabel ||
      [matchedLc?.maSP || order.maSanPhamLC, matchedLc?.tenSP || order.tenSanPhamLC]
        .filter(Boolean)
        .join(" · ");
    const colorMeta = resolveColorSwatchMeta({
      maVatTu: displaySku || item.maVatTu,
      tenVatTu: item.tenVatTu,
      mauSac: vis.mauSac || item.mauSac,
      quyCach: item.quyCach,
    });
    const qty = Number(item.soLuong) || 0;
    const donGiaMua = Number(item.donGiaMua) || 0;
    const primaryThumb = garmentImage || collarImage || String(item.hinhAnh || "").trim();
    const useCollarCropFromGarment =
      Boolean(garmentImage) &&
      (colorMeta.isStriped ||
        !collarImage ||
        collarImage.startsWith("data:image/svg+xml") ||
        collarImage.includes("/swatches/"));

    return {
      itemId: item.id || `${order.id}-item-${idx}`,
      index: idx,
      maVatTu: String(item.maVatTu || "").trim(),
      displaySku: displaySku || "BO",
      tenVatTu: String(item.tenVatTu || "").trim(),
      mauSac: vis.mauSac || String(item.mauSac || "").trim(),
      quyCach: String(item.quyCach || "").trim(),
      donVi: String(item.donVi || order.donVi || "bộ").trim(),
      soLuong: qty,
      donGiaMua,
      thanhTienMua: qty * donGiaMua,
      category: vis.category,
      loai: vis.loai,
      garmentImage,
      collarImage,
      primaryThumb,
      useCollarCropFromGarment,
      lenhCatId: preferredLcId,
      productLabel,
      colorMeta,
    };
  });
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
    maVatTu: sanitizeDisplaySku(item.maVatTu),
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

        const rawSku = String(b.sku || matchedItem?.maVatTu || "").trim();
        const maVatTu = sanitizeDisplaySku(rawSku);
        const tenVatTu = String(b.tenVT || matchedItem?.tenVatTu || maVatTu || "Bo cổ").trim();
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
  const code = sanitizeDisplaySku(line.maVatTu);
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

export interface OrderDefectLogWithFinancial extends PhieuDatNccLoiLog {
  resolvedDonGia: number;
  resolvedTienTru: number;
  isDeducted: boolean;
}

export interface OrderDefectSummary {
  totalDefects: number;
  openDefects: number;
  resolvedDefects: number;
  totalDefectUnits: number;
  openDefectUnits: number;
  hasOpenDefect: boolean;
  openDeductionAmount: number;
  confirmedDeductionAmount: number;
  totalDeductionAmount: number;
  grossOrderAmount: number;
  netOrderAmount: number;
  logs: PhieuDatNccLoiLog[];
  financialLogs: OrderDefectLogWithFinancial[];
}

export function resolveDefectUnitPrice(
  order: Partial<Pick<PhieuDatNccPhuLieu, "id" | "items" | "maVatTu" | "tenVatTu" | "mauSac" | "quyCach" | "donVi" | "soLuong" | "donGiaMua" | "donGiaBan" | "hinhAnh">>,
  log: Pick<PhieuDatNccLoiLog, "donGiaLoi" | "maVatTu" | "mauSac">
): number {
  const explicitPrice = Number(log.donGiaLoi);
  if (Number.isFinite(explicitPrice) && explicitPrice > 0) return explicitPrice;

  const items = Array.isArray(order.items) && order.items.length > 0
    ? order.items
    : [{
        maVatTu: order.maVatTu || "",
        mauSac: order.mauSac || "",
        soLuong: Number(order.soLuong) || 0,
        donGiaMua: Number(order.donGiaMua) || 0,
      }];

  const targetSku = String(log.maVatTu || "").trim().toUpperCase();
  const targetColor = normalizeTextVi(log.mauSac);

  if (targetSku || targetColor) {
    const exactMatch = items.find((it) => {
      const itSku = String(it.maVatTu || "").trim().toUpperCase();
      const itColor = normalizeTextVi(it.mauSac);
      if (targetSku && targetColor) return itSku === targetSku && itColor === targetColor;
      if (targetSku) return itSku === targetSku;
      return Boolean(targetColor && itColor === targetColor);
    });
    if (exactMatch && Number(exactMatch.donGiaMua) > 0) {
      return Number(exactMatch.donGiaMua);
    }
  }

  let totalQty = 0;
  let totalBuy = 0;
  for (const it of items) {
    const q = Math.max(0, Number(it.soLuong) || 0);
    const p = Math.max(0, Number(it.donGiaMua) || 0);
    totalQty += q;
    totalBuy += q * p;
  }
  if (totalQty > 0 && totalBuy > 0) {
    return Math.round(totalBuy / totalQty);
  }
  return Math.max(0, Number(order.donGiaMua) || 0);
}

export function getOrderDefectSummary(
  order: Partial<Pick<PhieuDatNccPhuLieu, "id" | "loiPhatSinh" | "items" | "maVatTu" | "tenVatTu" | "mauSac" | "quyCach" | "donVi" | "soLuong" | "donGiaMua" | "donGiaBan" | "hinhAnh">>
): OrderDefectSummary {
  const logs = Array.isArray(order.loiPhatSinh) ? order.loiPhatSinh : [];
  let openDefects = 0;
  let resolvedDefects = 0;
  let totalDefectUnits = 0;
  let openDefectUnits = 0;
  let openDeductionAmount = 0;
  let confirmedDeductionAmount = 0;

  const grossOrderAmount = Array.isArray(order.items) && order.items.length > 0
    ? order.items.reduce((s, it) => s + (Number(it.soLuong) || 0) * (Number(it.donGiaMua) || 0), 0)
    : (Number(order.soLuong) || 0) * (Number(order.donGiaMua) || 0);

  const financialLogs: OrderDefectLogWithFinancial[] = logs.map((log) => {
    const qty = Math.max(0, Number(log.soLuongLoi) || 0);
    totalDefectUnits += qty;
    const resolvedDonGia = resolveDefectUnitPrice(order, log);
    const rawTienTru = Number(log.tienTruLoi);
    const resolvedTienTru =
      Number.isFinite(rawTienTru) && rawTienTru >= 0 && log.tienTruLoi !== undefined
        ? rawTienTru
        : qty * resolvedDonGia;

    const isOpen = log.trangThai !== "da_khac_phuc";
    const isConfirmedDeduction = log.hinhThucXuLy === "tru_cong_no";
    const isDeducted = isOpen || isConfirmedDeduction;

    if (isOpen) {
      openDefects += 1;
      openDefectUnits += qty;
      openDeductionAmount += resolvedTienTru;
    } else {
      resolvedDefects += 1;
      if (isConfirmedDeduction) {
        confirmedDeductionAmount += resolvedTienTru;
      }
    }

    return {
      ...log,
      resolvedDonGia,
      resolvedTienTru,
      isDeducted,
    };
  });

  const totalDeductionAmount = openDeductionAmount + confirmedDeductionAmount;
  const netOrderAmount = Math.max(0, grossOrderAmount - totalDeductionAmount);

  return {
    totalDefects: logs.length,
    openDefects,
    resolvedDefects,
    totalDefectUnits,
    openDefectUnits,
    hasOpenDefect: openDefects > 0,
    openDeductionAmount,
    confirmedDeductionAmount,
    totalDeductionAmount,
    grossOrderAmount,
    netOrderAmount,
    logs,
    financialLogs,
  };
}

export interface SupplierPaymentVoucherLite {
  id?: string;
  maNcc: string;
  ngay: string;
  soTien: number;
  phuongThuc?: string;
  maChungTu?: string;
  ghiChu?: string;
}

export interface SupplierOrderReconciliationRow {
  orderId: string;
  maPhieu: string;
  ngayDat: string;
  ngayGiao: string;
  trangThai: TrangThaiPhieuDatNcc;
  isDeliveredOrDone: boolean;
  totalQty: number;
  grossAmount: number;
  totalDefectUnits: number;
  openDefectUnits: number;
  defectDeductionAmount: number;
  netAmount: number;
  order: PhieuDatNccPhuLieu;
}

export interface SupplierDefectLedgerRow extends OrderDefectLogWithFinancial {
  orderId: string;
  maPhieu: string;
  ngayDat: string;
  orderTrangThai: TrangThaiPhieuDatNcc;
}

export interface SupplierDebtReconciliationResult {
  baseCatalogDebt: number;
  deliveredGrossAmount: number;
  deliveredDefectDeduction: number;
  deliveredNetAmount: number;
  pendingGrossAmount: number;
  pendingDefectDeduction: number;
  pendingNetAmount: number;
  totalGrossAllOrders: number;
  totalDefectCount: number;
  openDefectCount: number;
  resolvedDefectCount: number;
  totalDefectUnits: number;
  openDefectUnits: number;
  openDeductionAmount: number;
  confirmedDeductionAmount: number;
  totalDefectDeduction: number;
  totalPaid: number;
  netPayableDebt: number;
  projectedNetDebtWithPending: number;
  orderRows: SupplierOrderReconciliationRow[];
  defectLedger: SupplierDefectLedgerRow[];
}

/**
 * Computes transparent supplier debt & defect reconciliation:
 * - Finalized Debt = baseCatalogDebt + deliveredGross - deliveredDefectDeduction - totalPaid
 * - Projected Total (incl. active orders) = baseCatalogDebt + allActiveGross - totalDefectDeduction - totalPaid
 */
export function computeSupplierDebtReconciliation(params: {
  orders: ReadonlyArray<PhieuDatNccPhuLieu>;
  baseCatalogDebt?: number;
  payments?: ReadonlyArray<SupplierPaymentVoucherLite>;
  supplierCode?: string;
}): SupplierDebtReconciliationResult {
  const { orders, baseCatalogDebt = 0, payments = [], supplierCode } = params;
  const normCode = String(supplierCode || "").trim().toUpperCase();

  let deliveredGrossAmount = 0;
  let deliveredDefectDeduction = 0;
  let pendingGrossAmount = 0;
  let pendingDefectDeduction = 0;
  let totalDefectCount = 0;
  let openDefectCount = 0;
  let resolvedDefectCount = 0;
  let totalDefectUnits = 0;
  let openDefectUnits = 0;
  let openDeductionAmount = 0;
  let confirmedDeductionAmount = 0;

  const orderRows: SupplierOrderReconciliationRow[] = [];
  const defectLedger: SupplierDefectLedgerRow[] = [];

  for (const order of orders) {
    if (order.trangThai === "Đã hủy" || order.trangThai === "Nháp") continue;
    const isDeliveredOrDone =
      order.trangThai === "Đã giao" || order.trangThai === "Hoàn thành";
    const items = getNormalizedOrderItems(order);
    const totalQty = items.reduce((s, it) => s + (Number(it.soLuong) || 0), 0);
    const defectSum = getOrderDefectSummary(order);

    totalDefectCount += defectSum.totalDefects;
    openDefectCount += defectSum.openDefects;
    resolvedDefectCount += defectSum.resolvedDefects;
    totalDefectUnits += defectSum.totalDefectUnits;
    openDefectUnits += defectSum.openDefectUnits;
    openDeductionAmount += defectSum.openDeductionAmount;
    confirmedDeductionAmount += defectSum.confirmedDeductionAmount;

    if (isDeliveredOrDone) {
      deliveredGrossAmount += defectSum.grossOrderAmount;
      deliveredDefectDeduction += defectSum.totalDeductionAmount;
    } else {
      pendingGrossAmount += defectSum.grossOrderAmount;
      pendingDefectDeduction += defectSum.totalDeductionAmount;
    }

    orderRows.push({
      orderId: order.id,
      maPhieu: order.maPhieu,
      ngayDat: order.ngayDat,
      ngayGiao: order.ngayGiao,
      trangThai: order.trangThai,
      isDeliveredOrDone,
      totalQty,
      grossAmount: defectSum.grossOrderAmount,
      totalDefectUnits: defectSum.totalDefectUnits,
      openDefectUnits: defectSum.openDefectUnits,
      defectDeductionAmount: defectSum.totalDeductionAmount,
      netAmount: defectSum.netOrderAmount,
      order,
    });

    for (const log of defectSum.financialLogs) {
      defectLedger.push({
        ...log,
        orderId: order.id,
        maPhieu: order.maPhieu,
        ngayDat: order.ngayDat,
        orderTrangThai: order.trangThai,
      });
    }
  }

  defectLedger.sort(
    (a, b) => new Date(b.ngayBao).getTime() - new Date(a.ngayBao).getTime()
  );

  const totalPaid = payments.reduce((sum, p) => {
    if (normCode && String(p.maNcc || "").trim().toUpperCase() !== normCode) {
      return sum;
    }
    return sum + Math.max(0, Number(p.soTien) || 0);
  }, 0);

  const safeBaseDebt = Math.max(0, Number(baseCatalogDebt) || 0);
  const totalDefectDeduction = openDeductionAmount + confirmedDeductionAmount;
  const deliveredNetAmount = Math.max(0, deliveredGrossAmount - deliveredDefectDeduction);
  const pendingNetAmount = Math.max(0, pendingGrossAmount - pendingDefectDeduction);
  const totalGrossAllOrders = deliveredGrossAmount + pendingGrossAmount;

  const netPayableDebt = Math.max(
    0,
    safeBaseDebt + deliveredGrossAmount - deliveredDefectDeduction - totalPaid
  );
  const projectedNetDebtWithPending = Math.max(
    0,
    safeBaseDebt + deliveredGrossAmount + pendingGrossAmount - totalDefectDeduction - totalPaid
  );

  return {
    baseCatalogDebt: safeBaseDebt,
    deliveredGrossAmount,
    deliveredDefectDeduction,
    deliveredNetAmount,
    pendingGrossAmount,
    pendingDefectDeduction,
    pendingNetAmount,
    totalGrossAllOrders,
    totalDefectCount,
    openDefectCount,
    resolvedDefectCount,
    totalDefectUnits,
    openDefectUnits,
    openDeductionAmount,
    confirmedDeductionAmount,
    totalDefectDeduction,
    totalPaid,
    netPayableDebt,
    projectedNetDebtWithPending,
    orderRows,
    defectLedger,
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

export type PrintPaperSize = "A4" | "A5" | "A6";

function absolutizePrintImage(url: string, originUrl: string): string {
  const trimmed = String(url || "").trim();
  if (!trimmed) return "";
  if (trimmed.startsWith("/") && !trimmed.startsWith("//") && originUrl) {
    return `${originUrl.replace(/\/$/, "")}${trimmed}`;
  }
  return trimmed;
}

/**
 * Tạo HTML in phiếu thống nhất chuẩn A4 / A5 / A6 không để khoảng trắng thừa,
 * hiển thị đầy đủ hình ảnh màu áo + mẫu Bo cổ, thông tin NCC & Đơn vị nhận hàng.
 */
export function buildPhieuDatPrintHtml(params: {
  order: PhieuDatNccPhuLieu;
  target: "ncc" | "customer";
  supplier?: { ten_ncc?: string | null; sdt?: string | null; dia_chi?: string | null; nguoi_lh?: string | null; mst?: string | null } | null;
  customer?: { ten?: string | null; sdt?: string | null; diaChi?: string | null } | null;
  subtotal: number;
  vatAmount?: number;
  imageUrl?: string;
  lenhCatList?: ReadonlyArray<LenhCatLookupLite>;
  visualLookup?: Map<string, AccessoryVisualEntry>;
  paperSize?: PrintPaperSize;
  originUrl?: string;
  croppedCollarOverrides?: Record<number, string>;
}): string {
  const {
    order,
    target,
    supplier,
    customer,
    subtotal,
    vatAmount = 0,
    imageUrl = "",
    lenhCatList,
    visualLookup,
    paperSize = "A4",
    originUrl = "",
    croppedCollarOverrides,
  } = params;
  const isSupplier = target === "ncc";
  const items = getNormalizedOrderItems(order);
  const lcDetail = getOrderLenhCatDetail(order, lenhCatList);
  const gallery = resolveOrderColorGallery(order, lenhCatList, visualLookup);
  const defects = getOrderDefectSummary(order);
  const hasLc = lcDetail.lenhCatIds.length > 0;
  const isMultiLc = lcDetail.lenhCatIds.length > 1;
  const singleLcId = lcDetail.lenhCatIds.length === 1 ? lcDetail.lenhCatIds[0] : "";
  const isInternal = isInternalMiminOrder(order);

  const itemLcLookup = new Map<string, string>();
  for (const li of lcDetail.allItems) {
    const k = `${li.maVatTu.toUpperCase()}__${normalizeTextVi(li.mauSac)}`;
    if (li.lenhCatId) itemLcLookup.set(k, li.lenhCatId);
  }

  const totalQty = items.reduce((sum, it) => sum + (Number(it.soLuong) || 0), 0);
  const totalUnitLabel = items[0]?.donVi || order.donVi || "bộ";

  const itemRows = items
    .map((item, idx) => {
      const unitPrice = isSupplier ? Number(item.donGiaMua) || 0 : Number(item.donGiaBan) || 0;
      const qty = Number(item.soLuong) || 0;
      const gEntry = gallery[idx];
      const displaySku = gEntry?.displaySku || sanitizeDisplaySku(item.maVatTu) || "—";
      const k = `${sanitizeDisplaySku(item.maVatTu).toUpperCase()}__${normalizeTextVi(item.mauSac)}`;
      const lineLc = itemLcLookup.get(k) || singleLcId;
      const colorMeta = gEntry?.colorMeta || resolveColorSwatchMeta(item);
      const swatchHtml = colorMeta.isStriped && colorMeta.stripeHex
        ? `<span class="swatch-pair" style="background:${colorMeta.primaryHex}"><span class="swatch-stripe" style="background:${colorMeta.stripeHex}"></span></span>`
        : `<span class="swatch-dot" style="background:${colorMeta.primaryHex};${colorMeta.isLight ? "border:1.5px solid #94a3b8;" : ""}"></span>`;
      const lcCell = isMultiLc
        ? `<td class="nowrap"><span class="lc-pill">${escapeHtml(lineLc || "—")}</span></td>`
        : "";
      return `<tr>${lcCell}<td><b>${escapeHtml(displaySku)}</b><br><span class="item-name">${escapeHtml(item.tenVatTu || "")}</span></td><td><div class="color-row">${swatchHtml}<b>${escapeHtml(colorMeta.displayColorName)}</b></div><div class="muted">${escapeHtml(item.quyCach || "Theo mẫu đính kèm")}</div></td><td class="right nowrap"><b>${qty.toLocaleString("vi-VN")}</b> ${escapeHtml(item.donVi || "cái")}</td><td class="right nowrap">${formatVND(unitPrice)}</td><td class="right nowrap"><b>${formatVND(qty * unitPrice)}</b></td></tr>`;
    })
    .join("");

  const galleryCardsHtml = gallery
    .map((g) => {
      const shirtSrc = absolutizePrintImage(g.garmentImage, originUrl);
      const croppedCollar = croppedCollarOverrides?.[g.index] || "";
      const collarSrc = croppedCollar || absolutizePrintImage(g.collarImage, originUrl);
      const legacySrc = !shirtSrc && !collarSrc && imageUrl ? absolutizePrintImage(imageUrl, originUrl) : "";
      const dotHtml = g.colorMeta.isStriped && g.colorMeta.stripeHex
        ? `<span class="swatch-pair" style="background:${g.colorMeta.primaryHex}"><span class="swatch-stripe" style="background:${g.colorMeta.stripeHex}"></span></span>`
        : `<span class="swatch-dot" style="background:${g.colorMeta.primaryHex};${g.colorMeta.isLight ? "border:1px solid #94a3b8;" : ""}"></span>`;
      const collarBoxHtml = croppedCollar
        ? `<div class="gal-img-box"><img src="${escapeHtml(croppedCollar)}" alt="Cổ ${escapeHtml(g.colorMeta.displayColorName)}"><span>Cổ áo</span></div>`
        : g.useCollarCropFromGarment && shirtSrc
        ? `<div class="gal-img-box gal-collar-zoom"><img src="${escapeHtml(shirtSrc)}" alt="Cổ ${escapeHtml(g.colorMeta.displayColorName)}"><span>Cổ áo</span></div>`
        : collarSrc && collarSrc !== shirtSrc
        ? `<div class="gal-img-box"><img src="${escapeHtml(collarSrc)}" alt="Bo ${escapeHtml(g.colorMeta.displayColorName)}"><span>Bo</span></div>`
        : "";
      const imgsHtml =
        shirtSrc && collarBoxHtml
          ? `<div class="gal-dual"><div class="gal-img-box"><img src="${escapeHtml(shirtSrc)}" alt="Áo ${escapeHtml(g.colorMeta.displayColorName)}"><span>Áo</span></div>${collarBoxHtml}</div>`
          : shirtSrc || collarSrc || legacySrc
          ? `<div class="gal-single"><img src="${escapeHtml(shirtSrc || collarSrc || legacySrc)}" alt="${escapeHtml(g.colorMeta.displayColorName)}"></div>`
          : `<div class="gal-empty" style="background:${escapeHtml(g.colorMeta.primaryHex)};color:${g.colorMeta.isLight ? "#0f172a" : "#ffffff"}">${escapeHtml(g.colorMeta.displayColorName)}</div>`;
      return `<div class="gal-card">${imgsHtml}<div class="gal-meta"><div class="gal-color">${dotHtml}<span>${escapeHtml(g.colorMeta.displayColorName)}</span></div><div class="gal-sub"><b>${escapeHtml(g.displaySku)}</b> · ${g.soLuong.toLocaleString("vi-VN")} ${escapeHtml(g.donVi)}</div></div></div>`;
    })
    .join("");

  const lcInfoBoxHtml = hasLc
    ? `<div class="box lc-box">
        <b>LỆNH CẮT &amp; ĐƠN HÀNG LIÊN KẾT (${lcDetail.lenhCatIds.length} lệnh${lcDetail.allBoItems.length > 0 ? ` · ${lcDetail.totalBoQty.toLocaleString("vi-VN")} ${escapeHtml(totalUnitLabel)}` : ""})</b>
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
              return `<div class="lc-line"><span class="lc-pill">${escapeHtml(g.lenhCatId)}</span>${spInfo ? ` <b>${escapeHtml(spInfo)}</b>` : ""}${g.hanHoanThanh ? ` <span class="muted">· Hạn SX: ${escapeHtml(g.hanHoanThanh)}</span>` : ""}${compactItemsText ? `<div class="muted" style="margin-top:2px">↳ ${escapeHtml(compactItemsText)}</div>` : ""}</div>`;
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
  const colSpanBeforeQty = isMultiLc ? 3 : 2;
  const logoSrc = absolutizePrintImage("/company/logo-polomimin.jpg", originUrl);

  const paperStyles: Record<PrintPaperSize, {
    pageRule: string;
    bodySize: string;
    h1Size: string;
    gap: string;
    pad: string;
    galCols: number;
    imgH: string;
    sigTop: string;
    sigMinH: string;
  }> = {
    A4: {
      pageRule: "@page{size:A4 portrait;margin:8mm 9mm;}",
      bodySize: "12px",
      h1Size: "18px",
      gap: "10px",
      pad: "9px 11px",
      galCols: Math.min(4, Math.max(2, gallery.length)),
      imgH: "96px",
      sigTop: "14px",
      sigMinH: "56px",
    },
    A5: {
      pageRule: "@page{size:A5 portrait;margin:5.5mm 6mm;}",
      bodySize: "9px",
      h1Size: "13.5px",
      gap: "5px",
      pad: "5px 7px",
      galCols: Math.min(4, Math.max(2, gallery.length)),
      imgH: "48px",
      sigTop: "6px",
      sigMinH: "36px",
    },
    A6: {
      pageRule: "@page{size:A6 portrait;margin:4mm 4.5mm;}",
      bodySize: "7.8px",
      h1Size: "11px",
      gap: "4px",
      pad: "4px 5px",
      galCols: Math.min(4, Math.max(2, gallery.length)),
      imgH: "34px",
      sigTop: "5px",
      sigMinH: "24px",
    },
  };
  const ps = paperStyles[paperSize];
  const receiverTitle = isSupplier
    ? isInternal
      ? "ĐƠN VỊ NHẬN HÀNG (NỘI BỘ MIMIN)"
      : "ĐƠN VỊ NHẬN HÀNG (ĐƠN KHÁCH)"
    : "KHÁCH HÀNG / XƯỞNG MAY";
  const receiverOrg = isSupplier
    ? isInternal
      ? "CÔNG TY TNHH DỆT MAY GIÀU SANG · POLOMIMIN®"
      : customer?.ten || order.maKhachHang || "MIMIN"
    : customer?.ten || order.maKhachHang || "Khách hàng";
  const receiverAddress =
    order.diaChiGiao ||
    (isInternal
      ? "Kho phụ liệu MIMIN · 13/4E2, Ấp 3, Đ. Xuân Thới Sơn 19, Xã Xuân Thới Sơn, TP. HCM"
      : customer?.diaChi || "Theo thỏa thuận");

  return `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(order.maPhieu)} · ${paperSize}</title><style>
    ${ps.pageRule}
    *{box-sizing:border-box}
    body{font-family:Arial,Helvetica,sans-serif;color:#0f172a;margin:0;padding:0;font-size:${ps.bodySize};line-height:1.36;background:#fff}
    .print-sheet{width:100%;display:flex;flex-direction:column;gap:${ps.gap}}
    .print-main{display:flex;flex-direction:column;gap:${ps.gap}}
    header{display:flex;justify-content:space-between;align-items:center;gap:10px;border-bottom:2.5px solid #0F3D4C;padding-bottom:${paperSize === "A6" ? "5px" : "8px"}}
    .brand-left{display:flex;align-items:center;gap:8px;min-width:0}
    .brand-logo{width:${paperSize === "A6" ? "26px" : paperSize === "A5" ? "34px" : "42px"};height:${paperSize === "A6" ? "26px" : paperSize === "A5" ? "34px" : "42px"};object-fit:contain;border-radius:6px;border:1px solid #cbd5e1;flex-shrink:0}
    h1{font-size:${ps.h1Size};margin:1px 0 2px;color:#0F3D4C;letter-spacing:-0.2px}
    .muted{color:#475569;font-size:${paperSize === "A6" ? "7.2px" : paperSize === "A5" ? "8.5px" : "10px"}}
    .item-name{font-size:${paperSize === "A6" ? "7.4px" : paperSize === "A5" ? "8.8px" : "10.5px"};color:#334155}
    .nowrap{white-space:nowrap}
    .meta-right{text-align:right;white-space:nowrap;flex-shrink:0;line-height:1.45;background:#f0fdfa;border:1px solid #99f6e4;border-radius:6px;padding:${paperSize === "A6" ? "3px 5px" : "5px 9px"}}
    .info-grid{display:grid;grid-template-columns:1fr 1fr;gap:${ps.gap}}
    .box{border:1px solid #cbd5e1;border-radius:8px;padding:${ps.pad};background:#fff}
    .box-head{font-weight:800;font-size:${paperSize === "A6" ? "7.5px" : paperSize === "A5" ? "9px" : "10.5px"};color:#0F3D4C;text-transform:uppercase;border-bottom:1px solid #e2e8f0;padding-bottom:3px;margin-bottom:4px;display:flex;justify-content:space-between;gap:6px}
    .kv{display:grid;grid-template-columns:${paperSize === "A6" ? "46px 1fr" : "76px 1fr"};gap:2px 6px;align-items:baseline}
    .kv-lbl{color:#64748b}
    .lc-box{background:#f0fdfa;border-color:#99f6e4}
    .defect-box{background:#fff7ed;border-color:#fdba74}
    .lc-compact-list{margin-top:4px;display:flex;flex-direction:column;gap:3px}
    .lc-line{line-height:1.35}
    .lc-pill{display:inline-block;background:#ccfbf1;color:#0F3D4C;border:1px solid #5eead4;border-radius:4px;padding:1px 5px;font-family:monospace;font-size:${paperSize === "A6" ? "7.2px" : "9.5px"};font-weight:bold;white-space:nowrap}
    .color-row{display:flex;align-items:center;gap:5px;margin-bottom:1px}
    .swatch-dot{display:inline-block;width:${paperSize === "A6" ? "9px" : "11px"};height:${paperSize === "A6" ? "9px" : "11px"};border-radius:999px;vertical-align:middle;flex-shrink:0;border:1px solid rgba(15,23,42,0.18)}
    .swatch-pair{display:inline-flex;align-items:center;justify-content:center;width:${paperSize === "A6" ? "13px" : "16px"};height:${paperSize === "A6" ? "9px" : "11px"};border-radius:3px;border:1px solid rgba(15,23,42,0.22);overflow:hidden;flex-shrink:0}
    .swatch-stripe{display:block;width:100%;height:3px}
    table{width:100%;border-collapse:collapse}
    th,td{border:1px solid #cbd5e1;padding:${paperSize === "A6" ? "3px 4px" : paperSize === "A5" ? "4.5px 6px" : "6px 8px"};text-align:left;vertical-align:top}
    th{background:#0F3D4C;color:#fff;font-size:${paperSize === "A6" ? "7.5px" : paperSize === "A5" ? "9px" : "10.5px"}}
    tfoot td{background:#f1f5f9;font-weight:bold}
    .right{text-align:right}
    .total{font-size:${paperSize === "A6" ? "10px" : paperSize === "A5" ? "12.5px" : "15px"};font-weight:900;color:#047857;margin-top:2px}
    .gal-section{border:1px solid #cbd5e1;border-radius:8px;padding:${ps.pad};background:#f8fafc}
    .gal-grid{display:grid;grid-template-columns:repeat(${ps.galCols},minmax(0,1fr));gap:${paperSize === "A6" ? "4px" : "7px"};margin-top:5px}
    .gal-card{border:1px solid #cbd5e1;border-radius:6px;background:#fff;padding:${paperSize === "A6" ? "3px" : "5px"};display:flex;flex-direction:column;gap:4px}
    .gal-dual{display:grid;grid-template-columns:1fr 1fr;gap:3px}
    .gal-img-box{position:relative;border-radius:4px;overflow:hidden;border:1px solid #e2e8f0;background:#f1f5f9;height:${ps.imgH}}
    .gal-img-box img{width:100%;height:100%;object-fit:cover;display:block}
    .gal-collar-zoom img{transform:scale(2.7);transform-origin:47% 25%}
    .gal-img-box span{position:absolute;bottom:2px;left:2px;background:rgba(15,23,42,0.75);color:#fff;font-size:${paperSize === "A6" ? "6px" : "7.5px"};font-weight:700;padding:1px 3px;border-radius:3px}
    .gal-single{border-radius:4px;overflow:hidden;border:1px solid #e2e8f0;background:#f1f5f9;height:${ps.imgH}}
    .gal-single img{width:100%;height:100%;object-fit:cover;display:block}
    .gal-empty{height:${ps.imgH};border-radius:4px;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:9px;text-align:center;padding:4px}
    .gal-meta{display:flex;flex-direction:column;gap:1px}
    .gal-color{display:flex;align-items:center;gap:4px;font-weight:800;font-size:${paperSize === "A6" ? "7px" : paperSize === "A5" ? "8.2px" : "9.5px"};color:#0f172a}
    .gal-sub{font-size:${paperSize === "A6" ? "6.5px" : "8.5px"};color:#475569}
    .summary-note-row{display:grid;grid-template-columns:1.25fr 1fr;gap:${ps.gap};align-items:stretch}
    .note{white-space:pre-wrap}
    .print-footer{padding-top:${ps.sigTop};border-top:1px dashed #cbd5e1}
    .signatures{display:grid;grid-template-columns:1fr 1fr;text-align:center;gap:24px}
    .sig-box{display:flex;flex-direction:column;justify-content:space-between;min-height:${ps.sigMinH}}
    .footer-meta{margin-top:6px;text-align:center;font-size:${paperSize === "A6" ? "6.5px" : "8.5px"};color:#64748b}
    @media print{body{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
  </style></head><body>
  <div class="print-sheet">
    <div class="print-main">
      <header>
        <div class="brand-left">
          ${logoSrc ? `<img class="brand-logo" src="${escapeHtml(logoSrc)}" alt="POLOMIMIN">` : ""}
          <div>
            <div class="muted"><b>CÔNG TY TNHH DỆT MAY GIÀU SANG</b> · POLOMIMIN® · MST: 0318507560</div>
            <h1>${isSupplier ? "LỆNH ĐẶT NHÀ CUNG CẤP &amp; SẢN XUẤT VẬT TƯ" : "PHIẾU XÁC NHẬN ĐẶT HÀNG"}</h1>
            <div class="muted">Mã phiếu: <b style="color:#0F3D4C;font-family:monospace">${escapeHtml(order.maPhieu)}</b> · Khổ in chuẩn <b>${paperSize}</b></div>
          </div>
        </div>
        <div class="meta-right">
          <div>Ngày đặt: <b>${escapeHtml(order.ngayDat || "---")}</b></div>
          <div>Hạn giao: <b style="color:#047857">${escapeHtml(order.ngayGiao || "---")}</b></div>
          <div class="muted">Tổng: <b>${totalQty.toLocaleString("vi-VN")} ${escapeHtml(totalUnitLabel)}</b></div>
        </div>
      </header>

      <div class="info-grid">
        <div class="box">
          <div class="box-head">
            <span>${isSupplier ? "NHÀ CUNG CẤP / XƯỞNG DỆT" : "ĐƠN VỊ CUNG CẤP"}</span>
            <span class="lc-pill">${escapeHtml(order.maNcc)}</span>
          </div>
          <div class="kv">
            <span class="kv-lbl">Tên NCC:</span><b>${escapeHtml(supplier?.ten_ncc || order.maNcc)}</b>
            <span class="kv-lbl">SĐT / LH:</span><span><b>${escapeHtml(supplier?.sdt || "Chưa có")}</b>${supplier?.nguoi_lh ? ` (${escapeHtml(supplier.nguoi_lh)})` : ""}</span>
            <span class="kv-lbl">Địa chỉ:</span><span>${escapeHtml(supplier?.dia_chi || "Theo thỏa thuận")}</span>
          </div>
        </div>

        <div class="box">
          <div class="box-head">
            <span>${receiverTitle}</span>
            <span class="lc-pill">${isInternal ? "MIMIN" : escapeHtml(order.maKhachHang || "KH")}</span>
          </div>
          <div class="kv">
            <span class="kv-lbl">Đơn vị:</span><b>${escapeHtml(receiverOrg)}</b>
            <span class="kv-lbl">Hotline nhận:</span><span><b>0774 480 916</b>${order.nguoiTao ? ` · Tạo: ${escapeHtml(order.nguoiTao)}` : ""}</span>
            <span class="kv-lbl">Nơi giao:</span><span>${escapeHtml(receiverAddress)}</span>
          </div>
        </div>
      </div>

      ${lcInfoBoxHtml}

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

      ${
        gallery.length > 0
          ? `<div class="gal-section">
              <div class="box-head" style="margin-bottom:2px">
                <span>HÌNH ẢNH MÀU ÁO &amp; MẪU BO CỔ ĐỐI CHIẾU (${gallery.length} màu)</span>
                <span class="muted">Đúng màu từng dòng lệnh cắt</span>
              </div>
              <div class="gal-grid">${galleryCardsHtml}</div>
            </div>`
          : ""
      }

      <div class="summary-note-row">
        <div class="box note"><b>Ghi chú sản xuất &amp; giao hàng:</b><br>${escapeHtml(order.ghiChu || "Không có ghi chú thêm.")}</div>
        <div class="box right" style="display:flex;flex-direction:column;justify-content:center">
          <div>Tạm tính: <b>${formatVND(subtotal)}</b></div>
          ${
            !isSupplier
              ? `<div>VAT ${order.thueVat}%: <b>${formatVND(vat)}</b></div><div class="total">Tổng thanh toán: ${formatVND(subtotal + vat)}</div>`
              : `<div class="total">Tổng giá trị đặt hàng: ${formatVND(subtotal)}</div>`
          }
        </div>
      </div>

      ${defectBoxHtml}
    </div>

    <div class="print-footer">
      <div class="signatures">
        <div class="sig-box">
          <div><b>${isSupplier ? "ĐẠI DIỆN MIMIN ĐẶT HÀNG" : "ĐẠI DIỆN MIMIN"}</b><div class="muted">Ký, ghi rõ họ tên</div></div>
          <div class="muted">................................................</div>
        </div>
        <div class="sig-box">
          <div><b>${isSupplier ? "XÁC NHẬN CỦA NHÀ CUNG CẤP" : "XÁC NHẬN CỦA KHÁCH HÀNG"}</b><div class="muted">Ký xác nhận tiến độ &amp; đơn giá</div></div>
          <div class="muted">................................................</div>
        </div>
      </div>
      <div class="footer-meta">Hệ thống MIMIN ERP · CÔNG TY TNHH DỆT MAY GIÀU SANG · Hotline: 0774 480 916 · Khổ giấy ${paperSize}</div>
    </div>
  </div>
  <script>
    (function(){
      function runPrint(){ setTimeout(function(){ window.focus(); window.print(); }, 180); }
      window.addEventListener("load", function(){
        var imgs = Array.prototype.slice.call(document.images || []);
        if (!imgs.length) return runPrint();
        var pending = imgs.length;
        var done = false;
        function tick(){ if(--pending <= 0 && !done){ done = true; runPrint(); } }
        imgs.forEach(function(img){
          if (img.complete) return tick();
          img.addEventListener("load", tick, { once: true });
          img.addEventListener("error", tick, { once: true });
        });
        setTimeout(function(){ if(!done){ done = true; runPrint(); } }, 1800);
      });
    })();
  </script>
  </body></html>`;
}

/** Mở cửa sổ in ẩn dùng chung để NCC hoặc kế toán in trực tiếp từ bất kỳ thẻ/modal nào. */
export function triggerPrintPhieuDatOrder(params: {
  order: PhieuDatNccPhuLieu;
  target: "ncc" | "customer";
  supplier?: { ten_ncc?: string | null; sdt?: string | null; dia_chi?: string | null; nguoi_lh?: string | null; mst?: string | null } | null;
  customer?: { ten?: string | null; sdt?: string | null; diaChi?: string | null } | null;
  lenhCatList?: ReadonlyArray<LenhCatLookupLite>;
  visualLookup?: Map<string, AccessoryVisualEntry>;
  paperSize?: PrintPaperSize;
}): boolean {
  if (typeof document === "undefined") return false;
  const { order, target, supplier, customer, lenhCatList, visualLookup, paperSize = "A4" } = params;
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
  const originUrl = typeof window !== "undefined" ? window.location.origin : "";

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
      visualLookup: resolvedLookup,
      paperSize,
      originUrl,
    })
  );
  popup.document.close();
  window.setTimeout(() => frame.remove(), 60_000);
  return true;
}

export {
  SUPPLIER_STAGE_STEPS,
  INTERNAL_PO_ROLES,
  getSupplierStageIndex,
  getSupplierDisplayStatusLabel,
  getNextSupplierWorkflowStatus,
  isExternalSupplierRole,
  resolveSupplierCodesForUser,
  isOrderOwnedBySupplier,
  filterOrdersForSupplierIsolation,
  type SupplierStageStepMeta,
  type SupplierScopeUserLite,
  type SupplierScopeWorkspaceLite,
  type SupplierDirectoryLookupLite,
} from "../../../lib/phieu-dat-ncc-isolation";

