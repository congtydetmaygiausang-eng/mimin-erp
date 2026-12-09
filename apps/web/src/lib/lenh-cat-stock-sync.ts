import type { LenhCat, MauVai } from "./data/lenh-cat-store";
import { KHO_VAT_TU } from "./data/real-data";
import type { KhoAccessoryItem } from "../app/(main)/kho-phu-lieu/accessory-utils";
import {
  loadKhoPhuLieuLightweight,
  truTonKhoPhuLieuTheoLenhCat,
} from "./kho-phu-lieu-sync";
import { syncInventoryWithSupabase } from "./inventory-engine";

const formatTonKhoVai = (tonKho: number) =>
  new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 2 }).format(tonKho);

/** Số kg vải cần cho lệnh cắt, gộp theo từng mã vải: SL dự kiến × định mức (áo + quần). */
export function tinhKgVaiCanTheoMaVai(
  dsMau: MauVai[],
  isBo: boolean
): Record<string, number> {
  const can: Record<string, number> = {};
  for (const m of dsMau) {
    const sl = Number(m.slDuKien) || 0;
    if (sl <= 0) continue;
    const dmAo = Number(m.dinhMuc) || 0;
    if (m.maVai && dmAo > 0) can[m.maVai] = (can[m.maVai] || 0) + sl * dmAo;
    const dmQuan = Number(m.dinhMucQuan) || 0;
    if (isBo && m.maVaiQuan && dmQuan > 0) {
      can[m.maVaiQuan] = (can[m.maVaiQuan] || 0) + sl * dmQuan;
    }
  }
  return can;
}

/**
 * Trừ tồn kho vải trên bảng `kho` của Supabase theo đúng định mức của lệnh cắt.
 * Chống trừ đúp qua `bangCOGS.khoDaTru`: mỗi lần chuyển tiếp / nhận việc chỉ xử lý phần CHÊNH LỆCH.
 */
export async function truTonKhoVaiTheoLenhCat(args: {
  lenhId: string;
  dsMau: MauVai[];
  isBo: boolean;
  khoDaTruCu: Record<string, number>;
  nguoiThucHien: string;
}): Promise<{
  khoDaTruMoi: Record<string, number>;
  daXuat: string[];
  daHoan: string[];
  loi: string[];
}> {
  const { lenhId, dsMau, isBo, khoDaTruCu, nguoiThucHien } = args;
  const khoDaTruMoi: Record<string, number> = { ...khoDaTruCu };
  const daXuat: string[] = [];
  const daHoan: string[] = [];
  const loi: string[] = [];

  const { supabase } = await import("@/lib/supabase/client");
  if (!supabase) {
    loi.push("Chưa kết nối được Supabase nên chưa trừ được kho vải.");
    return { khoDaTruMoi, daXuat, daHoan, loi };
  }

  const can = tinhKgVaiCanTheoMaVai(dsMau, isBo);
  const tatCaMa = Array.from(
    new Set([...Object.keys(can), ...Object.keys(khoDaTruCu)])
  );

  for (const maVT of tatCaMa) {
    const canKg = can[maVT] || 0;
    const daTruKg = khoDaTruCu[maVT] || 0;
    const delta = canKg - daTruKg;
    if (Math.abs(delta) < 0.0001) {
      khoDaTruMoi[maVT] = canKg;
      continue;
    }

    const { data: row, error: selErr } = await supabase
      .from("kho")
      .select("ton_kho,ten_vt,don_gia")
      .eq("sku", maVT)
      .maybeSingle();
    if (selErr || !row) {
      loi.push(
        `${maVT}: không đọc được tồn kho${selErr ? ` (${selErr.message})` : " (không có mã này trong kho)"}`
      );
      continue;
    }

    const tonCu = Number(row.ton_kho) || 0;
    const thayDoi = delta > 0 ? Math.min(delta, tonCu) : delta;
    const tonMoi = tonCu - thayDoi;
    const donGia = Number((row as { don_gia?: number }).don_gia) || 0;

    const { error: updErr } = await supabase
      .from("kho")
      .update({ ton_kho: tonMoi })
      .eq("sku", maVT);
    if (updErr) {
      loi.push(`${maVT}: lỗi cập nhật tồn kho (${updErr.message})`);
      continue;
    }

    await supabase
      .from("giao_dich_kho")
      .insert({
        id: `GD-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`,
        ngay: new Date().toISOString(),
        loai: thayDoi > 0 ? "XUAT" : "NHAP",
        loai_kho: "Vai",
        ma_vt: maVT,
        ten_vt: row.ten_vt || maVT,
        so_luong: Math.abs(thayDoi),
        don_vi: "kg",
        don_gia: donGia,
        thanh_tien: Math.round(Math.abs(thayDoi) * donGia),
        nguoi_thuc_hien: nguoiThucHien,
        ghi_chu:
          thayDoi > 0
            ? `Xuất vải cắt lệnh ${lenhId}`
            : `Hoàn vải về kho do điều chỉnh lệnh ${lenhId}`,
      })
      .then(({ error }) => {
        if (error) {
          console.warn(
            `[lenh-cat] Không ghi được giao dịch kho cho ${maVT}:`,
            error.message
          );
        }
      });

    khoDaTruMoi[maVT] = daTruKg + thayDoi;
    const ten = row.ten_vt || maVT;
    if (thayDoi > 0) {
      daXuat.push(
        `${ten}: -${formatTonKhoVai(thayDoi)} kg (còn ${formatTonKhoVai(tonMoi)} kg)`
      );
      if (delta - thayDoi > 0.0001) {
        loi.push(
          `${ten}: kho chỉ còn ${formatTonKhoVai(tonCu)} kg, thiếu ${formatTonKhoVai(delta - thayDoi)} kg so với định mức lệnh`
        );
      }
    } else {
      daHoan.push(
        `${ten}: +${formatTonKhoVai(-thayDoi)} kg (còn ${formatTonKhoVai(tonMoi)} kg)`
      );
    }
  }

  return { khoDaTruMoi, daXuat, daHoan, loi };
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
 * Hoàn toàn idempotent nhờ `bangCOGS.khoDaTru` và `bangCOGS.phuLieuDaTru`:
 * nếu đã trừ ở Lệnh cắt rồi thì Tổ Cắt nhận việc sẽ KHÔNG bao giờ trừ lặp lại.
 */
export async function reconcileLenhCatStockOnTransition(args: {
  lc: LenhCat;
  nguoiThucHien: string;
}): Promise<{
  nextKhoDaTru?: Record<string, number>;
  nextPhuLieuDaTru?: Record<string, number>;
  daXuatVai: string[];
  daHoanVai: string[];
  daXuatPhuLieu: string[];
  daHoanPhuLieu: string[];
  loi: string[];
  hasChanges: boolean;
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

  if ((lc.dsMau || []).length > 0 || Object.keys(khoDaTruCu).length > 0) {
    const kqVai = await truTonKhoVaiTheoLenhCat({
      lenhId: lc.id,
      dsMau: lc.dsMau || [],
      isBo,
      khoDaTruCu,
      nguoiThucHien,
    });
    nextKhoDaTru = kqVai.khoDaTruMoi;
    daXuatVai = kqVai.daXuat;
    daHoanVai = kqVai.daHoan;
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
    nextKhoDaTru,
    nextPhuLieuDaTru,
    daXuatVai,
    daHoanVai,
    daXuatPhuLieu,
    daHoanPhuLieu,
    loi,
    hasChanges,
  };
}
