/**
 * Adapter tích hợp lõi giác sơ đồ mã nguồn mở JeroenGar/sparrow (jagua-rs 2.0.0)
 * biên dịch sang WebAssembly (single-threaded, 100% client-side Static Export safe).
 *
 * Khi file `/wasm/sparrow/sparrow_wasm_bg.wasm` chưa được build hoặc thiết bị không hỗ trợ,
 * adapter trả `null` an toàn để Worker tự động fallback về lõi JS (`autoNestMarker`).
 */

import {
  ALLOWED_NESTING_ROTATIONS,
  HPGL_UNITS_PER_CM,
  computeBBox,
  exportMarkerToPlt,
  isAuxiliaryStripPiece,
  type AutoNestOptions,
  type FabricColorGroup,
  type MarkerProductSummaryItem,
  type NestRotation,
  type NestedMarkerResult,
  type NestingPieceInput,
  type PlacedMarkerPiece,
  type PltPiece,
  type Point2D,
} from "./plt-pattern-engine";

export type NestingEngineMode = "sparrow-wasm" | "js-fast";

export interface SparrowWasmPlacement {
  item_id: number;
  x: number;
  y: number;
  rotation_deg: number;
  reflected?: boolean;
}

export interface SparrowWasmSolveResult {
  strip_width: number;
  density: number;
  utilization_pct: number;
  placements: SparrowWasmPlacement[];
}

export interface SparrowInstanceItem {
  id: number;
  demand: number;
  orientation: {
    rotation: {
      mode: "discrete";
      angles: number[];
    };
  };
  shape: {
    type: "simple_polygon";
    data: [number, number][];
  };
}

export interface SparrowExtSPInstance {
  name: string;
  strip_height: number;
  min_item_separation?: number;
  items: SparrowInstanceItem[];
}

export interface SparrowWasmModule {
  default: (moduleOrPath?: string | URL | Response | BufferSource | WebAssembly.Module) => Promise<unknown>;
  solve_strip_packing_json: (
    instanceJson: string,
    exploreSecs: number,
    compressSecs: number,
    seed: bigint,
    earlyTermination: boolean
  ) => string;
  sparrow_wasm_version?: () => string;
}

export interface SparrowItemMeta {
  piece: PltPiece;
  colorGroup: FabricColorGroup;
  bundlePool: string[];
  allowedRotations: NestRotation[];
}

const HEADER_LEFT_MARGIN_UNITS = 1400;
const BOTTOM_MARGIN_UNITS = 160;
const DEFAULT_WASM_DIR = "/wasm/sparrow";

let cachedWasmModule: SparrowWasmModule | null | undefined = undefined;
let loadingPromise: Promise<SparrowWasmModule | null> | null = null;

function polygonSignedArea2D(pts: [number, number][]): number {
  let sum = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    sum += a[0] * b[1] - b[0] * a[1];
  }
  return sum / 2;
}

function distPt(a: [number, number], b: [number, number]): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

function pointToSegmentDist(
  p: [number, number],
  a: [number, number],
  b: [number, number]
): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-10) return distPt(p, a);
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / lenSq));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

/**
 * Chuẩn hóa đa giác HPGL (400 units/cm) sang đơn vị cm sạch cho jagua-rs 2.0.0:
 * - Bỏ điểm trùng liên tiếp (< 0.02 cm)
 * - Bỏ đỉnh cuối nếu trùng đỉnh đầu
 * - Đảm bảo chiều dương ngược kim đồng hồ (CCW: signedArea > 0)
 * - Bỏ đỉnh thẳng hàng dư thừa (< 0.005 cm) để giảm đỉnh & tăng tốc va chạm
 */
export function sanitizePolygonForSparrow(polyUnits: Point2D[]): [number, number][] {
  if (!polyUnits || polyUnits.length < 3) return [];

  const raw: [number, number][] = [];
  for (const pt of polyUnits) {
    const p: [number, number] = [
      Math.round((pt.x / HPGL_UNITS_PER_CM) * 1000) / 1000,
      Math.round((pt.y / HPGL_UNITS_PER_CM) * 1000) / 1000,
    ];
    if (raw.length === 0 || distPt(p, raw[raw.length - 1]) >= 0.02) {
      raw.push(p);
    }
  }

  // Bỏ điểm cuối nếu đóng vòng trùng điểm đầu
  while (raw.length > 3 && distPt(raw[raw.length - 1], raw[0]) < 0.02) {
    raw.pop();
  }

  if (raw.length < 3) return [];

  // Loại bỏ đỉnh thẳng hàng dư thừa
  const cleaned: [number, number][] = [];
  const n = raw.length;
  for (let i = 0; i < n; i++) {
    const prev = raw[(i - 1 + n) % n];
    const curr = raw[i];
    const next = raw[(i + 1) % n];
    if (n <= 4 || pointToSegmentDist(curr, prev, next) >= 0.005) {
      cleaned.push(curr);
    }
  }

  const pts = cleaned.length >= 3 ? cleaned : raw;

  // Đảm bảo chiều dương CCW theo chuẩn simple_polygon của jagua-rs
  if (polygonSignedArea2D(pts) < 0) {
    pts.reverse();
  }

  return pts;
}

export function resolveAllowedRotationsForPiece(
  piece: PltPiece,
  options: Pick<AutoNestOptions, "allowedRotations" | "allowAux90Deg" | "allowSleeve90Deg">
): NestRotation[] {
  const base = options.allowedRotations
    ? [...options.allowedRotations]
    : [...ALLOWED_NESTING_ROTATIONS];

  const allow90 =
    (Boolean(options.allowAux90Deg) && isAuxiliaryStripPiece(piece)) ||
    (Boolean(options.allowSleeve90Deg) && piece.category === "tay");

  if (!allow90) return base;

  const set = new Set<NestRotation>(base);
  set.add(0);
  set.add(90);
  set.add(180);
  set.add(270);
  return Array.from(set).sort((a, b) => a - b) as NestRotation[];
}

/**
 * Xây dựng dữ liệu JSON `ExtSPInstance` của jagua-rs 2.0.0 từ danh sách mảnh đặt bàn.
 * Gom các mảnh giống nhau (cùng `piece.id` + `colorGroup` + `allowedRotations`) thành 1 item kèm tổng `demand`.
 */
export function buildSparrowInstanceJson(
  items: NestingPieceInput[],
  options: AutoNestOptions
): {
  instance: SparrowExtSPInstance;
  json: string;
  itemLookup: Map<number, SparrowItemMeta>;
} {
  const netWidthCm = Math.max(20, (options.fabricWidthCm || 182) - 1.6);
  const gapCm = Math.max(0, (options.gapMm ?? 0) / 10);

  const keyToId = new Map<string, number>();
  const instanceItems: SparrowInstanceItem[] = [];
  const itemLookup = new Map<number, SparrowItemMeta>();
  let nextId = 0;

  for (const input of items) {
    const qty = Math.max(0, Math.round(Number(input.quantity) || 0));
    if (qty <= 0) continue;

    const polyCm = sanitizePolygonForSparrow(input.templatePiece.polygon);
    if (polyCm.length < 3) continue;

    const rots = resolveAllowedRotationsForPiece(input.templatePiece, options);
    const key = `${input.templatePiece.id}::${input.colorGroup}::${rots.join(",")}`;

    // Tạo mã bó duy nhất giống autoNestMarker
    const bundlePrefix = (input.templatePiece.bundleCode || input.templatePiece.pieceName || "P")
      .replace(/\s+/g, "")
      .slice(0, 8);
    const newBundles: string[] = [];
    for (let k = 0; k < qty; k++) {
      newBundles.push(`${bundlePrefix}-${k + 1}`);
    }

    const existingId = keyToId.get(key);
    if (existingId !== undefined) {
      instanceItems[existingId].demand += qty;
      const meta = itemLookup.get(existingId);
      if (meta) meta.bundlePool.push(...newBundles);
      continue;
    }

    const id = nextId++;
    keyToId.set(key, id);

    // jagua-rs yêu cầu đóng vòng bằng điểm đầu ở cuối đối với simple_polygon?
    // Theo albano.json (jagua-rs 2.0.0), polygon kết thúc lặp lại điểm đầu cho chắc chắn hợp lệ.
    const closedPoly: [number, number][] = [...polyCm, [polyCm[0][0], polyCm[0][1]]];

    const instItem: SparrowInstanceItem = {
      id,
      demand: qty,
      orientation: {
        rotation: {
          mode: "discrete",
          angles: rots,
        },
      },
      shape: {
        type: "simple_polygon",
        data: closedPoly,
      },
    };
    instanceItems.push(instItem);
    itemLookup.set(id, {
      piece: input.templatePiece,
      colorGroup: input.colorGroup,
      bundlePool: newBundles,
      allowedRotations: rots,
    });
  }

  const instance: SparrowExtSPInstance = {
    name: (options.markerName || "mimin-marker").slice(0, 64),
    strip_height: Math.round(netWidthCm * 1000) / 1000,
    ...(gapCm > 0 ? { min_item_separation: Math.round(gapCm * 1000) / 1000 } : {}),
    items: instanceItems,
  };

  return {
    instance,
    json: JSON.stringify(instance),
    itemLookup,
  };
}

function normalizeRotationDeg(deg: number): NestRotation {
  const norm = ((Math.round(deg / 90) * 90) % 360 + 360) % 360;
  if (norm === 90 || norm === 180 || norm === 270) return norm;
  return 0;
}

function transformPointCmToHpgl(
  ptUnits: Point2D,
  rotationDeg: number,
  txCm: number,
  tyCm: number,
  reflected: boolean
): Point2D {
  const rad = (rotationDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const lx = (reflected ? -ptUnits.x : ptUnits.x) / HPGL_UNITS_PER_CM;
  const ly = ptUnits.y / HPGL_UNITS_PER_CM;
  const rxCm = lx * cos - ly * sin + txCm;
  const ryCm = lx * sin + ly * cos + tyCm;
  return {
    x: Math.round(rxCm * HPGL_UNITS_PER_CM + HEADER_LEFT_MARGIN_UNITS),
    y: Math.round(ryCm * HPGL_UNITS_PER_CM + BOTTOM_MARGIN_UNITS),
  };
}

/**
 * Chuyển kết quả placements từ `sparrow_wasm` về `NestedMarkerResult` chuẩn MIMIN ERP
 * (giữ nguyên độ phân giải đầy đủ của `piece.polygon`, `piece.internals`, mũi tên canh sợi Gerber & file `.PLT`).
 */
export function buildMarkerResultFromSparrowOutput(
  sparrowOut: SparrowWasmSolveResult,
  itemLookup: Map<number, SparrowItemMeta>,
  options: AutoNestOptions
): NestedMarkerResult {
  const bundleCursor = new Map<number, number>();
  const placedPieces: PlacedMarkerPiece[] = [];
  let totalAreaCm2 = 0;
  let globalMinX = Number.POSITIVE_INFINITY;
  let globalMinY = Number.POSITIVE_INFINITY;

  for (const pl of sparrowOut.placements) {
    const meta = itemLookup.get(pl.item_id);
    if (!meta) continue;

    const reflected = Boolean(pl.reflected);
    const placedPolygon = meta.piece.polygon.map((pt) =>
      transformPointCmToHpgl(pt, pl.rotation_deg, pl.x, pl.y, reflected)
    );
    const placedInternals = meta.piece.internals.map((line) =>
      line.map((pt) => transformPointCmToHpgl(pt, pl.rotation_deg, pl.x, pl.y, reflected))
    );

    const box = computeBBox(placedPolygon);
    if (box.minX < globalMinX) globalMinX = box.minX;
    if (box.minY < globalMinY) globalMinY = box.minY;

    const curIdx = bundleCursor.get(pl.item_id) || 0;
    bundleCursor.set(pl.item_id, curIdx + 1);
    const bundleCode =
      meta.bundlePool[curIdx] ||
      `${(meta.piece.bundleCode || "P").slice(0, 8)}-${curIdx + 1}`;

    totalAreaCm2 += meta.piece.areaCm2;
    placedPieces.push({
      piece: meta.piece,
      xUnits: Math.round(box.minX),
      yUnits: Math.round(box.minY),
      rotationDeg: normalizeRotationDeg(pl.rotation_deg),
      colorGroup: meta.colorGroup,
      bundleCode,
      placedPolygon,
      placedInternals,
    });
  }

  // Dịch toàn bộ bàn về sát biên trái/dưới chuẩn (khắc phục sai số âm vài mm từ jagua-rs container origin)
  const shiftX = Number.isFinite(globalMinX) ? Math.round(HEADER_LEFT_MARGIN_UNITS - globalMinX) : 0;
  const shiftY = Number.isFinite(globalMinY) ? Math.round(BOTTOM_MARGIN_UNITS - globalMinY) : 0;
  let maxPlacedXUnits = HEADER_LEFT_MARGIN_UNITS;
  if (shiftX !== 0 || shiftY !== 0) {
    for (const pl of placedPieces) {
      pl.xUnits += shiftX;
      pl.yUnits += shiftY;
      pl.placedPolygon = pl.placedPolygon.map((pt) => ({ x: pt.x + shiftX, y: pt.y + shiftY }));
      pl.placedInternals = pl.placedInternals.map((line) =>
        line.map((pt) => ({ x: pt.x + shiftX, y: pt.y + shiftY }))
      );
      const b = computeBBox(pl.placedPolygon);
      if (b.maxX > maxPlacedXUnits) maxPlacedXUnits = b.maxX;
    }
  } else {
    for (const pl of placedPieces) {
      const b = computeBBox(pl.placedPolygon);
      if (b.maxX > maxPlacedXUnits) maxPlacedXUnits = b.maxX;
    }
  }

  const netLengthUnits = Math.max(0, maxPlacedXUnits - HEADER_LEFT_MARGIN_UNITS);
  const lengthCm = Math.round((netLengthUnits / HPGL_UNITS_PER_CM) * 100) / 100;
  const fabricWidthCm = options.fabricWidthCm || 182;
  const netWidthCm = Math.max(20, fabricWidthCm - 1.6);
  const boardAreaCm2 = Math.max(1, lengthCm * netWidthCm);
  const utilizationPct =
    placedPieces.length > 0
      ? Math.min(99.9, Math.round((totalAreaCm2 / boardAreaCm2) * 10000) / 100)
      : 0;

  const cmPerKg = options.cmPerKg || 190;
  const totalSp = Math.max(1, options.totalSpInMarker || 1);
  const dinhMucKgPerSp =
    lengthCm > 0 ? Math.round((lengthCm / cmPerKg / totalSp) * 10000) / 10000 : 0;

  const pieceCountsByProduct = new Map<string, number>();
  for (const pl of placedPieces) {
    const code = (pl.piece.productCode || "").trim();
    if (code) pieceCountsByProduct.set(code, (pieceCountsByProduct.get(code) || 0) + 1);
  }
  const spFactor = Math.max(1, options.productSpScale || 1);
  const productSummary: MarkerProductSummaryItem[] | undefined =
    options.baseProductSp && options.baseProductSp.length > 0
      ? options.baseProductSp.map((p) => ({
          productCode: p.productCode,
          spCount: Math.max(0, Math.round(p.spCount * spFactor)),
          pieceCount: pieceCountsByProduct.get(p.productCode) || 0,
        }))
      : pieceCountsByProduct.size > 0
        ? Array.from(pieceCountsByProduct.entries()).map(([productCode, pieceCount]) => ({
            productCode,
            spCount: Math.max(1, Math.round(totalSp / pieceCountsByProduct.size)),
            pieceCount,
          }))
        : undefined;

  const partialResult: Omit<NestedMarkerResult, "pltContent"> = {
    colorGroup: options.colorGroup,
    markerName: options.markerName,
    bucketId: options.bucketId,
    bucketLabel: options.bucketLabel,
    fabricSku: options.fabricSku,
    productSummary,
    fabricWidthCm,
    lengthCm,
    utilizationPct,
    totalPieces: placedPieces.length,
    placedPieces,
    dinhMucKgPerSp,
    totalSpInMarker: totalSp,
    engineUsed: "sparrow-wasm",
  };

  return {
    ...partialResult,
    pltContent: exportMarkerToPlt(partialResult),
  };
}

/**
 * Tải lười (lazy load) module WebAssembly từ `/wasm/sparrow/` (an toàn cả trong Web Worker & Browser).
 * Nếu file `.wasm` chưa được build hoặc 404, trả về `null` sạch sẽ không throw exception.
 */
export async function loadSparrowWasmModule(
  baseOrigin?: string
): Promise<SparrowWasmModule | null> {
  if (cachedWasmModule !== undefined) return cachedWasmModule;
  if (loadingPromise) return loadingPromise;

  loadingPromise = (async () => {
    try {
      const origin =
        (baseOrigin || "").replace(/\/$/, "") ||
        (typeof self !== "undefined" && self.location?.origin && self.location.origin !== "null"
          ? self.location.origin
          : "");
      const wasmUrl = `${origin}${DEFAULT_WASM_DIR}/sparrow_wasm_bg.wasm`;
      const jsUrl = `${origin}${DEFAULT_WASM_DIR}/sparrow_wasm.js`;

      // Kiểm tra sự tồn tại của file .wasm trước khi dynamic import để tránh lỗi bundler/404 ồn ào
      const probe = await fetch(wasmUrl, { method: "GET" });
      if (!probe.ok) {
        cachedWasmModule = null;
        return null;
      }
      const wasmBytes = await probe.arrayBuffer();

      const mod = (await import(/* webpackIgnore: true */ jsUrl)) as SparrowWasmModule;
      if (typeof mod?.default !== "function" || typeof mod?.solve_strip_packing_json !== "function") {
        cachedWasmModule = null;
        return null;
      }

      await mod.default({ module_or_path: wasmBytes } as unknown as BufferSource);
      cachedWasmModule = mod;
      return mod;
    } catch {
      cachedWasmModule = null;
      return null;
    } finally {
      loadingPromise = null;
    }
  })();

  return loadingPromise;
}

/**
 * Chạy lõi tối ưu JeroenGar/sparrow (Exploration -> Compression) qua WebAssembly.
 * Trả về `null` nếu WASM chưa khả dụng để caller fallback mượt sang JS.
 */
export async function runSparrowWasmNesting(
  items: NestingPieceInput[],
  options: AutoNestOptions,
  timeBudgetSec = 15,
  baseOrigin?: string
): Promise<NestedMarkerResult | null> {
  const mod = await loadSparrowWasmModule(baseOrigin);
  if (!mod) return null;

  const { json, itemLookup } = buildSparrowInstanceJson(items, options);
  if (itemLookup.size === 0) return null;

  const safeBudget = Math.max(3, Math.min(60, Math.round(timeBudgetSec)));
  const exploreSecs = Math.max(2, Math.round(safeBudget * 0.72));
  const compressSecs = Math.max(1, safeBudget - exploreSecs);
  const seed = BigInt(42 + itemLookup.size * 131 + Math.round(options.fabricWidthCm * 10));

  const outJson = mod.solve_strip_packing_json(
    json,
    exploreSecs,
    compressSecs,
    seed,
    true
  );
  const parsed = JSON.parse(outJson) as SparrowWasmSolveResult;
  if (!parsed || !Array.isArray(parsed.placements) || parsed.placements.length === 0) {
    return null;
  }

  return buildMarkerResultFromSparrowOutput(parsed, itemLookup, options);
}
