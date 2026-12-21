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
} from "lucide-react";
import { toast } from "sonner";
import { Portal } from "@/components/ui/Portal";
import { BrandLogoBadge } from "@/components/ui/BrandLogoBadge";
import ImageLightbox from "@/components/ui/ImageLightbox";
import { formatVND } from "@/lib/data/real-data";
import {
  GIA_CONG_STAGE_LABELS,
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
  OrderThumbButton,
  SOURCE_QTY_LABEL,
  STAGE_BADGE_STYLE,
  buildOrderGallery,
  formatOrderDateVN,
  getLineLoaiSPInfo,
  type ZoomPreviewState,
} from "./OutsourceOrderRowCells";

export function WorkshopDetailModal({
  workshop,
  period,
  lastSyncedLabel,
  onClose,
}: {
  workshop: WorkshopPayrollSummary;
  period: PayrollPeriodInfo;
  lastSyncedLabel?: string;
  onClose: () => void;
}) {
  const [zoomImage, setZoomImage] = useState<ZoomPreviewState | null>(null);

  const allLines = useMemo(
    () => [...workshop.linesDaChot, ...workshop.linesChuaChot],
    [workshop.linesDaChot, workshop.linesChuaChot]
  );
  const workshopGallery = useMemo(() => buildOrderGallery(allLines), [allLines]);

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
    const ok = openWorkshopPayrollPrintWindow(workshop, period);
    if (!ok) {
      toast.error("Trình duyệt đang chặn popup in — vui lòng cho phép popup rồi thử lại.");
    }
  };

  const handleExport = () => {
    exportWorkshopPayrollExcel(workshop, period);
    toast.success(`Đã xuất Excel đối soát cho ${workshop.tenXuong}`);
  };

  return (
    <Portal>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-5 bg-black/60 backdrop-blur-xs animate-fade-in overflow-y-auto"
        onClick={onClose}
      >
        <div
          className="bg-white dark:bg-slate-900 rounded-2xl max-w-6xl w-full max-h-[92vh] flex flex-col shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden my-auto"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="bg-gradient-to-r from-teal-950 via-teal-900 to-slate-900 text-white p-4 sm:p-5 flex items-start justify-between gap-4 shrink-0">
            <div className="space-y-1.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-teal-500/20 text-teal-200 border border-teal-400/30 font-mono">
                  {workshop.maXuong}
                </span>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-white/10 text-slate-200">
                  {workshop.chuyenMon}
                </span>
                {workshop.isCustomWorkshop && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-200 border border-amber-400/30">
                    Xưởng ngoài danh bạ tĩnh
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
                    className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-white/10 hover:bg-white/20 text-teal-100 transition cursor-pointer"
                    title="Copy STK để chuyển khoản ngày 10"
                  >
                    <CreditCard className="w-3.5 h-3.5" />
                    <span className="font-mono font-bold">{workshop.soTaiKhoan || "—"}</span>
                    <span>{workshop.nganHang ? `· ${workshop.nganHang}` : ""}</span>
                    <Copy className="w-3 h-3 opacity-80" />
                  </button>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition cursor-pointer shrink-0"
              aria-label="Đóng"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-5">
            {/* 4 KPI cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
                  Tổng mã lệnh cắt ({period.labelThang})
                </div>
                <div className="text-2xl font-black font-mono text-slate-900 dark:text-white mt-1">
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

              <div className="p-3.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800">
                <div className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 uppercase tracking-wide">
                  Công nợ chốt (Đóng gói NK)
                </div>
                <div className="text-xl sm:text-2xl font-black font-mono text-emerald-700 dark:text-emerald-400 mt-1 truncate">
                  {formatVND(workshop.tongTienChot)}
                </div>
                <div className="text-[11px] text-emerald-800/80 dark:text-emerald-300/80 mt-1 font-mono">
                  {workshop.tongSLDaChot.toLocaleString("vi-VN")} sp hoàn thành
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800">
                <div className="text-[11px] font-semibold text-sky-700 dark:text-sky-300 uppercase tracking-wide">
                  Đã tạm ứng trong kỳ
                </div>
                <div className="text-xl sm:text-2xl font-black font-mono text-sky-700 dark:text-sky-400 mt-1 truncate">
                  {formatVND(workshop.daTamUngTrongKy)}
                </div>
                <div className="text-[11px] text-sky-800/80 dark:text-sky-300/80 mt-1">
                  {workshop.dsTamUng.length} phiếu chi tạm ứng
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-teal-50 dark:bg-teal-950/40 border-2 border-teal-500/60">
                <div className="text-[11px] font-bold text-teal-800 dark:text-teal-300 uppercase tracking-wide">
                  Còn phát lương {period.ngayPhatLuongLabel}
                </div>
                <div className="text-xl sm:text-2xl font-black font-mono text-teal-800 dark:text-teal-200 mt-1 truncate">
                  {formatVND(workshop.conPhaiTraNgay10)}
                </div>
                <div className="text-[11px] text-teal-700/80 dark:text-teal-300/80 mt-1">
                  = Chốt kỳ − Đã tạm ứng
                </div>
              </div>
            </div>

            {/* Subtotal bar by stage */}
            <div className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 px-3.5 py-2.5 text-xs">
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
              {workshop.soDongThieuDonGia > 0 && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-amber-300 bg-amber-50 text-amber-800 font-bold ml-auto">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  {workshop.soDongThieuDonGia} dòng chưa nhập đơn giá (0 đ)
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
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[920px] text-left text-xs">
                    <thead className="bg-emerald-50/90 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-200 border-b border-emerald-200/70 dark:border-emerald-900 text-[11px] font-bold uppercase tracking-wider">
                      <tr>
                        <th className="py-2.5 px-2.5 w-9 text-center">#</th>
                        <th className="py-2.5 px-2.5 w-[64px] text-center">Ảnh SP</th>
                        <th className="py-2.5 px-3">Mã lệnh cắt &amp; SP</th>
                        <th className="py-2.5 px-2.5 text-center">Công đoạn</th>
                        <th className="py-2.5 px-2.5 text-center">Ngày về kho / ĐG</th>
                        <th className="py-2.5 px-3 text-right">SL SP</th>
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
                                line.thieuDonGia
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
                                      href={`/lenh-cat?search=${encodeURIComponent(line.lenhCatId)}`}
                                      className="inline-flex items-center gap-1 font-mono font-black text-teal-700 dark:text-teal-400 hover:underline"
                                    >
                                      <span>{line.lenhCatId}</span>
                                      <ExternalLink className="w-3 h-3 opacity-70" />
                                    </Link>
                                    <span className="font-mono font-bold text-[11px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700">
                                      {line.maSP}
                                    </span>
                                    <span className={`inline-flex items-center px-1.5 py-0.5 rounded border text-[10px] font-bold whitespace-nowrap ${loaiInfo.style}`}>
                                      {loaiInfo.label}
                                    </span>
                                    {line.thuongHieu && <BrandLogoBadge thuongHieu={line.thuongHieu} size="xs" />}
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
                                        : "Cập nhật CĐ"}
                                </div>
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono">
                                <div className="font-bold text-slate-900 dark:text-white">
                                  {line.soLuong.toLocaleString("vi-VN")}
                                </div>
                                <div className="text-[10px] font-sans text-slate-400">
                                  {SOURCE_QTY_LABEL[line.nguonSL]}
                                </div>
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono font-semibold text-slate-700 dark:text-slate-200">
                                {line.thieuDonGia ? (
                                  <span className="text-amber-600 font-bold inline-flex items-center gap-1">
                                    <AlertTriangle className="w-3 h-3" /> 0 đ
                                  </span>
                                ) : (
                                  formatVND(line.donGia)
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
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[880px] text-left text-xs">
                      <thead className="bg-amber-50/90 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 border-b border-amber-200/70 dark:border-amber-900 text-[11px] font-bold uppercase tracking-wider">
                        <tr>
                          <th className="py-2.5 px-2.5 w-9 text-center">#</th>
                          <th className="py-2.5 px-2.5 w-[64px] text-center">Ảnh SP</th>
                          <th className="py-2.5 px-3">Mã lệnh cắt &amp; SP</th>
                          <th className="py-2.5 px-2.5 text-center">Công đoạn</th>
                          <th className="py-2.5 px-2.5 text-center">Ngày tạo</th>
                          <th className="py-2.5 px-3 text-right">SL dự kiến / HT</th>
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
                                      href={`/lenh-cat?search=${encodeURIComponent(line.lenhCatId)}`}
                                      className="inline-flex items-center gap-1 font-mono font-black text-slate-800 dark:text-slate-100 hover:underline"
                                    >
                                      <span>{line.lenhCatId}</span>
                                      <ExternalLink className="w-3 h-3 opacity-60" />
                                    </Link>
                                    <span className="font-mono font-bold text-[11px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700">
                                      {line.maSP}
                                    </span>
                                    <span className={`inline-flex items-center px-1.5 py-0.5 rounded border text-[10px] font-bold whitespace-nowrap ${loaiInfo.style}`}>
                                      {loaiInfo.label}
                                    </span>
                                    {line.thuongHieu && <BrandLogoBadge thuongHieu={line.thuongHieu} size="xs" />}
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
                              <td className="py-2.5 px-3 text-right font-mono font-semibold">
                                {line.soLuong.toLocaleString("vi-VN")}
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

            {/* BẢNG 3: TẠM ỨNG TRONG KỲ */}
            {workshop.dsTamUng.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-xs sm:text-sm font-black text-sky-800 dark:text-sky-300 flex items-center gap-1.5 uppercase tracking-wide">
                  <Wallet className="w-4 h-4" />
                  3. Tạm ứng / Chi trả trong {period.labelThang} ({workshop.dsTamUng.length} phiếu)
                </h3>
                <div className="rounded-xl border border-sky-200 dark:border-sky-900 overflow-hidden">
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

          {/* Footer */}
          <div className="p-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/90 flex flex-wrap items-center justify-between gap-2 shrink-0">
            <div className="text-[11px] text-slate-500">
              Quy định: Chỉ chốt công khi hàng đã về công ty &amp; hoàn thành <b>Đóng gói / Nhập kho</b> · Phát lương ngày <b>{period.ngayPhatLuongLabel}</b>{lastSyncedLabel ? <> · Dữ liệu đồng bộ lúc <b className="font-mono">{lastSyncedLabel}</b></> : null}.
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handlePrint}
                className="px-3.5 py-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-4 h-4 text-teal-600" />
                <span>In phiếu đối soát A4</span>
              </button>
              <button
                type="button"
                onClick={handleExport}
                className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>Xuất Excel xưởng này</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl bg-slate-200 hover:bg-slate-300 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-800 dark:text-white text-xs font-bold cursor-pointer"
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
