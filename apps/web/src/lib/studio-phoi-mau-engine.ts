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

  const bin = new Uint8Array(count);
  for (let i = 0; i < count; i++) {
    bin[i] = rawMask[i] >= 128 ? 1 : 0;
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
      kept[i] = 255;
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

    for (const list of holePixels) {
      if (list.length <= maxHoleArea) {
        for (let k = 0; k < list.length; k++) {
          kept[list[k]] = 255;
        }
      }
    }
  }

  return feather ? applyEdgeFeather(kept, width, height) : kept;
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
    if (bestIdx < 0 || bestDist < 22) break;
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

  // Merge centroids that drifted within Delta-E < 16 or ended up tiny (< 0.4%)
  const counts = new Array(centroids.length).fill(0);
  for (let i = 0; i < samples.length; i++) counts[sampleAssign[i]]++;

  const activeCentroids: [number, number, number][] = [];
  const orderBySize = centroids
    .map((c, i) => ({ c, count: counts[i] }))
    .sort((a, b) => b.count - a.count);

  for (const item of orderBySize) {
    if (item.count === 0) continue;
    if (activeCentroids.length > 0 && item.count / samples.length < 0.004) continue;
    const tooClose = activeCentroids.some((ac) => deltaE76(ac, item.c) < 16);
    if (!tooClose) activeCentroids.push(item.c);
  }
  if (activeCentroids.length === 0) activeCentroids.push(centroids[0]);

  // Assign every foreground pixel (fgMask >= 40) to nearest active centroid
  for (let i = 0; i < count; i++) {
    if (fgMask[i] < 40) continue;
    let bestC = 0;
    let bestD = Infinity;
    for (let c = 0; c < activeCentroids.length; c++) {
      const d = labDistAt(labBuf, i, activeCentroids[c]);
      if (d < bestD) {
        bestD = d;
        bestC = c;
      }
    }
    layerMap[i] = bestC;
  }

  // 1 pass 3x3 majority-filter smoothing to remove salt-and-pepper noise
  const smoothed = new Int16Array(layerMap);
  const vote = new Int16Array(activeCentroids.length);
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const idx = y * width + x;
      if (layerMap[idx] < 0) continue;
      vote.fill(0);
      for (let ky = -1; ky <= 1; ky++) {
        for (let kx = -1; kx <= 1; kx++) {
          const v = layerMap[(y + ky) * width + (x + kx)];
          if (v >= 0) vote[v]++;
        }
      }
      let win = layerMap[idx];
      let winCnt = vote[win];
      for (let c = 0; c < vote.length; c++) {
        if (vote[c] > winCnt) {
          winCnt = vote[c];
          win = c;
        }
      }
      smoothed[idx] = win;
    }
  }

  // Compute spatial stats per cluster
  const statsList: LabStats[] = activeCentroids.map(() => ({
    count: 0,
    sumL: 0,
    sumA: 0,
    sumB: 0,
    minX: width,
    maxX: 0,
    minY: height,
    maxY: 0,
    sumX: 0,
    sumY: 0,
  }));

  for (let i = 0; i < count; i++) {
    const cid = smoothed[i];
    if (cid < 0) continue;
    const st = statsList[cid];
    const x = i % width;
    const y = (i - x) / width;
    const o = i * 3;
    st.count++;
    st.sumL += labBuf[o];
    st.sumA += labBuf[o + 1];
    st.sumB += labBuf[o + 2];
    st.sumX += x;
    st.sumY += y;
    if (x < st.minX) st.minX = x;
    if (x > st.maxX) st.maxX = x;
    if (y < st.minY) st.minY = y;
    if (y > st.maxY) st.maxY = y;
  }

  // Ensure layer 0 is the largest region (Thân & Tay)
  const rank = statsList
    .map((st, idx) => ({ idx, count: st.count }))
    .filter((r) => r.count > 0)
    .sort((a, b) => b.count - a.count);

  const remap = new Int16Array(activeCentroids.length);
  remap.fill(0);
  rank.forEach((r, newIdx) => {
    remap[r.idx] = newIdx;
  });

  const finalMap = new Int16Array(count);
  for (let i = 0; i < count; i++) {
    finalMap[i] = smoothed[i] >= 0 ? remap[smoothed[i]] : -1;
  }

  const bbox = { minX, maxX, minY, maxY };
  const totalFg = rank.reduce((s, r) => s + r.count, 0);
  let accentCounter = 1;
  const usedNames = new Set<string>();

  const layers: GarmentLayer[] = rank.map((r, newIdx) => {
    const st = statsList[r.idx];
    const avgLab: [number, number, number] = [
      st.sumL / Math.max(1, st.count),
      st.sumA / Math.max(1, st.count),
      st.sumB / Math.max(1, st.count),
    ];
    const [pr, pg, pb] = labToRgb(avgLab[0], avgLab[1], avgLab[2]);
    const meta = classifyLayerMeta(st, totalFg, bbox, newIdx === 0, accentCounter, subjectMode);
    if (meta.role === "trim") accentCounter++;
    let displayName = meta.name;
    if (usedNames.has(displayName)) {
      let n = 2;
      while (usedNames.has(`${meta.name} ${n}`)) n++;
      displayName = `${meta.name} ${n}`;
    }
    usedNames.add(displayName);
    return {
      id: newIdx === 0 ? "layer-body" : `layer-${meta.role}-${newIdx}`,
      name: displayName,
      role: meta.role,
      locked: meta.locked,
      visible: true,
      previewColor: rgbToHex(pr, pg, pb),
      originalLab: avgLab,
      pixelCount: st.count,
    };
  });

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
