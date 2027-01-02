// ============ FILTER + MAU SECTION ============
// Tach tu page.tsx (2026-08-05 - toi uu B.7)

import { useState } from "react";
import {
  Edit3,
  Trash2,
  Search,
  X,
  Layers,
  Building2,
  Factory,
  User,
  ArrowUpDown,
  RotateCcw,
  Filter,
  EyeOff,
  ChevronDown,
  ChevronRight,
  Wallet,
  Calendar,
  Tag,
} from "lucide-react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/ui";
import { TRANG_THAI_LC_LABELS, LOAI_SP_LABELS, type TrangThaiLenhCat } from "@/lib/data/lenh-cat-store";
import {
  formatMonthKeyLabel,
  type LenhCatBrandFilter,
  type LenhCatLoaiSPFilter,
} from "@/lib/lenh-cat-list-helpers";
import {
  isStageOutsourceType,
  STANDARD_MAU_CONG_DOAN_IDS,
  summarizeMauCongDoan,
} from "@/lib/mau-cong-doan-defaults";
import { FILTER_STATUSES, type FilterLenhCatTab } from "../data";

export interface LenhCatMonthOption {
  key: string;
  label: string;
  count: number;
}

export interface LenhCatLoaiSPOption {
  value: LenhCatLoaiSPFilter;
  label: string;
  count?: number;
}

interface FilterBarProps {
  filterTrangThai: FilterLenhCatTab;
  setFilterTrangThai: (v: FilterLenhCatTab) => void;
  totalCount: number;
  counts: Record<string, number>;
  onCreateCD: () => void;
  onCreateCP: () => void;
  searchTerm?: string;
  setSearchTerm?: (v: string) => void;
  selectedThuongHieu?: LenhCatBrandFilter;
  setSelectedThuongHieu?: (v: LenhCatBrandFilter) => void;
  brandCounts?: { ALL: number; ManPJ: number; Polomimin: number };
  selectedMonth?: string;
  setSelectedMonth?: (v: string) => void;
  monthOptions?: LenhCatMonthOption[];
  selectedLoaiSP?: string;
  setSelectedLoaiSP?: (v: string) => void;
  danhSachLoaiSP?: string[];
  loaiSPOptions?: LenhCatLoaiSPOption[];
  selectedGiaCong?: string;
  setSelectedGiaCong?: (v: string) => void;
  danhSachGiaCong?: string[];
  sortBy?: string;
  setSortBy?: (v: any) => void;
  hasActiveFilters?: boolean;
  onResetFilters?: () => void;
}

export function FilterBar({ 
  filterTrangThai, 
  setFilterTrangThai, 
  totalCount, 
  counts, 
  onCreateCD, 
  onCreateCP,
  searchTerm = "",
  setSearchTerm,
  selectedThuongHieu = "ALL",
  setSelectedThuongHieu,
  brandCounts,
  selectedMonth = "ALL",
  setSelectedMonth,
  monthOptions = [],
  selectedLoaiSP = "ALL",
  setSelectedLoaiSP,
  danhSachLoaiSP = [],
  loaiSPOptions,
  selectedGiaCong = "ALL",
  setSelectedGiaCong,
  danhSachGiaCong = [],
  sortBy = "id_desc",
  setSortBy,
  hasActiveFilters = false,
  onResetFilters
}: FilterBarProps) {
  return (
    <div className="bg-white p-2.5 sm:p-3.5 rounded-2xl border border-slate-200/80 shadow-sm mb-3 sm:mb-4 space-y-2.5 sm:space-y-3">
      {/* Hàng 1: Tabs Trạng thái và Nút tạo mẫu */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 sm:gap-3">
        {/* Segmented Control for Tabs */}
        <div className="flex items-center bg-slate-100 p-1 rounded-xl w-full sm:w-auto overflow-x-auto no-scrollbar tab-scroll-mobile">
          {FILTER_STATUSES.map((tt) => {
            const count = tt === "ALL" ? totalCount : counts[tt] || 0;
            const active = filterTrangThai === tt;
            const isHiddenTab = tt === "DA_AN";
            const label = tt === "ALL" ? "Tất cả" : isHiddenTab ? "Đã ẩn" : TRANG_THAI_LC_LABELS[tt as TrangThaiLenhCat];
            return (
              <button
                key={tt}
                onClick={() => setFilterTrangThai(tt)}
                className={`relative px-3.5 sm:px-4 py-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-all duration-300 shrink-0 inline-flex items-center ${
                  active 
                    ? isHiddenTab
                      ? "bg-white text-amber-700 shadow-[0_2px_8px_rgba(0,0,0,0.08)]"
                      : "bg-white text-teal-700 shadow-[0_2px_8px_rgba(0,0,0,0.08)]" 
                    : isHiddenTab
                      ? "text-amber-700/80 hover:text-amber-800 hover:bg-amber-100/50"
                      : "text-slate-500 hover:text-slate-700 hover:bg-slate-200/50"
                }`}
              >
                {isHiddenTab && <EyeOff className="w-3.5 h-3.5 mr-1 shrink-0" />}
                {label}
                <span className={`ml-1.5 px-1.5 py-0.5 rounded-md text-[10px] ${
                  active
                    ? isHiddenTab ? "bg-amber-50 text-amber-700" : "bg-teal-50 text-teal-600"
                    : isHiddenTab ? "bg-amber-100/80 text-amber-700" : "bg-slate-200 text-slate-500"
                }`}>
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Action Buttons */}
        <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 w-full sm:w-auto shrink-0">
          <button onClick={onCreateCD} className="px-3 sm:px-4 py-2 rounded-xl text-xs font-bold transition-all border border-[#0F3D4C]/25 text-[#0F3D4C] bg-[#0F3D4C]/5 hover:bg-[#0F3D4C]/10 hover:border-[#0F3D4C]/40 text-center whitespace-nowrap">
            + Mẫu công đoạn
          </button>
          <button onClick={onCreateCP} className="px-3 sm:px-4 py-2 rounded-xl text-xs font-bold transition-all border border-emerald-200 text-emerald-600 bg-emerald-50 hover:bg-emerald-100 hover:border-emerald-300 text-center whitespace-nowrap">
            + Bảng chi phí
          </button>
        </div>
      </div>

      {/* Hàng 2: Thanh tìm kiếm Mã SP, Mã Lệnh, Thương hiệu, Tháng, Phân loại, Gia công nhận, Sắp xếp */}
      {setSearchTerm && (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-12 gap-2 sm:gap-2.5 pt-2 border-t border-slate-100">
          {/* Ô tìm kiếm */}
          <div className="col-span-2 md:col-span-3 lg:col-span-3 relative">
            <div className="relative flex items-center">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Tìm mã SP, mã lệnh LC-..., tên SP..."
                className="w-full pl-9 pr-8 py-1.5 sm:py-2 text-xs md:text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 font-medium placeholder:text-slate-400 transition"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm("")}
                  className="absolute right-2.5 p-1 rounded-full text-slate-400 hover:text-slate-600 hover:bg-slate-200 transition"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Thương hiệu */}
          {setSelectedThuongHieu && (
            <div className="col-span-1 lg:col-span-2 relative">
              <div className="relative flex items-center">
                <Tag className="w-3.5 h-3.5 text-sky-600 absolute left-2.5 sm:left-3 pointer-events-none" />
                <select
                  aria-label="Lọc theo thương hiệu"
                  value={selectedThuongHieu}
                  onChange={(e) => setSelectedThuongHieu(e.target.value as LenhCatBrandFilter)}
                  className={`w-full pl-7 sm:pl-8 pr-6 sm:pr-7 py-1.5 sm:py-2 text-xs md:text-sm border rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 font-semibold transition appearance-none cursor-pointer truncate ${
                    selectedThuongHieu !== "ALL"
                      ? "bg-sky-50 border-sky-300 text-sky-900"
                      : "bg-slate-50 border-slate-200 text-slate-700"
                  }`}
                >
                  <option value="ALL">
                    Thương hiệu ({brandCounts ? brandCounts.ALL : "Tất cả"})
                  </option>
                  <option value="ManPJ">
                    Man PJ ({brandCounts?.ManPJ ?? 0})
                  </option>
                  <option value="Polomimin">
                    Polomimin ({brandCounts?.Polomimin ?? 0})
                  </option>
                </select>
                <div className="absolute right-2 sm:right-2.5 pointer-events-none text-slate-400 text-[10px]">▼</div>
              </div>
            </div>
          )}

          {/* Tháng nhập lệnh cắt (từ ngày 01 đến hết cuối tháng) */}
          {setSelectedMonth && (
            <div className="col-span-1 lg:col-span-2 relative">
              <div className="relative flex items-center">
                <Calendar className="w-3.5 h-3.5 text-emerald-600 absolute left-2.5 sm:left-3 pointer-events-none" />
                <select
                  aria-label="Lọc theo tháng"
                  title="Lọc lệnh cắt theo tháng từ ngày nhập/bắt đầu lệnh cắt (01) đến hết cuối tháng"
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                  className={`w-full pl-7 sm:pl-8 pr-6 sm:pr-7 py-1.5 sm:py-2 text-xs md:text-sm border rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 font-semibold transition appearance-none cursor-pointer truncate ${
                    selectedMonth !== "ALL"
                      ? "bg-emerald-50 border-emerald-300 text-emerald-900"
                      : "bg-slate-50 border-slate-200 text-slate-700"
                  }`}
                >
                  <option value="ALL">Tất cả tháng ({monthOptions.length})</option>
                  {monthOptions.map((m) => (
                    <option key={m.key} value={m.key}>
                      {m.label || formatMonthKeyLabel(m.key)} ({m.count})
                    </option>
                  ))}
                </select>
                <div className="absolute right-2 sm:right-2.5 pointer-events-none text-slate-400 text-[10px]">▼</div>
              </div>
            </div>
          )}

          {/* Phân loại SP */}
          {setSelectedLoaiSP && (
            <div className="col-span-1 lg:col-span-2 relative">
              <div className="relative flex items-center">
                <Layers className="w-3.5 h-3.5 text-teal-600 absolute left-2.5 sm:left-3 pointer-events-none" />
                <select
                  aria-label="Lọc theo loại sản phẩm"
                  value={selectedLoaiSP}
                  onChange={(e) => setSelectedLoaiSP(e.target.value)}
                  className={`w-full pl-7 sm:pl-8 pr-6 sm:pr-7 py-1.5 sm:py-2 text-xs md:text-sm border rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 font-semibold transition appearance-none cursor-pointer truncate ${
                    selectedLoaiSP !== "ALL"
                      ? "bg-teal-50 border-teal-300 text-teal-900"
                      : "bg-slate-50 border-slate-200 text-slate-700"
                  }`}
                >
                  <option value="ALL">
                    Loại SP ({loaiSPOptions ? loaiSPOptions.length : danhSachLoaiSP.length})
                  </option>
                  {loaiSPOptions && loaiSPOptions.length > 0
                    ? loaiSPOptions.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}{typeof opt.count === "number" ? ` (${opt.count})` : ""}
                        </option>
                      ))
                    : danhSachLoaiSP.map((loai) => (
                        <option key={loai} value={loai}>
                          {LOAI_SP_LABELS[loai as keyof typeof LOAI_SP_LABELS] || loai}
                        </option>
                      ))}
                </select>
                <div className="absolute right-2 sm:right-2.5 pointer-events-none text-slate-400 text-[10px]">▼</div>
              </div>
            </div>
          )}

          {/* Người phụ trách */}
          {setSelectedGiaCong && (
            <div className="col-span-1 lg:col-span-2 relative">
              <div className="relative flex items-center">
                <User className="w-3.5 h-3.5 text-indigo-600 absolute left-2.5 sm:left-3 pointer-events-none" />
                <select
                  aria-label="Lọc theo người phụ trách"
                  value={selectedGiaCong}
                  onChange={(e) => setSelectedGiaCong(e.target.value)}
                  className="w-full pl-7 sm:pl-8 pr-6 sm:pr-7 py-1.5 sm:py-2 text-xs md:text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 font-medium text-slate-700 transition appearance-none cursor-pointer truncate"
                >
                  <option value="ALL">Phụ trách ({danhSachGiaCong.length})</option>
                  {danhSachGiaCong.map((gc) => (
                    <option key={gc} value={gc}>
                      {gc}
                    </option>
                  ))}
                </select>
                <div className="absolute right-2 sm:right-2.5 pointer-events-none text-slate-400 text-[10px]">▼</div>
              </div>
            </div>
          )}

          {/* Sắp xếp theo mã mới nhất / cũ nhất */}
          {setSortBy && (
            <div className="col-span-2 md:col-span-1 lg:col-span-1 relative">
              <div className="relative flex items-center">
                <ArrowUpDown className="w-3.5 h-3.5 text-amber-600 absolute left-2.5 pointer-events-none" />
                <select
                  aria-label="Sắp xếp lệnh cắt"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value)}
                  className="w-full pl-7 pr-5 py-1.5 sm:py-2 text-xs md:text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 font-medium text-slate-700 transition appearance-none cursor-pointer truncate"
                >
                  <option value="id_desc">Mới ↓</option>
                  <option value="id_asc">Cũ ↑</option>
                  <option value="deadline_asc">Hạn gần</option>
                  <option value="deadline_desc">Hạn xa</option>
                  <option value="sl_desc">SL ↓</option>
                  <option value="sl_asc">SL ↑</option>
                </select>
                <div className="absolute right-1.5 pointer-events-none text-slate-400 text-[10px]">▼</div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Dòng đặt lại bộ lọc */}
      {hasActiveFilters && onResetFilters && (
        <div className="flex items-center justify-between pt-1 text-xs text-slate-500">
          <span className="inline-flex items-center gap-1 text-amber-700 font-semibold bg-amber-50 px-2.5 py-0.5 rounded-full border border-amber-200">
            <Filter className="w-3 h-3" /> Đang lọc danh sách
          </span>
          <button
            type="button"
            onClick={onResetFilters}
            className="inline-flex items-center gap-1 text-slate-500 hover:text-rose-600 font-bold transition-colors"
          >
            <RotateCcw className="w-3 h-3" /> Đặt lại bộ lọc
          </button>
        </div>
      )}
    </div>
  );
}

// ============ MAU SECTION (CD + CP) ============
interface MauSectionProps {
  dsMauCongDoan: any[];
  dsMauChiPhi: any[];
  showDanhSachMau: boolean;
  setShowDanhSachMau: (v: boolean | ((prev: boolean) => boolean)) => void;
  expandedMauCD: string | null;
  setExpandedMauCD: (v: string | null) => void;
  expandedMauCP: string | null;
  setExpandedMauCP: (v: string | null) => void;
  onEditCD: (m: any) => void;
  onEditCP: (m: any) => void;
  onDeleteCD: (id: string) => void;
  onDeleteCP: (id: string) => void;
}

export function MauSection({ dsMauCongDoan, dsMauChiPhi, showDanhSachMau, setShowDanhSachMau, expandedMauCD, setExpandedMauCD, expandedMauCP, setExpandedMauCP, onEditCD, onEditCP, onDeleteCD, onDeleteCP }: MauSectionProps) {
  const [pendingDeleteTemplate, setPendingDeleteTemplate] = useState<{
    kind: "cd" | "cp";
    id: string;
    ten: string;
    stageCount: number;
  } | null>(null);

  if (dsMauCongDoan.length === 0 && dsMauChiPhi.length === 0) return null;

  return (
    <>
      <div className="card rounded-2xl border border-slate-200/80 dark:border-slate-700 shadow-sm overflow-hidden mb-2 bg-white dark:bg-slate-900">
        <button
          type="button"
          onClick={() => setShowDanhSachMau(v => !v)}
          className="w-full flex items-center justify-between px-3 py-2.5 sm:px-5 sm:py-3 text-xs sm:text-sm font-bold bg-gradient-to-r from-white via-slate-50/70 to-teal-50/40 dark:from-slate-900 dark:to-slate-800/80 hover:from-slate-50 transition"
        >
          <span className="flex flex-wrap items-center gap-1.5 sm:gap-2 text-slate-800 dark:text-white min-w-0">
            <span className="w-6 h-6 sm:w-7 sm:h-7 rounded-lg bg-[#0F3D4C]/10 text-[#0F3D4C] dark:text-teal-300 flex items-center justify-center shrink-0">
              <Layers className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </span>
            <span>Mẫu đã lưu</span>
            <span className="px-2 py-0.5 rounded-full bg-teal-50 text-teal-800 border border-teal-200/80 dark:bg-teal-950/60 dark:text-teal-300 text-[11px] sm:text-xs font-bold">
              {dsMauCongDoan.length} công đoạn
            </span>
            <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 text-[11px] sm:text-xs font-bold">
              {dsMauChiPhi.length} bảng chi phí
            </span>
          </span>
          <ChevronDown className={`w-4 h-4 text-slate-400 shrink-0 transition-transform duration-200 ${showDanhSachMau ? "rotate-180" : ""}`} />
        </button>

        {showDanhSachMau && (
          <div className="border-t border-slate-200 dark:border-slate-700 p-3 sm:p-5 bg-slate-50/70 dark:bg-slate-900/40 space-y-4 sm:space-y-5">
            {/* Mẫu Công Đoạn: Lướt ngang trên PWA mobile, lưới 4 cột đều nhau trên desktop */}
            <div className="space-y-2.5 sm:space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="w-6 h-6 rounded-lg bg-[#0F3D4C]/10 text-[#0F3D4C] dark:text-teal-300 flex items-center justify-center shrink-0">
                    <Layers className="w-3.5 h-3.5" />
                  </span>
                  <div>
                    <h4 className="text-xs font-extrabold text-[#0F3D4C] dark:text-teal-300 uppercase tracking-wider">
                      Mẫu Công Đoạn ({dsMauCongDoan.length})
                    </h4>
                    <p className="hidden sm:block text-[11px] text-slate-500">
                      Quy trình chuẩn &amp; đơn giá gia công theo sản phẩm — bấm <strong>Xem chi tiết</strong> để mở từng khâu
                    </p>
                  </div>
                </div>
                <span className="text-[10px] font-semibold text-slate-400 sm:hidden">Vuốt ngang →</span>
              </div>

              <div className="flex sm:grid overflow-x-auto sm:overflow-visible snap-x snap-mandatory sm:grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-3.5 items-start no-scrollbar pb-1 sm:pb-0">
                {dsMauCongDoan.map((m) => {
                  const stages = Array.isArray(m.giaCong) ? m.giaCong : [];
                  const summary = summarizeMauCongDoan(stages);
                  const isStandard = STANDARD_MAU_CONG_DOAN_IDS.has(String(m.id || ""));
                  const isExpanded = expandedMauCD === m.id;
                  const noiBoPct =
                    summary.totalDonGia > 0
                      ? Math.round((summary.noiBoDonGia / summary.totalDonGia) * 100)
                      : 100;
                  const ngoaiPct = Math.max(0, 100 - noiBoPct);

                  return (
                    <div
                      key={m.id}
                      className={`group min-w-[270px] w-[82vw] sm:w-auto sm:min-w-0 shrink-0 snap-start rounded-2xl border bg-white dark:bg-slate-900 shadow-xs hover:shadow-md transition-all overflow-hidden flex flex-col ${
                        isExpanded
                          ? "border-[#0F3D4C]/50 ring-2 ring-[#0F3D4C]/10"
                          : isStandard
                            ? "border-slate-200/90 dark:border-slate-700 hover:border-teal-300"
                            : "border-sky-200/90 dark:border-sky-800 hover:border-sky-400"
                      }`}
                    >
                      {/* Top Header Band */}
                      <div
                        className={`px-4 py-3 border-b flex items-start justify-between gap-2 ${
                          isStandard
                            ? "bg-gradient-to-r from-slate-50/90 via-white to-teal-50/40 dark:from-slate-800/80 dark:to-slate-900 border-slate-100 dark:border-slate-800"
                            : "bg-gradient-to-r from-sky-50/60 via-white to-slate-50/50 dark:from-sky-950/30 dark:to-slate-900 border-sky-100 dark:border-sky-900/50"
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span
                              className={`w-2 h-2 rounded-full shrink-0 ${
                                isStandard ? "bg-[#0F3D4C] dark:bg-teal-400" : "bg-sky-600"
                              }`}
                            />
                            <h5 className="font-extrabold text-sm text-slate-900 dark:text-white truncate">
                              {m.ten}
                            </h5>
                          </div>
                          <div className="mt-1.5 flex items-center gap-1.5">
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${
                                isStandard
                                  ? "bg-teal-50 text-teal-800 border border-teal-200/80 dark:bg-teal-950/50 dark:text-teal-300 dark:border-teal-800"
                                  : "bg-sky-50 text-sky-700 border border-sky-200/80 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800"
                              }`}
                            >
                              {isStandard ? "Chuẩn 10 bước" : "Tùy chỉnh"}
                            </span>
                            <span className="text-[11px] font-semibold text-slate-500">
                              {stages.length} khâu
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => onEditCD(m)}
                            aria-label={`Sửa mẫu ${m.ten}`}
                            title="Sửa mẫu công đoạn"
                            className="p-1.5 rounded-lg text-slate-500 hover:text-sky-600 hover:bg-sky-50 dark:hover:bg-sky-950/40 border border-transparent hover:border-sky-200 transition"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setPendingDeleteTemplate({
                                kind: "cd",
                                id: m.id,
                                ten: m.ten,
                                stageCount: stages.length,
                              })
                            }
                            aria-label={`Xóa mẫu ${m.ten}`}
                            title="Xóa mẫu công đoạn"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 border border-transparent hover:border-rose-200 transition"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Hero Unit Price + Split Breakdown */}
                      <div className="px-4 py-3 space-y-2.5 flex-1">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                            Tổng gia công
                          </span>
                          <div className="text-right">
                            <span className="text-lg font-black text-emerald-600 dark:text-emerald-400 tabular-nums">
                              {summary.totalDonGia.toLocaleString("vi-VN")}đ
                            </span>
                            <span className="text-[11px] font-semibold text-slate-400 ml-0.5">/sp</span>
                          </div>
                        </div>

                        {/* Proportion Bar */}
                        <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden flex">
                          {summary.noiBoDonGia > 0 && (
                            <div
                              className="h-full bg-teal-600"
                              style={{ width: `${noiBoPct}%` }}
                            />
                          )}
                          {summary.ngoaiDonGia > 0 && (
                            <div
                              className="h-full bg-amber-500"
                              style={{ width: `${ngoaiPct}%` }}
                            />
                          )}
                        </div>

                        <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                          <div className="rounded-lg bg-teal-50/70 dark:bg-teal-950/30 border border-teal-200/70 dark:border-teal-900/50 px-2.5 py-1.5">
                            <div className="flex items-center gap-1 text-teal-800 dark:text-teal-300 font-semibold">
                              <Building2 className="w-3 h-3 shrink-0 text-teal-600" />
                              <span>Nội bộ ({summary.noiBoCount})</span>
                            </div>
                            <div className="font-bold text-slate-900 dark:text-teal-100 tabular-nums mt-0.5">
                              {summary.noiBoDonGia.toLocaleString("vi-VN")}đ
                            </div>
                          </div>
                          <div className="rounded-lg bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-900/50 px-2.5 py-1.5">
                            <div className="flex items-center gap-1 text-amber-800 dark:text-amber-300 font-semibold">
                              <Factory className="w-3 h-3 shrink-0 text-amber-600" />
                              <span>GC ngoài ({summary.ngoaiCount})</span>
                            </div>
                            <div className="font-bold text-slate-900 dark:text-amber-100 tabular-nums mt-0.5">
                              {summary.ngoaiDonGia.toLocaleString("vi-VN")}đ
                            </div>
                          </div>
                        </div>

                        {/* Preview of Top Stages */}
                        <div className="flex flex-wrap items-center gap-1 pt-0.5">
                          {stages.slice(0, 4).map((k: any, idx: number) => {
                            const out = isStageOutsourceType(k);
                            return (
                              <span
                                key={idx}
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-slate-50 text-slate-700 border border-slate-200/80 dark:bg-slate-800 dark:text-slate-300"
                              >
                                <span
                                  className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                    out ? "bg-amber-500" : "bg-teal-600"
                                  }`}
                                />
                                <span className="text-slate-400">{idx + 1}.</span>
                                {k.tenCongDoan}
                              </span>
                            );
                          })}
                          {stages.length > 4 && (
                            <span className="text-[10px] font-bold text-slate-400 px-1">
                              +{stages.length - 4} khâu
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Card Footer Expand Toggle */}
                      <button
                        type="button"
                        onClick={() => setExpandedMauCD(isExpanded ? null : m.id)}
                        className={`w-full px-4 py-2 border-t text-xs font-bold flex items-center justify-between transition ${
                          isExpanded
                            ? "bg-[#0F3D4C] text-white border-[#0F3D4C]"
                            : "bg-slate-50/80 dark:bg-slate-800/40 text-[#0F3D4C] dark:text-teal-300 border-slate-100 dark:border-slate-800 hover:bg-slate-100/80"
                        }`}
                      >
                        <span>{isExpanded ? "Thu gọn danh sách" : `Xem chi tiết (${stages.length} khâu)`}</span>
                        <ChevronRight className={`w-3.5 h-3.5 transition-transform ${isExpanded ? "rotate-90" : ""}`} />
                      </button>

                      {/* Expanded Stage Table */}
                      {isExpanded && (
                        <div className="border-t border-slate-200/80 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-800/40 px-3 py-2.5 space-y-1.5">
                          {stages.map((k: any, i: number) => {
                            const out = isStageOutsourceType(k);
                            return (
                              <div
                                key={i}
                                className="flex items-center justify-between gap-2 text-xs bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 rounded-lg px-2.5 py-1.5"
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <span
                                    className={`w-5 h-5 rounded-md text-[10px] font-bold flex items-center justify-center shrink-0 ${
                                      out
                                        ? "bg-amber-100 text-amber-800"
                                        : "bg-teal-100 text-teal-800"
                                    }`}
                                  >
                                    {i + 1}
                                  </span>
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-1.5">
                                      <span className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                                        {k.tenCongDoan}
                                      </span>
                                      <span
                                        className={`text-[9px] font-bold px-1.5 py-0.2 rounded ${
                                          out
                                            ? "bg-amber-50 text-amber-800 border border-amber-200/70"
                                            : "bg-teal-50 text-teal-800 border border-teal-200/70"
                                        }`}
                                      >
                                        {out ? "GC ngoài" : "Nội bộ"}
                                      </span>
                                    </div>
                                    {k.nguoiTen && (
                                      <div className="text-[10px] text-slate-400 truncate">
                                        {k.nguoiTen}
                                      </div>
                                    )}
                                  </div>
                                </div>
                                <span className="font-bold text-slate-800 dark:text-slate-200 shrink-0 tabular-nums">
                                  {(k.donGia || 0).toLocaleString("vi-VN")}đ
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Bảng Chi Phí Cố Định: Gọn đẹp phía dưới, không để khoảng trống lớn */}
            {dsMauChiPhi.length > 0 && (
              <div className="pt-3 border-t border-slate-200/80 dark:border-slate-700 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="w-6 h-6 rounded-lg bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300 flex items-center justify-center">
                      <Wallet className="w-3.5 h-3.5" />
                    </span>
                    <div>
                      <h4 className="text-xs font-extrabold text-emerald-700 dark:text-emerald-400 uppercase tracking-wider">
                        Bảng Chi Phí Cố Định ({dsMauChiPhi.length})
                      </h4>
                      <p className="text-[11px] text-slate-500">
                        Định mức vận hành, khấu hao &amp; bao bì tính vào giá vốn
                      </p>
                    </div>
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 items-start">
                  {dsMauChiPhi.map((m) => {
                    const totalCP = Object.values(m.chiPhi || {}).reduce((s: number, v: any) => s + (Number(v) || 0), 0);
                    const entries = Object.entries(m.chiPhi || {});
                    const isExpanded = expandedMauCP === m.id;
                    return (
                      <div
                        key={m.id}
                        className="rounded-2xl border border-emerald-200/80 dark:border-emerald-800 bg-white dark:bg-slate-900 shadow-xs hover:shadow-md transition-all overflow-hidden"
                      >
                        <div className="px-4 py-3 flex items-center justify-between gap-3">
                          <button
                            type="button"
                            onClick={() => setExpandedMauCP(isExpanded ? null : m.id)}
                            className="flex-1 min-w-0 text-left flex items-center justify-between gap-3"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                                <span className="font-bold text-sm text-slate-800 dark:text-white truncate">
                                  {m.ten}
                                </span>
                              </div>
                              <div className="text-[11px] text-slate-400 mt-0.5">
                                {entries.length} khoản mục
                              </div>
                            </div>
                            <div className="text-right shrink-0">
                              <span className="text-base font-black text-emerald-600 dark:text-emerald-400 tabular-nums">
                                {totalCP.toLocaleString("vi-VN")}đ
                              </span>
                              <span className="text-[11px] font-semibold text-slate-400 ml-0.5">/sp</span>
                            </div>
                          </button>
                          <div className="flex items-center gap-1 shrink-0 border-l border-slate-100 dark:border-slate-800 pl-2">
                            <button
                              type="button"
                              onClick={() => onEditCP(m)}
                              aria-label={`Sửa bảng giá ${m.ten}`}
                              title="Sửa bảng giá"
                              className="p-1.5 rounded-lg text-slate-500 hover:text-sky-600 hover:bg-sky-50 border border-transparent hover:border-sky-200 transition"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setPendingDeleteTemplate({
                                  kind: "cp",
                                  id: m.id,
                                  ten: m.ten,
                                  stageCount: entries.length,
                                })
                              }
                              aria-label={`Xóa bảng giá ${m.ten}`}
                              title="Xóa bảng giá"
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 border border-transparent hover:border-rose-200 transition"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                        {isExpanded && (
                          <div className="border-t border-emerald-100 dark:border-emerald-900 bg-emerald-50/40 dark:bg-emerald-950/20 px-4 py-2.5 space-y-1.5">
                            {entries.map(([key, val]: [string, any]) => (
                              <div key={key} className="flex justify-between text-xs bg-white dark:bg-slate-900 rounded-lg px-2.5 py-1.5 border border-emerald-100/80">
                                <span className="text-slate-600 dark:text-slate-300 font-medium">{key}</span>
                                <span className="font-bold text-emerald-700 dark:text-emerald-300 tabular-nums">
                                  {(Number(val) || 0).toLocaleString("vi-VN")}đ
                                </span>
                              </div>
                            ))}
                            <div className="flex justify-between text-xs pt-1.5 border-t border-emerald-200/70 mt-1">
                              <span className="font-bold text-slate-700 dark:text-slate-200">Tổng chi phí cố định/SP</span>
                              <span className="font-extrabold text-emerald-600 tabular-nums">
                                {totalCP.toLocaleString("vi-VN")}đ
                              </span>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(pendingDeleteTemplate)}
        onClose={() => setPendingDeleteTemplate(null)}
        onConfirm={() => {
          if (!pendingDeleteTemplate) return;
          if (pendingDeleteTemplate.kind === "cd") {
            onDeleteCD(pendingDeleteTemplate.id);
          } else {
            onDeleteCP(pendingDeleteTemplate.id);
          }
          setPendingDeleteTemplate(null);
        }}
        variant="danger"
        title={pendingDeleteTemplate?.kind === "cd" ? "Xác nhận xóa mẫu công đoạn" : "Xác nhận xóa bảng chi phí"}
        description={
          pendingDeleteTemplate
            ? `Bạn có đồng ý xóa ${pendingDeleteTemplate.kind === "cd" ? "mẫu công đoạn" : "bảng chi phí"} "${pendingDeleteTemplate.ten}" (${pendingDeleteTemplate.stageCount} mục) không?`
            : ""
        }
        confirmLabel="Đồng ý xóa"
        cancelLabel="Huỷ"
      />
    </>
  );
}
