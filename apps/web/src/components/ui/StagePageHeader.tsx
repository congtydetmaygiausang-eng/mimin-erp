"use client";

import React from "react";
import type { LucideIcon } from "lucide-react";

export interface StagePageKpiItem {
  label: string;
  value: string | number;
  colorClass?: string;
  bgClass?: string;
  icon?: LucideIcon;
  sub?: string;
}

interface StagePageHeaderProps {
  title: string;
  subtitle: string;
  icon: LucideIcon;
  iconColorClass?: string;
  actions?: React.ReactNode;
  kpis: StagePageKpiItem[];
  banner?: React.ReactNode;
}

/**
 * Header kính mờ chuẩn đồng bộ cho 8 khâu vận hành (Tổ Cắt -> Hoàn Thiện) trên cả Desktop & PWA Mobile.
 * Đảm bảo nút quét QR & hành động chính luôn căn đều toàn chiều ngang trên mobile, KPI không bị lẻ hàng.
 */
export function StagePageHeader({
  title,
  subtitle,
  icon: Icon,
  iconColorClass = "text-sky-600",
  actions,
  kpis,
  banner,
}: StagePageHeaderProps) {
  const isFiveKpis = kpis.length === 5;

  return (
    <div className="bg-white/35 backdrop-blur-md border border-white/60 shadow-sm rounded-2xl md:rounded-3xl p-3.5 sm:p-5 space-y-3 sm:space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-4">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl md:text-3xl font-black flex items-center gap-2 text-slate-800 drop-shadow-sm leading-tight">
            <Icon className={`w-6 h-6 sm:w-7 sm:h-7 shrink-0 ${iconColorClass}`} />
            <span className="truncate">{title}</span>
          </h1>
          <p className="text-xs sm:text-sm font-bold text-slate-600 mt-0.5 sm:mt-1 leading-snug">
            {subtitle}
          </p>
        </div>

        {actions && (
          <div className="flex flex-col sm:flex-row sm:flex-wrap sm:justify-end items-stretch sm:items-center gap-2 w-full sm:w-auto max-w-full shrink-0">
            {actions}
          </div>
        )}
      </div>

      <div
        className={`grid grid-cols-2 ${
          isFiveKpis ? "md:grid-cols-5" : "md:grid-cols-4"
        } gap-2 sm:gap-3`}
      >
        {kpis.map((k, idx) => {
          const KpiIcon = k.icon;
          const spanClass = isFiveKpis && idx === kpis.length - 1 ? "col-span-2 md:col-span-1" : "";
          const formattedVal =
            typeof k.value === "number" ? k.value.toLocaleString("vi-VN") : k.value;
          return (
            <div
              key={k.label}
              className={`${
                k.bgClass || "bg-white/85"
              } backdrop-blur-sm rounded-xl sm:rounded-2xl border border-white p-2.5 sm:p-4 shadow-sm transition hover:scale-[1.01] ${spanClass}`}
            >
              <div className="text-[10px] sm:text-xs font-bold text-slate-500 uppercase tracking-wide flex items-center gap-1 leading-tight">
                {KpiIcon && <KpiIcon className="w-3.5 h-3.5 shrink-0" />}
                <span className="truncate">{k.label}</span>
              </div>
              <div className={`text-xl sm:text-2xl font-black mt-1 tabular-nums leading-tight ${k.colorClass || "text-slate-800"}`}>
                {formattedVal}
              </div>
              {k.sub && (
                <div className="text-[10.5px] sm:text-[11px] font-bold text-indigo-600 mt-0.5 truncate">
                  {k.sub}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {banner}
    </div>
  );
}
