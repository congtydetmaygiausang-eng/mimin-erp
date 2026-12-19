"use client";

import { createContext, useContext, useEffect, useState, useCallback, useRef, ReactNode } from "react";
import { useSupabaseRealtime } from "@/lib/supabase/sync-helper";
import { supabase, supabaseUpsert, supabaseDelete, isSupabaseEnabled, enqueueSupabaseRead, markSupabaseFailure, recordSupabaseSuccess } from "@/lib/supabase/client";
import { NHAN_SU_KHOI_DAU, type NhanSuExt } from "@/app/(main)/nhan-su/data";
import { toSupabaseEmployeeRecord, normalizeEmployeeRecord } from "@/lib/employee-records";
import { authFetch, getFreshAccessToken } from "@/lib/auth-fetch";
import { toast } from "sonner";

// Bucket "employee-documents" (ảnh CCCD) là private - avatar/cccdFrontImage/
// cccdBackImage lưu trong DB là PATH bền, không phải URL xem được trực tiếp.
// Hàm này ký lại URL tạm (1 tiếng) cho các path đó trước khi đưa vào state
// hiển thị, đồng thời giữ lại path gốc ở *Path để NVFormModal lưu đúng path
// khi sửa hồ sơ mà không upload ảnh mới. Giá trị không phải path lưu trữ
// (avatar mẫu tĩnh /avatars/*, rỗng...) được giữ nguyên, không ký.
const isEmployeeStoragePath = (value?: string): value is string => Boolean(value && value.startsWith("nhan-su/"));

async function resolveEmployeeImageUrls(items: NhanSuExt[]): Promise<NhanSuExt[]> {
  items = items.map((nv) => ({
    ...nv,
    avatar: isEmployeeStoragePath(nv.avatar) ? nv.avatar : nv.avatarPath || nv.avatar,
    cccdFrontImage: isEmployeeStoragePath(nv.cccdFrontImage) ? nv.cccdFrontImage : nv.cccdFrontPath || nv.cccdFrontImage,
    cccdBackImage: isEmployeeStoragePath(nv.cccdBackImage) ? nv.cccdBackImage : nv.cccdBackPath || nv.cccdBackImage,
  }));
  const paths = new Set<string>();
  items.forEach((nv) => {
    if (isEmployeeStoragePath(nv.avatar)) paths.add(nv.avatar);
    if (isEmployeeStoragePath(nv.cccdFrontImage)) paths.add(nv.cccdFrontImage);
    if (isEmployeeStoragePath(nv.cccdBackImage)) paths.add(nv.cccdBackImage);
  });
  if (!paths.size) return items;

  const hasBrowserSession =
    typeof window !== "undefined" &&
    Boolean(localStorage.getItem("mimin_erp_session_ttl") || localStorage.getItem("mimin_erp_session"));
  const accessToken = await getFreshAccessToken(false);
  // Chỉ gọi API ký URL ảnh private khi người dùng đã đăng nhập; tránh 401 trên /login hoặc /brand
  if (!accessToken && !hasBrowserSession) {
    return items;
  }

  let urls: Record<string, string> = {};
  try {
    const res = await authFetch("/api/employee-uploads/sign/", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ paths: Array.from(paths) }),
    });
    if (res.ok) {
      const json = await res.json();
      urls = json.urls || {};
    } else if (res.status !== 401 && res.status !== 403) {
      console.warn("[nhan-su] Không tải được ảnh hồ sơ:", res.status);
    }
  } catch (err) {
    console.warn("[nhan-su] Không ký được URL ảnh CCCD:", err);
  }

  return items.map((nv) => ({
    ...nv,
    avatarPath: isEmployeeStoragePath(nv.avatar) ? nv.avatar : nv.avatarPath,
    cccdFrontPath: isEmployeeStoragePath(nv.cccdFrontImage) ? nv.cccdFrontImage : nv.cccdFrontPath,
    cccdBackPath: isEmployeeStoragePath(nv.cccdBackImage) ? nv.cccdBackImage : nv.cccdBackPath,
    avatar: isEmployeeStoragePath(nv.avatar) ? urls[nv.avatar] : nv.avatar,
    cccdFrontImage: isEmployeeStoragePath(nv.cccdFrontImage) ? urls[nv.cccdFrontImage] : nv.cccdFrontImage,
    cccdBackImage: isEmployeeStoragePath(nv.cccdBackImage) ? urls[nv.cccdBackImage] : nv.cccdBackImage,
  }));
}

type NhanSuContextType = {
  list: NhanSuExt[];
  themNhanSu: (nv: NhanSuExt) => Promise<boolean>;
  suaNhanSu: (nv: NhanSuExt) => Promise<boolean>;
  xoaNhanSu: (maNV: string) => Promise<boolean>;
  loading: boolean;
  capNhatDaLuu: (nv: NhanSuExt & { oldMaNV?: string }) => Promise<void>;
};

const Ctx = createContext<NhanSuContextType | null>(null);

const STORAGE_KEY = "mimin_nhan_su_v2";

export function NhanSuProvider({ children }: { children: ReactNode }) {
  const [list, setList] = useState<NhanSuExt[]>(() => {
    if (typeof window === "undefined") return [];
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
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
  const currentList = useRef(list);
  currentList.current = list;

  useEffect(() => {
    let active = true;
    let refreshing = false;
    let lastRefresh = Date.now();
    const refreshImages = async () => {
      if (refreshing || document.visibilityState === "hidden" || Date.now() - lastRefresh < 45 * 60_000) return;
      refreshing = true;
      const snapshot = currentList.current;
      try {
        const resolved = await resolveEmployeeImageUrls(snapshot);
        if (!active) return;
        setList((current) => current.map((item) => {
          const index = snapshot.indexOf(item);
          return index < 0 ? item : resolved[index];
        }));
        lastRefresh = Date.now();
      } finally { refreshing = false; }
    };
    const timer = window.setInterval(() => { void refreshImages(); }, 60_000);
    document.addEventListener("visibilitychange", refreshImages);
    return () => { active = false; window.clearInterval(timer); document.removeEventListener("visibilitychange", refreshImages); };
  }, []);

  // Load from local storage initially for fast UI
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setList(parsed);
        }
      }
    } catch (err) {
      console.error("Local storage error:", err);
    }
  }, []);

  // Fetch from Supabase
  useEffect(() => {
    let mounted = true;
    const fetchSupabase = async () => {
      if (!isSupabaseEnabled) {
        setList(prev => {
          if (prev.length === 0) return NHAN_SU_KHOI_DAU;
          if (prev.length < NHAN_SU_KHOI_DAU.length) {
            const missing = NHAN_SU_KHOI_DAU.filter(k => !prev.find(p => p.maNV === k.maNV));
            if (missing.length > 0) {
              const combined = [...prev, ...missing].sort((a, b) => a.stt - b.stt);
              localStorage.setItem(STORAGE_KEY, JSON.stringify(combined));
              return combined;
            }
          }
          return prev;
        });
        setLoading(false);
        return;
      }

      try {
        // 2026-08-08 - Select cu the (tranh loi schema cache voi column moi)
        // Dung wrapper "head" de check column ton tai truoc
        // avatar_url (không phải "avatar") - đúng tên cột gốc trong schema.sql;
        // toSupabaseEmployeeRecord() cũng ghi vào avatar_url, lệch tên ở đây
        // trước đó khiến ảnh đại diện không bao giờ đọc lại được sau khi lưu.
        const client = supabase!;
        const { data, error } = await enqueueSupabaseRead(async () => {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 4000);
          try {
            const out = await client.from("nhan_su").select("*").order("stt", { ascending: true }).abortSignal(controller.signal);
            if (!out.error) recordSupabaseSuccess();
            return out;
          } catch (e) {
            markSupabaseFailure();
            throw e;
          } finally {
            clearTimeout(timer);
          }
        });
        if (error) {
          console.warn("[nhan-su] Supabase fetch error:", error.message);
          // Fallback to localStorage
          if (mounted && list.length === 0) {
            const cached = localStorage.getItem(STORAGE_KEY);
            if (cached) {
              setList(JSON.parse(cached));
            } else {
              setList(NHAN_SU_KHOI_DAU);
            }
          }
          return;
        }

        if (mounted) {
          if (data && data.length > 0) {
            const normalized = data.map((d) => normalizeEmployeeRecord(d) as NhanSuExt);
            
            // Lọc trùng lặp theo mã NV hoặc Tên NV (ưu tiên mã NV)
            const uniqueMap = new Map<string, NhanSuExt>();
            normalized.forEach(nv => {
              const key = nv.maNV ? nv.maNV.toLowerCase().trim() : nv.hoTen.toLowerCase().trim();
              if (!uniqueMap.has(key)) {
                uniqueMap.set(key, nv);
              }
            });
            const uniqueList = Array.from(uniqueMap.values()).sort((a, b) => (a.stt || 0) - (b.stt || 0));
            const resolvedList = await resolveEmployeeImageUrls(uniqueList);
            if (!mounted) return;

            setList(resolvedList);
            localStorage.setItem(STORAGE_KEY, JSON.stringify(resolvedList));
          } else {
            // Seed data if empty
            setList(NHAN_SU_KHOI_DAU);
            localStorage.setItem(STORAGE_KEY, JSON.stringify(NHAN_SU_KHOI_DAU));
            
            // Background seed
            Promise.all(NHAN_SU_KHOI_DAU.map(nv => 
              supabaseUpsert("nhan_su", toSupabaseEmployeeRecord(nv), "ma_nv")
            )).catch(err => console.error("Seed error", err));
          }
        }
      } catch (err) {
        console.error("Supabase fetch error:", err);
        if (mounted && list.length === 0) {
          setList(NHAN_SU_KHOI_DAU);
        }
      } finally {
        if (mounted) setLoading(false);
      }
    };

    fetchSupabase();

    return () => {
      mounted = false;
    };
  }, []); // Run once on mount

  // The form has already persisted this record. Only resolve images and refresh
  // the local list here; a second upsert can overwrite server-assigned fields.
  const capNhatDaLuu = useCallback(async (nv: NhanSuExt & { oldMaNV?: string }) => {
    const display = (await resolveEmployeeImageUrls([nv]))[0];
    setList((previous) => {
      const target = nv.oldMaNV || nv.maNV;
      const next = previous.filter((item) => item.maNV !== target && item.maNV !== nv.maNV);
      next.push(display);
      next.sort((a, b) => a.stt - b.stt);
      return next;
    });
  }, []);

  useEffect(() => {
    if (loading) return;
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(list)); }
    catch { console.warn("[nhan-su] Không cập nhật được bộ nhớ đệm"); }
  }, [list, loading]);

  const themNhanSu = useCallback(async (nv: NhanSuExt) => {
    // nv.avatar/cccdFrontImage/cccdBackImage ở đây là path bền (NVFormModal đã
    // lưu path, không lưu URL ký tạm) - ký URL riêng cho state hiển thị, KHÔNG
    // dùng bản đã ký để ghi xuống Supabase (toSupabaseEmployeeRecord dùng `nv`
    // gốc bên dưới, không phải `display`).
    const display = (await resolveEmployeeImageUrls([nv]))[0];
    setList(prev => {
      const newList = [...prev, display];
      localStorage.setItem(STORAGE_KEY, JSON.stringify(newList));
      return newList;
    });

    if (isSupabaseEnabled) {
      try {
        const record = toSupabaseEmployeeRecord(nv);
        await supabaseUpsert("nhan_su", record, "ma_nv");
        return true;
      } catch (err) {
        console.error("Supabase upsert error:", err);
        return false;
      }
    }
    return true;
  }, []);

  const suaNhanSu = useCallback(async (nv: NhanSuExt & { oldMaNV?: string }) => {
    const display = (await resolveEmployeeImageUrls([nv]))[0];
    const targetMa = nv.oldMaNV || nv.maNV;
    
    setList(prev => {
      const newList = prev.map(x => x.maNV === targetMa ? display : x);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(newList));
      return newList;
    });

    if (isSupabaseEnabled) {
      try {
        const record = toSupabaseEmployeeRecord(nv);
        if (nv.oldMaNV && nv.oldMaNV !== record.ma_nv) {
          // Update existing record if ma_nv changed
          const { error: updateError } = await supabase!.from("nhan_su").update(record).eq("ma_nv", nv.oldMaNV);
          if (updateError) {
             console.error("Supabase update error (oldMaNV):", updateError);
             return false;
          }
        } else {
          await supabaseUpsert("nhan_su", record, "ma_nv");
        }
        return true;
      } catch (err) {
        console.error("Supabase update error:", err);
        return false;
      }
    }
    return true;
  }, []);

  const xoaNhanSu = useCallback(async (maNV: string) => {
    setList(prev => {
      const newList = prev.filter(x => x.maNV !== maNV);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(newList));
      return newList;
    });

    if (isSupabaseEnabled) {
      try {
        const { error } = await supabase!.from("nhan_su").delete().eq("ma_nv", maNV);
        if (error) throw error;
        return true;
      } catch (err) {
        console.error("Supabase delete error:", err);
        return false;
      }
    }
    return true;
  }, []);

  return (
    <Ctx.Provider value={{ list, themNhanSu, suaNhanSu, xoaNhanSu, loading, capNhatDaLuu }}>
      {children}
    </Ctx.Provider>
  );
}

export function useNhanSu() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useNhanSu must be used within NhanSuProvider");
  return ctx;
}

// Bảng ánh xạ mã NV sang họ tên nhân sự chuẩn để hiển thị nhất quán trên toàn hệ thống
export const FALLBACK_NHAN_SU_MAP: Record<string, string> = {
  NV01: "Hồ Minh Sang",
  NV02: "Lê Định",
  NV03: "Nguyễn Triết Khang",
  NV04: "Lương Hoàng Phi",
  NV05: "Mr Hùng",
  NV07: "Trần Thái Hào",
  NV08: "Nguyễn Hoàng Giang",
  NV09: "Lê Tuấn Thành",
  NV10: "Trần Hoàng Lâm",
  "NV-011": "Lục Thị Kim Chi",
  NV11: "Lục Thị Kim Chi",
  "NV-012": "Hồ Lê Khánh Duy",
  NV12: "Hồ Lê Khánh Duy",
  "NV-013": "Dương Tuyết Nhung",
  NV13: "Dương Tuyết Nhung",
  "NV-014": "Nguyễn Tuấn Tú",
  NV14: "Nguyễn Tuấn Tú",
  "NV-015": "Đoàn Văn Lý",
  NV15: "Đoàn Văn Lý",
  "NV-016": "Dương Hoàng Long",
  NV16: "Dương Hoàng Long",
  XUONG_NHA: "Xưởng nhà",
  "XUONG-NHA": "Xưởng nhà",
  XUONGNHA: "Xưởng nhà",
};

export function resolveTenNhanSu(
  rawCodeOrName: string | undefined | null,
  dsNhanSu?: Array<{ maNV?: string; hoTen?: string }>
): string {
  if (!rawCodeOrName) return "Chưa phân công";
  const trimmed = String(rawCodeOrName).trim();
  if (!trimmed) return "Chưa phân công";

  const upper = trimmed.toUpperCase();
  if (upper === "XUONG_NHA" || upper === "XUONG-NHA" || upper === "XUONGNHA") {
    return "Xưởng nhà";
  }

  // 1. Tìm trong danh sách nhân sự từ store nếu có
  if (dsNhanSu && Array.isArray(dsNhanSu) && dsNhanSu.length > 0) {
    const cleanRaw = upper.replace(/[^A-Z0-9]/g, "");
    const found = dsNhanSu.find((nv) => {
      const ma = String(nv.maNV || "").trim().toUpperCase();
      const ten = String(nv.hoTen || "").trim();
      const cleanMa = ma.replace(/[^A-Z0-9]/g, "");
      return ma === upper || cleanMa === cleanRaw || ten.toLowerCase() === trimmed.toLowerCase();
    });
    if (found?.hoTen) return found.hoTen;
  }

  // 2. Tra cứu từ FALLBACK_NHAN_SU_MAP
  const cleanKey = upper.replace(/[^A-Z0-9]/g, "");
  if (FALLBACK_NHAN_SU_MAP[upper]) return FALLBACK_NHAN_SU_MAP[upper];
  if (FALLBACK_NHAN_SU_MAP[cleanKey]) return FALLBACK_NHAN_SU_MAP[cleanKey];

  return trimmed;
}
