/**
 * Bảng ánh xạ 24 hình ảnh Bo cổ chính thức trích xuất từ mau_bo_co.pdf
 * (BẢNG MÀU BO CỔ — 24 MÀU: POLOMIMIN / MAN PJ / KHÔNG DÙNG POLOMIMIN / CHƯA CÓ VẢI CHUẨN).
 */

export interface BoCoCatalogEntry {
  maBo: string;
  maBc: string;
  maVai: string;
  mauSac: string;
  hinhAnh: string;
  dongHang: string;
}

export const BO_CO_OFFICIAL_CATALOG: BoCoCatalogEntry[] = [
  { maBo: "BO-01", maBc: "BC-01", maVai: "VAI-01", mauSac: "TRẮNG", hinhAnh: "/company/bo-co/bo-01.png", dongHang: "POLOMIMIN" },
  { maBo: "BO-02", maBc: "BC-02", maVai: "VAI-02", mauSac: "XÁM TRẮNG", hinhAnh: "/company/bo-co/bo-02.png", dongHang: "MAN PJ • Mô phỏng" },
  { maBo: "BO-03", maBc: "BC-03", maVai: "VAI-03", mauSac: "KEM 029", hinhAnh: "/company/bo-co/bo-03.png", dongHang: "POLOMIMIN" },
  { maBo: "BO-04", maBc: "BC-04", maVai: "VAI-04", mauSac: "GỪNG 040", hinhAnh: "/company/bo-co/bo-04.png", dongHang: "POLOMIMIN • Mô phỏng" },
  { maBo: "BO-05", maBc: "BC-06", maVai: "VAI-06", mauSac: "XÁM 005", hinhAnh: "/company/bo-co/bo-06.png", dongHang: "POLOMIMIN" },
  { maBo: "BO-06", maBc: "BC-08", maVai: "VAI-08", mauSac: "RÊU", hinhAnh: "/company/bo-co/bo-08.png", dongHang: "MAN PJ" },
  { maBo: "BO-07", maBc: "BC-09", maVai: "VAI-09", mauSac: "RÊU 036", hinhAnh: "/company/bo-co/bo-09.png", dongHang: "POLOMIMIN • Mô phỏng" },
  { maBo: "BO-08", maBc: "BC-10", maVai: "VAI-10", mauSac: "XÁM CHÌ 035", hinhAnh: "/company/bo-co/bo-10.png", dongHang: "POLOMIMIN" },
  { maBo: "BO-09", maBc: "BC-11", maVai: "VAI-11", mauSac: "CỔ VỊT 012", hinhAnh: "/company/bo-co/bo-11.png", dongHang: "POLOMIMIN" },
  { maBo: "BO-10", maBc: "BC-12", maVai: "VAI-12", mauSac: "XANH ĐEN CM", hinhAnh: "/company/bo-co/bo-12.png", dongHang: "POLOMIMIN" },
  { maBo: "BO-11", maBc: "BC-13", maVai: "VAI-13", mauSac: "ĐEN CM", hinhAnh: "/company/bo-co/bo-13.png", dongHang: "POLOMIMIN" },
  { maBo: "BO-12", maBc: "BC-14", maVai: "VAI-14", mauSac: "ĐEN THƯỜNG", hinhAnh: "/company/bo-co/bo-14.png", dongHang: "KHÔNG DÙNG POLOMIMIN • Mô phỏng" },
  { maBo: "BO-13", maBc: "BC-15", maVai: "VAI-15", mauSac: "XANH ĐEN THƯỜNG", hinhAnh: "/company/bo-co/bo-15.png", dongHang: "KHÔNG DÙNG POLOMIMIN" },
  { maBo: "BO-14", maBc: "BC-16", maVai: "VAI-16", mauSac: "XANH ĐÁ 08", hinhAnh: "/company/bo-co/bo-16.png", dongHang: "MAN PJ" },
  { maBo: "BO-15", maBc: "BC-17", maVai: "VAI-17", mauSac: "CÀ PHÊ 03", hinhAnh: "/company/bo-co/bo-17.png", dongHang: "POLOMIMIN" },
  { maBo: "BO-16", maBc: "BC-18", maVai: "VAI-18", mauSac: "CỎ ÚA 044", hinhAnh: "/company/bo-co/bo-18.png", dongHang: "POLOMIMIN • Mô phỏng" },
  { maBo: "BO-18", maBc: "BC-22", maVai: "VAI-22", mauSac: "BÒ 068", hinhAnh: "/company/bo-co/bo-22.png", dongHang: "POLOMIMIN" },
  { maBo: "BO-19", maBc: "BC-23", maVai: "VAI-23", mauSac: "XANH NHỚT 069", hinhAnh: "/company/bo-co/bo-23.png", dongHang: "POLOMIMIN" },
  { maBo: "BO-20", maBc: "BC-25", maVai: "VAI-25", mauSac: "XÁM NHẠT 05", hinhAnh: "/company/bo-co/bo-25.png", dongHang: "POLOMIMIN" },
  { maBo: "BO-21", maBc: "BC-26", maVai: "VAI-26", mauSac: "NÂU 11", hinhAnh: "/company/bo-co/bo-26.png", dongHang: "MAN PJ • Mô phỏng" },
  { maBo: "BO-23", maBc: "BC-31", maVai: "VAI-31", mauSac: "XANH LÁ 15", hinhAnh: "/company/bo-co/bo-31.png", dongHang: "POLOMIMIN • Mô phỏng" },
  { maBo: "BO-24", maBc: "BC-33", maVai: "VAI-33", mauSac: "BEIGE", hinhAnh: "/company/bo-co/bo-33.png", dongHang: "POLOMIMIN • Mô phỏng" },
  { maBo: "BO-25", maBc: "BC-34", maVai: "VAI-34", mauSac: "ĐỎ ĐÔ - BM45", hinhAnh: "/company/bo-co/bo-34.png", dongHang: "POLOMIMIN • Mô phỏng" },
  { maBo: "BO-26", maBc: "BC-35", maVai: "VAI-35", mauSac: "XÁM GHI", hinhAnh: "/company/bo-co/bo-35.png", dongHang: "CHƯA CÓ VẢI CHUẨN • Mô phỏng" },
];

export const BO_CO_IMAGE_BY_SKU: Record<string, string> = {
  ...Object.fromEntries(BO_CO_OFFICIAL_CATALOG.map((entry) => [entry.maBo, entry.hinhAnh])),
  "BO-17": "/company/bo-co/bo-10.png", // XÁM CHÌ 066 (VAI-20)
  "BO-22": "/company/bo-co/bo-01.png", // TRẮNG 075 (VAI-28)
  "BO-27": "/company/bo-co/bo-04.png", // KEM VÀNG (VAI-36)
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
  "xam chi 066": "/company/bo-co/bo-10.png",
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
  "trang 075": "/company/bo-co/bo-01.png",
  "kem vang": "/company/bo-co/bo-04.png",
  "xanh la": "/company/bo-co/bo-31.png",
  "xanh la 15": "/company/bo-co/bo-31.png",
  "beige": "/company/bo-co/bo-33.png",
  "begi": "/company/bo-co/bo-33.png",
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

  // Bo sọc dùng ảnh/SVG sọc riêng, không ép sang ảnh Bo cổ trơn 24 màu
  if (
    sku.startsWith("BO-SOC") ||
    sku.startsWith("BS-") ||
    loai.includes("sọc") ||
    loai.includes("soc") ||
    ten.includes("sọc") ||
    ten.includes("soc")
  ) {
    return null;
  }

  const isBoCo =
    /^B[OCT]-\d+$/i.test(sku) ||
    loai.includes("bo cổ") ||
    loai.includes("bo co") ||
    ten.startsWith("bo cổ") ||
    ten.startsWith("bo co") ||
    ten.startsWith("bo trơn");

  if (!isBoCo) return null;

  // 1. Ưu tiên khớp theo tên màu / tên vật tư trước để tránh lệch màu khi SKU cũ bị đặt nhầm
  const colorFromMau = normBoColorKey(params.mauSac);
  if (colorFromMau && BO_CO_IMAGE_BY_COLOR_KEY[colorFromMau]) {
    return BO_CO_IMAGE_BY_COLOR_KEY[colorFromMau];
  }
  const colorFromTen = normBoColorKey(params.tenVT);
  if (colorFromTen && BO_CO_IMAGE_BY_COLOR_KEY[colorFromTen]) {
    return BO_CO_IMAGE_BY_COLOR_KEY[colorFromTen];
  }

  // 2. Fallback theo mã BO-XX / BC-XX / BT-XX
  const normalizedBoSku = sku.replace(/^B[CT]-/, "BO-");
  if (BO_CO_IMAGE_BY_SKU[normalizedBoSku]) {
    return BO_CO_IMAGE_BY_SKU[normalizedBoSku];
  }

  return null;
}
