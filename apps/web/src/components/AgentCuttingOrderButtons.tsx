"use client";

import Link from "next/link";
import { useMemo } from "react";
import { Scissors, ExternalLink, Clock } from "lucide-react";
import { useLenhCat, type LenhCat, type CongDoanItem } from "@/lib/data/lenh-cat-store";
import {
  isDongGoiStage,
  isInTheuStage,
  isKhuyNutStage,
  isMayStage,
  isQCStage,
  isUiStage,
} from "@/lib/production-stage-order";

const CUTTING_ORDER_REGEX = /\b(LC-\d{4}-\d{3,5}|LC-[A-Z0-9-]{4,})\b/gi;

export type ProductionStageKey =
  | "khsx"
  | "lenh_cat"
  | "cat"
  | "in_theu"
  | "may"
  | "qc"
  | "khuy_nut"
  | "ui"
  | "dong_goi"
  | "hoan_thien";

export const PRODUCTION_STAGE_NAV: Array<{
  key: ProductionStageKey;
  label: string;
  shortLabel: string;
  href: string;
  activeCls: string;
}> = [
  { key: "khsx", label: "Kế hoạch SX", shortLabel: "KHSX", href: "/ke-hoach-san-xuat", activeCls: "bg-slate-100 text-slate-700 border-slate-300" },
  { key: "lenh_cat", label: "Lệnh cắt", shortLabel: "Lệnh cắt", href: "/lenh-cat", activeCls: "bg-violet-50 text-violet-800 border-violet-200" },
  { key: "cat", label: "Tổ Cắt", shortLabel: "Tổ Cắt", href: "/to-cat-work", activeCls: "bg-blue-50 text-blue-800 border-blue-200" },
  { key: "in_theu", label: "In/Thêu", shortLabel: "In/Thêu", href: "/ui-intd", activeCls: "bg-indigo-50 text-indigo-800 border-indigo-200" },
  { key: "may", label: "Tổ May", shortLabel: "Tổ May", href: "/to-may-work", activeCls: "bg-sky-50 text-sky-800 border-sky-200" },
  { key: "qc", label: "QC Kiểm hàng", shortLabel: "QC", href: "/to-qc-work", activeCls: "bg-emerald-50 text-emerald-800 border-emerald-200" },
  { key: "khuy_nut", label: "Khuy nút", shortLabel: "Khuy nút", href: "/ui-khuy-nut", activeCls: "bg-amber-50 text-amber-800 border-amber-200" },
  { key: "ui", label: "Tổ Ủi", shortLabel: "Tổ Ủi", href: "/ui-ui", activeCls: "bg-orange-50 text-orange-800 border-orange-200" },
  { key: "dong_goi", label: "Đóng gói", shortLabel: "Đóng gói", href: "/ui-dong-goi", activeCls: "bg-teal-50 text-teal-800 border-teal-200" },
  { key: "hoan_thien", label: "Hoàn thiện", shortLabel: "Hoàn thiện", href: "/to-ht-work", activeCls: "bg-fuchsia-50 text-fuchsia-800 border-fuchsia-200" },
];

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

function getShortProductKind(lc: LenhCat): string {
  if (lc.loaiSP === "BoTru" || lc.loaiSP === "BoCoTron") return "Bộ";
  if (lc.loaiSP === "PhuKien") return "Phụ kiện";
  const nameLower = `${lc.tenSP || ""} ${lc.maSP || ""}`.toLowerCase();
  if (nameLower.includes("bộ ") || nameLower.startsWith("bộ") || nameLower.includes("bo ")) return "Bộ";
  return "Áo";
}

function getDeadlineInfo(hanHoanThanh?: string): { text: string; urgent: boolean; late: boolean } | null {
  if (!hanHoanThanh) return null;
  const parsed = new Date(hanHoanThanh);
  if (Number.isNaN(parsed.getTime())) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  parsed.setHours(0, 0, 0, 0);
  const diffDays = Math.round((parsed.getTime() - today.getTime()) / 86400000);
  if (diffDays < 0) return { text: `trễ ${Math.abs(diffDays)} ngày`, urgent: true, late: true };
  if (diffDays === 0) return { text: "hạn hôm nay", urgent: true, late: false };
  return { text: `hạn còn ${diffDays} ngày`, urgent: diffDays <= 2, late: false };
}

function isCatStage(pc: CongDoanItem): boolean {
  const id = (pc.id || "").toLowerCase();
  const ten = (pc.tenCongDoan || "").toLowerCase();
  return id === "cat" || ten.includes("cắt");
}

export function resolveOrderCurrentStage(lc: LenhCat): {
  stageKey: ProductionStageKey;
  stageName: string;
  progressText: string;
  href: string;
  badgeCls: string;
} {
  const idQ = `?id=${encodeURIComponent(lc.id)}`;
  if (lc.trangThai === "HoanThanh") {
    return {
      stageKey: "hoan_thien",
      stageName: "Hoàn thiện",
      progressText: "Đã hoàn thành",
      href: `/lenh-cat${idQ}`,
      badgeCls: "bg-emerald-600 hover:bg-emerald-700 text-white",
    };
  }
  if (lc.trangThai === "Nhap") {
    return {
      stageKey: "lenh_cat",
      stageName: "Lệnh cắt",
      progressText: "Nháp (chưa cắt)",
      href: `/lenh-cat${idQ}`,
      badgeCls: "bg-slate-700 hover:bg-slate-800 text-white",
    };
  }

  const pcs = lc.phanCong || [];
  const checks: Array<{
    key: ProductionStageKey;
    stageName: string;
    doingLabel: string;
    waitingLabel: string;
    href: string;
    badgeCls: string;
    match: (pc: CongDoanItem) => boolean;
  }> = [
    { key: "cat", stageName: "Tổ Cắt", doingLabel: "Đang cắt", waitingLabel: "Chờ cắt", href: "/to-cat-work", badgeCls: "bg-blue-600 hover:bg-blue-700 text-white", match: isCatStage },
    { key: "in_theu", stageName: "In/Thêu", doingLabel: "Đang in/thêu", waitingLabel: "Chờ in/thêu", href: "/ui-intd", badgeCls: "bg-indigo-600 hover:bg-indigo-700 text-white", match: isInTheuStage },
    { key: "may", stageName: "Tổ May", doingLabel: "Đang may", waitingLabel: "Chờ may", href: "/to-may-work", badgeCls: "bg-sky-600 hover:bg-sky-700 text-white", match: isMayStage },
    { key: "qc", stageName: "QC", doingLabel: "Đang QC", waitingLabel: "Chờ QC", href: "/to-qc-work", badgeCls: "bg-emerald-600 hover:bg-emerald-700 text-white", match: isQCStage },
    { key: "khuy_nut", stageName: "Khuy nút", doingLabel: "Đang khuy nút", waitingLabel: "Chờ khuy nút", href: "/ui-khuy-nut", badgeCls: "bg-amber-600 hover:bg-amber-700 text-white", match: isKhuyNutStage },
    { key: "ui", stageName: "Tổ Ủi", doingLabel: "Đang ủi", waitingLabel: "Chờ ủi", href: "/ui-ui", badgeCls: "bg-orange-600 hover:bg-orange-700 text-white", match: isUiStage },
    { key: "dong_goi", stageName: "Đóng gói", doingLabel: "Đang đóng gói", waitingLabel: "Chờ đóng gói", href: "/ui-dong-goi", badgeCls: "bg-teal-600 hover:bg-teal-700 text-white", match: isDongGoiStage },
  ];

  // Tìm khâu đầu tiên theo đúng thứ tự tuần tự chưa hoàn thành
  for (const step of checks) {
    const matched = pcs.filter(step.match);
    if (matched.length === 0) continue;
    const allDone = matched.every((p) => p.trangThaiCD === "hoan_thanh");
    if (!allDone) {
      const isDoing = matched.some((p) => p.trangThaiCD === "dang_lam" || (p.soLuongHoanThanh || 0) > 0);
      return {
        stageKey: step.key,
        stageName: step.stageName,
        progressText: isDoing ? step.doingLabel : step.waitingLabel,
        href: `${step.href}${idQ}`,
        badgeCls: step.badgeCls,
      };
    }
  }

  return {
    stageKey: "hoan_thien",
    stageName: "Hoàn thiện",
    progressText: "Chờ hoàn thiện",
    href: `/to-ht-work${idQ}`,
    badgeCls: "bg-fuchsia-600 hover:bg-fuchsia-700 text-white",
  };
}

/**
 * Thanh hiển thị toàn bộ 10 khâu sản xuất theo thời gian thực trên header trang Chat Agents.
 */
export function AgentStagesHeaderBar() {
  const { dsLenhCat } = useLenhCat();

  const stageCounts = useMemo(() => {
    const counts: Record<ProductionStageKey, number> = {
      khsx: 0,
      lenh_cat: 0,
      cat: 0,
      in_theu: 0,
      may: 0,
      qc: 0,
      khuy_nut: 0,
      ui: 0,
      dong_goi: 0,
      hoan_thien: 0,
    };
    const activeOrders = dsLenhCat.filter((lc) => !lc.daAn);
    counts.lenh_cat = activeOrders.length;
    for (const lc of activeOrders) {
      const info = resolveOrderCurrentStage(lc);
      if (info.stageKey !== "lenh_cat") {
        counts[info.stageKey] += 1;
      }
    }
    return counts;
  }, [dsLenhCat]);

  return (
    <div className="flex flex-wrap items-center gap-1.5 flex-1 min-w-0">
      {PRODUCTION_STAGE_NAV.map((st) => {
        const cnt = stageCounts[st.key];
        return (
          <Link
            key={st.key}
            href={st.href}
            title={`Mở trang ${st.label}`}
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-bold transition hover:shadow-xs hover:scale-[1.02] whitespace-nowrap bg-white/90 text-slate-800 border-white/60 hover:bg-white`}
          >
            <span>{st.shortLabel}</span>
            {cnt > 0 && (
              <span className="rounded-full bg-teal-600 text-white px-1.5 py-0.2 text-[10px] font-mono leading-tight">
                {cnt}
              </span>
            )}
          </Link>
        );
      })}
    </div>
  );
}

/**
 * Hiển thị nút bám vào xem đúng khâu hiện tại của từng lệnh cắt được Agent nhắc tới,
 * cập nhật theo thời gian thực: Mã lệnh — Mã SP · Áo/Bộ · Trạng thái tiến độ · Hạn còn X ngày → Tên khâu.
 */
export function AgentCuttingOrderButtons({
  text,
  compact = false,
}: {
  text: string;
  compact?: boolean;
}) {
  const { dsLenhCat } = useLenhCat();
  const ids = useMemo(() => extractCuttingOrderIds(text), [text]);
  const orderMap = useMemo(() => {
    const m = new Map<string, LenhCat>();
    for (const lc of dsLenhCat) {
      m.set(lc.id.toUpperCase(), lc);
    }
    return m;
  }, [dsLenhCat]);

  if (ids.length === 0) return null;

  return (
    <div
      className={`flex flex-col gap-1.5 ${
        compact ? "mt-2 pt-2" : "mt-2.5 pt-2.5"
      } border-t border-slate-200/70 dark:border-slate-700/70`}
    >
      <div className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
        Truy cập nhanh đúng khâu theo thời gian thực ({ids.length} lệnh)
      </div>
      <div className="flex flex-wrap gap-1.5">
        {ids.map((id) => {
          const lc = orderMap.get(id);
          if (!lc) {
            return (
              <Link
                key={id}
                href={`/lenh-cat?id=${encodeURIComponent(id)}`}
                className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white px-2.5 py-1.5 text-[11px] font-bold shadow-xs transition"
              >
                <Scissors className="w-3.5 h-3.5 shrink-0" />
                <span>Xem lệnh cắt {id}</span>
                <ExternalLink className="w-3 h-3 opacity-80 shrink-0" />
              </Link>
            );
          }

          const stage = resolveOrderCurrentStage(lc);
          const kind = getShortProductKind(lc);
          const deadline = getDeadlineInfo(lc.hanHoanThanh);
          return (
            <Link
              key={id}
              href={stage.href}
              title={`Bấm để mở đúng màn hình ${stage.stageName} cho lệnh ${lc.id}`}
              className={`inline-flex flex-wrap items-center gap-1.5 rounded-xl px-3 py-1.5 text-[11px] font-bold shadow-xs transition ${stage.badgeCls}`}
            >
              <span className="font-mono font-extrabold">{lc.id}</span>
              {lc.maSP && <span className="opacity-95">— {lc.maSP}</span>}
              <span className="rounded bg-white/20 px-1.5 py-0.2 text-[10px]">{kind}</span>
              <span>· {stage.progressText}</span>
              {deadline && (
                <span
                  className={`inline-flex items-center gap-0.5 rounded px-1.5 py-0.2 text-[10px] ${
                    deadline.late
                      ? "bg-rose-900/60 text-rose-100"
                      : deadline.urgent
                        ? "bg-amber-900/50 text-amber-100"
                        : "bg-black/20 text-white"
                  }`}
                >
                  <Clock className="w-2.5 h-2.5" />
                  {deadline.text}
                </span>
              )}
              <span className="inline-flex items-center gap-0.5 rounded-md bg-white text-slate-900 px-1.5 py-0.5 text-[10px] font-extrabold ml-0.5">
                Xem {stage.stageName}
                <ExternalLink className="w-2.5 h-2.5" />
              </span>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
