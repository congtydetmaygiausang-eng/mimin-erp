"use client";

import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { MoreVertical } from "lucide-react";

export interface RowActionMenuItem {
  key: string;
  label: string;
  icon?: React.ReactNode;
  onClick: () => void;
  variant?: "default" | "warning" | "danger";
  dividerBefore?: boolean;
}

interface RowActionMenuProps {
  items: RowActionMenuItem[];
  buttonLabel?: string;
  buttonTitle?: string;
  compact?: boolean;
  className?: string;
}

interface MenuPosition {
  top?: number;
  bottom?: number;
  right: number;
}

/**
 * Menu chọn thao tác dạng Portal cho các dòng bảng / thẻ Lệnh cắt.
 * Tự động đo viewport để mở lên trên nếu sát đáy màn hình và không bị `overflow-x-auto` của bảng cắt mất.
 */
export function RowActionMenu({
  items,
  buttonLabel,
  buttonTitle = "Thêm thao tác",
  compact = false,
  className = "",
}: RowActionMenuProps) {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [pos, setPos] = useState<MenuPosition>({ top: 0, right: 8 });
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  const updatePosition = () => {
    const btn = triggerRef.current;
    if (!btn || typeof window === "undefined") return;
    const rect = btn.getBoundingClientRect();
    const estimatedHeight = Math.min(340, items.length * 40 + 16);
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUpward = spaceBelow < estimatedHeight + 12 && rect.top > estimatedHeight;
    const right = Math.max(8, window.innerWidth - rect.right);

    if (openUpward) {
      setPos({ bottom: window.innerHeight - rect.top + 6, right });
    } else {
      setPos({ top: rect.bottom + 6, right });
    }
  };

  useEffect(() => {
    if (!open) return;
    updatePosition();

    const handleOutsideClick = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (
        (triggerRef.current && triggerRef.current.contains(target)) ||
        (menuRef.current && menuRef.current.contains(target))
      ) {
        return;
      }
      setOpen(false);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };

    const handleScrollOrResize = () => setOpen(false);

    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("scroll", handleScrollOrResize, true);
    window.addEventListener("resize", handleScrollOrResize);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("scroll", handleScrollOrResize, true);
      window.removeEventListener("resize", handleScrollOrResize);
    };
  }, [open, items.length]);

  if (items.length === 0) return null;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        title={buttonTitle}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((prev) => !prev);
        }}
        className={`inline-flex items-center justify-center gap-1 rounded-lg border font-semibold transition-all whitespace-nowrap active:scale-95 shrink-0 cursor-pointer ${
          open
            ? "bg-teal-50 border-teal-300 text-teal-800 shadow-xs"
            : "bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-700"
        } ${compact ? "p-1.5" : buttonLabel ? "px-2 py-1 text-xs" : "p-1.5"} ${className}`}
      >
        <MoreVertical className="w-3.5 h-3.5 shrink-0" />
        {buttonLabel && <span>{buttonLabel}</span>}
      </button>

      {open && mounted && createPortal(
        <div
          ref={menuRef}
          role="menu"
          onClick={(e) => e.stopPropagation()}
          style={{
            position: "fixed",
            top: pos.top !== undefined ? `${pos.top}px` : undefined,
            bottom: pos.bottom !== undefined ? `${pos.bottom}px` : undefined,
            right: `${pos.right}px`,
          }}
          className="z-[99995] min-w-[215px] max-w-[90vw] rounded-xl border border-slate-200 bg-white/98 backdrop-blur-md p-1.5 shadow-xl animate-in fade-in zoom-in-95 duration-100"
        >
          {items.map((item) => {
            const colorCls =
              item.variant === "danger"
                ? "text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                : item.variant === "warning"
                ? "text-amber-700 hover:bg-amber-50 hover:text-amber-800"
                : "text-slate-700 hover:bg-slate-100 hover:text-slate-900";
            return (
              <React.Fragment key={item.key}>
                {item.dividerBefore && <div className="my-1 border-t border-slate-100" />}
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setOpen(false);
                    item.onClick();
                  }}
                  className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold transition-colors cursor-pointer ${colorCls}`}
                >
                  {item.icon && <span className="shrink-0">{item.icon}</span>}
                  <span className="truncate">{item.label}</span>
                </button>
              </React.Fragment>
            );
          })}
        </div>,
        document.body
      )}
    </>
  );
}
