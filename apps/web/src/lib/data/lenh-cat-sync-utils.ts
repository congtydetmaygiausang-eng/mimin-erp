import type { LenhCat } from "./lenh-cat-store";

export const LENH_CAT_VISIBILITY_DOC_ID = "__lenh_cat_visibility_v1__";

export function isInternalConfigDocId(id?: string | null): boolean {
  const s = String(id || "").trim();
  return s.startsWith("__") && s.endsWith("__") && s.length > 4;
}

export function applyRealtimeInsertOrUpdateLenhCat(params: {
  currentList: LenhCat[];
  incomingOrder: LenhCat;
  pendingHiddenMap: ReadonlyMap<string, boolean>;
  pendingDeleteSet: ReadonlySet<string>;
  recentlyDeletedAtMap: ReadonlyMap<string, number>;
  now?: number;
  recentDeleteGraceMs?: number;
}): LenhCat[] {
  const {
    currentList,
    incomingOrder,
    pendingHiddenMap,
    pendingDeleteSet,
    recentlyDeletedAtMap,
    now = Date.now(),
    recentDeleteGraceMs = 15_000,
  } = params;

  const id = incomingOrder.id;
  if (!id) return currentList;
  if (pendingDeleteSet.has(id)) return currentList;

  const deletedAt = recentlyDeletedAtMap.get(id);
  if (deletedAt !== undefined && now - deletedAt < recentDeleteGraceMs) {
    return currentList;
  }

  const nextOrder: LenhCat = pendingHiddenMap.has(id)
    ? { ...incomingOrder, daAn: Boolean(pendingHiddenMap.get(id)) }
    : { ...incomingOrder, daAn: Boolean(incomingOrder.daAn) };

  const existingIdx = currentList.findIndex((item) => item.id === id);
  if (existingIdx >= 0) {
    return currentList.map((item, idx) => (idx === existingIdx ? nextOrder : item));
  }
  return [nextOrder, ...currentList];
}

export function applyRealtimeDeleteLenhCat(
  currentList: LenhCat[],
  deletedId: string
): LenhCat[] {
  if (!deletedId) return currentList;
  const filtered = currentList.filter((item) => item.id !== deletedId);
  return filtered.length === currentList.length ? currentList : filtered;
}

function isHeavyInlineDataUri(value: unknown): boolean {
  return typeof value === "string" && value.startsWith("data:") && value.length > 2048;
}

export function stripHeavyMediaForLocalCache(order: LenhCat): LenhCat {
  return {
    ...order,
    hinhAnh: isHeavyInlineDataUri(order.hinhAnh) ? "" : order.hinhAnh,
    soDoChinh: isHeavyInlineDataUri(order.soDoChinh) ? "" : order.soDoChinh,
    pdfSoDoChinh: isHeavyInlineDataUri(order.pdfSoDoChinh) ? "" : order.pdfSoDoChinh,
    soDoPhoi: isHeavyInlineDataUri(order.soDoPhoi) ? "" : order.soDoPhoi,
    pdfSoDoPhoi: isHeavyInlineDataUri(order.pdfSoDoPhoi) ? "" : order.pdfSoDoPhoi,
    soDoAo: isHeavyInlineDataUri(order.soDoAo) ? "" : order.soDoAo,
    soDoQuan: isHeavyInlineDataUri(order.soDoQuan) ? "" : order.soDoQuan,
    hinhMauInTheu: isHeavyInlineDataUri(order.hinhMauInTheu) ? "" : order.hinhMauInTheu,
    dsMau: (order.dsMau || []).map((m) => ({
      ...m,
      img: isHeavyInlineDataUri(m.img) ? "" : m.img,
      imgQuan: isHeavyInlineDataUri(m.imgQuan) ? "" : m.imgQuan,
    })),
  };
}

export function selectCompactLenhCatCacheItems(
  items: LenhCat[],
  dummyOrderIds: ReadonlySet<string>
): LenhCat[] {
  return items.filter((item) => {
    if (!dummyOrderIds.has(item.id)) return true;
    if (!item.daAn) return true;
    if (item.tongSLThucTe || item.tongSLThucTeAo || item.tongSLThucTeQuan) return true;
    if (item.trangThai && item.trangThai !== "DangCat") return true;
    return (item.phanCong || []).some((pc) => {
      const isCat = pc.id === "cat" || pc.tenCongDoan?.toLowerCase().includes("cắt");
      return pc.trangThaiCD !== (isCat ? "dang_lam" : "cho_giao") || (pc.soLuongHoanThanh || 0) > 0;
    });
  });
}

export function serializeCompactLenhCatCache(
  items: LenhCat[],
  dummyOrderIds: ReadonlySet<string>,
  maxChars = 2_400_000
): string {
  const compact = selectCompactLenhCatCacheItems(items, dummyOrderIds);
  const fullJson = JSON.stringify(compact);
  if (fullJson.length <= maxChars) return fullJson;
  const stripped = compact.map(stripHeavyMediaForLocalCache);
  return JSON.stringify(stripped);
}

export interface RemoteDummyVisibility {
  hiddenMap: Record<string, boolean>;
  deletedIds: string[];
}

export function normalizeRemoteDummyVisibility(raw: unknown): RemoteDummyVisibility {
  if (!raw || typeof raw !== "object") {
    return { hiddenMap: {}, deletedIds: [] };
  }
  const obj = raw as { hiddenMap?: unknown; deletedIds?: unknown };
  const hiddenMap: Record<string, boolean> = {};
  if (obj.hiddenMap && typeof obj.hiddenMap === "object" && !Array.isArray(obj.hiddenMap)) {
    for (const [k, v] of Object.entries(obj.hiddenMap)) {
      if (k && typeof v === "boolean") hiddenMap[k] = v;
    }
  }
  const deletedIds = Array.isArray(obj.deletedIds)
    ? Array.from(new Set(obj.deletedIds.map((x) => String(x || "").trim()).filter(Boolean)))
    : [];
  return { hiddenMap, deletedIds };
}

/**
 * Lấy giá trị số hữu hạn đầu tiên trong danh sách (giữ nguyên số `0` thay vì
 * bị toán tử `||` biến thành `undefined` khi map từ DB hoặc cache).
 */
export function pickOptionalFiniteNumber(...values: unknown[]): number | undefined {
  for (const val of values) {
    if (val === null || val === undefined || val === "") continue;
    const num = Number(val);
    if (Number.isFinite(num)) return num;
  }
  return undefined;
}

/**
 * Chuẩn hóa cache Lệnh cắt từ localStorage để sửa các bản ghi cũ bị mất `tongSL`
 * (ví dụ lệnh nháp `tong_sl = 0` từng bị serialize mất trường).
 */
export function normalizeCachedLenhCatList(parsed: unknown): LenhCat[] | null {
  if (!Array.isArray(parsed)) return null;
  return parsed
    .filter((item): item is LenhCat => Boolean(item && typeof item === "object"))
    .map((item) => {
      const anyItem = item as LenhCat & { tong_sl?: unknown; tongSl?: unknown };
      return {
        ...item,
        tongSL: pickOptionalFiniteNumber(item.tongSL, anyItem.tong_sl, anyItem.tongSl) ?? 0,
        dsMau: Array.isArray(item.dsMau) ? item.dsMau : [],
        phanCong: Array.isArray(item.phanCong) ? item.phanCong : [],
      };
    });
}

export const LIGHT_SELECT_OMITTED_DOC_KEYS = [
  "soDoAo",
  "soDoQuan",
  "soDoChinh",
  "pdfSoDoChinh",
  "soDoPhoi",
  "pdfSoDoPhoi",
  "hinhMauInTheu",
  "fileGocInTheu",
] as const;

export const TAI_LIEU_SAN_XUAT_ALL_KEYS = [
  "loaiSoDoPhoi",
  "daiSoDoAo",
  "soDoAo",
  "daiSoDoQuan",
  "soDoQuan",
  "soDoChinh",
  "pdfSoDoChinh",
  "khoSoDoChinh",
  "daiSoDoChinh",
  "soDoPhoi",
  "pdfSoDoPhoi",
  "khoSoDoPhoi",
  "daiSoDoPhoi",
  "ghiChuSoDoChinh",
  "ghiChuSoDoPhoi",
  "daCoSoDo",
  "hinhMauInTheu",
  "fileGocInTheu",
  "ghiChuInTheu",
  "ghiChuKyThuat",
  "phuTrachSoDo",
  "thuongHieu",
  "donGiaPhiERP",
  "coCheManPJ",
  "daAn",
  "hinhAnh",
  "tongSLThucTeAo",
  "tongSLThucTeQuan",
] as const;

/**
 * Khi đồng bộ danh sách bằng `LENH_CAT_LIGHT_SELECT`, các trường ảnh/sơ đồ không được
 * select về. Nếu bản ghi cục bộ (từ cache hoặc chi tiết đã nạp) đã có sẵn URL hợp lệ,
 * giữ nguyên tạm thời cho tới khi bước nạp chi tiết nền ghi đè bản chuẩn từ Supabase.
 */
export function preserveMediaOnLightOrder(
  mappedOrder: LenhCat,
  localOrder?: LenhCat | null
): LenhCat {
  if (!localOrder) return mappedOrder;
  const localTl = ((localOrder.bangCOGS as any)?.taiLieuSanXuat || {}) as Record<string, any>;
  const mappedTl = ((mappedOrder.bangCOGS as any)?.taiLieuSanXuat || {}) as Record<string, any>;
  const nextTl: Record<string, any> = { ...mappedTl };
  const patchTop: Record<string, any> = {};
  let changed = false;

  for (const key of LIGHT_SELECT_OMITTED_DOC_KEYS) {
    const mappedVal = (mappedOrder as Record<string, any>)[key];
    const localVal = (localOrder as Record<string, any>)[key] ?? localTl[key];
    if ((mappedVal === undefined || mappedVal === "") && localVal !== undefined && localVal !== "") {
      patchTop[key] = localVal;
      nextTl[key] = localVal;
      changed = true;
    }
  }

  if (!mappedOrder.hinhAnh && localOrder.hinhAnh) {
    patchTop.hinhAnh = localOrder.hinhAnh;
    changed = true;
  }

  if (!changed) return mappedOrder;
  return {
    ...mappedOrder,
    ...patchTop,
    bangCOGS: {
      ...(mappedOrder.bangCOGS || {}),
      taiLieuSanXuat: nextTl,
    } as any,
  };
}

/**
 * Ghép `bang_cogs` chuẩn xác khi cập nhật lệnh cắt: luôn lấy `remoteCogs.taiLieuSanXuat`
 * làm nền tảng gốc, tuyệt đối không để `bangCOGS.taiLieuSanXuat` rút gọn (từ light select)
 * ghi đè xóa mất ảnh In/Thêu hoặc Sơ đồ đã lưu trên Supabase.
 */
export function mergeAuthoritativeBangCogs(params: {
  remoteCogs?: Record<string, any> | null;
  patchOrder?: Partial<LenhCat> | null;
  currentOrder?: Partial<LenhCat> | null;
}): Record<string, any> {
  const remoteCogs =
    params.remoteCogs && typeof params.remoteCogs === "object" ? params.remoteCogs : {};
  const patchOrder = params.patchOrder || {};
  const currentOrder = params.currentOrder || {};

  const patchCogs =
    patchOrder.bangCOGS && typeof patchOrder.bangCOGS === "object"
      ? (patchOrder.bangCOGS as Record<string, any>)
      : {};
  const currentCogs =
    currentOrder.bangCOGS && typeof currentOrder.bangCOGS === "object"
      ? (currentOrder.bangCOGS as Record<string, any>)
      : {};

  const remoteTl =
    remoteCogs.taiLieuSanXuat && typeof remoteCogs.taiLieuSanXuat === "object"
      ? (remoteCogs.taiLieuSanXuat as Record<string, any>)
      : {};
  const patchTl =
    patchCogs.taiLieuSanXuat && typeof patchCogs.taiLieuSanXuat === "object"
      ? (patchCogs.taiLieuSanXuat as Record<string, any>)
      : {};
  const currentTl =
    currentCogs.taiLieuSanXuat && typeof currentCogs.taiLieuSanXuat === "object"
      ? (currentCogs.taiLieuSanXuat as Record<string, any>)
      : {};

  const mergedTaiLieu: Record<string, any> = {
    ...currentTl,
    ...patchTl,
    ...remoteTl,
  };

  for (const key of TAI_LIEU_SAN_XUAT_ALL_KEYS) {
    const explicitPatch = (patchOrder as Record<string, any>)[key];
    if (explicitPatch !== undefined) {
      mergedTaiLieu[key] = explicitPatch;
      continue;
    }
    if (remoteTl[key] !== undefined) {
      mergedTaiLieu[key] = remoteTl[key];
      continue;
    }
    const fallbackVal = (currentOrder as Record<string, any>)[key] ?? currentTl[key] ?? patchTl[key];
    if (fallbackVal !== undefined) {
      mergedTaiLieu[key] = fallbackVal;
    }
  }

  mergedTaiLieu.daCoSoDo = Boolean(mergedTaiLieu.daCoSoDo ?? false);
  mergedTaiLieu.daAn = Boolean(mergedTaiLieu.daAn ?? false);

  return {
    ...remoteCogs,
    ...currentCogs,
    ...patchCogs,
    taiLieuSanXuat: mergedTaiLieu,
  };
}

/**
 * Chia danh sách ID cần nạp `bang_cogs` đầy đủ thành các lô nhỏ:
 * ưu tiên toàn bộ lệnh đang mở (`!== "HoanThanh"`) trước, lệnh đã hoàn thành sau,
 * và bỏ qua các lệnh đã có cache trùng `updated_at`.
 */
export function planBangCogsHydrationBatches(params: {
  rows: Array<{ id: string; trang_thai?: string; trangThai?: string; updated_at?: string; updatedAt?: string }>;
  cachedUpdatedAtById: ReadonlyMap<string, string>;
  activeBatchSize?: number;
  doneBatchSize?: number;
}): { activeBatches: string[][]; doneBatches: string[][] } {
  const activeBatchSize = Math.max(1, params.activeBatchSize ?? 5);
  const doneBatchSize = Math.max(1, params.doneBatchSize ?? 10);
  const activeIds: string[] = [];
  const doneIds: string[] = [];

  for (const row of params.rows) {
    const id = String(row?.id || "").trim();
    if (!id) continue;
    const remoteUpdatedAt = String(row.updated_at ?? row.updatedAt ?? "");
    const cachedUpdatedAt = params.cachedUpdatedAtById.get(id);
    if (cachedUpdatedAt !== undefined && (!remoteUpdatedAt || cachedUpdatedAt === remoteUpdatedAt)) {
      continue;
    }
    const status = String(row.trang_thai ?? row.trangThai ?? "");
    if (status === "HoanThanh") {
      doneIds.push(id);
    } else {
      activeIds.push(id);
    }
  }

  const chunk = (ids: string[], size: number): string[][] => {
    const out: string[][] = [];
    for (let i = 0; i < ids.length; i += size) {
      out.push(ids.slice(i, i + size));
    }
    return out;
  };

  return {
    activeBatches: chunk(activeIds, activeBatchSize),
    doneBatches: chunk(doneIds, doneBatchSize),
  };
}
