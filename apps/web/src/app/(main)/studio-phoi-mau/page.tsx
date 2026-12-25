"use client";

// ============ STUDIO PHỐI MÀU KHO VẢI (TÁCH LỚP 2.5D & SVG CORELDRAW) ============
// 100% client-side (Static Export compatible):
// - Tự động tách nền (Border-seeded CIELAB + Sobel Edge Barrier)
// - Tự động tách Layer chi tiết (K-Means++ CIELAB) + Chọn 1 chạm + Cọ tinh chỉnh
// - Đổi màu 2.5D giữ nguyên nếp vải, ánh sáng, gân bo từ bảng màu Kho Vải MIMIN ERP
// - Xuất ảnh Studio ghép 4 màu (2000×2000 PNG) + Bảng kê kho vải + File SVG CorelDRAW

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
} from "react";
import {
  Upload,
  Paintbrush,
  Layers,
  Lock,
  Unlock,
  Eye,
  EyeOff,
  Plus,
  Trash2,
  Search,
  X,
  RefreshCw,
  Save,
  FolderOpen,
  Download,
  SlidersHorizontal,
  Sparkles,
  ScanSearch,
  Scissors,
  Check,
  RotateCcw,
} from "lucide-react";
import { toast } from "sonner";
import type { KhoVai } from "@/lib/data/real-data";
import {
  getAllInventory,
  subscribeInventoryChanges,
  syncInventoryWithSupabase,
} from "@/lib/inventory-engine";
import {
  buildStudioFabricCatalog,
  readCustomFabricHexOverrides,
  saveCustomFabricHexOverride,
  type StudioFabricSwatch,
} from "@/lib/fabric-color-palette";
import {
  applyBackgroundBrush,
  applyBrushToLayerMap,
  applyMaskToLayerMap,
  applyPartCutToFgMask,
  autoDetectGarmentLayers,
  compositeRecoloredGarmentOnOriginal,
  computeGarmentCropBox,
  cropAndResampleMask,
  decontaminateGarmentEdges,
  enhanceGarmentSharpness,
  extractStraightenedStudioMask,
  guidedFilterAlpha,
  labToRgb,
  magicSelectRegion,
  mergeDetectedPartsIntoLayers,
  purifyGarmentSilhouette,
  recolorGarment25D,
  recountLayerPixels,
  refineBackgroundFlood,
  refineGarmentSubjectMask,
  removeBackgroundSmart,
  removeTrappedCollarBgPockets,
  rgbToHex,
  rgbToLab,
  shouldBlockAccidentalBodyOverwrite,
  smoothOuterMaskAntiAlias,
  snapMaskToImageEdges,
  type ColorwaySlot,
  type FabricWeaveType,
  type GarmentLayer,
  type NormalizedCropRect,
} from "@/lib/studio-phoi-mau-engine";
import {
  composeSubjectMaskFromAI,
  detectAndSegmentGarmentPartsWithAI,
  encodeImageForSam,
  segmentGarmentWithAI,
  segmentObjectAtPointWithSam,
  segmentPartWithSam,
  type GarmentAiParseResult,
  type GarmentSubjectMode,
  type MatteModelId,
  type MattingQualityMode,
  type SamEncodedSession,
  type SamPromptPoint,
} from "@/lib/garment-ai-segmenter";
import {
  StudioCanvasEditor,
  type StudioToolMode,
} from "./components/StudioCanvasEditor";
import { FourColorwayStudioPanel } from "./components/FourColorwayStudioPanel";
import {
  GarmentStraightenModal,
  type GarmentStraightenApplyMeta,
} from "./components/GarmentStraightenModal";
import type { GarmentStraightenStyle } from "@/lib/garment-straighten";
import {
  GARMENT_PATTERN_STYLE_OPTIONS,
  decodeAndAlignSemanticPartMap,
  normalizePatternStyle,
  type DecodedSemanticPartMeta,
  type GarmentPatternStyle,
  type SegmentGarmentPartsResponse,
} from "@/lib/garment-semantic-parts";
import {
  STUDIO_TO_PLT_HANDOFF_KEY,
  buildStudioToPltHandoff,
} from "@/lib/studio-to-plt-bridge";
import { synthesizeBackViewTemplate } from "@/lib/garment-3d-back-synthesizer";

const MAX_SOURCE_SIZE = 2048;
const MAX_STRAIGHTEN_UPLOAD_DIM = 1280;

function canvasToCompactJpegDataUrl(
  srcCanvas: HTMLCanvasElement,
  maxDim = MAX_STRAIGHTEN_UPLOAD_DIM,
  quality = 0.9
): string {
  const longest = Math.max(srcCanvas.width, srcCanvas.height);
  if (longest <= maxDim) {
    return srcCanvas.toDataURL("image/jpeg", quality);
  }
  const scale = maxDim / longest;
  const targetW = Math.max(32, Math.round(srcCanvas.width * scale));
  const targetH = Math.max(32, Math.round(srcCanvas.height * scale));
  const small = document.createElement("canvas");
  small.width = targetW;
  small.height = targetH;
  const ctx = small.getContext("2d");
  if (!ctx) return srcCanvas.toDataURL("image/jpeg", quality);
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, targetW, targetH);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(srcCanvas, 0, 0, targetW, targetH);
  return small.toDataURL("image/jpeg", quality);
}

function readDataUrlToLoadedSource(dataUrl: string): Promise<LoadedSourceImage> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onerror = () => reject(new Error("Định dạng ảnh trả về không hợp lệ."));
    img.onload = () => {
      const origScale = Math.min(1, MAX_SOURCE_SIZE / Math.max(img.width, img.height));
      const originalWidth = Math.max(32, Math.round(img.width * origScale));
      const originalHeight = Math.max(32, Math.round(img.height * origScale));
      const originalCanvas = document.createElement("canvas");
      originalCanvas.width = originalWidth;
      originalCanvas.height = originalHeight;
      const origCtx = originalCanvas.getContext("2d");
      if (!origCtx) {
        reject(new Error("Trình duyệt không hỗ trợ Canvas 2D."));
        return;
      }
      origCtx.drawImage(img, 0, 0, originalWidth, originalHeight);

      const scale = Math.min(1, MAX_WORKING_SIZE / Math.max(originalWidth, originalHeight));
      const width = Math.max(32, Math.round(originalWidth * scale));
      const height = Math.max(32, Math.round(originalHeight * scale));
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        reject(new Error("Trình duyệt không hỗ trợ Canvas 2D."));
        return;
      }
      ctx.drawImage(originalCanvas, 0, 0, width, height);
      const imgData = ctx.getImageData(0, 0, width, height);
      resolve({
        rgba: new Uint8ClampedArray(imgData.data),
        width,
        height,
        dataUrl: canvas.toDataURL("image/png"),
        originalCanvas,
        originalWidth,
        originalHeight,
      });
    };
    img.src = dataUrl;
  });
}

function renderGarmentOnWhiteDataUrl(
  rgba: Uint8ClampedArray,
  fgMask: Uint8Array,
  width: number,
  height: number,
  maxDim = 640
): { dataUrl: string; width: number; height: number } {
  const fullCanvas = document.createElement("canvas");
  fullCanvas.width = width;
  fullCanvas.height = height;
  const fullCtx = fullCanvas.getContext("2d");
  if (!fullCtx) return { dataUrl: "", width, height };
  const imgData = fullCtx.createImageData(width, height);
  const out = imgData.data;
  const count = width * height;
  for (let i = 0; i < count; i++) {
    const o = i * 4;
    const a = fgMask[i] / 255;
    out[o] = Math.round(rgba[o] * a + 255 * (1 - a));
    out[o + 1] = Math.round(rgba[o + 1] * a + 255 * (1 - a));
    out[o + 2] = Math.round(rgba[o + 2] * a + 255 * (1 - a));
    out[o + 3] = 255;
  }
  fullCtx.putImageData(imgData, 0, 0);

  const longest = Math.max(width, height);
  if (longest <= maxDim) {
    return { dataUrl: fullCanvas.toDataURL("image/png"), width, height };
  }
  const scale = maxDim / longest;
  const targetW = Math.max(1, Math.round(width * scale));
  const targetH = Math.max(1, Math.round(height * scale));
  const smallCanvas = document.createElement("canvas");
  smallCanvas.width = targetW;
  smallCanvas.height = targetH;
  const smallCtx = smallCanvas.getContext("2d");
  if (!smallCtx) {
    return { dataUrl: fullCanvas.toDataURL("image/png"), width, height };
  }
  smallCtx.imageSmoothingEnabled = true;
  smallCtx.imageSmoothingQuality = "high";
  smallCtx.drawImage(fullCanvas, 0, 0, targetW, targetH);
  return { dataUrl: smallCanvas.toDataURL("image/png"), width: targetW, height: targetH };
}

function renderGarmentTransparentDataUrl(
  rgba: Uint8ClampedArray,
  fgMask: Uint8Array,
  width: number,
  height: number,
  maxDim = 896
): string {
  const fullCanvas = document.createElement("canvas");
  fullCanvas.width = width;
  fullCanvas.height = height;
  const fullCtx = fullCanvas.getContext("2d");
  if (!fullCtx) return "";
  const imgData = fullCtx.createImageData(width, height);
  const out = imgData.data;
  const count = width * height;
  for (let i = 0; i < count; i++) {
    const o = i * 4;
    const a = fgMask[i];
    out[o] = rgba[o];
    out[o + 1] = rgba[o + 1];
    out[o + 2] = rgba[o + 2];
    out[o + 3] = a < 10 ? 0 : a;
  }
  fullCtx.putImageData(imgData, 0, 0);

  const longest = Math.max(width, height);
  if (longest <= maxDim) {
    return fullCanvas.toDataURL("image/png");
  }
  const scale = maxDim / longest;
  const targetW = Math.max(1, Math.round(width * scale));
  const targetH = Math.max(1, Math.round(height * scale));
  const smallCanvas = document.createElement("canvas");
  smallCanvas.width = targetW;
  smallCanvas.height = targetH;
  const smallCtx = smallCanvas.getContext("2d");
  if (!smallCtx) return fullCanvas.toDataURL("image/png");
  smallCtx.imageSmoothingEnabled = true;
  smallCtx.imageSmoothingQuality = "high";
  smallCtx.drawImage(fullCanvas, 0, 0, targetW, targetH);
  return smallCanvas.toDataURL("image/png");
}

function formatAiRuntimeError(err: unknown): string {
  if (err instanceof Error && err.message) return err.message;
  if (typeof err === "string" && err.trim()) return err.trim();
  if (typeof err === "number") {
    return `Lỗi bộ nhớ/WASM ONNX (mã ${err}) — hãy thử tải lại trang để làm sạch RAM trình duyệt`;
  }
  try {
    const serialized = JSON.stringify(err);
    if (serialized && serialized !== "{}") return serialized;
  } catch {
    // ignore
  }
  return "Lỗi không xác định khi chạy ONNX trên trình duyệt";
}
const MAX_WORKING_SIZE = 1200;
const MAX_HD_GARMENT_SIZE = 1200;
const MASTER_TEMPLATE_STORAGE_KEY = "mimin_studio_master_templates_v1";

interface SnapshotState {
  fgMask: Uint8Array;
  layerMap: Int16Array;
  layers: GarmentLayer[];
  userSamPoints: SamPromptPoint[];
}

interface SavedTemplateMeta {
  id: string;
  name: string;
  savedAt: string;
  width: number;
  height: number;
  layerCount: number;
  sourceDataUrl: string;
  fgMaskRle: number[];
  layerMapRle: number[];
  layers: GarmentLayer[];
}

function encodeRle(arr: ArrayLike<number>): number[] {
  const out: number[] = [];
  if (arr.length === 0) return out;
  let val = arr[0];
  let run = 1;
  for (let i = 1; i < arr.length; i++) {
    if (arr[i] === val) {
      run++;
    } else {
      out.push(val, run);
      val = arr[i];
      run = 1;
    }
  }
  out.push(val, run);
  return out;
}

function decodeRleUint8(rle: number[], expectedLen: number): Uint8Array {
  const out = new Uint8Array(expectedLen);
  let pos = 0;
  for (let i = 0; i < rle.length - 1; i += 2) {
    const val = rle[i];
    const run = rle[i + 1];
    for (let k = 0; k < run && pos < expectedLen; k++) {
      out[pos++] = val;
    }
  }
  return out;
}

function decodeRleInt16(rle: number[], expectedLen: number): Int16Array {
  const out = new Int16Array(expectedLen);
  let pos = 0;
  for (let i = 0; i < rle.length - 1; i += 2) {
    const val = rle[i];
    const run = rle[i + 1];
    for (let k = 0; k < run && pos < expectedLen; k++) {
      out[pos++] = val;
    }
  }
  return out;
}

function createInitialColorways(): ColorwaySlot[] {
  return [
    { id: "cw-1", title: "Trắng", assignments: {} },
    { id: "cw-2", title: "Gừng 040", assignments: {} },
    { id: "cw-3", title: "Đen CM 030", assignments: {} },
    { id: "cw-4", title: "Xanh đá 08", assignments: {} },
  ];
}

interface LoadedSourceImage {
  rgba: Uint8ClampedArray;
  width: number;
  height: number;
  dataUrl: string;
  originalCanvas: HTMLCanvasElement;
  originalWidth: number;
  originalHeight: number;
}

function readImageToRgba(file: File): Promise<LoadedSourceImage> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Không đọc được file ảnh."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Định dạng ảnh không hợp lệ."));
      img.onload = () => {
        // Keep a high-resolution master canvas (up to 2048px) so HD auto-crop preserves full detail
        const origScale = Math.min(1, MAX_SOURCE_SIZE / Math.max(img.width, img.height));
        const originalWidth = Math.max(32, Math.round(img.width * origScale));
        const originalHeight = Math.max(32, Math.round(img.height * origScale));
        const originalCanvas = document.createElement("canvas");
        originalCanvas.width = originalWidth;
        originalCanvas.height = originalHeight;
        const origCtx = originalCanvas.getContext("2d");
        if (!origCtx) {
          reject(new Error("Trình duyệt không hỗ trợ Canvas 2D."));
          return;
        }
        origCtx.drawImage(img, 0, 0, originalWidth, originalHeight);

        const scale = Math.min(1, MAX_WORKING_SIZE / Math.max(originalWidth, originalHeight));
        const width = Math.max(32, Math.round(originalWidth * scale));
        const height = Math.max(32, Math.round(originalHeight * scale));
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("Trình duyệt không hỗ trợ Canvas 2D."));
          return;
        }
        ctx.drawImage(originalCanvas, 0, 0, width, height);
        const imgData = ctx.getImageData(0, 0, width, height);
        resolve({
          rgba: new Uint8ClampedArray(imgData.data),
          width,
          height,
          dataUrl: canvas.toDataURL("image/png"),
          originalCanvas,
          originalWidth,
          originalHeight,
        });
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

function cropOriginalCanvasToHd(
  origCanvas: HTMLCanvasElement,
  origWidth: number,
  origHeight: number,
  crop: { x0: number; y0: number; x1: number; y1: number }
): { rgba: Uint8ClampedArray; width: number; height: number; dataUrl: string } {
  const sx = Math.max(0, Math.floor(crop.x0 * origWidth));
  const sy = Math.max(0, Math.floor(crop.y0 * origHeight));
  const sw = Math.max(32, Math.min(origWidth - sx, Math.ceil((crop.x1 - crop.x0) * origWidth)));
  const sh = Math.max(32, Math.min(origHeight - sy, Math.ceil((crop.y1 - crop.y0) * origHeight)));

  const scale = Math.min(1, MAX_HD_GARMENT_SIZE / Math.max(sw, sh));
  const width = Math.max(32, Math.round(sw * scale));
  const height = Math.max(32, Math.round(sh * scale));

  const outCanvas = document.createElement("canvas");
  outCanvas.width = width;
  outCanvas.height = height;
  const ctx = outCanvas.getContext("2d");
  if (!ctx) {
    throw new Error("Không tạo được canvas HD.");
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(origCanvas, sx, sy, sw, sh, 0, 0, width, height);
  const imgData = ctx.getImageData(0, 0, width, height);
  return {
    rgba: new Uint8ClampedArray(imgData.data),
    width,
    height,
    dataUrl: outCanvas.toDataURL("image/png"),
  };
}

function readDataUrlToRgba(dataUrl: string): Promise<{
  rgba: Uint8ClampedArray;
  width: number;
  height: number;
}> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onerror = () => reject(new Error("Không tải được ảnh phôi đã lưu."));
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext("2d");
      if (!ctx) return reject(new Error("Không khởi tạo được Canvas."));
      ctx.drawImage(img, 0, 0);
      const data = ctx.getImageData(0, 0, img.width, img.height);
      resolve({
        rgba: new Uint8ClampedArray(data.data),
        width: img.width,
        height: img.height,
      });
    };
    img.src = dataUrl;
  });
}

const WEAVE_OPTIONS: { key: FabricWeaveType; label: string }[] = [
  { key: "none", label: "Mượt gốc" },
  { key: "cotton", label: "Cotton" },
  { key: "pique", label: "Cá sấu" },
  { key: "poly", label: "Thun lạnh" },
];

export default function StudioPhoiMauPage() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const jsonInputRef = useRef<HTMLInputElement | null>(null);
  const originalImageRef = useRef<{
    canvas: HTMLCanvasElement;
    width: number;
    height: number;
  } | null>(null);
  const fullFrameSegRef = useRef<{
    width: number;
    height: number;
    dataUrl: string;
    rgba: Uint8ClampedArray;
    parsed: GarmentAiParseResult;
  } | null>(null);

  // Live Kho Vải inventory
  const [inventory, setInventory] = useState<KhoVai[]>(() =>
    typeof window !== "undefined" ? getAllInventory() : []
  );
  const [syncingKho, setSyncingKho] = useState(false);
  const [customHexMap, setCustomHexMap] = useState<Record<string, string>>({});
  const [onlyInStock, setOnlyInStock] = useState(false);
  const [fabricSearch, setFabricSearch] = useState("");
  const [editingHexCode, setEditingHexCode] = useState<string | null>(null);

  // Image & segmentation state
  const [sourceRgba, setSourceRgba] = useState<Uint8ClampedArray | null>(null);
  const [cleanSourceRgba, setCleanSourceRgba] = useState<Uint8ClampedArray | null>(null);
  const [sourceDataUrl, setSourceDataUrl] = useState<string>("");
  const [rawUploadedDataUrl, setRawUploadedDataUrl] = useState<string>("");
  const [autoOpenStraightenOnUpload, setAutoOpenStraightenOnUpload] = useState(false);
  const [showStraightenModal, setShowStraightenModal] = useState(false);
  const [straightenAutoStart, setStraightenAutoStart] = useState(false);
  const [straightenStyle, setStraightenStyle] = useState<GarmentStraightenStyle>("ghost_mannequin");
  const [isStraightenedSource, setIsStraightenedSource] = useState(false);
  const [semanticPartsMeta, setSemanticPartsMeta] = useState<DecodedSemanticPartMeta[] | null>(null);
  const [customBackPhoto, setCustomBackPhoto] = useState<{
    rgba: Uint8ClampedArray;
    width: number;
    height: number;
  } | null>(null);
  const [imgSize, setImgSize] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });
  const [fgMask, setFgMask] = useState<Uint8Array | null>(null);
  const [layerMap, setLayerMap] = useState<Int16Array | null>(null);
  const [layers, setLayers] = useState<GarmentLayer[]>([]);
  const [activeLayerIndex, setActiveLayerIndex] = useState(0);
  const [processing, setProcessing] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  // Segmentation tuning & AI garment subject parser
  const [removeBgEnabled, setRemoveBgEnabled] = useState(true);
  const [useAiSubject, setUseAiSubject] = useState(true);
  const [mattingQuality, setMattingQuality] = useState<MattingQualityMode>("birefnet");
  const [subjectMode, setSubjectMode] = useState<GarmentSubjectMode>("upper");
  const [patternStyle, setPatternStyle] = useState<GarmentPatternStyle>("ao_co_tru");
  const [bgTolerance, setBgTolerance] = useState(22);
  const [maxClusters, setMaxClusters] = useState(5);
  const [aiParseResult, setAiParseResult] = useState<GarmentAiParseResult | null>(null);
  const [aiStatus, setAiStatus] = useState<{
    state: "idle" | "loading" | "ready" | "fallback";
    progress: number;
    message: string;
  }>({ state: "idle", progress: 0, message: "" });

  // Editor tool state — start in safe "pick" mode so clicking details never corrupts layers
  const [activeTool, setActiveTool] = useState<StudioToolMode>("pick");
  const [viewMode, setViewMode] = useState<"2d" | "3d">("2d");
  const [hoveredSidebarLayerIndex, setHoveredSidebarLayerIndex] = useState<number | null>(null);
  const [wandTolerance, setWandTolerance] = useState(18);
  const [wandContiguous, setWandContiguous] = useState(true);
  const [useSamWand, setUseSamWand] = useState(true);
  const [samBusy, setSamBusy] = useState(false);
  const [userSamPoints, setUserSamPoints] = useState<SamPromptPoint[]>([]);
  const [brushRadius, setBrushRadius] = useState(14);
  const [showOriginal, setShowOriginal] = useState(false);
  const [showLayerOutline, setShowLayerOutline] = useState(false);

  // History
  const [undoStack, setUndoStack] = useState<SnapshotState[]>([]);
  const [redoStack, setRedoStack] = useState<SnapshotState[]>([]);

  // Recolor options & 4 colorways
  const [shadingStrength, setShadingStrength] = useState(1.0);
  const [weave, setWeave] = useState<FabricWeaveType>("none");
  const [weaveIntensity, setWeaveIntensity] = useState(0.45);
  const [colorways, setColorways] = useState<ColorwaySlot[]>(() => createInitialColorways());
  const [activeColorwayIndex, setActiveColorwayIndex] = useState(0);
  const [productCode, setProductCode] = useState("07");
  const [brandName, setBrandName] = useState("POLOMIMIN");
  const [exportBg, setExportBg] = useState<"white" | "transparent" | "original">("white");
  const [fullOriginalFrame, setFullOriginalFrame] = useState<{
    rgba: Uint8ClampedArray;
    width: number;
    height: number;
  } | null>(null);
  const [activeCropBox, setActiveCropBox] = useState<NormalizedCropRect | null>(null);
  const [showOriginalBg, setShowOriginalBg] = useState(false);

  // Saved templates
  const [savedTemplates, setSavedTemplates] = useState<SavedTemplateMeta[]>([]);
  const [templateName, setTemplateName] = useState("");
  const [showTemplatesDrawer, setShowTemplatesDrawer] = useState(false);

  useEffect(() => {
    setCustomHexMap(readCustomFabricHexOverrides());
    setInventory(getAllInventory());
    const unsub = subscribeInventoryChanges(() => setInventory(getAllInventory()));
    setSyncingKho(true);
    void syncInventoryWithSupabase()
      .then(() => setInventory(getAllInventory()))
      .finally(() => setSyncingKho(false));

    try {
      const raw = window.localStorage.getItem(MASTER_TEMPLATE_STORAGE_KEY);
      if (raw) {
        const parsed: unknown = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          setSavedTemplates(parsed as SavedTemplateMeta[]);
        }
      }
    } catch {
      // ignore corrupted template storage
    }
    return () => unsub();
  }, []);

  const fabricCatalog = useMemo(
    () => buildStudioFabricCatalog(inventory, customHexMap),
    [inventory, customHexMap]
  );

  const fabricByCode = useMemo(() => {
    const map = new Map<string, StudioFabricSwatch>();
    for (const sw of fabricCatalog) {
      map.set(sw.maMoi.toUpperCase(), sw);
      map.set(sw.maVT.toUpperCase(), sw);
    }
    return map;
  }, [fabricCatalog]);

  const filteredFabrics = useMemo(() => {
    const q = fabricSearch.trim().toLowerCase();
    return fabricCatalog.filter((sw) => {
      if (onlyInStock && sw.tonKho <= 0) return false;
      if (!q) return true;
      return (
        sw.maMoi.toLowerCase().includes(q) ||
        sw.maVT.toLowerCase().includes(q) ||
        sw.tenChuan.toLowerCase().includes(q) ||
        sw.mauSac.toLowerCase().includes(q)
      );
    });
  }, [fabricCatalog, onlyInStock, fabricSearch]);

  const resolveAssignmentSwatch = useCallback(
    (codeOrHex: string | undefined): StudioFabricSwatch | undefined => {
      if (!codeOrHex || codeOrHex.startsWith("#")) return undefined;
      return fabricByCode.get(codeOrHex.trim().toUpperCase());
    },
    [fabricByCode]
  );

  const resolveAssignmentHex = useCallback(
    (codeOrHex: string | undefined): string | undefined => {
      if (!codeOrHex) return undefined;
      if (/^#[0-9a-fA-F]{6}$/.test(codeOrHex)) return codeOrHex;
      return fabricByCode.get(codeOrHex.trim().toUpperCase())?.hex;
    },
    [fabricByCode]
  );

  const pushSnapshot = useCallback(() => {
    if (!fgMask || !layerMap) return;
    setUndoStack((prev) => [
      ...prev.slice(-14),
      {
        fgMask: new Uint8Array(fgMask),
        layerMap: new Int16Array(layerMap),
        layers: layers.map((l) => ({ ...l })),
        userSamPoints: userSamPoints.map((p) => ({ ...p })),
      },
    ]);
    setRedoStack([]);
  }, [fgMask, layerMap, layers, userSamPoints]);

  const handleUndo = () => {
    if (undoStack.length === 0 || !fgMask || !layerMap) return;
    const prev = undoStack[undoStack.length - 1];
    setRedoStack((r) => [
      ...r,
      {
        fgMask: new Uint8Array(fgMask),
        layerMap: new Int16Array(layerMap),
        layers: layers.map((l) => ({ ...l })),
        userSamPoints: userSamPoints.map((p) => ({ ...p })),
      },
    ]);
    setUndoStack((u) => u.slice(0, -1));
    setFgMask(prev.fgMask);
    setLayerMap(prev.layerMap);
    setLayers(prev.layers);
    setUserSamPoints(prev.userSamPoints ?? []);
  };

  const handleRedo = () => {
    if (redoStack.length === 0 || !fgMask || !layerMap) return;
    const next = redoStack[redoStack.length - 1];
    setUndoStack((u) => [
      ...u,
      {
        fgMask: new Uint8Array(fgMask),
        layerMap: new Int16Array(layerMap),
        layers: layers.map((l) => ({ ...l })),
        userSamPoints: userSamPoints.map((p) => ({ ...p })),
      },
    ]);
    setRedoStack((r) => r.slice(0, -1));
    setFgMask(next.fgMask);
    setLayerMap(next.layerMap);
    setLayers(next.layers);
    setUserSamPoints(next.userSamPoints ?? []);
  };

  const applySubjectMaskAndLayers = useCallback(
    (
      rgba: Uint8ClampedArray,
      width: number,
      height: number,
      rawMask: Uint8Array,
      mode: GarmentSubjectMode,
      clusters: number,
      zones?: { upperMask?: Uint8Array | null; lowerMask?: Uint8Array | null },
      doRefine = true,
      usedHighResMatte = false
    ) => {
      let nextFg: Uint8Array = rawMask;
      let cleanRgba: Uint8ClampedArray = rgba;
      if (doRefine) {
        if (usedHighResMatte) {
          // 4-stage Studio Matting Pipeline:
          // 1. Color-aware hole refinement (keeps white collar pockets open, fills logos)
          const refined = refineGarmentSubjectMask(rawMask, width, height, {
            minComponentRatio: mode === "both" ? 0.14 : 0.18,
            fillMaxHoleRatio: 0.08,
            feather: false,
            preserveSoftAlpha: true,
            sourceRgba: rgba,
          });
          // 2. Remove trapped background pockets inside dark polo/shirt collars
          const pocketClean = removeTrappedCollarBgPockets(rgba, refined, width, height);
          // 2b. Purify exterior wings / translucent corners (100% pure-product silhouette)
          const purified = purifyGarmentSilhouette(rgba, pocketClean, width, height, {
            minComponentRatio: mode === "both" ? 0.14 : 0.18,
            preserveSoftAlpha: true,
          });
          // 3. Fast O(N) Edge-Aware Guided Filter (snaps edge cleanly to high-res RGB)
          const guided = guidedFilterAlpha(rgba, purified, width, height, {
            radius: 3,
            eps: 0.004,
          });
          // 4. Photoshop-grade Foreground Color Decontamination (eliminates white halo fringe)
          const decon = decontaminateGarmentEdges(rgba, guided, width, height);
          nextFg = decon.fgMask;
          cleanRgba = decon.rgba;
        } else {
          const snapped = snapMaskToImageEdges(rgba, rawMask, width, height);
          const refined = refineGarmentSubjectMask(snapped, width, height, {
            minComponentRatio: mode === "both" ? 0.14 : 0.18,
            fillMaxHoleRatio: 0.08,
            feather: true,
            preserveSoftAlpha: false,
            sourceRgba: rgba,
          });
          const pocketClean = removeTrappedCollarBgPockets(rgba, refined, width, height);
          const purified = purifyGarmentSilhouette(rgba, pocketClean, width, height, {
            minComponentRatio: mode === "both" ? 0.14 : 0.18,
            preserveSoftAlpha: false,
          });
          const decon = decontaminateGarmentEdges(rgba, purified, width, height);
          nextFg = decon.fgMask;
          cleanRgba = decon.rgba;
        }
      }
      const { layers: detected, layerMap: nextMap } = autoDetectGarmentLayers(
        cleanRgba,
        nextFg,
        width,
        height,
        { maxClusters: clusters, subjectMode: mode, subjectZones: zones }
      );
      const polishedFg = doRefine ? nextFg : smoothOuterMaskAntiAlias(nextFg, width, height);
      const sharpRgba = enhanceGarmentSharpness(cleanRgba, polishedFg, width, height, 0.22);
      setCleanSourceRgba(sharpRgba);
      setFgMask(polishedFg);
      setLayerMap(nextMap);
      setLayers(detected);
      setSemanticPartsMeta(null);
      setActiveLayerIndex(0);
      setUserSamPoints([]);
      setUndoStack([]);
      setRedoStack([]);
    },
    []
  );

  const ensureSamSession = useCallback(async (): Promise<SamEncodedSession | null> => {
    if (!sourceDataUrl || imgSize.width === 0 || imgSize.height === 0) return null;
    if (
      aiParseResult?.samSession &&
      aiParseResult.samSession.width === imgSize.width &&
      aiParseResult.samSession.height === imgSize.height
    ) {
      return aiParseResult.samSession;
    }
    try {
      setAiStatus({
        state: "loading",
        progress: 15,
        message: "Đang tải Meta SlimSAM (chỉ 1 lần, ~14MB) để cắt cục bộ...",
      });
      const session = await encodeImageForSam(
        sourceDataUrl,
        imgSize.width,
        imgSize.height,
        (pct, statusText) => {
          setAiStatus({ state: "loading", progress: pct, message: statusText });
        }
      );
      setAiParseResult((prev) =>
        prev
          ? { ...prev, samSession: session }
          : {
              width: imgSize.width,
              height: imgSize.height,
              upperMask: null,
              lowerMask: null,
              excludeHumanMask: null,
              rmbgAlphaMask: null,
              parserModelUsed: null,
              samSession: session,
              detectedLabels: [],
            }
      );
      setAiStatus({
        state: "ready",
        progress: 100,
        message: "Meta SlimSAM sẵn sàng — chạm để cắt thừa / giữ thêm cục bộ (không mờ áo).",
      });
      return session;
    } catch (err: unknown) {
      console.warn("[StudioPhoiMau] SlimSAM lazy load failed:", err);
      setAiStatus({
        state: "fallback",
        progress: 100,
        message: "Không tải được SlimSAM — đang dùng công cụ chọn theo màu CIELAB.",
      });
      return null;
    }
  }, [aiParseResult, sourceDataUrl, imgSize.width, imgSize.height]);

  const runSegmentationPipeline = useCallback(
    async (
      rgba: Uint8ClampedArray,
      dataUrl: string,
      width: number,
      height: number,
      opts: {
        doRemoveBg: boolean;
        useAi: boolean;
        mode: GarmentSubjectMode;
        tol: number;
        clusters: number;
        quality?: MattingQualityMode;
        reuseAi?: GarmentAiParseResult | null;
      }
    ): Promise<MatteModelId | null> => {
      if (!opts.doRemoveBg) {
        const full = new Uint8Array(width * height).fill(255);
        applySubjectMaskAndLayers(rgba, width, height, full, opts.mode, opts.clusters, undefined, false);
        setAiStatus({ state: "idle", progress: 0, message: "" });
        return null;
      }

      if (opts.useAi) {
        try {
          let fullFrame = fullFrameSegRef.current;
          const fullW = fullFrame?.width ?? width;
          const fullH = fullFrame?.height ?? height;
          const fullDataUrl = fullFrame?.dataUrl ?? dataUrl;

          if (!fullFrame && opts.reuseAi) {
            fullFrame = {
              width,
              height,
              dataUrl,
              rgba,
              parsed: opts.reuseAi,
            };
          }

          if (!fullFrame) {
            setAiStatus({
              state: "loading",
              progress: 10,
              message: "Đang khởi tạo AI nhận diện Áo/Quần & tách nền toàn cảnh...",
            });
            // Run BOTH SegFormer AND RMBG-1.4 on the FULL-CONTEXT image so RMBG sees
            // the entire scene (sofa/props/model) and NEVER mistakes a white shirt for background.
            const parsedFull = await segmentGarmentWithAI(
              fullDataUrl,
              fullW,
              fullH,
              (pct, statusText) => {
                setAiStatus({ state: "loading", progress: pct, message: statusText });
              },
              { skipRmbg: false, mattingQuality: opts.quality ?? mattingQuality }
            );
            fullFrame = {
              width: fullW,
              height: fullH,
              dataUrl: fullDataUrl,
              rgba,
              parsed: parsedFull,
            };
            fullFrameSegRef.current = fullFrame;
          }

          const fullComposed = composeSubjectMaskFromAI(
            fullFrame.parsed,
            opts.mode,
            fullFrame.rgba
          );
          if (fullComposed.coveragePct >= 2) {
            const orig = originalImageRef.current;
            const crop = computeGarmentCropBox(
              fullComposed.mask,
              fullFrame.width,
              fullFrame.height,
              0.08
            );

            let workRgba = rgba;
            let workUrl = dataUrl;
            let workW = width;
            let workH = height;
            let activeParsed: GarmentAiParseResult = fullFrame.parsed;
            let usedHdCrop = false;

            if (orig && crop.shouldCrop) {
              const hd = cropOriginalCanvasToHd(orig.canvas, orig.width, orig.height, crop);
              workRgba = hd.rgba;
              workUrl = hd.dataUrl;
              workW = hd.width;
              workH = hd.height;
              const fp = fullFrame.parsed;
              activeParsed = {
                width: workW,
                height: workH,
                upperMask: fp.upperMask
                  ? cropAndResampleMask(fp.upperMask, fp.width, fp.height, crop, workW, workH, true)
                  : null,
                lowerMask: fp.lowerMask
                  ? cropAndResampleMask(fp.lowerMask, fp.width, fp.height, crop, workW, workH, true)
                  : null,
                excludeHumanMask: fp.excludeHumanMask
                  ? cropAndResampleMask(fp.excludeHumanMask, fp.width, fp.height, crop, workW, workH, true)
                  : null,
                rmbgAlphaMask: fp.rmbgAlphaMask
                  ? cropAndResampleMask(fp.rmbgAlphaMask, fp.width, fp.height, crop, workW, workH, false)
                  : null,
                matteModelUsed: fp.matteModelUsed ?? null,
                parserModelUsed: fp.parserModelUsed ?? null,
                samSession: null,
                detectedLabels: fp.detectedLabels,
              };
              usedHdCrop = true;
            }

            setAiParseResult(activeParsed);
            setActiveCropBox(usedHdCrop ? crop : null);

            setSourceRgba(workRgba);
            setSourceDataUrl(workUrl);
            setImgSize({ width: workW, height: workH });

            const composed = composeSubjectMaskFromAI(activeParsed, opts.mode, workRgba);
            applySubjectMaskAndLayers(
              workRgba,
              workW,
              workH,
              composed.mask,
              opts.mode,
              opts.clusters,
              { upperMask: composed.activeUpper, lowerMask: composed.activeLower },
              true,
              composed.usedHighResMatte
            );
            const labelText =
              opts.mode === "both"
                ? "Cả bộ Áo + Quần"
                : opts.mode === "lower"
                  ? composed.usedFallbackLabel
                    ? "Áo (không thấy quần)"
                    : "Chỉ Quần"
                  : composed.usedFallbackLabel
                    ? "Quần (không thấy áo)"
                    : "Chỉ Áo";
            const parserBadge =
              activeParsed.parserModelUsed === "fashn-b4"
                ? "FASHN B4"
                : "SegFormer B2";
            const requestedQuality = opts.quality ?? mattingQuality;
            const modelBadge =
              activeParsed.matteModelUsed === "birefnet"
                ? "BiRefNet (MIT)"
                : activeParsed.matteModelUsed === "ben2"
                  ? "BEN2 Pro"
                  : activeParsed.matteModelUsed === "ormbg"
                    ? requestedQuality === "birefnet" || requestedQuality === "pro"
                      ? "ORMBG Studio (tối ưu cho GPU không hỗ trợ fp16)"
                      : "ORMBG Studio"
                    : "RMBG 1.4";
            setAiStatus({
              state: "ready",
              progress: 100,
              message: composed.usedHighResMatte
                ? `AI ${parserBadge} + ${modelBadge} · Khử viền & lọc Guided${usedHdCrop ? ` · HD ${workW}×${workH}px` : ""}: ${labelText}`
                : `AI ${parserBadge} (dự phòng): ${labelText} (${workW}×${workH}px)`,
            });
            return activeParsed.matteModelUsed ?? null;
          }
          setAiStatus({
            state: "fallback",
            progress: 100,
            message: "AI không thấy rõ quần/áo — chuyển sang bộ lọc tách nền trung tâm.",
          });
        } catch (err: unknown) {
          console.warn("[StudioPhoiMau] AI segmenter unavailable, falling back:", err);
          setAiStatus({
            state: "fallback",
            progress: 100,
            message: "Không tải được AI (offline/mạng chặn) — đang dùng bộ lọc tách nền trung tâm.",
          });
        }
      } else {
        setAiStatus({ state: "idle", progress: 0, message: "" });
      }

      const fallbackFg = removeBackgroundSmart(rgba, width, height, {
        tolerance: opts.tol,
        feather: true,
      });
      setSourceRgba(rgba);
      setSourceDataUrl(dataUrl);
      setImgSize({ width, height });
      applySubjectMaskAndLayers(rgba, width, height, fallbackFg, opts.mode, opts.clusters, undefined, false);
      return null;
    },
    [applySubjectMaskAndLayers, mattingQuality]
  );

  const handleLoadFile = useCallback(
    async (file: File) => {
      if (!file.type.startsWith("image/")) {
        toast.error("Vui lòng chọn file ảnh (JPG, PNG, WEBP).");
        return;
      }
      setProcessing(true);
      setAiParseResult(null);
      fullFrameSegRef.current = null;
      try {
        const loaded = await readImageToRgba(file);
        const compactRawUrl = canvasToCompactJpegDataUrl(loaded.originalCanvas);
        originalImageRef.current = {
          canvas: loaded.originalCanvas,
          width: loaded.originalWidth,
          height: loaded.originalHeight,
        };
        setRawUploadedDataUrl(compactRawUrl);
        setIsStraightenedSource(false);
        setCustomBackPhoto(null);
        setFullOriginalFrame({ rgba: loaded.rgba, width: loaded.width, height: loaded.height });
        setActiveCropBox(null);
        setShowOriginalBg(false);
        setShowOriginal(false);
        setViewMode("2d");
        setActiveTool("pick");
        await runSegmentationPipeline(loaded.rgba, loaded.dataUrl, loaded.width, loaded.height, {
          doRemoveBg: removeBgEnabled,
          useAi: useAiSubject,
          mode: subjectMode,
          tol: bgTolerance,
          clusters: maxClusters,
          reuseAi: null,
        });
        const autoName = file.name.replace(/\.[^.]+$/, "");
        setTemplateName(autoName.slice(0, 32));
        if (autoOpenStraightenOnUpload) {
          setStraightenAutoStart(false);
          setShowStraightenModal(true);
          toast.info("Đã tải ảnh gốc — chọn kiểu form Studio để làm thẳng trước khi phối màu!");
        } else {
          toast.success("Đã tách đúng chủ thể & phân lớp chi tiết!");
        }
      } catch (err: unknown) {
        toast.error(err instanceof Error ? err.message : "Không thể xử lý ảnh.");
      } finally {
        setProcessing(false);
      }
    },
    [
      removeBgEnabled,
      useAiSubject,
      subjectMode,
      bgTolerance,
      maxClusters,
      autoOpenStraightenOnUpload,
      runSegmentationPipeline,
    ]
  );

  const handleApplyStraightenedImage = useCallback(
    async (straightenedDataUrl: string, meta: GarmentStraightenApplyMeta) => {
      setShowStraightenModal(false);
      setStraightenStyle(meta.style);
      setProcessing(true);
      setAiParseResult(null);
      fullFrameSegRef.current = null;
      try {
        const loaded = await readDataUrlToLoadedSource(straightenedDataUrl);
        originalImageRef.current = {
          canvas: loaded.originalCanvas,
          width: loaded.originalWidth,
          height: loaded.originalHeight,
        };

        // Fast, zero-blur studio mask extraction:
        // Uses OpenAI native transparent PNG alpha directly (or clean border-flood on #E5E7EB)
        // and completely bypasses FASHN B4 / ORMBG / BiRefNet / decontaminateGarmentEdges
        // so chest stripes and fabric stay 100% razor-sharp with zero washout.
        const initialExtracted = extractStraightenedStudioMask(
          loaded.rgba,
          loaded.width,
          loaded.height
        );

        let workRgba = loaded.rgba;
        let workUrl = loaded.dataUrl;
        let workW = loaded.width;
        let workH = loaded.height;
        let finalExtracted = initialExtracted;
        let usedHdCrop = false;
        let cropBox: NormalizedCropRect | null = null;

        if (initialExtracted.coveragePct >= 2) {
          const crop = computeGarmentCropBox(
            initialExtracted.fgMask,
            loaded.width,
            loaded.height,
            0.06
          );
          if (crop.shouldCrop) {
            const hd = cropOriginalCanvasToHd(
              loaded.originalCanvas,
              loaded.originalWidth,
              loaded.originalHeight,
              crop
            );
            const hdExtracted = extractStraightenedStudioMask(hd.rgba, hd.width, hd.height);
            if (hdExtracted.coveragePct >= 2) {
              workRgba = hd.rgba;
              workUrl = hd.dataUrl;
              workW = hd.width;
              workH = hd.height;
              finalExtracted = hdExtracted;
              usedHdCrop = true;
              cropBox = crop;
            }
          }
        }

        // Commit source + mask + layers atomically in one React render so canvas stride never mismatches
        setSourceRgba(workRgba);
        setSourceDataUrl(workUrl);
        setImgSize({ width: workW, height: workH });
        setFullOriginalFrame({ rgba: loaded.rgba, width: loaded.width, height: loaded.height });
        setActiveCropBox(usedHdCrop ? cropBox : null);
        setShowOriginalBg(false);
        setShowOriginal(false);
        setViewMode("2d");
        setActiveTool("pick");
        setIsStraightenedSource(true);

        applySubjectMaskAndLayers(
          workRgba,
          workW,
          workH,
          finalExtracted.fgMask,
          subjectMode,
          maxClusters,
          undefined,
          false
        );

        setAiStatus({
          state: "ready",
          progress: 100,
          message:
            finalExtracted.mode === "native-alpha"
              ? `Form chuẩn Studio (PNG trong suốt gốc · giữ 100% nét vải, không qua BiRefNet/FASHN) · ${workW}×${workH}px — bấm "AI Nhận Bo/Logo/Mác" khi cần.`
              : `Form chuẩn Studio (tách nền studio phẳng ngoài viền · giữ nguyên nét sọc) · ${workW}×${workH}px — bấm "AI Nhận Bo/Logo/Mác" khi cần.`,
        });
        toast.success(
          finalExtracted.mode === "native-alpha"
            ? "Đã nạp thẳng PNG trong suốt chuẩn Studio & tách Layer (không qua BiRefNet)!"
            : "Đã áp dụng form chuẩn Studio & tách Layer tức thì!"
        );
      } catch (err: unknown) {
        toast.error(err instanceof Error ? err.message : "Không thể áp dụng ảnh đã làm thẳng.");
      } finally {
        setProcessing(false);
      }
    },
    [applySubjectMaskAndLayers, subjectMode, maxClusters]
  );

  const handleRestoreOriginalUploaded = useCallback(async () => {
    if (!rawUploadedDataUrl) return;
    setProcessing(true);
    setAiParseResult(null);
    fullFrameSegRef.current = null;
    try {
      const loaded = await readDataUrlToLoadedSource(rawUploadedDataUrl);
      originalImageRef.current = {
        canvas: loaded.originalCanvas,
        width: loaded.originalWidth,
        height: loaded.originalHeight,
      };
      setFullOriginalFrame({ rgba: loaded.rgba, width: loaded.width, height: loaded.height });
      setActiveCropBox(null);
      setShowOriginalBg(false);
      setShowOriginal(false);
      setViewMode("2d");
      setActiveTool("pick");
      setIsStraightenedSource(false);
      await runSegmentationPipeline(loaded.rgba, loaded.dataUrl, loaded.width, loaded.height, {
        doRemoveBg: removeBgEnabled,
        useAi: useAiSubject,
        mode: subjectMode,
        tol: bgTolerance,
        clusters: maxClusters,
        reuseAi: null,
      });
      toast.success("Đã quay lại ảnh gốc tải lên ban đầu!");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Không thể khôi phục ảnh gốc.");
    } finally {
      setProcessing(false);
    }
  }, [rawUploadedDataUrl, removeBgEnabled, useAiSubject, subjectMode, bgTolerance, maxClusters, runSegmentationPipeline]);

  // Support Ctrl+V image paste directly on the page
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith("image/")) {
          const f = item.getAsFile();
          if (f) {
            void handleLoadFile(f);
            break;
          }
        }
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [handleLoadFile]);

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const f = e.dataTransfer.files?.[0];
    if (f) void handleLoadFile(f);
  };

  const handleRerunSegment = async () => {
    if (!sourceRgba || imgSize.width === 0) return;
    setProcessing(true);
    try {
      await runSegmentationPipeline(sourceRgba, sourceDataUrl, imgSize.width, imgSize.height, {
        doRemoveBg: removeBgEnabled,
        useAi: useAiSubject,
        mode: subjectMode,
        tol: bgTolerance,
        clusters: maxClusters,
        reuseAi: aiParseResult,
      });
      toast.success("Đã chạy lại tách đúng chủ thể & phân lớp!");
    } finally {
      setProcessing(false);
    }
  };

  const handleSubjectModeChange = async (nextMode: GarmentSubjectMode) => {
    setSubjectMode(nextMode);
    setPatternStyle((prev) => {
      if (nextMode === "lower") return "quan_le";
      if (nextMode === "both") return prev === "bo_co_tron" ? "bo_co_tron" : "bo_co_tru";
      return prev === "ao_co_tron" || prev === "bo_co_tron" ? "ao_co_tron" : "ao_co_tru";
    });
    if (!sourceRgba || imgSize.width === 0 || !removeBgEnabled) return;
    setProcessing(true);
    try {
      await runSegmentationPipeline(sourceRgba, sourceDataUrl, imgSize.width, imgSize.height, {
        doRemoveBg: removeBgEnabled,
        useAi: useAiSubject,
        mode: nextMode,
        tol: bgTolerance,
        clusters: maxClusters,
        reuseAi: fullFrameSegRef.current?.parsed ?? aiParseResult,
      });
    } finally {
      setProcessing(false);
    }
  };

  const handlePatternStyleChange = async (nextStyle: GarmentPatternStyle) => {
    setPatternStyle(nextStyle);
    const targetSubject: GarmentSubjectMode =
      nextStyle === "bo_co_tru" || nextStyle === "bo_co_tron"
        ? "both"
        : nextStyle === "quan_le"
          ? "lower"
          : "upper";
    if (targetSubject !== subjectMode) {
      await handleSubjectModeChange(targetSubject);
    }
  };

  const handleClearSamUserPoints = useCallback(() => {
    if (!sourceRgba || !aiParseResult || !layerMap || imgSize.width === 0) {
      setUserSamPoints([]);
      return;
    }
    pushSnapshot();
    const composed = composeSubjectMaskFromAI(aiParseResult, subjectMode, sourceRgba);
    let nextFg: Uint8Array = composed.mask;
    if (composed.usedHighResMatte) {
      const refined = refineGarmentSubjectMask(composed.mask, imgSize.width, imgSize.height, {
        minComponentRatio: subjectMode === "both" ? 0.14 : 0.18,
        fillMaxHoleRatio: 0.08,
        feather: false,
        preserveSoftAlpha: true,
      });
      nextFg = snapMaskToImageEdges(sourceRgba, refined, imgSize.width, imgSize.height, {
        bandRadius: 4,
        maxBgDist: 16,
        minBgContrast: 1.25,
        preserveSoftAlpha: true,
      });
    } else {
      const snapped = snapMaskToImageEdges(sourceRgba, composed.mask, imgSize.width, imgSize.height);
      nextFg = refineGarmentSubjectMask(snapped, imgSize.width, imgSize.height, {
        minComponentRatio: subjectMode === "both" ? 0.14 : 0.18,
        fillMaxHoleRatio: 0.08,
        feather: true,
      });
    }
    const nextMap: Int16Array = new Int16Array(layerMap);
    for (let i = 0; i < nextFg.length; i++) {
      if (nextFg[i] < 40) nextMap[i] = -1;
      else if (nextMap[i] === -1) nextMap[i] = 0;
    }
    setFgMask(nextFg);
    setLayerMap(nextMap);
    setLayers((prev) => recountLayerPixels(nextMap, prev));
    setUserSamPoints([]);
    toast.success("Đã xóa điểm SAM thủ công & quay lại viền sắc nét 1024px.");
  }, [sourceRgba, aiParseResult, layerMap, imgSize.width, imgSize.height, subjectMode, pushSnapshot]);

  // Interactive canvas actions
  const handleCanvasClick = useCallback(
    async (x: number, y: number) => {
      if (!sourceRgba || !fgMask || !layerMap || imgSize.width === 0 || samBusy) return;
      const { width, height } = imgSize;

      // Safe default: clicking a garment part selects its layer for Kho Vải recoloring
      if (activeTool === "pick") {
        const lid = layerMap[y * width + x];
        if (lid >= 0 && lid < layers.length) {
          setActiveLayerIndex(lid);
          const picked = layers[lid];
          if (picked.locked) {
            toast.info(`Đã chọn "${picked.name}" (đang khóa giữ gốc) — bấm biểu tượng ổ khóa nếu muốn đổi màu.`);
          } else {
            toast.success(`Đã chọn "${picked.name}" — chọn màu Kho Vải bên phải để phối!`);
          }
        } else {
          toast.info("Điểm bấm nằm ngoài vùng áo.");
        }
        return;
      }

      if (activeTool === "sam_exclude" || activeTool === "sam_include") {
        const isInclude = activeTool === "sam_include";
        if (useAiSubject) {
          setSamBusy(true);
          try {
            const session = await ensureSamSession();
            if (session) {
              const partMask = await segmentObjectAtPointWithSam(
                session,
                isInclude ? null : fgMask,
                x,
                y,
                { maxPartRatio: isInclude ? 0.35 : 0.38 }
              );
              if (partMask) {
                const applied = applyPartCutToFgMask(
                  fgMask,
                  layerMap,
                  partMask,
                  isInclude ? "add" : "subtract"
                );
                if (applied.changedPixels > 0) {
                  pushSnapshot();
                  setFgMask(applied.fgMask);
                  setLayerMap(applied.layerMap);
                  setLayers((prev) => recountLayerPixels(applied.layerMap, prev));
                  setUserSamPoints((prev) => [
                    ...prev,
                    { x, y, label: isInclude ? 1 : 0, source: "user" },
                  ]);
                  toast.success(
                    isInclude
                      ? `SAM đã khôi phục ${applied.changedPixels.toLocaleString("vi-VN")} px (giữ sắc nét áo)!`
                      : `SAM đã cắt bỏ ${applied.changedPixels.toLocaleString("vi-VN")} px vùng thừa!`
                  );
                  return;
                }
              }
            }
          } finally {
            setSamBusy(false);
          }
        }

        // Graceful fallback when SlimSAM isn't available or click missed
        pushSnapshot();
        const nextFg: Uint8Array = refineBackgroundFlood(
          sourceRgba,
          fgMask,
          width,
          height,
          x,
          y,
          isInclude ? "restore" : "erase",
          wandTolerance
        );
        const nextMap: Int16Array = new Int16Array(layerMap);
        for (let i = 0; i < nextFg.length; i++) {
          if (nextFg[i] < 40) nextMap[i] = -1;
          else if (nextMap[i] === -1) nextMap[i] = 0;
        }
        setFgMask(nextFg);
        setLayerMap(nextMap);
        setLayers((prev) => recountLayerPixels(nextMap, prev));
        return;
      }

      if (activeTool === "bg_erase" || activeTool === "bg_restore") {
        pushSnapshot();
        const nextFg: Uint8Array = refineBackgroundFlood(
          sourceRgba,
          fgMask,
          width,
          height,
          x,
          y,
          activeTool === "bg_erase" ? "erase" : "restore",
          wandTolerance
        );
        const nextMap: Int16Array = new Int16Array(layerMap);
        for (let i = 0; i < nextFg.length; i++) {
          if (nextFg[i] < 40) nextMap[i] = -1;
          else if (nextMap[i] === -1) nextMap[i] = 0;
        }
        setFgMask(nextFg);
        setLayerMap(nextMap);
        setLayers((prev) => recountLayerPixels(nextMap, prev));
        return;
      }

      if (activeTool === "wand" || activeTool === "split_new") {
        const isSplitNew = activeTool === "split_new";
        if (!isSplitNew && (activeLayerIndex < 0 || activeLayerIndex >= layers.length)) return;
        const targetLayer = isSplitNew ? undefined : layers[activeLayerIndex];
        let totalFgPixels = 0;
        for (let i = 0; i < fgMask.length; i++) {
          if (fgMask[i] >= 40) totalFgPixels++;
        }

        const countMaskPixels = (m: Uint8Array | null): number => {
          if (!m) return 0;
          let cnt = 0;
          for (let i = 0; i < m.length; i++) {
            if (m[i] > 0) cnt++;
          }
          return cnt;
        };

        let sel: Uint8Array | null = null;
        let usedSamPart = false;

        if (useSamWand && wandContiguous && useAiSubject) {
          setSamBusy(true);
          try {
            const session = await ensureSamSession();
            if (session) {
              const samSel = await segmentPartWithSam(session, fgMask, x, y, {
                maxPartRatio: !isSplitNew && targetLayer?.role === "body" ? 0.98 : 0.48,
              });
              const samCount = countMaskPixels(samSel);
              const blocksBody = isSplitNew
                ? samCount / Math.max(1, totalFgPixels) > 0.55
                : shouldBlockAccidentalBodyOverwrite(targetLayer, samCount, totalFgPixels);
              if (samSel && samCount > 0 && !blocksBody) {
                sel = samSel;
                usedSamPart = true;
              }
            }
          } finally {
            setSamBusy(false);
          }
        }

        if (!sel) {
          sel = magicSelectRegion(sourceRgba, fgMask, width, height, x, y, {
            tolerance: wandTolerance,
            contiguous: wandContiguous,
          });
        }

        const selectedCount = countMaskPixels(sel);
        if (selectedCount === 0) {
          toast.info("Điểm chạm nằm ngoài vùng áo — hãy chọn lại hoặc dùng SAM Giữ thêm (+).");
          return;
        }

        if (isSplitNew) {
          if (selectedCount / Math.max(1, totalFgPixels) > 0.55) {
            const pct = Math.round((selectedCount / Math.max(1, totalFgPixels)) * 100);
            toast.warning(
              `Vùng chọn chiếm ${pct}% cả thân áo — hãy bấm sát vào bo tay, sọc vai hoặc giảm Độ nhạy.`
            );
            return;
          }
          let sL = 0;
          let sA = 0;
          let sB = 0;
          for (let i = 0; i < sel.length; i++) {
            if (sel[i] > 0 && fgMask[i] >= 40) {
              const o = i * 4;
              const [L, a, b] = rgbToLab(sourceRgba[o], sourceRgba[o + 1], sourceRgba[o + 2]);
              sL += L;
              sA += a;
              sB += b;
            }
          }
          const avgLab: [number, number, number] = [
            sL / selectedCount,
            sA / selectedCount,
            sB / selectedCount,
          ];
          const [pr, pg, pb] = labToRgb(avgLab[0], avgLab[1], avgLab[2]);
          const newIdx = layers.length;
          const newLayer: GarmentLayer = {
            id: `layer-detail-${Date.now()}`,
            name: `Chi tiết #${layers.length}`,
            role: "custom",
            locked: false,
            visible: true,
            previewColor: rgbToHex(pr, pg, pb),
            originalLab: avgLab,
            pixelCount: selectedCount,
          };
          pushSnapshot();
          const nextMap: Int16Array = applyMaskToLayerMap(layerMap, fgMask, sel, newIdx);
          const nextLayers = recountLayerPixels(nextMap, [...layers, newLayer]);
          setLayerMap(nextMap);
          setLayers(nextLayers);
          setActiveLayerIndex(newIdx);
          toast.success(
            `${usedSamPart ? "SAM đã tách" : "Đã tách"} "${newLayer.name}" (${selectedCount.toLocaleString("vi-VN")} px) — chọn màu Kho Vải bên phải!`
          );
          return;
        }

        if (shouldBlockAccidentalBodyOverwrite(targetLayer, selectedCount, totalFgPixels)) {
          const pct = Math.round((selectedCount / Math.max(1, totalFgPixels)) * 100);
          toast.warning(
            `Đã chặn gán nhầm ${pct}% thân áo vào "${targetLayer!.name}". Hãy chạm chính xác vào chi tiết hoặc chuyển sang "Thân & Tay (Vải chính)".`
          );
          return;
        }

        pushSnapshot();
        const nextMap: Int16Array = applyMaskToLayerMap(layerMap, fgMask, sel, activeLayerIndex);
        setLayerMap(nextMap);
        setLayers((prev) => recountLayerPixels(nextMap, prev));
        toast.success(
          `${usedSamPart ? "SAM đã chọn" : "Đã gán"} ${selectedCount.toLocaleString("vi-VN")} px vào "${targetLayer!.name}"`
        );
      }
    },
    [
      sourceRgba,
      fgMask,
      layerMap,
      imgSize,
      samBusy,
      activeTool,
      useAiSubject,
      ensureSamSession,
      wandTolerance,
      wandContiguous,
      useSamWand,
      activeLayerIndex,
      layers,
      pushSnapshot,
    ]
  );

  const handleBrushStroke = useCallback(
    (points: { x: number; y: number }[]) => {
      if (!fgMask || !layerMap || imgSize.width === 0 || points.length === 0) return;

      if (activeTool === "bg_erase" || activeTool === "bg_restore") {
        pushSnapshot();
        let curFg: Uint8Array = new Uint8Array(fgMask);
        let curMap: Int16Array = new Int16Array(layerMap);
        const mode = activeTool === "bg_erase" ? "erase" : "restore";
        for (const pt of points) {
          const res = applyBackgroundBrush(
            curFg,
            curMap,
            imgSize.width,
            imgSize.height,
            pt.x,
            pt.y,
            brushRadius,
            mode
          );
          curFg = res.fgMask;
          curMap = res.layerMap;
        }
        setFgMask(curFg);
        setLayerMap(curMap);
        setLayers((prev) => recountLayerPixels(curMap, prev));
        return;
      }

      const targetIdx = activeTool === "erase_to_body" ? 0 : activeLayerIndex;
      if (targetIdx < 0 || targetIdx >= layers.length) return;
      pushSnapshot();
      let nextMap: Int16Array = new Int16Array(layerMap);
      for (const pt of points) {
        nextMap = applyBrushToLayerMap(
          nextMap,
          fgMask,
          imgSize.width,
          imgSize.height,
          pt.x,
          pt.y,
          brushRadius,
          targetIdx
        );
      }
      setLayerMap(nextMap);
      setLayers((prev) => recountLayerPixels(nextMap, prev));
    },
    [fgMask, layerMap, imgSize, activeTool, activeLayerIndex, layers.length, brushRadius, pushSnapshot]
  );

  // Layer actions
  const handleAddLayer = () => {
    const newId = `layer-custom-${Date.now()}`;
    const newLayer: GarmentLayer = {
      id: newId,
      name: `Chi tiết #${layers.length + 1}`,
      role: "custom",
      locked: false,
      visible: true,
      previewColor: "#0F766E",
      originalLab: [50, 0, 0],
      pixelCount: 0,
    };
    setLayers((prev) => [...prev, newLayer]);
    setActiveLayerIndex(layers.length);
    toast.info(`Đã thêm "${newLayer.name}" — dùng Chọn 1 chạm hoặc Cọ để gán vùng.`);
  };

  const handleDetectPartsWithGroundedSam = async () => {
    const activeRgba = cleanSourceRgba ?? sourceRgba;
    if (!activeRgba || !fgMask || !layerMap || imgSize.width === 0 || imgSize.height === 0) {
      toast.warning("Vui lòng tải ảnh sản phẩm đã tách nền trước.");
      return;
    }

    setProcessing(true);
    setAiStatus({
      state: "loading",
      progress: 8,
      message: "Đang khởi tạo Grounding DINO ONNX + SlimSAM nhận diện Bo cổ, Bo tay, Logo, Mác áo...",
    });
    try {
      const whiteBg = renderGarmentOnWhiteDataUrl(
        activeRgba,
        fgMask,
        imgSize.width,
        imgSize.height,
        640
      );
      const res = await detectAndSegmentGarmentPartsWithAI(
        whiteBg.dataUrl || sourceDataUrl,
        fgMask,
        imgSize.width,
        imgSize.height,
        {
          existingSamSession: aiParseResult?.samSession ?? null,
          samSourceDataUrl: sourceDataUrl,
          detectorInputWidth: whiteBg.dataUrl ? whiteBg.width : imgSize.width,
          detectorInputHeight: whiteBg.dataUrl ? whiteBg.height : imgSize.height,
          rgba: activeRgba,
          onProgress: (pct, statusText) => {
            setAiStatus({ state: "loading", progress: pct, message: statusText });
          },
        }
      );

      if (res.samSession) {
        setAiParseResult((prev) =>
          prev
            ? { ...prev, samSession: res.samSession }
            : {
                width: imgSize.width,
                height: imgSize.height,
                upperMask: null,
                lowerMask: null,
                excludeHumanMask: null,
                rmbgAlphaMask: null,
                parserModelUsed: null,
                samSession: res.samSession,
                detectedLabels: [],
              }
        );
      }

      if (res.parts.length === 0) {
        setAiStatus({
          state: "ready",
          progress: 100,
          message: "Grounding DINO không thấy thêm Bo cổ / Bo tay / Logo / Mác áo rõ ràng — giữ nguyên layer hiện tại.",
        });
        toast.info("Không phát hiện thêm chi tiết Bo/Logo/Mác mới — anh có thể dùng SAM 1 chạm để chọn tay.");
        return;
      }

      pushSnapshot();
      const merged = mergeDetectedPartsIntoLayers(
        activeRgba,
        fgMask,
        layers,
        layerMap,
        res.parts
      );
      setLayers(merged.layers);
      setLayerMap(merged.layerMap);

      const roleNameMap: Record<"collar" | "cuff" | "logo" | "tag", string> = {
        collar: "Bo cổ",
        cuff: "Bo tay",
        logo: "Logo (đã khóa)",
        tag: "Mác áo (đã khóa)",
      };
      const foundLabels = merged.appliedRoles.map((r) => roleNameMap[r]).join(", ");
      const enginePrefix =
        res.engineUsed === "deterministic-fallback"
          ? "AI chế độ tiết kiệm RAM đã tách"
          : res.engineUsed === "owlv2"
            ? "AI OWLv2 + SlimSAM đã tách"
            : "AI Grounding DINO + SlimSAM đã tách";
      setAiStatus({
        state: "ready",
        progress: 100,
        message: `${enginePrefix}: ${foundLabels}`,
      });
      toast.success(
        res.engineUsed === "deterministic-fallback"
          ? `Đã tách (chế độ tiết kiệm RAM, không tràn WASM): ${foundLabels}!`
          : `AI đã tự nhận diện & tách: ${foundLabels}!`
      );
    } catch (err: unknown) {
      const detail = formatAiRuntimeError(err);
      console.warn("[StudioPhoiMau] Grounded-SAM part detection failed:", err);
      setAiStatus({
        state: "fallback",
        progress: 100,
        message: `Không chạy được Grounding DINO + SlimSAM (${detail}) — đang giữ nguyên layer hiện tại.`,
      });
      toast.error(`Không chạy được Grounding DINO + SlimSAM: ${detail}`);
    } finally {
      setProcessing(false);
    }
  };

  const handleDetectPartsWithOpenAiSemantic = async () => {
    const activeRgba = cleanSourceRgba ?? sourceRgba;
    if (!activeRgba || !fgMask || !layerMap || imgSize.width === 0 || imgSize.height === 0) {
      toast.warning("Vui lòng tải ảnh sản phẩm đã tách nền trước.");
      return;
    }

    const effectiveStyle = normalizePatternStyle(patternStyle, subjectMode);
    const styleLabel =
      GARMENT_PATTERN_STYLE_OPTIONS.find((o) => o.key === effectiveStyle)?.shortLabel ||
      (effectiveStyle === "quan_le" ? "Quần lẻ" : "Mẫu áo");

    setProcessing(true);
    setAiStatus({
      state: "loading",
      progress: 18,
      message: `Đang gửi ${styleLabel} lên AI OpenAI phân tách sắc nét từng chi tiết rập không cắt thừa...`,
    });

    try {
      const garmentPngUrl = renderGarmentTransparentDataUrl(
        activeRgba,
        fgMask,
        imgSize.width,
        imgSize.height,
        1200
      );
      if (!garmentPngUrl) {
        throw new Error("Không xuất được ảnh áo hiện tại.");
      }

      const res = await fetch("/api/v1/ai/segment-garment-parts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          imageBase64: garmentPngUrl,
          subject: subjectMode,
          patternStyle: effectiveStyle,
          width: imgSize.width,
          height: imgSize.height,
        }),
      });
      const data = (await res.json()) as SegmentGarmentPartsResponse;
      if (!res.ok || !data.ok || !data.maskDataUrl) {
        const msg = [data.error, data.hint].filter(Boolean).join(" — ");
        throw new Error(msg || "AI OpenAI chưa trả về bản đồ phân vùng rập.");
      }

      setAiStatus({
        state: "loading",
        progress: 78,
        message: "Đang căn khớp khung sản phẩm, lọc biên chống tràn & ép ranh giới màu thật (CIELAB)...",
      });

      const maskLoaded = await readDataUrlToRgba(data.maskDataUrl);
      const decoded = decodeAndAlignSemanticPartMap(
        activeRgba,
        fgMask,
        imgSize.width,
        imgSize.height,
        maskLoaded.rgba,
        maskLoaded.width,
        maskLoaded.height,
        subjectMode,
        effectiveStyle
      );

      pushSnapshot();
      setLayers(decoded.layers);
      setLayerMap(decoded.layerMap);
      setSemanticPartsMeta(decoded.partsMeta);
      setActiveLayerIndex(0);

      const partLabels = decoded.layers
        .slice(1)
        .map((l) => l.name.replace(/\s*\(AI\)/g, ""))
        .join(", ");
      const secText = data.durationMs ? ` · ${(data.durationMs / 1000).toFixed(1)}s` : "";

      setAiStatus({
        state: "ready",
        progress: 100,
        message: `AI OpenAI Semantic (${data.provider || "openai"}${secText}) đã tách ${decoded.layers.length} lớp rập sắc nét: ${partLabels || "Thân chính"} · Sẵn sàng phối màu hoặc chuyển sang Rập (.PLT).`,
      });
      toast.success(
        `AI OpenAI đã tách chuẩn ${decoded.layers.length} chi tiết rập (căn khớp biên màu thật)!`
      );
    } catch (err: unknown) {
      const detail = formatAiRuntimeError(err);
      console.warn("[StudioPhoiMau] OpenAI semantic part detection failed:", err);
      setAiStatus({
        state: "fallback",
        progress: 100,
        message: `Chưa tách được bằng AI OpenAI (${detail}) — giữ nguyên layer hiện tại.`,
      });
      toast.error(`AI OpenAI tách chi tiết lỗi: ${detail}`);
    } finally {
      setProcessing(false);
    }
  };

  const handleSendToPltPattern = () => {
    const activeRgba = cleanSourceRgba ?? sourceRgba;
    if (!activeRgba || !fgMask || !layerMap || imgSize.width === 0 || layers.length === 0) {
      toast.warning("Vui lòng tải ảnh & tách chi tiết áo trước khi chuyển sang Rập (.PLT).");
      return;
    }
    try {
      const previewUrl = renderGarmentOnWhiteDataUrl(
        activeRgba,
        fgMask,
        imgSize.width,
        imgSize.height,
        640
      ).dataUrl;
      const handoff = buildStudioToPltHandoff({
        layers,
        layerMap,
        fgMask,
        width: imgSize.width,
        height: imgSize.height,
        subjectMode,
        patternStyle,
        productCode: productCode || templateName || "STUDIO",
        garmentImageDataUrl: previewUrl || sourceDataUrl,
        assignments: activeColorway?.assignments,
        fabricLookup: (code) => {
          const sw = resolveAssignmentSwatch(code);
          if (!sw) return undefined;
          return { maVT: sw.maVT, maMoi: sw.maMoi, tenChuan: sw.tenChuan, hex: sw.hex };
        },
        semanticPartsMeta,
      });

      const handoffId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      const serialized = JSON.stringify(handoff);
      window.localStorage.setItem(STUDIO_TO_PLT_HANDOFF_KEY, serialized);
      window.localStorage.setItem(`${STUDIO_TO_PLT_HANDOFF_KEY}_${handoffId}`, serialized);
      const targetUrl = `/rap-so-do-plt/?from=studio&handoffId=${encodeURIComponent(handoffId)}`;
      const top = handoff.rankedMasters[0];
      const openedWin = window.open(targetUrl, "_blank");

      if (openedWin) {
        openedWin.focus();
        toast.success(
          top
            ? `Đã mở Tab mới Rập (.PLT) → Tự chọn "${top.shortLabel}" (${top.score}%) · Tab Studio vẫn được giữ nguyên!`
            : "Đã mở Tab mới Rập & Giác Sơ Đồ (.PLT) · Tab Studio vẫn được giữ nguyên!"
        );
      } else {
        toast.warning("Trình duyệt đang chặn tự mở tab mới — bấm nút bên cạnh để mở Tab Rập (.PLT)!", {
          duration: 10000,
          action: {
            label: "Mở Tab Rập (.PLT)",
            onClick: () => {
              window.open(targetUrl, "_blank");
            },
          },
        });
      }
    } catch (err: unknown) {
      toast.error(
        err instanceof Error
          ? err.message
          : "Không thể chuyển dữ liệu sang Rập & Giác Sơ Đồ (.PLT)."
      );
    }
  };

  const handleDeleteLayer = (idx: number) => {
    if (idx === 0 || !layerMap) {
      toast.warning("Không thể xóa Layer Thân & Tay (Vải chính).");
      return;
    }
    pushSnapshot();
    const removed = layers[idx];
    const nextMap = new Int16Array(layerMap);
    for (let i = 0; i < nextMap.length; i++) {
      if (nextMap[i] === idx) nextMap[i] = 0;
      else if (nextMap[i] > idx) nextMap[i] -= 1;
    }
    const nextLayers = recountLayerPixels(
      nextMap,
      layers.filter((_, i) => i !== idx)
    );
    setLayerMap(nextMap);
    setLayers(nextLayers);
    setActiveLayerIndex(Math.max(0, Math.min(activeLayerIndex, nextLayers.length - 1)));
    setColorways((prev) =>
      prev.map((cw) => {
        const nextAssign = { ...cw.assignments };
        delete nextAssign[removed.id];
        return { ...cw, assignments: nextAssign };
      })
    );
  };

  const handleAssignFabric = (swatch: StudioFabricSwatch) => {
    const activeLayer = layers[activeLayerIndex];
    if (!activeLayer) return;
    if (activeLayer.locked) {
      toast.warning(`"${activeLayer.name}" đang khóa giữ gốc — bấm mở khóa để đổi màu.`);
      return;
    }
    setColorways((prev) =>
      prev.map((cw, idx) => {
        if (idx !== activeColorwayIndex) return cw;
        const nextTitle =
          activeLayer.role === "body" ? swatch.tenChuan : cw.title;
        return {
          ...cw,
          title: nextTitle,
          assignments: {
            ...cw.assignments,
            [activeLayer.id]: swatch.maMoi,
          },
        };
      })
    );
  };

  const handleClearLayerAssignment = (layerId: string) => {
    setColorways((prev) =>
      prev.map((cw, idx) => {
        if (idx !== activeColorwayIndex) return cw;
        const nextAssign = { ...cw.assignments };
        delete nextAssign[layerId];
        return { ...cw, assignments: nextAssign };
      })
    );
  };

  const handleAutoPairContrasts = () => {
    if (layers.length === 0) return;
    const bodyLayer = layers[0];
    const accents = layers.filter((l, i) => i > 0 && !l.locked);

    const pickFirst = (codes: string[]) =>
      codes.find((c) => fabricByCode.has(c)) || fabricCatalog[0]?.maMoi || "VAI-01";

    const presets = [
      { title: "Trắng", body: pickFirst(["VAI-01", "VAI-27"]), accent: pickFirst(["VAI-12", "VAI-13"]) },
      { title: "Gừng 040", body: pickFirst(["VAI-04", "VAI-03"]), accent: pickFirst(["VAI-13", "VAI-12"]) },
      { title: "Đen CM 030", body: pickFirst(["VAI-13", "VAI-14"]), accent: pickFirst(["VAI-01", "VAI-03"]) },
      { title: "Xanh đá 08", body: pickFirst(["VAI-16", "VAI-11"]), accent: pickFirst(["VAI-12", "VAI-01"]) },
    ];

    setColorways(
      presets.map((p, idx) => {
        const assign: Record<string, string> = { [bodyLayer.id]: p.body };
        accents.forEach((a) => {
          assign[a.id] = p.accent;
        });
        return { id: `cw-${idx + 1}`, title: p.title, assignments: assign };
      })
    );
    toast.success("Đã tự gợi ý phối tương phản Bo/Sọc từ Kho Vải cho 4 áo!");
  };

  const handleMattingQualityChange = async (nextQuality: MattingQualityMode) => {
    setMattingQuality(nextQuality);
    if (!sourceRgba || imgSize.width === 0 || !removeBgEnabled || !useAiSubject) return;
    // Clear cached full-frame matte so the selected model re-runs on the full-context image
    const prevFull = fullFrameSegRef.current;
    const baseRgba = fullOriginalFrame?.rgba ?? sourceRgba;
    const baseWidth = fullOriginalFrame?.width ?? prevFull?.width ?? imgSize.width;
    const baseHeight = fullOriginalFrame?.height ?? prevFull?.height ?? imgSize.height;
    fullFrameSegRef.current = null;
    setProcessing(true);
    try {
      const actualModel = await runSegmentationPipeline(
        baseRgba,
        prevFull?.dataUrl ?? sourceDataUrl,
        baseWidth,
        baseHeight,
        {
          doRemoveBg: removeBgEnabled,
          useAi: useAiSubject,
          mode: subjectMode,
          tol: bgTolerance,
          clusters: maxClusters,
          quality: nextQuality,
          reuseAi: null,
        }
      );
      const modelLabel =
        actualModel === "birefnet"
          ? "AI BiRefNet Lite (MIT)"
          : actualModel === "ben2"
            ? "AI BEN2 Pro (2025)"
            : actualModel === "ormbg"
              ? "AI ORMBG Studio"
              : actualModel === "rmbg14"
                ? "AI RMBG 1.4"
                : nextQuality === "birefnet"
                  ? "AI BiRefNet Lite (MIT)"
                  : nextQuality === "pro"
                    ? "AI BEN2 Pro (2025)"
                    : "AI ORMBG Studio";
      toast.success(`Đã tách lại bằng ${modelLabel}!`);
    } finally {
      setProcessing(false);
    }
  };

  // Active canvas rendered pixels — uses decontaminated zero-halo RGB
  // Always guard buffer lengths against imgSize so transitioning between images never causes row-stride glitches
  const activeColorSourceRgba = cleanSourceRgba ?? sourceRgba;
  const renderedRgba = useMemo(() => {
    const expectedPixels = imgSize.width * imgSize.height;
    if (
      !activeColorSourceRgba ||
      !fgMask ||
      !layerMap ||
      expectedPixels <= 0 ||
      activeColorSourceRgba.length !== expectedPixels * 4 ||
      fgMask.length !== expectedPixels ||
      layerMap.length !== expectedPixels
    ) {
      return new Uint8ClampedArray(0);
    }
    const cw = colorways[activeColorwayIndex];
    const hexMap: Record<string, string | null> = {};
    if (cw) {
      for (const layer of layers) {
        hexMap[layer.id] = resolveAssignmentHex(cw.assignments[layer.id]) ?? null;
      }
    }
    return recolorGarment25D(
      activeColorSourceRgba,
      fgMask,
      layerMap,
      layers,
      hexMap,
      imgSize.width,
      imgSize.height,
      {
        shadingStrength,
        weave,
        weaveIntensity,
        // Keep transparent on the interactive editor canvas so white shirts always stand out clearly
        backgroundHex: null,
      }
    );
  }, [
    activeColorSourceRgba,
    fgMask,
    layerMap,
    layers,
    colorways,
    activeColorwayIndex,
    imgSize,
    shadingStrength,
    weave,
    weaveIntensity,
    resolveAssignmentHex,
  ]);

  // Synthesize seamless CLO 3D Back View template only when user views 3D or uses custom back photo
  const backViewTemplate = useMemo(() => {
    if (
      viewMode !== "3d" ||
      customBackPhoto ||
      !activeColorSourceRgba ||
      !fgMask ||
      !layerMap ||
      imgSize.width <= 0 ||
      imgSize.height <= 0 ||
      activeColorSourceRgba.length !== imgSize.width * imgSize.height * 4
    ) {
      return null;
    }
    return synthesizeBackViewTemplate(
      activeColorSourceRgba,
      fgMask,
      layerMap,
      layers,
      imgSize.width,
      imgSize.height
    );
  }, [viewMode, customBackPhoto, activeColorSourceRgba, fgMask, layerMap, layers, imgSize.width, imgSize.height]);

  const backRenderedRgba = useMemo(() => {
    if (customBackPhoto) return customBackPhoto.rgba;
    if (!backViewTemplate) return undefined;
    const cw = colorways[activeColorwayIndex];
    const hexMap: Record<string, string | null> = {};
    if (cw) {
      for (const layer of layers) {
        hexMap[layer.id] = resolveAssignmentHex(cw.assignments[layer.id]) ?? null;
      }
    }
    return recolorGarment25D(
      backViewTemplate.sourceRgba,
      backViewTemplate.fgMask,
      backViewTemplate.layerMap,
      layers,
      hexMap,
      backViewTemplate.width,
      backViewTemplate.height,
      {
        shadingStrength,
        weave,
        weaveIntensity,
        backgroundHex: null,
      }
    );
  }, [
    customBackPhoto,
    backViewTemplate,
    layers,
    colorways,
    activeColorwayIndex,
    shadingStrength,
    weave,
    weaveIntensity,
    resolveAssignmentHex,
  ]);

  const handleUploadBackPhoto = useCallback(async (file: File) => {
    if (!file.type.startsWith("image/")) {
      toast.error("Vui lòng chọn file ảnh Mặt Sau (PNG, JPG, WEBP).");
      return;
    }
    try {
      const loaded = await readImageToRgba(file);
      const extracted = extractStraightenedStudioMask(loaded.rgba, loaded.width, loaded.height);
      const count = loaded.width * loaded.height;
      const out = new Uint8ClampedArray(loaded.rgba);
      for (let i = 0; i < count; i++) {
        out[i * 4 + 3] = extracted.fgMask[i];
      }
      setCustomBackPhoto({
        rgba: out,
        width: loaded.width,
        height: loaded.height,
      });
      toast.success("Đã nạp ảnh Mặt Sau thật lên mô hình xoay 3D!");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Không tải được ảnh Mặt Sau.");
    }
  }, []);

  const originalBgComposite = useMemo(() => {
    const expectedPixels = imgSize.width * imgSize.height;
    if (
      !showOriginalBg ||
      !fullOriginalFrame ||
      expectedPixels <= 0 ||
      renderedRgba.length !== expectedPixels * 4 ||
      !fgMask ||
      fgMask.length !== expectedPixels
    ) {
      return null;
    }
    const rgba = compositeRecoloredGarmentOnOriginal(
      fullOriginalFrame.rgba,
      fullOriginalFrame.width,
      fullOriginalFrame.height,
      renderedRgba,
      fgMask,
      imgSize.width,
      imgSize.height,
      activeCropBox
    );
    return {
      width: fullOriginalFrame.width,
      height: fullOriginalFrame.height,
      rgba,
      fullOrigRgba: fullOriginalFrame.rgba,
      cropBox: activeCropBox,
    };
  }, [
    showOriginalBg,
    fullOriginalFrame,
    renderedRgba,
    fgMask,
    imgSize.width,
    imgSize.height,
    activeCropBox,
  ]);

  const originalBgFrameProp = useMemo(
    () =>
      fullOriginalFrame
        ? {
            rgba: fullOriginalFrame.rgba,
            width: fullOriginalFrame.width,
            height: fullOriginalFrame.height,
            cropBox: activeCropBox,
          }
        : null,
    [fullOriginalFrame, activeCropBox]
  );

  // Save / Load Master Template
  const handleSaveTemplateLocal = () => {
    if (!sourceDataUrl || !fgMask || !layerMap || imgSize.width === 0) {
      toast.warning("Chưa có ảnh phôi để lưu.");
      return;
    }
    const tpl: SavedTemplateMeta = {
      id: `tpl-${Date.now()}`,
      name: templateName.trim() || `Phôi ${productCode || "mới"}`,
      savedAt: new Date().toISOString(),
      width: imgSize.width,
      height: imgSize.height,
      layerCount: layers.length,
      sourceDataUrl,
      fgMaskRle: encodeRle(fgMask),
      layerMapRle: encodeRle(layerMap),
      layers: layers.map((l) => ({ ...l })),
    };

    try {
      const next = [tpl, ...savedTemplates].slice(0, 6);
      window.localStorage.setItem(MASTER_TEMPLATE_STORAGE_KEY, JSON.stringify(next));
      setSavedTemplates(next);
      toast.success(`Đã lưu phôi tách lớp "${tpl.name}"!`);
    } catch {
      // Fallback: download JSON when localStorage is full
      handleExportTemplateJson(tpl);
      toast.info("Bộ nhớ trình duyệt đầy — em đã tải file phôi `.json` về máy cho anh!");
    }
  };

  const handleExportTemplateJson = (override?: SavedTemplateMeta) => {
    if (!sourceDataUrl || !fgMask || !layerMap || imgSize.width === 0) return;
    const tpl: SavedTemplateMeta = override || {
      id: `tpl-${Date.now()}`,
      name: templateName.trim() || `Phôi ${productCode || "mới"}`,
      savedAt: new Date().toISOString(),
      width: imgSize.width,
      height: imgSize.height,
      layerCount: layers.length,
      sourceDataUrl,
      fgMaskRle: encodeRle(fgMask),
      layerMapRle: encodeRle(layerMap),
      layers: layers.map((l) => ({ ...l })),
    };
    const blob = new Blob([JSON.stringify(tpl)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `phoi-${(productCode || "ao").replace(/\s+/g, "-")}.mimin.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  const applySavedTemplate = async (tpl: SavedTemplateMeta) => {
    setProcessing(true);
    try {
      const loaded = await readDataUrlToRgba(tpl.sourceDataUrl);
      const len = loaded.width * loaded.height;
      setSourceRgba(loaded.rgba);
      setSourceDataUrl(tpl.sourceDataUrl);
      setImgSize({ width: loaded.width, height: loaded.height });
      setFullOriginalFrame({ rgba: loaded.rgba, width: loaded.width, height: loaded.height });
      setActiveCropBox(null);
      setShowOriginalBg(false);
      setFgMask(decodeRleUint8(tpl.fgMaskRle, len));
      setLayerMap(decodeRleInt16(tpl.layerMapRle, len));
      setLayers(tpl.layers);
      setActiveLayerIndex(0);
      setTemplateName(tpl.name);
      setShowTemplatesDrawer(false);
      toast.success(`Đã mở phôi "${tpl.name}"!`);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Không mở được phôi đã lưu.");
    } finally {
      setProcessing(false);
    }
  };

  const handleImportTemplateJson = async (file: File) => {
    try {
      const txt = await file.text();
      const tpl = JSON.parse(txt) as SavedTemplateMeta;
      if (!tpl.sourceDataUrl || !Array.isArray(tpl.fgMaskRle) || !Array.isArray(tpl.layers)) {
        throw new Error("File phôi không đúng định dạng MIMIN.");
      }
      await applySavedTemplate(tpl);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Không đọc được file phôi JSON.");
    }
  };

  const activeLayer = layers[activeLayerIndex];
  const activeColorway = colorways[activeColorwayIndex];
  const hasLoadedImage = Boolean(sourceRgba && fgMask && layerMap && imgSize.width > 0 && imgSize.height > 0);

  return (
    <div className="space-y-3 sm:space-y-4 animate-fade-in w-full max-w-full overflow-x-hidden pb-6 safe-padding-bottom">
      {/* Executive Header */}
      <div className="relative overflow-hidden rounded-2xl sm:rounded-3xl bg-gradient-to-r from-teal-950 via-teal-900 to-slate-900 text-white p-3.5 sm:p-5 md:p-6 shadow-sm border border-teal-800/60 flex flex-col md:flex-row md:items-center justify-between gap-3 sm:gap-4">
        <div className="absolute -right-16 -top-16 w-64 h-64 bg-cyan-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="relative z-10 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-cyan-500/20 text-cyan-200 border border-cyan-400/30">
              <Paintbrush className="w-3.5 h-3.5 text-cyan-300" />
              CÔNG CỤ NỘI BỘ · STUDIO 2.5D
            </span>
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-500/20 text-emerald-200 border border-emerald-400/30">
              {fabricCatalog.length} mã vải kho
            </span>
          </div>
          <h1 className="text-xl sm:text-2xl md:text-3xl font-black tracking-tight text-white">
            Studio Phối Màu Kho Vải
          </h1>
          <p className="text-slate-300 text-xs sm:text-sm max-w-3xl">
            Tách nền tự động, tách từng chi tiết (<b className="text-white">Thân, Bo cổ, Sọc vai, Logo</b>) giữ nguyên <b className="text-emerald-300">khối nếp vải 2.5D</b> thật của áo mẫu · Đổ thẳng màu từ <b className="text-white">Kho Vải MIMIN</b> · Xuất ảnh ghép <b className="text-white">4 màu PNG</b> &amp; file <b className="text-cyan-300">.SVG CorelDRAW</b>.
          </p>
        </div>

        <div className="relative z-10 grid grid-cols-2 sm:flex sm:items-center gap-2 w-full md:w-auto shrink-0">
          <button
            type="button"
            onClick={() => {
              setSyncingKho(true);
              void syncInventoryWithSupabase()
                .then(() => {
                  setInventory(getAllInventory());
                  toast.success("Đã đồng bộ tồn kho vải mới nhất!");
                })
                .finally(() => setSyncingKho(false));
            }}
            disabled={syncingKho}
            className="min-h-[40px] justify-center text-xs px-3 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white border border-white/25 font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncingKho ? "animate-spin" : ""}`} />
            <span>Đồng bộ kho</span>
          </button>
          <button
            type="button"
            onClick={() => setShowTemplatesDrawer((v) => !v)}
            className="min-h-[40px] justify-center text-xs px-3 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white border border-white/25 font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <FolderOpen className="w-3.5 h-3.5" />
            <span>Phôi đã lưu ({savedTemplates.length})</span>
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="col-span-2 sm:col-span-1 min-h-[40px] justify-center text-xs px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white font-bold inline-flex items-center gap-1.5 shadow-xs cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            <span>Tải ảnh áo mẫu</span>
          </button>
        </div>
      </div>

      {/* Hidden inputs */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleLoadFile(f);
          e.target.value = "";
        }}
      />
      <input
        ref={jsonInputRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleImportTemplateJson(f);
          e.target.value = "";
        }}
      />

      {/* Saved Templates Drawer */}
      {showTemplatesDrawer && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-3.5 sm:p-4 shadow-xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-200">
              Thư viện phôi áo đã tách lớp
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => jsonInputRef.current?.click()}
                className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" /> Nhập file `.json`
              </button>
              <button
                type="button"
                onClick={() => setShowTemplatesDrawer(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {savedTemplates.length === 0 ? (
            <div className="text-xs text-slate-400 py-4 text-center">
              Chưa có phôi nào được lưu. Tách xong 1 mẫu áo anh bấm <b>Lưu phôi</b> để lần sau mở ra đổi màu trong 10 giây.
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2.5">
              {savedTemplates.map((tpl) => (
                <div
                  key={tpl.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-700 p-2 bg-slate-50 dark:bg-slate-800/50 space-y-1.5"
                >
                  <button
                    type="button"
                    onClick={() => void applySavedTemplate(tpl)}
                    className="w-full aspect-square rounded-lg overflow-hidden bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 cursor-pointer block"
                  >
                    <img
                      src={tpl.sourceDataUrl}
                      alt={tpl.name}
                      className="w-full h-full object-contain"
                    />
                  </button>
                  <div className="text-[11px] font-bold truncate text-slate-800 dark:text-slate-100">
                    {tpl.name}
                  </div>
                  <div className="flex items-center justify-between text-[10px] text-slate-500">
                    <span>{tpl.layerCount} layer</span>
                    <button
                      type="button"
                      onClick={() => {
                        const next = savedTemplates.filter((x) => x.id !== tpl.id);
                        setSavedTemplates(next);
                        window.localStorage.setItem(MASTER_TEMPLATE_STORAGE_KEY, JSON.stringify(next));
                      }}
                      className="text-rose-500 hover:underline cursor-pointer"
                    >
                      Xóa
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Main Workspace Grid (luôn vào thẳng giao diện Studio ngay lập tức; khung tải ảnh nằm gọn bên trong khung Canvas) */}
      <>
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-3 sm:gap-4 items-start">
          {/* LEFT: Auto-Segmentation Bar + Interactive Canvas / Integrated Upload Frame */}
          <div className="xl:col-span-7 space-y-3 min-w-0">
            {/* Auto-Segmentation Bar + Garment Subject Focus Selector */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 p-3 space-y-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-black uppercase tracking-wide text-slate-500 dark:text-slate-400 mr-1">
                    Chủ thể tập trung:
                  </span>
                  {([
                    { key: "upper", label: "Chỉ Áo" },
                    { key: "lower", label: "Chỉ Quần" },
                    { key: "both", label: "Cả bộ (Áo + Quần)" },
                  ] as { key: GarmentSubjectMode; label: string }[]).map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      disabled={processing}
                      onClick={() => void handleSubjectModeChange(opt.key)}
                      className={`px-3 py-1.5 rounded-xl font-bold border transition cursor-pointer disabled:opacity-60 ${
                        subjectMode === opt.key
                          ? "bg-teal-700 text-white border-teal-700 shadow-xs"
                          : "bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-teal-400"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={processing || (!rawUploadedDataUrl && !sourceDataUrl)}
                    onClick={() => {
                      setStraightenAutoStart(false);
                      setShowStraightenModal(true);
                    }}
                    title="Bước 0 AI Virtual Try-Off: Dựng thẳng áo đối xứng (Ghost Mannequin / Treo móc / Flatlay) trên nền trong suốt trước khi tách chi tiết"
                    className="px-2.5 py-1.5 rounded-lg bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700 text-white border border-indigo-500/40 font-bold inline-flex items-center gap-1 shadow-xs cursor-pointer disabled:opacity-50"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Làm thẳng form Studio</span>
                  </button>
                  <button
                    type="button"
                    disabled={processing || !fgMask || layers.length === 0}
                    onClick={handleSendToPltPattern}
                    title="Pha 2: Tự động so sánh cấu trúc các chi tiết đã tách (cổ trụ/tròn, phối ngang, phối tay, màu Kho Vải) và mở tab Rập & Giác Sơ Đồ (.PLT) tự chọn đúng rập gốc + cắt cúp +0.7cm"
                    className="px-2.5 py-1.5 rounded-lg bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-700 hover:to-orange-700 text-white border border-amber-500/40 font-bold inline-flex items-center gap-1 shadow-xs cursor-pointer disabled:opacity-50"
                  >
                    <Scissors className="w-3.5 h-3.5" />
                    <span>Chuyển sang Rập (.PLT)</span>
                  </button>
                  {isStraightenedSource && rawUploadedDataUrl && (
                    <button
                      type="button"
                      disabled={processing}
                      onClick={() => void handleRestoreOriginalUploaded()}
                      title="Quay lại ảnh gốc tải lên ban đầu"
                      className="px-2.5 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/50 text-indigo-800 dark:text-indigo-200 border border-indigo-200 dark:border-indigo-800 font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Form chuẩn · Ảnh gốc</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleRerunSegment()}
                    disabled={processing || !hasLoadedImage}
                    className="px-2.5 py-1.5 rounded-lg bg-teal-50 hover:bg-teal-100 text-teal-800 border border-teal-200 font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                  >
                    {processing ? (
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5" />
                    )}
                    <span>Tách lại tự động</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>{hasLoadedImage ? "Đổi ảnh" : "Tải ảnh"}</span>
                  </button>
                </div>
              </div>

                <div className="flex flex-wrap items-center gap-x-3 gap-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <label className="inline-flex items-center gap-1.5 font-bold text-slate-700 dark:text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={removeBgEnabled}
                      onChange={(e) => setRemoveBgEnabled(e.target.checked)}
                      className="rounded accent-teal-600"
                    />
                    <span>Tách nền tự động</span>
                  </label>

                  {removeBgEnabled && (
                    <label
                      title="FASHN Human Parser B4 (18 lớp thời trang, 100% miễn phí trên trình duyệt — tự dự phòng SegFormer B2)"
                      className="inline-flex items-center gap-1.5 font-bold text-indigo-700 dark:text-indigo-300 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={useAiSubject}
                        onChange={(e) => setUseAiSubject(e.target.checked)}
                        className="rounded accent-indigo-600"
                      />
                      <span>AI nhận diện Áo/Quần</span>
                    </label>
                  )}

                  {removeBgEnabled && useAiSubject && (
                    <div className="inline-flex items-center p-0.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[10.5px]">
                      <button
                        type="button"
                        disabled={processing}
                        onClick={() => void handleMattingQualityChange("studio")}
                        title="Nhẹ ~42MB, nhanh, sắc nét chuẩn thương mại (tự fallback BiRefNet / RMBG 1.4 nếu cần)"
                        className={`px-2 py-1 rounded-lg font-bold transition cursor-pointer disabled:opacity-60 ${
                          mattingQuality === "studio"
                            ? "bg-white dark:bg-slate-900 text-teal-800 dark:text-teal-300 shadow-2xs"
                            : "text-slate-500 hover:text-slate-700"
                        }`}
                      >
                        Chuẩn Studio (ORMBG)
                      </button>
                      <button
                        type="button"
                        disabled={processing}
                        onClick={() => void handleMattingQualityChange("birefnet")}
                        title="ZhengPeng7/BiRefNet Lite (MIT · ~109MB fp16 WebGPU / ~214MB WASM) — cực nét bo cổ, bo tay & áo trắng trùng nền"
                        className={`px-2 py-1 rounded-lg font-bold transition cursor-pointer disabled:opacity-60 ${
                          mattingQuality === "birefnet"
                            ? "bg-emerald-600 text-white shadow-2xs"
                            : "text-slate-500 hover:text-emerald-700"
                        }`}
                      >
                        Sắc nét (BiRefNet)
                      </button>
                      <button
                        type="button"
                        disabled={processing}
                        onClick={() => void handleMattingQualityChange("pro")}
                        title="BEN2 Pro 2025 (~209MB fp16, tăng tốc WebGPU) — siêu nét cho viền khó & cổ polo tối"
                        className={`px-2 py-1 rounded-lg font-bold transition cursor-pointer disabled:opacity-60 ${
                          mattingQuality === "pro"
                            ? "bg-indigo-600 text-white shadow-2xs"
                            : "text-slate-500 hover:text-indigo-700"
                        }`}
                      >
                        Siêu nét Pro (BEN2)
                      </button>
                    </div>
                  )}

                  {removeBgEnabled && !useAiSubject && (
                    <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      <span>Ngưỡng nền:</span>
                      <input
                        type="range"
                        min={8}
                        max={48}
                        value={bgTolerance}
                        onChange={(e) => setBgTolerance(Number(e.target.value))}
                        className="w-20 accent-teal-600"
                      />
                      <span className="font-mono font-bold text-teal-700 w-5">{bgTolerance}</span>
                    </label>
                  )}

                  <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300 ml-auto">
                    <span>Số cụm:</span>
                    <select
                      value={maxClusters}
                      onChange={(e) => setMaxClusters(Number(e.target.value))}
                      className="px-1.5 py-1 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono font-bold"
                    >
                      {[2, 3, 4, 5, 6].map((n) => (
                        <option key={n} value={n}>
                          {n} lớp
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                {aiStatus.state !== "idle" && (
                  <div
                    className={`rounded-xl px-2.5 py-1.5 text-[11px] font-semibold border ${
                      aiStatus.state === "loading"
                        ? "bg-indigo-50 text-indigo-800 border-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-200 dark:border-indigo-800"
                        : aiStatus.state === "ready"
                          ? "bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-200 dark:border-emerald-800"
                          : "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-200 dark:border-amber-800"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span>{aiStatus.message}</span>
                      {aiStatus.state === "loading" && (
                        <span className="font-mono font-bold shrink-0">{aiStatus.progress}%</span>
                      )}
                    </div>
                    {aiStatus.state === "loading" && (
                      <div className="h-1.5 bg-indigo-200/70 rounded-full overflow-hidden mt-1">
                        <div
                          className="h-full bg-indigo-600 transition-all duration-300"
                          style={{ width: `${Math.max(5, aiStatus.progress)}%` }}
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>

              {hasLoadedImage && sourceRgba && fgMask && layerMap ? (
                <StudioCanvasEditor
                  width={imgSize.width}
                  height={imgSize.height}
                  sourceRgba={sourceRgba}
                  renderedRgba={renderedRgba}
                  layerMap={layerMap}
                  layers={layers}
                  activeLayerIndex={activeLayerIndex}
                  highlightedLayerIndex={hoveredSidebarLayerIndex}
                  activeTool={activeTool}
                  onToolChange={setActiveTool}
                  wandTolerance={wandTolerance}
                  onWandToleranceChange={setWandTolerance}
                  wandContiguous={wandContiguous}
                  onWandContiguousChange={setWandContiguous}
                  brushRadius={brushRadius}
                  onBrushRadiusChange={setBrushRadius}
                  showOriginal={showOriginal}
                  onShowOriginalChange={setShowOriginal}
                  showLayerOutline={showLayerOutline}
                  onShowLayerOutlineChange={setShowLayerOutline}
                  transparentPreview={true}
                  canUndo={undoStack.length > 0}
                  canRedo={redoStack.length > 0}
                  onUndo={handleUndo}
                  onRedo={handleRedo}
                  onCanvasClick={(x, y) => {
                    void handleCanvasClick(x, y);
                  }}
                  onBrushStroke={handleBrushStroke}
                  samAvailable={useAiSubject && Boolean(sourceDataUrl)}
                  samBusy={samBusy}
                  useSamWand={useSamWand}
                  onUseSamWandChange={setUseSamWand}
                  samUserPoints={userSamPoints}
                  onClearSamUserPoints={handleClearSamUserPoints}
                  viewMode={viewMode}
                  onViewModeChange={setViewMode}
                  showOriginalBg={showOriginalBg}
                  onShowOriginalBgChange={setShowOriginalBg}
                  originalBgComposite={originalBgComposite}
                  backWidth={customBackPhoto?.width ?? backViewTemplate?.width}
                  backHeight={customBackPhoto?.height ?? backViewTemplate?.height}
                  backRenderedRgba={backRenderedRgba}
                  hasCustomBackPhoto={Boolean(customBackPhoto)}
                  onUploadBackPhoto={(file) => {
                    void handleUploadBackPhoto(file);
                  }}
                  onClearCustomBackPhoto={() => {
                    setCustomBackPhoto(null);
                    toast.info("Đã chuyển lại Mặt Sau tự động đồng bộ Kho Vải.");
                  }}
                />
              ) : (
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={handleDrop}
                  onClick={() => fileInputRef.current?.click()}
                  className={`rounded-2xl border-2 border-dashed min-h-[440px] sm:min-h-[520px] p-6 sm:p-10 flex flex-col items-center justify-center text-center cursor-pointer transition bg-white/95 dark:bg-slate-900/95 space-y-4 shadow-xs ${
                    isDragging
                      ? "border-teal-500 bg-teal-50/70 dark:bg-teal-950/30"
                      : "border-slate-300 dark:border-slate-700 hover:border-teal-500"
                  }`}
                >
                  <div className="w-14 h-14 rounded-2xl bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800 flex items-center justify-center text-teal-600">
                    {processing ? (
                      <RefreshCw className="w-7 h-7 animate-spin" />
                    ) : (
                      <Upload className="w-7 h-7" />
                    )}
                  </div>
                  <div className="space-y-1.5">
                    <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white">
                      {processing
                        ? "Đang tách nền & phân tích từng chi tiết áo..."
                        : "Thả ảnh áo mẫu vào đây, bấm để chọn file, hoặc dán Ctrl+V"}
                    </h2>
                    <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                      Hỗ trợ JPG / PNG / WEBP · Chọn sẵn <b>Loại rập</b> &amp; màu <b>Kho Vải</b> bên phải, tải ảnh lên là hệ thống tự tách nền và phân lớp ngay trong khung này.
                    </p>
                  </div>
                  <div className="flex flex-wrap justify-center gap-1.5 text-[11px] font-bold">
                    <span className="px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-800 border border-indigo-200">
                      0. Làm thẳng form (tùy chọn)
                    </span>
                    <span className="px-2.5 py-1 rounded-full bg-teal-50 text-teal-800 border border-teal-200">
                      1. Tách nền nét
                    </span>
                    <span className="px-2.5 py-1 rounded-full bg-sky-50 text-sky-800 border border-sky-200">
                      2. Tách Layer rập
                    </span>
                    <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200">
                      3. Phối Kho Vải + Xoay 3D
                    </span>
                  </div>
                  <label
                    onClick={(e) => e.stopPropagation()}
                    className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-indigo-50/90 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 text-[11.5px] font-bold text-indigo-800 dark:text-indigo-200 cursor-pointer hover:bg-indigo-100/80"
                  >
                    <input
                      type="checkbox"
                      checked={autoOpenStraightenOnUpload}
                      onChange={(e) => setAutoOpenStraightenOnUpload(e.target.checked)}
                      className="rounded accent-indigo-600"
                    />
                    <Sparkles className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                    <span>Tự động mở bước Làm thẳng form chuẩn Studio sau khi tải ảnh</span>
                  </label>
                </div>
              )}

              {/* Save Master Template Strip */}
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 p-3 flex flex-col sm:flex-row sm:items-center gap-2">
                <input
                  type="text"
                  value={templateName}
                  onChange={(e) => setTemplateName(e.target.value)}
                  placeholder="Tên phôi tách lớp (VD: Áo sọc vai LIONPRO 07)"
                  className="flex-1 min-h-[38px] px-3 py-1.5 rounded-xl text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                />
                <div className="grid grid-cols-2 sm:flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={!hasLoadedImage}
                    onClick={handleSaveTemplateLocal}
                    className="min-h-[38px] justify-center px-3 py-1.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>Lưu phôi</span>
                  </button>
                  <button
                    type="button"
                    disabled={!hasLoadedImage}
                    onClick={() => handleExportTemplateJson()}
                    className="min-h-[38px] justify-center px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Tải .JSON</span>
                  </button>
                </div>
              </div>
            </div>

            {/* RIGHT: Layers Panel + Shading/Weave + Kho Vải Picker */}
            <div className="xl:col-span-5 space-y-3 min-w-0">
              {/* 1. Layer Manager */}
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 p-3.5 space-y-2.5 shadow-xs">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <h2 className="text-xs font-black uppercase tracking-wider text-slate-800 dark:text-white flex items-center gap-1.5">
                    <Layers className="w-4 h-4 text-teal-600" />
                    <span>Chi tiết Layer ({layers.length})</span>
                  </h2>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={processing || !fgMask}
                      onClick={() => void handleDetectPartsWithOpenAiSemantic()}
                      title="Pha 1 AI OpenAI Semantic Color Map + Căn khớp biên CIELAB: tách chuẩn từng chi tiết rập (Bo cổ, Trụ nút, Mảng phối vai/tay, Dây vai, Bo tay, Sọc ngực, Logo/Mạc cổ) kể cả khi nhiều chi tiết cùng màu đen"
                      className="px-2.5 py-1 rounded-lg bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700 text-white border border-indigo-500/40 text-[11px] font-bold inline-flex items-center gap-1 shadow-xs cursor-pointer disabled:opacity-50"
                    >
                      <Sparkles className="w-3.5 h-3.5" /> AI OpenAI Tách Rập
                    </button>
                    <button
                      type="button"
                      disabled={processing || !fgMask}
                      onClick={() => void handleDetectPartsWithGroundedSam()}
                      title="Bản dự phòng miễn phí trên trình duyệt (Grounding DINO + SlimSAM)"
                      className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <ScanSearch className="w-3 h-3" /> DINO (0đ)
                    </button>
                    <button
                      type="button"
                      onClick={handleAddLayer}
                      className="px-2.5 py-1 rounded-lg bg-teal-50 hover:bg-teal-100 text-teal-800 border border-teal-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" /> Thêm
                    </button>
                  </div>
                </div>

                {/* Form Pattern Style Selector for OpenAI Tách Rập & PLT Matching */}
                <div className="rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200/80 dark:border-indigo-800/70 p-2 space-y-1.5">
                  <div className="flex items-center justify-between text-[10.5px] font-bold text-indigo-900 dark:text-indigo-200">
                    <span>Loại rập mẫu cho OpenAI tách chi tiết nét:</span>
                    <span className="font-mono text-indigo-600 dark:text-indigo-300">
                      {GARMENT_PATTERN_STYLE_OPTIONS.find((o) => o.key === patternStyle)?.shortLabel || "Quần lẻ"}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1">
                    {GARMENT_PATTERN_STYLE_OPTIONS.map((opt) => (
                      <button
                        key={opt.key}
                        type="button"
                        disabled={processing}
                        title={opt.desc}
                        onClick={() => void handlePatternStyleChange(opt.key)}
                        className={`px-2 py-1.5 rounded-lg text-[10.5px] font-bold border transition cursor-pointer disabled:opacity-50 truncate ${
                          patternStyle === opt.key
                            ? "bg-indigo-600 text-white border-indigo-600 shadow-2xs"
                            : "bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-indigo-400"
                        }`}
                      >
                        {opt.shortLabel}
                      </button>
                    ))}
                  </div>
                </div>

                {activeTool === "pick" && (
                  <div className="rounded-xl bg-cyan-50 dark:bg-cyan-950/35 border border-cyan-200 dark:border-cyan-800 px-2.5 py-1.5 text-[11px] font-semibold text-cyan-900 dark:text-cyan-200">
                    Rê chuột lên tên layer để sáng vùng tương ứng · Hoặc bấm trực tiếp trên áo để chọn &amp; đổ màu Kho Vải.
                  </div>
                )}

                <div className="space-y-1.5 max-h-[260px] overflow-y-auto pr-0.5">
                  {layers.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-700 p-3 text-center text-[11px] text-slate-400">
                      Chưa có ảnh mẫu — tải ảnh vào khung bên trái để hệ thống tự tách Layer hoặc bấm <b>AI OpenAI Tách Rập</b>.
                    </div>
                  ) : layers.map((layer, idx) => {
                    const isSelected = idx === activeLayerIndex;
                    const assignedCode = activeColorway?.assignments[layer.id];
                    const assignedSw = resolveAssignmentSwatch(assignedCode);
                    const assignedHex = resolveAssignmentHex(assignedCode) || layer.previewColor;

                    return (
                      <div
                        key={layer.id}
                        onClick={() => setActiveLayerIndex(idx)}
                        onMouseEnter={() => setHoveredSidebarLayerIndex(idx)}
                        onMouseLeave={() => setHoveredSidebarLayerIndex(null)}
                        className={`rounded-xl border p-2 flex items-center gap-2 transition cursor-pointer ${
                          isSelected
                            ? "border-teal-600 bg-teal-50/70 dark:bg-teal-950/30"
                            : "border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/40 hover:border-cyan-400"
                        }`}
                      >
                        <span
                          className="w-7 h-7 rounded-lg border border-black/15 shrink-0 shadow-2xs"
                          style={{ backgroundColor: layer.locked ? layer.previewColor : assignedHex }}
                          title={`Màu hiện tại: ${assignedHex}`}
                        />
                        <div className="flex-1 min-w-0">
                          <input
                            type="text"
                            value={layer.name}
                            onClick={(e) => e.stopPropagation()}
                            onChange={(e) =>
                              setLayers((prev) =>
                                prev.map((l, i) => (i === idx ? { ...l, name: e.target.value } : l))
                              )
                            }
                            className="w-full bg-transparent text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:bg-white dark:focus:bg-slate-900 rounded px-1 -ml-1"
                          />
                          <div className="text-[10px] text-slate-500 flex items-center gap-1.5 truncate">
                            <span className="font-mono">
                              {Math.round(layer.pixelCount / 100) / 10}k px
                            </span>
                            {layer.locked ? (
                              <span className="text-amber-700 font-bold">· Khóa giữ gốc</span>
                            ) : assignedSw ? (
                              <span className="text-teal-700 dark:text-teal-300 font-bold truncate">
                                · {assignedSw.maMoi} {assignedSw.tenChuan}
                              </span>
                            ) : (
                              <span>· Giữ màu gốc</span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                          {assignedCode && !layer.locked && (
                            <button
                              type="button"
                              onClick={() => handleClearLayerAssignment(layer.id)}
                              title="Bỏ đổi màu (quay về gốc)"
                              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-white cursor-pointer"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              setLayers((prev) =>
                                prev.map((l, i) => (i === idx ? { ...l, locked: !l.locked } : l))
                              )
                            }
                            title={layer.locked ? "Mở khóa để đổi màu" : "Khóa giữ nguyên màu gốc (VD: Logo/Mạc)"}
                            className={`p-1.5 rounded-lg cursor-pointer ${
                              layer.locked
                                ? "bg-amber-100 text-amber-800"
                                : "text-slate-400 hover:bg-white hover:text-slate-700"
                            }`}
                          >
                            {layer.locked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setLayers((prev) =>
                                prev.map((l, i) => (i === idx ? { ...l, visible: !l.visible } : l))
                              )
                            }
                            title={layer.visible ? "Ẩn layer" : "Hiện layer"}
                            className="p-1.5 rounded-lg text-slate-400 hover:bg-white hover:text-slate-700 cursor-pointer"
                          >
                            {layer.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5 text-rose-500" />}
                          </button>
                          {idx > 0 && (
                            <button
                              type="button"
                              onClick={() => handleDeleteLayer(idx)}
                              title="Xóa layer (trả vùng về Thân & Tay)"
                              className="p-1.5 rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* 2.5D Shading & Fabric Weave */}
                <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 space-y-2 text-[11px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-600 dark:text-slate-300 inline-flex items-center gap-1">
                      <SlidersHorizontal className="w-3.5 h-3.5 text-teal-600" />
                      Giữ nếp vải &amp; ánh sáng 2.5D
                    </span>
                    <span className="font-mono font-black text-teal-700">
                      {Math.round(shadingStrength * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.5}
                    max={1.3}
                    step={0.05}
                    value={shadingStrength}
                    onChange={(e) => setShadingStrength(Number(e.target.value))}
                    className="w-full accent-teal-600"
                  />

                  <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1">
                    <span className="font-bold text-slate-600 dark:text-slate-300">Vân vải:</span>
                    <div className="flex flex-wrap gap-1">
                      {WEAVE_OPTIONS.map((w) => (
                        <button
                          key={w.key}
                          type="button"
                          onClick={() => setWeave(w.key)}
                          className={`px-2 py-1 rounded-lg font-bold border text-[10.5px] cursor-pointer ${
                            weave === w.key
                              ? "bg-teal-700 text-white border-teal-700"
                              : "bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700"
                          }`}
                        >
                          {w.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  {weave !== "none" && (
                    <input
                      type="range"
                      min={0.1}
                      max={1}
                      step={0.05}
                      value={weaveIntensity}
                      onChange={(e) => setWeaveIntensity(Number(e.target.value))}
                      className="w-full accent-teal-600"
                    />
                  )}
                </div>
              </div>

              {/* 2. Kho Vải MIMIN ERP Color Picker */}
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 p-3.5 space-y-2.5 shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-black uppercase tracking-wider text-slate-800 dark:text-white flex items-center gap-1.5">
                    <Paintbrush className="w-4 h-4 text-emerald-600" />
                    <span>
                      Kho Vải →{" "}
                      <span className="text-teal-700 dark:text-teal-300">
                        {activeLayer?.name || "Layer"}
                      </span>
                    </span>
                  </div>
                  <span className="text-[10.5px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                    Đang chỉnh: Áo {activeColorwayIndex + 1}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={fabricSearch}
                      onChange={(e) => setFabricSearch(e.target.value)}
                      placeholder="Tìm mã VAI-08, Rêu, Gừng, Xanh đá..."
                      className="w-full min-h-[36px] pl-8 pr-7 py-1.5 rounded-xl text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                    />
                    {fabricSearch && (
                      <button
                        type="button"
                        onClick={() => setFabricSearch("")}
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setOnlyInStock((v) => !v)}
                    className={`min-h-[36px] px-2.5 rounded-xl text-[11px] font-bold border shrink-0 cursor-pointer ${
                      onlyInStock
                        ? "bg-emerald-600 text-white border-emerald-600"
                        : "bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700"
                    }`}
                  >
                    Còn tồn
                  </button>
                </div>

                {/* Inline Hex Calibrator */}
                {editingHexCode && (() => {
                  const target = fabricCatalog.find((x) => x.maMoi === editingHexCode);
                  if (!target) return null;
                  return (
                    <div className="rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 p-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2">
                        <input
                          type="color"
                          value={target.hex}
                          onChange={(e) => {
                            const next = saveCustomFabricHexOverride(target.maMoi, e.target.value);
                            setCustomHexMap(next);
                          }}
                          className="w-8 h-8 rounded cursor-pointer border border-slate-300"
                        />
                        <div>
                          <div className="font-bold text-slate-800 dark:text-white">
                            Hiệu chuẩn màu {target.maMoi}
                          </div>
                          <div className="text-[10px] font-mono text-slate-500">
                            {target.tenChuan} · {target.hex}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {target.isCustomHex && (
                          <button
                            type="button"
                            onClick={() => {
                              const next = saveCustomFabricHexOverride(target.maMoi, null);
                              setCustomHexMap(next);
                              toast.info(`Đã đặt lại màu mặc định cho ${target.maMoi}`);
                            }}
                            className="px-2 py-1 rounded-lg bg-white border border-slate-300 text-[10.5px] font-bold cursor-pointer"
                          >
                            Mặc định
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setEditingHexCode(null)}
                          className="px-2 py-1 rounded-lg bg-teal-700 text-white text-[10.5px] font-bold cursor-pointer"
                        >
                          Xong
                        </button>
                      </div>
                    </div>
                  );
                })()}

                {/* Fabric Swatch Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-[340px] overflow-y-auto pr-0.5">
                  {filteredFabrics.length === 0 ? (
                    <div className="col-span-full py-6 text-center text-xs text-slate-400">
                      Không tìm thấy mã vải phù hợp.
                    </div>
                  ) : (
                    filteredFabrics.map((sw) => {
                      const isAssigned =
                        activeLayer &&
                        activeColorway?.assignments[activeLayer.id]?.toUpperCase() ===
                          sw.maMoi.toUpperCase();
                      return (
                        <div
                          key={sw.id}
                          onClick={() => handleAssignFabric(sw)}
                          className={`group rounded-xl border p-1.5 cursor-pointer transition space-y-1 relative ${
                            isAssigned
                              ? "border-teal-600 ring-2 ring-teal-500/20 bg-teal-50/70 dark:bg-teal-950/35"
                              : "border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/40 hover:border-teal-400"
                          }`}
                        >
                          <div className="flex items-center gap-1.5">
                            <div
                              className="w-8 h-8 rounded-lg border border-black/15 shrink-0 relative overflow-hidden"
                              style={{ backgroundColor: sw.hex }}
                            >
                              {isAssigned && (
                                <span className="absolute inset-0 bg-black/25 flex items-center justify-center text-white">
                                  <Check className="w-4 h-4 stroke-[3]" />
                                </span>
                              )}
                            </div>
                            <img
                              src={sw.swatchUrl}
                              alt={sw.tenChuan}
                              loading="lazy"
                              onError={(e) => {
                                e.currentTarget.style.display = "none";
                              }}
                              className="w-8 h-8 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                            />
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setEditingHexCode(editingHexCode === sw.maMoi ? null : sw.maMoi);
                              }}
                              title="Hiệu chuẩn mã màu Hex cho mã vải này"
                              className="ml-auto p-1 rounded text-[10px] font-mono text-slate-400 hover:text-teal-700 hover:bg-white cursor-pointer"
                            >
                              Hex
                            </button>
                          </div>
                          <div className="leading-tight">
                            <div className="text-[11px] font-black text-slate-800 dark:text-slate-100 truncate">
                              {sw.tenChuan}
                            </div>
                            <div className="flex items-center justify-between gap-1 text-[10px] font-mono mt-0.5">
                              <span className="text-slate-500 font-bold">{sw.maMoi}</span>
                              <span
                                className={
                                  sw.tonKho > 0
                                    ? "text-emerald-700 dark:text-emerald-400 font-bold"
                                    : "text-slate-400"
                                }
                              >
                                {sw.tonKho > 0 ? `${sw.tonKho}kg` : "0kg"}
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* 4-Colorway Studio Catalog & SVG CorelDRAW Export */}
          {hasLoadedImage && fgMask && layerMap && (activeColorSourceRgba ?? sourceRgba) && (
            <FourColorwayStudioPanel
              width={imgSize.width}
              height={imgSize.height}
              sourceRgba={(activeColorSourceRgba ?? sourceRgba)!}
              fgMask={fgMask}
              layerMap={layerMap}
              layers={layers}
              fabricCatalog={fabricCatalog}
              colorways={colorways}
              activeColorwayIndex={activeColorwayIndex}
              onSelectColorway={setActiveColorwayIndex}
              onUpdateColorwayTitle={(idx, title) =>
                setColorways((prev) =>
                  prev.map((cw, i) => (i === idx ? { ...cw, title } : cw))
                )
              }
              onAutoPairContrasts={handleAutoPairContrasts}
              shadingStrength={shadingStrength}
              weave={weave}
              weaveIntensity={weaveIntensity}
              productCode={productCode}
              onProductCodeChange={setProductCode}
              brandName={brandName}
              onBrandNameChange={setBrandName}
              exportBg={exportBg}
              onExportBgChange={setExportBg}
              originalBgFrame={originalBgFrameProp}
              resolveAssignmentHex={resolveAssignmentHex}
              resolveAssignmentSwatch={resolveAssignmentSwatch}
            />
          )}
        </>

      <GarmentStraightenModal
        open={showStraightenModal}
        originalDataUrl={rawUploadedDataUrl || sourceDataUrl}
        subjectMode={subjectMode}
        initialStyle={straightenStyle}
        autoStart={straightenAutoStart}
        onClose={() => setShowStraightenModal(false)}
        onApply={handleApplyStraightenedImage}
      />
    </div>
  );
}
