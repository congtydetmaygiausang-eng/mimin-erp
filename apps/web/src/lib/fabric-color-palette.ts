// ============================================================
// BẢNG MÃ MÀU HEX CHUẨN HÓA TỪ KHO VẢI MIMIN ERP
// Hiệu chuẩn trực tiếp từ ảnh swatch vải thực tế trong public/swatches/vai/
// Hỗ trợ người dùng tinh chỉnh mã màu Hex riêng từng mã vải (lưu localStorage).
// ============================================================

import { KHO_VAI, type KhoVai } from "./data/real-data";
import { getFabricSwatchImage } from "./fabric-swatches";

export const CUSTOM_FABRIC_HEX_STORAGE_KEY = "mimin_studio_fabric_hex_v1";

export interface StudioFabricSwatch {
  id: string;
  maMoi: string;
  maVT: string;
  tenChuan: string;
  mauSac: string;
  hex: string;
  swatchUrl: string;
  tonKho: number;
  tonCay: number;
  donGia: number;
  isCustomHex?: boolean;
}

/**
 * Mã màu Hex đã hiệu chuẩn theo đúng ảnh mẫu vải thực tế của kho POLOMIMIN.
 */
export const FABRIC_HEX_BY_CODE: Record<string, string> = {
  "VAI-01": "#FFFFFF", // Trắng (MÃ MAU)
  "VAI-02": "#E1E1E1", // Xám trắng (MÃ MAU)
  "VAI-03": "#FBF6DB", // Kem 029 (MÃ MAU)
  "VAI-04": "#F0E3BA", // Gừng 040 (MÃ MAU)
  "VAI-05": "#C9B99B", // Đậu Beige 7036
  "VAI-06": "#515351", // Xám 005
  "VAI-07": "#8B6B43", // Bò 027
  "VAI-08": "#5B6C4E", // Rêu (MÃ MAU)
  "VAI-09": "#596255", // Rêu 036 (MÃ MAU)
  "VAI-10": "#535C60", // Xám chì 035 (MÃ MAU)
  "VAI-11": "#214259", // Cổ vịt 012 (MÃ MAU)
  "VAI-12": "#102234", // Xanh đen CM (MÃ MAU)
  "VAI-13": "#121212", // Đen CM (MÃ MAU)
  "VAI-14": "#121212", // Đen thường (MÃ MAU)
  "VAI-15": "#102234", // Xanh đen thường (MÃ MAU)
  "VAI-16": "#738B96", // Xanh đá 08 (MÃ MAU)
  "VAI-17": "#D3AE6D", // Cà phê 03 (MÃ MAU)
  "VAI-18": "#635832", // Cỏ úa 044 (MÃ MAU)
  "VAI-19": "#959CA2", // Xám lợt 06
  "VAI-20": "#565B58", // Xám chì 066
  "VAI-21": "#7C6644", // Ca cao 063
  "VAI-22": "#4A452E", // Bò 068 (MÃ MAU)
  "VAI-23": "#35523E", // Xanh nhớt 069 (MÃ MAU)
  "VAI-24": "#DFD5B5", // Kem vàng
  "VAI-25": "#B8B8B8", // Xám nhạt 05 (MÃ MAU)
  "VAI-26": "#746C52", // Nâu 11
  "VAI-27": "#F6F7F9", // Trắng bột 100
  "VAI-28": "#F2F4F7", // Trắng in
  "VAI-31": "#4A5859", // Xám xanh 111
  "VAI-32": "#A1A9AC", // Xám môn 109
  "VAI-33": "#C5D0B8", // Đậu xanh 114
  "VAI-34": "#6E0A13", // Đỏ đô BM45
  "VAI-35": "#A8A8A8", // Xám ghi (MÃ MAU)
  "VAI-38": "#18191C", // 2DA Đen
  "VAI-39": "#10417E", // Xanh bích
  "VAI-40": "#1F7A7A", // Xanh ngọc
  "VAI-41": "#384534", // 2DA Rêu
  "VAI-42": "#6E563B", // 2DA Nâu đất
  "VAI-43": "#4E5356", // 2DA Xám chì
};

export function normalizeFabricCode(raw?: string): string {
  const up = (raw || "").trim().toUpperCase();
  if (!up) return "";
  const m = up.match(/^VAI-?0*(\d+)$/);
  if (m) return `VAI-${m[1].padStart(2, "0")}`;
  return up;
}

function matchHexByColorKeyword(text: string): string | null {
  const c = text.toLowerCase().trim();
  if (!c) return null;

  // Ưu tiên cụm màu đặc trưng trước cụm chung để không bị khớp nhầm
  if (c.includes("đỏ đô") || c.includes("do do") || c.includes("bm45")) return "#6E0A13";
  if (c.includes("xanh đá") || c.includes("xanh da") || c.includes("đá 08")) return "#738B96";
  if (c.includes("xanh lá") || c.includes("xanh la")) return "#1D5730";
  if (c.includes("xanh ngọc") || c.includes("xanh ngoc")) return "#1F7A7A";
  if (c.includes("xanh bích") || c.includes("xanh bich")) return "#10417E";
  if (c.includes("xanh nhớt") || c.includes("xanh nhot") || c.includes("069")) return "#35523E";
  if (c.includes("xanh đen thường") || c.includes("xanh den thuong")) return "#102234";
  if (c.includes("xanh đen") || c.includes("xanh den")) return "#102234";
  if (c.includes("cổ vịt") || c.includes("co vit") || c.includes("012")) return "#214259";
  if (c.includes("đậu xanh") || c.includes("dau xanh") || c.includes("114")) return "#C5D0B8";
  if (c.includes("7036") || c.includes("beige") || c.includes("đậu")) return "#C9B99B";
  if (c.includes("begi")) return "#B79F75";
  if (c.includes("rêu 036") || c.includes("reu 036") || (c.includes("036") && !c.includes("7036"))) return "#596255";
  if (c.includes("2da rêu") || c.includes("2 da reu")) return "#384534";
  if (c.includes("rêu") || c.includes("reu")) return "#5B6C4E";
  if (c.includes("cỏ úa") || c.includes("co ua") || c.includes("cổ uả") || c.includes("044")) return "#635832";
  if (c.includes("xám trắng") || c.includes("xam trang")) return "#E1E1E1";
  if (c.includes("xám ghi") || c.includes("xam ghi")) return "#A8A8A8";
  if (c.includes("xám xanh") || c.includes("xam xanh") || c.includes("111")) return "#4A5859";
  if (c.includes("xám môn") || c.includes("xam mon") || c.includes("109")) return "#A1A9AC";
  if (c.includes("xám chì 066") || c.includes("066")) return "#565B58";
  if (c.includes("xám chì 035") || c.includes("035")) return "#535C60";
  if (c.includes("2da xám chì") || c.includes("xám chì")) return "#535C60";
  if (c.includes("xám lợt") || c.includes("xam lot") || c.includes("061")) return "#959CA2";
  if (c.includes("xám nhạt") || c.includes("xam nhat") || c.includes("81")) return "#B8B8B8";
  if (c.includes("xám 005") || c.includes("xám 6") || c.includes("005")) return "#515351";
  if (c.includes("gừng") || c.includes("gung") || c.includes("040")) return "#F0E3BA";
  if (c.includes("kem vàng") || c.includes("kem vang")) return "#DFD5B5";
  if (c.includes("kem") || c.includes("108") || c.includes("cream")) return "#FBF6DB";
  if (c.includes("bò 068") || c.includes("068")) return "#4A452E";
  if (c.includes("bò 027") || c.includes("027") || c.includes("bò")) return "#8B6B43";
  if (c.includes("nâu đất") || c.includes("nau dat")) return "#6E563B";
  if (c.includes("cà phê") || c.includes("ca phe") || c.includes("cafe")) return "#D3AE6D";
  if (c.includes("ca cao") || c.includes("cacao") || c.includes("063")) return "#7C6644";
  if (c.includes("nâu 11") || c.includes("nau 11") || c.includes("màu 11")) return "#746C52";
  if (c.includes("nâu") || c.includes("nau")) return "#6B5434";
  if (c.includes("đen cm") || c.includes("den cm") || c.includes("030")) return "#121212";
  if (c.includes("2da đen") || c.includes("2 da den")) return "#18191C";
  if (c.includes("đen") || c.includes("den") || c.includes("black")) return "#121212";
  if (c.includes("đỏ") || c.includes("do 112") || c.includes("red")) return "#9E1F24";
  if (c.includes("trắng bột") || c.includes("bột 100")) return "#F6F7F9";
  if (c.includes("trắng in")) return "#F2F4F7";
  if (c.includes("trắng") || c.includes("trang") || c.includes("white")) return "#FFFFFF";
  if (c.includes("xám") || c.includes("xam") || c.includes("grey") || c.includes("gray")) return "#7E807B";

  return null;
}

export function resolveKnownKhoVaiColorHex(
  item: Pick<KhoVai, "maVT" | "maMoi" | "tenVT" | "tenChuan" | "mauSac" | "mauChuan">,
  customOverrides?: Record<string, string>
): string | null {
  const code = normalizeFabricCode(item.maMoi || item.maVT);
  const rawMaVT = (item.maVT || "").trim().toUpperCase();

  if (customOverrides) {
    if (code && customOverrides[code]) return customOverrides[code];
    if (rawMaVT && customOverrides[rawMaVT]) return customOverrides[rawMaVT];
  }

  // Kiểm tra tên màu cụ thể trước để tránh trường hợp mã mới thêm trùng số cũ (VD VAI-31 Xanh Lá)
  const combinedText = [item.tenChuan, item.mauChuan, item.tenVT, item.mauSac]
    .filter(Boolean)
    .join(" ");
  const byKeyword = matchHexByColorKeyword(combinedText);

  if (code && FABRIC_HEX_BY_CODE[code]) {
    if (
      byKeyword &&
      (combinedText.toLowerCase().includes("xanh lá") ||
        combinedText.toLowerCase().includes("begi") ||
        combinedText.toLowerCase().includes("đỏ đô"))
    ) {
      return byKeyword;
    }
    return FABRIC_HEX_BY_CODE[code];
  }

  if (byKeyword) return byKeyword;
  return null;
}

export function resolveKhoVaiColorHex(
  item: Pick<KhoVai, "maVT" | "maMoi" | "tenVT" | "tenChuan" | "mauSac" | "mauChuan">,
  customOverrides?: Record<string, string>
): string {
  return resolveKnownKhoVaiColorHex(item, customOverrides) ?? "#9CA3AF";
}

export function buildStudioFabricCatalog(
  inventory: KhoVai[],
  customOverrides?: Record<string, string>
): StudioFabricSwatch[] {
  const source = inventory && inventory.length > 0 ? inventory : KHO_VAI;
  const dedup = new Map<string, StudioFabricSwatch>();

  for (const item of source) {
    const rawCode = normalizeFabricCode(item.maMoi || item.maVT);
    const key = rawCode || (item.maVT || item.tenVT).toUpperCase();
    if (!key) continue;

    const tenChuan = (item.tenChuan || item.tenVT || key).trim();
    const mauSac = (item.mauChuan || item.mauSac || "").trim();
    const colorText = `${tenChuan} ${mauSac}`.trim();
    const hex = resolveKhoVaiColorHex(item, customOverrides);
    const swatchUrl = item.hinhAnh?.trim() || getFabricSwatchImage(colorText, rawCode);
    const isCustomHex = Boolean(
      customOverrides &&
        ((rawCode && customOverrides[rawCode]) ||
          (item.maVT && customOverrides[item.maVT.toUpperCase()]))
    );

    const existing = dedup.get(key);
    if (existing) {
      existing.tonKho = Math.round((existing.tonKho + (Number(item.tonKho) || 0)) * 100) / 100;
      existing.tonCay = Math.round((existing.tonCay + (Number(item.tonCay) || 0)) * 100) / 100;
      if (existing.donGia <= 0 && item.donGia > 0) existing.donGia = item.donGia;
      continue;
    }

    dedup.set(key, {
      id: key,
      maMoi: rawCode || key,
      maVT: item.maVT,
      tenChuan,
      mauSac,
      hex,
      swatchUrl,
      tonKho: Number(item.tonKho) || 0,
      tonCay: Number(item.tonCay) || 0,
      donGia: Number(item.donGia) || 0,
      isCustomHex,
    });
  }

  return Array.from(dedup.values()).sort((a, b) => {
    const aStock = a.tonKho > 0 ? 1 : 0;
    const bStock = b.tonKho > 0 ? 1 : 0;
    if (aStock !== bStock) return bStock - aStock;
    return a.maMoi.localeCompare(b.maMoi, "vi", { numeric: true });
  });
}

export function readCustomFabricHexOverrides(): Record<string, string> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(CUSTOM_FABRIC_HEX_STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v)) {
        out[k.toUpperCase()] = v.toUpperCase();
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function saveCustomFabricHexOverride(
  code: string,
  hex: string | null
): Record<string, string> {
  const key = normalizeFabricCode(code) || code.toUpperCase();
  const current = readCustomFabricHexOverrides();
  const next = { ...current };
  if (hex && /^#[0-9a-fA-F]{6}$/.test(hex)) {
    next[key] = hex.toUpperCase();
  } else {
    delete next[key];
  }
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(CUSTOM_FABRIC_HEX_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore quota errors
    }
  }
  return next;
}
