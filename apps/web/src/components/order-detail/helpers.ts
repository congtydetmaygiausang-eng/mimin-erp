// ============================================
// Order helpers - tạo mới + tính tổng
// Phase 2: multi-item + multi-payment + shipping
// 2026-08-06
// ============================================

import type {
  Order,
  OrderItem,
  OrderPayment,
  OrderShipping,
  LoaiDonHang,
  TepKhachHang,
  ThuongHieuOrder,
  PhuongThucThanhToan,
  PhuongThucVanChuyen,
  TrangThaiThanhToan,
} from "./types";
import type { KhachHangUI } from "@/lib/data/khach-hang-store";
import { getOrderTotalDiscount } from "./vat-credit-utils";

/** Tạo ID ngẫu nhiên cho item/payment (dùng crypto.randomUUID nếu có) */
function uuid(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `id-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

/**
 * Trích xuất số thứ tự từ mã đơn hàng.
 * Hỗ trợ các định dạng:
 * - "DH-2026-10-14-001" -> 1
 * - "DH-2026-002" -> 2
 * - "DH003" -> 3
 */
export function extractOrderSeq(ma: string): number {
  if (!ma || typeof ma !== "string") return 0;
  const match = ma.trim().match(/(\d+)$/);
  if (!match) return 0;
  const n = parseInt(match[1], 10);
  return isNaN(n) ? 0 : n;
}

export const ORDER_SEQ_KEY = "mimin_don_hang_last_seq";

/**
 * Lấy số thứ tự đơn hàng tiếp theo toàn hệ thống (không bao giờ bị reset về 001 mỗi ngày).
 */
export function getNextOrderSeq(dsMaDaCo: string[] = []): number {
  let maxSeq = 0;
  for (const ma of dsMaDaCo) {
    const seq = extractOrderSeq(ma);
    if (seq > maxSeq) {
      maxSeq = seq;
    }
  }

  let storedSeq = 0;
  if (typeof window !== "undefined") {
    try {
      storedSeq = parseInt(localStorage.getItem(ORDER_SEQ_KEY) || "0", 10) || 0;
    } catch {}
  }

  return Math.max(maxSeq, dsMaDaCo.length, storedSeq) + 1;
}

/**
 * Ghi nhận số thứ tự đơn hàng vừa tạo thành công để bảo toàn chuỗi tự tăng liên tục.
 */
export function commitOrderSeq(seq: number): void {
  if (typeof window === "undefined" || !seq || seq <= 0) return;
  try {
    const curr = parseInt(localStorage.getItem(ORDER_SEQ_KEY) || "0", 10) || 0;
    if (seq > curr) {
      localStorage.setItem(ORDER_SEQ_KEY, String(seq));
    }
  } catch {}
}

/**
 * Sinh mã đơn hàng mới - tự tăng liên tục theo thứ tự (VD: "DH-2026-10-15-004").
 *
 * Truyền `dsMaDaCo` (danh sách mã đơn đang có) để đảm bảo:
 * 1. Tự tăng liên tục theo thứ tự đơn hàng toàn hệ thống (không bị kẹt ở 001 mỗi ngày).
 * 2. Tuyệt đối KHÔNG trùng với bất kỳ mã đơn nào đã có trong hệ thống.
 */
export function generateMaDH(dsMaDaCo: string[] = []): string {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");
  const prefix = `DH-${yyyy}-${mm}-${dd}-`;

  let nextSeq = getNextOrderSeq(dsMaDaCo);

  // Đảm bảo mã sinh ra tuyệt đối không trùng lặp
  let candidate = `${prefix}${String(nextSeq).padStart(3, "0")}`;
  while (dsMaDaCo.includes(candidate)) {
    nextSeq++;
    candidate = `${prefix}${String(nextSeq).padStart(3, "0")}`;
  }

  return candidate;
}

/**
 * Tạo Order mới (mặc định bán lẻ, chưa có items).
 * Truyền `dsMaDaCo` để mã đơn chạy tuần tự, không đụng mã đã có.
 */
export function createEmptyOrder(dsMaDaCo: string[] = []): Order {
  const today = new Date().toISOString().slice(0, 10);
  const ngayGiao = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  return {
    id: uuid(),
    maDH: generateMaDH(dsMaDaCo),
    ngayDat: today,
    ngayGiao,
    khachHang: "",
    sdt: "",
    loaiDonHang: "ban-le",
    tepKhachHang: "don-ban-khach",
    thuongHieu: "Polomimin",
    thanhTien: 0,
    trangThai: "Mới",
    items: [],
    payments: [],
    shipping: {
      phuongThuc: "tu-giao",
      phiVanChuyen: 0,
      trangThai: "cho-xu-ly",
    },
    trangThaiThanhToan: "chua-thanh-toan",
    tienCoc: 0,
  };
}

/** Tạo OrderItem rỗng từ variant (auto-fill sku, mau, size) */
export function createOrderItemFromVariant(variant: {
  spId: string;
  spTen: string;
  mauCode?: string;
  mauTen?: string;
  mauImg?: string;
  size?: string;
  sku?: string;
  donGia: number;
  thuongHieuSP?: ThuongHieuOrder;
}): OrderItem {
  return {
    id: uuid(),
    spId: variant.spId,
    spTen: variant.spTen,
    mauCode: variant.mauCode,
    mauTen: variant.mauTen,
    mauImg: variant.mauImg,
    size: variant.size,
    sku: variant.sku,
    soLuong: 1,
    donGia: variant.donGia,
    thanhTien: variant.donGia,
    ...(variant.thuongHieuSP ? { thuongHieuSP: variant.thuongHieuSP } : {}),
  };
}

/** Tạo OrderPayment rỗng */
export function createEmptyPayment(
  phuongThuc: PhuongThucThanhToan = "tien-mat"
): OrderPayment {
  return {
    id: uuid(),
    phuongThuc,
    soTien: 0,
    ngayThanhToan: new Date().toISOString().slice(0, 10),
  };
}

/** Tính tổng tiền đơn hàng từ items[] */
export function calcOrderTotal(items: OrderItem[]): number {
  return items.reduce((sum, item) => sum + (item.thanhTien || 0), 0);
}

/** Tính tổng thanh toán đã nhận */
export function calcPaidTotal(payments: OrderPayment[]): number {
  return payments.reduce((sum, p) => sum + (p.soTien || 0), 0);
}

/** Tính tổng số lượng sản phẩm */
export function calcOrderQty(items: OrderItem[]): number {
  return items.reduce((sum, item) => sum + (item.soLuong || 0), 0);
}

/**
 * Chuẩn hóa chuỗi thương hiệu thành `"Polomimin" | "ManPJ"`.
 */
export function normalizeThuongHieuOrder(raw?: string | null): ThuongHieuOrder | undefined {
  const s = String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "");
  if (!s) return undefined;
  if (s === "manpj" || s === "mpj" || s.includes("manpj")) return "ManPJ";
  if (s === "polomimin" || s === "mimin" || s.includes("polomimin")) return "Polomimin";
  return undefined;
}

/**
 * Xác định thương hiệu cho đơn hàng (`Polomimin` = tự sản xuất từ gốc đến bán,
 * `ManPJ` = vận hành ERP / gia công cho Man PJ).
 * Thứ tự ưu tiên:
 * 1. Giá trị `order.thuongHieu` đã chọn/lưu tường minh (kể cả packed `shipping.xthuonghieu`).
 * 2. Thương hiệu sản phẩm trong Danh mục SP nếu đơn có items khớp.
 * 3. Từ khóa nhận diện Man PJ (`man pj`, `manpj`, `mpj`, `tina`) trong khách hàng / sản phẩm / ghi chú.
 * 4. Mặc định `"Polomimin"`.
 */
export function detectThuongHieuOrder(
  order: Partial<Order>,
  khList?: KhachHangUI[],
  spList?: Array<{ id?: string; maSP?: string; tenSP?: string; thuongHieu?: string }>
): ThuongHieuOrder {
  const explicit =
    normalizeThuongHieuOrder(order.thuongHieu) ||
    normalizeThuongHieuOrder((order.shipping as unknown as { xthuonghieu?: string } | undefined)?.xthuonghieu);
  if (explicit) return explicit;

  const items: OrderItem[] = Array.isArray(order.items) ? order.items : [];
  if (items.length > 0 && spList && spList.length > 0) {
    let manpjCount = 0;
    let poloCount = 0;
    for (const it of items) {
      const sp = spList.find(
        (s) =>
          (it.spId && (s.maSP === it.spId || s.id === it.spId)) ||
          (it.spTen && s.tenSP && s.tenSP.trim().toLowerCase() === it.spTen.trim().toLowerCase())
      );
      const brand = normalizeThuongHieuOrder(sp?.thuongHieu);
      if (brand === "ManPJ") manpjCount += 1;
      else if (brand === "Polomimin") poloCount += 1;
    }
    if (manpjCount > 0 && poloCount === 0) return "ManPJ";
    if (poloCount > 0 && manpjCount === 0) return "Polomimin";
  }

  const itemNames = items.map((i) => `${i.spTen || ""} ${i.sku || ""}`).join(" ");
  const norm = (s: string) => (s || "").trim().toLowerCase().replace(/\s+/g, " ");
  const matchedKh =
    khList && khList.length > 0 && order.khachHang
      ? khList.find((k) => norm(k.ten) === norm(order.khachHang || ""))
      : undefined;

  const combined = `${order.khachHang || ""} ${matchedKh?.loai || ""} ${matchedKh?.ghiChu || ""} ${order.ghiChu || ""} ${order.loHang || ""} ${order.sanPham || ""} ${itemNames}`
    .toLowerCase();

  if (
    combined.includes("man pj") ||
    combined.includes("manpj") ||
    combined.includes("mpj") ||
    combined.includes("tina")
  ) {
    return "ManPJ";
  }

  return "Polomimin";
}

/**
 * Tính tổng giá trị thanh toán của đơn hàng (khớp hoàn toàn với `calcTongTien`).
 */
export function calcOrderRevenueTotal(order: Partial<Order>): number {
  if (!order) return 0;
  const items: OrderItem[] = Array.isArray(order.items) ? order.items : [];
  const subtotal =
    items.length > 0
      ? items.reduce((s: number, i: OrderItem) => s + (Number(i.thanhTien) || 0), 0)
      : Number(order.thanhTien) || 0;

  const vatPercent =
    Number(order.thueVAT) ||
    Number((order.shipping as unknown as { xthuevat?: number } | undefined)?.xthuevat) ||
    0;
  const tienVAT = vatPercent > 0 ? Math.round((subtotal * vatPercent) / 100) : 0;
  const ship = Number(order.shipping?.phiVanChuyen) || 0;
  const giam = getOrderTotalDiscount(order);
  const computed = Math.max(0, subtotal + tienVAT + ship - giam);

  if (order.tongTien && typeof order.tongTien === "number" && order.tongTien > 0) {
    if (Math.abs(order.tongTien - computed) <= 1000) return order.tongTien;
    if (computed === subtotal && order.tongTien > subtotal) return order.tongTien;
  }

  return computed;
}

/** Tổng số tiền khách đã thanh toán (khớp hoàn toàn với `calcDaThanhToan`). */
export function calcOrderPaidAmount(order: Partial<Order>): number {
  if (!order) return 0;
  if (Array.isArray(order.payments) && order.payments.length > 0) {
    return order.payments.reduce((s: number, p: OrderPayment) => s + (Number(p.soTien) || 0), 0);
  }
  return Number(order.tienCoc) || 0;
}

/** Công nợ còn lại của đơn hàng (khớp hoàn toàn với `calcConLai`). */
export function calcOrderRemainingDebt(order: Partial<Order>): number {
  if (!order) return 0;
  return Math.max(0, calcOrderRevenueTotal(order) - calcOrderPaidAmount(order));
}

export interface ProductBrandLookup {
  id?: string;
  maSP?: string;
  tenSP?: string;
  thuongHieu?: string;
  hinhAnh?: string;
  dsMau?: Array<{ ten?: string; maSKU?: string; img?: string }>;
}

/**
 * Xác định thương hiệu cho từng dòng sản phẩm trong đơn (`OrderItem`):
 * 1. `item.thuongHieuSP` chọn trực tiếp trên dòng hàng.
 * 2. `spList` (Danh mục SP theo `spId` hoặc `spTen`).
 * 3. Từ khóa `"man pj"`, `"manpj"`, `"mpj"`, `"tina"` trong tên SP/SKU.
 * 4. Fallback về `fallbackBrand` (hoặc `"Polomimin"`).
 */
export function detectOrderItemBrand(
  item: Partial<OrderItem>,
  spList?: ProductBrandLookup[],
  fallbackBrand: ThuongHieuOrder = "Polomimin"
): ThuongHieuOrder {
  const explicit = normalizeThuongHieuOrder(
    item.thuongHieuSP ?? (item as { thuongHieuSp?: string }).thuongHieuSp
  );
  if (explicit) return explicit;

  if (spList && spList.length > 0) {
    const sp = spList.find(
      (s) =>
        (item.spId && (s.maSP === item.spId || s.id === item.spId)) ||
        (item.spTen && s.tenSP && s.tenSP.trim().toLowerCase() === item.spTen.trim().toLowerCase())
    );
    const catalogBrand = normalizeThuongHieuOrder(sp?.thuongHieu);
    if (catalogBrand) return catalogBrand;
  }

  const text = `${item.spTen || ""} ${item.sku || ""}`.toLowerCase();
  if (text.includes("man pj") || text.includes("manpj") || text.includes("mpj") || text.includes("tina")) {
    return "ManPJ";
  }

  return fallbackBrand;
}

export interface OrderBrandRevenueSplit {
  polomiminRevenue: number;
  manpjRevenue: number;
  totalRevenue: number;
  isMixedBrand: boolean;
  brands: ThuongHieuOrder[];
  polomiminQty: number;
  manpjQty: number;
}

/**
 * Tách chính xác doanh thu đơn hàng sang 2 thương hiệu `Polomimin` vs `ManPJ`
 * ở cấp TỪNG DÒNG SẢN PHẨM (`OrderItem`), bảo toàn tổng cộng 100% đến từng đồng
 * kể cả khi đơn hàng có chứa VAT/phí ship/giảm giá hoặc chứa hàng của cả 2 thương hiệu.
 */
export function splitOrderRevenueByBrand(
  order: Partial<Order>,
  khList?: KhachHangUI[],
  spList?: ProductBrandLookup[]
): OrderBrandRevenueSplit {
  const totalRevenue = calcOrderRevenueTotal(order);
  const orderBrand = detectThuongHieuOrder(order, khList, spList);
  const items: OrderItem[] = Array.isArray(order.items) ? order.items : [];

  if (items.length === 0) {
    const qty = Number(order.soLuong) || 0;
    return orderBrand === "ManPJ"
      ? {
          polomiminRevenue: 0,
          manpjRevenue: totalRevenue,
          totalRevenue,
          isMixedBrand: false,
          brands: ["ManPJ"],
          polomiminQty: 0,
          manpjQty: qty,
        }
      : {
          polomiminRevenue: totalRevenue,
          manpjRevenue: 0,
          totalRevenue,
          isMixedBrand: false,
          brands: ["Polomimin"],
          polomiminQty: qty,
          manpjQty: 0,
        };
  }

  let poloSub = 0;
  let manpjSub = 0;
  let poloQty = 0;
  let manpjQty = 0;
  let hasPoloItem = false;
  let hasManpjItem = false;

  for (const it of items) {
    const itemBrand = detectOrderItemBrand(it, spList, orderBrand);
    const qty = Number(it.soLuong) || 0;
    const lineVal = Math.max(0, Number(it.thanhTien) || qty * (Number(it.donGia) || 0));
    if (itemBrand === "ManPJ") {
      manpjSub += lineVal;
      manpjQty += qty;
      hasManpjItem = true;
    } else {
      poloSub += lineVal;
      poloQty += qty;
      hasPoloItem = true;
    }
  }

  const combinedSub = poloSub + manpjSub;
  if (!hasManpjItem) {
    return {
      polomiminRevenue: totalRevenue,
      manpjRevenue: 0,
      totalRevenue,
      isMixedBrand: false,
      brands: ["Polomimin"],
      polomiminQty: poloQty,
      manpjQty: 0,
    };
  }
  if (!hasPoloItem) {
    return {
      polomiminRevenue: 0,
      manpjRevenue: totalRevenue,
      totalRevenue,
      isMixedBrand: false,
      brands: ["ManPJ"],
      polomiminQty: 0,
      manpjQty: manpjQty,
    };
  }

  const polomiminRevenue =
    combinedSub > 0 ? Math.round((totalRevenue * poloSub) / combinedSub) : Math.round(totalRevenue / 2);
  const manpjRevenue = Math.max(0, totalRevenue - polomiminRevenue);

  return {
    polomiminRevenue,
    manpjRevenue,
    totalRevenue,
    isMixedBrand: true,
    brands: ["Polomimin", "ManPJ"],
    polomiminQty: poloQty,
    manpjQty: manpjQty,
  };
}

/**
 * Thống kê tiền thực nhận trên đơn phân tách theo `viNhanTien` (`Polomimin` vs `ManPJ`).
 */
export function resolveOrderCashCustody(
  order: Partial<Order>,
  khList?: KhachHangUI[],
  spList?: ProductBrandLookup[]
): { paidInPolomiminWallet: number; paidInManpjWallet: number } {
  const defaultWallet = detectThuongHieuOrder(order, khList, spList);
  const payments: OrderPayment[] = Array.isArray(order.payments) ? order.payments : [];

  if (payments.length === 0) {
    const fallbackPaid = Number(order.tienCoc) || 0;
    return defaultWallet === "ManPJ"
      ? { paidInPolomiminWallet: 0, paidInManpjWallet: fallbackPaid }
      : { paidInPolomiminWallet: fallbackPaid, paidInManpjWallet: 0 };
  }

  let paidInPolomiminWallet = 0;
  let paidInManpjWallet = 0;
  for (const p of payments) {
    const amt = Number(p.soTien) || 0;
    if (amt <= 0) continue;
    const wallet = normalizeThuongHieuOrder(p.viNhanTien) || defaultWallet;
    if (wallet === "ManPJ") paidInManpjWallet += amt;
    else paidInPolomiminWallet += amt;
  }

  return { paidInPolomiminWallet, paidInManpjWallet };
}

/** Còn lại phải thanh toán */
export function calcOrderRemain(order: Order): number {
  const tongTien = (order.items && order.items.length > 0)
    ? calcOrderTotal(order.items)
    : (order.thanhTien || 0);
  const vatPercent = Number(order.thueVAT) || Number((order.shipping as any)?.xthuevat) || 0;
  const tienVAT = vatPercent > 0 ? Math.round((tongTien * vatPercent) / 100) : 0;
  const phiVC = Number(order.shipping?.phiVanChuyen) || 0;
  const giam = getOrderTotalDiscount(order);
  const total = Math.max(0, tongTien + tienVAT + phiVC - giam);
  const paid = calcPaidTotal(order.payments || []);
  return Math.max(0, total - paid);
}

/** Xác định trạng thái thanh toán dựa trên tổng tiền và đã trả */
export function determinePaymentStatus(order: Order): TrangThaiThanhToan {
  const tongTien = (order.items && order.items.length > 0)
    ? calcOrderTotal(order.items)
    : (order.thanhTien || 0);
  const vatPercent = Number(order.thueVAT) || Number((order.shipping as any)?.xthuevat) || 0;
  const tienVAT = vatPercent > 0 ? Math.round((tongTien * vatPercent) / 100) : 0;
  const phiVC = Number(order.shipping?.phiVanChuyen) || 0;
  const giam = getOrderTotalDiscount(order);
  const total = Math.max(0, tongTien + tienVAT + phiVC - giam);
  const paid = calcPaidTotal(order.payments || []);
  if (paid <= 0) return "chua-thanh-toan";
  if (paid >= total && total > 0) return "thanh-toan-du";
  return "thanh-toan-mot-phan";
}

/** Cập nhật thanhTien cho 1 item (khi thay đổi soLuong hoặc donGia) */
export function recalcItem(item: OrderItem): OrderItem {
  return { ...item, thanhTien: (item.soLuong || 0) * (item.donGia || 0) };
}

/**
 * Tự động phân loại đơn hàng vào đúng 3 tệp khách hàng:
 * 1. "don-hang-dat" (Đơn hàng đặt): Khách đặt may, hàng đặt theo hợp đồng, công ty
 * 2. "don-ban-khach" (Đơn bán khách): Bán sỉ, bán lẻ, bán lô, sàn TMĐT (Shopee, TikTok)
 * 3. "don-san-xuat" (Đơn sản xuất cho khách): Xưởng may, khách hàng xưởng, gia công sản xuất
 */
export function detectTepKhachHang(
  order: Partial<Order>,
  khList?: KhachHangUI[]
): TepKhachHang {
  // 1. Ưu tiên giá trị đã chọn hoặc lưu tường minh
  if (order.tepKhachHang) return order.tepKhachHang;

  // 2. Tra cứu theo thông tin khách hàng trong danh mục KH
  if (khList && khList.length > 0 && (order.khachHang || order.sdt)) {
    const chuanHoa = (s: string) => (s || "").trim().toLowerCase().replace(/\s+/g, " ");
    const digits = (s: string) => (s || "").replace(/\D/g, "");
    const orderKH = chuanHoa(order.khachHang || "");
    const orderSDT = digits(order.sdt || "");

    const kh = khList.find((k) => {
      const matchTen = orderKH && chuanHoa(k.ten) === orderKH;
      const matchSDT = orderSDT && orderSDT.length >= 8 && digits(k.sdt) === orderSDT;
      return matchTen || matchSDT;
    });

    if (kh) {
      const loaiKH = (kh.loai || "").toLowerCase();
      // Khách hàng xưởng -> Đơn sản xuất cho khách
      if (loaiKH.includes("xưởng")) {
        return "don-san-xuat";
      }
      // Công ty -> Đơn hàng đặt
      if (loaiKH.includes("công ty")) {
        return "don-hang-dat";
      }
      // Shop / Đại lý / Cá nhân
      if (order.loaiDonHang === "dat-may") {
        return "don-hang-dat";
      }
      return "don-ban-khach";
    }
  }

  // 3. Phân loại theo loại đơn hàng (loaiDonHang)
  if (order.loaiDonHang === "dat-may") {
    const text = `${order.khachHang || ""} ${order.ghiChu || ""}`.toLowerCase();
    if (text.includes("xưởng") || text.includes("gia công") || text.includes("sản xuất")) {
      return "don-san-xuat";
    }
    return "don-hang-dat";
  }

  if (
    order.loaiDonHang === "ban-le" ||
    order.loaiDonHang === "ban-si" ||
    order.loaiDonHang === "ban-lo" ||
    order.loaiDonHang === "tiktok" ||
    order.loaiDonHang === "shopee" ||
    order.loaiDonHang === "ban-san"
  ) {
    return "don-ban-khach";
  }

  // 4. Heuristics từ tên khách hàng hoặc ghi chú
  const combinedText = `${order.khachHang || ""} ${order.ghiChu || ""}`.toLowerCase();
  if (
    combinedText.includes("xưởng") ||
    combinedText.includes("gia công") ||
    combinedText.includes("sx cho khách") ||
    combinedText.includes("sản xuất cho khách")
  ) {
    return "don-san-xuat";
  }
  if (
    combinedText.includes("công ty") ||
    combinedText.includes("đặt may") ||
    combinedText.includes("đồng phục") ||
    combinedText.includes("hợp đồng") ||
    combinedText.includes("hàng đặt")
  ) {
    return "don-hang-dat";
  }

  // Mặc định là Đơn bán khách
  return "don-ban-khach";
}

