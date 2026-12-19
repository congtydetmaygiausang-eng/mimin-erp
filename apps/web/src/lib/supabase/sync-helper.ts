"use client";

// Supabase Sync Helper - Tự động sync localStorage ↔ Supabase
// 2026-08-03 - Mavis
//
// QUAN TRỌNG: App dùng camelCase (loaiLenh, maSP, tenSP, tongSL...)
//            Supabase dùng snake_case (loai_lenh, ma_sp, ten_sp, tong_sl...)
//            Helpers tự động convert qua lại
//
// Cách dùng:
//   const { data, setData, loading, error } = useSupabaseSync<LenhCat>(
//     "mimin_lenh_cat_v2",
//     "lenh_cat"
//   );
//
// Hoặc dùng trực tiếp:
//   await supabaseFetchAll("lenh_cat")
//   await supabaseUpsert("lenh_cat", data)

import { useEffect, useState, useCallback, useRef } from "react";
import { toast } from "sonner";
import { supabase, isSupabaseEnabled } from "./client";
import { safeSet } from "../safe-storage";
import {
  applyRealtimeRowMutation,
  reconcileAuthoritativeRemote,
} from "../data/cross-device-product-sync";

// Bộ đệm ghi nhớ các bảng bị chặn quyền (42501 RLS) hoặc bảng chưa tạo (42P01 / PGRST205) để tuyệt đối không gửi request spam lên Supabase
const PERMANENTLY_BLOCKED_TABLES = new Set<string>(["vat_tu_dat_san_xuat"]);
const blockedTables = new Set<string>(PERMANENTLY_BLOCKED_TABLES);

export function clearBlockedTables() {
  blockedTables.clear();
  PERMANENTLY_BLOCKED_TABLES.forEach((t) => blockedTables.add(t));
}

if (typeof window !== "undefined") {
  window.addEventListener("mimin_auth_changed", clearBlockedTables);
}

// === Global Supabase Nano Protection: Concurrency Queue + Circuit Breaker ===
const MAX_CONCURRENT_READS = 6;
const CIRCUIT_BREAKER_THRESHOLD = 3;
const CIRCUIT_BREAKER_COOLDOWN_MS = 30_000;

let activeReadCount = 0;
const readWaitQueue: Array<() => void> = [];
let consecutiveFailures = 0;
let circuitOpenUntil = 0;

export function shouldSkipBackgroundSync(): boolean {
  return Date.now() < circuitOpenUntil;
}

export function recordSupabaseSuccess(): void {
  consecutiveFailures = 0;
  circuitOpenUntil = 0;
}

export function markSupabaseFailure(): void {
  consecutiveFailures += 1;
  if (consecutiveFailures >= CIRCUIT_BREAKER_THRESHOLD) {
    const nextUntil = Date.now() + CIRCUIT_BREAKER_COOLDOWN_MS;
    if (nextUntil > circuitOpenUntil) {
      circuitOpenUntil = nextUntil;
      console.warn("[Supabase] Phát hiện server chậm/timeout liên tiếp -> tạm nghỉ sync nền 30s để bảo vệ database.");
    }
  }
}

export async function enqueueSupabaseRead<T>(fn: () => Promise<T>): Promise<T> {
  if (activeReadCount >= MAX_CONCURRENT_READS) {
    await new Promise<void>((resolve) => readWaitQueue.push(resolve));
  }
  activeReadCount += 1;
  try {
    return await fn();
  } finally {
    activeReadCount = Math.max(0, activeReadCount - 1);
    const next = readWaitQueue.shift();
    if (next) next();
  }
}

export function isTableUnavailableError(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  const code = String(error.code || "");
  const msg = String(error.message || "").toLowerCase();
  return (
    code === "42501" ||
    code === "42P01" ||
    code === "PGRST205" ||
    msg.includes("permission denied") ||
    msg.includes("does not exist") ||
    msg.includes("could not find the table")
  );
}

export function isTableBlocked(table: string): boolean {
  return blockedTables.has(table);
}

export function markTableBlocked(table: string, reason?: string): void {
  if (blockedTables.has(table)) return;
  blockedTables.add(table);
  console.warn(
    `[Supabase] Bảng "${table}" không khả dụng (${reason || "RLS/Not Found"}). Đã chặn request tiếp theo để bảo vệ database.`,
  );
}

/**
 * Convert camelCase → snake_case
 * VD: loaiLenh → loai_lenh, maSP → ma_sp, bangCOGS → bang_cogs, ngayTao → ngay_tao
 */
export function camelToSnakeKey(key: string): string {
  return key
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1_$2") // COGS + Foo => COGS_Foo
    .replace(/([a-z\d])([A-Z])/g, "$1_$2")       // aFoo => a_Foo
    .toLowerCase();
}

/**
 * Convert snake_case → camelCase
 * VD: loai_lenh → loaiLenh, ma_sp → maSP, bang_cogs → bangCOGS, ngay_tao → ngayTao
 *
 * Lưu ý: snake_case cần đồng nhất - nếu DB lưu `bang_cogs` thì convert thành `bangCogs` (không phải `bangCOGS`)
 * Nếu muốn giữ acronym (COGS, SP, SL), cần config riêng
 */
export function snakeToCamelKey(key: string): string {
  return key.replace(/_([a-z])/g, (_, c) => c.toUpperCase());
}

/**
 * Deep convert object keys
 */
function convertKeys(obj: any, converter: (k: string) => string): any {
  if (Array.isArray(obj)) return obj.map((item) => convertKeys(item, converter));
  if (obj !== null && typeof obj === "object" && !(obj instanceof Date)) {
    return Object.fromEntries(
      Object.entries(obj).map(([k, v]) => [converter(k), convertKeys(v, converter)])
    );
  }
  return obj;
}

export function camelToSnake<T = any>(obj: T): T {
  return convertKeys(obj, camelToSnakeKey) as T;
}

export function snakeToCamel<T = any>(obj: T): T {
  return convertKeys(obj, snakeToCamelKey) as T;
}

/**
 * Check Supabase có sẵn sàng không
 */
export function checkSupabase(): boolean {
  return isSupabaseEnabled && supabase !== null;
}

const QUERY_TIMEOUT_MS = 3500; // 3.5s Network Timeout Shield chống nghẽn trang khi Supabase lag

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, fallback: T): Promise<T> {
  let timer: any;
  const timeoutPromise = new Promise<T>((resolve) => {
    timer = setTimeout(() => {
      console.warn(`[Supabase] Request timed out sau ${timeoutMs}ms, tự động chuyển dùng local cache fallback`);
      resolve(fallback);
    }, timeoutMs);
  });
  return Promise.race([
    promise.then((res) => {
      clearTimeout(timer);
      return res;
    }),
    timeoutPromise,
  ]);
}

/**
 * Fetch tất cả rows từ 1 bảng
 * Tự động convert snake_case → camelCase cho khớp với app code
 * Tích hợp AbortController chống nghẽn server và cờ chặn bảng không có quyền RLS
 */
const SUPABASE_PAGE_SIZE = 1000;

async function fetchTableRowsPaginated<T = any>(
  table: string,
  orderBy: string,
  ascending: boolean,
  convertToCamel: boolean,
  logLabel: string,
): Promise<{ rows: T[]; ok: boolean }> {
  if (!checkSupabase() || blockedTables.has(table)) {
    return { rows: [], ok: false };
  }

  return enqueueSupabaseRead(async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), QUERY_TIMEOUT_MS);

    try {
      const allRows: T[] = [];
      let offset = 0;

      while (true) {
        const { data, error } = await supabase!
          .from(table)
          .select("*")
          .order(orderBy, { ascending })
          .range(offset, offset + SUPABASE_PAGE_SIZE - 1)
          .abortSignal(controller.signal);

        if (error) {
          clearTimeout(timer);
          if (isTableUnavailableError(error)) {
            blockedTables.add(table);
            console.warn(
              `[Supabase] Bảng "${table}" không khả dụng (${error.code || "RLS/Not Found"}). Đã chặn request tiếp theo để bảo vệ database.`,
            );
          } else {
            console.warn(`[Supabase] ${logLabel}(${table}) error:`, error.message);
          }
          return { rows: [], ok: false };
        }

        const batch = data || [];
        for (const row of batch) {
          allRows.push((convertToCamel ? snakeToCamel(row) : row) as T);
        }

        if (batch.length < SUPABASE_PAGE_SIZE) break;
        offset += SUPABASE_PAGE_SIZE;
      }

      clearTimeout(timer);
      recordSupabaseSuccess();
      return { rows: allRows, ok: true };
    } catch (e: any) {
      clearTimeout(timer);
      markSupabaseFailure();
      if (e?.name === "AbortError") {
        console.warn(
          `[Supabase] ${logLabel}(${table}) timeout sau ${QUERY_TIMEOUT_MS}ms (Đã hủy request để chống quá tải Postgres).`,
        );
      } else {
        console.warn(`[Supabase] ${logLabel}(${table}) exception:`, e?.message);
      }
      return { rows: [], ok: false };
    }
  });
}

/**
 * Fetch tất cả rows từ 1 bảng kèm trạng thái `ok` để phân biệt DB rỗng vs lỗi mạng.
 * Hỗ trợ phân trang tự động vượt mốc 1.000 dòng của PostgREST.
 */
export async function supabaseFetchAllWithStatus<T = any>(
  table: string,
  orderBy: string = "created_at",
  ascending: boolean = false,
): Promise<{ rows: T[]; ok: boolean }> {
  return fetchTableRowsPaginated<T>(table, orderBy, ascending, true, "fetchAll");
}

/**
 * Fetch tất cả rows từ 1 bảng
 * Tự động convert snake_case → camelCase cho khớp với app code
 * Tích hợp AbortController chống nghẽn server và cờ chặn bảng không có quyền RLS
 */
export async function supabaseFetchAll<T = any>(
  table: string,
  orderBy: string = "created_at",
  ascending: boolean = false
): Promise<T[]> {
  const { rows } = await fetchTableRowsPaginated<T>(table, orderBy, ascending, true, "fetchAll");
  return rows;
}

/**
 * Fetch tất cả rows từ 1 bảng camelCase (KHÔNG convert key) kèm trạng thái `ok`.
 */
export async function supabaseFetchAllRawWithStatus<T = any>(
  table: string,
  orderBy: string = "created_at",
  ascending: boolean = false,
): Promise<{ rows: T[]; ok: boolean }> {
  return fetchTableRowsPaginated<T>(table, orderBy, ascending, false, "fetchAllRaw");
}

/**
 * Fetch tất cả rows từ 1 bảng camelCase (KHÔNG convert key).
 * Dùng cho các bảng sync tạo bằng cột camelCase có dấu ngoặc kép
 * (khsx, qc_records, giao_hang, hoan_thien, gia_cong, doi_soat, kho_mobile...).
 * Tránh lỗi round-trip acronym (maKHSX -> ma_khsx -> maKhsx) của helper convert.
 */
export async function supabaseFetchAllRaw<T = any>(
  table: string,
  orderBy: string = "created_at",
  ascending: boolean = false
): Promise<T[]> {
  const { rows } = await fetchTableRowsPaginated<T>(table, orderBy, ascending, false, "fetchAllRaw");
  return rows;
}

/**
 * Insert hoặc update 1 row vào bảng camelCase (KHÔNG convert key).
 * Cặp với supabaseFetchAllRaw cho các bảng sync camelCase.
 */
export async function supabaseUpsertRaw<T extends { id: string }>(
  table: string,
  row: T,
  onConflict: string = "id"
): Promise<T | null> {
  if (!checkSupabase()) return null;
  const payload = { ...row } as any;
  if (onConflict !== 'id') delete payload.id;

  const { data, error } = await supabase!
    .from(table)
    .upsert(payload, { onConflict })
    .select()
    .single();
  if (error) {
    if (error.code === 'PGRST204' || error.message.includes('column')) {
      const fallback = { ...payload } as any;
      delete fallback.chat_lieu;
      delete fallback.ncc; delete fallback.da_ban; delete fallback.rating; delete fallback.luot_xem;
      delete fallback.gia_ban_du_kien; delete fallback.gia_von_du_kien;
      delete fallback.ghi_chu; delete fallback.ngay_tao;
      delete fallback.gia_ban_le; delete fallback.gia_ban_si; delete fallback.gia_von; delete fallback.gia_ban_lo;
      delete fallback.gia_tiktok; delete fallback.gia_shopee; delete fallback.kenh_ban; delete fallback.img_quan;
      delete fallback.video; delete fallback.chi_tiet_size; delete fallback.khach_hang;
      delete fallback.tong_s_l_thuc_te_ao; delete fallback.tong_s_l_thuc_te_quan; delete fallback.tong_sl_thuc_te_ao; delete fallback.tong_sl_thuc_te_quan;
      delete fallback.ti_le_size; delete fallback.ma_lenh_cat;
      const { data: d2, error: e2 } = await supabase!
        .from(table)
        .upsert(fallback, { onConflict })
        .select()
        .single();

      if (e2) {
        console.warn(`[Supabase] upsertRaw(${table}) fallback error:`, e2.message);
        throw e2;
      }
      return d2 as T;
    }
    console.warn(`[Supabase] upsertRaw(${table}) error:`, error.message);
    throw error;
  }
  return (data as T) ?? null;
}

/**
 * Insert hoặc update 1 row
 * Tự động convert camelCase → snake_case để khớp với schema Supabase
 */
export async function supabaseUpsert<T extends { id: string }>(
  table: string,
  row: T,
  onConflict: string = "id"
): Promise<T | null> {
  if (!checkSupabase()) return null;
  const snakeRow = camelToSnake(row);
  const { data, error } = await supabase!
    .from(table)
    .upsert(snakeRow, { onConflict })
    .select()
    .single();
  if (error) {
    console.error(`[Supabase] upsert(${table}) error:`, error.message, error.details);
    return null;
  }
  return data ? (snakeToCamel(data) as T) : null;
}

/**
 * Xoá 1 row theo id
 */
export async function supabaseDelete(table: string, id: string): Promise<boolean> {
  if (!checkSupabase()) return false;
  if (!id) return false;

  let query = supabase!.from(table).delete();
  const isUUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);

  if (table === "san_pham") {
    if (isUUID) {
      query = query.or(`id.eq.${id},ma_sp.eq.${id}`);
    } else {
      query = query.or(`ma_sp.eq.${id},ma_sp.ilike.${id}`);
    }
  } else if (table === "kho_thanh_pham") {
    if (isUUID) {
      query = query.or(`id.eq.${id},ma_sp.eq.${id}`);
    } else {
      query = query.or(`id.eq.${id},ma_sp.eq.${id},ma_sp.ilike.${id}`);
    }
  } else {
    query = query.eq("id", id);
  }

  const { error } = await query;
  if (error) {
    console.error(`[Supabase] delete(${table}, ${id}) error:`, error);
    return false;
  }
  return true;
}

/**
 * Hook tự động sync localStorage ↔ Supabase
 * - Lần đầu: đọc từ localStorage → nếu có thì ghi lên Supabase
 * - Lần đầu: đọc từ Supabase → nếu có thì ghi xuống localStorage
 * - Khi user thêm/sửa: ghi cả 2 nơi
 */
function getDeletedIdsForStorageKey(key: string): Set<string> {
  const set = new Set<string>();
  if (typeof window === "undefined") return set;
  try {
    const rawDel = localStorage.getItem(`${key}_deleted_ids`);
    if (rawDel) {
      const parsed = JSON.parse(rawDel);
      if (Array.isArray(parsed)) {
        parsed.forEach((x: any) => {
          const s = String(x || "").trim().toUpperCase();
          if (s) set.add(s);
        });
      }
    }
  } catch { }
  if (key === "mimin_danh_muc_v2") {
    try {
      const rawDm = localStorage.getItem("mimin_danh_muc_deleted_ids");
      if (rawDm) {
        const parsed = JSON.parse(rawDm);
        if (Array.isArray(parsed)) {
          parsed.forEach((x: any) => {
            const s = String(x || "").trim().toUpperCase();
            if (s) set.add(s);
          });
        }
      }
    } catch { }
  }
  return set;
}

function isItemDeleted(item: any, deletedSet: Set<string>): boolean {
  if (deletedSet.size === 0) return false;
  const id = String(item?.id || "").trim().toUpperCase();
  const ma = String(item?.maSP || item?.ma_sp || "").trim().toUpperCase();
  const dbId = String(item?.dbId || "").trim().toUpperCase();
  return (Boolean(id) && deletedSet.has(id)) || (Boolean(ma) && deletedSet.has(ma)) || (Boolean(dbId) && deletedSet.has(dbId));
}

export function useSupabaseSync<T extends { id: string }>(
  localStorageKey: string,
  table: string,
  initialData: T[] = [],
  options?: {
    /**
     * Map thủ công 1 row app → row snake_case gửi lên Supabase.
     * Dùng khi camelToSnake không đủ: bảng có cột bắt buộc không nằm thẳng
     * trong model app (VD phan_cong.nguoi_ma NOT NULL phải rút từ
     * nguoiPhuTrach.ma). Trả về object snake_case hoàn chỉnh, kể cả `id`.
     */
    mapOut?: (row: T) => Record<string, any> & { id: string };
    /**
     * Map thủ công 1 row snake_case từ Supabase → row app.
     */
    mapIn?: (row: any) => T;
    /**
     * Cột để check conflict khi upsert (mặc định 'id')
     */
    onConflict?: string;
    /**
     * Khi bật: Supabase là nguồn sự thật tuyệt đối giữa các máy.
     * Không tự ghép lại DEFAULT / initialData hoặc lọc theo tombstone localStorage.
     */
    authoritativeRemote?: boolean;
    /**
     * Chu kỳ fallback sync khi tab đang hiển thị (ms), mặc định 90.000ms.
     */
    pollIntervalMs?: number;
  }
) {
  const initialDataRef = useRef(initialData);
  const optionsRef = useRef(options);
  optionsRef.current = options;

  const mapOut = options?.mapOut;
  const onConflict = options?.onConflict || "id";
  const authoritativeRemote = Boolean(options?.authoritativeRemote);
  const upsertRow = useCallback(
    (row: T) => (mapOut ? supabaseUpsertRaw(table, mapOut(row), onConflict) : supabaseUpsert(table, row, onConflict)),
    [table, mapOut, onConflict]
  );
  // Helper: lưu localStorage — dùng safeSet để xử lý quota exceeded
  const saveLocal = useCallback((rows: T[]) => {
    import("@/lib/safe-storage").then(({ safeSet }) => {
      safeSet(localStorageKey, JSON.stringify(rows));
    });
  }, [localStorageKey]);

  // Helper: đọc localStorage (không phụ thuộc tham chiếu array initialData mới)
  const loadLocal = useCallback((): T[] => {
    if (typeof window === "undefined") return [];
    try {
      const isAuthRemote = Boolean(optionsRef.current?.authoritativeRemote);
      const deletedSet = isAuthRemote ? new Set<string>() : getDeletedIdsForStorageKey(localStorageKey);
      const raw = localStorage.getItem(localStorageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          const cleanParsed = deletedSet.size > 0 ? parsed.filter(item => !isItemDeleted(item, deletedSet)) : parsed;
          if (!isAuthRemote) {
            const init = initialDataRef.current;
            if (Array.isArray(init) && init.length > 0) {
              const existingIds = new Set(cleanParsed.map((item: any) => item?.id));
              const missing = init.filter((item: any) => item?.id && !existingIds.has(item.id) && !isItemDeleted(item, deletedSet));
              if (missing.length > 0) {
                const combined = [...missing, ...cleanParsed];
                safeSet(localStorageKey, JSON.stringify(combined));
                return combined;
              }
            }
          }
          return cleanParsed;
        }
      }
    } catch { }
    return [];
  }, [localStorageKey]);

  // Instant Load: Khởi tạo ngay lập tức từ localStorage để render 0 giây
  const [data, setDataState] = useState<T[]>(() => {
    if (typeof window !== "undefined") {
      try {
        const deletedSet = authoritativeRemote ? new Set<string>() : getDeletedIdsForStorageKey(localStorageKey);
        const raw = localStorage.getItem(localStorageKey);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            const cleanParsed = deletedSet.size > 0 ? parsed.filter(item => !isItemDeleted(item, deletedSet)) : parsed;
            if (!authoritativeRemote && cleanParsed.length > 0 && Array.isArray(initialData) && initialData.length > 0) {
              const existingIds = new Set(cleanParsed.map((item: any) => item?.id));
              const missing = initialData.filter((item: any) => item?.id && !existingIds.has(item.id) && !isItemDeleted(item, deletedSet));
              if (missing.length > 0) {
                return [...missing, ...cleanParsed];
              }
            }
            if (authoritativeRemote || cleanParsed.length > 0) {
              return cleanParsed;
            }
          }
        }
      } catch { }
    }
    return authoritativeRemote ? [] : initialData;
  });

  // Nếu local đã có dữ liệu thì không chặn giao diện bằng loading spinner
  const [loading, setLoading] = useState<boolean>(() => {
    if (typeof window !== "undefined") {
      try {
        const raw = localStorage.getItem(localStorageKey);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed) && parsed.length > 0) return false;
        }
      } catch { }
    }
    return true;
  });

  const [source, setSource] = useState<"local" | "supabase" | "merged">("local");
  const [error, setError] = useState<string | null>(null);
  const [authRev, setAuthRev] = useState(0);
  const lastFetchAtRef = useRef(0);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const bump = () => setAuthRev((r) => r + 1);
    window.addEventListener("mimin_auth_changed", bump);
    return () => window.removeEventListener("mimin_auth_changed", bump);
  }, []);

  const syncFromSupabase = useCallback(async (force = false) => {
    if (blockedTables.has(table) || !checkSupabase()) return;
    if (!force && shouldSkipBackgroundSync()) return;
    const now = Date.now();
    if (!force && now - lastFetchAtRef.current < 10_000) return;
    lastFetchAtRef.current = now;
    try {
      const { rows: rawRemote, ok } = await supabaseFetchAllWithStatus<any>(table);
      const isAuthRemote = Boolean(optionsRef.current?.authoritativeRemote);
      if (ok) {
        const mapped = optionsRef.current?.mapIn
          ? rawRemote.map(optionsRef.current.mapIn)
          : rawRemote;
        if (isAuthRemote) {
          const { rows: nextRows } = reconcileAuthoritativeRemote(mapped, []);
          setDataState(nextRows);
          saveLocal(nextRows);
          setSource("supabase");
          setError(null);
        } else {
          const deletedSet = getDeletedIdsForStorageKey(localStorageKey);
          const cleanRemote =
            deletedSet.size > 0
              ? mapped.filter((item: any) => !isItemDeleted(item, deletedSet))
              : mapped;
          if (cleanRemote.length > 0) {
            setDataState(cleanRemote);
            saveLocal(cleanRemote);
            setSource("supabase");
          } else {
            const local = loadLocal();
            if (local.length > 0) {
              setDataState(local);
              setSource("local");
            } else {
              setDataState([]);
              saveLocal([]);
              setSource("supabase");
            }
          }
        }
      } else {
        const local = loadLocal();
        if (local.length > 0) {
          setDataState(local);
          setSource("local");
        }
      }
    } catch (err: any) {
      setError(err?.message || String(err));
    } finally {
      setLoading(false);
    }
  }, [table, localStorageKey, loadLocal, saveLocal]);

  // Fetch on mount + whenever auth changes + tab focus/online/storage + gentle fallback poll
  useEffect(() => {
    let cancelled = false;
    const local = loadLocal();
    if (local.length > 0) {
      setDataState((prev) => (prev.length === 0 ? local : prev));
      setLoading(false);
    }

    if (blockedTables.has(table) || !checkSupabase()) {
      setLoading(false);
      return;
    }

    void syncFromSupabase(authRev === 0);

    const handleFocusOrVisible = () => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      if (!cancelled) void syncFromSupabase(Boolean(optionsRef.current?.authoritativeRemote));
    };
    const handleOnline = () => {
      if (!cancelled) void syncFromSupabase(true);
    };
    const handleStorage = (e: StorageEvent) => {
      if (e.key !== localStorageKey || !e.newValue || cancelled) return;
      try {
        const parsed = JSON.parse(e.newValue);
        if (Array.isArray(parsed)) {
          setDataState(parsed);
        }
      } catch { }
    };

    if (typeof window !== "undefined") {
      window.addEventListener("focus", handleFocusOrVisible);
      window.addEventListener("online", handleOnline);
      window.addEventListener("storage", handleStorage);
      document.addEventListener("visibilitychange", handleFocusOrVisible);
    }
    const basePoll = optionsRef.current?.pollIntervalMs ?? 90_000;
    const pollIntervalMs = basePoll + Math.floor(Math.random() * 5_000);
    const pollTimer = setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState === "visible" && !cancelled) {
        void syncFromSupabase(Boolean(optionsRef.current?.authoritativeRemote));
      }
    }, pollIntervalMs);

    return () => {
      cancelled = true;
      clearInterval(pollTimer);
      if (typeof window !== "undefined") {
        window.removeEventListener("focus", handleFocusOrVisible);
        window.removeEventListener("online", handleOnline);
        window.removeEventListener("storage", handleStorage);
        document.removeEventListener("visibilitychange", handleFocusOrVisible);
      }
    };
  }, [table, localStorageKey, authRev, loadLocal, syncFromSupabase]);

  // Subscribe realtime updates từ Supabase (tự re-subscribe khi authRev thay đổi)
  useEffect(() => {
    if (!checkSupabase() || blockedTables.has(table)) return;
    let lastErrorSyncAt = 0;
    let hasSubscribedOnce = false;
    const channelName = `mimin-sync-${table}-${authRev}-${Math.random().toString(36).slice(2, 7)}`;
    const channel = supabase!
      .channel(channelName)
      .on("postgres_changes",
        { event: "*", schema: "public", table },
        (payload) => {
          console.log(`[Realtime] ${table}:`, payload.eventType);
          const pk = optionsRef.current?.onConflict || "id";
          setDataState((prev) => {
            let mappedRow: any = null;
            if (payload.eventType === "INSERT" || payload.eventType === "UPDATE") {
              const rawNew = payload.new || {};
              const camelPayload = snakeToCamel(rawNew);
              mappedRow = optionsRef.current?.mapIn
                ? optionsRef.current.mapIn({ ...rawNew, ...camelPayload })
                : camelPayload;
            }
            const next = applyRealtimeRowMutation(
              prev as Record<string, unknown>[],
              payload.eventType as "INSERT" | "UPDATE" | "DELETE",
              mappedRow,
              (payload.old || null) as Record<string, unknown> | null,
              pk,
            ) as T[];
            saveLocal(next);
            return next;
          });
        }
      )
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          if (hasSubscribedOnce) {
            void syncFromSupabase(true);
          }
          hasSubscribedOnce = true;
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
          const now = Date.now();
          if (now - lastErrorSyncAt >= 15_000 && !shouldSkipBackgroundSync()) {
            lastErrorSyncAt = now;
            console.warn(`[Realtime] ${table} channel ${status}, re-syncing from Supabase`);
            void syncFromSupabase(true);
          }
        }
      });
    return () => { void supabase?.removeChannel(channel); };
  }, [table, authRev, saveLocal, syncFromSupabase]);

  // setData: ghi cả 2 nơi
  const setData = useCallback(async (updater: T[] | ((prev: T[]) => T[])) => {
    setDataState((prev) => {
      const next = typeof updater === "function" ? (updater as (p: T[]) => T[])(prev) : updater;
      saveLocal(next);
      // Ghi Supabase async (không block UI)
      if (checkSupabase()) {
        const newIds = new Set(next.map((r) => r.id));
        const deletedItems = prev.filter((r) => !newIds.has(r.id));
        const deletedIds: string[] = [];
        deletedItems.forEach((item: any) => {
          if (item.id) deletedIds.push(item.id);
          if (item.dbId && item.dbId !== item.id) deletedIds.push(item.dbId);
        });

        if (deletedIds.length > 0) {
          try {
            const rawDel = localStorage.getItem(`${localStorageKey}_deleted_ids`);
            const delSet = new Set<string>(rawDel ? JSON.parse(rawDel) : []);
            deletedIds.forEach(id => {
              delSet.add(id);
              delSet.add(id.toUpperCase());
            });
            safeSet(`${localStorageKey}_deleted_ids`, JSON.stringify(Array.from(delSet)));
          } catch { }
        }

        // Chỉ upsert những row mới hoặc bị thay đổi reference
        const rowsToUpsert = next.filter((row) => {
          const oldRow = prev.find((r) => r.id === row.id);
          return !oldRow || oldRow !== row;
        });

        if (rowsToUpsert.length > 0) {
          try {
            const rawDel = localStorage.getItem(`${localStorageKey}_deleted_ids`);
            if (rawDel) {
              const delSet = new Set<string>(JSON.parse(rawDel));
              let changed = false;
              rowsToUpsert.forEach((r: any) => {
                const id = r.id;
                const idUpper = String(id || "").toUpperCase();
                if (delSet.has(id)) { delSet.delete(id); changed = true; }
                if (delSet.has(idUpper)) { delSet.delete(idUpper); changed = true; }
              });
              if (changed) {
                safeSet(`${localStorageKey}_deleted_ids`, JSON.stringify(Array.from(delSet)));
              }
            }
          } catch { }
        }

        Promise.all([
          ...rowsToUpsert.map((row) => upsertRow(row)),
          ...deletedIds.map((id) => supabaseDelete(table, id)),
        ]).catch((err) => {
          console.error(`[Sync] ${table} setData error:`, err);
          toast.error(`Chưa đồng bộ được dữ liệu ${table} lên Supabase: ${err?.message || "Lỗi kết nối"}`);
        });
      }
      return next;
    });
  }, [table, saveLocal, upsertRow]);

  const refresh = useCallback(() => {
    return syncFromSupabase(true);
  }, [syncFromSupabase]);

  return { data, setData, loading, error, source, refresh };
}

/**
 * Hook `useSupabaseRealtime` dùng để gắn vào các module đang xài manual fetch (như Khách hàng, Lệnh cắt)
 * để tự động Subscribe vào sự kiện INSERT/UPDATE/DELETE và cập nhật local state.
 */
export function useSupabaseRealtime<T>(
  table: string,
  setDataState: React.Dispatch<React.SetStateAction<T[]>>,
  options?: {
    mapIn?: (row: any) => T;
    // Khóa chính trong CSDL để dò tìm dòng bị xóa, mặc định là "id"
    primaryKey?: string;
    // Key để tự động lưu xuống localStorage khi có event Realtime
    localStorageKey?: string;
    // Callback gọi lại khi channel lỗi / reconnect để kéo dữ liệu mới nhất
    onReconnect?: () => void;
  }
) {
  const [authRev, setAuthRev] = useState(0);
  const optionsRef = useRef(options);
  optionsRef.current = options;

  useEffect(() => {
    if (typeof window === "undefined") return;
    const bump = () => setAuthRev((r) => r + 1);
    window.addEventListener("mimin_auth_changed", bump);
    return () => window.removeEventListener("mimin_auth_changed", bump);
  }, []);

  useEffect(() => {
    if (!checkSupabase()) return;

    let lastReconnectAt = 0;
    let hasSubscribedOnce = false;
    // Thêm random suffix để tránh trùng channel name khi mount
    const channelName = `${table}-realtime-${authRev}-${Math.random().toString(36).slice(2)}`;
    const channel = supabase!
      .channel(channelName)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table },
        (payload) => {
          console.log(`[Realtime] ${table}:`, payload.eventType);
          const currentOpts = optionsRef.current;
          const pk = currentOpts?.primaryKey || "id";
          setDataState((prev) => {
            let mappedRow: any = null;
            if (payload.eventType === "INSERT" || payload.eventType === "UPDATE") {
              const rawNew = payload.new || {};
              const camelPayload = snakeToCamel(rawNew);
              const mergedForMap = { ...rawNew, ...camelPayload };
              mappedRow = currentOpts?.mapIn
                ? currentOpts.mapIn(mergedForMap)
                : camelPayload;
            }
            const next = applyRealtimeRowMutation(
              prev as Record<string, unknown>[],
              payload.eventType as "INSERT" | "UPDATE" | "DELETE",
              mappedRow,
              (payload.old || null) as Record<string, unknown> | null,
              pk,
            ) as T[];

            // Persist realtime update to localStorage if requested
            if (currentOpts?.localStorageKey) {
              safeSet(currentOpts.localStorageKey, JSON.stringify(next));
            }
            return next;
          });
        }
      )
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          if (hasSubscribedOnce) {
            optionsRef.current?.onReconnect?.();
          }
          hasSubscribedOnce = true;
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
          const now = Date.now();
          if (now - lastReconnectAt >= 15_000 && !shouldSkipBackgroundSync()) {
            lastReconnectAt = now;
            console.warn(`[Realtime] ${table} status ${status}`);
            optionsRef.current?.onReconnect?.();
          }
        }
      });

    return () => {
      supabase!.removeChannel(channel);
    };
  }, [table, setDataState, authRev]);
}

