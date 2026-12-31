"use client";

import {
  AlertTriangle,
  ChevronDown,
  Eye,
  Printer,
} from "lucide-react";
import { formatVND } from "@/lib/data/real-data";
import type {
  BrandScope,
  GiaCongOrderLineItem,
  PayrollPeriodInfo,
  WorkshopPayrollSummary,
} from "@/lib/doi-soat-gia-cong";
import { formatPhoneVN } from "@/lib/doi-soat-gia-cong-export";
import {
  OrderMobileCardList,
  OrderThumbButton,
  buildOrderGallery,
  type ZoomPreviewState,
} from "./OutsourceOrderRowCells";

export interface WorkshopMobileTotals {
  tongMaLenh: number;
  daChot: number;
  chuaChot: number;
  slMayAo: number;
  slMayQuan: number;
  slInTheu: number;
  tienChot: number;
  dieuChinhNet: number;
  tienChuaChot: number;
  daTamUng: number;
  conTra: number;
}

export function WorkshopMobileCardList({
  workshops,
  period,
  brandScope,
  expandedWorkshops,
  onToggleExpand,
  onOpenDetail,
  onPrintWorkshop,
  filterLinesByStage,
  formatAuditLabel,
  onZoomImage,
  visibleTotals,
}: {
  workshops: WorkshopPayrollSummary[];
  period: PayrollPeriodInfo;
  brandScope?: BrandScope;
  expandedWorkshops: Set<string>;
  onToggleExpand: (maXuong: string) => void;
  onOpenDetail: (maXuong: string) => void;
  onPrintWorkshop: (w: WorkshopPayrollSummary) => void;
  filterLinesByStage: (lines: GiaCongOrderLineItem[]) => GiaCongOrderLineItem[];
  formatAuditLabel: (w: WorkshopPayrollSummary) => { text: string; title: string } | null;
  onZoomImage: (payload: ZoomPreviewState) => void;
  visibleTotals: WorkshopMobileTotals;
}) {
  if (workshops.length === 0) {
    return (
      <div className="py-10 px-4 text-center text-slate-400 text-xs">
        Không có xưởng gia công nào khớp điều kiện lọc trong {period.labelThang}.
      </div>
    );
  }

  const payDateShort = period.ngayPhatLuongLabel.slice(0, 5);
  const totalSettledSL =
    visibleTotals.slMayAo + visibleTotals.slMayQuan + visibleTotals.slInTheu;

  return (
    <div className="divide-y divide-slate-200 dark:divide-slate-800">
      {workshops.map((w, idx) => {
        const isExpanded = expandedWorkshops.has(w.maXuong);
        const workshopLines = [
          ...filterLinesByStage(w.linesDaChot),
          ...filterLinesByStage(w.linesChuaChot),
        ];
        const workshopGallery = buildOrderGallery(workshopLines);
        const uniqueOrderPreviews: GiaCongOrderLineItem[] = [];
        const seenIds = new Set<string>();
        for (const l of workshopLines) {
          if (seenIds.has(l.lenhCatId)) continue;
          seenIds.add(l.lenhCatId);
          uniqueOrderPreviews.push(l);
        }
        const previewSlice = uniqueOrderPreviews.slice(0, 6);
        const extraOrderCount = Math.max(0, uniqueOrderPreviews.length - previewSlice.length);
        const auditBadge = formatAuditLabel(w);

        return (
          <div
            key={w.maXuong}
            className={`p-3 space-y-2.5 transition-colors ${
              isExpanded
                ? "bg-teal-50/50 dark:bg-teal-950/25"
                : "bg-white dark:bg-slate-900"
            }`}
          >
            {/* Row 1: # + maXuong + chuyenMon + sdt | Tổng / Chốt / Đang làm */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                <span className="text-[11px] font-bold text-slate-400 font-mono">
                  #{idx + 1}
                </span>
                <span className="font-mono font-bold text-[11px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 shrink-0">
                  {w.maXuong}
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[135px]">
                  {w.chuyenMon}
                </span>
                {w.sdt && (
                  <span className="text-[10.5px] font-mono text-slate-400 shrink-0">
                    {formatPhoneVN(w.sdt)}
                  </span>
                )}
              </div>

              <div className="inline-flex items-center gap-1 font-mono bg-slate-100 dark:bg-slate-800 border border-slate-200/90 dark:border-slate-700 px-2 py-0.5 rounded-lg shrink-0">
                <span className="text-sm font-black text-slate-900 dark:text-white">
                  {w.tongMaLenhTrongThang}
                </span>
                <span className="text-slate-300 text-xs">/</span>
                <span className="text-xs font-extrabold text-emerald-700 dark:text-emerald-400">
                  {w.soMaLenhDaChot}
                </span>
                <span className="text-slate-300 text-xs">/</span>
                <span className="text-xs font-extrabold text-amber-600 dark:text-amber-400">
                  {w.soMaLenhChuaChot}
                </span>
              </div>
            </div>

            {/* Row 2: Workshop name + warning / audit badges */}
            <div className="space-y-1.5">
              <div
                onClick={() => onOpenDetail(w.maXuong)}
                className="text-[15px] font-black text-slate-900 dark:text-white leading-snug cursor-pointer active:text-teal-700"
              >
                {w.tenXuong}
              </div>
              {(w.soDongThieuDonGia > 0 ||
                (w.thieuSTK && w.conPhaiTraNgay10 > 0) ||
                w.tongDieuChinhNet !== 0 ||
                w.dsChiNghiTamUng.length > 0 ||
                auditBadge) && (
                <div className="flex flex-wrap items-center gap-1">
                  {w.soDongThieuDonGia > 0 && (
                    <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
                      <AlertTriangle className="w-2.5 h-2.5" /> Thiếu đơn giá
                    </span>
                  )}
                  {w.thieuSTK && w.conPhaiTraNgay10 > 0 && (
                    <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 text-[10px] font-bold">
                      Thiếu STK
                    </span>
                  )}
                  {w.tongDieuChinhNet !== 0 && (
                    <span
                      className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-mono font-bold ${
                        w.tongDieuChinhNet > 0
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-rose-100 text-rose-800"
                      }`}
                    >
                      Điều chỉnh: {w.tongDieuChinhNet > 0 ? "+" : ""}
                      {formatVND(w.tongDieuChinhNet)}
                    </span>
                  )}
                  {w.dsChiNghiTamUng.length > 0 && (
                    <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-800 text-[10px] font-bold">
                      Nghi tạm ứng: {w.dsChiNghiTamUng.length} phiếu
                    </span>
                  )}
                  {auditBadge && (
                    <span
                      className="inline-flex items-center px-2 py-0.5 rounded bg-orange-100 text-orange-800 border border-orange-200/80 text-[10px] font-bold"
                      title={auditBadge.title}
                    >
                      {auditBadge.text}
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Row 3: Swipeable order thumbnail strip */}
            {previewSlice.length > 0 && (
              <div className="tab-scroll-mobile no-scrollbar items-center gap-1.5 py-0.5">
                {previewSlice.map((line) => (
                  <OrderThumbButton
                    key={`${w.maXuong}-${line.lenhCatId}`}
                    src={line.hinhAnh}
                    maSP={line.maSP}
                    tenSP={line.tenSP}
                    compact
                    onZoom={(resolvedSrc) =>
                      onZoomImage({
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
                    onClick={() => onToggleExpand(w.maXuong)}
                    className="h-11 px-2.5 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-[11px] font-mono font-bold text-slate-600 dark:text-slate-300 shrink-0 cursor-pointer"
                  >
                    +{extraOrderCount}
                  </button>
                )}
              </div>
            )}

            {/* Row 4: 2-column financial & quantity cards */}
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-xl bg-slate-50/90 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700 px-2.5 py-2 min-w-0">
                <div className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">
                  Công nợ chốt kỳ
                </div>
                <div className="text-sm font-black font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-0.5 break-words leading-tight">
                  {formatVND(w.tongTienChot)}
                </div>
                {brandScope === "all" && w.tongTienChotManPJ > 0 && (
                  <div className="mt-1 flex flex-wrap gap-1 text-[9.5px] font-mono font-bold">
                    {w.tongTienChotPolomimin > 0 && (
                      <span className="px-1.5 py-[1px] rounded bg-emerald-50 text-emerald-800 border border-emerald-200">
                        Polo: {formatVND(w.tongTienChotPolomimin)}
                      </span>
                    )}
                    <span className="px-1.5 py-[1px] rounded bg-indigo-50 text-indigo-800 border border-indigo-200">
                      Man PJ: {formatVND(w.tongTienChotManPJ)}
                    </span>
                  </div>
                )}
                <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400 mt-0.5 flex flex-wrap gap-x-1.5">
                  <span className="font-bold text-slate-700 dark:text-slate-300">
                    {w.tongSLDaChot.toLocaleString("vi-VN")} sp
                  </span>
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
                </div>
              </div>

              <div className="rounded-xl bg-teal-50/85 dark:bg-teal-950/35 border border-teal-200 dark:border-teal-800 px-2.5 py-2 min-w-0">
                <div className="text-[10px] font-bold uppercase text-teal-800 dark:text-teal-300">
                  Còn trả {payDateShort}
                </div>
                <div className="text-sm font-black font-mono tabular-nums text-teal-900 dark:text-teal-100 mt-0.5 break-words leading-tight">
                  {formatVND(w.conPhaiTraNgay10)}
                </div>
                <div className="text-[10px] font-mono mt-0.5 truncate">
                  {w.daTamUngTrongKy > 0 ? (
                    <span className="font-bold text-sky-700 dark:text-sky-300">
                      TƯ: −{formatVND(w.daTamUngTrongKy)}
                    </span>
                  ) : (
                    <span className="text-teal-700/75 dark:text-teal-300/70">
                      Chưa tạm ứng
                    </span>
                  )}
                </div>
              </div>
            </div>

            {(w.tongTienDuKienChuaChot > 0 || w.tongDieuChinhNet !== 0) && (
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-2.5 py-1.5 rounded-lg bg-amber-50/75 dark:bg-amber-950/25 border border-amber-200/70 dark:border-amber-900 text-[11px] font-mono">
                {w.tongTienDuKienChuaChot > 0 && (
                  <span className="text-amber-800 dark:text-amber-300 font-bold">
                    Đang làm: {formatVND(w.tongTienDuKienChuaChot)}
                  </span>
                )}
                {w.tongDieuChinhNet !== 0 && (
                  <span
                    className={`font-bold ${
                      w.tongDieuChinhNet > 0
                        ? "text-emerald-700 dark:text-emerald-400"
                        : "text-rose-700 dark:text-rose-400"
                    }`}
                  >
                    Điều chỉnh: {w.tongDieuChinhNet > 0 ? "+" : ""}
                    {formatVND(w.tongDieuChinhNet)}
                  </span>
                )}
              </div>
            )}

            {/* Row 5: Touch-friendly Action Bar */}
            <div className="flex items-center gap-1.5 pt-0.5">
              <button
                type="button"
                onClick={() => onToggleExpand(w.maXuong)}
                className={`flex-1 min-h-[38px] justify-center px-2.5 py-1.5 rounded-xl border font-bold text-[11.5px] inline-flex items-center gap-1 transition cursor-pointer whitespace-nowrap ${
                  isExpanded
                    ? "bg-teal-700 text-white border-teal-700"
                    : "bg-sky-50 hover:bg-sky-100 text-sky-800 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-800"
                }`}
              >
                <span>Chi tiết ({workshopLines.length})</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform ${
                    isExpanded ? "rotate-180" : ""
                  }`}
                />
              </button>
              <button
                type="button"
                onClick={() => onOpenDetail(w.maXuong)}
                className="flex-1 min-h-[38px] justify-center px-2.5 py-1.5 rounded-xl bg-teal-50 hover:bg-teal-600 text-teal-800 hover:text-white dark:bg-teal-950/50 dark:text-teal-300 border border-teal-200 dark:border-teal-800 font-bold text-[11.5px] inline-flex items-center gap-1 transition cursor-pointer whitespace-nowrap"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>Xem &amp; Tạm ứng</span>
              </button>
              <button
                type="button"
                onClick={() => onPrintWorkshop(w)}
                className="min-h-[38px] px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-emerald-600 text-slate-700 hover:text-white dark:bg-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700 font-bold text-[11.5px] inline-flex items-center gap-1 transition cursor-pointer shrink-0 whitespace-nowrap"
                aria-label={`In A4 ${w.tenXuong}`}
              >
                <Printer className="w-3.5 h-3.5" />
                <span>In A4</span>
              </button>
            </div>

            {/* Expanded Inline Orders */}
            {isExpanded && (
              <div className="rounded-xl border border-teal-200 dark:border-teal-800 overflow-hidden bg-white dark:bg-slate-900 shadow-2xs">
                <div className="px-3 py-2 bg-teal-50/90 dark:bg-teal-950/40 border-b border-teal-200/80 dark:border-teal-800 flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
                  <span className="font-bold text-teal-900 dark:text-teal-200">
                    Chi tiết mã lệnh
                  </span>
                  <div className="flex items-center gap-1.5 font-mono">
                    <span className="px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300 font-bold">
                      {w.soMaLenhDaChot} chốt
                    </span>
                    <span className="px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300 font-bold">
                      {w.soMaLenhChuaChot} đang làm
                    </span>
                  </div>
                </div>
                <OrderMobileCardList
                  lines={workshopLines}
                  emptyMessage={`Xưởng ${w.tenXuong} chưa có mã lệnh cắt nào trong ${period.labelThang} khớp bộ lọc hiện tại.`}
                  onZoomImage={onZoomImage}
                />
              </div>
            )}
          </div>
        );
      })}

      {/* Mobile Totals Footer Card */}
      <div className="p-3 bg-slate-100 dark:bg-slate-800/90 border-t-2 border-slate-300 dark:border-slate-700 space-y-2 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-black text-slate-900 dark:text-white">
            Tổng cộng ({workshops.length} xưởng)
          </span>
          <div className="inline-flex items-center gap-1 font-mono text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-2 py-0.5 rounded-lg">
            <span className="font-black text-slate-900 dark:text-white">
              {visibleTotals.tongMaLenh}
            </span>
            <span className="text-slate-300">/</span>
            <span className="font-extrabold text-emerald-700 dark:text-emerald-400">
              {visibleTotals.daChot}
            </span>
            <span className="text-slate-300">/</span>
            <span className="font-extrabold text-amber-600 dark:text-amber-400">
              {visibleTotals.chuaChot}
            </span>
            <span className="text-slate-400 ml-1">·</span>
            <span className="font-bold text-slate-700 dark:text-slate-200">
              {totalSettledSL.toLocaleString("vi-VN")} sp
            </span>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2 font-mono">
          <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-2.5 py-1.5">
            <div className="text-[10px] font-sans font-semibold text-slate-500 uppercase">
              Công nợ chốt kỳ
            </div>
            <div className="text-xs font-black text-emerald-700 dark:text-emerald-400 break-words">
              {formatVND(visibleTotals.tienChot)}
            </div>
          </div>
          <div className="rounded-lg bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800 px-2.5 py-1.5">
            <div className="text-[10px] font-sans font-bold text-teal-800 dark:text-teal-300 uppercase">
              Còn trả {payDateShort}
            </div>
            <div className="text-xs font-black text-teal-900 dark:text-teal-100 break-words">
              {formatVND(visibleTotals.conTra)}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] font-mono">
          <span className="text-amber-700 dark:text-amber-400 font-bold">
            Đang làm: {formatVND(visibleTotals.tienChuaChot)}
          </span>
          <span className="text-sky-700 dark:text-sky-400 font-bold">
            Tạm ứng: {visibleTotals.daTamUng > 0 ? `− ${formatVND(visibleTotals.daTamUng)}` : "0 đ"}
          </span>
          {visibleTotals.dieuChinhNet !== 0 && (
            <span
              className={`font-bold ${
                visibleTotals.dieuChinhNet > 0
                  ? "text-emerald-700 dark:text-emerald-400"
                  : "text-rose-700 dark:text-rose-400"
              }`}
            >
              Điều chỉnh: {visibleTotals.dieuChinhNet > 0 ? "+" : ""}
              {formatVND(visibleTotals.dieuChinhNet)}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
