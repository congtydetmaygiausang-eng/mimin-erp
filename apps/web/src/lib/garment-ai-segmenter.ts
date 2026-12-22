// ============================================================
// DUAL-AI GARMENT PARSER — CHẠY 100% TRỰC TIẾP TRÊN TRÌNH DUYỆT (ONNX)
// Kết hợp 2 mô hình chuyên biệt qua @huggingface/transformers ESM CDN:
//   1. Xenova/segformer_b2_clothes (~29MB q8): hiểu chính xác vùng nào là
//      ÁO (Upper-clothes) / QUẦN (Pants) vs da người / tóc / túi / phụ kiện.
//   2. briaai/RMBG-1.4 (~45MB q8): tách viền alpha độ phân giải cao 1024px
//      cực sắc nét, khử hoàn toàn viền bóng xám sofa & răng cưa.
// Cache 1 lần vào Browser Cache Storage — không gửi ảnh lên server ngoài.
// ============================================================

export type GarmentSubjectMode = "upper" | "lower" | "both";

export interface GarmentAiParseResult {
  width: number;
  height: number;
  upperMask: Uint8Array | null;
  lowerMask: Uint8Array | null;
  excludeHumanMask: Uint8Array | null;
  rmbgAlphaMask: Uint8Array | null;
  detectedLabels: string[];
}

export interface ComposedAiSubjectMask {
  mask: Uint8Array;
  coveragePct: number;
  activeUpper: Uint8Array | null;
  activeLower: Uint8Array | null;
  usedFallbackLabel: boolean;
  usedHighResMatte: boolean;
}

interface RawMaskLike {
  data: Uint8Array | Uint8ClampedArray;
  width: number;
  height: number;
  channels?: number;
}

interface SegmentItemLike {
  label?: string;
  score?: number | null;
  mask?: RawMaskLike;
}

type SegmenterFn = (image: string) => Promise<SegmentItemLike[] | RawMaskLike>;

interface TransformersProgressEvent {
  status?: string;
  file?: string;
  progress?: number;
  loaded?: number;
  total?: number;
}

interface TransformersModule {
  env: {
    allowLocalModels: boolean;
    useBrowserCache: boolean;
  };
  pipeline: (
    task: string,
    model: string,
    options?: {
      dtype?: string;
      progress_callback?: (event: TransformersProgressEvent) => void;
    }
  ) => Promise<SegmenterFn>;
}

const TRANSFORMERS_CDN_URL =
  "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.5.1/dist/transformers.min.js";
const CLOTHES_MODEL_ID = "Xenova/segformer_b2_clothes";
const RMBG_MODEL_ID = "briaai/RMBG-1.4";

let cachedClothesPromise: Promise<SegmenterFn> | null = null;
let cachedRmbgPromise: Promise<SegmenterFn> | null = null;
let lastClothesPct = 0;
let lastRmbgPct = 0;

function loadRemoteModule(url: string): Promise<TransformersModule> {
  // Opaque dynamic import prevents Next.js Webpack from trying to bundle onnxruntime-node / sharp
  const importer = new Function("u", "return import(u)") as (
    targetUrl: string
  ) => Promise<TransformersModule>;
  return importer(url);
}

function normalizeLabel(label?: string): string {
  return (label || "").trim().toLowerCase().replace(/[\s_]+/g, "-");
}

function resampleAlphaBilinear(
  src: RawMaskLike,
  targetWidth: number,
  targetHeight: number
): Uint8Array {
  const sw = Math.max(1, src.width);
  const sh = Math.max(1, src.height);
  const ch = Math.max(1, src.channels ?? Math.round(src.data.length / Math.max(1, sw * sh)));
  const out = new Uint8Array(targetWidth * targetHeight);

  if (sw === targetWidth && sh === targetHeight && ch === 1) {
    out.set(src.data.subarray(0, out.length));
    return out;
  }

  for (let y = 0; y < targetHeight; y++) {
    const sy = ((y + 0.5) * sh) / targetHeight - 0.5;
    const y0 = Math.max(0, Math.min(sh - 1, Math.floor(sy)));
    const y1 = Math.max(0, Math.min(sh - 1, y0 + 1));
    const fy = Math.max(0, sy - y0);

    for (let x = 0; x < targetWidth; x++) {
      const sx = ((x + 0.5) * sw) / targetWidth - 0.5;
      const x0 = Math.max(0, Math.min(sw - 1, Math.floor(sx)));
      const x1 = Math.max(0, Math.min(sw - 1, x0 + 1));
      const fx = Math.max(0, sx - x0);

      const v00 = src.data[(y0 * sw + x0) * ch];
      const v10 = src.data[(y0 * sw + x1) * ch];
      const v01 = src.data[(y1 * sw + x0) * ch];
      const v11 = src.data[(y1 * sw + x1) * ch];

      const top = v00 * (1 - fx) + v10 * fx;
      const bot = v01 * (1 - fx) + v11 * fx;
      const val = top * (1 - fy) + bot * fy;
      out[y * targetWidth + x] = val <= 0 ? 0 : val >= 255 ? 255 : Math.round(val);
    }
  }
  return out;
}

function resampleMaskBilinear(
  src: RawMaskLike,
  targetWidth: number,
  targetHeight: number
): Uint8Array {
  const alpha = resampleAlphaBilinear(src, targetWidth, targetHeight);
  for (let i = 0; i < alpha.length; i++) {
    alpha[i] = alpha[i] >= 128 ? 255 : 0;
  }
  return alpha;
}

function unionMasks(target: Uint8Array | null, incoming: Uint8Array): Uint8Array {
  if (!target) return incoming;
  const out = new Uint8Array(target.length);
  for (let i = 0; i < target.length; i++) {
    out[i] = target[i] > incoming[i] ? target[i] : incoming[i];
  }
  return out;
}

function computeMaskCoveragePct(mask: Uint8Array | null): number {
  if (!mask || mask.length === 0) return 0;
  let count = 0;
  for (let i = 0; i < mask.length; i++) {
    if (mask[i] >= 128) count++;
  }
  return (count / mask.length) * 100;
}

function dilateBinarySeparable(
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
      if (binary[rowOff + x] >= 128) sum++;
    }
    for (let x = 0; x < width; x++) {
      horiz[rowOff + x] = sum > 0 ? 1 : 0;
      const rem = x - r;
      const add = x + r + 1;
      if (rem >= 0 && binary[rowOff + rem] >= 128) sum--;
      if (add < width && binary[rowOff + add] >= 128) sum++;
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
      out[y * width + x] = sum > 0 ? 255 : 0;
      const rem = y - r;
      const add = y + r + 1;
      if (rem >= 0 && horiz[rem * width + x] > 0) sum--;
      if (add < height && horiz[add * width + x] > 0) sum++;
    }
  }
  return out;
}

/**
 * Hợp nhất vùng ngữ nghĩa Áo/Quần của SegFormer với alpha matte độ nét cao 1024px từ RMBG-1.4.
 * - Mở rộng nhẹ vùng ngữ nghĩa (dilate) để cứu các sọc vai/tay tối bị SegFormer cắt hụt.
 * - Cắt cứng ranh giới với da người/tóc/phụ kiện (excludeMask) để không lem sang người mẫu.
 * - Lấy trực tiếp độ trong suốt liên tục (0..255) từ RMBG-1.4 để khử sạch viền bóng xám sofa.
 */
export function fuseSemanticAndMatteMask(
  semanticMask: Uint8Array,
  rmbgAlphaMask: Uint8Array | null,
  excludeMask: Uint8Array | null,
  width: number,
  height: number
): Uint8Array {
  if (!rmbgAlphaMask || rmbgAlphaMask.length !== width * height) {
    return new Uint8Array(semanticMask);
  }

  let semCount = 0;
  let overlap = 0;
  for (let i = 0; i < semanticMask.length; i++) {
    if (semanticMask[i] >= 128) {
      semCount++;
      if (rmbgAlphaMask[i] >= 64) overlap++;
    }
  }

  // Safety guard: if RMBG-1.4 missed the garment, keep SegFormer semantic mask
  if (semCount === 0 || overlap / semCount < 0.55) {
    return new Uint8Array(semanticMask);
  }

  const dilateRadius = Math.max(6, Math.min(18, Math.round(Math.max(width, height) * 0.018)));
  const dilated = dilateBinarySeparable(semanticMask, width, height, dilateRadius);

  const out = new Uint8Array(width * height);
  for (let i = 0; i < out.length; i++) {
    if (excludeMask && excludeMask[i] >= 128) {
      out[i] = 0;
    } else if (dilated[i] > 0) {
      out[i] = rmbgAlphaMask[i];
    } else {
      out[i] = 0;
    }
  }
  return out;
}

async function getOrInitClothesSegmenter(
  onProgress?: (pct: number, statusText: string) => void
): Promise<SegmenterFn> {
  if (cachedClothesPromise) {
    onProgress?.(50, "Đang quét vùng Áo / Quần (SegFormer)...");
    return cachedClothesPromise;
  }

  onProgress?.(5, "Đang khởi tạo AI nhận diện Áo/Quần...");
  cachedClothesPromise = (async () => {
    const mod = await loadRemoteModule(TRANSFORMERS_CDN_URL);
    mod.env.allowLocalModels = false;
    mod.env.useBrowserCache = true;

    const progressMap = new Map<string, number>();
    return mod.pipeline("image-segmentation", CLOTHES_MODEL_ID, {
      progress_callback: (ev: TransformersProgressEvent) => {
        if (ev.status === "progress" && ev.file && typeof ev.progress === "number") {
          progressMap.set(ev.file, Math.max(0, Math.min(100, ev.progress)));
          let sum = 0;
          progressMap.forEach((v) => {
            sum += v;
          });
          const avg = Math.round(sum / Math.max(1, progressMap.size));
          if (avg >= lastClothesPct || avg === 100) lastClothesPct = avg;
          const pct = Math.max(8, Math.min(52, Math.round(lastClothesPct * 0.52)));
          onProgress?.(pct, `Đang tải AI tách Áo/Quần (lần đầu): ${lastClothesPct}%`);
        } else if (ev.status === "ready") {
          onProgress?.(52, "SegFormer sẵn sàng — đang nhận diện Áo/Quần...");
        }
      },
    });
  })().catch((err) => {
    cachedClothesPromise = null;
    lastClothesPct = 0;
    throw err;
  });

  return cachedClothesPromise;
}

async function getOrInitRmbgSegmenter(
  onProgress?: (pct: number, statusText: string) => void
): Promise<SegmenterFn> {
  if (cachedRmbgPromise) {
    onProgress?.(88, "Đang làm sắc nét viền áo (RMBG 1.4)...");
    return cachedRmbgPromise;
  }

  onProgress?.(56, "Đang khởi tạo AI tách viền sắc nét RMBG 1.4...");
  cachedRmbgPromise = (async () => {
    const mod = await loadRemoteModule(TRANSFORMERS_CDN_URL);
    mod.env.allowLocalModels = false;
    mod.env.useBrowserCache = true;

    const progressMap = new Map<string, number>();
    return mod.pipeline("image-segmentation", RMBG_MODEL_ID, {
      dtype: "q8",
      progress_callback: (ev: TransformersProgressEvent) => {
        if (ev.status === "progress" && ev.file && typeof ev.progress === "number") {
          progressMap.set(ev.file, Math.max(0, Math.min(100, ev.progress)));
          let sum = 0;
          progressMap.forEach((v) => {
            sum += v;
          });
          const avg = Math.round(sum / Math.max(1, progressMap.size));
          if (avg >= lastRmbgPct || avg === 100) lastRmbgPct = avg;
          const pct = 56 + Math.round(lastRmbgPct * 0.38);
          onProgress?.(pct, `Đang tải AI tách viền nét cao RMBG 1.4 (lần đầu): ${lastRmbgPct}%`);
        } else if (ev.status === "ready") {
          onProgress?.(94, "RMBG 1.4 sẵn sàng — đang khử bóng xám viền áo...");
        }
      },
    });
  })().catch((err) => {
    cachedRmbgPromise = null;
    lastRmbgPct = 0;
    throw err;
  });

  return cachedRmbgPromise;
}

function extractRmbgAlpha(
  result: SegmentItemLike[] | RawMaskLike | null | undefined,
  targetWidth: number,
  targetHeight: number
): Uint8Array | null {
  if (!result) return null;
  if (!Array.isArray(result)) {
    if (result.data && result.width > 0 && result.height > 0) {
      return resampleAlphaBilinear(result, targetWidth, targetHeight);
    }
    return null;
  }
  const first = result[0];
  if (first?.mask && first.mask.data && first.mask.width > 0 && first.mask.height > 0) {
    return resampleAlphaBilinear(first.mask, targetWidth, targetHeight);
  }
  return null;
}

export async function segmentGarmentWithAI(
  imageDataUrl: string,
  targetWidth: number,
  targetHeight: number,
  onProgress?: (pct: number, statusText: string) => void,
  options?: { useHighResMatte?: boolean }
): Promise<GarmentAiParseResult> {
  if (typeof window === "undefined") {
    throw new Error("AI segmenter chỉ chạy trên trình duyệt.");
  }

  const clothesSeg = await getOrInitClothesSegmenter(onProgress);
  onProgress?.(54, "Đang quét vùng ngữ nghĩa Áo / Quần...");
  const rawSegments = await clothesSeg(imageDataUrl);
  const segments = Array.isArray(rawSegments) ? rawSegments : [];

  let upperMask: Uint8Array | null = null;
  let dressMask: Uint8Array | null = null;
  let pantsMask: Uint8Array | null = null;
  let skirtMask: Uint8Array | null = null;
  let excludeHumanMask: Uint8Array | null = null;
  const detectedLabels: string[] = [];

  for (const seg of segments) {
    const label = normalizeLabel(seg.label);
    if (!seg.mask || !label) continue;
    detectedLabels.push(seg.label || label);

    if (label === "upper-clothes" || label === "upper-cloth") {
      upperMask = unionMasks(upperMask, resampleMaskBilinear(seg.mask, targetWidth, targetHeight));
    } else if (label === "dress") {
      dressMask = unionMasks(dressMask, resampleMaskBilinear(seg.mask, targetWidth, targetHeight));
    } else if (label === "pants" || label === "trousers") {
      pantsMask = unionMasks(pantsMask, resampleMaskBilinear(seg.mask, targetWidth, targetHeight));
    } else if (label === "skirt") {
      skirtMask = unionMasks(skirtMask, resampleMaskBilinear(seg.mask, targetWidth, targetHeight));
    } else if (label !== "background") {
      // Face, hair, hat, sunglasses, belt, left/right-arm, left/right-leg, left/right-shoe, bag, scarf
      excludeHumanMask = unionMasks(
        excludeHumanMask,
        resampleMaskBilinear(seg.mask, targetWidth, targetHeight)
      );
    }
  }

  if (computeMaskCoveragePct(upperMask) < 1 && dressMask && computeMaskCoveragePct(dressMask) >= 1) {
    upperMask = dressMask;
  }
  if (computeMaskCoveragePct(pantsMask) < 1 && skirtMask && computeMaskCoveragePct(skirtMask) >= 1) {
    pantsMask = skirtMask;
  }

  let rmbgAlphaMask: Uint8Array | null = null;
  if (options?.useHighResMatte !== false) {
    try {
      const rmbgSeg = await getOrInitRmbgSegmenter(onProgress);
      onProgress?.(96, "Đang hợp nhất viền sắc nét RMBG 1.4...");
      const rmbgOut = await rmbgSeg(imageDataUrl);
      rmbgAlphaMask = extractRmbgAlpha(rmbgOut, targetWidth, targetHeight);
    } catch (err: unknown) {
      console.warn("[StudioPhoiMau] RMBG-1.4 unavailable, using SegFormer + edge snap:", err);
    }
  }

  return {
    width: targetWidth,
    height: targetHeight,
    upperMask,
    lowerMask: pantsMask,
    excludeHumanMask,
    rmbgAlphaMask,
    detectedLabels,
  };
}

export function composeSubjectMaskFromAI(
  parsed: GarmentAiParseResult,
  mode: GarmentSubjectMode
): ComposedAiSubjectMask {
  const len = parsed.width * parsed.height;
  const upperPct = computeMaskCoveragePct(parsed.upperMask);
  const lowerPct = computeMaskCoveragePct(parsed.lowerMask);

  const validUpper = upperPct >= 0.8 ? parsed.upperMask : null;
  const validLower = lowerPct >= 0.8 ? parsed.lowerMask : null;

  let semanticMask: Uint8Array | null = null;
  let activeUpper: Uint8Array | null = null;
  let activeLower: Uint8Array | null = null;
  let usedFallbackLabel = false;
  let activeExclude: Uint8Array | null = parsed.excludeHumanMask;

  if (mode === "upper") {
    if (validUpper) {
      semanticMask = validUpper;
      activeUpper = validUpper;
      if (validLower) activeExclude = unionMasks(activeExclude, validLower);
    } else if (validLower) {
      semanticMask = validLower;
      activeLower = validLower;
      usedFallbackLabel = true;
    }
  } else if (mode === "lower") {
    if (validLower) {
      semanticMask = validLower;
      activeLower = validLower;
      if (validUpper) activeExclude = unionMasks(activeExclude, validUpper);
    } else if (validUpper) {
      semanticMask = validUpper;
      activeUpper = validUpper;
      usedFallbackLabel = true;
    }
  } else {
    const combined = new Uint8Array(len);
    let hasAny = false;
    for (let i = 0; i < len; i++) {
      const u = validUpper ? validUpper[i] : 0;
      const l = validLower ? validLower[i] : 0;
      const v = u > l ? u : l;
      combined[i] = v;
      if (v >= 128) hasAny = true;
    }
    if (hasAny) {
      semanticMask = combined;
      activeUpper = validUpper;
      activeLower = validLower;
    }
  }

  if (!semanticMask) {
    return {
      mask: new Uint8Array(len),
      coveragePct: 0,
      activeUpper: null,
      activeLower: null,
      usedFallbackLabel: false,
      usedHighResMatte: false,
    };
  }

  const fused = fuseSemanticAndMatteMask(
    semanticMask,
    parsed.rmbgAlphaMask,
    activeExclude,
    parsed.width,
    parsed.height
  );

  // If RMBG-1.4 was used, compute actual fused coverage
  const usedHighResMatte = Boolean(
    parsed.rmbgAlphaMask && parsed.rmbgAlphaMask.length === len
  );

  return {
    mask: fused,
    coveragePct: computeMaskCoveragePct(fused),
    activeUpper,
    activeLower,
    usedFallbackLabel,
    usedHighResMatte,
  };
}
