/**
 * Tiện ích thuần túy cho Bo Cổ Sọc (tạo mã SKU, nhận diện Bo trơn vs Bo sọc, quy cách dệt & phân loại Kho).
 */

export type BoSocType = "Bo cổ sọc" | "Bo cổ + Bo tay sọc";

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
