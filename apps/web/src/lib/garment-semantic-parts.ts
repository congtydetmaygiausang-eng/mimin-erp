// ============ PHASE 1: OPENAI SEMANTIC PART MAP + AUTO-ALIGN + CIELAB EDGE-SNAP ============
// Pure client/server-safe module for segmenting factory garment parts
// (Body, Collar, Placket, Sleeves/Color-block Panel, Shoulder Stripe, Sleeve Cuff,
//  Chest Stripe, Logo/Neck Label) via a fixed flat-color semantic mask, then
// auto-aligning the mask bounding box onto the real garment silhouette and snapping
// boundaries to true CIELAB fabric color transitions (zero boxy overlap, pixel-sharp seams).

import {
  deltaE76,
  labToRgb,
  rgbToHex,
  rgbToLab,
  type GarmentLayer,
  type GarmentLayerRole,
  type GarmentSubjectMode,
} from "./studio-phoi-mau-engine";
import type { GarmentStraightenProvider } from "./garment-straighten";

export type SemanticPartKey =
  | "body"
  | "collar"
  | "cuff"
  | "placket"
  | "shoulder_stripe"
  | "panel"
  | "chest_stripe"
  | "logo_tag"
  | "pants_body"
  | "pants_waist"
  | "pants_stripe";

export type GarmentPatternStyle =
  | "ao_co_tru"
  | "ao_co_tron"
  | "bo_co_tru"
  | "bo_co_tron"
  | "quan_le";

export const GARMENT_PATTERN_STYLE_OPTIONS: readonly {
  key: GarmentPatternStyle;
  label: string;
  shortLabel: string;
  subject: GarmentSubjectMode;
  desc: string;
}[] = [
  {
    key: "ao_co_tru",
    label: "Áo Cổ Trụ (Polo)",
    shortLabel: "Áo Cổ Trụ",
    subject: "upper",
    desc: "Tách rõ Bo cổ bẻ, Trụ nút, Bo tay, Dây vai, Mảng phối, Sọc ngực, Logo/Mác cổ",
  },
  {
    key: "ao_co_tron",
    label: "Áo Cổ Tròn (T-Shirt)",
    shortLabel: "Áo Cổ Tròn",
    subject: "upper",
    desc: "Tách Bo cổ tròn khép kín (không bịa trụ), Bo tay, Dây vai/Raglan, Hình in/Tag khóa gốc",
  },
  {
    key: "bo_co_tru",
    label: "Bộ Cổ Trụ (Polo + Quần)",
    shortLabel: "Bộ Cổ Trụ",
    subject: "both",
    desc: "Tách riêng hoàn toàn Áo Cổ Trụ và Quần (Thân quần, Lưng thun, Sọc hông quần)",
  },
  {
    key: "bo_co_tron",
    label: "Bộ Cổ Tròn (Áo tròn + Quần)",
    shortLabel: "Bộ Cổ Tròn",
    subject: "both",
    desc: "Tách riêng hoàn toàn Áo Cổ Tròn và Quần (Thân quần, Lưng thun, Sọc hông quần)",
  },
];

export interface SemanticPartSpec {
  key: SemanticPartKey;
  labelVi: string;
  role: GarmentLayerRole;
  locked: boolean;
  /** Pure saturated reference RGB for the flat semantic segmentation mask */
  rgb: [number, number, number];
  hex: string;
  /** Minimum area fraction of foreground required to create a standalone layer */
  minAreaRatio: number;
}

export const SEMANTIC_PART_PALETTE: readonly SemanticPartSpec[] = [
  {
    key: "body",
    labelVi: "Thân áo chính (Vải chính)",
    role: "body",
    locked: false,
    rgb: [255, 0, 0],
    hex: "#FF0000",
    minAreaRatio: 0.01,
  },
  {
    key: "collar",
    labelVi: "Bo cổ (AI)",
    role: "collar",
    locked: false,
    rgb: [0, 255, 0],
    hex: "#00FF00",
    minAreaRatio: 0.0022,
  },
  {
    key: "cuff",
    labelVi: "Bo tay (AI)",
    role: "cuff",
    locked: false,
    rgb: [0, 0, 255],
    hex: "#0000FF",
    minAreaRatio: 0.0016,
  },
  {
    key: "placket",
    labelVi: "Trụ cổ / Nẹp trụ (AI)",
    role: "trim",
    locked: false,
    rgb: [255, 255, 0],
    hex: "#FFFF00",
    minAreaRatio: 0.0015,
  },
  {
    key: "shoulder_stripe",
    labelVi: "Dây vai / Sọc vai (AI)",
    role: "stripe",
    locked: false,
    rgb: [255, 0, 255],
    hex: "#FF00FF",
    minAreaRatio: 0.0016,
  },
  {
    key: "panel",
    labelVi: "Mảng phối vai / tay / đô (AI)",
    role: "trim",
    locked: false,
    rgb: [0, 255, 255],
    hex: "#00FFFF",
    minAreaRatio: 0.004,
  },
  {
    key: "chest_stripe",
    labelVi: "Sọc ngang ngực / Viền phối (AI)",
    role: "stripe",
    locked: false,
    rgb: [255, 128, 0],
    hex: "#FF8000",
    minAreaRatio: 0.0018,
  },
  {
    key: "logo_tag",
    labelVi: "Logo / Hình in / Mạc cổ / Nút (Khóa gốc)",
    role: "logo",
    locked: true,
    rgb: [128, 0, 255],
    hex: "#8000FF",
    minAreaRatio: 0.0004,
  },
  {
    key: "pants_body",
    labelVi: "Thân quần chính (Vải quần)",
    role: "trim",
    locked: false,
    rgb: [0, 128, 255],
    hex: "#0080FF",
    minAreaRatio: 0.015,
  },
  {
    key: "pants_waist",
    labelVi: "Lưng thun / Dây rút quần (AI)",
    role: "trim",
    locked: false,
    rgb: [128, 255, 0],
    hex: "#80FF00",
    minAreaRatio: 0.0022,
  },
  {
    key: "pants_stripe",
    labelVi: "Sọc hông / Viền lai quần (AI)",
    role: "stripe",
    locked: false,
    rgb: [255, 0, 128],
    hex: "#FF0080",
    minAreaRatio: 0.0018,
  },
];

export function normalizePatternStyle(
  rawStyle: unknown,
  subject: GarmentSubjectMode = "upper"
): GarmentPatternStyle {
  if (
    rawStyle === "ao_co_tru" ||
    rawStyle === "ao_co_tron" ||
    rawStyle === "bo_co_tru" ||
    rawStyle === "bo_co_tron" ||
    rawStyle === "quan_le"
  ) {
    return rawStyle;
  }
  if (subject === "lower") return "quan_le";
  if (subject === "both") return "bo_co_tron";
  return "ao_co_tru";
}

function getAllowedPartIndicesForStyle(style: GarmentPatternStyle): Set<number> {
  const keys = new Set<SemanticPartKey>();
  if (style === "quan_le") {
    keys.add("pants_body");
    keys.add("pants_waist");
    keys.add("pants_stripe");
    keys.add("logo_tag");
  } else {
    keys.add("body");
    keys.add("collar");
    keys.add("cuff");
    keys.add("shoulder_stripe");
    keys.add("panel");
    keys.add("chest_stripe");
    keys.add("logo_tag");
    if (style === "ao_co_tru" || style === "bo_co_tru") {
      keys.add("placket");
    }
    if (style === "bo_co_tru" || style === "bo_co_tron") {
      keys.add("pants_body");
      keys.add("pants_waist");
      keys.add("pants_stripe");
    }
  }
  const set = new Set<number>();
  SEMANTIC_PART_PALETTE.forEach((p, idx) => {
    if (keys.has(p.key)) set.add(idx);
  });
  return set;
}

export interface SegmentGarmentPartsResponse {
  ok: boolean;
  maskDataUrl?: string;
  provider?: GarmentStraightenProvider;
  model?: string;
  durationMs?: number;
  error?: string;
  hint?: string;
}

export interface DecodedSemanticPartMeta {
  key: SemanticPartKey;
  layerId: string;
  pixelCount: number;
  areaRatio: number;
  bboxNorm: { minX: number; maxX: number; minY: number; maxY: number };
  meanRgb: [number, number, number];
}

export interface DecodeSemanticPartsResult {
  layers: GarmentLayer[];
  layerMap: Int16Array;
  partsMeta: DecodedSemanticPartMeta[];
  appliedPartKeys: SemanticPartKey[];
  alignmentOffsetPx: { dx: number; dy: number };
}

export function buildSemanticPartsPrompt(
  subject: GarmentSubjectMode,
  rawPatternStyle?: GarmentPatternStyle
): string {
  const patternStyle = normalizePatternStyle(rawPatternStyle, subject);
  const isSet = patternStyle === "bo_co_tru" || patternStyle === "bo_co_tron";
  const isPolo = patternStyle === "ao_co_tru" || patternStyle === "bo_co_tru";
  const isLowerOnly = patternStyle === "quan_le";

  const garmentTitle =
    patternStyle === "ao_co_tru"
      ? "POLO SHIRT WITH COLLAR & FRONT BUTTON PLACKET (Áo cổ trụ)"
      : patternStyle === "ao_co_tron"
        ? "CREWNECK T-SHIRT (Áo cổ tròn — NO polo collar, NO front placket)"
        : patternStyle === "bo_co_tru"
          ? "TWO-PIECE MATCHING SET: POLO SHIRT WITH COLLAR + SHORTS/PANTS (Bộ cổ trụ)"
          : patternStyle === "bo_co_tron"
            ? "TWO-PIECE MATCHING SET: CREWNECK T-SHIRT + SHORTS/PANTS (Bộ cổ tròn)"
            : "SINGLE SHORTS/PANTS (Quần lẻ)";

  const paletteLines: string[] = [];
  if (!isLowerOnly) {
    paletteLines.push(
      "- #FF0000 (Pure Red): SHIRT main primary fabric body & sleeves (when same base color as torso). STOP strictly at shirt hem and neckline.",
      isPolo
        ? "- #00FF00 (Pure Green): POLO TURN-DOWN COLLAR LEAF & NECKBAND ONLY — follow exact stitched collar seam cleanly, NEVER bleed down into the placket or chest."
        : "- #00FF00 (Pure Green): CREWNECK RIB COLLAR BAND ONLY — narrow circular rib ring hugging the neck opening, strictly separated from shoulder & torso, DO NOT paint chest or inner neck hole.",
      isPolo
        ? "- #FFFF00 (Pure Yellow): POLO FRONT BUTTON PLACKET STRIP ONLY — narrow vertical button strip descending straight from under the collar leaf; keep edges razor vertical with ZERO bleed onto the torso."
        : "- STRICTLY NO #FFFF00 PLACKET: This is a crewneck shirt without a button placket.",
      "- #0000FF (Pure Blue): SLEEVE CUFF RIB BANDS ONLY (narrow rib trim at the left & right sleeve openings; never spill into sleeve body).",
      "- #FF00FF (Pure Magenta): SHOULDER TAPE / RAGLAN SHOULDER STRIPES running smoothly from the neckline down the top of shoulder/sleeve.",
      "- #00FFFF (Pure Cyan): CONTRASTING UPPER YOKE / RAGLAN PANEL / CONTRAST SLEEVES only where fabric color/panel differs clearly from main torso.",
      "- #FF8000 (Pure Orange): HORIZONTAL CHEST STRIPES / PIPING BANDS across the torso (exact sharp stripe edges, never flood background or chest folds).",
      "- #8000FF (Pure Violet): ALL LOCKED PRINTS & HARDWARE — chest graphic prints, embossed/tonal chest typography, chest emblem/logo, woven inner neck size tag, hanging cardboard price tag + lanyard string, and placket buttons. Paint the FULL bounding shape of prints & hangtags cleanly in #8000FF so recoloring the shirt body never stains logos or hangtags."
    );
  } else {
    paletteLines.push(
      "- #0080FF (Azure Blue): PANTS/SHORTS main primary fabric body.",
      "- #80FF00 (Lime Green): Elastic waistband & drawstring area at the top of pants.",
      "- #FF0080 (Hot Rose): Side seam stripes / piping / bottom hem trim on the pants legs.",
      "- #8000FF (Pure Violet): Printed/embroidered pants logos, woven tags, and hangtags."
    );
  }

  if (isSet) {
    paletteLines.push(
      "PANTS SEPARATION (CRITICAL FOR TWO-PIECE SET — NEVER MERGE SHIRT AND PANTS):",
      "- #0080FF (Azure Blue): PANTS/SHORTS main body ONLY (strictly below the shirt hem — NEVER paint shirt pixels in #0080FF).",
      "- #80FF00 (Lime Green): PANTS elastic waistband / drawstring trim.",
      "- #FF0080 (Hot Rose): PANTS side-seam stripes / side trim / leg cuffs."
    );
  }

  return [
    `Convert this ${garmentTitle} photograph into a PIXEL-ALIGNED FLAT SEMANTIC SEGMENTATION MASK for factory apparel CAD patterns.`,
    "CRITICAL GEOMETRY & ZERO-OVERFLOW LOCK:",
    "1) Keep the exact same framing, aspect ratio, silhouette outline, and pixel coordinates — ZERO shift, ZERO rotation, ZERO crop, ZERO invented parts.",
    "2) EVERY garment part MUST use ONE 100% FLAT UNSHADED SOLID COLOR from the exact hex list below with 1-pixel razor-sharp hard boundaries (NO anti-aliased blending between adjacent part colors, NO gradients, NO shadows, NO wrinkles).",
    "3) NEVER cross seam lines or bleed into neighboring parts: collars stay strictly inside stitched collar rib, cuffs strictly inside sleeve rib, stripes strictly inside stripes, and shirt vs pants stay strictly separated.",
    "4) Background outside the garment silhouette MUST stay 100% transparent (alpha = 0) or pure #000000.",
    "EXACT COLOR PALETTE:",
    ...paletteLines,
  ].join(" ");
}

function classifyMaskPixelToPartIndex(
  r: number,
  g: number,
  b: number,
  a: number,
  allowedIndices?: Set<number>
): number {
  if (a < 48) return -1;
  const maxCh = Math.max(r, g, b);
  const minCh = Math.min(r, g, b);
  if (maxCh < 48) return -1;
  // Reject near-white or grey anti-aliased seam fringes
  if (maxCh - minCh < 38 && maxCh > 185) return -1;

  let bestIdx = -1;
  let bestDistSq = Infinity;
  let secondDistSq = Infinity;

  for (let p = 0; p < SEMANTIC_PART_PALETTE.length; p++) {
    if (allowedIndices && !allowedIndices.has(p)) continue;
    const [pr, pg, pb] = SEMANTIC_PART_PALETTE[p].rgb;
    const dr = r - pr;
    const dg = g - pg;
    const db = b - pb;
    const distSq = dr * dr + dg * dg + db * db;
    if (distSq < bestDistSq) {
      secondDistSq = bestDistSq;
      bestDistSq = distSq;
      bestIdx = p;
    } else if (distSq < secondDistSq) {
      secondDistSq = distSq;
    }
  }

  // Strictly reject anti-aliased multi-color blends along seams (e.g. Red+Green becoming muddy olive yellow)
  if (bestDistSq > 112 * 112) return -1;
  if (bestDistSq > 45 * 45 && Math.sqrt(secondDistSq) - Math.sqrt(bestDistSq) < 18) {
    return -1;
  }
  return bestIdx;
}

interface BBox {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

function computeFgBBox(fgMask: Uint8Array, width: number, height: number): BBox | null {
  let minX = width;
  let maxX = -1;
  let minY = height;
  let maxY = -1;
  for (let y = 0; y < height; y++) {
    const rowOff = y * width;
    for (let x = 0; x < width; x++) {
      if (fgMask[rowOff + x] >= 40) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < minX || maxY < minY) return null;
  return { minX, maxX, minY, maxY };
}

function computeMaskColoredBBox(
  maskRgba: Uint8ClampedArray,
  maskW: number,
  maskH: number
): BBox | null {
  let minX = maskW;
  let maxX = -1;
  let minY = maskH;
  let maxY = -1;
  for (let y = 0; y < maskH; y++) {
    const rowOff = y * maskW;
    for (let x = 0; x < maskW; x++) {
      const o = (rowOff + x) * 4;
      if (
        classifyMaskPixelToPartIndex(
          maskRgba[o],
          maskRgba[o + 1],
          maskRgba[o + 2],
          maskRgba[o + 3]
        ) >= 0
      ) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < minX || maxY < minY) return null;
  return { minX, maxX, minY, maxY };
}

/**
 * Decodes an OpenAI flat-color semantic part mask onto the exact source garment pixels:
 * 1. Auto-aligns the AI mask bounding box onto the real garment silhouette (`fgMask`) to cancel
 *    any 2-10px generative shift or slight scale drift.
 * 2. Fills any uncolored edge foreground pixels from their nearest classified neighbor.
 * 3. Runs CIELAB color-boundary snapping (`radius = 6px`) strictly between adjacent parts whose
 *    real fabric colors differ (`deltaE >= 16`) so edges lock 100% onto true fabric seams while
 *    same-color parts (e.g. black collar vs black placket vs black shoulder tape) stay cleanly split.
 * 4. Builds ready-to-use `GarmentLayer[]`, `Int16Array` layerMap, and normalized geometry metadata.
 */
export function decodeAndAlignSemanticPartMap(
  sourceRgba: Uint8ClampedArray,
  fgMask: Uint8Array,
  width: number,
  height: number,
  maskRgba: Uint8ClampedArray,
  maskWidth: number,
  maskHeight: number,
  subjectMode: GarmentSubjectMode = "upper",
  rawPatternStyle?: GarmentPatternStyle
): DecodeSemanticPartsResult {
  const count = width * height;
  const partMap = new Int8Array(count).fill(-1);
  const patternStyle = normalizePatternStyle(rawPatternStyle, subjectMode);
  const allowedIndices = getAllowedPartIndicesForStyle(patternStyle);
  const isSetStyle = patternStyle === "bo_co_tru" || patternStyle === "bo_co_tron";

  const srcBox = computeFgBBox(fgMask, width, height);
  const maskBox = computeMaskColoredBBox(maskRgba, maskWidth, maskHeight);

  if (!srcBox || !maskBox) {
    throw new Error("Không đọc được vùng màu phân tách từ ảnh AI OpenAI.");
  }

  const srcW = Math.max(1, srcBox.maxX - srcBox.minX);
  const srcH = Math.max(1, srcBox.maxY - srcBox.minY);
  const mW = Math.max(1, maskBox.maxX - maskBox.minX);
  const mH = Math.max(1, maskBox.maxY - maskBox.minY);

  const srcCenterX = (srcBox.minX + srcBox.maxX) / 2;
  const srcCenterY = (srcBox.minY + srcBox.maxY) / 2;
  const maskCenterScaledX = (((maskBox.minX + maskBox.maxX) / 2) / Math.max(1, maskWidth)) * width;
  const maskCenterScaledY = (((maskBox.minY + maskBox.maxY) / 2) / Math.max(1, maskHeight)) * height;

  // 1. Pre-classify mask grid once (rejecting blended edge halos & disallowed parts for chosen style)
  const maskPartGrid = new Int8Array(maskWidth * maskHeight);
  for (let i = 0; i < maskWidth * maskHeight; i++) {
    const o = i * 4;
    maskPartGrid[i] = classifyMaskPixelToPartIndex(
      maskRgba[o],
      maskRgba[o + 1],
      maskRgba[o + 2],
      maskRgba[o + 3],
      allowedIndices
    );
  }

  let totalFg = 0;
  for (let y = srcBox.minY; y <= srcBox.maxY; y++) {
    const ty = (y - srcBox.minY) / srcH;
    const my = Math.max(0, Math.min(maskHeight - 1, Math.round(maskBox.minY + ty * mH)));
    const rowOff = y * width;
    const mRowOff = my * maskWidth;
    for (let x = srcBox.minX; x <= srcBox.maxX; x++) {
      const idx = rowOff + x;
      if (fgMask[idx] < 40) continue;
      totalFg++;
      const tx = (x - srcBox.minX) / srcW;
      const mx = Math.max(0, Math.min(maskWidth - 1, Math.round(maskBox.minX + tx * mW)));
      partMap[idx] = maskPartGrid[mRowOff + mx];
    }
  }

  if (totalFg === 0) {
    throw new Error("Không có vùng áo/quần hợp lệ để áp dụng bản đồ phân tách.");
  }

  // 2. Fill any fg pixels that landed on transparent/anti-aliased mask seam via multi-source BFS
  const queue = new Int32Array(count);
  let head = 0;
  let tail = 0;
  for (let i = 0; i < count; i++) {
    if (fgMask[i] >= 40 && partMap[i] >= 0) {
      queue[tail++] = i;
    }
  }
  if (tail === 0) {
    throw new Error("Ảnh phân vùng AI không khớp với vùng áo hiện tại.");
  }

  const dx4 = [1, -1, 0, 0];
  const dy4 = [0, 0, 1, -1];
  while (head < tail) {
    const curr = queue[head++];
    const p = partMap[curr];
    const cx = curr % width;
    const cy = (curr - cx) / width;
    for (let d = 0; d < 4; d++) {
      const nx = cx + dx4[d];
      const ny = cy + dy4[d];
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      const nIdx = ny * width + nx;
      if (fgMask[nIdx] >= 40 && partMap[nIdx] < 0) {
        partMap[nIdx] = p;
        queue[tail++] = nIdx;
      }
    }
  }

  // 3. Drop tiny noise parts below their minimum area threshold by absorbing into neighbor via BFS
  const partCount = SEMANTIC_PART_PALETTE.length;
  const counts = new Int32Array(partCount);
  for (let i = 0; i < count; i++) {
    const p = partMap[i];
    if (p >= 0) counts[p]++;
  }

  const validPart = new Uint8Array(partCount);
  for (let p = 0; p < partCount; p++) {
    const minPx = Math.max(12, Math.round(totalFg * SEMANTIC_PART_PALETTE[p].minAreaRatio));
    if (counts[p] >= minPx) validPart[p] = 1;
  }
  // Ensure at least one valid part exists (fallback to largest part)
  let anyValid = false;
  let largestP = 0;
  for (let p = 0; p < partCount; p++) {
    if (validPart[p]) anyValid = true;
    if (counts[p] > counts[largestP]) largestP = p;
  }
  if (!anyValid) validPart[largestP] = 1;

  head = 0;
  tail = 0;
  for (let i = 0; i < count; i++) {
    const p = partMap[i];
    if (p >= 0 && !validPart[p]) {
      partMap[i] = -1;
    } else if (p >= 0) {
      queue[tail++] = i;
    }
  }
  while (head < tail) {
    const curr = queue[head++];
    const p = partMap[curr];
    const cx = curr % width;
    const cy = (curr - cx) / width;
    for (let d = 0; d < 4; d++) {
      const nx = cx + dx4[d];
      const ny = cy + dy4[d];
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      const nIdx = ny * width + nx;
      if (fgMask[nIdx] >= 40 && partMap[nIdx] < 0) {
        partMap[nIdx] = p;
        queue[tail++] = nIdx;
      }
    }
  }

  // 4. Compute real CIELAB fabric color per pixel & interior mean color per semantic part
  const labBuf = new Float32Array(count * 3);
  const sumL = new Float64Array(partCount);
  const sumA = new Float64Array(partCount);
  const sumB = new Float64Array(partCount);
  const coreN = new Int32Array(partCount);

  // Mark pixels that sit strictly inside a part (not on a part-to-part boundary) for pure color sampling
  const isBoundary = new Uint8Array(count);
  for (let y = srcBox.minY; y <= srcBox.maxY; y++) {
    const rowOff = y * width;
    for (let x = srcBox.minX; x <= srcBox.maxX; x++) {
      const idx = rowOff + x;
      const p = partMap[idx];
      if (p < 0) continue;
      const o = idx * 4;
      const [L, a, b] = rgbToLab(sourceRgba[o], sourceRgba[o + 1], sourceRgba[o + 2]);
      const lo = idx * 3;
      labBuf[lo] = L;
      labBuf[lo + 1] = a;
      labBuf[lo + 2] = b;

      let touchesOther = false;
      for (let d = 0; d < 4; d++) {
        const nx = x + dx4[d];
        const ny = y + dy4[d];
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
        const np = partMap[ny * width + nx];
        if (np >= 0 && np !== p) {
          touchesOther = true;
          break;
        }
      }
      if (touchesOther) {
        isBoundary[idx] = 1;
      } else {
        sumL[p] += L;
        sumA[p] += a;
        sumB[p] += b;
        coreN[p]++;
      }
    }
  }

  // Fallback to all pixels of part if a thin stripe had no strictly interior pixels
  for (let i = 0; i < count; i++) {
    const p = partMap[i];
    if (p >= 0 && coreN[p] === 0) {
      const lo = i * 3;
      sumL[p] += labBuf[lo];
      sumA[p] += labBuf[lo + 1];
      sumB[p] += labBuf[lo + 2];
    }
  }

  const partLabs: [number, number, number][] = [];
  for (let p = 0; p < partCount; p++) {
    const n = coreN[p] > 0 ? coreN[p] : counts[p];
    if (n > 0) {
      partLabs.push([sumL[p] / n, sumA[p] / n, sumB[p] / n]);
    } else {
      partLabs.push([50, 0, 0]);
    }
  }

  // 5. Tight CIELAB Color-Boundary Edge-Snap (radius = 5px) strictly between clearly contrasting fabric colors
  // Tighter snap avoids dark crease/shadow folds pulling trims or panels outward ("không cắt thừa")
  const SNAP_RADIUS = 5;
  const CONTRAST_DELTA_E = 18;
  const distToBoundary = new Int8Array(count).fill(-1);
  const borderAltPart = new Int8Array(count).fill(-1);
  head = 0;
  tail = 0;

  for (let y = srcBox.minY; y <= srcBox.maxY; y++) {
    const rowOff = y * width;
    for (let x = srcBox.minX; x <= srcBox.maxX; x++) {
      const idx = rowOff + x;
      if (!isBoundary[idx]) continue;
      const p = partMap[idx];
      // Find a contrasting neighbor part across the boundary
      let alt = -1;
      let bestDelta = CONTRAST_DELTA_E;
      for (let d = 0; d < 4; d++) {
        const nx = x + dx4[d];
        const ny = y + dy4[d];
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
        const np = partMap[ny * width + nx];
        if (np >= 0 && np !== p) {
          const de = deltaE76(partLabs[p], partLabs[np]);
          if (de >= bestDelta) {
            bestDelta = de;
            alt = np;
          }
        }
      }
      if (alt >= 0) {
        distToBoundary[idx] = 0;
        borderAltPart[idx] = alt;
        queue[tail++] = idx;
      }
    }
  }

  while (head < tail) {
    const curr = queue[head++];
    const dist = distToBoundary[curr];
    if (dist >= SNAP_RADIUS) continue;
    const alt = borderAltPart[curr];
    const currP = partMap[curr];
    const cx = curr % width;
    const cy = (curr - cx) / width;

    for (let d = 0; d < 4; d++) {
      const nx = cx + dx4[d];
      const ny = cy + dy4[d];
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      const nIdx = ny * width + nx;
      if (distToBoundary[nIdx] >= 0 || fgMask[nIdx] < 40) continue;
      const np = partMap[nIdx];
      if (np === currP) {
        distToBoundary[nIdx] = dist + 1;
        borderAltPart[nIdx] = alt;
        queue[tail++] = nIdx;
      }
    }
  }

  const snapped = new Int8Array(partMap);
  for (let i = 0; i < count; i++) {
    if (distToBoundary[i] < 0) continue;
    const p = partMap[i];
    const alt = borderAltPart[i];
    if (p < 0 || alt < 0) continue;
    const lo = i * 3;
    const pxLab: [number, number, number] = [labBuf[lo], labBuf[lo + 1], labBuf[lo + 2]];
    const dSelf = deltaE76(pxLab, partLabs[p]);
    const dAlt = deltaE76(pxLab, partLabs[alt]);
    // Require strong unmistakable match so shadow creases inside body never expand contrasting panels
    if (dAlt + 6.0 < dSelf && dAlt < dSelf * 0.72) {
      snapped[i] = alt;
    }
  }

  // 5.5. Anatomical Zone Guardrails per Garment Pattern Style ("phân biệt rõ & không cắt thừa")
  // Strips stray collar/placket pixels outside their anatomical zones and keeps shirt vs pants cleanly separated in Sets
  const partIdxByKey = new Map<SemanticPartKey, number>();
  SEMANTIC_PART_PALETTE.forEach((spec, idx) => partIdxByKey.set(spec.key, idx));
  const collarIdxP = partIdxByKey.get("collar") ?? -1;
  const placketIdxP = partIdxByKey.get("placket") ?? -1;
  const pantsBodyIdxP = partIdxByKey.get("pants_body") ?? -1;
  const pantsWaistIdxP = partIdxByKey.get("pants_waist") ?? -1;
  const pantsStripeIdxP = partIdxByKey.get("pants_stripe") ?? -1;
  const shirtBodyIdxP = partIdxByKey.get("body") ?? 0;

  let splitY = Math.round(srcBox.minY + srcH * 0.56);
  if (isSetStyle) {
    // Detect horizontal transition row where pants pixels overtake upper shirt pixels
    let bestSplitY = splitY;
    let bestScore = -1;
    for (let y = Math.floor(srcBox.minY + srcH * 0.40); y <= Math.floor(srcBox.minY + srcH * 0.68); y++) {
      const rowOff = y * width;
      let upperCnt = 0;
      let pantsCnt = 0;
      for (let x = srcBox.minX; x <= srcBox.maxX; x++) {
        const p = snapped[rowOff + x];
        if (p === shirtBodyIdxP) upperCnt++;
        else if (p === pantsBodyIdxP || p === pantsWaistIdxP || p === pantsStripeIdxP) pantsCnt++;
      }
      if (pantsCnt > upperCnt && bestScore < 0) {
        bestSplitY = y;
        bestScore = pantsCnt;
        break;
      }
    }
    splitY = bestSplitY;
  }

  let cleanedZoneOverflow = false;
  const collarMaxYNorm = isSetStyle ? 0.21 : 0.34;
  const placketMaxYNorm = isSetStyle ? 0.33 : 0.50;
  for (let y = srcBox.minY; y <= srcBox.maxY; y++) {
    const rowOff = y * width;
    const yNorm = (y - srcBox.minY) / srcH;
    for (let x = srcBox.minX; x <= srcBox.maxX; x++) {
      const idx = rowOff + x;
      const p = snapped[idx];
      if (p < 0) continue;
      const xNorm = (x - srcBox.minX) / srcW;
      const xCenterDist = Math.abs(xNorm - 0.5);

      if (p === collarIdxP && (yNorm > collarMaxYNorm || xCenterDist > 0.25)) {
        snapped[idx] = -1;
        cleanedZoneOverflow = true;
      } else if (
        p === placketIdxP &&
        (yNorm > placketMaxYNorm || xCenterDist > 0.13)
      ) {
        snapped[idx] = -1;
        cleanedZoneOverflow = true;
      } else if (isSetStyle) {
        const isPantsPart = p === pantsBodyIdxP || p === pantsWaistIdxP || p === pantsStripeIdxP;
        if (isPantsPart && y < splitY - 6) {
          snapped[idx] = -1;
          cleanedZoneOverflow = true;
        } else if (!isPantsPart && p !== partIdxByKey.get("logo_tag") && y > splitY + 8) {
          snapped[idx] = -1;
          cleanedZoneOverflow = true;
        }
      }
    }
  }

  if (cleanedZoneOverflow) {
    head = 0;
    tail = 0;
    for (let i = 0; i < count; i++) {
      if (fgMask[i] >= 40 && snapped[i] >= 0) queue[tail++] = i;
    }
    while (head < tail) {
      const curr = queue[head++];
      const p = snapped[curr];
      const cx = curr % width;
      const cy = (curr - cx) / width;
      for (let d = 0; d < 4; d++) {
        const nx = cx + dx4[d];
        const ny = cy + dy4[d];
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
        const nIdx = ny * width + nx;
        if (fgMask[nIdx] >= 40 && snapped[nIdx] < 0) {
          snapped[nIdx] = p;
          queue[tail++] = nIdx;
        }
      }
    }
  }

  // 6. Heal disconnected seam islands & torn slivers ("liền lạc")
  // Paired symmetric parts (cuff, shoulder_stripe, chest_stripe, logo_tag) keep genuine separated pairs
  // while tiny ragged slivers (< 10% of largest component of that part) are absorbed by surrounding part.
  // Single contiguous parts (body, collar, placket, panel) absorb disconnected shards < 18% of main component.
  const PAIRED_SYMMETRIC_KEYS = new Set<SemanticPartKey>([
    "cuff",
    "shoulder_stripe",
    "chest_stripe",
    "logo_tag",
  ]);
  const visitedCC = new Uint8Array(count);
  const compQueue = new Int32Array(count);
  const dropMask = new Uint8Array(count);

  for (let p = 0; p < partCount; p++) {
    const partKey = SEMANTIC_PART_PALETTE[p].key;
    const isPaired = PAIRED_SYMMETRIC_KEYS.has(partKey);
    const comps: { pixels: number[]; borderVote: Int32Array }[] = [];

    for (let y = srcBox.minY; y <= srcBox.maxY; y++) {
      const rowOff = y * width;
      for (let x = srcBox.minX; x <= srcBox.maxX; x++) {
        const startIdx = rowOff + x;
        if (snapped[startIdx] !== p || visitedCC[startIdx]) continue;
        visitedCC[startIdx] = 1;
        let qHead = 0;
        let qTail = 0;
        compQueue[qTail++] = startIdx;
        const pixels: number[] = [];
        const borderVote = new Int32Array(partCount);

        while (qHead < qTail) {
          const curr = compQueue[qHead++];
          pixels.push(curr);
          const cx = curr % width;
          const cy = (curr - cx) / width;
          for (let d = 0; d < 4; d++) {
            const nx = cx + dx4[d];
            const ny = cy + dy4[d];
            if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
            const nIdx = ny * width + nx;
            if (fgMask[nIdx] < 40) continue;
            const np = snapped[nIdx];
            if (np === p) {
              if (!visitedCC[nIdx]) {
                visitedCC[nIdx] = 1;
                compQueue[qTail++] = nIdx;
              }
            } else if (np >= 0) {
              borderVote[np]++;
            }
          }
        }
        comps.push({ pixels, borderVote });
      }
    }

    if (comps.length <= 1) continue;
    let maxLen = 0;
    for (const c of comps) {
      if (c.pixels.length > maxLen) maxLen = c.pixels.length;
    }
    const maxShardRatio = isPaired ? 0.1 : 0.18;
    const minKeepPx = Math.max(
      14,
      Math.round(Math.min(maxLen * maxShardRatio, totalFg * (isPaired ? 0.0035 : 0.007)))
    );

    for (const c of comps) {
      if (c.pixels.length === maxLen || c.pixels.length >= minKeepPx) continue;
      // Only absorb if genuinely surrounded by another valid neighbor part
      let bestNeighbor = -1;
      let bestVotes = 0;
      for (let np = 0; np < partCount; np++) {
        if (np !== p && c.borderVote[np] > bestVotes) {
          bestVotes = c.borderVote[np];
          bestNeighbor = np;
        }
      }
      if (bestNeighbor >= 0 && bestVotes > 0) {
        for (const pxIdx of c.pixels) {
          dropMask[pxIdx] = 1;
        }
      }
    }
  }

  head = 0;
  tail = 0;
  for (let i = 0; i < count; i++) {
    if (dropMask[i]) {
      snapped[i] = -1;
    } else if (snapped[i] >= 0 && fgMask[i] >= 40) {
      queue[tail++] = i;
    }
  }
  while (head < tail) {
    const curr = queue[head++];
    const p = snapped[curr];
    const cx = curr % width;
    const cy = (curr - cx) / width;
    for (let d = 0; d < 4; d++) {
      const nx = cx + dx4[d];
      const ny = cy + dy4[d];
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      const nIdx = ny * width + nx;
      if (fgMask[nIdx] >= 40 && snapped[nIdx] < 0) {
        snapped[nIdx] = p;
        queue[tail++] = nIdx;
      }
    }
  }

  // 7. 2-pass morphological seam & pinhole polish (fills trapped boundary holes & smooths jagged seam steps)
  let workPartMap: Int8Array = new Int8Array(snapped);
  const vote = new Int16Array(partCount);
  for (let pass = 0; pass < 2; pass++) {
    const nextPass = new Int8Array(workPartMap);
    for (let y = Math.max(1, srcBox.minY); y < Math.min(height - 1, srcBox.maxY); y++) {
      const rowOff = y * width;
      for (let x = Math.max(1, srcBox.minX); x < Math.min(width - 1, srcBox.maxX); x++) {
        const idx = rowOff + x;
        const p = workPartMap[idx];
        if (p < 0) continue;
        // Never blur thin chest_stripe/logo_tag/shoulder_stripe interior details if they already form strong lines
        const keepThin =
          SEMANTIC_PART_PALETTE[p].key === "logo_tag" ||
          SEMANTIC_PART_PALETTE[p].key === "shoulder_stripe";
        let sameCnt = 0;
        vote.fill(0);
        for (let ky = -1; ky <= 1; ky++) {
          for (let kx = -1; kx <= 1; kx++) {
            if (kx === 0 && ky === 0) continue;
            const np = workPartMap[(y + ky) * width + (x + kx)];
            if (np >= 0) {
              vote[np]++;
              if (np === p) sameCnt++;
            }
          }
        }
        const maxSameToReplace = keepThin ? 1 : 2;
        if (sameCnt > maxSameToReplace) continue;
        let win = p;
        let winCnt = 0;
        for (let c = 0; c < partCount; c++) {
          if (c !== p && vote[c] > winCnt) {
            winCnt = vote[c];
            win = c;
          }
        }
        if (winCnt >= 5 || (sameCnt <= 1 && winCnt > 0)) {
          nextPass[idx] = win;
        }
      }
    }
    workPartMap = nextPass;
  }
  const finalPartMap = workPartMap;

  // 7. Build final GarmentLayer[] (index 0 is ALWAYS body) + Int16Array layerMap + geometry metadata
  const finalCounts = new Int32Array(partCount);
  const finalSumL = new Float64Array(partCount);
  const finalSumA = new Float64Array(partCount);
  const finalSumB = new Float64Array(partCount);
  const pMinX = new Int32Array(partCount).fill(width);
  const pMaxX = new Int32Array(partCount).fill(-1);
  const pMinY = new Int32Array(partCount).fill(height);
  const pMaxY = new Int32Array(partCount).fill(-1);

  for (let y = srcBox.minY; y <= srcBox.maxY; y++) {
    const rowOff = y * width;
    for (let x = srcBox.minX; x <= srcBox.maxX; x++) {
      const idx = rowOff + x;
      const p = finalPartMap[idx];
      if (p < 0) continue;
      finalCounts[p]++;
      const lo = idx * 3;
      finalSumL[p] += labBuf[lo];
      finalSumA[p] += labBuf[lo + 1];
      finalSumB[p] += labBuf[lo + 2];
      if (x < pMinX[p]) pMinX[p] = x;
      if (x > pMaxX[p]) pMaxX[p] = x;
      if (y < pMinY[p]) pMinY[p] = y;
      if (y > pMaxY[p]) pMaxY[p] = y;
    }
  }

  // If shirt body (index 0) was somehow absent (e.g. Pants-only), promote the largest valid part to layer index 0
  let bodyPartIdx = 0;
  if (finalCounts[0] === 0) {
    for (let p = 1; p < partCount; p++) {
      if (finalCounts[p] > finalCounts[bodyPartIdx]) bodyPartIdx = p;
    }
  }

  const orderedParts: number[] = [bodyPartIdx];
  for (let p = 0; p < partCount; p++) {
    if (p !== bodyPartIdx && finalCounts[p] > 0) {
      orderedParts.push(p);
    }
  }

  const partToLayerIdx = new Int16Array(partCount).fill(-1);
  const layers: GarmentLayer[] = [];
  const partsMeta: DecodedSemanticPartMeta[] = [];
  const appliedPartKeys: SemanticPartKey[] = [];

  for (let li = 0; li < orderedParts.length; li++) {
    const p = orderedParts[li];
    const spec = SEMANTIC_PART_PALETTE[p];
    partToLayerIdx[p] = li;
    const n = Math.max(1, finalCounts[p]);
    const avgLab: [number, number, number] = [
      finalSumL[p] / n,
      finalSumA[p] / n,
      finalSumB[p] / n,
    ];
    const [pr, pg, pb] = labToRgb(avgLab[0], avgLab[1], avgLab[2]);
    const isPrimaryLayer = li === 0;
    const isBodyLayer = spec.key === "body";
    const layerId = isPrimaryLayer ? "layer-body" : `layer-ai-${spec.key}`;
    const primaryLabel =
      patternStyle === "quan_le"
        ? "Quần (Vải chính)"
        : isSetStyle
          ? "Thân áo chính (Vải áo)"
          : "Thân chính (Vải chính)";

    layers.push({
      id: layerId,
      name: isPrimaryLayer ? primaryLabel : spec.labelVi,
      role: isPrimaryLayer ? "body" : spec.role,
      locked: isPrimaryLayer ? false : spec.locked,
      visible: true,
      previewColor: rgbToHex(pr, pg, pb),
      originalLab: avgLab,
      pixelCount: finalCounts[p],
    });

    partsMeta.push({
      key: isBodyLayer ? "body" : spec.key,
      layerId,
      pixelCount: finalCounts[p],
      areaRatio: finalCounts[p] / Math.max(1, totalFg),
      bboxNorm: {
        minX: (pMinX[p] - srcBox.minX) / srcW,
        maxX: (pMaxX[p] - srcBox.minX) / srcW,
        minY: (pMinY[p] - srcBox.minY) / srcH,
        maxY: (pMaxY[p] - srcBox.minY) / srcH,
      },
      meanRgb: [pr, pg, pb],
    });

    appliedPartKeys.push(isPrimaryLayer && isBodyLayer ? "body" : spec.key);
  }

  const layerMap = new Int16Array(count).fill(-1);
  for (let i = 0; i < count; i++) {
    const p = finalPartMap[i];
    if (p >= 0 && partToLayerIdx[p] >= 0) {
      layerMap[i] = partToLayerIdx[p];
    }
  }

  return {
    layers,
    layerMap,
    partsMeta,
    appliedPartKeys,
    alignmentOffsetPx: {
      dx: Math.round(maskCenterScaledX - srcCenterX),
      dy: Math.round(maskCenterScaledY - srcCenterY),
    },
  };
}
