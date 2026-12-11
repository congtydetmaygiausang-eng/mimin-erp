"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  BarChart3,
  Calendar,
  Camera,
  ClipboardCheck,
  Clock3,
  Database,
  Download,
  ListFilter,
  MessageSquareText,
  Plus,
  RefreshCw,
  Scissors,
  Search,
  SlidersHorizontal,
  TrendingUp,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import {
  buildWorkReportsCsv,
  filterReportsByDateOrPrefix,
  KHAU_BAO_CAO_DEFS,
  KHAU_DEF_MAP,
  normalizeEmpCode,
  resolveAdminReportSections,
  summarizeCompanyProduction,
  summarizeEmployeePerformance,
  type AdminReportViewMode,
  type BaoCaoCongViecRecord,
  type DinhMucKhauMap,
  type KhauBaoCao,
  type TrangThaiDuyetBaoCao,
} from "@/lib/bao-cao-cong-viec-utils";
import type { ChamCongRecord } from "@/lib/cham-cong";
import type { BaoCaoEmployeeOption } from "./BaoCaoCongViecModal";
import { BaoCaoChiTietTable, BaoCaoTongTheTable } from "./WorkReportAdminTables";

interface BaoCaoSanLuongTabProps {
  reports: BaoCaoCongViecRecord[];
  quotas: DinhMucKhauMap;
  nhanSu: Array<BaoCaoEmployeeOption & { trangThai?: string }>;
  chamCongRecords: ChamCongRecord[];
  selectedDate: string;
  setSelectedDate: (next: string) => void;
  monthKey: string;
  isAdmin: boolean;
  currentEmployeeMaNV?: string;
  currentAdminName?: string;
  searchQuery?: string;
  boPhanFilter?: string;
  reportSource?: "local" | "supabase";
  pendingReportCount?: number;
  onOpenQuotaModal: () => void;
  onOpenReportModal: (emp?: BaoCaoEmployeeOption, date?: string) => void;
  onDeleteReport: (id: string) => Promise<boolean>;
  onUpdateApproval?: (
    ids: string[],
    trangThaiDuyet: TrangThaiDuyetBaoCao,
    updatedBy?: string
  ) => Promise<{ ok: boolean; synced: boolean; error?: string }>;
  onFlushPendingReports?: () => Promise<number>;
  onRefreshReports?: () => Promise<void>;
}

type StatusNoteFilter = "all" | "da_gui" | "da_duyet" | "has_note";

export function BaoCaoSanLuongTab({
  reports,
  quotas,
  nhanSu,
  chamCongRecords,
  selectedDate,
  setSelectedDate,
  monthKey,
  isAdmin,
  currentEmployeeMaNV,
  currentAdminName = "Admin",
  searchQuery = "",
  boPhanFilter = "all",
  reportSource = "supabase",
  pendingReportCount = 0,
  onOpenQuotaModal,
  onOpenReportModal,
  onDeleteReport,
  onUpdateApproval,
  onFlushPendingReports,
  onRefreshReports,
}: BaoCaoSanLuongTabProps) {
  const [scope, setScope] = useState<"day" | "month" | "all">("day");
  const [khauFilter, setKhauFilter] = useState<"all" | KhauBaoCao>("all");
  const [employeeFilter, setEmployeeFilter] = useState<string>("all");
  const [localDeptFilter, setLocalDeptFilter] = useState<string>(boPhanFilter || "all");
  const [statusNoteFilter, setStatusNoteFilter] = useState<StatusNoteFilter>("all");
  const [localSearch, setLocalSearch] = useState<string>(searchQuery || "");
  const [viewSection, setViewSection] = useState<AdminReportViewMode>("auto");
  const [refreshing, setRefreshing] = useState(false);

  const effectiveSearch = (localSearch || searchQuery).trim().toLowerCase();
  const effectiveDept = localDeptFilter !== "all" ? localDeptFilter : boPhanFilter;

  const dateOrPrefix =
    scope === "day" ? selectedDate : scope === "month" ? monthKey : "ALL";

  const displayPeriodLabel = useMemo(() => {
    if (scope === "all") return "Tất cả ngày";
    if (scope === "day" && /^\d{4}-\d{2}-\d{2}$/.test(selectedDate)) {
      const [y, m, d] = selectedDate.split("-");
      return `${d}/${m}/${y}`;
    }
    if (/^\d{4}-\d{2}$/.test(monthKey)) {
      const [y, m] = monthKey.split("-");
      return `Tháng ${m}/${y}`;
    }
    return dateOrPrefix;
  }, [scope, selectedDate, monthKey, dateOrPrefix]);

  const normalizedSelfCode = useMemo(
    () => (currentEmployeeMaNV ? normalizeEmpCode(currentEmployeeMaNV) : ""),
    [currentEmployeeMaNV]
  );

  const departmentList = useMemo(
    () =>
      Array.from(new Set(nhanSu.map((n) => n.boPhan).filter(Boolean))).sort((a, b) =>
        a.localeCompare(b, "vi")
      ),
    [nhanSu]
  );

  // Phân quyền dữ liệu (RBAC fail-closed):
  // - Admin: xem toàn bộ nhân sự
  // - Nhân sự thường (!isAdmin): CHỈ xem đúng dữ liệu & báo cáo của chính mình
  const scopedReports = useMemo(() => {
    if (isAdmin) return reports;
    if (!normalizedSelfCode) return [];
    return reports.filter((r) => normalizeEmpCode(r.maNV) === normalizedSelfCode);
  }, [isAdmin, reports, normalizedSelfCode]);

  const filteredNhanSu = useMemo(() => {
    if (!isAdmin) {
      if (!normalizedSelfCode) return [];
      return nhanSu.filter((e) => normalizeEmpCode(e.maNV) === normalizedSelfCode);
    }
    return nhanSu.filter((e) => {
      if (effectiveDept !== "all" && e.boPhan !== effectiveDept) return false;
      if (employeeFilter !== "all" && normalizeEmpCode(e.maNV) !== normalizeEmpCode(employeeFilter)) {
        return false;
      }
      if (effectiveSearch && !`${e.maNV} ${e.hoTen} ${e.boPhan}`.toLowerCase().includes(effectiveSearch)) {
        return false;
      }
      return true;
    });
  }, [isAdmin, normalizedSelfCode, nhanSu, effectiveDept, employeeFilter, effectiveSearch]);

  const filteredReportsScope = useMemo(() => {
    const byDate = filterReportsByDateOrPrefix(scopedReports, dateOrPrefix);
    return byDate.filter((r) => {
      if (isAdmin && effectiveDept !== "all" && r.boPhan !== effectiveDept) return false;
      if (isAdmin && employeeFilter !== "all" && normalizeEmpCode(r.maNV) !== normalizeEmpCode(employeeFilter)) {
        return false;
      }
      if (khauFilter !== "all" && r.khau !== khauFilter) return false;
      if (isAdmin && statusNoteFilter === "da_gui" && r.trangThaiDuyet === "da_duyet") return false;
      if (isAdmin && statusNoteFilter === "da_duyet" && r.trangThaiDuyet !== "da_duyet") return false;
      if (isAdmin && statusNoteFilter === "has_note" && !r.ghiChu.trim()) return false;
      if (
        isAdmin &&
        effectiveSearch &&
        !`${r.maNV} ${r.hoTen} ${r.boPhan} ${r.maSP || ""} ${r.lenhCatId || ""} ${r.mauSac || ""} ${r.ghiChu}`.toLowerCase().includes(effectiveSearch)
      ) {
        return false;
      }
      return true;
    });
  }, [
    isAdmin,
    scopedReports,
    dateOrPrefix,
    effectiveDept,
    employeeFilter,
    khauFilter,
    statusNoteFilter,
    effectiveSearch,
  ]);

  const personalSummary = useMemo(() => {
    let tongSP = 0;
    let tongLoi = 0;
    let tongMaAnh = 0;
    let tongGio = 0;
    for (const r of filteredReportsScope) {
      if (r.khau === "media") tongMaAnh += r.sanLuong || 0;
      else tongSP += r.sanLuong || 0;
      tongLoi += r.sanLuongLoi || 0;
      tongGio += r.soGioLam || 0;
    }
    return {
      tongSP,
      tongLoi,
      tongMaAnh,
      tongGio: Math.round(tongGio * 10) / 10,
      soMuc: filteredReportsScope.length,
    };
  }, [filteredReportsScope]);

  const companySummary = useMemo(() => {
    if (!isAdmin) return null;
    const isUnfilteredCompany =
      effectiveDept === "all" &&
      employeeFilter === "all" &&
      statusNoteFilter === "all" &&
      khauFilter === "all" &&
      !effectiveSearch;
    return summarizeCompanyProduction({
      reports: isUnfilteredCompany ? scopedReports : filteredReportsScope,
      nhanSu: filteredNhanSu,
      chamCongRecords,
      dateOrPrefix,
      quotas,
    });
  }, [
    isAdmin,
    effectiveDept,
    employeeFilter,
    statusNoteFilter,
    khauFilter,
    effectiveSearch,
    scopedReports,
    filteredReportsScope,
    filteredNhanSu,
    chamCongRecords,
    dateOrPrefix,
    quotas,
  ]);

  const employeePerf = useMemo(() => {
    if (!isAdmin) return [];
    return summarizeEmployeePerformance({
      reports: filteredReportsScope,
      nhanSu: filteredNhanSu,
      chamCongRecords,
      dateOrPrefix,
      quotas,
    });
  }, [isAdmin, filteredReportsScope, filteredNhanSu, chamCongRecords, dateOrPrefix, quotas]);

  const adminSectionVisibility = useMemo(
    () =>
      resolveAdminReportSections({
        viewMode: viewSection,
        scope,
        employeeCount: employeePerf.length,
        reportCount: filteredReportsScope.length,
      }),
    [viewSection, scope, employeePerf.length, filteredReportsScope.length]
  );

  const adminNoteStats = useMemo(() => {
    const noteCount = filteredReportsScope.filter((r) => Boolean(r.ghiChu.trim())).length;
    const pendingApprovalCount = filteredReportsScope.filter(
      (r) => r.trangThaiDuyet !== "da_duyet"
    ).length;
    return { noteCount, pendingApprovalCount };
  }, [filteredReportsScope]);

  const handleDelete = async (row: BaoCaoCongViecRecord) => {
    const def = KHAU_DEF_MAP.get(row.khau);
    if (
      !confirm(
        `Xóa báo cáo khâu ${def?.label || row.khau} của ${row.hoTen} (${row.sanLuong} ${def?.unit || ""})?`
      )
    ) {
      return;
    }
    const ok = await onDeleteReport(row.id);
    if (ok) toast.success("Đã xóa báo cáo công việc.");
    else toast.error("Không xóa được báo cáo trên Supabase.");
  };

  const handleUpdateApproval = async (
    ids: string[],
    trangThaiDuyet: TrangThaiDuyetBaoCao
  ) => {
    if (!onUpdateApproval || ids.length === 0) return;
    const res = await onUpdateApproval(ids, trangThaiDuyet, currentAdminName);
    if (res.ok) {
      toast.success(
        trangThaiDuyet === "da_duyet"
          ? `Đã xác nhận xem ${ids.length} phiếu báo cáo công việc.`
          : `Đã chuyển ${ids.length} phiếu về trạng thái mới gửi.`
      );
    } else {
      toast.error(res.error || "Không cập nhật được trạng thái duyệt.");
    }
  };

  const handleRefresh = async () => {
    if (!onRefreshReports) return;
    setRefreshing(true);
    try {
      await onRefreshReports();
      toast.success("Đã đồng bộ dữ liệu báo cáo công việc mới nhất từ Supabase.");
    } finally {
      setRefreshing(false);
    }
  };

  const handleExportCsv = () => {
    if (filteredReportsScope.length === 0) {
      toast.info("Không có báo cáo công việc nào để xuất CSV.");
      return;
    }
    const csv = buildWorkReportsCsv(filteredReportsScope);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `bao-cao-cong-viec-${scope === "all" ? "tat-ca" : dateOrPrefix}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`Đã xuất ${filteredReportsScope.length} dòng báo cáo công việc.`);
  };

  return (
    <div className="space-y-4">
      {/* Header + Nơi lưu trữ Supabase + Bộ lọc toàn diện cho Admin */}
      <section className="card p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <ClipboardCheck className="w-5 h-5 text-teal-600 shrink-0" />
              <span>
                {isAdmin
                  ? "Quản lý báo cáo công việc toàn nhân sự"
                  : "Báo cáo sản lượng cuối ca của tôi"}
              </span>
            </h3>
            <div className="flex flex-wrap items-center gap-2 mt-1">
              <p className="text-[11px] sm:text-xs text-slate-500 leading-snug">
                {isAdmin
                  ? "Theo dõi báo cáo tổng thể từng nhân sự, chi tiết Thời gian · Công việc · Sản lượng · Ghi chú gửi công ty"
                  : "Chọn đúng khâu bạn đã làm hôm nay, nhập sản lượng thực tế và chia sẻ khó khăn gửi công ty"}
              </p>
              {(isAdmin || pendingReportCount > 0) && (
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                    pendingReportCount > 0
                      ? "bg-amber-50 text-amber-800 border-amber-200"
                      : reportSource === "supabase"
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                        : "bg-slate-100 text-slate-600 border-slate-200"
                  }`}
                  title="Bảng lưu trữ trên Supabase: public.bao_cao_cong_viec & public.cau_hinh_dinh_muc_khau"
                >
                  <Database className="w-3 h-3 shrink-0" />
                  <span>
                    {pendingReportCount > 0
                      ? isAdmin
                        ? `Supabase (bao_cao_cong_viec) · ${pendingReportCount} chờ đồng bộ`
                        : `${pendingReportCount} báo cáo chờ đồng bộ`
                      : reportSource === "supabase"
                        ? "Lưu trữ Supabase: bao_cao_cong_viec"
                        : "Lưu cục bộ (tự đồng bộ khi có mạng)"}
                  </span>
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {isAdmin && pendingReportCount > 0 && onFlushPendingReports && (
              <button
                type="button"
                onClick={() => void onFlushPendingReports()}
                className="px-3 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Đồng bộ ngay ({pendingReportCount})</span>
              </button>
            )}
            {isAdmin && onRefreshReports && (
              <button
                type="button"
                onClick={() => void handleRefresh()}
                disabled={refreshing}
                className="px-2.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
                title="Tải dữ liệu mới nhất từ bảng bao_cao_cong_viec trên Supabase"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`} />
                <span className="hidden sm:inline">Làm mới</span>
              </button>
            )}
            {isAdmin && (
              <button
                type="button"
                onClick={handleExportCsv}
                className="px-2.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-teal-600" />
                <span>Xuất CSV</span>
              </button>
            )}
            {isAdmin && (
              <button
                type="button"
                onClick={onOpenQuotaModal}
                className="px-3 py-2 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>Cài định mức/ngày</span>
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                onOpenReportModal(
                  isAdmin && employeeFilter !== "all"
                    ? nhanSu.find((n) => normalizeEmpCode(n.maNV) === normalizeEmpCode(employeeFilter))
                    : undefined,
                  selectedDate
                )
              }
              className="w-full sm:w-auto px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 shadow-xs transition cursor-pointer active:scale-95"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>{isAdmin ? "Nhập báo cáo công việc" : "Báo cáo công việc hôm nay"}</span>
            </button>
          </div>
        </div>

        {/* Hàng lọc 1: Kỳ xem + Nhân sự + Bộ phận + Trạng thái/Ghi chú + Search */}
        <div className="flex flex-col gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl bg-slate-100 p-1 dark:bg-slate-800/70">
              <button
                type="button"
                onClick={() => setScope("day")}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                  scope === "day"
                    ? "bg-white text-teal-700 shadow-xs dark:bg-slate-700 dark:text-teal-300"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Calendar className="w-3.5 h-3.5 shrink-0" />
                <span>Theo ngày</span>
              </button>
              <button
                type="button"
                onClick={() => setScope("month")}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                  scope === "month"
                    ? "bg-white text-teal-700 shadow-xs dark:bg-slate-700 dark:text-teal-300"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <BarChart3 className="w-3.5 h-3.5 shrink-0" />
                <span>Tháng {monthKey}</span>
              </button>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => setScope("all")}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer whitespace-nowrap ${
                    scope === "all"
                      ? "bg-white text-teal-700 shadow-xs dark:bg-slate-700 dark:text-teal-300"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Tất cả ngày
                </button>
              )}
            </div>

            {scope === "day" && (
              <input
                type="date"
                aria-label="Chọn ngày xem báo cáo"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="input h-9 w-full sm:w-40 text-xs sm:text-sm font-bold"
              />
            )}

            {isAdmin && (
              <>
                <select
                  aria-label="Lọc theo nhân sự"
                  value={employeeFilter}
                  onChange={(e) => setEmployeeFilter(e.target.value)}
                  className="input h-9 w-full sm:w-52 text-xs font-semibold"
                >
                  <option value="all">-- Tất cả nhân sự ({nhanSu.length}) --</option>
                  {nhanSu.map((emp) => (
                    <option key={emp.maNV} value={emp.maNV}>
                      {emp.hoTen} ({emp.maNV}) · {emp.boPhan}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Lọc theo bộ phận"
                  value={localDeptFilter}
                  onChange={(e) => setLocalDeptFilter(e.target.value)}
                  className="input h-9 w-full sm:w-40 text-xs font-semibold"
                >
                  <option value="all">Tất cả bộ phận</option>
                  {departmentList.map((dept) => (
                    <option key={dept} value={dept}>
                      {dept}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Lọc trạng thái duyệt và ghi chú"
                  value={statusNoteFilter}
                  onChange={(e) => setStatusNoteFilter(e.target.value as StatusNoteFilter)}
                  className="input h-9 w-full sm:w-48 text-xs font-semibold"
                >
                  <option value="all">Tất cả phiếu & ghi chú</option>
                  <option value="da_gui">Chờ duyệt / Mới gửi</option>
                  <option value="da_duyet">Đã xác nhận xem</option>
                  <option value="has_note">Có ghi chú gửi công ty</option>
                </select>

                <label className="relative flex-1 min-w-[200px]">
                  <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
                  <input
                    type="text"
                    value={localSearch}
                    onChange={(e) => setLocalSearch(e.target.value)}
                    placeholder="Tìm tên NV, mã hàng, lệnh cắt, nội dung ghi chú..."
                    className="input h-9 pl-8 w-full text-xs"
                  />
                </label>
              </>
            )}
          </div>

          {/* Hàng lọc 2: Lọc khâu + Chọn chế độ xem Admin */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-bold text-slate-400 mr-0.5 flex items-center gap-1">
                <ListFilter className="w-3 h-3" /> Khâu:
              </span>
              <button
                type="button"
                onClick={() => setKhauFilter("all")}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer transition shrink-0 whitespace-nowrap ${
                  khauFilter === "all"
                    ? "bg-slate-900 text-white dark:bg-white dark:text-slate-900"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300"
                }`}
              >
                Tất cả
              </button>
              {KHAU_BAO_CAO_DEFS.map((d) => (
                <button
                  key={d.key}
                  type="button"
                  onClick={() => setKhauFilter(d.key)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer transition shrink-0 whitespace-nowrap ${
                    khauFilter === d.key
                      ? d.key === "media"
                        ? "bg-violet-600 text-white"
                        : "bg-teal-700 text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300"
                  }`}
                >
                  {d.label}
                </button>
              ))}
            </div>

            {isAdmin && (
              <div className="inline-flex flex-wrap rounded-xl bg-slate-100 p-1 dark:bg-slate-800/70 self-start">
                {[
                  { id: "auto" as const, label: "Gọn theo kỳ" },
                  { id: "detail" as const, label: "Chi tiết từng phiếu" },
                  { id: "overview" as const, label: "Tổng thể theo NV" },
                  { id: "both" as const, label: "Hiện cả 2 bảng" },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setViewSection(opt.id)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition whitespace-nowrap ${
                      viewSection === opt.id
                        ? "bg-white text-teal-700 shadow-xs dark:bg-slate-700 dark:text-teal-300"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Tóm tắt cá nhân gọn nhẹ cho nhân sự thường (!isAdmin) */}
      {!isAdmin && (
        <div className={`grid gap-2.5 sm:gap-3 ${personalSummary.tongMaAnh > 0 ? "grid-cols-3" : "grid-cols-2"}`}>
          <div className="card p-3 sm:p-4 border border-teal-200/70 dark:border-teal-800/40 flex flex-col justify-between">
            <div className="text-[11px] font-bold uppercase tracking-tight text-slate-500 flex items-center gap-1 whitespace-nowrap">
              <Scissors className="w-3.5 h-3.5 text-teal-600 shrink-0" />
              <span>Sản lượng</span>
            </div>
            <div className="mt-1 text-xl sm:text-2xl font-black text-teal-700 dark:text-teal-300 tabular-nums">
              {personalSummary.tongSP.toLocaleString("vi-VN")}{" "}
              <span className="text-xs font-bold">SP</span>
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              {personalSummary.tongLoi > 0 ? `${personalSummary.tongLoi.toLocaleString("vi-VN")} lỗi` : "Không có lỗi"}
            </div>
          </div>

          {personalSummary.tongMaAnh > 0 && (
            <div className="card p-3 sm:p-4 border border-violet-200/70 dark:border-violet-800/40 bg-violet-50/30 dark:bg-violet-950/10 flex flex-col justify-between">
              <div className="text-[11px] font-bold uppercase tracking-tight text-violet-700 dark:text-violet-300 flex items-center gap-1 whitespace-nowrap">
                <Camera className="w-3.5 h-3.5 text-violet-600 shrink-0" />
                <span>Media</span>
              </div>
              <div className="mt-1 text-xl sm:text-2xl font-black text-violet-700 dark:text-violet-300 tabular-nums">
                {personalSummary.tongMaAnh.toLocaleString("vi-VN")}{" "}
                <span className="text-xs font-bold">mã ảnh</span>
              </div>
              <div className="text-[11px] text-violet-600/80 mt-0.5">Đã hoàn tất</div>
            </div>
          )}

          <div className="card p-3 sm:p-4 border border-sky-200/70 dark:border-sky-800/40 flex flex-col justify-between">
            <div className="text-[11px] font-bold uppercase tracking-tight text-slate-500 flex items-center gap-1 whitespace-nowrap">
              <ClipboardCheck className="w-3.5 h-3.5 text-sky-600 shrink-0" />
              <span>Đã báo cáo</span>
            </div>
            <div className="mt-1 text-xl sm:text-2xl font-black text-sky-700 dark:text-sky-300 tabular-nums">
              {personalSummary.soMuc}{" "}
              <span className="text-xs font-bold">mục</span>
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              Tổng giờ khai: {personalSummary.tongGio}h
            </div>
          </div>
        </div>
      )}

      {/* Bảng điều hành báo cáo công việc toàn công ty: CHỈ dành cho Admin */}
      {isAdmin && companySummary && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="card p-4 border border-teal-200/60 dark:border-teal-800/40">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <Scissors className="w-3.5 h-3.5 text-teal-600" />
                <span>Tổng SL 4 khâu may mặc</span>
              </div>
              <div className="mt-1.5 text-2xl font-black text-teal-700 dark:text-teal-300 tabular-nums">
                {companySummary.tongSanLuongMayMac.toLocaleString("vi-VN")}{" "}
                <span className="text-xs font-bold">SP</span>
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                Cắt · Khuy nút · Ủi · Gấp xếp ({companySummary.tongLoiMayMac.toLocaleString("vi-VN")} lỗi)
              </div>
            </div>

            <div className="card p-4 border border-sky-200/60 dark:border-sky-800/40">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-sky-600" />
                <span>Nhân sự đã báo cáo</span>
              </div>
              <div className="mt-1.5 text-2xl font-black text-sky-700 dark:text-sky-300 tabular-nums">
                {employeePerf.length}{" "}
                <span className="text-xs font-bold">NV ({filteredReportsScope.length} phiếu)</span>
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                {scope === "day" && companySummary.soNguoiDiLam > 0
                  ? `${companySummary.soNguoiDaBaoCao}/${companySummary.soNguoiDiLam} NV đi làm hôm nay đã nộp`
                  : `Kỳ xem: ${displayPeriodLabel}`}
              </div>
            </div>

            <div className="card p-4 border border-violet-200/70 dark:border-violet-800/40 bg-violet-50/20 dark:bg-violet-950/10">
              <div className="text-[11px] font-bold uppercase tracking-wider text-violet-700 dark:text-violet-300 flex items-center gap-1.5">
                <Camera className="w-3.5 h-3.5 text-violet-600" />
                <span>Media & Đóng gói</span>
              </div>
              <div className="mt-1.5 text-2xl font-black text-violet-700 dark:text-violet-300 tabular-nums">
                {companySummary.tongMaAnhMedia.toLocaleString("vi-VN")}{" "}
                <span className="text-xs font-bold">mã ảnh</span>
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                Gấp xếp nhập kho: <b>{companySummary.tongThanhPhamGapXep.toLocaleString("vi-VN")} SP</b>
              </div>
            </div>

            <div className="card p-4 border border-amber-200/70 dark:border-amber-800/40 bg-amber-50/20 dark:bg-amber-950/10">
              <div className="text-[11px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                <MessageSquareText className="w-3.5 h-3.5 text-amber-600" />
                <span>Ghi chú & Chờ duyệt</span>
              </div>
              <div className="mt-1.5 text-2xl font-black text-amber-700 dark:text-amber-300 tabular-nums">
                {adminNoteStats.noteCount}{" "}
                <span className="text-xs font-bold">ghi chú</span>
              </div>
              <div className="text-[11px] text-slate-600 mt-1 flex flex-wrap items-center justify-between gap-1.5">
                <span>{adminNoteStats.pendingApprovalCount} phiếu mới gửi</span>
                <div className="flex items-center gap-2">
                  {adminNoteStats.pendingApprovalCount > 0 && onUpdateApproval && (
                    <button
                      type="button"
                      onClick={() =>
                        void handleUpdateApproval(
                          filteredReportsScope
                            .filter((r) => r.trangThaiDuyet !== "da_duyet")
                            .map((r) => r.id),
                          "da_duyet"
                        )
                      }
                      className="px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold cursor-pointer"
                    >
                      Duyệt nhanh ({adminNoteStats.pendingApprovalCount})
                    </button>
                  )}
                  {adminNoteStats.noteCount > 0 && statusNoteFilter !== "has_note" && (
                    <button
                      type="button"
                      onClick={() => setStatusNoteFilter("has_note")}
                      className="text-amber-700 font-bold underline cursor-pointer"
                    >
                      Lọc ghi chú
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* 1. BÁO CÁO TỔNG THỂ CÔNG VIỆC THEO TỪNG NHÂN SỰ (chỉ hiện khi xem tổng hợp nhiều phiếu/nhiều ngày hoặc người dùng chọn) */}
          {adminSectionVisibility.showOverview && (
            <BaoCaoTongTheTable
              rows={employeePerf}
              periodLabel={displayPeriodLabel}
              selectedEmployeeFilter={employeeFilter}
              onSelectEmployee={(maNV) => {
                setEmployeeFilter(maNV);
                if (maNV !== "all" && viewSection === "overview") setViewSection("both");
              }}
              onOpenReportModal={onOpenReportModal}
              onUpdateApproval={handleUpdateApproval}
            />
          )}

          {/* 2. CHI TIẾT TỪNG PHIẾU BÁO CÁO (5 cột tách bạch rõ ràng) */}
          {adminSectionVisibility.showDetail && (
            <BaoCaoChiTietTable
              reports={filteredReportsScope}
              chamCongRecords={chamCongRecords}
              isAdmin={isAdmin}
              normalizedSelfCode={normalizedSelfCode}
              periodLabel={displayPeriodLabel}
              reportSource={reportSource}
              isSingleReportPerEmployee={adminSectionVisibility.isOneToOneDay}
              onOpenReportModal={onOpenReportModal}
              onDeleteReport={(r) => void handleDelete(r)}
              onUpdateApproval={handleUpdateApproval}
            />
          )}

          {/* 3. Thống kê theo từng khâu & Cảnh báo nút thắt / Chưa nộp báo cáo */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {companySummary.stages.map((st) => {
              const isMedia = st.khau === "media";
              return (
                <div
                  key={st.khau}
                  className={`card p-3.5 border ${
                    isMedia
                      ? "border-violet-200/80 dark:border-violet-800/50"
                      : "border-slate-200/80 dark:border-slate-700/60"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-black ${
                          isMedia
                            ? "bg-violet-100 text-violet-700"
                            : "bg-teal-100 text-teal-800"
                        }`}
                      >
                        {st.label}
                      </span>
                      <div className="mt-1.5 text-xl font-black text-slate-900 dark:text-white tabular-nums">
                        {st.tongSanLuong.toLocaleString("vi-VN")}{" "}
                        <span className="text-xs font-semibold text-slate-500">{st.unit}</span>
                      </div>
                      {st.sharedGroupDedupedSP && st.sharedGroupDedupedSP > 0 ? (
                        <div className="text-[10px] font-bold text-indigo-700 dark:text-indigo-300 mt-0.5">
                          Đã gộp nhóm làm chung (-{st.sharedGroupDedupedSP.toLocaleString("vi-VN")} {st.unit} tránh trùng)
                        </div>
                      ) : null}
                    </div>
                    <div className="text-right">
                      <div className="text-xs font-bold text-slate-600 dark:text-slate-300">
                        {st.soNhanSu} người · {st.tongGio}h
                      </div>
                      <div className="text-[11px] font-semibold text-teal-700 dark:text-teal-300 mt-0.5 flex items-center justify-end gap-1">
                        <TrendingUp className="w-3 h-3" />
                        <span>
                          {st.nangSuatGio} {st.unit}/giờ
                        </span>
                      </div>
                    </div>
                  </div>
                  {st.dinhMucNgay > 0 && st.tyLeDatDinhMuc !== null && (
                    <div className="mt-2 pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px] font-semibold">
                      <span className="text-slate-500">
                        ĐM: {st.dinhMucNgay.toLocaleString("vi-VN")} {st.unit}/ngày
                      </span>
                      <span
                        className={
                          st.tyLeDatDinhMuc >= 100
                            ? "text-emerald-600 font-black"
                            : st.tyLeDatDinhMuc >= 85
                              ? "text-sky-600 font-black"
                              : "text-rose-600 font-black"
                        }
                      >
                        {st.tyLeDatDinhMuc}%
                      </span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {(companySummary.bottlenecks.length > 0 || companySummary.chuaBaoCao.length > 0) && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              {companySummary.bottlenecks.length > 0 && (
                <div className="card p-4 border border-rose-200 bg-rose-50/60 dark:bg-rose-950/20 dark:border-rose-800/50 space-y-2.5">
                  <div className="flex items-center gap-2 text-rose-700 dark:text-rose-300 font-black text-sm">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>Cảnh báo nút thắt & Năng suất ({companySummary.bottlenecks.length})</span>
                  </div>
                  <div className="space-y-2">
                    {companySummary.bottlenecks.map((alert) => (
                      <div
                        key={alert.khau}
                        className="p-2.5 rounded-xl bg-white/85 dark:bg-slate-900/60 border border-rose-200/70 text-xs space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2 font-bold text-rose-700 dark:text-rose-300">
                          <span>{alert.title}</span>
                          {alert.suggestedExtraStaff && (
                            <span className="px-2 py-0.5 rounded-full bg-rose-600 text-white text-[10px]">
                              Gợi ý +{alert.suggestedExtraStaff} người
                            </span>
                          )}
                        </div>
                        <p className="text-slate-600 dark:text-slate-300">{alert.detail}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {companySummary.chuaBaoCao.length > 0 && (
                <div className="card p-4 border border-amber-200 bg-amber-50/60 dark:bg-amber-950/20 dark:border-amber-800/50 space-y-2.5">
                  <div className="flex items-center gap-2 text-amber-800 dark:text-amber-300 font-black text-sm">
                    <Clock3 className="w-4 h-4 shrink-0" />
                    <span>Đã chấm công nhưng chưa gửi báo cáo ({companySummary.chuaBaoCao.length})</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {companySummary.chuaBaoCao.map((emp) => (
                      <div
                        key={emp.maNV}
                        className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-white/85 dark:bg-slate-900/60 border border-amber-200/80 text-xs"
                      >
                        <div>
                          <span className="font-bold text-slate-800 dark:text-slate-100">{emp.hoTen}</span>
                          <span className="text-[10px] text-slate-500 ml-1">({emp.boPhan})</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => onOpenReportModal(emp, selectedDate)}
                          className="px-2 py-0.5 rounded-md bg-teal-600 hover:bg-teal-700 text-white text-[10px] font-bold cursor-pointer"
                        >
                          Nhập hộ
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* Bảng chi tiết cá nhân khi nhân sự thường (!isAdmin) đăng nhập */}
      {!isAdmin && (
        <BaoCaoChiTietTable
          reports={filteredReportsScope}
          chamCongRecords={chamCongRecords}
          isAdmin={false}
          normalizedSelfCode={normalizedSelfCode}
          periodLabel={displayPeriodLabel}
          reportSource={reportSource}
          onOpenReportModal={onOpenReportModal}
          onDeleteReport={(r) => void handleDelete(r)}
        />
      )}
    </div>
  );
}
