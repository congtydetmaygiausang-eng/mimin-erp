// Lưu trữ & đồng bộ đa máy các khoản Điều chỉnh công nợ gia công (+/-)
// Dùng pattern `mau_chi_phi` internal JSON doc (đã được `lenh-cat-store.tsx` tự bỏ qua
// qua `isInternalConfigDocId`) để không cần migration SQL mới và đồng bộ Realtime ngay.

import { isSupabaseEnabled, supabase } from "@/lib/supabase/client";
import { safeSet } from "@/lib/safe-storage";
import type { GiaCongAdjustmentItem } from "./doi-soat-gia-cong";

export const DOI_SOAT_ADJUSTMENTS_DOC_ID = "__doi_soat_gc_adjustments_v1__";
export const DOI_SOAT_ADJUSTMENTS_STORAGE_KEY = "mimin_doi_soat_gc_adjustments_v1";
export const DOI_SOAT_ADJUSTMENTS_EVENT = "mimin_doi_soat_adj_updated";

function sanitizeAdjustmentList(raw: unknown): GiaCongAdjustmentItem[] {
  if (!Array.isArray(raw)) return [];
  const valid: GiaCongAdjustmentItem[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Partial<GiaCongAdjustmentItem>;
    const id = String(obj.id || "").trim();
    const ky = String(obj.ky || "").trim();
    const maXuong = String(obj.maXuong || "").trim();
    const loai = obj.loai === "cong" || obj.loai === "tru" ? obj.loai : null;
    const brandScope =
      obj.brandScope === "manpj" || obj.brandScope === "polomimin"
        ? obj.brandScope
        : "polomimin";
    const soTien = Math.round(Number(obj.soTien) || 0);
    if (!id || !ky || !maXuong || !loai || soTien <= 0) continue;
    valid.push({
      id,
      ky,
      maXuong,
      brandScope,
      loai,
      nhom: obj.nhom || "khac",
      soTien,
      lyDo: String(obj.lyDo || "").trim(),
      maLenhCat: obj.maLenhCat ? String(obj.maLenhCat).trim().toUpperCase() : undefined,
      ngay: String(obj.ngay || `${ky}-01`).slice(0, 10),
      nguoiTao: obj.nguoiTao ? String(obj.nguoiTao).trim() : undefined,
      createdAt: String(obj.createdAt || new Date().toISOString()),
    });
  }
  return valid;
}

export function readLocalAdjustments(): GiaCongAdjustmentItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(DOI_SOAT_ADJUSTMENTS_STORAGE_KEY);
    if (!raw) return [];
    return sanitizeAdjustmentList(JSON.parse(raw));
  } catch {
    return [];
  }
}

function writeLocalAdjustments(items: GiaCongAdjustmentItem[]): void {
  if (typeof window === "undefined") return;
  safeSet(DOI_SOAT_ADJUSTMENTS_STORAGE_KEY, JSON.stringify(items));
  try {
    window.dispatchEvent(new Event(DOI_SOAT_ADJUSTMENTS_EVENT));
  } catch {}
}

async function persistAdjustmentsRemote(items: GiaCongAdjustmentItem[]): Promise<boolean> {
  if (!isSupabaseEnabled || !supabase) return false;
  try {
    const { error } = await supabase.from("mau_chi_phi").upsert(
      {
        id: DOI_SOAT_ADJUSTMENTS_DOC_ID,
        ten: "__SYSTEM_DOI_SOAT_GC_ADJUSTMENTS__",
        chi_phi: {
          items,
          updatedAt: new Date().toISOString(),
        },
      },
      { onConflict: "id" }
    );
    if (error) {
      console.warn("[DoiSoatAdjustments] Lưu Supabase lỗi:", error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.warn("[DoiSoatAdjustments] Lỗi mạng khi lưu:", err);
    return false;
  }
}

export async function loadAdjustmentsFromSupabase(): Promise<GiaCongAdjustmentItem[]> {
  const localItems = readLocalAdjustments();
  if (!isSupabaseEnabled || !supabase) return localItems;
  try {
    const { data, error } = await supabase
      .from("mau_chi_phi")
      .select("chi_phi")
      .eq("id", DOI_SOAT_ADJUSTMENTS_DOC_ID)
      .maybeSingle();

    if (error) {
      console.warn("[DoiSoatAdjustments] Đọc Supabase lỗi:", error.message);
      return localItems;
    }
    const rawItems = (data?.chi_phi as { items?: unknown } | null | undefined)?.items;
    if (!rawItems) return localItems;
    const remoteItems = sanitizeAdjustmentList(rawItems);
    safeSet(DOI_SOAT_ADJUSTMENTS_STORAGE_KEY, JSON.stringify(remoteItems));
    return remoteItems;
  } catch (err) {
    console.warn("[DoiSoatAdjustments] Lỗi đọc Supabase:", err);
    return localItems;
  }
}

export async function saveAdjustment(
  input: Omit<GiaCongAdjustmentItem, "id" | "createdAt">
): Promise<{ items: GiaCongAdjustmentItem[]; synced: boolean; created: GiaCongAdjustmentItem }> {
  const base = isSupabaseEnabled && supabase ? await loadAdjustmentsFromSupabase() : readLocalAdjustments();
  const created: GiaCongAdjustmentItem = {
    ...input,
    id: `ADJ-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
    maLenhCat: input.maLenhCat ? input.maLenhCat.trim().toUpperCase() : undefined,
    soTien: Math.round(Math.max(0, Number(input.soTien) || 0)),
    lyDo: input.lyDo.trim(),
    createdAt: new Date().toISOString(),
  };
  const next = [created, ...base];
  writeLocalAdjustments(next);
  const synced = await persistAdjustmentsRemote(next);
  return { items: next, synced, created };
}

export async function deleteAdjustment(
  id: string
): Promise<{ items: GiaCongAdjustmentItem[]; synced: boolean }> {
  const base = isSupabaseEnabled && supabase ? await loadAdjustmentsFromSupabase() : readLocalAdjustments();
  const next = base.filter((item) => item.id !== id);
  writeLocalAdjustments(next);
  const synced = await persistAdjustmentsRemote(next);
  return { items: next, synced };
}
