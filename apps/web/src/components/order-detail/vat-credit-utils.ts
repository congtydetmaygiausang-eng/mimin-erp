import type { Order, OrderItem } from "./types";

export interface VatCreditSourceOrder {
  id: string;
  maDH: string;
  ngayDat: string;
  subtotal: number;
  thueVAT: number;
  vatKhachChiu: number;
  vatCongTyChiu: number;
  amount: number;
}

export interface VatCreditAppliedOrder {
  id: string;
  maDH: string;
  ngayDat: string;
  amount: number;
  soLuongAo?: number;
}

export interface CustomerVatCreditSummary {
  totalEarned: number;
  totalUsed: number;
  availableBalance: number;
  sourceOrders: VatCreditSourceOrder[];
  appliedOrders: VatCreditAppliedOrder[];
}

export interface VatCreditShirtEquivalent {
  exactShirts: number;
  roundedDownShirts: number;
  roundedShirtAmount: number;
  remainderAfterWholeShirts: number;
}

function formatVndPlain(amount: number): string {
  return `${Math.round(amount).toLocaleString("vi-VN")}đ`;
}

export function normalizeCustomerName(name?: string): string {
  return (name || "").trim().toLowerCase().replace(/\s+/g, " ");
}

export function normalizeCustomerPhone(phone?: string): string {
  return (phone || "").replace(/\D/g, "");
}

export function isSameOrderCustomer(
  a: { khachHang?: string; sdt?: string },
  b: { khachHang?: string; sdt?: string }
): boolean {
  const phoneA = normalizeCustomerPhone(a.sdt);
  const phoneB = normalizeCustomerPhone(b.sdt);
  if (phoneA.length >= 8 && phoneB.length >= 8 && phoneA === phoneB) {
    return true;
  }
  const nameA = normalizeCustomerName(a.khachHang);
  const nameB = normalizeCustomerName(b.khachHang);
  return Boolean(nameA && nameB && nameA === nameB);
}

/** Tiền hàng (chưa VAT, chưa ship, chưa giảm giá) của 1 đơn hàng */
export function calcOrderSubtotalAmount(order: Partial<Order>): number {
  if (!order) return 0;
  const items: OrderItem[] = Array.isArray(order.items) ? order.items : [];
  if (items.length > 0) {
    return items.reduce((sum, it) => sum + (Number(it.thanhTien) || 0), 0);
  }
  return Number(order.thanhTien) || 0;
}

/**
 * Số tiền VAT công ty chịu/ghi nhận trên đơn để cấn trừ cho đơn hàng sau.
 * Luôn tính theo `subtotal * vatCongTyChiu / 100` (nếu có) để đồng bộ khi sửa SL/đơn giá.
 */
export function calcOrderCompanyVatSupportAmount(order: Partial<Order>): number {
  if (!order) return 0;
  const pct = Math.max(0, Number(order.vatCongTyChiu) || 0);
  if (pct <= 0) return 0;
  const subtotal = calcOrderSubtotalAmount(order);
  if (subtotal > 0) {
    return Math.round((subtotal * pct) / 100);
  }
  return Math.max(0, Math.round(Number(order.tienVatCongTyChiu) || 0));
}

/** Số tiền quỹ VAT (2%) từ đơn trước được cấn trừ vào tổng thanh toán của đơn này */
export function getOrderVatCreditDiscount(order: Partial<Order>): number {
  if (!order) return 0;
  return Math.max(0, Math.round(Number(order.vatCreditGiamTru) || 0));
}

/** Tổng tất cả khoản giảm trừ của đơn (giảm giá tay + cấn trừ quỹ VAT từ đơn trước) */
export function getOrderTotalDiscount(order: Partial<Order>): number {
  if (!order) return 0;
  const manualDiscount = Math.max(0, Number(order.giamGia) || 0);
  return manualDiscount + getOrderVatCreditDiscount(order);
}

/**
 * Tổng hợp Quỹ VAT công ty chịu còn khả dụng cho 1 khách hàng dựa trên lịch sử đơn hàng.
 * Bỏ qua các đơn "Đã huỷ" và tùy chọn loại trừ `excludeOrderId` (dùng khi đang sửa đơn đó).
 */
export function getCustomerVatCreditSummary(
  orders: Order[],
  target: { khachHang?: string; sdt?: string },
  excludeOrderId?: string
): CustomerVatCreditSummary {
  const name = normalizeCustomerName(target.khachHang);
  const phone = normalizeCustomerPhone(target.sdt);
  if (!name && phone.length < 8) {
    return {
      totalEarned: 0,
      totalUsed: 0,
      availableBalance: 0,
      sourceOrders: [],
      appliedOrders: [],
    };
  }

  let totalEarned = 0;
  let totalUsed = 0;
  const sourceOrders: VatCreditSourceOrder[] = [];
  const appliedOrders: VatCreditAppliedOrder[] = [];

  for (const order of orders) {
    if (!order || order.trangThai === "Hủy") continue;
    if (excludeOrderId && order.id === excludeOrderId) continue;
    if (!isSameOrderCustomer(order, target)) continue;

    const earned = calcOrderCompanyVatSupportAmount(order);
    if (earned > 0) {
      totalEarned += earned;
      const thueVAT = Number(order.thueVAT) || 0;
      const vatCongTyChiu = Number(order.vatCongTyChiu) || 0;
      const vatKhachChiu =
        order.vatKhachChiu !== undefined
          ? Number(order.vatKhachChiu) || 0
          : Math.max(0, thueVAT - vatCongTyChiu);
      sourceOrders.push({
        id: order.id,
        maDH: order.maDH,
        ngayDat: order.ngayDat || "",
        subtotal: calcOrderSubtotalAmount(order),
        thueVAT,
        vatKhachChiu,
        vatCongTyChiu,
        amount: earned,
      });
    }

    const used = getOrderVatCreditDiscount(order);
    if (used > 0) {
      totalUsed += used;
      appliedOrders.push({
        id: order.id,
        maDH: order.maDH,
        ngayDat: order.ngayDat || "",
        amount: used,
        soLuongAo: order.vatCreditQuyDoi?.soLuongAo,
      });
    }
  }

  return {
    totalEarned,
    totalUsed,
    availableBalance: Math.max(0, totalEarned - totalUsed),
    sourceOrders,
    appliedOrders,
  };
}

/**
 * Quy đổi số tiền quỹ VAT sang số lượng áo tương đương dựa theo đơn giá tham khảo.
 * Chỉ dùng để đối chiếu/ghi chú & tùy chọn cấn trừ tiền, KHÔNG sửa trực tiếp `items[].soLuong`.
 */
export function calcVatCreditShirtEquivalent(
  amountVnd: number,
  unitPrice: number
): VatCreditShirtEquivalent {
  const cleanAmount = Math.max(0, Math.round(Number(amountVnd) || 0));
  const cleanPrice = Math.max(0, Number(unitPrice) || 0);
  if (cleanAmount <= 0 || cleanPrice <= 0) {
    return {
      exactShirts: 0,
      roundedDownShirts: 0,
      roundedShirtAmount: 0,
      remainderAfterWholeShirts: cleanAmount,
    };
  }
  const exactShirts = Math.round((cleanAmount / cleanPrice) * 10) / 10;
  const roundedDownShirts = Math.floor(cleanAmount / cleanPrice);
  const roundedShirtAmount = Math.round(roundedDownShirts * cleanPrice);
  const remainderAfterWholeShirts = Math.max(0, cleanAmount - roundedShirtAmount);
  return {
    exactShirts,
    roundedDownShirts,
    roundedShirtAmount,
    remainderAfterWholeShirts,
  };
}

/** Lấy đơn giá bình quân gia quyền trên đơn (để gợi ý đơn giá quy đổi áo mặc định) */
export function resolveOrderAverageUnitPrice(order: Partial<Order>): number {
  const items: OrderItem[] = Array.isArray(order.items) ? order.items : [];
  let totalQty = 0;
  let totalVal = 0;
  for (const it of items) {
    const qty = Math.max(0, Number(it.soLuong) || 0);
    const val = Math.max(0, Number(it.thanhTien) || qty * (Number(it.donGia) || 0));
    if (qty > 0 && val > 0) {
      totalQty += qty;
      totalVal += val;
    }
  }
  if (totalQty > 0 && totalVal > 0) {
    return Math.round(totalVal / totalQty);
  }
  return 0;
}

const AUTO_VAT_LINE_PREFIXES = ["[VAT]", "[VAT-TRỪ]"];

/**
 * Cập nhật dòng ghi chú tự động về chia VAT (6%/2%) hoặc cấn trừ VAT đơn trước
 * vào `ghiChu` mà không làm trùng lặp hoặc mất ghi chú tay của người dùng.
 */
export function upsertOrderVatAutoNote(
  currentNote: string | undefined,
  order: Partial<Order>
): string {
  const manualLines = (currentNote || "")
    .split(/\r?\n/)
    .map((line) => line.trimEnd())
    .filter(
      (line) =>
        line.trim().length > 0 &&
        !AUTO_VAT_LINE_PREFIXES.some((prefix) => line.trim().startsWith(prefix))
    );

  const autoLines: string[] = [];
  const thueVAT = Math.max(0, Number(order.thueVAT) || 0);
  const vatCongTyChiu = Math.max(0, Number(order.vatCongTyChiu) || 0);
  const vatKhachChiu =
    order.vatKhachChiu !== undefined
      ? Math.max(0, Number(order.vatKhachChiu) || 0)
      : Math.max(0, thueVAT - vatCongTyChiu);
  const tienVatCty = calcOrderCompanyVatSupportAmount(order);

  if (vatCongTyChiu > 0 && tienVatCty > 0) {
    autoLines.push(
      `[VAT] Khách chịu đủ ${thueVAT}% (Khách ${vatKhachChiu}% · Cty chịu ${vatCongTyChiu}% = ${formatVndPlain(tienVatCty)} trừ đơn sau)`
    );
  }

  const creditUsed = getOrderVatCreditDiscount(order);
  if (creditUsed > 0) {
    const quyDoi = order.vatCreditQuyDoi;
    const sources =
      quyDoi?.nguonMaDH && quyDoi.nguonMaDH.length > 0
        ? ` (${quyDoi.nguonMaDH.join(", ")})`
        : "";
    const shirtHint =
      quyDoi && quyDoi.soLuongAo > 0
        ? ` [quy đổi ~${quyDoi.soLuongAo} áo × ${formatVndPlain(quyDoi.donGiaQuyDoi)}]`
        : "";
    autoLines.push(
      `[VAT-TRỪ] Đã trừ 2% VAT đơn trước${sources}: -${formatVndPlain(creditUsed)}${shirtHint}`
    );
  }

  return [...manualLines, ...autoLines].join("\n").trim();
}
