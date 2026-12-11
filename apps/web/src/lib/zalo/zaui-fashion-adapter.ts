// Adapter chuyển đổi danh mục sản phẩm MIMIN ERP sang đúng JSON schema của template ZaUI Fashion
import { fetchPublicMiniAppProducts, type MiniAppProductItem } from "@/lib/zalo/mini-app-catalog";

export interface ZauiCategoryDTO {
  id: number;
  key: string;
  name: string;
  image: string;
}

export interface ZauiColorDTO {
  name: string;
  hex: string;
}

export interface ZauiDetailDTO {
  title: string;
  content: string;
}

export interface ZauiProductDTO {
  id: number;
  maSP: string;
  categoryId: number;
  name: string;
  price: number;
  originalPrice?: number;
  image: string;
  details: ZauiDetailDTO[];
  sizes: string[];
  colors: ZauiColorDTO[];
}

const CATEGORY_MAP: Record<string, { id: number; name: string }> = {
  BoTru: { id: 1, name: "Bộ Trụ" },
  BoCoTron: { id: 2, name: "Bộ Cổ Tròn" },
  AoTru: { id: 3, name: "Áo Trụ" },
  AoCoTron: { id: 4, name: "Áo Cổ Tròn" },
  AoPolo: { id: 5, name: "Áo Polo" },
  PhuKien: { id: 6, name: "Phụ Kiện" },
};

const COLOR_HEX_MAP: Array<[RegExp, string]> = [
  [/đen|black/i, "#1F2937"],
  [/trắng|white|kem|sữa/i, "#F3F4F6"],
  [/xám|ghi|xam|grey|gray/i, "#9CA3AF"],
  [/xanh đen|xanh than|navy|tím than/i, "#1E3A5F"],
  [/xanh dương|xanh biển|blue|cơ|da trời/i, "#2563EB"],
  [/xanh lá|xanh rêu|xanh nhớt|xanh két|bơ|green|cổ vịt/i, "#15803D"],
  [/đỏ|đô|bordeaux|red/i, "#DC2626"],
  [/vàng|gold|bò|nâu nhạt|be|da/i, "#D97706"],
  [/nâu|cafe|cà phê|socola|brown/i, "#78350F"],
  [/hồng|pink|cam|orange/i, "#EC4899"],
  [/tím|purple/i, "#7C3AED"],
];

function resolveColorHex(colorName: string): string {
  for (const [pattern, hex] of COLOR_HEX_MAP) {
    if (pattern.test(colorName)) return hex;
  }
  return "#6B7280";
}

function formatProductName(p: MiniAppProductItem): string {
  const code = p.maSP.trim();
  const title = p.tenSP.trim();
  if (!code) return title;
  if (title.toUpperCase().startsWith(`[${code.toUpperCase()}]`)) return title;
  return `[${code}] ${title}`;
}

function resolveProductImage(p: MiniAppProductItem): string {
  const candidate = p.hinhAnh || p.dsMau.find((m) => Boolean(m.img))?.img || "";
  if (candidate) return candidate;
  return "https://mimin.vn/icon-512x512.png";
}

function formatVndPlain(amount: number): string {
  return `${Number(amount || 0).toLocaleString("vi-VN")}đ`;
}

export async function buildZauiFashionCatalog(): Promise<{
  categories: ZauiCategoryDTO[];
  products: ZauiProductDTO[];
  banners: string[];
}> {
  const rawProducts = await fetchPublicMiniAppProducts();

  const categoryCoverById = new Map<number, string>();
  const products: ZauiProductDTO[] = rawProducts.map((p, idx) => {
    const catMeta = CATEGORY_MAP[p.loaiSP] ?? CATEGORY_MAP.BoTru;
    const image = resolveProductImage(p);
    if (!categoryCoverById.has(catMeta.id) && image) {
      categoryCoverById.set(catMeta.id, image);
    }

    const wholesalePrice = p.giaBanSi > 0 ? p.giaBanSi : p.giaBanLe;
    const retailPrice = p.giaBanLe > wholesalePrice ? p.giaBanLe : undefined;

    const sizes = p.sizes.length > 0 ? p.sizes : ["M", "L", "XL", "2XL"];
    const colors: ZauiColorDTO[] =
      p.dsMau.length > 0
        ? p.dsMau.map((m) => ({
            name: m.ten || "Tiêu chuẩn",
            hex: resolveColorHex(m.ten || ""),
          }))
        : [{ name: "Tiêu chuẩn", hex: "#1F2937" }];

    const details: ZauiDetailDTO[] = [
      {
        title: "Thông tin sản phẩm",
        content: [
          `• Mã sản phẩm: ${p.maSP}`,
          `• Phân loại: ${p.loaiSPLabel}`,
          `• Thương hiệu: ${p.thuongHieu}`,
          `• Giá sỉ xưởng: ${formatVndPlain(wholesalePrice)}`,
          retailPrice ? `• Giá lẻ tham khảo: ${formatVndPlain(retailPrice)}` : "",
          `• Tồn kho sẵn: ${p.tongTonKho} sản phẩm`,
          p.ghiChu ? `• Ghi chú: ${p.ghiChu}` : "",
        ]
          .filter(Boolean)
          .join("\n"),
      },
      {
        title: "Chất liệu & Tỷ lệ Size",
        content: [
          `• Chất liệu: ${p.chatLieu || "Cotton CVC"}`,
          `• Size hỗ trợ: ${sizes.join(", ")}`,
          p.tiLeSize ? `• Tỷ lệ Ri: ${p.tiLeSize}` : "",
          `• Bảng màu: ${colors.map((c) => c.name).join(", ")}`,
        ]
          .filter(Boolean)
          .join("\n"),
      },
      {
        title: "Chính sách xưởng POLOMIMIN",
        content:
          "• Sản xuất trực tiếp tại xưởng Dệt - Nhuộm - May GIÀU SANG TEXTILE.\n• Hỗ trợ kiểm hàng, đổi lỗi sản xuất nhanh chóng.\n• Tư vấn đơn sỉ / đồng phục qua Zalo OA POLOMIMIN.",
      },
    ];

    return {
      id: idx + 1,
      maSP: p.maSP,
      categoryId: catMeta.id,
      name: formatProductName(p),
      price: wholesalePrice,
      ...(retailPrice ? { originalPrice: retailPrice } : {}),
      image,
      details,
      sizes,
      colors,
    };
  });

  const categories: ZauiCategoryDTO[] = Object.entries(CATEGORY_MAP)
    .map(([key, meta]) => ({
      id: meta.id,
      key,
      name: meta.name,
      image: categoryCoverById.get(meta.id) || "https://mimin.vn/icon-512x512.png",
    }))
    .filter((cat) => categoryCoverById.has(cat.id) || products.length === 0);

  const bannerSet = new Set<string>();
  for (const prod of products) {
    if (prod.image && !prod.image.includes("icon-512x512")) {
      bannerSet.add(prod.image);
    }
    if (bannerSet.size >= 5) break;
  }
  const banners =
    bannerSet.size > 0
      ? Array.from(bannerSet)
      : ["https://mimin.vn/icon-512x512.png"];

  return { categories, products, banners };
}
