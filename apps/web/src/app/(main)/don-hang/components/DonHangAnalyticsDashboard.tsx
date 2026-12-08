"use client";

import React, { useState } from "react";
import {
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  Calendar,
  ChevronDown,
  ChevronUp,
  DollarSign,
  Layers,
  ShoppingCart,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { BrandLogoIcon } from "@/components/ui/BrandLogoBadge";
import { formatVND, formatVNDShort } from "@/lib/data/real-data";
import type {
  BrandFilterMode,
  DashboardAnalyticsResult,
  DonutBreakdownMode,
  ParsedOrderDate,
  TimeGranularity,
  TimeSeriesPoint,
} from "../don-hang-analytics";
import { parseOrderDateParts } from "../don-hang-analytics";
import {
  RevenueColumnChartCard,
  RevenueDonutChartCard,
  TopRankingChartCard,
} from "./DonHangAnalyticsCharts";

interface DonHangAnalyticsDashboardProps {
  analytics: DashboardAnalyticsResult;
  brandFilter: BrandFilterMode;
  onChangeBrandFilter: (brand: BrandFilterMode) => void;
  granularity: TimeGranularity;
  onChangeGranularity: (g: TimeGranularity) => void;
  year: number;
  onChangeYear: (year: number) => void;
  month: number;
  onChangeMonth: (month: number) => void;
  specificDate: string | null;
  onChangeSpecificDate: (date: string | null) => void;
  donutMode: DonutBreakdownMode;
  onChangeDonutMode: (mode: DonutBreakdownMode) => void;
  latestPeriodForBrand?: ParsedOrderDate | null;
  hasAnyBrandOrdersInPeriod?: boolean;
}

const MONTH_OPTIONS = Array.from({ length: 12 }, (_, idx) => ({
  value: idx + 1,
  label: `Tháng ${idx + 1}`,
}));

export function DonHangAnalyticsDashboard({
  analytics,
  brandFilter,
  onChangeBrandFilter,
  granularity,
  onChangeGranularity,
  year,
  onChangeYear,
  month,
  onChangeMonth,
  specificDate,
  onChangeSpecificDate,
  donutMode,
  onChangeDonutMode,
  latestPeriodForBrand,
  hasAnyBrandOrdersInPeriod = false,
}: DonHangAnalyticsDashboardProps) {
  const [chartsExpanded, setChartsExpanded] = useState(true);
  const nowDate = new Date();
  const currentYearNow = nowDate.getFullYear();
  const currentMonthNow = nowDate.getMonth() + 1;
  const isViewingCurrentMonth =
    granularity === "day" &&
    year === currentYearNow &&
    month === currentMonthNow &&
    specificDate === null;

  const {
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
  } = analytics;

  const totalCombinedRev = combinedAllTimeSummary.revenue;
  const poloSharePct =
    totalCombinedRev > 0
      ? Math.round((polomiminSummary.revenue / totalCombinedRev) * 100)
      : 0;
  const manpjSharePct = totalCombinedRev > 0 ? 100 - poloSharePct : 0;

  const periodLabel =
    granularity === "day" && specificDate
      ? (() => {
          const parsed = parseOrderDateParts(specificDate);
          return parsed
            ? `Ngày ${String(parsed.day).padStart(2, "0")}/${String(parsed.month).padStart(2, "0")}/${parsed.year}`
            : specificDate;
        })()
      : granularity === "day"
        ? `Tháng ${String(month).padStart(2, "0")}/${year}`
        : granularity === "month"
          ? `Năm ${year}`
          : "Tất cả các năm";

  const handleBarSelect = (pt: TimeSeriesPoint) => {
    if (granularity === "day") {
      onChangeSpecificDate(specificDate === pt.key ? null : pt.key);
      return;
    }
    if (granularity === "month") {
      const m = Number(pt.key.split("-")[1]);
      if (m >= 1 && m <= 12) {
        onChangeMonth(m);
        onChangeSpecificDate(null);
        onChangeGranularity("day");
      }
      return;
    }
    const y = Number(pt.key);
    if (Number.isFinite(y)) {
      onChangeYear(y);
      onChangeSpecificDate(null);
      onChangeGranularity("month");
    }
  };

  return (
    <div className="space-y-4 font-sans tabular-nums">
      {/* 1. PHÂN TÁCH THƯƠNG HIỆU RÕ RÀNG: POLOMIMIN vs MAN PJ */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <span className="w-7 h-7 rounded-xl bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 border border-teal-100 dark:border-teal-900 flex items-center justify-center">
              <Layers className="w-4 h-4" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white tracking-tight">
                Phân tách doanh thu theo thương hiệu
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Chọn từng thương hiệu để xem đúng doanh số thực tế (tránh cộng gộp Polomimin tự SX với Man PJ)
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setChartsExpanded((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 text-xs font-semibold text-slate-700 dark:text-slate-200 transition"
          >
            <BarChart3 className="w-3.5 h-3.5 text-indigo-600" />
            {chartsExpanded ? "Thu gọn biểu đồ" : "Mở biểu đồ Seller"}
            {chartsExpanded ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {/* Card 1: Polomimin */}
          <button
            type="button"
            onClick={() => {
              onChangeBrandFilter("Polomimin");
              if (donutMode === "auto") onChangeDonutMode("auto");
            }}
            className={`text-left p-4 rounded-2xl border-2 transition relative overflow-hidden ${
              brandFilter === "Polomimin"
                ? "border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/30 shadow-sm"
                : "border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-emerald-300"
            }`}
          >
            <div className="flex items-center justify-between gap-2 mb-2">
              <div className="flex items-center gap-2 min-w-0">
                <BrandLogoIcon thuongHieu="Polomimin" size="md" />
                <div className="min-w-0">
                  <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
                    Polomimin
                  </div>
                  <div className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                    Tự sản xuất từ gốc & bán
                  </div>
                </div>
              </div>
              <span className="px-2 py-0.5 rounded-lg text-[11px] font-bold bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300">
                {polomiminSummary.orderCount} đơn ({poloSharePct}%)
              </span>
            </div>

            <div
              className="text-2xl font-extrabold text-emerald-700 dark:text-emerald-400 tracking-tight"
              title={formatVND(polomiminSummary.revenue)}
            >
              {formatVNDShort(polomiminSummary.revenue)}
            </div>
            <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-400">
              <span>Đã thu: <strong className="text-slate-800 dark:text-slate-200">{formatVNDShort(polomiminSummary.paid)}</strong></span>
              <span>Còn nợ: <strong className="text-amber-600">{formatVNDShort(polomiminSummary.debt)}</strong></span>
            </div>
          </button>

          {/* Card 2: Man PJ */}
          <button
            type="button"
            onClick={() => onChangeBrandFilter("ManPJ")}
            className={`text-left p-4 rounded-2xl border-2 transition relative overflow-hidden ${
              brandFilter === "ManPJ"
                ? "border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/30 shadow-sm"
                : "border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-indigo-300"
            }`}
          >
            <div className="flex items-center justify-between gap-2 mb-2">
              <div className="flex items-center gap-2 min-w-0">
                <BrandLogoIcon thuongHieu="ManPJ" size="md" />
                <div className="min-w-0">
                  <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
                    Man PJ
                  </div>
                  <div className="text-[11px] font-medium text-indigo-700 dark:text-indigo-400">
                    Đơn vận hành ERP cho Man PJ
                  </div>
                </div>
              </div>
              <span className="px-2 py-0.5 rounded-lg text-[11px] font-bold bg-indigo-100 dark:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300">
                {manpjSummary.orderCount} đơn ({manpjSharePct}%)
              </span>
            </div>

            <div
              className="text-2xl font-extrabold text-indigo-700 dark:text-indigo-400 tracking-tight"
              title={formatVND(manpjSummary.revenue)}
            >
              {formatVNDShort(manpjSummary.revenue)}
            </div>
            <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-400">
              <span>Đã thu: <strong className="text-slate-800 dark:text-slate-200">{formatVNDShort(manpjSummary.paid)}</strong></span>
              <span>Còn nợ: <strong className="text-amber-600">{formatVNDShort(manpjSummary.debt)}</strong></span>
            </div>
          </button>

          {/* Card 3: Comparison */}
          <button
            type="button"
            onClick={() => onChangeBrandFilter("all")}
            className={`text-left p-4 rounded-2xl border-2 transition relative overflow-hidden ${
              brandFilter === "all"
                ? "border-slate-800 dark:border-slate-200 bg-slate-50 dark:bg-slate-800/80 shadow-sm"
                : "border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-400"
            }`}
          >
            <div className="flex items-center justify-between gap-2 mb-2">
              <div className="min-w-0">
                <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
                  So sánh 2 thương hiệu
                </div>
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Tổng quy mô đơn hàng toàn ERP
                </div>
              </div>
              <span className="px-2 py-0.5 rounded-lg text-[11px] font-bold bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200">
                {combinedAllTimeSummary.orderCount} đơn
              </span>
            </div>

            <div
              className="text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight"
              title={formatVND(combinedAllTimeSummary.revenue)}
            >
              {formatVNDShort(combinedAllTimeSummary.revenue)}
            </div>
            {/* Visual split bar */}
            <div className="mt-2 w-full h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden flex">
              <div
                style={{ width: `${poloSharePct}%` }}
                className="h-full bg-emerald-500 transition-all"
                title={`Polomimin: ${poloSharePct}%`}
              />
              <div
                style={{ width: `${manpjSharePct}%` }}
                className="h-full bg-indigo-500 transition-all"
                title={`Man PJ: ${manpjSharePct}%`}
              />
            </div>
          </button>
        </div>
      </div>

      {/* 2. BỘ LỌC THỜI GIAN (NGÀY / THÁNG / NĂM) & KPI TRONG KỲ */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 shadow-sm space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* Granularity switcher */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-slate-300 mr-1">
              <Calendar className="w-4 h-4 text-teal-600" /> Kỳ thống kê:
            </span>
            <div className="inline-flex bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
              {([
                { id: "day" as const, label: "Theo Ngày" },
                { id: "month" as const, label: "Theo Tháng" },
                { id: "year" as const, label: "Theo Năm" },
              ]).map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => {
                    onChangeGranularity(g.id);
                    if (g.id !== "day") onChangeSpecificDate(null);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                    granularity === g.id
                      ? "bg-white dark:bg-slate-700 text-teal-700 dark:text-teal-300 shadow-xs"
                      : "text-slate-600 dark:text-slate-400 hover:text-slate-900"
                  }`}
                >
                  {g.label}
                </button>
              ))}
            </div>
          </div>

          {/* Specific Month / Year / Exact Date Pickers */}
          <div className="flex flex-wrap items-center gap-2">
            {granularity === "day" && (
              <>
                <select
                  aria-label="Chọn tháng"
                  value={month}
                  onChange={(e) => {
                    onChangeMonth(Number(e.target.value));
                    onChangeSpecificDate(null);
                  }}
                  className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100 outline-none focus:ring-2 focus:ring-teal-500"
                >
                  {MONTH_OPTIONS.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </>
            )}

            <select
              aria-label="Chọn năm"
              value={year}
              onChange={(e) => {
                onChangeYear(Number(e.target.value));
                onChangeSpecificDate(null);
              }}
              className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100 outline-none focus:ring-2 focus:ring-teal-500"
            >
              {availableYears.map((y) => (
                <option key={y} value={y}>
                  Năm {y}
                </option>
              ))}
            </select>

            {granularity === "day" && (
              <div className="flex items-center gap-1.5">
                <input
                  type="date"
                  aria-label="Lọc chính xác theo ngày"
                  value={specificDate || ""}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (!val) {
                      onChangeSpecificDate(null);
                      return;
                    }
                    const parsed = parseOrderDateParts(val);
                    if (parsed) {
                      onChangeYear(parsed.year);
                      onChangeMonth(parsed.month);
                      onChangeSpecificDate(parsed.isoDate);
                    }
                  }}
                  className="px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100 outline-none focus:ring-2 focus:ring-teal-500"
                />
                {specificDate && (
                  <button
                    type="button"
                    onClick={() => onChangeSpecificDate(null)}
                    className="px-2.5 py-1.5 rounded-xl bg-amber-50 text-amber-700 border border-amber-200 text-xs font-semibold hover:bg-amber-100 transition"
                  >
                    Cả tháng {month}
                  </button>
                )}
              </div>
            )}

            {!isViewingCurrentMonth && (
              <button
                type="button"
                onClick={() => {
                  onChangeGranularity("day");
                  onChangeYear(currentYearNow);
                  onChangeMonth(currentMonthNow);
                  onChangeSpecificDate(null);
                }}
                className="px-2.5 py-1.5 rounded-xl bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-800 text-xs font-bold hover:bg-teal-100 transition"
              >
                Tháng hiện tại (T{currentMonthNow}/{currentYearNow})
              </button>
            )}
          </div>
        </div>

        {periodSummary.orderCount === 0 && (latestPeriodForBrand || hasAnyBrandOrdersInPeriod) && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-amber-50/80 dark:bg-amber-950/25 border border-amber-200/80 dark:border-amber-800/70 text-xs text-amber-900 dark:text-amber-200">
            <span>
              {brandFilter === "Polomimin"
                ? "Polomimin"
                : brandFilter === "ManPJ"
                  ? "Man PJ"
                  : "ERP"}{" "}
              chưa phát sinh đơn trong <b>{periodLabel}</b> (danh sách đơn mới nhất vẫn hiển thị đầy đủ bên dưới).
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {hasAnyBrandOrdersInPeriod && brandFilter !== "all" && (
                <button
                  type="button"
                  onClick={() => onChangeBrandFilter("all")}
                  className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 border border-amber-300 dark:border-amber-700 font-bold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 transition"
                >
                  Xem 2 thương hiệu trong {periodLabel}
                </button>
              )}
              {latestPeriodForBrand &&
                (latestPeriodForBrand.year !== year || latestPeriodForBrand.month !== month) && (
                  <button
                    type="button"
                    onClick={() => {
                      onChangeGranularity("day");
                      onChangeYear(latestPeriodForBrand.year);
                      onChangeMonth(latestPeriodForBrand.month);
                      onChangeSpecificDate(null);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-bold transition"
                  >
                    Xem kỳ gần nhất có đơn: T{String(latestPeriodForBrand.month).padStart(2, "0")}/{latestPeriodForBrand.year} →
                  </button>
                )}
            </div>
          </div>
        )}

        {/* Period KPI Strip (Clean Vải Thành Phẩm cards) */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="p-3.5 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                Doanh thu ({periodLabel})
              </span>
              <TrendingUp className="w-4 h-4 text-emerald-600" />
            </div>
            <div
              className="text-xl sm:text-2xl font-extrabold text-emerald-600 dark:text-emerald-400"
              title={formatVND(periodSummary.revenue)}
            >
              {formatVNDShort(periodSummary.revenue)}
            </div>
            <div className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-500">
              {growthPercent !== null ? (
                <span
                  className={`inline-flex items-center gap-0.5 font-bold ${
                    growthPercent >= 0 ? "text-emerald-600" : "text-rose-600"
                  }`}
                >
                  {growthPercent >= 0 ? (
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  ) : (
                    <ArrowDownRight className="w-3.5 h-3.5" />
                  )}
                  {growthPercent >= 0 ? `+${growthPercent}%` : `${growthPercent}%`} vs kỳ trước ({formatVNDShort(previousPeriodRevenue)})
                </span>
              ) : (
                <span>
                  {brandFilter === "Polomimin"
                    ? "Chỉ tính đơn Polomimin hợp lệ"
                    : brandFilter === "ManPJ"
                      ? "Chỉ tính đơn Man PJ hợp lệ"
                      : "Tổng cả 2 thương hiệu"}
                </span>
              )}
            </div>
          </div>

          <div className="p-3.5 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-sky-700 dark:text-sky-400">
                Đã thu thực tế
              </span>
              <Wallet className="w-4 h-4 text-sky-600" />
            </div>
            <div
              className="text-xl sm:text-2xl font-extrabold text-sky-600 dark:text-sky-400"
              title={formatVND(periodSummary.paid)}
            >
              {formatVNDShort(periodSummary.paid)}
            </div>
            <div className="mt-1.5 flex items-center gap-2">
              <div className="flex-1 h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                <div
                  className="h-full bg-sky-500 rounded-full"
                  style={{ width: `${periodSummary.collectionRate}%` }}
                />
              </div>
              <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                {periodSummary.collectionRate}%
              </span>
            </div>
          </div>

          <div className="p-3.5 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400">
                Công nợ còn thiếu
              </span>
              <DollarSign className="w-4 h-4 text-amber-600" />
            </div>
            <div
              className="text-xl sm:text-2xl font-extrabold text-amber-600 dark:text-amber-400"
              title={formatVND(periodSummary.debt)}
            >
              {formatVNDShort(periodSummary.debt)}
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              {periodSummary.unpaidOrderCount > 0
                ? `${periodSummary.unpaidOrderCount} đơn chưa thu đủ`
                : "Đã thu đủ 100% trong kỳ"}
            </div>
          </div>

          <div className="p-3.5 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                Đơn hàng & TB/đơn
              </span>
              <ShoppingCart className="w-4 h-4 text-slate-600" />
            </div>
            <div className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white">
              {periodSummary.orderCount} <span className="text-xs font-semibold text-slate-500">đơn</span>
            </div>
            <div className="mt-1 text-[11px] text-slate-500 truncate">
              TB: <strong className="text-slate-700 dark:text-slate-300">{formatVNDShort(periodSummary.avgOrderValue)}</strong> • {periodSummary.totalQty.toLocaleString("vi-VN")} SP
            </div>
          </div>
        </div>
      </div>

      {/* 3. TIKTOK SHOP SELLER STYLE CHARTS */}
      {chartsExpanded && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
            <div className="xl:col-span-5">
              <RevenueDonutChartCard
                title={donutTitle}
                slices={donutSlices}
                totalRevenue={periodSummary.revenue}
                brandFilter={brandFilter}
                donutMode={donutMode}
                onChangeDonutMode={onChangeDonutMode}
              />
            </div>
            <div className="xl:col-span-7">
              <RevenueColumnChartCard
                series={series}
                granularity={granularity}
                brandFilter={brandFilter}
                selectedKey={specificDate}
                onSelectBar={handleBarSelect}
                periodLabel={periodLabel}
              />
            </div>
          </div>

          <TopRankingChartCard
            topCustomers={topCustomers}
            topProducts={topProducts}
            brandFilter={brandFilter}
          />
        </div>
      )}
    </div>
  );
}
