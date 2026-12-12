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
