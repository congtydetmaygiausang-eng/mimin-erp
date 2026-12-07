"use client";

import React, { useEffect, useState } from "react";
import {
  Box,
  CircleDot,
  Download,
  FileText,
  Image as ImageIcon,
  Loader2,
  Package,
  Scissors,
  Shirt,
  Tag,
  Warehouse,
  X,
  ZoomIn,
} from "lucide-react";
import {
  parseAccessoryNote,
  type KhoAccessoryItem,
} from "@/app/(main)/kho-phu-lieu/accessory-utils";
import { formatTonKhoPhuLieu, PL_IMAGES_KEY } from "@/lib/kho-phu-lieu-deduct";
import { formatVND } from "@/lib/data/real-data";
import { isSupabaseEnabled, supabase } from "@/lib/supabase/client";
import { LOCAL_ACCOUNT_MODE } from "@/lib/local-account-mode";
import {
  resolvePhuLieuVisual,
  type PhuLieuCategoryKind,
} from "./phu-lieu-visual-utils";

export interface PhuLieuRowVisualTarget {
  maPL: string;
  tenPL: string;
  soLuong: number;
  donGia: number;
  dvt: string;
  apDungCho?: "ao" | "quan" | "chung";
  matchedKho?: KhoAccessoryItem;
}

const CATEGORY_ICON_STYLE: Record<
  PhuLieuCategoryKind,
  { Icon: React.ComponentType<{ className?: string }>; bg: string; fg: string; border: string }
> = {
  tag: {
    Icon: Tag,
    bg: "bg-indigo-50",
    fg: "text-indigo-600",
    border: "border-indigo-200",
  },
  collar: {
    Icon: Shirt,
    bg: "bg-sky-50",
    fg: "text-sky-600",
    border: "border-sky-200",
  },
  button: {
    Icon: CircleDot,
    bg: "bg-amber-50",
    fg: "text-amber-600",
    border: "border-amber-200",
  },
  packaging: {
    Icon: Box,
    bg: "bg-emerald-50",
    fg: "text-emerald-600",
    border: "border-emerald-200",
  },
  paper: {
    Icon: FileText,
    bg: "bg-teal-50",
    fg: "text-teal-600",
    border: "border-teal-200",
  },
  elastic: {
    Icon: Scissors,
    bg: "bg-violet-50",
    fg: "text-violet-600",
    border: "border-violet-200",
  },
  other: {
    Icon: Package,
    bg: "bg-slate-100",
    fg: "text-slate-600",
    border: "border-slate-200",
  },
};

/**
 * Compact clickable icon/thumbnail beside each material name in Lệnh cắt.
 * Displays the live uploaded photo from Kho Phụ Liệu when available, or a clean
 * semantic category icon otherwise; clicking opens the image preview modal.
 */
export function PhuLieuRowIcon({
  item,
  hydratedImages,
  onClick,
}: {
  item: PhuLieuRowVisualTarget;
  hydratedImages: Record<string, string>;
  onClick: () => void;
}) {
  const [imgError, setImgError] = useState(false);

  const visual = resolvePhuLieuVisual({
    maPL: item.maPL,
    tenPL: item.tenPL,
    apDungCho: item.apDungCho,
    matchedKho: item.matchedKho,
    hydratedImages,
  });

  useEffect(() => {
    setImgError(false);
  }, [visual.realPhotoUrl, item.maPL]);

  const catStyle = CATEGORY_ICON_STYLE[visual.categoryKind];
  const CatIcon = catStyle.Icon;
  const rawSku = (item.maPL || "").trim();
  const isManualFreeText = !rawSku || rawSku.toUpperCase().startsWith("PL-MOI-");
  // Luôn ưu tiên hiển thị trực tiếp ảnh thật từ Kho phụ liệu; nếu vật tư liên kết kho chưa có ảnh chụp riêng
  // thì hiển thị luôn ảnh thẻ nhận diện Kho phụ liệu (giống hệt bên trang Kho phụ liệu) thay vì chỉ hiện icon vector.
  const canRenderWarehouseImage =
    !imgError && (visual.isRealPhoto || Boolean(item.matchedKho) || !isManualFreeText);

  const titleText = item.tenPL || item.matchedKho?.tenVT || item.maPL || "Chưa chọn nguyên liệu";

  return (
    <button
      type="button"
      onClick={onClick}
      title={`${titleText} — Bấm để xem hình & thông tin từ Kho phụ liệu`}
      aria-label={`Xem hình phụ liệu ${titleText}`}
      className={`relative w-10 h-9 rounded-lg border shrink-0 overflow-hidden flex items-center justify-center transition group cursor-pointer shadow-2xs ${
        visual.isRealPhoto && !imgError
          ? "border-emerald-300 bg-white hover:ring-2 hover:ring-emerald-400"
          : canRenderWarehouseImage
            ? "border-teal-300 bg-white hover:ring-2 hover:ring-teal-400"
            : `${catStyle.bg} ${catStyle.border} ${catStyle.fg} hover:ring-2 hover:ring-teal-400`
      }`}
    >
      {canRenderWarehouseImage ? (
        <img
          src={visual.previewImageUrl}
          alt={titleText}
          onError={() => setImgError(true)}
          className="w-full h-full object-cover"
        />
      ) : (
        <CatIcon className="w-4 h-4" />
      )}

      {/* Hover zoom indicator */}
      <span className="absolute inset-0 bg-slate-900/45 text-white opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
        <ZoomIn className="w-3.5 h-3.5" />
      </span>

      {/* Synced photo indicator dot */}
      {(item.matchedKho || visual.isRealPhoto) && (
        <span
          className={`absolute bottom-0.5 right-0.5 w-2 h-2 rounded-full ring-1 ring-white ${
            visual.isRealPhoto && !imgError ? "bg-emerald-500" : "bg-sky-500"
          }`}
        />
      )}
    </button>
  );
}

/**
 * Preview lightbox for a cutting-order accessory/packaging item.
 * Lazily hydrates full-resolution photo from Supabase `kho.ghi_chu` when missing locally.
 */
export function PhuLieuPreviewModal({
  target,
  hydratedImages,
  onImageResolved,
  onClose,
}: {
  target: PhuLieuRowVisualTarget | null;
  hydratedImages: Record<string, string>;
  onImageResolved: (sku: string, url: string) => void;
  onClose: () => void;
}) {
  const [fetchingRemote, setFetchingRemote] = useState(false);

  const skuUpper = (target?.maPL || "").trim().toUpperCase();
  const isManual = !skuUpper || skuUpper.startsWith("PL-MOI-");

  const visual = target
    ? resolvePhuLieuVisual({
        maPL: target.maPL,
        tenPL: target.tenPL,
        apDungCho: target.apDungCho,
        matchedKho: target.matchedKho,
        hydratedImages,
      })
    : null;

  // On-demand single-SKU hydration from Supabase if local cache lacks a real image
  useEffect(() => {
    if (!target || isManual || visual?.isRealPhoto) return;
    if (!isSupabaseEnabled || !supabase || LOCAL_ACCOUNT_MODE) return;

    let cancelled = false;
    setFetchingRemote(true);

    (async () => {
      try {
        const { data } = await supabase
          .from("kho")
          .select("sku, ghi_chu")
          .ilike("sku", target.maPL.trim())
          .limit(1);
        if (cancelled) return;
        const row = (Array.isArray(data) ? data[0] : data) as
          | { sku?: string | null; ghi_chu?: string | null }
          | null;
        if (row?.ghi_chu) {
          const parsed = parseAccessoryNote(row.ghi_chu);
          if (parsed.imageUrl) {
            onImageResolved(skuUpper, parsed.imageUrl);
          }
        }
      } catch {
        // Ignore silent fetch errors on preview modal
      } finally {
        if (!cancelled) setFetchingRemote(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [target, isManual, visual?.isRealPhoto, skuUpper, onImageResolved]);

  if (!target || !visual) return null;

  const displayName = target.tenPL || target.matchedKho?.tenVT || target.maPL || "Nguyên liệu chưa đặt tên";
  const matched = target.matchedKho;
  const tonKho = matched?.tonKho ?? 0;
  const isShortage = matched ? tonKho < target.soLuong : false;
  const nhomLabel =
    target.apDungCho === "quan"
      ? "Vật tư QUẦN"
      : target.apDungCho === "chung"
        ? "Đóng gói & Chung"
        : "Vật tư ÁO";

  return (
    <div
      className="fixed inset-0 z-[130] flex items-center justify-center bg-slate-950/75 backdrop-blur-xs p-3 sm:p-4 font-sans tabular-nums"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3 bg-slate-50/80 dark:bg-slate-800/60">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 mb-1">
              <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-teal-50 text-teal-700 border border-teal-200">
                {nhomLabel}
              </span>
              {skuUpper && !isManual ? (
                <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 inline-flex items-center gap-1">
                  <Warehouse className="w-3 h-3" /> {skuUpper}
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
                  Nhập tự do ngoài kho
                </span>
              )}
            </div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white truncate">
              {displayName}
            </h3>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-800 flex items-center justify-center shrink-0 cursor-pointer"
            aria-label="Đóng xem hình"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Image Preview Frame */}
        <div className="p-4 space-y-4">
          <div className="relative rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 overflow-hidden flex items-center justify-center min-h-[220px] max-h-[340px]">
            <img
              src={visual.previewImageUrl}
              alt={displayName}
              className="w-full max-h-[330px] object-contain"
            />
            {fetchingRemote && (
              <div className="absolute inset-0 bg-white/60 backdrop-blur-[1px] flex items-center justify-center gap-2 text-xs font-semibold text-slate-700">
                <Loader2 className="w-4 h-4 animate-spin text-teal-600" />
                Đang tải ảnh từ Kho phụ liệu...
              </div>
            )}
          </div>

          <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <ImageIcon className="w-3.5 h-3.5 text-teal-600" />
              {visual.isRealPhoto
                ? "Ảnh thật đồng bộ trực tiếp từ Kho phụ liệu"
                : "Chưa có ảnh chụp trong Kho phụ liệu — đang hiển thị thẻ nhận diện tự động"}
            </span>
            {visual.isRealPhoto && (
              <a
                href={visual.realPhotoUrl}
                download={skuUpper || "phu-lieu"}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 font-bold text-emerald-600 hover:underline shrink-0"
              >
                <Download className="w-3.5 h-3.5" /> Tải ảnh
              </a>
            )}
          </div>

          {/* Warehouse & Order Info Grid */}
          <div className="grid grid-cols-2 gap-2.5">
            <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40">
              <div className="text-[11px] font-semibold text-slate-500">Loại / Màu sắc</div>
              <div className="text-xs font-bold text-slate-900 dark:text-white mt-0.5 truncate">
                {matched?.loai || "Phụ liệu"} · {matched?.mauSac || "Mặc định"}
              </div>
            </div>

            <div
              className={`p-3 rounded-xl border ${
                isShortage
                  ? "border-rose-200 bg-rose-50/70"
                  : "border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40"
              }`}
            >
              <div className="text-[11px] font-semibold text-slate-500">Tồn kho hiện tại</div>
              <div
                className={`text-xs font-bold mt-0.5 ${
                  isShortage ? "text-rose-600" : "text-emerald-700 dark:text-emerald-400"
                }`}
              >
                {matched
                  ? `${formatTonKhoPhuLieu(tonKho)} ${matched.dvt || target.dvt}${isShortage ? " (Thiếu hàng)" : ""}`
                  : "Chưa liên kết kho"}
              </div>
            </div>

            <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40">
              <div className="text-[11px] font-semibold text-slate-500">Cần cho lệnh cắt</div>
              <div className="text-xs font-bold text-slate-900 dark:text-white mt-0.5">
                {target.soLuong.toLocaleString("vi-VN")} {target.dvt}
              </div>
            </div>

            <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40">
              <div className="text-[11px] font-semibold text-slate-500">Đơn giá / Thành tiền</div>
              <div className="text-xs font-bold text-emerald-700 dark:text-emerald-400 mt-0.5">
                {formatVND(target.donGia)} · {formatVND(target.soLuong * target.donGia)}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Persists a newly resolved SKU image URL into shared Kho Phụ Liệu image cache. */
export function cacheResolvedAccessoryImage(sku: string, url: string): void {
  if (typeof window === "undefined" || !sku || !url) return;
  try {
    const raw = localStorage.getItem(PL_IMAGES_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    const next =
      parsed && typeof parsed === "object" && !Array.isArray(parsed)
        ? { ...parsed, [sku.trim().toUpperCase()]: url }
        : { [sku.trim().toUpperCase()]: url };
    localStorage.setItem(PL_IMAGES_KEY, JSON.stringify(next));
  } catch {}
}
