"use client";

import { useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCheck,
  CheckCircle2,
  ClipboardCheck,
  Clock3,
  Database,
  Eye,
  MessageSquareText,
  Plus,
  Trash2,
  Users,
} from "lucide-react";
import {
  formatAttendanceWindow,
  getEffectiveStageLabel,
  getEffectiveStageUnit,
  KHAU_DEF_MAP,
  normalizeEmpCode,
  type BaoCaoCongViecRecord,
  type EmployeePerformanceRow,
  type TrangThaiDuyetBaoCao,
} from "@/lib/bao-cao-cong-viec-utils";
import ImageLightbox from "@/components/ui/ImageLightbox";
import type { ChamCongRecord } from "@/lib/cham-cong";
import type { BaoCaoEmployeeOption } from "./BaoCaoCongViecModal";

function formatShortDate(ngay?: string): string {
  if (!ngay || !/^\d{4}-\d{2}-\d{2}$/.test(ngay)) return ngay || "-";
  const [y, m, d] = ngay.split("-");
  return `${d}/${m}/${y}`;
}

function formatTimestampVN(iso?: string): string {
  if (!iso) return "";
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return "";
  const hh = String(dt.getHours()).padStart(2, "0");
  const mm = String(dt.getMinutes()).padStart(2, "0");
  const dd = String(dt.getDate()).padStart(2, "0");
  const mo = String(dt.getMonth() + 1).padStart(2, "0");
  return `${hh}:${mm} · ${dd}/${mo}`;
}

function formatChiTietEntries(r: BaoCaoCongViecRecord): string[] {
  if (!r.chiTiet) return [];
  return [
    r.chiTiet.aoTron > 0 ? `Áo tròn: ${r.chiTiet.aoTron}` : "",
    r.chiTiet.aoTru > 0 ? `Áo trụ: ${r.chiTiet.aoTru}` : "",
    r.chiTiet.boTron > 0 ? `Bộ tròn: ${r.chiTiet.boTron}` : "",
    r.chiTiet.boTru > 0 ? `Bộ trụ: ${r.chiTiet.boTru}` : "",
  ].filter(Boolean);
}

interface BaoCaoTongTheTableProps {
  rows: EmployeePerformanceRow[];
  periodLabel: string;
  selectedEmployeeFilter: string;
  onSelectEmployee: (maNV: string) => void;
  onOpenReportModal: (emp: BaoCaoEmployeeOption, date?: string) => void;
  onUpdateApproval?: (
    ids: string[],
    status: TrangThaiDuyetBaoCao
  ) => Promise<void>;
}

export function BaoCaoTongTheTable({
  rows,
  periodLabel,
  selectedEmployeeFilter,
  onSelectEmployee,
  onOpenReportModal,
  onUpdateApproval,
}: BaoCaoTongTheTableProps) {
  return (
    <section className="card overflow-hidden border border-teal-200/70 dark:border-teal-800/40">
      <div
        className="border-b px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-teal-50/40 dark:bg-teal-950/20"
        style={{ borderColor: "var(--border)" }}
      >
        <div>
          <div className="font-extrabold text-sm text-slate-900 dark:text-white flex items-center gap-2">
            <ClipboardCheck className="w-4 h-4 text-teal-600 shrink-0" />
            <span>Báo cáo tổng thể công việc theo nhân sự ({rows.length} nhân sự)</span>
          </div>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Tổng hợp đầy đủ Thời gian, Công việc đã làm, Sản lượng đạt được và Ghi chú từ từng nhân sự gửi công ty
          </p>
        </div>
        <span className="text-xs font-mono font-bold text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-800 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 w-fit shrink-0">
          Kỳ: {periodLabel}
        </span>
      </div>

      {/* Mobile card view */}
      <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
        {rows.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-400">
            Chưa có báo cáo công việc nào trong kỳ {periodLabel}.
          </div>
        ) : (
          rows.map((row) => {
            const isSelected =
              selectedEmployeeFilter !== "all" &&
              normalizeEmpCode(selectedEmployeeFilter) === normalizeEmpCode(row.maNV);
            return (
              <div key={row.maNV} className="p-3.5 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-bold text-sm text-slate-900 dark:text-white">
                      {row.hoTen}{" "}
                      <span className="text-[11px] font-mono font-normal text-slate-500">
                        ({row.maNV})
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500">{row.boPhan}</div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {row.soChoDuyet > 0 && onUpdateApproval ? (
                      <button
                        type="button"
                        onClick={() => void onUpdateApproval(row.reportIds, "da_duyet")}
                        className="px-2 py-1 rounded-lg bg-emerald-600 text-white text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <CheckCheck className="w-3 h-3" />
                        Duyệt ({row.soChoDuyet})
                      </button>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold border border-emerald-200">
                        Đã duyệt
                      </span>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50 dark:bg-slate-800/50 p-2.5 rounded-xl">
                  <div>
                    <div className="text-[10px] uppercase font-bold text-slate-400">Thời gian</div>
                    <div className="font-bold text-slate-800 dark:text-slate-100 mt-0.5">
                      {row.soNgayBaoCao} ngày · {row.tongGioBaoCao}h
                    </div>
                    {row.tongGioChamCong > 0 && (
                      <div className="text-[11px] text-slate-500">
                        Chấm công: {row.tongGioChamCong}h
                        {row.tongGioTangCa > 0 ? ` (+${row.tongGioTangCa}h OT)` : ""}
                      </div>
                    )}
                  </div>
                  <div>
                    <div className="text-[10px] uppercase font-bold text-slate-400">Sản lượng làm</div>
                    <div className="font-black text-teal-700 dark:text-teal-300 mt-0.5">
                      {row.tongSP > 0 && <span>{row.tongSP.toLocaleString("vi-VN")} SP</span>}
                      {row.tongSP > 0 && row.tongMaAnh > 0 && <span> · </span>}
                      {row.tongMaAnh > 0 && (
                        <span className="text-violet-700">{row.tongMaAnh.toLocaleString("vi-VN")} mã ảnh</span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {row.tongLoi > 0 ? (
                        <span className="text-rose-600 font-semibold">Lỗi: {row.tongLoi} · </span>
                      ) : null}
                      {row.tyLeDatDinhMuc !== null ? `${row.tyLeDatDinhMuc}% ĐM` : `${row.nangSuatSPGio || row.nangSuatMediaGio}/h`}
                    </div>
                  </div>
                </div>

                <div className="text-xs space-y-1">
                  <div className="text-[10px] uppercase font-bold text-slate-400">Công việc trong ngày</div>
                  <div className="flex flex-wrap gap-1">
                    {row.congViecChiTiet.slice(0, 4).map((line, i) => (
                      <span
                        key={i}
                        className="px-2 py-0.5 rounded-md bg-teal-50 dark:bg-teal-950/30 border border-teal-200/80 text-[11px] text-teal-900 dark:text-teal-200 font-medium"
                      >
                        {line}
                      </span>
                    ))}
                  </div>
                </div>

                {row.ghiChuList.length > 0 && (
                  <div className="rounded-xl bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200/80 p-2 text-xs space-y-1">
                    <div className="text-[10px] font-bold uppercase text-amber-700 flex items-center gap-1">
                      <MessageSquareText className="w-3 h-3" /> Ghi chú gửi công ty
                    </div>
                    {row.ghiChuList.map((n, idx) => (
                      <div key={idx} className="text-slate-700 dark:text-slate-200">
                        <span className="font-mono text-[10px] text-slate-500 mr-1">
                          [{formatShortDate(n.ngay)} · {n.khauLabel}]
                        </span>
                        {n.noiDung}
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => onSelectEmployee(isSelected ? "all" : row.maNV)}
                    className="px-2.5 py-1 rounded-lg border border-slate-200 text-[11px] font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    {isSelected ? "Hiện tất cả NV" : `Xem chi tiết (${row.soBaoCao})`}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onOpenReportModal(
                        { maNV: row.maNV, hoTen: row.hoTen, boPhan: row.boPhan },
                        row.ngayGanNhat || undefined
                      )
                    }
                    className="px-2.5 py-1 rounded-lg bg-teal-50 text-teal-700 border border-teal-200 text-[11px] font-bold cursor-pointer"
                  >
                    + Nhập hộ
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Desktop structured 6-column table */}
      <div className="hidden md:block overflow-x-auto no-scrollbar">
        <table className="w-full min-w-[1060px] text-xs sm:text-sm">
          <thead>
            <tr
              className="border-b text-left bg-slate-50/80 dark:bg-slate-800/50 text-[11px] uppercase tracking-wider text-slate-500"
              style={{ borderColor: "var(--border)" }}
            >
              <th className="p-3 w-[170px]">Nhân sự</th>
              <th className="p-3 w-[175px]">Thời gian</th>
              <th className="p-3 min-w-[230px]">Công việc làm trong ngày</th>
              <th className="p-3 w-[190px]">Sản lượng làm</th>
              <th className="p-3 min-w-[220px]">Ghi chú gửi công ty</th>
              <th className="p-3 w-[150px] text-center">Duyệt / Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={6} className="p-8 text-center text-slate-400">
                  Chưa có báo cáo công việc nào trong kỳ {periodLabel}.
                </td>
              </tr>
            ) : (
              rows.map((row) => {
                const isSelected =
                  selectedEmployeeFilter !== "all" &&
                  normalizeEmpCode(selectedEmployeeFilter) === normalizeEmpCode(row.maNV);
                const latestSubmitted = formatTimestampVN(row.thoiGianGuiGanNhat);

                return (
                  <tr
                    key={row.maNV}
                    className={`border-b last:border-0 align-top transition ${
                      isSelected
                        ? "bg-teal-50/50 dark:bg-teal-950/20"
                        : "hover:bg-slate-50/60 dark:hover:bg-slate-800/30"
                    }`}
                    style={{ borderColor: "var(--border)" }}
                  >
                    {/* Cột 1: Nhân sự */}
                    <td className="p-3">
                      <div className="font-bold text-slate-900 dark:text-white">{row.hoTen}</div>
                      <div className="text-[11px] font-mono text-slate-500">{row.maNV}</div>
                      <span className="inline-block mt-1 px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                        {row.boPhan}
                      </span>
                    </td>

                    {/* Cột 2: Thời gian */}
                    <td className="p-3 space-y-1">
                      <div className="font-bold text-slate-900 dark:text-white">
                        {row.soNgayBaoCao} ngày ·{" "}
                        <span className="font-mono text-teal-700 dark:text-teal-300">
                          {row.tongGioBaoCao}h
                        </span>
                      </div>
                      {row.tongGioChamCong > 0 && (
                        <div className="text-[11px] text-slate-500">
                          Chấm công: <b className="font-mono">{row.tongGioChamCong}h</b>
                          {row.tongGioTangCa > 0 && (
                            <span className="ml-1 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-bold text-[10px]">
                              +{row.tongGioTangCa}h OT
                            </span>
                          )}
                        </div>
                      )}
                      {(row.ngayGanNhat || latestSubmitted) && (
                        <div className="text-[11px] text-slate-400 flex items-center gap-1">
                          <Clock3 className="w-3 h-3 shrink-0" />
                          <span>
                            {latestSubmitted
                              ? `Gửi: ${latestSubmitted}`
                              : formatShortDate(row.ngayGanNhat)}
                          </span>
                        </div>
                      )}
                    </td>

                    {/* Cột 3: Công việc làm trong ngày */}
                    <td className="p-3 space-y-1.5">
                      <div className="flex flex-wrap gap-1">
                        {row.byKhau.map((k) => (
                          <span
                            key={k.khau}
                            className={`px-2 py-0.5 rounded-md text-[11px] font-bold border ${
                              k.khau === "media"
                                ? "bg-violet-50 text-violet-700 border-violet-200"
                                : "bg-teal-50 text-teal-800 border-teal-200"
                            }`}
                          >
                            {k.label}: {k.sanLuong.toLocaleString("vi-VN")} {k.unit}
                          </span>
                        ))}
                      </div>
                      {row.congViecChiTiet.length > 0 && (
                        <ul className="space-y-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                          {row.congViecChiTiet.slice(0, 4).map((item, idx) => (
                            <li key={idx} className="leading-snug">
                              • {item}
                            </li>
                          ))}
                          {row.congViecChiTiet.length > 4 && (
                            <li className="text-slate-400 italic">
                              +{row.congViecChiTiet.length - 4} đầu việc khác...
                            </li>
                          )}
                        </ul>
                      )}
                    </td>

                    {/* Cột 4: Sản lượng làm */}
                    <td className="p-3 space-y-1">
                      <div className="font-black text-sm text-slate-900 dark:text-white tabular-nums">
                        {row.tongSP > 0 && (
                          <span className="text-teal-700 dark:text-teal-300">
                            {row.tongSP.toLocaleString("vi-VN")} SP
                          </span>
                        )}
                        {row.tongSP > 0 && row.tongMaAnh > 0 && <span className="mx-1 text-slate-300">·</span>}
                        {row.tongMaAnh > 0 && (
                          <span className="text-violet-700 dark:text-violet-300">
                            {row.tongMaAnh.toLocaleString("vi-VN")} mã ảnh
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                        {row.tongLoi > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 font-bold border border-rose-200">
                            Lỗi: {row.tongLoi.toLocaleString("vi-VN")}
                          </span>
                        )}
                        {row.nangSuatSPGio > 0 && (
                          <span className="text-slate-500 font-mono">{row.nangSuatSPGio} SP/h</span>
                        )}
                        {row.nangSuatMediaGio > 0 && (
                          <span className="text-violet-600 font-mono">{row.nangSuatMediaGio} ảnh/h</span>
                        )}
                      </div>
                      <div>
                        {row.tyLeDatDinhMuc !== null ? (
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-black ${
                              row.tyLeDatDinhMuc >= 100
                                ? "bg-emerald-100 text-emerald-700"
                                : row.tyLeDatDinhMuc >= 85
                                  ? "bg-sky-100 text-sky-700"
                                  : "bg-rose-100 text-rose-700"
                            }`}
                          >
                            {row.tyLeDatDinhMuc >= 100 && <CheckCircle2 className="w-3 h-3" />}
                            Đạt {row.tyLeDatDinhMuc}% ĐM
                          </span>
                        ) : (
                          <span className="text-[11px] text-slate-400 italic">Chưa cài ĐM</span>
                        )}
                      </div>
                    </td>

                    {/* Cột 5: Ghi chú từ nhân sự gửi công ty */}
                    <td className="p-3">
                      {row.ghiChuList.length > 0 ? (
                        <div className="space-y-1.5">
                          {row.ghiChuList.slice(0, 3).map((note, idx) => (
                            <div
                              key={idx}
                              className="rounded-lg bg-amber-50/80 dark:bg-amber-950/25 border border-amber-200/80 dark:border-amber-800/40 px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-200"
                            >
                              <div className="text-[10px] font-bold text-amber-800 dark:text-amber-300 mb-0.5">
                                {formatShortDate(note.ngay)} · {note.khauLabel}
                              </div>
                              <div className="leading-snug">{note.noiDung}</div>
                            </div>
                          ))}
                          {row.ghiChuList.length > 3 && (
                            <div className="text-[11px] text-amber-700 font-semibold">
                              +{row.ghiChuList.length - 3} ghi chú khác (bấm Xem chi tiết)
                            </div>
                          )}
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400 italic">Không có ghi chú</span>
                      )}
                    </td>

                    {/* Cột 6: Duyệt & Thao tác */}
                    <td className="p-3 text-center space-y-1.5">
                      <div>
                        {row.soChoDuyet > 0 ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[11px] font-bold">
                            {row.soChoDuyet} mới gửi
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-[11px] font-bold">
                            <CheckCircle2 className="w-3 h-3" /> Đã xem
                          </span>
                        )}
                      </div>
                      <div className="flex flex-col gap-1 items-center">
                        {row.soChoDuyet > 0 && onUpdateApproval && (
                          <button
                            type="button"
                            onClick={() => void onUpdateApproval(row.reportIds, "da_duyet")}
                            className="w-full px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer transition"
                          >
                            <CheckCheck className="w-3.5 h-3.5" />
                            <span>Duyệt ({row.soChoDuyet})</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onSelectEmployee(isSelected ? "all" : row.maNV)}
                          className={`w-full px-2.5 py-1 rounded-lg border text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer transition ${
                            isSelected
                              ? "bg-slate-800 text-white border-slate-800"
                              : "bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50"
                          }`}
                        >
                          <Eye className="w-3 h-3" />
                          <span>{isSelected ? "Hiện tất cả" : `Xem (${row.soBaoCao})`}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onOpenReportModal(
                              { maNV: row.maNV, hoTen: row.hoTen, boPhan: row.boPhan },
                              row.ngayGanNhat || undefined
                            )
                          }
                          className="w-full px-2.5 py-1 rounded-lg bg-teal-50 hover:bg-teal-100 text-teal-700 border border-teal-200 text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer transition"
                        >
                          <Plus className="w-3 h-3" />
                          <span>Nhập hộ / Sửa</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

interface BaoCaoChiTietTableProps {
  reports: BaoCaoCongViecRecord[];
  chamCongRecords: ChamCongRecord[];
  isAdmin: boolean;
  normalizedSelfCode: string;
  periodLabel: string;
  reportSource: "local" | "supabase";
  isSingleReportPerEmployee?: boolean;
  onOpenReportModal: (emp?: BaoCaoEmployeeOption, date?: string) => void;
  onDeleteReport: (row: BaoCaoCongViecRecord) => void;
  onUpdateApproval?: (
    ids: string[],
    status: TrangThaiDuyetBaoCao
  ) => Promise<void>;
}

export function BaoCaoChiTietTable({
  reports,
  chamCongRecords,
  isAdmin,
  normalizedSelfCode,
  periodLabel,
  reportSource,
  isSingleReportPerEmployee = false,
  onOpenReportModal,
  onDeleteReport,
  onUpdateApproval,
}: BaoCaoChiTietTableProps) {
  const [zoomImage, setZoomImage] = useState<string | null>(null);
  const attendanceByKey = new Map<string, ChamCongRecord>();
  for (const att of chamCongRecords) {
    attendanceByKey.set(`${normalizeEmpCode(att.maNV)}__${att.ngay}`, att);
  }

  const pendingIds = reports
    .filter((r) => r.trangThaiDuyet !== "da_duyet")
    .map((r) => r.id);

  return (
    <section className="card overflow-hidden">
      <div
        className="border-b px-3.5 sm:px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
        style={{ borderColor: "var(--border)" }}
      >
        <div>
          <div className="font-bold text-sm flex items-center gap-2">
            <span>
              {isAdmin
                ? `Chi tiết báo cáo công việc theo từng phiếu (${reports.length} phiếu)`
                : `Báo cáo công việc của tôi (${reports.length} mục)`}
            </span>
          </div>
          {isAdmin && (
            <p className="text-[11px] text-slate-500 mt-0.5">
              {isSingleReportPerEmployee
                ? "Mỗi nhân sự hôm nay có 1 phiếu duy nhất — hiển thị gọn 1 bảng theo từng phiếu để tránh lặp lại cùng dữ liệu"
                : "Chia rõ 5 cột: Nhân sự · Thời gian · Công việc làm trong ngày · Sản lượng làm · Ghi chú gửi công ty"}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {isAdmin && pendingIds.length > 0 && onUpdateApproval && (
            <button
              type="button"
              onClick={() => void onUpdateApproval(pendingIds, "da_duyet")}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-2xs transition"
            >
              <CheckCheck className="w-3.5 h-3.5" />
              <span>Duyệt tất cả ({pendingIds.length})</span>
            </button>
          )}
          <span className="text-[11px] text-slate-600 dark:text-slate-300 font-mono font-bold bg-slate-100 dark:bg-slate-800 px-2.5 py-1 rounded-md whitespace-nowrap">
            {periodLabel}
          </span>
        </div>
      </div>

      {/* Mobile card view */}
      <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
        {reports.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-400">
            {isAdmin
              ? "Không có phiếu báo cáo nào phù hợp bộ lọc."
              : `Bạn chưa có báo cáo công việc nào trong kỳ ${periodLabel}.`}
          </div>
        ) : (
          reports.map((r) => {
            const def = KHAU_DEF_MAP.get(r.khau);
            const stageLabel = getEffectiveStageLabel(r);
            const stageUnit = getEffectiveStageUnit(r);
            const isLowAnomaly = Boolean(def?.isGarmentFlow && r.sanLuong > 0 && r.sanLuong < 20);
            const canModify =
              isAdmin ||
              (Boolean(normalizedSelfCode) &&
                normalizeEmpCode(r.maNV) === normalizedSelfCode &&
                r.trangThaiDuyet !== "da_duyet");
            const breakdownParts = formatChiTietEntries(r);
            const att = attendanceByKey.get(`${normalizeEmpCode(r.maNV)}__${r.ngay}`);
            const attWindow = formatAttendanceWindow(att);

            return (
              <div key={r.id} className="p-3.5 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span
                        className={`px-2 py-0.5 rounded-md text-xs font-bold ${
                          r.khau === "media"
                            ? "bg-violet-100 text-violet-700"
                            : r.nhomCongViec === "kiem_hang"
                              ? "bg-indigo-100 text-indigo-800"
                              : r.nhomCongViec === "kho_van"
                                ? "bg-sky-100 text-sky-800"
                                : "bg-teal-100 text-teal-800"
                        }`}
                      >
                        {stageLabel}
                      </span>
                      {isAdmin && (
                        <span className="text-xs font-bold text-slate-900 dark:text-white">
                          {r.hoTen} ({r.maNV})
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-1 font-mono">
                      {formatShortDate(r.ngay)} · {r.soGioLam}h
                      {attWindow ? ` · CC: ${attWindow}` : ""}
                    </div>
                  </div>
                  {canModify && (
                    <div className="inline-flex items-center gap-1 shrink-0">
                      {isAdmin && onUpdateApproval && r.trangThaiDuyet !== "da_duyet" && (
                        <button
                          type="button"
                          onClick={() => void onUpdateApproval([r.id], "da_duyet")}
                          className="p-1.5 rounded-lg text-emerald-600 hover:bg-emerald-50 cursor-pointer"
                          title="Xác nhận đã xem"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onDeleteReport(r)}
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
                    {r.sanLuong.toLocaleString("vi-VN")} {stageUnit}
                  </span>
                  {r.sanLuongLoi > 0 && (
                    <span className="text-rose-600 font-semibold">
                      Lỗi: {r.sanLuongLoi.toLocaleString("vi-VN")}
                    </span>
                  )}
                  {isLowAnomaly && (
                    <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
                      <AlertTriangle className="w-3 h-3" /> SL thấp (&lt;20)
                    </span>
                  )}
                  {r.lamChungNhom && (
                    <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-bold">
                      <Users className="w-3 h-3" />
                      {r.dongDoiCungLam && r.dongDoiCungLam.length > 0
                        ? `Chung: ${r.dongDoiCungLam.join(", ")}`
                        : "Làm chung nhóm"}
                    </span>
                  )}
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                      r.trangThaiDuyet === "da_duyet"
                        ? "bg-emerald-50 text-emerald-700"
                        : "bg-amber-50 text-amber-700"
                    }`}
                  >
                    {r.trangThaiDuyet === "da_duyet" ? "Đã duyệt" : "Mới gửi"}
                  </span>
                </div>

                {(r.tenCongViec || r.catDetail || r.khuyNutDetail || r.lenhCatId || r.maSP || (r.maHangList && r.maHangList.length > 0) || r.mauSac || breakdownParts.length > 0) && (
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-300">
                    {r.tenCongViec && (
                      <span className="px-1.5 py-0.5 rounded bg-indigo-50 border border-indigo-200 font-bold text-indigo-800">
                        Việc: {r.tenCongViec}
                      </span>
                    )}
                    {r.catDetail && (
                      <>
                        <span className="px-1.5 py-0.5 rounded bg-cyan-50 border border-cyan-200 font-bold text-cyan-800">
                          {r.catDetail.soBanTrai} bàn trải · {r.catDetail.soMa} mã
                        </span>
                        {r.catDetail.maList.map((m, mi) => (
                          <span
                            key={`${m.maHang}-${mi}`}
                            className={`px-1.5 py-0.5 rounded border font-mono font-bold ${
                              m.daTraiXong
                                ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                                : "bg-amber-50 border-amber-200 text-amber-800"
                            }`}
                          >
                            {m.maHang} · {m.daTraiXong ? "Đã trải xong" : "Chưa xong"}
                          </span>
                        ))}
                      </>
                    )}
                    {r.khuyNutDetail && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 font-bold text-amber-900">
                        {r.khuyNutDetail.soMau > 0 ? `${r.khuyNutDetail.soMau} mẫu` : ""}
                        {r.khuyNutDetail.soMau > 0 && r.khuyNutDetail.tongSoAo > 0 ? " · " : ""}
                        {r.khuyNutDetail.tongSoAo > 0 ? `${r.khuyNutDetail.tongSoAo} áo` : ""}
                      </span>
                    )}
                    {!r.catDetail && (r.maHangList && r.maHangList.length > 0 ? (
                      r.maHangList.map((code, ci) => (
                        <span
                          key={`${code}-${ci}`}
                          className="px-1.5 py-0.5 rounded bg-teal-50 border border-teal-200 font-mono font-bold text-teal-800"
                        >
                          {code}
                        </span>
                      ))
                    ) : (r.lenhCatId || r.maSP) ? (
                      <span className="px-1.5 py-0.5 rounded bg-teal-50 border border-teal-200 font-mono font-bold text-teal-800">
                        {r.lenhCatId ? `${r.lenhCatId}${r.maSP ? ` · ${r.maSP}` : ""}` : r.maSP}
                      </span>
                    ) : null)}
                    {r.mauSac && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 font-bold text-amber-800">
                        Màu: {r.mauSac}
                      </span>
                    )}
                    {breakdownParts.length > 0 && (
                      <span className="font-semibold">{breakdownParts.join(" · ")}</span>
                    )}
                  </div>
                )}

                {r.ghiChu && (
                  <div className="rounded-lg bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200/80 px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-200">
                    <span className="font-bold text-amber-800 mr-1">Ghi chú gửi Cty:</span>
                    {r.ghiChu}
                  </div>
                )}

                {r.hinhAnh && r.hinhAnh.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {r.hinhAnh.map((img, iIdx) => (
                      <img
                        key={img.id || iIdx}
                        src={img.dataUrl}
                        alt={img.name}
                        onClick={() => setZoomImage(img.dataUrl)}
                        className="w-12 h-12 rounded-lg object-cover border border-slate-200 cursor-pointer hover:opacity-90"
                      />
                    ))}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Desktop clean explicit columns */}
      <div className="hidden md:block overflow-x-auto no-scrollbar">
        <table className="w-full min-w-[1040px] text-xs sm:text-sm">
          <thead>
            <tr
              className="border-b text-left bg-slate-50/80 dark:bg-slate-800/50 text-[11px] uppercase tracking-wider text-slate-500"
              style={{ borderColor: "var(--border)" }}
            >
              {isAdmin && <th className="p-3 w-[170px]">Nhân sự</th>}
              <th className="p-3 w-[170px]">Thời gian</th>
              <th className="p-3 min-w-[230px]">Công việc làm trong ngày</th>
              <th className="p-3 w-[150px] text-right">Sản lượng làm</th>
              <th className="p-3 min-w-[230px]">Ghi chú từ nhân sự gửi công ty</th>
              <th className="p-3 w-[160px] text-center">Supabase & Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {reports.length === 0 ? (
              <tr>
                <td colSpan={isAdmin ? 6 : 5} className="p-8 text-center text-slate-400">
                  {isAdmin
                    ? "Không có dòng báo cáo nào phù hợp bộ lọc."
                    : `Bạn chưa có báo cáo công việc nào trong kỳ ${periodLabel}.`}
                </td>
              </tr>
            ) : (
              reports.map((r) => {
                const def = KHAU_DEF_MAP.get(r.khau);
                const stageLabel = getEffectiveStageLabel(r);
                const stageUnit = getEffectiveStageUnit(r);
                const isLowAnomaly = Boolean(def?.isGarmentFlow && r.sanLuong > 0 && r.sanLuong < 20);
                const canModify =
                  isAdmin ||
                  (Boolean(normalizedSelfCode) &&
                    normalizeEmpCode(r.maNV) === normalizedSelfCode &&
                    r.trangThaiDuyet !== "da_duyet");
                const breakdownParts = formatChiTietEntries(r);
                const att = attendanceByKey.get(`${normalizeEmpCode(r.maNV)}__${r.ngay}`);
                const attWindow = formatAttendanceWindow(att);
                const sentTime = formatTimestampVN(r.updatedAt || r.createdAt);

                return (
                  <tr
                    key={r.id}
                    className="border-b last:border-0 align-top hover:bg-slate-50/50 dark:hover:bg-slate-800/30"
                    style={{ borderColor: "var(--border)" }}
                  >
                    {isAdmin && (
                      <td className="p-3">
                        <div className="font-bold text-slate-900 dark:text-white">{r.hoTen}</div>
                        <div className="text-[11px] font-mono text-slate-500">{r.maNV}</div>
                        <div className="text-[11px] text-slate-500 mt-0.5">{r.boPhan}</div>
                      </td>
                    )}

                    {/* Cột Thời gian */}
                    <td className="p-3 space-y-1">
                      <div className="font-bold font-mono text-xs text-slate-900 dark:text-white">
                        {formatShortDate(r.ngay)}
                      </div>
                      <div className="text-xs font-bold text-teal-700 dark:text-teal-300">
                        Làm: <span className="font-mono">{r.soGioLam}h</span>
                      </div>
                      {attWindow && (
                        <div className="text-[11px] text-slate-500">Ca CC: {attWindow}</div>
                      )}
                      {sentTime && (
                        <div className="text-[10px] text-slate-400">Gửi: {sentTime}</div>
                      )}
                    </td>

                    {/* Cột Công việc làm trong ngày */}
                    <td className="p-3 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`px-2 py-0.5 rounded-md text-xs font-bold ${
                            r.khau === "media"
                              ? "bg-violet-100 text-violet-700"
                              : r.nhomCongViec === "kiem_hang"
                                ? "bg-indigo-100 text-indigo-800"
                                : r.nhomCongViec === "kho_van"
                                  ? "bg-sky-100 text-sky-800"
                                  : "bg-teal-100 text-teal-800"
                          }`}
                        >
                          {stageLabel}
                        </span>
                        {r.lamChungNhom && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-indigo-50 border border-indigo-200 text-indigo-700 text-[10px] font-bold">
                            <Users className="w-3 h-3" />
                            {r.dongDoiCungLam && r.dongDoiCungLam.length > 0
                              ? `Làm chung: ${r.dongDoiCungLam.join(", ")}`
                              : "Làm chung nhóm"}
                          </span>
                        )}
                        {r.tenCongViec && (
                          <span className="px-2 py-0.5 rounded bg-indigo-50 border border-indigo-200 font-bold text-indigo-800 text-[11px]">
                            {r.tenCongViec}
                          </span>
                        )}
                        {r.catDetail && (
                          <span className="px-1.5 py-0.5 rounded bg-cyan-50 border border-cyan-200 font-bold text-cyan-800 text-[11px]">
                            {r.catDetail.soBanTrai} bàn trải · {r.catDetail.soMa} mã
                          </span>
                        )}
                        {!r.catDetail && (r.maHangList && r.maHangList.length > 0 ? (
                          r.maHangList.map((code, ci) => (
                            <span
                              key={`${code}-${ci}`}
                              className="px-1.5 py-0.5 rounded bg-teal-50 border border-teal-200 font-mono font-bold text-teal-800 text-[11px]"
                            >
                              {code}
                            </span>
                          ))
                        ) : (r.lenhCatId || r.maSP) ? (
                          <span className="px-1.5 py-0.5 rounded bg-teal-50 border border-teal-200 font-mono font-bold text-teal-800 text-[11px]">
                            {r.lenhCatId ? `${r.lenhCatId}${r.maSP ? ` · ${r.maSP}` : ""}` : r.maSP}
                          </span>
                        ) : null)}
                      </div>
                      {r.catDetail && r.catDetail.maList.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {r.catDetail.maList.map((m, mi) => (
                            <span
                              key={`${m.maHang}-${mi}`}
                              className={`px-1.5 py-0.5 rounded border font-mono font-bold text-[11px] ${
                                m.daTraiXong
                                  ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                                  : "bg-amber-50 border-amber-200 text-amber-800"
                              }`}
                            >
                              {m.maHang} ({m.daTraiXong ? "Đã trải xong" : "Chưa xong"})
                            </span>
                          ))}
                        </div>
                      )}
                      {(r.mauSac || r.khuyNutDetail) && (
                        <div className="flex flex-wrap gap-1">
                          {r.khuyNutDetail && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 font-bold text-amber-900 text-[11px]">
                              {r.khuyNutDetail.soMau > 0 ? `${r.khuyNutDetail.soMau} mẫu` : ""}
                              {r.khuyNutDetail.soMau > 0 && r.khuyNutDetail.tongSoAo > 0 ? " · " : ""}
                              {r.khuyNutDetail.tongSoAo > 0 ? `${r.khuyNutDetail.tongSoAo} áo` : ""}
                            </span>
                          )}
                          {r.mauSac && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 font-bold text-amber-800 text-[11px]">
                              Màu: {r.mauSac}
                            </span>
                          )}
                        </div>
                      )}
                      {breakdownParts.length > 0 && (
                        <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                          {breakdownParts.join(" · ")}
                        </div>
                      )}
                      {r.hinhAnh && r.hinhAnh.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {r.hinhAnh.map((img, iIdx) => (
                            <img
                              key={img.id || iIdx}
                              src={img.dataUrl}
                              alt={img.name}
                              onClick={() => setZoomImage(img.dataUrl)}
                              className="w-10 h-10 rounded-lg object-cover border border-slate-200 cursor-pointer hover:opacity-90"
                              title="Bấm để phóng to ảnh minh chứng"
                            />
                          ))}
                        </div>
                      )}
                    </td>

                    {/* Cột Sản lượng làm */}
                    <td className="p-3 text-right space-y-1">
                      <div className="font-black text-sm text-slate-900 dark:text-white tabular-nums">
                        {r.sanLuong.toLocaleString("vi-VN")}{" "}
                        <span className="text-xs font-semibold text-slate-500">{stageUnit}</span>
                      </div>
                      {isLowAnomaly && (
                        <div className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
                          <AlertTriangle className="w-3 h-3" /> SL thấp (&lt;20)
                        </div>
                      )}
                      {r.sanLuongLoi > 0 && (
                        <div className="text-[11px] font-bold text-rose-600">
                          Lỗi: {r.sanLuongLoi.toLocaleString("vi-VN")}
                        </div>
                      )}
                      {r.soGioLam > 0 && r.sanLuong > 0 && (
                        <div className="text-[11px] font-mono text-slate-500">
                          {(Math.round((r.sanLuong / r.soGioLam) * 10) / 10).toLocaleString("vi-VN")} {stageUnit}/h
                        </div>
                      )}
                      {r.dinhMucNgay > 0 ? (
                        <div className="text-[11px] font-semibold text-teal-700 dark:text-teal-300">
                          Đạt {Math.round((r.sanLuong / r.dinhMucNgay) * 100)}% ĐM
                        </div>
                      ) : (
                        <div className="text-[11px] text-slate-400 italic">Chưa cài ĐM</div>
                      )}
                    </td>

                    {/* Cột Ghi chú từ nhân sự gửi công ty */}
                    <td className="p-3">
                      {r.ghiChu ? (
                        <div className="rounded-lg bg-amber-50/80 dark:bg-amber-950/25 border border-amber-200/80 dark:border-amber-800/40 px-2.5 py-2 text-xs text-slate-800 dark:text-slate-200 leading-relaxed">
                          {r.ghiChu}
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400 italic">Không có ghi chú</span>
                      )}
                    </td>

                    {/* Cột Lưu trữ Supabase & Thao tác */}
                    <td className="p-3 text-center space-y-1.5">
                      <div className="flex flex-wrap items-center justify-center gap-1">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            r.trangThaiDuyet === "da_duyet"
                              ? "bg-emerald-100 text-emerald-700"
                              : "bg-amber-100 text-amber-800"
                          }`}
                        >
                          {r.trangThaiDuyet === "da_duyet" ? "Đã duyệt" : "Mới gửi"}
                        </span>
                        <span
                          className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-mono bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                          title="Bảng Supabase: public.bao_cao_cong_viec"
                        >
                          <Database className="w-2.5 h-2.5 text-teal-600" />
                          {reportSource === "supabase" ? "Supabase" : "Local"}
                        </span>
                      </div>
                      {canModify && (
                        <div className="inline-flex items-center gap-1">
                          {isAdmin && onUpdateApproval && (
                            <button
                              type="button"
                              onClick={() =>
                                void onUpdateApproval(
                                  [r.id],
                                  r.trangThaiDuyet === "da_duyet" ? "da_gui" : "da_duyet"
                                )
                              }
                              className={`p-1.5 rounded-lg cursor-pointer transition ${
                                r.trangThaiDuyet === "da_duyet"
                                  ? "text-emerald-700 bg-emerald-50 hover:bg-emerald-100"
                                  : "text-emerald-600 hover:bg-emerald-50 border border-emerald-200"
                              }`}
                              title={
                                r.trangThaiDuyet === "da_duyet"
                                  ? "Bỏ đánh dấu đã duyệt"
                                  : "Xác nhận đã xem / duyệt"
                              }
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onDeleteReport(r)}
                            className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                            title="Xóa báo cáo"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
      <ImageLightbox src={zoomImage} onClose={() => setZoomImage(null)} />
    </section>
  );
}
