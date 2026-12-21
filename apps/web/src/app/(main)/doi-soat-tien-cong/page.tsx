"use client";

// ============ ĐỐI SOÁT TIỀN CÔNG GIA CÔNG THEO THÁNG ============
// Kết nối trực tiếp dữ liệu thật từ Lệnh cắt, Danh sách xưởng gia công,
// Phiếu kiểm đếm gia công và Sổ quỹ Thu Chi (tạm ứng gia công):
// - Chỉ chốt công nợ các lệnh đã hoàn thành đến bước Đóng gói / Nhập kho thành công
//   và giao hàng về công ty từ đầu tháng đến cuối tháng (01 -> 28/29/30/31).
// - Ngày phát lương gia công: ngày 10 của tháng kế tiếp.
// - Thành tiền = Đơn giá × Tổng SL (tách rõ May áo / May quần / In-Thêu).

import { Fragment, useState, useMemo, useEffect, useCallback, useRef, Suspense } from "react";
import {
  Wallet2,
  TrendingDown,
  AlertTriangle,
  CheckCircle2,
  Clock,
  BarChart3,
  Calendar,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Wallet,
  Search,
  Download,
  Building2,
  PackageCheck,
  Eye,
  X,
  Loader2,
  RefreshCw,
  Printer,
  List,
  Layers,
} from "lucide-react";
import { toast } from "sonner";
import ImageLightbox from "@/components/ui/ImageLightbox";
import { supabase, isSupabaseEnabled } from "@/lib/supabase/client";
import { useLenhCat } from "@/lib/data/lenh-cat-store";
import { useDoiTac } from "@/lib/data/doi-tac-store";
import { DOI_TAC_GIA_CONG } from "@/lib/doi-tac-gia-cong";
import { mergeOutsourcePartners, normalizeSearchText } from "@/lib/assignee-search";
import { useKiemDemGiaCong } from "@/lib/use-kiem-dem-gia-cong";
import {
  getDanhSachThuChi,
  syncFromSupabase as syncThuChiFromSupabase,
  type GiaoDichThuChi,
} from "@/lib/data/thu-chi";
import { formatVND } from "@/lib/data/real-data";
import {
  buildMonthlyOutsourceReconciliation,
  collectAvailablePayrollMonths,
  shiftPayrollMonth,
  type GiaCongStageCategory,
  type WorkshopPayrollSummary,
} from "@/lib/doi-soat-gia-cong";
import {
  exportMonthlyOutsourceExcel,
  formatPhoneVN,
  openWorkshopPayrollPrintWindow,
} from "@/lib/doi-soat-gia-cong-export";
import { WorkshopDetailModal } from "./components/WorkshopDetailModal";
import { OutsourceDashboardCharts } from "./components/OutsourceDashboardCharts";
import {
  OrderThumbButton,
  WorkshopOrdersSubTable,
  buildOrderGallery,
  type ZoomPreviewState,
} from "./components/OutsourceOrderRowCells";

type StageFilter = "all" | GiaCongStageCategory;
type TableViewMode = "by_workshop" | "by_order";

function getCurrentMonthKy(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

export default function DoiSoatTienCongPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-sm opacity-60">Đang tải…</div>}>
      <DoiSoatTienCongContent />
    </Suspense>
  );
}

function DoiSoatTienCongContent() {
  // Real data stores cho đối soát gia công
  const { dsLenhCat, loading: loadingLenhCat, refreshLenhCat } = useLenhCat();
  const { list: dbPartners, deletedCodes, loading: loadingPartners } = useDoiTac();
  const { records: kiemDemRecords, loading: loadingKiemDem, refresh: refreshKiemDem } = useKiemDemGiaCong();
  const [thuChiList, setThuChiList] = useState<GiaoDichThuChi[]>([]);
  const [loadingThuChi, setLoadingThuChi] = useState(false);

  // Trạng thái Realtime & đồng bộ đa bảng
  const [realtimeStatus, setRealtimeStatus] = useState<"connecting" | "live" | "offline">("connecting");
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);
  const [isSyncingManual, setIsSyncingManual] = useState(false);
  const [showCharts, setShowCharts] = useState(true);
  const lastSyncMsRef = useRef(0);

  // Kỳ đối soát tháng
  const [selectedKy, setSelectedKy] = useState<string>(() => getCurrentMonthKy());
  const [stageFilter, setStageFilter] = useState<StageFilter>("all");
  const [createdMonthOnly, setCreatedMonthOnly] = useState(false);
  const [onlyActiveWorkshops, setOnlyActiveWorkshops] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedWorkshopMa, setSelectedWorkshopMa] = useState<string | null>(null);
  const [tableViewMode, setTableViewMode] = useState<TableViewMode>("by_workshop");
  const [expandedWorkshops, setExpandedWorkshops] = useState<Set<string>>(() => new Set());
  const [zoomImage, setZoomImage] = useState<ZoomPreviewState | null>(null);

  const toggleWorkshopExpanded = useCallback((maXuong: string) => {
    setExpandedWorkshops((prev) => {
      const next = new Set(prev);
      if (next.has(maXuong)) next.delete(maXuong);
      else next.add(maXuong);
      return next;
    });
  }, []);

  const syncAllSources = useCallback(
    async (options?: { force?: boolean; showToast?: boolean }) => {
      const nowMs = Date.now();
      if (!options?.force && nowMs - lastSyncMsRef.current < 5_000) return;
      lastSyncMsRef.current = nowMs;
      if (options?.showToast) setIsSyncingManual(true);
      setLoadingThuChi(true);
      try {
        await Promise.allSettled([
          refreshLenhCat(),
          refreshKiemDem(),
          syncThuChiFromSupabase().then((res) => {
            if (Array.isArray(res.data)) {
              setThuChiList(res.data);
            }
          }),
        ]);
        setLastSyncedAt(new Date());
        if (options?.showToast) {
          toast.success("Đã đồng bộ dữ liệu đối soát mới nhất!");
        }
      } finally {
        setLoadingThuChi(false);
        if (options?.showToast) setIsSyncingManual(false);
      }
    },
    [refreshLenhCat, refreshKiemDem]
  );

  // Khởi tạo dữ liệu Thu Chi & lắng nghe Realtime đa bảng (lenh_cat, thu_chi_noi_bo, kiem_dem_gia_cong, nha_cung_cap)
  useEffect(() => {
    setThuChiList(getDanhSachThuChi());
    void syncAllSources({ force: true });

    let active = true;
    let debounceLenhCat: ReturnType<typeof setTimeout> | null = null;
    let debounceThuChi: ReturnType<typeof setTimeout> | null = null;
    let debounceKiemDem: ReturnType<typeof setTimeout> | null = null;

    const refreshThuChiNow = () => {
      if (debounceThuChi) clearTimeout(debounceThuChi);
      debounceThuChi = setTimeout(() => {
        if (!active) return;
        setThuChiList(getDanhSachThuChi());
        void syncThuChiFromSupabase()
          .then((res) => {
            if (active && Array.isArray(res.data)) {
              setThuChiList(res.data);
              setLastSyncedAt(new Date());
            }
          })
          .catch(() => undefined);
      }, 250);
    };

    const scheduleLenhCat = () => {
      if (debounceLenhCat) clearTimeout(debounceLenhCat);
      debounceLenhCat = setTimeout(() => {
        if (!active) return;
        void refreshLenhCat().then(() => {
          if (active) setLastSyncedAt(new Date());
        });
      }, 300);
    };

    const scheduleKiemDem = () => {
      if (debounceKiemDem) clearTimeout(debounceKiemDem);
      debounceKiemDem = setTimeout(() => {
        if (!active) return;
        void refreshKiemDem().then(() => {
          if (active) setLastSyncedAt(new Date());
        });
      }, 300);
    };

    const onLocalThuChi = () => refreshThuChiNow();
    const onStorage = (ev: StorageEvent) => {
      if (!ev.key) return;
      if (ev.key === "mimin_thu_chi_noi_bo") refreshThuChiNow();
      else if (ev.key === "mimin_lenh_cat_v4") scheduleLenhCat();
      else if (ev.key === "mimin_kiem_dem_gia_cong_v1") scheduleKiemDem();
    };
    const onResume = () => {
      if (document.visibilityState === "visible") {
        void syncAllSources({ force: false });
      }
    };

    window.addEventListener("mimin_thu_chi_updated", onLocalThuChi);
    window.addEventListener("storage", onStorage);
    window.addEventListener("focus", onResume);
    window.addEventListener("online", onResume);
    window.addEventListener("mimin:pwa-resume", onResume);
    document.addEventListener("visibilitychange", onResume);

    // Đồng bộ an toàn mỗi 45 giây khi tab đang mở (chống rớt WebSocket im lặng)
    const intervalId = setInterval(() => {
      if (document.visibilityState === "visible") {
        void syncAllSources({ force: false });
      }
    }, 45_000);

    let channel: ReturnType<NonNullable<typeof supabase>["channel"]> | null = null;
    if (isSupabaseEnabled && supabase) {
      setRealtimeStatus("connecting");
      channel = supabase
        .channel(`doi-soat-gia-cong-live-${Math.random().toString(36).slice(2)}`)
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "lenh_cat" },
          () => scheduleLenhCat()
        )
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "thu_chi_noi_bo" },
          () => refreshThuChiNow()
        )
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "kiem_dem_gia_cong" },
          () => scheduleKiemDem()
        )
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "nha_cung_cap" },
          () => {
            if (active) setLastSyncedAt(new Date());
          }
        )
        .subscribe((status) => {
          if (!active) return;
          if (status === "SUBSCRIBED") setRealtimeStatus("live");
          else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
            setRealtimeStatus("offline");
          }
        });
    } else {
      setRealtimeStatus("offline");
    }

    return () => {
      active = false;
      if (debounceLenhCat) clearTimeout(debounceLenhCat);
      if (debounceThuChi) clearTimeout(debounceThuChi);
      if (debounceKiemDem) clearTimeout(debounceKiemDem);
      clearInterval(intervalId);
      window.removeEventListener("mimin_thu_chi_updated", onLocalThuChi);
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("focus", onResume);
      window.removeEventListener("online", onResume);
      window.removeEventListener("mimin:pwa-resume", onResume);
      document.removeEventListener("visibilitychange", onResume);
      if (channel) void supabase?.removeChannel(channel);
    };
  }, [syncAllSources, refreshLenhCat, refreshKiemDem]);

  const lastSyncedLabel = lastSyncedAt
    ? lastSyncedAt.toLocaleTimeString("vi-VN", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      })
    : "";

  const partners = useMemo(
    () => mergeOutsourcePartners(dbPartners, DOI_TAC_GIA_CONG, deletedCodes),
    [dbPartners, deletedCodes]
  );

  const availableMonths = useMemo(
    () => collectAvailablePayrollMonths(dsLenhCat, kiemDemRecords, getCurrentMonthKy()),
    [dsLenhCat, kiemDemRecords]
  );

  const reconciliation = useMemo(
    () =>
      buildMonthlyOutsourceReconciliation({
        ky: selectedKy,
        orders: dsLenhCat,
        partners,
        kiemDemRecords,
        thuChiList,
        createdMonthOnly,
      }),
    [selectedKy, dsLenhCat, partners, kiemDemRecords, thuChiList, createdMonthOnly]
  );

  const { period, totals } = reconciliation;

  const visibleWorkshops = useMemo(() => {
    const q = normalizeSearchText(searchQuery);
    return reconciliation.workshops.filter((w) => {
      if (onlyActiveWorkshops && w.tongMaLenhTrongThang === 0 && w.daTamUngTrongKy === 0) {
        return false;
      }
      if (stageFilter !== "all") {
        const hasSettled = w.theoCongDoan[stageFilter].soDong > 0;
        const hasPending = w.linesChuaChot.some((l) => l.stageCategory === stageFilter);
        if (!hasSettled && !hasPending) return false;
      }
      if (q) {
        const hay = normalizeSearchText(
          [
            w.maXuong,
            w.tenXuong,
            w.nguoiLienHe,
            w.sdt,
            ...w.maLenhDaChotIds,
            ...w.maLenhChuaChotIds,
            ...w.linesDaChot.map((l) => l.maSP),
            ...w.linesChuaChot.map((l) => l.maSP),
          ].join(" ")
        );
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [reconciliation.workshops, onlyActiveWorkshops, stageFilter, searchQuery]);

  const visibleTotals = useMemo(() => {
    return visibleWorkshops.reduce(
      (acc, w) => ({
        tongMaLenh: acc.tongMaLenh + w.tongMaLenhTrongThang,
        daChot: acc.daChot + w.soMaLenhDaChot,
        chuaChot: acc.chuaChot + w.soMaLenhChuaChot,
        slMayAo: acc.slMayAo + w.theoCongDoan.may_ao.tongSL,
        slMayQuan: acc.slMayQuan + w.theoCongDoan.may_quan.tongSL,
        slInTheu: acc.slInTheu + w.theoCongDoan.in_theu.tongSL,
        tienChot: acc.tienChot + w.tongTienChot,
        tienChuaChot: acc.tienChuaChot + w.tongTienDuKienChuaChot,
        daTamUng: acc.daTamUng + w.daTamUngTrongKy,
        conTra: acc.conTra + w.conPhaiTraNgay10,
      }),
      {
        tongMaLenh: 0,
        daChot: 0,
        chuaChot: 0,
        slMayAo: 0,
        slMayQuan: 0,
        slInTheu: 0,
        tienChot: 0,
        tienChuaChot: 0,
        daTamUng: 0,
        conTra: 0,
      }
    );
  }, [visibleWorkshops]);

  const filterLinesByStage = useCallback(
    (lines: WorkshopPayrollSummary["linesDaChot"]) =>
      stageFilter === "all" ? lines : lines.filter((l) => l.stageCategory === stageFilter),
    [stageFilter]
  );

  const flatOrderLines = useMemo(() => {
    const settled = visibleWorkshops
      .flatMap((w) => filterLinesByStage(w.linesDaChot))
      .sort(
        (a, b) =>
          b.ngayVeCongTy.localeCompare(a.ngayVeCongTy) ||
          a.lenhCatId.localeCompare(b.lenhCatId)
      );
    const pending = visibleWorkshops
      .flatMap((w) => filterLinesByStage(w.linesChuaChot))
      .sort(
        (a, b) =>
          b.ngayTaoLenh.localeCompare(a.ngayTaoLenh) ||
          a.lenhCatId.localeCompare(b.lenhCatId)
      );
    return [...settled, ...pending];
  }, [visibleWorkshops, filterLinesByStage]);

  const flatOrderTotals = useMemo(() => {
    const orderIds = new Set<string>();
    let tongSLChot = 0;
    let tongTienChot = 0;
    let tongTienChuaChot = 0;
    for (const line of flatOrderLines) {
      orderIds.add(line.lenhCatId);
      if (line.duDieuKienChotTrongKy) {
        tongSLChot += line.soLuong;
        tongTienChot += line.thanhTien;
      } else {
        tongTienChuaChot += line.thanhTien;
      }
    }
    return {
      soMaLenh: orderIds.size,
      tongSLChot,
      tongTienChot,
      tongTienChuaChot,
    };
  }, [flatOrderLines]);

  const allExpandableVisible = useMemo(
    () =>
      visibleWorkshops.length > 0 &&
      visibleWorkshops.every((w) => expandedWorkshops.has(w.maXuong)),
    [visibleWorkshops, expandedWorkshops]
  );

  const handleToggleExpandAll = () => {
    if (allExpandableVisible) {
      setExpandedWorkshops(new Set());
    } else {
      setExpandedWorkshops(new Set(visibleWorkshops.map((w) => w.maXuong)));
    }
  };

  const selectedWorkshop: WorkshopPayrollSummary | null = useMemo(() => {
    if (!selectedWorkshopMa) return null;
    return reconciliation.workshops.find((w) => w.maXuong === selectedWorkshopMa) || null;
  }, [reconciliation.workshops, selectedWorkshopMa]);

  const isLoadingAny = loadingLenhCat || loadingPartners || loadingKiemDem || loadingThuChi;

  const handleExportMonthly = () => {
    exportMonthlyOutsourceExcel(reconciliation);
    toast.success(`Đã xuất Excel đối soát gia công ${period.labelThang}`);
  };

  return (
    <div className="space-y-4 animate-fade-in w-full pb-8">
      {/* Executive Header */}
      <div className="relative overflow-hidden rounded-2xl sm:rounded-3xl bg-gradient-to-r from-teal-950 via-teal-900 to-slate-900 text-white p-5 sm:p-6 shadow-sm border border-teal-800/60 flex flex-wrap items-center justify-between gap-4">
        <div className="absolute -right-16 -top-16 w-64 h-64 bg-teal-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="relative z-10 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-teal-500/20 text-teal-300 border border-teal-500/30">
              <Wallet2 className="w-3.5 h-3.5 text-teal-400" />
              MIMIN ERP · KẾ TOÁN TIỀN CÔNG
            </span>
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-500/20 text-emerald-200 border border-emerald-400/30">
              Chốt hàng về {period.tuNgayLabel} – {period.denNgayLabel}
            </span>
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-500/20 text-amber-200 border border-amber-400/30">
              Phát lương ngày {period.ngayPhatLuongLabel}
            </span>
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                realtimeStatus === "live"
                  ? "bg-emerald-500/20 text-emerald-200 border-emerald-400/40"
                  : realtimeStatus === "connecting"
                    ? "bg-sky-500/20 text-sky-200 border-sky-400/40"
                    : "bg-amber-500/20 text-amber-200 border-amber-400/40"
              }`}
              title="Tự động đồng bộ realtime từ lệnh cắt, kiểm đếm, danh bạ xưởng và tạm ứng thu chi"
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  realtimeStatus === "live"
                    ? "bg-emerald-400 animate-pulse"
                    : realtimeStatus === "connecting"
                      ? "bg-sky-400 animate-pulse"
                      : "bg-amber-400"
                }`}
              />
              {realtimeStatus === "live"
                ? `LIVE Realtime${lastSyncedLabel ? ` · ${lastSyncedLabel}` : ""}`
                : realtimeStatus === "connecting"
                  ? "Đang kết nối realtime..."
                  : "Tự đồng bộ 45s"}
            </span>
          </div>
          <h1 className="text-xl sm:text-2xl md:text-3xl font-black tracking-tight flex flex-wrap items-center gap-2.5 text-white">
            <span>Đối Soát Tiền Công Gia Công</span>
            {isLoadingAny && <Loader2 className="w-5 h-5 animate-spin text-teal-300" />}
          </h1>
          <p className="text-slate-300 text-xs sm:text-sm max-w-3xl">
            Tổng hợp thực tế từ <b className="text-white">Lệnh cắt</b>, <b className="text-white">Danh sách gia công</b> &amp; <b className="text-white">Tạm ứng Thu Chi</b> · Chỉ chốt lương các lệnh đã hoàn thành <b className="text-emerald-300">Đóng gói / Nhập kho</b> thành công.
          </p>
        </div>

        <div className="relative z-10 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void syncAllSources({ force: true, showToast: true })}
            disabled={isSyncingManual}
            className="text-xs px-3.5 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 text-white border border-white/25 font-bold flex items-center gap-1.5 transition backdrop-blur-md cursor-pointer disabled:opacity-60"
            title="Đồng bộ lại ngay dữ liệu mới nhất từ Supabase"
          >
            <RefreshCw className={`w-4 h-4 ${isSyncingManual ? "animate-spin" : ""}`} />
            <span>Đồng bộ ngay</span>
          </button>
          <button
            type="button"
            onClick={handleExportMonthly}
            className="text-xs px-3.5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white font-bold flex items-center gap-1.5 transition shadow-xs cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Xuất Excel tháng</span>
          </button>
        </div>
      </div>

      {/* Month & Filter Toolbar */}
      <div className="bg-white/95 dark:bg-slate-900/95 rounded-2xl p-4 sm:p-5 border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              {/* Month Stepper + Dropdown */}
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300 flex items-center justify-center border border-teal-200/60 dark:border-teal-800/60 shrink-0">
                  <Calendar className="w-4 h-4" />
                </div>
                <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl border border-slate-200 dark:border-slate-700">
                  <button
                    type="button"
                    onClick={() => setSelectedKy((k) => shiftPayrollMonth(k, -1))}
                    className="p-1.5 rounded-lg hover:bg-white dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 transition cursor-pointer"
                    title="Tháng trước"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <select
                    value={selectedKy}
                    onChange={(e) => setSelectedKy(e.target.value)}
                    className="bg-transparent text-xs sm:text-sm font-black text-teal-800 dark:text-teal-300 px-2 py-1 focus:outline-none cursor-pointer"
                  >
                    {Array.from(new Set([selectedKy, ...availableMonths]))
                      .sort((a, b) => b.localeCompare(a))
                      .map((m) => {
                        const [y, mm] = m.split("-");
                        return (
                          <option key={m} value={m} className="text-slate-900">
                            Tháng {mm}/{y}
                          </option>
                        );
                      })}
                  </select>
                  <button
                    type="button"
                    onClick={() => setSelectedKy((k) => shiftPayrollMonth(k, 1))}
                    className="p-1.5 rounded-lg hover:bg-white dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 transition cursor-pointer"
                    title="Tháng sau"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                  <div>
                    Kỳ chốt hàng về: <b className="text-slate-800 dark:text-slate-200">{period.tuNgayLabel} – {period.denNgayLabel}</b>
                  </div>
                  <div>
                    Phát lương gia công: <b className="text-emerald-700 dark:text-emerald-400">{period.ngayPhatLuongLabel}</b> · Điều kiện: <b className="text-slate-700 dark:text-slate-300">Đóng gói nhập kho thành công</b>
                  </div>
                </div>
              </div>

              {/* Scope Toggle */}
              <div className="flex items-center gap-1.5 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl border border-slate-200 dark:border-slate-700 text-xs">
                <button
                  type="button"
                  onClick={() => setCreatedMonthOnly(false)}
                  className={`px-3 py-1.5 rounded-lg font-bold transition cursor-pointer ${
                    !createdMonthOnly
                      ? "bg-teal-700 text-white shadow-xs"
                      : "text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-700"
                  }`}
                >
                  Đóng gói NK trong tháng
                </button>
                <button
                  type="button"
                  onClick={() => setCreatedMonthOnly(true)}
                  className={`px-3 py-1.5 rounded-lg font-bold transition cursor-pointer ${
                    createdMonthOnly
                      ? "bg-teal-700 text-white shadow-xs"
                      : "text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-700"
                  }`}
                >
                  Chỉ lệnh tạo trong tháng
                </button>
              </div>
            </div>

            {/* Row 2: Stage chips, active filter, search */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
              <div className="flex flex-wrap items-center gap-1.5">
                {([
                  { key: "all", label: "Tất cả công đoạn" },
                  { key: "may_ao", label: "May áo" },
                  { key: "may_quan", label: "May quần" },
                  { key: "in_theu", label: "In / Thêu" },
                ] as { key: StageFilter; label: string }[]).map((chip) => {
                  const active = stageFilter === chip.key;
                  return (
                    <button
                      key={chip.key}
                      type="button"
                      onClick={() => setStageFilter(chip.key)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition cursor-pointer ${
                        active
                          ? "bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900"
                          : "bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100"
                      }`}
                    >
                      {chip.label}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => setOnlyActiveWorkshops((v) => !v)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition cursor-pointer ml-1 ${
                    onlyActiveWorkshops
                      ? "bg-teal-50 text-teal-800 border-teal-300 dark:bg-teal-950/50 dark:text-teal-300 dark:border-teal-800"
                      : "bg-slate-50 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700"
                  }`}
                >
                  {onlyActiveWorkshops ? "✓ Chỉ xưởng có phát sinh" : "Hiện tất cả danh bạ"}
                </button>
              </div>

              <div className="relative w-full sm:w-80">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Tìm xưởng, mã GC, SĐT, LC-2026..., mã SP..."
                  className="w-full pl-9 pr-8 py-2 rounded-xl text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {totals.tongDongThieuDonGia > 0 && (
              <div className="flex items-start gap-2 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 px-3.5 py-2 text-xs text-amber-800 dark:text-amber-300">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                <span>
                  Phát hiện <b>{totals.tongDongThieuDonGia}</b> dòng công đoạn gia công đang có <b>đơn giá = 0 đ</b> (đã gắn nhãn cảnh báo màu vàng trong bảng chi tiết để kế toán kiểm tra lại trước ngày phát lương {period.ngayPhatLuongLabel}).
                </span>
              </div>
            )}
          </div>

          {/* 6 KPI Cards */}
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
            <KPICard
              label="Xưởng gia công"
              value={`${totals.soXuongCoCongNoChot} / ${totals.soXuongPhatSinh}`}
              icon={<Building2 className="w-4 h-4 text-teal-600 dark:text-teal-400" />}
              iconBg="bg-teal-50 dark:bg-teal-950/40"
              valueClass="text-slate-900 dark:text-white"
              sub="Có công chốt / nhận lệnh"
            />
            <KPICard
              label="Tổng mã lệnh cắt"
              value={`${totals.tongMaLenhNhanTrongThang} mã`}
              icon={<PackageCheck className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />}
              iconBg="bg-indigo-50 dark:bg-indigo-950/40"
              valueClass="text-indigo-700 dark:text-indigo-400"
              sub={`${totals.tongMaLenhDaChot} đã chốt · ${totals.tongMaLenhChuaChot} đang làm`}
            />
            <KPICard
              label={`Công nợ chốt ${period.labelThang}`}
              value={formatVND(totals.tongTienChot)}
              icon={<Wallet className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />}
              iconBg="bg-emerald-50 dark:bg-emerald-950/40"
              valueClass="text-emerald-600 dark:text-emerald-400"
              sub={`${totals.tongSLDaChot.toLocaleString("vi-VN")} sp hoàn thành`}
            />
            <KPICard
              label="Đã tạm ứng trong kỳ"
              value={formatVND(totals.tongDaTamUng)}
              icon={<CheckCircle2 className="w-4 h-4 text-sky-600 dark:text-sky-400" />}
              iconBg="bg-sky-50 dark:bg-sky-950/40"
              valueClass="text-sky-600 dark:text-sky-400"
              sub="Phiếu chi Thu Chi nội bộ"
            />
            <KPICard
              label={`Còn chi ngày ${period.ngayPhatLuongLabel.slice(0, 5)}`}
              value={formatVND(totals.tongConPhaiTraNgay10)}
              icon={<TrendingDown className="w-4 h-4 text-teal-700 dark:text-teal-300" />}
              iconBg="bg-teal-100 dark:bg-teal-950/60"
              valueClass="text-teal-700 dark:text-teal-300"
              sub="= Chốt kỳ − Đã tạm ứng"
            />
            <KPICard
              label="Đang làm (Chưa chốt)"
              value={formatVND(totals.tongTienDuKienChuaChot)}
              icon={<Clock className="w-4 h-4 text-amber-600 dark:text-amber-400" />}
              iconBg="bg-amber-50 dark:bg-amber-950/40"
              valueClass="text-amber-600 dark:text-amber-400"
              sub={`${totals.tongMaLenhChuaChot} mã chưa đóng gói NK`}
            />
          </div>

          {/* Dashboard Biểu đồ trực quan */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 px-1">
              <div className="text-xs font-black text-slate-700 dark:text-slate-200 uppercase tracking-wider flex items-center gap-1.5">
                <BarChart3 className="w-4 h-4 text-teal-600" />
                <span>Dashboard biểu đồ đối soát {period.labelThang}</span>
              </div>
              <button
                type="button"
                onClick={() => setShowCharts((v) => !v)}
                className="text-[11px] font-bold text-teal-700 dark:text-teal-300 hover:underline cursor-pointer"
              >
                {showCharts ? "Ẩn biểu đồ" : "Hiện biểu đồ"}
              </button>
            </div>
            {showCharts && (
              <OutsourceDashboardCharts
                reconciliation={reconciliation}
                onSelectWorkshop={(ma) => setSelectedWorkshopMa(ma)}
              />
            )}
          </div>

          {/* Interactive Workshop Reconciliation Table */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-xs overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 bg-slate-50/80 dark:bg-slate-800/50">
              <div className="flex flex-wrap items-center gap-2">
                <Building2 className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                <span className="text-xs font-black text-slate-700 dark:text-slate-200 uppercase tracking-wider">
                  Danh sách đối soát công nợ xưởng gia công · {period.labelThang}
                </span>
                <span className="text-[11px] text-slate-500 bg-white dark:bg-slate-900 px-2 py-0.5 rounded-full border border-slate-200 dark:border-slate-700">
                  {tableViewMode === "by_workshop" ? (
                    <>
                      <b className="font-mono text-slate-800 dark:text-slate-200">{visibleWorkshops.length}</b> xưởng
                    </>
                  ) : (
                    <>
                      <b className="font-mono text-slate-800 dark:text-slate-200">{flatOrderLines.length}</b> dòng ·{" "}
                      <b className="font-mono text-slate-800 dark:text-slate-200">{flatOrderTotals.soMaLenh}</b> mã lệnh
                    </>
                  )}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800 border border-slate-300/70 dark:border-slate-700 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setTableViewMode("by_workshop")}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg font-bold transition cursor-pointer ${
                      tableViewMode === "by_workshop"
                        ? "bg-teal-700 text-white shadow-xs"
                        : "text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-700"
                    }`}
                  >
                    <Layers className="w-3.5 h-3.5" />
                    <span>Theo xưởng (Mở rộng)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setTableViewMode("by_order")}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg font-bold transition cursor-pointer ${
                      tableViewMode === "by_order"
                        ? "bg-teal-700 text-white shadow-xs"
                        : "text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-700"
                    }`}
                  >
                    <List className="w-3.5 h-3.5" />
                    <span>Chi tiết mã lệnh (Có ảnh)</span>
                  </button>
                </div>

                {tableViewMode === "by_workshop" && visibleWorkshops.length > 0 && (
                  <button
                    type="button"
                    onClick={handleToggleExpandAll}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-teal-50 dark:hover:bg-teal-950/30 text-[11px] font-bold text-slate-700 dark:text-slate-200 transition cursor-pointer"
                  >
                    <ChevronDown
                      className={`w-3.5 h-3.5 transition-transform ${
                        allExpandableVisible ? "rotate-180 text-teal-600" : ""
                      }`}
                    />
                    <span>{allExpandableVisible ? "Thu gọn" : "Mở tất cả lệnh"}</span>
                  </button>
                )}
              </div>
            </div>

            {tableViewMode === "by_workshop" ? (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[1160px] text-left text-xs sm:text-sm border-collapse">
                  <thead>
                    <tr className="border-b-2 border-slate-200 dark:border-slate-700 bg-slate-100/80 dark:bg-slate-800/80 text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                      <th className="py-3 px-2.5 w-16 text-center">#</th>
                      <th className="py-3 px-3.5 min-w-[215px]">Xưởng gia công</th>
                      <th className="py-3 px-3 min-w-[185px]">
                        Hình ảnh mã lệnh
                        <div className="text-[9px] font-medium normal-case text-slate-400">
                          Bấm ảnh phóng to · Bấm dòng mở rộng
                        </div>
                      </th>
                      <th className="py-3 px-3 text-center">
                        Mã lệnh cắt
                        <div className="text-[9px] font-medium normal-case text-slate-400">
                          Tổng / Chốt / Đang làm
                        </div>
                      </th>
                      <th className="py-3 px-3 text-right">
                        SL chốt theo khâu
                        <div className="text-[9px] font-medium normal-case text-slate-400">
                          May áo · Quần · In/Thêu
                        </div>
                      </th>
                      <th className="py-3 px-3.5 text-right">Công nợ chốt kỳ</th>
                      <th className="py-3 px-3 text-right">Đang làm (Chưa chốt)</th>
                      <th className="py-3 px-3 text-right">Đã tạm ứng</th>
                      <th className="py-3 px-3.5 text-right">
                        Còn trả {period.ngayPhatLuongLabel.slice(0, 5)}
                      </th>
                      <th className="py-3 px-3 text-center w-36">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {visibleWorkshops.length === 0 ? (
                      <tr>
                        <td colSpan={10} className="py-12 text-center text-slate-400 text-xs">
                          Không có xưởng gia công nào khớp điều kiện lọc trong {period.labelThang}.
                        </td>
                      </tr>
                    ) : (
                      visibleWorkshops.map((w, idx) => {
                        const isExpanded = expandedWorkshops.has(w.maXuong);
                        const workshopLines = [
                          ...filterLinesByStage(w.linesDaChot),
                          ...filterLinesByStage(w.linesChuaChot),
                        ];
                        const workshopGallery = buildOrderGallery(workshopLines);
                        const uniqueOrderPreviews: typeof workshopLines = [];
                        const seenIds = new Set<string>();
                        for (const l of workshopLines) {
                          if (seenIds.has(l.lenhCatId)) continue;
                          seenIds.add(l.lenhCatId);
                          uniqueOrderPreviews.push(l);
                        }
                        const previewSlice = uniqueOrderPreviews.slice(0, 4);
                        const extraOrderCount = Math.max(
                          0,
                          uniqueOrderPreviews.length - previewSlice.length
                        );

                        return (
                          <Fragment key={w.maXuong}>
                            <tr
                              onClick={() => toggleWorkshopExpanded(w.maXuong)}
                              className={`border-b border-slate-200/90 dark:border-slate-800 transition-colors cursor-pointer group ${
                                isExpanded
                                  ? "bg-teal-50/70 dark:bg-teal-950/30"
                                  : "even:bg-slate-50/50 dark:even:bg-slate-800/20 hover:bg-teal-50/50 dark:hover:bg-teal-950/20"
                              }`}
                            >
                              <td className="py-3 px-2.5 text-center">
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      toggleWorkshopExpanded(w.maXuong);
                                    }}
                                    title={isExpanded ? "Thu gọn danh sách lệnh" : "Mở rộng danh sách lệnh"}
                                    aria-label={isExpanded ? "Thu gọn" : "Mở rộng"}
                                    className={`w-6 h-6 rounded-md border flex items-center justify-center transition cursor-pointer ${
                                      isExpanded
                                        ? "bg-teal-600 border-teal-600 text-white"
                                        : "bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-500 hover:border-teal-500 hover:text-teal-600"
                                    }`}
                                  >
                                    <ChevronDown
                                      className={`w-3.5 h-3.5 transition-transform ${
                                        isExpanded ? "rotate-180" : ""
                                      }`}
                                    />
                                  </button>
                                  <span className="text-xs text-slate-500 font-mono w-5 text-center">
                                    {idx + 1}
                                  </span>
                                </div>
                              </td>
                              <td className="py-3 px-3.5">
                                <div className="flex items-start gap-2">
                                  <div className="min-w-0">
                                    <div className="font-bold text-slate-900 dark:text-white group-hover:text-teal-700 dark:group-hover:text-teal-300 flex items-center gap-1.5 flex-wrap">
                                      <span>{w.tenXuong}</span>
                                      {w.soDongThieuDonGia > 0 && (
                                        <span
                                          className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold"
                                          title={`${w.soDongThieuDonGia} dòng chưa nhập đơn giá`}
                                        >
                                          <AlertTriangle className="w-2.5 h-2.5" /> Thiếu giá
                                        </span>
                                      )}
                                    </div>
                                    <div className="text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2 mt-0.5">
                                      <span className="font-mono font-semibold text-slate-600 dark:text-slate-300">
                                        {w.maXuong}
                                      </span>
                                      <span>· {w.chuyenMon}</span>
                                      {w.sdt && <span className="font-mono">· {formatPhoneVN(w.sdt)}</span>}
                                    </div>
                                  </div>
                                </div>
                              </td>
                              <td className="py-2.5 px-3">
                                {previewSlice.length === 0 ? (
                                  <span className="text-[11px] text-slate-400">Chưa có lệnh</span>
                                ) : (
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    {previewSlice.map((line) => (
                                      <OrderThumbButton
                                        key={`${w.maXuong}-${line.lenhCatId}`}
                                        src={line.hinhAnh}
                                        maSP={line.maSP}
                                        tenSP={line.tenSP}
                                        compact
                                        onZoom={(resolvedSrc) =>
                                          setZoomImage({
                                            src: resolvedSrc,
                                            alt: `${line.lenhCatId} · ${line.maSP}${line.tenSP ? ` - ${line.tenSP}` : ""}`,
                                            badge: line.maSP,
                                            gallery: workshopGallery.includes(resolvedSrc)
                                              ? workshopGallery
                                              : [resolvedSrc, ...workshopGallery],
                                          })
                                        }
                                      />
                                    ))}
                                    {extraOrderCount > 0 && (
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          toggleWorkshopExpanded(w.maXuong);
                                        }}
                                        className="h-11 px-2 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 hover:bg-teal-50 dark:hover:bg-teal-950/40 text-[11px] font-mono font-bold text-slate-600 dark:text-slate-300 cursor-pointer transition"
                                        title={`Xem thêm ${extraOrderCount} mã lệnh khác`}
                                      >
                                        +{extraOrderCount}
                                      </button>
                                    )}
                                  </div>
                                )}
                              </td>
                              <td className="py-3 px-3 text-center font-mono">
                                <div className="inline-flex items-center gap-1.5 text-xs">
                                  <span className="font-black text-slate-900 dark:text-white bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-md border border-slate-200 dark:border-slate-700">
                                    {w.tongMaLenhTrongThang}
                                  </span>
                                  <span className="text-slate-300">/</span>
                                  <span className="font-bold text-emerald-700 dark:text-emerald-400">
                                    {w.soMaLenhDaChot}
                                  </span>
                                  <span className="text-slate-300">/</span>
                                  <span className="font-bold text-amber-600 dark:text-amber-400">
                                    {w.soMaLenhChuaChot}
                                  </span>
                                </div>
                              </td>
                              <td className="py-3 px-3 text-right font-mono text-[11px]">
                                <div className="font-bold text-slate-800 dark:text-slate-200">
                                  {w.tongSLDaChot.toLocaleString("vi-VN")} sp
                                </div>
                                <div className="text-[10px] text-slate-500 flex items-center justify-end gap-1.5 flex-wrap">
                                  {w.theoCongDoan.may_ao.tongSL > 0 && (
                                    <span className="text-emerald-600 dark:text-emerald-400">
                                      Áo:{w.theoCongDoan.may_ao.tongSL.toLocaleString("vi-VN")}
                                    </span>
                                  )}
                                  {w.theoCongDoan.may_quan.tongSL > 0 && (
                                    <span className="text-sky-600 dark:text-sky-400">
                                      Quần:{w.theoCongDoan.may_quan.tongSL.toLocaleString("vi-VN")}
                                    </span>
                                  )}
                                  {w.theoCongDoan.in_theu.tongSL > 0 && (
                                    <span className="text-violet-600 dark:text-violet-400">
                                      I/T:{w.theoCongDoan.in_theu.tongSL.toLocaleString("vi-VN")}
                                    </span>
                                  )}
                                  {w.tongSLDaChot === 0 && <span>—</span>}
                                </div>
                              </td>
                              <td className="py-3 px-3.5 text-right font-mono font-bold text-emerald-700 dark:text-emerald-400">
                                {formatVND(w.tongTienChot)}
                              </td>
                              <td className="py-3 px-3 text-right font-mono text-xs text-amber-600 dark:text-amber-400">
                                {w.tongTienDuKienChuaChot > 0
                                  ? formatVND(w.tongTienDuKienChuaChot)
                                  : "—"}
                              </td>
                              <td className="py-3 px-3 text-right font-mono text-xs text-sky-600 dark:text-sky-400">
                                {w.daTamUngTrongKy > 0 ? `- ${formatVND(w.daTamUngTrongKy)}` : "—"}
                              </td>
                              <td className="py-3 px-3.5 text-right font-mono font-black text-teal-800 dark:text-teal-200">
                                {formatVND(w.conPhaiTraNgay10)}
                              </td>
                              <td className="py-3 px-3 text-center">
                                <div className="inline-flex items-center justify-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      const ok = openWorkshopPayrollPrintWindow(w, period);
                                      if (!ok) {
                                        toast.error(
                                          "Trình duyệt đang chặn popup in — vui lòng cho phép popup rồi thử lại."
                                        );
                                      }
                                    }}
                                    className="inline-flex items-center justify-center p-1.5 rounded-lg bg-slate-100 hover:bg-emerald-600 text-slate-600 hover:text-white dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-emerald-600 dark:hover:text-white transition cursor-pointer"
                                    title={`In phiếu đối soát A4 gửi ${w.tenXuong}`}
                                    aria-label="In A4"
                                  >
                                    <Printer className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setSelectedWorkshopMa(w.maXuong);
                                    }}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-teal-50 hover:bg-teal-600 text-teal-700 hover:text-white dark:bg-teal-950/50 dark:text-teal-300 dark:hover:bg-teal-600 dark:hover:text-white text-[11px] font-bold transition cursor-pointer border border-teal-200/80 dark:border-teal-800"
                                  >
                                    <Eye className="w-3.5 h-3.5" />
                                    <span>Xem</span>
                                  </button>
                                </div>
                              </td>
                            </tr>
                            {isExpanded && (
                              <tr className="bg-slate-50/95 dark:bg-slate-950/60 border-b-2 border-teal-200/80 dark:border-teal-900">
                                <td colSpan={10} className="p-3 sm:p-4">
                                  <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 overflow-hidden shadow-2xs">
                                    <div className="px-3.5 py-2.5 bg-teal-50/80 dark:bg-teal-950/40 border-b border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2 text-xs">
                                      <div className="font-bold text-teal-900 dark:text-teal-200 flex flex-wrap items-center gap-2">
                                        <span>Chi tiết mã lệnh cắt · {w.tenXuong}</span>
                                        <span className="font-mono text-[11px] px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300">
                                          {w.soMaLenhDaChot} đã chốt
                                        </span>
                                        <span className="font-mono text-[11px] px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300">
                                          {w.soMaLenhChuaChot} đang làm
                                        </span>
                                      </div>
                                      <button
                                        type="button"
                                        onClick={() => setSelectedWorkshopMa(w.maXuong)}
                                        className="text-[11px] font-bold text-teal-700 dark:text-teal-300 hover:underline inline-flex items-center gap-1 cursor-pointer"
                                      >
                                        <Eye className="w-3.5 h-3.5" />
                                        <span>Mở bảng chi tiết &amp; tạm ứng</span>
                                      </button>
                                    </div>
                                    <WorkshopOrdersSubTable
                                      lines={workshopLines}
                                      emptyMessage={`Xưởng ${w.tenXuong} chưa có mã lệnh cắt nào trong ${period.labelThang} khớp bộ lọc hiện tại.`}
                                      onZoomImage={(payload) => setZoomImage(payload)}
                                    />
                                  </div>
                                </td>
                              </tr>
                            )}
                          </Fragment>
                        );
                      })
                    )}
                  </tbody>
                  {visibleWorkshops.length > 0 && (
                    <tfoot>
                      <tr className="bg-slate-100 dark:bg-slate-800/90 border-t-2 border-slate-300 dark:border-slate-700 font-black text-xs sm:text-sm">
                        <td className="py-3.5 px-3" colSpan={3}>
                          Tổng cộng ({visibleWorkshops.length} xưởng đang hiển thị)
                        </td>
                        <td className="py-3.5 px-3 text-center font-mono text-xs">
                          <span>{visibleTotals.tongMaLenh}</span>
                          <span className="text-slate-400 mx-1">/</span>
                          <span className="text-emerald-700 dark:text-emerald-400">
                            {visibleTotals.daChot}
                          </span>
                          <span className="text-slate-400 mx-1">/</span>
                          <span className="text-amber-600 dark:text-amber-400">
                            {visibleTotals.chuaChot}
                          </span>
                        </td>
                        <td className="py-3.5 px-3 text-right font-mono text-xs">
                          {(
                            visibleTotals.slMayAo +
                            visibleTotals.slMayQuan +
                            visibleTotals.slInTheu
                          ).toLocaleString("vi-VN")}{" "}
                          sp
                        </td>
                        <td className="py-3.5 px-3.5 text-right font-mono text-emerald-700 dark:text-emerald-400">
                          {formatVND(visibleTotals.tienChot)}
                        </td>
                        <td className="py-3.5 px-3 text-right font-mono text-xs text-amber-600 dark:text-amber-400">
                          {formatVND(visibleTotals.tienChuaChot)}
                        </td>
                        <td className="py-3.5 px-3 text-right font-mono text-xs text-sky-600 dark:text-sky-400">
                          {visibleTotals.daTamUng > 0
                            ? `- ${formatVND(visibleTotals.daTamUng)}`
                            : "0 đ"}
                        </td>
                        <td className="py-3.5 px-3.5 text-right font-mono text-teal-800 dark:text-teal-200">
                          {formatVND(visibleTotals.conTra)}
                        </td>
                        <td />
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            ) : (
              <div>
                <WorkshopOrdersSubTable
                  lines={flatOrderLines}
                  showWorkshopColumn
                  emptyMessage={`Không có mã lệnh cắt nào khớp điều kiện lọc trong ${period.labelThang}.`}
                  onZoomImage={(payload) => setZoomImage(payload)}
                />
                {flatOrderLines.length > 0 && (
                  <div className="px-4 py-3 bg-slate-100 dark:bg-slate-800/90 border-t-2 border-slate-300 dark:border-slate-700 flex flex-wrap items-center justify-between gap-3 text-xs font-bold">
                    <div className="text-slate-700 dark:text-slate-200">
                      Tổng cộng:{" "}
                      <span className="font-mono">{flatOrderLines.length}</span> dòng công đoạn ·{" "}
                      <span className="font-mono">{flatOrderTotals.soMaLenh}</span> mã lệnh cắt
                    </div>
                    <div className="flex flex-wrap items-center gap-4 font-mono">
                      <span className="text-slate-700 dark:text-slate-200">
                        SL chốt: {flatOrderTotals.tongSLChot.toLocaleString("vi-VN")} sp
                      </span>
                      <span className="text-emerald-700 dark:text-emerald-400">
                        Đã chốt: {formatVND(flatOrderTotals.tongTienChot)}
                      </span>
                      <span className="text-amber-700 dark:text-amber-400">
                        Chưa chốt: {formatVND(flatOrderTotals.tongTienChuaChot)}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

      <div className="text-[11px] text-slate-500 text-center px-2">
        💡 <b>Ghi chú đối soát:</b> Các lệnh cắt đã hoàn thành <b>Đóng gói / Nhập kho</b> đều được tính chuẩn theo công thức <b>Đơn giá × Tổng SL sản phẩm</b> (ưu tiên SL kiểm đếm giao về thực tế). Lệnh đang gia công chưa nhập kho được tách riêng, chưa cộng vào kỳ phát lương <b>{period.ngayPhatLuongLabel}</b>.
      </div>

      {selectedWorkshop && (
        <WorkshopDetailModal
          workshop={selectedWorkshop}
          period={period}
          lastSyncedLabel={lastSyncedLabel}
          onClose={() => setSelectedWorkshopMa(null)}
        />
      )}

      <ImageLightbox
        src={zoomImage?.src ?? null}
        alt={zoomImage?.alt}
        badge={zoomImage?.badge}
        gallery={zoomImage?.gallery}
        onChange={(newSrc) => {
          setZoomImage((prev) => {
            if (!prev) return null;
            const matchedLine = flatOrderLines.find((l) => l.hinhAnh === newSrc);
            return {
              ...prev,
              src: newSrc,
              alt: matchedLine
                ? `${matchedLine.lenhCatId} · ${matchedLine.maSP}${matchedLine.tenSP ? ` - ${matchedLine.tenSP}` : ""}`
                : prev.alt,
              badge: matchedLine ? matchedLine.maSP : prev.badge,
            };
          });
        }}
        onClose={() => setZoomImage(null)}
      />
    </div>
  );
}

// ============ Sub Components ============
function KPICard({
  label,
  value,
  icon,
  iconBg = "bg-slate-100 dark:bg-slate-800",
  valueClass = "text-slate-900 dark:text-white",
  sub,
}: {
  label: string;
  value: React.ReactNode;
  icon: React.ReactNode;
  iconBg?: string;
  valueClass?: string;
  sub?: string;
}) {
  return (
    <div className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-xs rounded-2xl p-4 border border-slate-200/80 dark:border-slate-800 shadow-xs hover:shadow-sm transition-all flex flex-col justify-between">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 truncate">{label}</span>
        <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${iconBg}`}>
          {icon}
        </div>
      </div>
      <div className={`text-sm sm:text-base xl:text-lg font-black font-mono tracking-tight my-1.5 truncate ${valueClass}`}>
        {value}
      </div>
      {sub && <div className="text-[11px] font-medium text-slate-400 truncate">{sub}</div>}
    </div>
  );
}
