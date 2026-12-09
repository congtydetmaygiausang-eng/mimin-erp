"use client";

import { createContext, useContext, useEffect, useState, useCallback, ReactNode } from "react";
import { useSupabaseRealtime } from "@/lib/supabase/sync-helper";
import {
  supabase,
  isSupabaseEnabled,
  enqueueSupabaseRead,
  markSupabaseFailure,
  recordSupabaseSuccess,
} from "@/lib/supabase/client";
import { NCCS } from "@/lib/data/real-data";
import {
  buildNhaCungCapWritePayload,
  fromDBNhaCungCap,
  isSupplierDBRow,
  isUuidString,
  normalizeNccStatus,
  type LoaiNccSanXuatVai,
  type NhaCungCapModel,
} from "./nha-cung-cap-utils";

export {
  fromDBNhaCungCap,
  buildNhaCungCapWritePayload as toDBNhaCungCap,
  type LoaiNccSanXuatVai,
  type NhaCungCapModel,
};

export function thuocNhomSanXuatVai(ncc: NhaCungCapModel, nhom: LoaiNccSanXuatVai): boolean {
  const source = [ncc.loai, ...(ncc.danh_muc_chi_tiet || [])]
    .join(" ")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  if (nhom === "soi") return source.includes("soi");
  if (nhom === "det") return source.includes("det");
  return source.includes("nhuom");
}

type NhanCungCapContextType = {
  list: NhaCungCapModel[];
  themNCC: (ncc: NhaCungCapModel) => Promise<boolean>;
  suaNCC: (ncc: NhaCungCapModel, prevMa?: string) => Promise<boolean>;
  xoaNCC: (ma_ncc: string) => Promise<boolean>;
  loading: boolean;
};

const Ctx = createContext<NhanCungCapContextType | null>(null);
const STORAGE_KEY = "mimin_nha_cung_cap_v1";
const DELETED_STORAGE_KEY = "mimin_nha_cung_cap_deleted_v1";

function readDeletedCache(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(DELETED_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.map((c) => String(c || "").trim().toUpperCase()).filter(Boolean)
      : [];
  } catch {
    return [];
  }
}

function writeDeletedCache(codes: Iterable<string>) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(DELETED_STORAGE_KEY, JSON.stringify(Array.from(new Set(codes))));
  } catch {}
}

// Default seed data (fallback only when DB is unreachable and local cache is empty)
const DEFAULT_SEED: NhaCungCapModel[] = NCCS.map((n, i) => ({
  id: `NCC-${String(i + 1).padStart(3, "0")}`,
  stt: 101 + i,
  ma_ncc: `NCC-${String(i + 1).padStart(3, "0")}`,
  ten_ncc: n.ten,
  loai: n.vaiTro,
  sdt: `090${(1000000 + i * 12345).toString().slice(0, 7)}`,
  email: `ncc${i + 1}@${n.ten.toLowerCase().split(" ")[0] || "vendor"}.vn`,
  dia_chi: i % 2 === 0 ? "Quận 12, TP.HCM" : "Hóc Môn, TP.HCM",
  mst: `0312${String(456789 + i * 13).slice(0, 6)}`,
  cong_no: 0,
  don_gia: n.donGia || "",
  ghi_chu: `Hợp tác từ 2020. Rating:${4 + (i % 2) * 0.5}`,
  trang_thai: "Đang hợp tác",
  rating: 4 + (i % 2) * 0.5,
  danh_muc_chi_tiet: [],
}));

export function NhaCungCapProvider({ children }: { children: ReactNode }) {
  const [list, setList] = useState<NhaCungCapModel[]>(() => {
    if (typeof window === "undefined") return [];
    try {
      const deletedSet = new Set(readDeletedCache());
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed.filter(
            (x: NhaCungCapModel) =>
              normalizeNccStatus(x.trang_thai) !== "da_xoa" &&
              !deletedSet.has(String(x.ma_ncc || "").trim().toUpperCase())
          );
        }
      }
    } catch {}
    return [];
  });
  const [loading, setLoading] = useState(() => {
    if (typeof window === "undefined") return true;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) return false;
      }
    } catch {}
    return true;
  });

  const fetchSupabase = useCallback(async () => {
    const cachedDeleted = readDeletedCache();
    const deletedSet = new Set(cachedDeleted);

    if (!isSupabaseEnabled || !supabase) {
      setList((prev) => {
        const base = prev.length > 0 ? prev : DEFAULT_SEED;
        const active = base.filter(
          (x) =>
            normalizeNccStatus(x.trang_thai) !== "da_xoa" &&
            !deletedSet.has(String(x.ma_ncc || "").trim().toUpperCase())
        );
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(active));
        } catch {}
        return active;
      });
      setLoading(false);
      return;
    }

    try {
      const client = supabase;
      const { data, error } = await enqueueSupabaseRead(async () => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 5000);
        try {
          const out = await client
            .from("nha_cung_cap")
            .select("*")
            .order("stt", { ascending: true })
            .order("created_at", { ascending: true })
            .abortSignal(controller.signal);
          if (!out.error) recordSupabaseSuccess();
          return out;
        } catch (e) {
          markSupabaseFailure();
          throw e;
        } finally {
          clearTimeout(timer);
        }
      });
      if (error) throw error;

      const rows = (data || []) as any[];
      const supplierRows = rows.filter(isSupplierDBRow);

      if (supplierRows.length > 0) {
        const nextDeleted = new Set<string>(deletedSet);
        const mapped: NhaCungCapModel[] = [];

        for (const row of supplierRows) {
          const maKey = String(row.ma_ncc || "").trim().toUpperCase();
          if (!maKey) continue;
          if (normalizeNccStatus(row.trang_thai) === "da_xoa") {
            nextDeleted.add(maKey);
            continue;
          }
          if (nextDeleted.has(maKey) && row.updated_at) {
            nextDeleted.delete(maKey);
          }
          mapped.push(fromDBNhaCungCap(row));
        }

        writeDeletedCache(nextDeleted);
        setList(mapped);
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(mapped));
        } catch {}
      } else {
        const activeSeed = DEFAULT_SEED.filter(
          (x) => !deletedSet.has(x.ma_ncc.trim().toUpperCase())
        );
        setList(activeSeed);
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(activeSeed));
        } catch {}
      }
    } catch (err) {
      console.warn("[NCCStore] Không tải được danh sách từ Supabase, dùng cache local:", err);
      setList((prev) => {
        if (prev.length > 0) return prev;
        return DEFAULT_SEED.filter((x) => !deletedSet.has(x.ma_ncc.trim().toUpperCase()));
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchSupabase();
  }, [fetchSupabase]);

  useSupabaseRealtime("nha_cung_cap", fetchSupabase);

  const themNCC = useCallback(async (ncc: NhaCungCapModel) => {
    const cleanMa = (ncc.ma_ncc || "").trim();
    const cleanTen = (ncc.ten_ncc || "").trim();
    if (!cleanMa || !cleanTen) return false;

    let savedNCC: NhaCungCapModel = { ...ncc, ma_ncc: cleanMa, ten_ncc: cleanTen };
    if (isSupabaseEnabled && supabase) {
      try {
        const dbPayload = buildNhaCungCapWritePayload(savedNCC);
        const { data, error } = await supabase
          .from("nha_cung_cap")
          .upsert(dbPayload, { onConflict: "ma_ncc" })
          .select("*")
          .single();
        if (error) throw error;
        savedNCC = fromDBNhaCungCap(data);
      } catch (err) {
        console.error("[NCC] Không tạo được nhà cung cấp trên Supabase:", err);
        return false;
      }
    }

    const nextDeleted = readDeletedCache().filter((c) => c !== cleanMa.toUpperCase());
    writeDeletedCache(nextDeleted);

    setList((prev) => {
      const filtered = prev.filter((x) => x.ma_ncc.toUpperCase() !== cleanMa.toUpperCase());
      const newList = [...filtered, savedNCC];
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(newList));
      } catch {}
      return newList;
    });
    return true;
  }, []);

  const suaNCC = useCallback(
    async (ncc: NhaCungCapModel, prevMa?: string) => {
      const cleanMa = (ncc.ma_ncc || "").trim();
      const targetMa = (prevMa || cleanMa).trim();
      const cleanTen = (ncc.ten_ncc || "").trim();
      if (!cleanMa || !cleanTen) return false;

      const existing = list.find(
        (x) => x.ma_ncc.trim().toUpperCase() === targetMa.toUpperCase()
      );
      const targetUuid = isUuidString(ncc.id)
        ? ncc.id.trim()
        : isUuidString(existing?.id)
          ? existing!.id.trim()
          : "";

      let savedNCC: NhaCungCapModel = {
        ...ncc,
        id: targetUuid || ncc.id || cleanMa,
        stt: ncc.stt ?? existing?.stt,
        ma_ncc: cleanMa,
        ten_ncc: cleanTen,
      };

      if (isSupabaseEnabled && supabase) {
        try {
          const dbPayload = buildNhaCungCapWritePayload(savedNCC, {
            existingStt: existing?.stt,
          });
          let savedRow: any = null;

          if (targetUuid) {
            const { data, error } = await supabase
              .from("nha_cung_cap")
              .update(dbPayload)
              .eq("id", targetUuid)
              .select("*")
              .maybeSingle();
            if (error) {
              console.error("[NCC] Lỗi cập nhật đối tác theo id:", error.message, error.details);
              return false;
            }
            savedRow = data;
          }

          if (!savedRow) {
            const { data, error } = await supabase
              .from("nha_cung_cap")
              .update(dbPayload)
              .eq("ma_ncc", targetMa)
              .select("*")
              .maybeSingle();
            if (error) {
              console.error("[NCC] Lỗi cập nhật đối tác theo ma_ncc:", error.message, error.details);
              return false;
            }
            savedRow = data;
          }

          if (!savedRow && targetMa.toUpperCase() === cleanMa.toUpperCase()) {
            const { data, error } = await supabase
              .from("nha_cung_cap")
              .upsert(dbPayload, { onConflict: "ma_ncc" })
              .select("*")
              .single();
            if (error) {
              console.error("[NCC] Lỗi upsert đối tác:", error.message, error.details);
              return false;
            }
            savedRow = data;
          }

          if (!savedRow) return false;
          savedNCC = fromDBNhaCungCap(savedRow);
        } catch (err) {
          console.error("[NCC] Exception suaNCC:", err);
          return false;
        }
      }

      if (targetMa.toUpperCase() !== cleanMa.toUpperCase()) {
        const nextDeleted = readDeletedCache().filter((c) => c !== cleanMa.toUpperCase());
        writeDeletedCache(nextDeleted);
      }

      setList((prev) => {
        const exists = prev.some(
          (x) => x.ma_ncc.trim().toUpperCase() === targetMa.toUpperCase()
        );
        const newList = exists
          ? prev.map((x) =>
              x.ma_ncc.trim().toUpperCase() === targetMa.toUpperCase() ? savedNCC : x
            )
          : [...prev, savedNCC];
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(newList));
        } catch {}
        return newList;
      });
      return true;
    },
    [list]
  );

  const xoaNCC = useCallback(
    async (ma_ncc: string) => {
      const cleanMa = (ma_ncc || "").trim();
      const upperMa = cleanMa.toUpperCase();
      if (!cleanMa) return false;

      const targetItem = list.find((x) => x.ma_ncc.trim().toUpperCase() === upperMa);

      if (isSupabaseEnabled && supabase) {
        try {
          const deleteQuery = isUuidString(targetItem?.id)
            ? supabase.from("nha_cung_cap").delete().eq("id", targetItem!.id)
            : supabase.from("nha_cung_cap").delete().eq("ma_ncc", cleanMa);

          const { error } = await deleteQuery;
          if (error) {
            const isForeignKey =
              error.code === "23503" || error.message.toLowerCase().includes("foreign key");
            if (isForeignKey && targetItem) {
              const tombstone = buildNhaCungCapWritePayload(targetItem, {
                existingStt: targetItem.stt,
                forceStatus: "da_xoa",
              });
              const { error: softErr } = await supabase
                .from("nha_cung_cap")
                .upsert(tombstone, { onConflict: "ma_ncc" });
              if (softErr) {
                console.error("[NCC] Lỗi xóa mềm NCC:", softErr.message, softErr.details);
                return false;
              }
            } else {
              console.error("[NCC] Lỗi xóa NCC trên Supabase:", error.message, error.details);
              return false;
            }
          }
        } catch (err) {
          console.error("[NCC] Exception xoaNCC:", err);
          return false;
        }
      }

      const nextDeleted = Array.from(new Set([...readDeletedCache(), upperMa]));
      writeDeletedCache(nextDeleted);

      setList((prev) => {
        const newList = prev.filter((x) => x.ma_ncc.trim().toUpperCase() !== upperMa);
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(newList));
        } catch {}
        return newList;
      });
      return true;
    },
    [list]
  );

  return (
    <Ctx.Provider value={{ list, themNCC, suaNCC, xoaNCC, loading }}>
      {children}
    </Ctx.Provider>
  );
}

export function useNhaCungCap() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useNhaCungCap must be used within NhaCungCapProvider");
  return ctx;
}
