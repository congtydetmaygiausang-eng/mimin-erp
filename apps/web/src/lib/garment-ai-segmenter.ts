// ============================================================
// AI GARMENT PARSER — CHẠY 100% TRỰC TIẾP TRÊN TRÌNH DUYỆT (ONNX)
// Dùng mô hình chuyên biệt quần áo: Xenova/segformer_b2_clothes (~29MB q8)
// qua @huggingface/transformers ESM CDN (cache 1 lần vào Browser Cache).
// CHỈ trích xuất vùng ÁO (Upper-clothes) / QUẦN (Pants) — loại bỏ hoàn toàn
// mặt, tay, chân, tóc, sofa, loa Marshall, cây xanh và vật nền xung quanh!
// ============================================================

export type GarmentSubjectMode = "upper" | "lower" | "both";

export interface GarmentAiParseResult {
  width: number;
  height: number;
  upperMask: Uint8Array | null;
  lowerMask: Uint8Array | null;
  detectedLabels: string[];
}

export interface ComposedAiSubjectMask {
  mask: Uint8Array;
  coveragePct: number;
  activeUpper: Uint8Array | null;
  activeLower: Uint8Array | null;
  usedFallbackLabel: boolean;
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

type SegmenterFn = (image: string) => Promise<SegmentItemLike[]>;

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
      progress_callback?: (event: TransformersProgressEvent) => void;
    }
  ) => Promise<SegmenterFn>;
}

const TRANSFORMERS_CDN_URL =
  "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.5.1/dist/transformers.min.js";
const CLOTHES_MODEL_ID = "Xenova/segformer_b2_clothes";

let cachedSegmenterPromise: Promise<SegmenterFn> | null = null;
let lastProgressPct = 0;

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

function resampleMaskBilinear(
  src: RawMaskLike,
  targetWidth: number,
  targetHeight: number
): Uint8Array {
  const sw = Math.max(1, src.width);
  const sh = Math.max(1, src.height);
  const ch = Math.max(1, src.channels ?? Math.round(src.data.length / Math.max(1, sw * sh)));
  const out = new Uint8Array(targetWidth * targetHeight);

  if (sw === targetWidth && sh === targetHeight && ch === 1) {
    for (let i = 0; i < out.length; i++) {
      out[i] = src.data[i] >= 128 ? 255 : 0;
    }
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
      out[y * targetWidth + x] = val >= 128 ? 255 : 0;
    }
  }
  return out;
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

async function getOrInitSegmenter(
  onProgress?: (pct: number, statusText: string) => void
): Promise<SegmenterFn> {
  if (cachedSegmenterPromise) {
    onProgress?.(100, "Đang quét chủ thể Áo / Quần...");
    return cachedSegmenterPromise;
  }

  onProgress?.(5, "Đang khởi tạo AI nhận diện Áo/Quần...");
  cachedSegmenterPromise = (async () => {
    const mod = await loadRemoteModule(TRANSFORMERS_CDN_URL);
    mod.env.allowLocalModels = false;
    mod.env.useBrowserCache = true;

    const progressMap = new Map<string, number>();
    const segmenter = await mod.pipeline("image-segmentation", CLOTHES_MODEL_ID, {
      progress_callback: (ev: TransformersProgressEvent) => {
        if (ev.status === "progress" && ev.file && typeof ev.progress === "number") {
          progressMap.set(ev.file, Math.max(0, Math.min(100, ev.progress)));
          let sum = 0;
          progressMap.forEach((v) => {
            sum += v;
          });
          const avg = Math.round(sum / Math.max(1, progressMap.size));
          if (avg >= lastProgressPct || avg === 100) {
            lastProgressPct = avg;
          }
          onProgress?.(
            Math.max(8, Math.min(95, lastProgressPct)),
            `Đang tải AI tách Áo/Quần (lần đầu): ${Math.max(8, Math.min(95, lastProgressPct))}%`
          );
        } else if (ev.status === "ready") {
          onProgress?.(98, "AI sẵn sàng — đang phân tích Áo / Quần...");
        }
      },
    });
    return segmenter;
  })().catch((err) => {
    cachedSegmenterPromise = null;
    lastProgressPct = 0;
    throw err;
  });

  return cachedSegmenterPromise;
}

export async function segmentGarmentWithAI(
  imageDataUrl: string,
  targetWidth: number,
  targetHeight: number,
  onProgress?: (pct: number, statusText: string) => void
): Promise<GarmentAiParseResult> {
  if (typeof window === "undefined") {
    throw new Error("AI segmenter chỉ chạy trên trình duyệt.");
  }

  const segmenter = await getOrInitSegmenter(onProgress);
  onProgress?.(99, "Đang quét đúng vùng Áo / Quần...");
  const segments = await segmenter(imageDataUrl);

  let upperMask: Uint8Array | null = null;
  let dressMask: Uint8Array | null = null;
  let pantsMask: Uint8Array | null = null;
  let skirtMask: Uint8Array | null = null;
  const detectedLabels: string[] = [];

  for (const seg of Array.isArray(segments) ? segments : []) {
    const label = normalizeLabel(seg.label);
    if (!seg.mask || !label) continue;
    detectedLabels.push(seg.label || label);

    if (label === "upper-clothes" || label === "upper-cloth") {
      const m = resampleMaskBilinear(seg.mask, targetWidth, targetHeight);
      upperMask = unionMasks(upperMask, m);
    } else if (label === "dress") {
      const m = resampleMaskBilinear(seg.mask, targetWidth, targetHeight);
      dressMask = unionMasks(dressMask, m);
    } else if (label === "pants" || label === "trousers") {
      const m = resampleMaskBilinear(seg.mask, targetWidth, targetHeight);
      pantsMask = unionMasks(pantsMask, m);
    } else if (label === "skirt") {
      const m = resampleMaskBilinear(seg.mask, targetWidth, targetHeight);
      skirtMask = unionMasks(skirtMask, m);
    }
    // Explicitly ignore background, face, hair, hat, sunglasses, belt,
    // left/right-arm, left/right-leg, left/right-shoe, bag, scarf.
  }

  if (computeMaskCoveragePct(upperMask) < 1 && dressMask && computeMaskCoveragePct(dressMask) >= 1) {
    upperMask = dressMask;
  }
  if (computeMaskCoveragePct(pantsMask) < 1 && skirtMask && computeMaskCoveragePct(skirtMask) >= 1) {
    pantsMask = skirtMask;
  }

  return {
    width: targetWidth,
    height: targetHeight,
    upperMask,
    lowerMask: pantsMask,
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

  if (mode === "upper") {
    if (validUpper) {
      return {
        mask: new Uint8Array(validUpper),
        coveragePct: upperPct,
        activeUpper: validUpper,
        activeLower: null,
        usedFallbackLabel: false,
      };
    }
    if (validLower) {
      return {
        mask: new Uint8Array(validLower),
        coveragePct: lowerPct,
        activeUpper: null,
        activeLower: validLower,
        usedFallbackLabel: true,
      };
    }
  } else if (mode === "lower") {
    if (validLower) {
      return {
        mask: new Uint8Array(validLower),
        coveragePct: lowerPct,
        activeUpper: null,
        activeLower: validLower,
        usedFallbackLabel: false,
      };
    }
    if (validUpper) {
      return {
        mask: new Uint8Array(validUpper),
        coveragePct: upperPct,
        activeUpper: validUpper,
        activeLower: null,
        usedFallbackLabel: true,
      };
    }
  } else {
    // mode === "both"
    const combined = new Uint8Array(len);
    let count = 0;
    for (let i = 0; i < len; i++) {
      const u = validUpper ? validUpper[i] : 0;
      const l = validLower ? validLower[i] : 0;
      const v = u > l ? u : l;
      combined[i] = v;
      if (v >= 128) count++;
    }
    return {
      mask: combined,
      coveragePct: len > 0 ? (count / len) * 100 : 0,
      activeUpper: validUpper,
      activeLower: validLower,
      usedFallbackLabel: false,
    };
  }

  return {
    mask: new Uint8Array(len),
    coveragePct: 0,
    activeUpper: null,
    activeLower: null,
    usedFallbackLabel: false,
  };
}
