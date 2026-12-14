"use client";

import { ReactNode } from "react";
import { Avatar } from "./Avatar";
import { MoreVertical, Star, Phone, Mail, MapPin, Edit2, Trash2, Eye, ChevronRight, TrendingUp, TrendingDown, MessageCircle } from "lucide-react";
import { useState } from "react";
import { handleZaloAnchorClick } from "@/lib/zalo-open";

type StatItem = {
  label: string;
  value: ReactNode;
  color?: string;
  icon?: any;
  onClick?: () => void;
};

type BadgeItem = {
  label: string;
  color?: string;
  bg?: string;
};

export function EntityCard({
  name,
  subtitle,
  avatarUrl,
  avatarSize = "lg",
  badges = [],
  stats = [],
  rating,
  status,
  actions = [],
  onClick,
  onEdit,
  onDelete,
  onView,
  className = "",
  footer,
  meta,
  highlight,
  warning,
  children,
  contactPhone,
  compact = false,
  titleAccessory,
}: {
  name: string;
  subtitle?: ReactNode;
  avatarUrl?: string;
  avatarSize?: "md" | "lg" | "xl" | "2xl";
  badges?: BadgeItem[];
  stats?: StatItem[];
  rating?: number;
  status?: { label: string; color: string; bg: string };
  actions?: ReactNode;
  onClick?: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
  onView?: () => void;
  className?: string;
  footer?: ReactNode;
  meta?: ReactNode;
  highlight?: boolean;
  warning?: boolean;
  children?: ReactNode;
  contactPhone?: string;
  compact?: boolean;
  titleAccessory?: ReactNode;
}) {
  const [showMenu, setShowMenu] = useState(false);

  return (
    <div
      onClick={onClick}
      className={`card w-full max-w-full overflow-hidden ${compact ? "p-2.5" : "p-3 sm:p-4"} transition hover:shadow-xl hover:-translate-y-0.5 ${onClick ? "cursor-pointer" : ""} ${
        highlight ? "ring-2 ring-amber-500/50" : ""
      } ${warning ? "ring-2 ring-red-500/30 bg-red-500/5" : ""} ${className}`}
    >
      {/* Header */}
      <div className={`flex items-start ${compact ? "gap-2 mb-2" : "gap-3 mb-3"}`}>
        <Avatar name={name} src={avatarUrl} size={avatarSize} />
        <div className="flex-1 min-w-0">
          <div className={`flex gap-2 ${compact ? "flex-col items-start gap-0.5" : "items-center min-w-0"}`}>
            <div className="flex items-center gap-1 min-w-0">
              <h3 className={`font-bold ${compact ? "text-sm leading-tight whitespace-normal break-words" : "truncate text-base"}`}>{name}</h3>
              {titleAccessory}
            </div>
            {rating !== undefined && (
              <div className="flex items-center gap-0.5 shrink-0">
                {[1, 2, 3, 4, 5].map((s) => (
                  <Star
                    key={s}
                    className={`${compact ? "w-3 h-3" : "w-3.5 h-3.5"} ${s <= rating ? "text-amber-400 fill-amber-400" : "text-slate-300"}`}
                  />
                ))}
              </div>
            )}
          </div>
          {subtitle && <div className={`${compact ? "text-xs" : "text-sm"} opacity-75 mt-0.5 ${compact ? "whitespace-normal" : "truncate"}`}>{subtitle}</div>}
          {badges.length > 0 && (
            <div className="flex flex-wrap gap-1.5 mt-2">
              {badges.map((b, i) => (
                <span key={i} className={`${compact ? "text-[10px]" : "text-xs"} px-2 py-0.5 rounded font-semibold ${b.bg || "bg-brand-500/15"} ${b.color || "text-brand-700"}`}>
                  {b.label}
                </span>
              ))}
            </div>
          )}
        </div>
        {(onEdit || onDelete || onView || actions) && (
          <div className="relative">
            <button
              onClick={(e) => { e.stopPropagation(); setShowMenu(!showMenu); }}
              className="p-1.5 rounded hover:bg-white/40 dark:hover:bg-white/5"
            >
              <MoreVertical className="w-4 h-4" />
            </button>
            {showMenu && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setShowMenu(false)} />
                <div className="absolute right-0 mt-1 w-36 card shadow-xl z-50 py-1 animate-fade-in">
                  {onView && (
                    <button onClick={(e) => { e.stopPropagation(); setShowMenu(false); onView(); }} className="w-full px-3 py-1.5 text-left text-sm hover:bg-white/40 flex items-center gap-2">
                      <Eye className="w-4 h-4" /> Xem chi tiết
                    </button>
                  )}
                  {onEdit && (
                    <button onClick={(e) => { e.stopPropagation(); setShowMenu(false); onEdit(); }} className="w-full px-3 py-1.5 text-left text-sm hover:bg-white/40 flex items-center gap-2">
                      <Edit2 className="w-4 h-4" /> Sửa
                    </button>
                  )}
                  {onDelete && (
                    <button onClick={(e) => { e.stopPropagation(); setShowMenu(false); onDelete(); }} className="w-full px-3 py-1.5 text-left text-sm hover:bg-white/40 text-red-600 flex items-center gap-2">
                      <Trash2 className="w-4 h-4" /> Xoá
                    </button>
                  )}
                  {actions}
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {/* Status */}
      {status && (
        <div className={compact ? "mb-2" : "mb-3"}>
          <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full ${compact ? "text-[10px]" : "text-xs"} font-bold ${status.bg} ${status.color}`}>
            {status.label}
          </span>
        </div>
      )}

      {/* Stats grid */}
      {stats.length > 0 && (
        <div className={`grid grid-cols-2 ${compact ? "gap-1.5 mb-2" : "gap-2 mb-3"}`}>
          {stats.map((s, i) => {
            const Icon = s.icon;
            const clickable = typeof s.onClick === "function";
            return (
              <div
                key={i}
                onClick={clickable ? (e) => { e.stopPropagation(); s.onClick?.(); } : undefined}
                role={clickable ? "button" : undefined}
                tabIndex={clickable ? 0 : undefined}
                onKeyDown={clickable ? (e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    e.stopPropagation();
                    s.onClick?.();
                  }
                } : undefined}
                className={`bg-slate-50/80 dark:bg-white/5 rounded-xl border border-slate-100 dark:border-white/5 ${compact ? "p-1.5" : "p-2 sm:p-2.5"} min-w-0 ${clickable ? "cursor-pointer hover:border-teal-400 hover:bg-teal-50/70 dark:hover:bg-teal-950/30 transition" : ""}`}
              >
                <div className={`${compact ? "text-[10px]" : "text-[11px] sm:text-xs"} opacity-75 flex items-center gap-1 min-w-0`}>
                  {Icon && <Icon className="w-3.5 h-3.5 shrink-0" />}
                  <span className="truncate">{s.label}</span>
                  {clickable && <ChevronRight className="w-3 h-3 ml-auto shrink-0 text-teal-600 opacity-70" />}
                </div>
                <div className={`${compact ? "text-xs md:text-sm" : "text-xs sm:text-sm md:text-base"} font-bold mt-1 truncate ${s.color || ""}`}>{s.value}</div>
              </div>
            );
          })}
        </div>
      )}

      {children}

      {contactPhone && (
        <div className={`grid grid-cols-2 gap-2 border-t ${compact ? "mt-2 pt-2" : "mt-3 pt-3"}`} style={{ borderColor: "var(--border)" }}>
          <a
            href={`https://zalo.me/${String(contactPhone).replace(/\D/g, '')}`}
            target="_blank"
            rel="noreferrer"
            onClick={(e) => handleZaloAnchorClick(e, { phone: contactPhone, stopPropagation: true })}
            className={`flex items-center justify-center gap-1.5 sm:gap-2 rounded-xl bg-[#0068FF] text-white hover:bg-blue-700 font-bold transition shadow-sm ${compact ? "py-1.5 text-xs min-h-[36px]" : "py-2 text-xs sm:text-sm min-h-[40px]"}`}
          >
            <MessageCircle className="w-4 h-4 shrink-0" />
            <span>Zalo</span>
          </a>
          <a
            href={`tel:${String(contactPhone).replace(/\D/g, '')}`}
            onClick={(e) => e.stopPropagation()}
            className={`flex items-center justify-center gap-1.5 sm:gap-2 rounded-xl bg-[#00A65A] text-white hover:bg-emerald-700 font-bold transition shadow-sm ${compact ? "py-1.5 text-xs min-h-[36px]" : "py-2 text-xs sm:text-sm min-h-[40px]"}`}
          >
            <Phone className="w-4 h-4 shrink-0" />
            <span>Gọi</span>
          </a>
        </div>
      )}

      {meta && <div className="text-[10px] opacity-60 mb-2 mt-3">{meta}</div>}

      {footer && (
        <div className="pt-2 mt-3 border-t" style={{ borderColor: "var(--border)" }}>
          {footer}
        </div>
      )}

      {onClick && (
        <ChevronRight className="w-4 h-4 absolute bottom-3 right-3 opacity-30" />
      )}
    </div>
  );
}

export function EntityCardGrid({ children, cols = 3 }: { children: ReactNode; cols?: 2 | 3 | 4 | 5 }) {
  const gridClass = {
    2: "grid grid-cols-1 md:grid-cols-2 gap-3 w-full max-w-full",
    3: "grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 w-full max-w-full",
    4: "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 w-full max-w-full",
    5: "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-2.5 w-full max-w-full",
  }[cols];
  return <div className={gridClass}>{children}</div>;
}

export function EntityCardList({ children }: { children: ReactNode }) {
  return <div className="space-y-2">{children}</div>;
}
