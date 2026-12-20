/**
 * Bộ phân tích ảnh mẫu áo/quần thuần Client-Side (HTML5 Canvas) + tùy chọn Gemini Vision.
 * Mục tiêu: Khi anh Cường upload ảnh mẫu áo mới, tự động phát hiện:
 * 1. Màu Vải Chính & Màu Vải Phối (khớp sang Kho Vải Thành Phẩm)
 * 2. Bộ phận nào đang phối màu (Tay, Cổ/Trụ, Sườn, hoặc Cắt ngang/xéo thân áo)
 * 3. Đề xuất quy tắc cắt tách rập gốc kèm bù 0.7 cm đường may.
 */

import type { KhoVai } from "@/lib/data/real-data";
import {
  DEFAULT_SPLICE_SEAM_CM,
  type FabricColorGroup,
  type PatternPieceCategory,
  type PatternSpliceRule,
  type PltPatternTemplate,
} from "./plt-pattern-engine";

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
  reason: string;
}

export interface GarmentPhotoAnalysisResult {
  colors: DetectedColorCluster[];
  assignments: SuggestedPieceAssignment[];
  suggestedSpliceRules: PatternSpliceRule[];
  summary: string;
  method: "local-vision" | "gemini-vision";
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

  // Sắc độ có màu
  if (r > g + 35 && r > b + 35) {
    if (lum < 0.35) return "Đỏ đô";
    if (g > 110 && b < 90) return "Cam / Bò";
    return "Đỏ";
  }
  if (r > 180 && g > 155 && b > 115 && sat < 0.38) return "Kem / Beige";
  if (r > 170 && g > 140 && b < 110) return "Vàng / Bò";
  if (r > 90 && g > 55 && b < 80 && lum < 0.45) return "Nâu";
  if (g > r + 15 && g >= b) {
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
  { keywords: ["den", "black"], rgb: { r: 28, g: 30, b: 34 } },
  { keywords: ["xam chi", "chi 035", "chi 066"], rgb: { r: 78, g: 82, b: 88 } },
  { keywords: ["xam trang", "xam ghi", "xam nhat"], rgb: { r: 195, g: 198, b: 202 } },
  { keywords: ["kem", "beige", "begi", "be"], rgb: { r: 222, g: 208, b: 184 } },
  { keywords: ["co ua", "bo 068", "bo ", "vang"], rgb: { r: 184, g: 148, b: 92 } },
  { keywords: ["nau", "ca phe"], rgb: { r: 105, g: 76, b: 56 } },
  { keywords: ["do do", "bm45", "do"], rgb: { r: 128, g: 28, b: 38 } },
  { keywords: ["reu", "xanh la"], rgb: { r: 58, g: 92, b: 64 } },
  { keywords: ["xanh den", "navy"], rgb: { r: 24, g: 36, b: 64 } },
  { keywords: ["xanh nhot", "co vit"], rgb: { r: 28, g: 92, b: 108 } },
];

export function matchClusterToKhoVai(
  rgb: RgbColor,
  khoVai: KhoVai[]
): DetectedColorCluster["matchedKhoVai"] | undefined {
  if (!khoVai || khoVai.length === 0) return undefined;
  let best: { item: KhoVai; dist: number } | null = null;
  for (const v of khoVai) {
    const label = `${v.mauSac || ""} ${v.tenVT || ""}`
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/gi, "d")
      .toLowerCase();
    const hint = FABRIC_COLOR_HINTS.find((h) => h.keywords.some((kw) => label.includes(kw)));
    if (!hint) continue;
    const d = colorDist(rgb, hint.rgb);
    if (!best || d < best.dist) {
      best = { item: v, dist: d };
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

function quantizeAverageColor(pixels: RgbColor[]): RgbColor | null {
  if (pixels.length === 0) return null;
  let sr = 0, sg = 0, sb = 0;
  for (const p of pixels) {
    sr += p.r;
    sg += p.g;
    sb += p.b;
  }
  return { r: sr / pixels.length, g: sg / pixels.length, b: sb / pixels.length };
}

/** Phân tích pixel trên Canvas để nhận diện vùng phối & đề xuất cắt tách trên rập gốc */
export function analyzeGarmentPixelGrid(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  templates: PltPatternTemplate[],
  khoVai: KhoVai[]
): GarmentPhotoAnalysisResult {
  const getPx = (x: number, y: number): RgbColor => {
    const idx = (y * width + x) * 4;
    return { r: pixels[idx], g: pixels[idx + 1], b: pixels[idx + 2] };
  };

  // Lấy màu nền từ 4 góc ảnh
  const bgSamples: RgbColor[] = [];
  for (let y = 0; y < Math.min(8, height); y++) {
    for (let x = 0; x < Math.min(8, width); x++) {
      bgSamples.push(getPx(x, y));
      bgSamples.push(getPx(width - 1 - x, y));
    }
  }
  const bgColor = quantizeAverageColor(bgSamples) || { r: 255, g: 255, b: 255 };

  // Lọc các pixel áo (khác nền) và tìm khung bao
  let minX = width, maxX = 0, minY = height, maxY = 0;
  const fgMask = new Uint8Array(width * height);
  const fgPixels: RgbColor[] = [];

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      if (pixels[idx + 3] < 120) continue;
      const px = getPx(x, y);
      if (colorDist(px, bgColor) > 22) {
        fgMask[y * width + x] = 1;
        fgPixels.push(px);
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  // Fallback nếu ảnh chụp sát nền
  if (fgPixels.length < (width * height) * 0.08) {
    minX = Math.floor(width * 0.12);
    maxX = Math.floor(width * 0.88);
    minY = Math.floor(height * 0.08);
    maxY = Math.floor(height * 0.92);
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        fgMask[y * width + x] = 1;
        fgPixels.push(getPx(x, y));
      }
    }
  }

  // Gom cụm màu chính / phụ (K-greedy quantization)
  const buckets: { sum: RgbColor; count: number; center: RgbColor }[] = [];
  const step = Math.max(1, Math.floor(fgPixels.length / 2500));
  for (let i = 0; i < fgPixels.length; i += step) {
    const px = fgPixels[i];
    const hit = buckets.find((b) => colorDist(b.center, px) < 34);
    if (hit) {
      hit.sum.r += px.r;
      hit.sum.g += px.g;
      hit.sum.b += px.b;
      hit.count++;
      hit.center = { r: hit.sum.r / hit.count, g: hit.sum.g / hit.count, b: hit.sum.b / hit.count };
    } else if (buckets.length < 6) {
      buckets.push({ sum: { ...px }, count: 1, center: { ...px } });
    }
  }

  buckets.sort((a, b) => b.count - a.count);
  const totalSampled = Math.max(1, buckets.reduce((s, b) => s + b.count, 0));
  const significantBuckets = buckets.filter((b) => b.count / totalSampled >= 0.04).slice(0, 3);

  const colors: DetectedColorCluster[] = significantBuckets.map((b) => ({
    rgb: b.center,
    hex: rgbToHex(b.center),
    labelVi: classifyVietnameseColorName(b.center),
    ratioPct: Math.round((b.count / totalSampled) * 100),
    matchedKhoVai: matchClusterToKhoVai(b.center, khoVai),
  }));

  const fgW = Math.max(1, maxX - minX);
  const fgH = Math.max(1, maxY - minY);

  const avgRegionColor = (x1Pct: number, x2Pct: number, y1Pct: number, y2Pct: number): RgbColor | null => {
    const x1 = Math.floor(minX + fgW * x1Pct);
    const x2 = Math.floor(minX + fgW * x2Pct);
    const y1 = Math.floor(minY + fgH * y1Pct);
    const y2 = Math.floor(minY + fgH * y2Pct);
    const pts: RgbColor[] = [];
    for (let y = y1; y <= y2; y++) {
      for (let x = x1; x <= x2; x++) {
        if (fgMask[y * width + x]) pts.push(getPx(x, y));
      }
    }
    return quantizeAverageColor(pts);
  };

  const upperChest = avgRegionColor(0.32, 0.68, 0.14, 0.36);
  const lowerBody = avgRegionColor(0.32, 0.68, 0.52, 0.84);
  const leftSleeve = avgRegionColor(0.04, 0.24, 0.20, 0.52);
  const rightSleeve = avgRegionColor(0.76, 0.96, 0.20, 0.52);
  const collarArea = avgRegionColor(0.40, 0.60, 0.04, 0.18);

  const primaryColor = colors[0]?.rgb || lowerBody || { r: 240, g: 240, b: 240 };
  const sleeveDiffers =
    (leftSleeve && colorDist(leftSleeve, primaryColor) > 36) ||
    (rightSleeve && colorDist(rightSleeve, primaryColor) > 36);
  const collarDiffers = collarArea && colorDist(collarArea, primaryColor) > 36;

  // Quét dọc theo tâm thân áo để phát hiện đường cắt phối ngang thân
  let bestCutPct = 0;
  let bestRowContrast = 0;
  if (upperChest && lowerBody && colorDist(upperChest, lowerBody) > 38) {
    const bandColors: (RgbColor | null)[] = [];
    const bands = 20;
    for (let b = 0; b < bands; b++) {
      bandColors.push(avgRegionColor(0.35, 0.65, b / bands, (b + 1) / bands));
    }
    for (let b = 3; b < bands - 3; b++) {
      const prev = bandColors[b - 1];
      const next = bandColors[b + 1];
      if (!prev || !next) continue;
      const diff = colorDist(prev, next);
      if (diff > bestRowContrast) {
        bestRowContrast = diff;
        bestCutPct = Math.round(((b + 0.5) / bands) * 100);
      }
    }
  }

  // Ánh xạ vào danh sách mảnh rập gốc
  const assignments: SuggestedPieceAssignment[] = templates.map((tpl) => {
    const upperName = tpl.pieceName.toUpperCase();
    if (upperName.includes("PHOI") || upperName.includes("SUON") || upperName.includes("COI")) {
      return {
        pieceName: tpl.pieceName,
        category: tpl.category,
        group: "phoi1",
        reason: "Mảnh rập có tên phối/sườn sẵn trong rập gốc",
      };
    }
    if (tpl.category === "tay" && sleeveDiffers) {
      return {
        pieceName: tpl.pieceName,
        category: tpl.category,
        group: "phoi1",
        reason: "Phát hiện vùng Tay trên ảnh mẫu khác màu Thân chính",
      };
    }
    if (tpl.category === "co_tru" && collarDiffers) {
      return {
        pieceName: tpl.pieceName,
        category: tpl.category,
        group: colors.length >= 3 ? "phoi2" : "phoi1",
        reason: "Phát hiện Cổ/Trụ trên ảnh mẫu có màu phối riêng",
      };
    }
    return {
      pieceName: tpl.pieceName,
      category: tpl.category,
      group: "chinh",
      reason: "Mảnh vải chính theo màu chủ đạo của mẫu",
    };
  });

  const suggestedSpliceRules: PatternSpliceRule[] = [];
  if (bestCutPct >= 18 && bestCutPct <= 82) {
    const torsoTargets = templates.filter(
      (t) => (t.category === "than_truoc" || t.category === "than_sau") && !t.pieceName.toUpperCase().includes("PHOI")
    );
    torsoTargets.forEach((t, idx) => {
      suggestedSpliceRules.push({
        id: `AUTO-CUT-${idx + 1}`,
        targetPieceName: t.pieceName,
        axis: "horizontal",
        positionPct: bestCutPct,
        seamAllowanceCm: DEFAULT_SPLICE_SEAM_CM,
        partAGroup: "phoi1",
        partBGroup: "chinh",
        partALabel: `${t.pieceName} (CÚP TRÊN PHỐI)`,
        partBLabel: `${t.pieceName} (THÂN DƯỚI CHÍNH)`,
      });
    });
  }

  const colorText = colors.map((c) => `${c.labelVi} (${c.ratioPct}%)`).join(", ");
  const cutNote =
    suggestedSpliceRules.length > 0
      ? ` Phát hiện đường phối ngang tại ~${bestCutPct}% chiều cao thân (đề xuất cắt + bù 0.7 cm đường may).`
      : "";
  const sleeveNote = sleeveDiffers ? " Tay có màu phối riêng." : "";

  return {
    colors,
    assignments,
    suggestedSpliceRules,
    summary: `Nhận diện màu: ${colorText || "1 màu chính"}.${sleeveNote}${cutNote}`,
    method: "local-vision",
  };
}

/** Đọc File / dataURL ảnh thành Canvas và phân tích hoàn toàn trong trình duyệt */
export async function analyzeGarmentPhotoFile(
  imageDataUrl: string,
  templates: PltPatternTemplate[],
  khoVai: KhoVai[]
): Promise<GarmentPhotoAnalysisResult> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      const targetW = 140;
      const targetH = Math.max(80, Math.round((img.height / Math.max(1, img.width)) * targetW));
      const canvas = document.createElement("canvas");
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        reject(new Error("Trình duyệt không hỗ trợ Canvas 2D"));
        return;
      }
      ctx.drawImage(img, 0, 0, targetW, targetH);
      const imageData = ctx.getImageData(0, 0, targetW, targetH);
      resolve(analyzeGarmentPixelGrid(imageData.data, targetW, targetH, templates, khoVai));
    };
    img.onerror = () => reject(new Error("Không đọc được ảnh mẫu áo vừa tải lên"));
    img.src = imageDataUrl;
  });
}
