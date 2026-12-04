"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Clock3,
  Layers,
  Package,
  Palette,
  Plus,
  Scissors,
  Sparkles,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { ResponsiveModal } from "@/components/ui/ResponsiveModal";
import {
  EMPTY_CHI_TIET_LOAI_SP,
  estimateAttendanceHours,
  isBreakdownStage,
  KHAU_BAO_CAO_DEFS,
  KHAU_DEF_MAP,
  normalizeBreakdownChiTiet,
  normalizeEmpCode,
  sanitizeReportDrafts,
  sumBreakdownChiTiet,
  type BaoCaoChiTietLoaiSP,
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

function createEmptyRow(khau: KhauBaoCao, hours: number): BaoCaoDraftItem {
  return {
    khau,
    lenhCatId: "",
    maSP: "",
    mauSac: "",
    chiTiet: isBreakdownStage(khau) ? { ...EMPTY_CHI_TIET_LOAI_SP } : undefined,
    sanLuong: "",
    sanLuongLoi: 0,
    soGioLam: hours,
    ghiChu: "",
  };
}

const GARMENT_BREAKDOWN_FIELDS: ReadonlyArray<{
  key: keyof BaoCaoChiTietLoaiSP;
  label: string;
}> = [
  { key: "aoTron", label: "Áo tròn" },
  { key: "aoTru", label: "Áo trụ" },
  { key: "boTron", label: "Bộ tròn" },
  { key: "boTru", label: "Bộ trụ" },
];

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
          mauSac: r.mauSac || "",
          chiTiet: isBreakdownStage(r.khau)
            ? normalizeBreakdownChiTiet(r.chiTiet)
            : undefined,
          sanLuong: r.sanLuong,
          sanLuongLoi: r.sanLuongLoi,
          soGioLam: r.soGioLam,
          ghiChu: r.ghiChu,
        }))
      );
    } else {
      setRows([createEmptyRow(guessDefaultKhau(activeEmployee.boPhan), suggestedTotalHours)]);
    }
  }, [open, activeEmployee.maNV, activeEmployee.boPhan, ngay, existingReports, suggestedTotalHours]);

  const handleAddStageRow = (khau: KhauBaoCao) => {
    setRows((prev) => {
      const nextCount = prev.length + 1;
      const evenHours = Math.max(0.5, Math.round((suggestedTotalHours / nextCount) * 10) / 10);
      return [...prev, createEmptyRow(khau, evenHours)];
    });
  };

  const handleUpdateRow = (index: number, patch: Partial<BaoCaoDraftItem>) => {
    setRows((prev) =>
      prev.map((r, i) => {
        if (i !== index) return r;
        const nextKhau = patch.khau ?? r.khau;
        const nextRow: BaoCaoDraftItem = { ...r, ...patch };
        if (patch.khau && isBreakdownStage(nextKhau) && !nextRow.chiTiet) {
          nextRow.chiTiet = { ...EMPTY_CHI_TIET_LOAI_SP };
        }
        return nextRow;
      })
    );
  };

  const handleUpdateBreakdown = (
    index: number,
    field: keyof BaoCaoChiTietLoaiSP,
    rawVal: string
  ) => {
    setRows((prev) =>
      prev.map((r, i) => {
        if (i !== index) return r;
        const nextChiTiet = {
          ...(r.chiTiet || EMPTY_CHI_TIET_LOAI_SP),
          [field]: rawVal === "" ? "" : Math.max(0, Number.parseInt(rawVal, 10) || 0),
        };
        const total =
          (Number(nextChiTiet.aoTron) || 0) +
          (Number(nextChiTiet.aoTru) || 0) +
          (Number(nextChiTiet.boTron) || 0) +
          (Number(nextChiTiet.boTru) || 0);
        return {
          ...r,
          chiTiet: nextChiTiet,
          sanLuong: total > 0 ? total : "",
        };
      })
    );
  };

  const handleToggleColorChip = (index: number, colorName: string) => {
    const cleanColor = colorName.trim();
    if (!cleanColor) return;
    const current = String(rows[index]?.mauSac || "");
    const parts = current
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const exists = parts.some((p) => p.toLowerCase() === cleanColor.toLowerCase());
    const nextParts = exists
      ? parts.filter((p) => p.toLowerCase() !== cleanColor.toLowerCase())
      : [...parts, cleanColor];
    handleUpdateRow(index, { mauSac: nextParts.join(", ") });
  };

  const handleRemoveRow = (index: number) => {
    if (rows.length <= 1) return;
    setRows((prev) => prev.filter((_, i) => i !== index));
  };

  const liveTotals = useMemo(() => {
    let sp = 0;
    let maAnh = 0;
    for (const r of rows) {
      const val = isBreakdownStage(r.khau)
        ? sumBreakdownChiTiet(normalizeBreakdownChiTiet(r.chiTiet)) || (Number(r.sanLuong) || 0)
        : Number(r.sanLuong) || 0;
      if (r.khau === "media") maAnh += val;
      else sp += val;
    }
    return { sp, maAnh, count: rows.length };
  }, [rows]);

  const activeStageSet = useMemo(() => new Set(rows.map((r) => r.khau)), [rows]);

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
          `Đã lưu báo cáo công việc ngày ${ngay} cho ${activeEmployee.hoTen} (${res.savedCount} khâu)!`
        );
      } else {
        toast.warning(
          `Đã lưu tạm ${res.savedCount} khâu trên máy (${res.error || "sẽ tự đồng bộ Supabase"}).`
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
      maxWidth="4xl"
      fullScreenMobile
      title={
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-teal-600 text-white flex items-center justify-center shrink-0 shadow-xs">
            <ClipboardCheck className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-base font-black text-slate-900 dark:text-white leading-tight truncate">
              Báo cáo công việc cuối ca
            </div>
            <div className="text-[11px] text-slate-500 font-medium truncate">
              Điền sản lượng theo từng khâu · Đồng bộ tức thì về quản lý
            </div>
          </div>
        </div>
      }
    >
      <div className="flex flex-col min-h-full">
        {/* Phần nội dung chính cuộn mượt */}
        <div className="flex-1 p-3.5 sm:p-5 space-y-4">
          {/* 1. Thanh Thông tin nhân sự & Ngày gọn gàng */}
          <div className="rounded-2xl bg-gradient-to-r from-teal-50 via-white to-cyan-50 dark:from-teal-950/30 dark:via-slate-900 dark:to-cyan-950/20 border border-teal-200/80 dark:border-teal-800/50 p-3 sm:p-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
              <div className="sm:col-span-5">
                <label className="text-[10px] font-extrabold uppercase tracking-wider text-teal-700 dark:text-teal-300 block mb-1">
                  Nhân sự báo cáo
                </label>
                {isAdmin && allEmployees && allEmployees.length > 1 ? (
                  <select
                    value={activeEmployee.maNV}
                    onChange={(e) => setSelectedEmpCode(e.target.value)}
                    className="input h-9 text-xs sm:text-sm font-bold w-full bg-white dark:bg-slate-800"
                  >
                    {allEmployees.map((emp) => (
                      <option key={emp.maNV} value={emp.maNV}>
                        {emp.maNV} – {emp.hoTen} ({emp.boPhan})
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="text-sm font-black text-slate-800 dark:text-white flex items-center gap-1.5">
                    <span>{activeEmployee.hoTen}</span>
                    <span className="text-[11px] font-mono font-bold px-1.5 py-0.5 rounded bg-teal-100 text-teal-800">
                      {activeEmployee.maNV}
                    </span>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 sm:contents gap-2">
                <div className="sm:col-span-3">
                  <label className="text-[10px] font-extrabold uppercase tracking-wider text-teal-700 dark:text-teal-300 block mb-1">
                    Ngày làm việc
                  </label>
                  {isAdmin ? (
                    <input
                      type="date"
                      value={ngay}
                      onChange={(e) => setNgay(e.target.value)}
                      className="input h-9 text-xs sm:text-sm font-bold w-full bg-white dark:bg-slate-800"
                    />
                  ) : (
                    <div className="h-9 flex items-center text-sm font-mono font-bold text-slate-800 dark:text-slate-100">
                      {ngay}
                    </div>
                  )}
                </div>

                <div className="sm:col-span-4">
                  <label className="text-[10px] font-extrabold uppercase tracking-wider text-teal-700 dark:text-teal-300 block mb-1">
                    Giờ chấm công
                  </label>
                  <div className="h-9 px-2.5 rounded-xl bg-white/90 dark:bg-slate-800/80 border border-teal-200/70 dark:border-slate-700 flex items-center gap-1.5 text-xs font-semibold text-teal-800 dark:text-teal-200 truncate">
                    <Clock3 className="w-3.5 h-3.5 shrink-0 text-teal-600" />
                    <span className="truncate">
                      {activeChamCong?.gioVao
                        ? `${activeChamCong.gioVao.slice(0, 5)}–${activeChamCong.gioRa?.slice(0, 5) || "Đang làm"}`
                        : "Chưa chấm"}{" "}
                      · <b>{suggestedTotalHours}h</b>
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* 2. Lưới 6 khâu chọn nhanh (chạm 1 phát thêm khâu) */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-500">
              <span>Thêm nhanh khâu đã làm hôm nay</span>
              <span className="text-teal-700 font-extrabold normal-case">
                Đang khai báo: {rows.length} khâu
              </span>
            </div>
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
              {KHAU_BAO_CAO_DEFS.map((def) => {
                const isSelected = activeStageSet.has(def.key);
                const isMedia = def.key === "media";
                return (
                  <button
                    key={def.key}
                    type="button"
                    onClick={() => handleAddStageRow(def.key)}
                    className={`px-2.5 py-2 rounded-xl border text-left transition cursor-pointer flex flex-col gap-0.5 ${
                      isMedia
                        ? isSelected
                          ? "bg-violet-600 text-white border-violet-600 shadow-xs"
                          : "bg-violet-50/70 text-violet-800 border-violet-200 hover:bg-violet-100"
                        : isSelected
                          ? "bg-teal-600 text-white border-teal-600 shadow-xs"
                          : "bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-teal-400 hover:bg-teal-50/50"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-black truncate">{def.label}</span>
                      {isMedia ? (
                        <Camera className="w-3.5 h-3.5 shrink-0 opacity-85" />
                      ) : def.key === "gap_xep" ? (
                        <Package className="w-3.5 h-3.5 shrink-0 opacity-85" />
                      ) : (
                        <Plus className="w-3.5 h-3.5 shrink-0 opacity-85" />
                      )}
                    </div>
                    <span
                      className={`text-[10px] font-medium ${
                        isSelected ? "text-white/85" : "text-slate-400"
                      }`}
                    >
                      Đơn vị: {def.unit}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. Danh sách Card từng khâu */}
          <div className="space-y-3">
            {rows.map((row, idx) => {
              const def = KHAU_DEF_MAP.get(row.khau) || KHAU_BAO_CAO_DEFS[0];
              const isMedia = row.khau === "media";
              const isKhuyNut = row.khau === "khuy_nut";
              const hasBreakdown = isBreakdownStage(row.khau);
              const breakdownCt = normalizeBreakdownChiTiet(row.chiTiet);
              const breakdownTotal = sumBreakdownChiTiet(breakdownCt);
              const effectiveQty = hasBreakdown && breakdownTotal > 0 ? breakdownTotal : Number(row.sanLuong) || 0;

              const stageQuota = Number(quotas[row.khau]) || 0;
              const quotaPct =
                stageQuota > 0 && effectiveQty > 0
                  ? Math.round((effectiveQty / stageQuota) * 100)
                  : null;

              const linkedOrder = row.lenhCatId
                ? dsLenhCat.find((o) => o.id === row.lenhCatId)
                : undefined;
              const orderColors = linkedOrder?.dsMau || [];

              return (
                <div
                  key={row.id || `draft-${idx}`}
                  className={`rounded-2xl border shadow-2xs overflow-hidden ${
                    isMedia
                      ? "bg-violet-50/35 border-violet-200 dark:bg-violet-950/15 dark:border-violet-800/50"
                      : isKhuyNut
                        ? "bg-amber-50/30 border-amber-200 dark:bg-amber-950/10 dark:border-amber-800/40"
                        : "bg-white dark:bg-slate-900/60 border-slate-200 dark:border-slate-700"
                  }`}
                >
                  {/* Card Top Bar */}
                  <div
                    className={`px-3.5 py-2.5 border-b flex items-center justify-between gap-2 ${
                      isMedia
                        ? "bg-violet-100/60 border-violet-200/80 dark:bg-violet-900/30"
                        : isKhuyNut
                          ? "bg-amber-100/50 border-amber-200/80 dark:bg-amber-900/20"
                          : "bg-slate-50 dark:bg-slate-800/60 border-slate-200/80 dark:border-slate-700"
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-wrap">
                      <span
                        className={`px-2 py-0.5 rounded-md text-[11px] font-black text-white shrink-0 ${
                          isMedia
                            ? "bg-violet-600"
                            : isKhuyNut
                              ? "bg-amber-600"
                              : "bg-teal-600"
                        }`}
                      >
                        #{idx + 1} · {def.label}
                      </span>

                      <select
                        value={row.khau}
                        onChange={(e) => handleUpdateRow(idx, { khau: e.target.value as KhauBaoCao })}
                        className="text-xs font-bold bg-white/90 dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-lg px-2 py-1 cursor-pointer"
                        aria-label={`Chọn khâu dòng ${idx + 1}`}
                      >
                        {KHAU_BAO_CAO_DEFS.map((d) => (
                          <option key={d.key} value={d.key}>
                            {d.label} ({d.unit})
                          </option>
                        ))}
                      </select>

                      {stageQuota > 0 ? (
                        <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                          Định mức: <b>{stageQuota.toLocaleString("vi-VN")}</b> {def.unit}
                          {quotaPct !== null && (
                            <span
                              className={`ml-1.5 px-1.5 py-0.5 rounded font-black ${
                                quotaPct >= 100
                                  ? "bg-emerald-100 text-emerald-700"
                                  : quotaPct >= 85
                                    ? "bg-sky-100 text-sky-700"
                                    : "bg-amber-100 text-amber-800"
                              }`}
                            >
                              {quotaPct}%
                            </span>
                          )}
                        </span>
                      ) : null}
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleAddStageRow(row.khau)}
                        className="px-2 py-1 rounded-lg text-[11px] font-bold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-600 text-teal-700 hover:bg-teal-50 cursor-pointer"
                        title={`Thêm 1 dòng nữa cho khâu ${def.label}`}
                      >
                        + Thêm dòng
                      </button>
                      {rows.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveRow(idx)}
                          className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-100/70 cursor-pointer"
                          title="Xóa khâu này"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Card Body tailored by Stage */}
                  <div className="p-3.5 space-y-3">
                    {hasBreakdown ? (
                      /* KHÂU ỦI & GẤP XẾP: Nhập chi tiết 4 loại (Áo tròn, Áo trụ, Bộ tròn, Bộ trụ) */
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <label className="text-xs font-extrabold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                            <Layers className="w-3.5 h-3.5 text-teal-600" />
                            <span>Chi tiết số lượng theo loại SP ({def.label}) *</span>
                          </label>
                          <span className="px-2.5 py-0.5 rounded-full bg-teal-600 text-white text-xs font-black tabular-nums">
                            Tổng: {effectiveQty.toLocaleString("vi-VN")} SP
                          </span>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                          {GARMENT_BREAKDOWN_FIELDS.map((f) => (
                            <div
                              key={f.key}
                              className="rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700 p-2"
                            >
                              <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300 block mb-1">
                                {f.label}
                              </label>
                              <div className="relative">
                                <input
                                  type="number"
                                  min={0}
                                  inputMode="numeric"
                                  value={
                                    row.chiTiet?.[f.key] === undefined || row.chiTiet?.[f.key] === ""
                                      ? ""
                                      : row.chiTiet[f.key]
                                  }
                                  onChange={(e) => handleUpdateBreakdown(idx, f.key, e.target.value)}
                                  placeholder="0"
                                  aria-label={`${def.label} - ${f.label}`}
                                  className="input h-9 text-sm font-black w-full pr-8 bg-white dark:bg-slate-900"
                                />
                                <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] font-bold text-slate-400 pointer-events-none">
                                  SP
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : isKhuyNut ? (
                      /* KHÂU KHUY NÚT: Mã hàng đã làm + Màu sắc đã làm + Số lượng */
                      <div className="space-y-2.5">
                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                          <div className="sm:col-span-5">
                            <label className="text-[11px] font-bold text-slate-700 dark:text-slate-200 block mb-1">
                              Mã hàng đã làm *
                            </label>
                            <div className="space-y-1.5">
                              <select
                                value={row.lenhCatId || ""}
                                onChange={(e) => {
                                  const selectedId = e.target.value;
                                  const matched = activeOrders.find((o) => o.id === selectedId);
                                  handleUpdateRow(idx, {
                                    lenhCatId: selectedId,
                                    maSP: matched ? matched.maSP : row.maSP,
                                  });
                                }}
                                aria-label="Chọn lệnh cắt Khuy nút"
                                className="input h-9 text-xs font-semibold w-full"
                              >
                                <option value="">-- Chọn từ Lệnh cắt hoặc gõ bên dưới --</option>
                                {activeOrders.map((lc) => (
                                  <option key={lc.id} value={lc.id}>
                                    {lc.id} · {lc.maSP} ({lc.tenSP})
                                  </option>
                                ))}
                              </select>
                              <input
                                type="text"
                                value={row.maSP || ""}
                                onChange={(e) => handleUpdateRow(idx, { maSP: e.target.value })}
                                placeholder="Nhập mã hàng (VD: A-LONG-01, BPJ-341...)"
                                aria-label="Mã hàng đã làm Khuy nút"
                                className="input h-9 text-xs font-bold w-full"
                              />
                            </div>
                          </div>

                          <div className="sm:col-span-4">
                            <label className="text-[11px] font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1 mb-1">
                              <Palette className="w-3 h-3 text-amber-600" />
                              <span>Màu sắc đã làm *</span>
                            </label>
                            <input
                              type="text"
                              value={row.mauSac || ""}
                              onChange={(e) => handleUpdateRow(idx, { mauSac: e.target.value })}
                              placeholder="VD: ĐEN CM, KEM 029, TRẮNG..."
                              aria-label="Màu sắc đã làm Khuy nút"
                              className="input h-9 text-xs font-bold w-full"
                            />
                            {orderColors.length > 0 && (
                              <div className="flex flex-wrap gap-1 mt-1.5">
                                {orderColors.map((m, ci) => {
                                  const colorName = m.ten || `Màu ${ci + 1}`;
                                  const active = String(row.mauSac || "")
                                    .toLowerCase()
                                    .includes(colorName.toLowerCase());
                                  return (
                                    <button
                                      key={`${colorName}-${ci}`}
                                      type="button"
                                      onClick={() => handleToggleColorChip(idx, colorName)}
                                      className={`px-2 py-0.5 rounded-md text-[10px] font-bold border cursor-pointer transition ${
                                        active
                                          ? "bg-amber-600 text-white border-amber-600"
                                          : "bg-white text-slate-700 border-slate-200 hover:border-amber-400"
                                      }`}
                                    >
                                      {colorName}
                                    </button>
                                  );
                                })}
                              </div>
                            )}
                          </div>

                          <div className="sm:col-span-3">
                            <label className="text-[11px] font-bold text-slate-700 dark:text-slate-200 block mb-1">
                              Số lượng đã làm *
                            </label>
                            <div className="relative">
                              <input
                                type="number"
                                min={0}
                                inputMode="numeric"
                                value={row.sanLuong}
                                onChange={(e) => handleUpdateRow(idx, { sanLuong: e.target.value })}
                                placeholder="VD: 350"
                                aria-label="Số lượng Khuy nút"
                                className="input h-9 text-sm font-black w-full pr-10"
                              />
                              <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] font-bold text-slate-400 pointer-events-none">
                                SP
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>
                    ) : (
                      /* CẮT / MEDIA / KHÁC */
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                        <div className="sm:col-span-5">
                          <label className="text-[11px] font-bold text-slate-700 dark:text-slate-200 block mb-1">
                            {def.quantityLabel} <span className="text-rose-500">*</span>
                          </label>
                          <div className="relative">
                            <input
                              type="number"
                              min={0}
                              inputMode="numeric"
                              value={row.sanLuong}
                              onChange={(e) => handleUpdateRow(idx, { sanLuong: e.target.value })}
                              placeholder={isMedia ? "VD: 15 mã ảnh..." : "VD: 250 SP..."}
                              className="input h-9 text-sm font-black w-full pr-16"
                            />
                            <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] font-bold text-slate-400 pointer-events-none">
                              {def.unit}
                            </span>
                          </div>
                        </div>

                        <div className="sm:col-span-7">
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
                      </div>
                    )}

                    {/* Hàng thông số phụ chung (Lỗi + Giờ làm + Lệnh cắt nếu breakdown + Ghi chú) */}
                    <div className="grid grid-cols-2 sm:grid-cols-12 gap-2 pt-1 border-t border-slate-100 dark:border-slate-800">
                      <div className="sm:col-span-2">
                        <label className="text-[10px] font-bold text-slate-500 block mb-1">
                          {isMedia ? "Cần chỉnh lại" : "Lỗi (SP)"}
                        </label>
                        <input
                          type="number"
                          min={0}
                          inputMode="numeric"
                          value={row.sanLuongLoi ?? 0}
                          onChange={(e) => handleUpdateRow(idx, { sanLuongLoi: e.target.value })}
                          className="input h-8 text-xs w-full"
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <label className="text-[10px] font-bold text-slate-500 block mb-1">
                          Số giờ làm
                        </label>
                        <input
                          type="number"
                          step="0.5"
                          min={0.5}
                          max={24}
                          value={row.soGioLam}
                          onChange={(e) => handleUpdateRow(idx, { soGioLam: e.target.value })}
                          className="input h-8 text-xs font-bold w-full"
                        />
                      </div>

                      {hasBreakdown && (
                        <div className="col-span-2 sm:col-span-4">
                          <label className="text-[10px] font-bold text-slate-500 block mb-1">
                            Lệnh cắt / Mã hàng (tùy chọn)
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
                            className="input h-8 text-xs w-full"
                          >
                            <option value="">-- Chung trong ngày --</option>
                            {activeOrders.map((lc) => (
                              <option key={lc.id} value={lc.id}>
                                {lc.id} · {lc.maSP}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}

                      <div className={`col-span-2 ${hasBreakdown ? "sm:col-span-4" : "sm:col-span-8"}`}>
                        <label className="text-[10px] font-bold text-slate-500 block mb-1">
                          Ghi chú / Khó khăn
                        </label>
                        <input
                          type="text"
                          value={row.ghiChu || ""}
                          onChange={(e) => handleUpdateRow(idx, { ghiChu: e.target.value })}
                          placeholder={
                            isMedia
                              ? "VD: Retouch xong BST Polo..."
                              : "VD: Thiếu nút, chờ hàng..."
                          }
                          className="input h-8 text-xs w-full"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Sticky Bottom Footer (1 dòng gọn trên cả mobile & desktop, không bao giờ bị cắt) */}
        <div className="sticky bottom-0 z-20 border-t border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-[#1C2128]/95 backdrop-blur-md px-3.5 py-3 sm:px-5 pb-[calc(0.75rem+env(safe-area-inset-bottom))] flex items-center justify-between gap-2.5">
          <div className="hidden md:flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
            <Sparkles className="w-4 h-4 text-teal-600 shrink-0" />
            <span>
              Tổng khai báo: <b>{liveTotals.count} khâu</b>
              {liveTotals.sp > 0 ? ` · ${liveTotals.sp.toLocaleString("vi-VN")} SP` : ""}
              {liveTotals.maAnh > 0 ? ` · ${liveTotals.maAnh.toLocaleString("vi-VN")} mã ảnh` : ""}
            </span>
          </div>

          <div className="flex items-center gap-2 w-full md:w-auto justify-end">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="btn-secondary px-4 h-10 text-xs sm:text-sm font-bold shrink-0"
            >
              Đóng
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSubmit()}
              className="flex-1 md:flex-none px-4 sm:px-5 h-10 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-black text-xs sm:text-sm shadow-sm flex items-center justify-center gap-1.5 whitespace-nowrap disabled:opacity-50 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>
                {saving
                  ? "Đang lưu..."
                  : `Gửi báo cáo (${liveTotals.count} khâu)`}
              </span>
            </button>
          </div>
        </div>
      </div>
    </ResponsiveModal>
  );
}
