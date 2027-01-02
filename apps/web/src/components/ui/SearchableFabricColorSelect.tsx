"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Search, X } from "lucide-react";
import type { KhoVai } from "@/lib/data/real-data";
import {
  buildUniqueFabricColorChoices,
  filterFabricColorChoices,
  findFabricColorChoice,
} from "@/lib/lenh-cat-stage-sync";

export interface SearchableFabricColorSelectProps {
  value: string;
  swatchHex?: string;
  options: KhoVai[];
  onChange: (colorName: string, swatchHex?: string) => void;
  tone?: "default" | "teal";
  placeholder?: string;
  searchPlaceholder?: string;
  ariaLabel?: string;
  isLoading?: boolean;
  className?: string;
}

const TONE_STYLES = {
  default: {
    container: "border-slate-200 bg-white text-slate-800 focus-within:border-slate-400",
    searchBtn: "bg-slate-100 hover:bg-slate-200 text-slate-700 border-l border-slate-200",
    activeItem: "bg-slate-100 text-slate-900 font-semibold",
    badge: "bg-slate-100 text-slate-700 border border-slate-200",
  },
  teal: {
    container: "border-teal-300 bg-white text-teal-950 focus-within:border-teal-600",
    searchBtn: "bg-teal-50 hover:bg-teal-100 text-teal-800 border-l border-teal-200",
    activeItem: "bg-teal-50 text-teal-900 font-semibold",
    badge: "bg-teal-50 text-teal-800 border border-teal-200",
  },
} as const;

/**
 * Ô chọn màu (Màu nền bo / Màu sọc trên bo) trực tiếp từ Kho Vải, hỗ trợ tìm kiếm theo mã VAI hoặc tên màu.
 */
export function SearchableFabricColorSelect({
  value,
  swatchHex,
  options,
  onChange,
  tone = "default",
  placeholder = "-- Chọn từ kho vải --",
  searchPlaceholder = "Tìm mã VAI-18 hoặc màu (cà phê, bò 068, trắng)...",
  ariaLabel = "Chọn màu từ Kho Vải",
  isLoading = false,
  className = "",
}: SearchableFabricColorSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const containerRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const colorChoices = useMemo(() => buildUniqueFabricColorChoices(options), [options]);
  const selectedChoice = useMemo(
    () => findFabricColorChoice(colorChoices, value),
    [colorChoices, value]
  );
  const filteredChoices = useMemo(
    () => filterFabricColorChoices(colorChoices, query),
    [colorChoices, query]
  );

  useEffect(() => {
    if (!open) {
      setQuery("");
      return;
    }
    const timer = window.setTimeout(() => searchInputRef.current?.focus(), 10);
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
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
  // Ưu tiên màu sắc thật của Kho Vải (ảnh swatch + mã hex hiệu chuẩn) thay vì màu pixel thô từ ảnh chụp
  const activeHex = selectedChoice?.maMau || swatchHex;
  const activeSwatchUrl = selectedChoice?.swatchUrl;
  const trimmedQuery = query.trim();
  const hasExactMatch = Boolean(findFabricColorChoice(colorChoices, trimmedQuery));

  const handleSelect = (colorName: string, hex?: string) => {
    onChange(colorName, hex);
    setOpen(false);
  };

  return (
    <div ref={containerRef} className={`relative w-full min-w-0 ${className}`}>
      <div className={`h-9 flex items-stretch border rounded-lg overflow-hidden transition-colors ${palette.container}`}>
        <button
          type="button"
          aria-label={ariaLabel}
          aria-expanded={open}
          onClick={() => setOpen((prev) => !prev)}
          className="flex-1 min-w-0 px-2.5 text-left text-xs flex items-center justify-between gap-1.5 hover:bg-slate-50/70 focus:outline-none"
        >
          <span className="flex items-center gap-1.5 min-w-0">
            {(activeHex || activeSwatchUrl) && (
              <span
                className="w-4 h-4 rounded-full border border-slate-300 shrink-0 shadow-2xs bg-cover bg-center"
                style={{
                  backgroundColor: activeHex || "#e2e8f0",
                  ...(activeSwatchUrl ? { backgroundImage: `url(${activeSwatchUrl})` } : {}),
                }}
              />
            )}
            <span
              className={`truncate ${value ? "font-bold text-slate-800" : "font-normal text-slate-400"}`}
              title={value || placeholder}
            >
              {value || placeholder}
            </span>
            {selectedChoice && (
              <span className={`hidden sm:inline-block px-1 py-0.5 rounded font-mono text-[9.5px] font-bold shrink-0 ${palette.badge}`}>
                {selectedChoice.maMoi || selectedChoice.maVT}
              </span>
            )}
          </span>
          <ChevronDown
            className={`w-3.5 h-3.5 shrink-0 text-slate-400 transition-transform ${open ? "rotate-180" : ""}`}
          />
        </button>

        <button
          type="button"
          title="Tìm nhanh màu từ Kho Vải"
          aria-label={`Tìm ${ariaLabel}`}
          onClick={() => setOpen(true)}
          className={`px-2.5 flex items-center gap-1 text-[11px] font-bold shrink-0 transition-colors ${palette.searchBtn}`}
        >
          <Search className="w-3 h-3" />
          <span>Tìm</span>
        </button>
      </div>

      {open && (
        <div className="absolute left-0 right-0 top-full mt-1 z-[140] min-w-[260px] bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden text-slate-800">
          <div className="p-2 border-b border-slate-100 bg-slate-50 flex items-center gap-1.5">
            <Search className="w-3.5 h-3.5 text-teal-600 shrink-0" />
            <input
              ref={searchInputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  if (filteredChoices.length > 0) {
                    const top = filteredChoices[0];
                    handleSelect(top.colorName, top.maMau);
                  } else if (trimmedQuery) {
                    handleSelect(trimmedQuery.toUpperCase(), undefined);
                  }
                }
              }}
              placeholder={searchPlaceholder}
              className="flex-1 min-w-0 bg-white border border-slate-200 rounded-lg px-2 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-teal-500"
            />
            {query && (
              <button
                type="button"
                aria-label="Xóa từ khóa tìm màu"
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

          <div className="max-h-60 overflow-y-auto divide-y divide-slate-100">
            {isLoading && colorChoices.length === 0 ? (
              <div className="px-3 py-4 text-center text-xs text-slate-400">
                Đang tải bảng màu Kho Vải...
              </div>
            ) : filteredChoices.length === 0 && !trimmedQuery ? (
              <div className="px-3 py-4 text-center text-xs text-slate-400">
                Chưa có màu trong Kho Vải
              </div>
            ) : (
              filteredChoices.map((choice) => {
                const isSelected = selectedChoice?.colorName === choice.colorName;
                return (
                  <button
                    key={choice.colorName}
                    type="button"
                    onClick={() => handleSelect(choice.colorName, choice.maMau)}
                    className={`w-full px-2.5 py-2 text-left text-xs hover:bg-slate-50 flex items-center justify-between gap-2 transition-colors ${
                      isSelected ? palette.activeItem : "text-slate-700"
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <span
                        className="w-4 h-4 rounded-full border border-slate-300 shrink-0 bg-cover bg-center"
                        style={{
                          backgroundColor: choice.maMau || "#e2e8f0",
                          ...(choice.swatchUrl ? { backgroundImage: `url(${choice.swatchUrl})` } : {}),
                        }}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className={`px-1.5 py-0.5 rounded font-mono font-bold text-[10px] shrink-0 ${palette.badge}`}>
                            {choice.maMoi || choice.maVT}
                          </span>
                          <span className="font-bold truncate text-slate-800">{choice.colorName}</span>
                        </div>
                        <div className="text-[10.5px] text-slate-500 mt-0.5">
                          <span className={choice.tonKho > 0 ? "text-emerald-700 font-semibold" : "text-slate-400"}>
                            Tồn kho: {new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 2 }).format(choice.tonKho)} kg
                          </span>
                          {choice.skus.length > 1 && (
                            <span className="text-slate-400"> · {choice.skus.length} mã vải</span>
                          )}
                        </div>
                      </div>
                    </div>
                    {isSelected && <Check className="w-3.5 h-3.5 shrink-0 text-emerald-600" />}
                  </button>
                );
              })
            )}

            {trimmedQuery && !hasExactMatch && (
              <button
                type="button"
                onClick={() => handleSelect(trimmedQuery.toUpperCase(), undefined)}
                className="w-full px-2.5 py-2 text-left text-xs bg-amber-50/70 hover:bg-amber-100/70 text-amber-900 font-semibold flex items-center justify-between gap-2"
              >
                <span>+ Dùng màu tự nhập: &ldquo;{trimmedQuery.toUpperCase()}&rdquo;</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
