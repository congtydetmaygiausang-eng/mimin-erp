"use client";

import { createContext, useContext, useEffect, useState, useCallback, ReactNode } from "react";
import { useSupabaseRealtime } from "@/lib/supabase/sync-helper";
import { supabase, isSupabaseEnabled, enqueueSupabaseRead, markSupabaseFailure, recordSupabaseSuccess } from "@/lib/supabase/client";
import { DOI_TAC_GIA_CONG, type DoiTacGiaCong } from "@/lib/doi-tac-gia-cong";
import { mergeOutsourcePartners } from "@/lib/assignee-search";

export type DoiTacDBModel = {
  id?: string;
  stt: number;
  ma_ncc: string;
  ten_ncc: string;
  loai: string;
  chuyen_mon?: string;
  dia_chi?: string;
  sdt?: string;
  email?: string;
  nguoi_lh?: string;
  so_tai_khoan?: string;
  ngan_hang?: string;
  ma_so_thue?: string;
  cccd?: string;
  cccd_ngay_cap?: string;
  ghi_chu?: string;
  trang_thai?: string;
  cong_no?: number;
  han_muc?: number;
  rating?: number;
  danh_muc_chi_tiet?: string[];
  // Optional extended columns (written only when schema supports them)
  da_thanh_toan?: number;
  ngay_hop_tac?: string;
  thoi_han_thanh_toan?: number;
  phuong_thuc_tt?: string;
  avatar_url?: string;
};

type PartnerExtras = Pick<
  DoiTacGiaCong,
  "avatar" | "daThanhToan" | "conLai" | "ngayHopTac" | "thoiHanThanhToan" | "phuongThucTT"
>;

const STORAGE_KEY = "mimin_doi_tac_v1";
const DELETED_STORAGE_KEY = "mimin_doi_tac_deleted_v1";
const EXTRAS_STORAGE_KEY = "mimin_doi_tac_extras_v1";

const STATIC_CODE_SET = new Set(DOI_TAC_GIA_CONG.map((d) => d.ma.toUpperCase()));

export function isOutsourcePartnerDBRow(row: { ma_ncc?: string; loai?: string }): boolean {
  const ma = (row.ma_ncc || "").trim().toUpperCase();
  if (!ma) return false;
  if (ma.startsWith("NCC-")) return false;
  const loai = (row.loai || "").trim().toLowerCase();
  return (
    ma.startsWith("GC-") ||
    loai === "doi_tac_gia_cong" ||
    loai.includes("gia_cong") ||
    loai.includes("in_thêu") ||
    loai.includes("in_theu") ||
    loai.includes("may_")
  );
}

function normalizeDBStatus(raw?: string): DoiTacGiaCong["trangThai"] | "da_xoa" {
  const v = (raw || "").trim().toLowerCase();
  if (v === "da_xoa") return "da_xoa";
  if (v === "ngung_hop_tac" || v === "ngừng hợp tác" || v === "ngừng") return "ngung_hop_tac";
  if (v === "dang_hop_tac" || v === "đang hợp tác" || v === "") return "dang_hop_tac";
  return "dang_hop_tac";
}

function readDeletedCache(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(DELETED_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map((c) => String(c).trim().toUpperCase()).filter(Boolean) : [];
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

function readExtrasCache(): Record<string, PartnerExtras> {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(EXTRAS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function savePartnerExtras(ui: DoiTacGiaCong) {
  if (typeof window === "undefined") return;
  try {
    const key = ui.ma.trim().toUpperCase();
    const current = readExtrasCache();
    current[key] = {
      avatar: ui.avatar,
      daThanhToan: ui.daThanhToan ?? 0,
      conLai: ui.conLai ?? ((ui.congNo || 0) - (ui.daThanhToan || 0)),
      ngayHopTac: ui.ngayHopTac,
      thoiHanThanhToan: ui.thoiHanThanhToan ?? 30,
      phuongThucTT: ui.phuongThucTT ?? "Chuyển khoản",
    };
    localStorage.setItem(EXTRAS_STORAGE_KEY, JSON.stringify(current));
  } catch {}
}

function deletePartnerExtras(ma: string) {
  if (typeof window === "undefined") return;
  try {
    const current = readExtrasCache();
    delete current[ma.trim().toUpperCase()];
    localStorage.setItem(EXTRAS_STORAGE_KEY, JSON.stringify(current));
  } catch {}
}

function mapToDB(
  ui: DoiTacGiaCong,
  options?: { existingLoai?: string; fallbackStt?: number; includeExtendedCols?: boolean; forceStatus?: string }
): DoiTacDBModel {
  const sttVal =
    Number.isFinite(Number(ui.stt)) && Number(ui.stt) > 0
      ? Number(ui.stt)
      : (options?.fallbackStt ?? 99);

  const payload: DoiTacDBModel = {
    stt: sttVal,
    ma_ncc: (ui.ma || "").trim(),
    ten_ncc: (ui.tenDonVi || "").trim(),
    loai: options?.existingLoai || "doi_tac_gia_cong",
    chuyen_mon: ui.chuyenMon || "May áo tròn",
    dia_chi: ui.diaChi ?? "",
    sdt: ui.sdt ?? "",
    email: ui.email ?? "",
    nguoi_lh: ui.nguoiLienHe ?? "",
    so_tai_khoan: ui.soTaiKhoan ?? "",
    ngan_hang: ui.nganHang ?? "",
    ma_so_thue: ui.maSoThue ?? "",
    cccd: ui.cccd ?? "",
    cccd_ngay_cap: ui.cccdNgayCap ?? "",
    ghi_chu: ui.ghiChu ?? "",
    trang_thai: options?.forceStatus || (ui.trangThai === "ngung_hop_tac" ? "ngung_hop_tac" : "dang_hop_tac"),
    cong_no: Number(ui.congNo) || 0,
    han_muc: Number(ui.hanMucNo) || 0,
    rating: Number(ui.rating) || 4.0,
    danh_muc_chi_tiet: Array.isArray(ui.chuyenMonChiTiet) ? ui.chuyenMonChiTiet : [],
  };

  if (options?.includeExtendedCols) {
    payload.da_thanh_toan = Number(ui.daThanhToan) || 0;
    payload.ngay_hop_tac = ui.ngayHopTac || "";
    payload.thoi_han_thanh_toan = Number(ui.thoiHanThanhToan) || 30;
    payload.phuong_thuc_tt = ui.phuongThucTT || "Chuyển khoản";
    payload.avatar_url = ui.avatar || "";
  }

  return payload;
}

function mapToUI(db: any, index: number, extrasMap?: Record<string, PartnerExtras>): DoiTacGiaCong {
  const ma = (db.ma_ncc || "").trim();
  const extra = extrasMap?.[ma.toUpperCase()];
  const congNo = Number(db.cong_no) || 0;
  const daThanhToan = db.da_thanh_toan !== undefined && db.da_thanh_toan !== null
    ? Number(db.da_thanh_toan) || 0
    : (extra?.daThanhToan ?? 0);
  const status = normalizeDBStatus(db.trang_thai);

  return {
    stt: Number.isFinite(Number(db.stt)) && Number(db.stt) > 0 ? Number(db.stt) : index + 1,
    ma,
    tenDonVi: db.ten_ncc || "",
    nguoiLienHe: db.nguoi_lh ?? "",
    sdt: db.sdt ?? "",
    email: db.email ?? "",
    diaChi: db.dia_chi ?? "",
    boPhan: "Sản xuất",
    chucVu: "Đối tác gia công",
    loaiDoiTuong: "doi_tac_gia_cong",
    trangThai: (status === "da_xoa" ? "ngung_hop_tac" : status),
    ghiChu: db.ghi_chu ?? "",
    chuyenMon: (db.chuyen_mon || db.loai || "May áo tròn") as DoiTacGiaCong["chuyenMon"],
    soTaiKhoan: db.so_tai_khoan ?? "",
    nganHang: db.ngan_hang ?? "",
    maSoThue: db.ma_so_thue ?? "",
    cccd: db.cccd ?? "",
    cccdNgayCap: db.cccd_ngay_cap ?? "",
    congNo,
    daThanhToan,
    conLai: congNo - daThanhToan,
    hanMucNo: Number(db.han_muc) || 0,
    ngayHopTac: db.ngay_hop_tac || extra?.ngayHopTac,
    thoiHanThanhToan: db.thoi_han_thanh_toan ?? extra?.thoiHanThanhToan ?? 30,
    phuongThucTT: (db.phuong_thuc_tt || extra?.phuongThucTT || "Chuyển khoản") as DoiTacGiaCong["phuongThucTT"],
    rating: Number(db.rating) || 4.0,
    chuyenMonChiTiet: Array.isArray(db.danh_muc_chi_tiet)
      ? db.danh_muc_chi_tiet
      : Array.isArray(db.chuyen_mon_chi_tiet)
        ? db.chuyen_mon_chi_tiet
        : [],
    avatar: db.avatar_url || extra?.avatar || "",
  };
}

type DoiTacContextType = {
  list: DoiTacGiaCong[];
  deletedCodes: string[];
  themDoiTac: (dt: DoiTacGiaCong) => Promise<boolean>;
  suaDoiTac: (dt: DoiTacGiaCong, prevMa?: string) => Promise<boolean>;
  xoaDoiTac: (ma: string) => Promise<boolean>;
  loading: boolean;
};

const Ctx = createContext<DoiTacContextType | null>(null);

export function DoiTacProvider({ children }: { children: ReactNode }) {
  const [list, setList] = useState<DoiTacGiaCong[]>([]);
  const [deletedCodes, setDeletedCodes] = useState<string[]>([]);
  const [dbLoaiByMa, setDbLoaiByMa] = useState<Record<string, string>>({});
  const [hasExtendedCols, setHasExtendedCols] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const cachedDeleted = readDeletedCache();
    setDeletedCodes(cachedDeleted);
    const extrasMap = readExtrasCache();
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const withExtras = (parsed as DoiTacGiaCong[]).map((item) => {
            const ex = extrasMap[(item.ma || "").toUpperCase()];
            return ex ? { ...item, ...ex, conLai: (item.congNo || 0) - (ex.daThanhToan ?? item.daThanhToan ?? 0) } : item;
          });
          setList(mergeOutsourcePartners(withExtras, DOI_TAC_GIA_CONG, cachedDeleted));
        }
      }
    } catch {}
  }, []);

  const fetchSupabase = useCallback(async () => {
    const cachedDeleted = readDeletedCache();
    const extrasMap = readExtrasCache();

    if (!isSupabaseEnabled || !supabase) {
      setList((prev) => {
        const base = prev.length > 0 ? prev : DOI_TAC_GIA_CONG;
        const merged = mergeOutsourcePartners(base, DOI_TAC_GIA_CONG, cachedDeleted);
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
        } catch {}
        return merged;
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

      const allRows = (data || []) as any[];
      const gcRows = allRows.filter(isOutsourcePartnerDBRow);

      if (gcRows.length > 0 && "da_thanh_toan" in gcRows[0]) {
        setHasExtendedCols(true);
      }

      const nextLoaiMap: Record<string, string> = {};
      const nextDeleted = new Set<string>(cachedDeleted);
      const activeLive: DoiTacGiaCong[] = [];

      gcRows.forEach((row, idx) => {
        const maKey = (row.ma_ncc || "").trim().toUpperCase();
        if (maKey && row.loai) {
          nextLoaiMap[maKey] = row.loai;
        }
        if (normalizeDBStatus(row.trang_thai) === "da_xoa") {
          if (maKey) nextDeleted.add(maKey);
          return;
        }
        // If row exists in DB with active status, clear stale local tombstone
        if (maKey && nextDeleted.has(maKey) && row.updated_at) {
          nextDeleted.delete(maKey);
        }
        activeLive.push(mapToUI(row, idx, extrasMap));
      });

      const deletedArr = Array.from(nextDeleted);
      setDbLoaiByMa(nextLoaiMap);
      setDeletedCodes(deletedArr);
      writeDeletedCache(deletedArr);

      const merged = mergeOutsourcePartners(activeLive, DOI_TAC_GIA_CONG, deletedArr);
      setList(merged);
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
      } catch {}
    } catch (err) {
      console.warn("[DoiTacStore] Không tải được danh sách từ Supabase, dùng cache local:", err);
      setList((prev) => {
        if (prev.length > 0) return prev;
        return mergeOutsourcePartners([], DOI_TAC_GIA_CONG, cachedDeleted);
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSupabase();
  }, [fetchSupabase]);

  useSupabaseRealtime("nha_cung_cap", fetchSupabase);

  const themDoiTac = useCallback(async (dt: DoiTacGiaCong) => {
    const cleanMa = (dt.ma || "").trim();
    if (!cleanMa || !(dt.tenDonVi || "").trim()) return false;

    const maxStt = list.reduce((m, x) => Math.max(m, Number(x.stt) || 0), 0);
    const nextItem: DoiTacGiaCong = {
      ...dt,
      ma: cleanMa,
      stt: Number.isFinite(Number(dt.stt)) && Number(dt.stt) > 0 ? Number(dt.stt) : maxStt + 1,
      loaiDoiTuong: "doi_tac_gia_cong",
      boPhan: dt.boPhan || "Sản xuất",
      chucVu: dt.chucVu || "Đối tác gia công",
    };

    if (isSupabaseEnabled && supabase) {
      try {
        const dbPayload = mapToDB(nextItem, {
          fallbackStt: nextItem.stt,
          includeExtendedCols: hasExtendedCols,
        });
        const { data, error } = await supabase
          .from("nha_cung_cap")
          .upsert(dbPayload, { onConflict: "ma_ncc" })
          .select("*")
          .single();
        if (error) {
          console.error("[DoiTacStore] Lỗi thêm đối tác lên Supabase:", error.message, error.details);
          return false;
        }
        savePartnerExtras(nextItem);
        const savedUI = mapToUI(data, nextItem.stt - 1, readExtrasCache());
        setDeletedCodes((prev) => {
          const next = prev.filter((c) => c !== cleanMa.toUpperCase());
          writeDeletedCache(next);
          return next;
        });
        setList((prev) => {
          const filtered = prev.filter((x) => x.ma.toUpperCase() !== cleanMa.toUpperCase());
          const newList = [...filtered, savedUI].sort((a, b) => (a.stt ?? 999) - (b.stt ?? 999));
          try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(newList));
          } catch {}
          return newList;
        });
        return true;
      } catch (err) {
        console.error("[DoiTacStore] Exception themDoiTac:", err);
        return false;
      }
    }

    savePartnerExtras(nextItem);
    setList((prev) => {
      const newList = [...prev, nextItem];
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(newList));
      } catch {}
      return newList;
    });
    return true;
  }, [hasExtendedCols, list]);

  const suaDoiTac = useCallback(async (dt: DoiTacGiaCong, prevMa?: string) => {
    const cleanMa = (dt.ma || "").trim();
    const targetMa = (prevMa || cleanMa).trim();
    if (!cleanMa || !(dt.tenDonVi || "").trim()) return false;

    const existingItem = list.find((x) => x.ma.toUpperCase() === targetMa.toUpperCase());
    const fallbackStt = existingItem?.stt || list.length + 1;
    const updatedItem: DoiTacGiaCong = {
      ...dt,
      ma: cleanMa,
      stt: Number.isFinite(Number(dt.stt)) && Number(dt.stt) > 0 ? Number(dt.stt) : fallbackStt,
    };

    if (isSupabaseEnabled && supabase) {
      try {
        const existingLoai = dbLoaiByMa[targetMa.toUpperCase()] || "doi_tac_gia_cong";
        const dbPayload = mapToDB(updatedItem, {
          existingLoai,
          fallbackStt,
          includeExtendedCols: hasExtendedCols,
        });

        let savedRow: any = null;
        if (targetMa.toUpperCase() !== cleanMa.toUpperCase()) {
          // Code changed: update matching old ma_ncc if present, otherwise upsert new
          const { data: existingDB } = await supabase
            .from("nha_cung_cap")
            .select("id")
            .eq("ma_ncc", targetMa)
            .maybeSingle();

          if (existingDB?.id) {
            const { data, error } = await supabase
              .from("nha_cung_cap")
              .update(dbPayload)
              .eq("id", existingDB.id)
              .select("*")
              .single();
            if (error) {
              console.error("[DoiTacStore] Lỗi đổi mã & cập nhật đối tác:", error.message);
              return false;
            }
            savedRow = data;
          } else {
            const { data, error } = await supabase
              .from("nha_cung_cap")
              .upsert(dbPayload, { onConflict: "ma_ncc" })
              .select("*")
              .single();
            if (error) {
              console.error("[DoiTacStore] Lỗi upsert đối tác:", error.message);
              return false;
            }
            savedRow = data;
          }
          deletePartnerExtras(targetMa);
        } else {
          const { data, error } = await supabase
            .from("nha_cung_cap")
            .upsert(dbPayload, { onConflict: "ma_ncc" })
            .select("*")
            .single();
          if (error) {
            console.error("[DoiTacStore] Lỗi cập nhật đối tác lên Supabase:", error.message, error.details);
            return false;
          }
          savedRow = data;
        }

        savePartnerExtras(updatedItem);
        const savedUI = mapToUI(savedRow, (updatedItem.stt || 1) - 1, readExtrasCache());
        setList((prev) => {
          const exists = prev.some((x) => x.ma.toUpperCase() === targetMa.toUpperCase());
          const newList = exists
            ? prev.map((x) => (x.ma.toUpperCase() === targetMa.toUpperCase() ? savedUI : x))
            : [...prev, savedUI];
          const sorted = newList.sort((a, b) => (a.stt ?? 999) - (b.stt ?? 999));
          try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(sorted));
          } catch {}
          return sorted;
        });
        return true;
      } catch (err) {
        console.error("[DoiTacStore] Exception suaDoiTac:", err);
        return false;
      }
    }

    savePartnerExtras(updatedItem);
    setList((prev) => {
      const newList = prev.map((x) => (x.ma.toUpperCase() === targetMa.toUpperCase() ? updatedItem : x));
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(newList));
      } catch {}
      return newList;
    });
    return true;
  }, [dbLoaiByMa, hasExtendedCols, list]);

  const xoaDoiTac = useCallback(async (ma: string) => {
    const cleanMa = (ma || "").trim();
    const upperMa = cleanMa.toUpperCase();
    if (!cleanMa) return false;

    const targetItem =
      list.find((x) => x.ma.toUpperCase() === upperMa) ||
      DOI_TAC_GIA_CONG.find((x) => x.ma.toUpperCase() === upperMa);

    const isStaticPartner = STATIC_CODE_SET.has(upperMa);

    if (isSupabaseEnabled && supabase) {
      try {
        if (isStaticPartner && targetItem) {
          // Soft-delete built-in partners on Supabase so they never resurrect on F5 / across browsers
          const tombstonePayload = mapToDB(targetItem, {
            existingLoai: dbLoaiByMa[upperMa] || "doi_tac_gia_cong",
            fallbackStt: targetItem.stt || 99,
            includeExtendedCols: hasExtendedCols,
            forceStatus: "da_xoa",
          });
          const { error } = await supabase
            .from("nha_cung_cap")
            .upsert(tombstonePayload, { onConflict: "ma_ncc" });
          if (error) {
            console.error("[DoiTacStore] Lỗi xóa mềm đối tác mặc định trên Supabase:", error.message);
            return false;
          }
        } else {
          const { error } = await supabase
            .from("nha_cung_cap")
            .delete()
            .eq("ma_ncc", cleanMa);
          if (error) {
            // If referenced by historical foreign key, soft-delete instead
            if (targetItem && (error.code === "23503" || error.message.toLowerCase().includes("foreign key"))) {
              const tombstonePayload = mapToDB(targetItem, {
                existingLoai: dbLoaiByMa[upperMa] || "doi_tac_gia_cong",
                fallbackStt: targetItem.stt || 99,
                includeExtendedCols: hasExtendedCols,
                forceStatus: "da_xoa",
              });
              const { error: softErr } = await supabase
                .from("nha_cung_cap")
                .upsert(tombstonePayload, { onConflict: "ma_ncc" });
              if (softErr) {
                console.error("[DoiTacStore] Lỗi xóa đối tác:", softErr.message);
                return false;
              }
            } else {
              console.error("[DoiTacStore] Lỗi xóa đối tác trên Supabase:", error.message);
              return false;
            }
          }
        }
      } catch (err) {
        console.error("[DoiTacStore] Exception xoaDoiTac:", err);
        return false;
      }
    }

    deletePartnerExtras(cleanMa);
    setDeletedCodes((prev) => {
      const next = Array.from(new Set([...prev, upperMa]));
      writeDeletedCache(next);
      return next;
    });
    setList((prev) => {
      const newList = prev.filter((x) => x.ma.toUpperCase() !== upperMa);
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(newList));
      } catch {}
      return newList;
    });
    return true;
  }, [dbLoaiByMa, hasExtendedCols, list]);

  return (
    <Ctx.Provider value={{ list, deletedCodes, themDoiTac, suaDoiTac, xoaDoiTac, loading }}>
      {children}
    </Ctx.Provider>
  );
}

export function useDoiTac() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useDoiTac must be used within DoiTacProvider");
  return ctx;
}
