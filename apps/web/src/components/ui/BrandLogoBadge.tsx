"use client";

import React from "react";
import { THUONG_HIEU_LABELS, type ThuongHieuLenhCat } from "@/lib/data/lenh-cat-store";

export interface BrandLogoMeta {
  key: ThuongHieuLenhCat;
  label: string;
  logoSrc: string;
  badgeClass: string;
}

const BRAND_LOGO_META: Record<ThuongHieuLenhCat, BrandLogoMeta> = {
  Polomimin: {
    key: "Polomimin",
    label: THUONG_HIEU_LABELS.Polomimin,
    logoSrc: "/logos/polomimin.png",
    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  ManPJ: {
    key: "ManPJ",
    label: THUONG_HIEU_LABELS.ManPJ,
    logoSrc: "/logos/manpj.png",
    badgeClass: "bg-indigo-50 text-indigo-700 border-indigo-200",
  },
};

const ICON_SIZE_CLASSES = {
  xs: "w-3.5 h-3.5",
  sm: "w-4 h-4",
  md: "w-5 h-5",
} as const;

/**
 * Resolves the small icon logo and badge style for a Lệnh cắt brand (`Polomimin` or `ManPJ`).
 */
export function resolveBrandLogoMeta(thuongHieu?: string | null): BrandLogoMeta | null {
  const normalized = String(thuongHieu || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "");
  if (!normalized) return null;
  if (normalized === "manpj" || normalized === "mpj") {
    return BRAND_LOGO_META.ManPJ;
  }
  if (normalized === "polomimin" || normalized === "mimin") {
    return BRAND_LOGO_META.Polomimin;
  }
  return null;
}

/**
 * Circular small brand icon (`Polomimin` or `Man PJ`) rendered next to brand names/selects.
 */
export function BrandLogoIcon({
  thuongHieu,
  size = "sm",
  className = "",
}: {
  thuongHieu?: string | null;
  size?: keyof typeof ICON_SIZE_CLASSES;
  className?: string;
}) {
  const meta = resolveBrandLogoMeta(thuongHieu);
  if (!meta) return null;

  return (
    <img
      src={meta.logoSrc}
      alt={`Logo ${meta.label}`}
      className={`${ICON_SIZE_CLASSES[size]} rounded-full object-cover shrink-0 bg-black ring-1 ring-black/15 shadow-2xs ${className}`.trim()}
    />
  );
}

/**
 * Unified brand badge pairing the circular logo icon with `Polomimin` / `Man PJ` text.
 */
export function BrandLogoBadge({
  thuongHieu,
  size = "sm",
  className = "",
}: {
  thuongHieu?: string | null;
  size?: "xs" | "sm" | "md";
  className?: string;
}) {
  const meta = resolveBrandLogoMeta(thuongHieu);
  if (!meta) return null;

  const sizeClass =
    size === "xs"
      ? "text-[11px] px-2 py-0.5 gap-1"
      : size === "md"
        ? "text-xs px-2.5 py-1 gap-1.5"
        : "text-xs px-2 py-0.5 gap-1.5";

  return (
    <span
      className={`inline-flex items-center font-bold rounded-md border shadow-2xs whitespace-nowrap ${meta.badgeClass} ${sizeClass} ${className}`.trim()}
    >
      <BrandLogoIcon thuongHieu={meta.key} size="sm" />
      <span>{meta.label}</span>
    </span>
  );
}
