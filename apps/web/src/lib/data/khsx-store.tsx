"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import type { AppUser } from "@/components/session-provider";
import type { LoaiSP, MauVai } from "./lenh-cat-store";
import { logWorkflow } from "../audit-log";
import { isSupabaseEnabled, supabaseDelete, supabaseFetchAllRaw, supabaseUpsertRaw } from "@/lib/supabase/client";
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

function loadIdSet(key: string): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? new Set(parsed.filter((x): x is string => typeof x === "string")) : new Set();
  } catch {
    return new Set();
  }
}

function saveIdSet(key: string, ids: Set<string>) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(key, JSON.stringify(Array.from(ids)));
  } catch (e) {
    console.warn(`[KHSX] Không thể lưu ${key}:`, e);
  }
}

function updateIdSet(key: string, add: string[] = [], remove: string[] = []): Set<string> {
  const next = loadIdSet(key);
  add.forEach((id) => { if (id) next.add(id); });
  remove.forEach((id) => next.delete(id));
  saveIdSet(key, next);
  return next;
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
  try { 
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items)); 
  } catch (e: any) { 
    console.error("[KHSX] Lỗi lưu localStorage:", e);
    toast.error("Lỗi hệ thống: Không thể lưu dữ liệu kế hoạch sản xuất vào máy tính (" + e.message + ")");
  }
}

function persist(item: KHSX) {
  if (!isSupabaseEnabled) return;
  // Bảng khsx trên Supabase dùng cột camelCase và không có cột daAn -> lọc bỏ trước khi upsert
  const { daAn: _daAn, ...dbItem } = item;
  supabaseUpsertRaw("khsx", dbItem, "id").catch((error) => console.error("[KHSX] Supabase upsert error:", error));
}

export function KHSXProvider({ children }: { children: ReactNode }) {
  const [khsx, setKHSX] = useState<KHSX[]>(loadData);

  useEffect(() => {
    const localData = loadData();
    setKHSX(localData);

    if (!isSupabaseEnabled) return;

    let active = true;
    let channel: any;
    let authSub: (() => void) | null = null;
    let lastSync = 0;

    const refreshFromSupabase = async (force = false) => {
      const now = Date.now();
      if (!force && now - lastSync < 2000) return;
      lastSync = now;
      try {
        const remote = await supabaseFetchAllRaw<any>("khsx", "created_at", false);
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

        const remoteCodes = new Set(normalized.map((r: any) => r.maSP || r.id));
        const merged = applyLocalFlags([
          ...normalized,
          ...DEFAULT_KHSX.filter(d => !remoteCodes.has(d.maSP) && !remoteCodes.has(d.id))
        ] as KHSX[]);

        saveData(merged);
        setKHSX(merged);
      } catch (err) {
        console.error("Lỗi fetch khsx:", err);
      }
    };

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
    const pollTimer = setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState === "visible" && active) {
        void refreshFromSupabase(false);
      }
    }, 12000);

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
                    daAn: Boolean(hiddenIds.has(item.id) || prevItem?.daAn),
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
          .subscribe((status) => {
            if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
              void refreshFromSupabase(false);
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
    if (created.daAn) {
      updateIdSet(HIDDEN_STORAGE_KEY, [created.id], []);
    }
    
    setKHSX((prev) => {
      const nextLocal = [created, ...prev];
      saveData(nextLocal);
      return nextLocal;
    });
    
    persist(created);
    logWorkflow(user, "create", created.maKHSX, created.id);
    return created;
  }, []);

  const suaKHSX = useCallback((id: string, patch: Partial<KHSX>, user: AppUser | null) => {
    if (patch.daAn !== undefined) {
      updateIdSet(HIDDEN_STORAGE_KEY, patch.daAn ? [id] : [], patch.daAn ? [] : [id]);
    }
    setKHSX((prev) => {
      const next = prev.map((item) => {
        if (item.id !== id) return item;
        const updated = { ...item, ...patch };
        persist(updated);
        return updated;
      });
      saveData(next);
      return next;
    });
    logWorkflow(user, "update", `KHSX ${id}`, id, { newValue: patch });
  }, []);

  const anNhieuKHSX = useCallback(async (ids: string[], an: boolean, user: AppUser | null) => {
    const uniqueIds = Array.from(new Set(ids)).filter(Boolean);
    if (uniqueIds.length === 0) return;

    updateIdSet(HIDDEN_STORAGE_KEY, an ? uniqueIds : [], an ? [] : uniqueIds);
    const idSet = new Set(uniqueIds);
    setKHSX((prev) => {
      const next = prev.map((item) => (idSet.has(item.id) ? { ...item, daAn: an } : item));
      saveData(next);
      return next;
    });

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

    updateIdSet(DELETED_STORAGE_KEY, uniqueIds, []);
    updateIdSet(HIDDEN_STORAGE_KEY, [], uniqueIds);
    const idSet = new Set(uniqueIds);

    setKHSX((prev) => {
      const next = prev.filter((item) => !idSet.has(item.id));
      saveData(next);
      return next;
    });

    if (isSupabaseEnabled) {
      const { supabase } = await import("@/lib/supabase/client");
      if (supabase) {
        const { error } = await supabase.from("khsx").delete().in("id", uniqueIds);
        if (error) {
          console.warn("[KHSX] Lỗi xóa hàng loạt trên Supabase:", error.message);
        }
      }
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
    updateIdSet(DELETED_STORAGE_KEY, [id], []);
    updateIdSet(HIDDEN_STORAGE_KEY, [], [id]);
    setKHSX((prev) => {
      const next = prev.filter((item) => item.id !== id);
      saveData(next);
      return next;
    });
    if (isSupabaseEnabled) supabaseDelete("khsx", id).catch(console.error);
    logWorkflow(user, "delete", `KHSX ${id}`, id);
  }, []);

  const capNhatTienDo = useCallback((id: string, value: number, user: AppUser | null) => {
    setKHSX((prev) => {
      const next = prev.map((item) => {
        if (item.id !== id) return item;
        const daHoanThanh = Math.min(Math.max(value, 0), item.soLuong);
        const trangThai: TrangThaiKHSX = daHoanThanh >= item.soLuong ? "Hoàn thành" : daHoanThanh > 0 ? "Đang SX" : item.trangThai;
        const updated = { ...item, daHoanThanh, trangThai };
        persist(updated);
        return updated;
      });
      saveData(next);
      return next;
    });
    logWorkflow(user, "update", `Tiến độ KHSX ${id}`, id, { newValue: { value } });
  }, []);

  const batDauSX = useCallback((id: string, user: AppUser | null) => suaKHSX(id, { trangThai: "Đang SX" }, user), [suaKHSX]);
  const hoanThanh = useCallback((id: string, user: AppUser | null) => {
    setKHSX((prev) => {
      const next = prev.map((item) => {
        if (item.id !== id) return item;
        const updated: KHSX = { ...item, trangThai: "Hoàn thành", daHoanThanh: item.soLuong };
        persist(updated);
        return updated;
      });
      saveData(next);
      return next;
    });
  }, []);
  const reset = useCallback(() => {
    saveIdSet(HIDDEN_STORAGE_KEY, new Set());
    saveIdSet(DELETED_STORAGE_KEY, new Set());
    setKHSX(prev => { prev.forEach(k => { if (isSupabaseEnabled) supabaseDelete("khsx", k.id); }); return []; });
    saveData([]);
  }, []);

  return <Ctx.Provider value={{ khsx, themKHSX, suaKHSX, xoaKHSX, anNhieuKHSX, xoaNhieuKHSX, capNhatTienDo, batDauSX, hoanThanh, reset }}>{children}</Ctx.Provider>;
}

export function useKHSX() {
  const value = useContext(Ctx);
  if (!value) throw new Error("useKHSX must be used within KHSXProvider");
  return value;
}

