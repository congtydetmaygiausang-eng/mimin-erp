import type {
  LoaiDonHang,
  Order,
  OrderItem,
  OrderStatus,
  TepKhachHang,
  ThuongHieuOrder,
  TrangThaiThanhToan,
} from "../../../components/order-detail/types";
import {
  calcOrderPaidAmount,
  calcOrderRemainingDebt,
  calcOrderRevenueTotal,
  detectOrderItemBrand,
  detectTepKhachHang,
  detectThuongHieuOrder,
  extractOrderSeq,
  normalizeThuongHieuOrder,
  resolveOrderCashCustody,
  splitOrderRevenueByBrand,
  type OrderBrandRevenueSplit,
  type ProductBrandLookup,
} from "../../../components/order-detail/helpers";
import type { KhachHangUI } from "../../../lib/data/khach-hang-store";
import { getOrderVatCreditDiscount } from "../../../components/order-detail/vat-credit-utils";
import {
  parseOrderDateParts,
  type BrandFilterMode,
  type TimeGranularity,
} from "./don-hang-analytics";

export type OrderGroupMode = "auto" | "day" | "month" | "flat";
export type PaymentFilterMode = "all" | TrangThaiThanhToan | "con-no";
export type OrderSortBy = "created_desc" | "date_desc" | "date_asc" | "deadline_asc" | "amount_desc" | "debt_desc";

export interface OrderScopedAmounts {
  revenue: number;
  paid: number;
  debt: number;
  qty: number;
  fullOrderRevenue: number;
  fullOrderPaid: number;
  fullOrderDebt: number;
  fullOrderQty: number;
  split: OrderBrandRevenueSplit;
}

export interface OrderFinancialBreakdown {
  scoped: OrderScopedAmounts;
  isPartialBrandScope: boolean;
  subtotal: number;
  vatPercent: number;
  vatAmount: number;
  shipFee: number;
  discount: number;
  vatCreditGiamTru: number;
  poloPaid: number;
  manpjPaid: number;
  poloDebt: number;
  manpjDebt: number;
  paidInPolomiminWallet: number;
  paidInManpjWallet: number;
  paymentCount: number;
  crossSelling: {
    direction: "polo-sold-manpj" | "manpj-sold-polo" | null;
    salesTeam: ThuongHieuOrder;
    crossRevenue: number;
    commissionRate: number;
    commissionAmount: number;
  };
}

export interface OrderDateGroup {
  key: string; // "YYYY-MM-DD" | "YYYY-MM" | "unknown" | "all"
  mode: "day" | "month" | "flat";
  label: string;
  subLabel?: string;
  isToday?: boolean;
  orders: Order[];
  orderCount: number;
  validOrderCount: number;
  cancelledCount: number;
  totalQty: number;
  totalRevenue: number;
  totalPaid: number;
  totalDebt: number;
}

export interface OrderListFilterParams {
  orders: Order[];
  khList?: KhachHangUI[];
  spList?: ProductBrandLookup[];
  brandFilter: BrandFilterMode;
  listAllPeriods: boolean;
  granularity: TimeGranularity;
  year: number;
  month: number;
  specificDate?: string | null;
  tepFilter: "all" | TepKhachHang;
  statusFilter: "all" | OrderStatus;
  paymentFilter: PaymentFilterMode;
  loaiFilter: "all" | LoaiDonHang;
  salesFilter: "all" | string;
  search: string;
  sortBy: OrderSortBy;
}

const WEEKDAY_VN = [
  "Chủ Nhật",
  "Thứ 2",
  "Thứ 3",
  "Thứ 4",
  "Thứ 5",
  "Thứ 6",
  "Thứ 7",
] as const;

export function formatIsoDateVN(raw?: string | null): string {
  const parsed = parseOrderDateParts(raw);
  if (!parsed) return raw || "—";
  return `${String(parsed.day).padStart(2, "0")}/${String(parsed.month).padStart(2, "0")}/${parsed.year}`;
}

/**
 * Checks whether an order belongs to the currently selected period (Day / Month / Year),
 * matching `don-hang-analytics.ts` deterministically.
 */
export function matchesOrderListPeriod(
  order: Partial<Order>,
  params: {
    listAllPeriods: boolean;
    granularity: TimeGranularity;
    year: number;
    month: number;
    specificDate?: string | null;
  }
): boolean {
  if (params.listAllPeriods) return true;
  const parsed = parseOrderDateParts(order.ngayDat);
  if (!parsed) return false;

  if (params.specificDate) {
    return parsed.isoDate === params.specificDate;
  }
  if (params.granularity === "day") {
    return parsed.year === params.year && parsed.month === params.month;
  }
  return parsed.year === params.year;
}

/**
 * Filters orders matching the active Brand (`Polomimin` | `ManPJ` | `all`) and Period.
 * Includes mixed-brand orders whenever at least one item matches the selected brand.
 */
export function filterOrdersByBrandAndPeriod(params: {
  orders: Order[];
  khList?: KhachHangUI[];
  spList?: ProductBrandLookup[];
  brandFilter: BrandFilterMode;
  listAllPeriods: boolean;
  granularity: TimeGranularity;
  year: number;
  month: number;
  specificDate?: string | null;
}): Order[] {
  const { orders, khList, spList, brandFilter } = params;
  return orders.filter((order) => {
    if (!matchesOrderListPeriod(order, params)) return false;
    if (brandFilter === "all") return true;
    const split = splitOrderRevenueByBrand(order, khList, spList);
    if (split.isMixedBrand) return true;
    return detectThuongHieuOrder(order, khList, spList) === brandFilter;
  });
}

/** Computes live payment status from revenue & paid total so stale flags never mislead filters. */
export function resolveOrderPaymentState(order: Partial<Order>): TrangThaiThanhToan {
  const rev = calcOrderRevenueTotal(order);
  const paid = calcOrderPaidAmount(order);
  if (paid <= 0) return "chua-thanh-toan";
  if (rev > 0 && paid >= rev) return "thanh-toan-du";
  if (rev === 0 && paid > 0) return "thanh-toan-du";
  return "thanh-toan-mot-phan";
}

/**
 * Computes exact revenue/paid/debt/qty for an order under the selected `brandFilter`.
 * For mixed-brand orders when filtering a single brand, returns that brand's exact portion
 * so list totals match the Dashboard analytics 100%.
 */
export function getOrderBrandScopedAmounts(
  order: Partial<Order>,
  brandFilter: BrandFilterMode,
  khList?: KhachHangUI[],
  spList?: ProductBrandLookup[]
): OrderScopedAmounts {
  const fullOrderRevenue = calcOrderRevenueTotal(order);
  const fullOrderPaid = calcOrderPaidAmount(order);
  const fullOrderDebt = calcOrderRemainingDebt(order);
  const items: OrderItem[] = Array.isArray(order.items) ? order.items : [];
  const fullOrderQty =
    items.length > 0
      ? items.reduce((s, i) => s + (Number(i.soLuong) || 0), 0)
      : Number(order.soLuong) || 0;

  const split = splitOrderRevenueByBrand(order, khList, spList);

  if (brandFilter === "all" || !split.isMixedBrand) {
    return {
      revenue: fullOrderRevenue,
      paid: fullOrderPaid,
      debt: fullOrderDebt,
      qty: fullOrderQty,
      fullOrderRevenue,
      fullOrderPaid,
      fullOrderDebt,
      fullOrderQty,
      split,
    };
  }

  const poloRatio = fullOrderRevenue > 0 ? split.polomiminRevenue / fullOrderRevenue : 0.5;
  const poloPaid = Math.round(fullOrderPaid * poloRatio);
  const manpjPaid = Math.max(0, fullOrderPaid - poloPaid);

  if (brandFilter === "Polomimin") {
    return {
      revenue: split.polomiminRevenue,
      paid: poloPaid,
      debt: Math.max(0, split.polomiminRevenue - poloPaid),
      qty: split.polomiminQty,
      fullOrderRevenue,
      fullOrderPaid,
      fullOrderDebt,
      fullOrderQty,
      split,
    };
  }

  return {
    revenue: split.manpjRevenue,
    paid: manpjPaid,
    debt: Math.max(0, split.manpjRevenue - manpjPaid),
    qty: split.manpjQty,
    fullOrderRevenue,
    fullOrderPaid,
    fullOrderDebt,
    fullOrderQty,
    split,
  };
}

/**
 * Computes detailed per-order financial breakdown (subtotal, VAT, ship, discount,
 * 2-brand split, wallet custody, and cross-selling commission) for the order card.
 */
export function getOrderFinancialBreakdown(
  order: Partial<Order>,
  brandFilter: BrandFilterMode,
  khList?: KhachHangUI[],
  spList?: ProductBrandLookup[]
): OrderFinancialBreakdown {
  const scoped = getOrderBrandScopedAmounts(order, brandFilter, khList, spList);
  const { split, fullOrderRevenue, fullOrderPaid } = scoped;
  const isPartialBrandScope = brandFilter !== "all" && split.isMixedBrand;

  const items: OrderItem[] = Array.isArray(order.items) ? order.items : [];
  const subtotal =
    items.length > 0
      ? items.reduce((s, it) => s + (Number(it.thanhTien) || 0), 0)
      : Number(order.thanhTien) || 0;
  const vatPercent =
    Number(order.thueVAT) ||
    Number((order.shipping as unknown as { xthuevat?: number } | undefined)?.xthuevat) ||
    0;
  const vatAmount = vatPercent > 0 ? Math.round((subtotal * vatPercent) / 100) : 0;
  const shipFee = Number(order.shipping?.phiVanChuyen) || 0;
  const discount = Number(order.giamGia) || 0;
  const vatCreditGiamTru = getOrderVatCreditDiscount(order);

  let poloPaid = 0;
  let manpjPaid = 0;
  if (split.isMixedBrand) {
    const poloRatio = fullOrderRevenue > 0 ? split.polomiminRevenue / fullOrderRevenue : 0.5;
    poloPaid = Math.round(fullOrderPaid * poloRatio);
    manpjPaid = Math.max(0, fullOrderPaid - poloPaid);
  } else if (split.manpjRevenue > 0) {
    manpjPaid = fullOrderPaid;
  } else {
    poloPaid = fullOrderPaid;
  }

  const custody = resolveOrderCashCustody(order, khList, spList);
  const paymentCount = Array.isArray(order.payments) ? order.payments.length : 0;

  const orderBrand = detectThuongHieuOrder(order, khList, spList);
  const salesTeam: ThuongHieuOrder =
    normalizeThuongHieuOrder(order.thuongHieuNhanSu) || orderBrand;
  const commissionRate = Math.max(0, Number(order.tyLeHoaHongBanCheo) || 0);

  let direction: "polo-sold-manpj" | "manpj-sold-polo" | null = null;
  let crossRevenue = 0;
  if (salesTeam === "Polomimin" && split.manpjRevenue > 0) {
    direction = "polo-sold-manpj";
    crossRevenue = split.manpjRevenue;
  } else if (salesTeam === "ManPJ" && split.polomiminRevenue > 0) {
    direction = "manpj-sold-polo";
    crossRevenue = split.polomiminRevenue;
  }

  return {
    scoped,
    isPartialBrandScope,
    subtotal,
    vatPercent,
    vatAmount,
    shipFee,
    discount,
    vatCreditGiamTru,
    poloPaid,
    manpjPaid,
    poloDebt: Math.max(0, split.polomiminRevenue - poloPaid),
    manpjDebt: Math.max(0, split.manpjRevenue - manpjPaid),
    paidInPolomiminWallet: custody.paidInPolomiminWallet,
    paidInManpjWallet: custody.paidInManpjWallet,
    paymentCount,
    crossSelling: {
      direction,
      salesTeam,
      crossRevenue,
      commissionRate,
      commissionAmount: Math.round((crossRevenue * commissionRate) / 100),
    },
  };
}

function extractMaDhDateIso(maDH?: string | null): string {
  const match = (maDH || "").trim().match(/^DH-(\d{4})-(\d{2})-(\d{2})(?:-|$)/i);
  if (!match) return "";
  return `${match[1]}-${match[2]}-${match[3]}`;
}

function getOrderCreatedTimestamp(order: Order): number {
  if (order.createdAt) {
    const parsed = Date.parse(order.createdAt);
    if (Number.isFinite(parsed)) return parsed;
  }
  const maDhIso = extractMaDhDateIso(order.maDH);
  if (maDhIso) {
    const parsed = Date.parse(`${maDhIso}T00:00:00.000Z`);
    if (Number.isFinite(parsed)) return parsed;
  }
  const ngayDatIso = parseOrderDateParts(order.ngayDat)?.isoDate;
  if (ngayDatIso) {
    const parsed = Date.parse(`${ngayDatIso}T00:00:00.000Z`);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
}

function compareOrderCreatedDesc(a: Order, b: Order): number {
  const tsDiff = getOrderCreatedTimestamp(b) - getOrderCreatedTimestamp(a);
  if (tsDiff !== 0) return tsDiff;

  const maDhDateA = extractMaDhDateIso(a.maDH);
  const maDhDateB = extractMaDhDateIso(b.maDH);
  if (maDhDateA !== maDhDateB) return maDhDateB.localeCompare(maDhDateA);

  const seqDiff = extractOrderSeq(b.maDH) - extractOrderSeq(a.maDH);
  if (seqDiff !== 0) return seqDiff;
  return (b.maDH || "").localeCompare(a.maDH || "");
}

function getOrderSearchText(order: Order): string {
  const itemText = (order.items || [])
    .map((it) => `${it.spTen || ""} ${it.spId || ""} ${it.sku || ""} ${it.mauTen || ""}`)
    .join(" ");
  return [
    order.maDH,
    order.khachHang,
    order.sdt,
    order.diaChi,
    order.sanPham,
    order.nguoiBan,
    order.ghiChu,
    order.shipping?.maVanDon,
    itemText,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

export function filterAndSortOrders(params: OrderListFilterParams): Order[] {
  const {
    khList,
    spList,
    brandFilter,
    tepFilter,
    statusFilter,
    paymentFilter,
    loaiFilter,
    salesFilter,
    search,
    sortBy,
  } = params;

  const base = filterOrdersByBrandAndPeriod(params);
  const q = search.trim().toLowerCase();

  const filtered = base.filter((order) => {
    if (tepFilter !== "all" && detectTepKhachHang(order, khList) !== tepFilter) return false;
    if (statusFilter !== "all" && order.trangThai !== statusFilter) return false;
    if (loaiFilter !== "all") {
      const orderLoai = order.loaiDonHang || order.loaiDon || "ban-le";
      if (orderLoai !== loaiFilter) return false;
    }
    if (salesFilter !== "all") {
      const rep = (order.nguoiBan || "").trim();
      if (rep !== salesFilter) return false;
    }
    if (paymentFilter !== "all") {
      const payState = resolveOrderPaymentState(order);
      if (paymentFilter === "con-no") {
        if (calcOrderRemainingDebt(order) <= 0 || order.trangThai === "Hủy") return false;
      } else if (payState !== paymentFilter) {
        return false;
      }
    }
    if (q && !getOrderSearchText(order).includes(q)) return false;
    return true;
  });

  const sorted = [...filtered].sort((a, b) => {
    const da = parseOrderDateParts(a.ngayDat)?.isoDate || "";
    const db = parseOrderDateParts(b.ngayDat)?.isoDate || "";

    if (sortBy === "date_asc") {
      if (da !== db) {
        if (!da) return 1;
        if (!db) return -1;
        return da.localeCompare(db);
      }
      return extractOrderSeq(a.maDH) - extractOrderSeq(b.maDH);
    }

    if (sortBy === "deadline_asc") {
      const ga = parseOrderDateParts(a.ngayGiao)?.isoDate || "9999-12-31";
      const gb = parseOrderDateParts(b.ngayGiao)?.isoDate || "9999-12-31";
      if (ga !== gb) return ga.localeCompare(gb);
      return db.localeCompare(da);
    }

    if (sortBy === "amount_desc") {
      const ra = getOrderBrandScopedAmounts(a, brandFilter, khList, spList).revenue;
      const rb = getOrderBrandScopedAmounts(b, brandFilter, khList, spList).revenue;
      if (rb !== ra) return rb - ra;
      return db.localeCompare(da);
    }

    if (sortBy === "debt_desc") {
      const debta = a.trangThai === "Hủy" ? 0 : getOrderBrandScopedAmounts(a, brandFilter, khList, spList).debt;
      const debtb = b.trangThai === "Hủy" ? 0 : getOrderBrandScopedAmounts(b, brandFilter, khList, spList).debt;
      if (debtb !== debta) return debtb - debta;
      return db.localeCompare(da);
    }

    if (sortBy === "created_desc") {
      return compareOrderCreatedDesc(a, b);
    }

    // "date_desc"
    if (da !== db) {
      if (!da) return 1;
      if (!db) return -1;
      return db.localeCompare(da);
    }
    const seqDiff = extractOrderSeq(b.maDH) - extractOrderSeq(a.maDH);
    if (seqDiff !== 0) return seqDiff;
    return (b.maDH || "").localeCompare(a.maDH || "");
  });

  return sorted;
}

export function resolveEffectiveGroupMode(
  groupMode: OrderGroupMode,
  granularity: TimeGranularity,
  listAllPeriods: boolean,
  sortBy?: OrderSortBy
): "day" | "month" | "flat" {
  if (groupMode !== "auto") return groupMode;
  if (sortBy === "created_desc") return "flat";
  return !listAllPeriods && granularity === "day" ? "day" : "month";
}

function buildGroupMeta(
  order: Order,
  resolvedMode: "day" | "month" | "flat",
  todayIso: string
): { key: string; label: string; subLabel?: string; isToday?: boolean } {
  if (resolvedMode === "flat") {
    return { key: "all", label: "Tất cả đơn hàng", subLabel: "Danh sách nối tiếp" };
  }

  const parsed = parseOrderDateParts(order.ngayDat);
  if (!parsed) {
    return { key: "unknown", label: "Chưa rõ ngày đặt", subLabel: "Cần kiểm tra ngày trên đơn" };
  }

  if (resolvedMode === "day") {
    const utcDay = new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day)).getUTCDay();
    const weekday = WEEKDAY_VN[utcDay] || "";
    const dd = String(parsed.day).padStart(2, "0");
    const mm = String(parsed.month).padStart(2, "0");
    const isToday = parsed.isoDate === todayIso;
    return {
      key: parsed.isoDate,
      label: `${weekday}, ${dd}/${mm}/${parsed.year}`,
      subLabel: isToday ? "Hôm nay" : `Tháng ${parsed.month}/${parsed.year}`,
      isToday,
    };
  }

  const mm = String(parsed.month).padStart(2, "0");
  return {
    key: `${parsed.year}-${mm}`,
    label: `Tháng ${mm}/${parsed.year}`,
    subLabel: `Năm ${parsed.year}`,
  };
}

/**
 * Groups sorted orders cleanly by Day (`DD/MM/YYYY`) or Month/Year (`Tháng MM/YYYY`),
 * computing accurate per-group order count, qty, revenue, paid, and debt (excluding cancelled orders from money sums).
 */
export function groupOrdersByPeriod(params: {
  orders: Order[];
  groupMode: OrderGroupMode;
  granularity: TimeGranularity;
  listAllPeriods: boolean;
  brandFilter: BrandFilterMode;
  khList?: KhachHangUI[];
  spList?: ProductBrandLookup[];
  sortBy: OrderSortBy;
  todayIso?: string;
}): OrderDateGroup[] {
  const {
    orders,
    groupMode,
    granularity,
    listAllPeriods,
    brandFilter,
    khList,
    spList,
    sortBy,
    todayIso = new Date().toISOString().slice(0, 10),
  } = params;

  const resolvedMode = resolveEffectiveGroupMode(groupMode, granularity, listAllPeriods, sortBy);
  const groupMap = new Map<string, OrderDateGroup>();

  for (const order of orders) {
    const meta = buildGroupMeta(order, resolvedMode, todayIso);
    let grp = groupMap.get(meta.key);
    if (!grp) {
      grp = {
        key: meta.key,
        mode: resolvedMode,
        label: meta.label,
        subLabel: meta.subLabel,
        isToday: meta.isToday,
        orders: [],
        orderCount: 0,
        validOrderCount: 0,
        cancelledCount: 0,
        totalQty: 0,
        totalRevenue: 0,
        totalPaid: 0,
        totalDebt: 0,
      };
      groupMap.set(meta.key, grp);
    }

    grp.orders.push(order);
    grp.orderCount += 1;

    if (order.trangThai === "Hủy") {
      grp.cancelledCount += 1;
    } else {
      const amounts = getOrderBrandScopedAmounts(order, brandFilter, khList, spList);
      grp.validOrderCount += 1;
      grp.totalQty += amounts.qty;
      grp.totalRevenue += amounts.revenue;
      grp.totalPaid += amounts.paid;
      grp.totalDebt += amounts.debt;
    }
  }

  const groups = Array.from(groupMap.values());
  if (resolvedMode === "flat") return groups;

  if (sortBy === "date_asc") {
    groups.sort((a, b) => {
      if (a.key === "unknown") return 1;
      if (b.key === "unknown") return -1;
      return a.key.localeCompare(b.key);
    });
  } else if (sortBy === "date_desc") {
    groups.sort((a, b) => {
      if (a.key === "unknown") return 1;
      if (b.key === "unknown") return -1;
      return b.key.localeCompare(a.key);
    });
  }

  return groups;
}

export function summarizeOrdersList(params: {
  orders: Order[];
  brandFilter: BrandFilterMode;
  khList?: KhachHangUI[];
  spList?: ProductBrandLookup[];
}): {
  orderCount: number;
  validOrderCount: number;
  totalQty: number;
  totalRevenue: number;
  totalPaid: number;
  totalDebt: number;
} {
  let validOrderCount = 0;
  let totalQty = 0;
  let totalRevenue = 0;
  let totalPaid = 0;
  let totalDebt = 0;

  for (const order of params.orders) {
    if (order.trangThai === "Hủy") continue;
    validOrderCount += 1;
    const amounts = getOrderBrandScopedAmounts(order, params.brandFilter, params.khList, params.spList);
    totalQty += amounts.qty;
    totalRevenue += amounts.revenue;
    totalPaid += amounts.paid;
    totalDebt += amounts.debt;
  }

  return {
    orderCount: params.orders.length,
    validOrderCount,
    totalQty,
    totalRevenue,
    totalPaid,
    totalDebt,
  };
}

export interface DisplayedOrderColorGroup {
  mauTen: string;
  qty: number;
  sizeSummary: string;
}

export interface DisplayedOrderProductGroup {
  key: string;
  spId: string;
  spTen: string;
  brand: "Polomimin" | "ManPJ";
  thumbImg: string;
  totalQty: number;
  minDonGia: number;
  maxDonGia: number;
  totalAmount: number;
  lineCount: number;
  colorSummary: DisplayedOrderColorGroup[];
  rawItems: OrderItem[];
}

function resolveProductThumbnail(
  item: OrderItem,
  spList?: ProductBrandLookup[]
): string {
  if (item.mauImg) return item.mauImg;
  if (!spList || spList.length === 0) return "";
  const sp = spList.find(
    (s) =>
      (item.spId && item.spId !== "CUSTOM" && (s.maSP === item.spId || s.id === item.spId)) ||
      (item.spTen && s.tenSP && s.tenSP.trim().toLowerCase() === item.spTen.trim().toLowerCase())
  );
  if (!sp) return "";
  if (Array.isArray(sp.dsMau) && sp.dsMau.length > 0) {
    if (item.mauTen) {
      const targetColor = item.mauTen.trim().toLowerCase();
      const matched = sp.dsMau.find((m) => m.ten && m.ten.trim().toLowerCase() === targetColor);
      if (matched?.img) return matched.img;
    }
    const firstWithImg = sp.dsMau.find((m) => Boolean(m.img));
    if (firstWithImg?.img) return firstWithImg.img;
  }
  return sp.hinhAnh || "";
}

/**
 * Aggregates raw size-level `OrderItem[]` rows into TikTok Shop Seller-style
 * product groups (`spId` + `brand`), summarizing colors, sizes, total qty & subtotal
 * while preserving `rawItems` for optional drill-down.
 */
export function groupOrderItemsForDisplay(
  items: OrderItem[],
  spList?: ProductBrandLookup[],
  fallbackBrand: "Polomimin" | "ManPJ" = "Polomimin"
): DisplayedOrderProductGroup[] {
  if (!Array.isArray(items) || items.length === 0) return [];

  const groups = new Map<
    string,
    {
      key: string;
      spId: string;
      spTen: string;
      brand: "Polomimin" | "ManPJ";
      thumbImg: string;
      totalQty: number;
      minDonGia: number;
      maxDonGia: number;
      totalAmount: number;
      rawItems: OrderItem[];
      colorMap: Map<string, { qty: number; sizes: Map<string, number> }>;
    }
  >();

  for (const it of items) {
    const brand = detectOrderItemBrand(it, spList, fallbackBrand);
    const idKey =
      it.spId && it.spId !== "CUSTOM"
        ? it.spId.trim().toUpperCase()
        : (it.spTen || it.sku || it.id).trim().toLowerCase();
    const key = `${idKey}__${brand}`;

    let entry = groups.get(key);
    const qty = Number(it.soLuong) || 0;
    const price = Number(it.donGia) || 0;
    const amount = Number(it.thanhTien) || qty * price;
    const img = resolveProductThumbnail(it, spList);

    if (!entry) {
      entry = {
        key,
        spId: it.spId && it.spId !== "CUSTOM" ? it.spId : "",
        spTen: it.spTen || it.sku || "Sản phẩm",
        brand,
        thumbImg: img,
        totalQty: 0,
        minDonGia: price > 0 ? price : Number.MAX_SAFE_INTEGER,
        maxDonGia: price,
        totalAmount: 0,
        rawItems: [],
        colorMap: new Map(),
      };
      groups.set(key, entry);
    }

    if (!entry.thumbImg && img) entry.thumbImg = img;
    entry.totalQty += qty;
    entry.totalAmount += amount;
    if (price > 0) {
      entry.minDonGia = Math.min(entry.minDonGia, price);
      entry.maxDonGia = Math.max(entry.maxDonGia, price);
    }
    entry.rawItems.push(it);

    const colorLabel = (it.mauTen || "").trim();
    const sizeLabel = (it.size || "").trim();
    if (colorLabel || sizeLabel) {
      const cKey = colorLabel || "Mặc định";
      let cEntry = entry.colorMap.get(cKey);
      if (!cEntry) {
        cEntry = { qty: 0, sizes: new Map() };
        entry.colorMap.set(cKey, cEntry);
      }
      cEntry.qty += qty;
      if (sizeLabel) {
        cEntry.sizes.set(sizeLabel, (cEntry.sizes.get(sizeLabel) || 0) + qty);
      }
    }
  }

  return Array.from(groups.values()).map((g) => {
    const colorSummary: DisplayedOrderColorGroup[] = Array.from(g.colorMap.entries()).map(
      ([mauTen, info]) => {
        const sizeParts = Array.from(info.sizes.entries()).map(([sz, q]) => `${sz}:${q}`);
        return {
          mauTen,
          qty: info.qty,
          sizeSummary: sizeParts.join(", "),
        };
      }
    );
    return {
      key: g.key,
      spId: g.spId,
      spTen: g.spTen,
      brand: g.brand,
      thumbImg: g.thumbImg,
      totalQty: g.totalQty,
      minDonGia: g.minDonGia === Number.MAX_SAFE_INTEGER ? 0 : g.minDonGia,
      maxDonGia: g.maxDonGia,
      totalAmount: g.totalAmount,
      lineCount: g.rawItems.length,
      colorSummary,
      rawItems: g.rawItems,
    };
  });
}
