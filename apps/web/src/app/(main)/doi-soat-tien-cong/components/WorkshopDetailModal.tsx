"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  X,
  Building2,
  Phone,
  CreditCard,
  Copy,
  Calendar,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Wallet,
  Printer,
  Download,
  ExternalLink,
  PackageCheck,
  Plus,
  Trash2,
  Scale,
  ArrowRightLeft,
} from "lucide-react";
import { toast } from "sonner";
import { Portal } from "@/components/ui/Portal";
import { BrandLogoBadge } from "@/components/ui/BrandLogoBadge";
import ImageLightbox from "@/components/ui/ImageLightbox";
import { formatVND } from "@/lib/data/real-data";
import {
  ADJUSTMENT_CATEGORY_LABELS,
  GIA_CONG_STAGE_LABELS,
  type AdjustmentCategory,
  type BrandScope,
  type GiaCongAdjustmentItem,
  type GiaCongStageCategory,
  type PayrollPeriodInfo,
  type WorkshopPayrollSummary,
} from "@/lib/doi-soat-gia-cong";
import {
  exportWorkshopPayrollExcel,
  formatPhoneVN,
  openWorkshopPayrollPrintWindow,
} from "@/lib/doi-soat-gia-cong-export";
import {
  OrderAuditBadges,
  OrderMobileCardList,
  OrderQtyMilestones,
  OrderThumbButton,
  STAGE_BADGE_STYLE,
  buildOrderGallery,
  formatOrderDateVN,
  getLineLoaiSPInfo,
  type ZoomPreviewState,
} from "./OutsourceOrderRowCells";

const ADJUSTMENT_CATEGORIES: AdjustmentCategory[] = [
  "den_loi",
  "phu_lieu_ship",
  "cong_sua_thuong",
  "ton_ky_truoc",
  "khac",
];

function getTodayIsoInPeriod(period: PayrollPeriodInfo): string {
  const today = new Date().toISOString().slice(0, 10);
  if (today >= period.tuNgay && today <= period.denNgay) return today;
  return period.denNgay;
}

export function WorkshopDetailModal({
  workshop,
  period,
  brandScope,
  onChangeBrandScope,
  lastSyncedLabel,
  onAddAdjustment,
  onDeleteAdjustment,
  onCreateAdvance,
  onConvertSuspectExpense,
  onClose,
}: {
  workshop: WorkshopPayrollSummary;
  period: PayrollPeriodInfo;
  brandScope: BrandScope;
  onChangeBrandScope?: (next: BrandScope) => void;
  lastSyncedLabel?: string;
  onAddAdjustment: (input: Omit<GiaCongAdjustmentItem, "id" | "createdAt">) => Promise<void>;
  onDeleteAdjustment: (id: string) => Promise<void>;
  onCreateAdvance: (input: {
    soTien: number;
    ngay: string;
    hinhThuc: "chuyen_khoan" | "tien_mat";
    maLenhCat?: string;
    noiDung: string;
  }) => Promise<void>;
  onConvertSuspectExpense: (expenseId: string) => Promise<void>;
  onClose: () => void;
}) {
  const [zoomImage, setZoomImage] = useState<ZoomPreviewState | null>(null);

  // Inline form: Điều chỉnh công nợ (+/-)
  const [showAdjForm, setShowAdjForm] = useState(false);
  const [adjLoai, setAdjLoai] = useState<"cong" | "tru">("tru");
  const [adjNhom, setAdjNhom] = useState<AdjustmentCategory>("den_loi");
  const [adjSoTien, setAdjSoTien] = useState("");
  const [adjLyDo, setAdjLyDo] = useState("");
  const [adjMaLC, setAdjMaLC] = useState("");
  const [adjNgay, setAdjNgay] = useState(() => getTodayIsoInPeriod(period));
  const [savingAdj, setSavingAdj] = useState(false);
  const [deletingAdjId, setDeletingAdjId] = useState<string | null>(null);

  // Inline form: Tạo phiếu Tạm ứng / Chi trả
  const [showAdvForm, setShowAdvForm] = useState(false);
  const [advSoTien, setAdvSoTien] = useState("");
  const [advNgay, setAdvNgay] = useState(() => getTodayIsoInPeriod(period));
  const [advHinhThuc, setAdvHinhThuc] = useState<"chuyen_khoan" | "tien_mat">("chuyen_khoan");
  const [advMaLC, setAdvMaLC] = useState("");
  const [advNoiDung, setAdvNoiDung] = useState("");
  const [savingAdv, setSavingAdv] = useState(false);
  const [convertingId, setConvertingId] = useState<string | null>(null);

  const allLines = useMemo(
    () => [...workshop.linesDaChot, ...workshop.linesChuaChot],
    [workshop.linesDaChot, workshop.linesChuaChot]
  );
  const workshopGallery = useMemo(() => buildOrderGallery(allLines), [allLines]);

  const brandScopePill =
    brandScope === "manpj"
      ? { label: "Man PJ (Tách riêng)", cls: "bg-indigo-500/30 text-indigo-100 border-indigo-300/40" }
      : brandScope === "all"
        ? { label: "Tất cả (2 hãng · Polo + Man PJ)", cls: "bg-teal-400/25 text-white border-teal-200/40" }
        : { label: "Polomimin (Chi ngày 10)", cls: "bg-emerald-500/25 text-emerald-100 border-emerald-300/40" };

  const handleCopyBank = () => {
    const info = [workshop.soTaiKhoan, workshop.nganHang, workshop.tenXuong]
      .filter(Boolean)
      .join(" - ");
    if (!info) return;
    navigator.clipboard
      ?.writeText(info)
      .then(() => toast.success("Đã copy thông tin chuyển khoản xưởng!"))
      .catch(() => toast.error("Không copy được tự động"));
  };

  const handlePrint = () => {
    const ok = openWorkshopPayrollPrintWindow(workshop, period, brandScope);
    if (!ok) {
      toast.error("Trình duyệt đang chặn popup in — vui lòng cho phép popup rồi thử lại.");
    }
  };

  const handleExport = () => {
    exportWorkshopPayrollExcel(workshop, period, brandScope);
    toast.success(`Đã xuất Excel đối soát cho ${workshop.tenXuong}`);
  };

  const handleSubmitAdj = async (e: React.FormEvent) => {
    e.preventDefault();
    const amount = Math.round(Number(String(adjSoTien).replace(/[^\d]/g, "")) || 0);
    if (amount <= 0) {
      toast.error("Vui lòng nhập số tiền điều chỉnh lớn hơn 0.");
      return;
    }
    if (!adjLyDo.trim()) {
      toast.error("Vui lòng nhập rõ lý do cộng/trừ để minh bạch với xưởng.");
      return;
    }
    setSavingAdj(true);
    try {
      await onAddAdjustment({
        ky: period.ky,
        maXuong: workshop.maXuong,
        brandScope: brandScope === "manpj" ? "manpj" : "polomimin",
        loai: adjLoai,
        nhom: adjNhom,
        soTien: amount,
        lyDo: adjLyDo.trim(),
        maLenhCat: adjMaLC.trim() || undefined,
        ngay: adjNgay || getTodayIsoInPeriod(period),
      });
      setAdjSoTien("");
      setAdjLyDo("");
      setAdjMaLC("");
      setShowAdjForm(false);
    } finally {
      setSavingAdj(false);
    }
  };

  const handleSubmitAdv = async (e: React.FormEvent) => {
    e.preventDefault();
    const amount = Math.round(Number(String(advSoTien).replace(/[^\d]/g, "")) || 0);
    if (amount <= 0) {
      toast.error("Vui lòng nhập số tiền tạm ứng / chi trả lớn hơn 0.");
      return;
    }
    setSavingAdv(true);
    try {
      const defaultDesc = `${brandScope === "manpj" ? "[Man PJ] " : ""}Tạm ứng gia công ${period.labelThang} - ${workshop.tenXuong}`;
      await onCreateAdvance({
        soTien: amount,
        ngay: advNgay || getTodayIsoInPeriod(period),
        hinhThuc: advHinhThuc,
        maLenhCat: advMaLC.trim() || undefined,
        noiDung: advNoiDung.trim() || defaultDesc,
      });
      setAdvSoTien("");
      setAdvMaLC("");
      setAdvNoiDung("");
      setShowAdvForm(false);
    } finally {
      setSavingAdv(false);
    }
  };

  return (
    <Portal>
      <div
        className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-5 bg-black/60 backdrop-blur-xs animate-fade-in"
        onClick={onClose}
      >
        <div
          className="bg-white dark:bg-slate-900 rounded-none sm:rounded-2xl max-w-6xl w-full h-[100dvh] sm:h-auto sm:max-h-[92vh] flex flex-col shadow-2xl border-0 sm:border border-slate-200 dark:border-slate-800 overflow-hidden"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="bg-gradient-to-r from-teal-950 via-teal-900 to-slate-900 text-white p-3.5 sm:p-5 flex items-start justify-between gap-3 sm:gap-4 shrink-0">
            <div className="space-y-1.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-teal-500/20 text-teal-200 border border-teal-400/30 font-mono">
                  {workshop.maXuong}
                </span>
                <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${brandScopePill.cls}`}>
                  {brandScopePill.label}
                </span>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-white/10 text-slate-200">
                  {workshop.chuyenMon}
                </span>
                {workshop.isCustomWorkshop && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-200 border border-amber-400/30">
                    Xưởng ngoài danh bạ tĩnh
                  </span>
                )}
                {workshop.thieuSTK && workshop.conPhaiTraNgay10 > 0 && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/25 text-rose-100 border border-rose-300/40 inline-flex items-center gap-1">
                    <AlertTriangle className="w-3 h-3" /> Thiếu STK ngân hàng
                  </span>
                )}
              </div>
              <h2 className="text-lg sm:text-xl font-black tracking-tight flex items-center gap-2 truncate">
                <Building2 className="w-5 h-5 text-teal-300 shrink-0" />
                <span className="truncate">{workshop.tenXuong}</span>
              </h2>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-300">
                <span className="inline-flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5 text-teal-300" />
                  Kỳ chốt: <b className="text-white">{period.tuNgayLabel} – {period.denNgayLabel}</b>
                </span>
                <span className="inline-flex items-center gap-1">
                  <Wallet className="w-3.5 h-3.5 text-emerald-300" />
                  Ngày phát lương: <b className="text-emerald-300">{period.ngayPhatLuongLabel}</b>
                </span>
                {workshop.sdt && (
                  <span className="inline-flex items-center gap-1 font-mono">
                    <Phone className="w-3.5 h-3.5 text-slate-400" />
                    {formatPhoneVN(workshop.sdt)}
                  </span>
                )}
                {(workshop.soTaiKhoan || workshop.nganHang) && (
                  <button
                    type="button"
                    onClick={handleCopyBank}
                    className="inline-flex items-center flex-wrap gap-1.5 px-2 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-teal-100 transition cursor-pointer max-w-full text-left"
                    title="Copy STK để chuyển khoản ngày 10"
                  >
                    <CreditCard className="w-3.5 h-3.5 shrink-0" />
                    <span className="font-mono font-bold break-all">{workshop.soTaiKhoan || "—"}</span>
                    <span>{workshop.nganHang ? `· ${workshop.nganHang}` : ""}</span>
                    <Copy className="w-3 h-3 opacity-80 shrink-0" />
                  </button>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl bg-white/10 hover:bg-white/20 text-white transition cursor-pointer shrink-0"
              aria-label="Đóng"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto overflow-x-hidden p-3 sm:p-5 space-y-4 sm:space-y-5">
            {/* 4 KPI cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3">
              <div className="p-2.5 sm:p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 min-w-0">
                <div className="text-[10.5px] sm:text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
                  Tổng mã lệnh ({period.labelThang})
                </div>
                <div className="text-xl sm:text-2xl font-black font-mono text-slate-900 dark:text-white mt-1 leading-tight">
                  {workshop.tongMaLenhTrongThang}
                  <span className="text-xs font-bold text-slate-500 ml-1">mã</span>
                </div>
                <div className="text-[11px] text-slate-500 mt-1 flex flex-wrap gap-x-2">
                  <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                    {workshop.soMaLenhDaChot} đã chốt
                  </span>
                  <span>·</span>
                  <span className="text-amber-700 dark:text-amber-400 font-semibold">
                    {workshop.soMaLenhChuaChot} đang làm
                  </span>
                </div>
              </div>

              <div className="p-2.5 sm:p-3.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 min-w-0">
                <div className="text-[10.5px] sm:text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 uppercase tracking-wide">
                  Công nợ chốt (ĐG NK)
                </div>
                <div className="text-[15px] sm:text-xl font-black font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-1 break-words leading-tight">
                  {formatVND(workshop.tongTienChot)}
                </div>
                <div className="text-[11px] text-emerald-800/80 dark:text-emerald-300/80 mt-1 font-mono">
                  {workshop.tongSLDaChot.toLocaleString("vi-VN")} sp hoàn thành
                </div>
              </div>

              <div className="p-2.5 sm:p-3.5 rounded-xl bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800 min-w-0">
                <div className="text-[10.5px] sm:text-[11px] font-semibold text-sky-700 dark:text-sky-300 uppercase tracking-wide">
                  Điều chỉnh &amp; Tạm ứng
                </div>
                <div className="text-[15px] sm:text-xl font-black font-mono tabular-nums text-sky-700 dark:text-sky-400 mt-1 break-words leading-tight">
                  − {formatVND(workshop.daTamUngTrongKy)}
                </div>
                <div className="text-[11px] text-slate-600 dark:text-slate-300 mt-1 font-mono break-words">
                  {workshop.dsTamUng.length} phiếu TƯ
                  {workshop.tongDieuChinhNet !== 0 && (
                    <span
                      className={`ml-1.5 font-bold ${
                        workshop.tongDieuChinhNet > 0 ? "text-emerald-700" : "text-rose-700"
                      }`}
                    >
                      · ĐC: {workshop.tongDieuChinhNet > 0 ? "+" : ""}
                      {formatVND(workshop.tongDieuChinhNet)}
                    </span>
                  )}
                </div>
              </div>

              <div className="p-2.5 sm:p-3.5 rounded-xl bg-teal-50 dark:bg-teal-950/40 border-2 border-teal-500/60 min-w-0">
                <div className="text-[10.5px] sm:text-[11px] font-bold text-teal-800 dark:text-teal-300 uppercase tracking-wide">
                  Còn trả {period.ngayPhatLuongLabel}
                </div>
                <div className="text-[15px] sm:text-xl font-black font-mono tabular-nums text-teal-800 dark:text-teal-200 mt-1 break-words leading-tight">
                  {formatVND(workshop.conPhaiTraNgay10)}
                </div>
                <div className="text-[10.5px] sm:text-[11px] text-teal-700/80 dark:text-teal-300/80 mt-1">
                  {workshop.soDuChuyenKySau > 0 ? (
                    <span className="font-bold text-amber-700 dark:text-amber-300">
                      Dư ứng chuyển kỳ sau: {formatVND(workshop.soDuChuyenKySau)}
                    </span>
                  ) : (
                    "= Chốt kỳ ± ĐC − Tạm ứng"
                  )}
                </div>
              </div>
            </div>

            {/* Subtotal bar by stage + Brand switcher & hidden-brand alert */}
            {onChangeBrandScope && (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl bg-slate-100/90 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wide mr-1">
                    Phạm vi hãng:
                  </span>
                  {([
                    { key: "all", label: "Tất cả (2 hãng)" },
                    { key: "polomimin", label: "Polomimin (Chi ngày 10)" },
                    { key: "manpj", label: "Man PJ (Tách riêng)" },
                  ] as { key: BrandScope; label: string }[]).map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => onChangeBrandScope(opt.key)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                        brandScope === opt.key
                          ? opt.key === "manpj"
                            ? "bg-indigo-700 text-white border-indigo-700"
                            : opt.key === "polomimin"
                              ? "bg-emerald-700 text-white border-emerald-700"
                              : "bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900"
                          : "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                {brandScope === "all" && (workshop.tongTienChotPolomimin > 0 || workshop.tongTienChotManPJ > 0) && (
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono">
                    <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200 font-bold">
                      Polo ({workshop.soMaLenhDaChotPolomimin} mã): {formatVND(workshop.tongTienChotPolomimin)}
                    </span>
                    {workshop.tongTienChotManPJ > 0 && (
                      <span className="px-2 py-0.5 rounded bg-indigo-100 text-indigo-900 dark:bg-indigo-950/60 dark:text-indigo-200 font-bold">
                        Man PJ ({workshop.soMaLenhDaChotManPJ} mã): {formatVND(workshop.tongTienChotManPJ)}
                      </span>
                    )}
                  </div>
                )}
              </div>
            )}

            {brandScope === "polomimin" &&
              (workshop.otherBrandSummary.manpj.soMaDaChot > 0 ||
                workshop.otherBrandSummary.manpj.soMaChuaChot > 0) && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 px-3 py-2.5 text-xs text-indigo-900 dark:text-indigo-200">
                  <div className="flex items-start gap-2">
                    <Scale className="w-4 h-4 shrink-0 mt-0.5 text-indigo-600 dark:text-indigo-400" />
                    <span>
                      Xưởng <b>{workshop.tenXuong}</b> còn có{" "}
                      <b>{workshop.otherBrandSummary.manpj.soMaDaChot}</b> mã <b>Man PJ</b> đã chốt (
                      <b className="font-mono">{formatVND(workshop.otherBrandSummary.manpj.tongTienChot)}</b>)
                      {workshop.otherBrandSummary.manpj.soMaChuaChot > 0
                        ? ` và ${workshop.otherBrandSummary.manpj.soMaChuaChot} mã đang làm`
                        : ""}{" "}
                      đang bị ẩn vì chỉ lọc Polomimin.
                    </span>
                  </div>
                  {onChangeBrandScope && (
                    <button
                      type="button"
                      onClick={() => onChangeBrandScope("all")}
                      className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold transition cursor-pointer shrink-0"
                    >
                      Hiện đủ cả 2 hãng
                    </button>
                  )}
                </div>
              )}

            <div className="tab-scroll-mobile sm:flex-wrap items-center gap-2 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs">
              <span className="font-bold text-slate-600 dark:text-slate-300 uppercase text-[11px] mr-1">
                Cơ cấu chốt kỳ:
              </span>
              {(["may_ao", "may_quan", "in_theu"] as GiaCongStageCategory[]).map((cat) => {
                const st = workshop.theoCongDoan[cat];
                return (
                  <span
                    key={cat}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border font-semibold ${STAGE_BADGE_STYLE[cat]}`}
                  >
                    <span>{GIA_CONG_STAGE_LABELS[cat]}:</span>
                    <span className="font-mono font-bold">{st.tongSL.toLocaleString("vi-VN")} sp</span>
                    <span>=</span>
                    <span className="font-mono font-black">{formatVND(st.tongTien)}</span>
                  </span>
                );
              })}
              {workshop.auditIssueCount > 0 && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-rose-300 bg-rose-50 text-rose-800 font-bold ml-auto">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  {workshop.auditIssueCount} dòng có cảnh báo kiểm toán
                </span>
              )}
            </div>

            {/* BẢNG 1: ĐÃ ĐÓNG GÓI NHẬP KHO — ĐỦ ĐIỀU KIỆN CHỐT LƯƠNG */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs sm:text-sm font-black text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5 uppercase tracking-wide">
                  <PackageCheck className="w-4 h-4" />
                  1. Lệnh cắt ĐÃ đóng gói nhập kho — Đủ điều kiện chốt lương ({workshop.linesDaChot.length} công đoạn / {workshop.soMaLenhDaChot} mã)
                </h3>
                <span className="text-xs font-bold font-mono text-emerald-700 dark:text-emerald-400">
                  Tổng: {formatVND(workshop.tongTienChot)}
                </span>
              </div>

              <div className="rounded-xl border border-emerald-200/80 dark:border-emerald-900 overflow-hidden">
                <div className="block md:hidden">
                  <OrderMobileCardList
                    lines={workshop.linesDaChot}
                    emptyMessage={`Chưa có mã lệnh cắt nào hoàn thành đóng gói nhập kho trong ${period.labelThang}.`}
                    onZoomImage={(payload) => setZoomImage(payload)}
                  />
                </div>
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full min-w-[940px] text-left text-xs">
                    <thead className="bg-emerald-50/90 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-200 border-b border-emerald-200/70 dark:border-emerald-900 text-[11px] font-bold uppercase tracking-wider">
                      <tr>
                        <th className="py-2.5 px-2.5 w-9 text-center">#</th>
                        <th className="py-2.5 px-2.5 w-[64px] text-center">Ảnh SP</th>
                        <th className="py-2.5 px-3">Mã lệnh cắt &amp; SP</th>
                        <th className="py-2.5 px-2.5 text-center">Công đoạn</th>
                        <th className="py-2.5 px-2.5 text-center">Ngày về kho / ĐG</th>
                        <th className="py-2.5 px-3 text-right">SL (3 mốc)</th>
                        <th className="py-2.5 px-3 text-right">Đơn giá</th>
                        <th className="py-2.5 px-3 text-right">Thành tiền</th>
                        <th className="py-2.5 px-3 text-center">Trạng thái</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800 bg-white dark:bg-slate-900">
                      {workshop.linesDaChot.length === 0 ? (
                        <tr>
                          <td colSpan={9} className="py-8 text-center text-slate-400">
                            Chưa có mã lệnh cắt nào hoàn thành đóng gói nhập kho trong {period.labelThang}.
                          </td>
                        </tr>
                      ) : (
                        workshop.linesDaChot.map((line, i) => {
                          const loaiInfo = getLineLoaiSPInfo(line);
                          const visibleColors = line.dsMauNames.slice(0, 3);
                          const extraColors = Math.max(0, line.dsMauNames.length - visibleColors.length);
                          return (
                            <tr
                              key={line.key}
                              className={`transition-colors ${
                                line.thieuDonGia || line.donGiaBatThuong
                                  ? "bg-amber-50/60 dark:bg-amber-950/15 hover:bg-amber-100/50"
                                  : i % 2 === 1
                                    ? "bg-slate-50/40 dark:bg-slate-800/20 hover:bg-emerald-50/40 dark:hover:bg-emerald-950/20"
                                    : "hover:bg-emerald-50/40 dark:hover:bg-emerald-950/20"
                              }`}
                            >
                              <td className="py-2.5 px-2.5 text-center text-slate-400 font-mono">{i + 1}</td>
                              <td className="py-2 px-2.5">
                                <div className="flex justify-center">
                                  <OrderThumbButton
                                    src={line.hinhAnh}
                                    maSP={line.maSP}
                                    tenSP={line.tenSP}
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
                                </div>
                              </td>
                              <td className="py-2.5 px-3">
                                <div className="space-y-1">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <Link
                                      href={`/lenh-cat?id=${encodeURIComponent(line.lenhCatId)}`}
                                      title={`Bấm để mở lệnh cắt ${line.lenhCatId}`}
                                      className="inline-flex items-center gap-1 text-sm font-mono font-black tracking-tight text-teal-700 dark:text-teal-400 hover:underline"
                                    >
                                      <span>{line.lenhCatId}</span>
                                      <ExternalLink className="w-3.5 h-3.5 opacity-75" />
                                    </Link>
                                    <span className="font-mono font-extrabold text-xs px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700">
                                      {line.maSP}
                                    </span>
                                    <span className={`inline-flex items-center px-1.5 py-0.5 rounded border text-[10px] font-bold whitespace-nowrap ${loaiInfo.style}`}>
                                      {loaiInfo.label}
                                    </span>
                                    {line.thuongHieu && <BrandLogoBadge thuongHieu={line.thuongHieu} size="xs" />}
                                    {line.thuongHieuNormalized === "ManPJ" && (
                                      <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-bold border bg-indigo-50 text-indigo-800 border-indigo-200 whitespace-nowrap">
                                        {line.coCheManPJ === "chi-ho-thu-lai" ? "Chi hộ" : "Man PJ tự chi"}
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[260px]">
                                    <span>Tạo: {formatOrderDateVN(line.ngayTaoLenh)}</span>
                                    {line.tenSP && <span className="mx-1">· {line.tenSP}</span>}
                                    {line.khachHang && (
                                      <span className="text-indigo-700 dark:text-indigo-300 font-semibold ml-1">
                                        (KH: {line.khachHang})
                                      </span>
                                    )}
                                  </div>
                                  {visibleColors.length > 0 && (
                                    <div className="flex flex-wrap items-center gap-1">
                                      {visibleColors.map((mau) => (
                                        <span
                                          key={mau}
                                          className="inline-flex items-center px-1.5 py-[1px] rounded-full text-[10px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-slate-700"
                                        >
                                          {mau}
                                        </span>
                                      ))}
                                      {extraColors > 0 && (
                                        <span className="text-[10px] font-bold text-slate-400">+{extraColors} màu</span>
                                      )}
                                    </div>
                                  )}
                                  <OrderAuditBadges line={line} />
                                </div>
                              </td>
                              <td className="py-2.5 px-2.5 text-center">
                                <span
                                  className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-bold whitespace-nowrap ${STAGE_BADGE_STYLE[line.stageCategory]}`}
                                >
                                  {GIA_CONG_STAGE_LABELS[line.stageCategory]}
                                </span>
                              </td>
                              <td className="py-2.5 px-2.5 text-center font-mono">
                                <div className="font-semibold text-slate-700 dark:text-slate-200">
                                  {formatOrderDateVN(line.ngayDongGoiNhapKho || line.ngayVeCongTy)}
                                </div>
                                <div className="text-[10px] font-sans text-slate-400">
                                  {line.nguonNgay === "kiem_dem"
                                    ? "Phiếu giao về"
                                    : line.nguonNgay === "dong_goi"
                                      ? "Đóng gói HT"
                                      : line.nguonNgay === "nhap_kho"
                                        ? "Nhập kho HT"
                                        : line.nguonNgay === "ngay_cap_nhat"
                                          ? "Ngày cập nhật"
                                          : line.nguonNgay === "ngay_tao"
                                            ? "Ngày tạo lệnh"
                                            : "Cập nhật CĐ"}
                                </div>
                              </td>
                              <td className="py-2.5 px-3 text-right">
                                <OrderQtyMilestones line={line} />
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono font-semibold text-slate-700 dark:text-slate-200">
                                {line.thieuDonGia ? (
                                  <span className="text-amber-600 font-bold inline-flex items-center gap-1">
                                    <AlertTriangle className="w-3 h-3" /> 0 đ
                                  </span>
                                ) : (
                                  <span className={line.donGiaBatThuong ? "text-amber-700 font-black" : ""}>
                                    {formatVND(line.donGia)}
                                  </span>
                                )}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono font-black text-emerald-700 dark:text-emerald-400">
                                {formatVND(line.thanhTien)}
                              </td>
                              <td className="py-2.5 px-3 text-center">
                                {line.thieuDonGia ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 whitespace-nowrap">
                                    Thiếu đơn giá
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 whitespace-nowrap">
                                    <CheckCircle2 className="w-3 h-3" /> Đủ ĐK chốt
                                  </span>
                                )}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            {/* BẢNG 2: ĐANG GIA CÔNG / CHƯA ĐÓNG GÓI NHẬP KHO */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs sm:text-sm font-black text-amber-800 dark:text-amber-300 flex items-center gap-1.5 uppercase tracking-wide">
                  <Clock className="w-4 h-4" />
                  2. Lệnh cắt ĐANG làm / Chưa đóng gói nhập kho ({workshop.linesChuaChot.length} công đoạn / {workshop.soMaLenhChuaChot} mã)
                </h3>
                <span className="text-xs font-bold text-amber-700 dark:text-amber-400">
                  Dự kiến: {formatVND(workshop.tongTienDuKienChuaChot)} (Chưa tính lương {period.ngayPhatLuongLabel})
                </span>
              </div>

              {workshop.linesChuaChot.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-700 py-5 text-center text-xs text-slate-400">
                  Không có mã lệnh cắt nào đang chờ giao / chưa đóng gói nhập kho.
                </div>
              ) : (
                <div className="rounded-xl border border-amber-200/80 dark:border-amber-900 overflow-hidden">
                  <div className="block md:hidden">
                    <OrderMobileCardList
                      lines={workshop.linesChuaChot}
                      emptyMessage="Không có mã lệnh cắt nào đang chờ giao / chưa đóng gói nhập kho."
                      onZoomImage={(payload) => setZoomImage(payload)}
                    />
                  </div>
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full min-w-[900px] text-left text-xs">
                      <thead className="bg-amber-50/90 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 border-b border-amber-200/70 dark:border-amber-900 text-[11px] font-bold uppercase tracking-wider">
                        <tr>
                          <th className="py-2.5 px-2.5 w-9 text-center">#</th>
                          <th className="py-2.5 px-2.5 w-[64px] text-center">Ảnh SP</th>
                          <th className="py-2.5 px-3">Mã lệnh cắt &amp; SP</th>
                          <th className="py-2.5 px-2.5 text-center">Công đoạn</th>
                          <th className="py-2.5 px-2.5 text-center">Ngày tạo</th>
                          <th className="py-2.5 px-3 text-right">SL (3 mốc)</th>
                          <th className="py-2.5 px-3 text-right">Đơn giá</th>
                          <th className="py-2.5 px-3 text-right">Tạm tính</th>
                          <th className="py-2.5 px-3 text-center">Ghi chú</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800 bg-white dark:bg-slate-900">
                        {workshop.linesChuaChot.map((line, i) => {
                          const loaiInfo = getLineLoaiSPInfo(line);
                          const visibleColors = line.dsMauNames.slice(0, 3);
                          const extraColors = Math.max(0, line.dsMauNames.length - visibleColors.length);
                          return (
                            <tr
                              key={line.key}
                              className={`transition-colors ${
                                i % 2 === 1
                                  ? "bg-slate-50/40 dark:bg-slate-800/20 hover:bg-amber-50/30 dark:hover:bg-amber-950/15"
                                  : "hover:bg-amber-50/30 dark:hover:bg-amber-950/15"
                              }`}
                            >
                              <td className="py-2.5 px-2.5 text-center text-slate-400 font-mono">{i + 1}</td>
                              <td className="py-2 px-2.5">
                                <div className="flex justify-center">
                                  <OrderThumbButton
                                    src={line.hinhAnh}
                                    maSP={line.maSP}
                                    tenSP={line.tenSP}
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
                                </div>
                              </td>
                              <td className="py-2.5 px-3">
                                <div className="space-y-1">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <Link
                                      href={`/lenh-cat?id=${encodeURIComponent(line.lenhCatId)}`}
                                      title={`Bấm để mở lệnh cắt ${line.lenhCatId}`}
                                      className="inline-flex items-center gap-1 text-sm font-mono font-black tracking-tight text-slate-800 dark:text-slate-100 hover:underline"
                                    >
                                      <span>{line.lenhCatId}</span>
                                      <ExternalLink className="w-3.5 h-3.5 opacity-70" />
                                    </Link>
                                    <span className="font-mono font-extrabold text-xs px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700">
                                      {line.maSP}
                                    </span>
                                    <span className={`inline-flex items-center px-1.5 py-0.5 rounded border text-[10px] font-bold whitespace-nowrap ${loaiInfo.style}`}>
                                      {loaiInfo.label}
                                    </span>
                                    {line.thuongHieu && <BrandLogoBadge thuongHieu={line.thuongHieu} size="xs" />}
                                    {line.thuongHieuNormalized === "ManPJ" && (
                                      <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-bold border bg-indigo-50 text-indigo-800 border-indigo-200 whitespace-nowrap">
                                        {line.coCheManPJ === "chi-ho-thu-lai" ? "Chi hộ" : "Man PJ tự chi"}
                                      </span>
                                    )}
                                  </div>
                                  {(line.tenSP || line.khachHang) && (
                                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[260px]">
                                      {line.tenSP && <span>{line.tenSP}</span>}
                                      {line.khachHang && (
                                        <span className="text-indigo-700 dark:text-indigo-300 font-semibold ml-1">
                                          (KH: {line.khachHang})
                                        </span>
                                      )}
                                    </div>
                                  )}
                                  {visibleColors.length > 0 && (
                                    <div className="flex flex-wrap items-center gap-1">
                                      {visibleColors.map((mau) => (
                                        <span
                                          key={mau}
                                          className="inline-flex items-center px-1.5 py-[1px] rounded-full text-[10px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-slate-700"
                                        >
                                          {mau}
                                        </span>
                                      ))}
                                      {extraColors > 0 && (
                                        <span className="text-[10px] font-bold text-slate-400">+{extraColors} màu</span>
                                      )}
                                    </div>
                                  )}
                                  <OrderAuditBadges line={line} />
                                </div>
                              </td>
                              <td className="py-2.5 px-2.5 text-center">
                                <span
                                  className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-bold whitespace-nowrap ${STAGE_BADGE_STYLE[line.stageCategory]}`}
                                >
                                  {GIA_CONG_STAGE_LABELS[line.stageCategory]}
                                </span>
                              </td>
                              <td className="py-2.5 px-2.5 text-center font-mono text-slate-600 dark:text-slate-300">
                                {formatOrderDateVN(line.ngayTaoLenh)}
                              </td>
                              <td className="py-2.5 px-3 text-right">
                                <OrderQtyMilestones line={line} />
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono text-slate-600 dark:text-slate-300">
                                {formatVND(line.donGia)}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono font-bold text-amber-700 dark:text-amber-400">
                                {formatVND(line.thanhTien)}
                              </td>
                              <td className="py-2.5 px-3 text-center text-[11px] text-amber-700 dark:text-amber-300 font-semibold whitespace-nowrap">
                                Chờ đóng gói NK
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>

            {/* BẢNG 3: ĐIỀU CHỈNH CÔNG NỢ KỲ NÀY (+/-) */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs sm:text-sm font-black text-indigo-800 dark:text-indigo-300 flex items-center gap-1.5 uppercase tracking-wide">
                  <Scale className="w-4 h-4" />
                  3. Điều chỉnh công nợ kỳ này (+ Cộng thêm / − Khấu trừ) ({workshop.dsDieuChinh.length} khoản)
                </h3>
                <div className="flex items-center gap-2">
                  {workshop.tongDieuChinhNet !== 0 && (
                    <span
                      className={`text-xs font-mono font-black ${
                        workshop.tongDieuChinhNet > 0 ? "text-emerald-700 dark:text-emerald-400" : "text-rose-700 dark:text-rose-400"
                      }`}
                    >
                      Thuần: {workshop.tongDieuChinhNet > 0 ? "+" : ""}
                      {formatVND(workshop.tongDieuChinhNet)}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowAdjForm((v) => !v)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold transition cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{showAdjForm ? "Đóng form" : "Thêm điều chỉnh"}</span>
                  </button>
                </div>
              </div>

              {showAdjForm && (
                <form
                  onSubmit={(e) => void handleSubmitAdj(e)}
                  className="rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/50 dark:bg-indigo-950/25 p-3.5 space-y-3 text-xs"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                    <div className="flex items-center gap-1 bg-white dark:bg-slate-900 p-1 rounded-lg border border-slate-200 dark:border-slate-700">
                      <button
                        type="button"
                        onClick={() => setAdjLoai("tru")}
                        className={`flex-1 py-1.5 rounded-md font-bold text-[11px] transition cursor-pointer ${
                          adjLoai === "tru" ? "bg-rose-600 text-white" : "text-slate-600 dark:text-slate-300"
                        }`}
                      >
                        − Khấu trừ
                      </button>
                      <button
                        type="button"
                        onClick={() => setAdjLoai("cong")}
                        className={`flex-1 py-1.5 rounded-md font-bold text-[11px] transition cursor-pointer ${
                          adjLoai === "cong" ? "bg-emerald-600 text-white" : "text-slate-600 dark:text-slate-300"
                        }`}
                      >
                        + Cộng thêm
                      </button>
                    </div>
                    <select
                      value={adjNhom}
                      onChange={(e) => setAdjNhom(e.target.value as AdjustmentCategory)}
                      className="min-h-[40px] px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold"
                    >
                      {ADJUSTMENT_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {ADJUSTMENT_CATEGORY_LABELS[cat]}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={adjSoTien}
                      onChange={(e) => setAdjSoTien(e.target.value)}
                      placeholder="Số tiền (VNĐ) *"
                      className="min-h-[40px] px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono font-bold"
                    />
                    <input
                      type="date"
                      value={adjNgay}
                      onChange={(e) => setAdjNgay(e.target.value)}
                      className="min-h-[40px] px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <input
                      type="text"
                      value={adjLyDo}
                      onChange={(e) => setAdjLyDo(e.target.value)}
                      placeholder="Lý do chi tiết (VD: Đền 5 áo rách vải, ship hộ...) *"
                      className="min-h-[40px] sm:col-span-2 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                    />
                    <input
                      type="text"
                      value={adjMaLC}
                      onChange={(e) => setAdjMaLC(e.target.value)}
                      placeholder="Mã lệnh liên quan (tùy chọn)"
                      className="min-h-[40px] px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                    />
                  </div>
                  <div className="grid grid-cols-2 sm:flex sm:justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowAdjForm(false)}
                      className="min-h-[40px] px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold cursor-pointer"
                    >
                      Hủy
                    </button>
                    <button
                      type="submit"
                      disabled={savingAdj}
                      className="min-h-[40px] px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold cursor-pointer disabled:opacity-60"
                    >
                      {savingAdj ? "Đang lưu..." : "Lưu điều chỉnh"}
                    </button>
                  </div>
                </form>
              )}

              {workshop.dsDieuChinh.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-700 py-4 text-center text-xs text-slate-400">
                  Chưa có khoản cộng thêm / khấu trừ nào trong {period.labelThang}.
                </div>
              ) : (
                <div className="rounded-xl border border-indigo-200 dark:border-indigo-900 overflow-hidden">
                  <div className="block md:hidden divide-y divide-slate-100 dark:divide-slate-800 bg-white dark:bg-slate-900">
                    {workshop.dsDieuChinh.map((adj) => (
                      <div key={adj.id} className="p-3 flex items-start justify-between gap-2.5 text-xs">
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                adj.loai === "cong"
                                  ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                                  : "bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300"
                              }`}
                            >
                              {adj.loai === "cong" ? "+ Cộng thêm" : "− Khấu trừ"}
                            </span>
                            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                              {ADJUSTMENT_CATEGORY_LABELS[adj.nhom] || adj.nhom}
                            </span>
                            <span className="text-[10.5px] font-mono text-slate-400">
                              {formatOrderDateVN(adj.ngay)}
                            </span>
                          </div>
                          <div className="text-slate-800 dark:text-slate-100 font-medium break-words">
                            {adj.lyDo}
                            {adj.maLenhCat && (
                              <span className="ml-1.5 font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                                {adj.maLenhCat}
                              </span>
                            )}
                          </div>
                          <div
                            className={`font-mono font-black text-sm ${
                              adj.loai === "cong"
                                ? "text-emerald-700 dark:text-emerald-400"
                                : "text-rose-700 dark:text-rose-400"
                            }`}
                          >
                            {adj.loai === "cong" ? "+" : "−"} {formatVND(adj.soTien)}
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={deletingAdjId === adj.id}
                          onClick={async () => {
                            setDeletingAdjId(adj.id);
                            try {
                              await onDeleteAdjustment(adj.id);
                            } finally {
                              setDeletingAdjId(null);
                            }
                          }}
                          title="Xóa khoản điều chỉnh này"
                          className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition cursor-pointer shrink-0 disabled:opacity-50"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                  <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-indigo-50 dark:bg-indigo-950/40 text-indigo-900 dark:text-indigo-200 border-b border-indigo-200 dark:border-indigo-900 text-[11px] font-bold uppercase">
                      <tr>
                        <th className="py-2 px-3">Ngày</th>
                        <th className="py-2 px-3">Loại</th>
                        <th className="py-2 px-3">Nhóm</th>
                        <th className="py-2 px-3">Lý do</th>
                        <th className="py-2 px-3 text-right">Số tiền</th>
                        <th className="py-2 px-2.5 w-10 text-center" />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800 bg-white dark:bg-slate-900">
                      {workshop.dsDieuChinh.map((adj) => (
                        <tr key={adj.id}>
                          <td className="py-2 px-3 font-mono text-slate-600 dark:text-slate-300">
                            {formatOrderDateVN(adj.ngay)}
                          </td>
                          <td className="py-2 px-3">
                            <span
                              className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                adj.loai === "cong"
                                  ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                                  : "bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300"
                              }`}
                            >
                              {adj.loai === "cong" ? "+ Cộng thêm" : "− Khấu trừ"}
                            </span>
                          </td>
                          <td className="py-2 px-3 text-slate-600 dark:text-slate-300">
                            {ADJUSTMENT_CATEGORY_LABELS[adj.nhom] || adj.nhom}
                          </td>
                          <td className="py-2 px-3 text-slate-800 dark:text-slate-100">
                            {adj.lyDo}
                            {adj.maLenhCat && (
                              <span className="ml-1.5 font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                                {adj.maLenhCat}
                              </span>
                            )}
                          </td>
                          <td
                            className={`py-2 px-3 text-right font-mono font-bold ${
                              adj.loai === "cong" ? "text-emerald-700 dark:text-emerald-400" : "text-rose-700 dark:text-rose-400"
                            }`}
                          >
                            {adj.loai === "cong" ? "+" : "−"} {formatVND(adj.soTien)}
                          </td>
                          <td className="py-2 px-2.5 text-center">
                            <button
                              type="button"
                              disabled={deletingAdjId === adj.id}
                              onClick={async () => {
                                setDeletingAdjId(adj.id);
                                try {
                                  await onDeleteAdjustment(adj.id);
                                } finally {
                                  setDeletingAdjId(null);
                                }
                              }}
                              title="Xóa khoản điều chỉnh này"
                              className="p-1 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition cursor-pointer disabled:opacity-50"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  </div>
                </div>
              )}
            </div>

            {/* BẢNG 4: TẠM ỨNG / CHI TRẢ TRONG KỲ + PHÁT HIỆN PHIẾU CHI KHÁC */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs sm:text-sm font-black text-sky-800 dark:text-sky-300 flex items-center gap-1.5 uppercase tracking-wide">
                  <Wallet className="w-4 h-4" />
                  4. Tạm ứng / Chi trả trong {period.labelThang} ({workshop.dsTamUng.length} phiếu)
                </h3>
                <button
                  type="button"
                  onClick={() => setShowAdvForm((v) => !v)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-[11px] font-bold transition cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{showAdvForm ? "Đóng form" : "Tạo phiếu Tạm ứng / Chi trả"}</span>
                </button>
              </div>

              {showAdvForm && (
                <form
                  onSubmit={(e) => void handleSubmitAdv(e)}
                  className="rounded-xl border border-sky-200 dark:border-sky-800 bg-sky-50/50 dark:bg-sky-950/25 p-3.5 space-y-3 text-xs"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                    <input
                      type="text"
                      inputMode="numeric"
                      value={advSoTien}
                      onChange={(e) => setAdvSoTien(e.target.value)}
                      placeholder="Số tiền tạm ứng (VNĐ) *"
                      className="min-h-[40px] px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono font-bold"
                    />
                    <input
                      type="date"
                      value={advNgay}
                      onChange={(e) => setAdvNgay(e.target.value)}
                      className="min-h-[40px] px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                    />
                    <select
                      value={advHinhThuc}
                      onChange={(e) => setAdvHinhThuc(e.target.value as "chuyen_khoan" | "tien_mat")}
                      className="min-h-[40px] px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold"
                    >
                      <option value="chuyen_khoan">Chuyển khoản</option>
                      <option value="tien_mat">Tiền mặt</option>
                    </select>
                    <input
                      type="text"
                      value={advMaLC}
                      onChange={(e) => setAdvMaLC(e.target.value)}
                      placeholder="Mã lệnh cắt (tùy chọn)"
                      className="min-h-[40px] px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                    />
                  </div>
                  <input
                    type="text"
                    value={advNoiDung}
                    onChange={(e) => setAdvNoiDung(e.target.value)}
                    placeholder={`Nội dung (tự động gắn ${workshop.maXuong} - ${workshop.tenXuong} vào Sổ quỹ Thu Chi)`}
                    className="min-h-[40px] w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                  <div className="grid grid-cols-2 sm:flex sm:justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowAdvForm(false)}
                      className="min-h-[40px] px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold cursor-pointer"
                    >
                      Hủy
                    </button>
                    <button
                      type="submit"
                      disabled={savingAdv}
                      className="min-h-[40px] px-3.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white font-bold cursor-pointer disabled:opacity-60"
                    >
                      {savingAdv ? "Đang tạo..." : "Lưu vào Sổ quỹ Thu Chi"}
                    </button>
                  </div>
                </form>
              )}

              {workshop.dsChiNghiTamUng.length > 0 && (
                <div className="rounded-xl border border-amber-300 bg-amber-50/80 dark:bg-amber-950/30 dark:border-amber-800 p-3 space-y-2 text-xs">
                  <div className="font-bold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>
                      Phát hiện {workshop.dsChiNghiTamUng.length} phiếu chi mục khác có nhắc đến xưởng này (chưa được trừ vào công nợ):
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    {workshop.dsChiNghiTamUng.map((exp) => (
                      <div
                        key={exp.id}
                        className="flex flex-wrap items-center justify-between gap-2 bg-white/90 dark:bg-slate-900 rounded-lg border border-amber-200 dark:border-amber-900 px-2.5 py-2"
                      >
                        <div className="min-w-0 flex-1">
                          <span className="font-mono font-bold text-slate-700 dark:text-slate-200">{exp.id}</span>
                          <span className="mx-1.5 text-slate-300">·</span>
                          <span className="font-mono text-slate-500">{formatOrderDateVN(exp.ngay)}</span>
                          <span className="mx-1.5 text-slate-300">·</span>
                          <span className="font-mono font-bold text-amber-700 dark:text-amber-400">
                            {formatVND(exp.soTien)}
                          </span>
                          <div className="text-[11px] text-slate-600 dark:text-slate-300 truncate">
                            {exp.noiDung || exp.nguoiNhan} <span className="text-slate-400">(mục: {exp.danhMuc})</span>
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={convertingId === exp.id}
                          onClick={async () => {
                            setConvertingId(exp.id);
                            try {
                              await onConvertSuspectExpense(exp.id);
                            } finally {
                              setConvertingId(null);
                            }
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold transition cursor-pointer shrink-0 disabled:opacity-60"
                        >
                          <ArrowRightLeft className="w-3 h-3" />
                          <span>{convertingId === exp.id ? "Đang gắn..." : "Gắn làm Tạm ứng xưởng này"}</span>
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {workshop.dsTamUng.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-700 py-4 text-center text-xs text-slate-400">
                  Chưa có phiếu tạm ứng / chi trả gia công nào trong {period.labelThang}.
                </div>
              ) : (
                <div className="rounded-xl border border-sky-200 dark:border-sky-900 overflow-hidden">
                  <div className="block md:hidden divide-y divide-slate-100 dark:divide-slate-800 bg-white dark:bg-slate-900">
                    {workshop.dsTamUng.map((tu) => (
                      <div key={tu.id} className="p-3 space-y-1 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="font-mono font-bold text-slate-800 dark:text-slate-100 truncate">
                              {tu.id}
                            </span>
                            <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                              {formatOrderDateVN(tu.ngay)}
                            </span>
                          </div>
                          <span className="font-mono font-black text-sky-700 dark:text-sky-400 shrink-0">
                            {formatVND(tu.soTien)}
                          </span>
                        </div>
                        <div className="text-slate-700 dark:text-slate-300 break-words">
                          {tu.noiDung || tu.nguoiNhan || "Tạm ứng gia công"}
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-sky-50 dark:bg-sky-950/40 text-sky-900 dark:text-sky-200 border-b border-sky-200 dark:border-sky-900 text-[11px] font-bold uppercase">
                      <tr>
                        <th className="py-2 px-3">Mã phiếu</th>
                        <th className="py-2 px-3">Ngày chi</th>
                        <th className="py-2 px-3">Nội dung</th>
                        <th className="py-2 px-3 text-right">Số tiền</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800 bg-white dark:bg-slate-900">
                      {workshop.dsTamUng.map((tu) => (
                        <tr key={tu.id}>
                          <td className="py-2 px-3 font-mono font-semibold text-slate-700 dark:text-slate-200">
                            {tu.id}
                          </td>
                          <td className="py-2 px-3 font-mono text-slate-600 dark:text-slate-300">
                            {formatOrderDateVN(tu.ngay)}
                          </td>
                          <td className="py-2 px-3 text-slate-700 dark:text-slate-200">
                            {tu.noiDung || tu.nguoiNhan || "Tạm ứng gia công"}
                          </td>
                          <td className="py-2 px-3 text-right font-mono font-bold text-sky-700 dark:text-sky-400">
                            {formatVND(tu.soTien)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Footer */}
          <div className="p-3 sm:p-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:pb-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/90 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 shrink-0">
            <div className="hidden sm:block text-[11px] text-slate-500">
              Quy định: Chỉ chốt công khi hàng đã về công ty &amp; hoàn thành <b>Đóng gói / Nhập kho</b> · Phát lương ngày <b>{period.ngayPhatLuongLabel}</b>{lastSyncedLabel ? <> · Dữ liệu đồng bộ lúc <b className="font-mono">{lastSyncedLabel}</b></> : null}.
            </div>
            <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 w-full sm:w-auto">
              <button
                type="button"
                onClick={handlePrint}
                className="min-h-[40px] justify-center px-3.5 py-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-4 h-4 text-teal-600 shrink-0" />
                <span>In A4</span>
              </button>
              <button
                type="button"
                onClick={handleExport}
                className="min-h-[40px] justify-center px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-4 h-4 shrink-0" />
                <span>Xuất Excel</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="col-span-2 sm:col-span-1 min-h-[40px] justify-center px-4 py-2 rounded-xl bg-slate-200 hover:bg-slate-300 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-800 dark:text-white text-xs font-bold cursor-pointer"
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      </div>

      <ImageLightbox
        src={zoomImage?.src ?? null}
        alt={zoomImage?.alt}
        badge={zoomImage?.badge}
        gallery={zoomImage?.gallery}
        onChange={(newSrc) => {
          setZoomImage((prev) => {
            if (!prev) return null;
            const matchedLine = allLines.find((l) => l.hinhAnh === newSrc);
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
    </Portal>
  );
}
