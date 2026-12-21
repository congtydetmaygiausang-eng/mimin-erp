"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  ExternalLink,
  Shirt,
  ZoomIn,
} from "lucide-react";
import { BrandLogoBadge } from "@/components/ui/BrandLogoBadge";
import type { LoaiSP } from "@/lib/data/lenh-cat-store";
import { formatVND } from "@/lib/data/real-data";
import { resolveLoaiSPInfo } from "@/lib/lenh-cat-list-helpers";
import {
  GIA_CONG_STAGE_LABELS,
  type GiaCongOrderLineItem,
  type GiaCongStageCategory,
  type OutsourceAuditFlag,
} from "@/lib/doi-soat-gia-cong";

export function OrderAuditBadges({ line }: { line: GiaCongOrderLineItem }) {
  if (line.auditFlags.length === 0) return null;
  const tooltip = line.auditNotes.join(" · ");
  const renderFlag = (flag: OutsourceAuditFlag) => {
    switch (flag) {
      case "qty_mismatch":
        return (
          <span
            key={flag}
            title={tooltip}
            className="inline-flex items-center px-1.5 py-[1px] rounded text-[9px] font-bold bg-rose-100 text-rose-800 border border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800 whitespace-nowrap"
          >
            Lệch SL
          </span>
        );
      case "no_kiem_dem":
        return (
          <span
            key={flag}
            title={tooltip}
            className="inline-flex items-center px-1.5 py-[1px] rounded text-[10px] font-bold bg-orange-100 text-orange-800 border border-orange-200 dark:bg-orange-950/60 dark:text-orange-300 dark:border-orange-800 whitespace-nowrap"
          >
            Chưa kiểm đếm
          </span>
        );
      case "price_issue":
        return (
          <span
            key={flag}
            title={tooltip}
            className="inline-flex items-center px-1.5 py-[1px] rounded text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800 whitespace-nowrap"
          >
            {line.thieuDonGia ? "Thiếu đơn giá" : "Giá bất thường"}
          </span>
        );
      case "fallback_date":
        return (
          <span
            key={flag}
            title={tooltip}
            className="inline-flex items-center px-1.5 py-[1px] rounded text-[10px] font-bold bg-sky-100 text-sky-800 border border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800 whitespace-nowrap"
          >
            Thiếu ngày đóng gói
          </span>
        );
      case "duplicate_stage":
        return (
          <span
            key={flag}
            title={tooltip}
            className="inline-flex items-center px-1.5 py-[1px] rounded text-[10px] font-bold bg-fuchsia-100 text-fuchsia-800 border border-fuchsia-200 dark:bg-fuchsia-950/60 dark:text-fuchsia-300 dark:border-fuchsia-800 whitespace-nowrap"
          >
            Trùng công đoạn
          </span>
        );
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-1 mt-0.5">
      {line.auditFlags.map((flag) => renderFlag(flag))}
    </div>
  );
}

export function OrderQtyMilestones({ line }: { line: GiaCongOrderLineItem }) {
  const cutDiff = line.slCatThucTe > 0 && line.soLuong !== line.slCatThucTe;
  const packDiff = line.duDieuKienChotTrongKy && line.slDongGoiNK > 0 && line.soLuong !== line.slDongGoiNK;
  return (
    <div className="font-mono text-right leading-tight">
      <div className="font-bold text-slate-900 dark:text-white">
        {line.soLuong.toLocaleString("vi-VN")}
      </div>
      <div className="text-[10px] font-sans text-slate-400">
        {SOURCE_QTY_LABEL[line.nguonSL]}
      </div>
      {(line.slCatThucTe > 0 || (line.duDieuKienChotTrongKy && line.slDongGoiNK > 0)) && (
        <div className="text-[9px] mt-0.5 space-x-1 whitespace-nowrap">
          {line.slCatThucTe > 0 && (
            <span className={cutDiff ? "text-amber-700 dark:text-amber-400 font-bold" : "text-slate-400"}>
              Cắt:{line.slCatThucTe.toLocaleString("vi-VN")}
            </span>
          )}
          {line.duDieuKienChotTrongKy && line.slDongGoiNK > 0 && (
            <span className={packDiff ? "text-rose-700 dark:text-rose-400 font-bold" : "text-slate-400"}>
              ĐG:{line.slDongGoiNK.toLocaleString("vi-VN")}
            </span>
          )}
        </div>
      )}
      {(line.slLoi > 0 || line.slPhePham > 0) && (
        <div className="text-[9px] font-bold text-rose-600 dark:text-rose-400 mt-0.5 whitespace-nowrap">
          Lỗi: {line.slLoi}{line.slPhePham > 0 ? ` · PP:${line.slPhePham}` : ""}
        </div>
      )}
    </div>
  );
}

const KNOWN_LOAI_SP: Record<string, LoaiSP> = {
  AoTru: "AoTru",
  AoCoTron: "AoCoTron",
  BoTru: "BoTru",
  BoCoTron: "BoCoTron",
  AoPolo: "AoPolo",
  PhuKien: "PhuKien",
};

export function getLineLoaiSPInfo(
  line: Pick<GiaCongOrderLineItem, "loaiSP" | "tenSP">
): { label: string; style: string } {
  return resolveLoaiSPInfo({
    loaiSP: KNOWN_LOAI_SP[line.loaiSP],
    tenSP: line.tenSP,
  });
}

export interface ZoomPreviewState {
  src: string;
  alt: string;
  badge: string;
  gallery: string[];
}

export const STAGE_BADGE_STYLE: Record<GiaCongStageCategory, string> = {
  may_ao:
    "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800",
  may_quan:
    "bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800",
  in_theu:
    "bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/50 dark:text-violet-300 dark:border-violet-800",
};

export const SOURCE_QTY_LABEL: Record<GiaCongOrderLineItem["nguonSL"], string> = {
  kiem_dem: "Kiểm đếm",
  cong_doan_dat: "SL đạt",
  cong_doan_ht: "SL HT",
  dong_goi: "Đóng gói",
  lenh_cat_thuc_te: "Cắt thực tế",
  lenh_cat_du_kien: "Dự kiến",
};

export function formatOrderDateVN(isoDate?: string): string {
  if (!isoDate) return "—";
  const m = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return isoDate;
  return `${m[3]}/${m[2]}/${m[1]}`;
}

export function buildOrderGallery(lines: GiaCongOrderLineItem[]): string[] {
  const seen = new Set<string>();
  const gallery: string[] = [];
  for (const line of lines) {
    const src = (line.hinhAnh || "").trim();
    if (!src || seen.has(src)) continue;
    seen.add(src);
    gallery.push(src);
  }
  return gallery;
}

function getSourceDateLabel(line: GiaCongOrderLineItem): string {
  if (!line.duDieuKienChotTrongKy) return "Chờ đóng gói NK";
  if (line.nguonNgay === "kiem_dem") return "Phiếu giao về";
  if (line.nguonNgay === "dong_goi") return "Đóng gói HT";
  if (line.nguonNgay === "nhap_kho") return "Nhập kho HT";
  if (line.nguonNgay === "ngay_cap_nhat") return "Ngày cập nhật";
  if (line.nguonNgay === "ngay_tao") return "Ngày tạo lệnh";
  return "Cập nhật CĐ";
}

export function OrderThumbButton({
  src,
  maSP,
  tenSP,
  compact = false,
  onZoom,
}: {
  src?: string;
  maSP: string;
  tenSP?: string;
  compact?: boolean;
  onZoom?: (resolvedSrc: string) => void;
}) {
  const cleanMaSP = String(maSP || "").trim().toUpperCase();
  const fallbackModelUrl = cleanMaSP ? `/product-models/${cleanMaSP}.png` : "";
  const initialSrc = String(src || "").trim() || fallbackModelUrl;

  const [currentSrc, setCurrentSrc] = useState<string>(initialSrc);
  const [triedFallback, setTriedFallback] = useState<boolean>(initialSrc === fallbackModelUrl);
  const [broken, setBroken] = useState<boolean>(!initialSrc);

  useEffect(() => {
    const nextInitial = String(src || "").trim() || fallbackModelUrl;
    setCurrentSrc(nextInitial);
    setTriedFallback(nextInitial === fallbackModelUrl);
    setBroken(!nextInitial);
  }, [src, fallbackModelUrl]);

  const sizeClass = compact ? "w-9 h-11" : "w-[46px] h-[58px]";
  const badgeText = cleanMaSP || "SP";

  const handleError = () => {
    if (!triedFallback && fallbackModelUrl && currentSrc !== fallbackModelUrl) {
      setTriedFallback(true);
      setCurrentSrc(fallbackModelUrl);
      return;
    }
    setBroken(true);
  };

  if (broken || !currentSrc) {
    return (
      <div
        className={`${sizeClass} rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 flex flex-col items-center justify-center text-slate-400 shrink-0 select-none overflow-hidden`}
        title={tenSP ? `${badgeText} · ${tenSP} (chưa có ảnh)` : `${badgeText} (chưa có ảnh)`}
      >
        <Shirt className={compact ? "w-3.5 h-3.5 opacity-60" : "w-4 h-4 opacity-60"} />
        {!compact && (
          <span className="text-[7px] font-mono font-bold text-slate-500 mt-0.5 truncate max-w-[40px] px-0.5">
            {badgeText}
          </span>
        )}
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onZoom?.(currentSrc);
      }}
      title={`Bấm để phóng to ảnh ${badgeText}${tenSP ? ` · ${tenSP}` : ""}`}
      className={`${sizeClass} relative rounded-lg border border-slate-200/90 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 overflow-hidden shrink-0 group/thumb cursor-zoom-in shadow-2xs hover:ring-2 hover:ring-teal-500/50 transition`}
    >
      <img
        src={currentSrc}
        alt={tenSP ? `${badgeText} - ${tenSP}` : badgeText}
        onError={handleError}
        loading="lazy"
        className="w-full h-full object-cover object-top"
      />
      <span className="absolute inset-0 bg-slate-950/0 group-hover/thumb:bg-slate-950/25 transition flex items-center justify-center pointer-events-none">
        <ZoomIn className="w-3.5 h-3.5 text-white opacity-0 group-hover/thumb:opacity-100 transition drop-shadow" />
      </span>
      <span
        className={`absolute inset-x-0 bottom-0 bg-slate-950/85 text-amber-300 font-mono font-black leading-none text-center truncate px-0.5 ${
          compact ? "text-[7px] py-[2px]" : "text-[8px] py-[2.5px]"
        }`}
      >
        {badgeText}
      </span>
    </button>
  );
}

export function OrderMobileCardList({
  lines,
  showWorkshopColumn = false,
  emptyMessage = "Không có mã lệnh cắt nào để hiển thị.",
  onZoomImage,
}: {
  lines: GiaCongOrderLineItem[];
  showWorkshopColumn?: boolean;
  emptyMessage?: string;
  onZoomImage: (payload: ZoomPreviewState) => void;
}) {
  const gallery = buildOrderGallery(lines);

  if (lines.length === 0) {
    return (
      <div className="py-8 px-4 text-center text-slate-400 text-xs bg-white dark:bg-slate-900">
        {emptyMessage}
      </div>
    );
  }

  return (
    <div className="divide-y divide-slate-200/80 dark:divide-slate-800 bg-white dark:bg-slate-900">
      {lines.map((line, i) => {
        const loaiInfo = getLineLoaiSPInfo(line);
        const visibleColors = line.dsMauNames.slice(0, 4);
        const extraColorCount = Math.max(0, line.dsMauNames.length - visibleColors.length);
        const cutDiff = line.slCatThucTe > 0 && line.soLuong !== line.slCatThucTe;
        const packDiff =
          line.duDieuKienChotTrongKy && line.slDongGoiNK > 0 && line.soLuong !== line.slDongGoiNK;

        return (
          <div
            key={line.key}
            className={`p-2.5 sm:p-3 space-y-2 transition-colors ${
              line.thieuDonGia || line.donGiaBatThuong
                ? "bg-amber-50/70 dark:bg-amber-950/20"
                : "bg-white dark:bg-slate-900"
            }`}
          >
            {/* Row 1: # + LC link + maSP + Brand | Status */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                <span className="text-[11px] font-bold text-slate-400 font-mono">
                  #{i + 1}
                </span>
                <Link
                  href={`/lenh-cat?id=${encodeURIComponent(line.lenhCatId)}`}
                  onClick={(e) => e.stopPropagation()}
                  title={`Bấm để mở lệnh cắt ${line.lenhCatId}`}
                  className="inline-flex items-center gap-1 text-sm font-mono font-black tracking-tight text-teal-700 dark:text-teal-400 hover:underline"
                >
                  <span>{line.lenhCatId}</span>
                  <ExternalLink className="w-3.5 h-3.5 opacity-75 shrink-0" />
                </Link>
                <span className="font-mono font-extrabold text-[11px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700">
                  {line.maSP}
                </span>
                {line.thuongHieu && (
                  <BrandLogoBadge thuongHieu={line.thuongHieu} size="xs" />
                )}
              </div>

              <div className="shrink-0">
                {!line.duDieuKienChotTrongKy ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-200/80 whitespace-nowrap">
                    <Clock className="w-3 h-3" /> Chưa chốt
                  </span>
                ) : line.thieuDonGia ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-300 whitespace-nowrap">
                    <AlertTriangle className="w-3 h-3" /> Thiếu đơn giá
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200/80 whitespace-nowrap">
                    <CheckCircle2 className="w-3 h-3" /> Đủ ĐK chốt
                  </span>
                )}
              </div>
            </div>

            {/* Row 2: Thumbnail + Info */}
            <div className="flex items-start gap-2.5">
              <OrderThumbButton
                src={line.hinhAnh}
                maSP={line.maSP}
                tenSP={line.tenSP}
                onZoom={(resolvedSrc) =>
                  onZoomImage({
                    src: resolvedSrc,
                    alt: `${line.lenhCatId} · ${line.maSP}${line.tenSP ? ` - ${line.tenSP}` : ""}`,
                    badge: line.maSP,
                    gallery: gallery.includes(resolvedSrc)
                      ? gallery
                      : [resolvedSrc, ...gallery],
                  })
                }
              />

              <div className="flex-1 min-w-0 space-y-1">
                {(line.tenSP || line.khachHang) && (
                  <div className="text-[13px] font-bold text-slate-900 dark:text-white leading-snug line-clamp-2">
                    {line.tenSP && <span>{line.tenSP}</span>}
                    {line.tenSP && line.khachHang && (
                      <span className="text-slate-400 font-normal mx-1">·</span>
                    )}
                    {line.khachHang && (
                      <span className="text-indigo-700 dark:text-indigo-300 text-[12px] font-semibold">
                        KH: {line.khachHang}
                      </span>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-1 text-[10.5px]">
                  <span
                    className={`inline-flex items-center px-1.5 py-0.5 rounded border font-bold whitespace-nowrap ${loaiInfo.style}`}
                  >
                    {loaiInfo.label}
                  </span>
                  <span
                    className={`inline-flex items-center px-1.5 py-0.5 rounded border font-bold whitespace-nowrap ${STAGE_BADGE_STYLE[line.stageCategory]}`}
                  >
                    {GIA_CONG_STAGE_LABELS[line.stageCategory]}
                  </span>
                  {line.thuongHieuNormalized === "ManPJ" && (
                    <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold border bg-indigo-50 text-indigo-800 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800 whitespace-nowrap">
                      {line.coCheManPJ === "chi-ho-thu-lai" ? "Chi hộ" : "Man PJ tự chi"}
                    </span>
                  )}
                </div>

                {showWorkshopColumn && (
                  <div className="text-[11px] font-bold text-slate-700 dark:text-slate-200 flex flex-wrap items-center gap-x-1.5">
                    <span className="truncate">{line.tenXuong}</span>
                    <span className="font-mono font-normal text-[10px] text-slate-400">
                      {line.maXuong}
                    </span>
                  </div>
                )}

                <div className="text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono">
                  <span>Tạo: {formatOrderDateVN(line.ngayTaoLenh)}</span>
                  {line.duDieuKienChotTrongKy ? (
                    <span className="text-slate-700 dark:text-slate-300 font-semibold">
                      Về kho: {formatOrderDateVN(line.ngayDongGoiNhapKho || line.ngayVeCongTy)}{" "}
                      <span className="font-sans font-normal text-slate-400">
                        ({getSourceDateLabel(line)})
                      </span>
                    </span>
                  ) : (
                    <span className="font-sans text-amber-700 dark:text-amber-400 font-medium">
                      Chờ đóng gói NK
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
                    {extraColorCount > 0 && (
                      <span className="text-[10px] font-bold text-slate-400">
                        +{extraColorCount} màu
                      </span>
                    )}
                  </div>
                )}

                <OrderAuditBadges line={line} />
              </div>
            </div>

            {/* Row 3: 3-column metrics bar */}
            <div className="grid grid-cols-3 gap-1.5 bg-slate-50/90 dark:bg-slate-800/50 px-2 py-1.5 rounded-xl border border-slate-100 dark:border-slate-700/80 text-center">
              <div className="min-w-0">
                <div className="text-[9.5px] font-bold uppercase text-slate-500 dark:text-slate-400">
                  SL tính công
                </div>
                <div className="font-mono font-black text-xs text-slate-900 dark:text-white mt-0.5 tabular-nums">
                  {line.soLuong.toLocaleString("vi-VN")}
                </div>
                <div className="text-[9.5px] text-slate-400 leading-tight">
                  {SOURCE_QTY_LABEL[line.nguonSL]}
                </div>
                {(line.slCatThucTe > 0 ||
                  (line.duDieuKienChotTrongKy && line.slDongGoiNK > 0)) && (
                  <div className="text-[9px] font-mono flex flex-wrap justify-center gap-x-1 mt-0.5 leading-tight">
                    {line.slCatThucTe > 0 && (
                      <span className={cutDiff ? "text-amber-700 dark:text-amber-400 font-bold" : "text-slate-400"}>
                        Cắt:{line.slCatThucTe.toLocaleString("vi-VN")}
                      </span>
                    )}
                    {line.duDieuKienChotTrongKy && line.slDongGoiNK > 0 && (
                      <span className={packDiff ? "text-rose-700 dark:text-rose-400 font-bold" : "text-slate-400"}>
                        ĐG:{line.slDongGoiNK.toLocaleString("vi-VN")}
                      </span>
                    )}
                  </div>
                )}
                {(line.slLoi > 0 || line.slPhePham > 0) && (
                  <div className="text-[9px] font-bold text-rose-600 dark:text-rose-400 leading-tight mt-0.5">
                    Lỗi: {line.slLoi}
                    {line.slPhePham > 0 ? ` · PP:${line.slPhePham}` : ""}
                  </div>
                )}
              </div>

              <div className="min-w-0 flex flex-col justify-center">
                <div className="text-[9.5px] font-bold uppercase text-slate-500 dark:text-slate-400">
                  Đơn giá
                </div>
                <div className="font-mono font-bold text-xs text-slate-700 dark:text-slate-200 mt-0.5 tabular-nums break-words">
                  {line.thieuDonGia ? (
                    <span className="text-amber-600 font-bold inline-flex items-center gap-0.5 justify-center">
                      <AlertTriangle className="w-3 h-3 shrink-0" /> 0 đ
                    </span>
                  ) : (
                    formatVND(line.donGia)
                  )}
                </div>
              </div>

              <div className="min-w-0 flex flex-col justify-center">
                <div className="text-[9.5px] font-bold uppercase text-slate-500 dark:text-slate-400">
                  {line.duDieuKienChotTrongKy ? "Thành tiền" : "Tạm tính"}
                </div>
                <div
                  className={`font-mono font-black text-xs mt-0.5 tabular-nums break-words ${
                    line.duDieuKienChotTrongKy
                      ? "text-emerald-700 dark:text-emerald-400"
                      : "text-amber-700 dark:text-amber-400"
                  }`}
                >
                  {formatVND(line.thanhTien)}
                </div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function WorkshopOrdersSubTable({
  lines,
  showWorkshopColumn = false,
  emptyMessage = "Không có mã lệnh cắt nào để hiển thị.",
  onZoomImage,
}: {
  lines: GiaCongOrderLineItem[];
  showWorkshopColumn?: boolean;
  emptyMessage?: string;
  onZoomImage: (payload: ZoomPreviewState) => void;
}) {
  const gallery = buildOrderGallery(lines);
  const colSpan = showWorkshopColumn ? 10 : 9;

  return (
    <>
      <div className="block md:hidden">
        <OrderMobileCardList
          lines={lines}
          showWorkshopColumn={showWorkshopColumn}
          emptyMessage={emptyMessage}
          onZoomImage={onZoomImage}
        />
      </div>
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full min-w-[960px] text-left text-xs border-collapse">
        <thead>
          <tr className="bg-slate-100/90 dark:bg-slate-800/90 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700 text-[10px] font-bold uppercase tracking-wider">
            <th className="py-2.5 px-2.5 w-9 text-center">#</th>
            <th className="py-2.5 px-2.5 w-[66px] text-center">Ảnh SP</th>
            <th className="py-2.5 px-3 min-w-[230px]">Mã lệnh cắt &amp; Sản phẩm</th>
            {showWorkshopColumn && (
              <th className="py-2.5 px-3 min-w-[170px]">Xưởng gia công</th>
            )}
            <th className="py-2.5 px-2.5 text-center w-[96px]">Công đoạn</th>
            <th className="py-2.5 px-2.5 text-center w-[122px]">
              Ngày tạo / Về kho
            </th>
            <th className="py-2.5 px-3 text-right w-[90px]">SL SP</th>
            <th className="py-2.5 px-3 text-right w-[100px]">Đơn giá</th>
            <th className="py-2.5 px-3 text-right w-[120px]">Thành tiền</th>
            <th className="py-2.5 px-3 text-center w-[126px]">Trạng thái chốt</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800 bg-white dark:bg-slate-900">
          {lines.length === 0 ? (
            <tr>
              <td colSpan={colSpan} className="py-8 text-center text-slate-400 text-xs">
                {emptyMessage}
              </td>
            </tr>
          ) : (
            lines.map((line, i) => {
              const loaiInfo = getLineLoaiSPInfo(line);
              const visibleColors = line.dsMauNames.slice(0, 3);
              const extraColorCount = Math.max(0, line.dsMauNames.length - visibleColors.length);

              return (
                <tr
                  key={line.key}
                  className={`transition-colors ${
                    line.thieuDonGia
                      ? "bg-amber-50/70 dark:bg-amber-950/20 hover:bg-amber-100/60 dark:hover:bg-amber-950/30"
                      : i % 2 === 1
                        ? "bg-slate-50/50 dark:bg-slate-800/20 hover:bg-teal-50/50 dark:hover:bg-teal-950/20"
                        : "bg-white dark:bg-slate-900 hover:bg-teal-50/50 dark:hover:bg-teal-950/20"
                  }`}
                >
                  <td className="py-2.5 px-2.5 text-center text-slate-400 font-mono">
                    {i + 1}
                  </td>
                  <td className="py-2 px-2.5">
                    <div className="flex justify-center">
                      <OrderThumbButton
                        src={line.hinhAnh}
                        maSP={line.maSP}
                        tenSP={line.tenSP}
                        onZoom={(resolvedSrc) =>
                          onZoomImage({
                            src: resolvedSrc,
                            alt: `${line.lenhCatId} · ${line.maSP}${line.tenSP ? ` - ${line.tenSP}` : ""}`,
                            badge: line.maSP,
                            gallery: gallery.includes(resolvedSrc)
                              ? gallery
                              : [resolvedSrc, ...gallery],
                          })
                        }
                      />
                    </div>
                  </td>
                  <td className="py-2.5 px-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Link
                          href={`/lenh-cat?id=${encodeURIComponent(line.lenhCatId)}`}
                          onClick={(e) => e.stopPropagation()}
                          title={`Bấm để mở lệnh cắt ${line.lenhCatId}`}
                          className="inline-flex items-center gap-1 text-sm sm:text-[15px] font-mono font-black tracking-tight text-teal-700 dark:text-teal-400 hover:underline"
                        >
                          <span>{line.lenhCatId}</span>
                          <ExternalLink className="w-3.5 h-3.5 opacity-75" />
                        </Link>
                        <span className="font-mono font-extrabold text-xs px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700">
                          {line.maSP}
                        </span>
                        <span
                          className={`inline-flex items-center px-1.5 py-0.5 rounded border text-[10px] font-bold whitespace-nowrap ${loaiInfo.style}`}
                        >
                          {loaiInfo.label}
                        </span>
                        {line.thuongHieu && (
                          <BrandLogoBadge thuongHieu={line.thuongHieu} size="xs" />
                        )}
                        {line.thuongHieuNormalized === "ManPJ" && (
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-bold border bg-indigo-50 text-indigo-800 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800 whitespace-nowrap">
                            {line.coCheManPJ === "chi-ho-thu-lai" ? "Chi hộ" : "Man PJ tự chi"}
                          </span>
                        )}
                      </div>
                      {(line.tenSP || line.khachHang) && (
                        <div className="text-[11px] text-slate-600 dark:text-slate-300 truncate max-w-[300px]">
                          {line.tenSP && <span className="font-medium">{line.tenSP}</span>}
                          {line.tenSP && line.khachHang && (
                            <span className="text-slate-400 mx-1">·</span>
                          )}
                          {line.khachHang && (
                            <span className="text-indigo-700 dark:text-indigo-300 font-semibold">
                              KH: {line.khachHang}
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
                          {extraColorCount > 0 && (
                            <span className="text-[10px] font-bold text-slate-400">
                              +{extraColorCount} màu
                            </span>
                          )}
                        </div>
                      )}
                      <OrderAuditBadges line={line} />
                    </div>
                  </td>
                  {showWorkshopColumn && (
                    <td className="py-2.5 px-3">
                      <div className="font-bold text-slate-800 dark:text-slate-100 leading-snug">
                        {line.tenXuong}
                      </div>
                      <div className="text-[10px] font-mono text-slate-400 mt-0.5">
                        {line.maXuong}
                      </div>
                    </td>
                  )}
                  <td className="py-2.5 px-2.5 text-center">
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-bold whitespace-nowrap ${STAGE_BADGE_STYLE[line.stageCategory]}`}
                    >
                      {GIA_CONG_STAGE_LABELS[line.stageCategory]}
                    </span>
                  </td>
                  <td className="py-2.5 px-2.5 text-center font-mono leading-tight">
                    <div className="text-[10px] text-slate-400">
                      Tạo: {formatOrderDateVN(line.ngayTaoLenh)}
                    </div>
                    <div className="font-bold text-slate-700 dark:text-slate-200 mt-0.5">
                      {line.duDieuKienChotTrongKy
                        ? formatOrderDateVN(line.ngayDongGoiNhapKho || line.ngayVeCongTy)
                        : "—"}
                    </div>
                    <div className="text-[10px] font-sans text-slate-400">
                      {getSourceDateLabel(line)}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 text-right">
                    <OrderQtyMilestones line={line} />
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono font-semibold text-slate-700 dark:text-slate-200">
                    {line.thieuDonGia ? (
                      <span className="text-amber-600 font-bold inline-flex items-center gap-1 justify-end">
                        <AlertTriangle className="w-3 h-3" /> 0 đ
                      </span>
                    ) : (
                      formatVND(line.donGia)
                    )}
                  </td>
                  <td
                    className={`py-2.5 px-3 text-right font-mono font-black ${
                      line.duDieuKienChotTrongKy
                        ? "text-emerald-700 dark:text-emerald-400"
                        : "text-amber-700 dark:text-amber-400"
                    }`}
                  >
                    {formatVND(line.thanhTien)}
                  </td>
                  <td className="py-2.5 px-3 text-center">
                    {!line.duDieuKienChotTrongKy ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-200/80 whitespace-nowrap">
                        <Clock className="w-3 h-3" /> Chưa chốt
                      </span>
                    ) : line.thieuDonGia ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-300 whitespace-nowrap">
                        <AlertTriangle className="w-3 h-3" /> Thiếu đơn giá
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200/80 whitespace-nowrap">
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
    </>
  );
}
