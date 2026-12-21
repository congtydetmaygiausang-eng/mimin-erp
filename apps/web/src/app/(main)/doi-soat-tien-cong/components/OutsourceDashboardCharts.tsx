"use client";

import { BarChart3, PieChart, TrendingUp, CheckCircle2, Clock } from "lucide-react";
import { formatVND, formatVNDShort } from "@/lib/data/real-data";
import type { MonthlyOutsourceReconciliationResult } from "@/lib/doi-soat-gia-cong";

interface OutsourceDashboardChartsProps {
  reconciliation: MonthlyOutsourceReconciliationResult;
  onSelectWorkshop: (maXuong: string) => void;
}

export function OutsourceDashboardCharts({
  reconciliation,
  onSelectWorkshop,
}: OutsourceDashboardChartsProps) {
  const { period, totals, workshops } = reconciliation;

  // 1. Donut Chart Data: May áo / May quần / In-Thêu
  const stageData = [
    {
      key: "may_ao",
      label: "May áo",
      value: totals.tongTienMayAo,
      color: "#10b981",
      dotClass: "bg-emerald-500",
      textClass: "text-emerald-700 dark:text-emerald-400",
    },
    {
      key: "may_quan",
      label: "May quần",
      value: totals.tongTienMayQuan,
      color: "#0ea5e9",
      dotClass: "bg-sky-500",
      textClass: "text-sky-700 dark:text-sky-400",
    },
    {
      key: "in_theu",
      label: "In / Thêu",
      value: totals.tongTienInTheu,
      color: "#8b5cf6",
      dotClass: "bg-violet-500",
      textClass: "text-violet-700 dark:text-violet-400",
    },
  ];
  const donutTotal = Math.max(0, totals.tongTienChot);
  const radius = 42;
  const circumference = 2 * Math.PI * radius;
  let runningOffset = 0;
  const donutSegments =
    donutTotal > 0
      ? stageData
          .filter((s) => s.value > 0)
          .map((s) => {
            const fraction = s.value / donutTotal;
            const dash = fraction * circumference;
            const seg = {
              ...s,
              pct: Math.round(fraction * 1000) / 10,
              dashArray: `${dash} ${circumference}`,
              dashOffset: -runningOffset,
            };
            runningOffset += dash;
            return seg;
          })
      : [];

  // 2. Completion & Cashflow Ratios
  const totalOrders = totals.tongMaLenhDaChot + totals.tongMaLenhChuaChot;
  const pctOrdersSettled =
    totalOrders > 0 ? Math.round((totals.tongMaLenhDaChot / totalOrders) * 100) : 0;
  const totalPipelineValue = totals.tongTienChot + totals.tongTienDuKienChuaChot;
  const pctValueSettled =
    totalPipelineValue > 0 ? Math.round((totals.tongTienChot / totalPipelineValue) * 100) : 0;
  const pctAdvanced =
    totals.tongTienChot > 0
      ? Math.min(100, Math.round((totals.tongDaTamUng / totals.tongTienChot) * 100))
      : 0;
  const pctRemaining = Math.max(0, 100 - pctAdvanced);

  // 3. Top 6 Workshops by settled payroll
  const topWorkshops = [...workshops]
    .filter((w) => w.tongTienChot > 0)
    .sort((a, b) => b.tongTienChot - a.tongTienChot)
    .slice(0, 6);
  const maxWorkshopVal = topWorkshops[0]?.tongTienChot || 1;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 sm:gap-4">
      {/* CARD 1: DONUT CƠ CẤU THEO KHÂU */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl p-3.5 sm:p-5 border border-slate-200/80 dark:border-slate-800 shadow-xs flex flex-col justify-between">
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="text-xs font-black text-slate-800 dark:text-slate-100 uppercase tracking-wide flex items-center gap-1.5">
            <PieChart className="w-4 h-4 text-teal-600 dark:text-teal-400" />
            <span>Tỷ trọng tiền công theo khâu</span>
          </div>
          <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-teal-50 text-teal-700 dark:bg-teal-950/60 dark:text-teal-300 border border-teal-200/70 dark:border-teal-800">
            {period.labelThang}
          </span>
        </div>

        <div className="flex flex-col sm:flex-row lg:flex-col xl:flex-row items-center gap-4 my-auto">
          <div className="relative w-28 h-28 sm:w-32 sm:h-32 shrink-0">
            <svg viewBox="0 0 110 110" className="w-full h-full -rotate-90">
              <circle
                cx="55"
                cy="55"
                r={radius}
                fill="none"
                stroke="#e2e8f0"
                className="dark:stroke-slate-800"
                strokeWidth="16"
              />
              {donutSegments.map((seg) => (
                <circle
                  key={seg.key}
                  cx="55"
                  cy="55"
                  r={radius}
                  fill="none"
                  stroke={seg.color}
                  strokeWidth="16"
                  strokeDasharray={seg.dashArray}
                  strokeDashoffset={seg.dashOffset}
                  strokeLinecap="butt"
                />
              ))}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-2">
              <span className="text-[10px] font-semibold text-slate-400 uppercase leading-none">
                Chốt kỳ
              </span>
              <span className="text-sm font-black font-mono text-slate-900 dark:text-white mt-0.5 leading-tight">
                {donutTotal > 0 ? formatVNDShort(donutTotal) : "0 đ"}
              </span>
            </div>
          </div>

          <div className="flex-1 w-full space-y-2.5">
            {stageData.map((s) => {
              const pct = donutTotal > 0 ? Math.round((s.value / donutTotal) * 1000) / 10 : 0;
              return (
                <div key={s.key} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="flex items-center gap-1.5 font-bold text-slate-700 dark:text-slate-200">
                      <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${s.dotClass}`} />
                      {s.label}
                    </span>
                    <span className={`font-mono font-black ${s.textClass}`}>
                      {pct}%
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] font-mono text-slate-500 dark:text-slate-400">
                    <div className="h-1.5 flex-1 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden mr-2.5">
                      <div
                        className={`h-full rounded-full ${s.dotClass} transition-all duration-500`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span className="font-semibold text-slate-700 dark:text-slate-300 shrink-0">
                      {formatVNDShort(s.value)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* CARD 2: TIẾN ĐỘ CHỐT LƯƠNG & DÒNG TIỀN NGÀY 10 */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl p-3.5 sm:p-5 border border-slate-200/80 dark:border-slate-800 shadow-xs flex flex-col justify-between gap-4">
        <div className="flex items-center justify-between gap-2">
          <div className="text-xs font-black text-slate-800 dark:text-slate-100 uppercase tracking-wide flex items-center gap-1.5">
            <TrendingUp className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span>Tiến độ chốt &amp; Dòng tiền ngày 10</span>
          </div>
          <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-800">
            Trả {period.ngayPhatLuongLabel.slice(0, 5)}
          </span>
        </div>

        {/* Bar 1: Hoàn thành đơn hàng */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold text-slate-700 dark:text-slate-200">
              1. Tỷ lệ mã lệnh đã đóng gói nhập kho
            </span>
            <span className="font-mono font-black text-emerald-600 dark:text-emerald-400">
              {pctOrdersSettled}%
            </span>
          </div>
          <div className="h-3.5 bg-amber-100 dark:bg-amber-950/50 rounded-full overflow-hidden flex">
            <div
              className="h-full bg-gradient-to-r from-emerald-500 to-teal-500 transition-all duration-500"
              style={{ width: `${pctOrdersSettled}%` }}
            />
          </div>
          <div className="flex flex-wrap items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 gap-x-2 gap-y-1">
            <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Đã chốt: {totals.tongMaLenhDaChot} mã ({pctValueSettled}% giá trị)
            </span>
            <span className="inline-flex items-center gap-1 font-semibold text-amber-700 dark:text-amber-400">
              <Clock className="w-3.5 h-3.5" />
              Đang làm: {totals.tongMaLenhChuaChot} mã
            </span>
          </div>
        </div>

        {/* Bar 2: Tạm ứng vs Còn trả ngày 10 */}
        <div className="space-y-2 pt-3 border-t border-slate-100 dark:border-slate-800">
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold text-slate-700 dark:text-slate-200">
              2. Thanh toán lương gia công kỳ này
            </span>
            <span className="font-mono font-black text-teal-700 dark:text-teal-300">
              {formatVNDShort(totals.tongTienChot)}
            </span>
          </div>
          <div className="h-3.5 bg-teal-100 dark:bg-teal-950/50 rounded-full overflow-hidden flex">
            <div
              className="h-full bg-sky-500 transition-all duration-500"
              style={{ width: `${pctAdvanced}%` }}
              title={`Đã tạm ứng: ${formatVND(totals.tongDaTamUng)}`}
            />
            <div
              className="h-full bg-teal-600 transition-all duration-500"
              style={{ width: `${totals.tongTienChot > 0 ? pctRemaining : 0}%` }}
              title={`Còn chi ngày 10: ${formatVND(totals.tongConPhaiTraNgay10)}`}
            />
          </div>
          <div className="grid grid-cols-2 gap-2 text-[11px]">
            <div className="rounded-lg bg-sky-50/80 dark:bg-sky-950/30 border border-sky-200/60 dark:border-sky-900 px-2.5 py-1.5 min-w-0">
              <div className="text-sky-700 dark:text-sky-300 font-semibold">Đã tạm ứng ({pctAdvanced}%)</div>
              <div className="font-mono font-black text-xs sm:text-sm text-sky-800 dark:text-sky-200 break-words">
                {formatVND(totals.tongDaTamUng)}
              </div>
            </div>
            <div className="rounded-lg bg-teal-50/80 dark:bg-teal-950/30 border border-teal-200/70 dark:border-teal-900 px-2.5 py-1.5 min-w-0">
              <div className="text-teal-700 dark:text-teal-300 font-semibold">Còn trả 10 ({pctRemaining}%)</div>
              <div className="font-mono font-black text-xs sm:text-sm text-teal-800 dark:text-teal-200 break-words">
                {formatVND(totals.tongConPhaiTraNgay10)}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* CARD 3: TOP 6 XƯỞNG CÓ CÔNG NỢ CAO NHẤT */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl p-3.5 sm:p-5 border border-slate-200/80 dark:border-slate-800 shadow-xs flex flex-col">
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="text-xs font-black text-slate-800 dark:text-slate-100 uppercase tracking-wide flex items-center gap-1.5">
            <BarChart3 className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            <span>Top xưởng công nợ chốt kỳ</span>
          </div>
          <span className="text-[10px] text-slate-400 font-semibold">
            Bấm để xem chi tiết
          </span>
        </div>

        {topWorkshops.length === 0 ? (
          <div className="flex-1 flex items-center justify-center text-xs text-slate-400 py-8">
            Chưa có xưởng nào chốt công nợ trong {period.labelThang}
          </div>
        ) : (
          <div className="space-y-3 sm:space-y-2.5 my-auto">
            {topWorkshops.map((w, idx) => {
              const pct = Math.max(4, Math.round((w.tongTienChot / maxWorkshopVal) * 100));
              return (
                <button
                  key={w.maXuong}
                  type="button"
                  onClick={() => onSelectWorkshop(w.maXuong)}
                  className="w-full text-left group cursor-pointer py-0.5"
                >
                  <div className="flex items-center justify-between gap-2 text-xs mb-1">
                    <div className="flex items-center gap-1.5 min-w-0 flex-1">
                      <span
                        className={`w-4.5 h-4.5 min-w-[18px] rounded text-[10px] font-black flex items-center justify-center shrink-0 ${
                          idx === 0
                            ? "bg-amber-500 text-white"
                            : idx === 1
                              ? "bg-slate-500 text-white"
                              : idx === 2
                                ? "bg-teal-700 text-white"
                                : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                        }`}
                      >
                        {idx + 1}
                      </span>
                      <span className="font-bold text-slate-700 dark:text-slate-200 truncate group-hover:text-teal-700 dark:group-hover:text-teal-300">
                        {w.tenXuong}
                      </span>
                      <span className="text-[10px] text-slate-400 font-mono shrink-0">
                        · {w.soMaLenhDaChot}m
                      </span>
                    </div>
                    <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400 shrink-0">
                      {formatVNDShort(w.tongTienChot)}
                    </span>
                  </div>
                  <div className="h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-teal-500 to-emerald-500 group-hover:from-teal-600 group-hover:to-emerald-600 transition-all duration-500"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
