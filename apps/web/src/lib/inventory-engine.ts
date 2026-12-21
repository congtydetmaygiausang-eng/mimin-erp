// Inventory Engine - Tính màn (định mức vải) + Trừ tồn kho tự động
// Phase 1: Hoàn tất logic cốt lõi

import type { PhieuWorkflow } from "./workflow-data";
import { KHO_VAI, KHO_VAT_TU, formatVND, type KhoVai, type ThuongHieuVai } from "./data/real-data";
import { logAudit } from "./audit-log";
import { getFabricSwatchImage, isMismatchedLegacySwatch, VAI_28_SWATCH_MAP } from "./fabric-swatches";
import { removeChiTietGia3Khau } from "./fabric-cost-breakdown";
import { LOCAL_ACCOUNT_MODE } from "./local-account-mode";


// ============ ĐỊNH MỨC VẢI (m/cái) theo sản phẩm + size ============
export const DINH_MUC_VAI: Record<string, Record<string, number>> = {
  "Áo thun cotton": { S: 0.95, M: 1.05, L: 1.15, XL: 1.25, XXL: 1.35, "2XL": 1.35, "3XL": 1.45 },
  "Áo trụ": { S: 1.05, M: 1.15, L: 1.25, XL: 1.35, XXL: 1.45, "2XL": 1.45, "3XL": 1.55 },
  "Áo polo": { S: 1.15, M: 1.25, L: 1.35, XL: 1.45, XXL: 1.55, "2XL": 1.55 },
  "Áo sơ mi nữ": { S: 1.25, M: 1.35, L: 1.45, XL: 1.55 },
  "Áo sơ mi nam": { S: 1.35, M: 1.45, L: 1.55, XL: 1.65, XXL: 1.75 },
  "Quần": { S: 0.95, M: 1.05, L: 1.15, XL: 1.25, XXL: 1.35, "2XL": 1.35, "3XL": 1.45 },
  "Quần thể thao": { S: 1.0, M: 1.1, L: 1.2, XL: 1.3, XXL: 1.4, "2XL": 1.4 },
  "Quần kaki": { S: 1.0, M: 1.1, L: 1.2, XL: 1.3 },
  "Bộ trụ trơn": { S: 2.0, M: 2.2, L: 2.4, XL: 2.6, XXL: 2.8, "2XL": 2.8, "3XL": 3.0 },
  "Bộ thể thao nam": { S: 2.1, M: 2.3, L: 2.5, XL: 2.7, XXL: 2.9, "2XL": 2.9 },
  "Bộ thể thao": { S: 2.0, M: 2.2, L: 2.4, XL: 2.6 },
  "Bộ trắng": { S: 2.0, M: 2.2, L: 2.4, XL: 2.6, XXL: 2.8, "2XL": 2.8 },
};

export const HAO_HUT_MAC_DINH: Record<string, number> = {
  "Vải thun": 5,
  "Vải polo": 7,
  "Vải sơ mi": 8,
  "Vải quần": 6,
  "Vải bộ": 7,
  "Vải kaki": 5,
  "default": 5,
};

export interface TinhManResult {
  soMetCan: number;
  soMetGoc: number;
  soMetHaoHut: number;
  tyLeHaoHut: number;
  chiTiet: { size: string; sl: number; dinhMuc: number; tong: number }[];
  warning?: string;
}

export function tinhMan(
  phanLoai: string | undefined,
  sizeSL: Record<string, number>,
  loaiVai: string = "default",
  haoHutCustom?: number
): TinhManResult {
  const dinhMuc = phanLoai ? DINH_MUC_VAI[phanLoai] : undefined;
  if (!dinhMuc) {
    return {
      soMetCan: 0, soMetGoc: 0, soMetHaoHut: 0, tyLeHaoHut: 0,
      chiTiet: [], warning: `Chưa có định mức cho "${phanLoai}"`,
    };
  }

  const tyLeHaoHut = haoHutCustom ?? HAO_HUT_MAC_DINH[loaiVai] ?? HAO_HUT_MAC_DINH["default"];
  let soMetGoc = 0;
  const chiTiet: { size: string; sl: number; dinhMuc: number; tong: number }[] = [];
  let warning: string | undefined;

  for (const [size, sl] of Object.entries(sizeSL)) {
    const dinhMucSize = dinhMuc[size];
    if (dinhMucSize === undefined) {
      warning = (warning || "") + `Size ${size} không có định mức. `;
      continue;
    }
    const tong = sl * dinhMucSize;
    soMetGoc += tong;
    chiTiet.push({ size, sl, dinhMuc: dinhMucSize, tong });
  }

  const soMetHaoHut = soMetGoc * (tyLeHaoHut / 100);
  const soMetCan = soMetGoc + soMetHaoHut;

  return {
    soMetCan: round(soMetCan, 2),
    soMetGoc: round(soMetGoc, 2),
    soMetHaoHut: round(soMetHaoHut, 2),
    tyLeHaoHut,
    chiTiet,
    warning,
  };
}

export function parseSize(slGiao: number, sizeStr: string | undefined): Record<string, number> {
  const sizes = (sizeStr || "M").split(/[,/]/).map((s) => s.trim()).filter(Boolean);
  if (sizes.length === 0) return { M: slGiao };
  const slMoiSize = Math.floor(slGiao / sizes.length);
  const du = slGiao - slMoiSize * sizes.length;
  const result: Record<string, number> = {};
  sizes.forEach((s, i) => {
    result[s] = slMoiSize + (i < du ? 1 : 0);
  });
  return result;
}

export function goiYVai(phanLoai: string | undefined, mau: string | undefined): KhoVai | undefined {
  const mapping: Record<string, string> = {
    "Trắng ngà": "V-TRANG003",
    "Trắng": "V-TRANG003",
    "Đen": "V-DENNANO",
    "Xanh navy": "V-XANHDENCM",
    "Xám": "V-XAMCHI035",
    "Be": "V-COUA044",
    "Kem": "V-KEM3",
    "Hồng pastel": "V-MAU11",
    "Đỏ": "V-DO112",
  };
  const firstVT = KHO_VAI[0] || null;
  const maVT = (mau ? mapping[mau] : undefined) || (firstVT ? firstVT.maVT : "");
  return KHO_VAI.find((v: KhoVai) => v.maVT === maVT);
}

export interface TruTonKhoResult {
  ok: boolean;
  maVT?: string;
  tenVT?: string;
  soMetTru?: number;
  tonKhoTruoc?: number;
  tonKhoSau?: number;
  warning?: string;
  message: string;
}

import { supabase, isSupabaseEnabled } from "./supabase/client";
import { safeSet } from "./safe-storage";

const TON_KHO_KEY = "mimin_kho_vai_inventory";
const KHO_VAI_DELETED_KEY = "mimin_kho_vai_deleted";

const KHO_VAI_LOAI = "Vai";

let memoryInventory: Record<string, KhoVai> | null = null;
let memoryInventoryStorageRef: unknown = null;

function filterDeletedInventory(inv: Record<string, KhoVai>): Record<string, KhoVai> {
  const deletedSet = new Set(readDeletedVaiSkus());
  if (deletedSet.size === 0) return { ...inv };
  const filtered: Record<string, KhoVai> = {};
  for (const [k, v] of Object.entries(inv)) {
    if (!deletedSet.has(k.trim().toUpperCase())) {
      filtered[k] = v;
    }
  }
  return filtered;
}

function writeInventoryCache(inv: Record<string, KhoVai>): void {
  const snapshot: Record<string, KhoVai> = { ...inv };
  memoryInventory = snapshot;
  memoryInventoryStorageRef = typeof localStorage !== "undefined" ? localStorage : null;
  safeSet(TON_KHO_KEY, JSON.stringify(snapshot));
}

export function readDeletedVaiSkus(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(KHO_VAI_DELETED_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed)
      ? parsed.map((s) => String(s || "").trim().toUpperCase()).filter(Boolean)
      : [];
  } catch {
    return [];
  }
}

export function addDeletedVaiSku(maVT: string): void {
  if (typeof window === "undefined") return;
  const upper = maVT.trim().toUpperCase();
  if (!upper) return;
  const next = Array.from(new Set([...readDeletedVaiSkus(), upper]));
  try {
    localStorage.setItem(KHO_VAI_DELETED_KEY, JSON.stringify(next));
  } catch {}
}

export function removeDeletedVaiSku(maVT: string): void {
  if (typeof window === "undefined") return;
  const upper = maVT.trim().toUpperCase();
  if (!upper) return;
  const next = readDeletedVaiSkus().filter((s) => s !== upper);
  try {
    localStorage.setItem(KHO_VAI_DELETED_KEY, JSON.stringify(next));
  } catch {}
}

type KhoSupabaseRow = {
  sku: string;
  ten_vt: string;
  loai: string;
  loai_chi_tiet: string | null;
  mau_sac: string | null;
  dvt: string | null;
  don_gia: number | null;
  ton_kho: number | null;
  ton_toi_thieu: number | null;
  so_cay_nhap: number | null;
  ton_cay: number | null;
  ty_le_hao_hut: number | null;
  kho: string | null;
  ghi_chu: string | null;
};

export { type ThuongHieuVai } from "./data/real-data";

/**
 * Nhận diện phân loại thương hiệu của vải:
 * 1. "manpj": Vải ManPJ
 * 2. "polomimin": Vải của Polomimin (mặc định)
 */
export function detectThuongHieuVai(vai: Partial<KhoVai>): ThuongHieuVai {
  if (vai.thuongHieu === "manpj" || vai.thuongHieu === "polomimin") {
    return vai.thuongHieu;
  }
  const text = `${vai.tenVT || ""} ${vai.ghiChu || ""} ${vai.mauSac || ""} ${vai.maVT || ""}`.toLowerCase();
  if (text.includes("manpj") || text.includes("man pj") || text.includes("mpj")) {
    return "manpj";
  }
  return "polomimin";
}

type KhoVaiWithImage = KhoVai & { imageUrl?: string };

type KhoVaiMetadata = {
  note: string;
  imageUrl: string;
  thuongHieu?: ThuongHieuVai;
  maMau?: string;
  maMauPtn?: string;
};

function parseKhoVaiMetadata(value: string | null): KhoVaiMetadata {
  if (!value) return { note: "", imageUrl: "", thuongHieu: undefined, maMau: "", maMauPtn: "" };
  try {
    const parsed = JSON.parse(value) as Partial<KhoVaiMetadata>;
    if (
      typeof parsed === "object" &&
      parsed !== null &&
      ("note" in parsed ||
        "imageUrl" in parsed ||
        "thuongHieu" in parsed ||
        "maMau" in parsed ||
        "maMauPtn" in parsed)
    ) {
      return {
        note: typeof parsed.note === "string" ? parsed.note : "",
        imageUrl: typeof parsed.imageUrl === "string" ? parsed.imageUrl : "",
        thuongHieu: parsed.thuongHieu === "manpj" || parsed.thuongHieu === "polomimin" ? parsed.thuongHieu : undefined,
        maMau: typeof parsed.maMau === "string" ? parsed.maMau : "",
        maMauPtn: typeof parsed.maMauPtn === "string" ? parsed.maMauPtn : "",
      };
    }
  } catch {
    // Dữ liệu cũ là ghi chú thuần văn bản.
  }
  return { note: value, imageUrl: "", thuongHieu: undefined, maMau: "", maMauPtn: "" };
}

function serializeKhoVaiMetadata(
  note: string | undefined,
  imageUrl: string | undefined,
  thuongHieu?: ThuongHieuVai,
  maMau?: string,
  maMauPtn?: string
): string | null {
  const cleanMaMau = (maMau || "").trim();
  const cleanMaMauPtn = (maMauPtn || "").trim();
  if (!imageUrl && !thuongHieu && !cleanMaMau && !cleanMaMauPtn) return note || null;
  return JSON.stringify({
    note: note || "",
    imageUrl: imageUrl || "",
    thuongHieu: thuongHieu || "polomimin",
    maMau: cleanMaMau,
    maMauPtn: cleanMaMauPtn,
  } satisfies KhoVaiMetadata);
}

export function toSupabaseKhoRow(v: KhoVai) {
  const vaiWithImage = v as KhoVaiWithImage;
  const thuongHieu = v.thuongHieu || detectThuongHieuVai(v);
  return {
    sku: v.maVT,
    ten_vt: v.tenVT,
    loai: KHO_VAI_LOAI,
    loai_chi_tiet: v.loai || null,
    mau_sac: v.mauSac || null,
    dvt: v.dvt || "kg",
    don_gia: v.donGia || 0,
    ton_kho: v.tonKho || 0,
    ton_toi_thieu: v.tonToiThieu || 0,
    so_cay_nhap: v.soCayNhap || 0,
    ton_cay: v.tonCay || 0,
    ty_le_hao_hut: v.tyLeHaoHut || 0,
    kho: v.kho || "Kho vải",
    ghi_chu: serializeKhoVaiMetadata(v.ghiChu, vaiWithImage.imageUrl, thuongHieu, v.maMau, v.maMauPtn),
    updated_at: new Date().toISOString(),
  };
}

export function fromSupabaseKhoRow(row: KhoSupabaseRow, current?: KhoVai): KhoVai {
  const metadata = parseKhoVaiMetadata(row.ghi_chu);
  const thuongHieu =
    metadata.thuongHieu ||
    current?.thuongHieu ||
    detectThuongHieuVai({
      maVT: row.sku,
      tenVT: row.ten_vt,
      mauSac: row.mau_sac || "",
      ghiChu: metadata.note,
    });

  const rawImageUrl = metadata.imageUrl || (current as KhoVaiWithImage | undefined)?.imageUrl || "";
  const colorHint = row.mau_sac || row.ten_vt;
  const resolvedImageUrl =
    rawImageUrl && !isMismatchedLegacySwatch(rawImageUrl, colorHint, row.sku)
      ? rawImageUrl
      : getFabricSwatchImage(colorHint, row.sku);

  return {
    ...(current || {}),
    maVT: row.sku,
    tenVT: row.ten_vt,
    loai: row.loai_chi_tiet || current?.loai || "Vải",
    mauSac: row.mau_sac || "",
    dvt: row.dvt || "kg",
    donGia: Number(row.don_gia) || 0,
    tonKho: Number(row.ton_kho) || 0,
    tonToiThieu: Number(row.ton_toi_thieu) || 0,
    soCayNhap: Number(row.so_cay_nhap) || 0,
    tonCay: Number(row.ton_cay) || 0,
    tyLeHaoHut: Number(row.ty_le_hao_hut) || 0,
    kho: row.kho || "Kho vải",
    ghiChu: metadata.note,
    imageUrl: resolvedImageUrl,
    thuongHieu,
    maMau: metadata.maMau ?? "",
    maMauPtn: metadata.maMauPtn ?? "",
  } as KhoVaiWithImage;
}

type KhoMutationClient = Pick<NonNullable<typeof supabase>, "from">;

export async function upsertInventoryItem(
  v: KhoVai,
  options?: { client?: KhoMutationClient | null }
): Promise<void> {
  if (LOCAL_ACCOUNT_MODE) {
    removeDeletedVaiSku(v.maVT);
    return;
  }
  const db = options?.client ?? supabase;
  if (!options?.client && !isSupabaseEnabled) {
    throw new Error("Supabase chưa được cấu hình");
  }
  if (!db) {
    throw new Error("Supabase chưa được cấu hình");
  }
  const { data, error } = await db
    .from("kho")
    .upsert(toSupabaseKhoRow(v), { onConflict: "sku" })
    .select("sku");
  if (error) {
    throw new Error([error.message, error.details, error.hint, error.code].filter(Boolean).join(" · "));
  }
  if (!data || data.length === 0) {
    throw new Error(`Supabase không xác nhận lưu mã vải ${v.maVT} (vui lòng kiểm tra đăng nhập / quyền RLS).`);
  }
  removeDeletedVaiSku(v.maVT);
  if (!options?.client) {
    broadcastKhoGlobalChange("vai", [v.maVT]);
  }
}

/**
 * Xóa hoàn chỉnh mã vải khỏi Supabase (`public.kho`), cache `localStorage`, ảnh và bảng giá 3 khâu.
 * Kiểm tra xác nhận từ Supabase (`.select("sku")` + verify không còn bản ghi) để không bao giờ
 * xóa giả trên local khi RLS/FK chặn ở server.
 */
export async function deleteInventoryItem(
  maVT: string,
  options?: { client?: KhoMutationClient | null }
): Promise<void> {
  const cleanSku = maVT.trim();
  if (!cleanSku) throw new Error("Mã vải không hợp lệ");

  if (!LOCAL_ACCOUNT_MODE) {
    const db = options?.client ?? supabase;
    if (!options?.client && !isSupabaseEnabled) {
      throw new Error("Supabase chưa được cấu hình");
    }
    if (!db) {
      throw new Error("Supabase chưa được cấu hình");
    }
    const { data, error } = await db
      .from("kho")
      .delete()
      .eq("sku", cleanSku)
      .select("sku");

    if (error) {
      if (error.code === "23503") {
        throw new Error(
          `Không thể xóa ${cleanSku} do đang có phiếu giao dịch hoặc dữ liệu liên kết trên Supabase (${error.message}).`
        );
      }
      throw new Error([error.message, error.details, error.hint, error.code].filter(Boolean).join(" · "));
    }

    if (!data || data.length === 0) {
      const { data: stillExists, error: checkErr } = await db
        .from("kho")
        .select("sku")
        .eq("sku", cleanSku)
        .maybeSingle();
      if (checkErr) {
        throw new Error(`Không kiểm tra được trạng thái xóa ${cleanSku}: ${checkErr.message}`);
      }
      if (stillExists) {
        throw new Error(`Không có quyền xóa mã vải ${cleanSku} trên Supabase (bị chặn bởi chính sách RLS).`);
      }
    }
  }

  if (typeof window !== "undefined") {
    const inv = getInventory();
    const targetUpper = cleanSku.toUpperCase();
    const next: Record<string, KhoVai> = {};
    for (const [k, v] of Object.entries(inv)) {
      if (k.trim().toUpperCase() !== targetUpper) {
        next[k] = v;
      }
    }
    writeInventoryCache(next);
    removeVaiImage(cleanSku);
    removeChiTietGia3Khau(cleanSku);
  }
  addDeletedVaiSku(cleanSku);
  if (!options?.client) {
    broadcastKhoGlobalChange("vai", [cleanSku]);
  }
}

export function getInventory(): Record<string, KhoVai> {
  if (typeof window === "undefined") return {};
  const storageRef = typeof localStorage !== "undefined" ? localStorage : null;
  try {
    const raw = storageRef?.getItem(TON_KHO_KEY) ?? null;
    if (raw) {
      const parsed = JSON.parse(raw) as unknown;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        const record = parsed as Record<string, KhoVai>;
        if (Object.keys(record).length > 0) {
          const filtered = filterDeletedInventory(record);
          memoryInventory = { ...filtered };
          memoryInventoryStorageRef = storageRef;
          return filtered;
        }
        memoryInventory = {};
        memoryInventoryStorageRef = storageRef;
        return {};
      }
    }
  } catch {}
  if (memoryInventory !== null && memoryInventoryStorageRef === storageRef) {
    return filterDeletedInventory(memoryInventory);
  }
  // Supabase là nguồn dữ liệu chính. Không tự sinh lại danh mục/tồn kho mẫu
  // khi kho thật đang trống hoặc người quản trị vừa xoá toàn bộ dữ liệu vải.
  return {};
}

export function saveInventory(inv: Record<string, KhoVai>) {
  writeInventoryCache(inv);
  
  // Async fire-and-forget sync to Supabase
  if (isSupabaseEnabled && supabase) {
    const db = supabase;
    Promise.all(Object.values(inv).map(async (v) => {
      const { error } = await db.from("kho").upsert(toSupabaseKhoRow(v), { onConflict: "sku" });
      if (error) throw error;
    })).catch((error: unknown) => console.error("[inventory] Supabase upsert failed:", error));
  }
}

export const KHO_VAI_LOCAL_UPDATED_EVENT = "mimin_kho_vai_local_updated";
export const KHO_GLOBAL_SYNC_CHANNEL = "mimin_kho_global_sync";

type KhoBroadcastPayload = {
  kind?: "vai" | "phu-lieu" | "all";
  skus?: string[];
  senderId?: string;
  ts?: number;
};

let sharedKhoBroadcastChannel: any = null;
const khoBroadcastListeners = new Set<(payload: KhoBroadcastPayload) => void>();
const khoBroadcastSenderId =
  typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `kho_${Math.random().toString(36).slice(2)}_${Date.now()}`;

function ensureSharedKhoRealtimeChannel() {
  if (!isSupabaseEnabled || !supabase || LOCAL_ACCOUNT_MODE) return null;
  if (sharedKhoBroadcastChannel) return sharedKhoBroadcastChannel;
  const ch = supabase
    .channel(KHO_GLOBAL_SYNC_CHANNEL)
    .on("broadcast", { event: "kho_updated" }, (msg: any) => {
      const payload = (msg?.payload || {}) as KhoBroadcastPayload;
      if (payload.senderId === khoBroadcastSenderId) return;
      for (const listener of khoBroadcastListeners) {
        try {
          listener(payload);
        } catch {}
      }
    })
    .subscribe();
  sharedKhoBroadcastChannel = ch;
  return ch;
}

export function subscribeKhoGlobalBroadcast(
  onMessage: (payload: KhoBroadcastPayload) => void
): () => void {
  if (typeof window === "undefined") return () => undefined;
  khoBroadcastListeners.add(onMessage);
  ensureSharedKhoRealtimeChannel();

  let bc: BroadcastChannel | null = null;
  try {
    if (typeof BroadcastChannel !== "undefined") {
      bc = new BroadcastChannel(KHO_GLOBAL_SYNC_CHANNEL);
      bc.onmessage = (ev: MessageEvent) => {
        const data = (ev?.data || {}) as KhoBroadcastPayload;
        if (data.senderId === khoBroadcastSenderId) return;
        onMessage(data);
      };
    }
  } catch {}

  return () => {
    khoBroadcastListeners.delete(onMessage);
    try { bc?.close(); } catch {}
  };
}

/**
 * Cập nhật ngay tồn kho vải mới vào cache localStorage của máy hiện tại (0ms UI update)
 * và phát sự kiện cục bộ cho các component đang mở cùng tab/trình duyệt.
 */
export function applyFabricStockUpdatesToLocalCache(
  stockBySku: Record<string, number>
): void {
  if (typeof window === "undefined") return;
  const entries = Object.entries(stockBySku || {});
  if (entries.length === 0) return;

  try {
    const current = getInventory();
    const next: Record<string, KhoVai> = { ...current };
    let changed = false;
    for (const [sku, nextTonKho] of entries) {
      const cleanSku = String(sku || "").trim();
      if (!cleanSku) continue;
      const matchedKey = next[cleanSku]
        ? cleanSku
        : Object.keys(next).find((k) => k.trim().toUpperCase() === cleanSku.toUpperCase());
      const existing = matchedKey ? next[matchedKey] : undefined;
      if (matchedKey && existing) {
        const normalized = Math.max(0, Math.round((Number(nextTonKho) || 0) * 10000) / 10000);
        const nextTonCay = Math.round((normalized / 20) * 100) / 100;
        if (existing.tonKho !== normalized || existing.tonCay !== nextTonCay) {
          next[matchedKey] = { ...existing, tonKho: normalized, tonCay: nextTonCay };
          changed = true;
        }
      }
    }
    if (changed) {
      writeInventoryCache(next);
      window.dispatchEvent(new CustomEvent(KHO_VAI_LOCAL_UPDATED_EVENT));
    }
  } catch {
    /* bỏ qua lỗi storage */
  }
}

/**
 * Phát tín hiệu đồng bộ kho (Vải / Phụ liệu) tức thì sang các tab cùng máy (BroadcastChannel)
 * và các máy tính khác đang mở qua Supabase Realtime Broadcast.
 */
export function broadcastKhoGlobalChange(
  kind: "vai" | "phu-lieu" | "all",
  skus: string[] = []
): void {
  if (typeof window === "undefined") return;

  try {
    if (typeof BroadcastChannel !== "undefined") {
      const bc = new BroadcastChannel(KHO_GLOBAL_SYNC_CHANNEL);
      bc.postMessage({ kind, skus, senderId: khoBroadcastSenderId, ts: Date.now() });
      bc.close();
    }
  } catch {}

  const ch = ensureSharedKhoRealtimeChannel();
  if (!ch) return;
  try {
    const sendMsg = () => {
      void ch.send({
        type: "broadcast",
        event: "kho_updated",
        payload: { kind, skus, senderId: khoBroadcastSenderId, ts: Date.now() },
      });
    };
    if ((ch as any).state === "joined") {
      sendMsg();
    } else {
      setTimeout(() => {
        if ((ch as any).state === "joined") sendMsg();
      }, 350);
    }
  } catch {}
}

export async function syncInventoryWithSupabase(options?: {
  client?: KhoMutationClient | null;
}): Promise<void> {
  const db = options?.client ?? supabase;
  if (!options?.client && !isSupabaseEnabled) return;
  if (!db) return;
  try {
    // 2026-08-08 - Fix 404: bang kho co the chua ton tai, query khong crash
    const { data, error } = await db
      .from("kho")
      .select("sku, ten_vt, loai, loai_chi_tiet, mau_sac, dvt, don_gia, ton_kho, ton_toi_thieu, so_cay_nhap, ton_cay, ty_le_hao_hut, kho, ghi_chu")
      .eq("loai", KHO_VAI_LOAI);
    if (error) {
      // 404 = bang chua ton tai, 400 = schema chua co loai column
      // Silent fail - van dung localStorage
      if (error.code !== "PGRST116" && error.code !== "PGRST205") {
        console.warn("[inventory] Supabase sync skipped:", error.message);
      }
      return;
    }
    if (data) {
      const current = getInventory();
      const deletedSet = new Set(readDeletedVaiSkus());
      const remoteInventory: Record<string, KhoVai> = {};
      (data as KhoSupabaseRow[]).forEach((row) => {
        const cleanSku = String(row.sku || "").trim();
        if (!cleanSku) return;
        const upperSku = cleanSku.toUpperCase();
        // Supabase là nguồn chính: nếu mã vải đang tồn tại thật trên DB (kể cả vừa được
        // máy khác tạo lại sau khi xóa), gỡ khỏi danh sách xóa cục bộ để mọi máy đồng bộ giống nhau.
        if (deletedSet.has(upperSku)) {
          removeDeletedVaiSku(cleanSku);
          deletedSet.delete(upperSku);
        }
        const staticFallback = KHO_VAI.find((item) => item.maVT === cleanSku);
        remoteInventory[cleanSku] = fromSupabaseKhoRow(
          { ...row, sku: cleanSku },
          current[cleanSku] || staticFallback
        );
      });
      // Kể cả khi Supabase trả về mảng rỗng vẫn phải xoá cache cũ trên máy.
      writeInventoryCache(remoteInventory);
      if (typeof window !== "undefined" && typeof window.dispatchEvent === "function") {
        window.dispatchEvent(new CustomEvent(KHO_VAI_LOCAL_UPDATED_EVENT));
      }
    }
  } catch (err) {
    console.warn("[inventory] Sync error (silent):", err);
  }
}

export function subscribeInventoryChanges(onChange: () => void): () => void {
  if (typeof window === "undefined") return () => undefined;

  let active = true;
  let lastSyncAt = 0;
  let pendingTimer: ReturnType<typeof setTimeout> | null = null;

  const triggerSync = async (force = false) => {
    if (!active) return;
    const now = Date.now();
    if (!force && now - lastSyncAt < 3_500) return;
    lastSyncAt = now;
    await syncInventoryWithSupabase();
    if (active) onChange();
  };

  const scheduleSync = () => {
    if (!active) return;
    if (pendingTimer) clearTimeout(pendingTimer);
    pendingTimer = setTimeout(() => {
      pendingTimer = null;
      void triggerSync(true);
    }, 120);
  };

  const handleLocalEvent = () => {
    if (active) onChange();
  };
  window.addEventListener(KHO_VAI_LOCAL_UPDATED_EVENT, handleLocalEvent);

  const handleFocusOrVisible = () => {
    if (document.visibilityState === "visible") {
      void triggerSync(false);
    }
  };
  window.addEventListener("focus", handleFocusOrVisible);
  document.addEventListener("visibilitychange", handleFocusOrVisible);

  const unsubBroadcast = subscribeKhoGlobalBroadcast((payload) => {
    if (!payload.kind || payload.kind === "vai" || payload.kind === "all") {
      scheduleSync();
    }
  });

  let channel: any = null;
  if (isSupabaseEnabled && supabase && !LOCAL_ACCOUNT_MODE) {
    channel = supabase
      .channel(`kho-vai-realtime-${Math.random().toString(36).slice(2)}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "kho", filter: `loai=eq.${KHO_VAI_LOAI}` },
        () => {
          scheduleSync();
        }
      )
      .subscribe();
  }

  return () => {
    active = false;
    if (pendingTimer) clearTimeout(pendingTimer);
    window.removeEventListener(KHO_VAI_LOCAL_UPDATED_EVENT, handleLocalEvent);
    window.removeEventListener("focus", handleFocusOrVisible);
    document.removeEventListener("visibilitychange", handleFocusOrVisible);
    unsubBroadcast();
    if (channel) void supabase?.removeChannel(channel);
  };
}

export function getAllInventory(): KhoVai[] {
  return Object.values(getInventory());
}

export function getInventoryByMaVT(maVT: string): KhoVai | undefined {
  const inv = getInventory();
  if (inv[maVT]) return inv[maVT];
  const targetUpper = String(maVT || "").trim().toUpperCase();
  if (!targetUpper) return undefined;
  const matchedKey = Object.keys(inv).find((k) => k.trim().toUpperCase() === targetUpper);
  return matchedKey ? inv[matchedKey] : undefined;
}

export function truTonKho(phieu: PhieuWorkflow, user: any): TruTonKhoResult[] {
  const inv = getInventory();
  const results: TruTonKhoResult[] = [];

  const vai = goiYVai(phieu.phanLoai || "", phieu.mau || "");
  if (!vai || !vai.maVT) {
    results.push({
      ok: false,
      message: `Không tìm thấy vải cho màu "${phieu.mau || "N/A"}" của "${phieu.phanLoai}"`,
    });
    return results;
  }
  const maVT: string = vai.maVT;

  const sizeSL = parseSize(phieu.soLuongGiao, phieu.size);
  const tinh = tinhMan(phieu.phanLoai, sizeSL, "default");

  if (tinh.soMetCan === 0) {
    results.push({ ok: false, message: tinh.warning || "Không tính được màn" });
    return results;
  }

  const metTrenKg = vai.metTrenKg || 4; // Mặc định 1kg = 4m
  const kgCan = round(tinh.soMetCan / metTrenKg, 2);

  const v = inv[maVT];
  if (!v) {
    results.push({ ok: false, message: `Vải ${maVT} không có trong kho` });
    return results;
  }

  const tonKhoTruoc = v.tonKho;
  if (tonKhoTruoc < kgCan) {
    results.push({
      ok: false,
      maVT, tenVT: vai.tenVT,
      soMetTru: kgCan, tonKhoTruoc,
      message: `⚠️ Không đủ vải ${vai.tenVT}: tồn ${tonKhoTruoc}kg, cần ${kgCan}kg (thiếu ${(kgCan - tonKhoTruoc).toFixed(2)}kg)`,
    });
    return results;
  }

  const tonKhoSau = round(tonKhoTruoc - kgCan, 2);
  inv[maVT] = { ...v, tonKho: tonKhoSau };
  saveInventory(inv);

  results.push({
    ok: true,
    maVT, tenVT: vai.tenVT,
    soMetTru: kgCan, tonKhoTruoc, tonKhoSau,
    message: `✅ Trừ kho ${vai.tenVT}: -${kgCan}kg (${tonKhoTruoc}kg → ${tonKhoSau}kg)`,
  });

  logAudit({
    user, action: "update", module: "kho-vai",
    description: `Trừ kho vải ${vai.tenVT}: -${kgCan}kg cho phiếu ${phieu.id}`,
    resourceId: phieu.id, resourceName: phieu.id, success: true,
  });

  return results;
}

export function nhapKho(
  maVT: string,
  soLuong: number,
  user: any,
  ghiChu: string = "",
  options?: {
    ngay?: string;             // YYYY-MM-DD, mặc định hôm nay
    donGia?: number;           // đ/kg, mặc định lấy từ v.donGia
    nguonNhap?: string;        // NCC, mặc định rỗng
    nguoiThucHien?: string;    // Người thực hiện, mặc định user.name
    fallbackItem?: KhoVai;     // Dự phòng khi UI/caller đã có mã vải hợp lệ nhưng cache bị xóa/đầy
    skipRemoteSync?: boolean;  // Caller tự await upsertInventoryItem nên không fire-and-forget toàn bộ kho
  }
): TruTonKhoResult {
  const inv = getInventory();
  const targetUpper = String(maVT || "").trim().toUpperCase();
  let matchedKey = inv[maVT]
    ? maVT
    : Object.keys(inv).find((k) => k.trim().toUpperCase() === targetUpper);
  let v = matchedKey ? inv[matchedKey] : undefined;
  if (
    (!v || !matchedKey) &&
    options?.fallbackItem &&
    options.fallbackItem.maVT.trim().toUpperCase() === targetUpper
  ) {
    removeDeletedVaiSku(options.fallbackItem.maVT);
    matchedKey = options.fallbackItem.maVT.trim();
    v = { ...options.fallbackItem, maVT: matchedKey };
  }
  if (!v || !matchedKey) {
    return { ok: false, message: `Vải ${maVT} không có trong kho` };
  }
  const tonKhoTruoc = v.tonKho;
  const tonKhoSau = round(tonKhoTruoc + soLuong, 2);
  // Cập nhật đơn giá nếu có truyền vào (giúp đồng bộ giá mới nhất từ NCC)
  const donGiaMoi = options?.donGia ?? v.donGia;
  const nextInv: Record<string, KhoVai> = {
    ...inv,
    [matchedKey]: { ...v, tonKho: tonKhoSau, donGia: donGiaMoi },
  };
  if (options?.skipRemoteSync) {
    writeInventoryCache(nextInv);
  } else {
    saveInventory(nextInv);
  }

  // Build mô tả audit log đầy đủ hơn
  const nguonNhap = options?.nguonNhap ? ` NCC=${options.nguonNhap}` : "";
  const donGiaDesc = options?.donGia ? ` đơn giá=${options.donGia.toLocaleString()}đ` : "";
  const nguoiThucHien = options?.nguoiThucHien ? ` bởi ${options.nguoiThucHien}` : "";
  const ngayDesc = options?.ngay ? ` ngày ${options.ngay}` : "";

  void logAudit({
    user, action: "create", module: "kho-vai",
    description: `Nhập kho ${v.tenVT}: +${soLuong}kg (${tonKhoTruoc}kg → ${tonKhoSau}kg)${donGiaDesc}${nguonNhap}${nguoiThucHien}${ngayDesc}. ${ghiChu}`,
    resourceId: maVT, success: true,
    newValue: { soLuong, donGia: donGiaMoi, nguonNhap, nguoiThucHien: options?.nguoiThucHien, ngay: options?.ngay, ghiChu },
  }).catch(() => undefined);

  return {
    ok: true, maVT, tenVT: v.tenVT,
    soMetTru: soLuong, tonKhoTruoc, tonKhoSau,
    message: `✅ Nhập kho ${v.tenVT}: +${soLuong}kg`,
  };
}

export function resetInventory() {
  memoryInventory = null;
  memoryInventoryStorageRef = null;
  localStorage.removeItem(TON_KHO_KEY);
}

/** Reset về 0kg (không phải 500kg) — dùng khi nhập kho thực tế từ đầu */
export function resetInventoryToZero() {
  const inv = getInventory();
  Object.keys(inv).forEach((maVT) => {
    inv[maVT] = { ...inv[maVT], tonKho: 0 };
  });
  saveInventory(inv);
}

/** Cập nhật tonKho trực tiếp cho 1 loại vải (dùng khi chỉnh sửa thủ công) */
export function updateTonKho(maVT: string, tonKhoMoi: number): boolean {
  const inv = getInventory();
  if (!inv[maVT]) return false;
  inv[maVT] = { ...inv[maVT], tonKho: Math.max(0, tonKhoMoi) };
  saveInventory(inv);
  return true;
}

/** Cập nhật thông tin chung của 1 loại vải (tên, màu, đơn giá, tồn kho) */
export function updateVaiInfo(
  maVT: string,
  update: Partial<KhoVai>,
  options?: { skipRemoteSync?: boolean }
): boolean {
  const inv = getInventory();
  const targetUpper = String(maVT || "").trim().toUpperCase();
  const matchedKey = inv[maVT]
    ? maVT
    : Object.keys(inv).find((k) => k.trim().toUpperCase() === targetUpper);
  if (!matchedKey || !inv[matchedKey]) return false;
  const nextInv: Record<string, KhoVai> = {
    ...inv,
    [matchedKey]: { ...inv[matchedKey], ...update },
  };
  if (options?.skipRemoteSync) {
    writeInventoryCache(nextInv);
  } else {
    saveInventory(nextInv);
  }
  return true;
}

/** Thêm mã vải mới vào inventory (dùng khi tạo mã vải mới từ tab Danh mục) */
export function addNewVai(vai: Omit<KhoVai, "tonKho"> & { tonKho?: number }): boolean {
  removeDeletedVaiSku(vai.maVT);
  const inv = getInventory();
  if (inv[vai.maVT]) return false; // đã tồn tại
  const nextInv: Record<string, KhoVai> = {
    ...inv,
    [vai.maVT]: { ...vai, tonKho: vai.tonKho ?? 0 },
  };
  // Mẫu mới đã được caller ghi và chờ Supabase xác nhận trước. Chỉ cập nhật cache
  // tại đây để tránh mỗi lần thêm lại upsert toàn bộ danh sách, gây nghẽn khi nhập liên tục.
  writeInventoryCache(nextInv);
  return true;
}

// ============ PERSISTENT ẢNH VẢI (localStorage, survive F5) ============
const KHO_VAI_IMAGES_KEY = "mimin_kho_vai_images";

export function getVaiImages(): Record<string, string> {
  if (typeof window === "undefined") return { ...VAI_28_SWATCH_MAP };
  try {
    const raw = localStorage.getItem(KHO_VAI_IMAGES_KEY);
    const stored: Record<string, string> = raw ? JSON.parse(raw) : {};
    // Swatch chuẩn hóa in tên màu luôn được áp dụng
    const result: Record<string, string> = { ...VAI_28_SWATCH_MAP };
    for (const [k, v] of Object.entries(stored)) {
      if (typeof v === "string" && !v.includes("1787667") && !v.includes("1787648")) {
        result[k] = v;
      }
    }
    return result;
  } catch { return { ...VAI_28_SWATCH_MAP }; }
}

export function saveVaiImage(maVT: string, base64: string): void {
  const imgs = getVaiImages();
  imgs[maVT] = base64;
  localStorage.setItem(KHO_VAI_IMAGES_KEY, JSON.stringify(imgs));
}

export function removeVaiImage(maVT: string): void {
  const imgs = getVaiImages();
  delete imgs[maVT];
  localStorage.setItem(KHO_VAI_IMAGES_KEY, JSON.stringify(imgs));
}

function round(n: number, digits: number = 2): number {
  const f = Math.pow(10, digits);
  return Math.round(n * f) / f;
}

export interface BaoCaoVai {
  phieuId: string;
  lenhSX: string;
  maSP: string;
  phanLoai?: string;
  mau?: string;
  vai: string;
  soMetCan: number;
  soMetDat: number;
  soMetTon: number;
  donGiaVai: number;
  tienVai: number;
  ngayCat?: string;
}

export function baoCaoVaiTheoLSX(phieus: PhieuWorkflow[], lenhSX: string): BaoCaoVai[] {
  const cats = phieus.filter((p) => p.lenhSX === lenhSX && p.id.startsWith("CAT_"));
  return cats.map((p) => {
    const vai = goiYVai(p.phanLoai, p.mau);
    const sizeSL = parseSize(p.soLuongGiao, p.size);
    const tinh = tinhMan(p.phanLoai, sizeSL);
    const soMetDat = tinh.soMetCan * (p.soLuongDat / Math.max(1, p.soLuongGiao));
    const donGiaVai = vai?.donGia || 0;
    return {
      phieuId: p.id,
      lenhSX: p.lenhSX,
      maSP: p.maSP,
      phanLoai: p.phanLoai,
      mau: p.mau,
      vai: vai?.tenVT || "N/A",
      soMetCan: tinh.soMetCan,
      soMetDat: round(soMetDat, 2),
      soMetTon: round(tinh.soMetCan - soMetDat, 2),
      donGiaVai,
      tienVai: round(soMetDat * donGiaVai, 0),
      ngayCat: p.ngayHoanThanh,
    };
  });
}

// ============ TỰ ĐỘNG XUẤT KHO KHI CHUYỂN TRẠNG THÁI LỆNH CẮT → ĐANG CẮT ============
// Ghi 1 phiếu XUAT vào kho-store cho mỗi loại vải và phụ liệu trong Lệnh cắt
// Hàm này ghi vào localStorage key "mimin_kho_vai_v2" (cùng storage với kho-store.tsx)

const KHO_STORE_KEY = "mimin_kho_vai_v2";

export type KetQuaXuatKho = {
  ok: boolean;
  maVT: string;
  tenVT: string;
  soLuong: number;
  donVi: string;
  message: string;
};

// Ghi 1 giao dịch XUAT vào kho-store
function ghiXuatKho(
  maVT: string,
  tenVT: string,
  soLuong: number,
  donVi: string,
  donGia: number,
  lenhCatId: string,
  nguoiThucHien: string,
  ngay: string
): void {
  if (typeof window === "undefined") return;
  try {
    const raw = localStorage.getItem(KHO_STORE_KEY);
    const dsGD = raw ? JSON.parse(raw) : [];
    const nextNum = dsGD.length + 1;
    const newGD = {
      id: `GD-${String(nextNum).padStart(3, "0")}-${Date.now()}`,
      ngay,
      loai: "XUAT",
      maVT,
      tenVT,
      soLuong,
      donVi,
      donGia,
      thanhTien: soLuong * donGia,
      nguonNhap: lenhCatId, // dùng nguonNhap để ghi lệnh cắt nguồn
      nguoiThucHien,
      ghiChu: `Tự động xuất kho theo ${lenhCatId}`,
    };
    dsGD.push(newGD);
    localStorage.setItem(KHO_STORE_KEY, JSON.stringify(dsGD));

    // Đồng bộ lên Supabase ngầm
    if (isSupabaseEnabled && supabase) {
      supabase
        .from("kho_lich_su_giao_dich")
        .insert({
          id: newGD.id,
          ngay: newGD.ngay,
          loai: newGD.loai,
          ma_vt: newGD.maVT,
          ten_vt: newGD.tenVT,
          so_luong: newGD.soLuong,
          don_vi: newGD.donVi,
          don_gia: newGD.donGia,
          thanh_tien: newGD.thanhTien,
          nguon_nhap: newGD.nguonNhap,
          nguoi_thuc_hien: newGD.nguoiThucHien,
          ghi_chu: newGD.ghiChu,
        })
        .then(({ error }) => {
          if (error && error.code !== "PGRST116" && error.code !== "42P01") {
            console.warn("[inventory] Lỗi đồng bộ lịch sử kho:", error.message);
          }
        });
    }
  } catch (e) {
    console.error("[inventory] ghiXuatKho error:", e);
  }
}

export function xuatKhoChoLenhCat(
  lenhCat: {
    id: string;
    tongSL: number;
    dsMau: Array<{ maVai: string; dinhMuc: number; slDuKien: number; haoHut?: number; maVaiQuan?: string; dinhMucQuan?: number }>;
    dsPhuLieu: Array<{ maPL: string; tenPL: string; soLuong: number; donGia: number; dvt: string }>;
  },
  user: any
): KetQuaXuatKho[] {
  const results: KetQuaXuatKho[] = [];
  const ngay = new Date().toISOString().slice(0, 10);
  const nguoiThucHien = user?.name || user?.email || "Hệ thống";

  // ---- 1. Xuất kho VẢI ----
  for (const mau of lenhCat.dsMau) {
    if (!mau.maVai || !mau.dinhMuc || !mau.slDuKien) continue;

    const haoHut = mau.haoHut ?? 5; // % hao hụt mặc định 5%
    const soMetGoc = mau.dinhMuc * mau.slDuKien;
    const soMetCan = round(soMetGoc * (1 + haoHut / 100), 2);

    const vai = KHO_VAI.find((v) => v.maVT === mau.maVai);
    const tenVai = vai?.tenVT || mau.maVai;
    const donGia = vai?.donGia || 0;
    const dvt = vai?.dvt || "kg";

    ghiXuatKho(mau.maVai, tenVai, soMetCan, dvt, donGia, lenhCat.id, nguoiThucHien, ngay);

    results.push({
      ok: true,
      maVT: mau.maVai,
      tenVT: tenVai,
      soLuong: soMetCan,
      donVi: dvt,
      message: `✅ Xuất vải ${tenVai}: -${soMetCan}${dvt} (${mau.slDuKien} SP × ${mau.dinhMuc}${dvt} + ${haoHut}% hao hụt)`,
    });

    // Nếu là bộ (áo + quần) → xuất thêm vải quần
    if (mau.maVaiQuan && mau.dinhMucQuan) {
      const soMetQuan = round(mau.dinhMucQuan * mau.slDuKien * (1 + haoHut / 100), 2);
      const vaiQuan = KHO_VAI.find((v) => v.maVT === mau.maVaiQuan);
      const tenVaiQuan = vaiQuan?.tenVT || mau.maVaiQuan;
      const donGiaQuan = vaiQuan?.donGia || 0;
      const dvtQuan = vaiQuan?.dvt || "kg";

      ghiXuatKho(mau.maVaiQuan, tenVaiQuan, soMetQuan, dvtQuan, donGiaQuan, lenhCat.id, nguoiThucHien, ngay);

      results.push({
        ok: true,
        maVT: mau.maVaiQuan,
        tenVT: tenVaiQuan,
        soLuong: soMetQuan,
        donVi: dvtQuan,
        message: `✅ Xuất vải quần ${tenVaiQuan}: -${soMetQuan}${dvtQuan}`,
      });
    }
  }

  // ---- 2. Xuất kho PHỤ LIỆU (bo cổ, chỉ, cúc...) ----
  for (const pl of lenhCat.dsPhuLieu) {
    if (!pl.maPL || !pl.soLuong) continue;

    const vatTu = KHO_VAT_TU.find((v) => v.maVT === pl.maPL);
    const donGia = vatTu?.donGia || pl.donGia || 0;
    const dvt = vatTu?.dvt || pl.dvt || "cái";

    ghiXuatKho(pl.maPL, pl.tenPL, pl.soLuong, dvt, donGia, lenhCat.id, nguoiThucHien, ngay);

    results.push({
      ok: true,
      maVT: pl.maPL,
      tenVT: pl.tenPL,
      soLuong: pl.soLuong,
      donVi: dvt,
      message: `✅ Xuất phụ liệu ${pl.tenPL}: -${pl.soLuong} ${dvt}`,
    });
  }

  // Ghi audit log tổng hợp
  logAudit({
    user: {
      id: user?.email || "system",
      email: user?.email || "",
      name: user?.name || user?.email || "Hệ thống",
      role: "system",
      title: "",
      source: "demo",
    },
    action: "update",
    module: "kho-vai",
    description: `Tự động xuất kho theo ${lenhCat.id}: ${results.length} loại vật tư`,
    resourceId: lenhCat.id,
    resourceName: lenhCat.id,
    success: true,
  });

  return results;
}
