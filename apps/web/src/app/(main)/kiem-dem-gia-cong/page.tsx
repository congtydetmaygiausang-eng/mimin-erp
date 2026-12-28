"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Cloud,
  CloudOff,
  Download,
  Factory,
  Filter,
  History,
  Layers,
  PackageCheck,
  Plus,
  Printer,
  RefreshCw,
  Search,
  ShieldAlert,
} from "lucide-react";
import * as XLSX from "xlsx";
import { toast } from "sonner";
import { useSession } from "@/components/session-provider";
import { StageQrScanButton } from "@/components/StageQrScanModal";
import { useLenhCat } from "@/lib/data/lenh-cat-store";
import { canCreate, canDelete } from "@/lib/permissions";
import {
  KIEM_DEM_STAGE_KEYS,
  KIEM_DEM_STAGE_LABELS,
  buildOrderKiemDemSummary,
  extractKyDoiSoat,
  summarizeByWorkshop,
  type KiemDemOrderSummary,
  type KiemDemOverallStatus,
  type KiemDemStageKey,
  type KiemDemStageSummary,
} from "@/lib/kiem-dem-gia-cong";
import { useKiemDemGiaCong } from "@/lib/use-kiem-dem-gia-cong";
import { generatePhieuKiemDemA4HTML } from "@/lib/phieu-kiem-dem-print";
import { NhanHangGiaCongModal } from "./components/NhanHangGiaCongModal";
import { LichSuBangChungModal } from "./components/LichSuBangChungModal";
import { ZaloQueueReviewTab } from "./components/ZaloQueueReviewTab";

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

function StageCell({
  stage,
  canAdd,
  onReceive,
  onHistory,
}: {
  stage: KiemDemStageSummary;
  canAdd: boolean;
  onReceive: () => void;
  onHistory: () => void;
}) {
  if (!stage.apDung) {
    return (
      <div className="rounded-lg border border-dashed border-slate-200 dark:border-white/10 bg-slate-50/60 dark:bg-white/[0.02] px-2.5 py-2 text-[11px] text-slate-400 dark:text-slate-500">
        {stage.lyDoKhongApDung || "Không áp dụng"}
      </div>
    );
  }

  const badge =
    stage.status === "du" ? (
      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
        <CheckCircle2 className="w-3 h-3" /> Đủ
      </span>
    ) : stage.status === "chot_du_co_loi" ? (
      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-700 dark:text-sky-300 text-[10px] font-bold">
        <ShieldAlert className="w-3 h-3" /> Chốt (lỗi)
      </span>
    ) : stage.status === "thieu_can_bu" ? (
      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-700 dark:text-rose-300 text-[10px] font-bold">
        <AlertTriangle className="w-3 h-3" /> Thiếu {stage.conThieu}
      </span>
    ) : (
      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[10px] font-bold">
        <Clock className="w-3 h-3" /> Chờ giao
      </span>
    );

  return (
    <div className="rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.02] p-2 space-y-1.5 min-w-[165px]">
      <div className="flex items-start justify-between gap-1.5">
        <span
          className="text-[11px] font-semibold text-slate-800 dark:text-slate-200 truncate max-w-[115px]"
          title={stage.tenXuong}
        >
          {stage.tenXuong}
        </span>
        {badge}
      </div>

      <div className="flex items-center justify-between text-[11px]">
        <span className="font-mono font-bold text-slate-900 dark:text-white">
          {stage.tongDat.toLocaleString("vi-VN")}/
          {stage.slCanGiao.toLocaleString("vi-VN")}
        </span>
        {stage.tongLoi > 0 && (
          <span className="text-rose-600 dark:text-rose-400 font-semibold">
            Lỗi: {stage.tongLoi}
          </span>
        )}
      </div>

      {/* Progress bar */}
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

      <div className="flex items-center justify-between gap-1 pt-0.5">
        <span className="text-[10px] text-slate-400">
          {stage.soDotGiao > 0
            ? `${stage.soDotGiao} đợt • ${formatShortDateTime(stage.lanGiaoCuoi)}`
            : "Chưa nhận"}
        </span>
        <div className="flex items-center gap-1">
          {stage.soDotGiao > 0 && (
            <button
              type="button"
              onClick={onHistory}
              title="Xem ảnh & chữ ký công đoạn này"
              className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-white/10 hover:bg-slate-200 dark:hover:bg-white/20 text-[10px] font-medium text-slate-700 dark:text-slate-200"
            >
              Ảnh ({stage.soDotGiao})
            </button>
          )}
          {canAdd && (
            <button
              type="button"
              onClick={onReceive}
              className="px-1.5 py-0.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-semibold"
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
        <div className="text-[11px] text-slate-500 dark:text-slate-400">{detail}</div>
      </div>
    );
  }
  if (status === "hoan_tat_co_loi") {
    return (
      <div className="space-y-1">
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-700 dark:text-sky-300 text-xs font-bold">
          <ShieldAlert className="w-3.5 h-3.5" /> Hoàn tất (lỗi)
        </span>
        <div className="text-[11px] text-slate-500 dark:text-slate-400">{detail}</div>
      </div>
    );
  }
  if (status === "dang_giao_thieu") {
    return (
      <div className="space-y-1">
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-700 dark:text-rose-300 text-xs font-bold">
          <AlertTriangle className="w-3.5 h-3.5" /> Thiếu / Lệch pha
        </span>
        <div className="text-[11px] text-rose-600 dark:text-rose-400 font-medium">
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
      <div className="text-[11px] text-slate-500 dark:text-slate-400">{detail}</div>
    </div>
  );
}

export default function KiemDemGiaCongPage() {
  const { user } = useSession();
  const { dsLenhCat } = useLenhCat();
  const { records, loading, storageMode, refresh, addRecord, cancelRecord } =
    useKiemDemGiaCong();

  const canAdd = canCreate(user?.role, "kiem-dem-gia-cong");
  const canCancel = canDelete(user?.role, "kiem-dem-gia-cong");

  const [search, setSearch] = useState<string>("");
  const [selectedMonth, setSelectedMonth] = useState<string>("all");
  const [selectedWorkshop, setSelectedWorkshop] = useState<string>("all");
  const [selectedStatus, setSelectedStatus] = useState<string>("all");
  const [showWorkshopSummary, setShowWorkshopSummary] = useState<boolean>(true);

  // Modals
  const [receiveOrder, setReceiveOrder] = useState<KiemDemOrderSummary | null>(
    null
  );
  const [receiveStage, setReceiveStage] = useState<KiemDemStageKey | undefined>(
    undefined
  );
  const [historyOrder, setHistoryOrder] = useState<KiemDemOrderSummary | null>(
    null
  );
  const [historyStageFilter, setHistoryStageFilter] = useState<
    "all" | KiemDemStageKey
  >("all");
  const [activeViewTab, setActiveViewTab] = useState<"kiem_dem" | "zalo_queue">("kiem_dem");
  const [zaloPendingCount, setZaloPendingCount] = useState(0);

  // Tổng hợp danh sách kiểm đếm cho tất cả lệnh cắt đang chạy / hoàn thành
  const allSummaries = useMemo(() => {
    const activeOrders = (dsLenhCat || []).filter(
      (lc) => lc.trangThai !== "Nhap"
    );
    const list = activeOrders.map((lc) => buildOrderKiemDemSummary(lc, records));
    return list.sort((a, b) => {
      const dateCmp = String(b.ngayTao || "").localeCompare(
        String(a.ngayTao || "")
      );
      if (dateCmp !== 0) return dateCmp;
      return b.lenhCatId.localeCompare(a.lenhCatId);
    });
  }, [dsLenhCat, records]);

  // Tập tháng để lọc đối soát cuối tháng
  const monthOptions = useMemo(() => {
    const set = new Set<string>();
    for (const s of allSummaries) {
      if (s.ngayTao) set.add(extractKyDoiSoat(s.ngayTao));
      for (const k of s.kyLienQuan) set.add(k);
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [allSummaries]);

  // Tập xưởng gia công để lọc
  const workshopOptions = useMemo(() => {
    const set = new Set<string>();
    for (const s of allSummaries) {
      for (const key of KIEM_DEM_STAGE_KEYS) {
        const st = s.stages[key];
        if (st.apDung && st.tenXuong && !st.tenXuong.startsWith("Chưa gán")) {
          set.add(st.tenXuong);
        }
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, "vi"));
  }, [allSummaries]);

  const filteredSummaries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allSummaries.filter((s) => {
      if (selectedMonth !== "all") {
        const inOrderMonth = extractKyDoiSoat(s.ngayTao) === selectedMonth;
        const inDeliveryMonth = s.kyLienQuan.includes(selectedMonth);
        if (!inOrderMonth && !inDeliveryMonth) return false;
      }

      if (selectedStatus !== "all" && s.overallStatus !== selectedStatus) {
        return false;
      }

      if (selectedWorkshop !== "all") {
        const matchesWs = KIEM_DEM_STAGE_KEYS.some(
          (k) => s.stages[k].apDung && s.stages[k].tenXuong === selectedWorkshop
        );
        if (!matchesWs) return false;
      }

      if (q) {
        const haystack = [
          s.lenhCatId,
          s.maSP,
          s.tenSP,
          s.stages.may_ao.tenXuong,
          s.stages.may_quan.tenXuong,
          s.stages.in_theu.tenXuong,
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }

      return true;
    });
  }, [
    allSummaries,
    selectedMonth,
    selectedStatus,
    selectedWorkshop,
    search,
  ]);

  const workshopStats = useMemo(
    () => summarizeByWorkshop(filteredSummaries),
    [filteredSummaries]
  );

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
    return { total, du, thieu, chuaGiao };
  }, [filteredSummaries]);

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
    setReceiveOrder(order);
    setReceiveStage(stage);
  };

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

    const wsRows = workshopStats.map((w, idx) => ({
      STT: idx + 1,
      "Xưởng Gia Công": w.tenXuong,
      "Tổng Số Mã Tham Gia": w.tongSoMaThamGia,
      "Số Mã Giao Đủ": w.tongMaGiaoDu,
      "Số Mã Còn Thiếu": w.tongMaConThieu,
      "May Áo (Mã Đủ/Tổng)": `${w.soMaMayAoDu}/${w.soMaMayAo}`,
      "SL May Áo Đạt/Cần": `${w.slMayAoDat}/${w.slMayAoCan}`,
      "May Quần (Mã Đủ/Tổng)": `${w.soMaMayQuanDu}/${w.soMaMayQuan}`,
      "SL May Quần Đạt/Cần": `${w.slMayQuanDat}/${w.slMayQuanCan}`,
      "In/Thêu (Mã Đủ/Tổng)": `${w.soMaInTheuDu}/${w.soMaInTheu}`,
      "SL In/Thêu Đạt/Cần": `${w.slInTheuDat}/${w.slInTheuCan}`,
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
      XLSX.utils.json_to_sheet(wsRows),
      "TongHopTheoXuong"
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(historyRows),
      "NhatKyGiaoNhan"
    );

    const fileSuffix = selectedMonth === "all" ? "tat_ca_ky" : selectedMonth;
    XLSX.writeFile(wb, `Doi_soat_kiem_dem_gia_cong_${fileSuffix}.xlsx`);
    toast.success("Đã xuất file Excel đối soát kiểm đếm gia công.");
  };

  return (
    <div className="p-3 sm:p-5 md:p-6 space-y-5 max-w-[1600px] mx-auto">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2.5">
              <span className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-sm">
                <PackageCheck className="w-5 h-5" />
              </span>
              Kiểm Đếm Hàng Gia Công
            </h1>
            {storageMode === "table" ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                <Cloud className="w-3 h-3" /> Supabase Realtime
              </span>
            ) : storageMode === "fallback_cloud" ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-sky-500/15 text-sky-700 dark:text-sky-300">
                <Cloud className="w-3 h-3" /> Cloud Sync
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-500/15 text-amber-700 dark:text-amber-300">
                <CloudOff className="w-3 h-3" /> Offline Local
              </span>
            )}
          </div>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
            Đối soát giao nhận từng đợt giữa{" "}
            <strong>May Áo • May Quần • In/Thêu</strong>, lưu ảnh chụp thực tế &
            chữ ký 2 bên theo từng mã lệnh cắt.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <StageQrScanButton scope="all" label="Quét QR Nhận Hàng" />
          <button
            type="button"
            onClick={() =>
              setActiveViewTab((prev) => (prev === "kiem_dem" ? "zalo_queue" : "kiem_dem"))
            }
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-bold rounded-xl border transition-colors ${
              activeViewTab === "zalo_queue"
                ? "bg-sky-600 text-white border-sky-600 shadow-sm"
                : "bg-white dark:bg-white/[0.04] text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-500/30 hover:bg-sky-50"
            }`}
          >
            Phiếu Từ Zalo OA
            {zaloPendingCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-black">
                {zaloPendingCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => refresh()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-medium rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-white/[0.04] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/10 transition-colors"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
            Làm mới
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm transition-colors"
          >
            <Download className="w-4 h-4" />
            Xuất Excel Đối Soát
          </button>
        </div>
      </div>

      {activeViewTab === "zalo_queue" ? (
        <ZaloQueueReviewTab
          onApprovedRecord={addRecord}
          onPendingCountChange={setZaloPendingCount}
        />
      ) : (
      <>
      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => setSelectedStatus("all")}
          className={`text-left rounded-2xl border p-3.5 sm:p-4 transition-all ${
            selectedStatus === "all"
              ? "border-slate-400 dark:border-white/30 bg-white dark:bg-white/[0.05] shadow-sm"
              : "border-slate-200 dark:border-white/10 bg-white/80 dark:bg-white/[0.03]"
          }`}
        >
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Tổng mã theo dõi</span>
            <Layers className="w-4 h-4 text-slate-400" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 dark:text-white mt-1.5">
            {kpi.total}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Từ Lệnh cắt đang SX & hoàn thành
          </div>
        </button>

        <button
          type="button"
          onClick={() => setSelectedStatus("du_toan_bo")}
          className={`text-left rounded-2xl border p-3.5 sm:p-4 transition-all ${
            selectedStatus === "du_toan_bo"
              ? "border-emerald-500 bg-emerald-50/70 dark:bg-emerald-500/10 shadow-sm"
              : "border-slate-200 dark:border-white/10 bg-white/80 dark:bg-white/[0.03]"
          }`}
        >
          <div className="flex items-center justify-between text-xs text-emerald-700 dark:text-emerald-400 font-medium">
            <span>Đã giao đủ 100%</span>
            <CheckCircle2 className="w-4 h-4" />
          </div>
          <div className="text-2xl font-extrabold text-emerald-700 dark:text-emerald-300 mt-1.5">
            {kpi.du}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Đủ cả Áo, Quần & In/Thêu
          </div>
        </button>

        <button
          type="button"
          onClick={() => setSelectedStatus("dang_giao_thieu")}
          className={`text-left rounded-2xl border p-3.5 sm:p-4 transition-all ${
            selectedStatus === "dang_giao_thieu"
              ? "border-rose-500 bg-rose-50/70 dark:bg-rose-500/10 shadow-sm"
              : "border-slate-200 dark:border-white/10 bg-white/80 dark:bg-white/[0.03]"
          }`}
        >
          <div className="flex items-center justify-between text-xs text-rose-700 dark:text-rose-400 font-medium">
            <span>Đang thiếu / Lệch pha</span>
            <AlertTriangle className="w-4 h-4" />
          </div>
          <div className="text-2xl font-extrabold text-rose-600 dark:text-rose-400 mt-1.5">
            {kpi.thieu}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Cần xưởng giao bù hoặc khớp pha
          </div>
        </button>

        <button
          type="button"
          onClick={() => setSelectedStatus("chua_giao")}
          className={`text-left rounded-2xl border p-3.5 sm:p-4 transition-all ${
            selectedStatus === "chua_giao"
              ? "border-amber-500 bg-amber-50/70 dark:bg-amber-500/10 shadow-sm"
              : "border-slate-200 dark:border-white/10 bg-white/80 dark:bg-white/[0.03]"
          }`}
        >
          <div className="flex items-center justify-between text-xs text-amber-700 dark:text-amber-400 font-medium">
            <span>Chưa giao đợt nào</span>
            <Clock className="w-4 h-4" />
          </div>
          <div className="text-2xl font-extrabold text-amber-600 dark:text-amber-400 mt-1.5">
            {kpi.chuaGiao}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Chờ xưởng giao đợt đầu tiên
          </div>
        </button>
      </div>

      {/* Bộ lọc */}
      <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.03] p-3.5 flex flex-col md:flex-row md:items-center gap-2.5">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm Mã SP (M04, M274...), Lệnh cắt, tên sản phẩm hoặc tên xưởng..."
            className="w-full pl-9 pr-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50/70 dark:bg-[#11161d] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
          />
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5">
            <Filter className="w-3.5 h-3.5 text-slate-400 hidden sm:block" />
            <select
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              aria-label="Lọc theo tháng đối soát"
              className="w-full sm:w-auto px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#11161d] text-slate-800 dark:text-slate-200"
            >
              <option value="all">Tất cả tháng</option>
              {monthOptions.map((m) => (
                <option key={m} value={m}>
                  {formatKyLabel(m)}
                </option>
              ))}
            </select>
          </div>

          <select
            value={selectedWorkshop}
            onChange={(e) => setSelectedWorkshop(e.target.value)}
            aria-label="Lọc theo xưởng gia công"
            className="w-full sm:w-auto px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#11161d] text-slate-800 dark:text-slate-200"
          >
            <option value="all">Tất cả xưởng ({workshopOptions.length})</option>
            {workshopOptions.map((w) => (
              <option key={w} value={w}>
                {w}
              </option>
            ))}
          </select>

          <select
            value={selectedStatus}
            onChange={(e) => setSelectedStatus(e.target.value)}
            aria-label="Lọc theo trạng thái đối soát"
            className="col-span-2 sm:w-auto px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#11161d] text-slate-800 dark:text-slate-200"
          >
            <option value="all">Tất cả trạng thái</option>
            <option value="dang_giao_thieu">Đang thiếu / Lệch pha</option>
            <option value="chua_giao">Chưa giao đợt nào</option>
            <option value="du_toan_bo">Đã giao đủ toàn bộ</option>
            <option value="hoan_tat_co_loi">Hoàn tất có lỗi</option>
          </select>
        </div>
      </div>

      {/* Bảng Tổng hợp Cuối tháng theo Từng Xưởng (Collapsible) */}
      <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.03] overflow-hidden">
        <button
          type="button"
          onClick={() => setShowWorkshopSummary((prev) => !prev)}
          className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-slate-50/80 dark:hover:bg-white/[0.03] transition-colors"
        >
          <div className="flex items-center gap-2">
            <Factory className="w-4 h-4 text-emerald-600" />
            <span className="text-sm font-bold text-slate-900 dark:text-white">
              Bảng Đối Soát Theo Từng Xưởng Gia Công ({workshopStats.length} xưởng)
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400 hidden sm:inline">
              — Bấm vào tên xưởng để lọc danh sách mã hàng bên dưới
            </span>
          </div>
          {showWorkshopSummary ? (
            <ChevronUp className="w-4 h-4 text-slate-400" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-400" />
          )}
        </button>

        {showWorkshopSummary && (
          <div className="border-t border-slate-200 dark:border-white/10 overflow-x-auto">
            {workshopStats.length === 0 ? (
              <div className="p-4 text-xs text-slate-500 text-center">
                Chưa có dữ liệu phân công xưởng gia công trong bộ lọc này.
              </div>
            ) : (
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-white/[0.03] text-slate-600 dark:text-slate-400">
                  <tr>
                    <th className="px-3 py-2.5 text-left font-semibold">Xưởng Gia Công</th>
                    <th className="px-3 py-2.5 text-center font-semibold">Số Mã</th>
                    <th className="px-3 py-2.5 text-left font-semibold">May Áo</th>
                    <th className="px-3 py-2.5 text-left font-semibold">May Quần</th>
                    <th className="px-3 py-2.5 text-left font-semibold">In / Thêu</th>
                    <th className="px-3 py-2.5 text-center font-semibold">Mã Đủ / Thiếu</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                  {workshopStats.map((w) => (
                    <tr
                      key={w.tenXuong}
                      onClick={() =>
                        setSelectedWorkshop((prev) =>
                          prev === w.tenXuong ? "all" : w.tenXuong
                        )
                      }
                      className={`cursor-pointer transition-colors ${
                        selectedWorkshop === w.tenXuong
                          ? "bg-emerald-50/70 dark:bg-emerald-500/10"
                          : "hover:bg-slate-50/70 dark:hover:bg-white/[0.02]"
                      }`}
                    >
                      <td className="px-3 py-2.5 font-semibold text-slate-900 dark:text-white">
                        {w.tenXuong}
                      </td>
                      <td className="px-3 py-2.5 text-center font-bold text-slate-700 dark:text-slate-200">
                        {w.tongSoMaThamGia}
                      </td>
                      <td className="px-3 py-2.5">
                        {w.soMaMayAo > 0 ? (
                          <span>
                            <strong>{w.soMaMayAoDu}/{w.soMaMayAo}</strong> mã •{" "}
                            <span className="font-mono">
                              {w.slMayAoDat.toLocaleString("vi-VN")}/
                              {w.slMayAoCan.toLocaleString("vi-VN")}
                            </span>
                            {w.slMayAoLoi > 0 && (
                              <span className="text-rose-500 ml-1">({w.slMayAoLoi} lỗi)</span>
                            )}
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        {w.soMaMayQuan > 0 ? (
                          <span>
                            <strong>{w.soMaMayQuanDu}/{w.soMaMayQuan}</strong> mã •{" "}
                            <span className="font-mono">
                              {w.slMayQuanDat.toLocaleString("vi-VN")}/
                              {w.slMayQuanCan.toLocaleString("vi-VN")}
                            </span>
                            {w.slMayQuanLoi > 0 && (
                              <span className="text-rose-500 ml-1">({w.slMayQuanLoi} lỗi)</span>
                            )}
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        {w.soMaInTheu > 0 ? (
                          <span>
                            <strong>{w.soMaInTheuDu}/{w.soMaInTheu}</strong> mã •{" "}
                            <span className="font-mono">
                              {w.slInTheuDat.toLocaleString("vi-VN")}/
                              {w.slInTheuCan.toLocaleString("vi-VN")}
                            </span>
                            {w.slInTheuLoi > 0 && (
                              <span className="text-rose-500 ml-1">({w.slInTheuLoi} lỗi)</span>
                            )}
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-center whitespace-nowrap">
                        <span className="text-emerald-600 dark:text-emerald-400 font-bold">
                          {w.tongMaGiaoDu} đủ
                        </span>
                        <span className="mx-1 text-slate-300">/</span>
                        <span
                          className={`font-bold ${
                            w.tongMaConThieu > 0
                              ? "text-rose-600 dark:text-rose-400"
                              : "text-slate-400"
                          }`}
                        >
                          {w.tongMaConThieu} thiếu
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>

      {/* Danh sách Mã hàng & 3 Đầu mối gia công */}
      {filteredSummaries.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-white/15 py-12 text-center text-sm text-slate-500 dark:text-slate-400">
          Không tìm thấy mã hàng gia công nào khớp với bộ lọc hiện tại.
        </div>
      ) : (
        <>
          {/* Desktop Table */}
          <div className="hidden lg:block rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.03] overflow-x-auto shadow-sm">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-white/[0.04] text-xs uppercase tracking-wider text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-white/10">
                <tr>
                  <th className="px-3 py-3 text-center w-10">#</th>
                  <th className="px-3 py-3 text-left min-w-[200px]">Mã SP & Lệnh Cắt</th>
                  <th className="px-3 py-3 text-left min-w-[125px]">SL Cần Giao</th>
                  <th className="px-3 py-3 text-left">Gia Công May Áo</th>
                  <th className="px-3 py-3 text-left">Gia Công May Quần</th>
                  <th className="px-3 py-3 text-left">Gia Công In / Thêu</th>
                  <th className="px-3 py-3 text-left min-w-[155px]">Đối Soát Cuối</th>
                  <th className="px-3 py-3 text-right min-w-[155px]">Thao Tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                {filteredSummaries.map((order, idx) => (
                  <tr
                    key={order.lenhCatId}
                    className="hover:bg-slate-50/70 dark:hover:bg-white/[0.02] transition-colors align-top"
                  >
                    <td className="px-3 py-3.5 text-center text-xs text-slate-400 font-medium">
                      {idx + 1}
                    </td>
                    <td className="px-3 py-3.5">
                      <div className="flex items-start gap-2.5">
                        {order.hinhAnh ? (
                          <img
                            src={order.hinhAnh}
                            alt={order.maSP}
                            className="w-10 h-10 rounded-lg object-cover border border-slate-200 dark:border-white/10 shrink-0"
                          />
                        ) : (
                          <div className="w-10 h-10 rounded-lg bg-slate-100 dark:bg-white/10 flex items-center justify-center text-[10px] font-bold text-slate-500 shrink-0">
                            {order.maSP.slice(0, 4)}
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-bold text-slate-900 dark:text-white">
                              {order.maSP}
                            </span>
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-white/10 text-slate-600 dark:text-slate-300 font-medium">
                              {order.loaiSPLabel}
                            </span>
                          </div>
                          <div
                            className="text-xs text-slate-600 dark:text-slate-300 truncate max-w-[200px]"
                            title={order.tenSP}
                          >
                            {order.tenSP}
                          </div>
                          <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                            {order.lenhCatId}
                          </div>
                        </div>
                      </div>
                    </td>

                    <td className="px-3 py-3.5">
                      <div className="font-bold text-slate-900 dark:text-white">
                        {order.slCanGiao.toLocaleString("vi-VN")} SP
                      </div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {order.nguonSL === "cat_thuc_te"
                          ? `Cắt TT (${order.slDuKien} DK)`
                          : "Theo SL Dự kiến"}
                      </div>
                      {order.tiLeSize && (
                        <div className="text-[10px] font-mono text-slate-500 mt-0.5">
                          Size: {order.tiLeSize}
                        </div>
                      )}
                    </td>

                    <td className="px-3 py-3">
                      <StageCell
                        stage={order.stages.may_ao}
                        canAdd={canAdd}
                        onReceive={() => handleOpenReceive(order, "may_ao")}
                        onHistory={() => handleOpenHistory(order, "may_ao")}
                      />
                    </td>

                    <td className="px-3 py-3">
                      <StageCell
                        stage={order.stages.may_quan}
                        canAdd={canAdd}
                        onReceive={() => handleOpenReceive(order, "may_quan")}
                        onHistory={() => handleOpenHistory(order, "may_quan")}
                      />
                    </td>

                    <td className="px-3 py-3">
                      <StageCell
                        stage={order.stages.in_theu}
                        canAdd={canAdd}
                        onReceive={() => handleOpenReceive(order, "in_theu")}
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
                        {canAdd && (
                          <button
                            type="button"
                            onClick={() => handleOpenReceive(order)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-sm"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            Nhận hàng
                          </button>
                        )}
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleOpenHistory(order, "all")}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 dark:border-white/15 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10"
                          >
                            <History className="w-3 h-3" />
                            Bằng chứng ({order.tongSoDotGiao})
                          </button>
                          <button
                            type="button"
                            onClick={() => handlePrintA4(order)}
                            title="In phiếu kiểm đếm A4"
                            className="p-1.5 rounded-lg border border-slate-200 dark:border-white/15 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10"
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile WPA Card List */}
          <div className="lg:hidden space-y-3">
            {filteredSummaries.map((order) => (
              <div
                key={order.lenhCatId}
                className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.03] p-3.5 space-y-3 shadow-sm"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5 min-w-0">
                    {order.hinhAnh ? (
                      <img
                        src={order.hinhAnh}
                        alt={order.maSP}
                        className="w-11 h-11 rounded-xl object-cover border border-slate-200 dark:border-white/10 shrink-0"
                      />
                    ) : (
                      <div className="w-11 h-11 rounded-xl bg-slate-100 dark:bg-white/10 flex items-center justify-center text-xs font-bold text-slate-500 shrink-0">
                        {order.maSP.slice(0, 4)}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-bold text-slate-900 dark:text-white">
                          {order.maSP}
                        </span>
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-white/10 text-slate-600 dark:text-slate-300">
                          {order.loaiSPLabel}
                        </span>
                      </div>
                      <div className="text-xs text-slate-600 dark:text-slate-300 truncate">
                        {order.tenSP}
                      </div>
                      <div className="text-[11px] font-mono text-slate-400">
                        {order.lenhCatId} • Cần:{" "}
                        <strong className="text-slate-700 dark:text-slate-200">
                          {order.slCanGiao}
                        </strong>{" "}
                        SP ({order.nguonSL === "cat_thuc_te" ? "Cắt TT" : "DK"})
                      </div>
                    </div>
                  </div>
                </div>

                <OverallBadge
                  status={order.overallStatus}
                  detail={order.overallDetail}
                />

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {KIEM_DEM_STAGE_KEYS.map((key) => {
                    const st = order.stages[key];
                    if (!st.apDung) {
                      return (
                        <div
                          key={key}
                          className="rounded-lg border border-dashed border-slate-200 dark:border-white/10 px-2.5 py-1.5 text-[11px] text-slate-400 flex items-center justify-between"
                        >
                          <span>{KIEM_DEM_STAGE_LABELS[key]}</span>
                          <span>{st.lyDoKhongApDung || "Miễn"}</span>
                        </div>
                      );
                    }
                    return (
                      <div
                        key={key}
                        className="rounded-lg border border-slate-200 dark:border-white/10 p-2.5 space-y-1 bg-slate-50/60 dark:bg-white/[0.02]"
                      >
                        <div className="flex items-center justify-between text-xs font-bold text-slate-800 dark:text-white">
                          <span>{KIEM_DEM_STAGE_LABELS[key]}</span>
                          <span className="font-mono">
                            {st.tongDat}/{st.slCanGiao}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {st.tenXuong}
                        </div>
                        <div className="flex items-center justify-between pt-1">
                          <span
                            className={`text-[10px] font-semibold ${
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
                                  : "Chưa giao"}
                          </span>
                          {canAdd && (
                            <button
                              type="button"
                              onClick={() => handleOpenReceive(order, key)}
                              className="px-2 py-0.5 rounded bg-emerald-600 text-white text-[11px] font-semibold"
                            >
                              + Nhận
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-white/10">
                  <button
                    type="button"
                    onClick={() => handleOpenHistory(order, "all")}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-white/15 text-xs font-semibold text-slate-700 dark:text-slate-200"
                  >
                    <History className="w-3.5 h-3.5" />
                    Bằng chứng ({order.tongSoDotGiao})
                  </button>
                  <button
                    type="button"
                    onClick={() => handlePrintA4(order)}
                    className="px-3 py-2 rounded-xl border border-slate-200 dark:border-white/15 text-xs font-semibold text-slate-700 dark:text-slate-200"
                    aria-label="In phiếu A4"
                  >
                    <Printer className="w-4 h-4" />
                  </button>
                  {canAdd && (
                    <button
                      type="button"
                      onClick={() => handleOpenReceive(order)}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Nhận Hàng
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </>
      )}
      </>
      )}

      {/* Modal Nhận Hàng & Ký Xác Nhận */}
      <NhanHangGiaCongModal
        open={Boolean(activeReceiveOrder)}
        onClose={() => setReceiveOrder(null)}
        summary={activeReceiveOrder}
        initialStage={receiveStage}
        currentUser={{
          maNV: user?.maNV,
          name: user?.name || "Nhân sự kiểm đếm",
        }}
        addRecord={addRecord}
      />

      {/* Modal Lịch Sử Bằng Chứng & In A4 */}
      <LichSuBangChungModal
        open={Boolean(activeHistoryOrder)}
        onClose={() => setHistoryOrder(null)}
        summary={activeHistoryOrder}
        initialFilter={historyStageFilter}
        canCreateRecord={canAdd}
        canCancelRecord={canCancel}
        currentUserName={user?.name || "Nhân sự kiểm đếm"}
        onOpenReceive={(stage) => {
          if (activeHistoryOrder) {
            handleOpenReceive(activeHistoryOrder, stage);
          }
        }}
        onCancelRecord={(id, reason) =>
          cancelRecord(id, reason, user?.name || "Admin")
        }
      />
    </div>
  );
}
