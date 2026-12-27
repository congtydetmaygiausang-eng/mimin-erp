"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { LenhCat } from "@/lib/data/lenh-cat-store";
import { resolveTenNhanSu } from "@/lib/data/nhan-su-store";
import {
  summarizeLenhCatStageTimeline,
  type LenhCatTimelineSegment,
  type LenhCatTimelineSegmentStatus,
} from "@/lib/lenh-cat-list-helpers";

interface StageTimelineCellProps {
  lc: LenhCat;
  dsNhanSu?: unknown[];
  compact?: boolean;
}

const SEGMENT_BAR_CLASS: Record<LenhCatTimelineSegmentStatus, string> = {
  hoan_thanh: "bg-emerald-500 hover:bg-emerald-600",
  dang_lam: "bg-amber-500 hover:bg-amber-600",
  cho_qc: "bg-sky-500 hover:bg-sky-600",
  cho_giao: "bg-indigo-400 hover:bg-indigo-500",
  co_loi: "bg-rose-500 hover:bg-rose-600",
  chua_toi: "bg-slate-200 hover:bg-slate-300",
};

const SEGMENT_BADGE_CLASS: Record<LenhCatTimelineSegmentStatus, string> = {
  hoan_thanh: "bg-emerald-50 text-emerald-700 border-emerald-200",
  dang_lam: "bg-amber-50 text-amber-800 border-amber-200",
  cho_qc: "bg-sky-50 text-sky-700 border-sky-200",
  cho_giao: "bg-indigo-50 text-indigo-700 border-indigo-200",
  co_loi: "bg-rose-50 text-rose-700 border-rose-200",
  chua_toi: "bg-slate-100 text-slate-500 border-slate-200",
};

const SUMMARY_TEXT_CLASS: Record<
  "emerald" | "rose" | "sky" | "amber" | "indigo" | "slate",
  string
> = {
  emerald: "text-emerald-700",
  rose: "text-rose-700",
  sky: "text-sky-700",
  amber: "text-amber-700",
  indigo: "text-indigo-700",
  slate: "text-slate-500",
};

function statusLabelVi(status: LenhCatTimelineSegmentStatus): string {
  switch (status) {
    case "hoan_thanh":
      return "Hoàn thành";
    case "dang_lam":
      return "Đang làm";
    case "cho_qc":
      return "Chờ QC";
    case "cho_giao":
      return "Chờ nhận việc";
    case "co_loi":
      return "Có lỗi";
    default:
      return "Chưa tới khâu";
  }
}

function formatSegmentTooltip(seg: LenhCatTimelineSegment): string {
  const parts = [`${seg.fullName}: ${statusLabelVi(seg.status)}`, seg.ownerName];
  if (seg.qtyDone > 0) parts.push(`Đạt ${seg.qtyDone.toLocaleString("vi-VN")} SP`);
  if (seg.qtyLoi > 0) parts.push(`Lỗi ${seg.qtyLoi.toLocaleString("vi-VN")} SP`);
  return parts.join(" · ");
}

/**
 * Ô hiển thị thanh tiến trình đa đoạn theo từng khâu thực tế (`lc.phanCong`),
 * bấm vào thanh để mở bảng chi tiết tất cả các khâu đang chạy của lệnh cắt.
 */
export function StageTimelineCell({
  lc,
  dsNhanSu = [],
  compact = false,
}: StageTimelineCellProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(false);
  const [selectedSegId, setSelectedSegId] = useState<string | null>(null);
  const [pos, setPos] = useState<{ top: number; left: number; placement: "bottom" | "top" }>({
    top: 0,
    left: 0,
    placement: "bottom",
  });

  const timeline = useMemo(
    () =>
      summarizeLenhCatStageTimeline(lc, (raw) =>
        resolveTenNhanSu(raw || "", dsNhanSu as any[])
      ),
    [lc, dsNhanSu]
  );

  const updatePosition = () => {
    const el = containerRef.current;
    if (!el || typeof window === "undefined") return;
    const rect = el.getBoundingClientRect();
    const popoverWidth = 360;
    const estimatedHeight = Math.min(400, 96 + timeline.segments.length * 42);
    const spaceBelow = window.innerHeight - rect.bottom;
    const placement: "bottom" | "top" =
      spaceBelow >= estimatedHeight || spaceBelow >= rect.top ? "bottom" : "top";
    const left = Math.max(12, Math.min(rect.left, window.innerWidth - popoverWidth - 12));
    const top = placement === "bottom" ? rect.bottom + 6 : rect.top - 6;
    setPos({ top, left, placement });
  };

  useEffect(() => {
    if (!open) return;
    updatePosition();

    const onDocClick = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (
        (containerRef.current && containerRef.current.contains(target)) ||
        (popoverRef.current && popoverRef.current.contains(target))
      ) {
        return;
      }
      setOpen(false);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };

    const onScroll = (e: Event) => {
      if (popoverRef.current && e.target instanceof Node && popoverRef.current.contains(e.target)) {
        return;
      }
      updatePosition();
    };

    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", updatePosition);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", updatePosition);
    };
  }, [open, timeline.segments.length]);

  const previewCodes = timeline.segments
    .slice(0, 4)
    .map((s) => s.code)
    .join("·");

  const popoverNode =
    open && typeof document !== "undefined"
      ? createPortal(
          <div
            ref={popoverRef}
            onClick={(e) => e.stopPropagation()}
            style={{
              position: "fixed",
              top: pos.top,
              left: pos.left,
              transform: pos.placement === "top" ? "translateY(-100%)" : undefined,
              zIndex: 99990,
            }}
            className="w-[360px] max-w-[calc(100vw-24px)] rounded-xl border border-slate-200 bg-white/98 backdrop-blur-md shadow-2xl p-3 text-left"
          >
            <div className="flex items-center justify-between gap-2 pb-2 mb-2 border-b border-slate-100">
              <div className="min-w-0">
                <div className="text-xs font-black text-slate-900 truncate">
                  Tiến trình các khâu · {lc.id}
                </div>
                <div className="text-[11px] font-semibold text-slate-500 truncate">
                  {lc.maSP ? `${lc.maSP} · ` : ""}
                  {lc.tenSP}
                </div>
              </div>
              <span className="font-mono font-black text-xs text-teal-700 bg-teal-50 border border-teal-200 px-2 py-0.5 rounded-md shrink-0 tabular-nums">
                {timeline.doneCount}/{timeline.totalCount} ({timeline.percent}%)
              </span>
            </div>

            {timeline.segments.length === 0 ? (
              <div className="py-4 text-center text-xs text-slate-400 font-medium">
                Lệnh cắt chưa phân công công đoạn
              </div>
            ) : (
              <ul className="space-y-1.5 max-h-[300px] overflow-y-auto pr-0.5">
                {timeline.segments.map((seg) => {
                  const highlighted = selectedSegId === seg.id;
                  return (
                    <li
                      key={seg.id}
                      className={`rounded-lg border px-2.5 py-1.5 text-[11px] transition-colors ${
                        highlighted
                          ? "border-teal-400 bg-teal-50/70"
                          : "border-slate-100 bg-slate-50/70"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-slate-800 truncate">{seg.fullName}</span>
                        <span
                          className={`px-1.5 py-0.5 rounded border text-[10px] font-bold shrink-0 ${SEGMENT_BADGE_CLASS[seg.status]}`}
                        >
                          {statusLabelVi(seg.status)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 mt-0.5 text-[10.5px] text-slate-500">
                        <span className="truncate">{seg.ownerName}</span>
                        <span className="font-mono font-bold shrink-0 tabular-nums">
                          {seg.qtyDone > 0 ? (
                            <span className="text-emerald-700">
                              Đạt {seg.qtyDone.toLocaleString("vi-VN")}
                            </span>
                          ) : (
                            <span className="text-slate-400">0 SP</span>
                          )}
                          {seg.qtyLoi > 0 && (
                            <span className="text-rose-600 ml-1">
                              · -{seg.qtyLoi.toLocaleString("vi-VN")}
                            </span>
                          )}
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>,
          document.body
        )
      : null;

  return (
    <div
      ref={containerRef}
      className={compact ? "w-full space-y-1" : "w-full max-w-[216px] space-y-1"}
    >
      <div className="flex items-center justify-between gap-1 text-[11px] leading-tight">
        <span className="font-bold text-slate-700 tabular-nums">
          {timeline.doneCount}/{timeline.totalCount} khâu xong
        </span>
        <span className="font-mono font-black text-teal-700 tabular-nums">
          {timeline.percent}%
        </span>
      </div>

      {timeline.totalCount > 0 ? (
        <div
          className="grid gap-0.5"
          style={{ gridTemplateColumns: `repeat(${timeline.totalCount}, minmax(0, 1fr))` }}
        >
          {timeline.segments.map((seg) => (
            <button
              key={seg.id}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                updatePosition();
                setSelectedSegId(seg.id);
                setOpen((prev) => (selectedSegId === seg.id ? !prev : true));
              }}
              title={`${formatSegmentTooltip(seg)} (Bấm xem đủ các khâu)`}
              aria-label={formatSegmentTooltip(seg)}
              className={`h-2.5 rounded-sm transition-colors cursor-pointer ${SEGMENT_BAR_CLASS[seg.status]}`}
            />
          ))}
        </div>
      ) : (
        <div className="h-2.5 rounded-sm bg-slate-100 border border-slate-200" />
      )}

      <div className="flex items-center justify-between gap-1.5 text-[10.5px] leading-tight">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            updatePosition();
            setSelectedSegId(null);
            setOpen((prev) => !prev);
          }}
          className={`truncate font-bold text-left hover:underline cursor-pointer ${SUMMARY_TEXT_CLASS[timeline.summaryTone]}`}
          title="Bấm xem chi tiết tất cả các khâu đang chạy"
        >
          {timeline.summaryText}
        </button>
        {previewCodes && (
          <span className="text-[9.5px] text-slate-400 font-medium shrink-0 truncate max-w-[88px]">
            {previewCodes}
          </span>
        )}
      </div>

      {popoverNode}
    </div>
  );
}
