"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Clock3,
  Layers,
  MessageSquareHeart,
  Package,
  Palette,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
  Truck,
} from "lucide-react";
import { toast } from "sonner";
import { ResponsiveModal } from "@/components/ui/ResponsiveModal";
import { ImageUploader, type UploadedFile } from "@/components/ui/ImageUploader";
import {
  buildSharedTeamGroupKey,
  detectSuspiciousReportDraft,
  EMPTY_CHI_TIET_LOAI_SP,
  estimateAttendanceHours,
  extractActiveLenhCatOptions,
  isBreakdownStage,
  KHAU_BAO_CAO_DEFS,
  KHAU_DEF_MAP,
  KHAU_PHU_MAP,
  normalizeBreakdownChiTiet,
  normalizeEmpCode,
  sanitizeReportDrafts,
  suggestDefaultStageForEmployee,
  sumBreakdownChiTiet,
  type ActiveLenhCatOption,
  type BaoCaoCatMaItem,
  type BaoCaoChiTietLoaiSP,
  type BaoCaoCongViecRecord,
  type BaoCaoDraftItem,
  type BaoCaoImageItem,
  type DinhMucKhauMap,
  type KhauBaoCao,
  type NhomCongViecPhu,
} from "@/lib/bao-cao-cong-viec-utils";
import type { LenhCat } from "@/lib/data/lenh-cat-store";
import type { ChamCongRecord } from "@/lib/cham-cong";
import {
  CatMaListEditor,
  MaHangListEditor,
  SharedTeamSelector,
  TodaySubmittedReportsBox,
} from "./WorkReportModalEditors";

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
  dsLenhCat?: LenhCat[];
  onDeleteReport?: (id: string) => Promise<boolean>;
  onSubmittedSuccess?: (info: { employeeMaNV: string; ngay: string; savedCount: number }) => void;
  onSave: (params: {
    employee: { maNV: string; hoTen: string; boPhan: string };
    ngay: string;
    drafts: BaoCaoDraftItem[];
    chamCongId?: string;
    isAdmin?: boolean;
    replaceForDay?: boolean;
  }) => Promise<{ ok: boolean; synced: boolean; savedCount: number; error?: string }>;
}

function createEmptyRow(
  khau: KhauBaoCao,
  hours: number,
  nhomCongViec?: NhomCongViecPhu
): BaoCaoDraftItem {
  const preset = nhomCongViec ? KHAU_PHU_MAP.get(nhomCongViec) : undefined;
  return {
    khau,
    nhomCongViec,
    maSP: "",
    maHangList: khau === "cat" ? undefined : [""],
    tenCongViec: khau === "khac" ? preset?.defaultTaskTitle || "" : undefined,
    soBanTrai: khau === "cat" ? "" : undefined,
    soMaCat: khau === "cat" ? "" : undefined,
    catMaList: khau === "cat" ? [{ maHang: "", daTraiXong: false }] : undefined,
    soMauKhuyNut: khau === "khuy_nut" ? "" : undefined,
    tongSoAo: khau === "khuy_nut" ? "" : undefined,
    mauSac: "",
    chiTiet: isBreakdownStage(khau) ? { ...EMPTY_CHI_TIET_LOAI_SP } : undefined,
    lamChungNhom: false,
    dongDoiCungLam: [],
    hinhAnh: [],
    sanLuong: "",
    sanLuongLoi: 0,
    soGioLam: hours,
    ghiChu: "",
  };
}

function recordToDraft(rec: BaoCaoCongViecRecord): BaoCaoDraftItem {
  return {
    id: rec.id,
    khau: rec.khau,
    nhomCongViec: rec.nhomCongViec,
    lenhCatId: rec.lenhCatId,
    maSP: rec.maSP,
    maHangList:
      rec.maHangList && rec.maHangList.length > 0
        ? rec.maHangList
        : rec.maSP
          ? rec.maSP.split(",").map((s) => s.trim()).filter(Boolean)
          : [""],
    tenCongViec: rec.tenCongViec,
    soBanTrai: rec.catDetail ? rec.catDetail.soBanTrai : undefined,
    soMaCat: rec.catDetail ? rec.catDetail.soMa : undefined,
    catMaList:
      rec.khau === "cat"
        ? rec.catDetail?.maList && rec.catDetail.maList.length > 0
          ? rec.catDetail.maList
          : [{ maHang: rec.maSP || "", daTraiXong: true }]
        : undefined,
    soMauKhuyNut: rec.khuyNutDetail ? rec.khuyNutDetail.soMau : undefined,
    tongSoAo: rec.khuyNutDetail ? rec.khuyNutDetail.tongSoAo : rec.khau === "khuy_nut" ? rec.sanLuong : undefined,
    mauSac: rec.mauSac || "",
    chiTiet: rec.chiTiet
      ? {
          aoTron: rec.chiTiet.aoTron || "",
          aoTru: rec.chiTiet.aoTru || "",
          boTron: rec.chiTiet.boTron || "",
          boTru: rec.chiTiet.boTru || "",
        }
      : isBreakdownStage(rec.khau)
        ? { ...EMPTY_CHI_TIET_LOAI_SP }
        : undefined,
    lamChungNhom: rec.lamChungNhom,
    dongDoiCungLam: rec.dongDoiCungLam || [],
    nhomBanId: rec.nhomBanId,
    hinhAnh: rec.hinhAnh || [],
    sanLuong: rec.sanLuong,
    sanLuongLoi: rec.sanLuongLoi,
    soGioLam: rec.soGioLam,
    ghiChu: rec.ghiChu,
  };
}

interface StageTileDef {
  tileId: string;
  khau: KhauBaoCao;
  nhomCongViec?: NhomCongViecPhu;
  label: string;
  unit: string;
  tone: "teal" | "violet" | "indigo" | "sky" | "slate";
}

const STAGE_TILE_ITEMS: readonly StageTileDef[] = [
  { tileId: "cat", khau: "cat", label: "Cắt", unit: "SP", tone: "teal" },
  { tileId: "khuy_nut", khau: "khuy_nut", label: "Khuy nút", unit: "SP", tone: "teal" },
  { tileId: "ui", khau: "ui", label: "Ủi", unit: "SP", tone: "teal" },
  { tileId: "gap_xep", khau: "gap_xep", label: "Gấp xếp", unit: "SP", tone: "teal" },
  { tileId: "media", khau: "media", label: "Media", unit: "mã ảnh", tone: "violet" },
  {
    tileId: "kiem_hang",
    khau: "khac",
    nhomCongViec: "kiem_hang",
    label: "Kiểm hàng / GC",
    unit: "SP",
    tone: "indigo",
  },
  {
    tileId: "kho_van",
    khau: "khac",
    nhomCongViec: "kho_van",
    label: "Kho / Giao hàng",
    unit: "đơn",
    tone: "sky",
  },
  { tileId: "khac", khau: "khac", nhomCongViec: "khac", label: "Khác", unit: "SP", tone: "slate" },
];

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
  onDeleteReport,
  onSubmittedSuccess,
  onSave,
}: BaoCaoCongViecModalProps) {
  const [selectedEmpCode, setSelectedEmpCode] = useState(employee.maNV);
  const [ngay, setNgay] = useState(initialDate);
  const [rows, setRows] = useState<BaoCaoDraftItem[]>([]);
  const [saving, setSaving] = useState(false);

  const activeOrders = useMemo(() => extractActiveLenhCatOptions(dsLenhCat), [dsLenhCat]);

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

  const todayReports = useMemo(() => {
    const norm = normalizeEmpCode(activeEmployee.maNV);
    return existingReports.filter(
      (r) => r.ngay === ngay && normalizeEmpCode(r.maNV) === norm
    );
  }, [existingReports, activeEmployee.maNV, ngay]);

  useEffect(() => {
    if (!open) return;
    setSelectedEmpCode(employee.maNV);
    setNgay(initialDate);
  }, [open, employee.maNV, initialDate]);

  // Nếu nhân sự chưa báo cáo mục nào trong ngày -> gợi ý sẵn đúng khâu theo bộ phận/vị trí;
  // nếu đã có báo cáo trong ngày -> mở form thêm mới sạch kèm box "Đã gửi trong ngày" để sửa/xem.
  useEffect(() => {
    if (!open) return;
    if (todayReports.length === 0) {
      const suggestion = suggestDefaultStageForEmployee(activeEmployee);
      if (suggestion) {
        setRows([createEmptyRow(suggestion.khau, suggestedTotalHours, suggestion.nhomCongViec)]);
        return;
      }
    }
    setRows([]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, activeEmployee.maNV, ngay]);

  const getTileKeyForRow = (r: Pick<BaoCaoDraftItem, "khau" | "nhomCongViec">) =>
    r.khau === "khac" && r.nhomCongViec && r.nhomCongViec !== "khac" ? r.nhomCongViec : r.khau;

  const handleToggleStageTile = (tile: StageTileDef) => {
    setRows((prev) => {
      const alreadySelected = prev.some((r) => getTileKeyForRow(r) === tile.tileId);
      if (alreadySelected) {
        return prev.filter((r) => getTileKeyForRow(r) !== tile.tileId);
      }
      const nextCount = prev.length + 1;
      const evenHours = Math.max(0.5, Math.round((suggestedTotalHours / nextCount) * 10) / 10);
      return [...prev, createEmptyRow(tile.khau, evenHours, tile.nhomCongViec)];
    });
  };

  const handleAddStageRow = (khau: KhauBaoCao, nhomCongViec?: NhomCongViecPhu) => {
    setRows((prev) => {
      const nextCount = prev.length + 1;
      const evenHours = Math.max(0.5, Math.round((suggestedTotalHours / nextCount) * 10) / 10);
      return [...prev, createEmptyRow(khau, evenHours, nhomCongViec)];
    });
  };

  const handleEditSubmittedReport = (rec: BaoCaoCongViecRecord) => {
    setRows((prev) => {
      if (prev.some((r) => r.id === rec.id)) return prev;
      return [...prev, recordToDraft(rec)];
    });
    toast.info(`Đã nạp báo cáo khâu ${KHAU_DEF_MAP.get(rec.khau)?.label || rec.khau} để chỉnh sửa.`);
  };

  const handleDeleteSubmittedReport = async (rec: BaoCaoCongViecRecord) => {
    if (!onDeleteReport) return;
    const label = rec.tenCongViec || KHAU_DEF_MAP.get(rec.khau)?.label || rec.khau;
    if (!confirm(`Xóa báo cáo "${label}" (${rec.sanLuong}) ngày ${rec.ngay}?`)) return;
    const ok = await onDeleteReport(rec.id);
    if (ok) {
      setRows((prev) => prev.filter((r) => r.id !== rec.id));
      toast.success("Đã xóa báo cáo.");
    } else {
      toast.error("Không thể xóa báo cáo.");
    }
  };

  const handleUpdateRow = (index: number, patch: Partial<BaoCaoDraftItem>) => {
    setRows((prev) =>
      prev.map((r, i) => {
        if (i !== index) return r;
        const nextKhau = patch.khau ?? r.khau;
        const nextRow: BaoCaoDraftItem = { ...r, ...patch };
        if (patch.khau) {
          if (isBreakdownStage(nextKhau) && !nextRow.chiTiet) {
            nextRow.chiTiet = { ...EMPTY_CHI_TIET_LOAI_SP };
          }
          if (nextKhau === "cat" && !nextRow.catMaList) {
            nextRow.catMaList = [{ maHang: "", daTraiXong: false }];
            nextRow.soBanTrai = nextRow.soBanTrai ?? "";
            nextRow.soMaCat = nextRow.soMaCat ?? "";
          }
          if (nextKhau !== "cat" && !nextRow.maHangList) {
            nextRow.maHangList = [""];
          }
          if (nextKhau === "khuy_nut") {
            nextRow.soMauKhuyNut = nextRow.soMauKhuyNut ?? "";
            nextRow.tongSoAo = nextRow.tongSoAo ?? nextRow.sanLuong;
          }
          if (nextKhau === "khac" && nextRow.tenCongViec === undefined) {
            nextRow.tenCongViec = "";
          }
        }
        return nextRow;
      })
    );
  };

  const handleUpdateMaHangList = (rowIdx: number, nextList: string[]) => {
    handleUpdateRow(rowIdx, {
      maHangList: nextList.length > 0 ? nextList : [""],
      maSP: nextList.map((s) => s.trim()).filter(Boolean).join(", "),
    });
  };

  const handleUpdateCatMaList = (rowIdx: number, nextList: BaoCaoCatMaItem[]) => {
    const safeList = nextList.length > 0 ? nextList : [{ maHang: "", daTraiXong: false }];
    const filled = safeList.filter((m) => m.maHang.trim().length > 0);
    handleUpdateRow(rowIdx, {
      catMaList: safeList,
      maSP: filled.map((m) => m.maHang.trim()).join(", "),
      soMaCat: filled.length > 0 ? filled.length : "",
    });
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

  const handleRemoveRow = (index: number) => {
    setRows((prev) => prev.filter((_, i) => i !== index));
  };

  const liveTotals = useMemo(() => {
    let sp = 0;
    let maAnh = 0;
    for (const r of rows) {
      const val = isBreakdownStage(r.khau)
        ? sumBreakdownChiTiet(normalizeBreakdownChiTiet(r.chiTiet)) || (Number(r.sanLuong) || 0)
        : r.khau === "khuy_nut"
          ? Number(r.tongSoAo) || Number(r.sanLuong) || 0
          : Number(r.sanLuong) || 0;
      if (r.khau === "media") maAnh += val;
      else sp += val;
    }
    return { sp, maAnh, count: rows.length };
  }, [rows]);

  const activeTileSet = useMemo(
    () => new Set<string>(rows.map((r) => getTileKeyForRow(r))),
    [rows]
  );

  const editingIdsSet = useMemo(
    () => new Set(rows.map((r) => r.id).filter((id): id is string => Boolean(id))),
    [rows]
  );

  const handlePickActiveOrder = (rowIdx: number, order: ActiveLenhCatOption) => {
    setRows((prev) =>
      prev.map((r, i) => {
        if (i !== rowIdx) return r;
        if (r.khau === "cat") {
          const existing = (r.catMaList || []).filter((m) => m.maHang.trim().length > 0);
          const already = existing.some((m) => m.maHang.trim().toUpperCase() === order.maSP.toUpperCase());
          const nextCatList = already ? existing : [...existing, { maHang: order.maSP, daTraiXong: true }];
          const filled = nextCatList.filter((m) => m.maHang.trim().length > 0);
          return {
            ...r,
            lenhCatId: order.id,
            catMaList: nextCatList,
            maSP: filled.map((m) => m.maHang.trim()).join(", "),
            soMaCat: filled.length,
          };
        }
        const existing = (r.maHangList || []).map((s) => s.trim()).filter(Boolean);
        const already = existing.some((s) => s.toUpperCase() === order.maSP.toUpperCase());
        const nextList = already ? existing : [...existing, order.maSP];
        return {
          ...r,
          lenhCatId: order.id,
          maHangList: nextList,
          maSP: nextList.join(", "),
        };
      })
    );
  };

  const handleSubmit = async () => {
    const { errors } = sanitizeReportDrafts(rows);
    if (errors.length > 0) {
      toast.error(errors[0]);
      return;
    }

    const suspiciousWarnings = rows
      .map((r) => detectSuspiciousReportDraft(r))
      .filter((w): w is string => Boolean(w));
    if (
      suspiciousWarnings.length > 0 &&
      !confirm(`${suspiciousWarnings[0]}\n\nBạn có chắc chắn muốn gửi số lượng này không?`)
    ) {
      return;
    }

    const normalizedDrafts = rows.map((r) => {
      if (!r.lamChungNhom) return r;
      const maList =
        r.khau === "cat" && r.catMaList
          ? r.catMaList.map((m) => m.maHang.trim()).filter(Boolean)
          : (r.maHangList || []).map((s) => s.trim()).filter(Boolean);
      return {
        ...r,
        nhomBanId: buildSharedTeamGroupKey({
          ngay,
          khau: r.khau,
          selfMaNV: activeEmployee.maNV,
          peers: r.dongDoiCungLam,
          maHangList: maList,
          lenhCatId: r.lenhCatId,
        }),
      };
    });

    setSaving(true);
    try {
      const res = await onSave({
        employee: {
          maNV: activeEmployee.maNV,
          hoTen: activeEmployee.hoTen,
          boPhan: activeEmployee.boPhan,
        },
        ngay,
        drafts: normalizedDrafts,
        chamCongId: activeChamCong?.id,
        isAdmin,
        replaceForDay: false,
      });

      if (!res.ok) {
        toast.error(res.error || "Không thể lưu báo cáo công việc.");
        return;
      }

      if (res.synced) {
        toast.success(
          `Đã chốt báo cáo ngày ${ngay} cho ${activeEmployee.hoTen} (${res.savedCount} khâu)!`
        );
      } else {
        toast.warning(
          `Đã lưu tạm ${res.savedCount} khâu trên máy (${res.error || "sẽ tự đồng bộ Supabase"}).`
        );
      }
      onSubmittedSuccess?.({
        employeeMaNV: activeEmployee.maNV,
        ngay,
        savedCount: res.savedCount,
      });
      setRows([]);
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
      <div className="flex flex-col min-h-full bg-white dark:bg-[#1C2128]">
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

          <TodaySubmittedReportsBox
            ngay={ngay}
            reports={todayReports}
            isAdmin={isAdmin}
            editingIds={editingIdsSet}
            onEdit={handleEditSubmittedReport}
            onDelete={onDeleteReport ? (rec) => void handleDeleteSubmittedReport(rec) : undefined}
          />

          {/* 2. Lưới khâu chọn nhanh (chạm để chọn, chạm lại lần nữa để hủy chọn) */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] font-bold uppercase tracking-wider text-slate-500">
              <span>Chọn khâu đã làm hôm nay</span>
              <span className="text-teal-700 dark:text-teal-300 font-extrabold normal-case">
                {rows.length > 0
                  ? `Đang chọn ${rows.length} khâu (chạm lại để hủy)`
                  : "Chưa chọn khâu nào"}
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {STAGE_TILE_ITEMS.map((tile) => {
                const isSelected = activeTileSet.has(tile.tileId);
                const selectedClass =
                  tile.tone === "violet"
                    ? "bg-violet-600 text-white border-violet-600 shadow-xs ring-2 ring-violet-300 dark:ring-violet-700"
                    : tile.tone === "indigo"
                      ? "bg-indigo-600 text-white border-indigo-600 shadow-xs ring-2 ring-indigo-300 dark:ring-indigo-700"
                      : tile.tone === "sky"
                        ? "bg-sky-600 text-white border-sky-600 shadow-xs ring-2 ring-sky-300 dark:ring-sky-700"
                        : tile.tone === "slate"
                          ? "bg-slate-700 text-white border-slate-700 shadow-xs ring-2 ring-slate-300 dark:ring-slate-600"
                          : "bg-teal-600 text-white border-teal-600 shadow-xs ring-2 ring-teal-300 dark:ring-teal-700";
                const idleClass =
                  tile.tone === "violet"
                    ? "bg-violet-50/70 text-violet-800 border-violet-200 hover:bg-violet-100"
                    : tile.tone === "indigo"
                      ? "bg-indigo-50/70 text-indigo-800 border-indigo-200 hover:bg-indigo-100"
                      : tile.tone === "sky"
                        ? "bg-sky-50/70 text-sky-800 border-sky-200 hover:bg-sky-100"
                        : "bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-teal-400 hover:bg-teal-50/50";
                return (
                  <button
                    key={tile.tileId}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => handleToggleStageTile(tile)}
                    className={`px-2.5 py-2 rounded-xl border text-left transition cursor-pointer flex flex-col gap-0.5 active:scale-95 ${
                      isSelected ? selectedClass : idleClass
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-black truncate">{tile.label}</span>
                      {isSelected ? (
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-white" />
                      ) : tile.tileId === "media" ? (
                        <Camera className="w-3.5 h-3.5 shrink-0 opacity-85" />
                      ) : tile.tileId === "gap_xep" ? (
                        <Package className="w-3.5 h-3.5 shrink-0 opacity-85" />
                      ) : tile.tileId === "kiem_hang" ? (
                        <ShieldCheck className="w-3.5 h-3.5 shrink-0 opacity-85" />
                      ) : tile.tileId === "kho_van" ? (
                        <Truck className="w-3.5 h-3.5 shrink-0 opacity-85" />
                      ) : (
                        <Plus className="w-3.5 h-3.5 shrink-0 opacity-85" />
                      )}
                    </div>
                    <span
                      className={`text-[10px] font-medium ${
                        isSelected ? "text-white/90" : "text-slate-400"
                      }`}
                    >
                      {isSelected ? "Đã chọn · Bấm hủy" : `Đơn vị: ${tile.unit}`}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. Danh sách Card từng khâu (ẩn hoàn toàn khi chưa chọn hoặc đã hủy chọn) */}
          {rows.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-700 px-3.5 py-4 text-center text-xs font-medium text-slate-400">
              Chạm chọn khâu bạn đã làm ở phía trên để nhập sản lượng (chạm lại để hủy chọn).
            </div>
          ) : (
          <div className="space-y-3">
            {rows.map((row, idx) => {
              const def = KHAU_DEF_MAP.get(row.khau) || KHAU_BAO_CAO_DEFS[0];
              const subPreset =
                row.khau === "khac" && row.nhomCongViec ? KHAU_PHU_MAP.get(row.nhomCongViec) : undefined;
              const displayLabel = subPreset?.label || def.label;
              const displayUnit = subPreset?.unit || def.unit;
              const isMedia = row.khau === "media";
              const isKhuyNut = row.khau === "khuy_nut";
              const isCat = row.khau === "cat";
              const isKhac = row.khau === "khac";
              const isGarmentTeamStage = def.isGarmentFlow;
              const hasBreakdown = isBreakdownStage(row.khau);
              const breakdownCt = normalizeBreakdownChiTiet(row.chiTiet);
              const breakdownTotal = sumBreakdownChiTiet(breakdownCt);
              const effectiveQty = hasBreakdown && breakdownTotal > 0
                ? breakdownTotal
                : isKhuyNut
                  ? Number(row.tongSoAo) || Number(row.sanLuong) || 0
                  : Number(row.sanLuong) || 0;
              const suspiciousWarning = detectSuspiciousReportDraft(row);

              const stageQuota = Number(quotas[row.khau]) || 0;
              const quotaPct =
                stageQuota > 0 && effectiveQty > 0
                  ? Math.round((effectiveQty / stageQuota) * 100)
                  : null;

              const maHangEntries = row.maHangList && row.maHangList.length > 0 ? row.maHangList : [""];
              const catMaEntries =
                row.catMaList && row.catMaList.length > 0
                  ? row.catMaList
                  : [{ maHang: "", daTraiXong: false }];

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
                        #{idx + 1} · {displayLabel}{row.id ? " (Đang sửa)" : ""}
                      </span>

                      <select
                        value={row.khau}
                        onChange={(e) =>
                          handleUpdateRow(idx, {
                            khau: e.target.value as KhauBaoCao,
                            nhomCongViec: undefined,
                          })
                        }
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
                          Định mức: <b>{stageQuota.toLocaleString("vi-VN")}</b> {displayUnit}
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
                        onClick={() => handleAddStageRow(row.khau, row.nhomCongViec)}
                        className="px-2 py-1 rounded-lg text-[11px] font-bold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-600 text-teal-700 hover:bg-teal-50 cursor-pointer"
                        title={`Thêm 1 dòng nữa cho khâu ${displayLabel}`}
                      >
                        + Thêm dòng
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveRow(idx)}
                        className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-100/70 cursor-pointer"
                        title="Hủy chọn / Xóa khâu này"
                        aria-label={`Hủy khâu ${displayLabel}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Card Body tailored by Stage */}
                  <div className="p-3.5 space-y-3">
                    {hasBreakdown ? (
                      /* KHÂU ỦI & GẤP XẾP: Nhập chi tiết 4 loại (Áo tròn, Áo trụ, Bộ tròn, Bộ trụ) + Tự nhập nhiều Mã hàng */
                      <div className="space-y-3">
                        <div className="space-y-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <label className="text-xs font-extrabold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 min-w-0">
                              <Layers className="w-3.5 h-3.5 text-teal-600 shrink-0" />
                              <span>Chi tiết theo loại ({def.label}) *</span>
                            </label>
                            <span className="px-2.5 py-0.5 rounded-full bg-teal-600 text-white text-xs font-black tabular-nums whitespace-nowrap shrink-0">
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

                        <MaHangListEditor
                          label="Mã hàng đã làm (tùy chọn — chạm chọn nhanh từ lệnh cắt hoặc tự nhập)"
                          entries={maHangEntries}
                          activeOrders={activeOrders}
                          selectedOrderId={row.lenhCatId}
                          onSelectOrder={(o) => handlePickActiveOrder(idx, o)}
                          onChange={(nextList) => handleUpdateMaHangList(idx, nextList)}
                        />
                      </div>
                    ) : isKhuyNut ? (
                      /* KHÂU KHUY NÚT: Số mẫu Khuy + Nút + Tổng số áo + Màu sắc + Tự nhập nhiều Mã hàng */
                      <div className="space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                          <div className="sm:col-span-4">
                            <label className="text-[11px] font-bold text-slate-700 dark:text-slate-200 block mb-1">
                              Số mẫu (Khuy + Nút) <span className="text-rose-500">*</span>
                            </label>
                            <div className="relative">
                              <input
                                type="number"
                                min={1}
                                inputMode="numeric"
                                value={row.soMauKhuyNut ?? ""}
                                onChange={(e) => handleUpdateRow(idx, { soMauKhuyNut: e.target.value })}
                                placeholder="VD: 3"
                                aria-label="Số mẫu Khuy và Nút"
                                className="input h-9 text-sm font-black w-full pr-12"
                              />
                              <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] font-bold text-slate-400 pointer-events-none">
                                mẫu
                              </span>
                            </div>
                          </div>

                          <div className="sm:col-span-4">
                            <label className="text-[11px] font-bold text-slate-700 dark:text-slate-200 block mb-1">
                              Tổng số áo đã làm <span className="text-rose-500">*</span>
                            </label>
                            <div className="relative">
                              <input
                                type="number"
                                min={1}
                                inputMode="numeric"
                                value={row.tongSoAo ?? ""}
                                onChange={(e) =>
                                  handleUpdateRow(idx, {
                                    tongSoAo: e.target.value,
                                    sanLuong: e.target.value,
                                  })
                                }
                                placeholder="VD: 350"
                                aria-label="Tổng số áo Khuy nút"
                                className="input h-9 text-sm font-black w-full pr-10"
                              />
                              <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] font-bold text-slate-400 pointer-events-none">
                                áo
                              </span>
                            </div>
                          </div>

                          <div className="sm:col-span-4">
                            <label className="text-[11px] font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1 mb-1">
                              <Palette className="w-3 h-3 text-amber-600" />
                              <span>Màu sắc đã làm <span className="text-rose-500">*</span></span>
                            </label>
                            <input
                              type="text"
                              value={row.mauSac || ""}
                              onChange={(e) => handleUpdateRow(idx, { mauSac: e.target.value })}
                              placeholder="VD: ĐEN CM, KEM 029..."
                              aria-label="Màu sắc đã làm Khuy nút"
                              className="input h-9 text-xs font-bold w-full"
                            />
                          </div>
                        </div>

                        <MaHangListEditor
                          label="Mã hàng đã làm (chọn từ lệnh cắt hoặc tự nhập)"
                          required
                          entries={maHangEntries}
                          activeOrders={activeOrders}
                          selectedOrderId={row.lenhCatId}
                          onSelectOrder={(o) => handlePickActiveOrder(idx, o)}
                          onChange={(nextList) => handleUpdateMaHangList(idx, nextList)}
                        />
                      </div>
                    ) : isCat ? (
                      /* KHÂU CẮT: Sản lượng cắt + Số bàn trải + Số mã + Danh sách mã hàng & Trạng thái Đã trải xong / Chưa xong */
                      <div className="space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                          <div className="sm:col-span-4">
                            <label className="text-[11px] font-bold text-slate-700 dark:text-slate-200 block mb-1">
                              Sản lượng đã cắt (SP) <span className="text-rose-500">*</span>
                            </label>
                            <div className="relative">
                              <input
                                type="number"
                                min={1}
                                inputMode="numeric"
                                value={row.sanLuong}
                                onChange={(e) => handleUpdateRow(idx, { sanLuong: e.target.value })}
                                placeholder="VD: 450"
                                className="input h-9 text-sm font-black w-full pr-10"
                              />
                              <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] font-bold text-slate-400 pointer-events-none">
                                SP
                              </span>
                            </div>
                          </div>

                          <div className="sm:col-span-4">
                            <label className="text-[11px] font-bold text-slate-700 dark:text-slate-200 block mb-1">
                              Trải được bao nhiêu bàn <span className="text-rose-500">*</span>
                            </label>
                            <div className="relative">
                              <input
                                type="number"
                                min={0}
                                inputMode="numeric"
                                value={row.soBanTrai ?? ""}
                                onChange={(e) => handleUpdateRow(idx, { soBanTrai: e.target.value })}
                                placeholder="VD: 3"
                                aria-label="Số bàn đã trải"
                                className="input h-9 text-sm font-black w-full pr-11"
                              />
                              <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] font-bold text-slate-400 pointer-events-none">
                                bàn
                              </span>
                            </div>
                          </div>

                          <div className="sm:col-span-4">
                            <label className="text-[11px] font-bold text-slate-700 dark:text-slate-200 block mb-1">
                              Bao nhiêu mã hàng
                            </label>
                            <div className="relative">
                              <input
                                type="number"
                                min={0}
                                inputMode="numeric"
                                value={row.soMaCat ?? ""}
                                onChange={(e) => handleUpdateRow(idx, { soMaCat: e.target.value })}
                                placeholder="Tự đếm theo mã"
                                aria-label="Số mã hàng cắt"
                                className="input h-9 text-sm font-black w-full pr-10"
                              />
                              <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] font-bold text-slate-400 pointer-events-none">
                                mã
                              </span>
                            </div>
                          </div>
                        </div>

                        <CatMaListEditor
                          entries={catMaEntries}
                          activeOrders={activeOrders}
                          selectedOrderId={row.lenhCatId}
                          onSelectOrder={(o) => handlePickActiveOrder(idx, o)}
                          onChange={(nextList) => handleUpdateCatMaList(idx, nextList)}
                        />
                      </div>
                    ) : isKhac ? (
                      /* KHÂU KHÁC / KIỂM HÀNG / KHO VẬN */
                      <div className="space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                          <div className="sm:col-span-7">
                            <label className="text-[11px] font-bold text-slate-700 dark:text-slate-200 block mb-1">
                              {subPreset
                                ? `Chi tiết công việc ${subPreset.label}`
                                : "Tên công việc Khác (hỗ trợ khâu khác)"}{" "}
                              <span className="text-rose-500">*</span>
                            </label>
                            <input
                              type="text"
                              value={row.tenCongViec || ""}
                              onChange={(e) => handleUpdateRow(idx, { tenCongViec: e.target.value })}
                              placeholder={
                                subPreset
                                  ? `VD: ${subPreset.defaultTaskTitle}...`
                                  : "VD: Hỗ trợ tổ may, kiểm hàng QC, dọn kho vải..."
                              }
                              aria-label="Tên công việc Khác"
                              className="input h-9 text-xs sm:text-sm font-bold w-full"
                            />
                          </div>

                          <div className="sm:col-span-5">
                            <label className="text-[11px] font-bold text-slate-700 dark:text-slate-200 block mb-1">
                              {subPreset ? subPreset.quantityLabel : "Số lượng hoàn thành (nếu có)"}
                            </label>
                            <div className="relative">
                              <input
                                type="number"
                                min={0}
                                inputMode="numeric"
                                value={row.sanLuong}
                                onChange={(e) => handleUpdateRow(idx, { sanLuong: e.target.value })}
                                placeholder={subPreset ? `0 (${displayUnit})` : "0 nếu không đếm SP"}
                                className="input h-9 text-sm font-black w-full pr-12"
                              />
                              <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] font-bold text-slate-400 pointer-events-none">
                                {displayUnit}
                              </span>
                            </div>
                          </div>
                        </div>

                        <MaHangListEditor
                          label="Mã hàng đã kiểm / xử lý (chọn lệnh cắt hoặc tự nhập)"
                          entries={maHangEntries}
                          activeOrders={activeOrders}
                          selectedOrderId={row.lenhCatId}
                          onSelectOrder={(o) => handlePickActiveOrder(idx, o)}
                          onChange={(nextList) => handleUpdateMaHangList(idx, nextList)}
                        />
                      </div>
                    ) : (
                      /* MEDIA */
                      <div className="space-y-3">
                        <div>
                          <label className="text-[11px] font-bold text-slate-700 dark:text-slate-200 block mb-1">
                            {def.quantityLabel} <span className="text-rose-500">*</span>
                          </label>
                          <div className="relative sm:max-w-xs">
                            <input
                              type="number"
                              min={1}
                              inputMode="numeric"
                              value={row.sanLuong}
                              onChange={(e) => handleUpdateRow(idx, { sanLuong: e.target.value })}
                              placeholder="VD: 15 mã ảnh..."
                              className="input h-9 text-sm font-black w-full pr-16"
                            />
                            <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] font-bold text-slate-400 pointer-events-none">
                              {def.unit}
                            </span>
                          </div>
                        </div>

                        <MaHangListEditor
                          label="Mã hàng / BST đã chụp (chọn lệnh cắt hoặc tự nhập)"
                          entries={maHangEntries}
                          activeOrders={activeOrders}
                          selectedOrderId={row.lenhCatId}
                          onSelectOrder={(o) => handlePickActiveOrder(idx, o)}
                          onChange={(nextList) => handleUpdateMaHangList(idx, nextList)}
                        />
                      </div>
                    )}

                    {suspiciousWarning && (
                      <div className="rounded-xl border border-amber-300 bg-amber-50 dark:bg-amber-950/30 px-3 py-2 text-[11px] font-bold text-amber-800 dark:text-amber-200 flex items-center gap-2">
                        <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                        <span>{suspiciousWarning}</span>
                      </div>
                    )}

                    {isGarmentTeamStage && allEmployees && allEmployees.length > 1 && (
                      <SharedTeamSelector
                        enabled={Boolean(row.lamChungNhom)}
                        peers={row.dongDoiCungLam || []}
                        selfMaNV={activeEmployee.maNV}
                        employees={allEmployees}
                        onToggle={(nextEnabled) =>
                          handleUpdateRow(idx, {
                            lamChungNhom: nextEnabled,
                            dongDoiCungLam: nextEnabled ? row.dongDoiCungLam || [] : [],
                          })
                        }
                        onChangePeers={(nextPeers) =>
                          handleUpdateRow(idx, { dongDoiCungLam: nextPeers })
                        }
                      />
                    )}

                    {/* Đính kèm ảnh minh chứng (tối đa 3 ảnh) */}
                    <ImageUploader
                      files={(row.hinhAnh || []) as UploadedFile[]}
                      onChange={(files) =>
                        handleUpdateRow(idx, { hinhAnh: files.slice(0, 3) as BaoCaoImageItem[] })
                      }
                      category={`Báo cáo ${displayLabel}`}
                      maxSize={2 * 1024 * 1024}
                      accept="image/*"
                      label="Ảnh minh chứng (tối đa 3 ảnh, không bắt buộc)"
                      hint="Chụp bàn cắt, sản phẩm, lỗi vải hoặc ảnh thành phẩm"
                      multiple
                    />

                    {/* Hàng thông số phụ chung (Lỗi + Giờ làm) */}
                    <div className="grid grid-cols-2 gap-2 pt-1 border-t border-slate-100 dark:border-slate-800">
                      <div>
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

                      <div>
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
                    </div>

                    {/* Khu vực Ghi chú khó khăn & Chia sẻ đến công ty để cùng tìm hướng xử lý */}
                    <div className="rounded-xl border border-amber-200/80 bg-amber-50/45 dark:border-amber-800/50 dark:bg-amber-950/15 p-2.5 space-y-1.5">
                      <div className="flex items-start gap-1.5">
                        <MessageSquareHeart className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                        <div>
                          <label className="text-[11px] font-extrabold text-amber-900 dark:text-amber-300 block leading-tight">
                            Khó khăn &amp; Chia sẻ gửi công ty
                          </label>
                          <p className="text-[10px] text-amber-800/80 dark:text-amber-200/80 mt-0.5 leading-snug">
                            Nếu gặp khó khăn về máy móc, thiếu phụ liệu, chờ hàng hay cần hỗ trợ nhân lực, hãy chia sẻ lại — công ty sẽ lắng nghe và tìm hướng xử lý giúp bạn.
                          </p>
                        </div>
                      </div>
                      <textarea
                        rows={3}
                        value={row.ghiChu || ""}
                        onChange={(e) => handleUpdateRow(idx, { ghiChu: e.target.value })}
                        placeholder={
                          isMedia
                            ? "VD: Chụp xong BST Polo; mẫu bị nhăn cần ủi kỹ trước khi chụp..."
                            : "VD: Thiếu nút màu đen, chờ chuyền may chuyển hàng sang chậm, máy vắt sổ bị kẹt chỉ..."
                        }
                        className="input min-h-[74px] py-2 text-xs w-full bg-white dark:bg-slate-900 resize-none leading-relaxed"
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          )}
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
                  : liveTotals.count === 0
                    ? "Chọn khâu để gửi báo cáo"
                    : `Gửi báo cáo (${liveTotals.count} khâu)`}
              </span>
            </button>
          </div>
        </div>
      </div>
    </ResponsiveModal>
  );
}
