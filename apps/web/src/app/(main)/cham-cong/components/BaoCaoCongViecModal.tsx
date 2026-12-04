"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Clock3,
  Plus,
  Scissors,
  Sparkles,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { ResponsiveModal } from "@/components/ui/ResponsiveModal";
import {
  estimateAttendanceHours,
  KHAU_BAO_CAO_DEFS,
  KHAU_DEF_MAP,
  normalizeEmpCode,
  sanitizeReportDrafts,
  type BaoCaoCongViecRecord,
  type BaoCaoDraftItem,
  type DinhMucKhauMap,
  type KhauBaoCao,
} from "@/lib/bao-cao-cong-viec-utils";
import type { LenhCat } from "@/lib/data/lenh-cat-store";
import type { ChamCongRecord } from "@/lib/cham-cong";

export interface BaoCaoEmployeeOption {
  maNV: string;
  hoTen: string;
  boPhan: string;
  chucVu?: string;
}

interface BaoCaoCongViecModalProps {
  open: boolean;
  onClose: () => void;
  employee: BaoCaoEmployeeOption;
  allEmployees?: BaoCaoEmployeeOption[];
  isAdmin?: boolean;
  initialDate: string;
  chamCongRecords: ChamCongRecord[];
  existingReports: BaoCaoCongViecRecord[];
  quotas: DinhMucKhauMap;
  dsLenhCat: LenhCat[];
  onSave: (params: {
    employee: { maNV: string; hoTen: string; boPhan: string };
    ngay: string;
    drafts: BaoCaoDraftItem[];
    chamCongId?: string;
    replaceForDay?: boolean;
  }) => Promise<{ ok: boolean; synced: boolean; savedCount: number; error?: string }>;
}

function guessDefaultKhau(boPhan?: string): KhauBaoCao {
  const b = (boPhan || "").toLowerCase();
  if (b.includes("media") || b.includes("hình ảnh") || b.includes("marketing")) return "media";
  if (b.includes("cắt") || b.includes("cat")) return "cat";
  if (b.includes("khuy") || b.includes("nút")) return "khuy_nut";
  if (b.includes("gấp") || b.includes("đóng gói") || b.includes("kho thành phẩm")) return "gap_xep";
  if (b.includes("ủi") || b.includes("hoàn thiện")) return "ui";
  return "cat";
}

export function BaoCaoCongViecModal({
  open,
  onClose,
  employee,
  allEmployees,
  isAdmin = false,
  initialDate,
  chamCongRecords,
  existingReports,
  quotas,
  dsLenhCat,
  onSave,
}: BaoCaoCongViecModalProps) {
  const [selectedEmpCode, setSelectedEmpCode] = useState(employee.maNV);
  const [ngay, setNgay] = useState(initialDate);
  const [rows, setRows] = useState<BaoCaoDraftItem[]>([]);
  const [saving, setSaving] = useState(false);

  const activeEmployee = useMemo(() => {
    const pool = allEmployees && allEmployees.length > 0 ? allEmployees : [employee];
    const norm = normalizeEmpCode(selectedEmpCode);
    return pool.find((e) => normalizeEmpCode(e.maNV) === norm) || employee;
  }, [allEmployees, employee, selectedEmpCode]);

  const activeChamCong = useMemo(() => {
    const norm = normalizeEmpCode(activeEmployee.maNV);
    return chamCongRecords.find(
      (r) => r.ngay === ngay && normalizeEmpCode(r.maNV) === norm
    );
  }, [chamCongRecords, activeEmployee.maNV, ngay]);

  const suggestedTotalHours = useMemo(
    () => estimateAttendanceHours(activeChamCong),
    [activeChamCong]
  );

  const activeOrders = useMemo(
    () =>
      dsLenhCat
        .filter((l) => !l.daAn && l.trangThai !== "HoanThanh")
        .slice(0, 60),
    [dsLenhCat]
  );

  useEffect(() => {
    if (!open) return;
    setSelectedEmpCode(employee.maNV);
    setNgay(initialDate);
  }, [open, employee.maNV, initialDate]);

  useEffect(() => {
    if (!open) return;
    const norm = normalizeEmpCode(activeEmployee.maNV);
    const prevRows = existingReports.filter(
      (r) => r.ngay === ngay && normalizeEmpCode(r.maNV) === norm
    );

    if (prevRows.length > 0) {
      setRows(
        prevRows.map((r) => ({
          id: r.id,
          khau: r.khau,
          lenhCatId: r.lenhCatId || "",
          maSP: r.maSP || "",
          sanLuong: r.sanLuong,
          sanLuongLoi: r.sanLuongLoi,
          soGioLam: r.soGioLam,
          ghiChu: r.ghiChu,
        }))
      );
    } else {
      setRows([
        {
          khau: guessDefaultKhau(activeEmployee.boPhan),
          lenhCatId: "",
          maSP: "",
          sanLuong: "",
          sanLuongLoi: 0,
          soGioLam: suggestedTotalHours,
          ghiChu: "",
        },
      ]);
    }
  }, [open, activeEmployee.maNV, activeEmployee.boPhan, ngay, existingReports, suggestedTotalHours]);

  const handleAddRow = (khauPreset?: KhauBaoCao) => {
    const used = new Set(rows.map((r) => r.khau));
    const fallbackKhau =
      khauPreset ||
      KHAU_BAO_CAO_DEFS.find((d) => !used.has(d.key))?.key ||
      "khac";
    setRows((prev) => {
      const nextCount = prev.length + 1;
      const evenHours = Math.max(0.5, Math.round((suggestedTotalHours / nextCount) * 10) / 10);
      return [
        ...prev,
        {
          khau: fallbackKhau,
          lenhCatId: "",
          maSP: "",
          sanLuong: "",
          sanLuongLoi: 0,
          soGioLam: evenHours,
          ghiChu: "",
        },
      ];
    });
  };

  const handleUpdateRow = (index: number, patch: Partial<BaoCaoDraftItem>) => {
    setRows((prev) => prev.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  };

  const handleRemoveRow = (index: number) => {
    if (rows.length <= 1) return;
    setRows((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSubmit = async () => {
    const { errors } = sanitizeReportDrafts(rows);
    if (errors.length > 0) {
      toast.error(errors[0]);
      return;
    }

    setSaving(true);
    try {
      const res = await onSave({
        employee: {
          maNV: activeEmployee.maNV,
          hoTen: activeEmployee.hoTen,
          boPhan: activeEmployee.boPhan,
        },
        ngay,
        drafts: rows,
        chamCongId: activeChamCong?.id,
        replaceForDay: true,
      });

      if (!res.ok) {
        toast.error(res.error || "Không thể lưu báo cáo công việc.");
        return;
      }

      if (res.synced) {
        toast.success(
          `Đã lưu báo cáo công việc ngày ${ngay} cho ${activeEmployee.hoTen} (${res.savedCount} mục)!`
        );
      } else {
        toast.warning(
          `Đã lưu tạm ${res.savedCount} mục báo cáo trên máy (${res.error || "sẽ tự đồng bộ Supabase"}).`
        );
      }
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <ResponsiveModal
      open={open}
      onClose={() => !saving && onClose()}
      maxWidth="3xl"
      title={
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-teal-500/15 text-teal-700 flex items-center justify-center shrink-0">
            <ClipboardCheck className="w-5 h-5" />
          </div>
          <div>
            <div className="text-base font-black text-slate-900 dark:text-white">
              Báo cáo công việc cuối ca
            </div>
            <div className="text-xs text-slate-500 font-medium">
              Khai báo sản lượng theo khâu (Cắt, Khuy nút, Ủi, Gấp xếp, Media...)
            </div>
          </div>
        </div>
      }
    >
      <div className="p-4 sm:p-5 space-y-4 overflow-y-auto max-h-[75vh]">
        {/* Thông tin nhân sự & Ngày */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-50 dark:bg-slate-800/60 p-3.5 rounded-2xl border border-slate-200/80 dark:border-slate-700/60">
          <div>
            <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block mb-1">
              Nhân sự báo cáo
            </label>
            {isAdmin && allEmployees && allEmployees.length > 1 ? (
              <select
                value={activeEmployee.maNV}
                onChange={(e) => setSelectedEmpCode(e.target.value)}
                className="input h-9 text-sm font-semibold w-full"
              >
                {allEmployees.map((emp) => (
                  <option key={emp.maNV} value={emp.maNV}>
                    {emp.maNV} – {emp.hoTen} ({emp.boPhan})
                  </option>
                ))}
              </select>
            ) : (
              <div className="text-sm font-bold text-slate-800 dark:text-slate-100 py-1">
                {activeEmployee.hoTen}{" "}
                <span className="text-xs font-mono text-slate-500">({activeEmployee.maNV})</span>
              </div>
            )}
          </div>

          <div>
            <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block mb-1">
              Ngày làm việc
            </label>
            {isAdmin ? (
              <input
                type="date"
                value={ngay}
                onChange={(e) => setNgay(e.target.value)}
                className="input h-9 text-sm font-semibold w-full"
              />
            ) : (
              <div className="text-sm font-bold text-slate-800 dark:text-slate-100 py-1 font-mono">
                {ngay}
              </div>
            )}
          </div>

          <div>
            <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block mb-1">
              Giờ chấm công tham chiếu
            </label>
            <div className="text-xs font-semibold text-teal-700 dark:text-teal-300 flex items-center gap-1.5 py-1.5">
              <Clock3 className="w-3.5 h-3.5 shrink-0" />
              <span>
                {activeChamCong?.gioVao
                  ? `${activeChamCong.gioVao.slice(0, 5)} – ${activeChamCong.gioRa?.slice(0, 5) || "Đang làm"}`
                  : "Chưa chấm công"}{" "}
                (Gợi ý {suggestedTotalHours}h)
              </span>
            </div>
          </div>
        </div>

        {/* Nút thêm nhanh từng khâu */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mr-1">
            Thêm nhanh khâu:
          </span>
          {KHAU_BAO_CAO_DEFS.map((def) => (
            <button
              key={def.key}
              type="button"
              onClick={() => handleAddRow(def.key)}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition cursor-pointer flex items-center gap-1 ${
                def.key === "media"
                  ? "bg-violet-50 text-violet-700 border-violet-200 hover:bg-violet-100"
                  : "bg-white text-slate-700 border-slate-200 hover:bg-teal-50 hover:border-teal-300"
              }`}
            >
              <Plus className="w-3 h-3" />
              {def.key === "media" ? <Camera className="w-3 h-3" /> : <Scissors className="w-3 h-3 opacity-60" />}
              <span>{def.label}</span>
            </button>
          ))}
        </div>

        {/* Danh sách các khâu báo cáo */}
        <div className="space-y-3">
          {rows.map((row, idx) => {
            const def = KHAU_DEF_MAP.get(row.khau) || KHAU_BAO_CAO_DEFS[0];
            const isMedia = row.khau === "media";
            const stageQuota = Number(quotas[row.khau]) || 0;
            const currentQty = Number(row.sanLuong) || 0;
            const quotaPct =
              stageQuota > 0 && currentQty > 0
                ? Math.round((currentQty / stageQuota) * 100)
                : null;

            return (
              <div
                key={row.id || `draft-${idx}`}
                className={`p-3.5 rounded-2xl border space-y-3 ${
                  isMedia
                    ? "bg-violet-50/40 border-violet-200 dark:bg-violet-950/15 dark:border-violet-800/50"
                    : "bg-white dark:bg-slate-900/50 border-slate-200 dark:border-slate-700"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded-md text-xs font-black bg-teal-600 text-white">
                      Khâu #{idx + 1}
                    </span>
                    {stageQuota > 0 ? (
                      <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                        Định mức/ngày:{" "}
                        <b className="text-teal-700">
                          {stageQuota.toLocaleString("vi-VN")} {def.unit}
                        </b>
                        {quotaPct !== null && (
                          <span
                            className={`ml-2 px-1.5 py-0.5 rounded text-[11px] font-bold ${
                              quotaPct >= 100
                                ? "bg-emerald-100 text-emerald-700"
                                : quotaPct >= 85
                                  ? "bg-sky-100 text-sky-700"
                                  : "bg-amber-100 text-amber-700"
                            }`}
                          >
                            {quotaPct}%
                          </span>
                        )}
                      </span>
                    ) : (
                      <span className="text-[11px] text-slate-400 italic">
                        Chưa cài định mức ngày cho khâu {def.label}
                      </span>
                    )}
                  </div>

                  {rows.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleRemoveRow(idx)}
                      className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 cursor-pointer"
                      title="Xóa dòng này"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                  <div className="sm:col-span-3">
                    <label className="text-[11px] font-bold text-slate-500 block mb-1">
                      Khâu thực hiện
                    </label>
                    <select
                      value={row.khau}
                      onChange={(e) => handleUpdateRow(idx, { khau: e.target.value as KhauBaoCao })}
                      className="input h-9 text-sm font-bold w-full"
                    >
                      {KHAU_BAO_CAO_DEFS.map((d) => (
                        <option key={d.key} value={d.key}>
                          {d.label} ({d.unit})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="sm:col-span-4">
                    <label className="text-[11px] font-bold text-slate-700 dark:text-slate-200 block mb-1">
                      {def.quantityLabel} <span className="text-rose-500">*</span>
                    </label>
                    <div className="relative">
                      <input
                        type="number"
                        min={0}
                        value={row.sanLuong}
                        onChange={(e) => handleUpdateRow(idx, { sanLuong: e.target.value })}
                        placeholder={isMedia ? "VD: 15 mã ảnh..." : "VD: 250 SP..."}
                        className="input h-9 text-sm font-bold w-full pr-16"
                      />
                      <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] font-bold text-slate-400 pointer-events-none">
                        {def.unit}
                      </span>
                    </div>
                  </div>

                  <div className="sm:col-span-2">
                    <label className="text-[11px] font-bold text-slate-500 block mb-1">
                      {isMedia ? "Cần chỉnh lại" : "Lỗi (SP)"}
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={row.sanLuongLoi ?? 0}
                      onChange={(e) => handleUpdateRow(idx, { sanLuongLoi: e.target.value })}
                      className="input h-9 text-sm w-full"
                    />
                  </div>

                  <div className="sm:col-span-3">
                    <label className="text-[11px] font-bold text-slate-500 block mb-1">
                      Số giờ làm ở khâu
                    </label>
                    <input
                      type="number"
                      step="0.5"
                      min={0.5}
                      max={24}
                      value={row.soGioLam}
                      onChange={(e) => handleUpdateRow(idx, { soGioLam: e.target.value })}
                      className="input h-9 text-sm font-semibold w-full"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="text-[11px] font-bold text-slate-500 block mb-1">
                      {isMedia ? "Mã hàng / BST (tùy chọn)" : "Gắn Lệnh cắt (tùy chọn)"}
                    </label>
                    <select
                      value={row.lenhCatId || ""}
                      onChange={(e) => {
                        const selectedId = e.target.value;
                        const matched = activeOrders.find((o) => o.id === selectedId);
                        handleUpdateRow(idx, {
                          lenhCatId: selectedId,
                          maSP: matched?.maSP || "",
                        });
                      }}
                      className="input h-9 text-xs w-full"
                    >
                      <option value="">-- Chung trong ngày / Nhiều mã --</option>
                      {activeOrders.map((lc) => (
                        <option key={lc.id} value={lc.id}>
                          {lc.id} · {lc.maSP} ({lc.tenSP})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-[11px] font-bold text-slate-500 block mb-1">
                      Ghi chú / Khó khăn (nếu có)
                    </label>
                    <input
                      type="text"
                      value={row.ghiChu || ""}
                      onChange={(e) => handleUpdateRow(idx, { ghiChu: e.target.value })}
                      placeholder={
                        isMedia
                          ? "VD: Chụp & retouch xong 15 mã BST Polo..."
                          : "VD: Thiếu phụ liệu, chờ hàng, máy trục trặc..."
                      }
                      className="input h-9 text-xs w-full"
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="border-t border-slate-200 dark:border-slate-700 px-4 py-3 sm:px-5 flex items-center justify-between gap-3 bg-slate-50/70 dark:bg-slate-900/40 rounded-b-xl">
        <div className="text-xs text-slate-500 hidden sm:flex items-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5 text-teal-600" />
          <span>Số liệu đồng bộ realtime về bảng quản lý sản lượng công ty</span>
        </div>
        <div className="flex items-center gap-2 ml-auto">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="btn-secondary px-4 py-2 text-sm"
          >
            Đóng
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSubmit()}
            className="px-5 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-bold text-sm shadow-sm flex items-center gap-2 disabled:opacity-50 cursor-pointer"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>{saving ? "Đang lưu..." : "Gửi báo cáo công việc"}</span>
          </button>
        </div>
      </div>
    </ResponsiveModal>
  );
}
