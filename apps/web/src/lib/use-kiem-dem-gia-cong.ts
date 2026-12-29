"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  isSupabaseEnabled,
  supabase,
  recordSupabaseSuccess,
  markSupabaseFailure,
} from "@/lib/supabase/client";
import { useSupabaseRealtime } from "@/lib/supabase/sync-helper";
import {
  normalizeKiemDemFromDB,
  serializeKiemDemToDB,
  type KiemDemRecord,
} from "./kiem-dem-gia-cong";

const STORAGE_KEY = "mimin_kiem_dem_gia_cong_v1";
const PENDING_STORAGE_KEY = "mimin_kiem_dem_gia_cong_pending_v1";
const FALLBACK_DOC_ID = "__kiem_dem_gia_cong_sync_v1__";
const PRIMARY_BUCKET_NAME = "chung-tu-san-xuat";
const FALLBACK_BUCKET_NAME = "san-pham-media";

function readLocalList(key: string): KiemDemRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((row) => normalizeKiemDemFromDB(row as Record<string, unknown>));
  } catch {
    return [];
  }
}

function saveLocalList(key: string, rows: KiemDemRecord[]): void {
  if (typeof window === "undefined") return;
  try {
    if (rows.length === 0 && key === PENDING_STORAGE_KEY) {
      localStorage.removeItem(key);
    } else {
      localStorage.setItem(key, JSON.stringify(rows));
    }
  } catch {}
}

function mergeLists(primary: KiemDemRecord[], overlay: KiemDemRecord[]): KiemDemRecord[] {
  const byId = new Map<string, KiemDemRecord>();
  for (const r of primary) {
    if (r.id) byId.set(r.id, r);
  }
  for (const r of overlay) {
    if (r.id) byId.set(r.id, r);
  }
  return Array.from(byId.values()).sort((a, b) =>
    b.ngayGiaoThucTe.localeCompare(a.ngayGiaoThucTe)
  );
}

function isMissingTableError(err: unknown): boolean {
  const msg = String((err as { message?: string })?.message || err || "").toLowerCase();
  const code = String((err as { code?: string })?.code || "");
  return (
    code === "42P01" ||
    code === "PGRST205" ||
    msg.includes("does not exist") ||
    msg.includes("could not find the table")
  );
}

/** Chuyển DataURL thành Blob để upload lên Supabase Storage. */
function dataUrlToBlob(dataUrl: string): Blob | null {
  try {
    const parts = dataUrl.split(",");
    if (parts.length < 2) return null;
    const mimeMatch = parts[0].match(/data:([^;]+);/);
    const mime = mimeMatch ? mimeMatch[1] : "image/jpeg";
    const bin = atob(parts[1]);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return new Blob([arr], { type: mime });
  } catch {
    return null;
  }
}

/**
 * Upload ảnh thực tế / chữ ký PNG lên Supabase Storage (`chung-tu-san-xuat`, tự fallback sang `san-pham-media`).
 * Nếu offline hoặc cả 2 bucket từ chối thì fallback giữ dataUrl nén để không mất bằng chứng.
 */
export async function uploadKiemDemEvidenceImage(
  dataUrlOrUrl: string,
  subPath: string
): Promise<string> {
  if (!dataUrlOrUrl) return "";
  if (!dataUrlOrUrl.startsWith("data:")) return dataUrlOrUrl;
  if (!isSupabaseEnabled || !supabase) return dataUrlOrUrl;

  try {
    const blob = dataUrlToBlob(dataUrlOrUrl);
    if (!blob) return dataUrlOrUrl;
    const ext = blob.type.includes("png") ? "png" : "jpg";
    const filePath = `kiem-dem/${subPath}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${ext}`;

    for (const bucket of [PRIMARY_BUCKET_NAME, FALLBACK_BUCKET_NAME]) {
      const { error } = await supabase.storage
        .from(bucket)
        .upload(filePath, blob, { contentType: blob.type, upsert: true });

      if (!error) {
        const { data } = supabase.storage.from(bucket).getPublicUrl(filePath);
        if (data?.publicUrl) return data.publicUrl;
      } else {
        console.warn(`[kiem-dem] Bucket ${bucket} upload warning:`, error.message);
      }
    }
    return dataUrlOrUrl;
  } catch {
    return dataUrlOrUrl;
  }
}

export function useKiemDemGiaCong() {
  const [records, setRecords] = useState<KiemDemRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [storageMode, setStorageMode] = useState<"table" | "fallback_cloud" | "local">("local");
  const [pendingCount, setPendingCount] = useState(0);
  const useFallbackTableRef = useRef(false);

  const loadFromFallbackCloud = useCallback(async (): Promise<KiemDemRecord[] | null> => {
    if (!isSupabaseEnabled || !supabase) return null;
    const { data, error } = await supabase
      .from("dieu_phoi_khsx")
      .select("xac_nhan_vat_tu")
      .eq("lenh_cat_id", FALLBACK_DOC_ID)
      .maybeSingle();
    if (error) return null;
    const arr = (data?.xac_nhan_vat_tu as { records?: unknown[] } | null)?.records;
    if (!Array.isArray(arr)) return [];
    return arr.map((item) => normalizeKiemDemFromDB(item as Record<string, unknown>));
  }, []);

  const saveToFallbackCloud = useCallback(
    async (nextRecords: KiemDemRecord[], actorName: string): Promise<boolean> => {
      if (!isSupabaseEnabled || !supabase) return false;
      const { error } = await supabase.from("dieu_phoi_khsx").upsert({
        lenh_cat_id: FALLBACK_DOC_ID,
        buoc_hien_tai: "kiem_dem_sync",
        xac_nhan_vat_tu: { records: nextRecords },
        nguoi_cap_nhat: actorName || "Hệ thống",
        cap_nhat_luc: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });
      return !error;
    },
    []
  );

  const fetchRecords = useCallback(async () => {
    const localCached = readLocalList(STORAGE_KEY);
    const localPending = readLocalList(PENDING_STORAGE_KEY);

    if (!isSupabaseEnabled || !supabase) {
      setRecords(mergeLists(localCached, localPending));
      setStorageMode("local");
      setLoading(false);
      return;
    }

    try {
      const { data, error } = await supabase
        .from("kiem_dem_gia_cong")
        .select("*")
        .order("ngay_giao_thuc_te", { ascending: false })
        .limit(3000);

      if (!error && Array.isArray(data)) {
        useFallbackTableRef.current = false;
        recordSupabaseSuccess();
        const remote = data.map((row) => normalizeKiemDemFromDB(row as Record<string, unknown>));
        const merged = mergeLists(remote, localPending);
        saveLocalList(STORAGE_KEY, merged);
        setRecords(merged);
        setStorageMode("table");
        setPendingCount(localPending.length);
        setLoading(false);

        // Flush pending records nếu trước đó tạo khi offline
        if (localPending.length > 0) {
          const payload = localPending.map(serializeKiemDemToDB);
          const { error: flushErr } = await supabase.from("kiem_dem_gia_cong").upsert(payload);
          if (!flushErr) {
            saveLocalList(PENDING_STORAGE_KEY, []);
            setPendingCount(0);
          }
        }
        return;
      }

      if (error && isMissingTableError(error)) {
        useFallbackTableRef.current = true;
        const fallbackRows = await loadFromFallbackCloud();
        if (fallbackRows !== null) {
          const merged = mergeLists(fallbackRows, localPending);
          saveLocalList(STORAGE_KEY, merged);
          setRecords(merged);
          setStorageMode("fallback_cloud");
          setPendingCount(localPending.length);
          setLoading(false);
          return;
        }
      }

      if (error) markSupabaseFailure();
    } catch {
      markSupabaseFailure();
    }

    setRecords(mergeLists(localCached, localPending));
    setPendingCount(localPending.length);
    setStorageMode("local");
    setLoading(false);
  }, [loadFromFallbackCloud]);

  useEffect(() => {
    void fetchRecords();
  }, [fetchRecords]);

  useSupabaseRealtime<KiemDemRecord>("kiem_dem_gia_cong", setRecords, {
    mapIn: (row) => normalizeKiemDemFromDB(row as Record<string, unknown>),
    localStorageKey: STORAGE_KEY,
    onReconnect: () => {
      void fetchRecords();
    },
  });

  useEffect(() => {
    if (!isSupabaseEnabled || !supabase) return;
    const channelName = `kiem-dem-fallback-sync-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const channel = supabase
      .channel(channelName)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "dieu_phoi_khsx",
          filter: `lenh_cat_id=eq.${FALLBACK_DOC_ID}`,
        },
        () => {
          void fetchRecords();
        }
      )
      .subscribe();

    return () => {
      void supabase?.removeChannel(channel);
    };
  }, [fetchRecords]);

  const queuePending = useCallback((rec: KiemDemRecord) => {
    const nextPending = mergeLists(readLocalList(PENDING_STORAGE_KEY), [rec]);
    saveLocalList(PENDING_STORAGE_KEY, nextPending);
    setPendingCount(nextPending.length);
  }, []);

  const addRecord = useCallback(
    async (
      input: Omit<KiemDemRecord, "createdAt" | "updatedAt" | "trangThai"> &
        Partial<Pick<KiemDemRecord, "createdAt" | "updatedAt" | "trangThai">>
    ): Promise<{ ok: boolean; synced: boolean; error?: string }> => {
      const nowIso = new Date().toISOString();
      const newRec: KiemDemRecord = {
        ...input,
        trangThai: input.trangThai ?? "hop_le",
        createdAt: input.createdAt || nowIso,
        updatedAt: input.updatedAt || nowIso,
      };
      const nextList = mergeLists(records, [newRec]);
      setRecords(nextList);
      saveLocalList(STORAGE_KEY, nextList);

      if (!isSupabaseEnabled || !supabase) {
        queuePending(newRec);
        return { ok: true, synced: false };
      }

      try {
        if (!useFallbackTableRef.current) {
          const { error } = await supabase
            .from("kiem_dem_gia_cong")
            .upsert(serializeKiemDemToDB(newRec));
          if (!error) {
            recordSupabaseSuccess();
            return { ok: true, synced: true };
          }
          if (!isMissingTableError(error)) {
            queuePending(newRec);
            return { ok: true, synced: false, error: error.message };
          }
          useFallbackTableRef.current = true;
        }

        const syncedFallback = await saveToFallbackCloud(nextList, newRec.tenNvNhan);
        if (syncedFallback) {
          setStorageMode("fallback_cloud");
          return { ok: true, synced: true };
        }
      } catch (e) {
        markSupabaseFailure();
        queuePending(newRec);
        return { ok: true, synced: false, error: (e as Error).message };
      }

      queuePending(newRec);
      return { ok: true, synced: false };
    },
    [records, saveToFallbackCloud, queuePending]
  );

  const cancelRecord = useCallback(
    async (
      id: string,
      lyDoHuy: string,
      nguoiHuy: string
    ): Promise<{ ok: boolean; synced: boolean; error?: string }> => {
      const nowIso = new Date().toISOString();
      let updatedTarget: KiemDemRecord | null = null;
      const nextList = records.map((r) => {
        if (r.id !== id) return r;
        updatedTarget = {
          ...r,
          trangThai: "da_huy",
          lyDoHuy: lyDoHuy.trim() || "Admin hủy lượt kiểm đếm sai",
          nguoiHuy,
          updatedAt: nowIso,
        };
        return updatedTarget;
      });
      if (!updatedTarget) return { ok: false, synced: false, error: "Không tìm thấy bản ghi." };

      setRecords(nextList);
      saveLocalList(STORAGE_KEY, nextList);

      if (!isSupabaseEnabled || !supabase) {
        saveLocalList(PENDING_STORAGE_KEY, mergeLists(readLocalList(PENDING_STORAGE_KEY), [updatedTarget]));
        return { ok: true, synced: false };
      }

      try {
        if (!useFallbackTableRef.current) {
          const { error } = await supabase
            .from("kiem_dem_gia_cong")
            .update({
              trang_thai: "da_huy",
              ly_do_huy: (updatedTarget as KiemDemRecord).lyDoHuy,
              nguoi_huy: nguoiHuy,
              updated_at: nowIso,
            })
            .eq("id", id);
          if (!error) {
            recordSupabaseSuccess();
            return { ok: true, synced: true };
          }
          if (!isMissingTableError(error)) {
            return { ok: true, synced: false, error: error.message };
          }
          useFallbackTableRef.current = true;
        }

        const syncedFallback = await saveToFallbackCloud(nextList, nguoiHuy);
        return { ok: true, synced: syncedFallback };
      } catch (e) {
        markSupabaseFailure();
        return { ok: true, synced: false, error: (e as Error).message };
      }
    },
    [records, saveToFallbackCloud]
  );

  /** Cập nhật kết quả kiểm đếm thực tế cho 1 biên bản đã nhận (sau khi nhân sự kiểm đếm lại xong từng màu/size). */
  const updateRecord = useCallback(
    async (
      id: string,
      patch: Partial<
        Pick<
          KiemDemRecord,
          | "ngayGiaoThucTe"
          | "kyDoiSoat"
          | "slDat"
          | "slLoi"
          | "chotHoanTat"
          | "lyDoChot"
          | "nguoiGiao"
          | "maNvNhan"
          | "tenNvNhan"
          | "hinhAnhUrls"
          | "chuKyNguoiGiaoUrl"
          | "chuKyNguoiNhanUrl"
          | "ghiChu"
        >
      >
    ): Promise<{ ok: boolean; synced: boolean; error?: string }> => {
      const nowIso = new Date().toISOString();
      let updatedTarget: KiemDemRecord | null = null;
      const nextList = records.map((r) => {
        if (r.id !== id) return r;
        updatedTarget = {
          ...r,
          ...patch,
          updatedAt: nowIso,
        };
        return updatedTarget;
      });
      if (!updatedTarget) return { ok: false, synced: false, error: "Không tìm thấy biên bản để cập nhật." };

      setRecords(nextList);
      saveLocalList(STORAGE_KEY, nextList);

      if (!isSupabaseEnabled || !supabase) {
        queuePending(updatedTarget);
        return { ok: true, synced: false };
      }

      try {
        if (!useFallbackTableRef.current) {
          const { error } = await supabase
            .from("kiem_dem_gia_cong")
            .upsert(serializeKiemDemToDB(updatedTarget));
          if (!error) {
            recordSupabaseSuccess();
            return { ok: true, synced: true };
          }
          if (!isMissingTableError(error)) {
            queuePending(updatedTarget);
            return { ok: true, synced: false, error: error.message };
          }
          useFallbackTableRef.current = true;
        }

        const syncedFallback = await saveToFallbackCloud(nextList, (updatedTarget as KiemDemRecord).tenNvNhan);
        if (syncedFallback) {
          setStorageMode("fallback_cloud");
          return { ok: true, synced: true };
        }
      } catch (e) {
        markSupabaseFailure();
        queuePending(updatedTarget);
        return { ok: true, synced: false, error: (e as Error).message };
      }

      queuePending(updatedTarget);
      return { ok: true, synced: false };
    },
    [records, saveToFallbackCloud, queuePending]
  );

  return {
    records,
    loading,
    storageMode,
    pendingCount,
    refresh: fetchRecords,
    addRecord,
    updateRecord,
    cancelRecord,
  };
}
