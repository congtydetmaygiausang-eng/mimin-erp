"use client";

import React from "react";
import { resolveColorSwatchMeta } from "./phieu-dat-ncc-utils";

interface ColorSwatchBadgeProps {
  maVatTu?: string | null;
  tenVatTu?: string | null;
  mauSac?: string | null;
  quyCach?: string | null;
  size?: "sm" | "md";
  showHexText?: boolean;
  className?: string;
}

/**
 * Hiển thị ô màu sắc (chấm tròn trơn hoặc vạch sọc 2 màu cho Bo sọc) kèm tên màu rõ nét.
 */
export function ColorSwatchBadge({
  maVatTu,
  tenVatTu,
  mauSac,
  quyCach,
  size = "sm",
  className = "",
}: ColorSwatchBadgeProps) {
  const meta = resolveColorSwatchMeta({ maVatTu, tenVatTu, mauSac, quyCach });
  const dotClass = size === "md" ? "w-4 h-4" : "w-3.5 h-3.5";
  const stripeBoxClass = size === "md" ? "w-6 h-4" : "w-5 h-3.5";

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-slate-100/90 dark:bg-slate-800 border border-slate-200/90 dark:border-slate-700 text-slate-800 dark:text-slate-100 font-bold ${
        size === "md" ? "text-xs" : "text-[11px]"
      } ${className}`}
      title={meta.displayColorName}
    >
      {meta.isStriped && meta.stripeHex ? (
        <span
          className={`relative inline-flex items-center justify-center rounded-sm overflow-hidden shrink-0 ring-1 ring-slate-400/60 shadow-2xs ${stripeBoxClass}`}
          style={{ backgroundColor: meta.primaryHex }}
        >
          <span
            className="w-full h-[3.5px]"
            style={{ backgroundColor: meta.stripeHex }}
          />
        </span>
      ) : (
        <span
          className={`inline-block rounded-full shrink-0 shadow-2xs ${dotClass} ${
            meta.isLight ? "ring-1 ring-slate-400" : "ring-1 ring-black/15"
          }`}
          style={{ backgroundColor: meta.primaryHex }}
        />
      )}
      <span className="truncate max-w-[170px] sm:max-w-[230px]">
        {meta.displayColorName}
      </span>
    </span>
  );
}
