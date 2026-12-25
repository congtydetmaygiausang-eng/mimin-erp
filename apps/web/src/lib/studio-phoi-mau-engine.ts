// ============================================================
// STUDIO PHỐI MÀU KHO VẢI — PURE 2.5D & VECTOR ENGINE
// Không phụ thuộc DOM để chạy được cả trong Browser Worker & Node test.
// Bao gồm:
//  1. Hệ màu CIE L*a*b* (D65) & khoảng cách màu Delta-E76
//  2. Tách nền tự động biên đa mẫu + Sobel edge barrier + làm mượt mép 1px
//  3. Chọn vùng 1 chạm (liền kề / cùng màu toàn áo) & cọ vẽ layer
//  4. Tự động phân tách Layer chi tiết (K-Means++ deterministic + anatomy naming)
//  5. Đổi màu 2.5D giữ nguyên khối nếp vải / ánh sáng / gân bo + vân vải
//  6. Truy vết viền vector (Marching Squares + Douglas-Peucker + Chaikin) -> SVG CorelDRAW
// ============================================================

export type GarmentLayerRole =
  | "body"
  | "collar"
  | "cuff"
  | "stripe"
  | "trim"
  | "logo"
  | "tag"
  | "custom";

export interface GarmentLayer {
  id: string;
  name: string;
  role: GarmentLayerRole;
  locked: boolean;
  visible: boolean;
  previewColor: string;
  originalLab: [number, number, number];
  pixelCount: number;
}

export type FabricWeaveType = "none" | "cotton" | "pique" | "poly";

export interface ColorwaySlot {
  id: string;
  title: string;
  assignments: Record<string, string>;
}

export interface RemoveBackgroundOptions {
  tolerance?: number;
  edgeSensitivity?: number;
  feather?: boolean;
}

export interface MagicSelectOptions {
  tolerance?: number;
  contiguous?: boolean;
  edgeBarrier?: number;
}

export type GarmentSubjectMode = "upper" | "lower" | "both";

export interface AutoSegmentOptions {
  maxClusters?: number;
  subjectMode?: GarmentSubjectMode;
  subjectZones?: {
    upperMask?: Uint8Array | null;
    lowerMask?: Uint8Array | null;
  };
}

export interface RefineSubjectMaskOptions {
  minComponentRatio?: number;
  fillMaxHoleRatio?: number;
  feather?: boolean;
  preserveSoftAlpha?: boolean;
  sourceRgba?: Uint8ClampedArray;
}

export interface SnapMaskEdgesOptions {
  bandRadius?: number;
  preserveSoftAlpha?: boolean;
  maxBgDist?: number;
  minBgContrast?: number;
}

export interface NormalizedCropRect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  shouldCrop: boolean;
}

/**
 * Tính khung cắt HD sát quanh chủ thể áo/quần (+ padRatio viền an toàn)
 * để khi crop từ ảnh gốc 2048px -> 960px, chiếc áo có độ phân giải nét gấp 6–12x.
 */
export function computeGarmentCropBox(
  mask: Uint8Array,
  width: number,
  height: number,
  padRatio = 0.06
): NormalizedCropRect {
  let minX = width;
  let maxX = -1;
  let minY = height;
  let maxY = -1;

  for (let y = 0; y < height; y++) {
    const rowOff = y * width;
    for (let x = 0; x < width; x++) {
      if (mask[rowOff + x] >= 128) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY || width <= 0 || height <= 0) {
    return { x0: 0, y0: 0, x1: 1, y1: 1, shouldCrop: false };
  }

  const bw = maxX - minX + 1;
  const bh = maxY - minY + 1;
  const shouldCrop = bw / width < 0.78 || bh / height < 0.78;
  const padX = Math.max(8, Math.round(bw * padRatio));
  const padY = Math.max(8, Math.round(bh * padRatio));

  const cx0 = clamp(minX - padX, 0, width);
  const cy0 = clamp(minY - padY, 0, height);
  const cx1 = clamp(maxX + 1 + padX, cx0 + 1, width);
  const cy1 = clamp(maxY + 1 + padY, cy0 + 1, height);

  return {
    x0: cx0 / width,
    y0: cy0 / height,
    x1: cx1 / width,
    y1: cy1 / height,
    shouldCrop,
  };
}

/**
 * Cắt & phóng nội suy song tuyến mặt nạ từ khung toàn cảnh về đúng khung HD áo/quần.
 */
export function cropAndResampleMask(
  srcMask: Uint8Array,
  srcWidth: number,
  srcHeight: number,
  crop: NormalizedCropRect,
  targetWidth: number,
  targetHeight: number,
  binarize = true
): Uint8Array {
  const out = new Uint8Array(targetWidth * targetHeight);
  if (srcWidth <= 0 || srcHeight <= 0 || srcMask.length !== srcWidth * srcHeight) {
    return out;
  }

  const cx0 = crop.x0 * srcWidth;
  const cy0 = crop.y0 * srcHeight;
  const cw = Math.max(1, (crop.x1 - crop.x0) * srcWidth);
  const ch = Math.max(1, (crop.y1 - crop.y0) * srcHeight);

  for (let y = 0; y < targetHeight; y++) {
    const sy = cy0 + ((y + 0.5) * ch) / targetHeight - 0.5;
    const y0 = Math.max(0, Math.min(srcHeight - 1, Math.floor(sy)));
    const y1 = Math.max(0, Math.min(srcHeight - 1, y0 + 1));
    const fy = Math.max(0, sy - y0);

    for (let x = 0; x < targetWidth; x++) {
      const sx = cx0 + ((x + 0.5) * cw) / targetWidth - 0.5;
      const x0 = Math.max(0, Math.min(srcWidth - 1, Math.floor(sx)));
      const x1 = Math.max(0, Math.min(srcWidth - 1, x0 + 1));
      const fx = Math.max(0, sx - x0);

      const v00 = srcMask[y0 * srcWidth + x0];
      const v10 = srcMask[y0 * srcWidth + x1];
      const v01 = srcMask[y1 * srcWidth + x0];
      const v11 = srcMask[y1 * srcWidth + x1];

      const top = v00 * (1 - fx) + v10 * fx;
      const bot = v01 * (1 - fx) + v11 * fx;
      const val = top * (1 - fy) + bot * fy;
      out[y * targetWidth + x] = binarize
        ? val >= 128
          ? 255
          : 0
        : clampByte(val);
    }
  }
  return out;
}

export interface RecolorOptions {
  shadingStrength?: number;
  weave?: FabricWeaveType;
  weaveIntensity?: number;
  backgroundHex?: string | null;
}

export interface ExportSvgOptions {
  title?: string;
  widthMm?: number;
  includeShadingDataUrl?: string;
  simplifyEpsilon?: number;
  smoothPasses?: number;
}

const D65_X = 0.95047;
const D65_Y = 1.0;
const D65_Z = 1.08883;
const EPS = 216 / 24389;
const KAPPA = 24389 / 27;

function clampByte(n: number): number {
  if (n <= 0) return 0;
  if (n >= 255) return 255;
  return Math.round(n);
}

function clamp(n: number, min: number, max: number): number {
  return n < min ? min : n > max ? max : n;
}

// ---------- 1. COLOR SPACE (sRGB <-> CIE L*a*b*) ----------

export function hexToRgb(hex: string): [number, number, number] {
  const clean = (hex || "").trim().replace(/^#/, "");
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    return [
      parseInt(clean[0] + clean[0], 16),
      parseInt(clean[1] + clean[1], 16),
      parseInt(clean[2] + clean[2], 16),
    ];
  }
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16),
    ];
  }
  return [244, 245, 247];
}

export function rgbToHex(r: number, g: number, b: number): string {
  const toH = (v: number) => clampByte(v).toString(16).padStart(2, "0").toUpperCase();
  return `#${toH(r)}${toH(g)}${toH(b)}`;
}

function srgbToLinear(c: number): number {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}

function linearToSrgb(v: number): number {
  const clamped = clamp(v, 0, 1);
  const s = clamped <= 0.0031308 ? clamped * 12.92 : 1.055 * Math.pow(clamped, 1 / 2.4) - 0.055;
  return clampByte(s * 255);
}

function fLab(t: number): number {
  return t > EPS ? Math.cbrt(t) : (KAPPA * t + 16) / 116;
}

function fLabInv(t: number): number {
  const t3 = t * t * t;
  return t3 > EPS ? t3 : (116 * t - 16) / KAPPA;
}

export function rgbToLab(r: number, g: number, b: number): [number, number, number] {
  const lr = srgbToLinear(r);
  const lg = srgbToLinear(g);
  const lb = srgbToLinear(b);

  const x = (0.4124564 * lr + 0.3575761 * lg + 0.1804375 * lb) / D65_X;
  const y = (0.2126729 * lr + 0.7151522 * lg + 0.072175 * lb) / D65_Y;
  const z = (0.0193339 * lr + 0.119192 * lg + 0.9503041 * lb) / D65_Z;

  const fx = fLab(x);
  const fy = fLab(y);
  const fz = fLab(z);

  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

export function labToRgb(L: number, a: number, b: number): [number, number, number] {
  const fy = (L + 16) / 116;
  const fx = a / 500 + fy;
  const fz = fy - b / 200;

  const x = D65_X * fLabInv(fx);
  const y = D65_Y * fLabInv(fy);
  const z = D65_Z * fLabInv(fz);

  const lr = 3.2404542 * x - 1.5371385 * y - 0.4985314 * z;
  const lg = -0.969266 * x + 1.8760108 * y + 0.041556 * z;
  const lb = 0.0556434 * x - 0.2040259 * y + 1.0572252 * z;

  return [linearToSrgb(lr), linearToSrgb(lg), linearToSrgb(lb)];
}

export function deltaE76(
  lab1: [number, number, number],
  lab2: [number, number, number]
): number {
  const dL = lab1[0] - lab2[0];
  const da = lab1[1] - lab2[1];
  const db = lab1[2] - lab2[2];
  return Math.sqrt(dL * dL + da * da + db * db);
}

function buildLabBuffer(rgba: Uint8ClampedArray, count: number): Float32Array {
  const lab = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const o = i * 4;
    const [L, a, b] = rgbToLab(rgba[o], rgba[o + 1], rgba[o + 2]);
    const lo = i * 3;
    lab[lo] = L;
    lab[lo + 1] = a;
    lab[lo + 2] = b;
  }
  return lab;
}

function computeSobelGradient(
  labBuf: Float32Array,
  width: number,
  height: number
): Float32Array {
  const grad = new Float32Array(width * height);
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const idx = (yy: number, xx: number) => (yy * width + xx) * 3;
      const tl = labBuf[idx(y - 1, x - 1)];
      const tc = labBuf[idx(y - 1, x)];
      const tr = labBuf[idx(y - 1, x + 1)];
      const ml = labBuf[idx(y, x - 1)];
      const mr = labBuf[idx(y, x + 1)];
      const bl = labBuf[idx(y + 1, x - 1)];
      const bc = labBuf[idx(y + 1, x)];
      const br = labBuf[idx(y + 1, x + 1)];

      const gx = -tl + tr - 2 * ml + 2 * mr - bl + br;
      const gy = -tl - 2 * tc - tr + bl + 2 * bc + br;
      grad[y * width + x] = Math.sqrt(gx * gx + gy * gy) * 0.25;
    }
  }
  return grad;
}

function labDistAt(
  labBuf: Float32Array,
  idx: number,
  ref: [number, number, number]
): number {
  const o = idx * 3;
  const dL = labBuf[o] - ref[0];
  const da = labBuf[o + 1] - ref[1];
  const db = labBuf[o + 2] - ref[2];
  return Math.sqrt(dL * dL + da * da + db * db);
}

function labStepDist(labBuf: Float32Array, i1: number, i2: number): number {
  const o1 = i1 * 3;
  const o2 = i2 * 3;
  const dL = labBuf[o1] - labBuf[o2];
  const da = labBuf[o1 + 1] - labBuf[o2 + 1];
  const db = labBuf[o1 + 2] - labBuf[o2 + 2];
  return Math.sqrt(dL * dL + da * da + db * db);
}

// ---------- 2. SMART BACKGROUND REMOVAL ----------

function clusterBorderSeeds(
  labBuf: Float32Array,
  width: number,
  height: number,
  maxSeeds: number
): [number, number, number][] {
  const borderSamples: [number, number, number][] = [];
  const strip = Math.min(3, Math.max(1, Math.floor(Math.min(width, height) / 40)));
  const stride = Math.max(1, Math.floor((width + height) / 140));

  for (let x = 0; x < width; x += stride) {
    for (let s = 0; s < strip; s++) {
      const top = (s * width + x) * 3;
      borderSamples.push([labBuf[top], labBuf[top + 1], labBuf[top + 2]]);
      const bot = ((height - 1 - s) * width + x) * 3;
      borderSamples.push([labBuf[bot], labBuf[bot + 1], labBuf[bot + 2]]);
    }
  }
  for (let y = 0; y < height; y += stride) {
    for (let s = 0; s < strip; s++) {
      const left = (y * width + s) * 3;
      borderSamples.push([labBuf[left], labBuf[left + 1], labBuf[left + 2]]);
      const right = (y * width + (width - 1 - s)) * 3;
      borderSamples.push([labBuf[right], labBuf[right + 1], labBuf[right + 2]]);
    }
  }

  if (borderSamples.length === 0) return [[100, 0, 0]];

  // Greedy seed clustering by Delta-E >= 10, keeping top clusters by count
  const clusters: { sumL: number; sumA: number; sumB: number; count: number; center: [number, number, number] }[] = [];
  for (const smp of borderSamples) {
    let best = -1;
    let bestD = Infinity;
    for (let c = 0; c < clusters.length; c++) {
      const d = deltaE76(smp, clusters[c].center);
      if (d < bestD) {
        bestD = d;
        best = c;
      }
    }
    if (best >= 0 && bestD < 11) {
      const cl = clusters[best];
      cl.sumL += smp[0];
      cl.sumA += smp[1];
      cl.sumB += smp[2];
      cl.count += 1;
      cl.center = [cl.sumL / cl.count, cl.sumA / cl.count, cl.sumB / cl.count];
    } else if (clusters.length < 18) {
      clusters.push({
        sumL: smp[0],
        sumA: smp[1],
        sumB: smp[2],
        count: 1,
        center: [smp[0], smp[1], smp[2]],
      });
    }
  }

  clusters.sort((a, b) => b.count - a.count);
  return clusters.slice(0, maxSeeds).map((c) => c.center);
}

// ---------- 2. SMART BACKGROUND REMOVAL & GARMENT SUBJECT REFINEMENT ----------

function applyEdgeFeather(mask: Uint8Array, width: number, height: number): Uint8Array {
  const feathered = new Uint8Array(mask);
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const idx = y * width + x;
      if (mask[idx] === 0) continue;
      let bgAdj = 0;
      for (let ky = -1; ky <= 1; ky++) {
        for (let kx = -1; kx <= 1; kx++) {
          if (kx === 0 && ky === 0) continue;
          if (mask[(y + ky) * width + (x + kx)] === 0) bgAdj++;
        }
      }
      if (bgAdj >= 3) feathered[idx] = 175;
      else if (bgAdj >= 1) feathered[idx] = 225;
    }
  }
  return feathered;
}

/**
 * Tinh lọc mặt nạ chủ thể Áo / Quần:
 *  - Step A: Loại bỏ các mảnh vụn nhỏ ngoài rìa (< minComponentRatio so với mảnh lớn nhất)
 *  - Step B: Lấp kín lỗ hổng bên trong áo/quần (logo, mạc cổ, thẻ tag...) <= fillMaxHoleRatio
 *  - Step C: Làm mượt biên 1px khử răng cưa
 */
export function refineGarmentSubjectMask(
  rawMask: Uint8Array,
  width: number,
  height: number,
  options?: RefineSubjectMaskOptions
): Uint8Array {
  const count = width * height;
  const minComponentRatio = clamp(options?.minComponentRatio ?? 0.12, 0.01, 0.9);
  const fillMaxHoleRatio = clamp(options?.fillMaxHoleRatio ?? 0.08, 0, 0.5);
  const feather = options?.feather !== false;
  const preserveSoftAlpha = Boolean(options?.preserveSoftAlpha);

  const bin = new Uint8Array(count);
  for (let i = 0; i < count; i++) {
    bin[i] = rawMask[i] >= 96 ? 1 : 0;
  }

  // Step A: 4-connected component labeling on foreground
  const labels = new Int32Array(count);
  const compSizes: number[] = [0];
  const queue = new Int32Array(count);
  const dx = [1, -1, 0, 0];
  const dy = [0, 0, 1, -1];
  let nextLabel = 1;
  let maxSize = 0;

  for (let i = 0; i < count; i++) {
    if (bin[i] === 0 || labels[i] !== 0) continue;
    const lbl = nextLabel++;
    let head = 0;
    let tail = 0;
    labels[i] = lbl;
    queue[tail++] = i;
    while (head < tail) {
      const curr = queue[head++];
      const cx = curr % width;
      const cy = (curr - cx) / width;
      for (let d = 0; d < 4; d++) {
        const nx = cx + dx[d];
        const ny = cy + dy[d];
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
        const nIdx = ny * width + nx;
        if (bin[nIdx] === 1 && labels[nIdx] === 0) {
          labels[nIdx] = lbl;
          queue[tail++] = nIdx;
        }
      }
    }
    compSizes.push(tail);
    if (tail > maxSize) maxSize = tail;
  }

  const kept = new Uint8Array(count);
  let keptTotal = 0;
  const keepThreshold = Math.max(1, maxSize * minComponentRatio);
  for (let i = 0; i < count; i++) {
    const lbl = labels[i];
    if (lbl > 0 && compSizes[lbl] >= keepThreshold) {
      kept[i] = preserveSoftAlpha ? rawMask[i] : 255;
      keptTotal++;
    }
  }

  if (keptTotal === 0) return kept;

  // Step B: Fill enclosed interior holes (logos, collar tags, hangtags)
  if (fillMaxHoleRatio > 0) {
    const bgVisited = new Uint8Array(count);
    let head = 0;
    let tail = 0;
    const pushBorder = (x: number, y: number) => {
      const idx = y * width + x;
      if (kept[idx] === 0 && bgVisited[idx] === 0) {
        bgVisited[idx] = 1;
        queue[tail++] = idx;
      }
    };
    for (let x = 0; x < width; x++) {
      pushBorder(x, 0);
      pushBorder(x, height - 1);
    }
    for (let y = 1; y < height - 1; y++) {
      pushBorder(0, y);
      pushBorder(width - 1, y);
    }
    while (head < tail) {
      const curr = queue[head++];
      const cx = curr % width;
      const cy = (curr - cx) / width;
      for (let d = 0; d < 4; d++) {
        const nx = cx + dx[d];
        const ny = cy + dy[d];
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
        const nIdx = ny * width + nx;
        if (kept[nIdx] === 0 && bgVisited[nIdx] === 0) {
          bgVisited[nIdx] = 1;
          queue[tail++] = nIdx;
        }
      }
    }

    const maxHoleArea = keptTotal * fillMaxHoleRatio;
    const holeLabels = new Int32Array(count);
    const holePixels: number[][] = [];
    for (let i = 0; i < count; i++) {
      if (kept[i] !== 0 || bgVisited[i] !== 0 || holeLabels[i] !== 0) continue;
      const hLbl = holePixels.length + 1;
      const list: number[] = [];
      let hHead = 0;
      let hTail = 0;
      holeLabels[i] = hLbl;
      queue[hTail++] = i;
      while (hHead < hTail) {
        const curr = queue[hHead++];
        list.push(curr);
        const cx = curr % width;
        const cy = (curr - cx) / width;
        for (let d = 0; d < 4; d++) {
          const nx = cx + dx[d];
          const ny = cy + dy[d];
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          const nIdx = ny * width + nx;
          if (kept[nIdx] === 0 && bgVisited[nIdx] === 0 && holeLabels[nIdx] === 0) {
            holeLabels[nIdx] = hLbl;
            queue[hTail++] = nIdx;
          }
        }
      }
      holePixels.push(list);
    }

    // Color-aware guard: never fill trapped background pockets (e.g. white triangle inside dark polo collar)
    let holeBgSeeds: [number, number, number][] = [];
    let holeFgLab: [number, number, number] | null = null;
    const srcRgba = options?.sourceRgba;
    if (srcRgba && srcRgba.length === count * 4) {
      const bgSamples: [number, number, number][] = [];
      let fL = 0;
      let fA = 0;
      let fB = 0;
      let fN = 0;
      const sampleStride = Math.max(1, Math.floor((width + height) / 160));
      for (let y = 0; y < height; y += sampleStride) {
        for (let x = 0; x < width; x += sampleStride) {
          const idx = y * width + x;
          const o = idx * 4;
          const lab = rgbToLab(srcRgba[o], srcRgba[o + 1], srcRgba[o + 2]);
          if (bgVisited[idx] > 0) {
            bgSamples.push(lab);
          } else if (kept[idx] >= 240) {
            fL += lab[0];
            fA += lab[1];
            fB += lab[2];
            fN++;
          }
        }
      }
      if (bgSamples.length > 0 && fN > 0) {
        holeBgSeeds = clusterLabSamples(bgSamples, 4);
        holeFgLab = [fL / fN, fA / fN, fB / fN];
      }
    }

    for (const list of holePixels) {
      if (list.length > maxHoleArea) continue;
      if (srcRgba && holeBgSeeds.length > 0 && holeFgLab) {
        let sL = 0;
        let sA = 0;
        let sB = 0;
        for (let k = 0; k < list.length; k++) {
          const o = list[k] * 4;
          const lab = rgbToLab(srcRgba[o], srcRgba[o + 1], srcRgba[o + 2]);
          sL += lab[0];
          sA += lab[1];
          sB += lab[2];
        }
        const holeLab: [number, number, number] = [
          sL / list.length,
          sA / list.length,
          sB / list.length,
        ];
        let distBg = Infinity;
        for (const seed of holeBgSeeds) {
          const d = deltaE76(holeLab, seed);
          if (d < distBg) distBg = d;
        }
        const distFg = deltaE76(holeLab, holeFgLab);
        if (distBg < 18 && distBg * 1.15 < distFg) {
          // Leave trapped background pocket transparent
          continue;
        }
      }
      for (let k = 0; k < list.length; k++) {
        kept[list[k]] = 255;
      }
    }
  }

  if (preserveSoftAlpha) return kept;
  return feather ? applyEdgeFeather(kept, width, height) : kept;
}

function boxMeanFloat(
  src: Float32Array,
  width: number,
  height: number,
  radius: number
): Float32Array {
  const r = Math.max(1, Math.round(radius));
  const horiz = new Float32Array(width * height);
  for (let y = 0; y < height; y++) {
    const rowOff = y * width;
    let sum = 0;
    let cnt = 0;
    const initEnd = Math.min(width - 1, r);
    for (let x = 0; x <= initEnd; x++) {
      sum += src[rowOff + x];
      cnt++;
    }
    for (let x = 0; x < width; x++) {
      horiz[rowOff + x] = sum / Math.max(1, cnt);
      const rem = x - r;
      const add = x + r + 1;
      if (rem >= 0) {
        sum -= src[rowOff + rem];
        cnt--;
      }
      if (add < width) {
        sum += src[rowOff + add];
        cnt++;
      }
    }
  }

  const out = new Float32Array(width * height);
  for (let x = 0; x < width; x++) {
    let sum = 0;
    let cnt = 0;
    const initEnd = Math.min(height - 1, r);
    for (let y = 0; y <= initEnd; y++) {
      sum += horiz[y * width + x];
      cnt++;
    }
    for (let y = 0; y < height; y++) {
      out[y * width + x] = sum / Math.max(1, cnt);
      const rem = y - r;
      const add = y + r + 1;
      if (rem >= 0) {
        sum -= horiz[rem * width + x];
        cnt--;
      }
      if (add < height) {
        sum += horiz[add * width + x];
        cnt++;
      }
    }
  }
  return out;
}

/**
 * Xóa các hốc nền trắng/xám kẹt bên trong cổ áo polo/sơ mi tối màu.
 * Hoàn toàn an toàn trên áo trắng vì điều kiện `distBg * 2.1 < distFg` luôn sai khi áo cùng màu nền.
 */
export function removeTrappedCollarBgPockets(
  rgba: Uint8ClampedArray,
  fgMask: Uint8Array,
  width: number,
  height: number
): Uint8Array {
  const count = width * height;
  if (rgba.length !== count * 4 || fgMask.length !== count) {
    return new Uint8Array(fgMask);
  }

  let minX = width;
  let maxX = -1;
  let minY = height;
  let maxY = -1;
  let fgTotal = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (fgMask[y * width + x] >= 40) {
        fgTotal++;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (fgTotal === 0 || maxX <= minX || maxY <= minY) {
    return new Uint8Array(fgMask);
  }

  const bw = maxX - minX + 1;
  const bh = maxY - minY + 1;

  // Sample outer transparent background seeds and interior garment center color
  const bgSamples: [number, number, number][] = [];
  const stride = Math.max(1, Math.floor((width + height) / 140));
  for (let y = 0; y < height; y += stride) {
    for (let x = 0; x < width; x += stride) {
      const idx = y * width + x;
      if (fgMask[idx] === 0) {
        const o = idx * 4;
        bgSamples.push(rgbToLab(rgba[o], rgba[o + 1], rgba[o + 2]));
      }
    }
  }
  if (bgSamples.length === 0) return new Uint8Array(fgMask);
  const bgSeeds = clusterLabSamples(bgSamples, 4);

  const cx0 = Math.floor(minX + bw * 0.3);
  const cx1 = Math.ceil(minX + bw * 0.7);
  const cy0 = Math.floor(minY + bh * 0.35);
  const cy1 = Math.ceil(minY + bh * 0.65);
  let fL = 0;
  let fA = 0;
  let fB = 0;
  let fN = 0;
  for (let y = cy0; y <= cy1; y++) {
    for (let x = cx0; x <= cx1; x++) {
      const idx = y * width + x;
      if (fgMask[idx] >= 240) {
        const o = idx * 4;
        const lab = rgbToLab(rgba[o], rgba[o + 1], rgba[o + 2]);
        fL += lab[0];
        fA += lab[1];
        fB += lab[2];
        fN++;
      }
    }
  }
  if (fN === 0) return new Uint8Array(fgMask);
  const fgLab: [number, number, number] = [fL / fN, fA / fN, fB / fN];

  // Candidate background-colored pixels strictly inside the inner neck cavity
  const topY0 = Math.max(0, minY);
  const topY1 = Math.min(height - 1, Math.floor(minY + bh * 0.22));
  const neckX0 = Math.max(0, Math.floor(minX + bw * 0.32));
  const neckX1 = Math.min(width - 1, Math.ceil(minX + bw * 0.68));

  const candidate = new Uint8Array(count);
  for (let y = topY0; y <= topY1; y++) {
    for (let x = neckX0; x <= neckX1; x++) {
      const idx = y * width + x;
      if (fgMask[idx] === 0) continue;
      const o = idx * 4;
      const lab = rgbToLab(rgba[o], rgba[o + 1], rgba[o + 2]);
      let distBg = Infinity;
      for (const seed of bgSeeds) {
        const d = deltaE76(lab, seed);
        if (d < distBg) distBg = d;
      }
      const distFg = deltaE76(lab, fgLab);
      if (distBg < 13 && distBg * 2.1 < distFg) {
        candidate[idx] = 1;
      }
    }
  }

  // Only erase connected cavity pockets bounded on LEFT, RIGHT, and BELOW by non-candidate garment pixels
  const out = new Uint8Array(fgMask);
  const visited = new Uint8Array(count);
  const queue = new Int32Array(count);
  const dx = [1, -1, 0, 0];
  const dy = [0, 0, 1, -1];
  const maxPocketArea = fgTotal * 0.035;

  for (let y = topY0; y <= topY1; y++) {
    for (let x = neckX0; x <= neckX1; x++) {
      const start = y * width + x;
      if (candidate[start] === 0 || visited[start] !== 0) continue;

      const members: number[] = [];
      let nearOuterBg = false;
      let cMinX = width;
      let cMaxX = -1;
      let cMinY = height;
      let cMaxY = -1;
      let head = 0;
      let tail = 0;
      visited[start] = 1;
      queue[tail++] = start;

      while (head < tail) {
        const curr = queue[head++];
        members.push(curr);
        const cx = curr % width;
        const cy = (curr - cx) / width;
        if (cx < cMinX) cMinX = cx;
        if (cx > cMaxX) cMaxX = cx;
        if (cy < cMinY) cMinY = cy;
        if (cy > cMaxY) cMaxY = cy;

        if (!nearOuterBg) {
          for (let ky = -3; ky <= 3 && !nearOuterBg; ky++) {
            for (let kx = -3; kx <= 3; kx++) {
              const nx = cx + kx;
              const ny = cy + ky;
              if (nx < 0 || ny < 0 || nx >= width || ny >= height || fgMask[ny * width + nx] === 0) {
                nearOuterBg = true;
                break;
              }
            }
          }
        }

        for (let d = 0; d < 4; d++) {
          const nx = cx + dx[d];
          const ny = cy + dy[d];
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          const nIdx = ny * width + nx;
          if (candidate[nIdx] === 1 && visited[nIdx] === 0) {
            visited[nIdx] = 1;
            queue[tail++] = nIdx;
          }
        }
      }

      if (!nearOuterBg || members.length > maxPocketArea) continue;

      // Verify cavity enclosure: opaque non-candidate garment fabric within 1..3px LEFT, RIGHT, and BELOW
      let hasLeftWall = false;
      let hasRightWall = false;
      let hasBottomWall = false;
      const midY = Math.round((cMinY + cMaxY) * 0.5);
      const midX = Math.round((cMinX + cMaxX) * 0.5);

      for (let d = 1; d <= 3; d++) {
        const lx = cMinX - d;
        if (lx >= 0 && fgMask[midY * width + lx] >= 128 && candidate[midY * width + lx] === 0) {
          hasLeftWall = true;
        }
        const rx = cMaxX + d;
        if (rx < width && fgMask[midY * width + rx] >= 128 && candidate[midY * width + rx] === 0) {
          hasRightWall = true;
        }
        const by = cMaxY + d;
        if (by < height && fgMask[by * width + midX] >= 128 && candidate[by * width + midX] === 0) {
          hasBottomWall = true;
        }
      }

      if (hasLeftWall && hasRightWall && hasBottomWall) {
        // Require strong color contrast on BOTH left and right collar walls so a white
        // inner back-collar behind a black neck label between WHITE collar wings stays intact.
        let pL = 0, pA = 0, pB = 0;
        for (let k = 0; k < members.length; k++) {
          const o = members[k] * 4;
          const lab = rgbToLab(rgba[o], rgba[o + 1], rgba[o + 2]);
          pL += lab[0];
          pA += lab[1];
          pB += lab[2];
        }
        const pocketLab: [number, number, number] = [
          pL / members.length,
          pA / members.length,
          pB / members.length,
        ];

        let lwL = 0, lwA = 0, lwB = 0, lwN = 0;
        let rwL = 0, rwA = 0, rwB = 0, rwN = 0;
        for (let y = cMinY; y <= cMaxY; y++) {
          for (let d = 1; d <= 3; d++) {
            const lx = cMinX - d;
            if (lx >= 0) {
              const idx = y * width + lx;
              if (fgMask[idx] >= 128 && candidate[idx] === 0) {
                const o = idx * 4;
                const lab = rgbToLab(rgba[o], rgba[o + 1], rgba[o + 2]);
                lwL += lab[0];
                lwA += lab[1];
                lwB += lab[2];
                lwN++;
              }
            }
            const rx = cMaxX + d;
            if (rx < width) {
              const idx = y * width + rx;
              if (fgMask[idx] >= 128 && candidate[idx] === 0) {
                const o = idx * 4;
                const lab = rgbToLab(rgba[o], rgba[o + 1], rgba[o + 2]);
                rwL += lab[0];
                rwA += lab[1];
                rwB += lab[2];
                rwN++;
              }
            }
          }
        }

        const hasContrastingWalls =
          lwN > 0 &&
          rwN > 0 &&
          deltaE76([lwL / lwN, lwA / lwN, lwB / lwN], pocketLab) > 26 &&
          deltaE76([rwL / rwN, rwA / rwN, rwB / rwN], pocketLab) > 26;

        if (hasContrastingWalls) {
          for (let k = 0; k < members.length; k++) {
            out[members[k]] = 0;
          }
        }
      }
    }
  }

  return out;
}

/**
 * Edge-Aware Guided Filter (Kaiming He, O(N) box filter):
 * Bám sắc lẹm theo cạnh RGB thật trong vùng biên chuyển tiếp, không chạm vùng thân đục (255) hay nền (0).
 */
export function guidedFilterAlpha(
  rgba: Uint8ClampedArray,
  alphaMask: Uint8Array,
  width: number,
  height: number,
  options?: { radius?: number; eps?: number }
): Uint8Array {
  const count = width * height;
  if (rgba.length !== count * 4 || alphaMask.length !== count) {
    return new Uint8Array(alphaMask);
  }
  const radius = clamp(Math.round(options?.radius ?? 3), 1, 10);
  const eps = Math.max(0.0001, options?.eps ?? 0.004);

  const I = new Float32Array(count);
  const p = new Float32Array(count);
  const II = new Float32Array(count);
  const Ip = new Float32Array(count);
  const fgBin = new Uint8Array(count);
  const bgBin = new Uint8Array(count);

  for (let i = 0; i < count; i++) {
    const o = i * 4;
    const lum = (0.299 * rgba[o] + 0.587 * rgba[o + 1] + 0.114 * rgba[o + 2]) / 255;
    const pv = alphaMask[i] / 255;
    I[i] = lum;
    p[i] = pv;
    II[i] = lum * lum;
    Ip[i] = lum * pv;
    fgBin[i] = alphaMask[i] >= 240 ? 1 : 0;
    bgBin[i] = alphaMask[i] <= 10 ? 1 : 0;
  }

  const meanI = boxMeanFloat(I, width, height, radius);
  const meanP = boxMeanFloat(p, width, height, radius);
  const corrI = boxMeanFloat(II, width, height, radius);
  const corrIP = boxMeanFloat(Ip, width, height, radius);

  const a = new Float32Array(count);
  const b = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const varI = Math.max(0, corrI[i] - meanI[i] * meanI[i]);
    const covIP = corrIP[i] - meanI[i] * meanP[i];
    const ai = covIP / (varI + eps);
    a[i] = ai;
    b[i] = meanP[i] - ai * meanI[i];
  }

  const meanA = boxMeanFloat(a, width, height, radius);
  const meanB = boxMeanFloat(b, width, height, radius);

  const sureFg = erodeBinarySeparable(fgBin, width, height, radius + 1);
  const sureBg = erodeBinarySeparable(bgBin, width, height, radius + 1);

  const out = new Uint8Array(alphaMask);
  for (let i = 0; i < count; i++) {
    if (sureFg[i] > 0) {
      out[i] = 255;
    } else if (sureBg[i] > 0) {
      out[i] = 0;
    } else {
      const q = clamp(meanA[i] * I[i] + meanB[i], 0, 1);
      out[i] = Math.round(q * 255);
    }
  }
  return out;
}

/**
 * Khử viền màu nền trắng/xám (Foreground Color Decontamination chuẩn Photoshop):
 * Kéo màu vải thật từ lõi áo ra viền bán trong suốt, xóa sạch viền trắng răng cưa quanh áo tối.
 */
export function decontaminateGarmentEdges(
  sourceRgba: Uint8ClampedArray,
  fgMask: Uint8Array,
  width: number,
  height: number
): { rgba: Uint8ClampedArray; fgMask: Uint8Array } {
  const count = width * height;
  if (sourceRgba.length !== count * 4 || fgMask.length !== count) {
    return { rgba: new Uint8ClampedArray(sourceRgba), fgMask: new Uint8Array(fgMask) };
  }

  const outRgba = new Uint8ClampedArray(sourceRgba);
  const outFg = new Uint8Array(fgMask);

  const bgSamples: [number, number, number][] = [];
  const stride = Math.max(1, Math.floor((width + height) / 140));
  for (let y = 0; y < height; y += stride) {
    for (let x = 0; x < width; x += stride) {
      const idx = y * width + x;
      if (fgMask[idx] === 0) {
        const o = idx * 4;
        bgSamples.push(rgbToLab(sourceRgba[o], sourceRgba[o + 1], sourceRgba[o + 2]));
      }
    }
  }
  if (bgSamples.length === 0) {
    return { rgba: outRgba, fgMask: outFg };
  }
  const bgSeeds = clusterLabSamples(bgSamples, 4);

  const solidBin = new Uint8Array(count);
  for (let i = 0; i < count; i++) {
    solidBin[i] = fgMask[i] >= 245 ? 1 : 0;
  }
  const sureFg = erodeBinarySeparable(solidBin, width, height, 1);

  // Multi-source 4-connected BFS outward (up to 3px) from pure interior pixels
  const nearestFgIdx = new Int32Array(count).fill(-1);
  const distSteps = new Int16Array(count).fill(-1);
  const queue = new Int32Array(count);
  let head = 0;
  let tail = 0;

  for (let i = 0; i < count; i++) {
    if (sureFg[i] > 0) {
      nearestFgIdx[i] = i;
      distSteps[i] = 0;
      queue[tail++] = i;
    }
  }
  if (tail === 0) return { rgba: outRgba, fgMask: outFg };

  const dx = [1, -1, 0, 0];
  const dy = [0, 0, 1, -1];
  const maxSteps = 3;

  while (head < tail) {
    const curr = queue[head++];
    const d = distSteps[curr];
    if (d >= maxSteps) continue;
    const srcIdx = nearestFgIdx[curr];
    const cx = curr % width;
    const cy = (curr - cx) / width;

    for (let k = 0; k < 4; k++) {
      const nx = cx + dx[k];
      const ny = cy + dy[k];
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      const nIdx = ny * width + nx;
      if (fgMask[nIdx] === 0 || distSteps[nIdx] >= 0) continue;
      nearestFgIdx[nIdx] = srcIdx;
      distSteps[nIdx] = d + 1;
      queue[tail++] = nIdx;
    }
  }

  for (let i = 0; i < count; i++) {
    const a = fgMask[i];
    if (a === 0 || sureFg[i] > 0) continue;
    const nearIdx = nearestFgIdx[i];
    if (nearIdx < 0) continue;

    const o = i * 4;
    const no = nearIdx * 4;
    const pxLab = rgbToLab(sourceRgba[o], sourceRgba[o + 1], sourceRgba[o + 2]);
    const nearLab = rgbToLab(sourceRgba[no], sourceRgba[no + 1], sourceRgba[no + 2]);

    let distBg = Infinity;
    for (const seed of bgSeeds) {
      const d = deltaE76(pxLab, seed);
      if (d < distBg) distBg = d;
    }
    const distNear = deltaE76(pxLab, nearLab);

    // Trim faint stray halo fringe strictly matching outer background (never deletes white cuffs)
    if (a < 110 && distBg < 10 && distBg * 1.8 < distNear) {
      outFg[i] = 0;
      continue;
    }

    // Only decontaminate genuinely semi-transparent edge pixels — NEVER darken solid white cuffs/collars
    if (a < 225) {
      const w = a < 190 ? 1.0 : clamp((225 - a) / 35, 0.55, 1.0);
      outRgba[o] = clampByte(sourceRgba[o] * (1 - w) + sourceRgba[no] * w);
      outRgba[o + 1] = clampByte(sourceRgba[o + 1] * (1 - w) + sourceRgba[no + 1] * w);
      outRgba[o + 2] = clampByte(sourceRgba[o + 2] * (1 - w) + sourceRgba[no + 2] * w);
    }
  }

  return { rgba: outRgba, fgMask: outFg };
}

function erodeBinarySeparable(
  binary: Uint8Array,
  width: number,
  height: number,
  radius: number
): Uint8Array {
  const r = Math.max(0, Math.round(radius));
  if (r === 0) return new Uint8Array(binary);

  const horiz = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    const rowOff = y * width;
    let zeroCount = 0;
    for (let x = -r; x <= r; x++) {
      if (x < 0 || x >= width || binary[rowOff + x] === 0) zeroCount++;
    }
    for (let x = 0; x < width; x++) {
      horiz[rowOff + x] = zeroCount === 0 ? 1 : 0;
      const rem = x - r;
      const add = x + r + 1;
      if (rem < 0 || rem >= width || binary[rowOff + rem] === 0) zeroCount--;
      if (add < 0 || add >= width || binary[rowOff + add] === 0) zeroCount++;
    }
  }

  const out = new Uint8Array(width * height);
  for (let x = 0; x < width; x++) {
    let zeroCount = 0;
    for (let y = -r; y <= r; y++) {
      if (y < 0 || y >= height || horiz[y * width + x] === 0) zeroCount++;
    }
    for (let y = 0; y < height; y++) {
      out[y * width + x] = zeroCount === 0 ? 1 : 0;
      const rem = y - r;
      const add = y + r + 1;
      if (rem < 0 || rem >= height || horiz[rem * width + x] === 0) zeroCount--;
      if (add < 0 || add >= height || horiz[add * width + x] === 0) zeroCount++;
    }
  }
  return out;
}

function dilateBinaryLocal(
  binary: Uint8Array,
  width: number,
  height: number,
  radius: number
): Uint8Array {
  const r = Math.max(0, Math.round(radius));
  if (r === 0) return new Uint8Array(binary);

  const horiz = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    const rowOff = y * width;
    let sum = 0;
    const initEnd = Math.min(width - 1, r);
    for (let x = 0; x <= initEnd; x++) {
      if (binary[rowOff + x] > 0) sum++;
    }
    for (let x = 0; x < width; x++) {
      horiz[rowOff + x] = sum > 0 ? 1 : 0;
      const rem = x - r;
      const add = x + r + 1;
      if (rem >= 0 && binary[rowOff + rem] > 0) sum--;
      if (add < width && binary[rowOff + add] > 0) sum++;
    }
  }

  const out = new Uint8Array(width * height);
  for (let x = 0; x < width; x++) {
    let sum = 0;
    const initEnd = Math.min(height - 1, r);
    for (let y = 0; y <= initEnd; y++) {
      if (horiz[y * width + x] > 0) sum++;
    }
    for (let y = 0; y < height; y++) {
      out[y * width + x] = sum > 0 ? 1 : 0;
      const rem = y - r;
      const add = y + r + 1;
      if (rem >= 0 && horiz[rem * width + x] > 0) sum--;
      if (add < height && horiz[add * width + x] > 0) sum++;
    }
  }
  return out;
}

function clusterLabSamples(
  samples: [number, number, number][],
  maxSeeds: number
): [number, number, number][] {
  const clusters: {
    sumL: number;
    sumA: number;
    sumB: number;
    count: number;
    center: [number, number, number];
  }[] = [];
  for (const smp of samples) {
    let best = -1;
    let bestD = Infinity;
    for (let c = 0; c < clusters.length; c++) {
      const d = deltaE76(smp, clusters[c].center);
      if (d < bestD) {
        bestD = d;
        best = c;
      }
    }
    if (best >= 0 && bestD < 10) {
      const cl = clusters[best];
      cl.sumL += smp[0];
      cl.sumA += smp[1];
      cl.sumB += smp[2];
      cl.count++;
      cl.center = [cl.sumL / cl.count, cl.sumA / cl.count, cl.sumB / cl.count];
    } else if (clusters.length < 16) {
      clusters.push({
        sumL: smp[0],
        sumA: smp[1],
        sumB: smp[2],
        count: 1,
        center: [smp[0], smp[1], smp[2]],
      });
    }
  }
  clusters.sort((a, b) => b.count - a.count);
  return clusters.slice(0, maxSeeds).map((c) => c.center);
}

/**
 * Pure-math boundary-snapping trimap refiner:
 * Cắt gọn phần bóng xám / nền sofa lẹm ra ngoài viền áo ở vùng biên mặt nạ thô (SegFormer).
 */
export function snapMaskToImageEdges(
  rgba: Uint8ClampedArray,
  coarseMask: Uint8Array,
  width: number,
  height: number,
  options?: SnapMaskEdgesOptions
): Uint8Array {
  const count = width * height;
  const bandRadius = clamp(
    options?.bandRadius ?? Math.round(Math.max(width, height) * 0.006),
    2,
    6
  );

  const bin = new Uint8Array(count);
  for (let i = 0; i < count; i++) {
    bin[i] = coarseMask[i] >= 128 ? 1 : 0;
  }

  const sureFg = erodeBinarySeparable(bin, width, height, bandRadius);
  const outerRingInner = dilateBinaryLocal(bin, width, height, 2);
  const outerRingOuter = dilateBinaryLocal(bin, width, height, bandRadius + 4);

  const labBuf = buildLabBuffer(rgba, count);
  const bgSamples: [number, number, number][] = [];
  const fgSamples: [number, number, number][] = [];
  const stride = Math.max(1, Math.floor((width + height) / 180));

  for (let y = 0; y < height; y += stride) {
    for (let x = 0; x < width; x += stride) {
      const idx = y * width + x;
      const o = idx * 3;
      if (outerRingOuter[idx] > 0 && outerRingInner[idx] === 0) {
        bgSamples.push([labBuf[o], labBuf[o + 1], labBuf[o + 2]]);
      } else if (sureFg[idx] > 0) {
        fgSamples.push([labBuf[o], labBuf[o + 1], labBuf[o + 2]]);
      }
    }
  }

  if (bgSamples.length === 0 || fgSamples.length === 0) {
    return new Uint8Array(coarseMask);
  }

  const bgSeeds = clusterLabSamples(bgSamples, 5);
  const fgSeeds = clusterLabSamples(fgSamples, 4);

  const maxBgDist = options?.maxBgDist ?? 24;
  const minBgContrast = options?.minBgContrast ?? 1.12;
  const isBgLike = (idx: number): boolean => {
    let distBg = Infinity;
    for (let s = 0; s < bgSeeds.length; s++) {
      const d = labDistAt(labBuf, idx, bgSeeds[s]);
      if (d < distBg) distBg = d;
    }
    let distFg = Infinity;
    for (let s = 0; s < fgSeeds.length; s++) {
      const d = labDistAt(labBuf, idx, fgSeeds[s]);
      if (d < distFg) distFg = d;
    }
    return distBg * minBgContrast < distFg && distBg < maxBgDist;
  };

  // BFS strictly from foreground border pixels touching outer background (bin === 0)
  // so isolated white cuffs/collars inside the band are never erased unless bg-connected.
  const out = new Uint8Array(coarseMask);
  const visited = new Uint8Array(count);
  const queue = new Int32Array(count);
  const dx = [1, -1, 0, 0];
  const dy = [0, 0, 1, -1];
  let head = 0;
  let tail = 0;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      if (bin[idx] === 0 || sureFg[idx] > 0) continue;
      let touchesBg = false;
      for (let d = 0; d < 4; d++) {
        const nx = x + dx[d];
        const ny = y + dy[d];
        if (nx < 0 || ny < 0 || nx >= width || ny >= height || bin[ny * width + nx] === 0) {
          touchesBg = true;
          break;
        }
      }
      if (touchesBg && isBgLike(idx)) {
        visited[idx] = 1;
        out[idx] = 0;
        queue[tail++] = idx;
      }
    }
  }

  while (head < tail) {
    const curr = queue[head++];
    const cx = curr % width;
    const cy = (curr - cx) / width;
    for (let d = 0; d < 4; d++) {
      const nx = cx + dx[d];
      const ny = cy + dy[d];
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      const nIdx = ny * width + nx;
      if (visited[nIdx] !== 0 || bin[nIdx] === 0 || sureFg[nIdx] > 0) continue;
      if (isBgLike(nIdx)) {
        visited[nIdx] = 1;
        out[nIdx] = 0;
        queue[tail++] = nIdx;
      }
    }
  }

  if (options?.preserveSoftAlpha) {
    return out;
  }

  // Soft 3x3 boundary alpha smoothing
  const smoothed = new Uint8Array(out);
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const idx = y * width + x;
      const a = out[idx];
      if (a === 0 || a === 255) continue;
      let sum = 0;
      for (let ky = -1; ky <= 1; ky++) {
        for (let kx = -1; kx <= 1; kx++) {
          sum += out[(y + ky) * width + (x + kx)];
        }
      }
      smoothed[idx] = Math.round(sum / 9);
    }
  }
  return smoothed;
}

export interface PurifyGarmentSilhouetteOptions {
  minComponentRatio?: number;
  preserveSoftAlpha?: boolean;
  maxPeelDepth?: number;
  spurOpenRadius?: number;
}

/**
 * Pure-Product Silhouette Purifier (chạy sau BiRefNet / ORMBG / BEN2 / FASHN B4):
 *  - Stage A: Bóc viền nền / góc mờ lan vào trong tối đa `maxPeelDepth` (dừng cứng tại đường may ΔE > 14).
 *  - Stage B: Cắt bỏ tai/cánh nền hẹp nhô ra ngoài viền sọc bo tay/vai hoặc góc lai áo bán trong suốt,
 *    trong khi vẫn giữ nguyên 100% bo tay trắng thật (spanToDepth lớn) & áo trắng trên nền trắng.
 *  - Stage C: Loại bỏ mảnh rời nhỏ ngoài chủ thể chính.
 */
export function purifyGarmentSilhouette(
  rgba: Uint8ClampedArray,
  fgMask: Uint8Array,
  width: number,
  height: number,
  options?: PurifyGarmentSilhouetteOptions
): Uint8Array {
  const count = width * height;
  if (count === 0 || rgba.length !== count * 4 || fgMask.length !== count) {
    return new Uint8Array(fgMask);
  }

  const bin = new Uint8Array(count);
  let fgArea = 0;
  for (let i = 0; i < count; i++) {
    if (fgMask[i] >= 40) {
      bin[i] = 1;
      fgArea++;
    }
  }
  if (fgArea < 64) {
    return new Uint8Array(fgMask);
  }

  const labBuf = buildLabBuffer(rgba, count);

  // 2-pass Chamfer inside distance transform of bin
  const INF = width + height;
  const distInside = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    distInside[i] = bin[i] === 1 ? INF : 0;
  }
  for (let y = 0; y < height; y++) {
    const rowOff = y * width;
    for (let x = 0; x < width; x++) {
      const idx = rowOff + x;
      if (distInside[idx] === 0) continue;
      let d = distInside[idx];
      if (x === 0 || y === 0) {
        d = Math.min(d, 1);
      } else {
        d = Math.min(d, distInside[idx - 1] + 1);
        d = Math.min(d, distInside[idx - width] + 1);
        d = Math.min(d, distInside[idx - width - 1] + 1.4);
        if (x + 1 < width) d = Math.min(d, distInside[idx - width + 1] + 1.4);
      }
      distInside[idx] = d;
    }
  }
  let maxInsideDist = 0;
  for (let y = height - 1; y >= 0; y--) {
    const rowOff = y * width;
    for (let x = width - 1; x >= 0; x--) {
      const idx = rowOff + x;
      if (distInside[idx] === 0) continue;
      let d = distInside[idx];
      if (x === width - 1 || y === height - 1) {
        d = Math.min(d, 1);
      } else {
        d = Math.min(d, distInside[idx + 1] + 1);
        d = Math.min(d, distInside[idx + width] + 1);
        d = Math.min(d, distInside[idx + width + 1] + 1.4);
        if (x > 0) d = Math.min(d, distInside[idx + width - 1] + 1.4);
      }
      distInside[idx] = d;
      if (d > maxInsideDist) maxInsideDist = d;
    }
  }

  // Outer background seeds (3..36px outside silhouette)
  const bgInner = dilateBinaryLocal(bin, width, height, 3);
  const bgOuter = dilateBinaryLocal(bin, width, height, 36);
  const stride = Math.max(1, Math.floor((width + height) / 180));
  const bgSamples: [number, number, number][] = [];
  const fgSamples: [number, number, number][] = [];
  const minFgDepth = Math.max(6, maxInsideDist * 0.25);

  for (let y = 0; y < height; y += stride) {
    const rowOff = y * width;
    for (let x = 0; x < width; x += stride) {
      const idx = rowOff + x;
      const o = idx * 3;
      if (fgMask[idx] === 0 && bgOuter[idx] > 0 && bgInner[idx] === 0) {
        bgSamples.push([labBuf[o], labBuf[o + 1], labBuf[o + 2]]);
      } else if (distInside[idx] >= minFgDepth && fgMask[idx] >= 200) {
        fgSamples.push([labBuf[o], labBuf[o + 1], labBuf[o + 2]]);
      }
    }
  }

  if (bgSamples.length === 0) {
    for (let y = 0; y < height; y += stride) {
      for (let x = 0; x < width; x += stride) {
        if (x > 2 && x < width - 3 && y > 2 && y < height - 3) continue;
        const idx = y * width + x;
        if (fgMask[idx] === 0) {
          const o = idx * 3;
          bgSamples.push([labBuf[o], labBuf[o + 1], labBuf[o + 2]]);
        }
      }
    }
  }
  if (bgSamples.length === 0) {
    return new Uint8Array(fgMask);
  }

  if (fgSamples.length === 0) {
    for (let y = 0; y < height; y += stride) {
      const rowOff = y * width;
      for (let x = 0; x < width; x += stride) {
        const idx = rowOff + x;
        if (bin[idx] === 1) {
          const o = idx * 3;
          fgSamples.push([labBuf[o], labBuf[o + 1], labBuf[o + 2]]);
        }
      }
    }
  }
  if (fgSamples.length === 0) {
    return new Uint8Array(fgMask);
  }

  const bgSeeds = clusterLabSamples(bgSamples, 5);
  const fgSeeds = clusterLabSamples(fgSamples, 4);
  // Top 2 dominant fabric colors only (protects solid & 2-tone colorblock shirts while
  // preventing tiny fold-shadow / logo clusters from shielding grey pillow overhangs).
  const fgPrimarySeeds = fgSeeds.slice(0, 2);

  const minSeedDist = (idx: number, seeds: [number, number, number][]): number => {
    let best = Infinity;
    for (let s = 0; s < seeds.length; s++) {
      const d = labDistAt(labBuf, idx, seeds[s]);
      if (d < best) best = d;
    }
    return best;
  };

  let fgMaxL = 0;
  for (let s = 0; s < fgPrimarySeeds.length; s++) {
    if (fgPrimarySeeds[s][0] > fgMaxL) fgMaxL = fgPrimarySeeds[s][0];
  }
  let bgMaxL = 0;
  for (let s = 0; s < bgSeeds.length; s++) {
    if (bgSeeds[s][0] > bgMaxL) bgMaxL = bgSeeds[s][0];
  }
  const isWhiteStudioBgSeed = (seed: [number, number, number]): boolean =>
    seed[0] >= 94 && Math.abs(seed[1]) < 3 && Math.abs(seed[2]) < 3;

  // Stage A: Edge-stopped background-overhang peeler
  // Peels wispy translucent background fog AND thin exterior grey pillow wedges / side strips,
  // while strictly protecting real white sleeve cuffs/collars on dark polos over pure white studio backdrops.
  const out = new Uint8Array(fgMask);
  const binAfterPeel = new Uint8Array(bin);
  const maxPeelDepth =
    options?.maxPeelDepth ?? clamp(Math.round(Math.max(width, height) * 0.065), 14, 62);
  const maxSolidPeel = clamp(Math.round(Math.max(width, height) * 0.06), 14, 58);
  const isPeelable = (idx: number): boolean => {
    let distBg = Infinity;
    let bestBgSeed: [number, number, number] = bgSeeds[0];
    for (let s = 0; s < bgSeeds.length; s++) {
      const d = labDistAt(labBuf, idx, bgSeeds[s]);
      if (d < distBg) {
        distBg = d;
        bestBgSeed = bgSeeds[s];
      }
    }
    const distFg = minSeedDist(idx, fgPrimarySeeds);

    if (fgMask[idx] < 185) {
      return distBg < 16 && distBg * 1.15 < distFg;
    }
    if (distInside[idx] <= maxSolidPeel) {
      // White-Cuff Protection Guard: never peel bright white cuffs/collars on dark polos over white studio backdrops
      if (fgMaxL < 65 && isWhiteStudioBgSeed(bestBgSeed) && labBuf[idx * 3] >= 88) {
        return false;
      }
      // Never peel dark cuffs/stripes on bright shirts over light grey/white studio backdrops
      if (fgMaxL >= 80 && bgMaxL >= 70 && labBuf[idx * 3] < 55) {
        return false;
      }
      return distBg < 11.5 && distBg * 1.45 < distFg;
    }
    return false;
  };

  const dx = [1, -1, 0, 0];
  const dy = [0, 0, 1, -1];
  const visited = new Uint8Array(count);
  const queue = new Int32Array(count);
  let head = 0;
  let tail = 0;

  for (let y = 0; y < height; y++) {
    const rowOff = y * width;
    for (let x = 0; x < width; x++) {
      const idx = rowOff + x;
      if (bin[idx] === 0 || distInside[idx] > maxPeelDepth) continue;
      let touchesBg = false;
      for (let d = 0; d < 4; d++) {
        const nx = x + dx[d];
        const ny = y + dy[d];
        if (nx < 0 || ny < 0 || nx >= width || ny >= height || bin[ny * width + nx] === 0) {
          touchesBg = true;
          break;
        }
      }
      if (touchesBg && isPeelable(idx)) {
        visited[idx] = 1;
        out[idx] = 0;
        binAfterPeel[idx] = 0;
        queue[tail++] = idx;
      }
    }
  }

  while (head < tail) {
    const curr = queue[head++];
    const cx = curr % width;
    const cy = (curr - cx) / width;
    for (let d = 0; d < 4; d++) {
      const nx = cx + dx[d];
      const ny = cy + dy[d];
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      const nIdx = ny * width + nx;
      if (visited[nIdx] !== 0 || bin[nIdx] === 0 || distInside[nIdx] > maxPeelDepth) continue;
      // Hard stop across garment/cuff/hem seam
      if (labStepDist(labBuf, curr, nIdx) > 12) continue;
      if (isPeelable(nIdx)) {
        visited[nIdx] = 1;
        out[nIdx] = 0;
        binAfterPeel[nIdx] = 0;
        queue[tail++] = nIdx;
      }
    }
  }

  // Stage B: Safe small-radius morphological spur pruner (NEVER slices pointed sleeve tips!)
  const openR =
    options?.spurOpenRadius ?? clamp(Math.round(Math.max(width, height) * 0.018), 8, 16);
  const eroded = erodeBinarySeparable(binAfterPeel, width, height, openR);
  const opened = dilateBinaryLocal(eroded, width, height, openR);
  const spur = new Uint8Array(count);
  for (let i = 0; i < count; i++) {
    if (binAfterPeel[i] === 1 && opened[i] === 0) {
      spur[i] = 1;
    }
  }

  const spurLabels = new Int32Array(count);
  const spurDist = new Int32Array(count).fill(-1);
  let nextSpurLbl = 1;

  for (let i = 0; i < count; i++) {
    if (spur[i] === 0 || spurLabels[i] !== 0) continue;
    const lbl = nextSpurLbl++;
    const members: number[] = [];
    let cMinX = width;
    let cMaxX = -1;
    let cMinY = height;
    let cMaxY = -1;
    let qH = 0;
    let qT = 0;
    spurLabels[i] = lbl;
    queue[qT++] = i;

    while (qH < qT) {
      const curr = queue[qH++];
      members.push(curr);
      const cx = curr % width;
      const cy = (curr - cx) / width;
      if (cx < cMinX) cMinX = cx;
      if (cx > cMaxX) cMaxX = cx;
      if (cy < cMinY) cMinY = cy;
      if (cy > cMaxY) cMaxY = cy;
      for (let d = 0; d < 4; d++) {
        const nx = cx + dx[d];
        const ny = cy + dy[d];
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
        const nIdx = ny * width + nx;
        if (spur[nIdx] === 1 && spurLabels[nIdx] === 0) {
          spurLabels[nIdx] = lbl;
          queue[qT++] = nIdx;
        }
      }
    }

    // Never prune large features (sleeves, collars)
    if (members.length >= fgArea * 0.045) continue;

    let sumAlpha = 0;
    let sL = 0;
    let sA = 0;
    let sB = 0;
    let attachCount = 0;
    let highContrastAttachCount = 0;
    let sumBodyL = 0;
    let sumEdgeSeamDE = 0;
    let attMinX = width;
    let attMaxX = -1;
    let attMinY = height;
    let attMaxY = -1;
    const attachQueue: number[] = [];

    for (let k = 0; k < members.length; k++) {
      const p = members[k];
      sumAlpha += out[p];
      const lo = p * 3;
      sL += labBuf[lo];
      sA += labBuf[lo + 1];
      sB += labBuf[lo + 2];

      const px = p % width;
      const py = (p - px) / width;
      let touchesOpened = false;
      let maxSeamDE = 0;
      let bodyLSample = -1;
      for (let d = 0; d < 4; d++) {
        const nx = px + dx[d];
        const ny = py + dy[d];
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
        const nb = ny * width + nx;
        if (opened[nb] === 1) {
          touchesOpened = true;
          const de = labStepDist(labBuf, p, nb);
          if (de > maxSeamDE) {
            maxSeamDE = de;
            bodyLSample = labBuf[nb * 3];
          }
        }
      }
      if (touchesOpened) {
        attachCount++;
        sumEdgeSeamDE += maxSeamDE;
        if (bodyLSample >= 0) sumBodyL += bodyLSample;
        if (maxSeamDE >= 22) highContrastAttachCount++;
        if (px < attMinX) attMinX = px;
        if (px > attMaxX) attMaxX = px;
        if (py < attMinY) attMinY = py;
        if (py > attMaxY) attMaxY = py;
        spurDist[p] = 0;
        attachQueue.push(p);
      }
    }

    // BFS depth from attachment seam inside component C
    let maxDepth = 1;
    let aH = 0;
    while (aH < attachQueue.length) {
      const curr = attachQueue[aH++];
      const cd = spurDist[curr];
      if (cd > maxDepth) maxDepth = cd;
      const cx = curr % width;
      const cy = (curr - cx) / width;
      for (let d = 0; d < 4; d++) {
        const nx = cx + dx[d];
        const ny = cy + dy[d];
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
        const nIdx = ny * width + nx;
        if (spurLabels[nIdx] === lbl && spurDist[nIdx] === -1) {
          spurDist[nIdx] = cd + 1;
          if (cd + 1 > maxDepth) maxDepth = cd + 1;
          attachQueue.push(nIdx);
        }
      }
    }

    const meanAlpha = sumAlpha / members.length;
    const meanLab: [number, number, number] = [
      sL / members.length,
      sA / members.length,
      sB / members.length,
    ];
    let meanDistBg = Infinity;
    for (let s = 0; s < bgSeeds.length; s++) {
      const d = deltaE76(meanLab, bgSeeds[s]);
      if (d < meanDistBg) meanDistBg = d;
    }
    let meanDistFg = Infinity;
    for (let s = 0; s < fgSeeds.length; s++) {
      const d = deltaE76(meanLab, fgSeeds[s]);
      if (d < meanDistFg) meanDistFg = d;
    }

    // Sample local outer background around this spur component
    const lx0 = Math.max(0, cMinX - 18);
    const lx1 = Math.min(width - 1, cMaxX + 18);
    const ly0 = Math.max(0, cMinY - 18);
    const ly1 = Math.min(height - 1, cMaxY + 18);
    let lbL = 0;
    let lbA = 0;
    let lbB = 0;
    let lbN = 0;
    for (let y = ly0; y <= ly1; y += 2) {
      const rowOff = y * width;
      for (let x = lx0; x <= lx1; x += 2) {
        const idx = rowOff + x;
        if (out[idx] === 0) {
          const lo = idx * 3;
          lbL += labBuf[lo];
          lbA += labBuf[lo + 1];
          lbB += labBuf[lo + 2];
          lbN++;
        }
      }
    }
    const localBgDist =
      lbN > 0 ? deltaE76(meanLab, [lbL / lbN, lbA / lbN, lbB / lbN]) : meanDistBg;

    const attachSpan =
      attachCount > 0 ? Math.hypot(attMaxX - attMinX, attMaxY - attMinY) + 1 : 0;
    const highContrastRatio = attachCount > 0 ? highContrastAttachCount / attachCount : 0;
    const meanBodyL = attachCount > 0 ? sumBodyL / attachCount : meanLab[0];
    const meanEdgeSeamDE = attachCount > 0 ? sumEdgeSeamDE / attachCount : 0;
    const spanToDepth = attachSpan / Math.max(1, maxDepth);

    const isDarkGarmentTip = meanLab[0] < 55 && bgMaxL > 70;
    const isBgColoredOverhang = meanDistBg < 15 && meanDistBg * 1.12 < meanDistFg;
    const isWispyBgCorner = meanAlpha < 185 && Math.min(meanDistBg, localBgDist) < 20;
    const isSeamSeparatedNarrowWing =
      !isDarkGarmentTip &&
      highContrastRatio >= 0.5 &&
      spanToDepth < 2.25 &&
      meanDistBg < 12.5 &&
      localBgDist < 12.5;
    // Rule 4: catch darker grey pillow/backdrop wings sticking off bright white sleeves (even with no dark cuff stripe)
    const isGreyWingOnWhiteSleeve =
      !isDarkGarmentTip &&
      fgMaxL >= 88 &&
      meanBodyL - meanLab[0] >= 3.8 &&
      meanEdgeSeamDE >= 6.5 &&
      spanToDepth < 2.25 &&
      localBgDist < 10.5;

    if (
      isBgColoredOverhang ||
      isWispyBgCorner ||
      isSeamSeparatedNarrowWing ||
      isGreyWingOnWhiteSleeve
    ) {
      for (let k = 0; k < members.length; k++) {
        out[members[k]] = 0;
      }
    }
  }

  // Stage C: Dominant component cleanup (remove detached tiny background islands)
  const minCompRatio = clamp(options?.minComponentRatio ?? 0.14, 0.01, 0.9);
  const compLabels = new Int32Array(count);
  const compSizes: number[] = [0];
  let nextComp = 1;
  let maxCompSize = 0;

  for (let i = 0; i < count; i++) {
    if (out[i] < 40 || compLabels[i] !== 0) continue;
    const lbl = nextComp++;
    let qH = 0;
    let qT = 0;
    compLabels[i] = lbl;
    queue[qT++] = i;
    while (qH < qT) {
      const curr = queue[qH++];
      const cx = curr % width;
      const cy = (curr - cx) / width;
      for (let d = 0; d < 4; d++) {
        const nx = cx + dx[d];
        const ny = cy + dy[d];
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
        const nIdx = ny * width + nx;
        if (out[nIdx] >= 40 && compLabels[nIdx] === 0) {
          compLabels[nIdx] = lbl;
          queue[qT++] = nIdx;
        }
      }
    }
    compSizes.push(qT);
    if (qT > maxCompSize) maxCompSize = qT;
  }

  if (maxCompSize > 0) {
    const minKeep = Math.max(1, maxCompSize * minCompRatio);
    for (let i = 0; i < count; i++) {
      const lbl = compLabels[i];
      if (lbl > 0 && compSizes[lbl] < minKeep) {
        out[i] = 0;
      }
    }
  }

  return out;
}

function sampleCenterLab(
  labBuf: Float32Array,
  width: number,
  height: number
): [number, number, number] {
  const x0 = Math.floor(width * 0.32);
  const x1 = Math.max(x0 + 1, Math.floor(width * 0.68));
  const y0 = Math.floor(height * 0.28);
  const y1 = Math.max(y0 + 1, Math.floor(height * 0.68));
  const stepX = Math.max(1, Math.floor((x1 - x0) / 14));
  const stepY = Math.max(1, Math.floor((y1 - y0) / 14));

  const Ls: number[] = [];
  const As: number[] = [];
  const Bs: number[] = [];
  for (let y = y0; y < y1; y += stepY) {
    for (let x = x0; x < x1; x += stepX) {
      const o = (y * width + x) * 3;
      Ls.push(labBuf[o]);
      As.push(labBuf[o + 1]);
      Bs.push(labBuf[o + 2]);
    }
  }
  if (Ls.length === 0) return [90, 0, 0];
  Ls.sort((a, b) => a - b);
  As.sort((a, b) => a - b);
  Bs.sort((a, b) => a - b);
  const mid = Math.floor(Ls.length / 2);
  return [Ls[mid], As[mid], Bs[mid]];
}

function filterCentralDominantComponents(
  cleaned: Uint8Array,
  width: number,
  height: number
): Uint8Array {
  const count = width * height;
  const labels = new Int32Array(count);
  const queue = new Int32Array(count);
  const dx = [1, -1, 0, 0];
  const dy = [0, 0, 1, -1];

  const cx0 = Math.floor(width * 0.14);
  const cx1 = Math.ceil(width * 0.86);
  const cy0 = Math.floor(height * 0.1);
  const cy1 = Math.ceil(height * 0.9);

  interface CompInfo {
    lbl: number;
    size: number;
    centerCount: number;
    touchesCorner: boolean;
    score: number;
  }
  const comps: CompInfo[] = [];
  let nextLbl = 1;

  for (let i = 0; i < count; i++) {
    if (cleaned[i] === 0 || labels[i] !== 0) continue;
    const lbl = nextLbl++;
    let head = 0;
    let tail = 0;
    let centerCount = 0;
    let touchesCorner = false;
    labels[i] = lbl;
    queue[tail++] = i;

    while (head < tail) {
      const curr = queue[head++];
      const x = curr % width;
      const y = (curr - x) / width;
      if (x >= cx0 && x <= cx1 && y >= cy0 && y <= cy1) centerCount++;
      if ((x < 3 || x >= width - 3) && (y < 3 || y >= height - 3)) touchesCorner = true;

      for (let d = 0; d < 4; d++) {
        const nx = x + dx[d];
        const ny = y + dy[d];
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
        const nIdx = ny * width + nx;
        if (cleaned[nIdx] > 0 && labels[nIdx] === 0) {
          labels[nIdx] = lbl;
          queue[tail++] = nIdx;
        }
      }
    }

    const centerRatio = centerCount / Math.max(1, tail);
    // Heavily penalize corner props (amps, laptops, edge plants) that sit outside the central garment frame
    let score = centerCount;
    if (touchesCorner) score *= 0.2;
    if (centerRatio < 0.35) score *= 0.25;
    comps.push({ lbl, size: tail, centerCount, touchesCorner, score });
  }

  if (comps.length === 0) return new Uint8Array(count);

  comps.sort((a, b) => b.score - a.score);
  const dominant = comps[0];
  const keepLbls = new Set<number>([dominant.lbl]);

  // Also keep a second large central garment piece (e.g. separate pants in a 2-piece set)
  for (let k = 1; k < comps.length; k++) {
    const c = comps[k];
    const centerRatio = c.centerCount / Math.max(1, c.size);
    if (!c.touchesCorner && centerRatio >= 0.5 && c.size >= dominant.size * 0.2) {
      keepLbls.add(c.lbl);
    }
  }

  const out = new Uint8Array(count);
  for (let i = 0; i < count; i++) {
    if (keepLbls.has(labels[i])) out[i] = 255;
  }
  return out;
}

function buildCentralEllipseFallback(width: number, height: number): Uint8Array {
  const out = new Uint8Array(width * height);
  const cx = width * 0.5;
  const cy = height * 0.5;
  const rx = Math.max(1, width * 0.34);
  const ry = Math.max(1, height * 0.4);
  for (let y = 0; y < height; y++) {
    const dy = (y - cy) / ry;
    for (let x = 0; x < width; x++) {
      const dx = (x - cx) / rx;
      if (dx * dx + dy * dy <= 1) {
        out[y * width + x] = 255;
      }
    }
  }
  return out;
}

export function removeBackgroundSmart(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  options?: RemoveBackgroundOptions
): Uint8Array {
  const count = width * height;
  const baseTolerance = clamp(options?.tolerance ?? 22, 4, 70);
  const baseEdgeSens = clamp(options?.edgeSensitivity ?? 16, 4, 60);
  const feather = options?.feather !== false;

  const labBuf = buildLabBuffer(rgba, count);
  const grad = computeSobelGradient(labBuf, width, height);
  const seeds = clusterBorderSeeds(labBuf, width, height, 6);
  const centerLab = sampleCenterLab(labBuf, width, height);

  const runBorderBgFlood = (tol: number, edgeSens: number): Uint8Array => {
    const isBg = new Uint8Array(count);
    const queue = new Int32Array(count);
    let head = 0;
    let tail = 0;

    // Detect when border background is similar to central shirt (e.g. white shirt on light-gray sofa)
    const minDistToSeeds = (idx: number): { dist: number; nearCenter: boolean } => {
      let best = Infinity;
      let bestSeed = seeds[0];
      for (let s = 0; s < seeds.length; s++) {
        const d = labDistAt(labBuf, idx, seeds[s]);
        if (d < best) {
          best = d;
          bestSeed = seeds[s];
        }
      }
      return {
        dist: best,
        nearCenter: deltaE76(bestSeed, centerLab) < 22,
      };
    };

    const trySeed = (x: number, y: number) => {
      const idx = y * width + x;
      if (isBg[idx]) return;
      const info = minDistToSeeds(idx);
      const seedTol = info.nearCenter ? tol * 0.8 : tol * 1.15;
      if (rgba[idx * 4 + 3] < 24 || info.dist <= seedTol) {
        isBg[idx] = 1;
        queue[tail++] = idx;
      }
    };

    for (let x = 0; x < width; x++) {
      trySeed(x, 0);
      trySeed(x, height - 1);
    }
    for (let y = 1; y < height - 1; y++) {
      trySeed(0, y);
      trySeed(width - 1, y);
    }

    const dx = [1, -1, 0, 0];
    const dy = [0, 0, 1, -1];

    while (head < tail) {
      const curr = queue[head++];
      const cx = curr % width;
      const cy = (curr - cx) / width;

      for (let d = 0; d < 4; d++) {
        const nx = cx + dx[d];
        const ny = cy + dy[d];
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
        const nIdx = ny * width + nx;
        if (isBg[nIdx]) continue;

        if (rgba[nIdx * 4 + 3] < 24) {
          isBg[nIdx] = 1;
          queue[tail++] = nIdx;
          continue;
        }

        const { dist: seedDist, nearCenter } = minDistToSeeds(nIdx);
        const stepDist = labStepDist(labBuf, curr, nIdx);
        const effectiveEdge = nearCenter ? edgeSens * 0.55 : edgeSens;
        const effectiveTol = nearCenter ? tol * 0.72 : tol;
        const blockedByEdge =
          grad[nIdx] > effectiveEdge && seedDist > effectiveTol * 0.35;

        const inCenterBox =
          nx > width * 0.25 &&
          nx < width * 0.75 &&
          ny > height * 0.2 &&
          ny < height * 0.8;
        const centerGuard =
          nearCenter && inCenterBox && seedDist > effectiveTol * 0.55;

        if (
          !blockedByEdge &&
          !centerGuard &&
          (seedDist <= effectiveTol ||
            (!nearCenter && stepDist <= tol * 0.34 && seedDist <= tol * 1.25))
        ) {
          isBg[nIdx] = 1;
          queue[tail++] = nIdx;
        }
      }
    }

    const raw = new Uint8Array(count);
    for (let i = 0; i < count; i++) {
      raw[i] = isBg[i] || rgba[i * 4 + 3] < 24 ? 0 : 255;
    }

    // 3x3 morphological cleanup
    const cleaned = new Uint8Array(raw);
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        const idx = y * width + x;
        let fgNeighbors = 0;
        for (let ky = -1; ky <= 1; ky++) {
          for (let kx = -1; kx <= 1; kx++) {
            if (kx === 0 && ky === 0) continue;
            if (raw[(y + ky) * width + (x + kx)] > 0) fgNeighbors++;
          }
        }
        if (raw[idx] === 255 && fgNeighbors <= 2) cleaned[idx] = 0;
        else if (raw[idx] === 0 && fgNeighbors >= 6) cleaned[idx] = 255;
      }
    }

    return filterCentralDominantComponents(cleaned, width, height);
  };

  const countFg = (m: Uint8Array): number => {
    let n = 0;
    for (let i = 0; i < m.length; i++) if (m[i] >= 128) n++;
    return n;
  };

  let kept = runBorderBgFlood(baseTolerance, baseEdgeSens);

  // Coverage sanity guard: never wipe out a light garment completely
  if (countFg(kept) < count * 0.06) {
    kept = runBorderBgFlood(Math.max(4, baseTolerance * 0.5), Math.max(4, baseEdgeSens * 0.65));
  }
  if (countFg(kept) < count * 0.06) {
    kept = buildCentralEllipseFallback(width, height);
  }

  return refineGarmentSubjectMask(kept, width, height, {
    minComponentRatio: 0.12,
    fillMaxHoleRatio: 0.08,
    feather,
  });
}

export function refineBackgroundFlood(
  rgba: Uint8ClampedArray,
  fgMask: Uint8Array,
  width: number,
  height: number,
  seedX: number,
  seedY: number,
  mode: "erase" | "restore",
  tolerance = 22
): Uint8Array {
  const sx = clamp(Math.round(seedX), 0, width - 1);
  const sy = clamp(Math.round(seedY), 0, height - 1);
  const count = width * height;
  const next = new Uint8Array(fgMask);
  const labBuf = buildLabBuffer(rgba, count);
  const seedLab = averageLabPatch(labBuf, width, height, sx, sy);

  const visited = new Uint8Array(count);
  const queue = new Int32Array(count);
  let head = 0;
  let tail = 0;
  const start = sy * width + sx;
  visited[start] = 1;
  queue[tail++] = start;

  const dx = [1, -1, 0, 0];
  const dy = [0, 0, 1, -1];
  const targetAlpha = mode === "erase" ? 0 : 255;

  while (head < tail) {
    const curr = queue[head++];
    next[curr] = targetAlpha;
    const cx = curr % width;
    const cy = (curr - cx) / width;
    for (let d = 0; d < 4; d++) {
      const nx = cx + dx[d];
      const ny = cy + dy[d];
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      const nIdx = ny * width + nx;
      if (visited[nIdx]) continue;
      if (labDistAt(labBuf, nIdx, seedLab) <= tolerance && labStepDist(labBuf, curr, nIdx) <= tolerance * 0.75) {
        visited[nIdx] = 1;
        queue[tail++] = nIdx;
      }
    }
  }
  return next;
}

function averageLabPatch(
  labBuf: Float32Array,
  width: number,
  height: number,
  cx: number,
  cy: number
): [number, number, number] {
  let sL = 0;
  let sA = 0;
  let sB = 0;
  let n = 0;
  for (let ky = -1; ky <= 1; ky++) {
    for (let kx = -1; kx <= 1; kx++) {
      const x = cx + kx;
      const y = cy + ky;
      if (x < 0 || y < 0 || x >= width || y >= height) continue;
      const o = (y * width + x) * 3;
      sL += labBuf[o];
      sA += labBuf[o + 1];
      sB += labBuf[o + 2];
      n++;
    }
  }
  return n > 0 ? [sL / n, sA / n, sB / n] : [50, 0, 0];
}

export interface StraightenedStudioMaskResult {
  fgMask: Uint8Array;
  mode: "native-alpha" | "clean-studio-flood";
  coveragePct: number;
}

/**
 * Instant, zero-blur foreground extraction for Stage 0 AI-straightened studio images.
 * - If the image already carries a real transparent PNG alpha channel (e.g. OpenAI
 *   `background: "transparent"`), uses the exact native alpha directly and strips only
 *   tiny isolated stray specks (<1.5% of main component) — NEVER touching interior garment stripes/fabric.
 * - Otherwise (e.g. Gemini / Worker / Hanger Studio on uniform #E5E7EB studio grey),
 *   runs a conservative border-seeded studio flood that only removes the outer backdrop
 *   and never eats into interior dark chest stripes.
 */
export function extractStraightenedStudioMask(
  rgba: Uint8ClampedArray,
  width: number,
  height: number
): StraightenedStudioMaskResult {
  const count = width * height;
  if (count === 0 || rgba.length !== count * 4) {
    return { fgMask: new Uint8Array(count), mode: "clean-studio-flood", coveragePct: 0 };
  }

  // 1. Check whether the image already has a real transparent PNG background along the border
  let borderTotal = 0;
  let borderTransparent = 0;
  for (let x = 0; x < width; x++) {
    borderTotal += 2;
    if (rgba[x * 4 + 3] <= 16) borderTransparent++;
    if (rgba[((height - 1) * width + x) * 4 + 3] <= 16) borderTransparent++;
  }
  for (let y = 1; y < height - 1; y++) {
    borderTotal += 2;
    if (rgba[y * width * 4 + 3] <= 16) borderTransparent++;
    if (rgba[(y * width + (width - 1)) * 4 + 3] <= 16) borderTransparent++;
  }

  let opaqueCount = 0;
  let rawFgCount = 0;
  for (let i = 0; i < count; i++) {
    const a = rgba[i * 4 + 3];
    if (a >= 24) rawFgCount++;
    if (a >= 200) opaqueCount++;
  }

  const borderTransRatio = borderTotal > 0 ? borderTransparent / borderTotal : 0;
  const rawCoverage = (rawFgCount / count) * 100;

  if (borderTransRatio >= 0.45 && rawCoverage >= 4 && rawCoverage <= 94 && opaqueCount > 0) {
    const fg = new Uint8Array(count);
    for (let i = 0; i < count; i++) {
      const a = rgba[i * 4 + 3];
      fg[i] = a < 10 ? 0 : a;
    }

    // Keep main garment component(s) >= 1.5% of the largest component so stray corner dust is dropped
    // without ever modifying interior solid pixels or soft anti-aliased edges.
    const visited = new Uint8Array(count);
    const compIds = new Int32Array(count);
    const compSizes: number[] = [0];
    const queue = new Int32Array(count);
    const dx4 = [1, -1, 0, 0];
    const dy4 = [0, 0, 1, -1];
    let nextId = 1;
    let maxSize = 0;

    for (let i = 0; i < count; i++) {
      if (fg[i] < 24 || visited[i]) continue;
      const cid = nextId++;
      let head = 0;
      let tail = 0;
      visited[i] = 1;
      compIds[i] = cid;
      queue[tail++] = i;

      while (head < tail) {
        const curr = queue[head++];
        const cx = curr % width;
        const cy = (curr - cx) / width;
        for (let d = 0; d < 4; d++) {
          const nx = cx + dx4[d];
          const ny = cy + dy4[d];
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          const nIdx = ny * width + nx;
          if (fg[nIdx] >= 24 && !visited[nIdx]) {
            visited[nIdx] = 1;
            compIds[nIdx] = cid;
            queue[tail++] = nIdx;
          }
        }
      }

      compSizes.push(tail);
      if (tail > maxSize) maxSize = tail;
    }

    const minKeepSize = Math.max(16, Math.round(maxSize * 0.015));
    let keptPx = 0;
    for (let i = 0; i < count; i++) {
      const cid = compIds[i];
      if (cid > 0 && compSizes[cid] < minKeepSize) {
        fg[i] = 0;
      } else if (fg[i] >= 24) {
        keptPx++;
      }
    }

    return {
      fgMask: fg,
      mode: "native-alpha",
      coveragePct: (keptPx / count) * 100,
    };
  }

  // 2. Uniform studio backdrop (#E5E7EB) — border-seeded flood only, zero interior erosion
  const studioFg = removeBackgroundSmart(rgba, width, height, {
    tolerance: 16,
    edgeSensitivity: 14,
    feather: true,
  });

  // Fill only tiny enclosed background pinholes inside the garment without touching outer silhouette
  const cleaned = refineGarmentSubjectMask(studioFg, width, height, {
    minComponentRatio: 0.08,
    fillMaxHoleRatio: 0.04,
    feather: false,
    preserveSoftAlpha: true,
    sourceRgba: rgba,
  });

  let keptPx = 0;
  for (let i = 0; i < count; i++) {
    if (cleaned[i] >= 24) keptPx++;
  }

  const aaMask = smoothOuterMaskAntiAlias(cleaned, width, height);

  return {
    fgMask: aaMask,
    mode: "clean-studio-flood",
    coveragePct: (keptPx / count) * 100,
  };
}

/**
 * Edge-aware interior clarity sharpening (unsharp mask on solid interior garment pixels only).
 * Boosts crispness of fabric weave, collars, cuffs, and stripes without introducing edge ringing.
 */
export function enhanceGarmentSharpness(
  rgba: Uint8ClampedArray,
  fgMask: Uint8Array,
  width: number,
  height: number,
  amount = 0.22
): Uint8ClampedArray {
  const count = width * height;
  if (count === 0 || rgba.length !== count * 4 || fgMask.length !== count || amount <= 0) {
    return new Uint8ClampedArray(rgba);
  }
  const out = new Uint8ClampedArray(rgba);
  const k = clamp(amount, 0, 0.6);

  for (let y = 1; y < height - 1; y++) {
    const rowOff = y * width;
    for (let x = 1; x < width - 1; x++) {
      const idx = rowOff + x;
      if (fgMask[idx] < 240) continue;
      // Skip immediate outer contour ring so sharpened high-contrast pixels never fringe
      if (
        fgMask[idx - 1] < 240 ||
        fgMask[idx + 1] < 240 ||
        fgMask[idx - width] < 240 ||
        fgMask[idx + width] < 240
      ) {
        continue;
      }

      const o = idx * 4;
      const oL = (idx - 1) * 4;
      const oR = (idx + 1) * 4;
      const oU = (idx - width) * 4;
      const oD = (idx + width) * 4;

      for (let ch = 0; ch < 3; ch++) {
        const center = rgba[o + ch];
        const avg = (rgba[oL + ch] + rgba[oR + ch] + rgba[oU + ch] + rgba[oD + ch]) * 0.25;
        const diff = center - avg;
        // Skip near-flat noise (< 2) and extreme spikes (> 60)
        if (Math.abs(diff) > 2 && Math.abs(diff) < 60) {
          out[o + ch] = clampByte(center + diff * k);
        }
      }
    }
  }
  return out;
}

/**
 * Gentle 1px outer-contour anti-aliasing ONLY on hard 0/255 silhouette step edges
 * so curved raglan sleeves, collars, and hems never render with jagged staircase edges.
 */
export function smoothOuterMaskAntiAlias(
  fgMask: Uint8Array,
  width: number,
  height: number
): Uint8Array {
  const count = width * height;
  if (count === 0 || fgMask.length !== count) return new Uint8Array(fgMask);
  const out = new Uint8Array(fgMask);

  for (let y = 1; y < height - 1; y++) {
    const rowOff = y * width;
    for (let x = 1; x < width - 1; x++) {
      const idx = rowOff + x;
      const a = fgMask[idx];
      let hasBg = false;
      let hasFg = false;
      let sum = 0;
      let wSum = 0;

      for (let ky = -1; ky <= 1; ky++) {
        for (let kx = -1; kx <= 1; kx++) {
          const n = fgMask[(y + ky) * width + (x + kx)];
          if (n === 0) hasBg = true;
          if (n >= 220) hasFg = true;
          const w = kx === 0 && ky === 0 ? 4 : kx === 0 || ky === 0 ? 2 : 1;
          sum += n * w;
          wSum += w;
        }
      }

      if (hasBg && hasFg) {
        const blurred = Math.round(sum / wSum);
        // Smooth crisp foreground step-down boundaries (already carrying real garment RGB,
        // avoiding any a === 0 transparent-black fringe pixels).
        if (a >= 245 && blurred >= 140) {
          out[idx] = blurred;
        } else if (a > 0 && a < 245 && blurred < a) {
          out[idx] = Math.round(a * 0.55 + blurred * 0.45);
        }
      }
    }
  }
  return out;
}

// ---------- 3. MAGIC SELECT & LAYER EDITING ----------

export function magicSelectRegion(
  rgba: Uint8ClampedArray,
  fgMask: Uint8Array,
  width: number,
  height: number,
  seedX: number,
  seedY: number,
  options?: MagicSelectOptions
): Uint8Array {
  const sx = clamp(Math.round(seedX), 0, width - 1);
  const sy = clamp(Math.round(seedY), 0, height - 1);
  const count = width * height;
  const out = new Uint8Array(count);
  const start = sy * width + sx;
  if (fgMask[start] < 40) return out;

  const tolerance = clamp(options?.tolerance ?? 18, 2, 75);
  const contiguous = options?.contiguous !== false;
  const edgeBarrier = clamp(options?.edgeBarrier ?? 24, 5, 80);

  const labBuf = buildLabBuffer(rgba, count);
  const seedLab = averageLabPatch(labBuf, width, height, sx, sy);

  if (!contiguous) {
    for (let i = 0; i < count; i++) {
      if (fgMask[i] >= 40 && labDistAt(labBuf, i, seedLab) <= tolerance) {
        out[i] = 255;
      }
    }
    return out;
  }

  const queue = new Int32Array(count);
  let head = 0;
  let tail = 0;
  out[start] = 255;
  queue[tail++] = start;

  const dx = [1, -1, 0, 0];
  const dy = [0, 0, 1, -1];

  while (head < tail) {
    const curr = queue[head++];
    const cx = curr % width;
    const cy = (curr - cx) / width;

    for (let d = 0; d < 4; d++) {
      const nx = cx + dx[d];
      const ny = cy + dy[d];
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      const nIdx = ny * width + nx;
      if (out[nIdx] || fgMask[nIdx] < 40) continue;

      if (
        labDistAt(labBuf, nIdx, seedLab) <= tolerance &&
        labStepDist(labBuf, curr, nIdx) <= edgeBarrier
      ) {
        out[nIdx] = 255;
        queue[tail++] = nIdx;
      }
    }
  }
  return out;
}

/**
 * Ngăn công cụ "Chọn 1 chạm" vô tình đổ ngược cả thân áo vào layer chi tiết (Sọc vai, Bo cổ, Viền...).
 */
export function shouldBlockAccidentalBodyOverwrite(
  targetLayer: GarmentLayer | undefined,
  selectedPixels: number,
  totalFgPixels: number,
  maxNonBodyRatio = 0.55
): boolean {
  if (!targetLayer || targetLayer.role === "body") return false;
  if (totalFgPixels <= 0) return false;
  return selectedPixels / totalFgPixels > maxNonBodyRatio;
}

export function applyMaskToLayerMap(
  layerMap: Int16Array,
  fgMask: Uint8Array,
  selectionMask: Uint8Array,
  targetLayerIndex: number
): Int16Array {
  const next = new Int16Array(layerMap);
  const len = Math.min(next.length, fgMask.length, selectionMask.length);
  for (let i = 0; i < len; i++) {
    if (selectionMask[i] > 0 && fgMask[i] >= 40) {
      next[i] = targetLayerIndex;
    }
  }
  return next;
}

export interface DetectedPartLayerInput {
  role: "collar" | "cuff" | "logo" | "tag";
  name: string;
  locked: boolean;
  mask: Uint8Array;
}

function computeAveragePreviewFromMask(
  rgba: Uint8ClampedArray,
  fgMask: Uint8Array,
  mask: Uint8Array
): { hex: string; lab: [number, number, number] } {
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let count = 0;
  const len = Math.min(fgMask.length, mask.length);
  for (let i = 0; i < len; i++) {
    if (mask[i] >= 128 && fgMask[i] >= 40) {
      const o = i * 4;
      sumR += rgba[o];
      sumG += rgba[o + 1];
      sumB += rgba[o + 2];
      count++;
    }
  }
  if (count === 0) {
    return { hex: "#94A3B8", lab: rgbToLab(148, 163, 184) };
  }
  const r = clamp(Math.round(sumR / count), 0, 255);
  const g = clamp(Math.round(sumG / count), 0, 255);
  const b = clamp(Math.round(sumB / count), 0, 255);
  const toHex = (n: number) => n.toString(16).padStart(2, "0").toUpperCase();
  return {
    hex: `#${toHex(r)}${toHex(g)}${toHex(b)}`,
    lab: rgbToLab(r, g, b),
  };
}

/**
 * Hợp nhất kết quả nhận diện chi tiết từ Grounding DINO + SlimSAM (Bo cổ, Bo tay, Logo, Mác áo)
 * vào danh sách layer & `layerMap` hiện tại (hoàn toàn bất biến):
 *  - Áp dụng theo thứ tự ưu tiên: `collar` -> `cuff` -> `logo` -> `tag`
 *    để Mác cổ luôn nằm trên Bo cổ và Logo luôn nằm trên Thân/Tay áo (và được khóa giữ gốc).
 *  - Nếu đã có layer cùng `role`, cập nhật vào đúng layer đó thay vì tạo trùng.
 *  - Nếu chưa có (vd áo 1 màu đồng nhất có bo cùng màu thân), tự sinh layer mới.
 */
export function mergeDetectedPartsIntoLayers(
  rgba: Uint8ClampedArray,
  fgMask: Uint8Array,
  currentLayers: GarmentLayer[],
  currentLayerMap: Int16Array,
  parts: readonly DetectedPartLayerInput[]
): {
  layers: GarmentLayer[];
  layerMap: Int16Array;
  appliedRoles: Array<"collar" | "cuff" | "logo" | "tag">;
} {
  const nextLayers = currentLayers.map((l) => ({ ...l }));
  const nextMap = new Int16Array(currentLayerMap);
  const len = Math.min(nextMap.length, fgMask.length);
  const priorityOrder: Array<"collar" | "cuff" | "logo" | "tag"> = [
    "collar",
    "cuff",
    "logo",
    "tag",
  ];
  const appliedRoles: Array<"collar" | "cuff" | "logo" | "tag"> = [];

  for (const role of priorityOrder) {
    const part = parts.find((p) => p.role === role);
    if (!part || part.mask.length < len) continue;

    let maskCount = 0;
    for (let i = 0; i < len; i++) {
      if (part.mask[i] >= 128 && fgMask[i] >= 40) maskCount++;
    }
    if (maskCount < 12) continue;

    let targetIndex = nextLayers.findIndex((l) => l.role === role);
    const { hex, lab } = computeAveragePreviewFromMask(rgba, fgMask, part.mask);

    if (targetIndex < 0) {
      targetIndex = nextLayers.length;
      nextLayers.push({
        id: `layer-ai-${role}`,
        name: part.name,
        role,
        locked: part.locked,
        visible: true,
        previewColor: hex,
        originalLab: lab,
        pixelCount: 0,
      });
    } else {
      nextLayers[targetIndex] = {
        ...nextLayers[targetIndex],
        locked: part.locked ? true : nextLayers[targetIndex].locked,
        previewColor: hex,
        originalLab: lab,
      };
    }

    for (let i = 0; i < len; i++) {
      if (part.mask[i] >= 128 && fgMask[i] >= 40) {
        nextMap[i] = targetIndex;
      }
    }
    appliedRoles.push(role);
  }

  // Recompute exact pixel counts for all layers
  const counts = new Int32Array(nextLayers.length);
  for (let i = 0; i < len; i++) {
    const lid = nextMap[i];
    if (fgMask[i] >= 40 && lid >= 0 && lid < counts.length) {
      counts[lid]++;
    }
  }
  const finalizedLayers = nextLayers.map((l, idx) => ({
    ...l,
    pixelCount: counts[idx] ?? 0,
  }));

  return {
    layers: finalizedLayers,
    layerMap: nextMap,
    appliedRoles,
  };
}

export function applyBrushToLayerMap(
  layerMap: Int16Array,
  fgMask: Uint8Array,
  width: number,
  height: number,
  cx: number,
  cy: number,
  radius: number,
  targetLayerIndex: number
): Int16Array {
  const next = new Int16Array(layerMap);
  const r = Math.max(1, Math.round(radius));
  const r2 = r * r;
  const x0 = Math.max(0, Math.floor(cx - r));
  const x1 = Math.min(width - 1, Math.ceil(cx + r));
  const y0 = Math.max(0, Math.floor(cy - r));
  const y1 = Math.min(height - 1, Math.ceil(cy + r));

  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const ddx = x - cx;
      const ddy = y - cy;
      if (ddx * ddx + ddy * ddy > r2) continue;
      const idx = y * width + x;
      if (fgMask[idx] >= 40) {
        next[idx] = targetLayerIndex;
      }
    }
  }
  return next;
}

/**
 * Cọ xóa nền sót / khôi phục vùng áo (kéo mượt, bất biến — trả bản sao mới).
 */
export function applyBackgroundBrush(
  fgMask: Uint8Array,
  layerMap: Int16Array,
  width: number,
  height: number,
  cx: number,
  cy: number,
  radius: number,
  mode: "erase" | "restore"
): { fgMask: Uint8Array; layerMap: Int16Array } {
  const nextFg = new Uint8Array(fgMask);
  const nextMap = new Int16Array(layerMap);
  const r = Math.max(1, Math.round(radius));
  const feather = 1.5;
  const outer = r + feather;
  const x0 = Math.max(0, Math.floor(cx - outer));
  const x1 = Math.min(width - 1, Math.ceil(cx + outer));
  const y0 = Math.max(0, Math.floor(cy - outer));
  const y1 = Math.min(height - 1, Math.ceil(cy + outer));

  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dist = Math.hypot(x - cx, y - cy);
      if (dist > outer) continue;
      const idx = y * width + x;
      if (dist <= r - 0.5) {
        if (mode === "erase") {
          nextFg[idx] = 0;
          nextMap[idx] = -1;
        } else {
          nextFg[idx] = 255;
          if (nextMap[idx] < 0) nextMap[idx] = 0;
        }
      } else {
        const t = clamp((outer - dist) / (feather + 0.5), 0, 1);
        if (mode === "erase") {
          const target = Math.round(nextFg[idx] * (1 - t));
          if (target < nextFg[idx]) nextFg[idx] = target;
          if (nextFg[idx] < 40) nextMap[idx] = -1;
        } else {
          const target = Math.round(nextFg[idx] + (255 - nextFg[idx]) * t);
          if (target > nextFg[idx]) nextFg[idx] = target;
          if (nextFg[idx] >= 40 && nextMap[idx] < 0) nextMap[idx] = 0;
        }
      }
    }
  }
  return { fgMask: nextFg, layerMap: nextMap };
}

/**
 * Cắt trừ hoặc cộng thêm đúng 1 mảnh cục bộ (từ SlimSAM) vào mặt nạ sắc nét hiện tại
 * mà không làm mờ hay mất bo cổ/bo tay của mặt nạ 1024px.
 */
export function applyPartCutToFgMask(
  fgMask: Uint8Array,
  layerMap: Int16Array,
  partMask: Uint8Array,
  mode: "subtract" | "add"
): { fgMask: Uint8Array; layerMap: Int16Array; changedPixels: number } {
  const nextFg = new Uint8Array(fgMask);
  const nextMap = new Int16Array(layerMap);
  const len = Math.min(nextFg.length, nextMap.length, partMask.length);
  let changedPixels = 0;

  for (let i = 0; i < len; i++) {
    if (partMask[i] === 0) continue;
    if (mode === "subtract") {
      if (nextFg[i] > 0 || nextMap[i] !== -1) {
        nextFg[i] = 0;
        nextMap[i] = -1;
        changedPixels++;
      }
    } else {
      if (nextFg[i] < 255 || nextMap[i] < 0) {
        nextFg[i] = 255;
        if (nextMap[i] < 0) nextMap[i] = 0;
        changedPixels++;
      }
    }
  }

  return { fgMask: nextFg, layerMap: nextMap, changedPixels };
}

// ---------- 4. AUTO LAYER DETECTION (K-MEANS++ CIELAB) ----------

interface LabStats {
  count: number;
  sumL: number;
  sumA: number;
  sumB: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  sumX: number;
  sumY: number;
}

function classifyLayerMeta(
  stats: LabStats,
  fgTotal: number,
  bbox: { minX: number; maxX: number; minY: number; maxY: number },
  isLargest: boolean,
  accentCounter: number,
  subjectMode: GarmentSubjectMode = "upper"
): { name: string; role: GarmentLayerRole; locked: boolean } {
  if (isLargest) {
    if (subjectMode === "lower") {
      return { name: "Quần (Vải chính)", role: "body", locked: false };
    }
    if (subjectMode === "both") {
      return { name: "Thân & Tay Áo (Vải chính)", role: "body", locked: false };
    }
    return { name: "Thân & Tay (Vải chính)", role: "body", locked: false };
  }

  const bw = Math.max(1, bbox.maxX - bbox.minX);
  const bh = Math.max(1, bbox.maxY - bbox.minY);
  const cxNorm = (stats.sumX / Math.max(1, stats.count) - bbox.minX) / bw;
  const cyNorm = (stats.sumY / Math.max(1, stats.count) - bbox.minY) / bh;
  const areaRatio = stats.count / Math.max(1, fgTotal);
  const relW = (stats.maxX - stats.minX) / bw;
  const relH = (stats.maxY - stats.minY) / bh;

  if (subjectMode !== "lower" && cyNorm < 0.24 && cxNorm > 0.3 && cxNorm < 0.7 && relW < 0.48 && areaRatio < 0.16) {
    return { name: "Bo cổ", role: "collar", locked: false };
  }
  if (areaRatio < 0.035 && cyNorm > 0.16 && cyNorm < 0.55 && relW < 0.28 && relH < 0.28) {
    return { name: "Logo / Chi tiết", role: "logo", locked: true };
  }
  if (subjectMode !== "lower" && cyNorm < 0.46 && (cxNorm <= 0.36 || cxNorm >= 0.64 || relW > 0.58) && areaRatio < 0.22) {
    return { name: "Sọc vai / Tay", role: "stripe", locked: false };
  }
  return { name: `Phối màu #${accentCounter}`, role: "trim", locked: false };
}

export function autoDetectGarmentLayers(
  rgba: Uint8ClampedArray,
  fgMask: Uint8Array,
  width: number,
  height: number,
  options?: AutoSegmentOptions
): { layers: GarmentLayer[]; layerMap: Int16Array } {
  const count = width * height;
  const maxClusters = clamp(options?.maxClusters ?? 5, 2, 6);
  const subjectMode: GarmentSubjectMode = options?.subjectMode ?? "upper";
  const upperZone = options?.subjectZones?.upperMask ?? null;
  const lowerZone = options?.subjectZones?.lowerMask ?? null;

  // When focusing on a 2-piece set (Áo + Quần) with separate AI zone masks,
  // cluster the shirt normally and keep pants as its own dedicated fabric layer.
  if (subjectMode === "both" && upperZone && lowerZone) {
    let fgTotal = 0;
    let upperCount = 0;
    let lowerOnlyCount = 0;
    for (let i = 0; i < count; i++) {
      if (fgMask[i] < 40) continue;
      fgTotal++;
      if (upperZone[i] >= 128) upperCount++;
      else if (lowerZone[i] >= 128) lowerOnlyCount++;
    }
    if (fgTotal > 0 && upperCount >= fgTotal * 0.04 && lowerOnlyCount >= fgTotal * 0.04) {
      const upperFg = new Uint8Array(count);
      for (let i = 0; i < count; i++) {
        if (fgMask[i] >= 40 && upperZone[i] >= 128) upperFg[i] = fgMask[i];
      }
      const shirtResult = autoDetectGarmentLayers(rgba, upperFg, width, height, {
        maxClusters: Math.max(2, maxClusters - 1),
        subjectMode: "both",
      });
      const pantsLayerIdx = shirtResult.layers.length;
      const combinedMap = new Int16Array(shirtResult.layerMap);
      let sL = 0;
      let sA = 0;
      let sB = 0;
      let pCount = 0;
      for (let i = 0; i < count; i++) {
        if (fgMask[i] >= 40 && lowerZone[i] >= 128 && upperZone[i] < 128) {
          combinedMap[i] = pantsLayerIdx;
          const o = i * 4;
          const [L, a, b] = rgbToLab(rgba[o], rgba[o + 1], rgba[o + 2]);
          sL += L;
          sA += a;
          sB += b;
          pCount++;
        }
      }
      const avgLab: [number, number, number] =
        pCount > 0 ? [sL / pCount, sA / pCount, sB / pCount] : [50, 0, 0];
      const [pr, pg, pb] = labToRgb(avgLab[0], avgLab[1], avgLab[2]);
      const pantsLayer: GarmentLayer = {
        id: "layer-pants",
        name: "Quần (Vải quần)",
        role: "trim",
        locked: false,
        visible: true,
        previewColor: rgbToHex(pr, pg, pb),
        originalLab: avgLab,
        pixelCount: pCount,
      };
      return {
        layers: [...shirtResult.layers, pantsLayer],
        layerMap: combinedMap,
      };
    }
  }

  const labBuf = buildLabBuffer(rgba, count);

  const fgIndices: number[] = [];
  let minX = width;
  let maxX = 0;
  let minY = height;
  let maxY = 0;

  for (let i = 0; i < count; i++) {
    if (fgMask[i] >= 128) {
      fgIndices.push(i);
      const x = i % width;
      const y = (i - x) / width;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }

  const layerMap = new Int16Array(count);
  layerMap.fill(-1);

  if (fgIndices.length === 0) {
    return {
      layers: [
        {
          id: "layer-body",
          name: "Thân & Tay (Vải chính)",
          role: "body",
          locked: false,
          visible: true,
          previewColor: "#F4F5F7",
          originalLab: [96, 0, 0],
          pixelCount: 0,
        },
      ],
      layerMap,
    };
  }

  // Deterministic subsample up to ~2500 foreground pixels for fast K-Means++
  const step = Math.max(1, Math.floor(fgIndices.length / 2500));
  const samples: [number, number, number][] = [];
  for (let k = 0; k < fgIndices.length; k += step) {
    const o = fgIndices[k] * 3;
    samples.push([labBuf[o], labBuf[o + 1], labBuf[o + 2]]);
  }

  // Pick initial centroid: mean of samples, then deterministic farthest-point K-Means++
  const mean: [number, number, number] = [0, 0, 0];
  for (const s of samples) {
    mean[0] += s[0];
    mean[1] += s[1];
    mean[2] += s[2];
  }
  mean[0] /= samples.length;
  mean[1] /= samples.length;
  mean[2] /= samples.length;

  let firstIdx = 0;
  let minD = Infinity;
  for (let i = 0; i < samples.length; i++) {
    const d = deltaE76(samples[i], mean);
    if (d < minD) {
      minD = d;
      firstIdx = i;
    }
  }

  const centroids: [number, number, number][] = [[...samples[firstIdx]]];
  while (centroids.length < maxClusters) {
    let bestIdx = -1;
    let bestDist = 0;
    for (let i = 0; i < samples.length; i++) {
      let nearest = Infinity;
      for (const c of centroids) {
        const d = deltaE76(samples[i], c);
        if (d < nearest) nearest = d;
      }
      if (nearest > bestDist) {
        bestDist = nearest;
        bestIdx = i;
      }
    }
    if (bestIdx < 0 || bestDist < 18) break;
    centroids.push([...samples[bestIdx]]);
  }

  // Run 8 iterations of K-Means
  const sampleAssign = new Int16Array(samples.length);
  for (let iter = 0; iter < 8; iter++) {
    const sums = centroids.map(() => [0, 0, 0, 0]);
    for (let i = 0; i < samples.length; i++) {
      let bestC = 0;
      let bestD = Infinity;
      for (let c = 0; c < centroids.length; c++) {
        const d = deltaE76(samples[i], centroids[c]);
        if (d < bestD) {
          bestD = d;
          bestC = c;
        }
      }
      sampleAssign[i] = bestC;
      sums[bestC][0] += samples[i][0];
      sums[bestC][1] += samples[i][1];
      sums[bestC][2] += samples[i][2];
      sums[bestC][3] += 1;
    }
    for (let c = 0; c < centroids.length; c++) {
      if (sums[c][3] > 0) {
        centroids[c] = [
          sums[c][0] / sums[c][3],
          sums[c][1] / sums[c][3],
          sums[c][2] / sums[c][3],
        ];
      }
    }
  }

  // Merge centroids that drifted within Delta-E < 13 or ended up tiny (< 0.18%)
  // Also absorb pale neutral shadow-fold clusters into light/white garment bodies.
  const counts = new Array(centroids.length).fill(0);
  for (let i = 0; i < samples.length; i++) counts[sampleAssign[i]]++;

  const activeCentroids: [number, number, number][] = [];
  const orderBySize = centroids
    .map((c, i) => ({ c, count: counts[i] }))
    .sort((a, b) => b.count - a.count);

  const mainBodyCenter = orderBySize[0]?.c ?? centroids[0];
  const bodyL = mainBodyCenter[0];
  const bodyA = mainBodyCenter[1];
  const bodyB = mainBodyCenter[2];
  const bodyChroma = Math.hypot(bodyA, bodyB);
  const bodyHue = Math.atan2(bodyB, bodyA);
  const isLightNeutralBody = bodyL >= 75 && bodyChroma < 12;

  const angularDiffDeg = (rad1: number, rad2: number): number => {
    let diff = Math.abs(rad1 - rad2);
    if (diff > Math.PI) diff = Math.PI * 2 - diff;
    return (diff * 180) / Math.PI;
  };

  for (const item of orderBySize) {
    if (item.count === 0) continue;
    if (activeCentroids.length > 0 && item.count / samples.length < 0.0018) continue;
    if (activeCentroids.length > 0) {
      const itemChroma = Math.hypot(item.c[1], item.c[2]);
      const chromaDelta = Math.hypot(item.c[1] - bodyA, item.c[2] - bodyB);
      // Light/white neutral body: absorb neutral shadow folds even when up to 28 L* darker
      if (
        isLightNeutralBody &&
        item.c[0] >= bodyL - 28 &&
        itemChroma < 10 &&
        chromaDelta < 8
      ) {
        continue;
      }
      // Colored body: absorb same-dye deeper lighting creases (same hue, slightly lower L*)
      if (
        bodyChroma >= 12 &&
        item.c[0] < bodyL &&
        bodyL - item.c[0] <= 22 &&
        itemChroma >= 6 &&
        chromaDelta < 9 &&
        angularDiffDeg(Math.atan2(item.c[2], item.c[1]), bodyHue) <= 16
      ) {
        continue;
      }
    }
    const tooClose = activeCentroids.some((ac) => deltaE76(ac, item.c) < 13);
    if (!tooClose) activeCentroids.push(item.c);
  }
  if (activeCentroids.length === 0) activeCentroids.push(centroids[0]);

  // Assign every foreground pixel (fgMask >= 40) to nearest active centroid.
  // Use chromaticity-first distance for c === 0 on same-fabric lighting shadow pixels so
  // medium-grey prints/hangtags cannot steal shadow folds from Thân & Tay (Vải chính).
  for (let i = 0; i < count; i++) {
    if (fgMask[i] < 40) continue;
    const lo = i * 3;
    const pL = labBuf[lo];
    const pA = labBuf[lo + 1];
    const pB = labBuf[lo + 2];
    const pChroma = Math.hypot(pA, pB);
    const pChromaDelta = Math.hypot(pA - bodyA, pB - bodyB);
    const isLightShadow =
      isLightNeutralBody && pL >= bodyL - 26 && pChroma < 8.5 && pChromaDelta < 7;
    const isColoredShadow =
      bodyChroma >= 12 &&
      pL < bodyL &&
      bodyL - pL <= 20 &&
      pChroma >= 6 &&
      pChromaDelta < 8 &&
      angularDiffDeg(Math.atan2(pB, pA), bodyHue) <= 15;
    const useChromaFirstBody = isLightShadow || isColoredShadow;

    let bestC = 0;
    let bestD = Infinity;
    for (let c = 0; c < activeCentroids.length; c++) {
      let d: number;
      if (c === 0 && useChromaFirstBody) {
        const ref = activeCentroids[0];
        const dL = 0.48 * (pL - ref[0]);
        const da = pA - ref[1];
        const db = pB - ref[2];
        d = Math.sqrt(dL * dL + da * da + db * db);
      } else {
        d = labDistAt(labBuf, i, activeCentroids[c]);
      }
      if (d < bestD) {
        bestD = d;
        bestC = c;
      }
    }
    layerMap[i] = bestC;
  }

  // Isolated-speckle denoiser: only replace single/pair noise dots (sameNeighbors <= 1)
  // so 2-3px wide shoulder stripes and fine piping stay 100% intact.
  const smoothed = new Int16Array(layerMap);
  const vote = new Int16Array(activeCentroids.length);
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const idx = y * width + x;
      const selfCid = layerMap[idx];
      if (selfCid < 0) continue;
      let sameNeighbors = 0;
      vote.fill(0);
      for (let ky = -1; ky <= 1; ky++) {
        for (let kx = -1; kx <= 1; kx++) {
          if (kx === 0 && ky === 0) continue;
          const v = layerMap[(y + ky) * width + (x + kx)];
          if (v >= 0) {
            vote[v]++;
            if (v === selfCid) sameNeighbors++;
          }
        }
      }
      if (sameNeighbors >= 2) continue;
      let win = selfCid;
      let winCnt = 0;
      for (let c = 0; c < vote.length; c++) {
        if (c !== selfCid && vote[c] > winCnt) {
          winCnt = vote[c];
          win = c;
        }
      }
      if (winCnt > 0) smoothed[idx] = win;
    }
  }

  // Spatial Connected-Component Garment Anatomy Splitting:
  // Separates Body (0) from accent pixels (>0), then classifies each connected accent
  // component by anatomy so left+right shoulder stripes merge into ONE layer while
  // interior chest prints / hangtags / neck labels are auto-LOCKED as "Logo / Chữ in / Tag".
  let bodyCluster = 0;
  let bodyMaxCount = -1;
  const clusterTotals = new Int32Array(activeCentroids.length);
  for (let i = 0; i < count; i++) {
    const cid = smoothed[i];
    if (cid >= 0) {
      clusterTotals[cid]++;
      if (clusterTotals[cid] > bodyMaxCount) {
        bodyMaxCount = clusterTotals[cid];
        bodyCluster = cid;
      }
    }
  }

  const bbox = { minX, maxX, minY, maxY };
  const bw = Math.max(1, maxX - minX);
  const bh = Math.max(1, maxY - minY);
  const edgeMargin = Math.max(4, Math.round(bw * 0.045));
  const totalFg = fgIndices.length;

  // Build accent binary mask + bridged mask (radius 2) so double stripes / multi-letter prints stay grouped
  const accentRaw = new Uint8Array(count);
  let accentCount = 0;
  for (let i = 0; i < count; i++) {
    if (smoothed[i] >= 0 && smoothed[i] !== bodyCluster) {
      accentRaw[i] = 1;
      accentCount++;
    }
  }

  // If no accents exist, return single base layer
  if (accentCount === 0) {
    let sL = 0;
    let sA = 0;
    let sB = 0;
    let cnt = 0;
    const singleMap = new Int16Array(count);
    for (let i = 0; i < count; i++) {
      if (smoothed[i] >= 0) {
        singleMap[i] = 0;
        const o = i * 3;
        sL += labBuf[o];
        sA += labBuf[o + 1];
        sB += labBuf[o + 2];
        cnt++;
      } else {
        singleMap[i] = -1;
      }
    }
    const avgLab: [number, number, number] = cnt > 0 ? [sL / cnt, sA / cnt, sB / cnt] : [90, 0, 0];
    const [pr, pg, pb] = labToRgb(avgLab[0], avgLab[1], avgLab[2]);
    const bodyName =
      subjectMode === "lower"
        ? "Quần (Vải chính)"
        : subjectMode === "both"
          ? "Thân & Tay Áo (Vải chính)"
          : "Thân & Tay (Vải chính)";
    return {
      layers: [
        {
          id: "layer-body",
          name: bodyName,
          role: "body",
          locked: false,
          visible: true,
          previewColor: rgbToHex(pr, pg, pb),
          originalLab: avgLab,
          pixelCount: cnt,
        },
      ],
      layerMap: singleMap,
    };
  }

  // Mark foreground pixels lying near the outer garment silhouette edge
  const nearOuterEdge = new Uint8Array(count);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      if (fgMask[idx] < 40) continue;
      let touches = false;
      for (let d = 0; d < 4 && !touches; d++) {
        const dxStep = d === 0 ? edgeMargin : d === 1 ? -edgeMargin : 0;
        const dyStep = d === 2 ? edgeMargin : d === 3 ? -edgeMargin : 0;
        const nx = x + dxStep;
        const ny = y + dyStep;
        if (nx < 0 || ny < 0 || nx >= width || ny >= height || fgMask[ny * width + nx] < 40) {
          touches = true;
        }
      }
      if (!touches) {
        const diag = Math.max(2, Math.round(edgeMargin * 0.7));
        for (const [sx, sy] of [
          [diag, diag],
          [-diag, diag],
          [diag, -diag],
          [-diag, -diag],
        ]) {
          const nx = x + sx;
          const ny = y + sy;
          if (nx < 0 || ny < 0 || nx >= width || ny >= height || fgMask[ny * width + nx] < 40) {
            touches = true;
            break;
          }
        }
      }
      if (touches) nearOuterEdge[idx] = 1;
    }
  }

  // Per-column silhouette bounds for accurate collar / shoulder-tape / sleeve-cuff anatomy
  const colTopY = new Int32Array(width).fill(height);
  const sleeveBotY = new Int32Array(width).fill(-1);
  const sleeveMaxY = Math.floor(minY + bh * 0.65);
  const leftSleeveEdgeX = minX + bw * 0.3;
  const rightSleeveEdgeX = minX + bw * 0.7;
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      if (fgMask[y * width + x] < 128) continue;
      if (y < colTopY[x]) colTopY[x] = y;
      if (y <= sleeveMaxY && (x < leftSleeveEdgeX || x > rightSleeveEdgeX)) {
        if (y > sleeveBotY[x]) sleeveBotY[x] = y;
      }
    }
  }

  const slopeBand = Math.max(8, bh * 0.055);
  const cuffBand = Math.max(12, bh * 0.1);

  // Per-cluster connected components (NO cross-color welding between e.g. orange stripe and white collar/cuffs)
  const compLabels = new Int32Array(count);
  const compClusterIds: number[] = [0];
  const queue = new Int32Array(count);
  const dx4 = [1, -1, 0, 0];
  const dy4 = [0, 0, 1, -1];
  let nextComp = 1;

  interface AccentComp {
    lbl: number;
    cid: number;
    rawCount: number;
    outerEdgeCount: number;
    topEdgeCount: number;
    topSlopeCount: number;
    botCuffCount: number;
    sumX: number;
    sumY: number;
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
    sumL: number;
    sumA: number;
    sumB: number;
    bucket: "collar" | "cuff" | "stripe" | "logo" | "trim";
    isSpanningCollarSleeve: boolean;
  }
  const compList: AccentComp[] = [];
  const clusterMask = new Uint8Array(count);
  const localVisited = new Uint8Array(count);

  for (let cid = 0; cid < activeCentroids.length; cid++) {
    if (cid === bodyCluster) continue;
    let hasClusterPx = false;
    clusterMask.fill(0);
    for (let i = 0; i < count; i++) {
      if (smoothed[i] === cid) {
        clusterMask[i] = 1;
        hasClusterPx = true;
      }
    }
    if (!hasClusterPx) continue;

    // Bridge 1px within THIS color cluster only so same-color double stripes/letters stay grouped
    // without ever welding or overwriting pixels belonging to other color clusters.
    const bridged = dilateBinaryLocal(clusterMask, width, height, 1);
    localVisited.fill(0);
    for (let i = 0; i < count; i++) {
      if (clusterMask[i] === 0 || localVisited[i] !== 0) continue;
      const lbl = nextComp++;
      compClusterIds.push(cid);
      let head = 0;
      let tail = 0;
      localVisited[i] = 1;
      queue[tail++] = i;

      const info: AccentComp = {
        lbl,
        cid,
        rawCount: 0,
        outerEdgeCount: 0,
        topEdgeCount: 0,
        topSlopeCount: 0,
        botCuffCount: 0,
        sumX: 0,
        sumY: 0,
        minX: width,
        maxX: 0,
        minY: height,
        maxY: 0,
        sumL: 0,
        sumA: 0,
        sumB: 0,
        bucket: "trim",
        isSpanningCollarSleeve: false,
      };

      while (head < tail) {
        const curr = queue[head++];
        const x = curr % width;
        const y = (curr - x) / width;
        if (clusterMask[curr] > 0) {
          compLabels[curr] = lbl;
          info.rawCount++;
          if (nearOuterEdge[curr] > 0) {
            info.outerEdgeCount++;
            if ((y - minY) / bh < 0.24) info.topEdgeCount++;
          }
          const distTop = colTopY[x] < height ? y - colTopY[x] : Infinity;
          const distBot = sleeveBotY[x] >= 0 ? sleeveBotY[x] - y : Infinity;
          if (distBot <= cuffBand && distBot < distTop) {
            info.botCuffCount++;
          } else if (distTop <= slopeBand && distTop <= distBot) {
            info.topSlopeCount++;
          }
          info.sumX += x;
          info.sumY += y;
          if (x < info.minX) info.minX = x;
          if (x > info.maxX) info.maxX = x;
          if (y < info.minY) info.minY = y;
          if (y > info.maxY) info.maxY = y;
          const o = curr * 3;
          info.sumL += labBuf[o];
          info.sumA += labBuf[o + 1];
          info.sumB += labBuf[o + 2];
        }
        for (let d = 0; d < 4; d++) {
          const nx = x + dx4[d];
          const ny = y + dy4[d];
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          const nIdx = ny * width + nx;
          if (bridged[nIdx] > 0 && localVisited[nIdx] === 0) {
            localVisited[nIdx] = 1;
            queue[tail++] = nIdx;
          }
        }
      }

      if (info.rawCount > 0) compList.push(info);
    }
  }

  // Classify each connected component into semantic factory garment buckets
  const splitNeckHangtagLbls = new Set<number>();
  const spanningCompLbls = new Set<number>();
  for (const c of compList) {
    const cxNorm = (c.sumX / c.rawCount - minX) / bw;
    const cyNorm = (c.sumY / c.rawCount - minY) / bh;
    const topNorm = (c.minY - minY) / bh;
    const relW = (c.maxX - c.minX) / bw;
    const relH = (c.maxY - c.minY) / bh;
    const areaRatio = c.rawCount / Math.max(1, totalFg);
    const outerRatio = c.outerEdgeCount / c.rawCount;
    const topSlopeFrac = c.topSlopeCount / c.rawCount;
    const botCuffFrac = c.botCuffCount / c.rawCount;

    const isSpanningCollarSleeve =
      subjectMode !== "lower" &&
      (c.topEdgeCount > 0 || topNorm < 0.12) &&
      relW > 0.56 &&
      areaRatio < 0.35;

    const isPlacketButton =
      subjectMode !== "lower" &&
      cxNorm >= 0.45 &&
      cxNorm <= 0.55 &&
      cyNorm >= 0.16 &&
      cyNorm <= 0.38 &&
      areaRatio < 0.004 &&
      relW < 0.06 &&
      relH < 0.06 &&
      outerRatio < 0.04;

    const touchesNeckOpening =
      subjectMode !== "lower" &&
      cyNorm < 0.22 &&
      relH < 0.22 &&
      cxNorm > 0.28 &&
      cxNorm < 0.72 &&
      relW >= 0.14 &&
      relW < 0.54 &&
      areaRatio < 0.16 &&
      (c.topEdgeCount > 0 || topNorm < 0.1);

    const isMergedCollarAndHangtag =
      subjectMode !== "lower" &&
      (c.topEdgeCount > 0 || topNorm < 0.1) &&
      cxNorm > 0.28 &&
      cxNorm < 0.72 &&
      relH >= 0.2 &&
      relW >= 0.14 &&
      relW < 0.58 &&
      areaRatio < 0.22;

    const isSleeveOrShoulder =
      subjectMode !== "lower" &&
      cyNorm < 0.62 &&
      (cxNorm < 0.34 || cxNorm > 0.66) &&
      outerRatio >= 0.08 &&
      areaRatio < 0.22;

    const isCuff =
      isSleeveOrShoulder &&
      botCuffFrac >= 0.45 &&
      topSlopeFrac < 0.45 &&
      cyNorm >= 0.24;

    const isStripe = isSleeveOrShoulder && !isCuff;

    const compW = Math.max(1, c.maxX - c.minX + 1);
    const compH = Math.max(1, c.maxY - c.minY + 1);
    const compAspect = compW / compH;
    const compFillRatio = c.rawCount / (compW * compH);

    // Wide solid horizontal chest stripe / color-block panel (e.g. TPJ-350 double navy chest bars)
    // spans across most of the torso width with dense solid fill — unlock as fabric trim, never lock as logo.
    const isHorizontalChestBand =
      subjectMode !== "lower" &&
      relW >= 0.38 &&
      compAspect >= 2.2 &&
      compFillRatio >= 0.48 &&
      cyNorm >= 0.16 &&
      cyNorm <= 0.85;

    const isCenteredHangtag =
      subjectMode !== "lower" &&
      !isHorizontalChestBand &&
      cxNorm > 0.3 &&
      cxNorm < 0.7 &&
      cyNorm > 0.18 &&
      cyNorm < 0.6 &&
      relW < 0.32 &&
      areaRatio < 0.14;

    const isSmallWovenBadge =
      !isHorizontalChestBand &&
      areaRatio < 0.025 &&
      outerRatio < 0.04 &&
      cxNorm > 0.12 &&
      cxNorm < 0.88 &&
      cyNorm > 0.08 &&
      cyNorm < 0.95;

    const isInnerNeckLabel =
      subjectMode !== "lower" &&
      !isHorizontalChestBand &&
      cxNorm >= 0.36 &&
      cxNorm <= 0.64 &&
      cyNorm >= 0.02 &&
      cyNorm <= 0.18 &&
      relW < 0.14 &&
      relH < 0.12 &&
      areaRatio < 0.02;

    const isInteriorLogoOrTag =
      !isHorizontalChestBand &&
      ((cxNorm > 0.18 &&
        cxNorm < 0.82 &&
        cyNorm > 0.08 &&
        cyNorm < 0.82 &&
        outerRatio < 0.07 &&
        areaRatio < 0.14) ||
        isCenteredHangtag ||
        isSmallWovenBadge ||
        isInnerNeckLabel ||
        isPlacketButton);

    if (isSpanningCollarSleeve) {
      c.isSpanningCollarSleeve = true;
      c.bucket = "collar";
      spanningCompLbls.add(c.lbl);
    } else if (isPlacketButton || isInnerNeckLabel) {
      c.bucket = "logo";
    } else if (isMergedCollarAndHangtag) {
      c.bucket = "collar";
      splitNeckHangtagLbls.add(c.lbl);
    } else if (touchesNeckOpening) c.bucket = "collar";
    else if (isCuff) c.bucket = "cuff";
    else if (isStripe) c.bucket = "stripe";
    else if (isHorizontalChestBand) c.bucket = "trim";
    else if (isInteriorLogoOrTag) c.bucket = "logo";
    else c.bucket = "trim";
  }

  // Assign each pixel of a spanning same-color collar+shoulder+cuff component by exact silhouette anatomy
  const classifySpanningPixel = (x: number, y: number): "collar" | "cuff" | "stripe" | "trim" => {
    const xNorm = (x - minX) / bw;
    const yNorm = (y - minY) / bh;
    if (xNorm >= 0.3 && xNorm <= 0.7 && yNorm < 0.25) return "collar";
    if ((xNorm < 0.3 || xNorm > 0.7) && yNorm < 0.65) {
      const distTop = colTopY[x] < height ? y - colTopY[x] : Infinity;
      const distBot = sleeveBotY[x] >= 0 ? sleeveBotY[x] - y : Infinity;
      if (distBot <= cuffBand && distBot < distTop) return "cuff";
      if (distTop <= slopeBand && distTop <= distBot) return "stripe";
      return distBot < distTop ? "cuff" : "stripe";
    }
    return "trim";
  };

  // Layer 3: Soft-gradient shadow-fold reabsorption (strictly for "trim" components —
  // never touches collar, cuff, stripe, or logo). Reabsorbs gradual lighting creases whose
  // boundary against bodyCluster is soft (mean step Delta-E < 11).
  const shadowTrimCandidates = new Set<number>();
  for (const c of compList) {
    if (c.bucket !== "trim") continue;
    const meanL = c.sumL / c.rawCount;
    const meanA = c.sumA / c.rawCount;
    const meanB = c.sumB / c.rawCount;
    const meanChroma = Math.hypot(meanA, meanB);
    const chromaDelta = Math.hypot(meanA - bodyA, meanB - bodyB);
    const isNeutralCrease =
      isLightNeutralBody &&
      meanL >= bodyL - 28 &&
      meanChroma < 9.5 &&
      chromaDelta < 7.5;
    const isSameDyeCrease =
      bodyChroma >= 12 &&
      meanL < bodyL &&
      bodyL - meanL <= 22 &&
      meanChroma >= 6 &&
      chromaDelta < 8.5 &&
      angularDiffDeg(Math.atan2(meanB, meanA), bodyHue) <= 16;
    if (isNeutralCrease || isSameDyeCrease) {
      shadowTrimCandidates.add(c.lbl);
    }
  }

  if (shadowTrimCandidates.size > 0) {
    const bSum = new Map<number, number>();
    const bCnt = new Map<number, number>();
    for (let y = 0; y < height; y++) {
      const rowOff = y * width;
      for (let x = 0; x < width; x++) {
        const idx = rowOff + x;
        const lbl = compLabels[idx];
        if (lbl <= 0 || !shadowTrimCandidates.has(lbl)) continue;
        for (let d = 0; d < 4; d++) {
          const nx = x + dx4[d];
          const ny = y + dy4[d];
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          const nIdx = ny * width + nx;
          if (smoothed[nIdx] === bodyCluster) {
            const de = labStepDist(labBuf, idx, nIdx);
            bSum.set(lbl, (bSum.get(lbl) ?? 0) + de);
            bCnt.set(lbl, (bCnt.get(lbl) ?? 0) + 1);
          }
        }
      }
    }

    const reabsorbLbls = new Set<number>();
    for (const lbl of shadowTrimCandidates) {
      const cnt = bCnt.get(lbl) ?? 0;
      if (cnt > 0 && (bSum.get(lbl) ?? 0) / cnt < 11) {
        reabsorbLbls.add(lbl);
      }
    }
    if (reabsorbLbls.size > 0) {
      for (let i = 0; i < count; i++) {
        if (reabsorbLbls.has(compLabels[i])) {
          smoothed[i] = bodyCluster;
          accentRaw[i] = 0;
          compLabels[i] = 0;
        }
      }
      for (const c of compList) {
        if (reabsorbLbls.has(c.lbl)) c.rawCount = 0;
      }
    }
  }

  // Assign each pixel to a final bucket map
  const bucketByCompLbl = new Map<number, "collar" | "cuff" | "stripe" | "logo" | "trim">();
  for (const c of compList) {
    if (c.rawCount > 0) bucketByCompLbl.set(c.lbl, c.bucket);
  }

  // Precompute per-row horizontal spans for merged collar+hangtag components
  interface NeckSplitStats {
    rowMinX: Int32Array;
    rowMaxX: Int32Array;
    collarMaxSpan: number;
    rowOfMaxSpan: number;
  }
  const neckSplitStats = new Map<number, NeckSplitStats>();
  if (splitNeckHangtagLbls.size > 0) {
    for (const cLbl of splitNeckHangtagLbls) {
      const rowMinX = new Int32Array(height).fill(width);
      const rowMaxX = new Int32Array(height).fill(-1);
      neckSplitStats.set(cLbl, {
        rowMinX,
        rowMaxX,
        collarMaxSpan: 0,
        rowOfMaxSpan: minY,
      });
    }
    for (let i = 0; i < count; i++) {
      if (accentRaw[i] === 0) continue;
      const stats = neckSplitStats.get(compLabels[i]);
      if (!stats) continue;
      const x = i % width;
      const y = (i - x) / width;
      if (x < stats.rowMinX[y]) stats.rowMinX[y] = x;
      if (x > stats.rowMaxX[y]) stats.rowMaxX[y] = x;
    }
    const maxCollarY = Math.min(height - 1, Math.floor(minY + bh * 0.15));
    for (const stats of neckSplitStats.values()) {
      for (let y = minY; y <= maxCollarY; y++) {
        const span = stats.rowMaxX[y] - stats.rowMinX[y];
        if (span > stats.collarMaxSpan) {
          stats.collarMaxSpan = span;
          stats.rowOfMaxSpan = y;
        }
      }
    }
  }

  const isPixelSplitHangtag = (i: number, cLbl: number): boolean => {
    const info = neckSplitStats.get(cLbl);
    if (!info) return false;
    const y = Math.floor(i / width);
    const yNorm = (y - minY) / bh;
    if (yNorm >= 0.18) return true;
    if (y > info.rowOfMaxSpan && info.collarMaxSpan > 0) {
      const rowSpan = (info.rowMaxX[y] ?? -1) - (info.rowMinX[y] ?? 0);
      if (rowSpan >= 0 && rowSpan <= info.collarMaxSpan * 0.58) {
        return true;
      }
    }
    return false;
  };

  // Resolve pixel bucket + color group for stripe (up to 2 colors) & trim (up to 3 colors)
  const stripeGroupCenters: [number, number, number][] = [];
  const stripeGroupByComp = new Map<number, number>();
  const trimGroupCenters: [number, number, number][] = [];
  const trimGroupByComp = new Map<number, number>();

  for (const sc of compList) {
    if (sc.rawCount <= 0) continue;
    const isStripeCandidate = sc.bucket === "stripe" || spanningCompLbls.has(sc.lbl);
    if (isStripeCandidate) {
      const cid = sc.cid;
      const lab = activeCentroids[cid];
      let found = -1;
      for (let g = 0; g < stripeGroupCenters.length; g++) {
        if (deltaE76(lab, stripeGroupCenters[g]) < 26) {
          found = g;
          break;
        }
      }
      if (found < 0 && stripeGroupCenters.length < 2) {
        found = stripeGroupCenters.length;
        stripeGroupCenters.push(lab);
      } else if (found < 0) {
        found = 0;
      }
      stripeGroupByComp.set(sc.lbl, found);
    }
    if (sc.bucket === "trim" || spanningCompLbls.has(sc.lbl)) {
      const lab: [number, number, number] = [
        sc.sumL / sc.rawCount,
        sc.sumA / sc.rawCount,
        sc.sumB / sc.rawCount,
      ];
      let found = -1;
      for (let g = 0; g < trimGroupCenters.length; g++) {
        if (deltaE76(lab, trimGroupCenters[g]) < 26) {
          found = g;
          break;
        }
      }
      if (found < 0 && trimGroupCenters.length < 3) {
        found = trimGroupCenters.length;
        trimGroupCenters.push(lab);
      } else if (found < 0) {
        found = 0;
      }
      trimGroupByComp.set(sc.lbl, found);
    }
  }

  const getPixelBucket = (i: number): "collar" | "cuff" | "stripe" | "logo" | "trim" => {
    const cLbl = compLabels[i];
    if (isPixelSplitHangtag(i, cLbl)) return "logo";
    if (spanningCompLbls.has(cLbl)) {
      const x = i % width;
      const y = (i - x) / width;
      return classifySpanningPixel(x, y);
    }
    return bucketByCompLbl.get(cLbl) ?? "trim";
  };

  const minLayerPixels = Math.max(2, Math.floor(totalFg * 0.001));
  const hasBucket = { collar: 0, cuff: 0, logo: 0 };
  const stripeCounts = new Array(stripeGroupCenters.length).fill(0);
  const trimCounts = new Array(trimGroupCenters.length).fill(0);

  for (let i = 0; i < count; i++) {
    if (accentRaw[i] === 0) continue;
    const cLbl = compLabels[i];
    const b = getPixelBucket(i);
    if (b === "collar") hasBucket.collar++;
    else if (b === "cuff") hasBucket.cuff++;
    else if (b === "logo") hasBucket.logo++;
    else if (b === "stripe") {
      const g = stripeGroupByComp.get(cLbl) ?? 0;
      if (g < stripeCounts.length) stripeCounts[g]++;
    } else {
      const g = trimGroupByComp.get(cLbl) ?? 0;
      if (g < trimCounts.length) trimCounts[g]++;
    }
  }

  const bodyName =
    subjectMode === "lower"
      ? "Quần (Vải chính)"
      : subjectMode === "both"
        ? "Thân & Tay Áo (Vải chính)"
        : "Thân & Tay (Vải chính)";

  const layerDefs: {
    id: string;
    name: string;
    role: GarmentLayerRole;
    locked: boolean;
  }[] = [{ id: "layer-body", name: bodyName, role: "body", locked: false }];

  let collarIdx = -1;
  if (hasBucket.collar >= minLayerPixels) {
    collarIdx = layerDefs.length;
    layerDefs.push({ id: "layer-collar", name: "Bo cổ", role: "collar", locked: false });
  }
  let cuffIdx = -1;
  if (hasBucket.cuff >= minLayerPixels) {
    cuffIdx = layerDefs.length;
    layerDefs.push({ id: "layer-cuff", name: "Bo tay", role: "cuff", locked: false });
  }
  const activeStripeGroups = stripeCounts.filter((cnt) => cnt >= minLayerPixels).length;
  const stripeLayerIdxByGroup = new Map<number, number>();
  let stripeNum = 1;
  for (let g = 0; g < stripeGroupCenters.length; g++) {
    if (stripeCounts[g] >= minLayerPixels) {
      stripeLayerIdxByGroup.set(g, layerDefs.length);
      layerDefs.push({
        id: activeStripeGroups === 1 ? "layer-stripe" : `layer-stripe-${stripeNum}`,
        name: activeStripeGroups === 1 ? "Dây vai / Sọc vai" : `Dây vai / Sọc vai ${stripeNum}`,
        role: "stripe",
        locked: false,
      });
      stripeNum++;
    }
  }
  const trimLayerIdxByGroup = new Map<number, number>();
  let trimNum = 1;
  for (let g = 0; g < trimGroupCenters.length; g++) {
    if (trimCounts[g] >= minLayerPixels) {
      trimLayerIdxByGroup.set(g, layerDefs.length);
      layerDefs.push({
        id: `layer-trim-${trimNum}`,
        name: trimGroupCenters.length === 1 ? "Phối màu / Viền" : `Phối màu / Viền ${trimNum}`,
        role: "trim",
        locked: false,
      });
      trimNum++;
    }
  }
  let logoIdx = -1;
  if (hasBucket.logo >= minLayerPixels) {
    logoIdx = layerDefs.length;
    layerDefs.push({
      id: "layer-logo",
      name: "Logo / Mạc cổ / Tag",
      role: "logo",
      locked: true,
    });
  }

  const finalMap = new Int16Array(count);
  for (let i = 0; i < count; i++) {
    if (smoothed[i] < 0) {
      finalMap[i] = -1;
      continue;
    }
    let target = 0;
    if (smoothed[i] !== bodyCluster) {
      const cLbl = compLabels[i];
      const b = getPixelBucket(i);
      if (b === "collar" && collarIdx >= 0) target = collarIdx;
      else if (b === "cuff" && cuffIdx >= 0) target = cuffIdx;
      else if (b === "stripe") {
        const g = stripeGroupByComp.get(cLbl) ?? 0;
        const mapped = stripeLayerIdxByGroup.get(g);
        target = mapped !== undefined ? mapped : 0;
      } else if (b === "logo" && logoIdx >= 0) target = logoIdx;
      else if (b === "trim") {
        const g = trimGroupByComp.get(cLbl) ?? 0;
        const mapped = trimLayerIdxByGroup.get(g);
        target = mapped !== undefined ? mapped : 0;
      } else {
        target = 0;
      }
    }
    finalMap[i] = target;
  }

  // Automatic Neck Label (Mạc cổ) extraction when a dark label matches the dark body color:
  // Any body pixel island inside the collar box unreachable from the main torso without crossing
  // collar pixels is isolated inside the collar (e.g. woven POLOMIMIN label) -> route to locked Logo.
  if (subjectMode !== "lower" && collarIdx >= 0) {
    const torsoReachable = new Uint8Array(count);
    let rHead = 0;
    let rTail = 0;
    const tY0 = Math.floor(minY + bh * 0.35);
    const tX0 = Math.floor(minX + bw * 0.25);
    const tX1 = Math.ceil(minX + bw * 0.75);
    for (let y = tY0; y <= maxY; y++) {
      for (let x = tX0; x <= tX1; x++) {
        const idx = y * width + x;
        if (finalMap[idx] === 0 && torsoReachable[idx] === 0) {
          torsoReachable[idx] = 1;
          queue[rTail++] = idx;
        }
      }
    }
    while (rHead < rTail) {
      const curr = queue[rHead++];
      const cx = curr % width;
      const cy = (curr - cx) / width;
      for (let d = 0; d < 4; d++) {
        const nx = cx + dx4[d];
        const ny = cy + dy4[d];
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
        const nIdx = ny * width + nx;
        if (finalMap[nIdx] === 0 && torsoReachable[nIdx] === 0) {
          torsoReachable[nIdx] = 1;
          queue[rTail++] = nIdx;
        }
      }
    }

    const nlX0 = Math.max(0, Math.floor(minX + bw * 0.37));
    const nlX1 = Math.min(width - 1, Math.ceil(minX + bw * 0.63));
    const nlY0 = Math.max(0, Math.floor(minY + bh * 0.04));
    const nlY1 = Math.min(height - 1, Math.ceil(minY + bh * 0.24));
    const nlMinArea = Math.max(12, Math.floor(totalFg * 0.0004));
    const nlMaxArea = totalFg * 0.015;
    const nlVisited = new Uint8Array(count);
    const neckLabelPixels: number[] = [];

    for (let y = nlY0; y <= nlY1; y++) {
      for (let x = nlX0; x <= nlX1; x++) {
        const start = y * width + x;
        if (finalMap[start] !== 0 || torsoReachable[start] !== 0 || nlVisited[start] !== 0) continue;
        const island: number[] = [];
        let iHead = 0;
        let iTail = 0;
        nlVisited[start] = 1;
        queue[iTail++] = start;
        while (iHead < iTail) {
          const curr = queue[iHead++];
          island.push(curr);
          const cx = curr % width;
          const cy = (curr - cx) / width;
          for (let d = 0; d < 4; d++) {
            const nx = cx + dx4[d];
            const ny = cy + dy4[d];
            if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
            const nIdx = ny * width + nx;
            if (finalMap[nIdx] === 0 && torsoReachable[nIdx] === 0 && nlVisited[nIdx] === 0) {
              nlVisited[nIdx] = 1;
              queue[iTail++] = nIdx;
            }
          }
        }
        if (island.length >= nlMinArea && island.length <= nlMaxArea) {
          for (let k = 0; k < island.length; k++) neckLabelPixels.push(island[k]);
        }
      }
    }

    if (neckLabelPixels.length > 0) {
      if (logoIdx < 0) {
        logoIdx = layerDefs.length;
        layerDefs.push({
          id: "layer-logo",
          name: "Logo / Mạc cổ / Tag",
          role: "logo",
          locked: true,
        });
      }
      for (let k = 0; k < neckLabelPixels.length; k++) {
        finalMap[neckLabelPixels[k]] = logoIdx;
      }
    }
  }

  const accStats = layerDefs.map(() => ({ sL: 0, sA: 0, sB: 0, cnt: 0 }));
  for (let i = 0; i < count; i++) {
    const t = finalMap[i];
    if (t < 0 || t >= accStats.length) continue;
    const o = i * 3;
    accStats[t].sL += labBuf[o];
    accStats[t].sA += labBuf[o + 1];
    accStats[t].sB += labBuf[o + 2];
    accStats[t].cnt++;
  }

  const layers: GarmentLayer[] = layerDefs.map((def, idx) => {
    const st = accStats[idx];
    const avgLab: [number, number, number] =
      st.cnt > 0 ? [st.sL / st.cnt, st.sA / st.cnt, st.sB / st.cnt] : [80, 0, 0];
    const [pr, pg, pb] = labToRgb(avgLab[0], avgLab[1], avgLab[2]);
    return {
      id: def.id,
      name: def.name,
      role: def.role,
      locked: def.locked,
      visible: true,
      previewColor: rgbToHex(pr, pg, pb),
      originalLab: avgLab,
      pixelCount: st.cnt,
    };
  });

  // Unused helper reference guard
  void bbox;
  return { layers, layerMap: finalMap };
}

export function recountLayerPixels(
  layerMap: Int16Array,
  layers: GarmentLayer[]
): GarmentLayer[] {
  const counts = new Int32Array(layers.length);
  for (let i = 0; i < layerMap.length; i++) {
    const id = layerMap[i];
    if (id >= 0 && id < counts.length) counts[id]++;
  }
  return layers.map((l, idx) => ({ ...l, pixelCount: counts[idx] }));
}

// ---------- 5. 2.5D SHADING-PRESERVING RECOLOR ----------

function computeWeaveOffset(
  weave: FabricWeaveType,
  x: number,
  y: number,
  intensity: number
): number {
  if (weave === "none" || intensity <= 0) return 0;
  if (weave === "cotton") {
    const s = Math.sin(x * 1.9 + y * 0.4) * Math.sin(y * 1.9 + x * 0.25);
    return s * 2.2 * intensity;
  }
  if (weave === "pique") {
    // Classic polo honeycomb micro-dots
    const mx = (x + (y % 4 >= 2 ? 2 : 0)) % 4;
    const my = y % 4;
    const cell = (mx === 1 || mx === 2) && (my === 1 || my === 2) ? 1 : -0.6;
    return cell * 2.8 * intensity;
  }
  // poly interlock fine vertical rib
  return Math.sin(x * 3.1) * 1.6 * intensity;
}

export function recolorGarment25D(
  sourceRgba: Uint8ClampedArray,
  fgMask: Uint8Array,
  layerMap: Int16Array,
  layers: GarmentLayer[],
  colorHexByLayerId: Record<string, string | null | undefined>,
  width: number,
  height: number,
  options?: RecolorOptions
): Uint8ClampedArray {
  const count = width * height;
  const out = new Uint8ClampedArray(count * 4);
  const shadingStrength = clamp(options?.shadingStrength ?? 1.0, 0.3, 1.5);
  const weave = options?.weave ?? "none";
  const weaveIntensity = clamp(options?.weaveIntensity ?? 0.45, 0, 1);
  const hasBg = typeof options?.backgroundHex === "string" && options.backgroundHex.trim().length > 0;
  const bgRgb: [number, number, number] = hasBg
    ? hexToRgb(options!.backgroundHex!)
    : [255, 255, 255];

  // Precompute target Lab + 78th-percentile reference luminance per active recolored layer
  const targetLabByIdx: ([number, number, number] | null)[] = new Array(layers.length).fill(null);
  const refLByIdx = new Float32Array(layers.length);
  const lumBuckets: number[][] = layers.map(() => []);

  for (let i = 0; i < layers.length; i++) {
    const layer = layers[i];
    if (layer.locked || !layer.visible) continue;
    const hex = colorHexByLayerId[layer.id];
    if (!hex) continue;
    const [tr, tg, tb] = hexToRgb(hex);
    targetLabByIdx[i] = rgbToLab(tr, tg, tb);
  }

  for (let i = 0; i < count; i++) {
    const lid = layerMap[i];
    if (lid < 0 || lid >= layers.length || !targetLabByIdx[lid]) continue;
    if (fgMask[i] < 40) continue;
    const o = i * 4;
    const [L] = rgbToLab(sourceRgba[o], sourceRgba[o + 1], sourceRgba[o + 2]);
    lumBuckets[lid].push(L);
  }

  for (let i = 0; i < layers.length; i++) {
    const arr = lumBuckets[i];
    if (arr.length === 0) {
      refLByIdx[i] = layers[i].originalLab[0] || 80;
      continue;
    }
    arr.sort((a, b) => a - b);
    const p78 = Math.min(arr.length - 1, Math.floor(arr.length * 0.78));
    refLByIdx[i] = Math.max(15, arr[p78]);
  }

  for (let i = 0; i < count; i++) {
    const o = i * 4;
    const alphaRaw = fgMask[i];

    if (alphaRaw === 0) {
      if (hasBg) {
        out[o] = bgRgb[0];
        out[o + 1] = bgRgb[1];
        out[o + 2] = bgRgb[2];
        out[o + 3] = 255;
      } else {
        out[o] = 0;
        out[o + 1] = 0;
        out[o + 2] = 0;
        out[o + 3] = 0;
      }
      continue;
    }

    const lid = layerMap[i];
    const layer = lid >= 0 && lid < layers.length ? layers[lid] : null;
    if (layer && !layer.visible) {
      if (hasBg) {
        out[o] = bgRgb[0];
        out[o + 1] = bgRgb[1];
        out[o + 2] = bgRgb[2];
        out[o + 3] = 255;
      } else {
        out[o] = 0;
        out[o + 1] = 0;
        out[o + 2] = 0;
        out[o + 3] = 0;
      }
      continue;
    }

    let r = sourceRgba[o];
    let g = sourceRgba[o + 1];
    let b = sourceRgba[o + 2];

    const targetLab = lid >= 0 && lid < layers.length ? targetLabByIdx[lid] : null;
    if (targetLab) {
      const [origL] = rgbToLab(r, g, b);
      const refL = refLByIdx[lid];
      const deltaL = origL - refL;
      const ratio = clamp(origL / Math.max(refL, 15), 0.15, 1.35);

      const tL = targetLab[0];
      const darkL = tL * (0.55 + 0.45 * ratio) + 0.35 * deltaL * shadingStrength;
      const lightL = tL + 0.85 * deltaL * shadingStrength;
      // Cubic smoothstep blend between dark (<= 30) and light (>= 75)
      const u = clamp((tL - 30) / 45, 0, 1);
      const blend = u * u * (3 - 2 * u);
      const x = i % width;
      const y = (i - x) / width;
      const weaveDelta = computeWeaveOffset(weave, x, y, weaveIntensity);

      const outL = clamp(darkL * (1 - blend) + lightL * blend + weaveDelta, 1, 99.5);
      const chromaScale = 0.85 + 0.15 * clamp(ratio, 0.3, 1.15);
      const outA = targetLab[1] * chromaScale;
      const outB = targetLab[2] * chromaScale;

      [r, g, b] = labToRgb(outL, outA, outB);
    }

    if (hasBg && alphaRaw < 255) {
      const a = alphaRaw / 255;
      out[o] = clampByte(r * a + bgRgb[0] * (1 - a));
      out[o + 1] = clampByte(g * a + bgRgb[1] * (1 - a));
      out[o + 2] = clampByte(b * a + bgRgb[2] * (1 - a));
      out[o + 3] = 255;
    } else {
      out[o] = r;
      out[o + 1] = g;
      out[o + 2] = b;
      out[o + 3] = alphaRaw;
    }
  }

  // Subpixel Cross-Layer Seam Anti-Aliasing:
  // Softens hard integer pixel boundaries strictly between two DIFFERENT layers
  // (e.g. diagonal raglan seam / round collar / cuff seam) so recolored parts never look jagged.
  const anyRecolored = targetLabByIdx.some(Boolean);
  if (anyRecolored && width >= 4 && height >= 4) {
    const rawCopy = new Uint8ClampedArray(out);
    for (let y = 1; y < height - 1; y++) {
      const rowOff = y * width;
      for (let x = 1; x < width - 1; x++) {
        const idx = rowOff + x;
        const lid = layerMap[idx];
        if (lid < 0 || fgMask[idx] < 60) continue;
        const l0 = layers[lid];
        if (!l0 || !l0.visible) continue;

        let diffNeighbors = 0;
        let sumR = 0;
        let sumG = 0;
        let sumB = 0;
        let wSum = 0;

        for (let ky = -1; ky <= 1; ky++) {
          for (let kx = -1; kx <= 1; kx++) {
            const nIdx = (y + ky) * width + (x + kx);
            const nLid = layerMap[nIdx];
            if (nLid < 0 || fgMask[nIdx] < 60) continue;
            if (nLid !== lid) diffNeighbors++;
            const w = kx === 0 && ky === 0 ? 3 : kx === 0 || ky === 0 ? 1.5 : 1;
            const no = nIdx * 4;
            sumR += rawCopy[no] * w;
            sumG += rawCopy[no + 1] * w;
            sumB += rawCopy[no + 2] * w;
            wSum += w;
          }
        }

        if (diffNeighbors > 0 && wSum > 0) {
          const o = idx * 4;
          const blendW = clamp(0.2 + diffNeighbors * 0.04, 0.2, 0.36);
          out[o] = clampByte(rawCopy[o] * (1 - blendW) + (sumR / wSum) * blendW);
          out[o + 1] = clampByte(rawCopy[o + 1] * (1 - blendW) + (sumG / wSum) * blendW);
          out[o + 2] = clampByte(rawCopy[o + 2] * (1 - blendW) + (sumB / wSum) * blendW);
        }
      }
    }
  }

  return out;
}

// ---------- 6. MARCHING SQUARES -> LAYERED CORELDRAW SVG ----------

interface Pt {
  x: number;
  y: number;
}

function perpendicularDistance(pt: Pt, lineStart: Pt, lineEnd: Pt): number {
  const dx = lineEnd.x - lineStart.x;
  const dy = lineEnd.y - lineStart.y;
  const mag = Math.sqrt(dx * dx + dy * dy);
  if (mag === 0) return Math.hypot(pt.x - lineStart.x, pt.y - lineStart.y);
  return Math.abs(dy * pt.x - dx * pt.y + lineEnd.x * lineStart.y - lineEnd.y * lineStart.x) / mag;
}

function simplifyDouglasPeucker(pts: Pt[], epsilon: number): Pt[] {
  if (pts.length <= 4 || epsilon <= 0) return pts;
  let maxDist = 0;
  let index = 0;
  const end = pts.length - 1;
  for (let i = 1; i < end; i++) {
    const d = perpendicularDistance(pts[i], pts[0], pts[end]);
    if (d > maxDist) {
      maxDist = d;
      index = i;
    }
  }
  if (maxDist > epsilon) {
    const left = simplifyDouglasPeucker(pts.slice(0, index + 1), epsilon);
    const right = simplifyDouglasPeucker(pts.slice(index), epsilon);
    return left.slice(0, -1).concat(right);
  }
  return [pts[0], pts[end]];
}

function smoothChaikinClosed(pts: Pt[], passes: number): Pt[] {
  let curr = pts;
  for (let p = 0; p < passes; p++) {
    if (curr.length < 3) break;
    const next: Pt[] = [];
    const n = curr.length;
    for (let i = 0; i < n; i++) {
      const a = curr[i];
      const b = curr[(i + 1) % n];
      next.push({ x: a.x * 0.75 + b.x * 0.25, y: a.y * 0.75 + b.y * 0.25 });
      next.push({ x: a.x * 0.25 + b.x * 0.75, y: a.y * 0.25 + b.y * 0.75 });
    }
    curr = next;
  }
  return curr;
}

function traceMaskContours(
  binary: Uint8Array,
  width: number,
  height: number
): Pt[][] {
  // Extract directed boundary edges on the pixel grid (consistent winding for even-odd fill)
  const key = (x: number, y: number) => `${x},${y}`;
  const adj = new Map<string, Pt[]>();
  const addEdge = (x1: number, y1: number, x2: number, y2: number) => {
    const k = key(x1, y1);
    const list = adj.get(k);
    if (list) list.push({ x: x2, y: y2 });
    else adj.set(k, [{ x: x2, y: y2 }]);
  };

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!binary[y * width + x]) continue;
      if (y === 0 || !binary[(y - 1) * width + x]) addEdge(x, y, x + 1, y);
      if (x === width - 1 || !binary[y * width + (x + 1)]) addEdge(x + 1, y, x + 1, y + 1);
      if (y === height - 1 || !binary[(y + 1) * width + x]) addEdge(x + 1, y + 1, x, y + 1);
      if (x === 0 || !binary[y * width + (x - 1)]) addEdge(x, y + 1, x, y);
    }
  }

  const loops: Pt[][] = [];
  while (adj.size > 0) {
    const firstEntry = adj.entries().next().value as [string, Pt[]] | undefined;
    if (!firstEntry) break;
    const [startKey] = firstEntry;
    const [sxStr, syStr] = startKey.split(",");
    let cx = parseInt(sxStr, 10);
    let cy = parseInt(syStr, 10);
    const startX = cx;
    const startY = cy;
    const loop: Pt[] = [{ x: cx, y: cy }];

    let guard = 0;
    const maxSteps = width * height * 2 + 100;
    while (guard++ < maxSteps) {
      const ck = key(cx, cy);
      const nextList = adj.get(ck);
      if (!nextList || nextList.length === 0) {
        adj.delete(ck);
        break;
      }
      const nxt = nextList.pop()!;
      if (nextList.length === 0) adj.delete(ck);
      if (nxt.x === startX && nxt.y === startY) break;
      loop.push(nxt);
      cx = nxt.x;
      cy = nxt.y;
    }

    if (loop.length >= 4) {
      loops.push(loop);
    }
  }
  return loops;
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function fmtNum(n: number): string {
  return Math.round(n * 10) / 10 === Math.round(n)
    ? String(Math.round(n))
    : (Math.round(n * 10) / 10).toString();
}

export function exportLayersToCorelSvg(
  layerMap: Int16Array,
  width: number,
  height: number,
  layers: GarmentLayer[],
  colorHexByLayerId: Record<string, string | null | undefined>,
  options?: ExportSvgOptions
): string {
  const widthMm = options?.widthMm ?? 210;
  const heightMm = Math.round(((height / Math.max(1, width)) * widthMm) * 10) / 10;
  const simplifyEpsilon = options?.simplifyEpsilon ?? 1.2;
  const smoothPasses = options?.smoothPasses ?? 1;
  const title = escapeXml(options?.title || "MIMIN Studio Phối Màu");

  const groups: string[] = [];
  const binary = new Uint8Array(width * height);

  for (let lid = 0; lid < layers.length; lid++) {
    const layer = layers[lid];
    if (!layer.visible) continue;
    let hasPixels = false;
    for (let i = 0; i < binary.length; i++) {
      if (layerMap[i] === lid) {
        binary[i] = 1;
        hasPixels = true;
      } else {
        binary[i] = 0;
      }
    }
    if (!hasPixels) continue;

    const loops = traceMaskContours(binary, width, height);
    if (loops.length === 0) continue;

    const pathSegments: string[] = [];
    for (const rawLoop of loops) {
      // Closed Douglas-Peucker: split into open chain anchored at first point
      const simplified = simplifyDouglasPeucker([...rawLoop, rawLoop[0]], simplifyEpsilon).slice(0, -1);
      if (simplified.length < 3) continue;
      const smooth = smoothPasses > 0 ? smoothChaikinClosed(simplified, smoothPasses) : simplified;
      const cmds = smooth.map((p, idx) => `${idx === 0 ? "M" : "L"}${fmtNum(p.x)} ${fmtNum(p.y)}`);
      pathSegments.push(`${cmds.join(" ")} Z`);
    }
    if (pathSegments.length === 0) continue;

    const fillHex = colorHexByLayerId[layer.id] || layer.previewColor || "#CCCCCC";
    const safeId = layer.id.replace(/[^a-zA-Z0-9_-]/g, "-");
    const safeName = escapeXml(layer.name);
    groups.push(
      `  <g id="${safeId}" data-layer-name="${safeName}" data-role="${layer.role}">\n` +
        `    <title>${safeName} (${escapeXml(fillHex)})</title>\n` +
        `    <path d="${pathSegments.join(" ")}" fill="${escapeXml(fillHex)}" fill-rule="evenodd" stroke="none" />\n` +
        `  </g>`
    );
  }

  if (options?.includeShadingDataUrl) {
    groups.push(
      `  <g id="shading-overlay" data-layer-name="Khối nếp vải &amp; ánh sáng 2.5D" opacity="0.28">\n` +
        `    <image href="${escapeXml(options.includeShadingDataUrl)}" x="0" y="0" width="${width}" height="${height}" />\n` +
        `  </g>`
    );
  }

  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" ` +
    `width="${widthMm}mm" height="${heightMm}mm" viewBox="0 0 ${width} ${height}">\n` +
    `  <title>${title}</title>\n` +
    `  <desc>Xuất từ MIMIN ERP — Studio Phối Màu Kho Vải (Phân lớp chuẩn CorelDRAW)</desc>\n` +
    groups.join("\n") +
    `\n</svg>\n`
  );
}

// ---------- 7. FULL-FRAME ORIGINAL BACKGROUND COMPOSITOR ----------

function computeCropPixelRect(
  fullWidth: number,
  fullHeight: number,
  cropBox: NormalizedCropRect | null
): { sx: number; sy: number; sw: number; sh: number } {
  if (!cropBox) {
    return { sx: 0, sy: 0, sw: fullWidth, sh: fullHeight };
  }
  const sx = Math.max(0, Math.floor(cropBox.x0 * fullWidth));
  const sy = Math.max(0, Math.floor(cropBox.y0 * fullHeight));
  const sw = Math.max(
    1,
    Math.min(fullWidth - sx, Math.ceil((cropBox.x1 - cropBox.x0) * fullWidth))
  );
  const sh = Math.max(
    1,
    Math.min(fullHeight - sy, Math.ceil((cropBox.y1 - cropBox.y0) * fullHeight))
  );
  return { sx, sy, sw, sh };
}

/**
 * Ánh xạ tọa độ chuột trên khung nền gốc (toàn cảnh / người mẫu) về tọa độ pixel
 * bên trong ảnh áo/quần đã crop HD. Trả `null` nếu nằm ngoài vùng crop.
 */
export function mapFullFramePointToGarment(
  fx: number,
  fy: number,
  fullWidth: number,
  fullHeight: number,
  garmentWidth: number,
  garmentHeight: number,
  cropBox: NormalizedCropRect | null
): { x: number; y: number } | null {
  if (fullWidth <= 0 || fullHeight <= 0 || garmentWidth <= 0 || garmentHeight <= 0) {
    return null;
  }
  if (!cropBox) {
    if (fx < 0 || fy < 0 || fx >= fullWidth || fy >= fullHeight) return null;
    return {
      x: clamp(Math.floor((fx / fullWidth) * garmentWidth), 0, garmentWidth - 1),
      y: clamp(Math.floor((fy / fullHeight) * garmentHeight), 0, garmentHeight - 1),
    };
  }
  const { sx, sy, sw, sh } = computeCropPixelRect(fullWidth, fullHeight, cropBox);
  if (fx < sx || fx >= sx + sw || fy < sy || fy >= sy + sh) return null;
  return {
    x: clamp(Math.floor(((fx - sx) / sw) * garmentWidth), 0, garmentWidth - 1),
    y: clamp(Math.floor(((fy - sy) / sh) * garmentHeight), 0, garmentHeight - 1),
  };
}

/**
 * Ghép chiếc áo/quần đã đổi màu Kho Vải ngược trở lại đúng vị trí trên ảnh gốc toàn cảnh
 * (bất biến — không làm thay đổi `fullOrigRgba`, giữ nguyên 100% mặt, tay, quần & nền gốc).
 */
export function compositeRecoloredGarmentOnOriginal(
  fullOrigRgba: Uint8ClampedArray,
  fullWidth: number,
  fullHeight: number,
  recoloredGarmentRgba: Uint8ClampedArray,
  garmentFgMask: Uint8Array,
  garmentWidth: number,
  garmentHeight: number,
  cropBox: NormalizedCropRect | null
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(fullOrigRgba);
  if (
    fullWidth <= 0 ||
    fullHeight <= 0 ||
    garmentWidth <= 0 ||
    garmentHeight <= 0 ||
    fullOrigRgba.length !== fullWidth * fullHeight * 4 ||
    recoloredGarmentRgba.length !== garmentWidth * garmentHeight * 4 ||
    garmentFgMask.length !== garmentWidth * garmentHeight
  ) {
    return out;
  }

  const { sx, sy, sw, sh } = computeCropPixelRect(fullWidth, fullHeight, cropBox);

  for (let fy = sy; fy < sy + sh; fy++) {
    const gy = ((fy - sy + 0.5) * garmentHeight) / sh - 0.5;
    const y0 = clamp(Math.floor(gy), 0, garmentHeight - 1);
    const y1 = clamp(y0 + 1, 0, garmentHeight - 1);
    const wy = clamp(gy - y0, 0, 1);

    for (let fx = sx; fx < sx + sw; fx++) {
      const gx = ((fx - sx + 0.5) * garmentWidth) / sw - 0.5;
      const x0 = clamp(Math.floor(gx), 0, garmentWidth - 1);
      const x1 = clamp(x0 + 1, 0, garmentWidth - 1);
      const wx = clamp(gx - x0, 0, 1);

      const i00 = y0 * garmentWidth + x0;
      const i10 = y0 * garmentWidth + x1;
      const i01 = y1 * garmentWidth + x0;
      const i11 = y1 * garmentWidth + x1;

      const w00 = (1 - wx) * (1 - wy);
      const w10 = wx * (1 - wy);
      const w01 = (1 - wx) * wy;
      const w11 = wx * wy;

      const a00 = garmentFgMask[i00];
      const a10 = garmentFgMask[i10];
      const a01 = garmentFgMask[i01];
      const a11 = garmentFgMask[i11];

      const alphaRaw = a00 * w00 + a10 * w10 + a01 * w01 + a11 * w11;
      if (alphaRaw <= 1) continue;

      // Alpha-weighted RGB interpolation so transparent background never bleeds black into edges
      const rw00 = a00 > 0 ? w00 * a00 : 0;
      const rw10 = a10 > 0 ? w10 * a10 : 0;
      const rw01 = a01 > 0 ? w01 * a01 : 0;
      const rw11 = a11 > 0 ? w11 * a11 : 0;
      const wSum = rw00 + rw10 + rw01 + rw11;
      if (wSum <= 0) continue;

      const o00 = i00 * 4;
      const o10 = i10 * 4;
      const o01 = i01 * 4;
      const o11 = i11 * 4;

      const r =
        (recoloredGarmentRgba[o00] * rw00 +
          recoloredGarmentRgba[o10] * rw10 +
          recoloredGarmentRgba[o01] * rw01 +
          recoloredGarmentRgba[o11] * rw11) /
        wSum;
      const g =
        (recoloredGarmentRgba[o00 + 1] * rw00 +
          recoloredGarmentRgba[o10 + 1] * rw10 +
          recoloredGarmentRgba[o01 + 1] * rw01 +
          recoloredGarmentRgba[o11 + 1] * rw11) /
        wSum;
      const b =
        (recoloredGarmentRgba[o00 + 2] * rw00 +
          recoloredGarmentRgba[o10 + 2] * rw10 +
          recoloredGarmentRgba[o01 + 2] * rw01 +
          recoloredGarmentRgba[o11 + 2] * rw11) /
        wSum;

      const a = clamp(alphaRaw / 255, 0, 1);
      const fo = (fy * fullWidth + fx) * 4;
      out[fo] = clampByte(r * a + out[fo] * (1 - a));
      out[fo + 1] = clampByte(g * a + out[fo + 1] * (1 - a));
      out[fo + 2] = clampByte(b * a + out[fo + 2] * (1 - a));
      out[fo + 3] = 255;
    }
  }

  return out;
}
