import {
  buildRemoteAccessoryRows,
  type KhoAccessoryItem,
  type RemoteKhoLightweightRow,
} from "../app/(main)/kho-phu-lieu/accessory-utils";
import { LOCAL_ACCOUNT_MODE } from "./local-account-mode";
import { isSupabaseEnabled, supabase } from "./supabase/client";
import {
  applyStockUpdatesToAccessoryCache,
  computeAccessoryDeductionPlan,
  formatTonKhoPhuLieu,
  KHO_VAI_TX_STORAGE_KEY,
  readCachedAccessoryInventory,
  readDeletedAccessorySkus,
  readImagesAccessoryCache,
  shouldDeductAccessoryStockOnSave,
  tinhPhuLieuCanTheoMaPL,
  writeCachedAccessoryInventory,
  type LenhCatPhuLieuDeductionInput,
} from "./kho-phu-lieu-deduct";

export * from "./kho-phu-lieu-deduct";

export interface KhoPhuLieuLoadResult<T extends KhoAccessoryItem> {
  items: T[];
  fromRemote: boolean;
  remoteRows: RemoteKhoLightweightRow[];
}

/**
 * Loads Kho Phu Lieu using lightweight paginated columns (omitting heavy base64 `ghi_chu`)
 * matching both `KhoPhuLieuPage` and `LenhCatModal`, then merges with cached custom SKUs
 * and `standardCatalog` (`KHO_VAT_TU`) while respecting `mimin_kho_phuLieu_deleted`.
 */
export async function loadKhoPhuLieuLightweight<T extends KhoAccessoryItem>(
  standardCatalog: T[]
): Promise<KhoPhuLieuLoadResult<T>> {
  const cachedItems = readCachedAccessoryInventory(standardCatalog);

  if (!isSupabaseEnabled || !supabase || LOCAL_ACCOUNT_MODE) {
    return { items: cachedItems, fromRemote: false, remoteRows: [] };
  }

  try {
    const remoteRows: RemoteKhoLightweightRow[] = [];
    let queryError: { message: string } | null = null;

    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await supabase
        .from("kho")
        .select(
          "sku, ten_vt, loai_chi_tiet, mau_sac, dvt, don_gia, ton_kho, ton_toi_thieu, so_cay_nhap, ton_cay, ty_le_hao_hut, kho"
        )
        .or("loai.eq.Phu lieu,loai.eq.Phụ liệu,kho.eq.Kho phụ liệu")
        .order("sku")
        .range(offset, offset + 999);

      if (error) {
        queryError = error;
        break;
      }

      const batch = (data || []) as RemoteKhoLightweightRow[];
      remoteRows.push(...batch);
      if (batch.length < 1000) break;
    }

    if (queryError || remoteRows.length === 0) {
      return { items: cachedItems, fromRemote: false, remoteRows: [] };
    }

    const cachedMap = new Map<string, T>(cachedItems.map((item) => [item.maVT, item]));
    const cachedImagesMap = readImagesAccessoryCache();
    const deletedSkus = readDeletedAccessorySkus();

    const merged = buildRemoteAccessoryRows<T>({
      remoteRows,
      standardCatalog,
      cachedMap,
      cachedImagesMap,
      deletedSkus,
    });

    if (merged.length > 0) {
      writeCachedAccessoryInventory(merged);
      return { items: merged, fromRemote: true, remoteRows };
    }

    return { items: cachedItems, fromRemote: false, remoteRows };
  } catch {
    return { items: cachedItems, fromRemote: false, remoteRows: [] };
  }
}

function appendLocalAccessoryTransactions(
  rows: Array<{
    id: string;
    ngay: string;
    loai: "XUAT" | "NHAP";
    loaiKho: "phu-lieu";
    maVT: string;
    tenVT: string;
    soLuong: number;
    donVi: string;
    donGia: number;
    thanhTien: number;
    nguoiThucHien: string;
    ghiChu: string;
  }>
) {
  if (typeof window === "undefined" || rows.length === 0) return;
  try {
    const raw = localStorage.getItem(KHO_VAI_TX_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    const list = Array.isArray(parsed) ? parsed : [];
    localStorage.setItem(KHO_VAI_TX_STORAGE_KEY, JSON.stringify([...list, ...rows]));
  } catch {}
}

/**
 * Reconciles accessory warehouse stock (`ton_kho` in Supabase `kho` + local cache +
 * `giao_dich_kho`) for a confirmed Cutting Order using idempotent delta tracking
 * (`bangCOGS.phuLieuDaTru`).
 */
export async function truTonKhoPhuLieuTheoLenhCat(args: {
  lenhId: string;
  dsPhuLieu: LenhCatPhuLieuDeductionInput[];
  isBo: boolean;
  phuLieuDaTruCu: Record<string, number>;
  khoPhuLieuList?: KhoAccessoryItem[];
  standardCatalog?: KhoAccessoryItem[];
  nguoiThucHien: string;
}): Promise<{
  phuLieuDaTruMoi: Record<string, number>;
  daXuat: string[];
  daHoan: string[];
  loi: string[];
  tonKhoSauTru: Record<string, number>;
}> {
  const {
    lenhId,
    dsPhuLieu,
    isBo,
    phuLieuDaTruCu,
    khoPhuLieuList = [],
    standardCatalog = [],
    nguoiThucHien,
  } = args;

  const daXuat: string[] = [];
  const daHoan: string[] = [];
  const loi: string[] = [];
  const tonKhoSauTru: Record<string, number> = {};

  const canBySku = tinhPhuLieuCanTheoMaPL(dsPhuLieu, isBo, khoPhuLieuList);
  const allSkus = Array.from(
    new Set([...Object.keys(canBySku), ...Object.keys(phuLieuDaTruCu || {})])
  );

  if (allSkus.length === 0) {
    return {
      phuLieuDaTruMoi: { ...(phuLieuDaTruCu || {}) },
      daXuat,
      daHoan,
      loi,
      tonKhoSauTru,
    };
  }

  let hasLiveSession = false;
  if (isSupabaseEnabled && supabase && !LOCAL_ACCOUNT_MODE) {
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      hasLiveSession = Boolean(sessionData?.session);
    } catch {
      hasLiveSession = false;
    }
  }

  const localItemBySku = new Map<string, KhoAccessoryItem>();
  for (const item of [...readCachedAccessoryInventory(standardCatalog), ...khoPhuLieuList]) {
    if (item?.maVT) localItemBySku.set(item.maVT.trim(), item);
  }

  const remoteMetaBySku = new Map<
    string,
    { tenVT: string; dvt: string; donGia: number; tonKho: number }
  >();
  const currentStockBySku: Record<string, number | undefined> = {};

  if (hasLiveSession && supabase) {
    const { data: rows, error } = await supabase
      .from("kho")
      .select("sku, ten_vt, dvt, don_gia, ton_kho")
      .in("sku", allSkus);

    if (error) {
      loi.push(`Không đọc được tồn kho phụ liệu (${error.message})`);
      return {
        phuLieuDaTruMoi: { ...(phuLieuDaTruCu || {}) },
        daXuat,
        daHoan,
        loi,
        tonKhoSauTru,
      };
    }

    for (const row of rows || []) {
      const sku = String(row.sku || "").trim();
      if (!sku) continue;
      const ton = Number(row.ton_kho) || 0;
      currentStockBySku[sku] = ton;
      remoteMetaBySku.set(sku, {
        tenVT: String(row.ten_vt || sku),
        dvt: String(row.dvt || "cái"),
        donGia: Number(row.don_gia) || 0,
        tonKho: ton,
      });
    }
  } else {
    for (const sku of allSkus) {
      const item = localItemBySku.get(sku);
      if (item) {
        currentStockBySku[sku] = Number(item.tonKho) || 0;
      }
    }
  }

  const plan = computeAccessoryDeductionPlan(
    canBySku,
    phuLieuDaTruCu || {},
    currentStockBySku
  );
  const nextPhuLieuDaTru: Record<string, number> = { ...plan.nextPhuLieuDaTru };
  const nowIso = new Date().toISOString();
  const todayYmd = nowIso.slice(0, 10);
  const localTxToAppend: Parameters<typeof appendLocalAccessoryTransactions>[0] = [];

  for (const step of plan.updates) {
    const rowFallback = dsPhuLieu.find((r) => (r.maPL || "").trim() === step.sku);
    const localMeta = localItemBySku.get(step.sku);
    const remoteMeta = remoteMetaBySku.get(step.sku);
    const ten = remoteMeta?.tenVT || localMeta?.tenVT || rowFallback?.tenPL || step.sku;
    const dvt = remoteMeta?.dvt || localMeta?.dvt || rowFallback?.dvt || "cái";
    const donGia = remoteMeta?.donGia ?? localMeta?.donGia ?? Number(rowFallback?.donGia || 0);

    if (step.missingInKho) {
      if (step.delta > 0) {
        loi.push(`${ten} (${step.sku}): chưa có mã này trong Kho phụ liệu`);
      }
      continue;
    }

    if (Math.abs(step.thayDoi) < 0.0001) {
      if (step.thieu > 0) {
        loi.push(
          `${ten}: kho phụ liệu chỉ còn ${formatTonKhoPhuLieu(step.tonCu ?? 0)} ${dvt}, thiếu ${formatTonKhoPhuLieu(step.thieu)} ${dvt}`
        );
      }
      continue;
    }

    if (hasLiveSession && supabase) {
      const { error: updErr } = await supabase
        .from("kho")
        .update({ ton_kho: step.tonMoi, updated_at: nowIso })
        .eq("sku", step.sku);

      if (updErr) {
        if (step.daTruCu > 0) nextPhuLieuDaTru[step.sku] = step.daTruCu;
        else delete nextPhuLieuDaTru[step.sku];
        loi.push(`${ten}: lỗi cập nhật tồn kho (${updErr.message})`);
        continue;
      }

      const txPayload = {
        id: `GD-PL-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`,
        ngay: todayYmd,
        loai: step.thayDoi > 0 ? "XUAT" : "NHAP",
        loai_kho: "phu-lieu",
        ma_vt: step.sku,
        ten_vt: ten,
        so_luong: Math.abs(step.thayDoi),
        don_vi: dvt,
        don_gia: donGia,
        thanh_tien: Math.round(Math.abs(step.thayDoi) * donGia),
        nguoi_thuc_hien: nguoiThucHien,
        ghi_chu:
          step.thayDoi > 0
            ? `Xuất phụ liệu theo lệnh cắt ${lenhId}`
            : `Hoàn phụ liệu về kho do điều chỉnh lệnh ${lenhId}`,
      };
      await supabase
        .from("giao_dich_kho")
        .insert(txPayload)
        .then(({ error }) => {
          if (error) {
            console.warn(`[lenh-cat] Không ghi được giao dịch kho phụ liệu ${step.sku}:`, error.message);
          }
        });
    } else {
      localTxToAppend.push({
        id: `GD-PL-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`,
        ngay: todayYmd,
        loai: step.thayDoi > 0 ? "XUAT" : "NHAP",
        loaiKho: "phu-lieu",
        maVT: step.sku,
        tenVT: ten,
        soLuong: Math.abs(step.thayDoi),
        donVi: dvt,
        donGia,
        thanhTien: Math.round(Math.abs(step.thayDoi) * donGia),
        nguoiThucHien,
        ghiChu:
          step.thayDoi > 0
            ? `Xuất phụ liệu theo lệnh cắt ${lenhId}`
            : `Hoàn phụ liệu về kho do điều chỉnh lệnh ${lenhId}`,
      });
    }

    tonKhoSauTru[step.sku] = step.tonMoi;

    if (step.thayDoi > 0) {
      daXuat.push(
        `${ten}: -${formatTonKhoPhuLieu(step.thayDoi)} ${dvt} (còn ${formatTonKhoPhuLieu(step.tonMoi)} ${dvt})`
      );
      if (step.thieu > 0) {
        loi.push(
          `${ten}: kho chỉ còn ${formatTonKhoPhuLieu(step.tonCu ?? 0)} ${dvt}, thiếu ${formatTonKhoPhuLieu(step.thieu)} ${dvt}`
        );
      }
    } else {
      daHoan.push(
        `${ten}: +${formatTonKhoPhuLieu(-step.thayDoi)} ${dvt} (còn ${formatTonKhoPhuLieu(step.tonMoi)} ${dvt})`
      );
    }
  }

  if (localTxToAppend.length > 0) {
    appendLocalAccessoryTransactions(localTxToAppend);
  }

  if (Object.keys(tonKhoSauTru).length > 0) {
    applyStockUpdatesToAccessoryCache(tonKhoSauTru, standardCatalog);
  }

  return {
    phuLieuDaTruMoi: nextPhuLieuDaTru,
    daXuat,
    daHoan,
    loi,
    tonKhoSauTru,
  };
}

export { shouldDeductAccessoryStockOnSave };
