"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  BarChart3,
  Calendar,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Clock3,
  Edit3,
  Package,
  Plus,
  Scissors,
  SlidersHorizontal,
  Trash2,
  TrendingUp,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import {
  filterReportsByDateOrPrefix,
  KHAU_BAO_CAO_DEFS,
  KHAU_DEF_MAP,
  normalizeEmpCode,
  summarizeCompanyProduction,
  summarizeEmployeePerformance,
  type BaoCaoCongViecRecord,
  type DinhMucKhauMap,
  type KhauBaoCao,
} from "@/lib/bao-cao-cong-viec-utils";
import type { ChamCongRecord } from "@/lib/cham-cong";
import type { BaoCaoEmployeeOption } from "./BaoCaoCongViecModal";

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
  searchQuery?: string;
  boPhanFilter?: string;
  onOpenQuotaModal: () => void;
  onOpenReportModal: (emp?: BaoCaoEmployeeOption, date?: string) => void;
  onDeleteReport: (id: string) => Promise<boolean>;
}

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
  searchQuery = "",
  boPhanFilter = "all",
  onOpenQuotaModal,
  onOpenReportModal,
  onDeleteReport,
}: BaoCaoSanLuongTabProps) {
  const [scope, setScope] = useState<"day" | "month">("day");
  const [khauFilter, setKhauFilter] = useState<"all" | KhauBaoCao>("all");

  const dateOrPrefix = scope === "day" ? selectedDate : monthKey;
  const displayPeriodLabel = useMemo(() => {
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

  // Phân quyền dữ liệu (RBAC fail-closed):
  // - Admin: xem toàn bộ công ty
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
    const q = searchQuery.trim().toLowerCase();
    return nhanSu.filter((e) => {
      if (boPhanFilter !== "all" && e.boPhan !== boPhanFilter) return false;
      if (q && !`${e.maNV} ${e.hoTen} ${e.boPhan}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [isAdmin, normalizedSelfCode, nhanSu, boPhanFilter, searchQuery]);

  const filteredReportsScope = useMemo(() => {
    const q = isAdmin ? searchQuery.trim().toLowerCase() : "";
    const byDate = filterReportsByDateOrPrefix(scopedReports, dateOrPrefix);
    return byDate.filter((r) => {
      if (isAdmin && boPhanFilter !== "all" && r.boPhan !== boPhanFilter) return false;
      if (khauFilter !== "all" && r.khau !== khauFilter) return false;
      if (q && !`${r.maNV} ${r.hoTen} ${r.maSP || ""} ${r.lenhCatId || ""} ${r.ghiChu}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [isAdmin, scopedReports, dateOrPrefix, boPhanFilter, khauFilter, searchQuery]);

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
    return summarizeCompanyProduction({
      reports: boPhanFilter === "all" && !searchQuery ? scopedReports : filteredReportsScope,
      nhanSu: filteredNhanSu,
      chamCongRecords,
      dateOrPrefix,
      quotas,
    });
  }, [isAdmin, scopedReports, filteredReportsScope, boPhanFilter, searchQuery, filteredNhanSu, chamCongRecords, dateOrPrefix, quotas]);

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

  const handleDelete = async (row: BaoCaoCongViecRecord) => {
    const def = KHAU_DEF_MAP.get(row.khau);
    if (!confirm(`Xóa báo cáo khâu ${def?.label || row.khau} của ${row.hoTen} (${row.sanLuong} ${def?.unit || ""})?`)) {
      return;
    }
    const ok = await onDeleteReport(row.id);
    if (ok) toast.success("Đã xóa báo cáo công việc.");
    else toast.error("Không xóa được báo cáo trên Supabase.");
  };

  return (
    <div className="space-y-4">
      {/* Thanh tiêu đề, chọn kỳ xem & Nút Báo cáo bố cục rõ ràng chuẩn PWA */}
      <section className="card p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-2.5 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
              <ClipboardCheck className="w-4 h-4 text-teal-600 shrink-0" />
              <span>{isAdmin ? "Quản lý sản lượng & hiệu suất cuối ca" : "Báo cáo sản lượng cuối ca của tôi"}</span>
            </h3>
            <p className="text-[11px] sm:text-xs text-slate-500 mt-0.5 leading-snug">
              {isAdmin
                ? "Theo dõi tổng sản lượng từng khâu, phát hiện nút thắt và đối chiếu với giờ chấm công"
                : "Chọn đúng khâu bạn đã làm hôm nay, nhập sản lượng thực tế và chia sẻ khó khăn gửi công ty"}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {isAdmin && (
              <button
                type="button"
                onClick={onOpenQuotaModal}
                className="px-3 py-2 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>Cài định mức / người / ngày</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onOpenReportModal(undefined, selectedDate)}
              className="w-full sm:w-auto px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 shadow-xs transition cursor-pointer active:scale-95"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>{isAdmin ? "Nhập báo cáo công việc" : "Báo cáo công việc hôm nay"}</span>
            </button>
          </div>
        </div>

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2">
            <div className="grid grid-cols-2 w-full sm:w-auto sm:inline-flex rounded-xl bg-slate-100 p-1 dark:bg-slate-800/70">
              <button
                type="button"
                onClick={() => setScope("day")}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap ${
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
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap ${
                  scope === "month"
                    ? "bg-white text-teal-700 shadow-xs dark:bg-slate-700 dark:text-teal-300"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <BarChart3 className="w-3.5 h-3.5 shrink-0" />
                <span>Cả tháng ({monthKey})</span>
              </button>
            </div>

            {scope === "day" && (
              <input
                type="date"
                aria-label="Chọn ngày xem báo cáo"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="input h-9 w-full sm:w-44 text-xs sm:text-sm font-bold"
              />
            )}
          </div>

          {/* Bộ lọc khâu xếp ngăn nắp không cắt nửa chữ */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-bold text-slate-400 mr-0.5">Lọc khâu:</span>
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

      {/* Bảng điều hành toàn công ty: CHỈ dành cho Admin (isAdmin) */}
      {isAdmin && companySummary && (
        <>
          {/* 4 KPI Tổng Công Ty */}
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
            Cắt + Khuy nút + Ủi + Gấp xếp ({companySummary.tongLoiMayMac.toLocaleString("vi-VN")} lỗi)
          </div>
        </div>

        <div className="card p-4 border border-emerald-200/60 dark:border-emerald-800/40">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
            <Package className="w-3.5 h-3.5 text-emerald-600" />
            <span>Thành phẩm ra (Gấp xếp)</span>
          </div>
          <div className="mt-1.5 text-2xl font-black text-emerald-700 dark:text-emerald-300 tabular-nums">
            {companySummary.tongThanhPhamGapXep.toLocaleString("vi-VN")}{" "}
            <span className="text-xs font-bold">SP</span>
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            Sản lượng khâu cuối nhập kho trong kỳ
          </div>
        </div>

        <div className="card p-4 border border-violet-200/70 dark:border-violet-800/40 bg-violet-50/30 dark:bg-violet-950/10">
          <div className="text-[11px] font-bold uppercase tracking-wider text-violet-700 dark:text-violet-300 flex items-center gap-1.5">
            <Camera className="w-3.5 h-3.5 text-violet-600" />
            <span>Khâu Media hoàn tất</span>
          </div>
          <div className="mt-1.5 text-2xl font-black text-violet-700 dark:text-violet-300 tabular-nums">
            {companySummary.tongMaAnhMedia.toLocaleString("vi-VN")}{" "}
            <span className="text-xs font-bold">mã ảnh</span>
          </div>
          <div className="text-[11px] text-violet-600/80 mt-1">
            Số lượng mã ảnh sản phẩm đã hoàn thành
          </div>
        </div>

        <div className="card p-4 border border-sky-200/60 dark:border-sky-800/40">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5 text-sky-600" />
            <span>Tỷ lệ nộp báo cáo</span>
          </div>
          <div className="mt-1.5 text-2xl font-black text-sky-700 dark:text-sky-300 tabular-nums">
            {companySummary.soNguoiDaBaoCao} / {companySummary.soNguoiDiLam}{" "}
            <span className="text-xs font-bold">NV</span>
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            {companySummary.chuaBaoCao.length > 0
              ? `${companySummary.chuaBaoCao.length} nhân sự đi làm chưa báo cáo`
              : companySummary.soNguoiDiLam > 0
                ? "100% nhân sự đi làm đã báo cáo"
                : "Chưa có dữ liệu chấm công kỳ này"}
          </div>
        </div>
      </div>

      {/* 6 Thẻ chi tiết theo Khâu (Cắt, Khuy nút, Ủi, Gấp xếp, Media, Khác) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {companySummary.stages.map((st) => {
          const isMedia = st.khau === "media";
          return (
            <div
              key={st.khau}
              className={`card p-4 border transition ${
                isMedia
                  ? "border-violet-200/80 dark:border-violet-800/50"
                  : "border-slate-200/80 dark:border-slate-700/60"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-black ${
                      isMedia
                        ? "bg-violet-100 text-violet-700"
                        : "bg-teal-100 text-teal-800"
                    }`}
                  >
                    {st.label}
                  </span>
                  <div className="mt-2 text-2xl font-black text-slate-900 dark:text-white tabular-nums">
                    {st.tongSanLuong.toLocaleString("vi-VN")}{" "}
                    <span className="text-xs font-semibold text-slate-500">{st.unit}</span>
                  </div>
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

              {st.breakdown && (st.breakdown.aoTron + st.breakdown.aoTru + st.breakdown.boTron + st.breakdown.boTru > 0) && (
                <div className="mt-2.5 grid grid-cols-4 gap-1.5 text-[10px]">
                  {[
                    { k: "Áo tròn", v: st.breakdown.aoTron },
                    { k: "Áo trụ", v: st.breakdown.aoTru },
                    { k: "Bộ tròn", v: st.breakdown.boTron },
                    { k: "Bộ trụ", v: st.breakdown.boTru },
                  ].map((item) => (
                    <div
                      key={item.k}
                      className="rounded-lg bg-slate-50 dark:bg-slate-800/70 px-1.5 py-1 text-center border border-slate-200/70 dark:border-slate-700"
                    >
                      <div className="text-slate-400 font-semibold truncate">{item.k}</div>
                      <div className="font-black text-slate-800 dark:text-white tabular-nums">
                        {item.v.toLocaleString("vi-VN")}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800">
                {st.dinhMucNgay > 0 ? (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] font-semibold">
                      <span className="text-slate-500">
                        Định mức: {st.dinhMucNgay.toLocaleString("vi-VN")} {st.unit}/người/ngày
                      </span>
                      {st.tyLeDatDinhMuc !== null ? (
                        <span
                          className={`font-black ${
                            st.tyLeDatDinhMuc >= 100
                              ? "text-emerald-600"
                              : st.tyLeDatDinhMuc >= 85
                                ? "text-sky-600"
                                : "text-rose-600"
                          }`}
                        >
                          {st.tyLeDatDinhMuc}%
                        </span>
                      ) : (
                        <span className="text-slate-400">Chưa có báo cáo</span>
                      )}
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${
                          (st.tyLeDatDinhMuc || 0) >= 100
                            ? "bg-emerald-500"
                            : (st.tyLeDatDinhMuc || 0) >= 85
                              ? "bg-sky-500"
                              : "bg-rose-500"
                        }`}
                        style={{ width: `${Math.min(100, st.tyLeDatDinhMuc || 0)}%` }}
                      />
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-400 italic">Chưa cài định mức/người/ngày</span>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={onOpenQuotaModal}
                        className="text-teal-700 font-bold hover:underline cursor-pointer"
                      >
                        Điền ngay
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Cảnh báo Nút thắt cổ chai & Nhân sự chưa báo cáo */}
      {(companySummary.bottlenecks.length > 0 || companySummary.chuaBaoCao.length > 0) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {companySummary.bottlenecks.length > 0 && (
            <div className="card p-4 border border-rose-200 bg-rose-50/60 dark:bg-rose-950/20 dark:border-rose-800/50 space-y-2.5">
              <div className="flex items-center gap-2 text-rose-700 dark:text-rose-300 font-black text-sm">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>Cảnh báo nút thắt & Đề xuất bổ sung nhân lực ({companySummary.bottlenecks.length})</span>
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
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-amber-800 dark:text-amber-300 font-black text-sm">
                  <Clock3 className="w-4 h-4 shrink-0" />
                  <span>Đã chấm công nhưng chưa báo cáo ({companySummary.chuaBaoCao.length})</span>
                </div>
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
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => onOpenReportModal(emp, selectedDate)}
                        className="px-2 py-0.5 rounded-md bg-teal-600 hover:bg-teal-700 text-white text-[10px] font-bold cursor-pointer"
                      >
                        Nhập hộ
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Bảng hiệu suất theo nhân sự */}
      <section className="card overflow-hidden">
        <div className="border-b px-4 py-3 flex items-center justify-between gap-2" style={{ borderColor: "var(--border)" }}>
          <div className="font-bold text-sm flex items-center gap-2">
            <ClipboardCheck className="w-4 h-4 text-teal-600" />
            <span>Hiệu suất theo nhân sự ({employeePerf.length} người có báo cáo)</span>
          </div>
          <span className="text-xs text-slate-500">
            Kỳ: <b>{dateOrPrefix}</b>
          </span>
        </div>

        <div className="overflow-x-auto no-scrollbar">
          <table className="w-full min-w-[820px] text-xs sm:text-sm">
            <thead>
              <tr className="border-b text-left bg-slate-50/70 dark:bg-slate-800/40" style={{ borderColor: "var(--border)" }}>
                <th className="p-3">Nhân sự</th>
                <th className="p-3">Bộ phận</th>
                <th className="p-3">Khâu & Sản lượng</th>
                <th className="p-3 text-center">Giờ báo cáo / Công</th>
                <th className="p-3 text-center">Năng suất</th>
                <th className="p-3 text-center">% Định mức</th>
              </tr>
            </thead>
            <tbody>
              {employeePerf.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-slate-400">
                    Chưa có báo cáo công việc nào trong kỳ {dateOrPrefix}.
                  </td>
                </tr>
              ) : (
                employeePerf.map((row) => (
                  <tr key={row.maNV} className="border-b last:border-0 hover:bg-slate-50/50 dark:hover:bg-slate-800/30" style={{ borderColor: "var(--border)" }}>
                    <td className="p-3">
                      <div className="font-bold text-slate-900 dark:text-white">{row.hoTen}</div>
                      <div className="text-[11px] font-mono text-slate-500">{row.maNV}</div>
                    </td>
                    <td className="p-3 text-slate-600 dark:text-slate-300">{row.boPhan}</td>
                    <td className="p-3">
                      <div className="flex flex-wrap gap-1.5">
                        {row.byKhau.map((k) => (
                          <span
                            key={k.khau}
                            className={`px-2 py-0.5 rounded-md text-xs font-bold border ${
                              k.khau === "media"
                                ? "bg-violet-50 text-violet-700 border-violet-200"
                                : "bg-teal-50 text-teal-800 border-teal-200"
                            }`}
                          >
                            {k.label}: {k.sanLuong.toLocaleString("vi-VN")} {k.unit}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="p-3 text-center font-mono">
                      <b>{row.tongGioBaoCao}h</b>
                      {row.tongGioChamCong > 0 && (
                        <span className="text-[11px] text-slate-500 block">
                          (Chấm công: {row.tongGioChamCong}h)
                        </span>
                      )}
                    </td>
                    <td className="p-3 text-center font-bold text-teal-700 dark:text-teal-300">
                      {row.tongSP > 0 && <div>{row.nangSuatSPGio} SP/h</div>}
                      {row.tongMaAnh > 0 && (
                        <div className="text-violet-700 dark:text-violet-300">
                          {row.nangSuatMediaGio} mã ảnh/h
                        </div>
                      )}
                    </td>
                    <td className="p-3 text-center">
                      {row.tyLeDatDinhMuc !== null ? (
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-black ${
                            row.tyLeDatDinhMuc >= 100
                              ? "bg-emerald-100 text-emerald-700"
                              : row.tyLeDatDinhMuc >= 85
                                ? "bg-sky-100 text-sky-700"
                                : "bg-rose-100 text-rose-700"
                          }`}
                        >
                          {row.tyLeDatDinhMuc >= 100 && <CheckCircle2 className="w-3 h-3" />}
                          {row.tyLeDatDinhMuc}%
                        </span>
                      ) : (
                        <span className="text-xs text-slate-400 italic">Chưa cài</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
        </>
      )}

      {/* Nhật ký chi tiết từng phiếu báo cáo (Admin xem toàn cty, nhân sự chỉ thấy phiếu của mình) */}
      <section className="card overflow-hidden">
        <div className="border-b px-3.5 sm:px-4 py-3 flex items-center justify-between gap-2" style={{ borderColor: "var(--border)" }}>
          <div className="font-bold text-sm">
            {isAdmin
              ? `Nhật ký chi tiết báo cáo công việc (${filteredReportsScope.length} dòng)`
              : `Báo cáo công việc của tôi (${filteredReportsScope.length} mục)`}
          </div>
          <span className="text-[11px] text-slate-600 dark:text-slate-300 font-mono font-bold bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-md whitespace-nowrap shrink-0">
            {displayPeriodLabel}
          </span>
        </div>

        {/* Giao diện Card gọn cho Mobile PWA */}
        <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
          {filteredReportsScope.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-400">
              {isAdmin ? "Không có dòng báo cáo nào phù hợp bộ lọc." : `Bạn chưa có báo cáo công việc nào trong kỳ ${displayPeriodLabel}.`}
            </div>
          ) : (
            filteredReportsScope.map((r) => {
              const def = KHAU_DEF_MAP.get(r.khau);
              const canModify = isAdmin || (normalizedSelfCode && normalizeEmpCode(r.maNV) === normalizedSelfCode);
              const breakdownParts = r.chiTiet
                ? [
                    r.chiTiet.aoTron > 0 ? `Áo tròn: ${r.chiTiet.aoTron}` : "",
                    r.chiTiet.aoTru > 0 ? `Áo trụ: ${r.chiTiet.aoTru}` : "",
                    r.chiTiet.boTron > 0 ? `Bộ tròn: ${r.chiTiet.boTron}` : "",
                    r.chiTiet.boTru > 0 ? `Bộ trụ: ${r.chiTiet.boTru}` : "",
                  ].filter(Boolean)
                : [];

              return (
                <div key={r.id} className="p-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`px-2 py-0.5 rounded-md text-xs font-bold shrink-0 ${
                          r.khau === "media" ? "bg-violet-100 text-violet-700" : "bg-teal-100 text-teal-800"
                        }`}
                      >
                        {def?.label || r.khau}
                      </span>
                      <span className="text-xs font-mono text-slate-500">{r.ngay}</span>
                      {isAdmin && <span className="text-xs font-bold truncate">{r.hoTen}</span>}
                    </div>
                    {canModify && (
                      <div className="inline-flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => onOpenReportModal({ maNV: r.maNV, hoTen: r.hoTen, boPhan: r.boPhan }, r.ngay)}
                          className="p-1.5 rounded-lg text-sky-600 hover:bg-sky-50 cursor-pointer"
                          title="Sửa báo cáo"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDelete(r)}
                          className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                          title="Xóa báo cáo"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-3 text-xs">
                    <span className="font-black text-slate-900 dark:text-white">
                      {r.sanLuong.toLocaleString("vi-VN")} {def?.unit || "SP"}
                    </span>
                    <span className="font-mono text-slate-500">{r.soGioLam}h</span>
                    {r.sanLuongLoi > 0 && (
                      <span className="text-rose-600 font-semibold">Lỗi: {r.sanLuongLoi.toLocaleString("vi-VN")}</span>
                    )}
                  </div>

                  {(r.lenhCatId || r.maSP || r.mauSac || breakdownParts.length > 0 || r.ghiChu) && (
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-300">
                      {(r.lenhCatId || r.maSP) && (
                        <span className="px-1.5 py-0.5 rounded bg-teal-50 border border-teal-200 font-mono font-bold text-teal-800">
                          {r.lenhCatId ? `${r.lenhCatId}${r.maSP ? ` · ${r.maSP}` : ""}` : r.maSP}
                        </span>
                      )}
                      {r.mauSac && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 font-bold text-amber-800">
                          Màu: {r.mauSac}
                        </span>
                      )}
                      {breakdownParts.length > 0 && <span className="font-semibold">{breakdownParts.join(" · ")}</span>}
                      {r.ghiChu && <span className="text-slate-500 w-full">{r.ghiChu}</span>}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        <div className="hidden md:block overflow-x-auto no-scrollbar">
          <table className="w-full min-w-[820px] text-xs sm:text-sm">
            <thead>
              <tr className="border-b text-left bg-slate-50/70 dark:bg-slate-800/40" style={{ borderColor: "var(--border)" }}>
                <th className="p-3">Ngày</th>
                {isAdmin && <th className="p-3">Nhân sự</th>}
                <th className="p-3">Khâu</th>
                <th className="p-3 text-right">Sản lượng</th>
                <th className="p-3 text-right">Lỗi</th>
                <th className="p-3 text-center">Giờ</th>
                <th className="p-3">Mã hàng / Ghi chú</th>
                <th className="p-3 text-center">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {filteredReportsScope.length === 0 ? (
                <tr>
                  <td colSpan={isAdmin ? 8 : 7} className="p-6 text-center text-slate-400">
                    {isAdmin ? "Không có dòng báo cáo nào phù hợp bộ lọc." : `Bạn chưa có báo cáo công việc nào trong kỳ ${dateOrPrefix}.`}
                  </td>
                </tr>
              ) : (
                filteredReportsScope.map((r) => {
                  const def = KHAU_DEF_MAP.get(r.khau);
                  const canModify =
                    isAdmin || (normalizedSelfCode && normalizeEmpCode(r.maNV) === normalizedSelfCode);

                  return (
                    <tr key={r.id} className="border-b last:border-0 hover:bg-slate-50/40" style={{ borderColor: "var(--border)" }}>
                      <td className="p-3 font-mono text-xs">{r.ngay}</td>
                      {isAdmin && (
                        <td className="p-3">
                          <span className="font-bold">{r.hoTen}</span>
                          <span className="text-[11px] font-mono text-slate-500 ml-1">({r.maNV})</span>
                        </td>
                      )}
                      <td className="p-3">
                        <span
                          className={`px-2 py-0.5 rounded-md text-xs font-bold ${
                            r.khau === "media"
                              ? "bg-violet-100 text-violet-700"
                              : "bg-teal-100 text-teal-800"
                          }`}
                        >
                          {def?.label || r.khau}
                        </span>
                      </td>
                      <td className="p-3 text-right font-black">
                        {r.sanLuong.toLocaleString("vi-VN")}{" "}
                        <span className="text-xs font-normal text-slate-500">{def?.unit || "SP"}</span>
                      </td>
                      <td className="p-3 text-right text-rose-600 font-semibold">
                        {r.sanLuongLoi > 0 ? r.sanLuongLoi.toLocaleString("vi-VN") : "-"}
                      </td>
                      <td className="p-3 text-center font-mono">{r.soGioLam}h</td>
                      <td className="p-3 text-xs text-slate-600 dark:text-slate-300 space-y-1">
                        <div className="flex flex-wrap items-center gap-1">
                          {(r.lenhCatId || r.maSP) && (
                            <span className="px-1.5 py-0.5 rounded bg-teal-50 border border-teal-200 font-mono font-bold text-teal-800 text-[11px]">
                              {r.lenhCatId ? `${r.lenhCatId}${r.maSP ? ` · ${r.maSP}` : ""}` : r.maSP}
                            </span>
                          )}
                          {r.mauSac && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 font-bold text-amber-800 text-[11px]">
                              Màu: {r.mauSac}
                            </span>
                          )}
                          {r.chiTiet && (
                            <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                              {[
                                r.chiTiet.aoTron > 0 ? `Áo tròn: ${r.chiTiet.aoTron}` : "",
                                r.chiTiet.aoTru > 0 ? `Áo trụ: ${r.chiTiet.aoTru}` : "",
                                r.chiTiet.boTron > 0 ? `Bộ tròn: ${r.chiTiet.boTron}` : "",
                                r.chiTiet.boTru > 0 ? `Bộ trụ: ${r.chiTiet.boTru}` : "",
                              ]
                                .filter(Boolean)
                                .join(" · ")}
                            </span>
                          )}
                        </div>
                        {r.ghiChu ? (
                          <div className="text-slate-500">{r.ghiChu}</div>
                        ) : (
                          !r.lenhCatId && !r.maSP && !r.mauSac && !r.chiTiet && <span className="text-slate-400">-</span>
                        )}
                      </td>
                      <td className="p-3 text-center">
                        {canModify ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                onOpenReportModal(
                                  { maNV: r.maNV, hoTen: r.hoTen, boPhan: r.boPhan },
                                  r.ngay
                                )
                              }
                              className="p-1.5 rounded-lg text-sky-600 hover:bg-sky-50 cursor-pointer"
                              title="Sửa báo cáo"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDelete(r)}
                              className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                              title="Xóa báo cáo"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <span className="text-slate-300">-</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
