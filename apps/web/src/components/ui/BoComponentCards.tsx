"use client";

import React from "react";
import { Clock } from "lucide-react";
import type { BoComponentTableCardItem } from "@/lib/bo-delivery-status";

const PILL_CLASS: Record<"quan" | "ao", string> = {
  quan: "bg-amber-100 text-amber-900 border-amber-300",
  ao: "bg-sky-100 text-sky-900 border-sky-300",
};

const CARD_SURFACE_CLASS: Record<"quan" | "ao", string> = {
  quan: "bg-amber-50/45 border-amber-200/90",
  ao: "bg-sky-50/45 border-sky-200/90",
};

const TONE_BADGE_STYLE: Record<BoComponentTableCardItem["tone"], { badge: string; dot: string }> = {
  emerald: {
    badge: "bg-emerald-50 text-emerald-700 border-emerald-300",
    dot: "bg-emerald-500",
  },
  sky: {
    badge: "bg-sky-50 text-sky-800 border-sky-300",
    dot: "bg-sky-500",
  },
  amber: {
    badge: "bg-amber-50 text-amber-800 border-amber-300",
    dot: "bg-amber-500",
  },
  rose: {
    badge: "bg-rose-50 text-rose-700 border-rose-300",
    dot: "bg-rose-500",
  },
  slate: {
    badge: "bg-slate-100 text-slate-600 border-slate-300",
    dot: "bg-slate-400",
  },
};

export function BoComponentPill({
  component,
  label,
  className = "",
}: {
  component: "quan" | "ao";
  label?: string;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center justify-center px-1.5 py-0.5 rounded border text-[10px] font-black tracking-wide uppercase shrink-0 leading-none ${PILL_CLASS[component]} ${className}`}
    >
      {label || (component === "quan" ? "QUẦN" : "ÁO")}
    </span>
  );
}

export function BoBranchStatusBadge({
  item,
  fullWidth = false,
}: {
  item: BoComponentTableCardItem;
  fullWidth?: boolean;
}) {
  const tone = TONE_BADGE_STYLE[item.tone];
  const isWaiting = Boolean(item.waitingNote && item.tone === "amber");
  return (
    <span
      className={`inline-flex items-center justify-center gap-1.5 px-2 py-0.5 rounded-full border text-[11px] font-bold leading-tight text-center ${tone.badge} ${
        fullWidth ? "w-full" : "max-w-full"
      }`}
      title={item.waitingNote ? `${item.componentLabel}: ${item.statusText} (${item.waitingNote})` : `${item.componentLabel}: ${item.statusText}`}
    >
      {isWaiting ? (
        <Clock className="w-3 h-3 shrink-0" />
      ) : (
        <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${tone.dot}`} />
      )}
      <span className="whitespace-normal break-words">{item.statusText}</span>
    </span>
  );
}

export function BoBranchMobileCardPair({
  cards,
}: {
  cards: [BoComponentTableCardItem, BoComponentTableCardItem];
}) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
      {cards.map((card) => (
        <div
          key={card.component}
          className={`rounded-xl border p-2.5 space-y-1.5 shadow-2xs ${CARD_SURFACE_CLASS[card.component]}`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <BoComponentPill component={card.component} />
              <span className="text-[11px] font-bold text-slate-700 truncate" title={card.contractorName}>
                {card.contractorName}
              </span>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2">
            <BoBranchStatusBadge item={card} />
            <div className="flex items-center gap-2 text-[11px] font-mono font-bold shrink-0 tabular-nums">
              <span className={card.slDat > 0 ? "text-emerald-700" : "text-slate-400"}>
                Đạt: {card.slDat > 0 ? card.slDat.toLocaleString("vi-VN") : "—"}
              </span>
              {card.slLoi > 0 && (
                <span className="text-rose-600">Lỗi: -{card.slLoi.toLocaleString("vi-VN")}</span>
              )}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
