"use client";

import React, { useMemo, useState } from "react";
import { formatVND, formatVNDShort } from "@/lib/data/real-data";
import type {
  BrandFilterMode,
  DonutBreakdownMode,
  DonutSlice,
  TimeGranularity,
  TimeSeriesPoint,
  TopRankingItem,
} from "../don-hang-analytics";
import { BRAND_CHART_COLORS } from "../don-hang-analytics";

interface DonutChartCardProps {
  title: string;
  slices: DonutSlice[];
  totalRevenue: number;
  brandFilter: BrandFilterMode;
  donutMode: DonutBreakdownMode;
  onChangeDonutMode: (mode: DonutBreakdownMode) => void;
}

/**
 * TikTok Shop Seller-style Donut chart with callout labels, bottom legend,
 * and interactive slice inspection.
 */
export function RevenueDonutChartCard({
  title,
  slices,
  totalRevenue,
  brandFilter,
  donutMode,
  onChangeDonutMode,
}: DonutChartCardProps) {
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const arcGeometry = useMemo(() => {
    const cx = 110;
    const cy = 110;
    const outerR = 78;
    const innerR = 46;
    const total = slices.reduce((s, item) => s + item.value, 0);
    if (total <= 0) return [];

    let startAngle = -Math.PI / 2;
    return slices.map((slice) => {
      const ratio = slice.value / total;
      const sweep = ratio * Math.PI * 2;
      const endAngle = startAngle + sweep;
      const midAngle = startAngle + sweep / 2;

      const x1 = cx + outerR * Math.cos(startAngle);
      const y1 = cy + outerR * Math.sin(startAngle);
      const x2 = cx + outerR * Math.cos(endAngle);
      const y2 = cy + outerR * Math.sin(endAngle);
      const x3 = cx + innerR * Math.cos(endAngle);
      const y3 = cy + innerR * Math.sin(endAngle);
      const x4 = cx + innerR * Math.cos(startAngle);
      const y4 = cy + innerR * Math.sin(startAngle);

      const largeArc = sweep > Math.PI ? 1 : 0;

      // Single 100% slice cannot be represented by a single SVG arc with identical start/end
      const d =
        slices.length === 1 || sweep >= Math.PI * 1.999
          ? [
              `M ${cx} ${cy - outerR}`,
              `A ${outerR} ${outerR} 0 1 1 ${cx} ${cy + outerR}`,
              `A ${outerR} ${outerR} 0 1 1 ${cx} ${cy - outerR}`,
              `M ${cx} ${cy - innerR}`,
              `A ${innerR} ${innerR} 0 1 0 ${cx} ${cy + innerR}`,
              `A ${innerR} ${innerR} 0 1 0 ${cx} ${cy - innerR}`,
              "Z",
            ].join(" ")
          : [
              `M ${x1.toFixed(2)} ${y1.toFixed(2)}`,
              `A ${outerR} ${outerR} 0 ${largeArc} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`,
              `L ${x3.toFixed(2)} ${y3.toFixed(2)}`,
              `A ${innerR} ${innerR} 0 ${largeArc} 0 ${x4.toFixed(2)} ${y4.toFixed(2)}`,
              "Z",
            ].join(" ");

      const lx = cx + (outerR + 18) * Math.cos(midAngle);
      const ly = cy + (outerR + 18) * Math.sin(midAngle);

      startAngle = endAngle;
      return { slice, d, lx, ly, ratio };
    });
  }, [slices]);

  const activeSlice = slices.find((s) => s.id === hoveredId) || null;

  const modeOptions: Array<{ id: DonutBreakdownMode; label: string }> =
    brandFilter === "all"
      ? [
          { id: "auto", label: "Thương hiệu" },
          { id: "tep", label: "Tệp KH" },
          { id: "payment", label: "Dòng tiền" },
          { id: "channel", label: "Loại đơn" },
        ]
      : [
          { id: "auto", label: "Tệp KH" },
          { id: "payment", label: "Dòng tiền" },
          { id: "channel", label: "Loại đơn" },
        ];

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 sm:p-5 shadow-sm flex flex-col justify-between">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white tracking-tight">
            {title}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Cơ cấu tỷ trọng theo doanh thu kỳ đang chọn
          </p>
        </div>
        <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
          {modeOptions.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => onChangeDonutMode(m.id)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition ${
                donutMode === m.id
                  ? "bg-white dark:bg-slate-700 text-indigo-700 dark:text-indigo-300 shadow-xs"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900"
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      {slices.length === 0 ? (
        <div className="h-56 flex flex-col items-center justify-center text-slate-400 text-xs">
          <div className="w-24 h-24 rounded-full border-8 border-slate-100 dark:border-slate-800 mb-2" />
          Chưa có dữ liệu doanh thu trong kỳ này
        </div>
      ) : (
        <div className="flex flex-col sm:flex-row items-center gap-4 my-auto">
          <div className="relative shrink-0">
            <svg
              viewBox="0 0 220 220"
              className="w-48 h-48 sm:w-52 sm:h-52 overflow-visible"
              role="img"
              aria-label={title}
            >
              {arcGeometry.map(({ slice, d, lx, ly }) => {
                const isHovered = hoveredId === slice.id;
                const dimmed = hoveredId !== null && !isHovered;
                return (
                  <g
                    key={slice.id}
                    onMouseEnter={() => setHoveredId(slice.id)}
                    onMouseLeave={() => setHoveredId(null)}
                    className="cursor-pointer transition-opacity"
                    style={{ opacity: dimmed ? 0.45 : 1 }}
                  >
                    <path
                      d={d}
                      fill={slice.color}
                      stroke="#ffffff"
                      strokeWidth={2}
                      transform={isHovered ? "scale(1.03)" : undefined}
                      style={{ transformOrigin: "110px 110px", transition: "transform 150ms ease" }}
                    />
                    {slice.percent >= 5 && (
                      <text
                        x={lx}
                        y={ly}
                        textAnchor={lx >= 110 ? "start" : "end"}
                        dominantBaseline="middle"
                        className="fill-slate-800 dark:fill-slate-200 text-[11px] font-bold tabular-nums pointer-events-none"
                      >
                        {slice.percent}%
                      </text>
                    )}
                  </g>
                );
              })}

              {/* Center Metric */}
              <text
                x="110"
                y="102"
                textAnchor="middle"
                className="fill-slate-400 text-[10px] font-semibold uppercase tracking-wider"
              >
                {activeSlice ? `${activeSlice.percent}%` : "Tổng kỳ"}
              </text>
              <text
                x="110"
                y="121"
                textAnchor="middle"
                className="fill-slate-900 dark:fill-white text-[14px] font-extrabold tabular-nums"
              >
                {formatVNDShort(activeSlice ? activeSlice.value : totalRevenue)}
              </text>
            </svg>
          </div>

          {/* Crisp Legend List */}
          <div className="flex-1 w-full space-y-2">
            {slices.map((s) => (
              <div
                key={s.id}
                onMouseEnter={() => setHoveredId(s.id)}
                onMouseLeave={() => setHoveredId(null)}
                className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border transition cursor-pointer ${
                  hoveredId === s.id
                    ? "border-indigo-300 bg-indigo-50/50 dark:bg-indigo-950/30"
                    : "border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40"
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: s.color }}
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                      {s.label}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      {s.orderCount} đơn
                    </div>
                  </div>
                </div>
                <div className="text-right shrink-0 tabular-nums">
                  <div className="text-xs font-bold text-slate-900 dark:text-white">
                    {formatVNDShort(s.value)}
                  </div>
                  <div className="text-[11px] font-semibold text-slate-500">
                    {s.percent}%
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

interface ColumnChartCardProps {
  series: TimeSeriesPoint[];
  granularity: TimeGranularity;
  brandFilter: BrandFilterMode;
  selectedKey?: string | null;
  onSelectBar?: (point: TimeSeriesPoint) => void;
  periodLabel: string;
}

/** Format compact million/billion label above vertical bars */
function formatAxisMoney(val: number): string {
  if (val <= 0) return "0";
  if (val >= 1_000_000_000) {
    const b = val / 1_000_000_000;
    return `${b >= 10 ? b.toFixed(0) : b.toFixed(1).replace(/\.0$/, "")}tỷ`;
  }
  if (val >= 1_000_000) {
    const m = val / 1_000_000;
    return `${m >= 100 ? m.toFixed(0) : m.toFixed(1).replace(/\.0$/, "")}tr`;
  }
  return `${Math.round(val / 1000)}k`;
}

/**
 * TikTok Shop Seller-style vertical column chart with gridlines,
 * value labels above bars, stacked brand comparison mode, and hover details.
 */
export function RevenueColumnChartCard({
  series,
  granularity,
  brandFilter,
  selectedKey,
  onSelectBar,
  periodLabel,
}: ColumnChartCardProps) {
  const [hoveredPoint, setHoveredPoint] = useState<TimeSeriesPoint | null>(null);

  const maxVal = useMemo(() => {
    const peak = Math.max(...series.map((p) => p.revenue), 0);
    if (peak <= 0) return 10_000_000;
    // Round up cleanly so top bar has breathing room for value label
    return peak * 1.18;
  }, [series]);

  const yTicks = useMemo(() => {
    return [1, 0.75, 0.5, 0.25, 0].map((ratio) => Math.round(maxVal * ratio));
  }, [maxVal]);

  const barAccent =
    brandFilter === "Polomimin"
      ? BRAND_CHART_COLORS.Polomimin
      : brandFilter === "ManPJ"
        ? BRAND_CHART_COLORS.ManPJ
        : "#5b4ef0";

  const chartTitle =
    granularity === "day"
      ? `Doanh thu từng ngày (${periodLabel})`
      : granularity === "month"
        ? `Doanh thu 12 tháng (${periodLabel})`
        : "Doanh thu qua các năm";

  const displayedHover = hoveredPoint || series.find((p) => p.key === selectedKey) || null;

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 sm:p-5 shadow-sm flex flex-col justify-between">
      <div className="flex flex-wrap items-start justify-between gap-2 mb-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white tracking-tight">
            {chartTitle}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {displayedHover ? (
              <span>
                <strong className="text-slate-800 dark:text-slate-200">{displayedHover.fullLabel}:</strong>{" "}
                Doanh thu <strong className="text-emerald-600 tabular-nums">{formatVND(displayedHover.revenue)}</strong>
                {" • "}Đã thu <strong className="text-sky-600 tabular-nums">{formatVNDShort(displayedHover.paid)}</strong>
                {" • "}Nợ <strong className="text-amber-600 tabular-nums">{formatVNDShort(displayedHover.debt)}</strong>
                {" "}({displayedHover.orderCount} đơn)
              </span>
            ) : (
              <span>Rê chuột hoặc chạm vào cột để xem chi tiết • Bấm cột để lọc ngày/tháng</span>
            )}
          </p>
        </div>

        {/* Legend */}
        <div className="flex items-center gap-3 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
          {brandFilter === "all" ? (
            <>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-emerald-600" /> Polomimin
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-indigo-600" /> Man PJ
              </span>
            </>
          ) : (
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: barAccent }} />
              {brandFilter === "Polomimin" ? "Doanh thu Polomimin" : "Doanh thu Man PJ"}
            </span>
          )}
        </div>
      </div>

      {/* Column Chart Area (horizontal scroll on narrow mobile when 30+ daily columns) */}
      <div className="overflow-x-auto pb-1">
        <div className={series.length > 14 ? "min-w-[660px]" : "min-w-full"}>
          <div className="relative h-56 flex">
            {/* Y Axis */}
            <div className="w-12 shrink-0 flex flex-col justify-between text-right pr-2 text-[10px] font-medium text-slate-400 tabular-nums py-1">
              {yTicks.map((t, idx) => (
                <span key={idx}>{formatAxisMoney(t)}</span>
              ))}
            </div>

            {/* Gridlines + Columns */}
            <div className="relative flex-1 flex flex-col justify-end border-b border-slate-200 dark:border-slate-700">
              {/* Background gridlines */}
              <div className="absolute inset-0 flex flex-col justify-between pointer-events-none py-1">
                {yTicks.map((_, idx) => (
                  <div
                    key={idx}
                    className={`w-full border-t ${
                      idx === yTicks.length - 1
                        ? "border-transparent"
                        : "border-dashed border-slate-100 dark:border-slate-800"
                    }`}
                  />
                ))}
              </div>

              {/* Bars */}
              <div className="relative z-10 flex items-end justify-between gap-1 sm:gap-1.5 h-full pt-5 px-1">
                {series.map((pt) => {
                  const totalPct = maxVal > 0 ? Math.min(100, (pt.revenue / maxVal) * 100) : 0;
                  const poloPct = pt.revenue > 0 ? (pt.polomiminRevenue / pt.revenue) * 100 : 0;
                  const manpjPct = pt.revenue > 0 ? (pt.manpjRevenue / pt.revenue) * 100 : 0;
                  const isSelected = selectedKey === pt.key;
                  const isHovered = hoveredPoint?.key === pt.key;

                  return (
                    <button
                      key={pt.key}
                      type="button"
                      onClick={() => onSelectBar?.(pt)}
                      onMouseEnter={() => setHoveredPoint(pt)}
                      onMouseLeave={() => setHoveredPoint(null)}
                      className="flex-1 h-full flex flex-col items-center justify-end group focus:outline-none min-w-0"
                      title={`${pt.fullLabel}: ${formatVND(pt.revenue)} (${pt.orderCount} đơn)`}
                    >
                      {/* Top value label */}
                      <span
                        className={`text-[10px] font-semibold tabular-nums mb-1 whitespace-nowrap transition ${
                          pt.revenue > 0
                            ? isHovered || isSelected
                              ? "text-slate-900 dark:text-white font-bold"
                              : "text-slate-500 dark:text-slate-400"
                            : "opacity-0"
                        }`}
                      >
                        {pt.revenue > 0 ? formatAxisMoney(pt.revenue) : ""}
                      </span>

                      {/* Column Bar */}
                      <div
                        className={`w-full max-w-[26px] rounded-t-md overflow-hidden flex flex-col justify-end transition-all duration-200 ${
                          isSelected
                            ? "ring-2 ring-amber-400 ring-offset-1"
                            : isHovered
                              ? "brightness-110"
                              : ""
                        }`}
                        style={{
                          height: pt.revenue > 0 ? `${Math.max(4, totalPct)}%` : "2px",
                          backgroundColor:
                            pt.revenue <= 0
                              ? "rgba(148,163,184,0.2)"
                              : brandFilter === "all"
                                ? "transparent"
                                : barAccent,
                        }}
                      >
                        {pt.revenue > 0 && brandFilter === "all" && (
                          <>
                            <div
                              style={{
                                height: `${manpjPct}%`,
                                backgroundColor: BRAND_CHART_COLORS.ManPJ,
                              }}
                              className="w-full"
                            />
                            <div
                              style={{
                                height: `${poloPct}%`,
                                backgroundColor: BRAND_CHART_COLORS.Polomimin,
                              }}
                              className="w-full"
                            />
                          </>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* X Axis Labels */}
          <div className="flex pl-12 pt-1.5 px-1 gap-1 sm:gap-1.5">
            {series.map((pt) => {
              const isSelected = selectedKey === pt.key;
              return (
                <div
                  key={pt.key}
                  className={`flex-1 text-center text-[10px] tabular-nums truncate ${
                    isSelected
                      ? "font-bold text-indigo-600 dark:text-indigo-400"
                      : pt.orderCount > 0
                        ? "font-semibold text-slate-700 dark:text-slate-300"
                        : "text-slate-400"
                  }`}
                >
                  {pt.label}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

interface TopRankingChartCardProps {
  topCustomers: TopRankingItem[];
  topProducts: TopRankingItem[];
  brandFilter: BrandFilterMode;
}

/**
 * TikTok Shop Seller-style Top 10 horizontal ranking bar chart
 * supporting Customer & Product tabs.
 */
export function TopRankingChartCard({
  topCustomers,
  topProducts,
  brandFilter,
}: TopRankingChartCardProps) {
  const [tab, setTab] = useState<"customers" | "products">("customers");
  const rows = tab === "customers" ? topCustomers : topProducts;

  const barColor =
    brandFilter === "Polomimin"
      ? "#059669"
      : brandFilter === "ManPJ"
        ? "#4f46e5"
        : "#5b4ef0";

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 sm:p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white tracking-tight">
            {tab === "customers"
              ? "Xếp hạng khách hàng theo doanh thu (Top 10)"
              : "Xếp hạng sản phẩm bán chạy theo doanh thu (Top 10)"}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Tính trên tập đơn hợp lệ trong kỳ và thương hiệu đang chọn
          </p>
        </div>

        <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
          <button
            type="button"
            onClick={() => setTab("customers")}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
              tab === "customers"
                ? "bg-white dark:bg-slate-700 text-indigo-700 dark:text-indigo-300 shadow-xs"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900"
            }`}
          >
            Top 10 Khách hàng ({topCustomers.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("products")}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
              tab === "products"
                ? "bg-white dark:bg-slate-700 text-indigo-700 dark:text-indigo-300 shadow-xs"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900"
            }`}
          >
            Top 10 Sản phẩm ({topProducts.length})
          </button>
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="py-10 text-center text-xs text-slate-400">
          Chưa có dữ liệu xếp hạng trong kỳ đang chọn
        </div>
      ) : (
        <div className="space-y-2.5">
          {rows.map((item, idx) => (
            <div key={item.id} className="grid grid-cols-12 items-center gap-2 sm:gap-3">
              {/* Rank + Name */}
              <div className="col-span-5 sm:col-span-4 flex items-center gap-2 min-w-0">
                <span
                  className={`w-5 h-5 rounded-md text-[10px] font-bold flex items-center justify-center shrink-0 tabular-nums ${
                    idx === 0
                      ? "bg-amber-100 text-amber-700"
                      : idx === 1
                        ? "bg-slate-200 text-slate-700"
                        : idx === 2
                          ? "bg-orange-100 text-orange-700"
                          : "bg-slate-100 dark:bg-slate-800 text-slate-500"
                  }`}
                >
                  {idx + 1}
                </span>
                <div className="min-w-0">
                  <div
                    className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate"
                    title={item.name}
                  >
                    {item.name}
                  </div>
                  {item.subLabel && (
                    <div className="text-[10px] text-slate-400 truncate tabular-nums">
                      {item.subLabel}
                    </div>
                  )}
                </div>
              </div>

              {/* Horizontal Proportional Bar */}
              <div className="col-span-4 sm:col-span-5 flex items-center">
                <div className="w-full h-3.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${Math.max(4, item.barPercent)}%`,
                      backgroundColor: barColor,
                    }}
                  />
                </div>
              </div>

              {/* Value + Share % */}
              <div className="col-span-3 text-right tabular-nums">
                <span
                  className="text-xs font-bold text-slate-900 dark:text-white"
                  title={formatVND(item.revenue)}
                >
                  {formatVNDShort(item.revenue)}
                </span>
                <span className="ml-1.5 text-[11px] font-semibold text-slate-500">
                  ({item.sharePercent}%)
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
