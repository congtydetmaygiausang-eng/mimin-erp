"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { AppUser } from "@/components/session-provider";
import type { LoaiSP, MauVai } from "./lenh-cat-store";
import { logWorkflow } from "../audit-log";
import {
  isSupabaseEnabled,
  supabaseDelete,
  supabaseFetchAllRaw,
  supabaseUpsertRaw,
  enqueueSupabaseRead,
  shouldSkipBackgroundSync,
  markSupabaseFailure,
  recordSupabaseSuccess,
} from "@/lib/supabase/client";
import { applyKhsxVisibilityFlags, mergeKhsxVisibilitySets } from "./khsx-visibility";
import { toast } from "sonner";

import defaultOrdersData from "./cutting-orders-m01-m15.json";

export type TrangThaiKHSX = "Lên kế hoạch" | "Đang SX" | "Hoàn thành" | "Trễ hạn";

export type MaVaiKHSX = {
  maVai: string;
  tenVai?: string;
  mauSac?: string;
  maSKU?: string;
};

export type KHSX = {
  id: string;
  maKHSX: string;
  maSP?: string;
  tenSP?: string;
  loaiSP?: LoaiSP;
  tiLeSize?: string;
  dsMau?: MauVai[];
  tuan: string;
  tuNgay: string;
  denNgay: string;
  sanPham: string;
  loai: "Áo" | "Bộ" | "Quần" | "Phụ kiện";
  soLuong: number;
  daHoanThanh: number;
  xuongPhuTrach: string;
  trangThai: TrangThaiKHSX;
  ghiChu?: string;
  ngayTao?: string;
  nguoiTao?: string;
  lenhCatId?: string;
  daAn?: boolean;
  hinhAnhSP?: string[];
  dsMaVai?: MaVaiKHSX[];
};

function getCorrectLoaiSP(val: string, tenSP: string): any {
  const validKeys = ["AoTru", "AoCoTron", "BoTru", "BoCoTron", "AoPolo", "PhuKien"];
  if (val && validKeys.includes(val) && val !== "BoTru") return val;
  const checkStr = (tenSP || "").toLowerCase();
  if (checkStr.includes("áo polo") || checkStr.includes("ao polo")) return "AoPolo";
  if (checkStr.includes("áo trụ") || checkStr.includes("ao tru") || checkStr.includes("cổ trụ") || checkStr.includes("co tru")) return "AoTru";
  if (checkStr.includes("áo tròn") || checkStr.includes("áo cổ tròn") || checkStr.includes("cổ tròn") || checkStr.includes("co tron")) return "AoCoTron";
  if (checkStr.includes("bộ tròn") || checkStr.includes("bộ cổ tròn") || checkStr.includes("bo tron") || checkStr.includes("bo co tron")) return "BoCoTron";
  if (checkStr.includes("phụ kiện") || checkStr.includes("quần") || checkStr.includes("quan")) return "PhuKien";
  if (checkStr.includes("áo thun") || checkStr.includes("áo") || checkStr.includes("ao")) return "AoCoTron";
  return "BoTru";
}

const STORAGE_KEY = "mimin_khsx_v2";
const HIDDEN_STORAGE_KEY = "mimin_khsx_hidden_v1";
const DELETED_STORAGE_KEY = "mimin_khsx_deleted_v1";
const DIRTY_VIS_STORAGE_KEY = "mimin_khsx_vis_dirty_v1";
const KHSX_VISIBILITY_DOC_ID = "__khsx_visibility_v1__";

// In-memory mirrors protect visibility toggles even if localStorage hits browser quota
// (app/layout.tsx wraps localStorage.setItem to swallow QuotaExceededError without throwing).
let memoryHiddenIds: Set<string> | null = null;
let memoryDeletedIds: Set<string> | null = null;
let memoryDirtyHides: Map<string, boolean> | null = null;
let memoryDirtyDeletes: Set<string> | null = null;

function freeLegacyStorageSpace(aggressive = false): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem("mimin_khsx_v1");
    localStorage.removeItem("mimin_lenh_cat_v3");
    localStorage.removeItem("mimin_lenh_cat_v2");
    localStorage.removeItem("mimin_lenh_cat");
    const rawAudit = localStorage.getItem("mimin_audit_log_v1");
    if (rawAudit && rawAudit.length > 100_000) {
      const parsed = JSON.parse(rawAudit);
      if (Array.isArray(parsed)) {
        const keepCount = aggressive ? 15 : 40;
        const trimmed = parsed.slice(-keepCount).map((entry: any) => {
          if (entry && typeof entry === "object" && (entry.oldValue || entry.newValue)) {
            const { oldValue: _old, newValue: _new, ...rest } = entry;
            return rest;
          }
          return entry;
        });
        localStorage.setItem("mimin_audit_log_v1", JSON.stringify(trimmed));
      }
    }
    if (aggressive) {
      // Heavy caches can be re-fetched from Supabase; clearing them preserves small visibility flags.
      localStorage.removeItem("mimin_lenh_cat_v4");
      localStorage.removeItem("mimin_don_hang_v1");
      localStorage.removeItem(STORAGE_KEY);
    }
  } catch {}
}

function safeSetLocalStorage(key: string, value: string, allowAggressiveEvict: boolean): boolean {
  if (typeof window === "undefined") return false;
  try {
    localStorage.setItem(key, value);
    if (localStorage.getItem(key) === value) return true;
  } catch {}

  freeLegacyStorageSpace(false);
  try {
    localStorage.setItem(key, value);
    if (localStorage.getItem(key) === value) return true;
  } catch {}

  if (allowAggressiveEvict) {
    freeLegacyStorageSpace(true);
    try {
      localStorage.setItem(key, value);
      if (localStorage.getItem(key) === value) return true;
    } catch {}
  }

  console.warn(`[KHSX] Không thể lưu ${key} vào localStorage (đã giữ trong bộ nhớ phiên).`);
  return false;
}

function setMemorySet(key: string, ids: Set<string>): void {
  if (key === HIDDEN_STORAGE_KEY) memoryHiddenIds = new Set(ids);
  else if (key === DELETED_STORAGE_KEY) memoryDeletedIds = new Set(ids);
}

function loadIdSet(key: string): Set<string> {
  if (key === HIDDEN_STORAGE_KEY && memoryHiddenIds) return new Set(memoryHiddenIds);
  if (key === DELETED_STORAGE_KEY && memoryDeletedIds) return new Set(memoryDeletedIds);
  if (typeof window === "undefined") return new Set();
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    const set = Array.isArray(parsed) ? new Set(parsed.filter((x): x is string => typeof x === "string")) : new Set<string>();
    setMemorySet(key, set);
    return set;
  } catch {
    return new Set();
  }
}

function saveIdSet(key: string, ids: Set<string>) {
  setMemorySet(key, ids);
  if (typeof window === "undefined") return;
  const serialized = JSON.stringify(Array.from(ids));
  safeSetLocalStorage(key, serialized, true);
}

function updateIdSet(key: string, add: string[] = [], remove: string[] = []): Set<string> {
  const next = loadIdSet(key);
  add.forEach((id) => { if (id) next.add(id); });
  remove.forEach((id) => next.delete(id));
  saveIdSet(key, next);
  return next;
}

type DirtyVisibilityState = {
  hides: Map<string, boolean>;
  deletes: Set<string>;
};

function loadDirtyVisibility(): DirtyVisibilityState {
  if (memoryDirtyHides && memoryDirtyDeletes) {
    return { hides: new Map(memoryDirtyHides), deletes: new Set(memoryDirtyDeletes) };
  }
  const hides = new Map<string, boolean>();
  const deletes = new Set<string>();
  if (typeof window !== "undefined") {
    try {
      const raw = localStorage.getItem(DIRTY_VIS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { hides?: Record<string, unknown>; deletes?: unknown };
        if (parsed?.hides && typeof parsed.hides === "object") {
          for (const [id, val] of Object.entries(parsed.hides)) {
            if (typeof val === "boolean") hides.set(id, val);
          }
        }
        if (Array.isArray(parsed?.deletes)) {
          for (const id of parsed.deletes) {
            if (typeof id === "string" && id) deletes.add(id);
          }
        }
      }
    } catch {}
  }
  memoryDirtyHides = new Map(hides);
  memoryDirtyDeletes = new Set(deletes);
  return { hides, deletes };
}

function saveDirtyVisibility(state: DirtyVisibilityState): void {
  memoryDirtyHides = new Map(state.hides);
  memoryDirtyDeletes = new Set(state.deletes);
  if (typeof window === "undefined") return;
  if (state.hides.size === 0 && state.deletes.size === 0) {
    try { localStorage.removeItem(DIRTY_VIS_STORAGE_KEY); } catch {}
    return;
  }
  const serialized = JSON.stringify({
    hides: Object.fromEntries(state.hides),
    deletes: Array.from(state.deletes),
  });
  safeSetLocalStorage(DIRTY_VIS_STORAGE_KEY, serialized, true);
}

function recordDirtyVisibility(opts: {
  hides?: Array<[string, boolean]>;
  deletes?: string[];
  undeletes?: string[];
}): void {
  const current = loadDirtyVisibility();
  for (const [id, hidden] of opts.hides ?? []) {
    if (id) current.hides.set(id, hidden);
  }
  for (const id of opts.deletes ?? []) {
    if (id) current.deletes.add(id);
  }
  for (const id of opts.undeletes ?? []) {
    if (id) current.deletes.delete(id);
  }
  saveDirtyVisibility(current);
}

function clearDirtyVisibilityIfMatching(
  syncedHides: Map<string, boolean>,
  syncedDeletes: Set<string>
): void {
  const current = loadDirtyVisibility();
  let changed = false;
  for (const [id, syncedVal] of syncedHides) {
    if (current.hides.get(id) === syncedVal) {
      current.hides.delete(id);
      changed = true;
    }
  }
  for (const id of syncedDeletes) {
    if (current.deletes.delete(id)) {
      changed = true;
    }
  }
  if (changed) saveDirtyVisibility(current);
}

const DEFAULT_KHSX: KHSX[] = (defaultOrdersData as any[]).map((o: any) => {
  const mayAo = (o.phanCong || []).find((p: any) => p.id === "may_ao");
  const mayQuan = (o.phanCong || []).find((p: any) => p.id === "may_quan");
  const xuongPhuTrach = mayAo && mayQuan ? `${mayAo.nguoiTen} / ${mayQuan.nguoiTen}` : "Tổ cắt";
  return {
    id: `KHSX-2026-${o.maSP}`,
    maKHSX: `KHSX-2026-${o.maSP}`,
    maSP: o.maSP,
    tenSP: o.tenSP,
    loaiSP: o.loaiSP,
    tiLeSize: o.tiLeSize,
    dsMau: o.dsMau,
    tuan: "Tuần 42",
    tuNgay: o.ngayTao,
    denNgay: o.hanHoanThanh,
    sanPham: o.tenSP,
    loai: "Bộ",
    soLuong: o.tongSL,
    daHoanThanh: 0,
    xuongPhuTrach,
    trangThai: "Đang SX" as TrangThaiKHSX,
    ghiChu: `KHSX theo phiếu cắt mới ${o.maSP} - POLOMIMIN`,
    ngayTao: o.ngayTao,
    lenhCatId: o.id,
  };
});
const DEFAULT_KHSX_MAP = new Map(DEFAULT_KHSX.map((d) => [d.id, d]));

const Ctx = createContext<StoreContext | null>(null);
type RemoteKHSX = KHSX & { maKhsx?: string; maSp?: string; tenSp?: string; loaiSp?: LoaiSP };

type StoreContext = {
  khsx: KHSX[];
  themKHSX: (item: Omit<KHSX, "id">, user: AppUser | null) => KHSX;
  suaKHSX: (id: string, patch: Partial<KHSX>, user: AppUser | null) => void;
  xoaKHSX: (id: string, user: AppUser | null) => void;
  anNhieuKHSX: (ids: string[], an: boolean, user: AppUser | null) => Promise<void>;
  xoaNhieuKHSX: (ids: string[], user: AppUser | null) => Promise<void>;
  capNhatTienDo: (id: string, value: number, user: AppUser | null) => void;
  batDauSX: (id: string, user: AppUser | null) => void;
  hoanThanh: (id: string, user: AppUser | null) => void;
  reset: () => void;
};

function applyLocalFlags(items: KHSX[]): KHSX[] {
  const hiddenIds = loadIdSet(HIDDEN_STORAGE_KEY);
  const deletedIds = loadIdSet(DELETED_STORAGE_KEY);
  return items
    .filter((item) => !deletedIds.has(item.id))
    .map((item) => ({
      ...item,
      daAn: Boolean(item.daAn || hiddenIds.has(item.id)),
    }));
}

function loadData(): KHSX[] {
  if (typeof window === "undefined") return DEFAULT_KHSX;
  const deletedIds = loadIdSet(DELETED_STORAGE_KEY);
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as KHSX[];
      if (Array.isArray(parsed)) {
        const filteredParsed = parsed.filter((x) => x && x.id && !deletedIds.has(x.id));
        const existingIds = new Set(filteredParsed.map((x) => x.id));
        const missing = DEFAULT_KHSX.filter((d) => !existingIds.has(d.id) && !deletedIds.has(d.id));
        const combined = applyLocalFlags(missing.length > 0 ? [...missing, ...filteredParsed] : filteredParsed);
        if (missing.length > 0 || filteredParsed.length !== parsed.length) {
          saveData(combined);
        }
        return combined;
      }
    }
    return applyLocalFlags(DEFAULT_KHSX);
  } catch {
    return applyLocalFlags(DEFAULT_KHSX);
  }
}

function saveData(items: KHSX[]) {
  if (typeof window === "undefined") return;
  // Chi cache cac dong KHSX khong trung voi DEFAULT_KHSX (hoac da chinh sua)
  // de khong chiem dung luong localStorage; loadData se tu gop lai DEFAULT_KHSX.
  const compact = items.filter((item) => {
    const def = DEFAULT_KHSX_MAP.get(item.id);
    if (!def) return true;
    return (
      item.maKHSX !== def.maKHSX ||
      item.trangThai !== def.trangThai ||
      item.daHoanThanh !== def.daHoanThanh ||
      item.soLuong !== def.soLuong ||
      item.lenhCatId !== def.lenhCatId ||
      item.ghiChu !== def.ghiChu ||
      item.xuongPhuTrach !== def.xuongPhuTrach
    );
  });
  const serialized = JSON.stringify(compact);
  safeSetLocalStorage(STORAGE_KEY, serialized, false);
}

async function persist(item: KHSX): Promise<void> {
  if (!isSupabaseEnabled) return;
  // Bảng khsx trên Supabase dùng cột camelCase và không có cột daAn -> lọc bỏ trước khi upsert
  const { daAn: _daAn, ...dbItem } = item;
  await supabaseUpsertRaw("khsx", dbItem, "id");
}

async function syncKhsxVisibilityToSupabase(
  hiddenIds: Set<string>,
  deletedIds: Set<string>
): Promise<{ ok: boolean; error?: string }> {
  if (!isSupabaseEnabled) return { ok: true };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const { supabase } = await import("@/lib/supabase/client");
    if (!supabase) return { ok: false, error: "Supabase client chưa sẵn sàng" };
    const { error } = await supabase
      .from("mau_chi_phi")
      .upsert(
        {
          id: KHSX_VISIBILITY_DOC_ID,
          ten: "KHSX Visibility",
          chi_phi: {
            hiddenIds: Array.from(hiddenIds),
            deletedIds: Array.from(deletedIds),
          },
        },
        { onConflict: "id" }
      )
      .abortSignal(controller.signal);
    if (error) {
      markSupabaseFailure();
      return { ok: false, error: error.message };
    }
    recordSupabaseSuccess();
    return { ok: true };
  } catch (err: any) {
    markSupabaseFailure();
    return {
      ok: false,
      error: err?.name === "AbortError" ? "Quá thời gian kết nối Supabase (4.5s)" : (err?.message || "Lỗi đồng bộ Supabase"),
    };
  } finally {
    clearTimeout(timer);
  }
}

function broadcastKHSXChanged(): void {
  if (typeof window === "undefined" || typeof BroadcastChannel === "undefined") return;
  try {
    const bc = new BroadcastChannel("mimin_khsx_sync");
    bc.postMessage({ type: "sync", ts: Date.now() });
    bc.close();
  } catch {}
}

export function KHSXProvider({ children }: { children: ReactNode }) {
  const [khsx, setKHSX] = useState<KHSX[]>(loadData);
  const khsxRef = useRef<KHSX[]>(khsx);
  const pendingCreateRef = useRef<Set<string>>(new Set());
  const pendingDeleteRef = useRef<Set<string>>(new Set());
  const pendingHiddenRef = useRef<Map<string, boolean>>(new Map());
  const refreshRef = useRef<(force?: boolean) => Promise<void>>(async () => {});
  useEffect(() => {
    khsxRef.current = khsx;
  }, [khsx]);

  useEffect(() => {
    freeLegacyStorageSpace(false);
    const localData = loadData();
    setKHSX(localData);

    if (!isSupabaseEnabled) return;

    let active = true;
    let channel: any;
    let authSub: (() => void) | null = null;
    let lastSync = 0;

    let lastChannelErrorSync = 0;

    const refreshFromSupabase = async (force = false) => {
      if (!force && shouldSkipBackgroundSync()) return;
      const now = Date.now();
      if (!force && now - lastSync < 10_000) return;
      lastSync = now;
      try {
        const { supabase } = await import("@/lib/supabase/client");
        const [remote, visRes] = await Promise.all([
          supabaseFetchAllRaw<any>("khsx", "created_at", false),
          supabase
            ? enqueueSupabaseRead(async () => {
                const controller = new AbortController();
                const timer = setTimeout(() => controller.abort(), 4000);
                try {
                  const out = await supabase
                    .from("mau_chi_phi")
                    .select("chi_phi")
                    .eq("id", KHSX_VISIBILITY_DOC_ID)
                    .abortSignal(controller.signal)
                    .maybeSingle();
                  if (!out.error) recordSupabaseSuccess();
                  return out;
                } catch (e) {
                  markSupabaseFailure();
                  return { data: null, error: e as any } as const;
                } finally {
                  clearTimeout(timer);
                }
              })
            : Promise.resolve({ data: null, error: null } as const),
        ]);
        if (!active || !remote) return;
        const normalized = remote.map((item) => ({
          id: item.id,
          maKHSX: item.ma_khsx || item.maKhsx || item.maKHSX || item.makhsx || "",
          maSP: item.ma_sp || item.maSp || item.maSP || item.masp,
          tenSP: item.ten_sp || item.tenSp || item.tenSP || item.tensp,
          loaiSP: getCorrectLoaiSP(item.loai_sp || item.loaiSp || item.loaiSP || item.loaisp, item.ten_sp || item.tenSp || item.tenSP || item.tensp || item.san_pham || item.sanPham),
          tiLeSize: item.ti_le_size || item.tiLeSize || item.tilesize,
          dsMau: item.ds_mau || item.dsMau || item.dsmau || [],
          tuan: item.tuan || "",
          tuNgay: item.tu_ngay || item.tuNgay || item.tungay,
          denNgay: item.den_ngay || item.denNgay || item.denngay,
          sanPham: item.san_pham || item.sanPham || item.sanpham,
          loai: item.loai,
          soLuong: item.so_luong ?? item.soLuong ?? item.soluong ?? 0,
          daHoanThanh: item.da_hoan_thanh ?? item.daHoanThanh ?? item.dahoanthanh ?? 0,
          xuongPhuTrach: item.xuong_phu_trach || item.xuongPhuTrach || item.xuongphutrach || "Tổ cắt",
          trangThai: item.trang_thai || item.trangThai || item.trangthai || "Lên kế hoạch",
          ghiChu: item.ghi_chu || item.ghiChu || item.ghichu,
          ngayTao: item.ngay_tao || item.ngayTao || item.ngaytao,
          nguoiTao: item.nguoi_tao || item.nguoiTao || item.nguoitao,
          lenhCatId: item.lenh_cat_id || item.lenhCatId || item.lenhcatid,
        }));

        const remoteVisPayload =
          !visRes.error && visRes.data && typeof visRes.data.chi_phi === "object" && visRes.data.chi_phi !== null
            ? (visRes.data.chi_phi as { hiddenIds?: unknown; deletedIds?: unknown })
            : null;
        const hasRemoteDoc = remoteVisPayload !== null;
        const remoteHiddenIds = Array.isArray(remoteVisPayload?.hiddenIds)
          ? remoteVisPayload.hiddenIds.filter((x): x is string => typeof x === "string")
          : [];
        const remoteDeletedIds = Array.isArray(remoteVisPayload?.deletedIds)
          ? remoteVisPayload.deletedIds.filter((x): x is string => typeof x === "string")
          : [];

        const dirty = loadDirtyVisibility();
        const combinedInFlightHides = new Map(dirty.hides);
        for (const [id, val] of pendingHiddenRef.current) {
          combinedInFlightHides.set(id, val);
        }
        const combinedInFlightDeletes = new Set(dirty.deletes);
        for (const id of pendingDeleteRef.current) {
          combinedInFlightDeletes.add(id);
        }

        const { hiddenIds, deletedIds } = mergeKhsxVisibilitySets({
          hasRemoteDoc,
          remoteHiddenIds,
          remoteDeletedIds,
          localHiddenIds: loadIdSet(HIDDEN_STORAGE_KEY),
          localDeletedIds: loadIdSet(DELETED_STORAGE_KEY),
          inFlightHides: combinedInFlightHides,
          inFlightDeletes: combinedInFlightDeletes,
        });
        saveIdSet(HIDDEN_STORAGE_KEY, hiddenIds);
        saveIdSet(DELETED_STORAGE_KEY, deletedIds);

        const remoteIds = new Set(normalized.map((r: any) => r.id));
        for (const rId of remoteIds) {
          pendingCreateRef.current.delete(rId);
        }
        const remoteCodes = new Set(normalized.map((r: any) => r.maSP || r.id));
        const inFlightCreates = khsxRef.current.filter(
          (item) =>
            pendingCreateRef.current.has(item.id) &&
            !remoteIds.has(item.id) &&
            !deletedIds.has(item.id) &&
            !combinedInFlightDeletes.has(item.id)
        );
        const merged = applyKhsxVisibilityFlags(
          [
            ...inFlightCreates,
            ...normalized.filter((r: any) => !combinedInFlightDeletes.has(r.id)),
            ...DEFAULT_KHSX.filter((d) => !remoteCodes.has(d.maSP) && !remoteCodes.has(d.id)),
          ] as KHSX[],
          hiddenIds,
          deletedIds,
          combinedInFlightHides
        );

        khsxRef.current = merged;
        saveData(merged);
        setKHSX(merged);

        const needsVisibilityPush =
          combinedInFlightHides.size > 0 ||
          combinedInFlightDeletes.size > 0 ||
          (!visRes.error && !hasRemoteDoc && (hiddenIds.size > 0 || deletedIds.size > 0));
        if (needsVisibilityPush && !shouldSkipBackgroundSync()) {
          void syncKhsxVisibilityToSupabase(hiddenIds, deletedIds).then((res) => {
            if (res.ok) {
              clearDirtyVisibilityIfMatching(combinedInFlightHides, combinedInFlightDeletes);
            }
          });
        }
      } catch (err) {
        console.error("Lỗi fetch khsx:", err);
      }
    };
    refreshRef.current = refreshFromSupabase;

    void refreshFromSupabase(true);

    const onAuthOrOnline = () => { void refreshFromSupabase(true); };
    const onFocusOrVisible = () => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      void refreshFromSupabase(false);
    };
    let bc: BroadcastChannel | null = null;
    if (typeof window !== "undefined") {
      window.addEventListener("mimin_auth_changed", onAuthOrOnline);
      window.addEventListener("online", onAuthOrOnline);
      window.addEventListener("focus", onFocusOrVisible);
      document.addEventListener("visibilitychange", onFocusOrVisible);
      if (typeof BroadcastChannel !== "undefined") {
        try {
          bc = new BroadcastChannel("mimin_khsx_sync");
          bc.onmessage = () => { void refreshFromSupabase(true); };
        } catch {}
      }
    }
    const pollMs = 60_000 + Math.floor(Math.random() * 10_000);
    const pollTimer = setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState === "visible" && active && !shouldSkipBackgroundSync()) {
        void refreshFromSupabase(false);
      }
    }, pollMs);

    // Đăng ký realtime lắng nghe thay đổi
    const subscribeChannel = () => {
      import("@/lib/supabase/client").then(({ supabase }) => {
        if (!supabase || !active) return;
        if (channel) {
          try { supabase.removeChannel(channel); } catch {}
        }
        const channelName = `khsx-changes-${Math.random().toString(36).slice(2)}`;
        channel = supabase
          .channel(channelName)
          .on(
            "postgres_changes",
            { event: "*", schema: "public", table: "khsx" },
            (payload) => {
              console.log(`[Realtime] khsx:`, payload.eventType);
              setKHSX((prev) => {
                if (payload.eventType === "DELETE") {
                  const oldId = (payload.old as any).id;
                  const next = prev.filter((r) => r.id !== oldId);
                  saveData(next);
                  return next;
                }
                if (payload.eventType === "INSERT" || payload.eventType === "UPDATE") {
                  const item = payload.new as any;
                  const deletedIds = loadIdSet(DELETED_STORAGE_KEY);
                  if (deletedIds.has(item.id)) return prev;
                  const hiddenIds = loadIdSet(HIDDEN_STORAGE_KEY);
                  const prevItem = prev.find(r => r.id === item.id);
                  const mapped: KHSX = {
                    id: item.id,
                    maKHSX: item.ma_khsx || item.maKhsx || item.maKHSX || item.makhsx || prevItem?.maKHSX || "",
                    maSP: item.ma_sp || item.maSp || item.maSP || item.masp || prevItem?.maSP,
                    tenSP: item.ten_sp || item.tenSp || item.tenSP || item.tensp || prevItem?.tenSP,
                    loaiSP: getCorrectLoaiSP(item.loai_sp || item.loaiSp || item.loaiSP || item.loaisp || prevItem?.loaiSP, item.ten_sp || item.tenSp || item.tenSP || item.tensp || prevItem?.tenSP || item.san_pham || item.sanPham || prevItem?.sanPham),
                    tiLeSize: item.ti_le_size || item.tiLeSize || item.tilesize || prevItem?.tiLeSize,
                    dsMau: item.ds_mau || item.dsMau || item.dsmau || prevItem?.dsMau || [],
                    tuan: item.tuan || prevItem?.tuan || "",
                    tuNgay: item.tu_ngay || item.tuNgay || item.tungay || prevItem?.tuNgay,
                    denNgay: item.den_ngay || item.denNgay || item.denngay || prevItem?.denNgay,
                    sanPham: item.san_pham || item.sanPham || item.sanpham || prevItem?.sanPham,
                    loai: item.loai || prevItem?.loai,
                    soLuong: item.so_luong ?? item.soLuong ?? item.soluong ?? prevItem?.soLuong ?? 0,
                    daHoanThanh: item.da_hoan_thanh ?? item.daHoanThanh ?? item.dahoanthanh ?? prevItem?.daHoanThanh ?? 0,
                    xuongPhuTrach: item.xuong_phu_trach || item.xuongPhuTrach || item.xuongphutrach || prevItem?.xuongPhuTrach || "Tổ cắt",
                    trangThai: item.trang_thai || item.trangThai || item.trangthai || prevItem?.trangThai || "Lên kế hoạch",
                    ghiChu: item.ghi_chu || item.ghiChu || item.ghichu || prevItem?.ghiChu,
                    ngayTao: item.ngay_tao || item.ngayTao || item.ngaytao || prevItem?.ngayTao,
                    nguoiTao: item.nguoi_tao || item.nguoiTao || item.nguoitao || prevItem?.nguoiTao,
                    lenhCatId: item.lenh_cat_id || item.lenhCatId || item.lenhcatid || prevItem?.lenhCatId,
                    daAn: pendingHiddenRef.current.has(item.id)
                      ? Boolean(pendingHiddenRef.current.get(item.id))
                      : Boolean(hiddenIds.has(item.id) || prevItem?.daAn),
                  };
                  const exists = prev.some((r) => r.id === mapped.id);
                  const next = exists ? prev.map((r) => (r.id === mapped.id ? mapped : r)) : [mapped, ...prev];
                  saveData(next);
                  return next;
                }
                return prev;
              });
            }
          )
          .on(
            "postgres_changes",
            { event: "*", schema: "public", table: "mau_chi_phi", filter: `id=eq.${KHSX_VISIBILITY_DOC_ID}` },
            () => {
              void refreshFromSupabase(true);
            }
          )
          .subscribe((status) => {
            if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
              const now = Date.now();
              if (now - lastChannelErrorSync >= 45_000 && !shouldSkipBackgroundSync()) {
                lastChannelErrorSync = now;
                void refreshFromSupabase(false);
              }
            }
          });
      });
    };
    subscribeChannel();
    if (typeof window !== "undefined") {
      window.addEventListener("mimin_auth_changed", subscribeChannel);
      authSub = () => window.removeEventListener("mimin_auth_changed", subscribeChannel);
    }

    return () => {
      active = false;
      clearInterval(pollTimer);
      authSub?.();
      if (typeof window !== "undefined") {
        window.removeEventListener("mimin_auth_changed", onAuthOrOnline);
        window.removeEventListener("online", onAuthOrOnline);
        window.removeEventListener("focus", onFocusOrVisible);
        document.removeEventListener("visibilitychange", onFocusOrVisible);
      }
      try { bc?.close(); } catch {}
      if (channel) {
        import("@/lib/supabase/client").then(({ supabase }) => {
          supabase?.removeChannel(channel);
        });
      }
    };
  }, []);

  const themKHSX = useCallback((item: Omit<KHSX, "id">, user: AppUser | null) => {
    const created: KHSX = {
      ...item,
      daAn: Boolean(item.daAn),
      id: `KHSX-${Date.now()}`,
      ngayTao: new Date().toISOString().slice(0, 10),
      nguoiTao: user?.id || user?.name,
    };
    pendingCreateRef.current.add(created.id);
    pendingDeleteRef.current.delete(created.id);
    updateIdSet(DELETED_STORAGE_KEY, [], [created.id]);
    if (created.daAn) {
      updateIdSet(HIDDEN_STORAGE_KEY, [created.id], []);
    }

    const nextLocal = [created, ...khsxRef.current.filter((x) => x.id !== created.id)];
    khsxRef.current = nextLocal;
    saveData(nextLocal);
    setKHSX(nextLocal);

    void persist(created)
      .then(() => {
        broadcastKHSXChanged();
      })
      .catch((error: any) => {
        pendingCreateRef.current.delete(created.id);
        const rolledBack = khsxRef.current.filter((x) => x.id !== created.id);
        khsxRef.current = rolledBack;
        saveData(rolledBack);
        setKHSX(rolledBack);
        console.error("[KHSX] Supabase upsert error:", error);
        toast.error(`Chưa lưu được kế hoạch ${created.maKHSX} lên Supabase: ${error?.message || "Lỗi kết nối"}`);
      });

    logWorkflow(user, "create", created.maKHSX, created.id);
    return created;
  }, []);

  const suaKHSX = useCallback((id: string, patch: Partial<KHSX>, user: AppUser | null) => {
    const previousItem = khsxRef.current.find((item) => item.id === id);
    if (!previousItem) return;
    if (patch.daAn !== undefined) {
      const targetHidden = Boolean(patch.daAn);
      pendingHiddenRef.current.set(id, targetHidden);
      recordDirtyVisibility({ hides: [[id, targetHidden]] });
      updateIdSet(HIDDEN_STORAGE_KEY, targetHidden ? [id] : [], targetHidden ? [] : [id]);
    }
    const updated: KHSX = { ...previousItem, ...patch };
    const next = khsxRef.current.map((item) => (item.id === id ? updated : item));
    khsxRef.current = next;
    saveData(next);
    setKHSX(next);

    void persist(updated)
      .then(async () => {
        if (patch.daAn !== undefined) {
          const targetHidden = Boolean(patch.daAn);
          const visSync = await syncKhsxVisibilityToSupabase(
            loadIdSet(HIDDEN_STORAGE_KEY),
            loadIdSet(DELETED_STORAGE_KEY)
          );
          if (!visSync.ok) {
            console.warn("[KHSX] Lỗi đồng bộ daAn:", visSync.error);
          } else {
            clearDirtyVisibilityIfMatching(new Map([[id, targetHidden]]), new Set());
          }
          if (pendingHiddenRef.current.get(id) === targetHidden) {
            pendingHiddenRef.current.delete(id);
          }
        }
        broadcastKHSXChanged();
      })
      .catch((error: any) => {
        if (patch.daAn !== undefined) {
          const targetHidden = Boolean(patch.daAn);
          if (pendingHiddenRef.current.get(id) === targetHidden) {
            pendingHiddenRef.current.delete(id);
          }
          clearDirtyVisibilityIfMatching(new Map([[id, targetHidden]]), new Set());
          updateIdSet(HIDDEN_STORAGE_KEY, previousItem.daAn ? [id] : [], previousItem.daAn ? [] : [id]);
        }
        const rolledBack = khsxRef.current.map((item) => (item.id === id ? previousItem : item));
        khsxRef.current = rolledBack;
        saveData(rolledBack);
        setKHSX(rolledBack);
        console.error("[KHSX] Supabase update error:", error);
        toast.error(`Chưa đồng bộ được cập nhật KHSX ${id} lên Supabase: ${error?.message || "Lỗi kết nối"}`);
      });

    logWorkflow(user, "update", `KHSX ${id}`, id, { newValue: patch });
  }, []);

  const anNhieuKHSX = useCallback(async (ids: string[], an: boolean, user: AppUser | null) => {
    const uniqueIds = Array.from(new Set(ids)).filter(Boolean);
    if (uniqueIds.length === 0) return;

    const hidePairs = uniqueIds.map((id): [string, boolean] => [id, an]);
    const hideMap = new Map(hidePairs);
    uniqueIds.forEach((id) => pendingHiddenRef.current.set(id, an));
    recordDirtyVisibility({ hides: hidePairs });
    const nextHidden = updateIdSet(HIDDEN_STORAGE_KEY, an ? uniqueIds : [], an ? [] : uniqueIds);
    const idSet = new Set(uniqueIds);
    const next = khsxRef.current.map((item) => (idSet.has(item.id) ? { ...item, daAn: an } : item));
    khsxRef.current = next;
    saveData(next);
    setKHSX(next);

    try {
      const syncResult = await syncKhsxVisibilityToSupabase(nextHidden, loadIdSet(DELETED_STORAGE_KEY));
      if (!syncResult.ok) {
        console.warn("[KHSX] Lỗi đồng bộ trạng thái ẩn lên Supabase:", syncResult.error);
        toast.error(`Đã lưu trên máy này (sẽ tự đồng bộ lại): ${syncResult.error || "Lỗi kết nối Supabase"}`);
      } else {
        clearDirtyVisibilityIfMatching(hideMap, new Set());
        broadcastKHSXChanged();
      }
    } finally {
      uniqueIds.forEach((id) => {
        if (pendingHiddenRef.current.get(id) === an) {
          pendingHiddenRef.current.delete(id);
        }
      });
    }

    logWorkflow(
      user,
      "update",
      an ? `Ẩn ${uniqueIds.length} kế hoạch sản xuất` : `Hiện lại ${uniqueIds.length} kế hoạch sản xuất`,
      uniqueIds.join(", "),
      { module: "ke-hoach-sx", newValue: { daAn: an, ids: uniqueIds } }
    );
  }, []);

  const xoaNhieuKHSX = useCallback(async (ids: string[], user: AppUser | null) => {
    const uniqueIds = Array.from(new Set(ids)).filter(Boolean);
    if (uniqueIds.length === 0) return;

    const idSet = new Set(uniqueIds);
    const deletedItems = khsxRef.current.filter((item) => idSet.has(item.id));
    const hiddenBefore = loadIdSet(HIDDEN_STORAGE_KEY);
    uniqueIds.forEach((id) => pendingDeleteRef.current.add(id));
    recordDirtyVisibility({ deletes: uniqueIds });
    updateIdSet(DELETED_STORAGE_KEY, uniqueIds, []);
    updateIdSet(HIDDEN_STORAGE_KEY, [], uniqueIds);

    const next = khsxRef.current.filter((item) => !idSet.has(item.id));
    khsxRef.current = next;
    saveData(next);
    setKHSX(next);

    if (isSupabaseEnabled) {
      try {
        const { supabase } = await import("@/lib/supabase/client");
        if (supabase) {
          const { error } = await supabase.from("khsx").delete().in("id", uniqueIds);
          if (error) {
            clearDirtyVisibilityIfMatching(new Map(), idSet);
            updateIdSet(DELETED_STORAGE_KEY, [], uniqueIds);
            const restoreHidden = uniqueIds.filter((id) => hiddenBefore.has(id));
            if (restoreHidden.length > 0) updateIdSet(HIDDEN_STORAGE_KEY, restoreHidden, []);
            const restored = [...deletedItems, ...khsxRef.current.filter((x) => !idSet.has(x.id))];
            khsxRef.current = restored;
            saveData(restored);
            setKHSX(restored);
            console.warn("[KHSX] Lỗi xóa hàng loạt trên Supabase:", error.message);
            toast.error(`Chưa thể xóa kế hoạch trên Supabase: ${error.message}`);
            return;
          }
          broadcastKHSXChanged();
          const visRes = await syncKhsxVisibilityToSupabase(loadIdSet(HIDDEN_STORAGE_KEY), loadIdSet(DELETED_STORAGE_KEY));
          if (visRes.ok) {
            clearDirtyVisibilityIfMatching(new Map(), idSet);
          }
        }
      } finally {
        uniqueIds.forEach((id) => pendingDeleteRef.current.delete(id));
      }
    } else {
      clearDirtyVisibilityIfMatching(new Map(), idSet);
      uniqueIds.forEach((id) => pendingDeleteRef.current.delete(id));
    }

    logWorkflow(
      user,
      "delete",
      `Xóa ${uniqueIds.length} kế hoạch sản xuất (${uniqueIds.join(", ")})`,
      uniqueIds.join(", "),
      { module: "ke-hoach-sx", oldValue: { ids: uniqueIds } }
    );
  }, []);

  const xoaKHSX = useCallback((id: string, user: AppUser | null) => {
    const previousItem = khsxRef.current.find((item) => item.id === id);
    const wasHidden = loadIdSet(HIDDEN_STORAGE_KEY).has(id);
    const idSet = new Set([id]);
    pendingDeleteRef.current.add(id);
    recordDirtyVisibility({ deletes: [id] });
    updateIdSet(DELETED_STORAGE_KEY, [id], []);
    updateIdSet(HIDDEN_STORAGE_KEY, [], [id]);

    const next = khsxRef.current.filter((item) => item.id !== id);
    khsxRef.current = next;
    saveData(next);
    setKHSX(next);

    if (isSupabaseEnabled) {
      void (async () => {
        try {
          const { supabase } = await import("@/lib/supabase/client");
          if (supabase) {
            const { error } = await supabase.from("khsx").delete().eq("id", id);
            if (error) {
              clearDirtyVisibilityIfMatching(new Map(), idSet);
              updateIdSet(DELETED_STORAGE_KEY, [], [id]);
              if (wasHidden) updateIdSet(HIDDEN_STORAGE_KEY, [id], []);
              if (previousItem && !khsxRef.current.some((x) => x.id === id)) {
                const restored = [previousItem, ...khsxRef.current];
                khsxRef.current = restored;
                saveData(restored);
                setKHSX(restored);
              }
              toast.error(`Chưa thể xóa kế hoạch ${id} trên Supabase: ${error.message}`);
              return;
            }
            broadcastKHSXChanged();
            const visRes = await syncKhsxVisibilityToSupabase(loadIdSet(HIDDEN_STORAGE_KEY), loadIdSet(DELETED_STORAGE_KEY));
            if (visRes.ok) {
              clearDirtyVisibilityIfMatching(new Map(), idSet);
            }
          }
        } catch (err: any) {
          console.error(err);
          toast.error(`Lỗi xóa kế hoạch ${id} trên Supabase.`);
        } finally {
          pendingDeleteRef.current.delete(id);
        }
      })();
    } else {
      clearDirtyVisibilityIfMatching(new Map(), idSet);
      pendingDeleteRef.current.delete(id);
    }
    logWorkflow(user, "delete", `KHSX ${id}`, id);
  }, []);

  const capNhatTienDo = useCallback((id: string, value: number, user: AppUser | null) => {
    const previousItem = khsxRef.current.find((item) => item.id === id);
    if (!previousItem) return;
    const daHoanThanh = Math.min(Math.max(value, 0), previousItem.soLuong);
    const trangThai: TrangThaiKHSX = daHoanThanh >= previousItem.soLuong ? "Hoàn thành" : daHoanThanh > 0 ? "Đang SX" : previousItem.trangThai;
    const updated: KHSX = { ...previousItem, daHoanThanh, trangThai };
    const next = khsxRef.current.map((item) => (item.id === id ? updated : item));
    khsxRef.current = next;
    saveData(next);
    setKHSX(next);
    void persist(updated)
      .then(() => broadcastKHSXChanged())
      .catch((error: any) => {
        toast.error(`Chưa đồng bộ được tiến độ KHSX ${id} lên Supabase: ${error?.message || "Lỗi kết nối"}`);
      });
    logWorkflow(user, "update", `Tiến độ KHSX ${id}`, id, { newValue: { value } });
  }, []);

  const batDauSX = useCallback((id: string, user: AppUser | null) => suaKHSX(id, { trangThai: "Đang SX" }, user), [suaKHSX]);
  const hoanThanh = useCallback((id: string, user: AppUser | null) => {
    const previousItem = khsxRef.current.find((item) => item.id === id);
    if (!previousItem) return;
    const updated: KHSX = { ...previousItem, trangThai: "Hoàn thành", daHoanThanh: previousItem.soLuong };
    const next = khsxRef.current.map((item) => (item.id === id ? updated : item));
    khsxRef.current = next;
    saveData(next);
    setKHSX(next);
    void persist(updated)
      .then(() => broadcastKHSXChanged())
      .catch((error: any) => {
        toast.error(`Chưa đồng bộ được trạng thái hoàn thành KHSX ${id}: ${error?.message || "Lỗi kết nối"}`);
      });
  }, []);
  const reset = useCallback(() => {
    // Không xóa dữ liệu thật trên Supabase khi reset/refresh; đồng bộ lại từ server.
    void refreshRef.current(true);
  }, []);

  return <Ctx.Provider value={{ khsx, themKHSX, suaKHSX, xoaKHSX, anNhieuKHSX, xoaNhieuKHSX, capNhatTienDo, batDauSX, hoanThanh, reset }}>{children}</Ctx.Provider>;
}

export function useKHSX() {
  const value = useContext(Ctx);
  if (!value) throw new Error("useKHSX must be used within KHSXProvider");
  return value;
}

