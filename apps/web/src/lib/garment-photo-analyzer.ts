/**
 * Bộ phân tích ảnh mẫu áo/quần 2 lớp cho MIMIN ERP:
 * - Lớp 1 (Client-Side Canvas): Lọc nền tường / móc treo áo đa vùng, tách vùng cổ/bo khỏi thân,
 *   nhận diện phom phối thật (phối thân ngang, phối tay, phối sườn, bo cổ/tay) & gợi ý bật/tắt mảnh rập.
 * - Lớp 2 (Supabase Edge Function `analyze-garment-photo` -> Gemini Vision): Hiểu ngữ nghĩa trang phục như thợ rập
 *   khi đã cấu hình GEMINI_API_KEY hoặc OPENAI_API_KEY trên Supabase Secrets.
 */

import type { KhoVai } from "@/lib/data/real-data";
import {
  readCustomFabricHexOverrides,
  resolveKnownKhoVaiColorHex,
} from "./fabric-color-palette";
import {
  DEFAULT_SPLICE_SEAM_CM,
  mapGarmentCutToPatternRule,
  type FabricColorGroup,
  type PatternPieceCategory,
  type PatternSpliceRule,
  type PltPatternTemplate,
} from "./plt-pattern-engine";
import {
  recommendMasterPattern,
  type MasterRecommendation,
} from "./plt-master-library";

export type RgbColor = { r: number; g: number; b: number };

export interface DetectedColorCluster {
  rgb: RgbColor;
  hex: string;
  labelVi: string;
  ratioPct: number;
  matchedKhoVai?: { maVT: string; tenVT: string; mauSac: string; tonKho: number };
}

export interface SuggestedPieceAssignment {
  pieceName: string;
  category: PatternPieceCategory;
  group: FabricColorGroup;
  /** true = nên giữ/bật mảnh này trên sơ đồ; false = nên bỏ tick vì ảnh mẫu không có chi tiết phối đó */
  included: boolean;
  /** true = bo cổ / bo tay dệt riêng (không giác cắt chung với thân vải chính) */
  isTrimOnly?: boolean;
  reason: string;
}

export interface GarmentStructuralFeatures {
  garmentType: string;
  collarType: string;
  hasCollarTrim: boolean;
  hasCuffTrim: boolean;
  hasContrastSleeve: boolean;
  hasSidePanelSplice: boolean;
  hasColorBlockTorso: boolean;
  hasPlacketContrast: boolean;
}

export interface GarmentImageLandmarks {
  /** % chiều cao khung ảnh (0..100) của chân cổ, ngang nách, mép lai gấu áo */
  neckY: number;
  armpitY: number;
  hemY: number;
  /** Tọa độ % đường cắt phối đo tại sườn trái, giữa ngực, sườn phải */
  cutLeftY?: number;
  cutMidY?: number;
  cutRightY?: number;
}

export interface GarmentAnatomicalCutHint {
  targetRegion: "torso" | "sleeve" | "pants";
  cutShape: "none" | "horizontal" | "diagonal" | "v_cut" | "vertical_side";
  /** % tính từ Cổ/Vai (0%) xuống Lai/Gấu (100%) trên vùng áo */
  fromTopPct: number;
  /** Độ nghiêng chéo / độ sâu đỉnh V (%) */
  deltaPct?: number;
  upperColorGroup: FabricColorGroup;
  lowerColorGroup: FabricColorGroup;
  imageLandmarks?: GarmentImageLandmarks;
  isGraphicPrintIgnored?: boolean;
  reason: string;
}

export interface DetectedCollarStripeResult {
  coSoc: boolean;
  kieuBo: "Bo cổ sọc" | "Bo cổ + Bo tay sọc" | "Bo trơn";
  mauNen: string;
  mauNenHex: string;
  soSoc: string;
  mauSoc: string;
  mauSocHex?: string;
  confidence?: number;
  method?: "local-vision" | "gemini-vision" | "openai-vision";
}

export interface GarmentPhotoAnalysisResult {
  colors: DetectedColorCluster[];
  assignments: SuggestedPieceAssignment[];
  suggestedSpliceRules: PatternSpliceRule[];
  detectedStyle?: string;
  garmentFeatures?: GarmentStructuralFeatures;
  collarSpec?: DetectedCollarStripeResult;
  anatomicalCut?: GarmentAnatomicalCutHint;
  masterRecommendation?: MasterRecommendation;
  missingAiKey?: boolean;
  summary: string;
  method: "local-vision" | "gemini-vision" | "openai-vision";
}

function rgbToHex({ r, g, b }: RgbColor): string {
  const toHex = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
}

function colorDist(a: RgbColor, b: RgbColor): number {
  const dr = a.r - b.r;
  const dg = a.g - b.g;
  const db = a.b - b.b;
  return Math.sqrt(dr * dr * 0.3 + dg * dg * 0.59 + db * db * 0.11);
}

export function classifyVietnameseColorName(rgb: RgbColor): string {
  const { r, g, b } = rgb;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const lum = (r * 0.299 + g * 0.587 + b * 0.114) / 255;
  const sat = max === 0 ? 0 : (max - min) / max;

  if (lum > 0.88 && sat < 0.14) return "Trắng";
  if (lum < 0.18 && sat < 0.25) return "Đen";
  if (sat < 0.16) {
    if (lum > 0.65) return "Xám nhạt";
    if (lum > 0.4) return "Xám";
    return "Xám chì";
  }

  if (r > g + 35 && r > b + 35) {
    if (lum < 0.35) return "Đỏ đô";
    if (g > 110 && b < 90) return "Cam / Bò";
    return "Đỏ";
  }
  if (r > 180 && g > 155 && b > 115 && sat < 0.38) return "Kem / Beige";
  if (r > 170 && g > 140 && b < 110) return "Vàng / Bò";
  if (r > 90 && g > 55 && b < 80 && lum < 0.45) return "Nâu";
  if (g > r + 10 && g >= b - 6) {
    if (lum < 0.35) return "Xanh rêu";
    return "Xanh lá";
  }
  if (b > r + 15 && b >= g) {
    if (lum < 0.3) return "Xanh đen / Navy";
    if (g > r + 20) return "Xanh cổ vịt / Nhớt";
    return "Xanh dương";
  }
  return "Màu phối";
}

const FABRIC_COLOR_HINTS: { keywords: string[]; rgb: RgbColor }[] = [
  { keywords: ["trang", "white"], rgb: { r: 245, g: 245, b: 245 } },
  { keywords: ["den cm", "den thuong", "den", "black"], rgb: { r: 28, g: 30, b: 34 } },
  { keywords: ["xam chi", "chi 035", "chi 066"], rgb: { r: 78, g: 82, b: 88 } },
  { keywords: ["xam trang", "xam ghi", "xam nhat"], rgb: { r: 195, g: 198, b: 202 } },
  { keywords: ["kem", "beige", "begi", "be"], rgb: { r: 222, g: 208, b: 184 } },
  { keywords: ["co ua", "bo 068", "bo ", "vang"], rgb: { r: 184, g: 148, b: 92 } },
  { keywords: ["nau", "ca phe"], rgb: { r: 105, g: 76, b: 56 } },
  { keywords: ["do do", "bm45", "do"], rgb: { r: 128, g: 28, b: 38 } },
  { keywords: ["reu", "xanh la"], rgb: { r: 46, g: 84, b: 58 } },
  { keywords: ["xanh den", "navy"], rgb: { r: 24, g: 36, b: 64 } },
  { keywords: ["xanh nhot", "co vit"], rgb: { r: 28, g: 92, b: 108 } },
];

function parseHexToRgb(hex?: string | null): RgbColor | null {
  if (!hex || !/^#?[0-9a-fA-F]{6}$/.test(hex)) return null;
  const clean = hex.startsWith("#") ? hex.slice(1) : hex;
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

function resolveCandidateKhoVaiRgb(
  item: KhoVai,
  customHexOverrides?: Record<string, string>
): RgbColor | null {
  const calibratedHex = resolveKnownKhoVaiColorHex(item, customHexOverrides);
  const calibratedRgb = parseHexToRgb(calibratedHex);
  if (calibratedRgb) return calibratedRgb;

  const label = `${item.mauChuan || ""} ${item.mauSac || ""} ${item.tenChuan || ""} ${item.tenVT || ""}`
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase();
  const hint = FABRIC_COLOR_HINTS.find((h) => h.keywords.some((kw) => label.includes(kw)));
  return hint ? hint.rgb : null;
}

function perceptualFabricDist(a: RgbColor, b: RgbColor): number {
  const baseDist = colorDist(a, b);
  const lumA = a.r * 0.299 + a.g * 0.587 + a.b * 0.114;
  const lumB = b.r * 0.299 + b.g * 0.587 + b.b * 0.114;
  const maxA = Math.max(a.r, a.g, a.b);
  const maxB = Math.max(b.r, b.g, b.b);
  const satA = maxA === 0 ? 0 : (maxA - Math.min(a.r, a.g, a.b)) / maxA;
  const satB = maxB === 0 ? 0 : (maxB - Math.min(b.r, b.g, b.b)) / maxB;

  let chromaPenalty = 0;
  if (satA >= 0.14 && satB >= 0.14) {
    const scaleA = Math.max(24, lumA);
    const scaleB = Math.max(24, lumB);
    const rgA = (a.r - a.g) / scaleA;
    const rgB = (b.r - b.g) / scaleB;
    const byA = ((a.r + a.g) * 0.5 - a.b) / scaleA;
    const byB = ((b.r + b.g) * 0.5 - b.b) / scaleB;
    const hueDiff = Math.hypot(rgA - rgB, byA - byB);
    chromaPenalty = hueDiff * 34;
  } else if (Math.abs(satA - satB) > 0.18) {
    // Tách màu trung tính (trắng/xám/đen) khỏi màu có sắc độ cao
    chromaPenalty = Math.abs(satA - satB) * 55;
  }

  return baseDist * 0.85 + Math.abs(lumA - lumB) * 0.1 + chromaPenalty;
}

export function matchClusterToKhoVai(
  rgb: RgbColor,
  khoVai: KhoVai[],
  customHexOverrides?: Record<string, string>
): DetectedColorCluster["matchedKhoVai"] | undefined {
  if (!khoVai || khoVai.length === 0) return undefined;
  const overrides = customHexOverrides ?? readCustomFabricHexOverrides();
  let best: { item: KhoVai; dist: number; inStock: boolean } | null = null;
  for (const v of khoVai) {
    const targetRgb = resolveCandidateKhoVaiRgb(v, overrides);
    if (!targetRgb) continue;
    const d = perceptualFabricDist(rgb, targetRgb);
    const inStock = (Number(v.tonKho) || 0) > 0;
    // Khi 2 mã vải gần như đồng màu (chênh <= 5), ưu tiên mã đang còn tồn kho
    const betterOnStockTie =
      best !== null &&
      Math.abs(d - best.dist) <= 5 &&
      inStock &&
      !best.inStock;
    const worseOnStockTie =
      best !== null &&
      Math.abs(d - best.dist) <= 5 &&
      !inStock &&
      best.inStock;
    if (!best || betterOnStockTie || (!worseOnStockTie && d < best.dist)) {
      best = { item: v, dist: d, inStock };
    }
  }
  if (!best) return undefined;
  return {
    maVT: best.item.maVT,
    tenVT: best.item.tenVT,
    mauSac: best.item.mauSac || best.item.tenVT,
    tonKho: Number(best.item.tonKho) || 0,
  };
}

export function matchLabelToKhoVai(
  colorLabel: string,
  hex: string | undefined,
  khoVai: KhoVai[],
  customHexOverrides?: Record<string, string>
): DetectedColorCluster["matchedKhoVai"] | undefined {
  if (!khoVai || khoVai.length === 0) return undefined;
  const norm = (s: string) =>
    s
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/gi, "d")
      .toLowerCase()
      .trim();
  const target = norm(colorLabel);
  const rgbFromHex = parseHexToRgb(hex);

  if (target) {
    const tokens = target.split(/[\s/]+/).filter((tok) => tok.length >= 2);
    const phraseMatches = khoVai.filter((v) => {
      const n = norm(`${v.mauChuan || ""} ${v.mauSac || ""} ${v.tenChuan || ""} ${v.tenVT || ""}`);
      return (
        n.includes(target) ||
        (tokens.length > 0 && tokens.every((tok) => n.includes(tok)))
      );
    });
    if (phraseMatches.length === 1) {
      const exact = phraseMatches[0];
      return {
        maVT: exact.maVT,
        tenVT: exact.tenVT,
        mauSac: exact.mauSac || exact.tenVT,
        tonKho: Number(exact.tonKho) || 0,
      };
    }
    if (phraseMatches.length > 1) {
      if (rgbFromHex) {
        const refined = matchClusterToKhoVai(rgbFromHex, phraseMatches, customHexOverrides);
        if (refined) return refined;
      }
      const inStock = phraseMatches.find((v) => (Number(v.tonKho) || 0) > 0) || phraseMatches[0];
      return {
        maVT: inStock.maVT,
        tenVT: inStock.tenVT,
        mauSac: inStock.mauSac || inStock.tenVT,
        tonKho: Number(inStock.tonKho) || 0,
      };
    }
  }
  if (rgbFromHex) {
    return matchClusterToKhoVai(rgbFromHex, khoVai, customHexOverrides);
  }
  return undefined;
}

function quantizeBuckets(pixels: RgbColor[], threshold = 30, maxBuckets = 8): { center: RgbColor; count: number }[] {
  const buckets: { sum: RgbColor; count: number; center: RgbColor }[] = [];
  const step = Math.max(1, Math.floor(pixels.length / 2800));
  for (let i = 0; i < pixels.length; i += step) {
    const px = pixels[i];
    const hit = buckets.find((b) => colorDist(b.center, px) < threshold);
    if (hit) {
      hit.sum.r += px.r;
      hit.sum.g += px.g;
      hit.sum.b += px.b;
      hit.count++;
      hit.center = {
        r: hit.sum.r / hit.count,
        g: hit.sum.g / hit.count,
        b: hit.sum.b / hit.count,
      };
    } else if (buckets.length < maxBuckets) {
      buckets.push({ sum: { ...px }, count: 1, center: { ...px } });
    }
  }
  buckets.sort((a, b) => b.count - a.count);
  return buckets.map((b) => ({ center: b.center, count: b.count }));
}

function dominantColorOf(pixels: RgbColor[]): RgbColor | null {
  if (pixels.length === 0) return null;
  const buckets = quantizeBuckets(pixels, 24, 8);
  return buckets[0]?.center || null;
}

function lumOfRgb(c: RgbColor): number {
  return c.r * 0.299 + c.g * 0.587 + c.b * 0.114;
}

function resolveStandardMiminColorName(
  rgb: RgbColor,
  khoVai: KhoVai[],
  labelHint?: string,
  customHexOverrides?: Record<string, string>
): string {
  const { r, g, b } = rgb;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const lum = lumOfRgb(rgb) / 255;
  const sat = max === 0 ? 0 : (max - min) / max;

  // Chuẩn hóa trắng/đen/xám trung tính trước khi fallback sang Kho Vải để sọc trắng trên áo tối không bị đoán lệch
  if (lum > 0.87 && sat < 0.14) return "TRẮNG";
  if (lum < 0.15 && sat < 0.24) return "ĐEN THƯỜNG";

  const matched =
    (labelHint
      ? matchLabelToKhoVai(labelHint, rgbToHex(rgb), khoVai, customHexOverrides)
      : undefined) || matchClusterToKhoVai(rgb, khoVai, customHexOverrides);

  if (matched?.mauSac) {
    return matched.mauSac.trim().toUpperCase();
  }
  return (labelHint || classifyVietnameseColorName(rgb)).trim().toUpperCase();
}

function stripeContrastScore(px: RgbColor, base: RgbColor): number {
  const d = colorDist(px, base);
  const lumDiff = Math.abs(lumOfRgb(px) - lumOfRgb(base));
  return Math.max(d, lumDiff * 1.18);
}

function isWarmSkinPixel(px: RgbColor, referenceBody: RgbColor): boolean {
  // Nếu chính thân áo là màu kem/bò/nâu nhạt thì không loại nhầm vùng trùng màu thân
  if (colorDist(px, referenceBody) <= 34) return false;
  const max = Math.max(px.r, px.g, px.b);
  const min = Math.min(px.r, px.g, px.b);
  const sat = max === 0 ? 0 : (max - min) / max;
  return (
    px.r >= 135 &&
    px.r > px.g + 12 &&
    px.g > px.b + 8 &&
    sat >= 0.14 &&
    sat <= 0.52
  );
}

function isTonalCollarMatchBody(collarRgb: RgbColor, bodyRgb: RgbColor): boolean {
  const lumCollar = lumOfRgb(collarRgb);
  const lumBody = lumOfRgb(bodyRgb);
  if (Math.abs(lumCollar - lumBody) > 45) return false;
  if (colorDist(collarRgb, bodyRgb) <= 28) return true;

  const maxC = Math.max(collarRgb.r, collarRgb.g, collarRgb.b);
  const maxB = Math.max(bodyRgb.r, bodyRgb.g, bodyRgb.b);
  const satC = maxC === 0 ? 0 : (maxC - Math.min(collarRgb.r, collarRgb.g, collarRgb.b)) / maxC;
  const satB = maxB === 0 ? 0 : (maxB - Math.min(bodyRgb.r, bodyRgb.g, bodyRgb.b)) / maxB;
  if (satC < 0.14 || satB < 0.14) return false;

  const scaleC = Math.max(24, lumCollar);
  const scaleB = Math.max(24, lumBody);
  const hueDiff = Math.hypot(
    (collarRgb.r - collarRgb.g) / scaleC - (bodyRgb.r - bodyRgb.g) / scaleB,
    ((collarRgb.r + collarRgb.g) * 0.5 - collarRgb.b) / scaleC -
      ((bodyRgb.r + bodyRgb.g) * 0.5 - bodyRgb.b) / scaleB
  );
  return hueDiff <= 0.18 && colorDist(collarRgb, bodyRgb) <= 40;
}

/**
 * Quét chi tiết 2 cánh bo cổ áo polo (trái & phải, né nhãn mác giữa cổ & da mặt/tóc/chữ tiêu đề trên ảnh)
 * kết hợp viền bo tay theo quy tắc chuẩn:
 * - Màu chiếm diện tích nhiều nhất trên bo cổ = Màu nền bo (`mauNen`), KHÔNG tính là sọc.
 * - Màu sọc còn lại tương phản rõ rệt = Màu sọc (`mauSoc`).
 * - Đếm đúng số đường sọc liên tiếp của `mauSoc` trên bo cổ (1 sọc / 2 sọc / 3 sọc).
 */
export function detectCollarStripeFromRegions(params: {
  pixels: Uint8ClampedArray;
  width: number;
  height: number;
  fgMask: Uint8Array;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  primaryBodyRgb: RgbColor;
  primaryBodyColorName?: string;
  khoVai: KhoVai[];
  customHexOverrides?: Record<string, string>;
  /** Optional % chiều cao ảnh (0..100) do AI Vision định vị chân cổ / nách / gấu */
  collarYStartImgPct?: number;
  collarYEndImgPct?: number;
  cuffYStartImgPct?: number;
  cuffYEndImgPct?: number;
}): DetectedCollarStripeResult | undefined {
  const {
    pixels,
    width,
    height,
    fgMask,
    minX,
    maxX,
    minY,
    maxY,
    primaryBodyRgb,
    primaryBodyColorName,
    khoVai,
    customHexOverrides,
    collarYStartImgPct,
    collarYEndImgPct,
    cuffYStartImgPct,
    cuffYEndImgPct,
  } = params;

  const fgW = Math.max(1, maxX - minX);
  const fgH = Math.max(1, maxY - minY);
  const getPx = (x: number, y: number): RgbColor => {
    const idx = (y * width + x) * 4;
    return { r: pixels[idx], g: pixels[idx + 1], b: pixels[idx + 2] };
  };

  // Cho phép giữ lại các vạch sọc sáng màu (trắng/kem) nằm xen KẸP CHẶT giữa 2 mép vải cùng màu trên cổ
  const isClothPixel = (x: number, y: number): boolean => {
    if (fgMask[y * width + x]) return true;
    if (pixels[(y * width + x) * 4 + 3] < 120) return false;
    let abovePx: RgbColor | null = null;
    for (let dy = 1; dy <= 4 && y - dy >= minY; dy++) {
      if (fgMask[(y - dy) * width + x]) {
        abovePx = getPx(x, y - dy);
        break;
      }
    }
    if (!abovePx) return false;
    for (let dy = 1; dy <= 4 && y + dy <= maxY; dy++) {
      if (fgMask[(y + dy) * width + x]) {
        const belowPx = getPx(x, y + dy);
        if (colorDist(abovePx, belowPx) <= 45) return true;
      }
    }
    return false;
  };

  // Tự định vị mép trên thật của thân áo:
  // Nếu có vùng da mặt/cổ người mẫu ở nửa trên (ảnh người mặc), tìm đáy cuối của vùng da (`lastSkinY`)
  // để tránh nhầm tóc đen hoặc chữ tiêu đề top banner thành cổ áo; sau đó tìm mép trên thân áo thật từ đáy cổ xuống.
  let detectedShirtTopY = minY;
  let foundModelSkinBlock = false;
  if (typeof collarYStartImgPct !== "number") {
    const chestX1 = Math.max(0, Math.floor(minX + fgW * 0.36));
    const chestX2 = Math.min(width - 1, Math.floor(minX + fgW * 0.64));
    const shoulderX1 = Math.max(0, Math.floor(minX + fgW * 0.28));
    const shoulderX2 = Math.min(width - 1, Math.floor(minX + fgW * 0.72));
    const skinScanEnd = Math.min(maxY, Math.floor(minY + fgH * 0.45));
    let lastSkinY = -1;
    let skinRowCount = 0;

    for (let y = minY; y <= skinScanEnd; y++) {
      let skinHits = 0;
      let total = 0;
      for (let x = chestX1; x <= chestX2; x += 2) {
        total += 1;
        if (fgMask[y * width + x] && isWarmSkinPixel(getPx(x, y), primaryBodyRgb)) {
          skinHits += 1;
        }
      }
      if (total > 0 && skinHits / total >= 0.25) {
        skinRowCount += 1;
        lastSkinY = y;
      }
    }

    foundModelSkinBlock = skinRowCount >= 3 && lastSkinY > minY;
    const searchYStart = foundModelSkinBlock
      ? Math.min(maxY, lastSkinY + 1)
      : Math.max(minY, Math.floor(height * 0.04));
    const searchYEnd = Math.min(maxY, Math.floor(minY + fgH * 0.60));

    for (let y = searchYStart; y <= searchYEnd; y++) {
      let bodyHits = 0;
      let totalSample = 0;
      for (let x = shoulderX1; x <= shoulderX2; x += 2) {
        totalSample += 1;
        if (fgMask[y * width + x] && colorDist(getPx(x, y), primaryBodyRgb) <= 44) {
          bodyHits += 1;
        }
      }
      if (totalSample > 0 && bodyHits / totalSample >= 0.45) {
        detectedShirtTopY = y;
        break;
      }
    }
  }

  const useExplicitLandmark =
    typeof collarYStartImgPct === "number" && typeof collarYEndImgPct === "number";
  const hasModelHeadAboveShirt =
    !useExplicitLandmark &&
    (foundModelSkinBlock || detectedShirtTopY > minY + Math.floor(fgH * 0.14));

  const collarY1 = useExplicitLandmark
    ? Math.max(0, Math.floor((height * collarYStartImgPct!) / 100))
    : hasModelHeadAboveShirt
      ? Math.max(minY, detectedShirtTopY - 1)
      : Math.max(minY, minY + Math.floor(fgH * 0.03));
  const collarY2 = useExplicitLandmark
    ? Math.min(height - 1, Math.floor((height * collarYEndImgPct!) / 100))
    : hasModelHeadAboveShirt
      ? Math.min(maxY, detectedShirtTopY + Math.floor(fgH * 0.14))
      : Math.min(maxY, minY + Math.floor(fgH * 0.21));

  const cuffY1 =
    typeof cuffYStartImgPct === "number"
      ? Math.max(0, Math.floor((height * cuffYStartImgPct) / 100))
      : hasModelHeadAboveShirt
        ? Math.max(minY, collarY2 + Math.floor(fgH * 0.04))
        : Math.max(minY, minY + Math.floor(fgH * 0.36));
  const cuffY2 =
    typeof cuffYEndImgPct === "number"
      ? Math.min(height - 1, Math.floor((height * cuffYEndImgPct) / 100))
      : hasModelHeadAboveShirt
        ? Math.min(maxY, cuffY1 + Math.floor(fgH * 0.24))
        : Math.min(maxY, minY + Math.floor(fgH * 0.57));

  const sampleAbsoluteBox = (x1Pct: number, x2Pct: number, absY1: number, absY2: number) => {
    const x1 = Math.max(0, Math.floor(minX + fgW * x1Pct));
    const x2 = Math.min(width - 1, Math.floor(minX + fgW * x2Pct));
    const y1 = Math.max(0, Math.min(height - 1, absY1));
    const y2 = Math.max(y1, Math.min(height - 1, absY2));
    const pts: RgbColor[] = [];
    for (let y = y1; y <= y2; y++) {
      for (let x = x1; x <= x2; x++) {
        if (!isClothPixel(x, y)) continue;
        const px = getPx(x, y);
        if (isWarmSkinPixel(px, primaryBodyRgb)) continue;
        pts.push(px);
      }
    }
    return { pts, x1, x2, y1, y2 };
  };

  // Tách 2 cánh cổ trái/phải (né khe nhãn/da cổ ở giữa x=0.47..0.53)
  const leftWing = sampleAbsoluteBox(0.35, 0.46, collarY1, collarY2);
  const rightWing = sampleAbsoluteBox(0.54, 0.65, collarY1, collarY2);
  const collarAllPts = [...leftWing.pts, ...rightWing.pts];
  if (collarAllPts.length < 18) return undefined;

  // Quy tắc 1: Màu nhiều nhất trên bo cổ là Màu nền (`mauNen`), KHÔNG tính là sọc
  // Nếu cổ áo là dạng đồng màu thân bị tối bóng (tonal shade), giữ đúng màu vải thân áo để tránh trôi sang mã khác
  const collarBuckets = quantizeBuckets(collarAllPts, 26, 6);
  const collarBaseRgb = collarBuckets[0]?.center || primaryBodyRgb;
  const resolvedBaseName = resolveStandardMiminColorName(
    collarBaseRgb,
    khoVai,
    undefined,
    customHexOverrides
  );
  const useBodyTonalColor =
    Boolean(primaryBodyColorName?.trim()) && isTonalCollarMatchBody(collarBaseRgb, primaryBodyRgb);
  const mauNen = useBodyTonalColor
    ? primaryBodyColorName!.trim().toUpperCase()
    : resolvedBaseName;
  const mauNenHex = rgbToHex(collarBaseRgb);

  // Quy tắc 2: Loại bỏ màu nền bo -> màu tương phản chiếm ưu thế còn lại trên bo cổ là Màu sọc (`mauSoc`)
  const isStripeCandidate = (px: RgbColor): boolean =>
    stripeContrastScore(px, collarBaseRgb) >= 40;

  const leftContrast = leftWing.pts.filter(isStripeCandidate);
  const rightContrast = rightWing.pts.filter(isStripeCandidate);
  const allContrast = [...leftContrast, ...rightContrast];

  const minContrastCount = Math.max(3, Math.floor(collarAllPts.length * 0.012));
  if (allContrast.length < minContrastCount) {
    return {
      coSoc: false,
      kieuBo: "Bo trơn",
      mauNen,
      mauNenHex,
      soSoc: "",
      mauSoc: "",
      method: "local-vision",
    };
  }

  // Lọc bỏ viền nhòa biên & kẻ ô mảnh độ tương phản thấp khi đã có sọc bo nổi bật rõ rệt (p92 >= 95)
  const contrastScoresSorted = allContrast
    .map((px) => stripeContrastScore(px, collarBaseRgb))
    .sort((a, b) => a - b);
  const p92Contrast =
    contrastScoresSorted[Math.min(contrastScoresSorted.length - 1, Math.floor(contrastScoresSorted.length * 0.92))] || 0;
  const effectiveContrastFloor = p92Contrast >= 95 ? Math.max(40, p92Contrast * 0.62) : 40;
  const strongAllContrast = allContrast.filter(
    (px) => stripeContrastScore(px, collarBaseRgb) >= effectiveContrastFloor
  );
  const activeContrastPool = strongAllContrast.length >= 3 ? strongAllContrast : allContrast;
  const activeLeftContrast = leftContrast.filter(
    (px) => stripeContrastScore(px, collarBaseRgb) >= effectiveContrastFloor
  );
  const activeRightContrast = rightContrast.filter(
    (px) => stripeContrastScore(px, collarBaseRgb) >= effectiveContrastFloor
  );

  const stripeBuckets = quantizeBuckets(activeContrastPool, 26, 6);
  const minBucketSupport = Math.max(2, Math.floor(activeContrastPool.length * 0.08));
  const supportedBuckets = stripeBuckets.filter((b) => b.count >= minBucketSupport);
  const candidateBuckets = supportedBuckets.length > 0 ? supportedBuckets : stripeBuckets;
  // Ưu tiên cụm sọc thuần khiết tương phản rõ rệt với nền cổ
  const topStripe = [...candidateBuckets].sort((a, b) => {
    const scoreA = a.count * Math.pow(stripeContrastScore(a.center, collarBaseRgb), 1.35);
    const scoreB = b.count * Math.pow(stripeContrastScore(b.center, collarBaseRgb), 1.35);
    return scoreB - scoreA;
  })[0];
  if (!topStripe) {
    return {
      coSoc: false,
      kieuBo: "Bo trơn",
      mauNen,
      mauNenHex,
      soSoc: "",
      mauSoc: "",
      method: "local-vision",
    };
  }

  // Lọc 50% pixel lõi thuần khiết nhất trong cụm sọc ưu thế
  const topStripeNear = activeContrastPool.filter((px) => colorDist(px, topStripe.center) <= 44);
  const sortedPureStripe = [...topStripeNear].sort(
    (a, b) => stripeContrastScore(b, collarBaseRgb) - stripeContrastScore(a, collarBaseRgb)
  );
  const coreTakeCount = Math.max(2, Math.ceil(sortedPureStripe.length * 0.5));
  const pureStripeCore = sortedPureStripe.slice(0, coreTakeCount);
  const stripeRgb: RgbColor =
    pureStripeCore.length > 0
      ? {
          r: pureStripeCore.reduce((s, p) => s + p.r, 0) / pureStripeCore.length,
          g: pureStripeCore.reduce((s, p) => s + p.g, 0) / pureStripeCore.length,
          b: pureStripeCore.reduce((s, p) => s + p.b, 0) / pureStripeCore.length,
        }
      : topStripe.center;
  const mauSoc = resolveStandardMiminColorName(
    stripeRgb,
    khoVai,
    undefined,
    customHexOverrides
  );

  // Nếu màu nền sau chuẩn hóa trùng khít với màu sọc -> không coi là sọc
  if (!mauSoc || mauSoc.toLowerCase() === mauNen.toLowerCase()) {
    return {
      coSoc: false,
      kieuBo: "Bo trơn",
      mauNen,
      mauNenHex,
      soSoc: "",
      mauSoc: "",
      method: "local-vision",
    };
  }

  const nearStripe = (px: RgbColor) =>
    stripeContrastScore(px, collarBaseRgb) >= effectiveContrastFloor &&
    colorDist(px, stripeRgb) <= 44;
  const leftNearCount = activeLeftContrast.filter(nearStripe).length;
  const rightNearCount = activeRightContrast.filter(nearStripe).length;

  const leftCuff = sampleAbsoluteBox(0.06, 0.26, cuffY1, cuffY2);
  const rightCuff = sampleAbsoluteBox(0.74, 0.94, cuffY1, cuffY2);
  const cuffNearCount = [...leftCuff.pts, ...rightCuff.pts].filter(nearStripe).length;
  const hasCuffStripe = cuffNearCount >= 3;

  if ((leftNearCount === 0 || rightNearCount === 0) && !hasCuffStripe) {
    return {
      coSoc: false,
      kieuBo: "Bo trơn",
      mauNen,
      mauNenHex,
      soSoc: "",
      mauSoc: "",
      method: "local-vision",
    };
  }

  // Quy tắc 3: Chỉ đếm số vạch sọc (`mauSoc`) tách rời nhau bởi màu nền (`mauNen`), lấy MODE qua các cột quét
  const histogram: Record<1 | 2 | 3, number> = { 1: 0, 2: 0, 3: 0 };
  for (const wing of [leftWing, rightWing]) {
    for (let x = wing.x1; x <= wing.x2; x++) {
      let inRun = false;
      let runs = 0;
      for (let y = wing.y1; y <= wing.y2; y++) {
        if (!isClothPixel(x, y)) {
          inRun = false;
          continue;
        }
        const px = getPx(x, y);
        if (isWarmSkinPixel(px, primaryBodyRgb)) {
          inRun = false;
          continue;
        }
        const hit = nearStripe(px);
        if (hit && !inRun) {
          runs += 1;
          inRun = true;
        } else if (!hit) {
          inRun = false;
        }
      }
      if (runs === 1 || runs === 2 || runs === 3) {
        histogram[runs] += 1;
      }
    }
  }

  let bestStripeCount: 1 | 2 | 3 = 1;
  let bestFreq = histogram[1];
  if (histogram[2] > bestFreq || (histogram[2] === bestFreq && histogram[2] > 0)) {
    bestStripeCount = 2;
    bestFreq = histogram[2];
  }
  if (histogram[3] > bestFreq && histogram[3] >= 3) {
    bestStripeCount = 3;
  }
  const soSoc = bestStripeCount === 3 ? "3 sọc" : bestStripeCount === 2 ? "2 sọc" : "1 sọc";

  return {
    coSoc: true,
    kieuBo: hasCuffStripe ? "Bo cổ + Bo tay sọc" : "Bo cổ sọc",
    mauNen,
    mauNenHex,
    soSoc,
    mauSoc,
    mauSocHex: rgbToHex(stripeRgb),
    confidence: hasCuffStripe && leftNearCount > 0 && rightNearCount > 0 ? 0.92 : 0.8,
    method: "local-vision",
  };
}

/**
 * Phân tích pixel trên Canvas để lọc nền/móc treo, tách vùng cổ & bo khỏi thân,
 * phát hiện phối màu thực tế và tự đề xuất mảnh rập cần giữ/bỏ trên `.PLT`.
 */
export function analyzeGarmentPixelGrid(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  templates: PltPatternTemplate[],
  khoVai: KhoVai[],
  fileNameHint?: string
): GarmentPhotoAnalysisResult {
  const getPx = (x: number, y: number): RgbColor => {
    const idx = (y * width + x) * 4;
    return { r: pixels[idx], g: pixels[idx + 1], b: pixels[idx + 2] };
  };

  // Lấy nhiều cụm màu nền quanh 4 viền (trái, phải, trên) để lọc cả nền tường xám lẫn khung cửa sáng
  const bgSamples: RgbColor[] = [];
  const edgeX = Math.max(4, Math.floor(width * 0.06));
  const edgeY = Math.max(4, Math.floor(height * 0.06));
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < edgeX; x++) {
      bgSamples.push(getPx(x, y));
      bgSamples.push(getPx(width - 1 - x, y));
    }
  }
  for (let y = 0; y < edgeY; y++) {
    for (let x = edgeX; x < width - edgeX; x += 2) {
      bgSamples.push(getPx(x, y));
    }
  }
  const bgClusters = quantizeBuckets(bgSamples, 24, 5).slice(0, 4).map((b) => b.center);
  if (bgClusters.length === 0) bgClusters.push({ r: 255, g: 255, b: 255 });

  const minBgDist = (px: RgbColor): number => {
    let best = Infinity;
    for (const bg of bgClusters) {
      const d = colorDist(px, bg);
      if (d < best) best = d;
    }
    return best;
  };

  // Tách tiền cảnh áo và tìm khung bao thực chất ở giữa khung hình
  const fgMask = new Uint8Array(width * height);
  const fgPixels: RgbColor[] = [];
  let minX = width, maxX = 0, minY = height, maxY = 0;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      if (pixels[idx + 3] < 120) continue;
      const px = getPx(x, y);
      if (minBgDist(px) > 26) {
        fgMask[y * width + x] = 1;
        fgPixels.push(px);
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  // Phục hồi các dải sọc/bo sáng màu (trắng, kem) nằm BÊN TRONG biên hai vai/thân áo (tránh bị bộ lọc nền loại nhầm)
  for (let y = minY; y <= maxY; y++) {
    let rowL = width;
    let rowR = -1;
    for (let x = minX; x <= maxX; x++) {
      if (fgMask[y * width + x]) {
        if (x < rowL) rowL = x;
        if (x > rowR) rowR = x;
      }
    }
    if (rowR - rowL >= width * 0.2) {
      for (let x = rowL + 1; x < rowR; x++) {
        if (!fgMask[y * width + x]) {
          const idx = (y * width + x) * 4;
          if (pixels[idx + 3] >= 120) {
            const px = getPx(x, y);
            if (minBgDist(px) > 10) {
              fgMask[y * width + x] = 1;
              fgPixels.push(px);
            }
          }
        }
      }
    }
  }

  // Fallback an toàn nếu áo trùng sát màu nền ở 1 vùng nào đó
  if (fgPixels.length < width * height * 0.08) {
    minX = Math.floor(width * 0.16);
    maxX = Math.floor(width * 0.84);
    minY = Math.floor(height * 0.10);
    maxY = Math.floor(height * 0.90);
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        fgMask[y * width + x] = 1;
        fgPixels.push(getPx(x, y));
      }
    }
  }

  const fgW = Math.max(1, maxX - minX);
  const fgH = Math.max(1, maxY - minY);

  const sampleRegionPixels = (x1Pct: number, x2Pct: number, y1Pct: number, y2Pct: number): RgbColor[] => {
    const x1 = Math.max(0, Math.floor(minX + fgW * x1Pct));
    const x2 = Math.min(width - 1, Math.floor(minX + fgW * x2Pct));
    const y1 = Math.max(0, Math.floor(minY + fgH * y1Pct));
    const y2 = Math.min(height - 1, Math.floor(minY + fgH * y2Pct));
    const pts: RgbColor[] = [];
    for (let y = y1; y <= y2; y++) {
      for (let x = x1; x <= x2; x++) {
        if (fgMask[y * width + x]) pts.push(getPx(x, y));
      }
    }
    return pts;
  };

  // Lấy màu chủ đạo thân dưới & ngực tránh móc áo (y < 0.18) và tránh trụ giữa (x = 0.46..0.54)
  const lowerBodyPts = sampleRegionPixels(0.32, 0.68, 0.50, 0.84);
  const upperChestLeftPts = sampleRegionPixels(0.34, 0.46, 0.24, 0.40);
  const upperChestRightPts = sampleRegionPixels(0.54, 0.66, 0.24, 0.40);
  const upperChestPts = [...upperChestLeftPts, ...upperChestRightPts];
  const lowerBody = dominantColorOf(lowerBodyPts);
  const upperChest = dominantColorOf(upperChestPts);

  const leftSleevePts = sampleRegionPixels(0.10, 0.25, 0.22, 0.42);
  const rightSleevePts = sampleRegionPixels(0.75, 0.90, 0.22, 0.42);
  const leftSleeve = dominantColorOf(leftSleevePts);
  const rightSleeve = dominantColorOf(rightSleevePts);

  const leftCuff = dominantColorOf(sampleRegionPixels(0.08, 0.22, 0.44, 0.54));
  const rightCuff = dominantColorOf(sampleRegionPixels(0.78, 0.92, 0.44, 0.54));
  const collarPts = sampleRegionPixels(0.42, 0.58, 0.01, 0.11);
  const collarArea = dominantColorOf(collarPts);

  const leftFlank = dominantColorOf(sampleRegionPixels(0.28, 0.35, 0.44, 0.76));
  const rightFlank = dominantColorOf(sampleRegionPixels(0.65, 0.72, 0.44, 0.76));

  // Thống kê cụm màu CHỈ từ vùng tiền cảnh thực (tránh bóng/nền sát mép)
  const bodyCorePts = [
    ...sampleRegionPixels(0.26, 0.74, 0.12, 0.86),
    ...leftSleevePts,
    ...rightSleevePts,
  ];
  const rawBuckets = quantizeBuckets(bodyCorePts.length > 50 ? bodyCorePts : fgPixels, 26, 8);
  const totalSampled = Math.max(1, rawBuckets.reduce((s, b) => s + b.count, 0));
  const significantBuckets = rawBuckets.filter((b) => b.count / totalSampled >= 0.04).slice(0, 3);
  const hexOverrides = readCustomFabricHexOverrides();

  const colors: DetectedColorCluster[] = significantBuckets.map((b) => ({
    rgb: b.center,
    hex: rgbToHex(b.center),
    labelVi: classifyVietnameseColorName(b.center),
    ratioPct: Math.round((b.count / totalSampled) * 100),
    matchedKhoVai: matchClusterToKhoVai(b.center, khoVai, hexOverrides),
  }));

  const primaryColor = lowerBody || colors[0]?.rgb || { r: 40, g: 40, b: 40 };
  const bodyToneRgb = upperChest || primaryColor;
  const bodyToneMatch = matchClusterToKhoVai(bodyToneRgb, khoVai, hexOverrides) || colors[0]?.matchedKhoVai;
  const collarSpec = detectCollarStripeFromRegions({
    pixels,
    width,
    height,
    fgMask,
    minX,
    maxX,
    minY,
    maxY,
    primaryBodyRgb: bodyToneRgb,
    primaryBodyColorName: bodyToneMatch?.mauSac || undefined,
    khoVai,
    customHexOverrides: hexOverrides,
  });

  const hasContrastSleeve = Boolean(
    (leftSleeve && colorDist(leftSleeve, primaryColor) > 46) ||
      (rightSleeve && colorDist(rightSleeve, primaryColor) > 46)
  );
  const hasCollarTrim = Boolean(collarArea && colorDist(collarArea, primaryColor) > 42);
  const hasCuffTrim = Boolean(
    (leftCuff && colorDist(leftCuff, primaryColor) > 44) ||
      (rightCuff && colorDist(rightCuff, primaryColor) > 44)
  );
  const hasSidePanelSplice = Boolean(
    (leftFlank && colorDist(leftFlank, primaryColor) > 46) &&
      (rightFlank && colorDist(rightFlank, primaryColor) > 46) &&
      !hasContrastSleeve
  );

  // Truy vết đường cắt phối xuyên sườn (trái ↔ giữa ↔ phải) trong vùng 22%..80% để chống nhầm hình in/chữ ngực
  let bestCutPct = 0;
  let bestRowContrast = 0;
  let detectedCutShape: "none" | "horizontal" | "diagonal" | "v_cut" | "vertical_side" = "none";
  let cutDeltaPct = 0;
  let isGraphicPrintIgnored = false;
  let cutLeftFgPct = 0;
  let cutMidFgPct = 0;
  let cutRightFgPct = 0;

  if (upperChest && lowerBody) {
    const bands = 25;
    const scanTrack = (x1: number, x2: number) => {
      const cols: (RgbColor | null)[] = [];
      for (let b = 0; b < bands; b++) {
        const pts = sampleRegionPixels(x1, x2, b / bands, (b + 1) / bands);
        cols.push(pts.length >= 2 ? dominantColorOf(pts) : null);
      }
      let bestB = 0;
      let bestDiff = 0;
      for (let b = 6; b < bands - 5; b++) {
        const prev = cols[b - 1];
        const next = cols[b + 1];
        if (!prev || !next) continue;
        const diff = colorDist(prev, next);
        if (diff > bestDiff) {
          bestDiff = diff;
          bestB = b;
        }
      }
      return {
        cols,
        bestB,
        bestDiff,
        pct: Math.round(((bestB + 0.5) / bands) * 100),
      };
    };

    const leftTrack = scanTrack(0.22, 0.32);
    const midTrack = scanTrack(0.45, 0.55);
    const rightTrack = scanTrack(0.68, 0.78);

    const flanksTransition = leftTrack.bestDiff > 42 && rightTrack.bestDiff > 42;
    const bothFlanksAgree =
      Math.abs(leftTrack.pct - rightTrack.pct) <= 35 &&
      leftTrack.pct >= 24 &&
      leftTrack.pct <= 78 &&
      rightTrack.pct >= 24 &&
      rightTrack.pct <= 78;

    if (flanksTransition && bothFlanksAgree) {
      cutLeftFgPct = leftTrack.pct;
      cutMidFgPct = midTrack.bestDiff > 38 ? midTrack.pct : (leftTrack.pct + rightTrack.pct) / 2;
      cutRightFgPct = rightTrack.pct;
      bestRowContrast = Math.min(leftTrack.bestDiff, rightTrack.bestDiff);

      const flankAvg = (cutLeftFgPct + cutRightFgPct) / 2;
      const midDeflection = cutMidFgPct - flankAvg;
      if (Math.abs(midDeflection) >= 8) {
        detectedCutShape = "v_cut";
        bestCutPct = Math.round(cutMidFgPct);
        cutDeltaPct = Math.round(-midDeflection);
      } else if (Math.abs(cutRightFgPct - cutLeftFgPct) >= 8) {
        detectedCutShape = "diagonal";
        bestCutPct = Math.round(flankAvg);
        cutDeltaPct = Math.round(cutRightFgPct - cutLeftFgPct);
      } else {
        detectedCutShape = "horizontal";
        bestCutPct = Math.round(flankAvg);
      }
    } else if (midTrack.bestDiff > 48 && leftTrack.bestDiff < 32 && rightTrack.bestDiff < 32) {
      // Hai sườn trên-dưới đồng màu nhau, chỉ giữa ngực đổi màu -> đây là hình in/logo, không phải đường rã rập!
      isGraphicPrintIgnored = true;
    } else if (colorDist(upperChest, lowerBody) > 48 && midTrack.bestDiff > 46) {
      bestRowContrast = midTrack.bestDiff;
      bestCutPct = midTrack.pct;
      cutLeftFgPct = bestCutPct;
      cutMidFgPct = bestCutPct;
      cutRightFgPct = bestCutPct;
      detectedCutShape = bestCutPct >= 24 && bestCutPct <= 78 ? "horizontal" : "none";
    }
  } else if (hasSidePanelSplice) {
    detectedCutShape = "vertical_side";
    bestCutPct = 18;
  }

  const hasColorBlockTorso =
    detectedCutShape === "horizontal" || detectedCutShape === "diagonal" || detectedCutShape === "v_cut";

  // Quy đổi tọa độ mốc Cổ / Nách / Lai ra % chiều cao khung ảnh (0..100)
  const fgTopImgPct = (minY / Math.max(1, height)) * 100;
  const fgBotImgPct = (maxY / Math.max(1, height)) * 100;
  const fgSpanImgPct = Math.max(1, fgBotImgPct - fgTopImgPct);
  const toImgY = (fgPct: number) => Math.round((fgTopImgPct + (fgSpanImgPct * fgPct) / 100) * 10) / 10;

  const imageLandmarks: GarmentImageLandmarks = {
    neckY: toImgY(8),
    armpitY: toImgY(34),
    hemY: toImgY(96),
    ...(hasColorBlockTorso
      ? {
          cutLeftY: toImgY(cutLeftFgPct),
          cutMidY: toImgY(cutMidFgPct),
          cutRightY: toImgY(cutRightFgPct),
        }
      : {}),
  };

  const anatomicalCut: GarmentAnatomicalCutHint = {
    targetRegion: "torso",
    cutShape: hasColorBlockTorso ? detectedCutShape : hasSidePanelSplice ? "vertical_side" : "none",
    fromTopPct: bestCutPct || 38,
    deltaPct: cutDeltaPct || undefined,
    upperColorGroup: "phoi1",
    lowerColorGroup: "chinh",
    imageLandmarks,
    isGraphicPrintIgnored,
    reason: isGraphicPrintIgnored
      ? "Phát hiện vùng chữ/hình in giữa ngực nhưng 2 sườn đồng màu → Bỏ qua, không rã rập."
      : hasColorBlockTorso
        ? `Đo được biên nối màu xuyên suốt 2 sườn (${detectedCutShape === "v_cut" ? "chữ V" : detectedCutShape === "diagonal" ? "đường xéo" : "cắt ngang"} ở ${bestCutPct}% từ cổ xuống lai).`
        : hasSidePanelSplice
          ? "Phát hiện mảng phối chạy dọc 2 bên sườn thân."
          : "Thân áo liền 1 màu, không có đường cắt rã thân.",
  };

  const placketPts = sampleRegionPixels(0.46, 0.54, 0.14, 0.34);
  const placketCol = dominantColorOf(placketPts);
  const chestSideCol = upperChest || primaryColor;
  const hasPlacketContrast = Boolean(placketCol && chestSideCol && colorDist(placketCol, chestSideCol) > 30);

  // Kiểm tra file .PLT có đang trộn lẫn giữa mảnh trơn (MINH VAN / TT) và mảnh phối (SUON / PHOI) hay không
  const hasPlainTorsoOption = templates.some(
    (t) =>
      (t.category === "than_truoc" || t.category === "than_sau") &&
      !t.pieceName.toUpperCase().includes("PHOI") &&
      !t.pieceName.toUpperCase().includes("SUON")
  );
  const hasPlainSleeveOption = templates.some(
    (t) => t.category === "tay" && !t.pieceName.toUpperCase().includes("PHOI")
  );

  const assignments: SuggestedPieceAssignment[] = templates.map((tpl) => {
    const upperName = tpl.pieceName.toUpperCase();
    const isSplicePiece = upperName.includes("PHOI") || upperName.includes("SUON") || upperName.includes("COI");

    if (upperName.includes("SUON")) {
      const keep = hasSidePanelSplice || !hasPlainTorsoOption;
      return {
        pieceName: tpl.pieceName,
        category: tpl.category,
        group: hasSidePanelSplice ? "phoi1" : "chinh",
        included: keep,
        reason: hasSidePanelSplice
          ? "Ảnh mẫu có phối sườn riêng → Bật & gán Vải Phối 1"
          : "Ảnh mẫu thân liền không phối sườn → Tự bỏ tick để khỏi cắt dư",
      };
    }

    if (tpl.category === "tay" && upperName.includes("PHOI")) {
      const keep = hasContrastSleeve || !hasPlainSleeveOption;
      return {
        pieceName: tpl.pieceName,
        category: tpl.category,
        group: hasContrastSleeve ? "phoi1" : "chinh",
        included: keep,
        reason: hasContrastSleeve
          ? "Tay có phối/tách mảnh → Bật & gán Vải Phối 1"
          : "Ảnh mẫu tay liền 1 màu → Bỏ tick mảnh tay phối dư",
      };
    }

    if (tpl.category === "tay") {
      return {
        pieceName: tpl.pieceName,
        category: tpl.category,
        group: hasContrastSleeve ? "phoi1" : "chinh",
        included: true,
        reason: hasContrastSleeve
          ? "Phát hiện vùng Tay khác màu Thân chính → Gán Vải Phối 1"
          : "Tay cùng màu Thân chính",
      };
    }

    if (tpl.category === "co_tru") {
      const isMainPlacket =
        upperName.includes("TRU") && !upperName.includes("CO") && !upperName.includes("PHOI");
      if (isMainPlacket) {
        return {
          pieceName: tpl.pieceName,
          category: tpl.category,
          group: hasPlacketContrast ? (colors.length >= 3 ? "phoi2" : "phoi1") : "chinh",
          included: true,
          isTrimOnly: false,
          reason: hasPlacketContrast
            ? "Trụ nút phối khác màu thân → Gán Vải Phối"
            : "Trụ áo cùng màu thân chính → Giữ ở Vải Chính để lấp khe sơ đồ",
        };
      }
      return {
        pieceName: tpl.pieceName,
        category: tpl.category,
        group: hasCollarTrim ? (colors.length >= 3 ? "phoi2" : "phoi1") : "chinh",
        included: true,
        isTrimOnly: hasCollarTrim,
        reason: hasCollarTrim
          ? "Cổ/Trụ có màu bo phối riêng (lưu ý nếu dùng bo dệt sẵn thì không giác vào vải chính)"
          : "Cổ/Trụ đồng màu Vải Chính",
      };
    }

    if (isSplicePiece) {
      const keep = hasColorBlockTorso || hasSidePanelSplice;
      return {
        pieceName: tpl.pieceName,
        category: tpl.category,
        group: "phoi1",
        included: keep,
        reason: keep ? "Mảnh phối màu khớp cấu trúc ảnh mẫu" : "Ảnh mẫu 1 màu trơn → Không cần mảng phối rời",
      };
    }

    if (tpl.category === "quan_than") {
      let pantsGroup: FabricColorGroup = "chinh";
      if (lowerBody && colors.length >= 2) {
        let bestIdx = 0;
        let bestDist = Infinity;
        colors.slice(0, 3).forEach((c, ci) => {
          const d = colorDist(lowerBody, c.rgb);
          if (d < bestDist) {
            bestDist = d;
            bestIdx = ci;
          }
        });
        pantsGroup = bestIdx === 1 ? "phoi1" : bestIdx === 2 ? "phoi2" : "chinh";
      }
      return {
        pieceName: tpl.pieceName,
        category: tpl.category,
        group: pantsGroup,
        included: true,
        reason:
          pantsGroup === "chinh"
            ? "Quần đồng màu vải chủ đạo"
            : "Quần phối màu riêng biệt với thân áo",
      };
    }

    if ((tpl.category === "than_truoc" || tpl.category === "than_sau") && templates.some((x) => x.category === "quan_than") && upperChest && lowerBody && colorDist(upperChest, lowerBody) > 42 && colors.length >= 2) {
      let shirtIdx = 0;
      let bestDist = Infinity;
      colors.slice(0, 3).forEach((c, ci) => {
        const d = colorDist(upperChest, c.rgb);
        if (d < bestDist) {
          bestDist = d;
          shirtIdx = ci;
        }
      });
      const shirtGroup: FabricColorGroup = shirtIdx === 1 ? "phoi1" : shirtIdx === 2 ? "phoi2" : "chinh";
      return {
        pieceName: tpl.pieceName,
        category: tpl.category,
        group: shirtGroup,
        included: true,
        reason: shirtGroup === "chinh" ? "Thân áo theo màu chủ đạo" : "Màu thân áo nhận diện vùng thân trên",
      };
    }

    return {
      pieceName: tpl.pieceName,
      category: tpl.category,
      group: "chinh",
      included: true,
      reason: "Mảnh thân/chi tiết chính theo màu chủ đạo",
    };
  });

  const suggestedSpliceRules: PatternSpliceRule[] = [];
  if (hasColorBlockTorso) {
    const torsoTargets = templates.filter(
      (t) =>
        (t.category === "than_truoc" || t.category === "than_sau") &&
        !t.pieceName.toUpperCase().includes("PHOI") &&
        !t.pieceName.toUpperCase().includes("SUON")
    );
    torsoTargets.forEach((t, idx) => {
      const cutSpecShape =
        detectedCutShape === "v_cut" || detectedCutShape === "diagonal" ? detectedCutShape : "horizontal";
      suggestedSpliceRules.push(
        mapGarmentCutToPatternRule(
          t.samplePiece,
          {
            cutShape: cutSpecShape,
            fromTopPct: bestCutPct,
            deltaPct: cutDeltaPct || undefined,
            upperColorGroup: "phoi1",
            lowerColorGroup: "chinh",
            upperLabel: `${t.pieceName} (CÚP TRÊN PHỐI)`,
            lowerLabel: `${t.pieceName} (THÂN DƯỚI CHÍNH)`,
            seamAllowanceCm: DEFAULT_SPLICE_SEAM_CM,
          },
          `AUTO-CUT-${idx + 1}`
        )
      );
    });
  }

  // Suy luận loại sản phẩm (Áo lẻ vs Bộ Áo+Quần) và kiểu cổ (Trụ / Tròn / Khóa kéo) từ hình khối ảnh + tên file
  const lowerHint = (fileNameHint || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase();

  const foregroundCoverageIn = (x1Pct: number, x2Pct: number, y1Pct: number, y2Pct: number): number => {
    const x1 = Math.max(0, Math.floor(minX + fgW * x1Pct));
    const x2 = Math.min(width - 1, Math.floor(minX + fgW * x2Pct));
    const y1 = Math.max(0, Math.floor(minY + fgH * y1Pct));
    const y2 = Math.min(height - 1, Math.floor(minY + fgH * y2Pct));
    let total = 0;
    let on = 0;
    for (let y = y1; y <= y2; y++) {
      for (let x = x1; x <= x2; x++) {
        total++;
        if (fgMask[y * width + x]) on++;
      }
    }
    return total > 0 ? on / total : 0;
  };

  const aspectTall = fgH / Math.max(1, fgW);
  const bottomCenterCov = foregroundCoverageIn(0.46, 0.54, 0.72, 0.94);
  const bottomLegLeftCov = foregroundCoverageIn(0.26, 0.40, 0.72, 0.94);
  const bottomLegRightCov = foregroundCoverageIn(0.60, 0.74, 0.72, 0.94);
  const hasTwoLegSplit = bottomCenterCov < 0.28 && bottomLegLeftCov > 0.45 && bottomLegRightCov > 0.45;
  const sideGapCenterCov = foregroundCoverageIn(0.46, 0.54, 0.25, 0.80);
  const hasSideBySideSet = fgW / Math.max(1, fgH) >= 1.35 && sideGapCenterCov < 0.22;

  const isSetFromHint = /\b(bo|set|quan)\b/.test(lowerHint) && !/\bao\b/.test(lowerHint.replace(/\bbo\b/g, ""));
  const isAoFromHint = /\b(ao|polo|thun|tee|t-shirt)\b/.test(lowerHint) && !/\b(bo|set|quan)\b/.test(lowerHint);
  const detectedIsBo = isSetFromHint || (!isAoFromHint && (aspectTall >= 1.42 || hasTwoLegSplit || hasSideBySideSet));

  const neckFillCenter = foregroundCoverageIn(0.43, 0.57, 0.02, 0.11);
  const hasZipperHint = /\b(khoa|zip|keo)\b/.test(lowerHint);
  const hasTronHint = /\b(tron|co tron|crew|round|t-shirt|tee)\b/.test(lowerHint);
  const hasTruHint = /\b(tru|polo|co be)\b/.test(lowerHint);

  let detectedCollar = "Cổ trụ / Polo";
  if (hasZipperHint) {
    detectedCollar = "Khóa kéo";
  } else if (hasTronHint && !hasTruHint) {
    detectedCollar = "Cổ tròn";
  } else if (!hasTruHint && !hasPlacketContrast && !hasCollarTrim && neckFillCenter < 0.35) {
    detectedCollar = "Cổ tròn";
  }

  const features: GarmentStructuralFeatures = {
    garmentType: detectedIsBo ? "Bộ / Quần" : "Áo Polo / Thun",
    collarType: detectedCollar,
    hasCollarTrim,
    hasCuffTrim,
    hasContrastSleeve,
    hasSidePanelSplice,
    hasColorBlockTorso,
    hasPlacketContrast,
  };

  const masterRecommendation = recommendMasterPattern({
    garmentType: features.garmentType,
    collarType: features.collarType,
    hasColorBlockTorso: features.hasColorBlockTorso,
    hasSidePanelSplice: features.hasSidePanelSplice,
    hasContrastSleeve: features.hasContrastSleeve,
    hasZipper: hasZipperHint,
    fileNameHint,
  });

  const partsDesc = [
    hasColorBlockTorso ? `Cúp ngang thân (~${bestCutPct}%)` : "Thân liền 1 màu",
    hasContrastSleeve ? "Tay phối khác màu" : hasCuffTrim ? "Tay đồng màu + Bo tay phối" : "Tay đồng màu",
    collarSpec?.coSoc
      ? `${collarSpec.kieuBo} (${collarSpec.soSoc}: Nền ${collarSpec.mauNen} · Sọc ${collarSpec.mauSoc})`
      : hasCollarTrim
        ? "Bo cổ phối màu"
        : "Cổ đồng màu",
    hasSidePanelSplice ? "Có phối sườn" : "Không phối sườn",
  ];
  const colorText = colors.map((c) => `${c.labelVi} (${c.ratioPct}%)`).join(", ");

  return {
    colors,
    assignments,
    suggestedSpliceRules,
    detectedStyle: `${features.garmentType} (${features.collarType}) · ${partsDesc.join(" · ")}`,
    garmentFeatures: features,
    collarSpec,
    anatomicalCut,
    masterRecommendation,
    summary: `Nhận diện (${colors[0]?.labelVi || "1 màu"}): ${colorText || "1 màu chính"}. ${partsDesc.join(". ")}.`,
    method: "local-vision",
  };
}

function fallbackLocalResultWithoutDom(
  templates: PltPatternTemplate[],
  fileNameHint?: string
): GarmentPhotoAnalysisResult {
  const assignments: SuggestedPieceAssignment[] = templates.map((t) => ({
    pieceName: t.pieceName,
    category: t.category,
    group: t.defaultGroup,
    included: true,
    reason: "Giữ mặc định theo rập gốc",
  }));
  return {
    colors: [],
    assignments,
    suggestedSpliceRules: [],
    detectedStyle: "Áo Polo cổ trụ · Thân liền 1 màu",
    masterRecommendation: recommendMasterPattern({
      garmentType: "Áo Polo",
      collarType: "Cổ trụ",
      hasColorBlockTorso: false,
      hasSidePanelSplice: false,
      hasContrastSleeve: false,
      fileNameHint,
    }),
    summary: "Phân tích mặc định theo rập gốc.",
    method: "local-vision",
  };
}

function resizeDataUrlToBase64Jpeg(
  imageDataUrl: string,
  maxSide = 768
): Promise<{ base64: string; mimeType: string; width: number; height: number; imageData: ImageData | null }> {
  if (typeof Image === "undefined" || typeof document === "undefined") {
    const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/.exec(imageDataUrl || "");
    return Promise.resolve({
      base64: match ? match[2] : "",
      mimeType: match ? match[1] : "image/jpeg",
      width: 160,
      height: 160,
      imageData: null,
    });
  }
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      const localW = 160;
      const localH = Math.max(90, Math.round((img.height / Math.max(1, img.width)) * localW));
      const localCanvas = document.createElement("canvas");
      localCanvas.width = localW;
      localCanvas.height = localH;
      const localCtx = localCanvas.getContext("2d");
      if (!localCtx) {
        reject(new Error("Trình duyệt không hỗ trợ Canvas 2D"));
        return;
      }
      localCtx.drawImage(img, 0, 0, localW, localH);
      const imageData = localCtx.getImageData(0, 0, localW, localH);

      const scale = Math.min(1, maxSide / Math.max(img.width || 1, img.height || 1));
      const aiW = Math.max(64, Math.round((img.width || maxSide) * scale));
      const aiH = Math.max(64, Math.round((img.height || maxSide) * scale));
      const aiCanvas = document.createElement("canvas");
      aiCanvas.width = aiW;
      aiCanvas.height = aiH;
      const aiCtx = aiCanvas.getContext("2d");
      let base64 = "";
      if (aiCtx) {
        aiCtx.drawImage(img, 0, 0, aiW, aiH);
        const jpegUrl = aiCanvas.toDataURL("image/jpeg", 0.85);
        base64 = jpegUrl.split(",")[1] || "";
      }
      resolve({ base64, mimeType: "image/jpeg", width: localW, height: localH, imageData });
    };
    img.onerror = () => reject(new Error("Không đọc được ảnh mẫu áo vừa tải lên"));
    img.src = imageDataUrl;
  });
}

export type EdgeAnalysisPayload = {
  ok?: boolean;
  reason?: string;
  method?: "gemini-vision" | "openai-vision";
  detectedStyle?: string;
  summary?: string;
  garmentFeatures?: Partial<GarmentStructuralFeatures>;
  collarSpec?: {
    hasStripe?: boolean;
    kieuBo?: string;
    mauNenLabelVi?: string;
    mauNenHex?: string;
    soSoc?: string;
    mauSocLabelVi?: string;
    mauSocHex?: string;
    matchedNenMaVT?: string | null;
    matchedSocMaVT?: string | null;
  };
  colors?: Array<{
    labelVi: string;
    hex: string;
    ratioPct: number;
    matchedMaVT?: string | null;
  }>;
  assignments?: Array<{
    pieceName: string;
    group: FabricColorGroup;
    included: boolean;
    isTrimOnly?: boolean;
    reason: string;
  }>;
  spliceCut?: {
    axis: "none" | "horizontal" | "vertical" | "diagonal" | "v_cut";
    positionPct?: number;
    diagonalDeltaPct?: number;
    targetCategories?: string[];
    partAGroup?: FabricColorGroup;
    partBGroup?: FabricColorGroup;
  };
  imageLandmarks?: Partial<GarmentImageLandmarks>;
  anatomicalCut?: {
    targetRegion?: "torso" | "sleeve" | "pants";
    cutShape?: "none" | "horizontal" | "diagonal" | "v_cut" | "vertical_side";
    fromTopPct?: number;
    deltaPct?: number;
    isGraphicPrintOnly?: boolean;
    upperColorGroup?: FabricColorGroup;
    lowerColorGroup?: FabricColorGroup;
    reason?: string;
  };
};

/**
 * Phân tích ảnh mẫu áo thông minh:
 * Ưu tiên gọi callback Vision (`invokeEdge` -> Supabase Edge Function `analyze-garment-photo`)
 * để đọc ngữ nghĩa trang phục & quyết định rập chính xác; tự fallback về Canvas Local Vision khi offline hoặc chưa gắn AI key.
 */
export async function analyzeGarmentPhotoFile(
  imageDataUrl: string,
  templates: PltPatternTemplate[],
  khoVai: KhoVai[],
  options?: {
    fileName?: string;
    invokeEdge?: (payload: Record<string, unknown>) => Promise<EdgeAnalysisPayload | null>;
  }
): Promise<GarmentPhotoAnalysisResult> {
  const { base64, mimeType, width, height, imageData } = await resizeDataUrlToBase64Jpeg(imageDataUrl);
  const localResult = imageData
    ? analyzeGarmentPixelGrid(
        imageData.data,
        width,
        height,
        templates,
        khoVai,
        options?.fileName
      )
    : fallbackLocalResultWithoutDom(templates, options?.fileName);

  if (!options?.invokeEdge || !base64 || templates.length === 0) {
    return localResult;
  }

  try {
    const customOverrides = readCustomFabricHexOverrides();
    const compactTemplates = templates.map((t) => ({
      pieceName: t.pieceName,
      category: t.category,
      defaultGroup: t.defaultGroup,
      widthCm: t.samplePiece.widthCm,
      heightCm: t.samplePiece.heightCm,
    }));
    const compactKhoVai = khoVai.slice(0, 60).map((v) => ({
      maVT: v.maVT,
      tenVT: v.tenVT,
      mauSac: v.mauSac || "",
      hex: resolveKnownKhoVaiColorHex(v, customOverrides) || undefined,
      tonKho: Number(v.tonKho) || 0,
    }));

    const data = await options.invokeEdge({
      imageBase64: base64,
      mimeType,
      templates: compactTemplates,
      khoVai: compactKhoVai,
    });

    if (!data || data.ok === false) {
      return {
        ...localResult,
        missingAiKey: data?.reason === "missing_ai_key",
      };
    }

    // Chuẩn hóa kết quả AI Vision về cấu trúc GarmentPhotoAnalysisResult
    const colors: DetectedColorCluster[] = Array.isArray(data.colors) && data.colors.length > 0
      ? data.colors.slice(0, 4).map((c) => {
          const cleanHex = /^#?[0-9a-fA-F]{6}$/.test(c.hex || "")
            ? (c.hex.startsWith("#") ? c.hex.toUpperCase() : `#${c.hex.toUpperCase()}`)
            : "#334155";
          const rgb: RgbColor = {
            r: parseInt(cleanHex.slice(1, 3), 16),
            g: parseInt(cleanHex.slice(3, 5), 16),
            b: parseInt(cleanHex.slice(5, 7), 16),
          };
          const khoExact = c.matchedMaVT ? khoVai.find((v) => v.maVT === c.matchedMaVT) : undefined;
          const matchedKhoVai = khoExact
            ? {
                maVT: khoExact.maVT,
                tenVT: khoExact.tenVT,
                mauSac: khoExact.mauSac || khoExact.tenVT,
                tonKho: Number(khoExact.tonKho) || 0,
              }
            : matchLabelToKhoVai(c.labelVi || "", cleanHex, khoVai);
          return {
            rgb,
            hex: cleanHex,
            labelVi: c.labelVi || classifyVietnameseColorName(rgb),
            ratioPct: Math.max(1, Math.min(100, Math.round(Number(c.ratioPct) || 0))),
            matchedKhoVai,
          };
        })
      : localResult.colors;

    const feats = data.garmentFeatures;
    const primaryColorPct = colors[0]?.ratioPct ?? 100;
    const secondaryTotalPct =
      colors.length > 1
        ? colors.slice(1).reduce((sum, c) => sum + (Number(c.ratioPct) || 0), 0)
        : Math.max(0, 100 - primaryColorPct);
    const normalizedStyleText = `${data.detectedStyle || ""} ${data.summary || ""}`
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/g, "d")
      .replace(/Đ/g, "D")
      .toLowerCase();
    const mentionsCuffOrCollarTrim = /\b(bo\s*tay|vien\s*tay|bo\s*co|vien\s*co)\b/.test(
      normalizedStyleText
    );
    const mentionsExplicitPlacketContrast = /\b(tru\s*phoi|phoi\s*tru|nep\s*phoi|tru\s*khac\s*mau)\b/.test(
      normalizedStyleText
    );
    const onlyTrimBudget = secondaryTotalPct > 0 && secondaryTotalPct <= 22 && mentionsCuffOrCollarTrim;
    const effectiveHasContrastSleeve = feats
      ? Boolean(feats.hasContrastSleeve) && !(onlyTrimBudget && Boolean(feats.hasCuffTrim || mentionsCuffOrCollarTrim))
      : localResult.garmentFeatures?.hasContrastSleeve ?? false;
    const effectiveHasPlacketContrast = feats
      ? Boolean(feats.hasPlacketContrast) && !(onlyTrimBudget && !mentionsExplicitPlacketContrast)
      : localResult.garmentFeatures?.hasPlacketContrast ?? false;

    const normalizedFeatures: GarmentStructuralFeatures | undefined = feats
      ? {
          garmentType: feats.garmentType || "Áo Polo / Thun",
          collarType: feats.collarType || "Cổ trụ",
          hasCollarTrim: Boolean(feats.hasCollarTrim),
          hasCuffTrim: Boolean(feats.hasCuffTrim),
          hasContrastSleeve: effectiveHasContrastSleeve,
          hasSidePanelSplice: Boolean(feats.hasSidePanelSplice),
          hasColorBlockTorso: Boolean(feats.hasColorBlockTorso),
          hasPlacketContrast: effectiveHasPlacketContrast,
        }
      : localResult.garmentFeatures;

    const assignMap = new Map((data.assignments || []).map((a) => [a.pieceName, a]));
    const assignments: SuggestedPieceAssignment[] = templates.map((tpl) => {
      const aiItem = assignMap.get(tpl.pieceName);
      if (aiItem) {
        const upperName = tpl.pieceName.toUpperCase();
        const isPlainSleeve =
          tpl.category === "tay" &&
          !upperName.includes("PHOI") &&
          !upperName.includes("CUA TAY");
        const isMainPlacket =
          tpl.category === "co_tru" &&
          upperName.includes("TRU") &&
          !upperName.includes("CO") &&
          !upperName.includes("PHOI");
        // Khóa logic an toàn: nếu ống tay / trụ áo cùng màu thân chính (chỉ phối viền bo cổ/bo tay), giữ ở Vải Chính
        const forceMainSleeve = Boolean(
          isPlainSleeve && normalizedFeatures && !normalizedFeatures.hasContrastSleeve
        );
        const forceMainPlacket = Boolean(
          isMainPlacket && normalizedFeatures && !normalizedFeatures.hasPlacketContrast
        );
        const forceMain = forceMainSleeve || forceMainPlacket;
        const group: FabricColorGroup = forceMain
          ? "chinh"
          : aiItem.group === "phoi1" || aiItem.group === "phoi2"
            ? aiItem.group
            : "chinh";
        return {
          pieceName: tpl.pieceName,
          category: tpl.category,
          group,
          included: aiItem.included !== false,
          isTrimOnly: forceMain ? false : Boolean(aiItem.isTrimOnly),
          reason: forceMainSleeve
            ? "Ống tay cùng màu thân (chỉ phối viền bo cửa tay) → Giữ ở Vải Chính để giác tối ưu"
            : forceMainPlacket
              ? "Trụ áo cùng màu thân chính → Giữ ở Vải Chính để lấp khe sơ đồ"
              : aiItem.reason || "Đề xuất bởi AI Vision",
        };
      }
      return (
        localResult.assignments.find((x) => x.pieceName === tpl.pieceName) || {
          pieceName: tpl.pieceName,
          category: tpl.category,
          group: tpl.defaultGroup,
          included: true,
          reason: "Giữ mặc định theo rập gốc",
        }
      );
    });

    const suggestedSpliceRules: PatternSpliceRule[] = [];
    const rawLm = data.imageLandmarks;
    const mergedLandmarks: GarmentImageLandmarks | undefined =
      rawLm && Number.isFinite(Number(rawLm.neckY)) && Number.isFinite(Number(rawLm.hemY))
        ? {
            neckY: Number(rawLm.neckY),
            armpitY: Number(rawLm.armpitY) || Math.round((Number(rawLm.neckY) + Number(rawLm.hemY)) * 0.4),
            hemY: Number(rawLm.hemY),
            cutLeftY: rawLm.cutLeftY !== undefined ? Number(rawLm.cutLeftY) : undefined,
            cutMidY: rawLm.cutMidY !== undefined ? Number(rawLm.cutMidY) : undefined,
            cutRightY: rawLm.cutRightY !== undefined ? Number(rawLm.cutRightY) : undefined,
          }
        : localResult.anatomicalCut?.imageLandmarks;

    const ac = data.anatomicalCut;
    const cut = data.spliceCut;
    const bodySpan = mergedLandmarks ? Math.max(8, mergedLandmarks.hemY - mergedLandmarks.neckY) : 0;
    const cutAnchorY =
      mergedLandmarks && (mergedLandmarks.cutMidY !== undefined || mergedLandmarks.cutLeftY !== undefined)
        ? mergedLandmarks.cutMidY ?? ((Number(mergedLandmarks.cutLeftY) + Number(mergedLandmarks.cutRightY ?? mergedLandmarks.cutLeftY)) / 2)
        : undefined;
    const computedFromTopPct =
      cutAnchorY !== undefined && mergedLandmarks && bodySpan > 8
        ? Math.max(12, Math.min(88, Math.round(((cutAnchorY - mergedLandmarks.neckY) / bodySpan) * 100)))
        : undefined;

    const effectiveCutShape = ac?.isGraphicPrintOnly
      ? "none"
      : ac?.cutShape && ac.cutShape !== "none"
        ? ac.cutShape
        : cut?.axis && cut.axis !== "none"
          ? (cut.axis === "v_cut" ? "v_cut" : cut.axis === "diagonal" ? "diagonal" : "horizontal")
          : "none";

    const effectiveFromTopPct = Math.max(
      12,
      Math.min(88, Math.round(Number(computedFromTopPct ?? ac?.fromTopPct ?? cut?.positionPct ?? 38)))
    );

    const effectiveTargetRegion: "torso" | "sleeve" | "pants" = ac?.targetRegion || "torso";
    const resolvedAnatomicalCut: GarmentAnatomicalCutHint = {
      targetRegion: effectiveTargetRegion,
      cutShape: effectiveCutShape,
      fromTopPct: effectiveFromTopPct,
      deltaPct: ac?.deltaPct ?? cut?.diagonalDeltaPct,
      upperColorGroup: ac?.upperColorGroup || cut?.partAGroup || "phoi1",
      lowerColorGroup: ac?.lowerColorGroup || cut?.partBGroup || "chinh",
      imageLandmarks: mergedLandmarks,
      isGraphicPrintIgnored: Boolean(ac?.isGraphicPrintOnly),
      reason:
        ac?.reason ||
        (ac?.isGraphicPrintOnly
          ? "AI xác nhận chữ/logo in trên ngực không phải đường rã rập."
          : effectiveCutShape !== "none"
            ? `AI xác định đường cắt ${effectiveCutShape} ở ${effectiveFromTopPct}% từ Cổ xuống Lai.`
            : "Áo thân liền 1 màu, không cần đường cắt phối."),
    };

    if (!ac?.isGraphicPrintOnly && effectiveCutShape !== "none") {
      const targetCats =
        effectiveTargetRegion === "sleeve"
          ? new Set(["tay"])
          : new Set(cut?.targetCategories || ["than_truoc", "than_sau"]);
      const targets = templates.filter(
        (t) =>
          targetCats.has(t.category) &&
          !t.pieceName.toUpperCase().includes("PHOI") &&
          !t.pieceName.toUpperCase().includes("SUON") &&
          assignments.find((a) => a.pieceName === t.pieceName)?.included !== false
      );
      targets.forEach((t, idx) => {
        suggestedSpliceRules.push(
          mapGarmentCutToPatternRule(
            t.samplePiece,
            {
              cutShape: effectiveCutShape,
              fromTopPct: effectiveFromTopPct,
              deltaPct: resolvedAnatomicalCut.deltaPct,
              upperColorGroup: resolvedAnatomicalCut.upperColorGroup,
              lowerColorGroup: resolvedAnatomicalCut.lowerColorGroup,
              upperLabel: `${t.pieceName} (PHỐI A)`,
              lowerLabel: `${t.pieceName} (CHÍNH B)`,
              seamAllowanceCm: DEFAULT_SPLICE_SEAM_CM,
            },
            `AI-CUT-${idx + 1}`
          )
        );
      });
    }

    const masterRecommendation = normalizedFeatures
      ? recommendMasterPattern({
          garmentType: normalizedFeatures.garmentType,
          collarType: normalizedFeatures.collarType,
          hasColorBlockTorso: normalizedFeatures.hasColorBlockTorso,
          hasSidePanelSplice: normalizedFeatures.hasSidePanelSplice,
          hasContrastSleeve: normalizedFeatures.hasContrastSleeve,
          fileNameHint: options?.fileName,
        })
      : localResult.masterRecommendation;

    const resolvedCollarSpec: DetectedCollarStripeResult | undefined = (() => {
      const raw = data.collarSpec;
      if (!raw) {
        // Nếu Edge Function chưa trả về `collarSpec` nhưng đã định vị được `neckY` + màu thân áo AI,
        // chạy lại bộ quét pixel bo cổ bám đúng tọa độ cổ áo thật (né text banner & đầu người mẫu)
        if (imageData && mergedLandmarks && mergedLandmarks.neckY > 10) {
          const aiBodyRgb = colors[0]?.rgb || { r: 40, g: 40, b: 40 };
          const fgFull = new Uint8Array(width * height).fill(1);
          const landmarkScan = detectCollarStripeFromRegions({
            pixels: imageData.data,
            width,
            height,
            fgMask: fgFull,
            minX: Math.floor(width * 0.14),
            maxX: Math.floor(width * 0.86),
            minY: 0,
            maxY: height - 1,
            primaryBodyRgb: aiBodyRgb,
            primaryBodyColorName: colors[0]?.matchedKhoVai?.mauSac || undefined,
            khoVai,
            customHexOverrides: customOverrides,
            collarYStartImgPct: Math.max(0, mergedLandmarks.neckY - 6),
            collarYEndImgPct: Math.min(60, mergedLandmarks.neckY + 12),
            cuffYStartImgPct: mergedLandmarks.armpitY,
            cuffYEndImgPct: mergedLandmarks.hemY,
          });
          if (landmarkScan) return landmarkScan;
        }
        return localResult.collarSpec;
      }
      const cleanHex = (h?: string) =>
        h && /^#?[0-9a-fA-F]{6}$/.test(h)
          ? (h.startsWith("#") ? h.toUpperCase() : `#${h.toUpperCase()}`)
          : "";
      const nenHex = cleanHex(raw.mauNenHex);
      const socHex = cleanHex(raw.mauSocHex);
      const nenMatched = raw.matchedNenMaVT
        ? khoVai.find((v) => v.maVT === raw.matchedNenMaVT)
        : undefined;
      const socMatched = raw.matchedSocMaVT
        ? khoVai.find((v) => v.maVT === raw.matchedSocMaVT)
        : undefined;
      const nenRgb = parseHexToRgb(nenHex);
      const socRgb = parseHexToRgb(socHex);
      const bodyColorName = colors[0]?.matchedKhoVai?.mauSac?.trim().toUpperCase();
      const bodyRgb = colors[0]?.rgb;
      const rawNenName =
        nenMatched?.mauSac?.trim().toUpperCase() ||
        (nenRgb
          ? resolveStandardMiminColorName(nenRgb, khoVai, raw.mauNenLabelVi, customOverrides)
          : (raw.mauNenLabelVi || localResult.collarSpec?.mauNen || "").trim().toUpperCase());
      const mauNen =
        bodyColorName && nenRgb && bodyRgb && isTonalCollarMatchBody(nenRgb, bodyRgb)
          ? bodyColorName
          : rawNenName;
      const mauSoc =
        socMatched?.mauSac?.trim().toUpperCase() ||
        (socRgb
          ? resolveStandardMiminColorName(socRgb, khoVai, raw.mauSocLabelVi, customOverrides)
          : (raw.mauSocLabelVi || localResult.collarSpec?.mauSoc || "").trim().toUpperCase());
      const hasStripe = Boolean(raw.hasStripe && mauSoc && mauSoc.toLowerCase() !== mauNen.toLowerCase());
      if (!hasStripe && localResult.collarSpec?.coSoc) {
        return localResult.collarSpec;
      }
      const kieuRaw = (raw.kieuBo || "").toLowerCase();
      const kieuBo: DetectedCollarStripeResult["kieuBo"] = !hasStripe
        ? "Bo trơn"
        : kieuRaw.includes("tay") || Boolean(normalizedFeatures?.hasCuffTrim)
          ? "Bo cổ + Bo tay sọc"
          : "Bo cổ sọc";
      return {
        coSoc: hasStripe,
        kieuBo,
        mauNen: mauNen || localResult.collarSpec?.mauNen || "",
        mauNenHex: nenHex || localResult.collarSpec?.mauNenHex || "",
        soSoc: hasStripe ? (raw.soSoc || localResult.collarSpec?.soSoc || "1 sọc").trim() : "",
        mauSoc: hasStripe ? mauSoc : "",
        mauSocHex: hasStripe ? (socHex || localResult.collarSpec?.mauSocHex || "") : undefined,
        confidence: 0.95,
        method: data.method === "openai-vision" ? "openai-vision" : "gemini-vision",
      };
    })();

    return {
      colors,
      assignments,
      suggestedSpliceRules,
      detectedStyle: data.detectedStyle || localResult.detectedStyle,
      garmentFeatures: normalizedFeatures,
      collarSpec: resolvedCollarSpec,
      anatomicalCut: resolvedAnatomicalCut,
      masterRecommendation,
      summary: data.summary || localResult.summary,
      method: data.method === "openai-vision" ? "openai-vision" : "gemini-vision",
    };
  } catch {
    return localResult;
  }
}

export interface PartKhoVaiMatchResult {
  part: "ao" | "quan";
  matchedVai: KhoVai | null;
  primaryCluster: DetectedColorCluster | null;
  trimColorLabels: string[];
  collarSpec?: DetectedCollarStripeResult;
  method: GarmentPhotoAnalysisResult["method"];
  summary: string;
}

function makeProbePiece(
  pieceName: string,
  category: PatternPieceCategory,
  defaultGroup: FabricColorGroup
): PltPatternTemplate {
  const samplePiece = {
    id: `PROBE-${pieceName}`,
    pieceName,
    size: "L",
    bundleCode: "PROBE",
    category,
    defaultGroup,
    polygon: [
      { x: 0, y: 0 },
      { x: 20000, y: 0 },
      { x: 20000, y: 28000 },
      { x: 0, y: 28000 },
    ],
    internals: [],
    widthUnits: 20000,
    heightUnits: 28000,
    widthCm: 50,
    heightCm: 70,
    areaCm2: 3500,
    perimeterCm: 240,
    notchCount: 0,
    markerX: 0,
    markerY: 0,
  };
  return {
    pieceName,
    category,
    defaultGroup,
    defaultMultiplier: 1,
    sizes: ["L"],
    piecesBySize: { L: samplePiece },
    samplePiece,
  };
}

/**
 * Tạo danh sách mảnh đại diện gọn nhẹ để tái sử dụng nguyên bộ máy nhận diện màu
 * (Gemini/OpenAI Vision + Canvas Local Vision) bên ngoài tab .PLT.
 */
export function createColorProbeTemplates(
  part: "ao" | "quan",
  isSetPhoto = false
): PltPatternTemplate[] {
  const base: PltPatternTemplate[] = [
    makeProbePiece("THAN TRUOC", "than_truoc", "chinh"),
    makeProbePiece("THAN SAU", "than_sau", "chinh"),
    makeProbePiece("TAY", "tay", "chinh"),
    makeProbePiece("BO CO", "co_tru", "phoi1"),
  ];
  if (part === "quan" || isSetPhoto) {
    base.push(makeProbePiece("QUAN", "quan_than", "chinh"));
  }
  return base;
}

/**
 * Đối chiếu kết quả phân tích ảnh mẫu về đúng mã vải trong Kho Vải Thành Phẩm cho phần Áo hoặc Quần.
 */
export function resolvePartColorMatchFromAnalysis(
  analysis: GarmentPhotoAnalysisResult,
  part: "ao" | "quan",
  khoVai: KhoVai[],
  customHexOverrides?: Record<string, string>
): PartKhoVaiMatchResult {
  const colors = analysis.colors || [];
  if (colors.length === 0 || khoVai.length === 0) {
    return {
      part,
      matchedVai: null,
      primaryCluster: colors[0] || null,
      trimColorLabels: [],
      method: analysis.method,
      summary: analysis.summary,
    };
  }

  const targetAssignment =
    part === "quan"
      ? analysis.assignments?.find((a) => a.category === "quan_than" && a.included !== false)
      : analysis.assignments?.find(
          (a) =>
            (a.category === "than_truoc" || a.category === "than_sau") &&
            a.included !== false
        );

  const groupIndex =
    targetAssignment?.group === "phoi1"
      ? 1
      : targetAssignment?.group === "phoi2"
        ? 2
        : 0;
  const primaryCluster = colors[groupIndex] || colors[0];

  const matchedSummary =
    primaryCluster.matchedKhoVai ||
    matchLabelToKhoVai(primaryCluster.labelVi, primaryCluster.hex, khoVai, customHexOverrides) ||
    matchClusterToKhoVai(primaryCluster.rgb, khoVai, customHexOverrides);

  const matchedVai = matchedSummary
    ? khoVai.find((v) => v.maVT === matchedSummary.maVT) || null
    : null;

  const primaryColorNameNorm = (matchedVai?.mauChuan || matchedVai?.mauSac || "")
    .trim()
    .toLowerCase();

  const trimColorLabels: string[] = [];
  const hasRealTrimFeature = Boolean(
    analysis.garmentFeatures?.hasCollarTrim ||
      analysis.garmentFeatures?.hasCuffTrim ||
      analysis.garmentFeatures?.hasContrastSleeve ||
      analysis.garmentFeatures?.hasSidePanelSplice ||
      analysis.garmentFeatures?.hasColorBlockTorso ||
      analysis.garmentFeatures?.hasPlacketContrast ||
      analysis.collarSpec?.coSoc
  );

  if (
    part === "ao" &&
    analysis.collarSpec?.coSoc &&
    analysis.collarSpec.mauSoc &&
    analysis.collarSpec.mauSoc.toLowerCase() !== primaryColorNameNorm
  ) {
    trimColorLabels.push(analysis.collarSpec.mauSoc);
  }

  if (hasRealTrimFeature) {
    for (const cluster of colors) {
      if (cluster === primaryCluster) continue;
      if ((Number(cluster.ratioPct) || 0) < 5) continue;
      const trimSummary =
        cluster.matchedKhoVai ||
        matchLabelToKhoVai(cluster.labelVi, cluster.hex, khoVai, customHexOverrides) ||
        matchClusterToKhoVai(cluster.rgb, khoVai, customHexOverrides);
      const trimItem = trimSummary
        ? khoVai.find((v) => v.maVT === trimSummary.maVT)
        : undefined;
      const trimName = (trimItem?.mauChuan || trimItem?.mauSac || "").trim();
      if (
        trimName &&
        trimName.toLowerCase() !== primaryColorNameNorm &&
        !trimColorLabels.some((x) => x.toLowerCase() === trimName.toLowerCase())
      ) {
        trimColorLabels.push(trimName);
      }
    }
  }

  return {
    part,
    matchedVai,
    primaryCluster,
    trimColorLabels: trimColorLabels.slice(0, 2),
    collarSpec: part === "ao" ? analysis.collarSpec : undefined,
    method: analysis.method,
    summary: analysis.summary,
  };
}

/**
 * Nhận diện màu sản phẩm từ ảnh (tái sử dụng pipeline AI Vision + Canvas của tab Rập .PLT)
 * và trả về mã vải khớp nhất trong Kho Vải Thành Phẩm.
 */
export async function detectGarmentKhoVaiColor(
  imageDataUrl: string,
  khoVai: KhoVai[],
  options?: {
    part?: "ao" | "quan";
    isSetPhoto?: boolean;
    fileName?: string;
    invokeEdge?: (payload: Record<string, unknown>) => Promise<EdgeAnalysisPayload | null>;
    customHexOverrides?: Record<string, string>;
  }
): Promise<PartKhoVaiMatchResult> {
  const part = options?.part ?? "ao";
  const templates = createColorProbeTemplates(part, options?.isSetPhoto);
  const analysis = await analyzeGarmentPhotoFile(imageDataUrl, templates, khoVai, {
    fileName: options?.fileName,
    invokeEdge: options?.invokeEdge,
  });
  return resolvePartColorMatchFromAnalysis(
    analysis,
    part,
    khoVai,
    options?.customHexOverrides
  );
}
