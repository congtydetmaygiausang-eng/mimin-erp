import type {
  LoaiDonHang,
  Order,
  OrderItem,
  TepKhachHang,
  ThuongHieuOrder,
} from "../../../components/order-detail/types";
import {
  TEP_KHACH_HANG_LABELS,
  LOAI_DON_HANG_LABELS,
} from "../../../components/order-detail/types";
import {
  calcOrderPaidAmount,
  calcOrderRemainingDebt,
  calcOrderRevenueTotal,
  detectOrderItemBrand,
  detectTepKhachHang,
  detectThuongHieuOrder,
  splitOrderRevenueByBrand,
} from "../../../components/order-detail/helpers";
import type { KhachHangUI } from "../../../lib/data/khach-hang-store";

export type BrandFilterMode = ThuongHieuOrder | "all";
export type TimeGranularity = "day" | "month" | "year";
export type DonutBreakdownMode = "auto" | "tep" | "payment" | "channel";

export interface ParsedOrderDate {
  year: number;
  month: number; // 1..12
  day: number; // 1..31
  isoDate: string; // YYYY-MM-DD
}

export interface BrandSummaryMetrics {
  thuongHieu: BrandFilterMode;
  orderCount: number;
  cancelledCount: number;
  revenue: number;
  paid: number;
  debt: number;
  collectionRate: number;
  avgOrderValue: number;
  totalQty: number;
  unpaidOrderCount: number;
}

export interface TimeSeriesPoint {
  key: string; // "2026-11-30" | "2026-11" | "2026"
  label: string; // "30" | "T11" | "2026"
  fullLabel: string; // "30/11/2026" | "Tháng 11/2026" | "Năm 2026"
  revenue: number;
  paid: number;
  debt: number;
  orderCount: number;
  polomiminRevenue: number;
  manpjRevenue: number;
}

export interface DonutSlice {
  id: string;
  label: string;
  value: number;
  percent: number;
  orderCount: number;
  color: string;
}

export interface TopRankingItem {
  id: string;
  name: string;
  subLabel?: string;
  revenue: number;
  paid: number;
  debt: number;
  orderCount: number;
  qty: number;
  sharePercent: number;
  barPercent: number;
}

export interface EnrichedOrderMeta {
  order: Order;
  brand: ThuongHieuOrder;
  tep: TepKhachHang;
  parsedDate: ParsedOrderDate | null;
  revenue: number;
  paid: number;
  debt: number;
  qty: number;
  poloRevenue: number;
  manpjRevenue: number;
  poloPaid: number;
  manpjPaid: number;
  poloDebt: number;
  manpjDebt: number;
  poloQty: number;
  manpjQty: number;
  isMixedBrand: boolean;
}

export interface DashboardAnalyticsInput {
  orders: Order[];
  khList?: KhachHangUI[];
  spList?: Array<{ id?: string; maSP?: string; tenSP?: string; thuongHieu?: string }>;
  brandFilter: BrandFilterMode;
  granularity: TimeGranularity;
  year: number;
  month: number; // 1..12 (used when granularity === "day")
  specificDate?: string | null; // YYYY-MM-DD optional drilldown inside day mode
  donutMode?: DonutBreakdownMode;
}

export interface DashboardAnalyticsResult {
  polomiminSummary: BrandSummaryMetrics;
  manpjSummary: BrandSummaryMetrics;
  combinedAllTimeSummary: BrandSummaryMetrics;
  periodSummary: BrandSummaryMetrics;
  previousPeriodRevenue: number;
  growthPercent: number | null;
  series: TimeSeriesPoint[];
  donutTitle: string;
  donutSlices: DonutSlice[];
  topCustomers: TopRankingItem[];
  topProducts: TopRankingItem[];
  availableYears: number[];
  periodOrders: EnrichedOrderMeta[];
}

export const BRAND_CHART_COLORS: Record<ThuongHieuOrder, string> = {
  Polomimin: "#059669", // Emerald-600 (tự SX & bán)
  ManPJ: "#4f46e5", // Indigo-600 (ERP Man PJ)
};

const DONUT_PALETTE = [
  "#5b4ef0", // TikTok Shop Seller indigo-violet
  "#f59e0b", // Amber
  "#06b6d4", // Cyan
  "#ec4899", // Pink
  "#10b981", // Emerald
  "#8b5cf6", // Violet
];

/** Returns exact number of days in a Gregorian calendar month (handles leap years). */
export function daysInMonth(year: number, month: number): number {
  if (!Number.isFinite(year) || !Number.isFinite(month) || month < 1 || month > 12) {
    return 30;
  }
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/**
 * Deterministic timezone-safe date parser for `YYYY-MM-DD` (or `DD/MM/YYYY`) strings.
 * Avoids `new Date("YYYY-MM-DD")` UTC-to-local off-by-one shifts.
 */
export function parseOrderDateParts(raw?: string | null): ParsedOrderDate | null {
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const isoMatch = trimmed.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    if (
      year >= 2000 &&
      year <= 2100 &&
      month >= 1 &&
      month <= 12 &&
      day >= 1 &&
      day <= daysInMonth(year, month)
    ) {
      return {
        year,
        month,
        day,
        isoDate: `${String(year)}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
      };
    }
  }

  const vnMatch = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (vnMatch) {
    const day = Number(vnMatch[1]);
    const month = Number(vnMatch[2]);
    const year = Number(vnMatch[3]);
    if (
      year >= 2000 &&
      year <= 2100 &&
      month >= 1 &&
      month <= 12 &&
      day >= 1 &&
      day <= daysInMonth(year, month)
    ) {
      return {
        year,
        month,
        day,
        isoDate: `${String(year)}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
      };
    }
  }

  return null;
}

function summarizeOrders(
  thuongHieu: BrandFilterMode,
  validOrders: EnrichedOrderMeta[],
  cancelledCount: number
): BrandSummaryMetrics {
  const revenue = validOrders.reduce((s, o) => s + o.revenue, 0);
  const paid = validOrders.reduce((s, o) => s + o.paid, 0);
  const debt = validOrders.reduce((s, o) => s + o.debt, 0);
  const totalQty = validOrders.reduce((s, o) => s + o.qty, 0);
  const orderCount = validOrders.length;
  const unpaidOrderCount = validOrders.filter((o) => o.debt > 0).length;
  const collectionRate = revenue > 0 ? Math.min(100, Math.round((paid / revenue) * 100)) : 0;
  const avgOrderValue = orderCount > 0 ? Math.round(revenue / orderCount) : 0;

  return {
    thuongHieu,
    orderCount,
    cancelledCount,
    revenue,
    paid,
    debt,
    collectionRate,
    avgOrderValue,
    totalQty,
    unpaidOrderCount,
  };
}

function enrichOrders(
  orders: Order[],
  khList?: KhachHangUI[],
  spList?: Array<{ id?: string; maSP?: string; tenSP?: string; thuongHieu?: string }>
): { valid: EnrichedOrderMeta[]; cancelled: EnrichedOrderMeta[] } {
  const valid: EnrichedOrderMeta[] = [];
  const cancelled: EnrichedOrderMeta[] = [];

  for (const order of orders) {
    const brand = detectThuongHieuOrder(order, khList, spList);
    const tep = detectTepKhachHang(order, khList);
    const parsedDate = parseOrderDateParts(order.ngayDat);
    const revenue = calcOrderRevenueTotal(order);
    const paid = calcOrderPaidAmount(order);
    const debt = calcOrderRemainingDebt(order);
    const items: OrderItem[] = Array.isArray(order.items) ? order.items : [];
    const qty =
      items.length > 0
        ? items.reduce((s: number, i: OrderItem) => s + (Number(i.soLuong) || 0), 0)
        : Number(order.soLuong) || 0;

    const split = splitOrderRevenueByBrand(order, khList, spList);
    const poloRatio = revenue > 0 ? split.polomiminRevenue / revenue : brand === "Polomimin" ? 1 : 0;
    const poloPaid = split.isMixedBrand
      ? Math.round(paid * poloRatio)
      : split.polomiminRevenue > 0 || brand === "Polomimin"
        ? paid
        : 0;
    const manpjPaid = Math.max(0, paid - poloPaid);
    const poloDebt = Math.max(0, split.polomiminRevenue - poloPaid);
    const manpjDebt = Math.max(0, split.manpjRevenue - manpjPaid);

    const item: EnrichedOrderMeta = {
      order,
      brand,
      tep,
      parsedDate,
      revenue,
      paid,
      debt,
      qty,
      poloRevenue: split.polomiminRevenue,
      manpjRevenue: split.manpjRevenue,
      poloPaid,
      manpjPaid,
      poloDebt,
      manpjDebt,
      poloQty: split.polomiminQty,
      manpjQty: split.manpjQty,
      isMixedBrand: split.isMixedBrand,
    };

    if (order.trangThai === "Hủy") {
      cancelled.push(item);
    } else {
      valid.push(item);
    }
  }

  return { valid, cancelled };
}

function projectMetaListForBrand(
  list: EnrichedOrderMeta[],
  target: BrandFilterMode
): EnrichedOrderMeta[] {
  if (target === "all") return list;

  const out: EnrichedOrderMeta[] = [];
  for (const o of list) {
    if (target === "Polomimin") {
      if (o.poloRevenue <= 0 && o.brand !== "Polomimin") continue;
      if (o.brand === "ManPJ" && !o.isMixedBrand && o.poloRevenue <= 0) continue;
      out.push({
        ...o,
        brand: "Polomimin",
        revenue: o.poloRevenue,
        paid: o.poloPaid,
        debt: o.poloDebt,
        qty: o.poloQty,
      });
    } else {
      if (o.manpjRevenue <= 0 && o.brand !== "ManPJ") continue;
      if (o.brand === "Polomimin" && !o.isMixedBrand && o.manpjRevenue <= 0) continue;
      out.push({
        ...o,
        brand: "ManPJ",
        revenue: o.manpjRevenue,
        paid: o.manpjPaid,
        debt: o.manpjDebt,
        qty: o.manpjQty,
      });
    }
  }
  return out;
}

function matchesTimeScope(
  meta: EnrichedOrderMeta,
  granularity: TimeGranularity,
  year: number,
  month: number,
  specificDate?: string | null
): boolean {
  const d = meta.parsedDate;
  if (!d) return false;

  if (granularity === "day") {
    if (specificDate) {
      return d.isoDate === specificDate;
    }
    return d.year === year && d.month === month;
  }

  if (granularity === "month") {
    return d.year === year;
  }

  // Year granularity shows cumulative / multi-year view or filters only invalid dates out;
  // if user narrows nothing, all valid years appear on the yearly chart and KPI reflects selected year if desired?
  // Note: for "year" granularity, comparing across years is clearer when periodOrders includes orders matching `year`
  // OR all years. To keep "Doanh thu năm XXXX" crystal clear, we compute series across all years AND periodSummary for selected year.
  return d.year === year;
}

function buildTimeSeries(
  brandOrders: EnrichedOrderMeta[],
  granularity: TimeGranularity,
  year: number,
  month: number,
  availableYears: number[]
): TimeSeriesPoint[] {
  if (granularity === "day") {
    const totalDays = daysInMonth(year, month);
    const map = new Map<number, TimeSeriesPoint>();
    for (let day = 1; day <= totalDays; day += 1) {
      const dd = String(day).padStart(2, "0");
      const mm = String(month).padStart(2, "0");
      const iso = `${year}-${mm}-${dd}`;
      map.set(day, {
        key: iso,
        label: dd,
        fullLabel: `${dd}/${mm}/${year}`,
        revenue: 0,
        paid: 0,
        debt: 0,
        orderCount: 0,
        polomiminRevenue: 0,
        manpjRevenue: 0,
      });
    }

    for (const o of brandOrders) {
      if (!o.parsedDate || o.parsedDate.year !== year || o.parsedDate.month !== month) continue;
      const bucket = map.get(o.parsedDate.day);
      if (!bucket) continue;
      bucket.revenue += o.revenue;
      bucket.paid += o.paid;
      bucket.debt += o.debt;
      bucket.orderCount += 1;
      bucket.polomiminRevenue += o.poloRevenue;
      bucket.manpjRevenue += o.manpjRevenue;
    }

    return Array.from(map.values());
  }

  if (granularity === "month") {
    const map = new Map<number, TimeSeriesPoint>();
    for (let m = 1; m <= 12; m += 1) {
      const mm = String(m).padStart(2, "0");
      map.set(m, {
        key: `${year}-${mm}`,
        label: `T${m}`,
        fullLabel: `Tháng ${m}/${year}`,
        revenue: 0,
        paid: 0,
        debt: 0,
        orderCount: 0,
        polomiminRevenue: 0,
        manpjRevenue: 0,
      });
    }

    for (const o of brandOrders) {
      if (!o.parsedDate || o.parsedDate.year !== year) continue;
      const bucket = map.get(o.parsedDate.month);
      if (!bucket) continue;
      bucket.revenue += o.revenue;
      bucket.paid += o.paid;
      bucket.debt += o.debt;
      bucket.orderCount += 1;
      bucket.polomiminRevenue += o.poloRevenue;
      bucket.manpjRevenue += o.manpjRevenue;
    }

    return Array.from(map.values());
  }

  // granularity === "year"
  const years = availableYears.length > 0 ? availableYears : [year];
  const map = new Map<number, TimeSeriesPoint>();
  for (const y of years) {
    map.set(y, {
      key: String(y),
      label: String(y),
      fullLabel: `Năm ${y}`,
      revenue: 0,
      paid: 0,
      debt: 0,
      orderCount: 0,
      polomiminRevenue: 0,
      manpjRevenue: 0,
    });
  }

  for (const o of brandOrders) {
    if (!o.parsedDate) continue;
    const bucket = map.get(o.parsedDate.year);
    if (!bucket) continue;
    bucket.revenue += o.revenue;
    bucket.paid += o.paid;
    bucket.debt += o.debt;
    bucket.orderCount += 1;
    if (o.brand === "Polomimin") bucket.polomiminRevenue += o.revenue;
    else bucket.manpjRevenue += o.revenue;
  }

  return Array.from(map.values());
}

function buildDonutBreakdown(
  periodOrders: EnrichedOrderMeta[],
  brandFilter: BrandFilterMode,
  donutMode: DonutBreakdownMode
): { title: string; slices: DonutSlice[] } {
  const effectiveMode: Exclude<DonutBreakdownMode, "auto"> | "brand" =
    donutMode === "auto"
      ? brandFilter === "all"
        ? "brand"
        : "tep"
      : donutMode;

  const finalize = (
    raw: Array<{ id: string; label: string; value: number; orderCount: number; color: string }>
  ): DonutSlice[] => {
    const nonZero = raw.filter((s) => s.value > 0);
    const total = nonZero.reduce((s, item) => s + item.value, 0);
    if (total <= 0) return [];

    // Compute exact percentage rounding so total shares are sensible
    return nonZero
      .sort((a, b) => b.value - a.value)
      .map((item) => ({
        ...item,
        percent: Math.round((item.value / total) * 1000) / 10,
      }));
  };

  if (effectiveMode === "brand") {
    const poloVal = periodOrders.reduce((s, o) => s + o.poloRevenue, 0);
    const manpjVal = periodOrders.reduce((s, o) => s + o.manpjRevenue, 0);
    const poloOrders = periodOrders.filter((o) => o.poloRevenue > 0 || o.brand === "Polomimin").length;
    const manpjOrders = periodOrders.filter((o) => o.manpjRevenue > 0 || o.brand === "ManPJ").length;
    return {
      title: "Tỷ trọng doanh thu: Polomimin vs Man PJ",
      slices: finalize([
        {
          id: "Polomimin",
          label: "Polomimin (Tự SX & Bán)",
          value: poloVal,
          orderCount: poloOrders,
          color: BRAND_CHART_COLORS.Polomimin,
        },
        {
          id: "ManPJ",
          label: "Man PJ (Vận hành ERP)",
          value: manpjVal,
          orderCount: manpjOrders,
          color: BRAND_CHART_COLORS.ManPJ,
        },
      ]),
    };
  }

  if (effectiveMode === "payment") {
    const paidSum = periodOrders.reduce((s, o) => s + o.paid, 0);
    const debtSum = periodOrders.reduce((s, o) => s + o.debt, 0);
    const paidOrders = periodOrders.filter((o) => o.paid > 0).length;
    const debtOrders = periodOrders.filter((o) => o.debt > 0).length;
    return {
      title: "Cơ cấu dòng tiền (Đã thu vs Còn thiếu)",
      slices: finalize([
        {
          id: "paid",
          label: "Đã thu thực tế",
          value: paidSum,
          orderCount: paidOrders,
          color: "#10b981",
        },
        {
          id: "debt",
          label: "Công nợ còn thiếu",
          value: debtSum,
          orderCount: debtOrders,
          color: "#f59e0b",
        },
      ]),
    };
  }

  if (effectiveMode === "channel") {
    const map = new Map<string, { label: string; value: number; orderCount: number }>();
    for (const o of periodOrders) {
      const code = (o.order.loaiDonHang || o.order.loaiDon || "ban-le") as LoaiDonHang;
      const label = LOAI_DON_HANG_LABELS[code] || "Khác";
      const existing = map.get(code) || { label, value: 0, orderCount: 0 };
      existing.value += o.revenue;
      existing.orderCount += 1;
      map.set(code, existing);
    }
    const items = Array.from(map.entries()).map(([id, v], idx) => ({
      id,
      label: v.label,
      value: v.value,
      orderCount: v.orderCount,
      color: DONUT_PALETTE[idx % DONUT_PALETTE.length],
    }));
    return {
      title: "Cơ cấu theo loại đơn hàng",
      slices: finalize(items),
    };
  }

  // Default: "tep" (Tệp khách hàng)
  const tepColors: Record<TepKhachHang, string> = {
    "don-ban-khach": "#5b4ef0",
    "don-hang-dat": "#f59e0b",
    "don-san-xuat": "#06b6d4",
  };
  const tepList: TepKhachHang[] = ["don-ban-khach", "don-hang-dat", "don-san-xuat"];
  return {
    title: "Cơ cấu doanh thu theo tệp khách hàng",
    slices: finalize(
      tepList.map((tep) => {
        const subset = periodOrders.filter((o) => o.tep === tep);
        return {
          id: tep,
          label: TEP_KHACH_HANG_LABELS[tep],
          value: subset.reduce((s, o) => s + o.revenue, 0),
          orderCount: subset.length,
          color: tepColors[tep],
        };
      })
    ),
  };
}

function buildTopCustomers(periodOrders: EnrichedOrderMeta[], limit = 10): TopRankingItem[] {
  const totalRev = periodOrders.reduce((s, o) => s + o.revenue, 0);
  const map = new Map<
    string,
    { name: string; phone: string; revenue: number; paid: number; debt: number; orderCount: number; qty: number }
  >();

  for (const o of periodOrders) {
    const rawName = (o.order.khachHang || "Khách lẻ").trim() || "Khách lẻ";
    const key = rawName.toLowerCase();
    const existing = map.get(key) || {
      name: rawName,
      phone: o.order.sdt || "",
      revenue: 0,
      paid: 0,
      debt: 0,
      orderCount: 0,
      qty: 0,
    };
    existing.revenue += o.revenue;
    existing.paid += o.paid;
    existing.debt += o.debt;
    existing.orderCount += 1;
    existing.qty += o.qty;
    if (!existing.phone && o.order.sdt) existing.phone = o.order.sdt;
    map.set(key, existing);
  }

  const sorted = Array.from(map.values())
    .filter((c) => c.revenue > 0)
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, limit);

  const maxRev = sorted[0]?.revenue || 0;

  return sorted.map((c, idx) => ({
    id: `cust-${idx}-${c.name}`,
    name: c.name,
    subLabel: `${c.orderCount} đơn${c.qty > 0 ? ` • ${c.qty} SP` : ""}`,
    revenue: c.revenue,
    paid: c.paid,
    debt: c.debt,
    orderCount: c.orderCount,
    qty: c.qty,
    sharePercent: totalRev > 0 ? Math.round((c.revenue / totalRev) * 1000) / 10 : 0,
    barPercent: maxRev > 0 ? Math.round((c.revenue / maxRev) * 100) : 0,
  }));
}

function buildTopProducts(
  periodOrders: EnrichedOrderMeta[],
  limit = 10,
  brandFilter: BrandFilterMode = "all",
  spList?: Array<{ id?: string; maSP?: string; tenSP?: string; thuongHieu?: string }>
): TopRankingItem[] {
  const map = new Map<
    string,
    { name: string; spId: string; revenue: number; orderIds: Set<string>; qty: number }
  >();

  let totalProductRev = 0;

  for (const o of periodOrders) {
    const items = Array.isArray(o.order.items) ? o.order.items : [];
    if (items.length > 0) {
      for (const it of items) {
        if (brandFilter !== "all") {
          const itemBrand = detectOrderItemBrand(it, spList, o.brand);
          if (itemBrand !== brandFilter) continue;
        }
        const name = (it.spTen || it.spId || "Sản phẩm khác").trim();
        const key = `${(it.spId || "").trim().toLowerCase()}::${name.toLowerCase()}`;
        const rev = Number(it.thanhTien) || (Number(it.soLuong) || 0) * (Number(it.donGia) || 0);
        const qty = Number(it.soLuong) || 0;
        const entry = map.get(key) || {
          name,
          spId: it.spId || "",
          revenue: 0,
          orderIds: new Set<string>(),
          qty: 0,
        };
        entry.revenue += rev;
        entry.qty += qty;
        entry.orderIds.add(o.order.id);
        map.set(key, entry);
        totalProductRev += rev;
      }
    } else if (o.revenue > 0) {
      const name = (o.order.sanPham || "Đơn tổng hợp").trim();
      const key = `legacy::${name.toLowerCase()}`;
      const entry = map.get(key) || {
        name,
        spId: "",
        revenue: 0,
        orderIds: new Set<string>(),
        qty: 0,
      };
      entry.revenue += o.revenue;
      entry.qty += o.qty;
      entry.orderIds.add(o.order.id);
      map.set(key, entry);
      totalProductRev += o.revenue;
    }
  }

  const sorted = Array.from(map.values())
    .filter((p) => p.revenue > 0)
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, limit);

  const maxRev = sorted[0]?.revenue || 0;

  return sorted.map((p, idx) => ({
    id: `prod-${idx}-${p.name}`,
    name: p.spId ? `[${p.spId}] ${p.name}` : p.name,
    subLabel: `${p.qty.toLocaleString("vi-VN")} SP • ${p.orderIds.size} đơn`,
    revenue: p.revenue,
    paid: 0,
    debt: 0,
    orderCount: p.orderIds.size,
    qty: p.qty,
    sharePercent: totalProductRev > 0 ? Math.round((p.revenue / totalProductRev) * 1000) / 10 : 0,
    barPercent: maxRev > 0 ? Math.round((p.revenue / maxRev) * 100) : 0,
  }));
}

function calcPreviousPeriodRevenue(
  brandValidOrders: EnrichedOrderMeta[],
  granularity: TimeGranularity,
  year: number,
  month: number,
  specificDate?: string | null
): number {
  if (granularity === "day" && specificDate) {
    const parsed = parseOrderDateParts(specificDate);
    if (!parsed) return 0;
    const prevDate = new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day - 1));
    const prevIso = prevDate.toISOString().slice(0, 10);
    return brandValidOrders
      .filter((o) => o.parsedDate?.isoDate === prevIso)
      .reduce((s, o) => s + o.revenue, 0);
  }

  if (granularity === "day") {
    const prevMonth = month === 1 ? 12 : month - 1;
    const prevYear = month === 1 ? year - 1 : year;
    return brandValidOrders
      .filter((o) => o.parsedDate?.year === prevYear && o.parsedDate?.month === prevMonth)
      .reduce((s, o) => s + o.revenue, 0);
  }

  // month or year granularity compares current selected year vs previous year
  return brandValidOrders
    .filter((o) => o.parsedDate?.year === year - 1)
    .reduce((s, o) => s + o.revenue, 0);
}

/**
 * Pure dashboard computation engine separating Polomimin vs Man PJ strictly
 * and producing Day / Month / Year analytics series + Top-10 rankings.
 */
export function computeOrderDashboardAnalytics(
  input: DashboardAnalyticsInput
): DashboardAnalyticsResult {
  const {
    orders,
    khList,
    spList,
    brandFilter,
    granularity,
    year,
    month,
    specificDate,
    donutMode = "auto",
  } = input;

  const { valid, cancelled } = enrichOrders(orders, khList, spList);

  const poloValid = projectMetaListForBrand(valid, "Polomimin");
  const poloCancelled = projectMetaListForBrand(cancelled, "Polomimin").length;
  const manpjValid = projectMetaListForBrand(valid, "ManPJ");
  const manpjCancelled = projectMetaListForBrand(cancelled, "ManPJ").length;

  const polomiminSummary = summarizeOrders("Polomimin", poloValid, poloCancelled);
  const manpjSummary = summarizeOrders("ManPJ", manpjValid, manpjCancelled);
  const combinedAllTimeSummary = summarizeOrders("all", valid, cancelled.length);

  const brandScopedValid =
    brandFilter === "all"
      ? valid
      : brandFilter === "Polomimin"
        ? poloValid
        : manpjValid;

  const brandScopedCancelled =
    brandFilter === "all"
      ? cancelled
      : projectMetaListForBrand(cancelled, brandFilter);

  const yearSet = new Set<number>([year]);
  for (const o of valid) {
    if (o.parsedDate) yearSet.add(o.parsedDate.year);
  }
  const availableYears = Array.from(yearSet).sort((a, b) => a - b);

  const periodOrders = brandScopedValid.filter((o) =>
    matchesTimeScope(o, granularity, year, month, specificDate)
  );
  const periodCancelledCount = brandScopedCancelled.filter((o) =>
    matchesTimeScope(o, granularity, year, month, specificDate)
  ).length;

  const periodSummary = summarizeOrders(brandFilter, periodOrders, periodCancelledCount);

  const previousPeriodRevenue = calcPreviousPeriodRevenue(
    brandScopedValid,
    granularity,
    year,
    month,
    specificDate
  );

  const growthPercent =
    previousPeriodRevenue > 0
      ? Math.round(((periodSummary.revenue - previousPeriodRevenue) / previousPeriodRevenue) * 1000) / 10
      : null;

  const series = buildTimeSeries(brandScopedValid, granularity, year, month, availableYears);
  const { title: donutTitle, slices: donutSlices } = buildDonutBreakdown(
    periodOrders,
    brandFilter,
    donutMode
  );
  const topCustomers = buildTopCustomers(periodOrders, 10);
  const topProducts = buildTopProducts(periodOrders, 10, brandFilter, spList);

  return {
    polomiminSummary,
    manpjSummary,
    combinedAllTimeSummary,
    periodSummary,
    previousPeriodRevenue,
    growthPercent,
    series,
    donutTitle,
    donutSlices,
    topCustomers,
    topProducts,
    availableYears,
    periodOrders,
  };
}

/**
 * Finds the latest non-cancelled order period (year/month/isoDate) belonging to `brandFilter`
 * (including mixed-brand orders that carry revenue for that brand) so switching or opening
 * a brand tab never lands on an empty month caused by another brand's order dates.
 */
export function findLatestPeriodForBrand(params: {
  orders: Order[];
  brandFilter: BrandFilterMode;
  khList?: KhachHangUI[];
  spList?: Array<{ id?: string; maSP?: string; tenSP?: string; thuongHieu?: string }>;
}): ParsedOrderDate | null {
  const { valid } = enrichOrders(params.orders, params.khList, params.spList);
  const scoped = projectMetaListForBrand(valid, params.brandFilter);

  let latest: ParsedOrderDate | null = null;
  for (const item of scoped) {
    if (!item.parsedDate) continue;
    if (!latest || item.parsedDate.isoDate > latest.isoDate) {
      latest = item.parsedDate;
    }
  }
  return latest;
}

/** Checks whether at least one valid order in `brandFilter` falls inside the active period. */
export function hasOrdersInBrandPeriod(params: {
  orders: Order[];
  brandFilter: BrandFilterMode;
  granularity: TimeGranularity;
  year: number;
  month: number;
  specificDate?: string | null;
  khList?: KhachHangUI[];
  spList?: Array<{ id?: string; maSP?: string; tenSP?: string; thuongHieu?: string }>;
}): boolean {
  const { valid } = enrichOrders(params.orders, params.khList, params.spList);
  const scoped = projectMetaListForBrand(valid, params.brandFilter);
  return scoped.some((item) =>
    matchesTimeScope(item, params.granularity, params.year, params.month, params.specificDate)
  );
}
