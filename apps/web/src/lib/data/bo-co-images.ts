/**
 * Bảng ánh xạ 24 hình ảnh Bo cổ chính thức trích xuất từ mau_bo_co.pdf
 * (GIÀU SANG / POLOMIMIN / MAN PJ — 24 màu Bo cổ chuẩn theo VAI-01..VAI-35).
 */

export const BO_CO_IMAGE_BY_SKU: Record<string, string> = {
  "BO-01": "/company/bo-co/bo-01.png",
  "BO-02": "/company/bo-co/bo-02.png",
  "BO-03": "/company/bo-co/bo-03.png",
  "BO-04": "/company/bo-co/bo-04.png",
  "BO-06": "/company/bo-co/bo-06.png",
  "BO-08": "/company/bo-co/bo-08.png",
  "BO-09": "/company/bo-co/bo-09.png",
  "BO-10": "/company/bo-co/bo-10.png",
  "BO-11": "/company/bo-co/bo-11.png",
  "BO-12": "/company/bo-co/bo-12.png",
  "BO-13": "/company/bo-co/bo-13.png",
  "BO-14": "/company/bo-co/bo-14.png",
  "BO-15": "/company/bo-co/bo-15.png",
  "BO-16": "/company/bo-co/bo-16.png",
  "BO-17": "/company/bo-co/bo-17.png",
  "BO-18": "/company/bo-co/bo-18.png",
  "BO-22": "/company/bo-co/bo-22.png",
  "BO-23": "/company/bo-co/bo-23.png",
  "BO-25": "/company/bo-co/bo-25.png",
  "BO-26": "/company/bo-co/bo-26.png",
  "BO-31": "/company/bo-co/bo-31.png",
  "BO-33": "/company/bo-co/bo-33.png",
  "BO-34": "/company/bo-co/bo-34.png",
  "BO-35": "/company/bo-co/bo-35.png",
};

const BO_CO_IMAGE_BY_COLOR_KEY: Record<string, string> = {
  "trang": "/company/bo-co/bo-01.png",
  "trang 003": "/company/bo-co/bo-01.png",
  "xam trang": "/company/bo-co/bo-02.png",
  "kem": "/company/bo-co/bo-03.png",
  "kem 029": "/company/bo-co/bo-03.png",
  "gung 040": "/company/bo-co/bo-04.png",
  "gung": "/company/bo-co/bo-04.png",
  "xam 005": "/company/bo-co/bo-06.png",
  "reu": "/company/bo-co/bo-08.png",
  "reu 036": "/company/bo-co/bo-09.png",
  "xam chi 035": "/company/bo-co/bo-10.png",
  "co vit 012": "/company/bo-co/bo-11.png",
  "co vit": "/company/bo-co/bo-11.png",
  "xanh den cm": "/company/bo-co/bo-12.png",
  "den cm": "/company/bo-co/bo-13.png",
  "den cm 030": "/company/bo-co/bo-13.png",
  "den thuong": "/company/bo-co/bo-14.png",
  "xanh den thuong": "/company/bo-co/bo-15.png",
  "xanh da 08": "/company/bo-co/bo-16.png",
  "ca phe": "/company/bo-co/bo-17.png",
  "ca phe 03": "/company/bo-co/bo-17.png",
  "co ua 044": "/company/bo-co/bo-18.png",
  "co ua": "/company/bo-co/bo-18.png",
  "bo 068": "/company/bo-co/bo-22.png",
  "xanh nhot 069": "/company/bo-co/bo-23.png",
  "xam nhat 05": "/company/bo-co/bo-25.png",
  "xam nhat 81": "/company/bo-co/bo-25.png",
  "nau 11": "/company/bo-co/bo-26.png",
  "xanh la 15": "/company/bo-co/bo-31.png",
  "beige": "/company/bo-co/bo-33.png",
  "do do": "/company/bo-co/bo-34.png",
  "do do - bm45": "/company/bo-co/bo-34.png",
  "do do bm45": "/company/bo-co/bo-34.png",
  "xam ghi": "/company/bo-co/bo-35.png",
};

function normBoColorKey(raw: string | null | undefined): string {
  return String(raw || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .replace(/^(bo\s*co\s*(tron)?\s*[-–:]\s*|bo\s*tron\s*[-–:]?\s*)/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function resolveBoCoCatalogImage(params: {
  maVT?: string;
  tenVT?: string;
  loai?: string;
  mauSac?: string;
}): string | null {
  const sku = (params.maVT || "").trim().toUpperCase();
  const loai = (params.loai || "").trim().toLowerCase();
  const ten = (params.tenVT || "").trim().toLowerCase();

  const isBoCo =
    /^B[OCT]-\d+$/i.test(sku) ||
    loai.includes("bo cổ") ||
    loai.includes("bo co") ||
    ten.startsWith("bo cổ") ||
    ten.startsWith("bo co") ||
    ten.startsWith("bo trơn");

  if (!isBoCo) return null;

  // 1. Khớp theo mã BO-XX / BC-XX / BT-XX
  const normalizedBoSku = sku.replace(/^B[CT]-/, "BO-");
  if (BO_CO_IMAGE_BY_SKU[normalizedBoSku]) {
    return BO_CO_IMAGE_BY_SKU[normalizedBoSku];
  }

  // 2. Khớp theo tên màu hoặc tên vật tư
  const colorKey = normBoColorKey(params.mauSac || params.tenVT);
  if (colorKey && BO_CO_IMAGE_BY_COLOR_KEY[colorKey]) {
    return BO_CO_IMAGE_BY_COLOR_KEY[colorKey];
  }

  return null;
}
