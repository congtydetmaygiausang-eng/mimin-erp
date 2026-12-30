import {
  buildKhoPhuLieuUpdatePayload,
  buildRemoteAccessoryRows,
  type KhoAccessoryItem,
  type RemoteKhoLightweightRow,
} from "../app/(main)/kho-phu-lieu/accessory-utils";
import { resolveWarehouseLoaiChiTiet } from "./bo-soc-builder";
import { LOCAL_ACCOUNT_MODE } from "./local-account-mode";
import type { PhieuDatNccPhuLieu } from "./data/phieu-dat-ncc";
import { isSupabaseEnabled, supabase } from "./supabase/client";
import {
  applyStockUpdatesToAccessoryCache,
  computeAccessoryDeductionPlan,
  formatTonKhoPhuLieu,
  KHO_PHU_LIEU_UPDATED_EVENT,
  KHO_VAI_TX_STORAGE_KEY,
  readCachedAccessoryInventory,
  readDeletedAccessorySkus,
  readImagesAccessoryCache,
  roundAccessoryQty,
  shouldDeductAccessoryStockOnSave,
  tinhPhuLieuCanTheoMaPL,
  writeCachedAccessoryInventory,
  type AccessoryOrderContext,
  type LenhCatPhuLieuDeductionInput,
} from "./kho-phu-lieu-deduct";
import { broadcastKhoGlobalChange, subscribeKhoGlobalBroadcast } from "./inventory-engine";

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
  orderCtx?: AccessoryOrderContext;
}): Promise<{
  phuLieuDaTruMoi: Record<string, number>;
  daXuat: string[];
  daHoan: string[];
  loi: string[];
  tonKhoSauTru: Record<string, number>;
  rollback: () => Promise<void>;
}> {
  const {
    lenhId,
    dsPhuLieu,
    isBo,
    phuLieuDaTruCu,
    khoPhuLieuList = [],
    standardCatalog = [],
    nguoiThucHien,
    orderCtx,
  } = args;

  const daXuat: string[] = [];
  const daHoan: string[] = [];
  const loi: string[] = [];
  const tonKhoSauTru: Record<string, number> = {};

  const hasLiveSession = isSupabaseEnabled && Boolean(supabase) && !LOCAL_ACCOUNT_MODE;
  let effectiveKhoPhuLieuList = khoPhuLieuList;
  if (hasLiveSession && effectiveKhoPhuLieuList.length === 0) {
    try {
      const liveLoaded = await loadKhoPhuLieuLightweight(standardCatalog);
      if (liveLoaded.items.length > 0) {
        effectiveKhoPhuLieuList = liveLoaded.items;
      }
    } catch { /* fallback cache bên dưới */ }
  }

  const canBySku = tinhPhuLieuCanTheoMaPL(
    dsPhuLieu,
    isBo,
    effectiveKhoPhuLieuList,
    orderCtx
  );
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
      rollback: async () => {},
    };
  }

  const localItemBySku = new Map<string, KhoAccessoryItem>();
  for (const item of [...readCachedAccessoryInventory(standardCatalog), ...effectiveKhoPhuLieuList]) {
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
        rollback: async () => {},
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
  const supabaseTxToInsert: Array<{
    id: string;
    ngay: string;
    loai: "XUAT" | "NHAP";
    loai_kho: "phu-lieu";
    ma_vt: string;
    ten_vt: string;
    so_luong: number;
    don_vi: string;
    don_gia: number;
    thanh_tien: number;
    nguoi_thuc_hien: string;
    ghi_chu: string;
  }> = [];
  const appliedRollbackSteps: Array<{ sku: string; delta: number; prevTonCu: number; gdId: string }> = [];

  type StepOutcome = {
    sku: string;
    ten: string;
    dvt: string;
    donGia: number;
    thayDoi: number;
    tonCu: number;
    tonMoi: number;
    thieu: number;
    missingInKho: boolean;
    daTruCu: number;
    errorMsg?: string;
    gdId?: string;
  };

  const outcomes = await Promise.all(
    plan.updates.map(async (step): Promise<StepOutcome> => {
      const rowFallback = dsPhuLieu.find((r) => (r.maPL || "").trim() === step.sku);
      const localMeta = localItemBySku.get(step.sku);
      const remoteMeta = remoteMetaBySku.get(step.sku);
      const ten = remoteMeta?.tenVT || localMeta?.tenVT || rowFallback?.tenPL || step.sku;
      const dvt = remoteMeta?.dvt || localMeta?.dvt || rowFallback?.dvt || "cái";
      const donGia = remoteMeta?.donGia ?? localMeta?.donGia ?? Number(rowFallback?.donGia || 0);

      if (step.missingInKho) {
        return {
          sku: step.sku,
          ten,
          dvt,
          donGia,
          thayDoi: 0,
          tonCu: 0,
          tonMoi: 0,
          thieu: step.delta > 0 ? step.delta : 0,
          missingInKho: true,
          daTruCu: step.daTruCu,
          errorMsg: step.delta > 0 ? `${ten} (${step.sku}): chưa có mã này trong Kho phụ liệu` : undefined,
        };
      }

      if (Math.abs(step.thayDoi) < 0.0001) {
        return {
          sku: step.sku,
          ten,
          dvt,
          donGia,
          thayDoi: 0,
          tonCu: step.tonCu ?? 0,
          tonMoi: step.tonCu ?? 0,
          thieu: step.thieu,
          missingInKho: false,
          daTruCu: step.daTruCu,
          errorMsg:
            step.thieu > 0
              ? `${ten}: kho phụ liệu chỉ còn ${formatTonKhoPhuLieu(step.tonCu ?? 0)} ${dvt}, thiếu ${formatTonKhoPhuLieu(step.thieu)} ${dvt}`
              : undefined,
        };
      }

      let finalTonCu = step.tonCu ?? 0;
      let finalThayDoi = step.thayDoi;
      let finalTonMoi = step.tonMoi;
      let finalThieu = step.thieu;

      if (hasLiveSession && supabase) {
        let updated = false;
        let lastErrMsg = "";
        for (let attempt = 0; attempt < 2; attempt++) {
          const { data: updRows, error: updErr } = await supabase
            .from("kho")
            .update({ ton_kho: finalTonMoi, updated_at: nowIso })
            .eq("sku", step.sku)
            .eq("ton_kho", finalTonCu)
            .select("sku");

          if (updErr) {
            lastErrMsg = updErr.message;
            break;
          }
          if (Array.isArray(updRows) && updRows.length > 0) {
            updated = true;
            break;
          }

          // Tồn kho vừa bị máy khác thay đổi đồng thời -> đọc lại tồn mới nhất và tính lại chênh lệch
          const { data: freshRow, error: freshErr } = await supabase
            .from("kho")
            .select("ton_kho")
            .eq("sku", step.sku)
            .maybeSingle();
          if (freshErr || !freshRow) {
            lastErrMsg = freshErr?.message || "Tồn kho vừa thay đổi đồng thời";
            break;
          }
          const latestTon = roundAccessoryQty(Math.max(0, Number(freshRow.ton_kho) || 0));
          if (Math.abs(latestTon - finalTonCu) < 0.0001) {
            lastErrMsg = "Không cập nhật được tồn kho (có thể thiếu quyền cập nhật hoặc dòng chưa tồn tại)";
            break;
          }
          finalTonCu = latestTon;
          finalThayDoi = step.delta > 0 ? roundAccessoryQty(Math.min(step.delta, finalTonCu)) : step.delta;
          finalTonMoi = roundAccessoryQty(Math.max(0, finalTonCu - finalThayDoi));
          finalThieu = step.delta > 0 ? roundAccessoryQty(Math.max(0, step.delta - finalThayDoi)) : 0;
        }

        if (!updated) {
          return {
            sku: step.sku,
            ten,
            dvt,
            donGia,
            thayDoi: 0,
            tonCu: finalTonCu,
            tonMoi: finalTonCu,
            thieu: finalThieu,
            missingInKho: false,
            daTruCu: step.daTruCu,
            errorMsg: `${ten}: lỗi cập nhật tồn kho (${lastErrMsg || "xung đột dữ liệu"})`,
          };
        }

        const gdId = `GD-PL-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
        return {
          sku: step.sku,
          ten,
          dvt,
          donGia,
          thayDoi: finalThayDoi,
          tonCu: finalTonCu,
          tonMoi: finalTonMoi,
          thieu: finalThieu,
          missingInKho: false,
          daTruCu: step.daTruCu,
          gdId,
        };
      }

      return {
        sku: step.sku,
        ten,
        dvt,
        donGia,
        thayDoi: finalThayDoi,
        tonCu: finalTonCu,
        tonMoi: finalTonMoi,
        thieu: finalThieu,
        missingInKho: false,
        daTruCu: step.daTruCu,
      };
    })
  );

  for (const out of outcomes) {
    if (out.errorMsg) {
      if (out.thayDoi === 0 && !out.missingInKho) {
        if (out.daTruCu > 0) nextPhuLieuDaTru[out.sku] = out.daTruCu;
        else delete nextPhuLieuDaTru[out.sku];
      }
      loi.push(out.errorMsg);
      continue;
    }
    if (out.missingInKho || Math.abs(out.thayDoi) < 0.0001) {
      continue;
    }

    const daTruMoi = roundAccessoryQty(Math.max(0, out.daTruCu + out.thayDoi));
    if (daTruMoi > 0) nextPhuLieuDaTru[out.sku] = daTruMoi;
    else delete nextPhuLieuDaTru[out.sku];

    if (hasLiveSession && supabase && out.gdId) {
      appliedRollbackSteps.push({
        sku: out.sku,
        delta: out.thayDoi,
        prevTonCu: out.tonCu,
        gdId: out.gdId,
      });
      supabaseTxToInsert.push({
        id: out.gdId,
        ngay: todayYmd,
        loai: out.thayDoi > 0 ? "XUAT" : "NHAP",
        loai_kho: "phu-lieu",
        ma_vt: out.sku,
        ten_vt: out.ten,
        so_luong: Math.abs(out.thayDoi),
        don_vi: out.dvt,
        don_gia: out.donGia,
        thanh_tien: Math.round(Math.abs(out.thayDoi) * out.donGia),
        nguoi_thuc_hien: nguoiThucHien,
        ghi_chu:
          out.thayDoi > 0
            ? `Xuất phụ liệu theo lệnh cắt ${lenhId}`
            : `Hoàn phụ liệu về kho do hoàn chuyển tiếp / điều chỉnh lệnh ${lenhId}`,
      });
    } else {
      localTxToAppend.push({
        id: `GD-PL-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`,
        ngay: todayYmd,
        loai: out.thayDoi > 0 ? "XUAT" : "NHAP",
        loaiKho: "phu-lieu",
        maVT: out.sku,
        tenVT: out.ten,
        soLuong: Math.abs(out.thayDoi),
        donVi: out.dvt,
        donGia: out.donGia,
        thanhTien: Math.round(Math.abs(out.thayDoi) * out.donGia),
        nguoiThucHien,
        ghiChu:
          out.thayDoi > 0
            ? `Xuất phụ liệu theo lệnh cắt ${lenhId}`
            : `Hoàn phụ liệu về kho do hoàn chuyển tiếp / điều chỉnh lệnh ${lenhId}`,
      });
    }

    tonKhoSauTru[out.sku] = out.tonMoi;

    if (out.thayDoi > 0) {
      daXuat.push(
        `${out.ten}: -${formatTonKhoPhuLieu(out.thayDoi)} ${out.dvt} (còn ${formatTonKhoPhuLieu(out.tonMoi)} ${out.dvt})`
      );
      if (out.thieu > 0) {
        loi.push(
          `${out.ten}: kho chỉ còn ${formatTonKhoPhuLieu(out.tonCu)} ${out.dvt}, thiếu ${formatTonKhoPhuLieu(out.thieu)} ${out.dvt}`
        );
      }
    } else {
      daHoan.push(
        `${out.ten}: +${formatTonKhoPhuLieu(-out.thayDoi)} ${out.dvt} (còn ${formatTonKhoPhuLieu(out.tonMoi)} ${out.dvt})`
      );
    }
  }

  if (hasLiveSession && supabase && supabaseTxToInsert.length > 0) {
    const { error: batchTxErr } = await supabase.from("giao_dich_kho").insert(supabaseTxToInsert);
    if (batchTxErr) {
      console.warn(`[lenh-cat] Không ghi được giao dịch kho phụ liệu (${lenhId}):`, batchTxErr.message);
    }
  }

  if (localTxToAppend.length > 0) {
    appendLocalAccessoryTransactions(localTxToAppend);
  }

  if (Object.keys(tonKhoSauTru).length > 0) {
    applyStockUpdatesToAccessoryCache(tonKhoSauTru, standardCatalog);
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent(KHO_PHU_LIEU_UPDATED_EVENT));
      broadcastKhoGlobalChange("phu-lieu", Object.keys(tonKhoSauTru));
    }
  }

  const rollback = async () => {
    if (!hasLiveSession || !supabase || appliedRollbackSteps.length === 0) return;
    await Promise.all(
      appliedRollbackSteps.map(async (entry) => {
        try {
          const { data: curRow } = await supabase!
            .from("kho")
            .select("ton_kho")
            .eq("sku", entry.sku)
            .maybeSingle();
          const currentTon = curRow ? Number(curRow.ton_kho) || 0 : entry.prevTonCu;
          const restored = roundAccessoryQty(Math.max(0, currentTon + entry.delta));
          await supabase!
            .from("kho")
            .update({ ton_kho: restored, updated_at: new Date().toISOString() })
            .eq("sku", entry.sku);
        } catch {}
      })
    );
    const txIds = appliedRollbackSteps.map((s) => s.gdId).filter(Boolean);
    if (txIds.length > 0) {
      await supabase.from("giao_dich_kho").delete().in("id", txIds);
    }
    if (typeof window !== "undefined") {
      broadcastKhoGlobalChange("phu-lieu", appliedRollbackSteps.map((s) => s.sku));
    }
  };

  return {
    phuLieuDaTruMoi: nextPhuLieuDaTru,
    daXuat,
    daHoan,
    loi,
    tonKhoSauTru,
    rollback,
  };
}

/**
 * Lắng nghe thay đổi Kho Phụ Liệu real-time trên toàn bộ máy tính & tab trình duyệt:
 * - Supabase `postgres_changes` trên bảng `kho` (không lọc cứng `loai=eq.Phu lieu` để không bỏ sót "Phụ liệu" có dấu)
 * - Kênh Broadcast liên máy `mimin_kho_global_sync` + cùng máy `KHO_PHU_LIEU_UPDATED_EVENT`
 * - Tự đồng bộ khi tab quay lại trạng thái `visible` / `focus`.
 */
export function subscribeAccessoryChanges(onChange: () => void): () => void {
  if (typeof window === "undefined") return () => undefined;

  let active = true;
  let lastTriggerAt = 0;
  let pendingTimer: ReturnType<typeof setTimeout> | null = null;

  const trigger = (force = false) => {
    if (!active) return;
    const now = Date.now();
    if (!force && now - lastTriggerAt < 3_500) return;
    lastTriggerAt = now;
    onChange();
  };

  const schedule = () => {
    if (!active) return;
    if (pendingTimer) clearTimeout(pendingTimer);
    pendingTimer = setTimeout(() => {
      pendingTimer = null;
      trigger(true);
    }, 150);
  };

  const handleLocal = () => trigger(true);
  window.addEventListener(KHO_PHU_LIEU_UPDATED_EVENT, handleLocal);

  const handleFocus = () => {
    if (document.visibilityState === "visible") trigger(false);
  };
  window.addEventListener("focus", handleFocus);
  document.addEventListener("visibilitychange", handleFocus);

  const unsubBroadcast = subscribeKhoGlobalBroadcast((payload) => {
    if (!payload.kind || payload.kind === "phu-lieu" || payload.kind === "all") {
      schedule();
    }
  });

  let channel: any = null;
  if (isSupabaseEnabled && supabase && !LOCAL_ACCOUNT_MODE) {
    channel = supabase
      .channel(`kho-phu-lieu-realtime-${Math.random().toString(36).slice(2)}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "kho" },
        (payload: any) => {
          const loai = String((payload?.new as any)?.loai || (payload?.old as any)?.loai || "").trim();
          if (loai === "Vai") return;
          schedule();
        }
      )
      .subscribe();
  }

  return () => {
    active = false;
    if (pendingTimer) clearTimeout(pendingTimer);
    window.removeEventListener(KHO_PHU_LIEU_UPDATED_EVENT, handleLocal);
    window.removeEventListener("focus", handleFocus);
    document.removeEventListener("visibilitychange", handleFocus);
    unsubBroadcast();
    if (channel) void supabase?.removeChannel(channel);
  };
}

export interface NhapKhoFromPoResult {
  alreadyImported: boolean;
  importedItems: { sku: string; tenVT: string; qtyAdded: number; tonMoi: number; dvt: string }[];
  unmatchedItems: string[];
  errors: string[];
  tonKhoSauNhap: Record<string, number>;
}

/**
 * Nhập kho phụ liệu/Bo một lần (idempotent theo `order.daNhapKhoAt`) khi phiếu đặt NCC đã về kho.
 * Cộng `ton_kho` trên Supabase `kho` + ghi lịch sử `giao_dich_kho` + đồng bộ local cache & phát event KHSX.
 */
export async function nhapKhoTuPhieuDatNcc(args: {
  order: PhieuDatNccPhuLieu;
  standardCatalog?: KhoAccessoryItem[];
  nguoiThucHien: string;
}): Promise<NhapKhoFromPoResult> {
  const { order, standardCatalog = [], nguoiThucHien } = args;

  if (order.daNhapKhoAt) {
    return {
      alreadyImported: true,
      importedItems: [],
      unmatchedItems: [],
      errors: [],
      tonKhoSauNhap: {},
    };
  }

  const rawItems =
    Array.isArray(order.items) && order.items.length > 0
      ? order.items
      : [
          {
            id: order.id,
            maVatTu: order.maVatTu,
            tenVatTu: order.tenVatTu,
            mauSac: order.mauSac,
            quyCach: order.quyCach,
            donVi: order.donVi || "bộ",
            soLuong: order.soLuong,
            donGiaMua: order.donGiaMua,
            donGiaBan: order.donGiaBan,
            hinhAnh: "",
          },
        ];

  const baseCatalog = readCachedAccessoryInventory(standardCatalog);
  const bySkuUpper = new Map<string, KhoAccessoryItem>();
  const byNormName = new Map<string, KhoAccessoryItem>();
  const normText = (v?: string) =>
    String(v || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[đĐ]/g, "d")
      .toLowerCase()
      .trim();

  for (const item of [...standardCatalog, ...baseCatalog]) {
    if (!item?.maVT) continue;
    const upper = item.maVT.trim().toUpperCase();
    bySkuUpper.set(upper, item);
    if (item.tenVT) byNormName.set(normText(item.tenVT), item);
  }

  // Gom số lượng nhập theo SKU (tự giữ metadata để khởi tạo SKU mới nếu là Bo Sọc / vật tư đặt mới)
  const aggregated = new Map<
    string,
    {
      sku: string;
      tenVT: string;
      qty: number;
      dvt: string;
      donGia: number;
      mauSac: string;
      quyCach: string;
      hinhAnh: string;
    }
  >();
  const unmatchedItems: string[] = [];

  for (const row of rawItems) {
    const qty = roundAccessoryQty(Number(row.soLuong) || 0);
    if (qty <= 0) continue;
    const rawSku = String(row.maVatTu || "").trim().toUpperCase();
    const matched =
      (rawSku ? bySkuUpper.get(rawSku) : undefined) ||
      (row.tenVatTu ? byNormName.get(normText(row.tenVatTu)) : undefined);
    const resolvedSku = (matched?.maVT || rawSku).trim().toUpperCase();

    if (!resolvedSku) {
      unmatchedItems.push(row.tenVatTu || "Vật tư chưa có SKU");
      continue;
    }

    const prev = aggregated.get(resolvedSku);
    if (prev) {
      prev.qty = roundAccessoryQty(prev.qty + qty);
    } else {
      aggregated.set(resolvedSku, {
        sku: matched?.maVT || resolvedSku,
        tenVT: matched?.tenVT || row.tenVatTu || resolvedSku,
        qty,
        dvt: matched?.dvt || row.donVi || "bộ",
        donGia: Number(row.donGiaMua ?? matched?.donGia) || 0,
        mauSac: matched?.mauSac || row.mauSac || "",
        quyCach: matched?.ghiChu || row.quyCach || "",
        hinhAnh: matched?.hinhAnh || row.hinhAnh || "",
      });
    }
  }

  const importedItems: NhapKhoFromPoResult["importedItems"] = [];
  const errors: string[] = [];
  const tonKhoSauNhap: Record<string, number> = {};
  const newlyCreatedCacheItems: KhoAccessoryItem[] = [];
  const hasLiveSession = isSupabaseEnabled && Boolean(supabase) && !LOCAL_ACCOUNT_MODE;
  const nowIso = new Date().toISOString();
  const todayYmd = nowIso.slice(0, 10);
  const localTxToAppend: Parameters<typeof appendLocalAccessoryTransactions>[0] = [];

  const skusToFetch = Array.from(aggregated.values()).map((x) => x.sku);
  const remoteStockBySku = new Map<string, number>();

  if (hasLiveSession && supabase && skusToFetch.length > 0) {
    const { data: rows, error: selErr } = await supabase
      .from("kho")
      .select("sku, ton_kho")
      .in("sku", skusToFetch);
    if (!selErr && Array.isArray(rows)) {
      for (const r of rows as { sku?: string | null; ton_kho?: number | null }[]) {
        if (r.sku) {
          remoteStockBySku.set(r.sku.trim().toUpperCase(), Number(r.ton_kho) || 0);
        }
      }
    }
  }

  for (const entry of aggregated.values()) {
    const upper = entry.sku.trim().toUpperCase();
    const cachedItem = bySkuUpper.get(upper);
    const hasRemote = remoteStockBySku.has(upper);

    const tonCu = hasRemote
      ? remoteStockBySku.get(upper)!
      : Math.max(0, Number(cachedItem?.tonKho) || 0);
    const tonMoi = roundAccessoryQty(tonCu + entry.qty);

    const newItemDraft: KhoAccessoryItem = {
      maVT: entry.sku,
      tenVT: entry.tenVT,
      loai: resolveWarehouseLoaiChiTiet({
        maVatTu: entry.sku,
        tenVatTu: entry.tenVT,
      }),
      mauSac: entry.mauSac,
      dvt: entry.dvt,
      donGia: entry.donGia,
      tonKho: tonMoi,
      tonToiThieu: 0,
      kho: "Kho phụ liệu",
      ghiChu: entry.quyCach || `Tạo tự động từ phiếu đặt NCC ${order.maPhieu}`,
      hinhAnh: entry.hinhAnh || "",
    };

    if (!cachedItem) {
      newlyCreatedCacheItems.push(newItemDraft);
    }

    if (hasLiveSession && supabase) {
      if (hasRemote) {
        const { error: updErr } = await supabase
          .from("kho")
          .update({ ton_kho: tonMoi, updated_at: nowIso })
          .eq("sku", entry.sku);
        if (updErr) {
          errors.push(`${entry.tenVT}: ${updErr.message}`);
          continue;
        }
      } else {
        // Hỗ trợ mã Bo Sọc / phụ liệu mới đặt lần đầu cho MIMIN tự khởi tạo vào Kho phụ liệu
        const { error: upsertErr } = await supabase
          .from("kho")
          .upsert(buildKhoPhuLieuUpdatePayload(newItemDraft), { onConflict: "sku" });
        if (upsertErr) {
          errors.push(`${entry.tenVT}: ${upsertErr.message}`);
          continue;
        }
      }

      const txPayload = {
        id: `GD-NHAP-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`,
        ngay: todayYmd,
        loai: "NHAP",
        loai_kho: "phu-lieu",
        ma_vt: entry.sku,
        ten_vt: entry.tenVT,
        so_luong: entry.qty,
        don_vi: entry.dvt,
        don_gia: entry.donGia,
        thanh_tien: Math.round(entry.qty * entry.donGia),
        nguoi_thuc_hien: nguoiThucHien,
        ghi_chu: `Nhập kho Bo/NVT từ phiếu đặt NCC ${order.maPhieu}`,
      };
      await supabase
        .from("giao_dich_kho")
        .insert(txPayload)
        .then(({ error }) => {
          if (error) {
            console.warn(`[nhapKhoTuPhieuDatNcc] Lỗi ghi giao dịch kho ${entry.sku}:`, error.message);
          }
        });
    } else {
      localTxToAppend.push({
        id: `GD-NHAP-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`,
        ngay: todayYmd,
        loai: "NHAP",
        loaiKho: "phu-lieu",
        maVT: entry.sku,
        tenVT: entry.tenVT,
        soLuong: entry.qty,
        donVi: entry.dvt,
        donGia: entry.donGia,
        thanhTien: Math.round(entry.qty * entry.donGia),
        nguoiThucHien: nguoiThucHien,
        ghiChu: `Nhập kho Bo/NVT từ phiếu đặt NCC ${order.maPhieu}`,
      });
    }

    tonKhoSauNhap[entry.sku] = tonMoi;
    importedItems.push({
      sku: entry.sku,
      tenVT: entry.tenVT,
      qtyAdded: entry.qty,
      tonMoi,
      dvt: entry.dvt,
    });
  }

  if (localTxToAppend.length > 0) {
    appendLocalAccessoryTransactions(localTxToAppend);
  }
  if (newlyCreatedCacheItems.length > 0) {
    const mergedNewCache = readCachedAccessoryInventory([...baseCatalog, ...newlyCreatedCacheItems]);
    writeCachedAccessoryInventory(mergedNewCache);
  }
  if (Object.keys(tonKhoSauNhap).length > 0) {
    applyStockUpdatesToAccessoryCache(tonKhoSauNhap, [...standardCatalog, ...newlyCreatedCacheItems]);
  }

  return {
    alreadyImported: false,
    importedItems,
    unmatchedItems,
    errors,
    tonKhoSauNhap,
  };
}

export { shouldDeductAccessoryStockOnSave };
