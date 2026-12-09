import type { LenhCat, MauVai } from "./data/lenh-cat-store";
import { KHO_VAT_TU } from "./data/real-data";
import type { KhoAccessoryItem } from "../app/(main)/kho-phu-lieu/accessory-utils";
import {
  loadKhoPhuLieuLightweight,
  truTonKhoPhuLieuTheoLenhCat,
} from "./kho-phu-lieu-sync";
import { syncInventoryWithSupabase } from "./inventory-engine";
import { isCuttingStage, isNhapKhoStage } from "./production-stage-order";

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

export type FabricStorageAdapter = {
  fetchBySkus: (skus: string[]) => Promise<Record<string, { tonKho: number; tenVT?: string; donGia?: number }>>;
  updateStock: (sku: string, nextTonKho: number, expectedMinDeduct?: number) => Promise<{ ok: boolean; error?: string }>;
  insertTransaction: (tx: {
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
  }) => Promise<{ ok: boolean; error?: string }>;
  deleteTransaction?: (id: string) => Promise<void>;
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
 */
export function hasPendingFabricDeduction(lc: Pick<LenhCat, "dsMau" | "loaiSP" | "bangCOGS">): boolean {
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
    async updateStock(sku: string, nextTonKho: number, expectedMinDeduct?: number) {
      let query = supabase
        .from("kho")
        .update({ ton_kho: nextTonKho })
        .eq("sku", sku);
      if (expectedMinDeduct && expectedMinDeduct > 0) {
        const minRequired = Math.max(0, roundKg(expectedMinDeduct - 0.001));
        query = query.gte("ton_kho", minRequired);
      }
      const { data, error } = await query.select("sku");
      if (error) return { ok: false, error: error.message };
      if (!Array.isArray(data) || data.length === 0) {
        return { ok: false, error: `Tồn kho mã ${sku} vừa thay đổi hoặc không còn đủ để trừ` };
      }
      return { ok: true };
    },
    async insertTransaction(tx) {
      const { error } = await supabase.from("giao_dich_kho").insert(tx);
      if (error) return { ok: false, error: error.message };
      return { ok: true };
    },
    async deleteTransaction(id: string) {
      await supabase.from("giao_dich_kho").delete().eq("id", id);
    },
  };
}

/**
 * Thực thi trừ kho All-or-Nothing trên adapter (tách riêng để dễ kiểm thử cả rollback).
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
      rollback: noopRollback,
    };
  }

  const applied: Array<{ step: AtomicFabricStep; gdId?: string }> = [];
  const daXuat: string[] = [];
  const daHoan: string[] = [];

  const rollback = async () => {
    for (let i = applied.length - 1; i >= 0; i--) {
      const entry = applied[i]!;
      try {
        await adapter.updateStock(entry.step.sku, entry.step.tonCu);
        if (entry.gdId && adapter.deleteTransaction) {
          await adapter.deleteTransaction(entry.gdId);
        }
      } catch (e) {
        console.warn(`[lenh-cat] Rollback tồn kho ${entry.step.sku} gặp lỗi:`, e);
      }
    }
  };

  for (const step of plan.updates) {
    const updRes = await adapter.updateStock(
      step.sku,
      step.tonMoi,
      step.thayDoi > 0 ? step.thayDoi : undefined
    );
    if (!updRes.ok) {
      await rollback();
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
        loi: [updRes.error || `${step.tenVT}: cập nhật tồn kho thất bại`],
        rollback: noopRollback,
      };
    }

    const gdId = `GD-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
    const txRes = await adapter.insertTransaction({
      id: gdId,
      ngay: new Date().toISOString(),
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
    });

    applied.push({ step, gdId: txRes.ok ? gdId : undefined });
    if (!txRes.ok) {
      console.warn(`[lenh-cat] Không ghi được giao dịch kho cho ${step.sku}:`, txRes.error);
    }

    if (step.thayDoi > 0) {
      daXuat.push(`${step.tenVT}: -${formatTonKhoVai(step.thayDoi)} kg (còn ${formatTonKhoVai(step.tonMoi)} kg)`);
    } else {
      daHoan.push(`${step.tenVT}: +${formatTonKhoVai(-step.thayDoi)} kg (còn ${formatTonKhoVai(step.tonMoi)} kg)`);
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
    rollback,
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
      rollback: async () => {},
    };
  }

  return executeAtomicFabricDeduction({
    ...args,
    adapter,
  });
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

  if ((lc.dsMau || []).length > 0 || Object.keys(khoDaTruCu).length > 0) {
    const kqVai = await truTonKhoVaiTheoLenhCat({
      lenhId: lc.id,
      dsMau: lc.dsMau || [],
      isBo,
      khoDaTruCu,
      nguoiThucHien,
    });
    if (!kqVai.ok) {
      try {
        await syncInventoryWithSupabase();
      } catch {
        /* giữ nguyên thông báo lỗi thiếu kho */
      }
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

    nextKhoDaTru = kqVai.khoDaTruMoi;
    daXuatVai = kqVai.daXuat;
    daHoanVai = kqVai.daHoan;
    fabricRollback = kqVai.rollback;
    loi.push(...kqVai.loi);
    if (daXuatVai.length > 0 || daHoanVai.length > 0) {
      try {
        await syncInventoryWithSupabase();
      } catch {
        /* giữ nguyên kết quả đã trừ trên Supabase */
      }
    }
  }

  if (
    (lc.dsPhuLieu || []).length > 0 ||
    Object.keys(phuLieuDaTruCu).length > 0
  ) {
    const loadedKhoPL = await loadKhoPhuLieuLightweight(
      KHO_VAT_TU as KhoAccessoryItem[]
    );
    const kqPL = await truTonKhoPhuLieuTheoLenhCat({
      lenhId: lc.id,
      dsPhuLieu: lc.dsPhuLieu || [],
      isBo,
      phuLieuDaTruCu,
      khoPhuLieuList: loadedKhoPL.items,
      standardCatalog: KHO_VAT_TU as KhoAccessoryItem[],
      nguoiThucHien,
    });
    nextPhuLieuDaTru = kqPL.phuLieuDaTruMoi;
    daXuatPhuLieu = kqPL.daXuat;
    daHoanPhuLieu = kqPL.daHoan;
    loi.push(...kqPL.loi);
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
    rollback: fabricRollback,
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
 * Hoàn trả toàn bộ tồn kho vải (và phụ liệu nếu hạ về Bản nháp `Nhap`) khi Hoàn chuyển tiếp lệnh cắt.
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
  const { lc, targetStatus = "DaTao", nguoiThucHien } = args;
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
  let daHoanVai: string[] = [];
  let fabricRollback = async () => {};

  if (hasFabricToRefund) {
    const kqVai = await truTonKhoVaiTheoLenhCat({
      lenhId: lc.id,
      dsMau: [],
      isBo: false,
      khoDaTruCu,
      nguoiThucHien,
      refundGhiChu: `Hoàn vải về kho do hoàn chuyển tiếp lệnh ${lc.id}`,
    });
    if (!kqVai.ok) {
      return {
        ok: false,
        daHoanVai: [],
        daHoanPhuLieu: [],
        loi: kqVai.loi,
        nextBangCOGS: lc.bangCOGS,
        rollback: async () => {},
      };
    }
    daHoanVai = kqVai.daHoan;
    fabricRollback = kqVai.rollback;
    if (daHoanVai.length > 0) {
      try {
        await syncInventoryWithSupabase();
      } catch {
        /* giữ nguyên kết quả đã hoàn trên Supabase */
      }
    }
  }

  const phuLieuDaTruCu = (lc.bangCOGS?.phuLieuDaTru || {}) as Record<string, number>;
  const shouldRefundAccessories =
    targetStatus === "Nhap" &&
    Object.values(phuLieuDaTruCu).some((v) => (Number(v) || 0) > 0.0001);

  let daHoanPhuLieu: string[] = [];
  const nextPhuLieuDaTru: Record<string, number> | undefined = shouldRefundAccessories
    ? {}
    : lc.bangCOGS?.phuLieuDaTru;

  if (shouldRefundAccessories) {
    const loadedKhoPL = await loadKhoPhuLieuLightweight(KHO_VAT_TU as KhoAccessoryItem[]);
    const kqPL = await truTonKhoPhuLieuTheoLenhCat({
      lenhId: lc.id,
      dsPhuLieu: [],
      isBo: Boolean(lc.loaiSP?.toLowerCase().includes("bo")),
      phuLieuDaTruCu,
      khoPhuLieuList: loadedKhoPL.items,
      standardCatalog: KHO_VAT_TU as KhoAccessoryItem[],
      nguoiThucHien,
    });
    daHoanPhuLieu = kqPL.daHoan;
  }

  const nextBangCOGS: LenhCat["bangCOGS"] = {
    ...(lc.bangCOGS || {
      tongTienVai: 0,
      tongTienPhuLieu: 0,
      giaCong1SP: 0,
      tongChiPhiCoDinh: 0,
      giaVonBinhQuan: 0,
    }),
    khoDaTru: {},
    ...(nextPhuLieuDaTru !== undefined ? { phuLieuDaTru: nextPhuLieuDaTru } : {}),
  };

  return {
    ok: true,
    daHoanVai,
    daHoanPhuLieu,
    loi: [],
    nextBangCOGS,
    rollback: fabricRollback,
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
  if (targetStatus === "Nhap") {
    const hasPL = Object.values((lc.bangCOGS?.phuLieuDaTru || {}) as Record<string, number>)
      .some((v) => (Number(v) || 0) > 0.0001);
    if (hasPL) {
      lines.push("• Tự động hoàn lại phụ liệu đã trừ do chuyển về Bản nháp.");
    }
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
