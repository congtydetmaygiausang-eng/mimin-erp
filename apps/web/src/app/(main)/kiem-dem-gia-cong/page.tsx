"use client";

import { useCallback, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowUpDown,
  Calendar,
  CheckCircle2,
  Clock,
  Cloud,
  CloudOff,
  Download,
  Edit3,
  Factory,
  Filter,
  History,
  Layers,
  Maximize2,
  Package,
  PackageCheck,
  Palette,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  X,
} from "lucide-react";
import * as XLSX from "xlsx";
import { toast } from "sonner";
import { useSession } from "@/components/session-provider";
import {
  StageQrScanButton,
  type StageQrDetectedPayload,
} from "@/components/StageQrScanModal";
import {
  LOAI_SP_LABELS,
  TRANG_THAI_CD_LABELS,
  useLenhCat,
  type CongDoanItem,
  type LenhCat,
  type TrangThaiCongDoan,
} from "@/lib/data/lenh-cat-store";
import { canCreate, canDelete, canEdit } from "@/lib/permissions";
import {
  KIEM_DEM_STAGE_KEYS,
  KIEM_DEM_STAGE_LABELS,
  buildOrderKiemDemSummary,
  extractKyDoiSoat,
  isRecordPendingRecount,
  resolveKiemDemQrAutofill,
  type KiemDemOrderSummary,
  type KiemDemOverallStatus,
  type KiemDemQrPrefill,
  type KiemDemRecord,
  type KiemDemStageKey,
  type KiemDemStageSummary,
} from "@/lib/kiem-dem-gia-cong";
import { sanSangChoCongDoan } from "@/lib/data/cong-doan-helper";
import {
  buildDefaultStageReceiveItems,
  buildQrStagePatchAndRecord,
} from "@/lib/qr-gia-cong";
import { useKiemDemGiaCong } from "@/lib/use-kiem-dem-gia-cong";
import { generatePhieuKiemDemA4HTML } from "@/lib/phieu-kiem-dem-print";
import { BrandLogoBadge, DateDisplay } from "@/components/ui";
import {
  isChuyenNhietOrder,
  resolveLenhCatImage,
  resolveSpCode,
} from "@/components/ui/LenhCatTableView";
import ImageLightbox from "@/components/ui/ImageLightbox";
import { getLocalTodayIsoDate, resolveLoaiSPInfo } from "@/lib/lenh-cat-list-helpers";
import { getMayComponent, isInTheuStage, isMayStage } from "@/lib/production-stage-order";
import { NhanHangGiaCongModal } from "./components/NhanHangGiaCongModal";
import { LichSuBangChungModal } from "./components/LichSuBangChungModal";
import { ZaloQueueReviewTab } from "./components/ZaloQueueReviewTab";

type StageFilterValue = "all" | KiemDemStageKey;
type StatusFilterValue =
  | "all"
  | "chua_giao"
  | "dang_giao_thieu"
  | "du_toan_bo"
  | "hoan_tat_co_loi"
  | "co_loi_sp";
type SortOption =
  | "id_desc"
  | "id_asc"
  | "deadline_asc"
  | "missing_desc"
  | "qty_desc";

function formatShortDateTime(iso: string): string {
  if (!iso) return "—";
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/);
  if (!m) return iso;
  if (m[4] && m[5]) return `${m[3]}/${m[2]} ${m[4]}:${m[5]}`;
  return `${m[3]}/${m[2]}/${m[1]}`;
}

function formatKyLabel(ky: string): string {
  const m = ky.match(/^(\d{4})-(\d{2})$/);
  if (!m) return ky;
  return `Tháng ${m[2]}/${m[1]}`;
}

function resolveStageWorkflowSnapshot(
  lc: LenhCat,
  stageKey: KiemDemStageKey
): { status?: TrangThaiCongDoan; reportedQty: number } {
  const pcs = Array.isArray(lc.phanCong) ? lc.phanCong : [];
  let matched: CongDoanItem[] = [];
  if (stageKey === "in_theu") {
    matched = pcs.filter(isInTheuStage);
  } else if (stageKey === "may_ao") {
    matched = pcs.filter((p) => isMayStage(p) && getMayComponent(p) !== "quan");
  } else {
    matched = pcs.filter((p) => isMayStage(p) && getMayComponent(p) === "quan");
  }
  if (matched.length === 0) return { reportedQty: 0 };
  const primary = matched[0];
  const reportedQty = matched.reduce(
    (sum, p) => sum + Math.max(0, Number(p.soLuongHoanThanh) || 0),
    0
  );
  return {
    status: primary.trangThaiCD,
    reportedQty,
  };
}

function StageCell({
  stage,
  workflowStatus,
  workflowReportedQty,
  highlighted,
  canAdd,
  canEditStage,
  onReceive,
  onEditLatest,
  onHistory,
}: {
  stage: KiemDemStageSummary;
  workflowStatus?: TrangThaiCongDoan;
  workflowReportedQty?: number;
  highlighted?: boolean;
  canAdd: boolean;
  canEditStage: boolean;
  onReceive: () => void;
  onEditLatest: () => void;
  onHistory: () => void;
}) {
  if (!stage.apDung) {
    return (
      <div className="rounded-xl border border-dashed border-slate-200 dark:border-white/10 bg-slate-50/60 dark:bg-white/[0.02] px-2.5 py-2.5 text-[11px] text-slate-400 dark:text-slate-500 min-w-[165px]">
        {stage.lyDoKhongApDung || "Không áp dụng"}
      </div>
    );
  }

  const badge =
    stage.status === "du" ? (
      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold shrink-0">
        <CheckCircle2 className="w-3 h-3" /> Đủ
      </span>
    ) : stage.status === "chot_du_co_loi" ? (
      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-700 dark:text-sky-300 text-[10px] font-bold shrink-0">
        <ShieldAlert className="w-3 h-3" /> Chốt (lỗi)
      </span>
    ) : stage.status === "thieu_can_bu" ? (
      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-700 dark:text-rose-300 text-[10px] font-bold shrink-0">
        <AlertTriangle className="w-3 h-3" /> Thiếu {stage.conThieu}
      </span>
    ) : (
      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[10px] font-bold shrink-0">
        <Clock className="w-3 h-3" /> Chờ giao
      </span>
    );

  const showErpHint =
    stage.tongDat === 0 &&
    (workflowStatus === "cho_qc" ||
      workflowStatus === "hoan_thanh" ||
      workflowStatus === "dang_lam" ||
      (workflowReportedQty || 0) > 0);

  const isUnassignedWorkshop =
    !stage.tenXuong || stage.tenXuong.toLowerCase().includes("chưa gán");

  return (
    <div
      className={`rounded-xl border p-2.5 space-y-2 min-w-[195px] transition-all ${
        highlighted
          ? "border-teal-400 bg-teal-50/40 dark:bg-teal-950/20 ring-1 ring-teal-300/60"
          : "border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.02]"
      }`}
    >
      {/* Dòng 1: Tên đầy đủ Xưởng / Người gia công phụ trách (không cắt chữ) */}
      <div className="flex items-start gap-1.5 min-h-[30px]">
        <Factory
          className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
            isUnassignedWorkshop ? "text-amber-500" : "text-teal-600 dark:text-teal-400"
          }`}
        />
        <span
          className={`text-[11.5px] font-extrabold leading-snug break-words ${
            isUnassignedWorkshop
              ? "text-amber-700 dark:text-amber-300 italic"
              : "text-slate-900 dark:text-white"
          }`}
        >
          {stage.tenXuong}
        </span>
      </div>

      {/* Dòng 2: Số lượng Đạt/Cần giao + Badge trạng thái */}
      <div className="flex items-center justify-between gap-1.5 text-[11px]">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="font-mono font-extrabold text-slate-900 dark:text-white tabular-nums">
            {stage.tongDat.toLocaleString("vi-VN")}/
            {stage.slCanGiao.toLocaleString("vi-VN")}
          </span>
          {stage.tongLoi > 0 && (
            <span className="text-rose-600 dark:text-rose-400 font-bold tabular-nums">
              · Lỗi {stage.tongLoi}
            </span>
          )}
        </div>
        {badge}
      </div>

      <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-white/10 overflow-hidden">
        <div
          className={`h-full transition-all ${
            stage.status === "du"
              ? "bg-emerald-500"
              : stage.status === "chot_du_co_loi"
                ? "bg-sky-500"
                : stage.status === "thieu_can_bu"
                  ? "bg-rose-500"
                  : "bg-slate-300 dark:bg-white/20"
          }`}
          style={{ width: `${Math.min(100, Math.max(0, stage.phanTramDat))}%` }}
        />
      </div>

      {stage.pendingRecountCount > 0 && (
        <div className="text-[10px] font-bold text-indigo-700 dark:text-indigo-300 bg-indigo-50/90 dark:bg-indigo-950/40 px-1.5 py-0.5 rounded border border-indigo-200/80 flex items-center gap-1 truncate">
          <Clock className="w-3 h-3 shrink-0" />
          <span>Chờ kiểm đếm lại ({stage.pendingRecountCount})</span>
        </div>
      )}

      {showErpHint && workflowStatus && (
        <div className="text-[10px] font-semibold text-indigo-700 dark:text-indigo-300 bg-indigo-50/90 dark:bg-indigo-950/40 px-1.5 py-0.5 rounded border border-indigo-200/70 truncate">
          Khâu SX: {TRANG_THAI_CD_LABELS[workflowStatus] || workflowStatus}
          {workflowReportedQty ? ` (${workflowReportedQty.toLocaleString("vi-VN")} SP)` : ""}
        </div>
      )}

      <div className="flex items-center justify-between gap-1 pt-0.5">
        <span className="text-[10px] text-slate-400 truncate">
          {stage.soDotGiao > 0
            ? `${stage.soDotGiao} đợt · ${formatShortDateTime(stage.lanGiaoCuoi)}`
            : "Chưa nhận"}
        </span>
        <div className="flex items-center gap-1 shrink-0">
          {stage.soDotGiao > 0 && (
            <button
              type="button"
              onClick={onHistory}
              title="Xem ảnh & chữ ký công đoạn này"
              className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-white/10 hover:bg-slate-200 dark:hover:bg-white/20 text-[10px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              Ảnh ({stage.soDotGiao})
            </button>
          )}
          {canEditStage && stage.records.some((r) => r.trangThai !== "da_huy") && (
            <button
              type="button"
              onClick={onEditLatest}
              title="Chỉnh sửa số lượng Đạt / Lỗi sau khi kiểm đếm lại"
              className={`px-1.5 py-0.5 rounded text-[10px] font-bold cursor-pointer inline-flex items-center gap-0.5 ${
                stage.pendingRecountCount > 0
                  ? "bg-indigo-600 hover:bg-indigo-700 text-white"
                  : "bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-500/30 hover:bg-indigo-100"
              }`}
            >
              <Edit3 className="w-2.5 h-2.5" />
              <span>{stage.pendingRecountCount > 0 ? "Kiểm lại" : "Sửa SL"}</span>
            </button>
          )}
          {canAdd && (
            <button
              type="button"
              onClick={onReceive}
              className="px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold cursor-pointer"
            >
              + Nhận
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function OverallBadge({
  status,
  detail,
}: {
  status: KiemDemOverallStatus;
  detail: string;
}) {
  if (status === "du_toan_bo") {
    return (
      <div className="space-y-1">
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-xs font-bold">
          <CheckCircle2 className="w-3.5 h-3.5" /> Đủ toàn bộ
        </span>
        <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
          {detail}
        </div>
      </div>
    );
  }
  if (status === "hoan_tat_co_loi") {
    return (
      <div className="space-y-1">
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-700 dark:text-sky-300 text-xs font-bold">
          <ShieldAlert className="w-3.5 h-3.5" /> Hoàn tất (lỗi)
        </span>
        <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
          {detail}
        </div>
      </div>
    );
  }
  if (status === "dang_giao_thieu") {
    return (
      <div className="space-y-1">
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-700 dark:text-rose-300 text-xs font-bold">
          <AlertTriangle className="w-3.5 h-3.5" /> Thiếu / Lệch pha
        </span>
        <div className="text-[11px] text-rose-600 dark:text-rose-400 font-medium leading-snug">
          {detail}
        </div>
      </div>
    );
  }
  return (
    <div className="space-y-1">
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 text-xs font-bold">
        <Clock className="w-3.5 h-3.5" /> Chưa giao
      </span>
      <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
        {detail}
      </div>
    </div>
  );
}

export default function KiemDemGiaCongPage() {
  const { user } = useSession();
  const { dsLenhCat, capNhatCongDoan, suaLenhCat } = useLenhCat();
  const { records, loading, storageMode, pendingCount, refresh, addRecord, updateRecord, cancelRecord } =
    useKiemDemGiaCong();

  const canAdd = canCreate(user?.role, "kiem-dem-gia-cong");
  const canEditPerm = canEdit(user?.role, "kiem-dem-gia-cong", user);
  const canCancel = canDelete(user?.role, "kiem-dem-gia-cong");
  const todayStr = getLocalTodayIsoDate();

  // Bộ lọc chuyên nghiệp cho nhân sự kiểm đếm
  const [search, setSearch] = useState<string>("");
  const [selectedStage, setSelectedStage] = useState<StageFilterValue>("all");
  const [selectedStatus, setSelectedStatus] = useState<StatusFilterValue>("all");
  const [selectedLoaiSP, setSelectedLoaiSP] = useState<string>("all");
  const [selectedWorkshop, setSelectedWorkshop] = useState<string>("all");
  const [selectedMonth, setSelectedMonth] = useState<string>("all");
  const [sortBy, setSortBy] = useState<SortOption>("id_desc");

  // Modals & Lightbox phóng to ảnh SP / Màu
  const [receiveOrder, setReceiveOrder] = useState<KiemDemOrderSummary | null>(null);
  const [receiveStage, setReceiveStage] = useState<KiemDemStageKey | undefined>(undefined);
  const [qrPrefill, setQrPrefill] = useState<KiemDemQrPrefill | null>(null);
  const [editingRecord, setEditingRecord] = useState<KiemDemRecord | null>(null);
  const [historyOrder, setHistoryOrder] = useState<KiemDemOrderSummary | null>(null);
  const [historyStageFilter, setHistoryStageFilter] = useState<"all" | KiemDemStageKey>("all");
  const [zoomImg, setZoomImg] = useState<{ url: string; alt?: string; badge?: string } | null>(null);
  const [activeViewTab, setActiveViewTab] = useState<"kiem_dem" | "zalo_queue">("kiem_dem");
  const [zaloPendingCount, setZaloPendingCount] = useState(0);

  // Tổng hợp tất cả lệnh cắt đang hoạt động (trừ Nháp & Đã ẩn)
  const allSummaries = useMemo(() => {
    const activeOrders = (dsLenhCat || []).filter(
      (lc) => lc.trangThai !== "Nhap" && !lc.daAn
    );
    return activeOrders
      .map((lc) => buildOrderKiemDemSummary(lc, records))
      .sort((a, b) => b.lenhCatId.localeCompare(a.lenhCatId, undefined, { numeric: true }));
  }, [dsLenhCat, records]);

  // Options cho các dropdown lọc
  const monthOptions = useMemo(() => {
    const set = new Set<string>();
    for (const s of allSummaries) {
      if (s.ngayTao) set.add(extractKyDoiSoat(s.ngayTao));
      for (const k of s.kyLienQuan) set.add(k);
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [allSummaries]);

  const loaiSpOptions = useMemo(() => {
    const set = new Set<string>();
    for (const s of allSummaries) {
      if (s.loaiSP) set.add(String(s.loaiSP));
    }
    return Array.from(set);
  }, [allSummaries]);

  const workshopOptions = useMemo(() => {
    const set = new Set<string>();
    for (const s of allSummaries) {
      for (const key of KIEM_DEM_STAGE_KEYS) {
        if (selectedStage !== "all" && key !== selectedStage) continue;
        const st = s.stages[key];
        if (st.apDung && st.tenXuong && !st.tenXuong.startsWith("Chưa gán")) {
          set.add(st.tenXuong);
        }
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, "vi"));
  }, [allSummaries, selectedStage]);

  // Đếm theo khâu trên tập lệnh hiện tại
  const stageCounts = useMemo(() => {
    return {
      all: allSummaries.length,
      may_ao: allSummaries.filter((s) => s.stages.may_ao.apDung).length,
      may_quan: allSummaries.filter((s) => s.stages.may_quan.apDung).length,
      in_theu: allSummaries.filter((s) => s.stages.in_theu.apDung).length,
    };
  }, [allSummaries]);

  const filteredSummaries = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = allSummaries.filter((s) => {
      if (selectedStage !== "all" && !s.stages[selectedStage].apDung) {
        return false;
      }

      if (selectedMonth !== "all") {
        const inOrderMonth = extractKyDoiSoat(s.ngayTao) === selectedMonth;
        const inDeliveryMonth = s.kyLienQuan.includes(selectedMonth);
        if (!inOrderMonth && !inDeliveryMonth) return false;
      }

      if (selectedLoaiSP !== "all" && String(s.loaiSP) !== selectedLoaiSP) {
        return false;
      }

      if (selectedWorkshop !== "all") {
        const keysToCheck =
          selectedStage !== "all" ? [selectedStage] : KIEM_DEM_STAGE_KEYS;
        const matchesWs = keysToCheck.some(
          (k) => s.stages[k].apDung && s.stages[k].tenXuong === selectedWorkshop
        );
        if (!matchesWs) return false;
      }

      if (selectedStatus === "co_loi_sp") {
        if (s.tongLoiTatCa <= 0) return false;
      } else if (selectedStatus !== "all") {
        if (selectedStage !== "all") {
          const st = s.stages[selectedStage].status;
          if (selectedStatus === "du_toan_bo" && st !== "du") return false;
          if (selectedStatus === "hoan_tat_co_loi" && st !== "chot_du_co_loi") return false;
          if (selectedStatus === "dang_giao_thieu" && st !== "thieu_can_bu") return false;
          if (selectedStatus === "chua_giao" && st !== "chua_giao") return false;
        } else if (s.overallStatus !== selectedStatus) {
          return false;
        }
      }

      if (q) {
        const colorNames = (s.lenhCat.dsMau || [])
          .map((m) => `${m.ten || ""} ${m.maSKU || ""}`)
          .join(" ");
        const haystack = [
          s.lenhCatId,
          s.maSP,
          s.tenSP,
          s.stages.may_ao.tenXuong,
          s.stages.may_quan.tenXuong,
          s.stages.in_theu.tenXuong,
          colorNames,
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }

      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === "id_asc") {
        return a.lenhCatId.localeCompare(b.lenhCatId, undefined, { numeric: true });
      }
      if (sortBy === "deadline_asc") {
        const ta = a.hanHoanThanh ? new Date(a.hanHoanThanh).getTime() : Infinity;
        const tb = b.hanHoanThanh ? new Date(b.hanHoanThanh).getTime() : Infinity;
        return ta - tb;
      }
      if (sortBy === "missing_desc") {
        const missA = KIEM_DEM_STAGE_KEYS.reduce(
          (sum, k) => sum + (a.stages[k].apDung ? a.stages[k].conThieu : 0),
          0
        );
        const missB = KIEM_DEM_STAGE_KEYS.reduce(
          (sum, k) => sum + (b.stages[k].apDung ? b.stages[k].conThieu : 0),
          0
        );
        return missB - missA;
      }
      if (sortBy === "qty_desc") {
        return b.slCanGiao - a.slCanGiao;
      }
      return b.lenhCatId.localeCompare(a.lenhCatId, undefined, { numeric: true });
    });
  }, [
    allSummaries,
    selectedStage,
    selectedMonth,
    selectedLoaiSP,
    selectedWorkshop,
    selectedStatus,
    search,
    sortBy,
  ]);

  const kpi = useMemo(() => {
    const total = filteredSummaries.length;
    const du = filteredSummaries.filter(
      (s) =>
        s.overallStatus === "du_toan_bo" ||
        s.overallStatus === "hoan_tat_co_loi"
    ).length;
    const thieu = filteredSummaries.filter(
      (s) => s.overallStatus === "dang_giao_thieu"
    ).length;
    const chuaGiao = filteredSummaries.filter(
      (s) => s.overallStatus === "chua_giao"
    ).length;
    const coLoiSP = filteredSummaries.filter((s) => s.tongLoiTatCa > 0).length;
    const tongSLCan = filteredSummaries.reduce((acc, s) => acc + s.slCanGiao, 0);
    return { total, du, thieu, chuaGiao, coLoiSP, tongSLCan };
  }, [filteredSummaries]);

  const hasActiveFilters =
    search !== "" ||
    selectedStage !== "all" ||
    selectedStatus !== "all" ||
    selectedLoaiSP !== "all" ||
    selectedWorkshop !== "all" ||
    selectedMonth !== "all" ||
    sortBy !== "id_desc";

  const handleResetFilters = () => {
    setSearch("");
    setSelectedStage("all");
    setSelectedStatus("all");
    setSelectedLoaiSP("all");
    setSelectedWorkshop("all");
    setSelectedMonth("all");
    setSortBy("id_desc");
  };

  // Đồng bộ object đang mở modal nếu dữ liệu records vừa thay đổi
  const activeReceiveOrder = useMemo(
    () =>
      receiveOrder
        ? allSummaries.find((s) => s.lenhCatId === receiveOrder.lenhCatId) ||
          receiveOrder
        : null,
    [allSummaries, receiveOrder]
  );
  const activeHistoryOrder = useMemo(
    () =>
      historyOrder
        ? allSummaries.find((s) => s.lenhCatId === historyOrder.lenhCatId) ||
          historyOrder
        : null,
    [allSummaries, historyOrder]
  );

  const handleOpenReceive = (
    order: KiemDemOrderSummary,
    stage?: KiemDemStageKey
  ) => {
    const resolvedStage = stage || (selectedStage !== "all" && order.stages[selectedStage].apDung ? selectedStage : undefined);
    setQrPrefill(null);
    setEditingRecord(null);
    setReceiveOrder(order);
    setReceiveStage(resolvedStage);
  };

  const handleOpenEditRecord = (order: KiemDemOrderSummary, rec: KiemDemRecord) => {
    setQrPrefill(null);
    setEditingRecord(rec);
    setReceiveStage(rec.congDoan);
    setReceiveOrder(order);
  };

  const handleOpenEditLatestForStage = (
    order: KiemDemOrderSummary,
    stage?: KiemDemStageKey
  ) => {
    const pool = stage
      ? order.stages[stage].records.filter((r) => r.trangThai !== "da_huy")
      : order.allRecords.filter((r) => r.trangThai !== "da_huy");
    const targetRec = pool.find(isRecordPendingRecount) || pool[0];
    if (!targetRec) {
      toast.info("Chưa có biên bản nhận hàng nào để chỉnh sửa.");
      return;
    }
    handleOpenEditRecord(order, targetRec);
  };

  const handleKiemDemQrDetected = useCallback(
    (payload: StageQrDetectedPayload) => {
      if (!canAdd) {
        toast.error("Tài khoản của bạn không có quyền tạo biên bản nhận hàng gia công.");
        return;
      }
      if (!payload.sigValid) {
        toast.error("Mã QR có chữ ký không hợp lệ hoặc liên kết đã bị chỉnh sửa.");
        return;
      }
      const lcNorm = payload.lc.trim().toUpperCase();
      let targetSummary = allSummaries.find(
        (s) => s.lenhCatId.toUpperCase() === lcNorm
      );
      if (!targetSummary) {
        const rawOrder = (dsLenhCat || []).find(
          (lc) => lc.id.toUpperCase() === lcNorm
        );
        if (rawOrder) {
          targetSummary = buildOrderKiemDemSummary(rawOrder, records);
        }
      }
      if (!targetSummary) {
        toast.error(`Không tìm thấy Lệnh cắt ${payload.lc} trên hệ thống.`);
        return;
      }

      const autofill = resolveKiemDemQrAutofill({
        summary: targetSummary,
        st: payload.st,
        gc: payload.gc,
        evidenceDataUrl: payload.evidenceDataUrl,
      });

      if (!autofill.ok) {
        toast.error(autofill.error);
        return;
      }

      setActiveViewTab("kiem_dem");

      if (autofill.prefill.alreadyCompleted) {
        toast.info(`${autofill.prefill.bannerTitle} — mở lịch sử bằng chứng.`, {
          duration: 4500,
        });
        setHistoryStageFilter(autofill.prefill.congDoan);
        setHistoryOrder(targetSummary);
        return;
      }

      setQrPrefill(autofill.prefill);
      setEditingRecord(null);
      setReceiveStage(autofill.prefill.congDoan);
      setReceiveOrder(targetSummary);
      toast.success(autofill.prefill.bannerTitle);
    },
    [allSummaries, canAdd, dsLenhCat, records]
  );

  const handleOpenHistory = (
    order: KiemDemOrderSummary,
    filter: "all" | KiemDemStageKey = "all"
  ) => {
    setHistoryStageFilter(filter);
    setHistoryOrder(order);
  };

  const handlePrintA4 = (order: KiemDemOrderSummary) => {
    const html = generatePhieuKiemDemA4HTML(order.lenhCat, {
      ngayKiemDem: new Date().toLocaleDateString("vi-VN"),
      nguoiKiemDem: user?.name || "Nhân sự kiểm đếm",
      tenXuongGiaCong: [
        order.stages.may_ao.apDung ? `Áo: ${order.stages.may_ao.tenXuong}` : "",
        order.stages.may_quan.apDung ? `Quần: ${order.stages.may_quan.tenXuong}` : "",
        order.stages.in_theu.apDung ? `In/Thêu: ${order.stages.in_theu.tenXuong}` : "",
      ]
        .filter(Boolean)
        .join(" | "),
    });
    const w = window.open("", "_blank", "width=980,height=800");
    if (!w) {
      toast.error("Trình duyệt đang chặn popup, vui lòng cho phép mở cửa sổ in.");
      return;
    }
    w.document.open();
    w.document.write(html);
    w.document.close();
  };

  const handleExportExcel = () => {
    if (filteredSummaries.length === 0) {
      toast.error("Không có dữ liệu phù hợp bộ lọc để xuất Excel.");
      return;
    }

    const orderRows = filteredSummaries.map((s, idx) => ({
      STT: idx + 1,
      "Lệnh Cắt": s.lenhCatId,
      "Mã SP": s.maSP,
      "Tên Sản Phẩm": s.tenSP,
      "Phân Loại": s.loaiSPLabel,
      "Tỷ Lệ Size": s.tiLeSize || "",
      "SL Cần Giao": s.slCanGiao,
      "Nguồn SL": s.nguonSL === "cat_thuc_te" ? "Cắt thực tế" : "Dự kiến",
      "Xưởng May Áo": s.stages.may_ao.apDung ? s.stages.may_ao.tenXuong : "Miễn",
      "Áo Đạt": s.stages.may_ao.tongDat,
      "Áo Lỗi": s.stages.may_ao.tongLoi,
      "Áo Còn Thiếu": s.stages.may_ao.conThieu,
      "Xưởng May Quần": s.stages.may_quan.apDung
        ? s.stages.may_quan.tenXuong
        : "Miễn",
      "Quần Đạt": s.stages.may_quan.tongDat,
      "Quần Lỗi": s.stages.may_quan.tongLoi,
      "Quần Còn Thiếu": s.stages.may_quan.conThieu,
      "Xưởng In/Thêu": s.stages.in_theu.apDung
        ? s.stages.in_theu.tenXuong
        : "Không có",
      "In/Thêu Đạt": s.stages.in_theu.tongDat,
      "In/Thêu Lỗi": s.stages.in_theu.tongLoi,
      "In/Thêu Còn Thiếu": s.stages.in_theu.conThieu,
      "Tổng Đợt Giao": s.tongSoDotGiao,
      "Trạng Thái Đối Soát":
        s.overallStatus === "du_toan_bo"
          ? "Đủ toàn bộ"
          : s.overallStatus === "hoan_tat_co_loi"
            ? "Chốt hoàn tất (lỗi)"
            : s.overallStatus === "dang_giao_thieu"
              ? "Thiếu / Lệch pha"
              : "Chưa giao",
      "Chi Tiết Đối Soát": s.overallDetail,
    }));

    const orderIds = new Set(filteredSummaries.map((s) => s.lenhCatId));
    const historyRows = records
      .filter((r) => orderIds.has(r.lenhCatId))
      .map((r, idx) => ({
        STT: idx + 1,
        "Mã Biên Bản": r.id,
        "Lệnh Cắt": r.lenhCatId,
        "Mã SP": r.maSP,
        "Công Đoạn": KIEM_DEM_STAGE_LABELS[r.congDoan],
        Xưởng: r.tenXuong,
        "Thời Gian Giao": formatShortDateTime(r.ngayGiaoThucTe),
        "Kỳ Đối Soát": r.kyDoiSoat,
        "SL Đạt": r.slDat,
        "SL Lỗi": r.slLoi,
        "Chốt Hoàn Tất": r.chotHoanTat ? `Có (${r.lyDoChot})` : "Không",
        "Người Giao": r.nguoiGiao,
        "Kiểm Đếm Nhận": r.tenNvNhan,
        "Số Ảnh Bằng Chứng": r.hinhAnhUrls.length,
        "Trạng Thái": r.trangThai === "da_huy" ? `Đã hủy (${r.lyDoHuy})` : "Hợp lệ",
      }));

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(orderRows),
      "DoiSoatTheoMaHang"
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(historyRows),
      "NhatKyGiaoNhan"
    );

    const fileSuffix = selectedMonth === "all" ? "tat_ca_ky" : selectedMonth;
    XLSX.writeFile(wb, `Doi_soat_kiem_dem_gia_cong_${fileSuffix}.xlsx`);
    toast.success("Đã xuất file Excel kiểm đếm gia công.");
  };

  return (
    <div className="p-3 sm:p-5 md:p-6 space-y-4 sm:space-y-5 max-w-[1600px] mx-auto animate-fade-in">
      {/* Header đồng bộ PWA Mobile & Desktop */}
      <div className="bg-white/40 dark:bg-white/[0.04] backdrop-blur-md border border-white/60 dark:border-white/10 shadow-sm rounded-2xl md:rounded-3xl p-3.5 sm:p-5 space-y-3.5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white flex items-center gap-2">
                <span className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-sm shrink-0">
                  <PackageCheck className="w-5 h-5" />
                </span>
                <span>Kiểm Đếm Hàng Gia Công</span>
              </h1>
              {storageMode === "table" ? (
                <span
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border border-emerald-500/25"
                  title="Dữ liệu lưu trực tiếp trên bảng public.kiem_dem_gia_cong & Supabase Storage"
                >
                  <Cloud className="w-3 h-3" /> Supabase Realtime
                </span>
              ) : storageMode === "fallback_cloud" ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-500/25">
                  <Cloud className="w-3 h-3" /> Cloud Sync
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/25">
                  <CloudOff className="w-3 h-3" /> Offline Local
                </span>
              )}
              {pendingCount > 0 && (
                <button
                  type="button"
                  onClick={() => void refresh()}
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-500 text-white hover:bg-amber-600 shadow-2xs cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" /> Đồng bộ ({pendingCount} chờ)
                </button>
              )}
            </div>
            <p className="text-xs sm:text-sm font-medium text-slate-600 dark:text-slate-400 mt-1">
              Kiểm đếm hàng gia công về kho theo từng lệnh cắt, từng màu &amp; từng khâu{" "}
              <strong className="text-slate-800 dark:text-slate-200">May Áo · May Quần · In/Thêu</strong>,
              lưu ảnh thực tế &amp; chữ ký 2 bên lên Supabase.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 shrink-0">
            <StageQrScanButton
              scope="all"
              label="Quét QR Kiểm Đếm"
              onQrDetected={handleKiemDemQrDetected}
            />
            <div className="grid grid-cols-3 sm:flex items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={() =>
                  setActiveViewTab((prev) => (prev === "kiem_dem" ? "zalo_queue" : "kiem_dem"))
                }
                className={`inline-flex items-center justify-center gap-1.5 min-h-[38px] px-2.5 sm:px-3.5 py-2 text-xs sm:text-sm font-bold rounded-xl border transition-colors cursor-pointer whitespace-nowrap ${
                  activeViewTab === "zalo_queue"
                    ? "bg-sky-600 text-white border-sky-600 shadow-sm"
                    : "bg-white dark:bg-white/[0.04] text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-500/30 hover:bg-sky-50"
                }`}
              >
                <span>Zalo OA</span>
                {zaloPendingCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-black">
                    {zaloPendingCount}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => refresh()}
                className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-2.5 sm:px-3 py-2 text-xs sm:text-sm font-bold rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-white/[0.04] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/10 transition-colors cursor-pointer whitespace-nowrap"
              >
                <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
                <span>Làm mới</span>
              </button>
              <button
                type="button"
                onClick={handleExportExcel}
                className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-2.5 sm:px-3.5 py-2 text-xs sm:text-sm font-bold rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm transition-colors cursor-pointer whitespace-nowrap"
              >
                <Download className="w-4 h-4" />
                <span>Xuất Excel</span>
              </button>
            </div>
          </div>
        </div>

        {/* 4 Thẻ KPI tương tác */}
        {activeViewTab === "kiem_dem" && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => setSelectedStatus("all")}
              className={`text-left rounded-xl sm:rounded-2xl border p-3 sm:p-4 transition-all cursor-pointer ${
                selectedStatus === "all"
                  ? "border-slate-400 dark:border-white/30 bg-white dark:bg-white/[0.06] shadow-sm"
                  : "border-white/80 dark:border-white/10 bg-white/80 dark:bg-white/[0.03]"
              }`}
            >
              <div className="flex items-center justify-between text-[11px] sm:text-xs font-bold text-slate-500 uppercase tracking-wide">
                <span>Tổng lệnh theo dõi</span>
                <Layers className="w-4 h-4 text-slate-400 shrink-0" />
              </div>
              <div className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white mt-1 tabular-nums">
                {kpi.total}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                {kpi.tongSLCan.toLocaleString("vi-VN")} SP cần kiểm
              </div>
            </button>

            <button
              type="button"
              onClick={() => setSelectedStatus("du_toan_bo")}
              className={`text-left rounded-xl sm:rounded-2xl border p-3 sm:p-4 transition-all cursor-pointer ${
                selectedStatus === "du_toan_bo"
                  ? "border-emerald-500 bg-emerald-50 dark:bg-emerald-500/15 shadow-sm"
                  : "border-white/80 dark:border-white/10 bg-white/80 dark:bg-white/[0.03]"
              }`}
            >
              <div className="flex items-center justify-between text-[11px] sm:text-xs text-emerald-700 dark:text-emerald-400 font-bold uppercase tracking-wide">
                <span>Đã giao đủ 100%</span>
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              </div>
              <div className="text-xl sm:text-2xl font-black text-emerald-700 dark:text-emerald-300 mt-1 tabular-nums">
                {kpi.du}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                Đủ Áo, Quần &amp; In/Thêu
              </div>
            </button>

            <button
              type="button"
              onClick={() => setSelectedStatus("dang_giao_thieu")}
              className={`text-left rounded-xl sm:rounded-2xl border p-3 sm:p-4 transition-all cursor-pointer ${
                selectedStatus === "dang_giao_thieu"
                  ? "border-rose-500 bg-rose-50 dark:bg-rose-500/15 shadow-sm"
                  : "border-white/80 dark:border-white/10 bg-white/80 dark:bg-white/[0.03]"
              }`}
            >
              <div className="flex items-center justify-between text-[11px] sm:text-xs text-rose-700 dark:text-rose-400 font-bold uppercase tracking-wide">
                <span>Thiếu / Lệch pha</span>
                <AlertTriangle className="w-4 h-4 shrink-0" />
              </div>
              <div className="text-xl sm:text-2xl font-black text-rose-600 dark:text-rose-400 mt-1 tabular-nums">
                {kpi.thieu}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                Cần xưởng bù hoặc khớp pha
              </div>
            </button>

            <button
              type="button"
              onClick={() => setSelectedStatus("chua_giao")}
              className={`text-left rounded-xl sm:rounded-2xl border p-3 sm:p-4 transition-all cursor-pointer ${
                selectedStatus === "chua_giao"
                  ? "border-amber-500 bg-amber-50 dark:bg-amber-500/15 shadow-sm"
                  : "border-white/80 dark:border-white/10 bg-white/80 dark:bg-white/[0.03]"
              }`}
            >
              <div className="flex items-center justify-between text-[11px] sm:text-xs text-amber-700 dark:text-amber-400 font-bold uppercase tracking-wide">
                <span>Chưa giao đợt nào</span>
                <Clock className="w-4 h-4 shrink-0" />
              </div>
              <div className="text-xl sm:text-2xl font-black text-amber-600 dark:text-amber-400 mt-1 tabular-nums">
                {kpi.chuaGiao}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                Chờ xưởng giao đợt đầu
              </div>
            </button>
          </div>
        )}
      </div>

      {activeViewTab === "zalo_queue" ? (
        <ZaloQueueReviewTab
          onApprovedRecord={addRecord}
          onPendingCountChange={setZaloPendingCount}
        />
      ) : (
        <>
          {/* Bộ lọc đa tầng chuyên nghiệp: Khâu · Trạng thái · Tìm kiếm · Loại SP · Xưởng · Tháng · Sắp xếp */}
          <div className="rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white/95 dark:bg-white/[0.03] shadow-sm p-3 sm:p-4 space-y-3">
            {/* Hàng 1: Tab lọc nhanh theo Khâu & Trạng thái */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
              {/* Chọn Khâu */}
              <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/70 border border-slate-200/70 dark:border-white/10 overflow-x-auto no-scrollbar tab-scroll-mobile">
                {(
                  [
                    { key: "all", label: "Tất cả khâu", count: stageCounts.all },
                    { key: "may_ao", label: "May Áo", count: stageCounts.may_ao },
                    { key: "may_quan", label: "May Quần", count: stageCounts.may_quan },
                    { key: "in_theu", label: "In / Thêu", count: stageCounts.in_theu },
                  ] as Array<{ key: StageFilterValue; label: string; count: number }>
                ).map((item) => {
                  const active = selectedStage === item.key;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => {
                        setSelectedStage(item.key);
                        setSelectedWorkshop("all");
                      }}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                        active
                          ? "bg-teal-700 text-white shadow-xs"
                          : "text-slate-600 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-white/10"
                      }`}
                    >
                      <span>{item.label}</span>
                      <span
                        className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono font-extrabold ${
                          active
                            ? "bg-white/20 text-white"
                            : "bg-white text-slate-700 border border-slate-200 dark:bg-slate-700 dark:text-slate-200"
                        }`}
                      >
                        {item.count}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Chip lọc nhanh trạng thái */}
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar tab-scroll-mobile flex-nowrap">
                {(
                  [
                    { key: "all", label: "Tất cả" },
                    { key: "chua_giao", label: "Chờ giao" },
                    { key: "dang_giao_thieu", label: "Đang thiếu" },
                    { key: "du_toan_bo", label: "Đã đủ 100%" },
                    { key: "hoan_tat_co_loi", label: "Chốt (lỗi)" },
                    ...(kpi.coLoiSP > 0
                      ? [{ key: "co_loi_sp" as const, label: `Có lỗi (${kpi.coLoiSP})` }]
                      : []),
                  ] as Array<{ key: StatusFilterValue; label: string }>
                ).map((chip) => {
                  const active = selectedStatus === chip.key;
                  return (
                    <button
                      key={chip.key}
                      type="button"
                      onClick={() => setSelectedStatus(chip.key)}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border whitespace-nowrap shrink-0 transition cursor-pointer ${
                        active
                          ? chip.key === "dang_giao_thieu" || chip.key === "co_loi_sp"
                            ? "bg-rose-600 text-white border-rose-600"
                            : chip.key === "du_toan_bo"
                              ? "bg-emerald-600 text-white border-emerald-600"
                              : "bg-slate-800 text-white border-slate-800"
                          : "bg-slate-50 dark:bg-white/[0.04] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-white/10 hover:bg-slate-100"
                      }`}
                    >
                      {chip.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Hàng 2: Thanh tìm kiếm + Dropdown Loại SP / Xưởng / Tháng / Sắp xếp */}
            <div className="grid grid-cols-2 lg:grid-cols-12 gap-2 pt-2 border-t border-slate-100 dark:border-white/10">
              <div className="col-span-2 lg:col-span-4 relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Tìm mã lệnh (LC-...), mã SP, tên SP, xưởng, màu..."
                  className="w-full pl-9 pr-8 py-2 text-xs sm:text-sm rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50/80 dark:bg-[#11161d] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500/30"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch("")}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-200"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="col-span-1 lg:col-span-2 relative flex items-center">
                <Layers className="w-3.5 h-3.5 text-teal-600 absolute left-2.5 pointer-events-none" />
                <select
                  value={selectedLoaiSP}
                  onChange={(e) => setSelectedLoaiSP(e.target.value)}
                  aria-label="Lọc theo loại sản phẩm"
                  className="w-full pl-8 pr-6 py-2 text-xs sm:text-sm rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50/80 dark:bg-[#11161d] text-slate-800 dark:text-slate-200 font-medium truncate cursor-pointer"
                >
                  <option value="all">Loại SP ({loaiSpOptions.length})</option>
                  {loaiSpOptions.map((loai) => (
                    <option key={loai} value={loai}>
                      {LOAI_SP_LABELS[loai as keyof typeof LOAI_SP_LABELS] || loai}
                    </option>
                  ))}
                </select>
              </div>

              <div className="col-span-1 lg:col-span-2 relative flex items-center">
                <Factory className="w-3.5 h-3.5 text-indigo-600 absolute left-2.5 pointer-events-none" />
                <select
                  value={selectedWorkshop}
                  onChange={(e) => setSelectedWorkshop(e.target.value)}
                  aria-label="Lọc theo xưởng gia công"
                  className="w-full pl-8 pr-6 py-2 text-xs sm:text-sm rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50/80 dark:bg-[#11161d] text-slate-800 dark:text-slate-200 font-medium truncate cursor-pointer"
                >
                  <option value="all">Xưởng ({workshopOptions.length})</option>
                  {workshopOptions.map((w) => (
                    <option key={w} value={w}>
                      {w}
                    </option>
                  ))}
                </select>
              </div>

              <div className="col-span-1 lg:col-span-2 relative flex items-center">
                <Filter className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 pointer-events-none" />
                <select
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                  aria-label="Lọc theo tháng đối soát"
                  className="w-full pl-8 pr-6 py-2 text-xs sm:text-sm rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50/80 dark:bg-[#11161d] text-slate-800 dark:text-slate-200 font-medium truncate cursor-pointer"
                >
                  <option value="all">Tất cả tháng</option>
                  {monthOptions.map((m) => (
                    <option key={m} value={m}>
                      {formatKyLabel(m)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="col-span-1 lg:col-span-2 relative flex items-center">
                <ArrowUpDown className="w-3.5 h-3.5 text-amber-600 absolute left-2.5 pointer-events-none" />
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SortOption)}
                  aria-label="Sắp xếp danh sách"
                  className="w-full pl-8 pr-6 py-2 text-xs sm:text-sm rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50/80 dark:bg-[#11161d] text-slate-800 dark:text-slate-200 font-medium truncate cursor-pointer"
                >
                  <option value="id_desc">Mã lệnh mới ↓</option>
                  <option value="id_asc">Mã lệnh cũ ↑</option>
                  <option value="deadline_asc">Hạn giao gần nhất</option>
                  <option value="missing_desc">Thiếu nhiều nhất</option>
                  <option value="qty_desc">SL nhiều nhất</option>
                </select>
              </div>
            </div>

            <div className="flex items-center justify-between flex-wrap gap-2 text-xs text-slate-500">
              <span>
                Hiển thị <b className="text-teal-700 dark:text-teal-400 font-mono text-sm">{filteredSummaries.length}</b> / {allSummaries.length} lệnh cắt
              </span>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="inline-flex items-center gap-1 text-rose-600 hover:text-rose-700 font-bold cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" /> Đặt lại bộ lọc
                </button>
              )}
            </div>
          </div>

          {/* Danh sách Lệnh Cắt Kiểm Đếm */}
          {filteredSummaries.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 dark:border-white/15 bg-white/70 dark:bg-white/[0.02] py-14 text-center text-sm text-slate-500 dark:text-slate-400 space-y-2">
              <Package className="w-8 h-8 mx-auto text-slate-300" />
              <div className="font-bold text-slate-700 dark:text-slate-200">
                Không tìm thấy lệnh cắt nào khớp với bộ lọc hiện tại.
              </div>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-teal-50 text-teal-700 border border-teal-200 text-xs font-bold hover:bg-teal-100 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Xóa bộ lọc
                </button>
              )}
            </div>
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden lg:block rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.03] overflow-x-auto shadow-sm">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 dark:bg-white/[0.04] text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-white/10">
                    <tr>
                      <th className="px-3 py-3 text-center w-9">#</th>
                      <th className="px-3 py-3 text-left min-w-[330px]">Hình ảnh · Mã SP · Lệnh Cắt · Màu sắc</th>
                      <th className="px-2.5 py-3 text-left min-w-[115px]">SL Cần Giao</th>
                      <th className="px-2.5 py-3 text-left min-w-[205px]">Gia Công May Áo</th>
                      <th className="px-2.5 py-3 text-left min-w-[205px]">Gia Công May Quần</th>
                      <th className="px-2.5 py-3 text-left min-w-[205px]">Gia Công In / Thêu</th>
                      <th className="px-2.5 py-3 text-left min-w-[128px]">Đối Soát Cuối</th>
                      <th className="px-3 py-3 text-right min-w-[140px]">Thao Tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                    {filteredSummaries.map((order, idx) => {
                      const mainImg = order.hinhAnh || resolveLenhCatImage(order.lenhCat);
                      const spCode = order.maSP || resolveSpCode(order.lenhCat);
                      const isChuyenNhiet = isChuyenNhietOrder(order.lenhCat, spCode);
                      const loaiInfo = resolveLoaiSPInfo(order.lenhCat);
                      const isOverdue =
                        order.hanHoanThanh &&
                        order.hanHoanThanh < todayStr &&
                        order.overallStatus !== "du_toan_bo" &&
                        order.overallStatus !== "hoan_tat_co_loi";
                      const colors = order.lenhCat.dsMau || [];
                      const mayAoErp = resolveStageWorkflowSnapshot(order.lenhCat, "may_ao");
                      const mayQuanErp = resolveStageWorkflowSnapshot(order.lenhCat, "may_quan");
                      const inTheuErp = resolveStageWorkflowSnapshot(order.lenhCat, "in_theu");

                      return (
                        <tr
                          key={order.lenhCatId}
                          className="hover:bg-slate-50/70 dark:hover:bg-white/[0.02] transition-colors align-top"
                        >
                          <td className="px-3 py-3.5 text-center text-xs text-slate-400 font-bold">
                            {idx + 1}
                          </td>

                          <td className="px-3 py-3.5">
                            <div className="space-y-2.5">
                              {/* Tầng 1: Ảnh mẫu bên trái + Mã SP · Lệnh Cắt · Tên SP · Hạn giao bên phải */}
                              <div className="flex items-start gap-3">
                                <div
                                  onClick={() =>
                                    mainImg &&
                                    setZoomImg({
                                      url: mainImg,
                                      alt: `[${spCode}] ${order.tenSP}`,
                                      badge: isChuyenNhiet ? undefined : spCode,
                                    })
                                  }
                                  style={{ width: "62px", height: "74px", minWidth: "62px" }}
                                  className="rounded-xl bg-slate-100 border border-slate-200 dark:border-white/15 overflow-hidden shrink-0 cursor-zoom-in relative group shadow-2xs"
                                  title="Bấm để phóng to ảnh mẫu kiểm hàng"
                                >
                                  {mainImg ? (
                                    <>
                                      <img
                                        src={mainImg}
                                        alt={spCode}
                                        className="w-full h-full object-cover object-top"
                                      />
                                      {spCode && !isChuyenNhiet && (
                                        <div className="absolute bottom-0 inset-x-0 bg-slate-950/85 py-0.5 px-1 text-center border-t border-amber-400/40">
                                          <span className="font-mono font-black text-[9px] text-amber-300 block truncate leading-tight">
                                            {spCode}
                                          </span>
                                        </div>
                                      )}
                                      <div className="absolute inset-0 bg-black/25 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white">
                                        <Maximize2 className="w-3.5 h-3.5" />
                                      </div>
                                    </>
                                  ) : (
                                    <div className="w-full h-full flex items-center justify-center text-[10px] font-bold text-slate-400">
                                      {spCode.slice(0, 5)}
                                    </div>
                                  )}
                                </div>

                                <div className="min-w-0 flex-1 space-y-1.5">
                                  {/* Dòng 1: Mã SP nổi bật + Mã Lệnh Cắt */}
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="font-mono font-black text-xs text-indigo-800 dark:text-indigo-200 bg-indigo-50 dark:bg-indigo-500/15 px-2 py-0.5 rounded-md border border-indigo-200 dark:border-indigo-500/30">
                                      {spCode}
                                    </span>
                                    <span className="font-mono font-bold text-[11px] text-teal-800 dark:text-teal-200 bg-teal-50 dark:bg-teal-500/15 px-2 py-0.5 rounded-md border border-teal-200 dark:border-teal-500/30">
                                      {order.lenhCatId}
                                    </span>
                                  </div>

                                  {/* Dòng 2: Tên sản phẩm */}
                                  <div
                                    className="text-[12.5px] font-extrabold text-slate-900 dark:text-white leading-snug line-clamp-1"
                                    title={order.tenSP}
                                  >
                                    {order.tenSP}
                                  </div>

                                  {/* Dòng 3: Loại SP + Thương hiệu + Hạn hoàn thành */}
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span
                                      className={`text-[10px] font-bold px-1.5 py-0.5 rounded border whitespace-nowrap ${loaiInfo.style}`}
                                    >
                                      {loaiInfo.label}
                                    </span>
                                    <BrandLogoBadge thuongHieu={order.lenhCat.thuongHieu} size="xs" />
                                    {order.hanHoanThanh && (
                                      <span
                                        className={`text-[10.5px] inline-flex items-center gap-1 font-semibold ml-0.5 ${
                                          isOverdue ? "text-rose-600" : "text-slate-500 dark:text-slate-400"
                                        }`}
                                      >
                                        <Calendar className="w-3 h-3 shrink-0" />
                                        <DateDisplay value={order.hanHoanThanh} format="dd/MM/yyyy" />
                                        {isOverdue && (
                                          <span className="text-[9px] px-1 rounded bg-rose-50 border border-rose-200 font-black">
                                            Trễ
                                          </span>
                                        )}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </div>

                              {/* Tầng 2: Dải Màu sắc & SL từng màu trải rộng toàn ô */}
                              {colors.length > 0 && (
                                <div className="pt-2 border-t border-slate-100 dark:border-white/10 flex flex-wrap items-center gap-1.5">
                                  {colors.slice(0, 6).map((m, mi) => {
                                    const colorImg =
                                      m.img && !m.img.includes("/phieu-cat/")
                                        ? m.img
                                        : mainImg || "";
                                    const qty = Number(m.slThucTe || m.slDuKien || 0);
                                    return (
                                      <button
                                        key={mi}
                                        type="button"
                                        onClick={() =>
                                          colorImg &&
                                          setZoomImg({
                                            url: colorImg,
                                            alt: `${spCode} · Màu ${m.ten || `#${mi + 1}`}`,
                                            badge: m.ten || undefined,
                                          })
                                        }
                                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border border-slate-200 dark:border-white/15 bg-slate-50/90 dark:bg-white/[0.04] hover:border-teal-400 text-[10.5px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap"
                                        title={`${m.ten || `Màu ${mi + 1}`} · ${qty.toLocaleString("vi-VN")} SP (bấm xem ảnh màu)`}
                                      >
                                        {colorImg && (
                                          <img
                                            src={colorImg}
                                            alt={m.ten}
                                            className="w-3.5 h-3.5 rounded-xs object-cover shrink-0"
                                          />
                                        )}
                                        <span>{m.ten || `Màu ${mi + 1}`}</span>
                                        {qty > 0 && (
                                          <span className="font-mono font-extrabold text-teal-700 dark:text-teal-300">
                                            {qty}
                                          </span>
                                        )}
                                      </button>
                                    );
                                  })}
                                  {colors.length > 6 && (
                                    <span
                                      className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-white/10 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-white/15"
                                      title={colors
                                        .slice(6)
                                        .map((c) => `${c.ten}: ${Number(c.slThucTe || c.slDuKien || 0)}`)
                                        .join(", ")}
                                    >
                                      +{colors.length - 6} màu
                                    </span>
                                  )}
                                </div>
                              )}
                            </div>
                          </td>

                          <td className="px-3 py-3.5">
                            <div className="font-mono font-black text-base text-slate-900 dark:text-white tabular-nums">
                              {order.slCanGiao.toLocaleString("vi-VN")}{" "}
                              <span className="text-xs font-bold text-slate-500">SP</span>
                            </div>
                            <div className="text-[10.5px] font-semibold text-slate-500 dark:text-slate-400 mt-0.5">
                              {order.nguonSL === "cat_thuc_te"
                                ? `Cắt TT (${order.slDuKien} DK)`
                                : "Theo SL Dự kiến"}
                            </div>
                            {order.tiLeSize && (
                              <div className="text-[10px] font-mono text-slate-500 mt-0.5">
                                Tỷ lệ: {order.tiLeSize}
                              </div>
                            )}
                            {colors.length > 0 && (
                              <div className="text-[10px] text-slate-500 mt-0.5 flex items-center gap-1">
                                <Palette className="w-3 h-3 text-teal-600" />
                                <span>{colors.length} màu</span>
                              </div>
                            )}
                          </td>

                          <td className="px-3 py-3">
                            <StageCell
                              stage={order.stages.may_ao}
                              workflowStatus={mayAoErp.status}
                              workflowReportedQty={mayAoErp.reportedQty}
                              highlighted={selectedStage === "may_ao"}
                              canAdd={canAdd}
                              canEditStage={canEditPerm}
                              onReceive={() => handleOpenReceive(order, "may_ao")}
                              onEditLatest={() => handleOpenEditLatestForStage(order, "may_ao")}
                              onHistory={() => handleOpenHistory(order, "may_ao")}
                            />
                          </td>

                          <td className="px-3 py-3">
                            <StageCell
                              stage={order.stages.may_quan}
                              workflowStatus={mayQuanErp.status}
                              workflowReportedQty={mayQuanErp.reportedQty}
                              highlighted={selectedStage === "may_quan"}
                              canAdd={canAdd}
                              canEditStage={canEditPerm}
                              onReceive={() => handleOpenReceive(order, "may_quan")}
                              onEditLatest={() => handleOpenEditLatestForStage(order, "may_quan")}
                              onHistory={() => handleOpenHistory(order, "may_quan")}
                            />
                          </td>

                          <td className="px-3 py-3">
                            <StageCell
                              stage={order.stages.in_theu}
                              workflowStatus={inTheuErp.status}
                              workflowReportedQty={inTheuErp.reportedQty}
                              highlighted={selectedStage === "in_theu"}
                              canAdd={canAdd}
                              canEditStage={canEditPerm}
                              onReceive={() => handleOpenReceive(order, "in_theu")}
                              onEditLatest={() => handleOpenEditLatestForStage(order, "in_theu")}
                              onHistory={() => handleOpenHistory(order, "in_theu")}
                            />
                          </td>

                          <td className="px-3 py-3.5">
                            <OverallBadge
                              status={order.overallStatus}
                              detail={order.overallDetail}
                            />
                          </td>

                          <td className="px-3 py-3.5 text-right">
                            <div className="inline-flex flex-col items-end gap-1.5">
                              <div className="flex items-center gap-1">
                                {canEditPerm &&
                                  order.allRecords.some((r) => r.trangThai !== "da_huy") && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleOpenEditLatestForStage(
                                          order,
                                          selectedStage === "all" ? undefined : selectedStage
                                        )
                                      }
                                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-sm cursor-pointer whitespace-nowrap"
                                    >
                                      <Edit3 className="w-3.5 h-3.5" />
                                      Sửa kiểm đếm
                                    </button>
                                  )}
                                {canAdd && (
                                  <button
                                    type="button"
                                    onClick={() => handleOpenReceive(order)}
                                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm cursor-pointer whitespace-nowrap"
                                  >
                                    <Plus className="w-3.5 h-3.5" />
                                    Nhận hàng
                                  </button>
                                )}
                              </div>
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleOpenHistory(order, "all")}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/15 text-[11px] font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer whitespace-nowrap"
                                >
                                  <History className="w-3.5 h-3.5" />
                                  Bằng chứng ({order.tongSoDotGiao})
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handlePrintA4(order)}
                                  title="In phiếu kiểm đếm A4"
                                  className="p-1.5 rounded-lg border border-slate-200 dark:border-white/15 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
                                >
                                  <Printer className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile PWA Card List (Chuẩn bố cục 5 hàng đồng bộ) */}
              <div className="lg:hidden space-y-3">
                {filteredSummaries.map((order, idx) => {
                  const mainImg = order.hinhAnh || resolveLenhCatImage(order.lenhCat);
                  const spCode = order.maSP || resolveSpCode(order.lenhCat);
                  const isChuyenNhiet = isChuyenNhietOrder(order.lenhCat, spCode);
                  const loaiInfo = resolveLoaiSPInfo(order.lenhCat);
                  const colors = order.lenhCat.dsMau || [];
                  const isOverdue =
                    order.hanHoanThanh &&
                    order.hanHoanThanh < todayStr &&
                    order.overallStatus !== "du_toan_bo" &&
                    order.overallStatus !== "hoan_tat_co_loi";

                  return (
                    <div
                      key={order.lenhCatId}
                      className="rounded-2xl border-2 border-slate-200/90 dark:border-white/10 bg-white dark:bg-white/[0.03] p-3.5 space-y-3 shadow-sm"
                    >
                      {/* Row 1: STT + Mã LC + Mã SP + Loại SP + Brand */}
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                          <span className="text-xs font-bold text-slate-400">#{idx + 1}</span>
                          <span className="font-mono font-black text-teal-800 bg-teal-50 px-2 py-0.5 rounded text-xs border border-teal-200">
                            {order.lenhCatId}
                          </span>
                          <span className="font-mono font-black text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded text-xs border border-indigo-200">
                            {spCode}
                          </span>
                          <span className={`font-bold text-[10.5px] px-1.5 py-0.5 rounded border whitespace-nowrap ${loaiInfo.style}`}>
                            {loaiInfo.label}
                          </span>
                          <BrandLogoBadge thuongHieu={order.lenhCat.thuongHieu} size="xs" />
                        </div>
                      </div>

                      {/* Row 2: Ảnh rõ nét + Tên SP + SL cần giao + Hạn */}
                      <div className="flex items-start gap-3">
                        <div
                          onClick={() =>
                            mainImg &&
                            setZoomImg({
                              url: mainImg,
                              alt: `[${spCode}] ${order.tenSP}`,
                              badge: isChuyenNhiet ? undefined : spCode,
                            })
                          }
                          style={{ width: "56px", height: "70px", minWidth: "56px" }}
                          className="rounded-xl bg-slate-100 border border-slate-200 overflow-hidden shrink-0 cursor-zoom-in relative shadow-2xs"
                        >
                          {mainImg ? (
                            <>
                              <img
                                src={mainImg}
                                alt={spCode}
                                className="w-full h-full object-cover object-top"
                              />
                              {spCode && !isChuyenNhiet && (
                                <div className="absolute bottom-0 inset-x-0 bg-slate-950/85 py-0.5 px-1 text-center border-t border-amber-400/40">
                                  <span className="font-mono font-black text-[9px] text-amber-300 block truncate leading-tight">
                                    {spCode}
                                  </span>
                                </div>
                              )}
                            </>
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-xs font-bold text-slate-400">
                              {spCode.slice(0, 5)}
                            </div>
                          )}
                        </div>

                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="font-bold text-slate-900 dark:text-white text-sm leading-snug line-clamp-2">
                            {order.tenSP}
                          </div>
                          <div className="flex items-center flex-wrap gap-x-3 gap-y-1 text-xs">
                            <span className="font-black text-slate-900 dark:text-white font-mono">
                              Cần giao: {order.slCanGiao.toLocaleString("vi-VN")} SP
                            </span>
                            <span className="text-[11px] text-slate-500">
                              ({order.nguonSL === "cat_thuc_te" ? "Cắt TT" : "SL Dự kiến"})
                            </span>
                          </div>
                          <div className="flex items-center flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-500">
                            {order.tiLeSize && <span className="font-mono">Tỷ lệ: {order.tiLeSize}</span>}
                            {order.hanHoanThanh && (
                              <span className={`inline-flex items-center gap-1 font-semibold ${isOverdue ? "text-rose-600" : ""}`}>
                                <Calendar className="w-3 h-3" />
                                <DateDisplay value={order.hanHoanThanh} format="dd/MM/yyyy" />
                                {isOverdue && <b className="text-[10px]">(Trễ)</b>}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Row 3: Dải màu sắc + SL từng màu (bấm phóng to ảnh màu) */}
                      {colors.length > 0 && (
                        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar tab-scroll-mobile py-0.5">
                          {colors.map((m, mi) => {
                            const colorImg =
                              m.img && !m.img.includes("/phieu-cat/") ? m.img : mainImg || "";
                            const qty = Number(m.slThucTe || m.slDuKien || 0);
                            return (
                              <button
                                key={mi}
                                type="button"
                                onClick={() =>
                                  colorImg &&
                                  setZoomImg({
                                    url: colorImg,
                                    alt: `${spCode} · Màu ${m.ten || `#${mi + 1}`}`,
                                    badge: m.ten || undefined,
                                  })
                                }
                                className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-700 shrink-0 cursor-pointer"
                              >
                                {colorImg && (
                                  <img
                                    src={colorImg}
                                    alt={m.ten}
                                    className="w-4 h-4 rounded-xs object-cover shrink-0"
                                  />
                                )}
                                <span>{m.ten || `Màu ${mi + 1}`}</span>
                                {qty > 0 && (
                                  <span className="font-mono font-black text-teal-700">{qty}</span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      )}

                      <OverallBadge status={order.overallStatus} detail={order.overallDetail} />

                      {/* Row 4: Chi tiết 3 khâu gia công */}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        {KIEM_DEM_STAGE_KEYS.map((key) => {
                          if (selectedStage !== "all" && selectedStage !== key) return null;
                          const st = order.stages[key];
                          if (!st.apDung) {
                            return (
                              <div
                                key={key}
                                className="rounded-xl border border-dashed border-slate-200 dark:border-white/10 px-2.5 py-2 text-[11px] text-slate-400 flex items-center justify-between"
                              >
                                <span>{KIEM_DEM_STAGE_LABELS[key]}</span>
                                <span>{st.lyDoKhongApDung || "Miễn"}</span>
                              </div>
                            );
                          }
                          return (
                            <div
                              key={key}
                              className={`rounded-xl border p-2.5 space-y-1.5 ${
                                selectedStage === key
                                  ? "border-teal-400 bg-teal-50/40"
                                  : "border-slate-200 dark:border-white/10 bg-slate-50/60 dark:bg-white/[0.02]"
                              }`}
                            >
                              <div className="flex items-center justify-between text-xs font-bold text-slate-800 dark:text-white">
                                <span>{KIEM_DEM_STAGE_LABELS[key]}</span>
                                <span className="font-mono">
                                  {st.tongDat}/{st.slCanGiao}
                                </span>
                              </div>
                              <div className="flex items-start gap-1.5 text-[11.5px] font-semibold text-slate-700 dark:text-slate-200 leading-snug break-words">
                                <Factory className="w-3.5 h-3.5 shrink-0 mt-0.5 text-teal-600" />
                                <span>{st.tenXuong}</span>
                              </div>
                              <div className="flex items-center justify-between gap-2 pt-0.5">
                                <span
                                  className={`text-[10.5px] font-bold ${
                                    st.status === "du"
                                      ? "text-emerald-600"
                                      : st.status === "chot_du_co_loi"
                                        ? "text-sky-600"
                                        : st.status === "thieu_can_bu"
                                          ? "text-rose-600"
                                          : "text-amber-600"
                                  }`}
                                >
                                  {st.status === "du"
                                    ? "Đủ 100%"
                                    : st.status === "chot_du_co_loi"
                                      ? "Chốt có lỗi"
                                      : st.status === "thieu_can_bu"
                                        ? `Thiếu ${st.conThieu} cần bù`
                                        : "Chờ giao"}
                                </span>
                                <div className="flex items-center gap-1.5">
                                  {canEditPerm && st.records.some((r) => r.trangThai !== "da_huy") && (
                                    <button
                                      type="button"
                                      onClick={() => handleOpenEditLatestForStage(order, key)}
                                      className={`px-2 py-1 rounded-lg text-[11px] font-bold cursor-pointer inline-flex items-center gap-1 ${
                                        st.pendingRecountCount > 0
                                          ? "bg-indigo-600 text-white"
                                          : "bg-indigo-50 text-indigo-700 border border-indigo-200"
                                      }`}
                                    >
                                      <Edit3 className="w-3 h-3" />
                                      <span>{st.pendingRecountCount > 0 ? "Kiểm lại" : "Sửa SL"}</span>
                                    </button>
                                  )}
                                  {canAdd && (
                                    <button
                                      type="button"
                                      onClick={() => handleOpenReceive(order, key)}
                                      className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-bold cursor-pointer"
                                    >
                                      + Nhận
                                    </button>
                                  )}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {/* Row 5: Thanh thao tác 1 hàng gọn */}
                      <div className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-white/10">
                        {canEditPerm && order.allRecords.some((r) => r.trangThai !== "da_huy") && (
                          <button
                            type="button"
                            onClick={() =>
                              handleOpenEditLatestForStage(
                                order,
                                selectedStage === "all" ? undefined : selectedStage
                              )
                            }
                            className="flex-1 min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            Sửa kiểm đếm
                          </button>
                        )}
                        {canAdd && (
                          <button
                            type="button"
                            onClick={() => handleOpenReceive(order)}
                            className="flex-1 min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            Nhận Hàng
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleOpenHistory(order, "all")}
                          className="flex-1 min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-white/15 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                        >
                          <History className="w-3.5 h-3.5" />
                          Bằng chứng ({order.tongSoDotGiao})
                        </button>
                        <button
                          type="button"
                          onClick={() => handlePrintA4(order)}
                          className="min-h-[38px] px-3 py-2 rounded-xl border border-slate-200 dark:border-white/15 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                          aria-label="In phiếu A4"
                          title="In phiếu kiểm đếm A4"
                        >
                          <Printer className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </>
      )}

      {/* Phóng to ảnh SP & màu sắc khi nhân sự kiểm hàng */}
      <ImageLightbox
        src={zoomImg?.url || null}
        alt={zoomImg?.alt}
        badge={zoomImg?.badge}
        onClose={() => setZoomImg(null)}
      />

      {/* Modal Nhận Hàng & Ký Xác Nhận (Tạo mới / Chỉnh sửa sau khi kiểm đếm lại) */}
      <NhanHangGiaCongModal
        open={Boolean(activeReceiveOrder)}
        onClose={() => {
          setReceiveOrder(null);
          setQrPrefill(null);
          setEditingRecord(null);
        }}
        summary={activeReceiveOrder}
        initialStage={receiveStage}
        qrPrefill={qrPrefill}
        editRecord={editingRecord}
        currentUser={{
          maNV: user?.maNV,
          name: user?.name || "Nhân sự kiểm đếm",
        }}
        addRecord={addRecord}
        updateRecord={updateRecord}
        onSaved={async (savedInfo) => {
          if (
            !savedInfo ||
            !activeReceiveOrder ||
            !user ||
            savedInfo.isPendingRecount ||
            (savedInfo.conThieuSauDot > 0 && !savedInfo.chotHoanTat) ||
            savedInfo.tongLoiSauDot > 0
          ) {
            return;
          }
          const lc = activeReceiveOrder.lenhCat;
          const pcs = Array.isArray(lc.phanCong) ? lc.phanCong : [];
          const matchingPcs = savedInfo.pcId
            ? pcs.filter((p) => p.id === savedInfo.pcId)
            : pcs.filter((p) => {
                if (savedInfo.stage === "in_theu") return isInTheuStage(p);
                if (savedInfo.stage === "may_ao") {
                  return isMayStage(p) && getMayComponent(p) !== "quan";
                }
                return isMayStage(p) && getMayComponent(p) === "quan";
              });

          const readyPending = matchingPcs.filter(
            (p) => p.trangThaiCD !== "hoan_thanh" && sanSangChoCongDoan(lc, p)
          );
          if (readyPending.length === 0) return;

          let syncedCount = 0;
          for (const pc of readyPending) {
            const built = buildQrStagePatchAndRecord({
              lc,
              pc,
              user,
              action: "xac_nhan_nhan_hang",
              colors: buildDefaultStageReceiveItems(lc, pc),
              bangChungUrl: savedInfo.imgUrls[0],
            });
            if (!built.ok) continue;
            const ok = await capNhatCongDoan(lc.id, pc.id, built.patchData);
            if (ok) {
              syncedCount += 1;
              if (built.nextDsMau) {
                await suaLenhCat(lc.id, { dsMau: built.nextDsMau }, user);
              }
            }
          }
          if (syncedCount > 0) {
            toast.success(
              `Đã tự đồng bộ Hoàn thành khâu ${KIEM_DEM_STAGE_LABELS[savedInfo.stage]} lên Lệnh cắt ${lc.id}.`
            );
          }
        }}
      />

      {/* Modal Lịch Sử Bằng Chứng & In A4 */}
      <LichSuBangChungModal
        open={Boolean(activeHistoryOrder)}
        onClose={() => setHistoryOrder(null)}
        summary={activeHistoryOrder}
        initialFilter={historyStageFilter}
        canCreateRecord={canAdd}
        canEditRecord={canEditPerm}
        canCancelRecord={canCancel}
        currentUserName={user?.name || "Nhân sự kiểm đếm"}
        onOpenReceive={(stage) => {
          if (activeHistoryOrder) {
            handleOpenReceive(activeHistoryOrder, stage);
          }
        }}
        onEditRecord={(rec) => {
          if (activeHistoryOrder) {
            handleOpenEditRecord(activeHistoryOrder, rec);
          }
        }}
        onCancelRecord={(id, reason) =>
          cancelRecord(id, reason, user?.name || "Admin")
        }
      />
    </div>
  );
}
