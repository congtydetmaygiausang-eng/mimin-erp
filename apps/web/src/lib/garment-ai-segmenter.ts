// ============================================================
// SOTA MULTI-TIER GARMENT MATTING — 100% TRỰC TIẾP TRÊN TRÌNH DUYỆT (ONNX)
// Kết hợp các mô hình thế hệ mới qua @huggingface/transformers ESM CDN:
//   1. faisal-shohag/fashn-human-parser-onnx (~64MB q8, SegFormer-B4 18 lớp
//      thời trang): nhận diện sắc nét vùng ÁO (top) / QUẦN (pants) / VÁY (skirt,
//      dress) vs da người / tóc / tay / chân / ngực trần. Tự động dự phòng về
//      Xenova/segformer_b2_clothes (~28MB q8) nếu không tải được.
//   2. onnx-community/ormbg-ONNX (~42MB q8, Chuẩn Studio mặc định),
//      onnx-community/BiRefNet_lite-ONNX (MIT, ~109MB fp16 WebGPU / ~214MB fp32 WASM,
//      tách viền siêu sắc nét bo cổ/bo tay/áo trắng trùng nền) hoặc
//      onnx-community/BEN2-ONNX (~209MB fp16, Siêu nét Pro với WebGPU):
//      xuất alpha mượt 1024px (tự động fallback briaai/RMBG-1.4 nếu cần).
//   3. Xenova/slimsam-77-uniform (~13.7MB q8, tải lười khi bấm): chỉ chạy
//      cho thao tác cục bộ "SAM Cắt thừa (-)", "SAM Giữ thêm (+)" và
//      "Chọn 1 chạm (SAM AI)".
// Cache 1 lần vào Browser Cache Storage — không gửi ảnh lên server ngoài.
// ============================================================

export type GarmentSubjectMode = "upper" | "lower" | "both";
export type MattingQualityMode = "studio" | "birefnet" | "pro";
export type MatteModelId = "birefnet" | "ben2" | "ormbg" | "rmbg14";
export type ParserModelId = "fashn-b4" | "segformer-b2";
export type DetectedGarmentPartRole = "collar" | "cuff" | "logo" | "tag";

export interface GarmentPartBox {
  xmin: number;
  ymin: number;
  xmax: number;
  ymax: number;
}

export interface DetectedGarmentPartDetection {
  role: DetectedGarmentPartRole;
  rawLabel: string;
  score: number;
  box: GarmentPartBox;
}

export interface SegmentedGarmentPartResult {
  role: DetectedGarmentPartRole;
  name: string;
  locked: boolean;
  mask: Uint8Array;
  boxes: GarmentPartBox[];
  maxScore: number;
  pixelCount: number;
}

export interface GroundedSamPartsOutput {
  parts: SegmentedGarmentPartResult[];
  detections: DetectedGarmentPartDetection[];
  samSession: SamEncodedSession | null;
  engineUsed?: "grounding-dino" | "owlv2" | "deterministic-fallback";
}

export interface WebGpuCapabilities {
  hasWebGpu: boolean;
  hasFp16: boolean;
}

export interface MatteDevicePlanStep {
  device: "webgpu" | "wasm";
  dtype: string;
  useWorker: boolean;
}

export interface MatteCandidateEvaluation {
  reliable: boolean;
  overlapRatio: number;
  spillRatio: number;
}
export type GarmentSemanticRole =
  | "upper"
  | "dress"
  | "lower"
  | "skirt"
  | "exclude"
  | "conditional-exclude"
  | "ignore";

export interface SamPromptPoint {
  x: number;
  y: number;
  label: 1 | 0; // 1 = keep foreground (+), 0 = exclude background (-)
  source?: "auto" | "user";
}

export interface SamEncodedSession {
  imageKey: string;
  width: number;
  height: number;
  embeddings: {
    image_embeddings: unknown;
    image_positional_embeddings: unknown;
  };
  originalSizes: [number, number][];
  reshapedInputSizes: [number, number][];
}

export interface GarmentAiParseResult {
  width: number;
  height: number;
  upperMask: Uint8Array | null;
  lowerMask: Uint8Array | null;
  excludeHumanMask: Uint8Array | null;
  rmbgAlphaMask: Uint8Array | null;
  matteModelUsed?: MatteModelId | null;
  parserModelUsed?: ParserModelId | null;
  samSession: SamEncodedSession | null;
  detectedLabels: string[];
}

export interface ComposedAiSubjectMask {
  mask: Uint8Array;
  coveragePct: number;
  activeUpper: Uint8Array | null;
  activeLower: Uint8Array | null;
  usedFallbackLabel: boolean;
  usedHighResMatte: boolean;
  usedSam: boolean;
  autoPoints: SamPromptPoint[];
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

interface DisposableLike {
  dispose?: () => Promise<void>;
  model?: {
    dispose?: () => Promise<void>;
  };
}

type SegmenterFn = ((image: string) => Promise<SegmentItemLike[] | RawMaskLike>) &
  DisposableLike;

interface TensorLike {
  dims: number[];
  data: Float32Array | Int32Array | Uint8Array;
}

interface SamImageProcessorLike {
  reshape_input_points: (
    points: number[][][][] | number[][][],
    originalSizes: [number, number][],
    reshapedInputSizes: [number, number][],
    isBoxes?: boolean
  ) => unknown;
  add_input_labels: (labels: number[][][], inputPoints: unknown) => unknown;
}

interface SamProcessorInstance {
  (image: unknown): Promise<{
    pixel_values: unknown;
    original_sizes: [number, number][];
    reshaped_input_sizes: [number, number][];
  }>;
  image_processor: SamImageProcessorLike;
  post_process_masks: (
    predMasks: unknown,
    originalSizes: [number, number][],
    reshapedInputSizes: [number, number][],
    options?: { binarize?: boolean; mask_threshold?: number }
  ) => Promise<TensorLike[]>;
}

interface SamModelInstance {
  sessions?: {
    prompt_encoder_mask_decoder?: {
      inputNames?: string[];
    };
  };
  dispose?: () => Promise<void>;
  get_image_embeddings: (inputs: { pixel_values: unknown }) => Promise<{
    image_embeddings: unknown;
    image_positional_embeddings: unknown;
  }>;
  (inputs: {
    image_embeddings: unknown;
    image_positional_embeddings: unknown;
    input_points?: unknown;
    input_labels?: unknown;
    input_boxes?: unknown;
  }): Promise<{
    pred_masks: unknown;
    iou_scores: TensorLike;
  }>;
}

interface ZeroShotDetectionItemLike {
  score?: number;
  label?: string;
  box?: {
    xmin?: number;
    ymin?: number;
    xmax?: number;
    ymax?: number;
  };
}

type ZeroShotDetectorFn = ((
  image: string,
  candidateLabels: string[],
  options?: {
    threshold?: number;
    top_k?: number | null;
    percentage?: boolean;
  }
) => Promise<ZeroShotDetectionItemLike[]>) &
  DisposableLike;

interface TransformersProgressEvent {
  status?: string;
  file?: string;
  progress?: number;
  loaded?: number;
  total?: number;
}

interface DirectMatteModelInstance {
  sessions?: {
    model?: {
      inputNames?: string[];
      outputNames?: string[];
    };
  };
  dispose?: () => Promise<void>;
  (inputs: Record<string, unknown>): Promise<Record<string, TensorLike>>;
}

interface DirectMatteProcessorInstance {
  (image: unknown): Promise<{
    pixel_values: unknown;
  }>;
}

interface TransformersModule {
  env: {
    allowLocalModels: boolean;
    useBrowserCache: boolean;
    backends?: {
      onnx?: {
        wasm?: {
          numThreads?: number;
          proxy?: boolean;
        };
      };
    };
  };
  pipeline: (
    task: string,
    model: string,
    options?: {
      dtype?: string;
      device?: string;
      progress_callback?: (event: TransformersProgressEvent) => void;
    }
  ) => Promise<SegmenterFn>;
  AutoModel: {
    from_pretrained: (
      model: string,
      options?: {
        dtype?: string;
        device?: string;
        progress_callback?: (event: TransformersProgressEvent) => void;
      }
    ) => Promise<DirectMatteModelInstance>;
  };
  SamModel: {
    from_pretrained: (
      model: string,
      options?: {
        dtype?: string;
        progress_callback?: (event: TransformersProgressEvent) => void;
      }
    ) => Promise<SamModelInstance>;
  };
  AutoProcessor: {
    from_pretrained: (
      model: string
    ) => Promise<SamProcessorInstance & DirectMatteProcessorInstance>;
  };
  RawImage: {
    read: (input: string) => Promise<unknown>;
  };
}

interface SamBundle {
  model: SamModelInstance;
  processor: SamProcessorInstance;
  RawImage: TransformersModule["RawImage"];
}

const TRANSFORMERS_CDN_URL =
  "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.5.1/dist/transformers.min.js";
const FASHN_PARSER_MODEL_ID = "faisal-shohag/fashn-human-parser-onnx";
const LEGACY_CLOTHES_MODEL_ID = "Xenova/segformer_b2_clothes";
const BIREFNET_LITE_MODEL_ID = "onnx-community/BiRefNet_lite-ONNX";
const ORMBG_MODEL_ID = "onnx-community/ormbg-ONNX";
const BEN2_MODEL_ID = "onnx-community/BEN2-ONNX";
const RMBG_MODEL_ID = "briaai/RMBG-1.4";
const SLIMSAM_MODEL_ID = "Xenova/slimsam-77-uniform";
const GROUNDING_DINO_MODEL_ID = "onnx-community/grounding-dino-tiny-ONNX";
const OWLV2_FALLBACK_MODEL_ID = "Xenova/owlv2-base-patch16-ensemble";

/**
 * Truy vấn đơn cụm cho Grounding DINO ONNX (`onnx-community/grounding-dino-tiny-ONNX`).
 * BẮT BUỘC chạy từng cụm riêng lẻ kết thúc dấu `.` vì bản export ONNX của Grounding DINO
 * có lỗi attention-mask đa cụm khiến các cụm đứng sau bị gắn nhầm nhãn cụm đầu tiên.
 */
export const GARMENT_PART_DINO_QUERIES: ReadonlyArray<{
  role: DetectedGarmentPartRole;
  prompt: string;
  label: string;
  minScore: number;
}> = [
  { role: "collar", prompt: "polo collar.", label: "polo collar", minScore: 0.24 },
  { role: "cuff", prompt: "sleeve cuff.", label: "sleeve cuff", minScore: 0.2 },
  { role: "logo", prompt: "logo.", label: "chest logo", minScore: 0.22 },
  { role: "tag", prompt: "neck label.", label: "neck label", minScore: 0.2 },
];

export const GARMENT_PART_DINO_PROMPT = GARMENT_PART_DINO_QUERIES.map((q) => q.prompt).join(" ");

const PARSER_META: Record<
  ParserModelId,
  { repo: string; dtype: string; label: string; sizeHint: string }
> = {
  "fashn-b4": {
    repo: FASHN_PARSER_MODEL_ID,
    dtype: "q8",
    label: "FASHN Human Parser B4",
    sizeHint: "~64MB",
  },
  "segformer-b2": {
    repo: LEGACY_CLOTHES_MODEL_ID,
    dtype: "q8",
    label: "SegFormer B2",
    sizeHint: "~28MB",
  },
};

const cachedParserPromises = new Map<ParserModelId, Promise<SegmenterFn>>();
const cachedMattePromises = new Map<string, Promise<SegmenterFn>>();
let cachedSamPromise: Promise<SamBundle> | null = null;
let cachedGroundingDinoPromise: Promise<{
  detector: ZeroShotDetectorFn;
  engine: "grounding-dino" | "owlv2";
}> | null = null;
let cachedWebGpuCapsPromise: Promise<WebGpuCapabilities> | null = null;
let lastParserPct = 0;
let lastMattePct = 0;
let lastSamPct = 0;
let lastDinoPct = 0;

function configureTransformersEnv(mod: TransformersModule): void {
  mod.env.allowLocalModels = false;
  mod.env.useBrowserCache = true;
  if (mod.env.backends?.onnx?.wasm) {
    // Force single-threaded WASM to slash linear memory footprint & avoid pool deadlocks
    mod.env.backends.onnx.wasm.numThreads = 1;
    mod.env.backends.onnx.wasm.proxy = false;
  }
}

async function releaseAllOnnxSessions(): Promise<void> {
  await releaseCachedParserAndMatteSessions();
  const samP = cachedSamPromise;
  cachedSamPromise = null;
  if (samP) {
    try {
      const samBundle = await samP;
      await safeDisposeResource(samBundle.model);
    } catch {
      // ignore
    }
  }
  await releaseGroundingDinoSession();
}

async function safeDisposeResource(resource: DisposableLike | null | undefined): Promise<void> {
  if (!resource) return;
  try {
    if (typeof resource.dispose === "function") {
      await resource.dispose();
    } else if (resource.model && typeof resource.model.dispose === "function") {
      await resource.model.dispose();
    }
  } catch {
    // ignore cleanup errors on already-released ORT sessions
  }
}

/**
 * Giải phóng toàn bộ ONNX sessions (FASHN B4, ORMBG, BiRefNet, BEN2) khỏi WASM heap
 * trước khi nạp model nặng như Grounding DINO (~194MB). Weights vẫn nằm trong Browser Cache
 * nên nạp lại khi đổi ảnh chỉ mất 1-2 giây, đồng thời chặn tuyệt đối lỗi tràn RAM WASM32.
 */
export async function releaseCachedParserAndMatteSessions(keepMatteKey?: string): Promise<void> {
  const disposeTasks: Promise<void>[] = [];

  for (const [key, promise] of Array.from(cachedParserPromises.entries())) {
    if (!keepMatteKey) {
      cachedParserPromises.delete(key);
      disposeTasks.push(
        promise.then((inst) => safeDisposeResource(inst)).catch(() => undefined)
      );
    }
  }

  for (const [key, promise] of Array.from(cachedMattePromises.entries())) {
    if (keepMatteKey && key === keepMatteKey) continue;
    cachedMattePromises.delete(key);
    disposeTasks.push(
      promise.then((inst) => safeDisposeResource(inst)).catch(() => undefined)
    );
  }

  await Promise.all(disposeTasks);
}

async function releaseGroundingDinoSession(): Promise<void> {
  const current = cachedGroundingDinoPromise;
  cachedGroundingDinoPromise = null;
  if (!current) return;
  try {
    const bundle = await current;
    await safeDisposeResource(bundle.detector);
  } catch {
    // ignore
  }
}

async function detectWebGpuCapabilities(): Promise<WebGpuCapabilities> {
  if (cachedWebGpuCapsPromise) return cachedWebGpuCapsPromise;
  cachedWebGpuCapsPromise = (async () => {
    try {
      const nav =
        typeof navigator !== "undefined"
          ? (navigator as unknown as {
              gpu?: {
                requestAdapter?: () => Promise<{ features?: { has?: (name: string) => boolean } } | null>;
              };
            })
          : null;
      if (nav?.gpu?.requestAdapter) {
        const adapter = await nav.gpu.requestAdapter();
        if (adapter) {
          const hasFp16 = Boolean(
            adapter.features &&
              typeof adapter.features.has === "function" &&
              adapter.features.has("shader-f16")
          );
          return { hasWebGpu: true, hasFp16 };
        }
      }
    } catch {
      // ignore probe failures
    }
    return { hasWebGpu: false, hasFp16: false };
  })();
  return cachedWebGpuCapsPromise;
}

/**
 * Xác định thứ tự device/dtype cho từng model tách nền:
 *  - BiRefNet: ưu tiên WebGPU fp16 -> WebGPU fp32 -> WASM fp32 chạy trong Web Worker cô lập.
 *  - BEN2: ưu tiên WebGPU fp16 -> WASM fp16 chạy trong Web Worker cô lập.
 *  - ORMBG / RMBG-1.4: chạy trực tiếp q8 trên WASM (nhẹ ~42MB).
 */
export function resolveMatteDevicePlan(
  modelId: MatteModelId,
  caps: WebGpuCapabilities
): MatteDevicePlanStep[] {
  if (modelId === "birefnet") {
    if (caps.hasWebGpu && caps.hasFp16) {
      return [
        { device: "webgpu", dtype: "fp16", useWorker: false },
        { device: "wasm", dtype: "fp32", useWorker: true },
      ];
    }
    if (caps.hasWebGpu) {
      return [
        { device: "webgpu", dtype: "fp32", useWorker: false },
        { device: "wasm", dtype: "fp32", useWorker: true },
      ];
    }
    return [{ device: "wasm", dtype: "fp32", useWorker: true }];
  }
  if (modelId === "ben2") {
    if (caps.hasWebGpu) {
      return [
        { device: "webgpu", dtype: "fp16", useWorker: false },
        { device: "wasm", dtype: "fp16", useWorker: true },
      ];
    }
    return [{ device: "wasm", dtype: "fp16", useWorker: true }];
  }
  return [{ device: "wasm", dtype: "q8", useWorker: false }];
}

function runIsolatedOnnxWorker<TRes>(
  workerBodyJs: string,
  payload: Record<string, unknown>,
  transferables: Transferable[] = [],
  onProgress?: (pct: number, text: string) => void,
  timeoutMs = 150000
): Promise<TRes> {
  if (
    typeof Worker === "undefined" ||
    typeof Blob === "undefined" ||
    typeof URL === "undefined"
  ) {
    return Promise.reject(new Error("Trình duyệt không hỗ trợ Web Worker cô lập."));
  }

  const blob = new Blob([workerBodyJs], { type: "text/javascript" });
  const blobUrl = URL.createObjectURL(blob);
  let worker: Worker | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let settled = false;

  const cleanup = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    if (worker) {
      try {
        worker.terminate();
      } catch {
        // ignore
      }
      worker = null;
    }
    try {
      URL.revokeObjectURL(blobUrl);
    } catch {
      // ignore
    }
  };

  return new Promise<TRes>((resolve, reject) => {
    try {
      worker = new Worker(blobUrl, { type: "module" });
    } catch (err) {
      cleanup();
      reject(err instanceof Error ? err : new Error(String(err)));
      return;
    }

    timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error("Quá thời gian xử lý AI trong Web Worker."));
    }, timeoutMs);

    worker.onmessage = (ev: MessageEvent) => {
      const msg = ev.data as {
        type?: string;
        pct?: number;
        text?: string;
        data?: TRes;
        message?: string;
      };
      if (!msg || typeof msg !== "object") return;
      if (msg.type === "progress") {
        if (typeof msg.pct === "number" && typeof msg.text === "string") {
          onProgress?.(msg.pct, msg.text);
        }
      } else if (msg.type === "result") {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(msg.data as TRes);
      } else if (msg.type === "error") {
        if (settled) return;
        settled = true;
        cleanup();
        reject(new Error(msg.message || "Lỗi thực thi ONNX trong Web Worker."));
      }
    };

    worker.onerror = (ev) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error(ev?.message || "Web Worker gặp lỗi bộ nhớ/WASM."));
    };

    try {
      worker.postMessage(payload, transferables);
    } catch (err) {
      if (settled) return;
      settled = true;
      cleanup();
      reject(err instanceof Error ? err : new Error(String(err)));
    }
  });
}

function loadRemoteModule(url: string): Promise<TransformersModule> {
  // Opaque dynamic import prevents Next.js Webpack from trying to bundle onnxruntime-node / sharp
  const importer = new Function("u", "return import(u)") as (
    targetUrl: string
  ) => Promise<TransformersModule>;
  return importer(url);
}

function clamp(n: number, min: number, max: number): number {
  return n < min ? min : n > max ? max : n;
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

function resampleFloatBilinear(
  src: Float32Array,
  sw: number,
  sh: number,
  targetWidth: number,
  targetHeight: number
): Float32Array {
  if (sw === targetWidth && sh === targetHeight) {
    return new Float32Array(src);
  }
  const out = new Float32Array(targetWidth * targetHeight);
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

      const v00 = src[y0 * sw + x0];
      const v10 = src[y0 * sw + x1];
      const v01 = src[y1 * sw + x0];
      const v11 = src[y1 * sw + x1];

      const top = v00 * (1 - fx) + v10 * fx;
      const bot = v01 * (1 - fx) + v11 * fx;
      out[y * targetWidth + x] = top * (1 - fy) + bot * fy;
    }
  }
  return out;
}

function unionMasks(target: Uint8Array | null, incoming: Uint8Array): Uint8Array {
  if (!target) return new Uint8Array(incoming);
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

function filterDominantComponents(
  mask: Uint8Array,
  width: number,
  height: number,
  minRatio = 0.08
): Uint8Array {
  const count = width * height;
  const labels = new Int32Array(count);
  const compSizes: number[] = [0];
  const queue = new Int32Array(count);
  const dx = [1, -1, 0, 0];
  const dy = [0, 0, 1, -1];
  let nextLbl = 1;
  let maxSize = 0;

  for (let i = 0; i < count; i++) {
    if (mask[i] < 128 || labels[i] !== 0) continue;
    const lbl = nextLbl++;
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
        if (mask[nIdx] >= 128 && labels[nIdx] === 0) {
          labels[nIdx] = lbl;
          queue[tail++] = nIdx;
        }
      }
    }
    compSizes.push(tail);
    if (tail > maxSize) maxSize = tail;
  }

  const out = new Uint8Array(count);
  if (maxSize === 0) return out;
  const threshold = Math.max(1, maxSize * minRatio);
  for (let i = 0; i < count; i++) {
    const lbl = labels[i];
    if (lbl > 0 && compSizes[lbl] >= threshold) {
      out[i] = 255;
    }
  }
  return out;
}

/**
 * 2-pass Manhattan/Chamfer distance transform returning distance from nearest background pixel.
 */
function computeInsideDistanceTransform(
  binary: Uint8Array,
  width: number,
  height: number
): Float32Array {
  const count = width * height;
  const INF = width + height;
  const dist = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    dist[i] = binary[i] >= 128 ? INF : 0;
  }

  // Forward pass
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      if (dist[idx] === 0) continue;
      let d = dist[idx];
      if (x === 0 || y === 0) {
        d = Math.min(d, 1);
      } else {
        d = Math.min(d, dist[idx - 1] + 1);
        d = Math.min(d, dist[idx - width] + 1);
        d = Math.min(d, dist[idx - width - 1] + 1.4);
        if (x + 1 < width) d = Math.min(d, dist[idx - width + 1] + 1.4);
      }
      dist[idx] = d;
    }
  }

  // Backward pass
  for (let y = height - 1; y >= 0; y--) {
    for (let x = width - 1; x >= 0; x--) {
      const idx = y * width + x;
      if (dist[idx] === 0) continue;
      let d = dist[idx];
      if (x === width - 1 || y === height - 1) {
        d = Math.min(d, 1);
      } else {
        d = Math.min(d, dist[idx + 1] + 1);
        d = Math.min(d, dist[idx + width] + 1);
        d = Math.min(d, dist[idx + width + 1] + 1.4);
        if (x > 0) d = Math.min(d, dist[idx + width - 1] + 1.4);
      }
      dist[idx] = d;
    }
  }

  return dist;
}

/**
 * Tự động sinh điểm prompt (+) bên trong áo/quần và điểm (-) quanh rìa cảnh thừa / da người
 * từ mặt nạ ngữ nghĩa SegFormer để dẫn hướng chính xác cho Meta SlimSAM.
 */
export function extractSamPromptsFromSemanticMask(
  semanticMask: Uint8Array,
  excludeMask: Uint8Array | null,
  width: number,
  height: number
): SamPromptPoint[] {
  const count = width * height;
  if (semanticMask.length !== count || count === 0) return [];

  const dominant = filterDominantComponents(semanticMask, width, height, 0.08);
  const distInside = computeInsideDistanceTransform(dominant, width, height);

  let minX = width;
  let maxX = 0;
  let minY = height;
  let maxY = 0;
  let maxDist = 0;
  let peakIdx = -1;
  let fgCount = 0;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      if (dominant[idx] < 128) continue;
      fgCount++;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      if (distInside[idx] > maxDist) {
        maxDist = distInside[idx];
        peakIdx = idx;
      }
    }
  }

  if (fgCount === 0 || peakIdx < 0) return [];

  const points: SamPromptPoint[] = [];
  const peakX = peakIdx % width;
  const peakY = (peakIdx - peakX) / width;
  points.push({ x: peakX, y: peakY, label: 1, source: "auto" });

  // Quadrant peaks inside garment bounding box so sleeves & lower hem are anchored
  // Require meaningful separation from existing positive points so a convex rectangle
  // doesn't collapse all 4 quadrant peaks onto the single global center.
  const cx = (minX + maxX) * 0.5;
  const cy = (minY + maxY) * 0.5;
  const bw = Math.max(1, maxX - minX);
  const bh = Math.max(1, maxY - minY);
  const minQuadDist = Math.max(3, maxDist * 0.28);
  const minAnchorSep = Math.max(10, Math.min(bw, bh) * 0.22);
  const quadPeaks = [
    { x: -1, y: -1, score: -1, d: 0 }, // NW
    { x: -1, y: -1, score: -1, d: 0 }, // NE
    { x: -1, y: -1, score: -1, d: 0 }, // SW
    { x: -1, y: -1, score: -1, d: 0 }, // SE
  ];

  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const idx = y * width + x;
      const d = distInside[idx];
      if (d < minQuadDist) continue;
      if (Math.hypot(x - peakX, y - peakY) < minAnchorSep) continue;
      const q = (y >= cy ? 2 : 0) + (x >= cx ? 1 : 0);
      // Balance interior safety (distance from edge) with spread away from torso peak
      const spreadBonus = Math.min(1.5, Math.hypot(x - peakX, y - peakY) / Math.max(1, minAnchorSep));
      const score = d * spreadBonus;
      if (score > quadPeaks[q].score) {
        quadPeaks[q] = { x, y, score, d };
      }
    }
  }

  for (const qp of quadPeaks) {
    if (qp.x < 0 || qp.d < minQuadDist) continue;
    const tooClose = points.some((p) => Math.hypot(p.x - qp.x, p.y - qp.y) < minAnchorSep * 0.65);
    if (!tooClose) {
      points.push({ x: qp.x, y: qp.y, label: 1, source: "auto" });
    }
  }

  // Outer perimeter ring: negative (-) points placed directly around the garment silhouette
  const maxDim = Math.max(width, height);
  const innerR = Math.max(8, Math.round(maxDim * 0.03));
  const outerR = Math.max(20, Math.round(maxDim * 0.095));
  const innerDilated = dilateBinarySeparable(dominant, width, height, innerR);
  const outerDilated = dilateBinarySeparable(dominant, width, height, outerR);

  const sectorCandidates: { sumX: number; sumY: number; count: number; bestX: number; bestY: number; bestScore: number }[] =
    Array.from({ length: 8 }, () => ({
      sumX: 0,
      sumY: 0,
      count: 0,
      bestX: -1,
      bestY: -1,
      bestScore: Infinity,
    }));

  const targetRadius = (innerR + outerR) * 0.5;
  const stride = maxDim > 220 ? 2 : 1;
  const neckSafeY = minY - Math.max(6, Math.round(bh * 0.04));

  for (let y = 0; y < height; y += stride) {
    for (let x = 0; x < width; x += stride) {
      const idx = y * width + x;
      if (outerDilated[idx] < 128 || innerDilated[idx] >= 128) continue;
      if (dominant[idx] >= 128 || semanticMask[idx] >= 128) continue;
      // Never place an auto negative point inside the concave U-neck pocket below shoulder tops
      if (y < cy && Math.abs(x - cx) < bw * 0.3 && y > neckSafeY) continue;

      const angle = Math.atan2(y - cy, x - cx); // -PI .. PI
      const normAngle = angle + Math.PI; // 0 .. 2PI
      const sector = Math.min(7, Math.floor((normAngle / (Math.PI * 2)) * 8));
      const sc = sectorCandidates[sector];
      sc.sumX += x;
      sc.sumY += y;
      sc.count++;

      // Prefer pixel near the geometric center of the sector's ring band
      const distToCenter = Math.hypot(x - cx, y - cy);
      const score = Math.abs(distToCenter - (Math.max(maxX - minX, maxY - minY) * 0.5 + targetRadius));
      if (sc.bestX < 0 || score < sc.bestScore) {
        sc.bestX = x;
        sc.bestY = y;
        sc.bestScore = score;
      }
    }
  }

  for (const sc of sectorCandidates) {
    if (sc.count === 0) continue;
    let nx = Math.round(sc.sumX / sc.count);
    let ny = Math.round(sc.sumY / sc.count);
    nx = clamp(nx, 0, width - 1);
    ny = clamp(ny, 0, height - 1);
    const nIdx = ny * width + nx;
    const inConcaveNeck = ny < cy && Math.abs(nx - cx) < bw * 0.3 && ny > neckSafeY;
    if (
      inConcaveNeck ||
      outerDilated[nIdx] < 128 ||
      innerDilated[nIdx] >= 128 ||
      dominant[nIdx] >= 128 ||
      semanticMask[nIdx] >= 128
    ) {
      nx = sc.bestX;
      ny = sc.bestY;
    }
    if (nx < 0 || ny < 0) continue;
    points.push({ x: nx, y: ny, label: 0, source: "auto" });
  }

  // Up to 2 negative points inside excluded human parts (face, hair, arms, hands, shoes)
  if (excludeMask && excludeMask.length === count) {
    let excCount = 0;
    for (let i = 0; i < count; i++) {
      if (excludeMask[i] >= 128 && dominant[i] < 128) excCount++;
    }
    if (excCount >= count * 0.004) {
      const excClean = new Uint8Array(count);
      for (let i = 0; i < count; i++) {
        if (excludeMask[i] >= 128 && dominant[i] < 128) excClean[i] = 255;
      }
      const excDist = computeInsideDistanceTransform(excClean, width, height);
      let firstExcIdx = -1;
      let firstExcD = 0;
      for (let i = 0; i < count; i++) {
        if (excDist[i] > firstExcD) {
          firstExcD = excDist[i];
          firstExcIdx = i;
        }
      }
      if (firstExcIdx >= 0) {
        const ex1 = firstExcIdx % width;
        const ey1 = (firstExcIdx - ex1) / width;
        points.push({ x: ex1, y: ey1, label: 0, source: "auto" });

        const minSep = maxDim * 0.15;
        let secondExcIdx = -1;
        let secondExcD = 0;
        for (let i = 0; i < count; i++) {
          if (excDist[i] <= secondExcD) continue;
          const ex = i % width;
          const ey = (i - ex) / width;
          if (Math.hypot(ex - ex1, ey - ey1) >= minSep) {
            secondExcD = excDist[i];
            secondExcIdx = i;
          }
        }
        if (secondExcIdx >= 0 && secondExcD >= 2) {
          const ex2 = secondExcIdx % width;
          const ey2 = (secondExcIdx - ex2) / width;
          points.push({ x: ex2, y: ey2, label: 0, source: "auto" });
        }
      }
    }
  }

  return points;
}

/**
 * Chọn mask tốt nhất trong 3 candidate masks mà Meta SlimSAM trả về.
 * - mode "object": bám sát guideMask (SegFormer) và phạt nặng mask phình dính gối/sofa hoặc sụp nhỏ.
 * - mode "part": chọn đúng chi tiết nhỏ (sọc vai / bo cổ / tag) thay vì ôm luôn toàn bộ thân áo.
 */
export function selectBestSamCandidateMask(
  candidateLogits: Float32Array[],
  iouScores: ArrayLike<number>,
  width: number,
  height: number,
  options: {
    mode: "object" | "part";
    guideMask?: Uint8Array | null;
    excludeMask?: Uint8Array | null;
    fgMask?: Uint8Array | null;
    maxPartRatio?: number;
    userNegativePoints?: SamPromptPoint[];
    hasUserPoints?: boolean;
  }
): number {
  const n = candidateLogits.length;
  if (n <= 1) return 0;
  const count = width * height;

  if (options.mode === "object") {
    const guide = options.guideMask;
    const exclude = options.excludeMask;
    const userNeg = options.userNegativePoints ?? [];
    const hasUserPoints = Boolean(options.hasUserPoints) || userNeg.length > 0;
    if (guide && guide.length === count) {
      let guideArea = 0;
      for (let i = 0; i < count; i++) {
        if (guide[i] >= 128) guideArea++;
      }
      if (guideArea > 0) {
        let bestIdx = 0;
        let bestScore = -Infinity;
        for (let k = 0; k < n; k++) {
          const logits = candidateLogits[k];
          let candArea = 0;
          let interGuide = 0;
          let interExclude = 0;
          for (let i = 0; i < count; i++) {
            if (logits[i] > 0) {
              candArea++;
              if (guide[i] >= 128) interGuide++;
              if (exclude && exclude.length === count && exclude[i] >= 128) interExclude++;
            }
          }
          const dice = (2 * interGuide) / Math.max(1, candArea + guideArea);
          const excludeLeak = interExclude / Math.max(1, candArea);
          const samIou = clamp(Number(iouScores[k] ?? 0), 0, 1);

          let violatedNeg = 0;
          for (const pt of userNeg) {
            if (pt.label !== 0) continue;
            const px = clamp(Math.round(pt.x), 0, width - 1);
            const py = clamp(Math.round(pt.y), 0, height - 1);
            if (logits[py * width + px] > 0) violatedNeg++;
          }

          let score = hasUserPoints
            ? dice * 0.35 + samIou * 0.45 - excludeLeak * 0.45 - violatedNeg * 0.55
            : dice * 0.65 + samIou * 0.25 - excludeLeak * 0.55;
          if (candArea > guideArea * 1.45) score -= 0.45;
          if (!hasUserPoints && candArea < guideArea * 0.35) score -= 0.45;

          if (score > bestScore) {
            bestScore = score;
            bestIdx = k;
          }
        }
        return bestIdx;
      }
    }

    // No guideMask: pick highest IoU among non-empty candidates
    let bestIdx = 0;
    let bestIou = -Infinity;
    for (let k = 0; k < n; k++) {
      const logits = candidateLogits[k];
      let hasFg = false;
      for (let i = 0; i < count; i++) {
        if (logits[i] > 0) {
          hasFg = true;
          break;
        }
      }
      if (!hasFg) continue;
      const iou = Number(iouScores[k] ?? 0);
      if (iou > bestIou) {
        bestIou = iou;
        bestIdx = k;
      }
    }
    return bestIdx;
  }

  // mode === "part": isolate fine detail inside fgMask without swallowing whole garment
  const fg = options.fgMask;
  const maxPartRatio = options.maxPartRatio ?? 0.45;
  let fgArea = count;
  if (fg && fg.length === count) {
    fgArea = 0;
    for (let i = 0; i < count; i++) {
      if (fg[i] >= 40) fgArea++;
    }
  }
  const maxAllowed = Math.max(16, fgArea * maxPartRatio);

  const meta: { k: number; area: number; iou: number }[] = [];
  for (let k = 0; k < n; k++) {
    const logits = candidateLogits[k];
    let area = 0;
    for (let i = 0; i < count; i++) {
      if (logits[i] > 0 && (!fg || fg.length !== count || fg[i] >= 40)) {
        area++;
      }
    }
    meta.push({ k, area, iou: clamp(Number(iouScores[k] ?? 0), 0, 1) });
  }

  const validParts = meta.filter((m) => m.area >= 16 && m.area <= maxAllowed);
  if (validParts.length > 0) {
    let best = validParts[0];
    for (let i = 1; i < validParts.length; i++) {
      const cand = validParts[i];
      // Prefer finer candidates (0 or 1) over whole-garment candidate (2) when scores are within 0.06
      const prefersCurrentFine =
        best.k < 2 && cand.k === 2 && cand.iou - best.iou <= 0.06;
      const prefersCandFine =
        cand.k < 2 && best.k === 2 && best.iou - cand.iou <= 0.06;
      if (prefersCurrentFine) continue;
      if (prefersCandFine || cand.iou > best.iou) {
        best = cand;
      }
    }
    return best.k;
  }

  const nonEmpty = meta.filter((m) => m.area > 0);
  if (nonEmpty.length === 0) return 0;
  nonEmpty.sort((a, b) => a.area - b.area);
  return nonEmpty[0].k;
}

/**
 * Chuyển SAM logits sang alpha mượt chống răng cưa (0..255), đồng thời khóa cứng
 * vùng loại trừ và bán kính 3px quanh các điểm trừ (-) của người dùng.
 */
export function logitsToSoftAlphaMask(
  logits: Float32Array,
  width: number,
  height: number,
  options?: {
    excludeMask?: Uint8Array | null;
    clipToMask?: Uint8Array | null;
    userNegativePoints?: SamPromptPoint[];
  }
): Uint8Array {
  const count = width * height;
  const out = new Uint8Array(count);
  const exclude = options?.excludeMask;
  const clip = options?.clipToMask;

  for (let i = 0; i < count; i++) {
    if (exclude && exclude.length === count && exclude[i] >= 128) {
      out[i] = 0;
      continue;
    }
    if (clip && clip.length === count && clip[i] < 40) {
      out[i] = 0;
      continue;
    }
    const z = logits[i];
    if (z <= -1.2) {
      out[i] = 0;
    } else if (z >= 1.2) {
      out[i] = 255;
    } else {
      out[i] = Math.round(255 / (1 + Math.exp(-z * 2.2)));
    }
  }

  if (options?.userNegativePoints && options.userNegativePoints.length > 0) {
    const r = 3;
    const r2 = r * r;
    for (const pt of options.userNegativePoints) {
      if (pt.label !== 0) continue;
      const cx = Math.round(pt.x);
      const cy = Math.round(pt.y);
      const x0 = Math.max(0, cx - r);
      const x1 = Math.min(width - 1, cx + r);
      const y0 = Math.max(0, cy - r);
      const y1 = Math.min(height - 1, cy + r);
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const dx = x - cx;
          const dy = y - cy;
          if (dx * dx + dy * dy <= r2) {
            out[y * width + x] = 0;
          }
        }
      }
    }
  }

  return out;
}

async function initSingleGarmentParser(
  modelId: ParserModelId,
  onProgress?: (pct: number, statusText: string) => void
): Promise<SegmenterFn> {
  const meta = PARSER_META[modelId];
  const existing = cachedParserPromises.get(modelId);
  if (existing) {
    onProgress?.(45, `Đang quét vùng Áo / Quần (${meta.label})...`);
    return existing;
  }

  onProgress?.(5, `Đang khởi tạo ${meta.label} (${meta.sizeHint})...`);
  lastParserPct = 0;

  const p = (async () => {
    const mod = await loadRemoteModule(TRANSFORMERS_CDN_URL);
    configureTransformersEnv(mod);

    const progressMap = new Map<string, number>();
    return mod.pipeline("image-segmentation", meta.repo, {
      dtype: meta.dtype,
      device: "wasm",
      progress_callback: (ev: TransformersProgressEvent) => {
        if (ev.status === "progress" && ev.file && typeof ev.progress === "number") {
          progressMap.set(ev.file, Math.max(0, Math.min(100, ev.progress)));
          let sum = 0;
          progressMap.forEach((v) => {
            sum += v;
          });
          const avg = Math.round(sum / Math.max(1, progressMap.size));
          if (avg >= lastParserPct || avg === 100) lastParserPct = avg;
          const pct = Math.max(8, Math.min(48, Math.round(lastParserPct * 0.48)));
          onProgress?.(pct, `Đang tải ${meta.label} (lần đầu, ${meta.sizeHint}): ${lastParserPct}%`);
        } else if (ev.status === "ready") {
          onProgress?.(48, `${meta.label} sẵn sàng — đang nhận diện Áo/Quần...`);
        }
      },
    });
  })().catch((err) => {
    cachedParserPromises.delete(modelId);
    lastParserPct = 0;
    throw err;
  });

  cachedParserPromises.set(modelId, p);
  return p;
}

async function runBestGarmentParser(
  imageDataUrl: string,
  onProgress?: (pct: number, statusText: string) => void
): Promise<{ segments: SegmentItemLike[]; parserModelUsed: ParserModelId }> {
  const order: ParserModelId[] = ["fashn-b4", "segformer-b2"];
  let lastError: unknown = null;

  for (const modelId of order) {
    const meta = PARSER_META[modelId];
    try {
      const seg = await initSingleGarmentParser(modelId, onProgress);
      onProgress?.(50, `Đang quét vùng ngữ nghĩa Áo / Quần (${meta.label})...`);
      const rawSegments = await seg(imageDataUrl);
      const segments = Array.isArray(rawSegments) ? rawSegments : [];
      return { segments, parserModelUsed: modelId };
    } catch (err: unknown) {
      lastError = err;
      cachedParserPromises.delete(modelId);
      console.warn(`[StudioPhoiMau] ${meta.label} unavailable, trying fallback:`, err);
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error("Không khởi tạo được mô hình nhận diện Áo/Quần.");
}

async function getOrInitSamBundle(
  onProgress?: (pct: number, statusText: string) => void
): Promise<SamBundle> {
  if (cachedSamPromise) {
    onProgress?.(85, "Đang phân tích hình khối vật thể (Meta SlimSAM)...");
    return cachedSamPromise;
  }

  onProgress?.(54, "Đang khởi tạo AI cắt vật thể Meta SlimSAM (~14MB)...");
  cachedSamPromise = (async () => {
    const mod = await loadRemoteModule(TRANSFORMERS_CDN_URL);
    configureTransformersEnv(mod);

    const progressMap = new Map<string, number>();
    const [model, processor] = await Promise.all([
      mod.SamModel.from_pretrained(SLIMSAM_MODEL_ID, {
        dtype: "q8",
        progress_callback: (ev: TransformersProgressEvent) => {
          if (ev.status === "progress" && ev.file && typeof ev.progress === "number") {
            progressMap.set(ev.file, Math.max(0, Math.min(100, ev.progress)));
            let sum = 0;
            progressMap.forEach((v) => {
              sum += v;
            });
            const avg = Math.round(sum / Math.max(1, progressMap.size));
            if (avg >= lastSamPct || avg === 100) lastSamPct = avg;
            const pct = 54 + Math.round(lastSamPct * 0.36);
            onProgress?.(pct, `Đang tải Meta SlimSAM (lần đầu): ${lastSamPct}%`);
          } else if (ev.status === "ready") {
            onProgress?.(90, "SlimSAM sẵn sàng — đang mã hóa ảnh để cắt 1 chạm...");
          }
        },
      }),
      mod.AutoProcessor.from_pretrained(SLIMSAM_MODEL_ID),
    ]);

    return { model, processor, RawImage: mod.RawImage };
  })().catch((err) => {
    cachedSamPromise = null;
    lastSamPct = 0;
    throw err;
  });

  return cachedSamPromise;
}

export async function encodeImageForSam(
  imageDataUrl: string,
  width: number,
  height: number,
  onProgress?: (pct: number, statusText: string) => void
): Promise<SamEncodedSession> {
  const { model, processor, RawImage } = await getOrInitSamBundle(onProgress);
  onProgress?.(92, "Đang mã hóa đặc trưng vật thể (SlimSAM)...");
  const rawImage = await RawImage.read(imageDataUrl);
  const imageInputs = await processor(rawImage);
  const embeddings = await model.get_image_embeddings(imageInputs);
  return {
    imageKey: `${width}x${height}:${imageDataUrl.length}:${imageDataUrl.slice(-32)}`,
    width,
    height,
    embeddings,
    originalSizes: imageInputs.original_sizes,
    reshapedInputSizes: imageInputs.reshaped_input_sizes,
  };
}

export async function decodeSamMaskFromPoints(
  session: SamEncodedSession,
  points: SamPromptPoint[]
): Promise<{ candidateLogits: Float32Array[]; iouScores: number[] }> {
  if (points.length === 0) {
    return { candidateLogits: [], iouScores: [] };
  }
  const { model, processor } = await getOrInitSamBundle();

  // Explicit 4D [1, 1, N, 2] points and 3D [1, 1, N] labels for Transformers.js v3.5.1
  const inputPoints4d: number[][][][] = [[points.map((p) => [p.x, p.y])]];
  const inputLabels3d: number[][][] = [[points.map((p) => p.label)]];

  const input_points = processor.image_processor.reshape_input_points(
    inputPoints4d,
    session.originalSizes,
    session.reshapedInputSizes
  );
  const input_labels = processor.image_processor.add_input_labels(
    inputLabels3d,
    input_points
  );

  const outputs = await model({
    ...session.embeddings,
    input_points,
    input_labels,
  });

  const postMasks = await processor.post_process_masks(
    outputs.pred_masks,
    session.originalSizes,
    session.reshapedInputSizes,
    { binarize: false }
  );

  const maskTensor = postMasks[0];
  if (!maskTensor || !maskTensor.data || !maskTensor.dims || maskTensor.dims.length < 2) {
    return { candidateLogits: [], iouScores: [] };
  }

  const maskH = maskTensor.dims[maskTensor.dims.length - 2];
  const maskW = maskTensor.dims[maskTensor.dims.length - 1];
  const planeLen = maskH * maskW;
  const rawLogits =
    maskTensor.data instanceof Float32Array
      ? maskTensor.data
      : Float32Array.from(maskTensor.data);
  const numMasks = Math.min(3, Math.floor(rawLogits.length / Math.max(1, planeLen)));

  const candidateLogits: Float32Array[] = [];
  for (let k = 0; k < numMasks; k++) {
    const slice = rawLogits.subarray(k * planeLen, (k + 1) * planeLen);
    if (maskW === session.width && maskH === session.height) {
      candidateLogits.push(new Float32Array(slice));
    } else {
      candidateLogits.push(
        resampleFloatBilinear(slice, maskW, maskH, session.width, session.height)
      );
    }
  }

  const rawIou = outputs.iou_scores?.data ?? [];
  const iouScores: number[] = [];
  for (let k = 0; k < numMasks; k++) {
    iouScores.push(Number(rawIou[k] ?? 0));
  }

  return { candidateLogits, iouScores };
}

/**
 * Hợp nhất chặt chẽ vùng ngữ nghĩa Áo/Quần (SegFormer) với alpha 1024px (RMBG-1.4):
 *  - Chỉ nới biên siêu chặt (mặc định 2px) để giữ bo cổ/bo tay/sọc vai nhưng chặn sạch
 *    gối, tai nghe, vali, bóng ghế xung quanh.
 *  - Áp đường cong alpha sắc nét ([68..188] -> [0..255]) để xóa sương mờ bán trong suốt
 *    và giữ 100% độ đục (255) trên thân áo, bo cổ, bo tay, mác treo.
 */
/**
 * Kiểm tra độ tin cậy của mặt nạ RMBG-1.4 so với vùng ngữ nghĩa SegFormer.
 * Chặn trường hợp RMBG-1.4 nhầm áo trắng là nền trắng (chỉ giữ logo/bóng mờ)
 * bằng cách yêu cầu ít nhất 78% vùng áo có alpha rắn (>= 128).
 */
export function isRmbgMatteReliable(
  semanticMask: Uint8Array,
  rmbgAlphaMask: Uint8Array | null,
  minSolidOverlap = 0.78
): boolean {
  if (!rmbgAlphaMask || rmbgAlphaMask.length !== semanticMask.length) return false;
  let semCount = 0;
  let solidOverlap = 0;
  for (let i = 0; i < semanticMask.length; i++) {
    if (semanticMask[i] >= 128) {
      semCount++;
      if (rmbgAlphaMask[i] >= 128) solidOverlap++;
    }
  }
  return semCount > 0 && solidOverlap / semCount >= minSolidOverlap;
}

function erodeBinarySeparableLocal(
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
      if (x < 0 || x >= width || binary[rowOff + x] < 128) zeroCount++;
    }
    for (let x = 0; x < width; x++) {
      horiz[rowOff + x] = zeroCount === 0 ? 1 : 0;
      const rem = x - r;
      const add = x + r + 1;
      if (rem < 0 || rem >= width || binary[rowOff + rem] < 128) zeroCount--;
      if (add < width && binary[rowOff + add] < 128) zeroCount++;
    }
  }

  const out = new Uint8Array(width * height);
  for (let x = 0; x < width; x++) {
    let zeroCount = 0;
    for (let y = -r; y <= r; y++) {
      if (y < 0 || y >= height || horiz[y * width + x] === 0) zeroCount++;
    }
    for (let y = 0; y < height; y++) {
      out[y * width + x] = zeroCount === 0 ? 255 : 0;
      const rem = y - r;
      const add = y + r + 1;
      if (rem < 0 || rem >= height || horiz[rem * width + x] === 0) zeroCount--;
      if (add < height && horiz[add * width + x] === 0) zeroCount++;
    }
  }
  return out;
}

function rgbToLabFast(r: number, g: number, b: number): [number, number, number] {
  const toLin = (c: number) => {
    const v = c / 255;
    return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  const lr = toLin(r);
  const lg = toLin(g);
  const lb = toLin(b);
  const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : ((24389 / 27) * t + 16) / 116);
  const fx = f((0.4124564 * lr + 0.3575761 * lg + 0.1804375 * lb) / 0.95047);
  const fy = f(0.2126729 * lr + 0.7151522 * lg + 0.072175 * lb);
  const fz = f((0.0193339 * lr + 0.119192 * lg + 0.9503041 * lb) / 1.08883);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

function deltaE76Fast(
  l1: number,
  a1: number,
  b1: number,
  l2: number,
  a2: number,
  b2: number
): number {
  const dl = l1 - l2;
  const da = a1 - a2;
  const db = b1 - b2;
  return Math.sqrt(dl * dl + da * da + db * db);
}

/**
 * Đo tỷ lệ alpha rắn (`>= 128`) của mô hình tách nền (ORMBG / BiRefNet / BEN2)
 * bị tràn ra vành ngoài (`8..22px`) quanh vùng ngữ nghĩa áo/quần (`FASHN B4`).
 * Tỷ lệ >= 0.22 chứng tỏ nền có gối/sofa/đạo cụ/người mẫu bị dính vào matte.
 */
export function computeExteriorMatteSpillRatio(
  semanticMask: Uint8Array,
  rmbgAlphaMask: Uint8Array | null,
  excludeMask: Uint8Array | null,
  width: number,
  height: number
): number {
  const count = width * height;
  if (
    count === 0 ||
    !rmbgAlphaMask ||
    semanticMask.length !== count ||
    rmbgAlphaMask.length !== count
  ) {
    return 0;
  }

  const innerBuf = dilateBinarySeparable(semanticMask, width, height, 8);
  const outerRing = dilateBinarySeparable(semanticMask, width, height, 22);

  let ringCount = 0;
  let spilledCount = 0;
  for (let i = 0; i < count; i++) {
    if (outerRing[i] < 128 || innerBuf[i] >= 128) continue;
    if (excludeMask && excludeMask.length === count && excludeMask[i] >= 128) continue;
    ringCount++;
    if (rmbgAlphaMask[i] >= 128) spilledCount++;
  }
  return ringCount > 0 ? spilledCount / ringCount : 0;
}

/**
 * Semantic-Seeded Smooth Matte Fusion:
 *  - Giữ độ tin cậy alpha rắn >= 78% (không bao giờ xóa nhầm áo trắng).
 *  - Tự phát hiện khi ORMBG/BiRefNet bị tràn sang gối/sofa/đạo cụ (`spillRatio >= 0.22`):
 *    siết `leash` về 2–4px và bật hàng rào màu CIELAB để chặn lem sang nền xám/vật đen.
 *  - Trên nền studio sạch (`spillRatio < 0.22`), vẫn nới `leash` 10–20px để giữ trọn bo tay trắng.
 */
export function fuseSemanticAndMatteMask(
  semanticMask: Uint8Array,
  rmbgAlphaMask: Uint8Array | null,
  excludeMask: Uint8Array | null,
  width: number,
  height: number,
  options?: { dilateRadius?: number; sourceRgba?: Uint8ClampedArray | null }
): Uint8Array {
  const count = width * height;
  const fallbackWithoutMatte = (): Uint8Array => {
    const out = new Uint8Array(semanticMask);
    if (excludeMask && excludeMask.length === count) {
      for (let i = 0; i < count; i++) {
        if (excludeMask[i] >= 128) out[i] = 0;
      }
    }
    return out;
  };

  if (!rmbgAlphaMask || rmbgAlphaMask.length !== count) {
    return fallbackWithoutMatte();
  }

  // Strict solid-alpha safety guard: reject broken mattes that erase white shirts
  if (!isRmbgMatteReliable(semanticMask, rmbgAlphaMask, 0.78)) {
    return fallbackWithoutMatte();
  }

  const spillRatio = computeExteriorMatteSpillRatio(
    semanticMask,
    rmbgAlphaMask,
    excludeMask,
    width,
    height
  );
  const hasSceneSpill = spillRatio >= 0.22;

  const leashRadius =
    options?.dilateRadius !== undefined
      ? options.dilateRadius
      : hasSceneSpill
        ? Math.min(4, Math.max(2, Math.round(Math.max(width, height) * 0.0035)))
        : Math.max(10, Math.min(14, Math.round(Math.max(width, height) * 0.014)));
  const leash = dilateBinarySeparable(semanticMask, width, height, leashRadius);
  const coreRaw = erodeBinarySeparableLocal(semanticMask, width, height, 2);

  const srcRgba =
    options?.sourceRgba && options.sourceRgba.length === count * 4
      ? options.sourceRgba
      : null;
  let labBuf: Float32Array | null = null;
  const bgSeeds: [number, number, number][] = [];
  if (srcRgba) {
    labBuf = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const o = i * 4;
      const [L, a, b] = rgbToLabFast(srcRgba[o], srcRgba[o + 1], srcRgba[o + 2]);
      const lo = i * 3;
      labBuf[lo] = L;
      labBuf[lo + 1] = a;
      labBuf[lo + 2] = b;
    }

    // Collect up to 5 outer background Lab seeds where both semantic & matte agree it's background
    const seedStride = Math.max(1, Math.floor((width + height) / 140));
    const seedClusters: {
      sumL: number;
      sumA: number;
      sumB: number;
      count: number;
      center: [number, number, number];
    }[] = [];
    for (let y = 0; y < height; y += seedStride) {
      const rowOff = y * width;
      for (let x = 0; x < width; x += seedStride) {
        const idx = rowOff + x;
        if (semanticMask[idx] >= 128 || rmbgAlphaMask[idx] >= 40) continue;
        const lo = idx * 3;
        const smp: [number, number, number] = [labBuf[lo], labBuf[lo + 1], labBuf[lo + 2]];
        let best = -1;
        let bestD = Infinity;
        for (let c = 0; c < seedClusters.length; c++) {
          const d = deltaE76Fast(
            smp[0],
            smp[1],
            smp[2],
            seedClusters[c].center[0],
            seedClusters[c].center[1],
            seedClusters[c].center[2]
          );
          if (d < bestD) {
            bestD = d;
            best = c;
          }
        }
        if (best >= 0 && bestD < 10) {
          const cl = seedClusters[best];
          cl.sumL += smp[0];
          cl.sumA += smp[1];
          cl.sumB += smp[2];
          cl.count++;
          cl.center = [cl.sumL / cl.count, cl.sumA / cl.count, cl.sumB / cl.count];
        } else if (seedClusters.length < 12) {
          seedClusters.push({
            sumL: smp[0],
            sumA: smp[1],
            sumB: smp[2],
            count: 1,
            center: [smp[0], smp[1], smp[2]],
          });
        }
      }
    }
    seedClusters.sort((a, b) => b.count - a.count);
    for (let i = 0; i < Math.min(5, seedClusters.length); i++) {
      bgSeeds.push(seedClusters[i].center);
    }
  }
  const maxStepDeltaE = hasSceneSpill ? 16 : 20;
  const maxOriginDeltaE = hasSceneSpill ? 20 : 26;

  // Seam guard around excluded skin/body/other-garment regions so matte BFS never leaks
  // across an unlabeled 1–3px boundary gap where ORMBG alpha stays 255 on both sides.
  let hasExclude = false;
  if (excludeMask && excludeMask.length === count) {
    for (let i = 0; i < count; i++) {
      if (excludeMask[i] >= 128) {
        hasExclude = true;
        break;
      }
    }
  }
  const nearExclude = hasExclude && excludeMask
    ? dilateBinarySeparable(excludeMask, width, height, 3)
    : null;

  // Build 4-connected BFS starting strictly from confirmed interior garment core
  const visited = new Uint8Array(count);
  const seedOriginIdx = new Int32Array(count).fill(-1);
  const queue = new Int32Array(count);
  let head = 0;
  let tail = 0;

  for (let i = 0; i < count; i++) {
    if (excludeMask && excludeMask[i] >= 128) continue;
    if (coreRaw[i] >= 128 && rmbgAlphaMask[i] >= 100) {
      visited[i] = 1;
      seedOriginIdx[i] = i;
      queue[tail++] = i;
    }
  }

  // Fallback if semantic mask was very thin (e.g. narrow strap)
  if (tail === 0) {
    for (let i = 0; i < count; i++) {
      if (excludeMask && excludeMask[i] >= 128) continue;
      if (semanticMask[i] >= 128 && rmbgAlphaMask[i] >= 100) {
        visited[i] = 1;
        seedOriginIdx[i] = i;
        queue[tail++] = i;
      }
    }
  }

  const dx = [1, -1, 0, 0];
  const dy = [0, 0, 1, -1];
  while (head < tail) {
    const curr = queue[head++];
    const cx = curr % width;
    const cy = (curr - cx) / width;
    const currOrigin = seedOriginIdx[curr] >= 0 ? seedOriginIdx[curr] : curr;
    for (let d = 0; d < 4; d++) {
      const nx = cx + dx[d];
      const ny = cy + dy[d];
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      const nIdx = ny * width + nx;
      if (visited[nIdx] !== 0) continue;
      if (excludeMask && excludeMask[nIdx] >= 128) continue;
      if (nearExclude && nearExclude[nIdx] >= 128) {
        if (semanticMask[nIdx] >= 128) {
          visited[nIdx] = 1;
          seedOriginIdx[nIdx] = nIdx;
          queue[tail++] = nIdx;
        }
      } else if (leash[nIdx] > 0 && rmbgAlphaMask[nIdx] >= 100) {
        const insideSemantic = semanticMask[nIdx] >= 128;
        if (!insideSemantic && labBuf) {
          const co = curr * 3;
          const no = nIdx * 3;
          const oo = currOrigin * 3;
          const originDE = deltaE76Fast(
            labBuf[oo],
            labBuf[oo + 1],
            labBuf[oo + 2],
            labBuf[no],
            labBuf[no + 1],
            labBuf[no + 2]
          );

          // Enforce strict CIELAB step/origin barrier when scene matte spilled across pillows/props,
          // so clean studio contrasting white cuffs on dark polos (solid alpha >= 220) are still recovered.
          if (hasSceneSpill) {
            const stepDE = deltaE76Fast(
              labBuf[co],
              labBuf[co + 1],
              labBuf[co + 2],
              labBuf[no],
              labBuf[no + 1],
              labBuf[no + 2]
            );
            if (stepDE > maxStepDeltaE) continue;
            if (originDE > maxOriginDeltaE) continue;
          }

          if (bgSeeds.length > 0) {
            let distBg = Infinity;
            for (let s = 0; s < bgSeeds.length; s++) {
              const d = deltaE76Fast(
                labBuf[no],
                labBuf[no + 1],
                labBuf[no + 2],
                bgSeeds[s][0],
                bgSeeds[s][1],
                bgSeeds[s][2]
              );
              if (d < distBg) distBg = d;
            }
            // Background-affinity gate: block pixels outside semantic mask that look more like outer bg than garment origin.
            // Never erase solid opaque white sleeve cuffs (alpha >= 220) on clean studio backgrounds (hasSceneSpill === false).
            if (
              (hasSceneSpill || rmbgAlphaMask[nIdx] < 220) &&
              distBg < 11 &&
              originDE > distBg * 1.45 &&
              originDE > 9
            ) {
              continue;
            }
            // Wispy-tail gate: block semi-transparent background fog wings near outer bg color
            if (rmbgAlphaMask[nIdx] < 160 && distBg < 16) continue;
          }
        }
        visited[nIdx] = 1;
        seedOriginIdx[nIdx] = insideSemantic ? nIdx : currOrigin;
        queue[tail++] = nIdx;
      }
    }
  }

  // Expand kept component by 1px to capture crisp 1px anti-aliased transition rim on outer background edges
  const expanded = dilateBinarySeparable(visited, width, height, 1);

  // Inner-Neck Semantic Preservation:
  // On flatlay/ghost-mannequin shirts, ORMBG often gives alpha 20..90 inside the shadowed
  // back-collar cloth above the neck label, even though FASHN B4 labels it as `top` (`semanticMask >= 128`)
  // and NOT skin (`excludeMask`). Protect pixels inside the upper-center neck window that are
  // enclosed LEFT, RIGHT, and BELOW by confirmed `visited` garment pixels.
  let sMinX = width;
  let sMaxX = -1;
  let sMinY = height;
  let sMaxY = -1;
  for (let y = 0; y < height; y++) {
    const rowOff = y * width;
    for (let x = 0; x < width; x++) {
      if (semanticMask[rowOff + x] >= 128) {
        if (x < sMinX) sMinX = x;
        if (x > sMaxX) sMaxX = x;
        if (y < sMinY) sMinY = y;
        if (y > sMaxY) sMaxY = y;
      }
    }
  }

  const neckProtected = new Uint8Array(count);
  if (sMaxX > sMinX && sMaxY > sMinY) {
    const sW = sMaxX - sMinX + 1;
    const sH = sMaxY - sMinY + 1;
    const nX0 = Math.max(0, Math.floor(sMinX + sW * 0.3));
    const nX1 = Math.min(width - 1, Math.ceil(sMinX + sW * 0.7));
    const nY0 = Math.max(0, Math.floor(sMinY + sH * 0.02));
    const nY1 = Math.min(height - 1, Math.ceil(sMinY + sH * 0.25));
    const maxCheckBelow = Math.min(height - 1, nY1 + 8);

    // Precompute per-row leftmost and rightmost confirmed `visited` garment pixel
    const rowMinV = new Int32Array(nY1 - nY0 + 1).fill(width);
    const rowMaxV = new Int32Array(nY1 - nY0 + 1).fill(-1);
    for (let y = nY0; y <= nY1; y++) {
      const rowOff = y * width;
      const ry = y - nY0;
      for (let x = sMinX; x <= sMaxX; x++) {
        if (visited[rowOff + x] > 0) {
          if (x < rowMinV[ry]) rowMinV[ry] = x;
          if (x > rowMaxV[ry]) rowMaxV[ry] = x;
        }
      }
    }

    // Precompute lowest confirmed `visited` pixel per column in [nX0..nX1] up to maxCheckBelow
    const colMaxVBelow = new Int32Array(nX1 - nX0 + 1).fill(-1);
    for (let x = nX0; x <= nX1; x++) {
      for (let y = maxCheckBelow; y >= nY0; y--) {
        if (visited[y * width + x] > 0) {
          colMaxVBelow[x - nX0] = y;
          break;
        }
      }
    }

    for (let y = nY0; y <= nY1; y++) {
      const ry = y - nY0;
      const lWall = rowMinV[ry];
      const rWall = rowMaxV[ry];
      if (lWall >= rWall) continue;
      const rowOff = y * width;
      for (let x = nX0; x <= nX1; x++) {
        if (x <= lWall || x >= rWall) continue;
        if (colMaxVBelow[x - nX0] <= y) continue;
        const idx = rowOff + x;
        if (semanticMask[idx] < 128) continue;
        if (excludeMask && excludeMask[idx] >= 128) continue;
        neckProtected[idx] = 1;
      }
    }
  }

  const out = new Uint8Array(count);
  for (let i = 0; i < count; i++) {
    if (excludeMask && excludeMask[i] >= 128) {
      out[i] = 0;
    } else if (neckProtected[i] > 0) {
      out[i] = 255;
    } else if (
      visited[i] > 0 ||
      (expanded[i] > 0 &&
        !(nearExclude && nearExclude[i] >= 128) &&
        (!hasSceneSpill || semanticMask[i] >= 128))
    ) {
      const a = rmbgAlphaMask[i];
      if (a <= 48) {
        out[i] = 0;
      } else if (a >= 215) {
        out[i] = 255;
      } else {
        out[i] = Math.round(((a - 48) / 167) * 255);
      }
    } else {
      out[i] = 0;
    }
  }
  return out;
}

interface MatteModelMeta {
  repo: string;
  mode: "pipeline" | "automodel";
  task: string;
  dtype: string;
  wasmDtype?: string;
  label: string;
  tryWebGpu: boolean;
}

const MATTE_META: Record<MatteModelId, MatteModelMeta> = {
  birefnet: {
    repo: BIREFNET_LITE_MODEL_ID,
    mode: "automodel",
    task: "image-segmentation",
    dtype: "fp16",
    wasmDtype: "fp32",
    label: "BiRefNet Lite (MIT)",
    tryWebGpu: true,
  },
  ben2: {
    repo: BEN2_MODEL_ID,
    mode: "pipeline",
    task: "image-segmentation",
    dtype: "fp16",
    label: "BEN2 Pro (2025)",
    tryWebGpu: true,
  },
  ormbg: {
    repo: ORMBG_MODEL_ID,
    mode: "pipeline",
    task: "image-segmentation",
    dtype: "q8",
    label: "ORMBG Studio",
    tryWebGpu: false,
  },
  rmbg14: {
    repo: RMBG_MODEL_ID,
    mode: "pipeline",
    task: "image-segmentation",
    dtype: "q8",
    label: "RMBG 1.4",
    tryWebGpu: false,
  },
};

export function resolveMatteFallbackOrder(quality: MattingQualityMode): MatteModelId[] {
  if (quality === "birefnet") return ["birefnet", "ormbg", "rmbg14"];
  if (quality === "pro") return ["ben2", "birefnet", "ormbg", "rmbg14"];
  return ["ormbg", "birefnet", "rmbg14"];
}

export function resolveMatteInputName(inputNames?: readonly string[]): string {
  if (inputNames && inputNames.length > 0 && inputNames[0]?.trim()) {
    return inputNames[0].trim();
  }
  return "input_image";
}

export function extractOutputTensorFromMatteOutputs(
  outputs: Record<string, TensorLike> | null | undefined,
  outputNames?: readonly string[]
): TensorLike | null {
  if (!outputs || typeof outputs !== "object") return null;
  const preferredKeys: string[] = ["output_image"];
  if (outputNames && outputNames.length > 0 && outputNames[0]) {
    preferredKeys.push(outputNames[0]);
  }
  preferredKeys.push("logits", "output", "pred_masks");

  for (const key of preferredKeys) {
    const candidate = outputs[key];
    if (candidate && candidate.data && Array.isArray(candidate.dims) && candidate.dims.length >= 2) {
      return candidate;
    }
  }
  for (const candidate of Object.values(outputs)) {
    if (candidate && candidate.data && Array.isArray(candidate.dims) && candidate.dims.length >= 2) {
      return candidate;
    }
  }
  return null;
}

function stableSigmoid(value: number): number {
  if (!Number.isFinite(value)) {
    return value > 0 ? 1 : 0;
  }
  if (value >= 0) {
    return 1 / (1 + Math.exp(-value));
  }
  const expVal = Math.exp(value);
  return expVal / (1 + expVal);
}

function matteTensorToRawAlpha(tensor: TensorLike | null | undefined): RawMaskLike | null {
  if (!tensor || !tensor.data || !Array.isArray(tensor.dims) || tensor.dims.length < 2) {
    return null;
  }
  const maskH = Math.floor(tensor.dims[tensor.dims.length - 2]);
  const maskW = Math.floor(tensor.dims[tensor.dims.length - 1]);
  if (maskW <= 0 || maskH <= 0) return null;

  const planeLen = maskW * maskH;
  if (tensor.data.length < planeLen) return null;

  // Detect raw logits vs pre-normalized [0..1] probabilities (avoid double-sigmoid washout)
  const eps = 1e-5;
  let needsSigmoid = false;
  for (let i = 0; i < planeLen; i++) {
    const v = Number(tensor.data[i]);
    if (Number.isFinite(v) && (v < -eps || v > 1 + eps)) {
      needsSigmoid = true;
      break;
    }
  }

  const alpha = new Uint8ClampedArray(planeLen);
  for (let i = 0; i < planeLen; i++) {
    const raw = Number(tensor.data[i]);
    const prob = needsSigmoid
      ? stableSigmoid(raw)
      : Number.isFinite(raw)
        ? clamp(raw, 0, 1)
        : raw > 0
          ? 1
          : 0;
    alpha[i] = Math.round(prob * 255);
  }

  return {
    data: alpha,
    width: maskW,
    height: maskH,
    channels: 1,
  };
}

/**
 * Chuyển tensor đầu ra của BiRefNet ONNX (`[1, 1, H, W]` hoặc `[H, W]`) thành alpha mask [0..255]
 * đã nội suy song tuyến đúng kích thước đích. Tự động phát hiện logits (áp sigmoid ổn định)
 * vs xác suất [0..1] để không bao giờ bị double-sigmoid làm mờ áo.
 */
export function matteTensorToAlphaMask(
  tensor: TensorLike | null | undefined,
  targetWidth: number,
  targetHeight: number
): Uint8Array | null {
  if (targetWidth <= 0 || targetHeight <= 0) return null;
  const raw = matteTensorToRawAlpha(tensor);
  if (!raw) return null;
  return resampleAlphaBilinear(raw, targetWidth, targetHeight);
}

export function evaluateMatteCandidate(
  semanticMask: Uint8Array | null | undefined,
  alphaMask: Uint8Array | null | undefined,
  excludeMask: Uint8Array | null | undefined,
  width: number,
  height: number,
  minSolidOverlap = 0.78
): MatteCandidateEvaluation {
  const count = width * height;
  if (
    count === 0 ||
    !semanticMask ||
    !alphaMask ||
    semanticMask.length !== count ||
    alphaMask.length !== count
  ) {
    return { reliable: Boolean(alphaMask), overlapRatio: 1, spillRatio: 0 };
  }
  let semCount = 0;
  let solidOverlap = 0;
  for (let i = 0; i < count; i++) {
    if (semanticMask[i] >= 128) {
      semCount++;
      if (alphaMask[i] >= 128) solidOverlap++;
    }
  }
  const overlapRatio = semCount > 0 ? solidOverlap / semCount : 0;
  const spillRatio = computeExteriorMatteSpillRatio(
    semanticMask,
    alphaMask,
    excludeMask ?? null,
    width,
    height
  );
  return {
    reliable: semCount > 0 && overlapRatio >= minSolidOverlap,
    overlapRatio,
    spillRatio,
  };
}

async function runMatteModelInWorker(
  modelId: MatteModelId,
  imageDataUrl: string,
  targetWidth: number,
  targetHeight: number,
  device: "webgpu" | "wasm",
  dtype: string,
  onProgress?: (pct: number, statusText: string) => void
): Promise<Uint8Array | null> {
  const meta = MATTE_META[modelId];
  const workerSource = `
    import * as TF from "${TRANSFORMERS_CDN_URL}";
    TF.env.allowLocalModels = false;
    TF.env.useBrowserCache = true;
    if (TF.env.backends && TF.env.backends.onnx && TF.env.backends.onnx.wasm) {
      TF.env.backends.onnx.wasm.numThreads = 1;
      TF.env.backends.onnx.wasm.proxy = false;
    }
    const stableSigmoid = (v) => {
      if (!Number.isFinite(v)) return v > 0 ? 1 : 0;
      if (v >= 0) return 1 / (1 + Math.exp(-v));
      const e = Math.exp(v);
      return e / (1 + e);
    };
    self.onmessage = async (ev) => {
      const { mode, task, repo, dtype, device, label, imageDataUrl } = ev.data;
      let model = null;
      let pipe = null;
      try {
        let lastPct = 0;
        const progressMap = new Map();
        const cb = (p) => {
          if (p && p.status === "progress" && p.file && typeof p.progress === "number") {
            progressMap.set(p.file, Math.max(0, Math.min(100, p.progress)));
            let sum = 0;
            progressMap.forEach((val) => { sum += val; });
            const avg = Math.round(sum / Math.max(1, progressMap.size));
            if (avg >= lastPct || avg === 100) lastPct = avg;
            self.postMessage({
              type: "progress",
              pct: 52 + Math.round(lastPct * 0.42),
              text: "Đang tải " + label + " (Worker cô lập): " + lastPct + "%",
            });
          } else if (p && p.status === "ready") {
            self.postMessage({
              type: "progress",
              pct: 94,
              text: label + " sẵn sàng — đang xuất alpha 1024px...",
            });
          }
        };

        self.postMessage({ type: "progress", pct: 52, text: "Đang khởi tạo " + label + " (Worker sạch RAM)..." });
        if (mode === "automodel") {
          const loaded = await Promise.all([
            TF.AutoModel.from_pretrained(repo, { dtype, device, progress_callback: cb }),
            TF.AutoProcessor.from_pretrained(repo),
          ]);
          model = loaded[0];
          const processor = loaded[1];
          const rawImage = await TF.RawImage.read(imageDataUrl);
          const { pixel_values } = await processor(rawImage);
          const inNames = model.sessions && model.sessions.model && model.sessions.model.inputNames;
          const inName = inNames && inNames.length > 0 && inNames[0] ? inNames[0] : "input_image";
          const outputs = await model({ [inName]: pixel_values });
          const outNames = model.sessions && model.sessions.model && model.sessions.model.outputNames;
          const outKey = (outputs.output_image ? "output_image" : (outNames && outNames[0]) || Object.keys(outputs)[0]);
          const tensor = outputs[outKey];
          if (!tensor || !tensor.data || !tensor.dims || tensor.dims.length < 2) {
            throw new Error("BiRefNet không trả về tensor alpha hợp lệ.");
          }
          const h = Math.floor(tensor.dims[tensor.dims.length - 2]);
          const w = Math.floor(tensor.dims[tensor.dims.length - 1]);
          const len = w * h;
          let needsSigmoid = false;
          for (let i = 0; i < len; i++) {
            const v = Number(tensor.data[i]);
            if (Number.isFinite(v) && (v < -1e-5 || v > 1.00001)) { needsSigmoid = true; break; }
          }
          const alpha = new Uint8Array(len);
          for (let i = 0; i < len; i++) {
            const raw = Number(tensor.data[i]);
            const prob = needsSigmoid ? stableSigmoid(raw) : (Number.isFinite(raw) ? Math.max(0, Math.min(1, raw)) : (raw > 0 ? 1 : 0));
            alpha[i] = Math.round(prob * 255);
          }
          self.postMessage({ type: "result", data: { alpha, width: w, height: h, channels: 1 } }, [alpha.buffer]);
        } else {
          pipe = await TF.pipeline(task, repo, { dtype, device, progress_callback: cb });
          const out = await pipe(imageDataUrl);
          const first = Array.isArray(out) ? out[0] : out;
          const mask = first && first.mask ? first.mask : first;
          if (!mask || !mask.data || !mask.width || !mask.height) {
            throw new Error(label + " không trả về mask hợp lệ.");
          }
          const bytes = new Uint8Array(mask.data.buffer ? mask.data.buffer.slice(mask.data.byteOffset, mask.data.byteOffset + mask.data.byteLength) : mask.data);
          self.postMessage({ type: "result", data: { alpha: bytes, width: mask.width, height: mask.height, channels: mask.channels || 1 } }, [bytes.buffer]);
        }
      } catch (err) {
        self.postMessage({ type: "error", message: (err && err.message) ? err.message : String(err) });
      } finally {
        try { if (model && typeof model.dispose === "function") await model.dispose(); } catch {}
        try { if (pipe && typeof pipe.dispose === "function") await pipe.dispose(); } catch {}
      }
    };
  `;

  const res = await runIsolatedOnnxWorker<{
    alpha: Uint8Array;
    width: number;
    height: number;
    channels?: number;
  }>(
    workerSource,
    {
      mode: meta.mode,
      task: meta.task,
      repo: meta.repo,
      dtype,
      device,
      label: meta.label,
      imageDataUrl,
    },
    [],
    onProgress,
    180000
  );

  if (!res?.alpha || res.width <= 0 || res.height <= 0) return null;
  return resampleAlphaBilinear(
    { data: res.alpha, width: res.width, height: res.height, channels: res.channels ?? 1 },
    targetWidth,
    targetHeight
  );
}

async function initSingleMatteModel(
  modelId: MatteModelId,
  onProgress?: (pct: number, statusText: string) => void,
  overrideDevice?: "webgpu" | "wasm",
  overrideDtype?: string
): Promise<{ seg: SegmenterFn; device: "webgpu" | "wasm"; cacheKey: string }> {
  const meta = MATTE_META[modelId];
  const caps = await detectWebGpuCapabilities();
  const device: "webgpu" | "wasm" =
    overrideDevice ?? (meta.tryWebGpu && caps.hasWebGpu ? "webgpu" : "wasm");
  const dtype =
    overrideDtype ??
    (device === "wasm" && meta.wasmDtype
      ? meta.wasmDtype
      : device === "webgpu" && !caps.hasFp16 && modelId === "birefnet"
        ? "fp32"
        : meta.dtype);
  const cacheKey = `${modelId}:${device}:${dtype}`;

  const existing = cachedMattePromises.get(cacheKey);
  if (existing) {
    onProgress?.(88, `Đang tách nền mượt 1024px (${meta.label})...`);
    return { seg: await existing, device, cacheKey };
  }

  // Only keep 1 matte session resident in WASM/WebGPU memory at a time to prevent OOM
  await releaseCachedParserAndMatteSessions(cacheKey);

  onProgress?.(52, `Đang khởi tạo AI ${meta.label}...`);
  lastMattePct = 0;

  const p = (async (): Promise<SegmenterFn> => {
    const mod = await loadRemoteModule(TRANSFORMERS_CDN_URL);
    configureTransformersEnv(mod);

    const progressMap = new Map<string, number>();
    const cb = (ev: TransformersProgressEvent) => {
      if (ev.status === "progress" && ev.file && typeof ev.progress === "number") {
        progressMap.set(ev.file, Math.max(0, Math.min(100, ev.progress)));
        let sum = 0;
        progressMap.forEach((v) => {
          sum += v;
        });
        const avg = Math.round(sum / Math.max(1, progressMap.size));
        if (avg >= lastMattePct || avg === 100) lastMattePct = avg;
        const pct = 52 + Math.round(lastMattePct * 0.42);
        onProgress?.(pct, `Đang tải ${meta.label} (lần đầu): ${lastMattePct}%`);
      } else if (ev.status === "ready") {
        onProgress?.(94, `${meta.label} sẵn sàng — đang tách nền & khử viền...`);
      }
    };

    if (meta.mode === "automodel") {
      // BiRefNet_lite-ONNX uses model_type "swin", which loads via AutoModel + AutoProcessor
      const [model, processor] = await Promise.all([
        mod.AutoModel.from_pretrained(meta.repo, {
          dtype,
          device,
          progress_callback: cb,
        }),
        mod.AutoProcessor.from_pretrained(meta.repo),
      ]);

      const runner = (async (imageInput: string): Promise<SegmentItemLike[]> => {
        const rawImage = await mod.RawImage.read(imageInput);
        const { pixel_values } = await processor(rawImage);
        const inputName = resolveMatteInputName(model.sessions?.model?.inputNames);
        const outputs = await model({ [inputName]: pixel_values });
        const outTensor = extractOutputTensorFromMatteOutputs(
          outputs,
          model.sessions?.model?.outputNames
        );
        const rawMask = matteTensorToRawAlpha(outTensor);
        return rawMask ? [{ label: undefined, score: null, mask: rawMask }] : [];
      }) as SegmenterFn;
      runner.dispose = async () => {
        await safeDisposeResource(model);
      };
      return runner;
    }

    return mod.pipeline(meta.task, meta.repo, {
      dtype,
      device,
      progress_callback: cb,
    });
  })().catch((err) => {
    cachedMattePromises.delete(cacheKey);
    lastMattePct = 0;
    throw err;
  });

  cachedMattePromises.set(cacheKey, p);
  return { seg: await p, device, cacheKey };
}

async function runBestMatteModel(
  imageDataUrl: string,
  targetWidth: number,
  targetHeight: number,
  quality: MattingQualityMode,
  onProgress?: (pct: number, statusText: string) => void,
  guideSemanticMask?: Uint8Array | null,
  guideExcludeMask?: Uint8Array | null
): Promise<{ mask: Uint8Array | null; modelUsed: MatteModelId | null }> {
  const order = resolveMatteFallbackOrder(quality);
  const caps = await detectWebGpuCapabilities();
  let bestFallback: { mask: Uint8Array; modelUsed: MatteModelId; overlapRatio: number } | null =
    null;

  for (const id of order) {
    const plan = resolveMatteDevicePlan(id, caps);
    for (const step of plan) {
      let mask: Uint8Array | null = null;
      if (step.useWorker) {
        try {
          await releaseCachedParserAndMatteSessions();
          mask = await runMatteModelInWorker(
            id,
            imageDataUrl,
            targetWidth,
            targetHeight,
            step.device,
            step.dtype,
            onProgress
          );
        } catch (workerErr: unknown) {
          console.warn(
            `[StudioPhoiMau] ${MATTE_META[id].label} Worker (${step.device}/${step.dtype}) failed, trying main-thread:`,
            workerErr
          );
          try {
            const loaded = await initSingleMatteModel(id, onProgress, step.device, step.dtype);
            onProgress?.(96, `Đang xuất alpha mượt 1024px (${MATTE_META[id].label})...`);
            const out = await loaded.seg(imageDataUrl);
            mask = extractRmbgAlpha(out, targetWidth, targetHeight);
          } catch (mainErr: unknown) {
            console.warn(
              `[StudioPhoiMau] ${MATTE_META[id].label} (${step.device}/${step.dtype}) failed:`,
              mainErr
            );
          }
        }
      } else {
        try {
          const loaded = await initSingleMatteModel(id, onProgress, step.device, step.dtype);
          onProgress?.(96, `Đang xuất alpha mượt 1024px (${MATTE_META[id].label})...`);
          const out = await loaded.seg(imageDataUrl);
          mask = extractRmbgAlpha(out, targetWidth, targetHeight);
        } catch (err: unknown) {
          console.warn(
            `[StudioPhoiMau] ${MATTE_META[id].label} (${step.device}/${step.dtype}) failed:`,
            err
          );
        }
      }

      if (!mask) continue;

      if (guideSemanticMask && guideSemanticMask.length === targetWidth * targetHeight) {
        const evalRes = evaluateMatteCandidate(
          guideSemanticMask,
          mask,
          guideExcludeMask ?? null,
          targetWidth,
          targetHeight,
          0.78
        );
        if (evalRes.reliable) {
          return { mask, modelUsed: id };
        }
        console.warn(
          `[StudioPhoiMau] ${MATTE_META[id].label} low garment overlap (${(evalRes.overlapRatio * 100).toFixed(1)}%), trying next matte engine`
        );
        if (!bestFallback || evalRes.overlapRatio > bestFallback.overlapRatio) {
          bestFallback = { mask, modelUsed: id, overlapRatio: evalRes.overlapRatio };
        }
        // Skip remaining device steps for the same model if weights produced low overlap
        break;
      }

      return { mask, modelUsed: id };
    }
  }

  return bestFallback
    ? { mask: bestFallback.mask, modelUsed: bestFallback.modelUsed }
    : { mask: null, modelUsed: null };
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

/**
 * Chạy trực tiếp RMBG-1.4 (1024px) trên ảnh áo đã crop HD để đạt viền sắc nét tối đa.
 */
export async function runRmbgMatteOnImage(
  imageDataUrl: string,
  targetWidth: number,
  targetHeight: number,
  onProgress?: (pct: number, statusText: string) => void,
  quality: MattingQualityMode = "studio"
): Promise<Uint8Array | null> {
  if (typeof window === "undefined") return null;
  const { mask } = await runBestMatteModel(imageDataUrl, targetWidth, targetHeight, quality, onProgress);
  return mask;
}

const HUMAN_PRESENCE_LABELS = new Set([
  "face",
  "hair",
  "arms",
  "hands",
  "legs",
  "feet",
  "left-arm",
  "right-arm",
  "left-leg",
  "right-leg",
  "left-shoe",
  "right-shoe",
]);

const CONDITIONAL_HUMAN_EXCLUDE_LABELS = new Set(["torso", "jewelry"]);

const HUMAN_EXCLUDE_LABELS = new Set([
  ...HUMAN_PRESENCE_LABELS,
  ...CONDITIONAL_HUMAN_EXCLUDE_LABELS,
  "bag",
]);

const UPPER_GARMENT_LABELS = new Set([
  "top",
  "upper-clothes",
  "upper-cloth",
  "outerwear",
  "coat",
  "shirt",
]);

const LOWER_GARMENT_LABELS = new Set(["pants", "trousers", "shorts"]);

/**
 * Chỉ loại trừ các vùng cơ thể người / túi xách rời — KHÔNG loại trừ scarf/sunglasses/glasses/hat/belt
 * vì mô hình phân tích người trên ảnh flatlay có thể nhận nhầm mạc cổ đen, cổ áo polo hoặc cúc áo thành các nhãn đó.
 */
export function isHumanExcludeLabel(normalizedLabel: string): boolean {
  return HUMAN_EXCLUDE_LABELS.has(normalizeLabel(normalizedLabel));
}

export function classifyGarmentSegmentLabel(rawLabel?: string): GarmentSemanticRole {
  const label = normalizeLabel(rawLabel);
  if (!label) return "ignore";
  if (UPPER_GARMENT_LABELS.has(label)) return "upper";
  if (label === "dress") return "dress";
  if (LOWER_GARMENT_LABELS.has(label)) return "lower";
  if (label === "skirt") return "skirt";
  if (CONDITIONAL_HUMAN_EXCLUDE_LABELS.has(label)) return "conditional-exclude";
  if (HUMAN_PRESENCE_LABELS.has(label) || label === "bag") return "exclude";
  return "ignore";
}

/**
 * Gộp mask ngữ nghĩa từ 18 lớp FASHN Human Parser (B4) hoặc SegFormer-B2 (cũ).
 * Chỉ trừ các nhãn dễ nhầm trên flatlay (`torso`, `jewelry`) khi ảnh thực sự có cơ thể người
 * (`face`/`hair`/`arms`/`hands`/`legs`/`feet` >= 0.5%) để không bao giờ khoét lỗ trên áo treo móc/flatlay.
 */
export function aggregateParsedGarmentMasks(
  segments: SegmentItemLike[],
  targetWidth: number,
  targetHeight: number
): {
  upperMask: Uint8Array | null;
  lowerMask: Uint8Array | null;
  excludeHumanMask: Uint8Array | null;
  detectedLabels: string[];
  hasHumanBody: boolean;
} {
  let upperMask: Uint8Array | null = null;
  let dressMask: Uint8Array | null = null;
  let pantsMask: Uint8Array | null = null;
  let skirtMask: Uint8Array | null = null;
  let excludeHumanMask: Uint8Array | null = null;
  let conditionalExcludeMask: Uint8Array | null = null;
  let humanPresenceMask: Uint8Array | null = null;
  const detectedLabels: string[] = [];

  for (const seg of segments) {
    const label = normalizeLabel(seg.label);
    if (!seg.mask || !label) continue;
    detectedLabels.push(seg.label || label);

    const role = classifyGarmentSegmentLabel(label);
    if (role === "ignore") continue;

    const resampled = resampleMaskBilinear(seg.mask, targetWidth, targetHeight);
    if (HUMAN_PRESENCE_LABELS.has(label)) {
      humanPresenceMask = unionMasks(humanPresenceMask, resampled);
    }

    if (role === "upper") {
      upperMask = unionMasks(upperMask, resampled);
    } else if (role === "dress") {
      dressMask = unionMasks(dressMask, resampled);
    } else if (role === "lower") {
      pantsMask = unionMasks(pantsMask, resampled);
    } else if (role === "skirt") {
      skirtMask = unionMasks(skirtMask, resampled);
    } else if (role === "conditional-exclude") {
      conditionalExcludeMask = unionMasks(conditionalExcludeMask, resampled);
    } else if (role === "exclude") {
      excludeHumanMask = unionMasks(excludeHumanMask, resampled);
    }
  }

  const hasHumanBody = computeMaskCoveragePct(humanPresenceMask) >= 0.5;
  if (hasHumanBody && conditionalExcludeMask) {
    excludeHumanMask = unionMasks(excludeHumanMask, conditionalExcludeMask);
  }

  if (computeMaskCoveragePct(upperMask) < 1 && dressMask && computeMaskCoveragePct(dressMask) >= 1) {
    upperMask = dressMask;
  }
  if (computeMaskCoveragePct(pantsMask) < 1 && skirtMask && computeMaskCoveragePct(skirtMask) >= 1) {
    pantsMask = skirtMask;
  }

  return {
    upperMask,
    lowerMask: pantsMask,
    excludeHumanMask,
    detectedLabels,
    hasHumanBody,
  };
}

export async function segmentGarmentWithAI(
  imageDataUrl: string,
  targetWidth: number,
  targetHeight: number,
  onProgress?: (pct: number, statusText: string) => void,
  options?: {
    useHighResMatte?: boolean;
    eagerSam?: boolean;
    skipRmbg?: boolean;
    mattingQuality?: MattingQualityMode;
  }
): Promise<GarmentAiParseResult> {
  if (typeof window === "undefined") {
    throw new Error("AI segmenter chỉ chạy trên trình duyệt.");
  }

  const { segments, parserModelUsed } = await runBestGarmentParser(imageDataUrl, onProgress);
  const { upperMask, lowerMask, excludeHumanMask, detectedLabels } = aggregateParsedGarmentMasks(
    segments,
    targetWidth,
    targetHeight
  );

  // Release FASHN B4 / SegFormer WASM session before loading heavy matting models (BiRefNet / BEN2)
  // so the browser never hits WASM32 heap OOM when two large ONNX graphs coexist.
  if (
    options?.useHighResMatte !== false &&
    !options?.skipRmbg &&
    (options?.mattingQuality === "birefnet" || options?.mattingQuality === "pro")
  ) {
    await releaseCachedParserAndMatteSessions();
  }

  let rmbgAlphaMask: Uint8Array | null = null;
  let matteModelUsed: MatteModelId | null = null;
  if (options?.useHighResMatte !== false && !options?.skipRmbg) {
    const guideSemantic =
      computeMaskCoveragePct(upperMask) >= 0.8
        ? upperMask
        : computeMaskCoveragePct(lowerMask) >= 0.8
          ? lowerMask
          : null;
    const matte = await runBestMatteModel(
      imageDataUrl,
      targetWidth,
      targetHeight,
      options?.mattingQuality ?? "studio",
      onProgress,
      guideSemantic,
      excludeHumanMask
    );
    rmbgAlphaMask = matte.mask;
    matteModelUsed = matte.modelUsed;
  }

  let samSession: SamEncodedSession | null = null;
  if (options?.eagerSam) {
    try {
      samSession = await encodeImageForSam(imageDataUrl, targetWidth, targetHeight, onProgress);
    } catch (err: unknown) {
      console.warn("[StudioPhoiMau] SlimSAM eager init skipped:", err);
    }
  }

  return {
    width: targetWidth,
    height: targetHeight,
    upperMask,
    lowerMask,
    excludeHumanMask,
    rmbgAlphaMask,
    matteModelUsed,
    parserModelUsed,
    samSession,
    detectedLabels,
  };
}

export function composeSubjectMaskFromAI(
  parsed: GarmentAiParseResult,
  mode: GarmentSubjectMode,
  sourceRgba?: Uint8ClampedArray | null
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
      usedSam: false,
      autoPoints: [],
    };
  }

  const fused = fuseSemanticAndMatteMask(
    semanticMask,
    parsed.rmbgAlphaMask,
    activeExclude,
    parsed.width,
    parsed.height,
    { sourceRgba }
  );
  const usedHighResMatte = isRmbgMatteReliable(
    semanticMask,
    parsed.rmbgAlphaMask,
    0.78
  );

  return {
    mask: fused,
    coveragePct: computeMaskCoveragePct(fused),
    activeUpper,
    activeLower,
    usedFallbackLabel,
    usedHighResMatte,
    usedSam: false,
    autoPoints: [],
  };
}

async function runSingleObjectSamRefine(
  session: SamEncodedSession,
  semanticMask: Uint8Array,
  excludeMask: Uint8Array | null,
  userPoints: SamPromptPoint[],
  width: number,
  height: number
): Promise<{ mask: Uint8Array; autoPoints: SamPromptPoint[]; ok: boolean }> {
  const autoPoints = extractSamPromptsFromSemanticMask(semanticMask, excludeMask, width, height);
  const allPoints = [...autoPoints, ...userPoints];
  if (allPoints.length === 0) {
    return { mask: new Uint8Array(semanticMask), autoPoints, ok: false };
  }

  const { candidateLogits, iouScores } = await decodeSamMaskFromPoints(session, allPoints);
  if (candidateLogits.length === 0) {
    return { mask: new Uint8Array(semanticMask), autoPoints, ok: false };
  }

  const userNeg = userPoints.filter((p) => p.label === 0);
  const hasUserPos = userPoints.some((p) => p.label === 1);
  const bestIdx = selectBestSamCandidateMask(candidateLogits, iouScores, width, height, {
    mode: "object",
    guideMask: semanticMask,
    excludeMask,
    userNegativePoints: userNeg,
    hasUserPoints: userPoints.length > 0,
  });

  const alphaMask = logitsToSoftAlphaMask(candidateLogits[bestIdx], width, height, {
    excludeMask,
    userNegativePoints: userNeg,
  });

  // Sanity guard: fall back if SAM collapsed (<2%) or drifted (<40% overlap) without user overrides
  const covPct = computeMaskCoveragePct(alphaMask);
  let semCount = 0;
  let interCount = 0;
  for (let i = 0; i < semanticMask.length; i++) {
    if (semanticMask[i] >= 128) {
      semCount++;
      if (alphaMask[i] >= 128) interCount++;
    }
  }
  const overlapRatio = semCount > 0 ? interCount / semCount : 0;
  if (covPct < 2 || (!hasUserPos && userNeg.length === 0 && overlapRatio < 0.4)) {
    return { mask: new Uint8Array(semanticMask), autoPoints, ok: false };
  }

  return { mask: alphaMask, autoPoints, ok: true };
}

export async function composeSubjectMaskWithSam(
  parsed: GarmentAiParseResult,
  mode: GarmentSubjectMode,
  userPoints?: SamPromptPoint[]
): Promise<ComposedAiSubjectMask> {
  const { width, height } = parsed;
  const len = width * height;
  const upperPct = computeMaskCoveragePct(parsed.upperMask);
  const lowerPct = computeMaskCoveragePct(parsed.lowerMask);

  const validUpper = upperPct >= 0.8 ? parsed.upperMask : null;
  const validLower = lowerPct >= 0.8 ? parsed.lowerMask : null;
  const extraPts = userPoints ?? [];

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
      usedSam: false,
      autoPoints: [],
    };
  }

  if (!parsed.samSession) {
    return {
      mask: new Uint8Array(semanticMask),
      coveragePct: computeMaskCoveragePct(semanticMask),
      activeUpper,
      activeLower,
      usedFallbackLabel,
      usedHighResMatte: false,
      usedSam: false,
      autoPoints: extractSamPromptsFromSemanticMask(semanticMask, activeExclude, width, height),
    };
  }

  try {
    // For 2-piece sets without manual override points, decode shirt & pants separately for razor-sharp edges
    if (mode === "both" && validUpper && validLower && extraPts.length === 0) {
      const upperExclude = unionMasks(parsed.excludeHumanMask, validLower);
      const lowerExclude = unionMasks(parsed.excludeHumanMask, validUpper);
      const [upperRes, lowerRes] = await Promise.all([
        runSingleObjectSamRefine(parsed.samSession, validUpper, upperExclude, [], width, height),
        runSingleObjectSamRefine(parsed.samSession, validLower, lowerExclude, [], width, height),
      ]);
      const combined = new Uint8Array(len);
      for (let i = 0; i < len; i++) {
        const u = upperRes.mask[i];
        const l = lowerRes.mask[i];
        combined[i] = u > l ? u : l;
      }
      return {
        mask: combined,
        coveragePct: computeMaskCoveragePct(combined),
        activeUpper: upperRes.ok ? upperRes.mask : validUpper,
        activeLower: lowerRes.ok ? lowerRes.mask : validLower,
        usedFallbackLabel,
        usedHighResMatte: false,
        usedSam: upperRes.ok || lowerRes.ok,
        autoPoints: [...upperRes.autoPoints, ...lowerRes.autoPoints],
      };
    }

    const res = await runSingleObjectSamRefine(
      parsed.samSession,
      semanticMask,
      activeExclude,
      extraPts,
      width,
      height
    );
    return {
      mask: res.mask,
      coveragePct: computeMaskCoveragePct(res.mask),
      activeUpper,
      activeLower,
      usedFallbackLabel,
      usedHighResMatte: false,
      usedSam: res.ok,
      autoPoints: res.autoPoints,
    };
  } catch (err: unknown) {
    console.warn("[StudioPhoiMau] SlimSAM decode failed, falling back to SegFormer:", err);
    return {
      mask: new Uint8Array(semanticMask),
      coveragePct: computeMaskCoveragePct(semanticMask),
      activeUpper,
      activeLower,
      usedFallbackLabel,
      usedHighResMatte: false,
      usedSam: false,
      autoPoints: extractSamPromptsFromSemanticMask(semanticMask, activeExclude, width, height),
    };
  }
}

/**
 * SAM 1 chạm tách đúng 1 vật thể/chi tiết tại điểm bấm (x, y).
 * Truyền fgMask = null khi dùng cho "SAM Giữ thêm (+)" để khôi phục vùng nằm ngoài mask hiện tại.
 */
export async function segmentObjectAtPointWithSam(
  session: SamEncodedSession,
  fgMask: Uint8Array | null,
  x: number,
  y: number,
  options?: { maxPartRatio?: number }
): Promise<Uint8Array | null> {
  const { width, height } = session;
  const count = width * height;
  if (fgMask && fgMask.length !== count) return null;

  try {
    const { candidateLogits, iouScores } = await decodeSamMaskFromPoints(session, [
      { x, y, label: 1, source: "user" },
    ]);
    if (candidateLogits.length === 0) return null;

    const bestIdx = selectBestSamCandidateMask(candidateLogits, iouScores, width, height, {
      mode: "part",
      fgMask: fgMask ?? undefined,
      maxPartRatio: options?.maxPartRatio ?? 0.35,
    });

    const chosen = candidateLogits[bestIdx];
    const out = new Uint8Array(count);
    let kept = 0;
    for (let i = 0; i < count; i++) {
      if (chosen[i] > 0 && (!fgMask || fgMask[i] >= 40)) {
        out[i] = 255;
        kept++;
      }
    }
    return kept > 0 ? out : null;
  } catch (err: unknown) {
    console.warn("[StudioPhoiMau] SAM object/part select failed:", err);
    return null;
  }
}

/**
 * SAM 1 chạm tách chính xác từng chi tiết trên áo (sọc vai, bo cổ, tag/logo) theo ranh giới đường may.
 */
export async function segmentPartWithSam(
  session: SamEncodedSession,
  fgMask: Uint8Array,
  x: number,
  y: number,
  options?: { maxPartRatio?: number }
): Promise<Uint8Array | null> {
  return segmentObjectAtPointWithSam(session, fgMask, x, y, options);
}

// ============================================================
// GROUNDED-SAM GARMENT PART DETECTOR (Grounding DINO ONNX + SlimSAM)
// Tự động định vị & cắt đường may cho: Bo cổ, Bo tay, Logo, Mác áo
// ============================================================

const GARMENT_PART_META: Record<
  DetectedGarmentPartRole,
  { name: string; locked: boolean; maxAreaRatio: number; maxCount: number }
> = {
  collar: { name: "Bo cổ (AI)", locked: false, maxAreaRatio: 0.25, maxCount: 2 },
  cuff: { name: "Bo tay (AI)", locked: false, maxAreaRatio: 0.14, maxCount: 2 },
  logo: { name: "Logo (AI)", locked: true, maxAreaRatio: 0.18, maxCount: 3 },
  tag: { name: "Mác áo (AI)", locked: true, maxAreaRatio: 0.045, maxCount: 2 },
};

export function classifyDetectedPartLabel(rawLabel?: string): DetectedGarmentPartRole | null {
  const clean = (rawLabel || "").trim().toLowerCase().replace(/[^a-z0-9\s-]/g, " ");
  if (!clean) return null;
  if (/\b(label|tag|neck\s*tag|woven\s*label|care\s*label)\b/.test(clean)) {
    return "tag";
  }
  if (/\b(logo|emblem|badge|patch|embroider\w*|crest|insignia|monogram)\b/.test(clean)) {
    return "logo";
  }
  if (/\b(cuff|wrist|sleeve\s*hem|sleeve\s*band)\b/.test(clean)) {
    return "cuff";
  }
  if (/\b(collar|neckline|lapel)\b/.test(clean)) {
    return "collar";
  }
  return null;
}

function computeBoxIoU(a: GarmentPartBox, b: GarmentPartBox): number {
  const ix0 = Math.max(a.xmin, b.xmin);
  const iy0 = Math.max(a.ymin, b.ymin);
  const ix1 = Math.min(a.xmax, b.xmax);
  const iy1 = Math.min(a.ymax, b.ymax);
  const iw = Math.max(0, ix1 - ix0);
  const ih = Math.max(0, iy1 - iy0);
  const inter = iw * ih;
  if (inter <= 0) return 0;
  const areaA = Math.max(1, (a.xmax - a.xmin) * (a.ymax - a.ymin));
  const areaB = Math.max(1, (b.xmax - b.xmin) * (b.ymax - b.ymin));
  return inter / (areaA + areaB - inter);
}

/**
 * Lọc hình học, giải phẫu & NMS các box trả về từ Grounding DINO:
 *  - Chặn box nằm ngoài vùng áo (`fgMask`) hoặc box khổng lồ nuốt cả thân áo.
 *  - Chặn nhầm vị trí giải phẫu (bo cổ ở phía trên giữa, bo tay không ở đúng tâm cổ).
 *  - NMS theo từng role (`IoU >= 0.45`) giữ box tự tin cao nhất.
 */
export function filterAndSanitizeGarmentPartDetections(
  rawDetections: ReadonlyArray<{
    label?: string;
    score?: number;
    box?: { xmin?: number; ymin?: number; xmax?: number; ymax?: number };
  }>,
  fgMask: Uint8Array,
  width: number,
  height: number,
  options?: { minScore?: number }
): DetectedGarmentPartDetection[] {
  const count = width * height;
  if (width <= 0 || height <= 0 || fgMask.length !== count) return [];

  let fgMinX = width;
  let fgMaxX = -1;
  let fgMinY = height;
  let fgMaxY = -1;
  let fgArea = 0;

  for (let y = 0; y < height; y++) {
    const rowOff = y * width;
    for (let x = 0; x < width; x++) {
      if (fgMask[rowOff + x] >= 40) {
        fgArea++;
        if (x < fgMinX) fgMinX = x;
        if (x > fgMaxX) fgMaxX = x;
        if (y < fgMinY) fgMinY = y;
        if (y > fgMaxY) fgMaxY = y;
      }
    }
  }

  if (fgArea < 64 || fgMaxX <= fgMinX || fgMaxY <= fgMinY) return [];

  const fgW = fgMaxX - fgMinX + 1;
  const fgH = fgMaxY - fgMinY + 1;
  const minScore = options?.minScore ?? 0.2;

  const candidates: DetectedGarmentPartDetection[] = [];

  for (const det of rawDetections) {
    const score = Number(det.score ?? 0);
    if (!Number.isFinite(score) || score < minScore) continue;

    const role = classifyDetectedPartLabel(det.label);
    if (!role) continue;

    const b = det.box;
    if (!b) continue;
    const xmin = clamp(Math.floor(Number(b.xmin ?? 0)), 0, width - 1);
    const ymin = clamp(Math.floor(Number(b.ymin ?? 0)), 0, height - 1);
    const xmax = clamp(Math.ceil(Number(b.xmax ?? 0)), xmin, width);
    const ymax = clamp(Math.ceil(Number(b.ymax ?? 0)), ymin, height);

    const bw = xmax - xmin;
    const bh = ymax - ymin;
    if (bw < 4 || bh < 4) continue;

    const boxArea = bw * bh;
    const meta = GARMENT_PART_META[role];
    if (boxArea > fgArea * meta.maxAreaRatio) continue;

    let fgInside = 0;
    for (let y = ymin; y < ymax; y++) {
      const rowOff = y * width;
      for (let x = xmin; x < xmax; x++) {
        if (fgMask[rowOff + x] >= 40) fgInside++;
      }
    }
    const insideRatio = fgInside / Math.max(1, boxArea);
    if (insideRatio < 0.25 || fgInside < 12) continue;

    const cx = (xmin + xmax) * 0.5;
    const cy = (ymin + ymax) * 0.5;
    const normX = (cx - fgMinX) / fgW;
    const normY = (cy - fgMinY) / fgH;

    // Anatomical sanity checks so parts never mislabel torso or unrelated regions
    if (role === "collar") {
      if (normY > 0.42 || normX < 0.18 || normX > 0.82) continue;
    } else if (role === "cuff") {
      // Sleeve cuffs sit on the outer left/right flanks of the garment — never on the chest pocket
      if (normY > 0.85) continue;
      if (normX > 0.26 && normX < 0.74) continue;
    } else if (role === "tag") {
      // Neck label in upper center or side/hem hangtag
      const inNeckZone = normY <= 0.42 && normX >= 0.28 && normX <= 0.72;
      const inEdgeTagZone = normX <= 0.22 || normX >= 0.78 || normY >= 0.75;
      if (!inNeckZone && !inEdgeTagZone) continue;
    }

    candidates.push({
      role,
      rawLabel: (det.label || role).trim(),
      score,
      box: { xmin, ymin, xmax, ymax },
    });
  }

  candidates.sort((a, b) => b.score - a.score);

  const keptByRole: Record<DetectedGarmentPartRole, DetectedGarmentPartDetection[]> = {
    collar: [],
    cuff: [],
    logo: [],
    tag: [],
  };

  for (const cand of candidates) {
    const bucket = keptByRole[cand.role];
    if (bucket.length >= GARMENT_PART_META[cand.role].maxCount) continue;
    const overlaps = bucket.some((prev) => computeBoxIoU(prev.box, cand.box) >= 0.45);
    if (!overlaps) {
      bucket.push(cand);
    }
  }

  return [
    ...keptByRole.collar,
    ...keptByRole.cuff,
    ...keptByRole.logo,
    ...keptByRole.tag,
  ];
}

/**
 * Sinh hệ điểm hướng dẫn (+ bên trong box trên áo, - ngay ngoài 4 cạnh box)
 * để SlimSAM cắt đúng đường may chi tiết mà không phình sang thân áo.
 */
export function buildSamPointsForPartBox(
  box: GarmentPartBox,
  fgMask: Uint8Array,
  width: number,
  height: number
): SamPromptPoint[] {
  const bw = Math.max(1, box.xmax - box.xmin);
  const bh = Math.max(1, box.ymax - box.ymin);
  const cx = clamp(Math.round((box.xmin + box.xmax) * 0.5), 0, width - 1);
  const cy = clamp(Math.round((box.ymin + box.ymax) * 0.5), 0, height - 1);

  const points: SamPromptPoint[] = [];

  // Prefer interior foreground centroid as primary positive anchor
  let sumX = 0;
  let sumY = 0;
  let fgCount = 0;
  for (let y = Math.max(0, box.ymin); y < Math.min(height, box.ymax); y++) {
    const rowOff = y * width;
    for (let x = Math.max(0, box.xmin); x < Math.min(width, box.xmax); x++) {
      if (fgMask[rowOff + x] >= 40) {
        sumX += x;
        sumY += y;
        fgCount++;
      }
    }
  }

  const primaryX = fgCount > 0 ? clamp(Math.round(sumX / fgCount), 0, width - 1) : cx;
  const primaryY = fgCount > 0 ? clamp(Math.round(sumY / fgCount), 0, height - 1) : cy;
  points.push({ x: primaryX, y: primaryY, label: 1, source: "auto" });

  // Add inner quadrant positive anchors for wider boxes (e.g. wide polo collar / horizontal stripe)
  if (bw >= 24 && bh >= 16) {
    const quadCoords: [number, number][] = [
      [Math.round(box.xmin + bw * 0.25), Math.round(box.ymin + bh * 0.5)],
      [Math.round(box.xmin + bw * 0.75), Math.round(box.ymin + bh * 0.5)],
    ];
    for (const [qx, qy] of quadCoords) {
      const px = clamp(qx, 0, width - 1);
      const py = clamp(qy, 0, height - 1);
      if (
        fgMask[py * width + px] >= 40 &&
        Math.hypot(px - primaryX, py - primaryY) >= Math.max(5, bw * 0.18)
      ) {
        points.push({ x: px, y: py, label: 1, source: "auto" });
      }
    }
  }

  // Negative anchors just outside the 4 box sides prevent SAM from bleeding into torso
  const margin = Math.max(4, Math.min(18, Math.round(Math.min(bw, bh) * 0.22)));
  const negCoords: [number, number][] = [
    [cx, box.ymin - margin],
    [cx, box.ymax + margin],
    [box.xmin - margin, cy],
    [box.xmax + margin, cy],
  ];
  for (const [nx, ny] of negCoords) {
    if (nx >= 0 && nx < width && ny >= 0 && ny < height) {
      points.push({ x: nx, y: ny, label: 0, source: "auto" });
    }
  }

  return points;
}

/**
 * Chọn candidate SAM tốt nhất khớp chặt với hộp `box` giao `fgMask`,
 * phạt mạnh các candidate phình ra ngoài hộp (tránh biến bo cổ/logo thành cả thân áo).
 */
export function selectBestSamCandidateMaskForBox(
  candidateLogits: Float32Array[],
  iouScores: ArrayLike<number>,
  box: GarmentPartBox,
  fgMask: Uint8Array,
  width: number,
  height: number
): number {
  const n = candidateLogits.length;
  if (n <= 1) return 0;

  const bw = Math.max(1, box.xmax - box.xmin);
  const bh = Math.max(1, box.ymax - box.ymin);
  const padX = Math.max(3, Math.round(bw * 0.12));
  const padY = Math.max(3, Math.round(bh * 0.12));
  const ex0 = Math.max(0, box.xmin - padX);
  const ey0 = Math.max(0, box.ymin - padY);
  const ex1 = Math.min(width, box.xmax + padX);
  const ey1 = Math.min(height, box.ymax + padY);

  let boxFgArea = 0;
  for (let y = Math.max(0, box.ymin); y < Math.min(height, box.ymax); y++) {
    const rowOff = y * width;
    for (let x = Math.max(0, box.xmin); x < Math.min(width, box.xmax); x++) {
      if (fgMask[rowOff + x] >= 40) boxFgArea++;
    }
  }
  boxFgArea = Math.max(1, boxFgArea);

  let bestIdx = 0;
  let bestScore = -Infinity;

  for (let k = 0; k < n; k++) {
    const logits = candidateLogits[k];
    let insideBoxFg = 0;
    let totalFg = 0;
    let leakedOutsideExpanded = 0;

    for (let y = 0; y < height; y++) {
      const rowOff = y * width;
      const inBoxY = y >= box.ymin && y < box.ymax;
      const inExpY = y >= ey0 && y < ey1;
      for (let x = 0; x < width; x++) {
        const idx = rowOff + x;
        if (logits[idx] <= 0 || fgMask[idx] < 40) continue;
        totalFg++;
        if (inBoxY && x >= box.xmin && x < box.xmax) {
          insideBoxFg++;
        } else if (!(inExpY && x >= ex0 && x < ex1)) {
          leakedOutsideExpanded++;
        }
      }
    }

    if (totalFg === 0) continue;
    const dice = (2 * insideBoxFg) / (totalFg + boxFgArea);
    const leakRatio = leakedOutsideExpanded / totalFg;
    const samIou = clamp(Number(iouScores[k] ?? 0), 0, 1);
    const score = dice * 0.65 + samIou * 0.25 - leakRatio * 0.85;
    if (score > bestScore) {
      bestScore = score;
      bestIdx = k;
    }
  }

  return bestIdx;
}

function clipSamLogitsToBoxMask(
  logits: Float32Array,
  box: GarmentPartBox,
  fgMask: Uint8Array,
  width: number,
  height: number
): Uint8Array {
  const count = width * height;
  const out = new Uint8Array(count);
  const bw = Math.max(1, box.xmax - box.xmin);
  const bh = Math.max(1, box.ymax - box.ymin);
  const padX = Math.max(4, Math.round(bw * 0.1));
  const padY = Math.max(4, Math.round(bh * 0.1));
  const x0 = Math.max(0, box.xmin - padX);
  const y0 = Math.max(0, box.ymin - padY);
  const x1 = Math.min(width, box.xmax + padX);
  const y1 = Math.min(height, box.ymax + padY);

  let kept = 0;
  for (let y = y0; y < y1; y++) {
    const rowOff = y * width;
    for (let x = x0; x < x1; x++) {
      const idx = rowOff + x;
      if (logits[idx] > 0 && fgMask[idx] >= 40) {
        out[idx] = 255;
        kept++;
      }
    }
  }

  // Fallback to crisp box-intersected foreground if SAM returned empty mask for tiny logo/tag
  if (kept < 12) {
    for (let y = Math.max(0, box.ymin); y < Math.min(height, box.ymax); y++) {
      const rowOff = y * width;
      for (let x = Math.max(0, box.xmin); x < Math.min(width, box.xmax); x++) {
        const idx = rowOff + x;
        if (fgMask[idx] >= 40) out[idx] = 255;
      }
    }
  }

  return out;
}

async function decodeSamMaskFromBox(
  session: SamEncodedSession,
  box: GarmentPartBox,
  fgMask: Uint8Array
): Promise<Uint8Array> {
  const { width, height } = session;
  const { model, processor } = await getOrInitSamBundle();
  const points = buildSamPointsForPartBox(box, fgMask, width, height);

  let candidateLogits: Float32Array[] = [];
  let iouScores: number[] = [];

  const decoderInputs = model.sessions?.prompt_encoder_mask_decoder?.inputNames ?? [];
  const supportsNativeBoxes = decoderInputs.includes("input_boxes");

  if (supportsNativeBoxes) {
    try {
      const boxes3d: number[][][] = [[[box.xmin, box.ymin, box.xmax, box.ymax]]];
      const input_boxes = processor.image_processor.reshape_input_points(
        boxes3d,
        session.originalSizes,
        session.reshapedInputSizes,
        true
      );
      const outputs = await model({
        ...session.embeddings,
        input_boxes,
      });
      const postMasks = await processor.post_process_masks(
        outputs.pred_masks,
        session.originalSizes,
        session.reshapedInputSizes,
        { binarize: false }
      );
      const maskTensor = postMasks[0];
      if (maskTensor && maskTensor.data && maskTensor.dims && maskTensor.dims.length >= 2) {
        const maskH = maskTensor.dims[maskTensor.dims.length - 2];
        const maskW = maskTensor.dims[maskTensor.dims.length - 1];
        const planeLen = maskH * maskW;
        const rawLogits =
          maskTensor.data instanceof Float32Array
            ? maskTensor.data
            : Float32Array.from(maskTensor.data);
        const numMasks = Math.min(3, Math.floor(rawLogits.length / Math.max(1, planeLen)));
        for (let k = 0; k < numMasks; k++) {
          const slice = rawLogits.subarray(k * planeLen, (k + 1) * planeLen);
          candidateLogits.push(
            maskW === width && maskH === height
              ? new Float32Array(slice)
              : resampleFloatBilinear(slice, maskW, maskH, width, height)
          );
        }
        const rawIou = outputs.iou_scores?.data ?? [];
        for (let k = 0; k < numMasks; k++) {
          iouScores.push(Number(rawIou[k] ?? 0));
        }
      }
    } catch (err: unknown) {
      console.warn("[StudioPhoiMau] SlimSAM native input_boxes fallback to box-guided points:", err);
      candidateLogits = [];
      iouScores = [];
    }
  }

  if (candidateLogits.length === 0) {
    const decoded = await decodeSamMaskFromPoints(session, points);
    candidateLogits = decoded.candidateLogits;
    iouScores = decoded.iouScores;
  }

  if (candidateLogits.length === 0) {
    return clipSamLogitsToBoxMask(new Float32Array(width * height), box, fgMask, width, height);
  }

  const bestIdx = selectBestSamCandidateMaskForBox(
    candidateLogits,
    iouScores,
    box,
    fgMask,
    width,
    height
  );
  return clipSamLogitsToBoxMask(candidateLogits[bestIdx], box, fgMask, width, height);
}

/**
 * Quy đổi tọa độ box từ ảnh đã thu gọn cho Grounding DINO (`inputWidth × inputHeight`)
 * về lại đúng hệ tọa độ của ảnh áo HD (`targetWidth × targetHeight`).
 */
export function scalePartDetectionBoxes(
  detections: ReadonlyArray<ZeroShotDetectionItemLike>,
  inputWidth: number,
  inputHeight: number,
  targetWidth: number,
  targetHeight: number,
  overrideLabel?: string
): Array<{
  label?: string;
  score?: number;
  box?: { xmin?: number; ymin?: number; xmax?: number; ymax?: number };
}> {
  if (inputWidth <= 0 || inputHeight <= 0 || targetWidth <= 0 || targetHeight <= 0) {
    return [];
  }
  const sx = targetWidth / inputWidth;
  const sy = targetHeight / inputHeight;
  return detections.map((det) => ({
    label: overrideLabel ?? det.label,
    score: det.score,
    box: det.box
      ? {
          xmin: Number(det.box.xmin ?? 0) * sx,
          ymin: Number(det.box.ymin ?? 0) * sy,
          xmax: Number(det.box.xmax ?? 0) * sx,
          ymax: Number(det.box.ymax ?? 0) * sy,
        }
      : undefined,
  }));
}

async function runZeroShotDetectorInWorker(
  repo: string,
  engine: "grounding-dino" | "owlv2",
  dtype: string,
  device: "webgpu" | "wasm",
  label: string,
  imageDataUrl: string,
  queries: ReadonlyArray<{ role: DetectedGarmentPartRole; prompt: string; label: string; minScore: number }>,
  minScoreOverride?: number,
  onProgress?: (pct: number, statusText: string) => void
): Promise<Array<{ label?: string; score?: number; box?: { xmin?: number; ymin?: number; xmax?: number; ymax?: number } }>> {
  const workerSource = `
    import * as TF from "${TRANSFORMERS_CDN_URL}";
    TF.env.allowLocalModels = false;
    TF.env.useBrowserCache = true;
    if (TF.env.backends && TF.env.backends.onnx && TF.env.backends.onnx.wasm) {
      TF.env.backends.onnx.wasm.numThreads = 1;
      TF.env.backends.onnx.wasm.proxy = false;
    }
    self.onmessage = async (ev) => {
      const { repo, engine, dtype, device, label, imageDataUrl, queries, minScoreOverride } = ev.data;
      let detector = null;
      try {
        let lastPct = 0;
        const progressMap = new Map();
        const cb = (p) => {
          if (p && p.status === "progress" && p.file && typeof p.progress === "number") {
            progressMap.set(p.file, Math.max(0, Math.min(100, p.progress)));
            let sum = 0;
            progressMap.forEach((v) => { sum += v; });
            const avg = Math.round(sum / Math.max(1, progressMap.size));
            if (avg >= lastPct || avg === 100) lastPct = avg;
            self.postMessage({
              type: "progress",
              pct: 8 + Math.round(lastPct * 0.42),
              text: "Đang tải " + label + " (Worker sạch RAM): " + lastPct + "%",
            });
          } else if (p && p.status === "ready") {
            self.postMessage({
              type: "progress",
              pct: 52,
              text: label + " sẵn sàng — đang định vị Bo cổ, Bo tay, Logo, Mác áo...",
            });
          }
        };

        self.postMessage({ type: "progress", pct: 6, text: "Đang khởi tạo " + label + " trong Worker cô lập..." });
        detector = await TF.pipeline("zero-shot-object-detection", repo, {
          dtype,
          device,
          progress_callback: cb,
        });

        const results = [];
        if (engine === "grounding-dino") {
          for (let i = 0; i < queries.length; i++) {
            const q = queries[i];
            self.postMessage({
              type: "progress",
              pct: 52 + Math.round(((i + 1) / queries.length) * 14),
              text: "Grounding DINO đang tìm " + q.label + " (" + (i + 1) + "/" + queries.length + ")...",
            });
            const rawOut = await detector(imageDataUrl, [q.prompt], {
              threshold: typeof minScoreOverride === "number" ? minScoreOverride : q.minScore,
            });
            const list = Array.isArray(rawOut) ? rawOut : [];
            for (const item of list) {
              results.push({ label: q.label, score: item.score, box: item.box });
            }
          }
        } else {
          self.postMessage({ type: "progress", pct: 58, text: "OWLv2 đang định vị Bo cổ, Bo tay, Logo, Mác áo..." });
          const rawOut = await detector(
            imageDataUrl,
            ["polo collar", "sleeve cuff", "chest logo", "neck label"],
            { threshold: typeof minScoreOverride === "number" ? minScoreOverride : 0.14 }
          );
          const list = Array.isArray(rawOut) ? rawOut : [];
          for (const item of list) {
            results.push({ label: item.label, score: item.score, box: item.box });
          }
        }
        self.postMessage({ type: "result", data: results });
      } catch (err) {
        self.postMessage({ type: "error", message: (err && err.message) ? err.message : String(err) });
      } finally {
        try { if (detector && typeof detector.dispose === "function") await detector.dispose(); } catch {}
      }
    };
  `;

  return runIsolatedOnnxWorker(
    workerSource,
    {
      repo,
      engine,
      dtype,
      device,
      label,
      imageDataUrl,
      queries,
      minScoreOverride,
    },
    [],
    onProgress,
    180000
  );
}

/**
 * Tier-3 Zero-OOM Deterministic Garment Part Detector (0MB WASM):
 * Tự động phát hiện Bo cổ, Bo tay, Logo và Mác áo bằng giải phẫu + tương phản màu CIE L*a*b* + biên Sobel
 * khi cả Grounding DINO lẫn OWLv2 đều không chạy được trên thiết bị ít RAM hoặc offline.
 */
export function detectGarmentPartsDeterministic(
  rgba: Uint8ClampedArray,
  fgMask: Uint8Array,
  width: number,
  height: number
): DetectedGarmentPartDetection[] {
  const count = width * height;
  if (width <= 0 || height <= 0 || rgba.length !== count * 4 || fgMask.length !== count) {
    return [];
  }

  let fgMinX = width;
  let fgMaxX = -1;
  let fgMinY = height;
  let fgMaxY = -1;
  let fgArea = 0;

  for (let y = 0; y < height; y++) {
    const rowOff = y * width;
    for (let x = 0; x < width; x++) {
      if (fgMask[rowOff + x] >= 40) {
        fgArea++;
        if (x < fgMinX) fgMinX = x;
        if (x > fgMaxX) fgMaxX = x;
        if (y < fgMinY) fgMinY = y;
        if (y > fgMaxY) fgMaxY = y;
      }
    }
  }
  if (fgArea < 120 || fgMaxX <= fgMinX || fgMaxY <= fgMinY) return [];

  const fgW = fgMaxX - fgMinX + 1;
  const fgH = fgMaxY - fgMinY + 1;

  // Build Lab buffer
  const labBuf = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const o = i * 4;
    const [L, a, b] = rgbToLabFast(rgba[o], rgba[o + 1], rgba[o + 2]);
    const lo = i * 3;
    labBuf[lo] = L;
    labBuf[lo + 1] = a;
    labBuf[lo + 2] = b;
  }

  // Median base fabric color from torso core
  const Ls: number[] = [];
  const As: number[] = [];
  const Bs: number[] = [];
  const tx0 = Math.floor(fgMinX + fgW * 0.3);
  const tx1 = Math.ceil(fgMinX + fgW * 0.7);
  const ty0 = Math.floor(fgMinY + fgH * 0.42);
  const ty1 = Math.ceil(fgMinY + fgH * 0.72);
  const step = Math.max(1, Math.floor((fgW + fgH) / 140));
  for (let y = ty0; y <= ty1; y += step) {
    const rowOff = y * width;
    for (let x = tx0; x <= tx1; x += step) {
      const idx = rowOff + x;
      if (fgMask[idx] >= 128) {
        const lo = idx * 3;
        Ls.push(labBuf[lo]);
        As.push(labBuf[lo + 1]);
        Bs.push(labBuf[lo + 2]);
      }
    }
  }
  if (Ls.length === 0) return [];
  Ls.sort((a, b) => a - b);
  As.sort((a, b) => a - b);
  Bs.sort((a, b) => a - b);
  const mid = Math.floor(Ls.length / 2);
  const baseL = Ls[mid];
  const baseA = As[mid];
  const baseB = Bs[mid];

  // Binary high-contrast map strictly inside solid foreground (no Sobel bloat so neck tag stays separate from collar)
  const contrast = new Uint8Array(count);
  let contrastCount = 0;
  for (let y = 1; y < height - 1; y++) {
    const rowOff = y * width;
    for (let x = 1; x < width - 1; x++) {
      const idx = rowOff + x;
      if (fgMask[idx] < 128) continue;
      const lo = idx * 3;
      const distBase = deltaE76Fast(labBuf[lo], labBuf[lo + 1], labBuf[lo + 2], baseL, baseA, baseB);
      if (distBase >= 20) {
        contrast[idx] = 255;
        contrastCount++;
      }
    }
  }
  // If garment is near-monochrome (few color-contrast pixels), fall back to Sobel edges for same-color prints/embroidery
  if (contrastCount < fgArea * 0.004) {
    for (let y = 1; y < height - 1; y++) {
      const rowOff = y * width;
      for (let x = 1; x < width - 1; x++) {
        const idx = rowOff + x;
        if (fgMask[idx] < 128 || contrast[idx] >= 128) continue;
        const tl = labBuf[((y - 1) * width + (x - 1)) * 3];
        const tc = labBuf[((y - 1) * width + x) * 3];
        const tr = labBuf[((y - 1) * width + (x + 1)) * 3];
        const ml = labBuf[(y * width + (x - 1)) * 3];
        const mr = labBuf[(y * width + (x + 1)) * 3];
        const bl = labBuf[((y + 1) * width + (x - 1)) * 3];
        const bc = labBuf[((y + 1) * width + x) * 3];
        const br = labBuf[((y + 1) * width + (x + 1)) * 3];
        const gx = -tl + tr - 2 * ml + 2 * mr - bl + br;
        const gy = -tl - 2 * tc - tr + bl + 2 * bc + br;
        if (Math.sqrt(gx * gx + gy * gy) * 0.25 >= 16) contrast[idx] = 255;
      }
    }
  }

  // Keep solid color-contrast regions undilated so collar & inner neck tag stay cleanly separated
  const grouped = contrast;
  const visited = new Uint8Array(count);
  const queue = new Int32Array(count);
  const dx = [1, -1, 0, 0];
  const dy = [0, 0, 1, -1];
  const rawCands: Array<{
    label: string;
    score: number;
    box: { xmin: number; ymin: number; xmax: number; ymax: number };
  }> = [];

  for (let i = 0; i < count; i++) {
    if (grouped[i] < 128 || fgMask[i] < 128 || visited[i] !== 0) continue;
    let qH = 0;
    let qT = 0;
    visited[i] = 1;
    queue[qT++] = i;
    let minX = width;
    let maxX = -1;
    let minY = height;
    let maxY = -1;
    let cArea = 0;
    let sumDist = 0;

    while (qH < qT) {
      const curr = queue[qH++];
      const cx = curr % width;
      const cy = (curr - cx) / width;
      if (cx < minX) minX = cx;
      if (cx > maxX) maxX = cx;
      if (cy < minY) minY = cy;
      if (cy > maxY) maxY = cy;
      cArea++;
      const lo = curr * 3;
      sumDist += deltaE76Fast(labBuf[lo], labBuf[lo + 1], labBuf[lo + 2], baseL, baseA, baseB);
      for (let d = 0; d < 4; d++) {
        const nx = cx + dx[d];
        const ny = cy + dy[d];
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
        const nIdx = ny * width + nx;
        if (grouped[nIdx] >= 128 && fgMask[nIdx] >= 128 && visited[nIdx] === 0) {
          visited[nIdx] = 1;
          queue[qT++] = nIdx;
        }
      }
    }

    const bw = maxX - minX + 1;
    const bh = maxY - minY + 1;
    const boxArea = bw * bh;
    const ratio = cArea / fgArea;
    const boxRatio = boxArea / fgArea;
    if (bw < 5 || bh < 5 || ratio < 0.0012 || boxRatio > 0.24) continue;

    const normX = ((minX + maxX) * 0.5 - fgMinX) / fgW;
    const normY = ((minY + maxY) * 0.5 - fgMinY) / fgH;
    const meanDist = sumDist / Math.max(1, cArea);
    const conf = clamp(0.42 + meanDist / 120, 0.42, 0.88);
    const box = { xmin: minX, ymin: minY, xmax: maxX + 1, ymax: maxY + 1 };

    // Neck label / hanging tag (upper center compact dark/contrasting block)
    if (
      normY >= 0.02 &&
      normY <= 0.36 &&
      normX >= 0.38 &&
      normX <= 0.62 &&
      ratio >= 0.0015 &&
      boxRatio <= 0.042
    ) {
      rawCands.push({ label: "neck label", score: conf + 0.06, box });
      continue;
    }

    // Left / right sleeve cuffs on outer flanks
    if (
      (normX <= 0.26 || normX >= 0.74) &&
      normY >= 0.16 &&
      normY <= 0.78 &&
      ratio >= 0.002 &&
      boxRatio <= 0.13
    ) {
      rawCands.push({ label: "sleeve cuff", score: conf, box });
      continue;
    }

    // Collar band at upper center
    if (
      normY <= 0.26 &&
      normX >= 0.24 &&
      normX <= 0.76 &&
      bw >= fgW * 0.14 &&
      boxRatio <= 0.22
    ) {
      rawCands.push({ label: "polo collar", score: conf + 0.03, box });
      continue;
    }

    // Chest logo / emblem / print
    if (
      normY >= 0.18 &&
      normY <= 0.68 &&
      normX >= 0.22 &&
      normX <= 0.78 &&
      ratio >= 0.0015 &&
      boxRatio <= 0.17
    ) {
      rawCands.push({ label: "chest logo", score: conf, box });
    }
  }

  return filterAndSanitizeGarmentPartDetections(rawCands, fgMask, width, height, {
    minScore: 0.35,
  });
}

async function getOrInitGroundingDinoDetector(
  onProgress?: (pct: number, statusText: string) => void
): Promise<{ detector: ZeroShotDetectorFn; engine: "grounding-dino" | "owlv2" }> {
  if (cachedGroundingDinoPromise) {
    onProgress?.(45, "Đang quét Bo cổ, Bo tay, Logo, Mác áo (Grounding DINO)...");
    return cachedGroundingDinoPromise;
  }

  // Free FASHN B4 + BiRefNet/ORMBG/BEN2 WASM memory BEFORE allocating Grounding DINO (~194MB)
  onProgress?.(4, "Đang giải phóng bộ nhớ tạm để chạy Grounding DINO mượt...");
  await releaseAllOnnxSessions();

  onProgress?.(6, "Đang khởi tạo AI Grounding DINO ONNX (~194MB, cache trình duyệt)...");
  lastDinoPct = 0;

  cachedGroundingDinoPromise = (async () => {
    const mod = await loadRemoteModule(TRANSFORMERS_CDN_URL);
    configureTransformersEnv(mod);

    const makeProgressCb = (name: string) => {
      const progressMap = new Map<string, number>();
      return (ev: TransformersProgressEvent) => {
        if (ev.status === "progress" && ev.file && typeof ev.progress === "number") {
          progressMap.set(ev.file, Math.max(0, Math.min(100, ev.progress)));
          let sum = 0;
          progressMap.forEach((v) => {
            sum += v;
          });
          const avg = Math.round(sum / Math.max(1, progressMap.size));
          if (avg >= lastDinoPct || avg === 100) lastDinoPct = avg;
          const pct = 8 + Math.round(lastDinoPct * 0.42);
          onProgress?.(pct, `Đang tải ${name} (lần đầu): ${lastDinoPct}%`);
        } else if (ev.status === "ready") {
          onProgress?.(52, `${name} sẵn sàng — đang định vị Bo cổ, Bo tay, Logo, Mác áo...`);
        }
      };
    };

    // Try Grounding DINO q8 on WASM first; if WASM memory/op fails, try lighter q4 or OWLv2
    const attempts: Array<{
      repo: string;
      dtype: string;
      device: "wasm" | "webgpu";
      engine: "grounding-dino" | "owlv2";
      label: string;
    }> = [
      {
        repo: GROUNDING_DINO_MODEL_ID,
        dtype: "q8",
        device: "wasm",
        engine: "grounding-dino",
        label: "Grounding DINO ONNX",
      },
      {
        repo: OWLV2_FALLBACK_MODEL_ID,
        dtype: "q8",
        device: "wasm",
        engine: "owlv2",
        label: "OWLv2 ONNX (dự phòng nhẹ)",
      },
    ];

    let lastErr: unknown = null;
    for (const attempt of attempts) {
      try {
        lastDinoPct = 0;
        const pipe = await mod.pipeline("zero-shot-object-detection", attempt.repo, {
          dtype: attempt.dtype,
          device: attempt.device,
          progress_callback: makeProgressCb(attempt.label),
        });
        return {
          detector: pipe as unknown as ZeroShotDetectorFn,
          engine: attempt.engine,
        };
      } catch (err: unknown) {
        lastErr = err;
        console.warn(`[StudioPhoiMau] ${attempt.label} (${attempt.dtype}) failed, trying fallback:`, err);
      }
    }

    throw lastErr instanceof Error
      ? lastErr
      : new Error(`Lỗi khởi tạo ONNX Runtime (${String(lastErr)})`);
  })().catch((err) => {
    cachedGroundingDinoPromise = null;
    lastDinoPct = 0;
    throw err;
  });

  return cachedGroundingDinoPromise;
}

/**
 * Chạy combo Grounding DINO ONNX + Meta SlimSAM hoàn toàn trên trình duyệt:
 *  1. Giải phóng session FASHN/BiRefNet khỏi WASM RAM để tránh tràn bộ nhớ WASM32.
 *  2. Grounding DINO quét 4 truy vấn đơn cụm (`polo collar.`, `sleeve cuff.`, `logo.`, `neck label.`)
 *     để tránh lỗi attention-mask đa cụm của bản ONNX và gán đúng nhãn 100%.
 *  3. Lọc hình học/giải phẫu + NMS loại nhiễu, giải phóng Grounding DINO trước khi chạy SlimSAM.
 *  4. SlimSAM cắt viền từng chi tiết theo đúng đường may.
 */
export async function detectAndSegmentGarmentPartsWithAI(
  garmentWhiteBgDataUrl: string,
  fgMask: Uint8Array,
  width: number,
  height: number,
  options?: {
    existingSamSession?: SamEncodedSession | null;
    samSourceDataUrl?: string;
    detectorInputWidth?: number;
    detectorInputHeight?: number;
    minScore?: number;
    rgba?: Uint8ClampedArray | null;
    onProgress?: (pct: number, statusText: string) => void;
  }
): Promise<GroundedSamPartsOutput> {
  if (typeof window === "undefined") {
    throw new Error("Grounded-SAM chỉ chạy trên trình duyệt.");
  }

  const onProgress = options?.onProgress;
  const detW = options?.detectorInputWidth ?? width;
  const detH = options?.detectorInputHeight ?? height;
  const caps = await detectWebGpuCapabilities();

  // Release ALL resident WASM sessions (parser, matte, SAM) before running heavy detector in isolated worker
  onProgress?.(4, "Đang giải phóng RAM tạm để chạy AI Nhận Bo/Logo/Mác mượt...");
  await releaseAllOnnxSessions();

  const collectedRaw: Array<{
    label?: string;
    score?: number;
    box?: { xmin?: number; ymin?: number; xmax?: number; ymax?: number };
  }> = [];
  let engineUsed: "grounding-dino" | "owlv2" | "deterministic-fallback" = "grounding-dino";

  const attempts: Array<{
    repo: string;
    engine: "grounding-dino" | "owlv2";
    device: "webgpu" | "wasm";
    dtype: string;
    label: string;
  }> = caps.hasWebGpu
    ? [
        {
          repo: GROUNDING_DINO_MODEL_ID,
          engine: "grounding-dino",
          device: "webgpu",
          dtype: caps.hasFp16 ? "fp16" : "fp32",
          label: "Grounding DINO ONNX (WebGPU)",
        },
        {
          repo: GROUNDING_DINO_MODEL_ID,
          engine: "grounding-dino",
          device: "wasm",
          dtype: "q8",
          label: "Grounding DINO ONNX (WASM cô lập)",
        },
      ]
    : [
        {
          repo: GROUNDING_DINO_MODEL_ID,
          engine: "grounding-dino",
          device: "wasm",
          dtype: "q8",
          label: "Grounding DINO ONNX (WASM cô lập)",
        },
        {
          repo: OWLV2_FALLBACK_MODEL_ID,
          engine: "owlv2",
          device: "wasm",
          dtype: "q8",
          label: "OWLv2 ONNX (WASM cô lập)",
        },
      ];

  let detectorSucceeded = false;
  for (const attempt of attempts) {
    try {
      const list = await runZeroShotDetectorInWorker(
        attempt.repo,
        attempt.engine,
        attempt.dtype,
        attempt.device,
        attempt.label,
        garmentWhiteBgDataUrl,
        GARMENT_PART_DINO_QUERIES,
        options?.minScore,
        onProgress
      );
      collectedRaw.push(...scalePartDetectionBoxes(list, detW, detH, width, height));
      engineUsed = attempt.engine;
      detectorSucceeded = true;
      break;
    } catch (workerErr: unknown) {
      console.warn(
        `[StudioPhoiMau] ${attempt.label} failed in isolated worker, trying next tier:`,
        workerErr
      );
    }
  }

  // Fallback to legacy main-thread detector only if Workers are completely blocked (no-Worker env)
  if (!detectorSucceeded && typeof Worker === "undefined") {
    try {
      const { detector, engine } = await getOrInitGroundingDinoDetector(onProgress);
      try {
        if (engine === "grounding-dino") {
          for (let qIdx = 0; qIdx < GARMENT_PART_DINO_QUERIES.length; qIdx++) {
            const q = GARMENT_PART_DINO_QUERIES[qIdx];
            const rawOut = await detector(garmentWhiteBgDataUrl, [q.prompt], {
              threshold: options?.minScore ?? q.minScore,
            });
            const list = Array.isArray(rawOut) ? rawOut : [];
            collectedRaw.push(...scalePartDetectionBoxes(list, detW, detH, width, height, q.label));
          }
        } else {
          const rawOut = await detector(
            garmentWhiteBgDataUrl,
            ["polo collar", "sleeve cuff", "chest logo", "neck label"],
            { threshold: options?.minScore ?? 0.14 }
          );
          const list = Array.isArray(rawOut) ? rawOut : [];
          collectedRaw.push(...scalePartDetectionBoxes(list, detW, detH, width, height));
        }
        engineUsed = engine;
        detectorSucceeded = true;
      } finally {
        await releaseGroundingDinoSession();
      }
    } catch (legacyErr: unknown) {
      console.warn("[StudioPhoiMau] Main-thread detector fallback failed:", legacyErr);
    }
  }

  let detections = detectorSucceeded
    ? filterAndSanitizeGarmentPartDetections(collectedRaw, fgMask, width, height, {
        minScore: options?.minScore ?? 0.18,
      })
    : [];

  // Tier-3 Zero-OOM Deterministic Fallback (0MB WASM) — never dead-end with code 148063144
  if (!detectorSucceeded && options?.rgba && options.rgba.length === width * height * 4) {
    onProgress?.(66, "Chuyển sang chế độ tiết kiệm RAM (0MB WASM) nhận diện Bo/Logo/Mác...");
    detections = detectGarmentPartsDeterministic(options.rgba, fgMask, width, height);
    engineUsed = "deterministic-fallback";
  }

  if (detections.length === 0) {
    onProgress?.(100, "AI không phát hiện thêm chi tiết Bo/Logo/Mác rõ ràng.");
    return {
      parts: [],
      detections: [],
      samSession: options?.existingSamSession ?? null,
      engineUsed,
    };
  }

  // Try SlimSAM refinement (~13.7MB); if RAM/WASM fails, fall back cleanly to clipped box masks
  let samSession: SamEncodedSession | null = null;
  if (engineUsed !== "deterministic-fallback") {
    try {
      samSession = options?.existingSamSession ?? null;
      if (!samSession || samSession.width !== width || samSession.height !== height) {
        samSession = await encodeImageForSam(
          options?.samSourceDataUrl ?? garmentWhiteBgDataUrl,
          width,
          height,
          (pct, text) => {
            const mapped = 68 + Math.round((pct / 100) * 16);
            onProgress?.(mapped, text);
          }
        );
      }
    } catch (samErr: unknown) {
      console.warn("[StudioPhoiMau] SlimSAM unavailable, using crisp box-guided masks:", samErr);
      samSession = null;
    }
  }

  const count = width * height;
  const grouped = new Map<
    DetectedGarmentPartRole,
    { mask: Uint8Array; boxes: GarmentPartBox[]; maxScore: number }
  >();

  for (let i = 0; i < detections.length; i++) {
    const det = detections[i];
    const stepPct = 84 + Math.round(((i + 1) / detections.length) * 14);
    onProgress?.(
      stepPct,
      `Đang cắt đường may ${GARMENT_PART_META[det.role].name} (${i + 1}/${detections.length})...`
    );

    let partMask: Uint8Array;
    if (samSession) {
      try {
        partMask = await decodeSamMaskFromBox(samSession, det.box, fgMask);
      } catch {
        partMask = clipSamLogitsToBoxMask(new Float32Array(count).fill(1), det.box, fgMask, width, height);
      }
    } else {
      // Zero-OOM crisp color/edge pixel mask strictly inside detected box intersected with fgMask
      partMask = clipSamLogitsToBoxMask(new Float32Array(count).fill(1), det.box, fgMask, width, height);
    }

    const existing = grouped.get(det.role);
    if (!existing) {
      grouped.set(det.role, {
        mask: partMask,
        boxes: [det.box],
        maxScore: det.score,
      });
    } else {
      for (let p = 0; p < count; p++) {
        if (partMask[p] > existing.mask[p]) existing.mask[p] = partMask[p];
      }
      existing.boxes.push(det.box);
      if (det.score > existing.maxScore) existing.maxScore = det.score;
    }
  }

  const orderedRoles: DetectedGarmentPartRole[] = ["collar", "cuff", "logo", "tag"];
  const parts: SegmentedGarmentPartResult[] = [];
  for (const role of orderedRoles) {
    const entry = grouped.get(role);
    if (!entry) continue;
    let pixelCount = 0;
    for (let p = 0; p < count; p++) {
      if (entry.mask[p] >= 128) pixelCount++;
    }
    if (pixelCount < 12) continue;
    const meta = GARMENT_PART_META[role];
    parts.push({
      role,
      name: meta.name,
      locked: meta.locked,
      mask: entry.mask,
      boxes: entry.boxes,
      maxScore: entry.maxScore,
      pixelCount,
    });
  }

  const doneMsg =
    engineUsed === "deterministic-fallback"
      ? `Đã tách ${parts.length} nhóm chi tiết bằng chế độ tiết kiệm RAM (0MB WASM).`
      : `Đã cắt sắc nét ${parts.length} nhóm chi tiết bằng ${engineUsed === "owlv2" ? "OWLv2" : "Grounding DINO"}${samSession ? " + SlimSAM" : ""}.`;
  onProgress?.(100, doneMsg);
  return { parts, detections, samSession, engineUsed };
}
