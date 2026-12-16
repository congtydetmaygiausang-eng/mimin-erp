"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useSession } from "@/components/session-provider";
import { authFetch } from "./auth-fetch";
import { isSupabaseEnabled, supabase } from "./supabase/client";
import { doesNotificationBelongToUser, type DbNotificationRecord } from "./lenh-cat-comments";

function sortNotifications(rows: DbNotificationRecord[]): DbNotificationRecord[] {
  const byId = new Map<string, DbNotificationRecord>();
  for (const r of rows) {
    if (r?.id) byId.set(String(r.id), r);
  }
  return Array.from(byId.values()).sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  );
}

export function useUserNotifications() {
  const { user } = useSession();
  const router = useRouter();
  const [dbNotifications, setDbNotifications] = useState<DbNotificationRecord[]>([]);
  const seenToastIdsRef = useRef<Set<string>>(new Set());

  const userIdentity = user
    ? { id: user.id, email: user.email, maNV: user.maNV }
    : null;

  const fetchMine = useCallback(async () => {
    if (!user?.id || !isSupabaseEnabled || !supabase) return;
    try {
      const res = await authFetch("/api/notifications/", { cache: "no-store" });
      if (res.ok) {
        const json = (await res.json()) as { notifications?: DbNotificationRecord[] };
        if (Array.isArray(json.notifications)) {
          const list = sortNotifications(json.notifications);
          list.forEach((item) => seenToastIdsRef.current.add(item.id));
          setDbNotifications(list);
          return;
        }
      }
    } catch {
      // fallback direct select bên dưới
    }

    try {
      const { data, error } = await supabase
        .from("notifications")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(100);
      if (!error && Array.isArray(data)) {
        const mine = (data as DbNotificationRecord[]).filter((r) =>
          doesNotificationBelongToUser(r, { id: user.id, email: user.email, maNV: user.maNV })
        );
        mine.forEach((item) => seenToastIdsRef.current.add(item.id));
        setDbNotifications(sortNotifications(mine));
      }
    } catch {
      // ignore if table absent
    }
  }, [user?.id, user?.email, user?.maNV]);

  useEffect(() => {
    void fetchMine();
  }, [fetchMine]);

  useEffect(() => {
    if (!userIdentity || !isSupabaseEnabled || !supabase) return;
    const channelName = `user-notis-${userIdentity.id}-${Math.random().toString(36).slice(2, 8)}`;
    const channel = supabase
      .channel(channelName)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "notifications" },
        (payload) => {
          const row = payload.new as DbNotificationRecord;
          if (!doesNotificationBelongToUser(row, userIdentity)) return;
          setDbNotifications((prev) => sortNotifications([row, ...prev]));
          if (!seenToastIdsRef.current.has(row.id) && !row.read_at) {
            seenToastIdsRef.current.add(row.id);
            toast.info(row.title, {
              description: row.body || undefined,
              duration: 5500,
              className: "!max-w-[calc(100vw-24px)] sm:!max-w-md !py-2.5 !px-3 !text-xs",
              action: row.link
                ? {
                    label: "Xem",
                    onClick: () => router.push(row.link!),
                  }
                : undefined,
            });
          }
        }
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "notifications" },
        (payload) => {
          const row = payload.new as DbNotificationRecord;
          if (!doesNotificationBelongToUser(row, userIdentity)) return;
          setDbNotifications((prev) => sortNotifications(prev.map((n) => (n.id === row.id ? row : n))));
        }
      )
      .subscribe();

    return () => {
      void supabase?.removeChannel(channel);
    };
  }, [userIdentity?.id, userIdentity?.email, userIdentity?.maNV, router]);

  const markDbNotificationRead = useCallback(async (id: string) => {
    const nowIso = new Date().toISOString();
    setDbNotifications((prev) =>
      prev.map((n) => (n.id === id && !n.read_at ? { ...n, read_at: nowIso } : n))
    );
    try {
      await authFetch("/api/notifications/", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
    } catch {}
  }, []);

  const markAllDbNotificationsRead = useCallback(async () => {
    const nowIso = new Date().toISOString();
    setDbNotifications((prev) => prev.map((n) => (n.read_at ? n : { ...n, read_at: nowIso })));
    try {
      await authFetch("/api/notifications/", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ markAll: true }),
      });
    } catch {}
  }, []);

  return {
    dbNotifications,
    refreshDbNotifications: fetchMine,
    markDbNotificationRead,
    markAllDbNotificationsRead,
  };
}
