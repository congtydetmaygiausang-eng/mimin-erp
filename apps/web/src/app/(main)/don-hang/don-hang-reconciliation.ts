import type { Order, OrderItem, ThuongHieuOrder } from "../../../components/order-detail/types";
import {
  calcOrderRevenueTotal,
  detectOrderItemBrand,
  detectThuongHieuOrder,
  normalizeThuongHieuOrder,
  resolveOrderCashCustody,
  splitOrderRevenueByBrand,
  type ProductBrandLookup,
} from "../../../components/order-detail/helpers";
import type { KhachHangUI } from "../../../lib/data/khach-hang-store";
import type { CoCheManPJ, LenhCat } from "../../../lib/data/lenh-cat-store";
import type { PhanCongCongDoan } from "../../../lib/data/cong-no";
import { buildLenhCatLookupMap, resolvePhanCongBrandMeta } from "../../../lib/data/cong-no-brand-utils";
import {
  parseOrderDateParts,
  type TimeGranularity,
} from "./don-hang-analytics";

export interface ManPjLotReconciliationRow {
  lenhCatId: string;
  maSP: string;
  tenSP: string;
  ngayTao: string;
  qty: number;
  donGiaPhiERP: number;
  erpFeeTotal: number;
  materialCost: number;
  stageDebtTotal: number;
  stageDebtPaid: number;
  stageDebtRemain: number;
  coCheManPJ: CoCheManPJ;
  manpjMustPayPolomimin: number;
}

export interface CrossSellingOrderRow {
  maDH: string;
  ngayDat: string;
  khachHang: string;
  nguoiBan: string;
  thuongHieuNhanSu: ThuongHieuOrder;
  direction: "polo-sold-manpj" | "manpj-sold-polo";
  crossRevenue: number;
  commissionRate: number;
  commissionAmount: number;
  paidInPoloWallet: number;
  paidInManpjWallet: number;
}

export interface TwoBrandReconciliationReport {
  polomimin: {
    orderSalesRevenue: number;
    collectedInPoloWallet: number;
    customerReceivables: number;
    lenhCatCount: number;
    materialCost: number;
    fixedCost: number;
    stageDebtTotal: number;
    stageDebtPaid: number;
    stageDebtRemain: number;
    estimatedNetMargin: number;
  };
  manpj: {
    lenhCatCount: number;
    totalUnitsProduced: number;
    erpFeeRevenue: number; // Tiền thực ăn của anh trên từng SP
    materialCostAll: number;
    materialCostChiHo: number;
    stageDebtTotalAll: number;
    stageDebtPaidAll: number;
    stageDebtRemainAll: number;
    stageDebtChiHoTotal: number;
    stageDebtChiHoPaid: number;
    stageDebtChiHoRemain: number;
    stageDebtTinhHoTotal: number;
    goodsSalesRevenue: number;
    collectedInManpjWallet: number;
    lots: ManPjLotReconciliationRow[];
  };
  crossSelling: {
    poloTeamSoldManpjRevenue: number;
    poloTeamSoldManpjOrders: number;
    poloTeamCommissionEarned: number;
    manpjTeamSoldPoloRevenue: number;
    manpjTeamSoldPoloOrders: number;
    manpjTeamCommissionEarned: number;
    poloWalletHeldForManPJ: number; // Hàng ManPJ nhưng thu vào ví Polomimin
    manpjWalletHeldForPolo: number; // Hàng Polomimin nhưng thu vào ví Man PJ
    netCrossCommissionManpjOwesPolo: number;
    netCashCustodyManpjOwesPolo: number;
    rows: CrossSellingOrderRow[];
  };
  /**
   * Tổng công nợ đối soát ròng cuối kỳ (> 0: Man PJ phải chuyển trả Polomimin; < 0: Polomimin đang giữ dư trả lại Man PJ)
   */
  netSettlementManpjOwesPolomimin: number;
}

function matchesScopeDate(
  rawDate: string | undefined,
  granularity: TimeGranularity,
  year: number,
  month: number,
  specificDate?: string | null
): boolean {
  const parsed = parseOrderDateParts(rawDate);
  if (!parsed) return false;
  if (granularity === "day") {
    if (specificDate) return parsed.isoDate === specificDate;
    return parsed.year === year && parsed.month === month;
  }
  return parsed.year === year;
}

function calcLenhMaterialCost(lc: LenhCat): number {
  const cogsVai = Number(lc.bangCOGS?.tongTienVai) || 0;
  const cogsPL = Number(lc.bangCOGS?.tongTienPhuLieu) || 0;
  if (cogsVai > 0 || cogsPL > 0) return cogsVai + cogsPL;

  const qty = Number(lc.tongSLThucTe) || Number(lc.tongSL) || 0;
  const vaiSum = (lc.dsMau || []).reduce((s, m) => {
    const kgAo = (Number(m.slDuKien) || qty / Math.max(1, (lc.dsMau || []).length)) * (Number(m.dinhMuc) || 0);
    const kgQuan = (Number(m.slDuKien) || 0) * (Number(m.dinhMucQuan) || 0);
    return s + kgAo * (Number(m.donGiaVai) || 0) + kgQuan * (Number(m.donGiaVaiQuan) || 0);
  }, 0);
  const plSum = (lc.dsPhuLieu || []).reduce(
    (s, p) => s + (Number(p.soLuong) || 0) * (Number(p.donGia) || 0),
    0
  );
  return Math.round(vaiSum + plSum);
}

/**
 * Computes full two-brand financial reconciliation across Orders, Cutting Orders, and Stage Debt.
 */
export function computeTwoBrandReconciliation(params: {
  orders: Order[];
  lenhCats: LenhCat[];
  phanCongList: PhanCongCongDoan[];
  khList?: KhachHangUI[];
  spList?: ProductBrandLookup[];
  granularity: TimeGranularity;
  year: number;
  month: number;
  specificDate?: string | null;
  includeAllTime?: boolean;
}): TwoBrandReconciliationReport {
  const {
    orders,
    lenhCats,
    phanCongList,
    khList,
    spList,
    granularity,
    year,
    month,
    specificDate,
    includeAllTime = false,
  } = params;

  const inPeriod = (rawDate?: string) =>
    includeAllTime || matchesScopeDate(rawDate, granularity, year, month, specificDate);

  // 1. Orders + Cross-Selling + Cash Custody
  let poloOrderSalesRevenue = 0;
  let manpjGoodsSalesRevenue = 0;
  let poloCustomerPaid = 0;
  let poloCollectedInPoloWallet = 0;
  let manpjCollectedInManpjWallet = 0;

  let poloTeamSoldManpjRevenue = 0;
  let poloTeamSoldManpjOrders = 0;
  let poloTeamCommissionEarned = 0;
  let manpjTeamSoldPoloRevenue = 0;
  let manpjTeamSoldPoloOrders = 0;
  let manpjTeamCommissionEarned = 0;
  let poloWalletHeldForManPJ = 0;
  let manpjWalletHeldForPolo = 0;
  const crossRows: CrossSellingOrderRow[] = [];

  for (const order of orders) {
    if (order.trangThai === "Hủy" || !inPeriod(order.ngayDat)) continue;

    const orderRev = calcOrderRevenueTotal(order);
    const split = splitOrderRevenueByBrand(order, khList, spList);
    const custody = resolveOrderCashCustody(order, khList, spList);
    const orderBrand = detectThuongHieuOrder(order, khList, spList);
    const salesTeam: ThuongHieuOrder =
      normalizeThuongHieuOrder(order.thuongHieuNhanSu) || orderBrand;
    const rate = Math.max(0, Number(order.tyLeHoaHongBanCheo) || 0);

    poloOrderSalesRevenue += split.polomiminRevenue;
    manpjGoodsSalesRevenue += split.manpjRevenue;

    // Allocate total paid on the order proportionally between Polomimin goods vs ManPJ goods
    const totalPaidOnOrder = custody.paidInPolomiminWallet + custody.paidInManpjWallet;
    if (orderRev > 0) {
      const poloSharePaid = Math.round((totalPaidOnOrder * split.polomiminRevenue) / orderRev);
      poloCustomerPaid += poloSharePaid;
    }

    // Track cash custody across wallets vs item ownership
    if (!split.isMixedBrand) {
      if (split.polomiminRevenue > 0) {
        poloCollectedInPoloWallet += custody.paidInPolomiminWallet;
        manpjWalletHeldForPolo += custody.paidInManpjWallet;
      } else {
        manpjCollectedInManpjWallet += custody.paidInManpjWallet;
        poloWalletHeldForManPJ += custody.paidInPolomiminWallet;
      }
    } else if (orderRev > 0) {
      // Proportional allocation of mixed-order cash payments
      const poloRatio = split.polomiminRevenue / orderRev;
      const manpjRatio = split.manpjRevenue / orderRev;
      poloCollectedInPoloWallet += Math.round(custody.paidInPolomiminWallet * poloRatio);
      manpjWalletHeldForPolo += Math.round(custody.paidInManpjWallet * poloRatio);
      manpjCollectedInManpjWallet += Math.round(custody.paidInManpjWallet * manpjRatio);
      poloWalletHeldForManPJ += Math.round(custody.paidInPolomiminWallet * manpjRatio);
    }

    // Cross-selling tracking (Sales team of A sold items of B)
    if (salesTeam === "Polomimin" && split.manpjRevenue > 0) {
      const comm = Math.round((split.manpjRevenue * rate) / 100);
      poloTeamSoldManpjRevenue += split.manpjRevenue;
      poloTeamSoldManpjOrders += 1;
      poloTeamCommissionEarned += comm;
      crossRows.push({
        maDH: order.maDH,
        ngayDat: order.ngayDat,
        khachHang: order.khachHang,
        nguoiBan: order.nguoiBan || "Team Polomimin",
        thuongHieuNhanSu: "Polomimin",
        direction: "polo-sold-manpj",
        crossRevenue: split.manpjRevenue,
        commissionRate: rate,
        commissionAmount: comm,
        paidInPoloWallet: custody.paidInPolomiminWallet,
        paidInManpjWallet: custody.paidInManpjWallet,
      });
    }

    if (salesTeam === "ManPJ" && split.polomiminRevenue > 0) {
      const comm = Math.round((split.polomiminRevenue * rate) / 100);
      manpjTeamSoldPoloRevenue += split.polomiminRevenue;
      manpjTeamSoldPoloOrders += 1;
      manpjTeamCommissionEarned += comm;
      crossRows.push({
        maDH: order.maDH,
        ngayDat: order.ngayDat,
        khachHang: order.khachHang,
        nguoiBan: order.nguoiBan || "Team Man PJ",
        thuongHieuNhanSu: "ManPJ",
        direction: "manpj-sold-polo",
        crossRevenue: split.polomiminRevenue,
        commissionRate: rate,
        commissionAmount: comm,
        paidInPoloWallet: custody.paidInPolomiminWallet,
        paidInManpjWallet: custody.paidInManpjWallet,
      });
    }
  }

  // 2. Cutting Orders + Stage Debt Reconciliation
  const lenhMap = buildLenhCatLookupMap(lenhCats);
  const debtByLenhId = new Map<string, { total: number; paid: number; remain: number }>();

  let poloStageDebtTotal = 0;
  let poloStageDebtPaid = 0;
  let poloStageDebtRemain = 0;
  let manpjStageDebtTotalAll = 0;
  let manpjStageDebtPaidAll = 0;
  let manpjStageDebtRemainAll = 0;
  let manpjStageDebtChiHoTotal = 0;
  let manpjStageDebtChiHoPaid = 0;
  let manpjStageDebtChiHoRemain = 0;
  let manpjStageDebtTinhHoTotal = 0;

  for (const p of phanCongList) {
    const lenhKey = (p.lenhCatId || "").trim().toUpperCase();
    const lc = lenhKey ? lenhMap.get(lenhKey) : undefined;
    if (lc?.daAn) continue;
    const refDate = lc?.ngayTao || lc?.ngayBatDau || p.ngayGiao;
    if (!inPeriod(refDate)) continue;

    const thanhTien = (Number(p.donGiaGiao) || 0) * (Number(p.soLuongGiao) || 0);
    const daTT = Number(p.daThanhToan) || 0;
    const conNo = Math.max(0, thanhTien - daTT);

    const existing = debtByLenhId.get(lenhKey) || { total: 0, paid: 0, remain: 0 };
    existing.total += thanhTien;
    existing.paid += daTT;
    existing.remain += conNo;
    debtByLenhId.set(lenhKey, existing);

    const meta = resolvePhanCongBrandMeta(p, lenhMap);
    if (meta.thuongHieu === "Polomimin") {
      poloStageDebtTotal += thanhTien;
      poloStageDebtPaid += daTT;
      poloStageDebtRemain += conNo;
    } else {
      manpjStageDebtTotalAll += thanhTien;
      manpjStageDebtPaidAll += daTT;
      manpjStageDebtRemainAll += conNo;
      if (meta.coCheManPJ === "chi-ho-thu-lai") {
        manpjStageDebtChiHoTotal += thanhTien;
        manpjStageDebtChiHoPaid += daTT;
        manpjStageDebtChiHoRemain += conNo;
      } else {
        manpjStageDebtTinhHoTotal += thanhTien;
      }
    }
  }

  let poloLenhCatCount = 0;
  let poloMaterialCost = 0;
  let poloFixedCost = 0;

  let manpjLenhCatCount = 0;
  let manpjTotalUnitsProduced = 0;
  let manpjErpFeeRevenue = 0;
  let manpjMaterialCostAll = 0;
  let manpjMaterialCostChiHo = 0;
  const manpjLots: ManPjLotReconciliationRow[] = [];

  for (const lc of lenhCats) {
    if (lc.daAn) continue;
    if (!inPeriod(lc.ngayTao || lc.ngayBatDau)) continue;

    const matCost = calcLenhMaterialCost(lc);
    const fixedCost = Number(lc.bangCOGS?.tongChiPhiCoDinh) || 0;

    if (lc.thuongHieu === "ManPJ") {
      const qty = Number(lc.tongSLThucTe) || Number(lc.tongSL) || 0;
      const unitFee = Number(lc.donGiaPhiERP) || 0;
      const erpFee = qty * unitFee;
      const coChe: CoCheManPJ = lc.coCheManPJ || "tinh-ho-khong-chi";
      const debt = debtByLenhId.get((lc.id || "").trim().toUpperCase()) || {
        total: 0,
        paid: 0,
        remain: 0,
      };
      const mustPay =
        coChe === "chi-ho-thu-lai" ? erpFee + matCost + debt.total : erpFee;

      manpjLenhCatCount += 1;
      manpjTotalUnitsProduced += qty;
      manpjErpFeeRevenue += erpFee;
      manpjMaterialCostAll += matCost;
      if (coChe === "chi-ho-thu-lai") {
        manpjMaterialCostChiHo += matCost;
      }

      manpjLots.push({
        lenhCatId: lc.id,
        maSP: lc.maSP,
        tenSP: lc.tenSP,
        ngayTao: lc.ngayTao || lc.ngayBatDau || "",
        qty,
        donGiaPhiERP: unitFee,
        erpFeeTotal: erpFee,
        materialCost: matCost,
        stageDebtTotal: debt.total,
        stageDebtPaid: debt.paid,
        stageDebtRemain: debt.remain,
        coCheManPJ: coChe,
        manpjMustPayPolomimin: mustPay,
      });
    } else {
      poloLenhCatCount += 1;
      poloMaterialCost += matCost;
      poloFixedCost += fixedCost;
    }
  }

  const netCrossCommissionManpjOwesPolo = poloTeamCommissionEarned - manpjTeamCommissionEarned;
  const netCashCustodyManpjOwesPolo = manpjWalletHeldForPolo - poloWalletHeldForManPJ;
  const netSettlementManpjOwesPolomimin =
    manpjErpFeeRevenue +
    manpjMaterialCostChiHo +
    manpjStageDebtChiHoTotal +
    netCashCustodyManpjOwesPolo +
    netCrossCommissionManpjOwesPolo;

  return {
    polomimin: {
      orderSalesRevenue: poloOrderSalesRevenue,
      collectedInPoloWallet: poloCollectedInPoloWallet,
      customerReceivables: Math.max(0, poloOrderSalesRevenue - poloCustomerPaid),
      lenhCatCount: poloLenhCatCount,
      materialCost: poloMaterialCost,
      fixedCost: poloFixedCost,
      stageDebtTotal: poloStageDebtTotal,
      stageDebtPaid: poloStageDebtPaid,
      stageDebtRemain: poloStageDebtRemain,
      estimatedNetMargin:
        poloOrderSalesRevenue - poloMaterialCost - poloStageDebtTotal - poloFixedCost,
    },
    manpj: {
      lenhCatCount: manpjLenhCatCount,
      totalUnitsProduced: manpjTotalUnitsProduced,
      erpFeeRevenue: manpjErpFeeRevenue,
      materialCostAll: manpjMaterialCostAll,
      materialCostChiHo: manpjMaterialCostChiHo,
      stageDebtTotalAll: manpjStageDebtTotalAll,
      stageDebtPaidAll: manpjStageDebtPaidAll,
      stageDebtRemainAll: manpjStageDebtRemainAll,
      stageDebtChiHoTotal: manpjStageDebtChiHoTotal,
      stageDebtChiHoPaid: manpjStageDebtChiHoPaid,
      stageDebtChiHoRemain: manpjStageDebtChiHoRemain,
      stageDebtTinhHoTotal: manpjStageDebtTinhHoTotal,
      goodsSalesRevenue: manpjGoodsSalesRevenue,
      collectedInManpjWallet: manpjCollectedInManpjWallet,
      lots: manpjLots,
    },
    crossSelling: {
      poloTeamSoldManpjRevenue,
      poloTeamSoldManpjOrders,
      poloTeamCommissionEarned,
      manpjTeamSoldPoloRevenue,
      manpjTeamSoldPoloOrders,
      manpjTeamCommissionEarned,
      poloWalletHeldForManPJ,
      manpjWalletHeldForPolo,
      netCrossCommissionManpjOwesPolo,
      netCashCustodyManpjOwesPolo,
      rows: crossRows,
    },
    netSettlementManpjOwesPolomimin,
  };
}
