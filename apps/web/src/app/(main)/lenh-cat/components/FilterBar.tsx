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
} from "lucide-react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/ui";
import { TRANG_THAI_LC_LABELS, LOAI_SP_LABELS, type TrangThaiLenhCat } from "@/lib/data/lenh-cat-store";
import {
  isStageOutsourceType,
  STANDARD_MAU_CONG_DOAN_IDS,
  summarizeMauCongDoan,
} from "@/lib/mau-cong-doan-defaults";
import { FILTER_STATUSES, type FilterLenhCatTab } from "../data";

interface FilterBarProps {
  filterTrangThai: FilterLenhCatTab;
  setFilterTrangThai: (v: FilterLenhCatTab) => void;
  totalCount: number;
  counts: Record<string, number>;
  onCreateCD: () => void;
  onCreateCP: () => void;
  searchTerm?: string;
  setSearchTerm?: (v: string) => void;
  selectedLoaiSP?: string;
  setSelectedLoaiSP?: (v: string) => void;
  danhSachLoaiSP?: string[];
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
  selectedLoaiSP = "ALL",
  setSelectedLoaiSP,
  danhSachLoaiSP = [],
  selectedGiaCong = "ALL",
  setSelectedGiaCong,
  danhSachGiaCong = [],
  sortBy = "id_desc",
  setSortBy,
  hasActiveFilters = false,
  onResetFilters
}: FilterBarProps) {
  return (
    <div className="bg-white p-3.5 rounded-2xl border border-slate-200/80 shadow-sm mb-4 space-y-3">
      {/* Hàng 1: Tabs Trạng thái và Nút tạo mẫu */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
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
          <button onClick={onCreateCD} className="px-3 sm:px-4 py-2 rounded-xl text-xs font-bold transition-all border border-violet-200 text-violet-600 bg-violet-50 hover:bg-violet-100 hover:border-violet-300 text-center whitespace-nowrap">
            + Mẫu công đoạn
          </button>
          <button onClick={onCreateCP} className="px-3 sm:px-4 py-2 rounded-xl text-xs font-bold transition-all border border-emerald-200 text-emerald-600 bg-emerald-50 hover:bg-emerald-100 hover:border-emerald-300 text-center whitespace-nowrap">
            + Bảng chi phí
          </button>
        </div>
      </div>

      {/* Hàng 2: Thanh tìm kiếm Mã SP, Mã Lệnh, Phân loại, Gia công nhận, Sắp xếp */}
      {setSearchTerm && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 pt-2 border-t border-slate-100">
          {/* Ô tìm kiếm */}
          <div className="lg:col-span-5 relative">
            <div className="relative flex items-center">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Tìm mã SP (VD: M01), mã lệnh cắt (LC-...), tên SP..."
                className="w-full pl-9 pr-8 py-2 text-xs md:text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 font-medium placeholder:text-slate-400 transition"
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

          {/* Phân loại SP */}
          {setSelectedLoaiSP && (
            <div className="lg:col-span-3 relative">
              <div className="relative flex items-center">
                <Layers className="w-3.5 h-3.5 text-teal-600 absolute left-3 pointer-events-none" />
                <select
                  value={selectedLoaiSP}
                  onChange={(e) => setSelectedLoaiSP(e.target.value)}
                  className="w-full pl-8 pr-7 py-2 text-xs md:text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 font-medium text-slate-700 transition appearance-none cursor-pointer"
                >
                  <option value="ALL">Tất cả loại SP ({danhSachLoaiSP.length})</option>
                  {danhSachLoaiSP.map((loai) => (
                    <option key={loai} value={loai}>
                      {LOAI_SP_LABELS[loai as keyof typeof LOAI_SP_LABELS] || loai}
                    </option>
                  ))}
                </select>
                <div className="absolute right-2.5 pointer-events-none text-slate-400 text-[10px]">▼</div>
              </div>
            </div>
          )}

          {/* Người phụ trách */}
          {setSelectedGiaCong && (
            <div className="lg:col-span-2 relative">
              <div className="relative flex items-center">
                <User className="w-3.5 h-3.5 text-indigo-600 absolute left-3 pointer-events-none" />
                <select
                  value={selectedGiaCong}
                  onChange={(e) => setSelectedGiaCong(e.target.value)}
                  className="w-full pl-8 pr-7 py-2 text-xs md:text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 font-medium text-slate-700 transition appearance-none cursor-pointer"
                >
                  <option value="ALL">Người phụ trách ({danhSachGiaCong.length})</option>
                  {danhSachGiaCong.map((gc) => (
                    <option key={gc} value={gc}>
                      {gc}
                    </option>
                  ))}
                </select>
                <div className="absolute right-2.5 pointer-events-none text-slate-400 text-[10px]">▼</div>
              </div>
            </div>
          )}

          {/* Sắp xếp theo mã mới nhất / cũ nhất */}
          {setSortBy && (
            <div className="lg:col-span-2 relative">
              <div className="relative flex items-center">
                <ArrowUpDown className="w-3.5 h-3.5 text-amber-600 absolute left-3 pointer-events-none" />
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value)}
                  className="w-full pl-8 pr-7 py-2 text-xs md:text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 font-medium text-slate-700 transition appearance-none cursor-pointer"
                >
                  <option value="id_desc">Mã mới nhất ↓</option>
                  <option value="id_asc">Mã cũ nhất ↑</option>
                  <option value="deadline_asc">Hạn giao gần nhất</option>
                  <option value="deadline_desc">Hạn giao xa nhất</option>
                  <option value="sl_desc">Số lượng nhiều nhất</option>
                  <option value="sl_asc">Số lượng ít nhất</option>
                </select>
                <div className="absolute right-2.5 pointer-events-none text-slate-400 text-[10px]">▼</div>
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
          className="w-full flex items-center justify-between px-4 sm:px-5 py-3 text-sm font-bold bg-gradient-to-r from-white via-slate-50/70 to-teal-50/40 dark:from-slate-900 dark:to-slate-800/80 hover:from-slate-50 transition"
        >
          <span className="flex flex-wrap items-center gap-2 text-slate-800 dark:text-white">
            <span className="w-7 h-7 rounded-lg bg-[#0F3D4C]/10 text-[#0F3D4C] dark:text-teal-300 flex items-center justify-center">
              <Layers className="w-4 h-4" />
            </span>
            <span>Danh sách mẫu đã lưu</span>
            <span className="px-2.5 py-0.5 rounded-full bg-violet-100 text-violet-700 dark:bg-violet-950/60 dark:text-violet-300 text-xs font-bold">
              {dsMauCongDoan.length} công đoạn
            </span>
            <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 text-xs font-bold">
              {dsMauChiPhi.length} bảng chi phí
            </span>
          </span>
          <ChevronDown className={`w-4 h-4 text-slate-400 transition-transform duration-200 ${showDanhSachMau ? "rotate-180" : ""}`} />
        </button>

        {showDanhSachMau && (
          <div className="border-t border-slate-200 dark:border-slate-700 p-4 sm:p-5 bg-slate-50/70 dark:bg-slate-900/40 grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Mẫu Công Đoạn (2/3 width on large screens -> 2x2 grid) */}
            <div className="lg:col-span-8 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs font-extrabold text-[#0F3D4C] dark:text-teal-300 uppercase tracking-wider flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5" />
                    Mẫu Công Đoạn ({dsMauCongDoan.length})
                  </h4>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Quy trình chuẩn & đơn giá gia công trên từng sản phẩm — bấm vào thẻ để xem chi tiết từng khâu
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-start">
                {dsMauCongDoan.map((m) => {
                  const stages = Array.isArray(m.giaCong) ? m.giaCong : [];
                  const summary = summarizeMauCongDoan(stages);
                  const isStandard = STANDARD_MAU_CONG_DOAN_IDS.has(String(m.id || ""));
                  const isExpanded = expandedMauCD === m.id;

                  return (
                    <div
                      key={m.id}
                      className={`rounded-2xl border bg-white dark:bg-slate-900 shadow-xs hover:shadow-md transition-all overflow-hidden flex flex-col border-t-[3px] ${
                        isStandard
                          ? "border-slate-200/90 dark:border-slate-700 border-t-[#0F3D4C]"
                          : "border-violet-200/90 dark:border-violet-800 border-t-violet-500"
                      }`}
                    >
                      {/* Card Header */}
                      <div className="p-3.5 flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => setExpandedMauCD(isExpanded ? null : m.id)}
                          className="flex-1 min-w-0 text-left group"
                        >
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-bold text-sm text-slate-900 dark:text-white group-hover:text-[#0F3D4C] dark:group-hover:text-teal-300 transition">
                              {m.ten}
                            </span>
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                isStandard
                                  ? "bg-teal-50 text-teal-700 border border-teal-200/80 dark:bg-teal-950/50 dark:text-teal-300 dark:border-teal-800"
                                  : "bg-violet-50 text-violet-700 border border-violet-200/80 dark:bg-violet-950/50 dark:text-violet-300 dark:border-violet-800"
                              }`}
                            >
                              {isStandard ? "Chuẩn 10 bước" : "Tùy chỉnh"}
                            </span>
                            <span className="text-xs font-medium text-slate-400">
                              ({stages.length} khâu)
                            </span>
                          </div>

                          {/* Cost Summary Strip */}
                          <div className="mt-2 flex flex-wrap items-baseline justify-between gap-2">
                            <span className="text-base font-extrabold text-emerald-600 dark:text-emerald-400">
                              {summary.totalDonGia.toLocaleString("vi-VN")}đ
                              <span className="text-[11px] font-semibold text-slate-400 ml-0.5">/sp</span>
                            </span>
                            <div className="flex items-center gap-2 text-[11px] text-slate-500">
                              <span className="inline-flex items-center gap-1 text-teal-700 dark:text-teal-300 font-semibold">
                                <Building2 className="w-3 h-3" />
                                {summary.noiBoCount} nội bộ ({summary.noiBoDonGia.toLocaleString("vi-VN")}đ)
                              </span>
                              <span className="text-slate-300">·</span>
                              <span className="inline-flex items-center gap-1 text-fuchsia-700 dark:text-fuchsia-300 font-semibold">
                                <Factory className="w-3 h-3" />
                                {summary.ngoaiCount} GC ({summary.ngoaiDonGia.toLocaleString("vi-VN")}đ)
                              </span>
                            </div>
                          </div>
                        </button>

                        {/* Actions */}
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => onEditCD(m)}
                            aria-label={`Sửa mẫu ${m.ten}`}
                            title="Sửa mẫu công đoạn"
                            className="p-1.5 rounded-lg text-sky-600 hover:bg-sky-50 dark:hover:bg-sky-950/40 border border-transparent hover:border-sky-200 transition"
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
                            className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 border border-transparent hover:border-rose-200 transition"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Mini Stage Pipeline Preview Bar */}
                      <button
                        type="button"
                        onClick={() => setExpandedMauCD(isExpanded ? null : m.id)}
                        className="px-3.5 pb-3 pt-0.5 text-left flex items-center justify-between gap-2 border-t border-slate-100 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-800/20 hover:bg-slate-50 transition"
                      >
                        <div className="flex flex-wrap items-center gap-1 py-1.5 flex-1 min-w-0">
                          {stages.slice(0, 5).map((k: any, idx: number) => {
                            const out = isStageOutsourceType(k);
                            return (
                              <span
                                key={idx}
                                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-semibold ${
                                  out
                                    ? "bg-fuchsia-50 text-fuchsia-700 dark:bg-fuchsia-950/40 dark:text-fuchsia-300"
                                    : "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                                }`}
                              >
                                <span className="opacity-60">{idx + 1}.</span>
                                {k.tenCongDoan}
                              </span>
                            );
                          })}
                          {stages.length > 5 && (
                            <span className="text-[10px] font-bold text-slate-400 px-1">
                              +{stages.length - 5} khâu
                            </span>
                          )}
                        </div>
                        <span className="inline-flex items-center gap-0.5 text-[11px] font-bold text-[#0F3D4C] dark:text-teal-300 shrink-0">
                          {isExpanded ? "Thu gọn" : "Chi tiết"}
                          <ChevronRight className={`w-3.5 h-3.5 transition-transform ${isExpanded ? "rotate-90" : ""}`} />
                        </span>
                      </button>

                      {/* Expanded Stage Table */}
                      {isExpanded && (
                        <div className="border-t border-slate-200/80 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/40 px-3.5 py-2.5 space-y-1.5">
                          {stages.map((k: any, i: number) => {
                            const out = isStageOutsourceType(k);
                            return (
                              <div
                                key={i}
                                className="flex items-center justify-between gap-2 text-xs bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-lg px-2.5 py-1.5"
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <span
                                    className={`w-5 h-5 rounded-md text-[10px] font-bold flex items-center justify-center shrink-0 ${
                                      out
                                        ? "bg-fuchsia-100 text-fuchsia-700"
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
                                            ? "bg-fuchsia-50 text-fuchsia-700"
                                            : "bg-teal-50 text-teal-700"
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
                                <span className="font-bold text-violet-700 dark:text-violet-300 shrink-0 tabular-nums">
                                  {(k.donGia || 0).toLocaleString("vi-VN")}đ
                                </span>
                              </div>
                            );
                          })}
                          <div className="flex items-center justify-between text-xs pt-2 border-t border-slate-200/80 dark:border-slate-700 mt-1">
                            <span className="font-bold text-slate-700 dark:text-slate-200">Tổng gia công/SP</span>
                            <span className="font-extrabold text-emerald-600 dark:text-emerald-400 text-sm tabular-nums">
                              {summary.totalDonGia.toLocaleString("vi-VN")}đ
                            </span>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Bảng Chi Phí Cố Định (1/3 width on large screens) */}
            <div className="lg:col-span-4 space-y-3">
              <div>
                <h4 className="text-xs font-extrabold text-emerald-700 dark:text-emerald-400 uppercase tracking-wider flex items-center gap-1.5">
                  <Wallet className="w-3.5 h-3.5" />
                  Bảng Chi Phí Cố Định ({dsMauChiPhi.length})
                </h4>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Định mức vận hành, khấu hao & bao bì tính vào giá vốn
                </p>
              </div>
              <div className="space-y-3">
                {dsMauChiPhi.map((m) => {
                  const totalCP = Object.values(m.chiPhi || {}).reduce((s: number, v: any) => s + (Number(v) || 0), 0);
                  const entries = Object.entries(m.chiPhi || {});
                  const isExpanded = expandedMauCP === m.id;
                  return (
                    <div
                      key={m.id}
                      className="rounded-2xl border border-emerald-200/80 dark:border-emerald-800 border-t-[3px] border-t-emerald-500 bg-white dark:bg-slate-900 shadow-xs hover:shadow-md transition-all overflow-hidden"
                    >
                      <div className="p-3.5 flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => setExpandedMauCP(isExpanded ? null : m.id)}
                          className="flex-1 min-w-0 text-left"
                        >
                          <div className="flex items-center gap-1.5">
                            <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0"></span>
                            <span className="font-bold text-sm text-slate-800 dark:text-white truncate">
                              {m.ten}
                            </span>
                          </div>
                          <div className="mt-1.5 flex items-baseline justify-between gap-2">
                            <span className="text-base font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums">
                              {totalCP.toLocaleString("vi-VN")}đ
                              <span className="text-[11px] font-semibold text-slate-400 ml-0.5">/sp</span>
                            </span>
                            <span className="text-[11px] text-slate-400">
                              {entries.length} khoản mục
                            </span>
                          </div>
                        </button>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => onEditCP(m)}
                            aria-label={`Sửa bảng giá ${m.ten}`}
                            title="Sửa bảng giá"
                            className="p-1.5 rounded-lg text-sky-600 hover:bg-sky-50 border border-transparent hover:border-sky-200 transition"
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
                            className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 border border-transparent hover:border-rose-200 transition"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                      {isExpanded && (
                        <div className="border-t border-emerald-100 dark:border-emerald-900 bg-emerald-50/40 dark:bg-emerald-950/20 px-3.5 py-2.5 space-y-1.5">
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
