"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { AppUser } from "@/components/session-provider";
import { useUserNotifications } from "@/lib/use-user-notifications";
import { useLiveStageFeed, type LiveTickerItem } from "@/lib/use-live-stage-feed";

export type { LiveTickerItem };

/**
 * Dải chữ LIVE real-time trên TopBar (đã bỏ nút chuông trùng và gộp toàn bộ danh sách về NotificationBell).
 */
export function UserAssignmentTicker({ user }: { user: AppUser }) {
  const router = useRouter();
  const { dbNotifications, markDbNotificationRead } = useUserNotifications();
  const { liveItems } = useLiveStageFeed(user);
  const [tickerIdx, setTickerIdx] = useState(0);
  const [paused, setPaused] = useState(false);

  const allItems = useMemo<LiveTickerItem[]>(() => {
    const notiItems: LiveTickerItem[] = (dbNotifications || []).slice(0, 25).map((n) => ({
      id: `noti-${n.id}`,
      category: "thong_bao",
      stageLabel: n.read_at ? "Thông báo" : "Mới phân công",
      stageColor: n.read_at
        ? "bg-slate-600 text-white border-slate-700"
        : "bg-amber-500 text-slate-950 border-amber-600",
      title: n.title || "Thông báo mới",
      subtitle: n.body || "",
      link: n.link || "/viec-cua-toi",
      timeIso: n.created_at || new Date().toISOString(),
      unread: !n.read_at,
      dbNotiId: n.id,
    }));
    return [...notiItems, ...liveItems].sort(
      (a, b) => (b.unread ? 1 : 0) - (a.unread ? 1 : 0) || new Date(b.timeIso).getTime() - new Date(a.timeIso).getTime()
    );
  }, [dbNotifications, liveItems]);

  useEffect(() => {
    if (paused || allItems.length <= 1) return;
    const t = setInterval(() => {
      setTickerIdx((prev) => (prev + 1) % allItems.length);
    }, 4500);
    return () => clearInterval(t);
  }, [paused, allItems.length]);

  useEffect(() => {
    if (tickerIdx >= allItems.length) setTickerIdx(0);
  }, [allItems.length, tickerIdx]);

  const currentItem = allItems[tickerIdx] || null;

  const openMainBellLiveTab = () => {
    window.dispatchEvent(new CustomEvent("mimin_open_notification_bell", { detail: { tab: "live_sx" } }));
  };

  const handleOpenItem = (item: LiveTickerItem) => {
    if (item.dbNotiId && item.unread) {
      void markDbNotificationRead(item.dbNotiId);
    }
    router.push(item.link);
  };

  return (
    <div
      className="relative hidden md:flex flex-1 min-w-0 max-w-2xl mx-2 items-center"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <div className="w-full flex items-center gap-2 rounded-xl border border-slate-200/90 bg-white hover:bg-slate-50/95 px-2.5 py-1.5 transition-all shadow-sm min-w-0 text-slate-900">
        {/* LIVE badge — bấm để mở chuông thông báo chính cạnh Thông báo: Bật */}
        <button
          type="button"
          onClick={openMainBellLiveTab}
          className="inline-flex items-center gap-1.5 shrink-0 rounded-lg bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-black text-emerald-700 cursor-pointer"
          title="Mở danh sách thông báo LIVE trên chuông thông báo chính"
        >
          <span className="relative flex h-2 w-2">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
            <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
          </span>
          <span>LIVE</span>
        </button>

        {/* Current rotating notification */}
        {currentItem ? (
          <button
            type="button"
            onClick={() => handleOpenItem(currentItem)}
            className="flex-1 min-w-0 flex items-center gap-2 text-left cursor-pointer"
            title={`${currentItem.stageLabel}: ${currentItem.title} — ${currentItem.subtitle}`}
          >
            <span className={`shrink-0 rounded-md border px-1.5 py-0.5 text-[10px] font-extrabold whitespace-nowrap ${currentItem.stageColor}`}>
              {currentItem.stageLabel}
            </span>
            <span className="truncate text-xs font-extrabold text-slate-900">
              {currentItem.title}
            </span>
            {currentItem.subtitle && (
              <span className="hidden xl:inline truncate text-[11px] font-semibold text-slate-600">
                · {currentItem.subtitle}
              </span>
            )}
          </button>
        ) : (
          <button
            type="button"
            onClick={openMainBellLiveTab}
            className="flex-1 min-w-0 text-left text-xs text-slate-500 truncate cursor-pointer"
          >
            Chưa có thông báo phân công mới cho {user.name}
          </button>
        )}

        {/* Prev / Next ticker controls (đã bỏ nút chuông trùng lặp) */}
        {allItems.length > 1 && (
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setTickerIdx((prev) => (prev - 1 + allItems.length) % allItems.length);
              }}
              className="p-0.5 rounded hover:bg-slate-100 text-slate-600 cursor-pointer"
              aria-label="Thông báo trước"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setTickerIdx((prev) => (prev + 1) % allItems.length);
              }}
              className="p-0.5 rounded hover:bg-slate-100 text-slate-600 cursor-pointer"
              aria-label="Thông báo tiếp"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
