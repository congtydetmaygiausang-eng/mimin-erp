"use client";

import {
  AlertTriangle,
  BellRing,
  Calculator,
  CheckCircle2,
  ClipboardList,
  Clock,
  ListChecks,
  Package,
  Printer,
  TrendingUp,
  Wallet,
  Wrench,
} from "lucide-react";
import type { PhieuDatNccPhuLieu } from "@/lib/data/phieu-dat-ncc";
import { formatVND } from "@/lib/data/real-data";
import {
  computeSupplierDashboardStats,
  getTodayIsoDate,
  type SupplierDashboardPeriod,
  type SupplierDebtReconciliationResult,
} from "./phieu-dat-ncc-utils";

interface SupplierDashboardHeaderProps {
  supplierName: string;
  supplierCode: string;
  orders: ReadonlyArray<PhieuDatNccPhuLieu>;
  debtReconciliation?: SupplierDebtReconciliationResult;
  period: SupplierDashboardPeriod;
  onPeriodChange: (period: SupplierDashboardPeriod) => void;
  activeTab: "list" | "progress" | "reconcile";
  onTabChange: (tab: "list" | "progress" | "reconcile") => void;
  onOpenNewOrderPopup: () => void;
  onQuickFilterStatus: (statusKey: string) => void;
  onPrintSummary?: () => void;
}

const PERIOD_LABELS: Array<{ id: SupplierDashboardPeriod; label: string }> = [
  { id: "all", label: "Tất cả" },
  { id: "month", label: "Tháng này" },
  { id: "today", label: "Hôm nay" },
];

export function SupplierDashboardHeader({
  supplierName,
  supplierCode,
  orders,
  debtReconciliation,
  period,
  onPeriodChange,
  activeTab,
  onTabChange,
  onOpenNewOrderPopup,
  onQuickFilterStatus,
  onPrintSummary,
}: SupplierDashboardHeaderProps) {
  const todayStr = getTodayIsoDate();
  const stats = computeSupplierDashboardStats(orders, { period, todayStr });
  const totalDefects = stats.openDefectCount + stats.resolvedDefectCount;
  const defectHandledPct =
    totalDefects > 0 ? Math.round((stats.resolvedDefectCount / totalDefects) * 100) : 100;
  const netPayableDebt = debtReconciliation?.netPayableDebt ?? 0;
  const totalDeduction = debtReconciliation?.totalDefectDeduction ?? 0;

  return (
    <section className="space-y-3 animate-fade-in">
      {/* 1. Header WPA Mobile Kính mờ + Gradient Thương hiệu MIMIN */}
      <div className="overflow-hidden rounded-2xl sm:rounded-3xl border border-teal-900/15 bg-white dark:bg-slate-900 dark:border-slate-800 shadow-sm">
        <div className="bg-gradient-to-br from-[#0F3D4C] via-[#125263] to-[#0D6B68] p-4 sm:p-5 md:p-6 text-white space-y-4">
          {/* Hàng trên: Chào NCC + Bộ lọc thời gian + Nút Popup đơn mới */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/15 border border-white/25 text-[10.5px] font-extrabold uppercase tracking-wider text-teal-100">
                  <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
                  Cổng WPA Nhà Cung Cấp · {supplierCode}
                </span>
                {stats.newWaitingCount > 0 && (
                  <button
                    type="button"
                    onClick={onOpenNewOrderPopup}
                    className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-400 hover:bg-amber-300 text-slate-950 text-[11px] font-black shadow-sm transition cursor-pointer"
                  >
                    <BellRing className="h-3 w-3 animate-bounce" />
                    <span>{stats.newWaitingCount} đơn mới chờ nhận</span>
                  </button>
                )}
              </div>
              <h1 className="text-lg sm:text-2xl font-black tracking-tight text-white truncate">
                {supplierName}
              </h1>
              <p className="text-xs sm:text-sm text-teal-100/85 leading-snug">
                Theo dõi đơn đặt Bo &amp; phụ liệu từ MIMIN, cập nhật tiến độ sản xuất, xử lý lỗi và in phiếu trực tiếp.
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2 shrink-0">
              {/* Segmented kỳ báo cáo */}
              <div className="inline-flex items-center rounded-xl bg-black/20 border border-white/15 p-1">
                {PERIOD_LABELS.map((p) => {
                  const active = period === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => onPeriodChange(p.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                        active
                          ? "bg-white text-[#0F3D4C] shadow-xs"
                          : "text-teal-100 hover:text-white hover:bg-white/10"
                      }`}
                    >
                      {p.label}
                    </button>
                  );
                })}
              </div>

              {stats.newWaitingCount > 0 && (
                <button
                  type="button"
                  onClick={onOpenNewOrderPopup}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black shadow-sm transition cursor-pointer"
                >
                  <BellRing className="h-4 w-4" />
                  <span>Mở đơn mới</span>
                </button>
              )}

              {onPrintSummary && orders.length > 0 && (
                <button
                  type="button"
                  onClick={onPrintSummary}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white border border-white/25 text-xs font-bold transition cursor-pointer"
                  title="In phiếu đơn đang mở gần nhất"
                >
                  <Printer className="h-4 w-4" />
                  <span className="hidden sm:inline">In phiếu nhanh</span>
                </button>
              )}
            </div>
          </div>

          {/* 2. DASHBOARD 6 KPI CARDS - MOBILE 2 CỘT -> DESKTOP 6 CỘT */}
          <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-2.5">
            {/* KPI 1: Tổng đơn hàng */}
            <button
              type="button"
              onClick={() => onQuickFilterStatus("all")}
              className="text-left rounded-2xl bg-white/12 hover:bg-white/18 border border-white/20 p-3 sm:p-3.5 transition cursor-pointer"
            >
              <div className="flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wider text-teal-100/85">
                <Package className="h-3.5 w-3.5 text-sky-300 shrink-0" />
                <span className="truncate">Tổng đơn hàng</span>
              </div>
              <div className="text-xl sm:text-2xl font-black font-mono text-white mt-1 tabular-nums">
                {stats.totalOrders}
              </div>
              <div className="text-[11px] text-teal-100/80 mt-0.5 truncate">
                {stats.totalQuantity.toLocaleString("vi-VN")} bộ/sp
              </div>
            </button>

            {/* KPI 2: Tổng Tiền Công Nợ Đối Soát (Nổi bật cho NCC) */}
            <button
              type="button"
              onClick={() => onTabChange("reconcile")}
              className="text-left rounded-2xl bg-emerald-500/25 hover:bg-emerald-500/35 border border-emerald-300/45 p-3 sm:p-3.5 transition cursor-pointer"
            >
              <div className="flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wider text-emerald-100">
                <Wallet className="h-3.5 w-3.5 text-emerald-300 shrink-0" />
                <span className="truncate">Tổng tiền công nợ</span>
              </div>
              <div className="text-lg sm:text-xl font-black font-mono text-emerald-200 mt-1 tabular-nums truncate">
                {formatVND(netPayableDebt)}
              </div>
              <div className="text-[11px] text-emerald-100/85 mt-0.5 truncate">
                {totalDeduction > 0
                  ? `Đã trừ ${formatVND(totalDeduction)} lỗi · Xem đối soát →`
                  : `${stats.completedDeliveredCount} đơn giao/xong · Đối soát →`}
              </div>
            </button>

            {/* KPI 3: Tổng doanh thu dự kiến */}
            <button
              type="button"
              onClick={() => onQuickFilterStatus("all")}
              className="text-left rounded-2xl bg-white/12 hover:bg-white/18 border border-white/20 p-3 sm:p-3.5 transition cursor-pointer"
            >
              <div className="flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wider text-teal-100/85">
                <TrendingUp className="h-3.5 w-3.5 text-amber-300 shrink-0" />
                <span className="truncate">Tổng doanh thu</span>
              </div>
              <div className="text-lg sm:text-xl font-black font-mono text-amber-200 mt-1 tabular-nums truncate">
                {formatVND(stats.totalRevenue)}
              </div>
              <div className="text-[11px] text-teal-100/80 mt-0.5 truncate">
                Đang làm: {formatVND(stats.inProgressRevenue)}
              </div>
            </button>

            {/* KPI 4: Đơn mới chờ nhận */}
            <button
              type="button"
              onClick={() => {
                if (stats.newWaitingCount > 0) onOpenNewOrderPopup();
                onQuickFilterStatus("Đã gửi NCC");
              }}
              className={`text-left rounded-2xl border p-3 sm:p-3.5 transition cursor-pointer ${
                stats.newWaitingCount > 0
                  ? "bg-amber-400/25 hover:bg-amber-400/35 border-amber-300/60 ring-1 ring-amber-300/50"
                  : "bg-white/12 hover:bg-white/18 border-white/20"
              }`}
            >
              <div className="flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wider text-amber-100">
                <BellRing className="h-3.5 w-3.5 text-amber-300 shrink-0" />
                <span className="truncate">Đơn mới chờ nhận</span>
              </div>
              <div className="text-xl sm:text-2xl font-black font-mono text-amber-200 mt-1 tabular-nums">
                {stats.newWaitingCount}
              </div>
              <div className="text-[11px] text-amber-100/85 mt-0.5 truncate">
                {stats.newWaitingCount > 0 ? "Bấm để nhận đơn ngay" : "Đã nhận đủ đơn mới"}
              </div>
            </button>

            {/* KPI 5: Đang xác nhận / Chuẩn bị giao */}
            <button
              type="button"
              onClick={() => onQuickFilterStatus("NCC xác nhận")}
              className="text-left rounded-2xl bg-white/12 hover:bg-white/18 border border-white/20 p-3 sm:p-3.5 transition cursor-pointer"
            >
              <div className="flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wider text-sky-100">
                <Clock className="h-3.5 w-3.5 text-sky-300 shrink-0" />
                <span className="truncate">Xác nhận · Chuẩn bị giao</span>
              </div>
              <div className="text-xl sm:text-2xl font-black font-mono text-white mt-1 tabular-nums">
                {stats.inProgressCount}
              </div>
              <div className="text-[11px] text-sky-100/80 mt-0.5 truncate">
                {stats.deliveredCount} đang giao · {stats.completedCount} hoàn thành
              </div>
            </button>

            {/* KPI 6: Xử lý lỗi & Quá hạn */}
            <button
              type="button"
              onClick={() => onQuickFilterStatus(stats.ordersWithOpenDefectCount > 0 ? "defect" : "overdue")}
              className={`text-left rounded-2xl border p-3 sm:p-3.5 transition cursor-pointer ${
                stats.openDefectCount > 0 || stats.overdueCount > 0
                  ? "bg-rose-500/30 hover:bg-rose-500/40 border-rose-300/60"
                  : "bg-white/12 hover:bg-white/18 border-white/20"
              }`}
            >
              <div className="flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wider text-rose-100">
                <Wrench className="h-3.5 w-3.5 text-rose-200 shrink-0" />
                <span className="truncate">Báo lỗi · Trừ công nợ</span>
              </div>
              <div className="text-xl sm:text-2xl font-black font-mono text-white mt-1 tabular-nums flex items-baseline gap-1.5">
                <span>{stats.openDefectCount}</span>
                <span className="text-xs font-bold text-rose-200">
                  lỗi ({stats.defectUnitsCount} SP)
                </span>
              </div>
              <div className="text-[11px] text-rose-100/90 mt-0.5 truncate">
                {totalDeduction > 0
                  ? `Trừ ${formatVND(totalDeduction)} · ${stats.overdueCount} trễ`
                  : `${stats.resolvedDefectCount} đã sửa · ${stats.overdueCount} trễ hạn`}
              </div>
            </button>
          </div>

          {/* Dải tiến độ tổng hợp doanh thu & xử lý lỗi */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 pt-1">
            <div className="rounded-xl bg-black/15 border border-white/15 px-3.5 py-2.5 flex items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between text-[11px] font-bold text-teal-100">
                  <span className="inline-flex items-center gap-1">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-300" />
                    Tỷ lệ hoàn thành đơn
                  </span>
                  <span className="font-mono text-white">{stats.completionRatePct}%</span>
                </div>
                <div className="mt-1.5 h-1.5 w-full rounded-full bg-white/15 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-emerald-400 transition-all"
                    style={{ width: `${stats.completionRatePct}%` }}
                  />
                </div>
              </div>
            </div>

            <div className="rounded-xl bg-black/15 border border-white/15 px-3.5 py-2.5 flex items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between text-[11px] font-bold text-teal-100">
                  <span className="inline-flex items-center gap-1">
                    <AlertTriangle className="h-3.5 w-3.5 text-amber-300" />
                    Tỷ lệ xử lý lỗi đạt ({stats.resolvedDefectCount}/{totalDefects})
                  </span>
                  <span className="font-mono text-white">{defectHandledPct}%</span>
                </div>
                <div className="mt-1.5 h-1.5 w-full rounded-full bg-white/15 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${
                      stats.openDefectCount > 0 ? "bg-amber-400" : "bg-emerald-400"
                    }`}
                    style={{ width: `${defectHandledPct}%` }}
                  />
                </div>
              </div>
            </div>
          </div>
          {/* Cảnh báo tức thì nếu MIMIN báo lỗi để NCC nhìn thấy & đối soát ngay */}
          {(stats.openDefectCount > 0 || totalDeduction > 0) && (
            <button
              type="button"
              onClick={() => onQuickFilterStatus("defect")}
              className="w-full text-left rounded-2xl bg-rose-500/25 hover:bg-rose-500/35 border border-rose-300/60 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-white transition cursor-pointer"
            >
              <div className="flex items-center gap-2 min-w-0">
                <AlertTriangle className="h-4 w-4 text-amber-300 shrink-0 animate-pulse" />
                <span>
                  <b>Thông báo lỗi từ MIMIN:</b> Hiện có{" "}
                  <b>{stats.openDefectCount} phiếu lỗi mở</b> ({stats.defectUnitsCount.toLocaleString("vi-VN")} SP lỗi)
                  {totalDeduction > 0 && (
                    <> · Khấu trừ công nợ đối soát <b className="text-amber-200">-{formatVND(totalDeduction)}</b></>
                  )}
                </span>
              </div>
              <span className="font-black underline text-amber-200 shrink-0">Xem &amp; Xử lý ngay →</span>
            </button>
          )}
        </div>

        {/* 3. THANH TABS CHUẨN WPA MOBILE */}
        <div className="px-3 py-2.5 sm:px-5 bg-slate-50/90 dark:bg-slate-900/90 border-t border-slate-200/80 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div className="grid grid-cols-3 sm:inline-flex gap-1.5 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => onTabChange("list")}
              className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-3 sm:px-4 py-2 text-xs font-extrabold transition cursor-pointer ${
                activeTab === "list"
                  ? "bg-[#0F3D4C] text-white shadow-xs"
                  : "bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:text-slate-900"
              }`}
            >
              <ClipboardList className="h-4 w-4 shrink-0" />
              <span className="truncate">Danh Sách</span>
              <span
                className={`px-1.5 py-0.2 rounded-md text-[10px] font-black ${
                  activeTab === "list" ? "bg-white/20 text-white" : "bg-slate-100 text-slate-700"
                }`}
              >
                {orders.length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => onTabChange("progress")}
              className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-3 sm:px-4 py-2 text-xs font-extrabold transition cursor-pointer ${
                activeTab === "progress"
                  ? "bg-[#0F3D4C] text-white shadow-xs"
                  : "bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:text-slate-900"
              }`}
            >
              <ListChecks className="h-4 w-4 shrink-0" />
              <span className="truncate">Tiến Độ</span>
              {stats.overdueCount > 0 && (
                <span
                  className={`px-1.5 py-0.2 rounded-md text-[10px] font-black ${
                    activeTab === "progress" ? "bg-rose-500 text-white" : "bg-rose-100 text-rose-700"
                  }`}
                >
                  {stats.overdueCount} trễ
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => onTabChange("reconcile")}
              className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-3 sm:px-4 py-2 text-xs font-extrabold transition cursor-pointer ${
                activeTab === "reconcile"
                  ? "bg-[#0F3D4C] text-white shadow-xs"
                  : "bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:text-slate-900"
              }`}
            >
              <Calculator className="h-4 w-4 shrink-0" />
              <span className="truncate">Công Nợ &amp; Lỗi</span>
              {stats.openDefectCount > 0 && (
                <span
                  className={`px-1.5 py-0.2 rounded-md text-[10px] font-black ${
                    activeTab === "reconcile" ? "bg-amber-400 text-slate-950" : "bg-rose-100 text-rose-700"
                  }`}
                >
                  {stats.openDefectCount}
                </span>
              )}
            </button>
          </div>

          <div className="hidden md:flex items-center gap-2 text-[11px] font-semibold text-slate-500">
            <span>Giao diện WPA Mobile · Màu sắc chuẩn Kho Vải · In phiếu trực tiếp</span>
          </div>
        </div>
      </div>
    </section>
  );
}
