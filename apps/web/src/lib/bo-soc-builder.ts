/**
 * Tiện ích thuần túy cho Bo Cổ Sọc (tạo mã SKU, nhận diện Bo trơn vs Bo sọc, quy cách dệt & phân loại Kho).
 */

export type BoSocType = "Bo cổ sọc" | "Bo cổ + Bo tay sọc";

export interface BoCoSocMetadata {
  coSoc: boolean;
  kieuBo: BoSocType | "Bo trơn";
  mauNen: string;
  soSoc: string;
  mauSoc: string;
  mauNenHex?: string;
  mauSocHex?: string;
  tuDongNhanDien?: boolean;
  ghiChuDet?: string;
}

export interface BoSocSpecInput {
  maMau?: string;
  kieuBo: BoSocType;
  mauNen: string;
  soSoc: string;
  mauSoc: string;
  chieuCao?: string;
  ghiChuDet?: string;
}

export interface BuiltBoSocSpec {
  maMau: string;
  tenMau: string;
  loai: BoSocType;
  category: "bo_co";
  mauSac: string;
  quyCach: string;
  donVi: "bộ";
}

function normText(v?: string | null): string {
  return String(v || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .trim();
}

/** Kiểm tra 1 vật tư Bo có phải Bo sọc / sọc biên / phối sọc hay không. */
export function isStripedBoMaterial(item: {
  maMau?: string | null;
  tenMau?: string | null;
  loai?: string | null;
  mauSac?: string | null;
  quyCach?: string | null;
}): boolean {
  const code = String(item.maMau || "").trim().toUpperCase();
  if (code.startsWith("BO-SOC") || code.includes("-SOC")) return true;
  const combined = normText(
    [item.tenMau, item.loai, item.mauSac, item.quyCach].filter(Boolean).join(" ")
  );
  if (!combined) return false;
  return (
    combined.includes("bo soc") ||
    combined.includes("co soc") ||
    combined.includes("1 soc") ||
    combined.includes("2 soc") ||
    combined.includes("3 soc") ||
    combined.includes("soc nhuyen") ||
    combined.includes("soc bien") ||
    combined.includes("ke soc") ||
    combined.includes("soc phoi") ||
    combined.includes("soc trang") ||
    combined.includes("soc den") ||
    /\bsoc\b/.test(combined)
  );
}

/** Sinh mã SKU Bo Sọc kế tiếp không trùng (BO-SOC-001, BO-SOC-002...). */
export function buildNextBoSocSku(existingCodes: Iterable<string>): string {
  let maxNum = 0;
  for (const raw of existingCodes) {
    const m = String(raw || "")
      .trim()
      .toUpperCase()
      .match(/^BO-SOC-(\d+)$/);
    if (m) {
      const n = Number(m[1]) || 0;
      if (n > maxNum) maxNum = n;
    }
  }
  return `BO-SOC-${String(maxNum + 1).padStart(3, "0")}`;
}

/** Tạo tên mẫu, màu sắc hiển thị và quy cách dệt chuẩn cho Bo Cổ Sọc. */
export function buildBoSocMaterialSpec(
  input: BoSocSpecInput,
  existingCodes: Iterable<string> = []
): BuiltBoSocSpec {
  const kieuBo: BoSocType =
    input.kieuBo === "Bo cổ + Bo tay sọc" ? "Bo cổ + Bo tay sọc" : "Bo cổ sọc";
  const mauNen = String(input.mauNen || "").trim() || "TRẮNG";
  const soSoc = String(input.soSoc || "").trim() || "2 sọc";
  const mauSoc = String(input.mauSoc || "").trim() || "ĐEN CM";
  const chieuCao = String(input.chieuCao || "").trim();
  const ghiChuDet = String(input.ghiChuDet || "").trim();

  const maMau =
    String(input.maMau || "").trim().toUpperCase() || buildNextBoSocSku(existingCodes);

  const prefix = kieuBo === "Bo cổ + Bo tay sọc" ? "Bo cổ + Bo tay" : "Bo cổ";
  const tenMau = `${prefix} ${soSoc} ${mauNen} · Sọc ${mauSoc}`;
  const mauSac = `Nền ${mauNen} · Sọc ${mauSoc}`;

  const specParts = [
    kieuBo,
    `Nền: ${mauNen}`,
    `Kiểu: ${soSoc}`,
    `Màu sọc: ${mauSoc}`,
    chieuCao ? `Cao/KT: ${chieuCao}` : "",
    ghiChuDet,
  ].filter(Boolean);

  return {
    maMau,
    tenMau,
    loai: kieuBo,
    category: "bo_co",
    mauSac,
    quyCach: specParts.join(" · "),
    donVi: "bộ",
  };
}

/** Suy luận `loai_chi_tiet` chuẩn cho bảng `public.kho` khi khởi tạo hoặc nhập kho từ phiếu đặt NCC. */
export function resolveWarehouseLoaiChiTiet(item: {
  maVatTu?: string | null;
  tenVatTu?: string | null;
  loai?: string | null;
}): "Bo cổ" | "Nút" | "Phụ liệu khác" {
  const code = String(item.maVatTu || "").trim().toUpperCase();
  const nameAndType = normText([item.tenVatTu, item.loai].filter(Boolean).join(" "));
  if (
    code.startsWith("BO-") ||
    code.startsWith("BT-") ||
    nameAndType.includes("bo co") ||
    nameAndType.includes("bo tay") ||
    nameAndType.includes("bo tron") ||
    nameAndType.includes("bo soc")
  ) {
    return "Bo cổ";
  }
  if (code.startsWith("NUT-") || code.startsWith("N-") || nameAndType.includes("nut ")) {
    return "Nút";
  }
  return "Phụ liệu khác";
}

/** Chuỗi mô tả ngắn chuẩn hóa cho Bo Cổ Sọc dùng trong Lệnh cắt / BOM / Đặt NCC. */
export function formatBoCoSocOrderLabel(spec?: Partial<BoCoSocMetadata> | null): string {
  if (!spec || !spec.coSoc) return "";
  const mauNen = String(spec.mauNen || "").trim();
  const mauSoc = String(spec.mauSoc || "").trim();
  const soSoc = String(spec.soSoc || "1 sọc").trim();
  const kieu = spec.kieuBo === "Bo cổ + Bo tay sọc" ? "Bo cổ + Bo tay" : "Bo cổ";
  if (mauNen && mauSoc) {
    return `${kieu} ${soSoc} - Nền ${mauNen} · Sọc ${mauSoc}`;
  }
  if (mauSoc) {
    return `${kieu} ${soSoc} - Sọc ${mauSoc}`;
  }
  return mauNen ? `${kieu} - ${mauNen}` : "";
}

/** Tìm vật tư Bo Cổ Sọc (`BO-SOC-*` hoặc tên có chứa nền + màu sọc) đã có sẵn trong Kho phụ liệu. */
export function matchStripedBoInKho<
  T extends {
    maVT?: string | null;
    tenVT?: string | null;
    mauSac?: string | null;
    loai?: string | null;
    quyCach?: string | null;
    tonKho?: number | null;
  }
>(variants: T[], spec?: Partial<BoCoSocMetadata> | null): T | null {
  if (!spec || !spec.coSoc || variants.length === 0) return null;
  const mauNenNorm = normText(spec.mauNen);
  const mauSocNorm = normText(spec.mauSoc);
  if (!mauSocNorm) return null;

  const stripCodeNum = (s: string) => s.replace(/\s+\d+[a-z]*$/, "").trim();
  const baseNen = stripCodeNum(mauNenNorm);
  const baseSoc = stripCodeNum(mauSocNorm);

  const stripedVariants = variants.filter((v) =>
    isStripedBoMaterial({
      maMau: v.maVT,
      tenMau: v.tenVT,
      loai: v.loai,
      mauSac: v.mauSac,
      quyCach: v.quyCach,
    })
  );
  if (stripedVariants.length === 0) return null;

  const scored = stripedVariants
    .map((v) => {
      const hay = normText([v.tenVT, v.mauSac, v.quyCach].filter(Boolean).join(" "));
      const hasSocExact = hay.includes(mauSocNorm);
      const hasSocBase = baseSoc && hay.includes(baseSoc);
      if (!hasSocExact && !hasSocBase) return null;

      const hasNenExact = mauNenNorm ? hay.includes(mauNenNorm) : false;
      const hasNenBase = baseNen ? hay.includes(baseNen) : false;
      if (mauNenNorm && !hasNenExact && !hasNenBase) return null;

      const soSocNorm = normText(spec.soSoc);
      const hasSoSoc = soSocNorm ? hay.includes(soSocNorm) : false;
      const stockBonus = (Number(v.tonKho) || 0) > 0 ? 1 : 0;
      const score =
        (hasNenExact ? 4 : 2) +
        (hasSocExact ? 4 : 2) +
        (hasSoSoc ? 2 : 0) +
        stockBonus;
      return { item: v, score };
    })
    .filter((x): x is { item: T; score: number } => x !== null)
    .sort((a, b) => b.score - a.score);

  return scored[0]?.item || null;
}

export const BO_SOC_ORDER_PREFILL_STORAGE_KEY = "mimin_bo_soc_order_prefill_v1";

export interface BoSocOrderPrefill {
  lenhCatId?: string;
  maSP?: string;
  kieuBo: BoSocType;
  mauNen: string;
  soSoc: string;
  mauSoc: string;
  soLuong?: number;
  hinhAnhAo?: string;
}
