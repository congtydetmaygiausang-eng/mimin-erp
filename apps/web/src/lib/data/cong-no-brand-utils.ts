import type { PhanCongCongDoan } from "./cong-no";
import type { CoCheManPJ, LenhCat, ThuongHieuLenhCat } from "./lenh-cat-store";

export type CongNoBrandFilter = "all" | ThuongHieuLenhCat;

export interface PhanCongBrandMeta {
  thuongHieu: ThuongHieuLenhCat;
  coCheManPJ: CoCheManPJ;
  laKhoanPolomiminTra: boolean;
}

export interface BrandDebtBucket {
  count: number;
  tongThanhTien: number;
  tongDaThanhToan: number;
  tongConNo: number;
}

export interface CongNoBrandBreakdown {
  all: BrandDebtBucket;
  polomimin: BrandDebtBucket;
  manpjTotal: BrandDebtBucket;
  manpjChiHo: BrandDebtBucket;
  manpjTinhHo: BrandDebtBucket;
  polomiminPayableTotal: number;
}

function emptyBucket(): BrandDebtBucket {
  return { count: 0, tongThanhTien: 0, tongDaThanhToan: 0, tongConNo: 0 };
}

function addRowToBucket(bucket: BrandDebtBucket, p: PhanCongCongDoan): void {
  const thanhTien = (Number(p.donGiaGiao) || 0) * (Number(p.soLuongGiao) || 0);
  const daTT = Number(p.daThanhToan) || 0;
  const conNo = Math.max(0, thanhTien - daTT);
  bucket.count += 1;
  bucket.tongThanhTien += thanhTien;
  bucket.tongDaThanhToan += daTT;
  bucket.tongConNo += conNo;
}

export function buildLenhCatLookupMap(dsLenh: LenhCat[]): Map<string, LenhCat> {
  const map = new Map<string, LenhCat>();
  for (const lc of dsLenh) {
    if (lc?.id) {
      map.set(lc.id.trim().toUpperCase(), lc);
    }
  }
  return map;
}

/**
 * Resolves brand ownership (`Polomimin` vs `ManPJ`) and payment responsibility
 * for a stage-debt record by linking its `lenhCatId` back to `LenhCat`.
 */
export function resolvePhanCongBrandMeta(
  p: PhanCongCongDoan,
  lenhCatMap: Map<string, LenhCat>
): PhanCongBrandMeta {
  const lenhKey = (p.lenhCatId || "").trim().toUpperCase();
  const lenh = lenhKey ? lenhCatMap.get(lenhKey) : undefined;
  const rawBrand =
    lenh?.thuongHieu ||
    (p as PhanCongCongDoan & { thuongHieu?: ThuongHieuLenhCat }).thuongHieu;

  let thuongHieu: ThuongHieuLenhCat = "Polomimin";
  if (rawBrand === "ManPJ") {
    thuongHieu = "ManPJ";
  } else if (!rawBrand) {
    const hint = `${p.ghiChu || ""} ${lenh?.tenSP || ""} ${lenh?.khachHang || ""}`.toLowerCase();
    if (hint.includes("man pj") || hint.includes("manpj") || hint.includes("tina")) {
      thuongHieu = "ManPJ";
    }
  }

  const coCheManPJ: CoCheManPJ =
    lenh?.coCheManPJ ||
    (p as PhanCongCongDoan & { coCheManPJ?: CoCheManPJ }).coCheManPJ ||
    "tinh-ho-khong-chi";

  const laKhoanPolomiminTra =
    thuongHieu === "Polomimin" || coCheManPJ === "chi-ho-thu-lai";

  return { thuongHieu, coCheManPJ, laKhoanPolomiminTra };
}

/**
 * Computes separated debt buckets between Polomimin's own production vs Man PJ's ERP lots
 * (split cleanly into pass-through `chi-ho-thu-lai` vs calculation-only `tinh-ho-khong-chi`).
 */
export function computeCongNoBrandBreakdown(
  phanCongList: PhanCongCongDoan[],
  dsLenh: LenhCat[]
): CongNoBrandBreakdown {
  const lenhMap = buildLenhCatLookupMap(dsLenh);
  const all = emptyBucket();
  const polomimin = emptyBucket();
  const manpjTotal = emptyBucket();
  const manpjChiHo = emptyBucket();
  const manpjTinhHo = emptyBucket();

  for (const p of phanCongList) {
    addRowToBucket(all, p);
    const meta = resolvePhanCongBrandMeta(p, lenhMap);
    if (meta.thuongHieu === "Polomimin") {
      addRowToBucket(polomimin, p);
    } else {
      addRowToBucket(manpjTotal, p);
      if (meta.coCheManPJ === "chi-ho-thu-lai") {
        addRowToBucket(manpjChiHo, p);
      } else {
        addRowToBucket(manpjTinhHo, p);
      }
    }
  }

  return {
    all,
    polomimin,
    manpjTotal,
    manpjChiHo,
    manpjTinhHo,
    polomiminPayableTotal: polomimin.tongConNo + manpjChiHo.tongConNo,
  };
}
