"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Search, X } from "lucide-react";
import type { KhoVai } from "@/lib/data/real-data";
import { filterKhoVaiOptions } from "@/lib/lenh-cat-stage-sync";

interface SearchableFabricSelectProps {
  value: string;
  options: KhoVai[];
  getLabel: (vai: KhoVai) => string;
  onChange: (maVT: string) => void;
  tone?: "blue" | "teal" | "default";
  placeholder?: string;
  searchPlaceholder?: string;
  ariaLabel?: string;
  isLoading?: boolean;
  className?: string;
}

const TONE_STYLES = {
  blue: {
    container: "border-slate-200 bg-white text-slate-800 focus-within:border-blue-500",
    searchBtn: "bg-blue-100/80 hover:bg-blue-200 text-blue-800 border-l border-blue-200",
    activeItem: "bg-blue-50 text-blue-900 font-semibold",
    badge: "bg-blue-100 text-blue-800",
  },
  teal: {
    container: "border-slate-200 bg-white text-slate-800 focus-within:border-teal-600",
    searchBtn: "bg-teal-100/80 hover:bg-teal-200 text-teal-800 border-l border-teal-200",
    activeItem: "bg-teal-50 text-teal-900 font-semibold",
    badge: "bg-teal-100 text-teal-800",
  },
  default: {
    container: "border-slate-200 bg-white text-slate-800 focus-within:border-emerald-500",
    searchBtn: "bg-slate-100 hover:bg-emerald-100 text-slate-700 hover:text-emerald-700 border-l border-slate-200",
    activeItem: "bg-emerald-50 text-emerald-900 font-semibold",
    badge: "bg-slate-100 text-slate-700",
  },
} as const;

const CAY_VAI_UOC_TINH_KG = 20;

/**
 * Ô chọn vải từ Kho Vải kèm nút Tìm kiếm nhanh theo mã vải hoặc tên màu (không dấu).
 */
export function SearchableFabricSelect({
  value,
  options,
  getLabel,
  onChange,
  tone = "blue",
  placeholder = "-- Chọn vải --",
  searchPlaceholder = "Tìm mã vải (VAI-11) hoặc màu (cổ vịt, cà phê)...",
  ariaLabel = "Chọn vải trong kho",
  isLoading = false,
  className = "",
}: SearchableFabricSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const containerRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const selectedVai = useMemo(
    () => options.find((kv) => kv.maVT === value),
    [options, value]
  );

  const filteredOptions = useMemo(
    () => filterKhoVaiOptions(options, query),
    [options, query]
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
  const displayLabel = selectedVai ? getLabel(selectedVai) : (value || placeholder);

  const handleSelect = (nextValue: string) => {
    onChange(nextValue);
    setOpen(false);
  };

  return (
    <div ref={containerRef} className={`relative w-full min-w-0 ${className}`}>
      <div className={`flex items-stretch border rounded overflow-hidden transition-colors ${palette.container}`}>
        <button
          type="button"
          aria-label={ariaLabel}
          aria-expanded={open}
          onClick={() => setOpen((prev) => !prev)}
          className="flex-1 min-w-0 px-2 py-1.5 text-left text-sm flex items-center justify-between gap-1.5 hover:bg-slate-50/70 focus:outline-none"
        >
          <span
            className={`truncate ${value ? "font-medium text-slate-800" : "text-slate-400 font-normal"}`}
            title={displayLabel}
          >
            {displayLabel}
          </span>
          <ChevronDown
            className={`w-3.5 h-3.5 shrink-0 text-slate-400 transition-transform ${open ? "rotate-180" : ""}`}
          />
        </button>

        <button
          type="button"
          title="Tìm nhanh vải theo mã hoặc tên màu"
          aria-label={`Tìm ${ariaLabel}`}
          onClick={() => setOpen(true)}
          className={`px-2.5 py-1 flex items-center gap-1 text-xs font-bold shrink-0 transition-colors ${palette.searchBtn}`}
        >
          <Search className="w-3.5 h-3.5" />
          <span>Tìm</span>
        </button>
      </div>

      {open && (
        <div className="absolute left-0 right-0 top-full mt-1 z-[130] min-w-[280px] bg-white border border-slate-200 rounded-lg shadow-xl overflow-hidden text-slate-800">
          <div className="p-2 border-b border-slate-100 bg-slate-50 flex items-center gap-1.5">
            <Search className="w-3.5 h-3.5 text-blue-600 shrink-0" />
            <input
              ref={searchInputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && filteredOptions.length > 0) {
                  e.preventDefault();
                  handleSelect(filteredOptions[0].maVT);
                }
              }}
              placeholder={searchPlaceholder}
              className="flex-1 min-w-0 bg-white border border-slate-200 rounded px-2 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-500"
            />
            {query && (
              <button
                type="button"
                aria-label="Xóa từ khóa tìm vải"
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

          <div className="max-h-64 overflow-y-auto divide-y divide-slate-100">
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

            {isLoading && options.length === 0 ? (
              <div className="px-3 py-4 text-center text-xs text-slate-400">
                Đang đồng bộ danh sách vải...
              </div>
            ) : filteredOptions.length === 0 ? (
              <div className="px-3 py-4 text-center text-xs text-slate-400">
                Không tìm thấy vải phù hợp với &ldquo;{query}&rdquo;
              </div>
            ) : (
              filteredOptions.map((kv) => {
                const isSelected = kv.maVT === value;
                const code = kv.maMoi || kv.maVT;
                const colorName = kv.mauSac || kv.mauChuan || kv.tenChuan || kv.tenVT;
                const tonKho = kv.tonKho || 0;
                const soCay = kv.tonCay && kv.tonCay > 0 ? kv.tonCay : Math.round(tonKho / CAY_VAI_UOC_TINH_KG);
                const priceText = kv.donGia && kv.donGia > 0
                  ? `${kv.donGia.toLocaleString("vi-VN")} đ/kg`
                  : "Chưa có giá";

                return (
                  <button
                    key={kv.maVT}
                    type="button"
                    onClick={() => handleSelect(kv.maVT)}
                    className={`w-full px-2.5 py-2 text-left text-xs hover:bg-slate-50 flex items-center justify-between gap-2 transition-colors ${
                      isSelected ? palette.activeItem : "text-slate-700"
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className={`px-1.5 py-0.5 rounded font-mono font-bold text-[10px] shrink-0 ${palette.badge}`}>
                          {code}
                        </span>
                        <span className="font-bold truncate text-slate-800">{colorName}</span>
                      </div>
                      <div className="flex items-center gap-2 mt-0.5 text-[11px] text-slate-500">
                        <span className="font-semibold text-slate-600">{priceText}</span>
                        <span>•</span>
                        <span className={tonKho > 0 ? "text-emerald-700 font-semibold" : "text-slate-400"}>
                          Tồn: {new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 2 }).format(tonKho)} kg (~{soCay} cây)
                        </span>
                      </div>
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
