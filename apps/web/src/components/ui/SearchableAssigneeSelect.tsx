"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Search, X } from "lucide-react";
import {
  type AssigneeOption,
  type AssigneeQuotaInfo,
  filterAssigneeOptions,
  mergeOutsourcePartners,
  normalizeSearchText,
} from "@/lib/assignee-search";

export {
  type AssigneeOption,
  type AssigneeQuotaInfo,
  filterAssigneeOptions,
  mergeOutsourcePartners,
  normalizeSearchText,
};

interface SearchableAssigneeSelectProps {
  value: string;
  options: AssigneeOption[];
  fallbackLabel?: string;
  placeholder?: string;
  searchPlaceholder?: string;
  onChange: (ma: string) => void;
  tone?: "default" | "emerald" | "orange";
  invalid?: boolean;
  className?: string;
  ariaLabel?: string;
}

const TONE_STYLES = {
  default: {
    container: "border-slate-200 bg-white text-slate-800 focus-within:border-emerald-500",
    invalid: "border-rose-300 bg-rose-50/50 text-slate-800",
    searchBtn: "bg-slate-100 hover:bg-emerald-100 text-slate-600 hover:text-emerald-700 border-l border-slate-200",
    activeItem: "bg-emerald-50 text-emerald-800 font-semibold",
  },
  emerald: {
    container: "border-emerald-300 bg-white text-emerald-900 focus-within:border-emerald-600",
    invalid: "border-rose-300 bg-rose-50/50 text-emerald-900",
    searchBtn: "bg-emerald-100/80 hover:bg-emerald-200 text-emerald-800 border-l border-emerald-200",
    activeItem: "bg-emerald-50 text-emerald-900 font-semibold",
  },
  orange: {
    container: "border-orange-300 bg-white text-orange-900 focus-within:border-orange-500",
    invalid: "border-rose-300 bg-rose-50/50 text-orange-900",
    searchBtn: "bg-orange-100/80 hover:bg-orange-200 text-orange-800 border-l border-orange-200",
    activeItem: "bg-orange-50 text-orange-900 font-semibold",
  },
} as const;

export function SearchableAssigneeSelect({
  value,
  options,
  fallbackLabel,
  placeholder = "-- Chọn NV/Xưởng --",
  searchPlaceholder = "Tìm tên xưởng, cô Liên, mã GC-...",
  onChange,
  tone = "default",
  invalid = false,
  className = "",
  ariaLabel,
}: SearchableAssigneeSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const containerRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const selectedOption = useMemo(
    () => options.find((opt) => opt.ma === value),
    [options, value]
  );

  const displayOptions = useMemo(() => {
    if (value && !selectedOption) {
      return [{ ma: value, ten: fallbackLabel || value }, ...options];
    }
    return options;
  }, [options, value, selectedOption, fallbackLabel]);

  const filteredOptions = useMemo(
    () => filterAssigneeOptions(displayOptions, query),
    [displayOptions, query]
  );

  useEffect(() => {
    if (!open) {
      setQuery("");
      return;
    }

    const timer = window.setTimeout(() => {
      searchInputRef.current?.focus();
    }, 10);

    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleEscape);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [open]);

  const palette = TONE_STYLES[tone];
  const displayLabel = selectedOption?.ten || (value ? (fallbackLabel || value) : placeholder);
  const selectedQuota = selectedOption?.quota;
  const selectedTooltip = selectedQuota
    ? `${displayLabel} — Tháng ${selectedQuota.monthLabel}: Đã lên ${selectedQuota.daNhan.toLocaleString("vi-VN")} / Tối thiểu ${selectedQuota.toiThieu.toLocaleString("vi-VN")} SP (${
        selectedQuota.chenhLech < 0
          ? `Thiếu ${Math.abs(selectedQuota.chenhLech).toLocaleString("vi-VN")} SP`
          : `Đủ +${selectedQuota.chenhLech.toLocaleString("vi-VN")} SP`
      })`
    : displayLabel;
  const firstQuotaOption = useMemo(
    () => filteredOptions.find((opt) => Boolean(opt.quota)),
    [filteredOptions]
  );

  const handleSelect = (nextValue: string) => {
    onChange(nextValue);
    setOpen(false);
  };

  return (
    <div ref={containerRef} className={`relative flex-1 min-w-0 ${className}`}>
      <div
        className={`flex items-stretch border rounded overflow-hidden transition-colors ${
          invalid && !value ? palette.invalid : palette.container
        }`}
      >
        <button
          type="button"
          aria-label={ariaLabel || displayLabel}
          aria-expanded={open}
          onClick={() => setOpen((prev) => !prev)}
          className="flex-1 min-w-0 px-2 py-1.5 text-left text-sm flex items-center justify-between gap-1.5 hover:bg-slate-50/70 focus:outline-none"
        >
          <span
            className={`truncate ${
              value ? "font-medium" : "text-slate-400 font-normal"
            }`}
            title={selectedTooltip}
          >
            {displayLabel}
          </span>
          <ChevronDown
            className={`w-3.5 h-3.5 shrink-0 text-slate-400 transition-transform ${
              open ? "rotate-180" : ""
            }`}
          />
        </button>

        <button
          type="button"
          title="Tìm nhanh xưởng / nhân viên"
          aria-label="Tìm nhanh xưởng / nhân viên"
          onClick={() => setOpen(true)}
          className={`px-2 py-1 flex items-center gap-1 text-xs font-semibold shrink-0 transition-colors ${palette.searchBtn}`}
        >
          <Search className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Tìm</span>
        </button>
      </div>

      {open && (
        <div className="absolute left-0 right-0 top-full mt-1 z-[120] min-w-[280px] sm:min-w-[330px] bg-white border border-slate-200 rounded-lg shadow-xl overflow-hidden text-slate-800">
          <div className="p-2 border-b border-slate-100 bg-slate-50 flex items-center gap-1.5">
            <Search className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            <input
              ref={searchInputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && filteredOptions.length > 0) {
                  e.preventDefault();
                  handleSelect(filteredOptions[0].ma);
                }
              }}
              placeholder={searchPlaceholder}
              className="flex-1 min-w-0 bg-white border border-slate-200 rounded px-2 py-1 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-emerald-500"
            />
            {query && (
              <button
                type="button"
                aria-label="Xóa từ khóa tìm kiếm"
                onClick={() => {
                  setQuery("");
                  searchInputRef.current?.focus();
                }}
                className="p-1 text-slate-400 hover:text-slate-600 rounded"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {firstQuotaOption?.quota && (
            <div className="px-2.5 py-1 bg-slate-100/80 border-b border-slate-100 flex items-center justify-between gap-2 text-[10px] font-semibold text-slate-600">
              <span>Lệnh cắt T{firstQuotaOption.quota.monthLabel} / Tối thiểu</span>
              <span>
                <span className="text-rose-600">Thiếu</span>
                {" · "}
                <span className="text-emerald-700">Đủ</span>
              </span>
            </div>
          )}

          <div className="max-h-60 overflow-y-auto divide-y divide-slate-50">
            {!query && (
              <button
                type="button"
                onClick={() => handleSelect("")}
                className={`w-full px-2.5 py-1.5 text-left text-xs hover:bg-slate-50 flex items-center justify-between gap-2 ${
                  !value ? "bg-slate-100 font-semibold text-slate-700" : "text-slate-500"
                }`}
              >
                <span>{placeholder}</span>
                {!value && <Check className="w-3.5 h-3.5 shrink-0 text-emerald-600" />}
              </button>
            )}

            {filteredOptions.length === 0 ? (
              <div className="px-3 py-4 text-center text-xs text-slate-400">
                Không tìm thấy xưởng hoặc nhân viên phù hợp với &ldquo;{query}&rdquo;
              </div>
            ) : (
              filteredOptions.map((opt, optIdx) => {
                const isSelected = opt.ma === value;
                const q = opt.quota;
                const hasTarget = q ? q.toiThieu > 0 : false;
                const isThieu = q && hasTarget ? q.chenhLech < 0 : false;
                return (
                  <button
                    key={`${opt.ma}-${optIdx}`}
                    type="button"
                    onClick={() => handleSelect(opt.ma)}
                    className={`w-full px-2.5 py-1.5 text-left text-xs hover:bg-slate-50 flex items-center justify-between gap-2 transition-colors ${
                      isSelected ? palette.activeItem : "text-slate-700"
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate" title={opt.ten}>
                        {opt.ten}
                      </div>
                      {q && (
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] leading-tight">
                          <span className="text-slate-500 font-medium tabular-nums">
                            Đã lên: <b className="text-slate-700">{q.daNhan.toLocaleString("vi-VN")}</b> / {q.toiThieu.toLocaleString("vi-VN")} SP
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded font-bold tabular-nums ${
                              !hasTarget
                                ? "bg-slate-100 text-slate-600 border border-slate-200"
                                : isThieu
                                ? "bg-rose-50 text-rose-700 border border-rose-200"
                                : "bg-emerald-50 text-emerald-700 border border-emerald-200"
                            }`}
                          >
                            {!hasTarget
                              ? "Chưa đặt chỉ tiêu"
                              : isThieu
                              ? `Thiếu ${Math.abs(q.chenhLech).toLocaleString("vi-VN")} SP`
                              : q.chenhLech > 0
                              ? `Đủ (+${q.chenhLech.toLocaleString("vi-VN")} SP)`
                              : "Đủ chỉ tiêu"}
                          </span>
                        </div>
                      )}
                    </div>
                    {isSelected && <Check className="w-3.5 h-3.5 shrink-0 text-emerald-600" />}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
