"use client";

import { Calendar, Target, Scissors, CheckCircle2, AlertCircle, Plus, Layers, TrendingUp, Flame } from "lucide-react";
import type { KHSX } from "@/lib/data/khsx-store";
import type { MainTabKeHoachSX } from "../page";
import type { FilterKHSXTab } from "./KeHoachSXFilterBar";

interface KeHoachSXHeaderProps {
  khsx: KHSX[];
  onOpenCreate: () => void;
  activeTab?: MainTabKeHoachSX;
  onChangeTab?: (tab: MainTabKeHoachSX) => void;
  soLenhCanDieuPhoi?: number;
  onSelectStatusFilter?: (tab: FilterKHSXTab) => void;
}

export function KeHoachSXHeader({
  khsx,
  onOpenCreate,
  activeTab = "khsx",
  onChangeTab,
  soLenhCanDieuPhoi = 0,
  onSelectStatusFilter,
}: KeHoachSXHeaderProps) {
  const tongSL = khsx.reduce((sum, item) => sum + (item.soLuong || 0), 0);
  const tongXong = khsx.reduce((sum, item) => sum + (item.daHoanThanh || 0), 0);
  const tienDo = tongSL > 0 ? (tongXong / tongSL) * 100 : 0;

  const dangSXCount = khsx.filter((x) => x.trangThai === "Đang SX").length;
  const hoanThanhCount = khsx.filter((x) => x.trangThai === "Hoàn thành").length;
  const treHanCount = khsx.filter((x) => x.trangThai === "Trễ hạn").length;

  const navTabs: Array<{
    id: MainTabKeHoachSX;
    shortLabel: string;
    label: string;
    subtitle: string;
    icon: typeof Calendar;
    badge?: number;
    activeClass: string;
    badgeActiveClass: string;
    badgeIdleClass: string;
  }> = [
    {
      id: "khsx",
      shortLabel: "Theo Mã",
      label: "Kế Hoạch Theo Mã",
      subtitle: "Quản lý KHSX đang chạy",
      icon: Scissors,
      badge: khsx.length,
      activeClass:
        "bg-gradient-to-r from-[#7A1727] via-[#991B1B] to-[#C2410C] text-white shadow-md shadow-rose-950/20 border-transparent",
      badgeActiveClass: "bg-white/20 text-white",
      badgeIdleClass: "bg-rose-50 dark:bg-rose-950/50 text-[#881337] dark:text-rose-300 border border-rose-200/70 dark:border-rose-800/60",
    },
    {
      id: "tong_hop",
      shortLabel: "Điều Phối LC",
      label: "Điều Phối Lệnh Cắt",
      subtitle: "Kế hoạch SX tổng hợp",
      icon: Layers,
      badge: soLenhCanDieuPhoi,
      activeClass:
        "bg-gradient-to-r from-[#9A3412] via-[#C2410C] to-[#D97706] text-white shadow-md shadow-amber-950/20 border-transparent",
      badgeActiveClass: "bg-white/20 text-white",
      badgeIdleClass: "bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border border-amber-200/80 dark:border-amber-800/60",
    },
    {
      id: "ke_hoach_30_ngay",
      shortLabel: "Dự Kiến 30N",
      label: "Dự Kiến 30 Ngày",
      subtitle: "Lập kế hoạch & vật tư",
      icon: Calendar,
      activeClass:
        "bg-gradient-to-r from-[#14532D] via-[#166534] to-[#0F766E] text-white shadow-md shadow-emerald-950/20 border-transparent",
      badgeActiveClass: "bg-white/20 text-white",
      badgeIdleClass: "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200/70",
    },
  ];

  return (
    <div className="space-y-3 sm:space-y-3.5">
      {/* 1. BANNER TỔNG QUAN SƠN ĐẦU HỎA (1994) - ĐỎ RUBY TRẦM & VÀNG HỔ PHÁCH */}
      <section className="rounded-2xl sm:rounded-3xl bg-gradient-to-br from-[#420C17] via-[#7A1727] to-[#9A3412] border border-amber-300/25 p-4 sm:p-6 text-white shadow-lg shadow-rose-950/20 relative overflow-hidden">
        {/* Ánh sáng ấm Hỏa - Mộc cân bằng */}
        <div className="absolute -right-14 -top-16 w-72 h-72 bg-amber-400/15 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute left-1/3 -bottom-24 w-64 h-64 bg-rose-400/15 rounded-full blur-3xl pointer-events-none" />

        <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4 sm:gap-5 relative z-10">
          <div className="min-w-0 flex-1 w-full">
            {/* Nhãn hệ thống */}
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-[11px] sm:text-xs font-semibold bg-amber-400/15 text-amber-200 border border-amber-300/30 mb-2.5 backdrop-blur-sm">
              <Flame className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              <span className="truncate">
                {activeTab === "tong_hop"
                  ? "MIMIN ERP · ĐIỀU PHỐI SẢN XUẤT TỔNG HỢP"
                  : activeTab === "ke_hoach_30_ngay"
                  ? "MIMIN ERP · DỰ KIẾN SẢN XUẤT 30 NGÀY"
                  : "MIMIN ERP · KẾ HOẠCH SẢN XUẤT & ĐIỀU HÀNH"}
              </span>
            </div>

            {/* Tiêu đề chính */}
            <h1 className="text-xl sm:text-3xl font-extrabold tracking-tight flex items-center gap-2.5 sm:gap-3 text-white">
              <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl bg-gradient-to-br from-amber-400/25 to-rose-500/25 border border-amber-300/35 flex items-center justify-center text-amber-200 shadow-inner shrink-0">
                {activeTab === "tong_hop" ? (
                  <Layers className="w-5 h-5" />
                ) : activeTab === "ke_hoach_30_ngay" ? (
                  <Calendar className="w-5 h-5" />
                ) : (
                  <Scissors className="w-5 h-5" />
                )}
              </div>
              <span className="leading-tight">
                {activeTab === "tong_hop"
                  ? "Điều Phối Lệnh Cắt Tổng Hợp"
                  : activeTab === "ke_hoach_30_ngay"
                  ? "Kế Hoạch Sản Xuất 30 Ngày"
                  : "Kế Hoạch Sản Xuất"}
              </span>
            </h1>

            {/* Phụ đề & Tóm tắt số liệu dễ đọc */}
            <p className="mt-2 text-xs sm:text-sm text-amber-50/90 leading-relaxed max-w-2xl font-medium">
              {activeTab === "tong_hop"
                ? `Điều phối bóc tách định mức Vải, Bo, Phụ liệu cho ${soLenhCanDieuPhoi.toLocaleString("vi-VN")} lệnh cắt đang chuẩn bị.`
                : activeTab === "ke_hoach_30_ngay"
                ? "Lập kế hoạch 30 ngày, tách vật tư và chuyển lệnh đặt cho từng nhà cung cấp."
                : `Quản lý ${khsx.length.toLocaleString("vi-VN")} kế hoạch · Dự kiến ${tongSL.toLocaleString("vi-VN")} SP · Hoàn thành ${tongXong.toLocaleString("vi-VN")} SP.`}
            </p>

            {/* Thanh tiến độ tổng quan */}
            {activeTab === "khsx" && (
              <div className="mt-3 flex items-center gap-3 max-w-lg">
                <div className="flex-1 h-2.5 rounded-full bg-black/30 p-0.5 border border-amber-200/15 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-amber-300 via-orange-400 to-rose-400 transition-all duration-500"
                    style={{ width: `${Math.min(tienDo, 100)}%` }}
                  />
                </div>
                <span className="text-xs sm:text-sm font-bold tabular-nums text-amber-200 whitespace-nowrap flex items-center gap-1">
                  <TrendingUp className="w-3.5 h-3.5 text-amber-300" />
                  {tienDo.toFixed(1)}% tiến độ
                </span>
              </div>
            )}
          </div>

          {/* Nút hành động chính */}
          <div className="flex items-center gap-2.5 w-full lg:w-auto shrink-0">
            <button
              type="button"
              onClick={onOpenCreate}
              className="w-full lg:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 via-amber-500 to-orange-500 hover:from-amber-300 hover:to-orange-400 text-slate-950 px-5 py-2.5 sm:py-3 font-extrabold text-xs sm:text-sm shadow-lg shadow-black/25 transition-all active:scale-95 cursor-pointer min-h-[42px]"
            >
              <Plus className="w-4 h-4 stroke-[2.75]" />
              <span>Tạo KHSX Mới</span>
            </button>
          </div>
        </div>
      </section>

      {/* 2. THANH CHUYỂN CHẾ ĐỘ GỌN 1 TẦNG — ĐỒNG BỘ DESKTOP & PWA MOBILE */}
      {onChangeTab && (
        <nav
          aria-label="Chế độ xem Kế hoạch sản xuất"
          className="grid grid-cols-3 gap-1.5 sm:gap-2 p-1.5 rounded-2xl bg-[#FFFBF7] dark:bg-slate-900 border border-amber-200/75 dark:border-slate-800 shadow-xs"
        >
          {navTabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onChangeTab(tab.id)}
                className={`group flex flex-col sm:flex-row items-center justify-center sm:justify-start gap-1 sm:gap-3 px-2 sm:px-4 py-2 sm:py-2.5 rounded-xl border transition-all cursor-pointer min-h-[48px] ${
                  isActive
                    ? tab.activeClass
                    : "bg-white/75 dark:bg-slate-800/50 border-transparent text-slate-600 dark:text-slate-300 hover:bg-amber-50/80 dark:hover:bg-slate-800 hover:text-[#7A1727] dark:hover:text-amber-300"
                }`}
              >
                <span
                  className={`w-7 h-7 sm:w-9 sm:h-9 rounded-lg sm:rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                    isActive
                      ? "bg-white/20 text-white"
                      : "bg-rose-50/80 dark:bg-slate-800 text-[#881337] dark:text-amber-400"
                  }`}
                >
                  <Icon className="w-4 h-4" />
                </span>
                <span className="min-w-0 flex-1 text-center sm:text-left">
                  <span className="flex items-center justify-center sm:justify-start gap-1.5 font-bold text-[11px] sm:text-sm leading-tight">
                    <span className="sm:hidden truncate">{tab.shortLabel}</span>
                    <span className="hidden sm:inline truncate">{tab.label}</span>
                    {typeof tab.badge === "number" && (
                      <span
                        className={`px-1.5 py-0.5 rounded-full text-[10px] sm:text-[11px] font-bold tabular-nums shrink-0 ${
                          isActive ? tab.badgeActiveClass : tab.badgeIdleClass
                        }`}
                      >
                        {tab.badge}
                      </span>
                    )}
                  </span>
                  <span
                    className={`hidden sm:block text-[11px] font-medium mt-0.5 truncate ${
                      isActive ? "text-white/80" : "text-slate-400 dark:text-slate-400"
                    }`}
                  >
                    {tab.subtitle}
                  </span>
                </span>
              </button>
            );
          })}
        </nav>
      )}

      {/* 3. 4 THẺ TỔNG QUAN KPI — TONE HỎA / THỔ / MỘC SẠCH MẮT, FONT CHỮ RÕ NÉT */}
      {activeTab === "khsx" && (
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
          {/* Card 1: Tổng Kế Hoạch */}
          <button
            type="button"
            onClick={() => onSelectStatusFilter?.("Tất cả")}
            className="text-left bg-[#FFFDFB] dark:bg-slate-900 rounded-2xl border border-stone-200/90 dark:border-slate-800 border-t-[3px] border-t-[#881337] p-3.5 sm:p-4 shadow-2xs hover:shadow-md transition-all group cursor-pointer"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold text-[#881337] dark:text-rose-300 uppercase tracking-wider">
                Tổng kế hoạch
              </span>
              <div className="w-8 h-8 rounded-xl bg-rose-50 dark:bg-rose-950/50 text-[#881337] dark:text-rose-300 flex items-center justify-center group-hover:scale-105 transition-transform border border-rose-200/60 dark:border-rose-900/50 shrink-0">
                <Target className="w-4 h-4" />
              </div>
            </div>
            <div className="mt-2 flex items-baseline justify-between gap-1.5 flex-wrap">
              <span className="text-2xl sm:text-3xl font-extrabold tabular-nums tracking-tight text-slate-900 dark:text-white">
                {khsx.length.toLocaleString("vi-VN")}
              </span>
              <span className="text-[11px] sm:text-xs font-semibold tabular-nums text-stone-600 dark:text-slate-300 bg-stone-100 dark:bg-slate-800 px-2 py-0.5 rounded-md border border-stone-200/80 dark:border-slate-700">
                {tongSL.toLocaleString("vi-VN")} SP
              </span>
            </div>
          </button>

          {/* Card 2: Đang Sản Xuất */}
          <button
            type="button"
            onClick={() => onSelectStatusFilter?.("Đang SX")}
            className="text-left bg-[#FFFDFB] dark:bg-slate-900 rounded-2xl border border-amber-200/80 dark:border-amber-900/40 border-t-[3px] border-t-amber-500 p-3.5 sm:p-4 shadow-2xs hover:shadow-md transition-all group cursor-pointer"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold text-amber-800 dark:text-amber-400 uppercase tracking-wider">
                Đang sản xuất
              </span>
              <div className="w-8 h-8 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-orange-600 dark:text-amber-300 flex items-center justify-center group-hover:scale-105 transition-transform border border-amber-200/70 dark:border-amber-800/50 shrink-0">
                <Scissors className="w-4 h-4" />
              </div>
            </div>
            <div className="mt-2 flex items-baseline justify-between gap-1.5 flex-wrap">
              <span className="text-2xl sm:text-3xl font-extrabold tabular-nums tracking-tight text-orange-700 dark:text-amber-400">
                {dangSXCount.toLocaleString("vi-VN")}
              </span>
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-800 bg-amber-50 dark:bg-amber-950/60 dark:text-amber-300 px-2 py-0.5 rounded-md border border-amber-200/80">
                <span className="w-1.5 h-1.5 rounded-full bg-orange-500 animate-pulse" />
                Đang chạy
              </span>
            </div>
          </button>

          {/* Card 3: Hoàn Thành (Mộc sinh Hỏa) */}
          <button
            type="button"
            onClick={() => onSelectStatusFilter?.("Hoàn thành")}
            className="text-left bg-[#FFFDFB] dark:bg-slate-900 rounded-2xl border border-emerald-200/80 dark:border-emerald-900/40 border-t-[3px] border-t-emerald-600 p-3.5 sm:p-4 shadow-2xs hover:shadow-md transition-all group cursor-pointer"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold text-emerald-800 dark:text-emerald-400 uppercase tracking-wider">
                Hoàn thành
              </span>
              <div className="w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 flex items-center justify-center group-hover:scale-105 transition-transform border border-emerald-200/70 shrink-0">
                <CheckCircle2 className="w-4 h-4" />
              </div>
            </div>
            <div className="mt-2 flex items-baseline justify-between gap-1.5 flex-wrap">
              <span className="text-2xl sm:text-3xl font-extrabold tabular-nums tracking-tight text-emerald-700 dark:text-emerald-400">
                {hoanThanhCount.toLocaleString("vi-VN")}
              </span>
              <span className="text-[11px] sm:text-xs font-semibold tabular-nums text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 px-2 py-0.5 rounded-md border border-emerald-200/70">
                {tongXong.toLocaleString("vi-VN")} SP xong
              </span>
            </div>
          </button>

          {/* Card 4: Trễ Hạn */}
          <button
            type="button"
            onClick={() => onSelectStatusFilter?.("Trễ hạn")}
            className="text-left bg-[#FFFDFB] dark:bg-slate-900 rounded-2xl border border-rose-200/80 dark:border-rose-900/40 border-t-[3px] border-t-rose-600 p-3.5 sm:p-4 shadow-2xs hover:shadow-md transition-all group cursor-pointer"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold text-rose-700 dark:text-rose-400 uppercase tracking-wider">
                Trễ hạn
              </span>
              <div className="w-8 h-8 rounded-xl bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-300 flex items-center justify-center group-hover:scale-105 transition-transform border border-rose-200/70 shrink-0">
                <AlertCircle className="w-4 h-4" />
              </div>
            </div>
            <div className="mt-2 flex items-baseline justify-between gap-1.5 flex-wrap">
              <span
                className={`text-2xl sm:text-3xl font-extrabold tabular-nums tracking-tight ${
                  treHanCount > 0 ? "text-rose-600 dark:text-rose-400" : "text-slate-400"
                }`}
              >
                {treHanCount.toLocaleString("vi-VN")}
              </span>
              {treHanCount > 0 ? (
                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-700 bg-rose-50 dark:bg-rose-950/60 px-2 py-0.5 rounded-md border border-rose-200/80 animate-pulse">
                  <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                  Cần xử lý
                </span>
              ) : (
                <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 dark:bg-emerald-950/60 px-2 py-0.5 rounded-md border border-emerald-200/70">
                  100% đúng hạn
                </span>
              )}
            </div>
          </button>
        </section>
      )}
    </div>
  );
}
