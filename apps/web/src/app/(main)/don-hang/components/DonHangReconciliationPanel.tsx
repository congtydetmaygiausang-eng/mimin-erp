"use client";

import React, { useMemo, useState } from "react";
import {
  ArrowLeftRight,
  Calculator,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Coins,
  Factory,
  Layers,
  Scale,
  Wallet,
} from "lucide-react";
import { BrandLogoBadge, BrandLogoIcon } from "@/components/ui/BrandLogoBadge";
import { formatVND, formatVNDShort } from "@/lib/data/real-data";
import type { Order } from "@/components/order-detail/types";
import type { ProductBrandLookup } from "@/components/order-detail/helpers";
import type { KhachHangUI } from "@/lib/data/khach-hang-store";
import type { LenhCat } from "@/lib/data/lenh-cat-store";
import { CO_CHE_MAN_PJ_LABELS } from "@/lib/data/lenh-cat-store";
import type { PhanCongCongDoan } from "@/lib/data/cong-no";
import type { TimeGranularity } from "../don-hang-analytics";
import { computeTwoBrandReconciliation } from "../don-hang-reconciliation";

interface Props {
  orders: Order[];
  lenhCats: LenhCat[];
  phanCongList: PhanCongCongDoan[];
  khList?: KhachHangUI[];
  spList?: ProductBrandLookup[];
  granularity: TimeGranularity;
  year: number;
  month: number;
  specificDate: string | null;
}

export function DonHangReconciliationPanel({
  orders,
  lenhCats,
  phanCongList,
  khList,
  spList,
  granularity,
  year,
  month,
  specificDate,
}: Props) {
  const [expanded, setExpanded] = useState(true);
  const [includeAllTime, setIncludeAllTime] = useState(false);

  const report = useMemo(
    () =>
      computeTwoBrandReconciliation({
        orders,
        lenhCats,
        phanCongList,
        khList,
        spList,
        granularity,
        year,
        month,
        specificDate,
        includeAllTime,
      }),
    [orders, lenhCats, phanCongList, khList, spList, granularity, year, month, specificDate, includeAllTime]
  );

  const { polomimin, manpj, crossSelling, netSettlementManpjOwesPolomimin } = report;

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 sm:p-5 shadow-sm space-y-4 font-sans tabular-nums">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-800 flex items-center justify-center shrink-0">
            <Scale className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white tracking-tight">
              Đối soát Tài chính, Phí ERP (1 SP) &amp; Bán chéo Polomimin ⇄ Man PJ
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Tổng hợp chuẩn giữa Đơn hàng (tách từng SP &amp; Ví nhận tiền), Lệnh cắt (Phí ERP/SP + NVL) và Công nợ công đoạn
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setIncludeAllTime(false)}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition ${
                !includeAllTime
                  ? "bg-white dark:bg-slate-700 text-teal-700 dark:text-teal-300 shadow-xs"
                  : "text-slate-600 dark:text-slate-400"
              }`}
            >
              Theo kỳ đang chọn
            </button>
            <button
              type="button"
              onClick={() => setIncludeAllTime(true)}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition ${
                includeAllTime
                  ? "bg-white dark:bg-slate-700 text-teal-700 dark:text-teal-300 shadow-xs"
                  : "text-slate-600 dark:text-slate-400"
              }`}
            >
              Lũy kế toàn bộ
            </button>
          </div>

          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 transition"
          >
            {expanded ? "Thu gọn" : "Mở đối soát"}
            {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {expanded && (
        <div className="space-y-4">
          {/* Net Settlement Highlight Bar */}
          <div
            className={`rounded-2xl p-4 border flex flex-col lg:flex-row lg:items-center justify-between gap-3 ${
              netSettlementManpjOwesPolomimin > 0
                ? "bg-emerald-50/70 border-emerald-200 dark:bg-emerald-950/20 dark:border-emerald-900"
                : netSettlementManpjOwesPolomimin < 0
                  ? "bg-amber-50/70 border-amber-200 dark:bg-amber-950/20 dark:border-amber-900"
                  : "bg-slate-50 border-slate-200 dark:bg-slate-800/40 dark:border-slate-700"
            }`}
          >
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-center justify-center shrink-0">
                <Calculator className="w-4 h-4 text-teal-700" />
              </div>
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Cân đối cấn trừ công nợ cuối kỳ (Man PJ ⇄ Polomimin)
                </div>
                <div className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white mt-0.5">
                  {netSettlementManpjOwesPolomimin > 0 ? (
                    <span>
                      Man PJ cần chuyển Polomimin:{" "}
                      <span className="text-emerald-700 dark:text-emerald-400">
                        {formatVND(netSettlementManpjOwesPolomimin)}
                      </span>
                    </span>
                  ) : netSettlementManpjOwesPolomimin < 0 ? (
                    <span>
                      Polomimin đang giữ dư trả lại Man PJ:{" "}
                      <span className="text-amber-700 dark:text-amber-400">
                        {formatVND(Math.abs(netSettlementManpjOwesPolomimin))}
                      </span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-teal-700">
                      <CheckCircle2 className="w-5 h-5" /> Đã cân bằng công nợ 0đ
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-1 flex flex-wrap gap-x-3 gap-y-0.5">
                  <span>Phí ERP: <b>+{formatVNDShort(manpj.erpFeeRevenue)}</b></span>
                  <span>NVL &amp; Gia công chi hộ: <b>+{formatVNDShort(manpj.materialCostChiHo + manpj.stageDebtChiHoTotal)}</b></span>
                  <span>Chênh lệch giữ hộ ví tiền: <b>{crossSelling.netCashCustodyManpjOwesPolo >= 0 ? `+${formatVNDShort(crossSelling.netCashCustodyManpjOwesPolo)}` : formatVNDShort(crossSelling.netCashCustodyManpjOwesPolo)}</b></span>
                  <span>Hoa hồng bán chéo ròng: <b>{crossSelling.netCrossCommissionManpjOwesPolo >= 0 ? `+${formatVNDShort(crossSelling.netCrossCommissionManpjOwesPolo)}` : formatVNDShort(crossSelling.netCrossCommissionManpjOwesPolo)}</b></span>
                </div>
              </div>
            </div>
          </div>

          {/* 2-Brand P&L Side by Side */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Polomimin P&L */}
            <div className="rounded-2xl border border-emerald-200/80 dark:border-emerald-900/60 bg-emerald-50/25 dark:bg-emerald-950/10 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                  <BrandLogoIcon thuongHieu="Polomimin" size="md" />
                  Sổ Tài Chính Thực Tế — Polomimin
                </span>
                <span className="px-2 py-0.5 rounded-lg text-[11px] font-bold bg-emerald-100 text-emerald-700">
                  {polomimin.lenhCatCount} lệnh SX nhà
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
                  <div className="text-[11px] text-slate-500">Doanh thu bán hàng</div>
                  <div className="text-base font-extrabold text-emerald-700 mt-0.5">{formatVND(polomimin.orderSalesRevenue)}</div>
                  <div className="text-[10px] text-slate-400">Nợ KH: {formatVNDShort(polomimin.customerReceivables)}</div>
                </div>
                <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
                  <div className="text-[11px] text-slate-500">Thực thu về Ví Polomimin</div>
                  <div className="text-base font-extrabold text-sky-700 mt-0.5">{formatVND(polomimin.collectedInPoloWallet)}</div>
                  <div className="text-[10px] text-slate-400">Không tính tiền giữ hộ Man PJ</div>
                </div>
                <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
                  <div className="text-[11px] text-slate-500">NVL + Cố định SX nhà</div>
                  <div className="text-sm font-bold text-slate-800 dark:text-slate-100 mt-0.5">{formatVND(polomimin.materialCost + polomimin.fixedCost)}</div>
                  <div className="text-[10px] text-slate-400">
                    {polomimin.lenhCatCount === 0
                      ? "0 lệnh SX nhà tạo trong kỳ"
                      : `NVL: ${formatVNDShort(polomimin.materialCost)} · Cố định: ${formatVNDShort(polomimin.fixedCost)}`}
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
                  <div className="text-[11px] text-slate-500">Công nợ gia công Polomimin</div>
                  <div className="text-sm font-bold text-rose-600 mt-0.5">{formatVND(polomimin.stageDebtTotal)}</div>
                  <div className="text-[10px] text-slate-400">Từ công nợ công đoạn · Còn nợ xưởng: {formatVNDShort(polomimin.stageDebtRemain)}</div>
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-emerald-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <div className="font-bold text-slate-700 dark:text-slate-200">Lãi gộp ước tính (DT − NVL − Gia công − Cố định):</div>
                  <div className="text-[10px] text-slate-400">Đối chiếu DT đơn hàng trong kỳ trừ chi phí Lệnh cắt &amp; Gia công cùng kỳ</div>
                </div>
                <span className={`text-sm font-extrabold ${polomimin.estimatedNetMargin >= 0 ? "text-emerald-700" : "text-rose-600"}`}>
                  {formatVND(polomimin.estimatedNetMargin)}
                </span>
              </div>
            </div>

            {/* Man PJ ERP & Pass-through */}
            <div className="rounded-2xl border border-indigo-200/80 dark:border-indigo-900/60 bg-indigo-50/25 dark:bg-indigo-950/10 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                  <BrandLogoIcon thuongHieu="ManPJ" size="md" />
                  Sổ Vận Hành ERP &amp; Đối Soát — Man PJ
                </span>
                <span className="px-2 py-0.5 rounded-lg text-[11px] font-bold bg-indigo-100 text-indigo-700">
                  {manpj.lenhCatCount} lệnh · {manpj.totalUnitsProduced.toLocaleString("vi-VN")} SP
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-emerald-200">
                  <div className="text-[11px] font-semibold text-emerald-700 flex items-center gap-1">
                    <Coins className="w-3.5 h-3.5" /> Phí ERP thực ăn (SL × Phí/SP)
                  </div>
                  <div className="text-base font-extrabold text-emerald-700 mt-0.5">{formatVND(manpj.erpFeeRevenue)}</div>
                  <div className="text-[10px] text-slate-400">Doanh thu dịch vụ ERP thật của anh</div>
                </div>
                <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
                  <div className="text-[11px] text-slate-500">Doanh số hàng Man PJ</div>
                  <div className="text-base font-extrabold text-indigo-700 mt-0.5">{formatVND(manpj.goodsSalesRevenue)}</div>
                  <div className="text-[10px] text-slate-400">Thu ví Man PJ: {formatVNDShort(manpj.collectedInManpjWallet)}</div>
                </div>
                <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
                  <div className="text-[11px] text-slate-500">NVL xuất cho lô Man PJ</div>
                  <div className="text-sm font-bold text-slate-800 dark:text-slate-100 mt-0.5">{formatVND(manpj.materialCostAll)}</div>
                  <div className="text-[10px] text-slate-400">Polo ứng trả thu lại: {formatVNDShort(manpj.materialCostChiHo)}</div>
                </div>
                <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
                  <div className="text-[11px] text-slate-500">Công nợ gia công lô Man PJ</div>
                  <div className="text-sm font-bold text-indigo-700 mt-0.5">{formatVND(manpj.stageDebtTotalAll)}</div>
                  <div className="text-[10px] text-slate-400">
                    Polo ứng trước: {formatVNDShort(manpj.stageDebtChiHoTotal)} · Man PJ tự trả: {formatVNDShort(manpj.stageDebtTinhHoTotal)}
                  </div>
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-indigo-200 flex items-center justify-between text-xs">
                <span className="font-bold text-slate-700 dark:text-slate-200">Tổng phải thu từ SX Man PJ (Phí ERP + Chi hộ):</span>
                <span className="text-sm font-extrabold text-indigo-700">
                  {formatVND(manpj.erpFeeRevenue + manpj.materialCostChiHo + manpj.stageDebtChiHoTotal)}
                </span>
              </div>
            </div>
          </div>

          {/* Cross-Selling & Cash Wallet Matrix */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/30 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ArrowLeftRight className="w-4 h-4 text-violet-600" />
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-800 dark:text-slate-100">
                  Theo dõi Bán chéo 2 chiều &amp; Tiền giữ hộ theo Ví
                </h3>
              </div>
              <span className="text-[11px] text-slate-500">
                {crossSelling.rows.length} đơn có phát sinh bán chéo thương hiệu
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
              <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                <div className="text-[11px] font-semibold text-emerald-700">Team Polomimin bán hàng Man PJ</div>
                <div className="text-base font-extrabold text-slate-900 dark:text-white mt-0.5">
                  {formatVND(crossSelling.poloTeamSoldManpjRevenue)}
                </div>
                <div className="text-[10px] text-slate-500">
                  {crossSelling.poloTeamSoldManpjOrders} đơn · Hoa hồng hưởng: <b className="text-emerald-700">{formatVND(crossSelling.poloTeamCommissionEarned)}</b>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                <div className="text-[11px] font-semibold text-indigo-700">Team Man PJ bán hàng Polomimin</div>
                <div className="text-base font-extrabold text-slate-900 dark:text-white mt-0.5">
                  {formatVND(crossSelling.manpjTeamSoldPoloRevenue)}
                </div>
                <div className="text-[10px] text-slate-500">
                  {crossSelling.manpjTeamSoldPoloOrders} đơn · Hoa hồng trả: <b className="text-indigo-700">{formatVND(crossSelling.manpjTeamCommissionEarned)}</b>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-amber-200">
                <div className="text-[11px] font-semibold text-amber-700 flex items-center gap-1">
                  <Wallet className="w-3.5 h-3.5" /> Ví Polomimin đang giữ hộ Man PJ
                </div>
                <div className="text-base font-extrabold text-amber-700 mt-0.5">
                  {formatVND(crossSelling.poloWalletHeldForManPJ)}
                </div>
                <div className="text-[10px] text-slate-500">Tiền hàng Man PJ khách trả về Ví Polomimin</div>
              </div>

              <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-sky-200">
                <div className="text-[11px] font-semibold text-sky-700 flex items-center gap-1">
                  <Wallet className="w-3.5 h-3.5" /> Ví Man PJ đang giữ hộ Polomimin
                </div>
                <div className="text-base font-extrabold text-sky-700 mt-0.5">
                  {formatVND(crossSelling.manpjWalletHeldForPolo)}
                </div>
                <div className="text-[10px] text-slate-500">Tiền hàng Polomimin khách trả về Ví Man PJ</div>
              </div>
            </div>

            {crossSelling.rows.length > 0 && (
              <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 dark:bg-slate-800 text-[11px] font-bold uppercase text-slate-500 border-b border-slate-200 dark:border-slate-700">
                    <tr>
                      <th className="px-3 py-2">Đơn hàng</th>
                      <th className="px-3 py-2">Sale / Team</th>
                      <th className="px-3 py-2">Chiều bán chéo</th>
                      <th className="px-3 py-2 text-right">Doanh số chéo</th>
                      <th className="px-3 py-2 text-right">Hoa hồng</th>
                      <th className="px-3 py-2 text-right">Ví Polomimin / Ví Man PJ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {crossSelling.rows.map((r, i) => (
                      <tr key={`${r.maDH}-${r.direction}-${i}`} className="hover:bg-slate-50/70">
                        <td className="px-3 py-2 font-bold text-slate-800 dark:text-slate-100">
                          <div>{r.maDH}</div>
                          <div className="text-[10px] font-normal text-slate-400">{r.ngayDat} · {r.khachHang}</div>
                        </td>
                        <td className="px-3 py-2">
                          <div className="font-semibold text-slate-800 dark:text-slate-200">{r.nguoiBan}</div>
                          <BrandLogoBadge thuongHieu={r.thuongHieuNhanSu} size="xs" />
                        </td>
                        <td className="px-3 py-2">
                          <span
                            className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-bold ${
                              r.direction === "polo-sold-manpj"
                                ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                : "bg-indigo-50 text-indigo-700 border border-indigo-200"
                            }`}
                          >
                            {r.direction === "polo-sold-manpj"
                              ? "Sale Polomimin → Hàng Man PJ"
                              : "Sale Man PJ → Hàng Polomimin"}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-right font-bold text-slate-900 dark:text-white">
                          {formatVND(r.crossRevenue)}
                        </td>
                        <td className="px-3 py-2 text-right font-semibold text-violet-700">
                          {formatVND(r.commissionAmount)} ({r.commissionRate}%)
                        </td>
                        <td className="px-3 py-2 text-right text-[11px]">
                          <span className="text-emerald-700 font-semibold">{formatVNDShort(r.paidInPoloWallet)}</span>
                          {" / "}
                          <span className="text-indigo-700 font-semibold">{formatVNDShort(r.paidInManpjWallet)}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Lot-by-lot Man PJ ERP Settlement Table */}
          {manpj.lots.length > 0 && (
            <div className="rounded-2xl border border-indigo-200/80 dark:border-indigo-900/60 overflow-hidden bg-white dark:bg-slate-900">
              <div className="px-4 py-2.5 bg-indigo-50/70 dark:bg-indigo-950/30 border-b border-indigo-100 dark:border-indigo-900 flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-indigo-900 dark:text-indigo-200 inline-flex items-center gap-1.5">
                  <Factory className="w-4 h-4 text-indigo-600" />
                  Bảng kê từng Lệnh cắt Man PJ (Phí ERP 1 SP + NVL + Công nợ gia công)
                </span>
                <span className="text-[11px] text-indigo-700 font-semibold">{manpj.lots.length} lô sản xuất</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 dark:bg-slate-800 text-[11px] font-bold uppercase text-slate-500 border-b border-slate-200 dark:border-slate-700">
                    <tr>
                      <th className="px-3 py-2">Lệnh cắt / SP</th>
                      <th className="px-3 py-2 text-right">SL</th>
                      <th className="px-3 py-2 text-right">Phí ERP/SP</th>
                      <th className="px-3 py-2 text-right">Tiền Phí ERP</th>
                      <th className="px-3 py-2 text-right">Tiền NVL</th>
                      <th className="px-3 py-2 text-right">Công nợ GC</th>
                      <th className="px-3 py-2">Cơ chế</th>
                      <th className="px-3 py-2 text-right">Phải thu Man PJ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {manpj.lots.map((lot) => (
                      <tr key={lot.lenhCatId} className="hover:bg-slate-50/70">
                        <td className="px-3 py-2">
                          <div className="font-bold text-indigo-700">{lot.lenhCatId}</div>
                          <div className="text-[11px] text-slate-600 dark:text-slate-300 truncate max-w-[180px]">
                            [{lot.maSP}] {lot.tenSP}
                          </div>
                        </td>
                        <td className="px-3 py-2 text-right font-bold">{lot.qty.toLocaleString("vi-VN")}</td>
                        <td className="px-3 py-2 text-right">{formatVND(lot.donGiaPhiERP)}</td>
                        <td className="px-3 py-2 text-right font-bold text-emerald-700">{formatVND(lot.erpFeeTotal)}</td>
                        <td className="px-3 py-2 text-right">{formatVND(lot.materialCost)}</td>
                        <td className="px-3 py-2 text-right">
                          <div className="font-semibold">{formatVND(lot.stageDebtTotal)}</div>
                          <div className="text-[10px] text-slate-400">Nợ xưởng: {formatVNDShort(lot.stageDebtRemain)}</div>
                        </td>
                        <td className="px-3 py-2">
                          <span
                            className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              lot.coCheManPJ === "chi-ho-thu-lai"
                                ? "bg-amber-50 text-amber-700 border border-amber-200"
                                : "bg-slate-100 text-slate-600 border border-slate-200"
                            }`}
                          >
                            {CO_CHE_MAN_PJ_LABELS[lot.coCheManPJ]}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-right font-extrabold text-indigo-700">
                          {formatVND(lot.manpjMustPayPolomimin)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
