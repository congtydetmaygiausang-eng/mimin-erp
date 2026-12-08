"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePhanCong } from "@/lib/data/cong-no-store";
import { useDonHang } from "@/lib/data/don-hang-store";
import { useKho } from "@/lib/data/kho-store";
import { useLenhCat } from "@/lib/data/lenh-cat-store";
import { useNhaCungCap } from "@/lib/data/nha-cung-cap-store";
import { KHO_VAI, KHO_VAT_TU } from "@/lib/data/real-data";
import { getDanhSachThuChi, syncFromSupabase, type GiaoDichThuChi } from "@/lib/data/thu-chi";
import {
  getAllInventory,
  subscribeInventoryChanges,
  syncInventoryWithSupabase,
} from "@/lib/inventory-engine";
import {
  KHO_PHU_LIEU_UPDATED_EVENT,
  PL_DELETED_KEY,
  PL_INVENTORY_KEY,
} from "@/lib/kho-phu-lieu-deduct";
import { enqueueSupabaseRead, isSupabaseEnabled, supabase } from "@/lib/supabase/client";
import { tinhTatCaCanhBao, type CanhBao, type KhoAlertInput } from "@/lib/canh-bao-engine";

interface RemoteKhoSnapshotRow {
  sku: string;
  ten_vt: string | null;
  loai: string | null;
  dvt: string | null;
  ton_kho: number | null;
  ton_toi_thieu: number | null;
}

function readLocalPhuLieuCache(): KhoAlertInput[] {
  if (typeof window === "undefined") return [];
  try {
    const rawDeleted = localStorage.getItem(PL_DELETED_KEY);
    const deletedArr = rawDeleted ? JSON.parse(rawDeleted) : [];
    const deletedSet = new Set<string>(
      Array.isArray(deletedArr)
        ? deletedArr.map((s) => String(s).trim().toUpperCase()).filter(Boolean)
        : []
    );

    const raw = localStorage.getItem(PL_INVENTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    return parsed
      .filter((item: any) => {
        const sku = String(item?.maVT || item?.sku || "").trim().toUpperCase();
        return sku && !deletedSet.has(sku);
      })
      .map((item: any) => ({
        sku: String(item.maVT || item.sku),
        ten: item.tenVT ? `${item.tenVT} (${item.maVT || item.sku})` : String(item.maVT || item.sku),
        sl: Number(item.tonKho) || 0,
        donVi: item.dvt || "cái",
        tonThap: Number(item.tonToiThieu) || 0,
        loaiKho: "phu-lieu" as const,
      }));
  } catch {
    return [];
  }
}

export function useRealtimeAlerts() {
  const { dsLenhCat } = useLenhCat();
  const { danhSachTrangThai } = useKho();
  const { phanCong } = usePhanCong();
  const { dsOrder } = useDonHang();
  const { list: nccList } = useNhaCungCap();

  const [thuChiList, setThuChiList] = useState<GiaoDichThuChi[]>(() =>
    typeof window !== "undefined" ? getDanhSachThuChi() : []
  );
  const [liveFabricItems, setLiveFabricItems] = useState<KhoAlertInput[]>([]);
  const [liveAccessoryItems, setLiveAccessoryItems] = useState<KhoAlertInput[]>([]);
  const [remoteKhoRows, setRemoteKhoRows] = useState<RemoteKhoSnapshotRow[]>([]);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date>(() => new Date());
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [tick, setTick] = useState(0);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loadLocalWarehouseSnapshots = useCallback(() => {
    if (typeof window === "undefined") return;
    const invVai = getAllInventory().map((v) => ({
      sku: v.maVT,
      ten: v.tenVT ? `${v.tenVT} (${v.maVT})` : v.maVT,
      sl: Number(v.tonKho) || 0,
      donVi: v.dvt || "kg",
      tonThap: Number(v.tonToiThieu) || 0,
      loaiKho: "vai" as const,
    }));
    setLiveFabricItems(invVai);
    setLiveAccessoryItems(readLocalPhuLieuCache());
    setThuChiList(getDanhSachThuChi());
  }, []);

  const syncRemoteSnapshots = useCallback(async () => {
    setIsRefreshing(true);
    try {
      await Promise.allSettled([
        syncInventoryWithSupabase(),
        syncFromSupabase().then((res) => {
          if (Array.isArray(res?.data)) setThuChiList(res.data);
        }),
        (async () => {
          if (!isSupabaseEnabled || !supabase) return;
          await enqueueSupabaseRead(async () => {
            const { data, error } = await supabase!
              .from("kho")
              .select("sku, ten_vt, loai, dvt, ton_kho, ton_toi_thieu")
              .in("loai", ["Phụ liệu", "Vai"])
              .limit(400);
            if (!error && Array.isArray(data)) {
              setRemoteKhoRows(data as RemoteKhoSnapshotRow[]);
            }
          });
        })(),
      ]);
      loadLocalWarehouseSnapshots();
      setLastSyncedAt(new Date());
      setTick((k) => k + 1);
    } finally {
      setIsRefreshing(false);
    }
  }, [loadLocalWarehouseSnapshots]);

  // Initial sync + subscribe to local/inventory/custom events & Supabase Realtime
  useEffect(() => {
    loadLocalWarehouseSnapshots();
    void syncRemoteSnapshots();

    const triggerDebouncedRefresh = () => {
      loadLocalWarehouseSnapshots();
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = setTimeout(() => {
        setLastSyncedAt(new Date());
        setTick((k) => k + 1);
      }, 350);
    };

    const unsubInventory = subscribeInventoryChanges(triggerDebouncedRefresh);
    const onPhuLieuUpdated = () => triggerDebouncedRefresh();
    const onStorage = (e: StorageEvent) => {
      if (
        !e.key ||
        e.key.includes("kho") ||
        e.key.includes("thu_chi") ||
        e.key.includes("doi_soat") ||
        e.key.includes("dieu_phoi")
      ) {
        triggerDebouncedRefresh();
      }
    };

    window.addEventListener(KHO_PHU_LIEU_UPDATED_EVENT, onPhuLieuUpdated);
    window.addEventListener("storage", onStorage);

    let channel: ReturnType<NonNullable<typeof supabase>["channel"]> | null = null;
    if (isSupabaseEnabled && supabase) {
      // Unique channel name per mount avoids "cannot add postgres_changes callbacks ... after subscribe()"
      // when NotificationBell and /canh-bao mount concurrently.
      const channelName = `mimin_realtime_alerts_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
      try {
        channel = supabase
          .channel(channelName)
          .on("postgres_changes", { event: "*", schema: "public", table: "lenh_cat" }, triggerDebouncedRefresh)
          .on("postgres_changes", { event: "*", schema: "public", table: "don_hang" }, triggerDebouncedRefresh)
          .on("postgres_changes", { event: "*", schema: "public", table: "kho" }, () => {
            void syncRemoteSnapshots();
          })
          .on("postgres_changes", { event: "*", schema: "public", table: "phan_cong" }, triggerDebouncedRefresh)
          .on("postgres_changes", { event: "*", schema: "public", table: "thu_chi" }, () => {
            void syncFromSupabase().then((res) => {
              if (Array.isArray(res?.data)) setThuChiList(res.data);
              triggerDebouncedRefresh();
            });
          })
          .subscribe();
      } catch (err) {
        console.warn("[useRealtimeAlerts] Realtime channel subscribe skipped:", err);
      }
    }

    return () => {
      unsubInventory();
      window.removeEventListener(KHO_PHU_LIEU_UPDATED_EVENT, onPhuLieuUpdated);
      window.removeEventListener("storage", onStorage);
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
      if (channel && supabase) {
        void supabase.removeChannel(channel);
      }
    };
  }, [loadLocalWarehouseSnapshots, syncRemoteSnapshots]);

  const now = new Date();
  const currentMonth = now.getMonth() + 1;
  const currentYear = now.getFullYear();

  // Merge live Kho Vải + Kho Phụ Liệu (Remote Supabase `kho` > live page cache > `kho-store` fallback)
  const mergedKhoInputs = useMemo<KhoAlertInput[]>(() => {
    const map = new Map<string, KhoAlertInput>();
    const vaiMap = new Map(KHO_VAI.map((v) => [v.maVT.toUpperCase(), v]));
    const vtMap = new Map(KHO_VAT_TU.map((v) => [v.maVT.toUpperCase(), v]));

    // 1. Lowest priority: kho-store transaction ledger
    for (const v of danhSachTrangThai("vai")) {
      const upper = v.maVT.toUpperCase();
      const info = vaiMap.get(upper);
      map.set(upper, {
        sku: v.maVT,
        ten: info?.tenVT ? `${info.tenVT} (${v.maVT})` : v.maVT,
        sl: Number(v.tonKho) || 0,
        donVi: info?.dvt || "kg",
        tonThap: Number(v.tonToiThieu) || 50,
        loaiKho: "vai",
      });
    }
    for (const p of danhSachTrangThai("phu-lieu")) {
      const upper = p.maVT.toUpperCase();
      const info = vtMap.get(upper);
      map.set(upper, {
        sku: p.maVT,
        ten: info?.tenVT ? `${info.tenVT} (${p.maVT})` : p.maVT,
        sl: Number(p.tonKho) || 0,
        donVi: info?.dvt || "cái",
        tonThap: Number(p.tonToiThieu) || 0,
        loaiKho: "phu-lieu",
      });
    }

    // 2. Medium priority: live page caches (inventory-engine & kho-phu-lieu)
    for (const item of liveFabricItems) {
      map.set(item.sku.toUpperCase(), item);
    }
    for (const item of liveAccessoryItems) {
      map.set(item.sku.toUpperCase(), item);
    }

    // 3. Highest priority: direct live Supabase `kho` rows
    for (const row of remoteKhoRows) {
      if (!row.sku) continue;
      const isFabric = row.loai === "Vai";
      map.set(row.sku.toUpperCase(), {
        sku: row.sku,
        ten: row.ten_vt ? `${row.ten_vt} (${row.sku})` : row.sku,
        sl: Number(row.ton_kho) || 0,
        donVi: row.dvt || (isFabric ? "kg" : "cái"),
        tonThap: Number(row.ton_toi_thieu) || 0,
        loaiKho: isFabric ? "vai" : "phu-lieu",
      });
    }

    return Array.from(map.values());
  }, [danhSachTrangThai, liveFabricItems, liveAccessoryItems, remoteKhoRows]);

  const canhBaos = useMemo<CanhBao[]>(() => {
    void tick; // reactive trigger for local cache updates
    return tinhTatCaCanhBao(
      [],
      mergedKhoInputs,
      undefined,
      dsLenhCat,
      undefined,
      phanCong,
      {
        month: currentMonth,
        year: currentYear,
        excludeHidden: true,
        orders: dsOrder,
        nccList,
        thuChiList,
      }
    );
  }, [
    tick,
    mergedKhoInputs,
    dsLenhCat,
    phanCong,
    dsOrder,
    nccList,
    thuChiList,
    currentMonth,
    currentYear,
  ]);

  return {
    canhBaos,
    currentMonth,
    currentYear,
    lastSyncedAt,
    isRefreshing,
    refresh: syncRemoteSnapshots,
  };
}
