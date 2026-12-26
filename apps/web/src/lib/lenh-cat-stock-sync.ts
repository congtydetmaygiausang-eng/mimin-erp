import type { LenhCat, MauVai } from "./data/lenh-cat-store";
import { KHO_VAT_TU } from "./data/real-data";
import type { KhoAccessoryItem } from "../app/(main)/kho-phu-lieu/accessory-utils";
import { isLenhCatCoBoCo } from "./dieu-phoi-vat-tu";
import {
  loadKhoPhuLieuLightweight,
  readCachedAccessoryInventory,
  truTonKhoPhuLieuTheoLenhCat,
} from "./kho-phu-lieu-sync";
import {
  applyFabricStockUpdatesToLocalCache,
  broadcastKhoGlobalChange,
  syncInventoryWithSupabase,
} from "./inventory-engine";
import { isCuttingStage, isNhapKhoStage } from "./production-stage-order";
import {
  buildResetToCatUnreceivedPatch,
  canResetToCatToUnreceived,
} from "./to-cat-logic";

const formatTonKhoVai = (tonKho: number) =>
  new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 3 }).format(tonKho);

const roundKg = (val: number): number =>
  Math.round((Number(val) || 0) * 10000) / 10000;

export type FabricStockRow = {
  sku?: string;
  ten_vt?: string | null;
  ton_kho?: number | string | null;
  don_gia?: number | string | null;
};

export type FabricShortageItem = {
  maVT: string;
  tenVT: string;
  canKg: number;
  daTruKg: number;
  delta: number;
  tonKho: number;
  thieu: number;
  colorLabels: string[];
  missingInKho: boolean;
};

export type AtomicFabricStep = {
  sku: string;
  tenVT: string;
  donGia: number;
  tonCu: number;
  thayDoi: number;
  tonMoi: number;
  nextDaTru: number;
};

export type AtomicFabricPlan = {
  canProceed: boolean;
  shortages: FabricShortageItem[];
  updates: AtomicFabricStep[];
  nextKhoDaTru: Record<string, number>;
  shortageMessages: string[];
};

export type FabricStockTransactionRow = {
  id: string;
  ngay: string;
  loai: "XUAT" | "NHAP";
  loai_kho: "Vai";
  ma_vt: string;
  ten_vt: string;
  so_luong: number;
  don_vi: "kg";
  don_gia: number;
  thanh_tien: number;
  nguoi_thuc_hien: string;
  ghi_chu: string;
};

export type FabricStorageAdapter = {
  fetchBySkus: (skus: string[]) => Promise<Record<string, { tonKho: number; tenVT?: string; donGia?: number }>>;
  updateStock: (
    sku: string,
    nextTonKho: number,
    expectedMinDeduct?: number,
    expectedTonCu?: number
  ) => Promise<{ ok: boolean; error?: string }>;
  insertTransaction: (tx: FabricStockTransactionRow) => Promise<{ ok: boolean; error?: string }>;
  insertTransactionsBatch?: (txs: FabricStockTransactionRow[]) => Promise<{ ok: boolean; error?: string }>;
  deleteTransaction?: (id: string) => Promise<void>;
  deleteTransactionsBatch?: (ids: string[]) => Promise<void>;
};

/** Số kg vải cần cho lệnh cắt, gộp theo từng mã vải: SL dự kiến × định mức (áo + quần nếu là Hàng Bộ). */
export function tinhKgVaiCanTheoMaVai(
  dsMau: MauVai[],
  isBo: boolean
): Record<string, number> {
  const can: Record<string, number> = {};
  for (const m of dsMau) {
    const sl = Number(m.slDuKien) || 0;
    if (sl <= 0) continue;
    const dmAo = Number(m.dinhMuc) || 0;
    if (m.maVai && dmAo > 0) {
      can[m.maVai] = roundKg((can[m.maVai] || 0) + sl * dmAo);
    }
    const dmQuan = Number(m.dinhMucQuan) || 0;
    if (isBo && m.maVaiQuan && dmQuan > 0) {
      can[m.maVaiQuan] = roundKg((can[m.maVaiQuan] || 0) + sl * dmQuan);
    }
  }
  return can;
}

/**
 * Thu thập nhãn màu ("Màu 1 (XÁM TRẮNG)") đang sử dụng mỗi mã vải để báo lỗi thiếu vật tư chính xác.
 */
function buildColorLabelsBySku(dsMau: MauVai[], isBo: boolean): Record<string, string[]> {
  const map: Record<string, Set<string>> = {};
  dsMau.forEach((m, idx) => {
    const sl = Number(m.slDuKien) || 0;
    if (sl <= 0) return;
    const baseLabel = m.ten ? `Màu ${idx + 1} (${m.ten})` : `Màu ${idx + 1}`;
    if (m.maVai && (Number(m.dinhMuc) || 0) > 0) {
      if (!map[m.maVai]) map[m.maVai] = new Set();
      map[m.maVai].add(baseLabel);
    }
    if (isBo && m.maVaiQuan && (Number(m.dinhMucQuan) || 0) > 0) {
      if (!map[m.maVaiQuan]) map[m.maVaiQuan] = new Set();
      map[m.maVaiQuan].add(baseLabel);
    }
  });
  const res: Record<string, string[]> = {};
  for (const [sku, set] of Object.entries(map)) {
    res[sku] = Array.from(set);
  }
  return res;
}

export function formatFabricShortageMessage(item: FabricShortageItem): string {
  const colorPrefix = item.colorLabels.length > 0 ? `${item.colorLabels.join(", ")} - ` : "";
  const extraContext =
    item.daTruKg > 0
      ? ` (tổng định mức ${formatTonKhoVai(item.canKg)} kg, đã xuất ${formatTonKhoVai(item.daTruKg)} kg, cần xuất thêm ${formatTonKhoVai(item.delta)} kg)`
      : "";
  if (item.missingInKho) {
    return `Thiếu vải ${colorPrefix}${item.tenVT} (${item.maVT}): Cần ${formatTonKhoVai(item.delta)} kg${extraContext}, chưa có mã này trong kho vải.`;
  }
  return `Thiếu vải ${colorPrefix}${item.tenVT} (${item.maVT}): Cần ${formatTonKhoVai(item.delta)} kg${extraContext}, kho chỉ còn ${formatTonKhoVai(item.tonKho)} kg (thiếu ${formatTonKhoVai(item.thieu)} kg).`;
}

/**
 * Lập kế hoạch kiểm tra & trừ tồn kho vải theo nguyên tắc All-or-Nothing:
 * Nếu BẤT KỲ mã vải nào không đủ tồn kho (`delta > tonKho`), `canProceed = false`
 * và `updates = []` — TUYỆT ĐỐI không trừ bất kỳ mã vải nào.
 */
export function planAtomicFabricDeduction(args: {
  canBySku: Record<string, number>;
  khoDaTruCu?: Record<string, number>;
  stockBySku: Record<string, { tonKho: number; tenVT?: string; donGia?: number } | undefined>;
  colorLabelsBySku?: Record<string, string[]>;
}): AtomicFabricPlan {
  const {
    canBySku,
    khoDaTruCu = {},
    stockBySku,
    colorLabelsBySku = {},
  } = args;

  const nextKhoDaTru: Record<string, number> = { ...khoDaTruCu };
  const shortages: FabricShortageItem[] = [];
  const updates: AtomicFabricStep[] = [];

  const allSkus = Array.from(
    new Set([...Object.keys(canBySku), ...Object.keys(khoDaTruCu)])
  );

  for (const maVT of allSkus) {
    const canKg = roundKg(canBySku[maVT] || 0);
    const daTruKg = roundKg(khoDaTruCu[maVT] || 0);
    const delta = roundKg(canKg - daTruKg);

    if (Math.abs(delta) < 0.0001) {
      nextKhoDaTru[maVT] = canKg;
      continue;
    }

    const row = stockBySku[maVT];
    if (!row) {
      if (delta > 0) {
        shortages.push({
          maVT,
          tenVT: maVT,
          canKg,
          daTruKg,
          delta,
          tonKho: 0,
          thieu: delta,
          colorLabels: colorLabelsBySku[maVT] || [],
          missingInKho: true,
        });
      }
      continue;
    }

    const tonCu = roundKg(Number(row.tonKho) || 0);
    const tenVT = row.tenVT || maVT;
    const donGia = Number(row.donGia) || 0;

    if (delta > 0 && tonCu + 0.0001 < delta) {
      shortages.push({
        maVT,
        tenVT,
        canKg,
        daTruKg,
        delta,
        tonKho: tonCu,
        thieu: roundKg(delta - tonCu),
        colorLabels: colorLabelsBySku[maVT] || [],
        missingInKho: false,
      });
      continue;
    }

    const actualDelta = delta > 0 ? Math.min(delta, tonCu) : delta;
    const tonMoi = Math.max(0, roundKg(tonCu - actualDelta));
    updates.push({
      sku: maVT,
      tenVT,
      donGia,
      tonCu,
      thayDoi: actualDelta,
      tonMoi,
      nextDaTru: canKg,
    });
    nextKhoDaTru[maVT] = canKg;
  }

  const shortageMessages = shortages.map(formatFabricShortageMessage);
  if (shortages.length > 0) {
    return {
      canProceed: false,
      shortages,
      updates: [],
      nextKhoDaTru: { ...khoDaTruCu },
      shortageMessages,
    };
  }

  return {
    canProceed: true,
    shortages: [],
    updates,
    nextKhoDaTru,
    shortageMessages: [],
  };
}

/**
 * Helper thuần tính danh sách cảnh báo thiếu vải từ state/snapshot kho hiện có
 * (dùng chung cho Banner cảnh báo trong Modal và pre-check trước khi lưu).
 */
export function tinhCanhBaoThieuVaiTheoMaVai(args: {
  dsMau: MauVai[];
  isBo: boolean;
  stockBySku: Record<string, { tonKho: number; tenVT?: string; donGia?: number } | undefined>;
  khoDaTruCu?: Record<string, number>;
}): { shortages: FabricShortageItem[]; alerts: string[] } {
  const canBySku = tinhKgVaiCanTheoMaVai(args.dsMau, args.isBo);
  const colorLabelsBySku = buildColorLabelsBySku(args.dsMau, args.isBo);
  const plan = planAtomicFabricDeduction({
    canBySku,
    khoDaTruCu: args.khoDaTruCu || {},
    stockBySku: args.stockBySku,
    colorLabelsBySku,
  });
  return {
    shortages: plan.shortages,
    alerts: plan.shortageMessages,
  };
}

/**
 * Kiểm tra xem lệnh có còn phần vải nào chưa trừ đủ so với định mức hay không (`delta > 0`).
 * Các lệnh từng mở lại từ `HoanThanh` sang `DangCat` (`vatTuDaChotTruocDo = true`) không bao giờ trừ kho lại.
 */
export function hasPendingFabricDeduction(lc: Pick<LenhCat, "dsMau" | "loaiSP" | "bangCOGS">): boolean {
  if ((lc.bangCOGS as { vatTuDaChotTruocDo?: boolean } | undefined)?.vatTuDaChotTruocDo) {
    return false;
  }
  const isBo = Boolean(lc.loaiSP?.toLowerCase().includes("bo"));
  const can = tinhKgVaiCanTheoMaVai(lc.dsMau || [], isBo);
  const daTru = (lc.bangCOGS?.khoDaTru || {}) as Record<string, number>;
  return Object.entries(can).some(([sku, kg]) => roundKg(kg - (daTru[sku] || 0)) > 0.0001);
}

async function createSupabaseFabricAdapter(): Promise<FabricStorageAdapter | null> {
  const { supabase } = await import("@/lib/supabase/client");
  if (!supabase) return null;

  return {
    async fetchBySkus(skus: string[]) {
      if (skus.length === 0) return {};
      const { data, error } = await supabase
        .from("kho")
        .select("sku, ton_kho, ten_vt, don_gia")
        .in("sku", skus);
      if (error) {
        throw new Error(`Không đọc được tồn kho vải từ Supabase: ${error.message}`);
      }
      const map: Record<string, { tonKho: number; tenVT?: string; donGia?: number }> = {};
      for (const row of data || []) {
        const sku = String(row.sku || "").trim();
        if (!sku) continue;
        map[sku] = {
          tonKho: Number(row.ton_kho) || 0,
          tenVT: row.ten_vt || sku,
          donGia: Number((row as { don_gia?: number }).don_gia) || 0,
        };
      }
      return map;
    },
    async updateStock(
      sku: string,
      nextTonKho: number,
      expectedMinDeduct?: number,
      expectedTonCu?: number
    ) {
      let query = supabase
        .from("kho")
        .update({ ton_kho: nextTonKho, updated_at: new Date().toISOString() })
        .eq("sku", sku);
      if (expectedTonCu !== undefined && Number.isFinite(expectedTonCu)) {
        query = query.eq("ton_kho", expectedTonCu);
      }
      if (expectedMinDeduct && expectedMinDeduct > 0) {
        const minRequired = Math.max(0, roundKg(expectedMinDeduct - 0.001));
        query = query.gte("ton_kho", minRequired);
      }
      const { data, error } = await query.select("sku");
      if (error) return { ok: false, error: error.message };
      if (!Array.isArray(data) || data.length === 0) {
        return { ok: false, error: `Tồn kho mã ${sku} vừa thay đổi đồng thời hoặc không còn đủ` };
      }
      return { ok: true };
    },
    async insertTransaction(tx) {
      const { error } = await supabase.from("giao_dich_kho").insert(tx);
      if (error) return { ok: false, error: error.message };
      return { ok: true };
    },
    async insertTransactionsBatch(txs) {
      if (txs.length === 0) return { ok: true };
      const { error } = await supabase.from("giao_dich_kho").insert(txs);
      if (error) return { ok: false, error: error.message };
      return { ok: true };
    },
    async deleteTransaction(id: string) {
      await supabase.from("giao_dich_kho").delete().eq("id", id);
    },
    async deleteTransactionsBatch(ids: string[]) {
      if (ids.length === 0) return;
      await supabase.from("giao_dich_kho").delete().in("id", ids);
    },
  };
}

/**
 * Thực thi trừ kho All-or-Nothing trên adapter (song song hóa theo từng mã SKU + rollback an toàn).
 */
export async function executeAtomicFabricDeduction(args: {
  lenhId: string;
  dsMau: MauVai[];
  isBo: boolean;
  khoDaTruCu: Record<string, number>;
  nguoiThucHien: string;
  adapter: FabricStorageAdapter;
  refundGhiChu?: string;
}): Promise<{
  ok: boolean;
  blockedByShortage: boolean;
  shortages: FabricShortageItem[];
  khoDaTruMoi: Record<string, number>;
  daXuat: string[];
  daHoan: string[];
  loi: string[];
  tonKhoSauTru: Record<string, number>;
  rollback: () => Promise<void>;
}> {
  const { lenhId, dsMau, isBo, khoDaTruCu, nguoiThucHien, adapter, refundGhiChu } = args;
  const noopRollback = async () => {};

  const canBySku = tinhKgVaiCanTheoMaVai(dsMau, isBo);
  const allSkus = Array.from(
    new Set([...Object.keys(canBySku), ...Object.keys(khoDaTruCu || {})])
  );
  if (allSkus.length === 0) {
    return {
      ok: true,
      blockedByShortage: false,
      shortages: [],
      khoDaTruMoi: { ...(khoDaTruCu || {}) },
      daXuat: [],
      daHoan: [],
      loi: [],
      tonKhoSauTru: {},
      rollback: noopRollback,
    };
  }

  let stockBySku: Record<string, { tonKho: number; tenVT?: string; donGia?: number }>;
  try {
    stockBySku = await adapter.fetchBySkus(allSkus);
  } catch (err: any) {
    return {
      ok: false,
      blockedByShortage: false,
      shortages: [],
      khoDaTruMoi: { ...(khoDaTruCu || {}) },
      daXuat: [],
      daHoan: [],
      loi: [err?.message || "Không đọc được tồn kho vải từ Supabase."],
      tonKhoSauTru: {},
      rollback: noopRollback,
    };
  }

  const plan = planAtomicFabricDeduction({
    canBySku,
    khoDaTruCu: khoDaTruCu || {},
    stockBySku,
    colorLabelsBySku: buildColorLabelsBySku(dsMau, isBo),
  });

  if (!plan.canProceed) {
    return {
      ok: false,
      blockedByShortage: true,
      shortages: plan.shortages,
      khoDaTruMoi: { ...(khoDaTruCu || {}) },
      daXuat: [],
      daHoan: [],
      loi: plan.shortageMessages,
      tonKhoSauTru: {},
      rollback: noopRollback,
    };
  }

  const applied: Array<{ step: AtomicFabricStep; gdId?: string }> = [];
  const daXuat: string[] = [];
  const daHoan: string[] = [];
  const tonKhoSauTru: Record<string, number> = {};

  const updateOutcomes = await Promise.all(
    plan.updates.map(async (initialStep) => {
      let step = initialStep;
      let lastRes = await adapter.updateStock(
        step.sku,
        step.tonMoi,
        step.thayDoi > 0 ? step.thayDoi : undefined,
        step.tonCu
      );

      // Chỉ thử lại nếu tồn kho trên DB thật sự vừa bị máy khác thay đổi khác với `step.tonCu`
      if (!lastRes.ok) {
        try {
          const freshMap = await adapter.fetchBySkus([step.sku]);
          const fresh = freshMap[step.sku];
          if (fresh) {
            const freshTon = roundKg(Number(fresh.tonKho) || 0);
            if (Math.abs(freshTon - step.tonCu) >= 0.0001) {
              if (step.thayDoi > 0 && freshTon + 0.001 < step.thayDoi) {
                return {
                  ok: false as const,
                  step: { ...step, tonCu: freshTon },
                  error: `${step.tenVT}: kho chỉ còn ${formatTonKhoVai(freshTon)} kg, cần ${formatTonKhoVai(step.thayDoi)} kg`,
                };
              }
              const recomputedTonMoi = Math.max(0, roundKg(freshTon - step.thayDoi));
              step = {
                ...step,
                tonCu: freshTon,
                tonMoi: recomputedTonMoi,
              };
              lastRes = await adapter.updateStock(
                step.sku,
                step.tonMoi,
                step.thayDoi > 0 ? step.thayDoi : undefined,
                step.tonCu
              );
            }
          }
        } catch {}
      }

      if (!lastRes.ok) {
        return {
          ok: false as const,
          step,
          error: lastRes.error || `${step.tenVT}: cập nhật tồn kho thất bại`,
        };
      }
      return { ok: true as const, step };
    })
  );

  const succeededSteps = updateOutcomes.filter((o): o is { ok: true; step: AtomicFabricStep } => o.ok);
  const failedOutcome = updateOutcomes.find((o): o is { ok: false; step: AtomicFabricStep; error: string } => !o.ok);

  const rollbackStepsOnly = async (stepsToUndo: Array<{ step: AtomicFabricStep; gdId?: string }>) => {
    await Promise.all(
      stepsToUndo.map(async (entry) => {
        try {
          const freshMap = await adapter.fetchBySkus([entry.step.sku]);
          const currentTon = freshMap[entry.step.sku]?.tonKho ?? entry.step.tonMoi;
          const restoredTon = Math.max(0, roundKg(currentTon + entry.step.thayDoi));
          await adapter.updateStock(entry.step.sku, restoredTon);
        } catch (e) {
          console.warn(`[lenh-cat] Rollback tồn kho ${entry.step.sku} gặp lỗi:`, e);
        }
      })
    );
    const txIds = stepsToUndo.map((e) => e.gdId).filter((id): id is string => Boolean(id));
    if (txIds.length > 0) {
      if (adapter.deleteTransactionsBatch) {
        await adapter.deleteTransactionsBatch(txIds).catch(() => {});
      } else if (adapter.deleteTransaction) {
        await Promise.all(txIds.map((id) => adapter.deleteTransaction!(id).catch(() => {})));
      }
    }
  };

  if (failedOutcome) {
    await rollbackStepsOnly(succeededSteps.map((o) => ({ step: o.step })));
    const step = failedOutcome.step;
    return {
      ok: false,
      blockedByShortage: true,
      shortages: [
        {
          maVT: step.sku,
          tenVT: step.tenVT,
          canKg: canBySku[step.sku] || 0,
          daTruKg: khoDaTruCu[step.sku] || 0,
          delta: step.thayDoi,
          tonKho: step.tonCu,
          thieu: Math.max(0, roundKg(step.thayDoi - step.tonCu)),
          colorLabels: buildColorLabelsBySku(dsMau, isBo)[step.sku] || [],
          missingInKho: false,
        },
      ],
      khoDaTruMoi: { ...(khoDaTruCu || {}) },
      daXuat: [],
      daHoan: [],
      loi: [failedOutcome.error],
      tonKhoSauTru: {},
      rollback: noopRollback,
    };
  }

  const nowIso = new Date().toISOString();
  const txRows: FabricStockTransactionRow[] = succeededSteps.map(({ step }) => {
    const gdId = `GD-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
    applied.push({ step, gdId });
    tonKhoSauTru[step.sku] = step.tonMoi;
    if (step.thayDoi > 0) {
      daXuat.push(`${step.tenVT}: -${formatTonKhoVai(step.thayDoi)} kg (còn ${formatTonKhoVai(step.tonMoi)} kg)`);
    } else {
      daHoan.push(`${step.tenVT}: +${formatTonKhoVai(-step.thayDoi)} kg (còn ${formatTonKhoVai(step.tonMoi)} kg)`);
    }
    return {
      id: gdId,
      ngay: nowIso,
      loai: step.thayDoi > 0 ? "XUAT" : "NHAP",
      loai_kho: "Vai",
      ma_vt: step.sku,
      ten_vt: step.tenVT,
      so_luong: Math.abs(step.thayDoi),
      don_vi: "kg",
      don_gia: step.donGia,
      thanh_tien: Math.round(Math.abs(step.thayDoi) * step.donGia),
      nguoi_thuc_hien: nguoiThucHien,
      ghi_chu:
        step.thayDoi > 0
          ? `Xuất vải cắt lệnh ${lenhId}`
          : (refundGhiChu || `Hoàn vải về kho do điều chỉnh lệnh ${lenhId}`),
    };
  });

  if (txRows.length > 0) {
    if (adapter.insertTransactionsBatch) {
      const batchRes = await adapter.insertTransactionsBatch(txRows);
      if (!batchRes.ok) {
        console.warn(`[lenh-cat] Không ghi được giao dịch kho vải (${lenhId}):`, batchRes.error);
      }
    } else {
      await Promise.all(
        txRows.map((tx) =>
          adapter.insertTransaction(tx).then((r) => {
            if (!r.ok) console.warn(`[lenh-cat] Không ghi được giao dịch kho cho ${tx.ma_vt}:`, r.error);
          })
        )
      );
    }
  }

  return {
    ok: true,
    blockedByShortage: false,
    shortages: [],
    khoDaTruMoi: plan.nextKhoDaTru,
    daXuat,
    daHoan,
    loi: [],
    tonKhoSauTru,
    rollback: () => rollbackStepsOnly(applied),
  };
}

/**
 * Kiểm tra tồn kho LIVE trên Supabase cho toàn bộ vải của lệnh cắt trước khi chuyển tiếp sang Tổ Cắt.
 * Tuyệt đối KHÔNG sửa đổi tồn kho khi chạy hàm này.
 */
export async function kiemTraTonKhoVaiLiveTheoLenhCat(args: {
  dsMau: MauVai[];
  isBo: boolean;
  khoDaTruCu?: Record<string, number>;
}): Promise<{
  ok: boolean;
  shortages: FabricShortageItem[];
  loi: string[];
}> {
  const canBySku = tinhKgVaiCanTheoMaVai(args.dsMau, args.isBo);
  const colorLabelsBySku = buildColorLabelsBySku(args.dsMau, args.isBo);
  const skusNeeded = Object.keys(canBySku);
  if (skusNeeded.length === 0) {
    return { ok: true, shortages: [], loi: [] };
  }

  const adapter = await createSupabaseFabricAdapter();
  if (!adapter) {
    return {
      ok: false,
      shortages: [],
      loi: ["Chưa kết nối được Supabase nên chưa thể kiểm tra tồn kho vải thực tế."],
    };
  }

  try {
    const stockBySku = await adapter.fetchBySkus(skusNeeded);
    const plan = planAtomicFabricDeduction({
      canBySku,
      khoDaTruCu: args.khoDaTruCu || {},
      stockBySku,
      colorLabelsBySku,
    });
    return {
      ok: plan.canProceed,
      shortages: plan.shortages,
      loi: plan.shortageMessages,
    };
  } catch (err: any) {
    return {
      ok: false,
      shortages: [],
      loi: [err?.message || "Không đọc được tồn kho vải từ Supabase."],
    };
  }
}

/**
 * Trừ tồn kho vải trên bảng `kho` của Supabase theo đúng định mức của lệnh cắt.
 * Nguyên tắc All-or-Nothing: nếu BẤT KỲ mã vải nào thiếu, KHÔNG trừ bất kỳ mã nào.
 * Chống trừ đúp qua `bangCOGS.khoDaTru`.
 */
export async function truTonKhoVaiTheoLenhCat(args: {
  lenhId: string;
  dsMau: MauVai[];
  isBo: boolean;
  khoDaTruCu: Record<string, number>;
  nguoiThucHien: string;
  refundGhiChu?: string;
}): Promise<{
  ok: boolean;
  blockedByShortage: boolean;
  shortages: FabricShortageItem[];
  khoDaTruMoi: Record<string, number>;
  daXuat: string[];
  daHoan: string[];
  loi: string[];
  tonKhoSauTru: Record<string, number>;
  rollback: () => Promise<void>;
}> {
  const adapter = await createSupabaseFabricAdapter();
  if (!adapter) {
    return {
      ok: false,
      blockedByShortage: false,
      shortages: [],
      khoDaTruMoi: { ...(args.khoDaTruCu || {}) },
      daXuat: [],
      daHoan: [],
      loi: ["Chưa kết nối được Supabase nên chưa trừ được kho vải."],
      tonKhoSauTru: {},
      rollback: async () => {},
    };
  }

  const res = await executeAtomicFabricDeduction({
    ...args,
    adapter,
  });

  if (res.ok && Object.keys(res.tonKhoSauTru).length > 0) {
    applyFabricStockUpdatesToLocalCache(res.tonKhoSauTru);
    broadcastKhoGlobalChange("vai", Object.keys(res.tonKhoSauTru));
  }

  return res;
}

function stableJsonEqual(
  a: Record<string, number> | undefined,
  b: Record<string, number> | undefined
): boolean {
  const keysA = Object.keys(a || {}).filter((k) => (a![k] || 0) > 0).sort();
  const keysB = Object.keys(b || {}).filter((k) => (b![k] || 0) > 0).sort();
  if (keysA.length !== keysB.length) return false;
  return keysA.every((k, i) => k === keysB[i] && Math.abs((a![k] || 0) - (b![k] || 0)) < 0.0001);
}

/**
 * Đối soát và trừ tồn kho (cả Vải + Phụ liệu) dựa trên dữ liệu LIVE của bảng `kho`
 * khi chuyển lệnh sang Tổ Cắt hoặc khi Tổ Cắt bấm "Nhận việc".
 * Nguyên tắc bắt buộc: nếu kho Vải không đủ -> trả về `ok = false` và KHÔNG trừ bất kỳ vải hay phụ liệu nào.
 */
export async function reconcileLenhCatStockOnTransition(args: {
  lc: LenhCat;
  nguoiThucHien: string;
}): Promise<{
  ok: boolean;
  blockedByShortage: boolean;
  nextKhoDaTru?: Record<string, number>;
  nextPhuLieuDaTru?: Record<string, number>;
  daXuatVai: string[];
  daHoanVai: string[];
  daXuatPhuLieu: string[];
  daHoanPhuLieu: string[];
  loi: string[];
  hasChanges: boolean;
  rollback: () => Promise<void>;
}> {
  const { lc, nguoiThucHien } = args;
  if ((lc.bangCOGS as { vatTuDaChotTruocDo?: boolean } | undefined)?.vatTuDaChotTruocDo) {
    return {
      ok: true,
      blockedByShortage: false,
      daXuatVai: [],
      daHoanVai: [],
      daXuatPhuLieu: [],
      daHoanPhuLieu: [],
      loi: [],
      hasChanges: false,
      rollback: async () => {},
    };
  }
  const isBo = Boolean(lc.loaiSP?.toLowerCase().includes("bo"));
  const khoDaTruCu = (lc.bangCOGS?.khoDaTru || {}) as Record<string, number>;
  const phuLieuDaTruCu = (lc.bangCOGS?.phuLieuDaTru || {}) as Record<
    string,
    number
  >;

  const loi: string[] = [];
  let nextKhoDaTru: Record<string, number> | undefined;
  let nextPhuLieuDaTru: Record<string, number> | undefined;
  let daXuatVai: string[] = [];
  let daHoanVai: string[] = [];
  let daXuatPhuLieu: string[] = [];
  let daHoanPhuLieu: string[] = [];
  let fabricRollback = async () => {};

  const coBoCo = isLenhCatCoBoCo(lc);
  const hasFabricWork = (lc.dsMau || []).length > 0 || Object.keys(khoDaTruCu).length > 0;
  const hasAccessoryWork =
    (lc.dsPhuLieu || []).length > 0 ||
    (coBoCo && (lc.dsMau || []).length > 0) ||
    Object.keys(phuLieuDaTruCu).length > 0;

  const [kqVai, kqPL] = await Promise.all([
    hasFabricWork
      ? truTonKhoVaiTheoLenhCat({
          lenhId: lc.id,
          dsMau: lc.dsMau || [],
          isBo,
          khoDaTruCu,
          nguoiThucHien,
        })
      : Promise.resolve(null),
    // Tải danh mục Kho Phụ liệu + Bo cổ live song song với trừ Vải để nhận diện chính xác mọi mã BO-* / PL-*
    hasAccessoryWork
      ? loadKhoPhuLieuLightweight(KHO_VAT_TU as KhoAccessoryItem[])
      : Promise.resolve(null),
  ]);

  if (kqVai && !kqVai.ok) {
    void syncInventoryWithSupabase();
    return {
      ok: false,
      blockedByShortage: kqVai.blockedByShortage,
      nextKhoDaTru: undefined,
      nextPhuLieuDaTru: undefined,
      daXuatVai: [],
      daHoanVai: [],
      daXuatPhuLieu: [],
      daHoanPhuLieu: [],
      loi: kqVai.loi,
      hasChanges: false,
      rollback: async () => {},
    };
  }

  if (kqVai) {
    nextKhoDaTru = kqVai.khoDaTruMoi;
    daXuatVai = kqVai.daXuat;
    daHoanVai = kqVai.daHoan;
    fabricRollback = kqVai.rollback;
    loi.push(...kqVai.loi);
  }

  let accessoriesRollback = async () => {};
  if (hasAccessoryWork) {
    const liveKhoPL =
      kqPL?.items && kqPL.items.length > 0
        ? kqPL.items
        : readCachedAccessoryInventory(KHO_VAT_TU as KhoAccessoryItem[]);
    const plRes = await truTonKhoPhuLieuTheoLenhCat({
      lenhId: lc.id,
      dsPhuLieu: lc.dsPhuLieu || [],
      isBo,
      phuLieuDaTruCu,
      khoPhuLieuList: liveKhoPL,
      standardCatalog: KHO_VAT_TU as KhoAccessoryItem[],
      nguoiThucHien,
      orderCtx: lc,
    });
    nextPhuLieuDaTru = plRes.phuLieuDaTruMoi;
    daXuatPhuLieu = plRes.daXuat;
    daHoanPhuLieu = plRes.daHoan;
    accessoriesRollback = plRes.rollback;
    loi.push(...plRes.loi);
  }

  const hasChanges =
    !stableJsonEqual(khoDaTruCu, nextKhoDaTru ?? khoDaTruCu) ||
    !stableJsonEqual(phuLieuDaTruCu, nextPhuLieuDaTru ?? phuLieuDaTruCu);

  return {
    ok: true,
    blockedByShortage: false,
    nextKhoDaTru,
    nextPhuLieuDaTru,
    daXuatVai,
    daHoanVai,
    daXuatPhuLieu,
    daHoanPhuLieu,
    loi,
    hasChanges,
    rollback: async () => {
      await Promise.all([fabricRollback(), accessoriesRollback()]);
    },
  };
}

const ACTIVE_DOWNSTREAM_STAGE_STATUSES = new Set([
  "dang_lam",
  "cho_qc",
  "hoan_thanh",
  "co_loi",
]);

/**
 * Kiểm tra xem lệnh cắt đã chuyển tiếp sang Tổ cắt có được phép "Hoàn chuyển tiếp"
 * quay lại tab Lệnh cắt (Đã tạo / Bản nháp) hay không.
 * - Chỉ cho phép khi lệnh đang ở `ChuyenTiep` hoặc `DangCat` (chưa `HoanThanh`, chưa ẩn).
 * - Chặn nếu bất kỳ công đoạn phía sau khâu Cắt (In/Thêu, Tổ May, QC, Khuy nút, Ủi, Đóng gói)
 *   đã bắt đầu làm hoặc đã có sản lượng.
 */
export function canRevertForwardToLenhCat(
  lc?: Pick<LenhCat, "trangThai" | "daAn" | "phanCong"> | null
): { ok: boolean; reason?: string } {
  if (!lc) return { ok: false, reason: "Không tìm thấy lệnh cắt." };
  if (lc.daAn) return { ok: false, reason: "Lệnh đang ở mục Đã ẩn, vui lòng hiện lại trước khi hoàn chuyển tiếp." };
  if (lc.trangThai === "HoanThanh") {
    return { ok: false, reason: "Lệnh đã chốt Hoàn thành toàn bộ quy trình, không thể hoàn chuyển tiếp." };
  }
  if (lc.trangThai !== "ChuyenTiep" && lc.trangThai !== "DangCat") {
    return { ok: false, reason: "Lệnh chưa chuyển sang Tổ cắt nên không cần hoàn chuyển tiếp." };
  }

  for (const pc of lc.phanCong || []) {
    if (isCuttingStage(pc) || isNhapKhoStage(pc)) continue;
    const status = String((pc as any).trangThaiCD || "");
    const slHT = Number((pc as any).soLuongHoanThanh) || 0;
    const slDat = Number((pc as any).soLuongDatCuoi) || 0;
    if (ACTIVE_DOWNSTREAM_STAGE_STATUSES.has(status) || slHT > 0 || slDat > 0) {
      return {
        ok: false,
        reason: `Công đoạn "${pc.tenCongDoan}" phía sau đã được triển khai, không thể hoàn chuyển tiếp từ Tổ cắt.`,
      };
    }
  }

  return { ok: true };
}

/**
 * Tạo payload cập nhật lệnh cắt khi Hoàn chuyển tiếp từ Tổ cắt về Lệnh cắt:
 * - Đặt `trangThai` về `DaTao` (mặc định) hoặc `Nhap`
 * - Đặt các công đoạn Cắt trong `phanCong` về `cho_giao`, xóa mốc nhận/hoàn thành cắt
 * - Cập nhật `bangCOGS` đã xóa dấu vết `khoDaTru` (và `phuLieuDaTru` nếu về `Nhap`).
 */
export function buildRevertedLenhCatPatch(
  lc: LenhCat,
  options: {
    targetStatus?: "DaTao" | "Nhap";
    nextBangCOGS?: LenhCat["bangCOGS"];
  } = {}
): Partial<LenhCat> {
  const targetStatus = options.targetStatus || "DaTao";
  const nextPhanCong = (lc.phanCong || []).map((pc: any) => {
    if (!isCuttingStage(pc)) return pc;
    const resetChiTiet = pc.catChiTiet
      ? {
          nhanLieu: pc.catChiTiet.nhanLieu === "khong_can" ? "khong_can" : "cho_lam",
          traiVai: pc.catChiTiet.traiVai === "khong_can" ? "khong_can" : "cho_lam",
          catHang: pc.catChiTiet.catHang === "khong_can" ? "khong_can" : "cho_lam",
          epNhan: pc.catChiTiet.epNhan === "khong_can" ? "khong_can" : "cho_lam",
          epKeo: pc.catChiTiet.epKeo === "khong_can" ? "khong_can" : "cho_lam",
        }
      : undefined;

    return {
      ...pc,
      trangThaiCD: "cho_giao" as const,
      ngayNhanViec: undefined,
      ngayHoanThanh: undefined,
      soLuongHoanThanh: 0,
      soLuongLoi: 0,
      lyDoLoi: undefined,
      ...(resetChiTiet ? { catChiTiet: resetChiTiet } : {}),
    };
  });

  return {
    trangThai: targetStatus,
    tongSLThucTe: 0,
    phanCong: nextPhanCong as LenhCat["phanCong"],
    ...(options.nextBangCOGS !== undefined ? { bangCOGS: options.nextBangCOGS } : {}),
  };
}

/**
 * Hoàn trả toàn bộ tồn kho Vải VÀ Phụ liệu đã trừ (`khoDaTru` + `phuLieuDaTru`) khi Hoàn chuyển tiếp lệnh cắt.
 * Thực thi song song 2 kho trên dữ liệu LIVE của Supabase và trả về `rollback` đồng bộ cả 2 kho.
 */
export async function hoanTonKhoKhiHoanChuyenTiep(args: {
  lc: LenhCat;
  targetStatus?: "DaTao" | "Nhap";
  nguoiThucHien: string;
}): Promise<{
  ok: boolean;
  daHoanVai: string[];
  daHoanPhuLieu: string[];
  loi: string[];
  nextBangCOGS: LenhCat["bangCOGS"];
  rollback: () => Promise<void>;
}> {
  const { lc, nguoiThucHien } = args;
  const check = canRevertForwardToLenhCat(lc);
  if (!check.ok) {
    return {
      ok: false,
      daHoanVai: [],
      daHoanPhuLieu: [],
      loi: [check.reason || "Không đủ điều kiện hoàn chuyển tiếp."],
      nextBangCOGS: lc.bangCOGS,
      rollback: async () => {},
    };
  }

  const khoDaTruCu = (lc.bangCOGS?.khoDaTru || {}) as Record<string, number>;
  const hasFabricToRefund = Object.values(khoDaTruCu).some((v) => (Number(v) || 0) > 0.0001);

  const phuLieuDaTruCu = (lc.bangCOGS?.phuLieuDaTru || {}) as Record<string, number>;
  const hasAccessoriesToRefund = Object.values(phuLieuDaTruCu).some((v) => (Number(v) || 0) > 0.0001);

  const cachedKhoPL = hasAccessoriesToRefund
    ? readCachedAccessoryInventory(KHO_VAT_TU as KhoAccessoryItem[])
    : [];

  const [kqVai, kqPL] = await Promise.all([
    hasFabricToRefund
      ? truTonKhoVaiTheoLenhCat({
          lenhId: lc.id,
          dsMau: [],
          isBo: false,
          khoDaTruCu,
          nguoiThucHien,
          refundGhiChu: `Hoàn vải về kho do hoàn chuyển tiếp lệnh ${lc.id}`,
        })
      : Promise.resolve(null),
    hasAccessoriesToRefund
      ? truTonKhoPhuLieuTheoLenhCat({
          lenhId: lc.id,
          dsPhuLieu: [],
          isBo: Boolean(lc.loaiSP?.toLowerCase().includes("bo")),
          phuLieuDaTruCu,
          khoPhuLieuList: cachedKhoPL,
          standardCatalog: KHO_VAT_TU as KhoAccessoryItem[],
          nguoiThucHien,
          orderCtx: lc,
        })
      : Promise.resolve(null),
  ]);

  if (kqVai && !kqVai.ok) {
    if (kqPL) {
      await kqPL.rollback().catch(() => {});
    }
    return {
      ok: false,
      daHoanVai: [],
      daHoanPhuLieu: [],
      loi: kqVai.loi,
      nextBangCOGS: lc.bangCOGS,
      rollback: async () => {},
    };
  }

  const daHoanVai = kqVai?.daHoan || [];
  const daHoanPhuLieu = kqPL?.daHoan || [];
  const nextPhuLieuDaTru = kqPL ? kqPL.phuLieuDaTruMoi : {};
  const fabricRollback = kqVai?.rollback || (async () => {});
  const accessoriesRollback = kqPL?.rollback || (async () => {});

  const nextBangCOGS: LenhCat["bangCOGS"] = {
    ...(lc.bangCOGS || {
      tongTienVai: 0,
      tongTienPhuLieu: 0,
      giaCong1SP: 0,
      tongChiPhiCoDinh: 0,
      giaVonBinhQuan: 0,
    }),
    khoDaTru: kqVai ? kqVai.khoDaTruMoi : {},
    phuLieuDaTru: nextPhuLieuDaTru,
  };

  return {
    ok: true,
    daHoanVai,
    daHoanPhuLieu,
    loi: [],
    nextBangCOGS,
    rollback: async () => {
      await Promise.all([fabricRollback(), accessoriesRollback()]);
    },
  };
}

/**
 * Mô tả chi tiết nội dung xác nhận trước khi Hoàn chuyển tiếp lệnh cắt.
 */
export function describeRevertForwardAction(
  lc: LenhCat,
  targetStatus: "DaTao" | "Nhap" = "DaTao"
): string {
  const targetLabel = targetStatus === "Nhap" ? "Bản nháp" : "Đã tạo";
  const khoDaTru = Object.entries((lc.bangCOGS?.khoDaTru || {}) as Record<string, number>)
    .filter(([, kg]) => (Number(kg) || 0) > 0.0001);
  const fabricLines = khoDaTru.map(([sku, kg]) => `${sku}: +${formatTonKhoVai(Number(kg))} kg`);
  const phuLieuDaTru = Object.entries((lc.bangCOGS?.phuLieuDaTru || {}) as Record<string, number>)
    .filter(([, sl]) => (Number(sl) || 0) > 0.0001);
  const plLines = phuLieuDaTru.map(([sku, sl]) => `${sku}: +${new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 2 }).format(Number(sl))}`);
  const catPc = (lc.phanCong || []).find((pc) => isCuttingStage(pc));
  const hasCuttingProgress =
    catPc?.trangThaiCD === "dang_lam" ||
    catPc?.trangThaiCD === "hoan_thanh" ||
    (Number(lc.tongSLThucTe) || 0) > 0;

  const lines: string[] = [
    `Lệnh ${lc.id}${lc.tenSP ? ` (${lc.tenSP})` : ""} sẽ được hoàn chuyển tiếp về mục Lệnh cắt ở trạng thái "${targetLabel}" và ẩn khỏi Tổ Cắt – Công việc (KHÔNG xóa mất lệnh cắt).`,
  ];
  if (fabricLines.length > 0) {
    lines.push(`• Tự động hoàn lại về Kho vải thành phẩm: ${fabricLines.join(", ")}.`);
  }
  if (plLines.length > 0) {
    lines.push(`• Tự động hoàn lại về Kho phụ liệu: ${plLines.slice(0, 6).join(", ")}${plLines.length > 6 ? ` (+${plLines.length - 6} mục)` : ""}.`);
  }
  if (hasCuttingProgress) {
    lines.push("• Lưu ý: Khâu Cắt sẽ đặt lại trạng thái Chờ nhận (số lượng cắt thực tế trên bảng sẽ về 0).");
  }
  return lines.join("\n\n");
}

/**
 * Thực thi trọn gói Hoàn chuyển tiếp (Hoàn kho + Đặt lại trạng thái lệnh + Rollback nếu lỗi DB).
 */
export async function executeRevertForwardOrder(args: {
  lc: LenhCat;
  targetStatus?: "DaTao" | "Nhap";
  nguoiThucHien: string;
  suaLenhCat: (id: string, patch: Partial<LenhCat>, u: any) => Promise<void>;
  user: any;
}): Promise<{
  ok: boolean;
  daHoanVai: string[];
  daHoanPhuLieu: string[];
  error?: string;
}> {
  const { lc, targetStatus = "DaTao", nguoiThucHien, suaLenhCat, user } = args;
  const refundRes = await hoanTonKhoKhiHoanChuyenTiep({
    lc,
    targetStatus,
    nguoiThucHien,
  });
  if (!refundRes.ok) {
    return {
      ok: false,
      daHoanVai: [],
      daHoanPhuLieu: [],
      error: refundRes.loi.join("\n• "),
    };
  }

  const revertPatch = buildRevertedLenhCatPatch(lc, {
    targetStatus,
    nextBangCOGS: refundRes.nextBangCOGS,
  });

  try {
    await suaLenhCat(lc.id, revertPatch, user);
    return {
      ok: true,
      daHoanVai: refundRes.daHoanVai,
      daHoanPhuLieu: refundRes.daHoanPhuLieu,
    };
  } catch (err: any) {
    await refundRes.rollback();
    try {
      await syncInventoryWithSupabase();
    } catch { /* bỏ qua nếu lỗi làm mới cache */ }
    return {
      ok: false,
      daHoanVai: [],
      daHoanPhuLieu: [],
      error: err?.message || "Lỗi cập nhật trạng thái lệnh (đã hoàn tác tồn kho).",
    };
  }
}

/** Kiểm tra lệnh cắt hiện đang có số lượng vải / phụ liệu đã trừ vào kho hay chưa. */
export function hasLenhCatDeductedStock(lc?: Pick<LenhCat, "bangCOGS"> | null): boolean {
  if (!lc?.bangCOGS) return false;
  const khoDaTru = (lc.bangCOGS.khoDaTru || {}) as Record<string, number>;
  const phuLieuDaTru = (lc.bangCOGS.phuLieuDaTru || {}) as Record<string, number>;
  return (
    Object.values(khoDaTru).some((v) => (Number(v) || 0) > 0.0001) ||
    Object.values(phuLieuDaTru).some((v) => (Number(v) || 0) > 0.0001)
  );
}

/**
 * Hoàn toàn bộ vải & phụ liệu đã trừ của lệnh cắt đang ở trạng thái Nháp / Đã tạo
 * để người dùng chỉnh sửa lại vật tư hoặc giữ nhiều lệnh nháp song song.
 */
export async function hoanTonKhoVatTuTheoLenhCat(args: {
  lc: LenhCat;
  nguoiThucHien: string;
}): Promise<{
  ok: boolean;
  daHoanVai: string[];
  daHoanPhuLieu: string[];
  loi: string[];
  nextBangCOGS: LenhCat["bangCOGS"];
  rollback: () => Promise<void>;
}> {
  const { lc, nguoiThucHien } = args;
  const khoDaTruCu = (lc.bangCOGS?.khoDaTru || {}) as Record<string, number>;
  const hasFabricToRefund = Object.values(khoDaTruCu).some((v) => (Number(v) || 0) > 0.0001);
  const phuLieuDaTruCu = (lc.bangCOGS?.phuLieuDaTru || {}) as Record<string, number>;
  const hasAccessoriesToRefund = Object.values(phuLieuDaTruCu).some((v) => (Number(v) || 0) > 0.0001);

  if (!hasFabricToRefund && !hasAccessoriesToRefund) {
    return {
      ok: true,
      daHoanVai: [],
      daHoanPhuLieu: [],
      loi: [],
      nextBangCOGS: lc.bangCOGS,
      rollback: async () => {},
    };
  }

  const cachedKhoPL = hasAccessoriesToRefund
    ? readCachedAccessoryInventory(KHO_VAT_TU as KhoAccessoryItem[])
    : [];

  const [kqVai, kqPL] = await Promise.all([
    hasFabricToRefund
      ? truTonKhoVaiTheoLenhCat({
          lenhId: lc.id,
          dsMau: [],
          isBo: false,
          khoDaTruCu,
          nguoiThucHien,
          refundGhiChu: `Hoàn vải về kho để chỉnh sửa vật tư lệnh ${lc.id}`,
        })
      : Promise.resolve(null),
    hasAccessoriesToRefund
      ? truTonKhoPhuLieuTheoLenhCat({
          lenhId: lc.id,
          dsPhuLieu: [],
          isBo: Boolean(lc.loaiSP?.toLowerCase().includes("bo")),
          phuLieuDaTruCu,
          khoPhuLieuList: cachedKhoPL,
          standardCatalog: KHO_VAT_TU as KhoAccessoryItem[],
          nguoiThucHien,
          orderCtx: lc,
        })
      : Promise.resolve(null),
  ]);

  if (kqVai && !kqVai.ok) {
    if (kqPL) await kqPL.rollback().catch(() => {});
    return {
      ok: false,
      daHoanVai: [],
      daHoanPhuLieu: [],
      loi: kqVai.loi,
      nextBangCOGS: lc.bangCOGS,
      rollback: async () => {},
    };
  }

  const nextBangCOGS = {
    ...(lc.bangCOGS || {}),
    khoDaTru: {},
    phuLieuDaTru: {},
  } as LenhCat["bangCOGS"];

  return {
    ok: true,
    daHoanVai: kqVai?.daHoan || [],
    daHoanPhuLieu: kqPL?.daHoan || [],
    loi: [...(kqVai?.loi || []), ...(kqPL?.loi || [])],
    nextBangCOGS,
    rollback: async () => {
      if (kqVai) await kqVai.rollback().catch(() => {});
      if (kqPL) await kqPL.rollback().catch(() => {});
    },
  };
}

/**
 * Tóm tắt tác động tồn kho khi đưa 1 hoặc nhiều lệnh cắt tại Tổ Cắt về trạng thái "Chưa nhận việc":
 * - Lệnh có `vatTuDaChotTruocDo === true` (từng chốt Hoàn thành trước đó): giữ nguyên tồn kho (0 cộng, 0 trừ).
 * - Lệnh mới bấm Nhận việc / chưa chốt trước đó nhưng có `khoDaTru`/`phuLieuDaTru`: hoàn trả về Kho để nhận việc lại chuẩn xác.
 */
export function describeResetToCatUnreceivedBatch(orders: LenhCat[]): {
  total: number;
  stockPreservedCount: number;
  stockRefundCount: number;
  message: string;
} {
  let stockPreservedCount = 0;
  let stockRefundCount = 0;

  for (const lc of orders) {
    if (lc.bangCOGS?.vatTuDaChotTruocDo === true) {
      stockPreservedCount += 1;
    } else if (hasLenhCatDeductedStock(lc)) {
      stockRefundCount += 1;
    }
  }

  const lines: string[] = [
    orders.length === 1
      ? `Đưa lệnh ${orders[0].id}${orders[0].tenSP ? ` (${orders[0].tenSP})` : ""} tại Tổ Cắt quay lại trạng thái lúc Chưa nhận việc ("Chờ giao") và reset SL thực tế các khâu về 0.`
      : `Đưa toàn bộ ${orders.length} lệnh cắt đang làm/đã nhận tại Tổ Cắt quay lại trạng thái lúc Chưa nhận việc ("Chờ giao") và reset SL thực tế các khâu về 0 để anh cập nhật từng mã chính xác từ đầu.`,
  ];

  if (stockPreservedCount > 0) {
    lines.push(
      `• ${stockPreservedCount} lệnh đã chốt vật tư trước đó (mở lại từ Hoàn thành): giữ nguyên tồn kho (KHÔNG cộng lại và KHÔNG trừ thêm).`
    );
  }
  if (stockRefundCount > 0) {
    lines.push(
      `• ${stockRefundCount} lệnh đã xuất kho khi Nhận việc ở Tổ Cắt: tự động hoàn trả đúng số vải/phụ liệu về Kho để khi bấm Nhận việc lại sẽ trừ chuẩn.`
    );
  }

  return {
    total: orders.length,
    stockPreservedCount,
    stockRefundCount,
    message: lines.join("\n\n"),
  };
}

/**
 * Đưa một lệnh cắt ở Tổ Cắt quay lại trạng thái lúc Chưa nhận việc (`ChuyenTiep` / `cho_giao`)
 * một cách an toàn cho tồn kho:
 * - Giữ nguyên tồn kho nếu `vatTuDaChotTruocDo === true`.
 * - Hoàn kho + rollback an toàn nếu lệnh chưa chốt trước đó nhưng đã trừ `khoDaTru`/`phuLieuDaTru`.
 */
export async function executeResetToCatUnreceived(args: {
  lc: LenhCat;
  nguoiThucHien: string;
  suaLenhCat: (id: string, patch: Partial<LenhCat>, u: any) => Promise<void>;
  user: any;
}): Promise<{
  ok: boolean;
  preservedStock: boolean;
  daHoanVai: string[];
  daHoanPhuLieu: string[];
  error?: string;
}> {
  const { lc, nguoiThucHien, suaLenhCat, user } = args;
  if (!canResetToCatToUnreceived(lc)) {
    return {
      ok: false,
      preservedStock: false,
      daHoanVai: [],
      daHoanPhuLieu: [],
      error: `Lệnh ${lc.id} hiện đang ở trạng thái Chưa nhận việc hoặc đã Hoàn thành toàn đơn.`,
    };
  }

  const preservedStock = Boolean(lc.bangCOGS?.vatTuDaChotTruocDo);
  let nextBangCOGS = lc.bangCOGS;
  let daHoanVai: string[] = [];
  let daHoanPhuLieu: string[] = [];
  let refundRollback: () => Promise<void> = async () => {};

  if (!preservedStock && hasLenhCatDeductedStock(lc)) {
    const refundRes = await hoanTonKhoVatTuTheoLenhCat({
      lc,
      nguoiThucHien,
    });
    if (!refundRes.ok) {
      return {
        ok: false,
        preservedStock: false,
        daHoanVai: [],
        daHoanPhuLieu: [],
        error: refundRes.loi.join("\n• "),
      };
    }
    daHoanVai = refundRes.daHoanVai;
    daHoanPhuLieu = refundRes.daHoanPhuLieu;
    nextBangCOGS = refundRes.nextBangCOGS;
    refundRollback = refundRes.rollback;
  }

  const patch = buildResetToCatUnreceivedPatch(lc, nextBangCOGS);
  try {
    await suaLenhCat(lc.id, patch, user);
    return {
      ok: true,
      preservedStock,
      daHoanVai,
      daHoanPhuLieu,
    };
  } catch (err: any) {
    await refundRollback();
    try {
      await syncInventoryWithSupabase();
    } catch { /* ignore */ }
    return {
      ok: false,
      preservedStock,
      daHoanVai: [],
      daHoanPhuLieu: [],
      error: err?.message || "Lỗi cập nhật lệnh cắt (đã hoàn tác tồn kho).",
    };
  }
}
