"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { BellRing, ChevronDown, ChevronUp, ExternalLink, Scissors } from "lucide-react";
import { useSession } from "@/components/session-provider";

interface NotiItem {
  id: string;
  type: string;
  title: string;
  body: string;
  link?: string | null;
  read_at?: string | null;
  created_at: string;
}

function extractCodes(text: string): string[] {
  const m = text.match(/\bLC-\d{4}-\d+\b/gi) || [];
  return Array.from(new Set(m.map((x) => x.toUpperCase()))).slice(0, 4);
}

export function UserNextDayTasksBanner() {
  const { user } = useSession();
  const [items, setItems] = useState<NotiItem[]>([]);
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    if (!user) return;
    let active = true;

    const load = async () => {
      try {
        // Tự động đồng bộ việc ngày mai 1 lần/ngày nếu chưa chạy
        const todayKey = new Date().toISOString().slice(0, 10);
        if (localStorage.getItem("mimin_auto_notified_day") !== todayKey) {
          localStorage.setItem("mimin_auto_notified_day", todayKey);
          await fetch("/api/agents/notify-next-day/", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ force: false }),
          }).catch(() => undefined);
        }

        const res = await fetch("/api/notifications/", { cache: "no-store" });
        if (!res.ok) return;
        const json = await res.json();
        const list = Array.isArray(json.notifications) ? (json.notifications as NotiItem[]) : [];
        const relevant = list.filter(
          (n) => n.type === "agent_next_day_plan" || !n.read_at
        );
        if (active) setItems(relevant.slice(0, 3));
      } catch {
        /* ignore */
      }
    };

    void load();
    const timer = setInterval(() => void load(), 120_000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [user]);

  if (!user || items.length === 0) return null;

  const latest = items[0];
  const codes = extractCodes(latest.body || "");

  return (
    <div className="mb-4 rounded-2xl border border-emerald-300/80 dark:border-emerald-800 bg-white/95 dark:bg-slate-900/95 shadow-sm overflow-hidden print:hidden">
      <div className="px-4 py-2.5 bg-gradient-to-r from-[#06382B] to-[#0A4F3C] text-white flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs">
          <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-rose-500 text-white shrink-0">
            <BellRing className="w-3.5 h-3.5" />
          </span>
          <span className="font-black">
            Nhắc việc Agent cho {user.name}
            {user.maNV ? ` (${user.maNV})` : ""}
          </span>
          <span className="px-2 py-0.5 rounded-full bg-white/15 text-[10px] font-bold">
            {latest.title}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {latest.link && (
            <Link
              href={latest.link}
              className="px-2.5 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-[11px] inline-flex items-center gap-1"
            >
              <span>Mở việc ưu tiên</span>
              <ExternalLink className="w-3 h-3" />
            </Link>
          )}
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="p-1 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer"
            title={collapsed ? "Mở rộng thông báo" : "Thu gọn thông báo"}
          >
            {collapsed ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {!collapsed && (
        <div className="px-4 py-2.5 text-xs text-slate-700 dark:text-slate-200 space-y-2">
          <div className="whitespace-pre-line leading-relaxed">{latest.body}</div>
          {codes.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {codes.map((c) => (
                <Link
                  key={c}
                  href={`/lenh-cat/?id=${encodeURIComponent(c)}`}
                  className="inline-flex items-center gap-1 rounded-lg bg-teal-600 hover:bg-teal-700 text-white px-2.5 py-1 text-[11px] font-bold"
                >
                  <Scissors className="w-3 h-3" />
                  <span>Đi tới {c}</span>
                </Link>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
