import type { Order } from "../components/order-detail/types";
import {
  calcOrderPaidAmount,
  calcOrderQty,
  calcOrderRemainingDebt,
  calcOrderRevenueTotal,
} from "../components/order-detail/helpers";
import type { PhanCongCongDoan } from "./data/cong-no";
import { tinhCongNo } from "./data/cong-no";
import { buildLenhCatLookupMap } from "./data/cong-no-brand-utils";
import type { LenhCat } from "./data/lenh-cat-store";
import {
  tinhTonQuy,
  tinhTongChi,
  tinhTongTamUngGiaCong,
  tinhTongTamUngNhanSu,
  tinhTongThu,
  type GiaoDichThuChi,
} from "./data/thu-chi";
import { parseOrderDateParts } from "../app/(main)/don-hang/don-hang-analytics";

/** Checks whether a date string (`YYYY-MM-DD`, ISO timestamp, or `DD/MM/YYYY`) belongs to `month/year`. */
export function matchesDashboardMonth(
  rawDate: string | null | undefined,
  month: number,
  year: number
): boolean {
  const parsed = parseOrderDateParts(rawDate);
  if (!parsed) return false;
  return parsed.month === month && parsed.year === year;
}

/**
 * Returns active (non-hidden `daAn !== true`) cutting orders belonging to `month/year`,
 * ordered with active in-progress orders first and newest `ngayTao`/`id` first.
 */
export function filterMonthlyActiveLenhCat(
  dsLenhCat: LenhCat[],
  month: number,
  year: number
): LenhCat[] {
  const filtered = dsLenhCat.filter((lc) => {
    if (!lc || lc.daAn) return false;
    return matchesDashboardMonth(lc.ngayTao || lc.ngayBatDau, month, year);
  });

  return [...filtered].sort((a, b) => {
    const aDone = a.trangThai === "HoanThanh" ? 1 : 0;
    const bDone = b.trangThai === "HoanThanh" ? 1 : 0;
    if (aDone !== bDone) return aDone - bDone;

    const aDate = parseOrderDateParts(a.ngayTao || a.ngayBatDau)?.isoDate || "";
    const bDate = parseOrderDateParts(b.ngayTao || b.ngayBatDau)?.isoDate || "";
    if (aDate !== bDate) return bDate.localeCompare(aDate);

    return (b.id || "").localeCompare(a.id || "");
  });
}

/**
 * Returns non-cancelled orders from `/don-hang` belonging to `month/year`, sorted newest first.
 */
export function filterMonthlyValidOrders(
  dsOrder: Order[],
  month: number,
  year: number
): Order[] {
  const filtered = dsOrder.filter((o) => {
    if (!o || o.trangThai === "Hủy") return false;
    return matchesDashboardMonth(o.ngayDat, month, year);
  });

  return [...filtered].sort((a, b) => {
    const aDate = parseOrderDateParts(a.ngayDat)?.isoDate || "";
    const bDate = parseOrderDateParts(b.ngayDat)?.isoDate || "";
    if (aDate !== bDate) return bDate.localeCompare(aDate);
    return (b.maDH || "").localeCompare(a.maDH || "");
  });
}

/**
 * Returns stage-debt (`phanCong`) rows belonging to `month/year` while excluding
 * rows linked to hidden (`daAn = true`) cutting orders.
 */
export function filterMonthlyActivePhanCong(
  phanCongList: PhanCongCongDoan[],
  dsLenhCat: LenhCat[],
  month: number,
  year: number
): PhanCongCongDoan[] {
  const lenhMap = buildLenhCatLookupMap(dsLenhCat);
  return phanCongList.filter((p) => {
    const key = (p.lenhCatId || "").trim().toUpperCase();
    const lc = key ? lenhMap.get(key) : undefined;
    if (lc?.daAn) return false;
    const refDate = lc?.ngayTao || lc?.ngayBatDau || p.ngayGiao;
    return matchesDashboardMonth(refDate, month, year);
  });
}

export interface DashboardMonthlySummary {
  month: number;
  year: number;
  activeMonthLenhCat: LenhCat[];
  monthOrders: Order[];
  monthPhanCong: PhanCongCongDoan[];
  tongLC: number;
  dangCat: number;
  dangTrienKhai: number;
  hoanThanh: number;
  tongSLPlan: number;
  tongSLThucTe: number;
  pct: number;
  congNoGC: number;
  soPC: number;
  tongThu: number;
  tongChi: number;
  tonQuy: number;
  tamUngNS: number;
  tamUngGC: number;
  soDonHang: number;
  daGiao: number;
  dangGiao: number;
  choGiao: number;
  tongDoanhThuThang: number;
  daThuThang: number;
  conNoThang: number;
}

export function computeDashboardMonthlySummary(params: {
  month: number;
  year: number;
  dsLenhCat: LenhCat[];
  dsOrder: Order[];
  phanCong: PhanCongCongDoan[];
  thuChiList: GiaoDichThuChi[];
  tongKetTamUng?: number;
}): DashboardMonthlySummary {
  const { month, year, dsLenhCat, dsOrder, phanCong, thuChiList, tongKetTamUng } = params;

  const activeMonthLenhCat = filterMonthlyActiveLenhCat(dsLenhCat, month, year);
  const tongLC = activeMonthLenhCat.length;
  const dangCat = activeMonthLenhCat.filter((lc) => lc.trangThai === "DangCat").length;
  const dangTrienKhai = activeMonthLenhCat.filter((lc) => lc.trangThai !== "HoanThanh").length;
  const hoanThanh = activeMonthLenhCat.filter((lc) => lc.trangThai === "HoanThanh").length;
  const tongSLPlan = activeMonthLenhCat.reduce((s, lc) => s + (Number(lc.tongSL) || 0), 0);
  const tongSLThucTe = activeMonthLenhCat.reduce(
    (s, lc) =>
      s + (Number(lc.tongSLThucTe) || (lc.trangThai === "HoanThanh" ? Number(lc.tongSL) || 0 : 0)),
    0
  );
  const pct = tongSLPlan > 0 ? Math.min(100, Math.round((tongSLThucTe / tongSLPlan) * 100)) : 0;

  const monthPhanCong = filterMonthlyActivePhanCong(phanCong, dsLenhCat, month, year);
  const congNoGC = tinhCongNo(monthPhanCong).tongConNo;
  const soPC = monthPhanCong.length;

  const monthThuChi = thuChiList.filter((tc) => matchesDashboardMonth(tc.ngay, month, year));
  const tongThu = tinhTongThu(monthThuChi);
  const tongChi = tinhTongChi(monthThuChi, false);
  const tonQuy = tinhTonQuy(thuChiList);
  const tamUngNS = tongKetTamUng ?? tinhTongTamUngNhanSu(monthThuChi);
  const tamUngGC = tinhTongTamUngGiaCong(monthThuChi);

  const monthOrders = filterMonthlyValidOrders(dsOrder, month, year);
  const soDonHang = monthOrders.length;
  const daGiao = monthOrders.filter(
    (o) => o.trangThai === "Đã giao" || o.shipping?.trangThai === "da-giao"
  ).length;
  const dangGiao = monthOrders.filter(
    (o) => o.trangThai !== "Đã giao" && o.shipping?.trangThai === "dang-giao"
  ).length;
  const choGiao = Math.max(0, soDonHang - daGiao - dangGiao);

  const tongDoanhThuThang = monthOrders.reduce((s, o) => s + calcOrderRevenueTotal(o), 0);
  const daThuThang = monthOrders.reduce((s, o) => s + calcOrderPaidAmount(o), 0);
  const conNoThang = monthOrders.reduce((s, o) => s + calcOrderRemainingDebt(o), 0);

  return {
    month,
    year,
    activeMonthLenhCat,
    monthOrders,
    monthPhanCong,
    tongLC,
    dangCat,
    dangTrienKhai,
    hoanThanh,
    tongSLPlan,
    tongSLThucTe,
    pct,
    congNoGC,
    soPC,
    tongThu,
    tongChi,
    tonQuy,
    tamUngNS,
    tamUngGC,
    soDonHang,
    daGiao,
    dangGiao,
    choGiao,
    tongDoanhThuThang,
    daThuThang,
    conNoThang,
  };
}

export function resolveDashboardOrderQty(order: Order): number {
  const items = Array.isArray(order.items) ? order.items : [];
  if (items.length > 0) return calcOrderQty(items);
  return Number(order.soLuong) || 0;
}
