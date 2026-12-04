import { isSupabaseEnabled, supabase } from "@/lib/supabase/client";
import {
  fromSupabaseBomRow,
  normalizeBomItem,
  toSupabaseBomRow,
  type ProductBomItem,
  type SupabaseBomRow,
} from "./bom-stats-utils";

const BOM_STORAGE_KEY = "mimin_kho_phu_lieu_bom_v1";
const BOM_INIT_FLAG_KEY = "mimin_kho_phu_lieu_bom_initialized_v1";
const FALLBACK_CONFIG_ROW_ID = "__kho_phu_lieu_bom_v1__";

export type BomStorageBackend = "dinh_muc_vat_tu_mau" | "bang_chi_phi_co_dinh" | "local";

export interface LoadedBomState {
  items: ProductBomItem[];
  initialized: boolean;
  backend: BomStorageBackend;
  hasRemoteRecord: boolean;
}

function isMissingRelationError(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  const code = String(error.code || "").toUpperCase();
  const msg = String(error.message || "").toLowerCase();
  return (
    code === "42P01" ||
    code === "PGRST205" ||
    msg.includes("does not exist") ||
    msg.includes("could not find the table")
  );
}

export function readLocalBomState(): { items: ProductBomItem[]; initialized: boolean } {
  if (typeof window === "undefined") {
    return { items: [], initialized: false };
  }
  try {
    const initialized = localStorage.getItem(BOM_INIT_FLAG_KEY) === "1";
    const raw = localStorage.getItem(BOM_STORAGE_KEY);
    if (!raw) return { items: [], initialized };
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return { items: [], initialized };
    const items = parsed
      .map((entry, idx) => normalizeBomItem(entry, idx + 1))
      .filter((item): item is ProductBomItem => Boolean(item));
    return { items, initialized: initialized || items.length > 0 };
  } catch {
    return { items: [], initialized: false };
  }
}

export function writeLocalBomState(items: ProductBomItem[], initialized = true): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(BOM_STORAGE_KEY, JSON.stringify(items));
    localStorage.setItem(BOM_INIT_FLAG_KEY, initialized ? "1" : "0");
  } catch {}
}

async function readFallbackConfigRow(): Promise<{
  found: boolean;
  items: ProductBomItem[];
  errorMessage?: string;
}> {
  if (!isSupabaseEnabled || !supabase) {
    return { found: false, items: [] };
  }
  const { data, error } = await supabase
    .from("bang_chi_phi_co_dinh")
    .select("id, chi_phi")
    .eq("id", FALLBACK_CONFIG_ROW_ID)
    .maybeSingle();

  if (error) {
    return { found: false, items: [], errorMessage: error.message };
  }
  if (!data || !data.chi_phi || typeof data.chi_phi !== "object") {
    return { found: false, items: [] };
  }

  const rawChiPhi = data.chi_phi as { items?: unknown; initialized?: unknown };
  const rawItems = Array.isArray(rawChiPhi.items) ? rawChiPhi.items : [];
  const items = rawItems
    .map((entry, idx) => normalizeBomItem(entry, idx + 1))
    .filter((item): item is ProductBomItem => Boolean(item));

  return {
    found: Boolean(rawChiPhi.initialized) || items.length > 0,
    items,
  };
}

export async function loadBomFromSupabase(): Promise<LoadedBomState> {
  const local = readLocalBomState();

  if (!isSupabaseEnabled || !supabase) {
    return {
      items: local.items,
      initialized: local.initialized,
      backend: "local",
      hasRemoteRecord: false,
    };
  }

  const { data: tableRows, error: tableError } = await supabase
    .from("dinh_muc_vat_tu_mau")
    .select("*")
    .order("loai_sp")
    .order("thu_tu");

  if (!tableError) {
    const mapped = ((tableRows || []) as SupabaseBomRow[])
      .map((row, idx) => fromSupabaseBomRow(row, idx + 1))
      .filter((item): item is ProductBomItem => Boolean(item));

    if (mapped.length > 0) {
      writeLocalBomState(mapped, true);
      return {
        items: mapped,
        initialized: true,
        backend: "dinh_muc_vat_tu_mau",
        hasRemoteRecord: true,
      };
    }

    // Nếu bảng chính vừa được tạo và chưa có row nào, thử đọc từ bảng fallback cũ (nếu trước đó đã lưu)
    const fallback = await readFallbackConfigRow();
    if (fallback.found) {
      writeLocalBomState(fallback.items, true);
      return {
        items: fallback.items,
        initialized: true,
        backend: "bang_chi_phi_co_dinh",
        hasRemoteRecord: true,
      };
    }

    return {
      items: local.items,
      initialized: local.initialized,
      backend: "dinh_muc_vat_tu_mau",
      hasRemoteRecord: false,
    };
  }

  if (isMissingRelationError(tableError)) {
    const fallback = await readFallbackConfigRow();
    if (fallback.found) {
      writeLocalBomState(fallback.items, true);
      return {
        items: fallback.items,
        initialized: true,
        backend: "bang_chi_phi_co_dinh",
        hasRemoteRecord: true,
      };
    }
    return {
      items: local.items,
      initialized: local.initialized,
      backend: "bang_chi_phi_co_dinh",
      hasRemoteRecord: false,
    };
  }

  console.warn("[KhoPhuLieu/BOM] Lỗi đọc định mức vật tư từ Supabase:", tableError.message);
  return {
    items: local.items,
    initialized: local.initialized,
    backend: "local",
    hasRemoteRecord: false,
  };
}

export async function saveBomToSupabase(
  items: ProductBomItem[],
  deletedIds: string[] = []
): Promise<{ backend: BomStorageBackend; items: ProductBomItem[] }> {
  const normalized = items.map((item, idx) => ({
    ...item,
    thuTu: Number.isFinite(item.thuTu) ? item.thuTu : idx + 1,
  }));

  if (!isSupabaseEnabled || !supabase) {
    writeLocalBomState(normalized, true);
    return { backend: "local", items: normalized };
  }

  // 1. Thử lưu vào bảng chuẩn public.dinh_muc_vat_tu_mau trước
  const payloadRows = normalized.map(toSupabaseBomRow);
  let useFallbackTable = false;

  if (deletedIds.length > 0) {
    const { error: delError } = await supabase
      .from("dinh_muc_vat_tu_mau")
      .delete()
      .in("id", deletedIds);
    if (delError) {
      if (isMissingRelationError(delError)) {
        useFallbackTable = true;
      } else {
        throw new Error(`Không xóa được dòng định mức trên Supabase: ${delError.message}`);
      }
    }
  }

  if (!useFallbackTable && payloadRows.length > 0) {
    const { data: upserted, error: upsertError } = await supabase
      .from("dinh_muc_vat_tu_mau")
      .upsert(payloadRows, { onConflict: "id" })
      .select("id");

    if (upsertError) {
      if (isMissingRelationError(upsertError)) {
        useFallbackTable = true;
      } else {
        throw new Error(`Lỗi lưu định mức vật tư lên Supabase: ${upsertError.message}`);
      }
    } else if (!upserted || upserted.length === 0) {
      throw new Error(
        "Supabase chưa xác nhận bản ghi định mức sau khi lưu (kiểm tra quyền ghi bảng dinh_muc_vat_tu_mau)."
      );
    }
  }

  if (!useFallbackTable) {
    // Cập nhật thêm bản backup gọn ở bang_chi_phi_co_dinh nếu cho phép (không lỗi nếu bị chặn)
    writeLocalBomState(normalized, true);
    return { backend: "dinh_muc_vat_tu_mau", items: normalized };
  }

  // 2. Fallback vào bảng public.bang_chi_phi_co_dinh (đã tồn tại sẵn trên Supabase)
  const { data: fallbackSaved, error: fallbackError } = await supabase
    .from("bang_chi_phi_co_dinh")
    .upsert(
      {
        id: FALLBACK_CONFIG_ROW_ID,
        ten: "Bảng thống kê & định mức vật tư (Áo tròn, Áo trụ, Bộ tròn, Bộ trụ)",
        chi_phi: {
          version: 1,
          initialized: true,
          updatedAt: new Date().toISOString(),
          items: normalized,
        },
        updated_at: new Date().toISOString(),
      },
      { onConflict: "id" }
    )
    .select("id")
    .maybeSingle();

  if (fallbackError) {
    throw new Error(`Lỗi đồng bộ định mức lên Supabase (bang_chi_phi_co_dinh): ${fallbackError.message}`);
  }
  if (!fallbackSaved) {
    throw new Error(
      "Chưa xác nhận được dữ liệu định mức sau khi lưu lên Supabase (kiểm tra quyền ghi bảng bang_chi_phi_co_dinh)."
    );
  }

  writeLocalBomState(normalized, true);
  return { backend: "bang_chi_phi_co_dinh", items: normalized };
}
