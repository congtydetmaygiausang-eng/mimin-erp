"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { supabase, isSupabaseEnabled } from "@/lib/supabase/client";
import { camelToSnake, shouldSkipBackgroundSync } from "@/lib/supabase/sync-helper";
import { authFetch } from "@/lib/auth-fetch";
import {
  applyChamCongRealtimeChange,
  chamCongRecordKey,
  isWorkingSunday,
  mergeChamCongRecords,
  normalizeChamCongFromDB,
  upsertChamCongList,
  type ChamCongRecord,
} from "@/lib/cham-cong";

const STORAGE_KEY = "mimin_cham_cong_v1";
const PENDING_STORAGE_KEY = "mimin_cham_cong_pending_v1";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type ChamCongSaveResult = {
  ok: boolean;
  synced: boolean;
  reason?: "OFFLINE" | "NO_SESSION" | "DB_ERROR";
  error?: string;
};

function isUuid(value?: string): value is string {
  return Boolean(value && UUID_RE.test(value));
}

function loadLocal(): ChamCongRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((item) => normalizeChamCongFromDB(item as Record<string, unknown>));
  } catch {
    return [];
  }
}

function saveLocal(rows: ChamCongRecord[]) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(rows));
  } catch {}
}

function loadPendingMap(): Record<string, ChamCongRecord> {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(PENDING_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const sanitized: Record<string, ChamCongRecord> = {};
    for (const [key, val] of Object.entries(parsed)) {
      if (val && typeof val === "object") {
        sanitized[key] = normalizeChamCongFromDB(val as Record<string, unknown>);
      }
    }
    return sanitized;
  } catch {
    return {};
  }
}

function savePendingMap(map: Record<string, ChamCongRecord>) {
  if (typeof window === "undefined") return;
  try {
    if (Object.keys(map).length === 0) {
      localStorage.removeItem(PENDING_STORAGE_KEY);
    } else {
      localStorage.setItem(PENDING_STORAGE_KEY, JSON.stringify(map));
    }
  } catch {}
}

async function fetchRemoteChamCongRows(): Promise<{
  ok: boolean;
  rows: ChamCongRecord[];
  via: "supabase" | "api";
}> {
  if (isSupabaseEnabled && supabase) {
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      if (sessionData.session?.user?.id) {
        const { data, error } = await supabase
          .from("cham_cong")
          .select("*")
          .order("ngay", { ascending: false });
        if (!error && Array.isArray(data)) {
          return {
            ok: true,
            rows: data.map((row) => normalizeChamCongFromDB(row as Record<string, unknown>)),
            via: "supabase",
          };
        }
      }
    } catch {
      // Fall through to /api/cham-cong
    }
  }

  try {
    const res = await authFetch("/api/cham-cong", { cache: "no-store" });
    if (res.ok) {
      const json = (await res.json()) as { ok?: boolean; records?: Record<string, unknown>[] };
      if (json.ok && Array.isArray(json.records)) {
        return {
          ok: true,
          rows: json.records.map((row) => normalizeChamCongFromDB(row)),
          via: "api",
        };
      }
    }
  } catch {
    // Ignore offline fallback error
  }

  return { ok: false, rows: [], via: "api" };
}

async function upsertRecordToServer(record: ChamCongRecord): Promise<{
  synced: boolean;
  reason?: "OFFLINE" | "NO_SESSION" | "DB_ERROR";
  error?: string;
}> {
  if (isSupabaseEnabled && supabase) {
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const sessionUserId = sessionData.session?.user?.id;
      if (sessionUserId) {
        const sanitized: ChamCongRecord = {
          ...record,
          authUserId: isUuid(record.authUserId) ? record.authUserId : sessionUserId,
        };
        const payload = camelToSnake(sanitized);
        const { error } = await supabase
          .from("cham_cong")
          .upsert(payload, { onConflict: "ma_nv,ngay" });

        if (!error) {
          return { synced: true };
        }
        console.warn("[cham-cong] direct upsert fail, fallback API:", error.message);
      }
    } catch {
      // Fall through to API sync
    }
  }

  try {
    const res = await authFetch("/api/cham-cong", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "upsert", record }),
    });
    const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
    if (res.ok && json.ok) {
      return { synced: true };
    }
    if (res.status === 401) {
      return { synced: false, reason: "NO_SESSION", error: json.error || "Phiên đăng nhập chưa được xác thực." };
    }
    return { synced: false, reason: "DB_ERROR", error: json.error || `HTTP ${res.status}` };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { synced: false, reason: "OFFLINE", error: message };
  }
}

export function useChamCong() {
  const [records, setRecords] = useState<ChamCongRecord[]>(() =>
    mergeChamCongRecords(loadLocal(), Object.values(loadPendingMap()))
  );
  const [loading, setLoading] = useState(true);
  const [source, setSource] = useState<"local" | "supabase">("local");
  const [pendingCount, setPendingCount] = useState<number>(
    () => Object.keys(loadPendingMap()).length
  );
  const [authRev, setAuthRev] = useState(0);
  const fetchModeRef = useRef<"supabase" | "api">("supabase");
  const lastFetchAtRef = useRef(0);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const onAuthChanged = () => setAuthRev((r) => r + 1);
    window.addEventListener("mimin_auth_changed", onAuthChanged);
    return () => window.removeEventListener("mimin_auth_changed", onAuthChanged);
  }, []);

  const flushPending = useCallback(async (remoteHint?: ChamCongRecord[]) => {
    const pendingMap = loadPendingMap();
    const entries = Object.entries(pendingMap);
    if (entries.length === 0) {
      setPendingCount(0);
      return 0;
    }

    const remoteByKey = new Map(
      (remoteHint || []).map((r) => [chamCongRecordKey(r.maNV, r.ngay), r])
    );
    const nextPending: Record<string, ChamCongRecord> = { ...pendingMap };
    let syncedAny = false;

    for (const [key, pendingRecord] of entries) {
      const remoteRow = remoteByKey.get(key);
      const candidate: ChamCongRecord = remoteRow
        ? {
            ...pendingRecord,
            id: remoteRow.id || pendingRecord.id,
            authUserId: remoteRow.authUserId || pendingRecord.authUserId,
          }
        : pendingRecord;

      const res = await upsertRecordToServer(candidate);
      if (res.synced) {
        delete nextPending[key];
        syncedAny = true;
      }
    }

    savePendingMap(nextPending);
    const remaining = Object.keys(nextPending).length;
    setPendingCount(remaining);
    if (syncedAny && remoteHint) {
      const merged = mergeChamCongRecords(remoteHint, Object.values(nextPending));
      setRecords(merged);
      saveLocal(merged);
    }
    return entries.length - remaining;
  }, []);

  const fetchRecords = useCallback(async (force = false) => {
    const now = Date.now();
    if (!force && now - lastFetchAtRef.current < 1500) return;
    lastFetchAtRef.current = now;

    const localPending = Object.values(loadPendingMap());
    setPendingCount(localPending.length);

    const res = await fetchRemoteChamCongRows();
    if (res.ok) {
      fetchModeRef.current = res.via;
      const merged = mergeChamCongRecords(res.rows, Object.values(loadPendingMap()));
      setRecords(merged);
      saveLocal(merged);
      setSource("supabase");
      if (Object.keys(loadPendingMap()).length > 0) {
        void flushPending(res.rows);
      }
    }
    setLoading(false);
  }, [flushPending]);

  useEffect(() => {
    let active = true;
    void fetchRecords(true);

    const handleOnline = () => {
      if (!active) return;
      void flushPending().then(() => fetchRecords(true));
    };
    const handleFocusOrVisible = () => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      if (active) void fetchRecords(true);
    };
    const handleStorage = (e: StorageEvent) => {
      if (e.key !== STORAGE_KEY || !e.newValue || !active) return;
      try {
        const parsed = JSON.parse(e.newValue);
        if (Array.isArray(parsed)) {
          const normalized = parsed.map((item) => normalizeChamCongFromDB(item as Record<string, unknown>));
          setRecords(mergeChamCongRecords(normalized, Object.values(loadPendingMap())));
        }
      } catch {}
    };

    if (typeof window !== "undefined") {
      window.addEventListener("online", handleOnline);
      window.addEventListener("focus", handleFocusOrVisible);
      window.addEventListener("storage", handleStorage);
      document.addEventListener("visibilitychange", handleFocusOrVisible);
    }

    // Fallback poll nhẹ khi tab đang mở: nhanh hơn (8s) nếu user đang chạy fallback API không có JWT Realtime
    const pollTimer = setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState === "visible" && active) {
        void fetchRecords(false);
      }
    }, fetchModeRef.current === "api" ? 8_000 : 18_000);

    return () => {
      active = false;
      clearInterval(pollTimer);
      if (typeof window !== "undefined") {
        window.removeEventListener("online", handleOnline);
        window.removeEventListener("focus", handleFocusOrVisible);
        window.removeEventListener("storage", handleStorage);
        document.removeEventListener("visibilitychange", handleFocusOrVisible);
      }
    };
  }, [authRev, fetchRecords, flushPending]);

  // Đăng ký realtime updates từ Supabase theo đúng cặp chuẩn hóa (maNV, ngay) + onReconnect
  useEffect(() => {
    if (!isSupabaseEnabled || !supabase) return;
    let hasSubscribedOnce = false;
    let lastReconnectAt = 0;

    const channelName = `cham-cong-realtime-${authRev}-${Math.random().toString(36).slice(2, 7)}`;
    const channel = supabase
      .channel(channelName)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "cham_cong" },
        (payload) => {
          setRecords((current) => {
            const next = applyChamCongRealtimeChange(
              current,
              payload.eventType as "INSERT" | "UPDATE" | "DELETE",
              (payload.new || null) as Record<string, unknown> | null,
              (payload.old || null) as Record<string, unknown> | null,
            );
            const merged = mergeChamCongRecords(next, Object.values(loadPendingMap()));
            saveLocal(merged);
            return merged;
          });
        },
      )
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          if (hasSubscribedOnce) {
            void fetchRecords(true);
          }
          hasSubscribedOnce = true;
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
          const now = Date.now();
          if (now - lastReconnectAt >= 15_000 && !shouldSkipBackgroundSync()) {
            lastReconnectAt = now;
            void fetchRecords(true);
          }
        }
      });

    return () => {
      void supabase?.removeChannel(channel);
    };
  }, [authRev, fetchRecords]);

  const saveRecord = useCallback(async (rawRecord: ChamCongRecord): Promise<ChamCongSaveResult> => {
    // Đảm bảo không bao giờ lưu "nua-cong" trên ngày Chủ Nhật làm việc (vì CN làm nửa buổi tính đủ 1 ngày công)
    const isSunWork = Boolean(rawRecord.ngay && isWorkingSunday(rawRecord.ngay));
    const record: ChamCongRecord =
      isSunWork && rawRecord.trangThai === "nua-cong"
        ? { ...rawRecord, trangThai: "di-lam" }
        : rawRecord;

    const key = chamCongRecordKey(record.maNV, record.ngay);

    // 1. Lưu ngay vào state + localStorage (chống mất dữ liệu nếu rớt mạng / F5)
    setRecords((current) => {
      const next = upsertChamCongList(current, record);
      saveLocal(next);
      return next;
    });

    const pendingMap = loadPendingMap();
    pendingMap[key] = record;
    savePendingMap(pendingMap);
    setPendingCount(Object.keys(pendingMap).length);

    // 2. Đồng bộ lên Supabase / Server API
    const syncRes = await upsertRecordToServer(record);
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("mimin_cham_cong_updated"));
    }
    if (syncRes.synced) {
      const latestPending = loadPendingMap();
      delete latestPending[key];
      savePendingMap(latestPending);
      setPendingCount(Object.keys(latestPending).length);
      return { ok: true, synced: true };
    }

    return {
      ok: true,
      synced: false,
      reason: syncRes.reason,
      error: syncRes.error,
    };
  }, []);

  const clearRecords = useCallback(async (): Promise<{ ok: boolean; error?: string }> => {
    let deletedOnServer = false;
    if (isSupabaseEnabled && supabase) {
      const { data: sessionData } = await supabase.auth.getSession();
      if (sessionData.session?.user?.id) {
        const { error } = await supabase.from("cham_cong").delete().neq("id", "none");
        if (!error) deletedOnServer = true;
      }
    }
    if (!deletedOnServer) {
      const res = await authFetch("/api/cham-cong", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "clear" }),
      });
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        return { ok: false, error: json.error || "Không thể xóa dữ liệu chấm công trên máy chủ." };
      }
    }
    setRecords([]);
    saveLocal([]);
    savePendingMap({});
    setPendingCount(0);
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("mimin_cham_cong_updated"));
    }
    return { ok: true };
  }, []);

  const deleteRecord = useCallback(async (
    record: ChamCongRecord,
    user: unknown
  ): Promise<{ ok: boolean; error?: string }> => {
    const key = chamCongRecordKey(record.maNV, record.ngay);
    const pendingMap = loadPendingMap();
    const isLocalOnly = Boolean(pendingMap[key]) && !isSupabaseEnabled;

    if (!isLocalOnly) {
      let deleted = false;
      if (isSupabaseEnabled && supabase) {
        const { data: sessionData } = await supabase.auth.getSession();
        if (sessionData.session?.user?.id) {
          const { error } = await supabase.from("cham_cong").delete().eq("id", record.id);
          if (!error) deleted = true;
        }
      }
      if (!deleted) {
        const res = await authFetch("/api/cham-cong", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "delete", id: record.id }),
        });
        if (!res.ok) {
          const json = (await res.json().catch(() => ({}))) as { error?: string };
          return { ok: false, error: json.error || "Không thể xóa bản ghi trên máy chủ." };
        }
      }
    }

    delete pendingMap[key];
    savePendingMap(pendingMap);
    setPendingCount(Object.keys(pendingMap).length);

    setRecords((current) => {
      const next = current.filter(
        (item) => item.id !== record.id && chamCongRecordKey(item.maNV, item.ngay) !== key
      );
      saveLocal(next);
      return next;
    });

    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("mimin_cham_cong_updated"));
    }

    if (user) {
      const { logCRUD } = await import("@/lib/audit-log");
      logCRUD(
        user as Parameters<typeof logCRUD>[0],
        "cham-cong",
        "delete",
        `Chấm công NV ${record.maNV} ngày ${record.ngay}`,
        record.id,
        { oldValue: record }
      );
    }

    return { ok: true };
  }, []);

  return {
    records,
    saveRecord,
    deleteRecord,
    clearRecords,
    flushPending,
    refreshRecords: () => fetchRecords(true),
    pendingCount,
    loading,
    source,
  };
}
