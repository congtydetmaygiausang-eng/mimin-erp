import { normalizeSearchText } from "./assignee-search";
import type { DoiTacGiaCong } from "./doi-tac-gia-cong";
import type { CongDoanItem, LenhCat } from "./data/lenh-cat-store";
import { extractKyDoiSoat } from "./kiem-dem-gia-cong";

export interface PartnerCuttingLot {
  lc: LenhCat;
  matchedStages: CongDoanItem[];
  isReceiving: boolean;
  tongSL: number;
  hoanThanhSL: number;
  /** Kỳ đối soát / tháng phát sinh chính của lô (YYYY-MM). */
  monthKey: string;
  /** Giá trị công gia công ước tính của đối tác trên lô này (đơn giá × SL). */
  estimatedOutsourceAmount: number;
}

export interface PartnerLotSummary {
  totalLots: number;
  receivingLots: number;
  completedLots: number;
  totalQty: number;
  completedQty: number;
  estimatedAmount: number;
}

export function resolveLotMonthKey(lc: LenhCat, matchedStages: CongDoanItem[]): string {
  const completedDate = matchedStages.find((st) => Boolean(st.ngayHoanThanh))?.ngayHoanThanh;
  const acceptedDate = matchedStages.find((st) => Boolean(st.ngayNhanViec))?.ngayNhanViec;
  const rawDate = completedDate || acceptedDate || lc.ngayTao || lc.ngayBatDau || lc.hanHoanThanh;
  return extractKyDoiSoat(rawDate);
}

export function formatMonthLabelVi(ky: string): string {
  const m = (ky || "").match(/^(\d{4})-(\d{2})$/);
  if (!m) return ky;
  return `Tháng ${m[2]}/${m[1]}`;
}

export function buildPartnerCuttingLotsMap(
  partners: DoiTacGiaCong[],
  orders: LenhCat[]
): Map<string, PartnerCuttingLot[]> {
  const result = new Map<string, PartnerCuttingLot[]>();

  for (const dt of partners) {
    const partnerCode = dt.ma.trim().toUpperCase();
    const partnerNameNorm = normalizeSearchText(dt.tenDonVi || "");
    const lots: PartnerCuttingLot[] = [];

    for (const lc of orders) {
      const matchedStages = (lc.phanCong || []).filter((cd) => {
        const cdCode = (cd.nguoiMa || "").trim().toUpperCase();
        const cdXuong = ("maXuong" in cd && cd.maXuong ? cd.maXuong : "").trim().toUpperCase();
        if (cdCode === partnerCode || cdXuong === partnerCode) return true;
        const isOutsourceStage = cd.loaiNguoi === "xuong_ngoai" || cdCode.startsWith("GC-");
        if (isOutsourceStage && partnerNameNorm) {
          return normalizeSearchText(cd.nguoiTen || "") === partnerNameNorm;
        }
        return false;
      });

      if (matchedStages.length === 0) continue;

      const tongSL = lc.tongSLThucTe && lc.tongSLThucTe > 0 ? lc.tongSLThucTe : (lc.tongSL || 0);
      const hoanThanhSL = matchedStages.reduce(
        (maxVal, st) => Math.max(maxVal, st.soLuongDatCuoi ?? st.soLuongHoanThanh ?? 0),
        0
      );
      const isReceiving =
        lc.trangThai !== "HoanThanh" &&
        matchedStages.some((st) => st.trangThaiCD !== "hoan_thanh");
      const monthKey = resolveLotMonthKey(lc, matchedStages);
      const estimatedOutsourceAmount = matchedStages.reduce(
        (sum, st) => sum + Math.max(0, Number(st.donGia) || 0) * tongSL,
        0
      );

      lots.push({
        lc,
        matchedStages,
        isReceiving,
        tongSL,
        hoanThanhSL,
        monthKey,
        estimatedOutsourceAmount,
      });
    }

    lots.sort((a, b) => (b.lc.id || "").localeCompare(a.lc.id || "", undefined, { numeric: true }));
    result.set(partnerCode, lots);
  }

  return result;
}

export function collectPartnerLotMonthOptions(
  partnerLotsMap: Map<string, PartnerCuttingLot[]>,
  currentMonthKey?: string
): string[] {
  const set = new Set<string>();
  if (currentMonthKey && /^\d{4}-\d{2}$/.test(currentMonthKey)) {
    set.add(currentMonthKey);
  }
  for (const lots of partnerLotsMap.values()) {
    for (const lot of lots) {
      if (/^\d{4}-\d{2}$/.test(lot.monthKey)) {
        set.add(lot.monthKey);
      }
    }
  }
  return Array.from(set).sort((a, b) => b.localeCompare(a));
}

export function filterPartnerLotsByMonth(
  lots: PartnerCuttingLot[],
  selectedMonth: string
): PartnerCuttingLot[] {
  if (!selectedMonth || selectedMonth === "all") return lots;
  return lots.filter((l) => l.monthKey === selectedMonth);
}

export function summarizePartnerLots(lots: PartnerCuttingLot[]): PartnerLotSummary {
  let receivingLots = 0;
  let totalQty = 0;
  let completedQty = 0;
  let estimatedAmount = 0;

  for (const lot of lots) {
    if (lot.isReceiving) receivingLots += 1;
    totalQty += lot.tongSL;
    completedQty += lot.hoanThanhSL;
    estimatedAmount += lot.estimatedOutsourceAmount;
  }

  return {
    totalLots: lots.length,
    receivingLots,
    completedLots: lots.length - receivingLots,
    totalQty,
    completedQty,
    estimatedAmount,
  };
}
