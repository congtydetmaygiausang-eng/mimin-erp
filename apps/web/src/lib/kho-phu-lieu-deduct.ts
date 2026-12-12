import {
  findKhoPhuLieuMatch,
  inferBrand,
  isBoAccessory,
  isLenhCatCoBoCo,
  matchBoByColor,
  resolveBoColorForMau,
  type KhoVatTuInput,
} from "./dieu-phoi-vat-tu";

import {
  compactAccessoryForCache,
  hasLegacyReplacedAccessory,
  mergeAccessoryInventory,
  type KhoAccessoryItem,
} from "../app/(main)/kho-phu-lieu/accessory-utils";
import type { LenhCat, MauVai } from "./data/lenh-cat-store";

export const PL_IMAGES_KEY = "mimin_kho_phuLieu_images";
export const PL_INVENTORY_KEY = "mimin_kho_phuLieu_custom";
export const PL_DELETED_KEY = "mimin_kho_phuLieu_deleted";
export const KHO_VAI_TX_STORAGE_KEY = "mimin_kho_vai_v2";
export const KHO_PHU_LIEU_UPDATED_EVENT = "mimin_kho_phu_lieu_updated";

export interface LenhCatPhuLieuDeductionInput {
  maPL?: string;
  tenPL?: string;
  soLuong?: number;
  donGia?: number;
  dvt?: string;
  apDungCho?: "ao" | "quan" | "chung";
}

export interface AccessoryDeductionStep {
  sku: string;
  daTruCu: number;
  canSL: number;
  delta: number;
  thayDoi: number;
  tonCu: number | undefined;
  tonMoi: number;
  thieu: number;
  missingInKho: boolean;
}

export function roundAccessoryQty(value: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 10000) / 10000;
}

export function formatTonKhoPhuLieu(value: number): string {
  return new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 2 }).format(
    Math.max(0, Number(value) || 0)
  );
}

export function readDeletedAccessorySkus(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(PL_DELETED_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed)
      ? parsed.map((s) => String(s || "").trim().toUpperCase()).filter(Boolean)
      : [];
  } catch {
    return [];
  }
}

export function readImagesAccessoryCache(): Record<string, string> {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(PL_IMAGES_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, string>)
      : {};
  } catch {
    return {};
  }
}

export function writeCachedAccessoryInventory<T extends KhoAccessoryItem>(items: T[]): void {
  if (typeof window === "undefined") return;
  try {
    const compacted = items.map((item) => compactAccessoryForCache(item, false));
    localStorage.setItem(PL_INVENTORY_KEY, JSON.stringify(compacted));
  } catch {
    try {
      const minimal = items.map((item) => compactAccessoryForCache(item, true));
      localStorage.setItem(PL_INVENTORY_KEY, JSON.stringify(minimal));
    } catch {}
  }
}

export function readCachedAccessoryInventory<T extends KhoAccessoryItem>(
  standardCatalog: T[]
): T[] {
  const deletedSkus = readDeletedAccessorySkus();
  const deletedSet = new Set(deletedSkus);

  if (typeof window !== "undefined") {
    try {
      const raw = localStorage.getItem(PL_INVENTORY_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as T[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          const filtered =
            deletedSet.size > 0
              ? parsed.filter((item) => !deletedSet.has(String(item.maVT || "").trim().toUpperCase()))
              : parsed;
          if (hasLegacyReplacedAccessory(filtered)) {
            const cleaned = mergeAccessoryInventory(filtered, standardCatalog, deletedSkus);
            writeCachedAccessoryInventory(cleaned);
            return cleaned;
          }
          if (filtered.length > 0) return filtered;
        }
      }
    } catch {}
  }

  return mergeAccessoryInventory([], standardCatalog, deletedSkus);
}

export function applyStockUpdatesToAccessoryCache<T extends KhoAccessoryItem>(
  stockBySku: Record<string, number>,
  standardCatalog: T[] = []
): T[] {
  const entries = Object.entries(stockBySku);
  if (entries.length === 0) return [];

  const normalizedStock = new Map<string, number>();
  for (const [sku, ton] of entries) {
    const upper = sku.trim().toUpperCase();
    if (upper) normalizedStock.set(upper, roundAccessoryQty(Math.max(0, Number(ton) || 0)));
  }

  const baseList = readCachedAccessoryInventory(standardCatalog);
  if (baseList.length === 0) return [];

  let changed = false;
  const nextList = baseList.map((item) => {
    const upper = (item.maVT || "").trim().toUpperCase();
    if (!normalizedStock.has(upper)) return item;
    const nextTon = normalizedStock.get(upper)!;
    if (Number(item.tonKho) === nextTon) return item;
    changed = true;
    return { ...item, tonKho: nextTon };
  });

  if (changed) {
    writeCachedAccessoryInventory(nextList);
  }

  if (typeof window !== "undefined") {
    try {
      window.dispatchEvent(
        new CustomEvent(KHO_PHU_LIEU_UPDATED_EVENT, {
          detail: { stockBySku },
        })
      );
    } catch {}
  }

  return nextList;
}

export interface AccessoryOrderContext {
  loaiSP?: string;
  tenSP?: string;
  maSP?: string;
  thuongHieu?: string;
  dsMau?: Array<
    Pick<MauVai, "ten" | "slDuKien" | "slThucTe" | "boCoTheoMau" | "mauPhoi" | "mauPhoiQuan">
  >;
}

/**
 * Aggregates required accessory AND woven collar (Bo cổ) quantities per warehouse SKU
 * for a cutting order:
 * - Resolves case-insensitive SKUs, `PL-MOI-<ts>-<ALIAS>` codes, and exact/safe name matches.
 * - Matches `BOCO-AUTO-*` / color-based Bo items and auto-extracts Bo cổ from `dsMau` on `AoTru`/`BoTru` orders when omitted from `dsPhuLieu`.
 * - Excludes pants-only accessories on shirt-only orders, excludes Bo cổ on Cổ Tròn orders, and ignores unmatched free-text (`PL-MOI-*`) items.
 */
export function tinhPhuLieuCanTheoMaPL(
  dsPhuLieu: LenhCatPhuLieuDeductionInput[],
  isBo: boolean,
  khoPhuLieuList: Array<{ maVT?: string; tenVT?: string; loai?: string; mauSac?: string; tonKho?: number }> = [],
  orderCtx?: AccessoryOrderContext
): Record<string, number> {
  const normalizedKho: KhoVatTuInput[] = [];
  const khoBySku = new Map<string, KhoVatTuInput>();
  for (const item of khoPhuLieuList) {
    const sku = (item.maVT || "").trim();
    if (!sku) continue;
    const normItem: KhoVatTuInput = {
      maVT: sku,
      tenVT: item.tenVT || "",
      loai: item.loai || "",
      mauSac: item.mauSac,
      tonKho: item.tonKho,
    };
    normalizedKho.push(normItem);
    khoBySku.set(sku.toUpperCase(), normItem);
  }

  const coBoCo = orderCtx ? isLenhCatCoBoCo(orderCtx as Pick<LenhCat, "loaiSP" | "tenSP">) : true;
  const brand = orderCtx
    ? inferBrand({
        tenSP: orderCtx.tenSP || "",
        maSP: orderCtx.maSP || "",
        thuongHieu: orderCtx.thuongHieu as LenhCat["thuongHieu"],
      })
    : "polomimin";

  const result: Record<string, number> = {};
  let hasResolvedBo = false;

  for (const row of dsPhuLieu || []) {
    if (!isBo && row.apDungCho === "quan") continue;
    const rawCode = (row.maPL || "").trim();
    const rawName = (row.tenPL || "").trim();
    if (!rawCode && !rawName) continue;

    const qty = roundAccessoryQty(Number(row.soLuong) || 0);
    if (qty <= 0) continue;

    const upperCode = rawCode.toUpperCase();
    const isDynamicFreeCode = upperCode.startsWith("PL-MOI-");
    const isAutoBoCode = upperCode.startsWith("BOCO-AUTO-");

    const { matched, resolvedSku } = findKhoPhuLieuMatch(
      rawCode,
      rawName,
      brand,
      khoBySku,
      normalizedKho
    );

    const isBoRow =
      isAutoBoCode ||
      isBoAccessory(rawCode || resolvedSku, rawName || matched?.tenVT || "", matched);

    if (isBoRow && !coBoCo) continue;

    let canonicalSku = matched?.maVT || "";
    if (!canonicalSku && isBoRow) {
      const boColorHint = rawName.replace(/^bo\s*(c[oổ]\s*)?[-–:]?\s*/i, "").trim() || rawName;
      const boMatched = matchBoByColor(boColorHint, normalizedKho);
      if (boMatched?.maVT) {
        canonicalSku = boMatched.maVT;
      }
    }

    if (!canonicalSku) {
      if (isDynamicFreeCode) {
        // Giữ lại nếu đã giải được alias thực (VD: PL-MOI-...-THEBAI -> PL-114/PL-117),
        // còn chuỗi tự do không khớp kho (VD: PL-MOI-123456) thì bỏ qua.
        if (resolvedSku && resolvedSku !== upperCode) {
          canonicalSku = resolvedSku;
        } else {
          continue;
        }
      } else if (isAutoBoCode || !rawCode) {
        continue;
      } else {
        canonicalSku = khoBySku.get(upperCode)?.maVT || rawCode;
      }
    }

    if (isBoRow) {
      hasResolvedBo = true;
    }
    result[canonicalSku] = roundAccessoryQty((result[canonicalSku] || 0) + qty);
  }

  // Nếu đơn Áo trụ / Bộ trụ chưa có dòng Bo cổ rõ ràng trong dsPhuLieu,
  // tự khớp Bo cổ theo từng màu trong dsMau giống logic của dieu-phoi-vat-tu.
  if (!hasResolvedBo && coBoCo && orderCtx?.dsMau && orderCtx.dsMau.length > 0 && normalizedKho.length > 0) {
    for (const mau of orderCtx.dsMau) {
      const thucTe = Number(mau.slThucTe) || 0;
      const qty = roundAccessoryQty(thucTe > 0 ? thucTe : Number(mau.slDuKien) || 0);
      if (qty <= 0) continue;
      const colorName = resolveBoColorForMau({
        ten: mau.ten || "",
        boCoTheoMau: mau.boCoTheoMau as MauVai["boCoTheoMau"],
        mauPhoi: mau.mauPhoi,
        mauPhoiQuan: mau.mauPhoiQuan,
      });
      const matchedBo = matchBoByColor(colorName, normalizedKho);
      if (matchedBo?.maVT) {
        result[matchedBo.maVT] = roundAccessoryQty((result[matchedBo.maVT] || 0) + qty);
      }
    }
  }

  return result;
}

/**
 * Computes idempotent delta stock updates for accessories by comparing required order quantities
 * against quantities already deducted (`phuLieuDaTruCu`).
 * Partial deduction updates `nextPhuLieuDaTru` only by what was actually deducted so later restocks
 * can deduct the remaining shortage cleanly without double-deducting.
 */
export function computeAccessoryDeductionPlan(
  canBySku: Record<string, number>,
  phuLieuDaTruCu: Record<string, number>,
  currentStockBySku: Record<string, number | undefined>
): { updates: AccessoryDeductionStep[]; nextPhuLieuDaTru: Record<string, number> } {
  const nextPhuLieuDaTru: Record<string, number> = { ...phuLieuDaTruCu };
  const updates: AccessoryDeductionStep[] = [];
  const allSkus = Array.from(new Set([...Object.keys(canBySku), ...Object.keys(phuLieuDaTruCu)]));

  for (const sku of allSkus) {
    const canSL = roundAccessoryQty(canBySku[sku] || 0);
    const daTruCu = roundAccessoryQty(phuLieuDaTruCu[sku] || 0);
    const delta = roundAccessoryQty(canSL - daTruCu);

    if (Math.abs(delta) < 0.0001) {
      if (canSL > 0) nextPhuLieuDaTru[sku] = canSL;
      else delete nextPhuLieuDaTru[sku];
      continue;
    }

    const rawTon = currentStockBySku[sku];
    if (rawTon === undefined || rawTon === null || !Number.isFinite(Number(rawTon))) {
      updates.push({
        sku,
        daTruCu,
        canSL,
        delta,
        thayDoi: 0,
        tonCu: undefined,
        tonMoi: 0,
        thieu: delta > 0 ? delta : 0,
        missingInKho: true,
      });
      continue;
    }

    const tonCu = roundAccessoryQty(Math.max(0, Number(rawTon) || 0));
    const thayDoi = delta > 0 ? roundAccessoryQty(Math.min(delta, tonCu)) : delta;
    const tonMoi = roundAccessoryQty(Math.max(0, tonCu - thayDoi));
    const thieu = delta > 0 ? roundAccessoryQty(Math.max(0, delta - thayDoi)) : 0;
    const daTruMoi = roundAccessoryQty(Math.max(0, daTruCu + thayDoi));

    if (daTruMoi > 0) nextPhuLieuDaTru[sku] = daTruMoi;
    else delete nextPhuLieuDaTru[sku];

    updates.push({
      sku,
      daTruCu,
      canSL,
      delta,
      thayDoi,
      tonCu,
      tonMoi,
      thieu,
      missingInKho: false,
    });
  }

  return { updates, nextPhuLieuDaTru };
}

/**
 * Determines whether saving a cutting order should reconcile accessory stock.
 * Draft saves (`Nhap`) never deduct stock. Untouched legacy non-draft orders created
 * before accessory tracking (`editingPhuLieuDaTru === undefined` on `ChuyenTiep`/`HoanThanh`/`DangCat`)
 * are preserved unchanged unless they transition from `Nhap` / `DaTao`.
 */
export function shouldDeductAccessoryStockOnSave(params: {
  status: string;
  editingTrangThai?: string;
  editingPhuLieuDaTru?: Record<string, number>;
}): boolean {
  const { status, editingTrangThai, editingPhuLieuDaTru } = params;
  if (status !== "DaTao" && status !== "ChuyenTiep") return false;
  if (!editingTrangThai) return true;
  if (editingTrangThai === "Nhap" || editingTrangThai === "DaTao") return true;
  return editingPhuLieuDaTru !== undefined;
}
