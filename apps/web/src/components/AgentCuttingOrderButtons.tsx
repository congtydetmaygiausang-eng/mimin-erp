"use client";

import Link from "next/link";
import { Scissors, ExternalLink } from "lucide-react";

const CUTTING_ORDER_REGEX = /\b(LC-\d{4}-\d{3,5}|LC-[A-Z0-9-]{4,})\b/gi;

/**
 * Trích xuất danh sách mã lệnh cắt duy nhất (VD: LC-2026-0400) từ nội dung trả lời của Agent.
 */
export function extractCuttingOrderIds(text: string): string[] {
  if (!text) return [];
  const matches = text.match(CUTTING_ORDER_REGEX);
  if (!matches) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of matches) {
    const normalized = raw.toUpperCase();
    if (!seen.has(normalized)) {
      seen.add(normalized);
      result.push(normalized);
    }
  }
  return result;
}

export function AgentCuttingOrderButtons({
  text,
  compact = false,
}: {
  text: string;
  compact?: boolean;
}) {
  const ids = extractCuttingOrderIds(text);
  if (ids.length === 0) return null;

  return (
    <div className={`flex flex-wrap gap-1.5 ${compact ? "mt-2 pt-2" : "mt-2.5 pt-2.5"} border-t border-slate-200/70 dark:border-slate-700/70`}>
      {ids.map((id) => (
        <Link
          key={id}
          href={`/lenh-cat?id=${encodeURIComponent(id)}`}
          className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white px-2.5 py-1.5 text-[11px] font-bold shadow-xs transition"
        >
          <Scissors className="w-3.5 h-3.5 shrink-0" />
          <span>Xem lệnh cắt {id}</span>
          <ExternalLink className="w-3 h-3 opacity-80 shrink-0" />
        </Link>
      ))}
    </div>
  );
}
