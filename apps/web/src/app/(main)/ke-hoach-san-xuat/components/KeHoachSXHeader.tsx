"use client";

import { Calendar, Target, Scissors, CheckCircle2, AlertCircle, Plus, Layers, TrendingUp } from "lucide-react";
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
    label: string;
    icon: typeof Calendar;
    count?: number;
  }> = [
    {
      id: "khsx",
      label: "Kế Hoạch Theo Mã",
      icon: Scissors,
      count: khsx.length,
    },
    {
      id: "tong_hop",
      label: "Điều Phối Lệnh Cắt",
      icon: Layers,
      count: soLenhCanDieuPhoi,
    },
    {
      id: "ke_hoach_30_ngay",
      label: "Dự Kiến 30 Ngày",
      icon: Calendar,
    },
  ];

  return (
    <div className="bg-gradient-to-r from-teal-800 via-teal-700 to-cyan-800 rounded-3xl p-4 sm:p-5 md:p-6 text-white shadow-lg border border-teal-600/30">
      {/* 1. HEADER TỔNG QUAN */}
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="min-w-0 flex-1 w-full">
          <div className="text-xs font-bold uppercase tracking-wider text-teal-200/90 mb-1 flex items-center gap-1.5">
            <Scissors className="w-3.5 h-3.5 shrink-0" />
            <span>
              {activeTab === "tong_hop"
                ? "MIMIN ERP · ĐIỀU PHỐI SẢN XUẤT TỔNG HỢP"
                : activeTab === "ke_hoach_30_ngay"
                ? "MIMIN ERP · DỰ KIẾN SẢN XUẤT 30 NGÀY"
                : "MIMIN ERP · KẾ HOẠCH SẢN XUẤT & ĐIỀU HÀNH"}
            </span>
          </div>

          <h1 className="text-2xl md:text-3xl font-extrabold flex items-center gap-2.5 drop-shadow-sm tracking-tight">
            {activeTab === "tong_hop" ? (
              <Layers className="w-7 h-7 text-teal-200 shrink-0" />
            ) : activeTab === "ke_hoach_30_ngay" ? (
              <Calendar className="w-7 h-7 text-teal-200 shrink-0" />
            ) : (
              <Scissors className="w-7 h-7 text-teal-200 shrink-0" />
            )}
            <span>
              {activeTab === "tong_hop"
                ? "Điều Phối Lệnh Cắt Tổng Hợp"
                : activeTab === "ke_hoach_30_ngay"
                ? "Kế Hoạch Sản Xuất 30 Ngày"
                : "Kế Hoạch Sản Xuất"}
            </span>
          </h1>

          <p className="text-xs sm:text-sm text-teal-100/90 mt-1 max-w-2xl font-medium leading-relaxed">
            {activeTab === "tong_hop"
              ? `Điều phối bóc tách định mức Vải, Bo, Phụ liệu cho ${soLenhCanDieuPhoi.toLocaleString("vi-VN")} lệnh cắt đang chuẩn bị.`
              : activeTab === "ke_hoach_30_ngay"
              ? "Lập kế hoạch 30 ngày, tách vật tư và chuyển lệnh đặt cho từng nhà cung cấp."
              : `Quản lý ${khsx.length.toLocaleString("vi-VN")} kế hoạch sản xuất · Dự kiến ${tongSL.toLocaleString("vi-VN")} SP · Hoàn thành ${tongXong.toLocaleString("vi-VN")} SP.`}
          </p>
        </div>

        {/* Nút tạo mới đồng bộ phong cách nút chính tab Vải thành phẩm */}
        <div className="flex flex-wrap items-center gap-2 w-full md:w-auto shrink-0">
          <button
            type="button"
            onClick={onOpenCreate}
            className="w-full md:w-auto px-4 py-2.5 sm:py-2 rounded-xl bg-white hover:bg-teal-50 text-teal-800 font-bold text-xs sm:text-sm transition flex items-center justify-center gap-1.5 shadow-md cursor-pointer active:scale-95 min-h-[40px]"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" />
            <span>Tạo KHSX Mới</span>
          </button>
        </div>
      </div>

      {/* 2. 4 THẺ KPI KÍNH MỜ TRONG HEADER — GIỐNG TAB VẢI THÀNH PHẨM */}
      {activeTab === "khsx" && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mt-5">
          {/* Card 1: Tổng kế hoạch */}
          <button
            type="button"
            onClick={() => onSelectStatusFilter?.("Tất cả")}
            className="p-4 sm:p-5 rounded-2xl bg-white/10 hover:bg-white/15 transition backdrop-blur-md border border-white/15 min-h-[120px] sm:min-h-[125px] flex flex-col justify-between shadow-sm text-left cursor-pointer"
          >
            <div className="text-xs font-semibold text-teal-200 flex items-center justify-between gap-2 w-full">
              <span className="flex items-center gap-1.5 truncate">
                <Target className="w-4 h-4 text-teal-300 shrink-0" />
                <span className="truncate">Tổng Kế Hoạch</span>
              </span>
              <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-teal-500/20 text-teal-200 border border-teal-400/30 shrink-0">
                Tổng
              </span>
            </div>
            <div className="flex items-baseline gap-1.5 mt-2 tabular-nums">
              <span className="text-2xl lg:text-3xl font-extrabold text-white">
                {khsx.length.toLocaleString("vi-VN")}
              </span>
              <span className="text-xs font-bold text-teal-200">mã</span>
            </div>
            <div className="text-xs text-teal-100/85 font-medium mt-1 leading-normal tabular-nums">
              {tongSL.toLocaleString("vi-VN")} SP dự kiến
            </div>
          </button>

          {/* Card 2: Đang sản xuất */}
          <button
            type="button"
            onClick={() => onSelectStatusFilter?.("Đang SX")}
            className="p-4 sm:p-5 rounded-2xl bg-white/10 hover:bg-white/15 transition backdrop-blur-md border border-white/15 min-h-[120px] sm:min-h-[125px] flex flex-col justify-between shadow-sm text-left cursor-pointer"
          >
            <div className="text-xs font-semibold text-teal-200 flex items-center justify-between gap-2 w-full">
              <span className="flex items-center gap-1.5 truncate">
                <TrendingUp className="w-4 h-4 text-amber-300 shrink-0" />
                <span className="truncate">Đang Sản Xuất</span>
              </span>
              <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-amber-500/20 text-amber-200 border border-amber-400/30 shrink-0">
                Đang làm
              </span>
            </div>
            <div className="flex items-baseline gap-1.5 mt-2 tabular-nums">
              <span className="text-2xl lg:text-3xl font-extrabold text-amber-200">
                {dangSXCount.toLocaleString("vi-VN")}
              </span>
              <span className="text-xs font-bold text-teal-100/80">mã</span>
            </div>
            <div className="text-xs text-teal-100/85 font-medium mt-1 leading-normal tabular-nums">
              {tienDo.toFixed(1)}% tiến độ toàn xưởng
            </div>
          </button>

          {/* Card 3: Hoàn thành */}
          <button
            type="button"
            onClick={() => onSelectStatusFilter?.("Hoàn thành")}
            className="p-4 sm:p-5 rounded-2xl bg-white/10 hover:bg-white/15 transition backdrop-blur-md border border-white/15 min-h-[120px] sm:min-h-[125px] flex flex-col justify-between shadow-sm text-left cursor-pointer"
          >
            <div className="text-xs font-semibold text-teal-200 flex items-center justify-between gap-2 w-full">
              <span className="flex items-center gap-1.5 truncate">
                <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />
                <span className="truncate">Hoàn Thành</span>
              </span>
              <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-emerald-500/20 text-emerald-200 border border-emerald-400/30 shrink-0">
                Đạt
              </span>
            </div>
            <div className="flex items-baseline gap-1.5 mt-2 tabular-nums">
              <span className="text-2xl lg:text-3xl font-extrabold text-emerald-200">
                {hoanThanhCount.toLocaleString("vi-VN")}
              </span>
              <span className="text-xs font-bold text-teal-100/80">mã</span>
            </div>
            <div className="text-xs text-teal-100/85 font-medium mt-1 leading-normal tabular-nums">
              {tongXong.toLocaleString("vi-VN")} SP đã hoàn tất
            </div>
          </button>

          {/* Card 4: Trễ hạn */}
          <button
            type="button"
            onClick={() => onSelectStatusFilter?.("Trễ hạn")}
            className="p-4 sm:p-5 rounded-2xl bg-white/10 hover:bg-white/15 transition backdrop-blur-md border border-white/15 min-h-[120px] sm:min-h-[125px] flex flex-col justify-between shadow-sm text-left cursor-pointer"
          >
            <div className="text-xs font-semibold text-teal-200 flex items-center justify-between gap-2 w-full">
              <span className="flex items-center gap-1.5 truncate">
                <AlertCircle className="w-4 h-4 text-rose-300 shrink-0" />
                <span className="truncate">Trễ Hạn</span>
              </span>
              <span
                className={`text-[10px] px-2 py-0.5 rounded-full font-bold border shrink-0 ${
                  treHanCount > 0
                    ? "bg-rose-500/25 text-rose-200 border-rose-400/40"
                    : "bg-cyan-500/20 text-cyan-200 border-cyan-400/30"
                }`}
              >
                {treHanCount > 0 ? "Cảnh báo" : "Tốt"}
              </span>
            </div>
            <div className="flex items-baseline gap-1.5 mt-2 tabular-nums">
              <span
                className={`text-2xl lg:text-3xl font-extrabold ${
                  treHanCount > 0 ? "text-rose-200" : "text-cyan-200"
                }`}
              >
                {treHanCount.toLocaleString("vi-VN")}
              </span>
              <span className="text-xs font-bold text-white">mã</span>
            </div>
            <div className="text-xs text-teal-100/85 font-medium mt-1 leading-normal">
              {treHanCount > 0 ? "Cần ưu tiên xử lý gấp" : "100% đúng tiến độ"}
            </div>
          </button>
        </div>
      )}

      {/* 3. THANH TAB CHUYỂN CHẾ ĐỘ TRONG KHỐI HEADER — ĐỒNG BỘ TAB VẢI THÀNH PHẨM */}
      {onChangeTab && (
        <div className="flex overflow-x-auto no-scrollbar tab-scroll-mobile gap-1.5 bg-black/20 backdrop-blur-md rounded-2xl p-1.5 mt-5 border border-white/15">
          {navTabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onChangeTab(tab.id)}
                className={`shrink-0 flex-1 sm:flex-none px-3.5 py-2 text-xs sm:text-sm rounded-xl flex items-center justify-center sm:justify-start gap-2 font-bold transition-all cursor-pointer ${
                  active
                    ? "bg-white text-teal-800 shadow-md"
                    : "text-white/80 hover:text-white hover:bg-white/10"
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="whitespace-nowrap">{tab.label}</span>
                {typeof tab.count === "number" && (
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums ${
                      active ? "bg-teal-100 text-teal-800" : "bg-white/20 text-white"
                    }`}
                  >
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
