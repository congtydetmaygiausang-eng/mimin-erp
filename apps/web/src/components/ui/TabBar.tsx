// TabBar - tabs chuẩn pattern Bảng Lương (hỗ trợ trượt ngang mượt trên PWA mobile, không bẻ dòng)

import { ReactNode } from "react";

export interface Tab {
  key: string;
  label: string;
  icon?: ReactNode;
  count?: number;
}

interface TabBarProps {
  tabs: Tab[];
  active: string;
  onChange: (key: string) => void;
  className?: string;
}

export default function TabBar({ tabs, active, onChange, className = "" }: TabBarProps) {
  return (
    <div
      className={`flex items-center gap-1 p-1 bg-slate-100/90 dark:bg-slate-800/70 rounded-xl border border-slate-200/70 dark:border-slate-700/60 shadow-2xs w-full sm:w-auto overflow-x-auto no-scrollbar tab-scroll-mobile ${className}`}
    >
      {tabs.map((t) => {
        const isActive = t.key === active;
        return (
          <button
            key={t.key}
            type="button"
            onClick={() => onChange(t.key)}
            className={[
              "px-3 sm:px-4 py-2 text-xs sm:text-sm font-bold rounded-lg transition flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 flex-1 sm:flex-initial min-h-[36px] cursor-pointer",
              isActive
                ? "bg-gradient-to-r from-teal-600 to-cyan-600 text-white shadow-sm shadow-teal-500/25"
                : "text-slate-600 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-700/60",
            ].join(" ")}
          >
            {t.icon && <span className="shrink-0">{t.icon}</span>}
            <span>{t.label}</span>
            {typeof t.count === "number" && (
              <span
                className={[
                  "px-1.5 py-0.5 text-[10px] rounded-full font-extrabold tabular-nums",
                  isActive ? "bg-white/25 text-white" : "bg-white text-slate-700 border border-slate-200/80 dark:bg-slate-700 dark:text-slate-200 dark:border-slate-600",
                ].join(" ")}
              >
                {t.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
