/**
 * Engine xử lý Rập & Sơ đồ HPGL (.PLT) cho MIMIN ERP (100% client-side, Static Export safe)
 *
 * Thông số chuẩn xưởng MIMIN:
 * - Hệ tọa độ HPGL: 40 units/mm = 400 units/cm (1 cm = 400 units)
 * - Đường may bù khi cắt tách chi tiết phối mới: 0.7 cm mỗi mép cắt
 * - Quy tắc giác sơ đồ: Chỉ xoay 0° / 180°, khoảng hở giữa 2 mảnh = 0 mm
 */

export const HPGL_UNITS_PER_MM = 40;
export const HPGL_UNITS_PER_CM = 400;
export const DEFAULT_SPLICE_SEAM_CM = 0.7;
export const ALLOWED_NESTING_ROTATIONS: readonly (0 | 180)[] = [0, 180];
export const DEFAULT_NESTING_GAP_MM = 0;

export type Point2D = {
  x: number;
  y: number;
};

export type FabricColorGroup = "chinh" | "phoi1" | "phoi2";

export type PatternPieceCategory =
  | "than_truoc"
  | "than_sau"
  | "tay"
  | "co_tru"
  | "suon_phoi"
  | "quan_than"
  | "quan_tui"
  | "quan_lung"
  | "phoi_khac";

export interface PltLabelItem {
  text: string;
  x: number;
  y: number;
}

export interface PltPiece {
  id: string;
  pieceName: string;
  size: string;
  bundleCode: string;
  /** Mã sản phẩm / mã hàng (VD: TPJ-350, ALONG-05) để phân biệt khi ghép nhiều mẫu trên 1 sơ đồ */
  productCode?: string;
  category: PatternPieceCategory;
  defaultGroup: FabricColorGroup;
  /** Tọa độ đã chuẩn hóa về gốc (0, 0) theo bounding box (đơn vị HPGL: 400 units = 1 cm) */
  polygon: Point2D[];
  /** Các nét nội vi đi kèm mảnh (canh sợi, dấu bấm, đường định vị...) theo tọa độ cục bộ */
  internals: Point2D[][];
  /** Chỉ mục các nét nội vi dạng nét đứt (LT3/LT2 trong Gerber/Optitex, VD đường may/đường gấp) */
  dashedInternalIndices?: number[];
  widthUnits: number;
  heightUnits: number;
  widthCm: number;
  heightCm: number;
  areaCm2: number;
  /** Chu vi đường cắt thực (cm) dùng cho định mức chỉ / thời gian cắt */
  perimeterCm: number;
  /** Số dấu bấm / nét nội vi trên mảnh */
  notchCount: number;
  /** Đường may bù khi tách phối (cm) */
  seamAllowanceCm?: number;
  /** Biên dạng thành phẩm (net line) trước khi cộng bù đường may, để vẽ nét đứt chuẩn CAD */
  netPolygon?: Point2D[];
  /** Tọa độ đặt trong file .PLT gốc */
  markerX: number;
  markerY: number;
  /** Thông tin cắt tách (nếu được sinh ra từ rập gốc) */
  derivedFrom?: string;
}

export interface PltHeaderInfo {
  fileName: string;
  markerName: string;
  modelSummary: string;
  widthCm: number;
  lengthCm: number;
  utilizationPct: number;
  /** Số lượng từng size khai báo trong dòng MODEL:SZ/QTY của file .PLT gốc (nếu có) */
  sizeQuantities: Record<string, number>;
  /** Hệ số số SP/size trung bình của từng mã trong bàn (VD: XL/2,2X/2 -> 2) */
  productsPerSize: number;
  rawHeaderLabels: string[];
}

export interface PltPatternTemplate {
  pieceName: string;
  category: PatternPieceCategory;
  defaultGroup: FabricColorGroup;
  defaultMultiplier: number;
  sizes: string[];
  piecesBySize: Record<string, PltPiece>;
  samplePiece: PltPiece;
}

export interface PltParsedFile {
  header: PltHeaderInfo;
  pieces: PltPiece[];
  templates: PltPatternTemplate[];
  unlabelledCount: number;
}

export type SpliceCutAxis = "horizontal" | "vertical" | "diagonal" | "v_cut";

export interface PieceAnatomicalLandmarks {
  /** Trục chiều dài chính của mảnh trên bàn .PLT ("x" cho thân nằm ngang, "y" cho tay hoặc mảnh đứng) */
  lengthAxis: "x" | "y";
  /** Đầu nào là phía Cổ/Vai/Đỉnh tay ("min" = gần 0, "max" = gần W hoặc H) */
  topEnd: "min" | "max";
  /** Vị trí điểm nách tính theo tỷ lệ từ đầu Cổ/Vai xuống đầu Lai/Cửa tay (0..1, thường ~0.32..0.38) */
  armpitFromTopFrac: number;
}

export interface NormalizedGarmentCutSpec {
  cutShape: "horizontal" | "diagonal" | "v_cut" | "vertical_side";
  /** % tính từ đỉnh Cổ/Vai (0%) xuống Lai/Cửa tay (100%) — hoặc mép sườn trái→phải nếu vertical_side */
  fromTopPct: number;
  /** Độ lệch hai đầu mép cắt (%) cho diagonal hoặc độ sâu đỉnh V (%) cho v_cut */
  deltaPct?: number;
  upperColorGroup: FabricColorGroup;
  lowerColorGroup: FabricColorGroup;
  upperLabel?: string;
  lowerLabel?: string;
  seamAllowanceCm?: number;
}

export interface PatternSpliceRule {
  id: string;
  targetPieceName: string;
  /** "horizontal" = cắt ngang (trên/dưới trên hình SVG), "vertical" = cắt dọc (trái/phải), "diagonal" = cắt xéo */
  axis: SpliceCutAxis;
  /** Vị trí cắt theo % (10..90) */
  positionPct: number;
  /** Độ nghiêng từ mép đầu sang mép cuối (chỉ dùng cho diagonal, -35..+35 %) */
  diagonalDeltaPct?: number;
  /** Đường may bù mỗi mép (mặc định 0.7 cm) */
  seamAllowanceCm: number;
  /** Gán màu cho nửa A (trên / trái) */
  partAGroup: FabricColorGroup;
  /** Gán màu cho nửa B (dưới / phải) */
  partBGroup: FabricColorGroup;
  partALabel?: string;
  partBLabel?: string;
}

export interface NestingPieceInput {
  templatePiece: PltPiece;
  quantity: number;
  colorGroup: FabricColorGroup;
}

export type NestRotation = 0 | 90 | 180 | 270;

export interface PlacedMarkerPiece {
  piece: PltPiece;
  xUnits: number;
  yUnits: number;
  rotationDeg: NestRotation;
  colorGroup: FabricColorGroup;
  bundleCode: string;
  placedPolygon: Point2D[];
  placedInternals: Point2D[][];
}

export interface MarkerProductSummaryItem {
  productCode: string;
  spCount: number;
  pieceCount: number;
}

export interface GerberGrainArrow {
  start: Point2D;
  tip: Point2D;
  wing1: Point2D;
  wing2: Point2D;
  axisDeg: number;
}

export interface GerberPieceAnnotation {
  grainArrow: GerberGrainArrow | null;
  solidNotches: Point2D[][];
  dashedInternals: Point2D[][];
  seamDashedPolygon?: Point2D[];
  center: Point2D;
}

export interface NestedMarkerResult {
  colorGroup: FabricColorGroup;
  markerName: string;
  /** Khóa & nhãn bàn giác linh hoạt (khi trộn Chính/Phối tự do hoặc gom theo Mã vải) */
  bucketId?: string;
  bucketLabel?: string;
  fabricSku?: string;
  productSummary?: MarkerProductSummaryItem[];
  fabricWidthCm: number;
  lengthCm: number;
  utilizationPct: number;
  totalPieces: number;
  placedPieces: PlacedMarkerPiece[];
  dinhMucKgPerSp: number;
  totalSpInMarker: number;
  pltContent: string;
  /** Bộ engine tối ưu đã sinh ra bàn sơ đồ này */
  engineUsed?: "sparrow-wasm" | "js-fast";
}

// ============ HÌNH HỌC CƠ BẢN 2D ============

export function polygonSignedArea(poly: Point2D[]): number {
  let sum = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return sum / 2;
}

export function polygonAreaCm2(poly: Point2D[]): number {
  return Math.abs(polygonSignedArea(poly)) / (HPGL_UNITS_PER_CM * HPGL_UNITS_PER_CM);
}

export function computeBBox(pts: Point2D[]): {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  width: number;
  height: number;
} {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of pts) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  if (!Number.isFinite(minX)) {
    return { minX: 0, maxX: 0, minY: 0, maxY: 0, width: 0, height: 0 };
  }
  return {
    minX,
    maxX,
    minY,
    maxY,
    width: Math.max(0, maxX - minX),
    height: Math.max(0, maxY - minY),
  };
}

export function pointInPolygon(px: number, py: number, poly: Point2D[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-9) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

function pointToSegmentDistSq(px: number, py: number, a: Point2D, b: Point2D): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-9) return (px - a.x) ** 2 + (py - a.y) ** 2;
  const t = Math.max(0, Math.min(1, ((px - a.x) * dx + (py - a.y) * dy) / lenSq));
  const projX = a.x + t * dx;
  const projY = a.y + t * dy;
  return (px - projX) ** 2 + (py - projY) ** 2;
}

function pointToPolygonDist(px: number, py: number, poly: Point2D[]): number {
  if (poly.length === 0) return Infinity;
  let minDistSq = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const dSq = pointToSegmentDistSq(px, py, a, b);
    if (dSq < minDistSq) minDistSq = dSq;
  }
  return Math.sqrt(minDistSq);
}

function polygonPerimeterCm(poly: Point2D[]): number {
  if (poly.length < 2) return 0;
  let totalUnits = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    totalUnits += Math.hypot(b.x - a.x, b.y - a.y);
  }
  return Math.round((totalUnits / HPGL_UNITS_PER_CM) * 100) / 100;
}

function countNotchInternals(internals: Point2D[][]): number {
  let count = 0;
  for (const ln of internals) {
    if (ln.length < 2) continue;
    let len = 0;
    for (let i = 1; i < ln.length; i++) {
      len += Math.hypot(ln[i].x - ln[i - 1].x, ln[i].y - ln[i - 1].y);
    }
    if (len > 20 && len <= HPGL_UNITS_PER_CM * 4) count++;
  }
  return count;
}

// ============ PHÂN LOẠI TÊN CHI TIẾT & SIZE ============

const SIZE_REGEX = /^(XXS|XS|S|M|L|XL|XXL|[2-8]X|[2-8]XL)$/i;
const BUNDLE_REGEX = /^[A-Z]$/;

export function normalizeSizeLabel(raw?: string): string {
  const clean = String(raw || "").trim().toUpperCase();
  if (!clean) return "M";
  const m = clean.match(/^([2-8])X$/);
  if (m) return `${m[1]}XL`;
  return clean;
}

export function classifyPieceCategory(name: string): {
  category: PatternPieceCategory;
  defaultGroup: FabricColorGroup;
} {
  const upper = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toUpperCase();

  const isPhoi =
    upper.includes("PHOI") ||
    upper.includes("PHHOI") ||
    upper.includes("SUON") ||
    upper.includes("LINE") ||
    upper.includes("COI");
  const defaultGroup: FabricColorGroup = isPhoi ? "phoi1" : "chinh";

  if (
    upper.includes("Q TT") ||
    upper.includes("QTT") ||
    upper.includes("Q TS") ||
    upper.includes("QTS") ||
    upper.includes("QUAN-TT") ||
    upper.includes("QUAN TT") ||
    upper.includes("QUAN-TS") ||
    upper.includes("QUAN TS")
  ) {
    return { category: isPhoi ? "suon_phoi" : "quan_than", defaultGroup };
  }
  if (upper.includes("Q LUNG") || upper.includes("QUAN-LUNG") || upper.includes("QUAN LUNG") || upper.includes("LUNG")) {
    return { category: "quan_lung", defaultGroup };
  }
  if (upper.includes("Q TUI") || upper.includes("QUAN-TUI") || upper.includes("QUAN-COI") || /\bCOI\b/.test(upper) || upper.includes("TUI")) {
    return { category: "quan_tui", defaultGroup };
  }
  if (upper.includes("TAY")) {
    return { category: "tay", defaultGroup };
  }
  if (upper.includes("THAN-TRUOC") || upper.includes("THAN TRUOC")) {
    return { category: "than_truoc", defaultGroup };
  }
  if (upper.includes("THAN-SAU") || upper.includes("THAN SAU")) {
    return { category: "than_sau", defaultGroup };
  }
  if (upper.includes("SUON") || upper.includes("PHOI") || upper.includes("PHHOI")) {
    return { category: "suon_phoi", defaultGroup };
  }
  if (/\bTT\d*\b/.test(upper)) {
    return { category: "than_truoc", defaultGroup };
  }
  if (/\bTS\d*\b/.test(upper)) {
    return { category: "than_sau", defaultGroup };
  }
  if (/\bCO\d*\b/.test(upper) || /\bTRU\d*\b/.test(upper) || upper.includes("NEP")) {
    return { category: "co_tru", defaultGroup };
  }
  return { category: isPhoi ? "phoi_khac" : "than_truoc", defaultGroup };
}

// ============ PARSER HPGL (.PLT) ============

type HpglToken = { op: string; arg: string };

function tokenizeHpgl(raw: string): HpglToken[] {
  const tokens: HpglToken[] = [];
  let i = 0;
  const len = raw.length;
  while (i < len) {
    while (i < len && /[\r\n\s;]/.test(raw[i])) i++;
    if (i >= len) break;
    if (raw.slice(i, i + 2) === "LB") {
      const etx = raw.indexOf("\x03", i + 2);
      const end = etx >= 0 ? etx : raw.indexOf(";", i + 2);
      const text = raw.slice(i + 2, end >= 0 ? end : len).replace(/\r?\n/g, " ").trim();
      tokens.push({ op: "LB", arg: text });
      i = end >= 0 ? end + 1 : len;
    } else {
      const semi = raw.indexOf(";", i);
      const chunk = raw.slice(i, semi >= 0 ? semi : len).trim();
      const match = chunk.match(/^([A-Z]{2})(.*)$/s);
      if (match) {
        tokens.push({ op: match[1], arg: match[2].trim() });
      }
      i = semi >= 0 ? semi + 1 : len;
    }
  }
  return tokens;
}

function parseHeaderMetadata(rawHeaderLabels: string[], fileName: string, fallbackWidthCm: number, fallbackLengthCm: number): PltHeaderInfo {
  const joined = rawHeaderLabels.join(" ").trim();
  const mkMatch = joined.match(/MK:\s*([^\n]+?)(?=\s*MODEL:|\s*W=|$)/i);
  const modelMatch = joined.match(/SZ\/QTY:\s*([^\n]+?)(?=\s*W=|$)/i);
  const dimMatch = joined.match(/W\s*=\s*([\d.]+)\s*CM\s+L\s*=\s*(?:(\d+)\s*M\s*)?([\d.]+)\s*CM(?:\s+U\s*=\s*([\d.]+)\s*%)?/i);

  const widthCm = dimMatch ? parseFloat(dimMatch[1]) || fallbackWidthCm : fallbackWidthCm;
  const meters = dimMatch && dimMatch[2] ? parseFloat(dimMatch[2]) || 0 : 0;
  const cm = dimMatch && dimMatch[3] ? parseFloat(dimMatch[3]) || 0 : fallbackLengthCm;
  const lengthCm = Math.round((meters * 100 + cm) * 100) / 100 || fallbackLengthCm;
  const utilizationPct = dimMatch && dimMatch[4] ? parseFloat(dimMatch[4]) || 0 : 0;
  const modelSummary = modelMatch ? modelMatch[1].replace(/;+$/, "").trim() : "";

  const sizeQuantities: Record<string, number> = {};
  const modelBlocks = modelSummary ? modelSummary.split(/,\s*(?=[A-Z0-9 _-]+:)/i) : [];
  let sumPerModelAvg = 0;
  let blockWithQty = 0;
  for (const blk of modelBlocks) {
    const qtyMatches = Array.from(blk.matchAll(/(XXS|XS|S|M|L|XL|XXL|[2-8]X|[2-8]XL)\s*\/\s*(\d+)/gi));
    if (qtyMatches.length === 0) continue;
    let blkSum = 0;
    for (const qm of qtyMatches) {
      const sz = normalizeSizeLabel(qm[1]);
      const qty = Math.max(1, parseInt(qm[2], 10) || 1);
      sizeQuantities[sz] = Math.max(sizeQuantities[sz] || 0, qty);
      blkSum += qty;
    }
    sumPerModelAvg += blkSum / qtyMatches.length;
    blockWithQty++;
  }
  const productsPerSize = blockWithQty > 0 ? Math.max(1, Math.round(sumPerModelAvg / blockWithQty)) : 1;

  return {
    fileName,
    markerName: mkMatch ? mkMatch[1].trim() : fileName.replace(/\.plt$/i, ""),
    modelSummary,
    widthCm,
    lengthCm,
    utilizationPct,
    sizeQuantities,
    productsPerSize,
    rawHeaderLabels,
  };
}

function mergeContiguousOpenStrokes(strokes: Point2D[][]): Point2D[][] {
  const closed: Point2D[][] = [];
  const open: Point2D[][] = [];
  const remainingOpen: Point2D[][] = [];
  const CLOSE_TOL = 35; // ~0.87 mm

  for (const s of strokes) {
    if (s.length < 2) continue;
    const first = s[0];
    const last = s[s.length - 1];
    if (s.length >= 4 && Math.hypot(first.x - last.x, first.y - last.y) <= CLOSE_TOL) {
      closed.push(s);
      continue;
    }
    // Một số file Gerber/Optitex vẽ đoạn dẫn nội vi (canh sợi) ngay trước vòng viền kín:
    // pts[0] -> pts[k] -> ... -> pts[k], nên đỉnh đóng khớp tại pts[k] thay vì pts[0].
    let splitIdx = -1;
    if (s.length >= 5) {
      for (let k = 1; k <= s.length - 4; k++) {
        if (Math.hypot(s[k].x - last.x, s[k].y - last.y) <= CLOSE_TOL) {
          const loopBox = computeBBox(s.slice(k));
          if (loopBox.width > 120 && loopBox.height > 120) {
            splitIdx = k;
            break;
          }
        }
      }
    }
    if (splitIdx >= 1) {
      closed.push(s.slice(splitIdx));
      remainingOpen.push(s.slice(0, splitIdx + 1));
    } else {
      open.push(s);
    }
  }

  // Nối các đường mở có điểm cuối trùng điểm đầu (một số máy xuất 1 mảnh bằng 2-3 lệnh PU/PD nối tiếp)
  const used = new Array<boolean>(open.length).fill(false);
  const JOIN_TOL = 25;

  for (let i = 0; i < open.length; i++) {
    if (used[i]) continue;
    used[i] = true;
    let chain = [...open[i]];
    let grew = true;
    while (grew) {
      grew = false;
      const tail = chain[chain.length - 1];
      const head = chain[0];
      if (chain.length >= 4 && Math.hypot(head.x - tail.x, head.y - tail.y) <= CLOSE_TOL) {
        break;
      }
      for (let j = 0; j < open.length; j++) {
        if (used[j]) continue;
        const cand = open[j];
        const cHead = cand[0];
        const cTail = cand[cand.length - 1];
        if (Math.hypot(tail.x - cHead.x, tail.y - cHead.y) <= JOIN_TOL) {
          chain = [...chain, ...cand.slice(1)];
          used[j] = true;
          grew = true;
          break;
        }
        if (Math.hypot(tail.x - cTail.x, tail.y - cTail.y) <= JOIN_TOL) {
          chain = [...chain, ...[...cand].reverse().slice(1)];
          used[j] = true;
          grew = true;
          break;
        }
      }
    }
    const cFirst = chain[0];
    const cLast = chain[chain.length - 1];
    if (chain.length >= 4 && Math.hypot(cFirst.x - cLast.x, cFirst.y - cLast.y) <= CLOSE_TOL) {
      closed.push(chain);
    } else {
      remainingOpen.push(chain);
    }
  }

  return [...closed, ...remainingOpen];
}

export function parsePltFile(rawText: string, fileName = "so-do.plt"): PltParsedFile {
  const tokens = tokenizeHpgl(rawText);
  const rawStrokes: Point2D[][] = [];
  const rawDashedKeys = new Set<string>();
  const rawLabels: PltLabelItem[] = [];
  let pos: Point2D = { x: 0, y: 0 };
  let curPts: Point2D[] | null = null;
  let curStrokeDashed = false;
  let isDashedLt = false;

  const strokeMidKey = (pts: Point2D[]) => {
    const mid = pts[Math.floor(pts.length / 2)];
    return `${Math.round(pts[0].x / 20)},${Math.round(pts[0].y / 20)}:${Math.round(mid.x / 20)},${Math.round(mid.y / 20)}`;
  };

  for (const t of tokens) {
    if (t.op === "LT") {
      // Gerber/Optitex HPGL: `LT;` = nét liền, `LT3,40;` / `LT2,...;` = nét đứt (seam/fold line)
      isDashedLt = t.arg.trim().length > 0;
    } else if (t.op === "PU") {
      if (curPts && curPts.length > 1) {
        rawStrokes.push(curPts);
        if (curStrokeDashed) rawDashedKeys.add(strokeMidKey(curPts));
      }
      curPts = null;
      curStrokeDashed = isDashedLt;
      const nums = t.arg.split(/[,\s]+/).filter(Boolean).map(Number).filter((n) => Number.isFinite(n));
      if (nums.length >= 2) {
        pos = { x: nums[nums.length - 2], y: nums[nums.length - 1] };
      }
    } else if (t.op === "PD") {
      const nums = t.arg.split(/[,\s]+/).filter(Boolean).map(Number).filter((n) => Number.isFinite(n));
      if (!curPts) {
        curPts = [{ ...pos }];
        curStrokeDashed = isDashedLt;
      }
      for (let k = 0; k + 1 < nums.length; k += 2) {
        const pt = { x: nums[k], y: nums[k + 1] };
        curPts.push(pt);
        pos = pt;
      }
    } else if (t.op === "LB") {
      if (t.arg && t.arg !== ";") {
        rawLabels.push({ x: pos.x, y: pos.y, text: t.arg });
      }
    }
  }
  if (curPts && curPts.length > 1) {
    rawStrokes.push(curPts);
    if (curStrokeDashed) rawDashedKeys.add(strokeMidKey(curPts));
  }

  const normalizedStrokes = mergeContiguousOpenStrokes(rawStrokes);
  const headerLabels: string[] = [];
  const pieceLabels: PltLabelItem[] = [];

  const CAD_NOISE_LABELS = new Set(["RECTANGLE", "STYLE", "DESCRIPTION", "PLOTTER"]);
  for (const lb of rawLabels) {
    const t = lb.text.trim();
    if (
      lb.y <= 500 ||
      t.startsWith("MK:") ||
      t.startsWith("MODEL:") ||
      t.startsWith("SZ/QTY:") ||
      /^W\s*=\s*[\d.]+/i.test(t) ||
      t.startsWith("/1;")
    ) {
      headerLabels.push(t);
    } else if (!CAD_NOISE_LABELS.has(t.toUpperCase())) {
      pieceLabels.push(lb);
    }
  }

  // Tìm tổng bbox để nhận diện khung viền ngoài sơ đồ
  const allPts = normalizedStrokes.flat();
  const totalBox = computeBBox(allPts);

  type RawPoly = {
    pts: Point2D[];
    box: ReturnType<typeof computeBBox>;
    area: number;
    labels: PltLabelItem[];
    internals: Point2D[][];
  };

  const polys: RawPoly[] = [];
  const openLines: Point2D[][] = [];

  for (const pts of normalizedStrokes) {
    const box = computeBBox(pts);
    const first = pts[0];
    const last = pts[pts.length - 1];
    const isClosed = pts.length >= 4 && Math.hypot(first.x - last.x, first.y - last.y) <= 35;

    // Bỏ khung viền ngoài của toàn bàn giác (thường 5 đỉnh hình chữ nhật bao trọn 90%+ diện tích)
    const isOuterFrame =
      isClosed &&
      pts.length <= 6 &&
      box.width > Math.max(20000, totalBox.width * 0.78) &&
      box.height > Math.max(40000, totalBox.height * 0.9);
    if (isOuterFrame) continue;

    if (isClosed && box.width > 120 && box.height > 120) {
      const cleanPoly = Math.hypot(first.x - last.x, first.y - last.y) <= 35 ? pts.slice(0, -1) : pts;
      if (cleanPoly.length >= 3) {
        polys.push({
          pts: cleanPoly,
          box,
          area: Math.abs(polygonSignedArea(cleanPoly)),
          labels: [],
          internals: [],
        });
      }
    } else {
      openLines.push(pts);
    }
  }

  // Gán nhãn theo từng LB (về đúng thuật toán đạt 0 unlabelled nhưng chặn gán trùng loại slot vào 1 mảnh)
  const getSlotKind = (txt: string): "size" | "bundle" | "name" => {
    if (SIZE_REGEX.test(txt)) return "size";
    if (BUNDLE_REGEX.test(txt)) return "bundle";
    return "name";
  };

  const polyHasSlot = (p: RawPoly, slot: "size" | "bundle" | "name") =>
    p.labels.some((it) => getSlotKind(it.text.trim()) === slot);

  for (const lb of pieceLabels) {
    const txt = lb.text.trim();
    if (!txt) continue;
    const slot = getSlotKind(txt);

    const insideCandidates = polys.filter(
      (p) =>
        lb.x >= p.box.minX - 80 &&
        lb.x <= p.box.maxX + 80 &&
        lb.y >= p.box.minY - 80 &&
        lb.y <= p.box.maxY + 80 &&
        pointInPolygon(lb.x, lb.y, p.pts)
    );
    if (insideCandidates.length > 0) {
      insideCandidates.sort((a, b) => {
        const aMissing = polyHasSlot(a, slot) ? 1 : 0;
        const bMissing = polyHasSlot(b, slot) ? 1 : 0;
        if (aMissing !== bMissing) return aMissing - bMissing;
        return a.area - b.area;
      });
      if (!polyHasSlot(insideCandidates[0], slot)) {
        insideCandidates[0].labels.push(lb);
        continue;
      }
    }

    let bestPoly: RawPoly | null = null;
    let bestScore = Infinity;
    const maxSearchDist = HPGL_UNITS_PER_CM * 28;
    for (const p of polys) {
      if (polyHasSlot(p, slot)) continue;
      if (
        lb.x < p.box.minX - maxSearchDist ||
        lb.x > p.box.maxX + maxSearchDist ||
        lb.y < p.box.minY - maxSearchDist ||
        lb.y > p.box.maxY + maxSearchDist
      ) {
        continue;
      }
      const d = pointToPolygonDist(lb.x, lb.y, p.pts);
      if (d < bestScore && d < maxSearchDist) {
        bestScore = d;
        bestPoly = p;
      }
    }
    if (bestPoly) {
      bestPoly.labels.push(lb);
    }
  }

  // Gán các nét nội vi (canh sợi, dấu bấm) vào mảnh bao quanh
  for (const ln of openLines) {
    const mid = ln[Math.floor(ln.length / 2)];
    const candidates = polys.filter(
      (p) =>
        mid.x >= p.box.minX - 40 &&
        mid.x <= p.box.maxX + 40 &&
        mid.y >= p.box.minY - 40 &&
        mid.y <= p.box.maxY + 40 &&
        pointInPolygon(mid.x, mid.y, p.pts)
    );
    if (candidates.length > 0) {
      candidates.sort((a, b) => a.area - b.area);
      candidates[0].internals.push(ln);
    }
  }

  let unlabelledCount = 0;
  const rawMeta = polys.map((p, idx) => {
    let pieceName = "";
    let size = "";
    let bundleCode = "";

    for (const lb of p.labels) {
      const txt = lb.text.trim();
      if (!txt) continue;
      if (!size && SIZE_REGEX.test(txt)) {
        size = normalizeSizeLabel(txt);
      } else if (!bundleCode && BUNDLE_REGEX.test(txt)) {
        bundleCode = txt.toUpperCase();
      } else if (!pieceName) {
        pieceName = txt.replace(/\s+/g, " ").trim();
      }
    }
    // Hỗ trợ định dạng "ALONG 05 CT4 XL" (tên + size gộp chung 1 dòng LB)
    if (!size && pieceName) {
      const trailingSize = pieceName.match(/^(.+?)\s+(XXS|XS|S|M|L|XL|XXL|[2-8]X|[2-8]XL)$/i);
      if (trailingSize) {
        pieceName = trailingSize[1].trim();
        size = normalizeSizeLabel(trailingSize[2]);
      }
    }
    return { p, idx, pieceName, size, bundleCode };
  });

  const detectedSizes = Array.from(new Set(rawMeta.map((m) => m.size).filter(Boolean)));
  const fallbackSize = detectedSizes[0] || "M";

  const pieces: PltPiece[] = rawMeta.map(({ p, idx, pieceName: rawName, size: rawSize, bundleCode: rawBundle }) => {
    let pieceName = rawName;
    if (!pieceName) {
      unlabelledCount++;
      pieceName = `CHI_TIET_${idx + 1}`;
    }
    const size = rawSize || fallbackSize;
    const bundleCode = rawBundle || "A";

    const ox = p.box.minX;
    const oy = p.box.minY;
    const localPoly = p.pts.map((pt) => ({ x: pt.x - ox, y: pt.y - oy }));
    const dashedInternalIndices: number[] = [];
    const localInternals = p.internals.map((line, lIdx) => {
      if (line.length >= 2 && rawDashedKeys.has(strokeMidKey(line))) {
        dashedInternalIndices.push(lIdx);
      }
      return line.map((pt) => ({ x: pt.x - ox, y: pt.y - oy }));
    });

    const { category, defaultGroup } = classifyPieceCategory(pieceName);

    return {
      id: `PIECE-${idx + 1}`,
      pieceName,
      size,
      bundleCode,
      category,
      defaultGroup,
      polygon: localPoly,
      internals: localInternals,
      dashedInternalIndices: dashedInternalIndices.length > 0 ? dashedInternalIndices : undefined,
      widthUnits: p.box.width,
      heightUnits: p.box.height,
      widthCm: Math.round((p.box.width / HPGL_UNITS_PER_CM) * 100) / 100,
      heightCm: Math.round((p.box.height / HPGL_UNITS_PER_CM) * 100) / 100,
      areaCm2: Math.round(polygonAreaCm2(localPoly) * 100) / 100,
      perimeterCm: polygonPerimeterCm(localPoly),
      notchCount: countNotchInternals(localInternals),
      markerX: ox,
      markerY: oy,
    };
  });

  const fallbackW = Math.round((totalBox.height / HPGL_UNITS_PER_CM) * 100) / 100 || 182;
  const fallbackL = Math.round((totalBox.width / HPGL_UNITS_PER_CM) * 100) / 100 || 100;
  const header = parseHeaderMetadata(headerLabels, fileName, fallbackW, fallbackL);

  // Gom nhóm thành Thư viện Rập gốc theo Tên mảnh + Size (chia theo số SP/size khai báo trong header để tính đúng ×1 / ×2 trên 1 SP)
  const templateMap = new Map<string, PltPatternTemplate & { rawCount: number }>();
  const sizeOrder = ["XXS", "XS", "S", "M", "L", "XL", "2XL", "3XL", "4XL", "5XL", "6XL", "7XL", "8XL"];

  for (const piece of pieces) {
    let tpl = templateMap.get(piece.pieceName);
    if (!tpl) {
      tpl = {
        pieceName: piece.pieceName,
        category: piece.category,
        defaultGroup: piece.defaultGroup,
        defaultMultiplier: 1,
        sizes: [],
        piecesBySize: {},
        samplePiece: piece,
        rawCount: 0,
      };
      templateMap.set(piece.pieceName, tpl);
    }
    tpl.rawCount++;
    if (!tpl.piecesBySize[piece.size]) {
      tpl.piecesBySize[piece.size] = piece;
      tpl.sizes.push(piece.size);
    }
  }

  const spPerSize = Math.max(1, header.productsPerSize || 1);
  const templates = Array.from(templateMap.values()).map((tpl) => {
    tpl.sizes.sort((a, b) => {
      const ia = sizeOrder.indexOf(a);
      const ib = sizeOrder.indexOf(b);
      if (ia >= 0 && ib >= 0) return ia - ib;
      if (ia >= 0) return -1;
      if (ib >= 0) return 1;
      return a.localeCompare(b);
    });
    const expectedSpSum = tpl.sizes.reduce((sum, sz) => sum + (header.sizeQuantities[sz] || spPerSize), 0);
    const perSizePerGarment = tpl.rawCount / Math.max(1, expectedSpSum);
    const defaultMultiplier = perSizePerGarment >= 1.6 ? Math.round(perSizePerGarment) : 1;
    const { rawCount: _ignored, ...cleanTpl } = tpl;
    return {
      ...cleanTpl,
      defaultMultiplier,
      samplePiece: tpl.piecesBySize[tpl.sizes[0]] || tpl.samplePiece,
    };
  });

  return {
    header,
    pieces,
    templates,
    unlabelledCount,
  };
}

/** Gộp thêm các size (VD: file L-XL + file 2XL cùng mã rập) vào bộ template gốc mà không nhân đôi tên chi tiết */
export function mergePltSizeGradings(base: PltParsedFile, extra: PltParsedFile): PltParsedFile {
  const sizeOrder = ["XXS", "XS", "S", "M", "L", "XL", "2XL", "3XL", "4XL", "5XL", "6XL", "7XL", "8XL"];
  const sortSizes = (arr: string[]) =>
    arr.sort((a, b) => {
      const ia = sizeOrder.indexOf(a);
      const ib = sizeOrder.indexOf(b);
      if (ia >= 0 && ib >= 0) return ia - ib;
      if (ia >= 0) return -1;
      if (ib >= 0) return 1;
      return a.localeCompare(b);
    });

  const mergedMap = new Map<string, PltPatternTemplate>();
  for (const tpl of base.templates) {
    mergedMap.set(tpl.pieceName, {
      ...tpl,
      sizes: [...tpl.sizes],
      piecesBySize: { ...tpl.piecesBySize },
    });
  }
  for (const tpl of extra.templates) {
    const existing = mergedMap.get(tpl.pieceName);
    if (!existing) {
      mergedMap.set(tpl.pieceName, {
        ...tpl,
        sizes: [...tpl.sizes],
        piecesBySize: { ...tpl.piecesBySize },
      });
    } else {
      for (const [sz, piece] of Object.entries(tpl.piecesBySize)) {
        if (!existing.piecesBySize[sz]) {
          existing.piecesBySize[sz] = piece;
          existing.sizes.push(sz);
        }
      }
      sortSizes(existing.sizes);
    }
  }

  return {
    header: {
      ...base.header,
      sizeQuantities: { ...extra.header.sizeQuantities, ...base.header.sizeQuantities },
    },
    pieces: [...base.pieces, ...extra.pieces],
    templates: Array.from(mergedMap.values()),
    unlabelledCount: base.unlabelledCount + extra.unlabelledCount,
  };
}

// ============ CẮT TÁCH MẢNH RẬP & BÙ ĐƯỜNG MAY 0.7 CM ============

/** Cắt polygon theo bất đẳng thức nx * x + ny * y <= d (Sutherland-Hodgman) */
function clipPolygonHalfPlane(poly: Point2D[], nx: number, ny: number, d: number): Point2D[] {
  if (poly.length < 3) return [];
  const out: Point2D[] = [];
  const EPS = 1e-6;

  for (let i = 0; i < poly.length; i++) {
    const cur = poly[i];
    const prev = poly[(i - 1 + poly.length) % poly.length];
    const curVal = nx * cur.x + ny * cur.y - d;
    const prevVal = nx * prev.x + ny * prev.y - d;
    const curIn = curVal <= EPS;
    const prevIn = prevVal <= EPS;

    if (curIn !== prevIn) {
      const denom = prevVal - curVal;
      const t = Math.abs(denom) < 1e-12 ? 0 : prevVal / denom;
      out.push({
        x: prev.x + t * (cur.x - prev.x),
        y: prev.y + t * (cur.y - prev.y),
      });
    }
    if (curIn) {
      out.push({ ...cur });
    }
  }

  // Khử đỉnh trùng liên tiếp
  const deduped: Point2D[] = [];
  for (const pt of out) {
    const last = deduped[deduped.length - 1];
    if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) > 0.5) {
      deduped.push(pt);
    }
  }
  if (deduped.length > 2) {
    const first = deduped[0];
    const last = deduped[deduped.length - 1];
    if (Math.hypot(first.x - last.x, first.y - last.y) <= 0.5) {
      deduped.pop();
    }
  }
  return deduped.length >= 3 ? deduped : [];
}

function buildFinalPieceFromPolygon(
  base: PltPiece,
  rawPoly: Point2D[],
  extraInternals: Point2D[][],
  nextName: string,
  nextGroup: FabricColorGroup,
  suffixId: string,
  rawNetPoly?: Point2D[],
  seamAllowanceCm?: number
): PltPiece | null {
  if (rawPoly.length < 3) return null;
  const box = computeBBox(rawPoly);
  if (box.width < 100 || box.height < 100) return null; // < 2.5mm

  const localPoly = rawPoly.map((p) => ({ x: p.x - box.minX, y: p.y - box.minY }));
  const localInternals = extraInternals
    .map((line) => line.map((p) => ({ x: p.x - box.minX, y: p.y - box.minY })))
    .filter((line) => line.length >= 2);
  const netPolygon =
    rawNetPoly && rawNetPoly.length >= 3
      ? rawNetPoly.map((p) => ({ x: p.x - box.minX, y: p.y - box.minY }))
      : undefined;

  return {
    ...base,
    id: `${base.id}-${suffixId}`,
    pieceName: nextName,
    defaultGroup: nextGroup,
    polygon: localPoly,
    internals: localInternals,
    widthUnits: box.width,
    heightUnits: box.height,
    widthCm: Math.round((box.width / HPGL_UNITS_PER_CM) * 100) / 100,
    heightCm: Math.round((box.height / HPGL_UNITS_PER_CM) * 100) / 100,
    areaCm2: Math.round(polygonAreaCm2(localPoly) * 100) / 100,
    perimeterCm: polygonPerimeterCm(localPoly),
    notchCount: countNotchInternals(localInternals),
    seamAllowanceCm,
    netPolygon,
    derivedFrom: base.pieceName,
  };
}

/**
 * Tự động phân tích hình học đa giác mảnh rập (.PLT) để xác định trục dài (Cổ↔Lai hay ĐỉnhTay↔CửaTay)
 * và đầu nào là Cổ/Vai vs đầu nào là Gấu/Cửa tay — bất kể mảnh đang nằm ngang, đứng hay xoay 180°.
 */
export function detectPieceAnatomicalLandmarks(piece: PltPiece): PieceAnatomicalLandmarks {
  const W = Math.max(1, piece.widthUnits);
  const H = Math.max(1, piece.heightUnits);
  const poly = piece.polygon;

  // Với TAY (BO TRON MAU TAY, TRU-TMDT-TAY-DOC-1), đầu cong đỉnh tay & cửa tay nằm dọc theo trục Y
  if (piece.category === "tay" && W >= H * 1.15) {
    const botPts = poly.filter((p) => p.y <= H * 0.14);
    const topPts = poly.filter((p) => p.y >= H * 0.86);
    const botSpanX = botPts.length ? Math.max(...botPts.map((p) => p.x)) - Math.min(...botPts.map((p) => p.x)) : W;
    const topSpanX = topPts.length ? Math.max(...topPts.map((p) => p.x)) - Math.min(...topPts.map((p) => p.x)) : W;
    // Đầu tay (cap) luôn hẹp ở chóp hơn cửa tay phẳng VÀ/HOẶC có mật độ đỉnh cong dày hơn
    const topScore = (topPts.length - botPts.length) * 0.6 + (botSpanX - topSpanX) / Math.max(1, W * 0.05);
    return {
      lengthAxis: "y",
      topEnd: topScore >= 0 ? "max" : "min",
      armpitFromTopFrac: 0.45,
    };
  }

  const lengthAxis: "x" | "y" = W >= H ? "x" : "y";
  if (lengthAxis === "x") {
    const leftPts = poly.filter((p) => p.x <= W * 0.12);
    const rightPts = poly.filter((p) => p.x >= W * 0.88);
    const leftSpanY = leftPts.length ? Math.max(...leftPts.map((p) => p.y)) - Math.min(...leftPts.map((p) => p.y)) : H;
    const rightSpanY = rightPts.length ? Math.max(...rightPts.map((p) => p.y)) - Math.min(...rightPts.map((p) => p.y)) : H;
    // Đầu Cổ/Vai có nhiều đỉnh cong khoét cổ/nách và bề rộng vai hẹp hơn mép gấu lai
    const rightScore = (rightPts.length - leftPts.length) * 0.8 + (leftSpanY - rightSpanY) / Math.max(1, H * 0.05);
    const topEnd: "min" | "max" = rightScore >= 0 ? "max" : "min";

    // Tìm mốc góc nách (điểm dọc trục dài gần vùng 20%..45% từ cổ mà bề rộng đạt ≥ 95% ngực tối đa)
    let armpitFromTopFrac = 0.34;
    for (let step = 12; step <= 48; step += 2) {
      const f = step / 100;
      const xSample = topEnd === "max" ? W * (1 - f) : W * f;
      const band = poly.filter((p) => Math.abs(p.x - xSample) <= W * 0.04);
      if (band.length >= 2) {
        const span = Math.max(...band.map((p) => p.y)) - Math.min(...band.map((p) => p.y));
        if (span >= H * 0.94) {
          armpitFromTopFrac = f;
          break;
        }
      }
    }
    return { lengthAxis, topEnd, armpitFromTopFrac };
  }

  // Trường hợp mảnh thân đứng (H > W)
  const botPts = poly.filter((p) => p.y <= H * 0.12);
  const topPts = poly.filter((p) => p.y >= H * 0.88);
  const botSpanX = botPts.length ? Math.max(...botPts.map((p) => p.x)) - Math.min(...botPts.map((p) => p.x)) : W;
  const topSpanX = topPts.length ? Math.max(...topPts.map((p) => p.x)) - Math.min(...topPts.map((p) => p.x)) : W;
  const topScore = (topPts.length - botPts.length) * 0.8 + (botSpanX - topSpanX) / Math.max(1, W * 0.05);
  return {
    lengthAxis: "y",
    topEnd: topScore >= 0 ? "max" : "min",
    armpitFromTopFrac: 0.34,
  };
}

/**
 * Ánh xạ đường cắt từ tọa độ áo mẫu (% từ Cổ/Vai xuống Lai) sang đúng rule cắt .PLT theo trục X/Y thực tế của rập.
 */
export function mapGarmentCutToPatternRule(
  piece: PltPiece,
  spec: NormalizedGarmentCutSpec,
  ruleId = "AUTO-ANATOMY"
): PatternSpliceRule {
  const lm = detectPieceAnatomicalLandmarks(piece);
  const pct = Math.max(8, Math.min(92, spec.fromTopPct));
  const seamCm = spec.seamAllowanceCm ?? DEFAULT_SPLICE_SEAM_CM;

  if (spec.cutShape === "vertical_side") {
    const axis: SpliceCutAxis = lm.lengthAxis === "x" ? "horizontal" : "vertical";
    return {
      id: ruleId,
      targetPieceName: piece.pieceName,
      axis,
      positionPct: pct,
      seamAllowanceCm: seamCm,
      partAGroup: spec.upperColorGroup,
      partBGroup: spec.lowerColorGroup,
      partALabel: spec.upperLabel || `${piece.pieceName} (SƯỜN PHỐI)`,
      partBLabel: spec.lowerLabel || `${piece.pieceName} (THÂN CHÍNH)`,
    };
  }

  // Cắt ngang ngực / chéo / chữ V / ngang ống tay theo chiều dài từ Cổ -> Lai (hoặc ĐỉnhTay -> CửaTay)
  const isTopAtMax = lm.topEnd === "max";
  const mappedPosPct = isTopAtMax ? Math.round((100 - pct) * 10) / 10 : Math.round(pct * 10) / 10;

  if (lm.lengthAxis === "x") {
    // Trục X là Cổ ↔ Lai:
    // Part A (x <= cutX): là LAI/GẤU khi topEnd === "max", hoặc CỔ/TRÊN khi topEnd === "min"
    const partAGroup = isTopAtMax ? spec.lowerColorGroup : spec.upperColorGroup;
    const partBGroup = isTopAtMax ? spec.upperColorGroup : spec.lowerColorGroup;
    const partALabel = isTopAtMax
      ? spec.lowerLabel || `${piece.pieceName} (THÂN DƯỚI)`
      : spec.upperLabel || `${piece.pieceName} (CÚP TRÊN)`;
    const partBLabel = isTopAtMax
      ? spec.upperLabel || `${piece.pieceName} (CÚP TRÊN)`
      : spec.lowerLabel || `${piece.pieceName} (THÂN DƯỚI)`;

    const axis: SpliceCutAxis =
      spec.cutShape === "v_cut" ? "v_cut" : spec.cutShape === "diagonal" ? "diagonal" : "vertical";

    return {
      id: ruleId,
      targetPieceName: piece.pieceName,
      axis,
      positionPct: Math.max(8, Math.min(92, mappedPosPct)),
      diagonalDeltaPct: spec.deltaPct,
      seamAllowanceCm: seamCm,
      partAGroup,
      partBGroup,
      partALabel,
      partBLabel,
    };
  }

  // Trục Y là Cổ/ĐỉnhTay ↔ Lai/CửaTay: trong splitPieceWithSeamAllowance, "horizontal" lấy % từ đỉnh Y=H xuống
  const posFromTopY = isTopAtMax ? pct : 100 - pct;
  const partAGroup = isTopAtMax ? spec.upperColorGroup : spec.lowerColorGroup;
  const partBGroup = isTopAtMax ? spec.lowerColorGroup : spec.upperColorGroup;

  return {
    id: ruleId,
    targetPieceName: piece.pieceName,
    axis: spec.cutShape === "diagonal" ? "diagonal" : "horizontal",
    positionPct: Math.max(8, Math.min(92, Math.round(posFromTopY * 10) / 10)),
    diagonalDeltaPct: spec.deltaPct,
    seamAllowanceCm: seamCm,
    partAGroup,
    partBGroup,
    partALabel: spec.upperLabel || `${piece.pieceName} (PHẦN TRÊN)`,
    partBLabel: spec.lowerLabel || `${piece.pieceName} (PHẦN DƯỚI)`,
  };
}

/** Nối 2 nửa đa giác cắt dọc đường chia y = splitY thành 1 đa giác khép kín duy nhất (cho V-cut) */
function stitchHalvesAlongHorizontalY(lowerPoly: Point2D[], upperPoly: Point2D[], splitY: number): Point2D[] {
  if (lowerPoly.length < 3) return upperPoly;
  if (upperPoly.length < 3) return lowerPoly;
  const TOL = 1.5;

  const extractChainAvoidingMidChord = (poly: Point2D[], wantLeftToRightMid: boolean): Point2D[] => {
    // Tìm cạnh nằm trên đường chia y = splitY
    let chordIdx = -1;
    let bestSpan = -1;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      if (Math.abs(a.y - splitY) <= TOL && Math.abs(b.y - splitY) <= TOL) {
        const span = Math.abs(b.x - a.x);
        if (span > bestSpan) {
          bestSpan = span;
          chordIdx = i;
        }
      }
    }
    if (chordIdx < 0) return poly;
    const a = poly[chordIdx];
    const b = poly[(chordIdx + 1) % poly.length];
    // Chuỗi điểm ngoài đi từ (chordIdx + 1) vòng quanh ngoài tới chordIdx
    const chain: Point2D[] = [];
    for (let k = 1; k <= poly.length; k++) {
      chain.push(poly[(chordIdx + k) % poly.length]);
    }
    // chain[0] == b, chain[last] == a
    const isCurrentlyLeftToRightEnd = chain[0].x >= chain[chain.length - 1].x; // starts right -> ends left
    return wantLeftToRightMid === isCurrentlyLeftToRightEnd ? chain : [...chain].reverse();
  };

  // lowerChain đi từ đầu phải y=splitY vòng xuống đáy về đầu trái y=splitY
  const lowerChain = extractChainAvoidingMidChord(lowerPoly, true);
  // upperChain đi từ đầu trái y=splitY vòng lên đỉnh về đầu phải y=splitY
  const upperChain = extractChainAvoidingMidChord(upperPoly, false);

  const combined = [...lowerChain, ...upperChain];
  const deduped: Point2D[] = [];
  for (const pt of combined) {
    const prev = deduped[deduped.length - 1];
    if (!prev || Math.hypot(pt.x - prev.x, pt.y - prev.y) > 0.8) {
      deduped.push(pt);
    }
  }
  if (deduped.length > 2) {
    const first = deduped[0];
    const last = deduped[deduped.length - 1];
    if (Math.hypot(first.x - last.x, first.y - last.y) <= 0.8) deduped.pop();
  }
  return deduped;
}

/**
 * Cắt 1 mảnh rập thành 2 mảnh (A & B) theo đường cắt và tự động cộng thêm đường may
 * (mặc định +0.7 cm mỗi mép cắt) theo đúng biên dạng cong thực tế của rập gốc.
 */
export function splitPieceWithSeamAllowance(
  piece: PltPiece,
  rule: PatternSpliceRule
): { partA: PltPiece | null; partB: PltPiece | null; cutLinePreview: [Point2D, Point2D] } {
  const seamCm = Number.isFinite(rule.seamAllowanceCm) ? Math.max(0, rule.seamAllowanceCm) : DEFAULT_SPLICE_SEAM_CM;
  const seamUnits = seamCm * HPGL_UNITS_PER_CM;
  const W = piece.widthUnits;
  const H = piece.heightUnits;
  const pct = Math.max(8, Math.min(92, rule.positionPct)) / 100;

  if (rule.axis === "v_cut") {
    // Cắt chữ V đối xứng theo chiều Y (đỉnh V nằm ở tâm Y=H/2 tại xTip; 2 cánh hướng về Y=0 và Y=H tại xEdge)
    const xTip = W * pct;
    const deltaX = W * (Math.max(-30, Math.min(30, rule.diagonalDeltaPct ?? -12)) / 100);
    const xEdge = Math.max(W * 0.04, Math.min(W * 0.96, xTip + deltaX));
    const yMid = H * 0.5;

    // Nửa dưới: (xEdge, 0) -> (xTip, yMid)
    const dx1 = xTip - xEdge;
    const dy1 = yMid;
    const len1 = Math.hypot(dx1, dy1) || 1;
    const nx1 = dy1 / len1;
    const ny1 = -dx1 / len1;
    const d1 = nx1 * xEdge + ny1 * 0;

    // Nửa trên: (xTip, yMid) -> (xEdge, H)
    const dx2 = xEdge - xTip;
    const dy2 = yMid;
    const len2 = Math.hypot(dx2, dy2) || 1;
    const nx2 = dy2 / len2;
    const ny2 = -dx2 / len2;
    const d2 = nx2 * xTip + ny2 * yMid;

    const lowerHalf = clipPolygonHalfPlane(piece.polygon, 0, 1, yMid);
    const upperHalf = clipPolygonHalfPlane(piece.polygon, 0, -1, -yMid);

    const polyA = stitchHalvesAlongHorizontalY(
      clipPolygonHalfPlane(lowerHalf, nx1, ny1, d1 + seamUnits),
      clipPolygonHalfPlane(upperHalf, nx2, ny2, d2 + seamUnits),
      yMid
    );
    const netPolyA = stitchHalvesAlongHorizontalY(
      clipPolygonHalfPlane(lowerHalf, nx1, ny1, d1),
      clipPolygonHalfPlane(upperHalf, nx2, ny2, d2),
      yMid
    );
    const polyB = stitchHalvesAlongHorizontalY(
      clipPolygonHalfPlane(lowerHalf, -nx1, -ny1, -d1 + seamUnits),
      clipPolygonHalfPlane(upperHalf, -nx2, -ny2, -d2 + seamUnits),
      yMid
    );
    const netPolyB = stitchHalvesAlongHorizontalY(
      clipPolygonHalfPlane(lowerHalf, -nx1, -ny1, -d1),
      clipPolygonHalfPlane(upperHalf, -nx2, -ny2, -d2),
      yMid
    );

    const partA = buildFinalPieceFromPolygon(
      piece,
      polyA,
      piece.internals.filter((line) => {
        const m = line[Math.floor(line.length / 2)];
        return m.y <= yMid ? nx1 * m.x + ny1 * m.y <= d1 + seamUnits : nx2 * m.x + ny2 * m.y <= d2 + seamUnits;
      }),
      rule.partALabel?.trim() || `${piece.pieceName} (V-A)`,
      rule.partAGroup,
      "A",
      netPolyA,
      seamCm
    );
    const partB = buildFinalPieceFromPolygon(
      piece,
      polyB,
      piece.internals.filter((line) => {
        const m = line[Math.floor(line.length / 2)];
        return m.y <= yMid ? nx1 * m.x + ny1 * m.y >= d1 - seamUnits : nx2 * m.x + ny2 * m.y >= d2 - seamUnits;
      }),
      rule.partBLabel?.trim() || `${piece.pieceName} (V-B)`,
      rule.partBGroup,
      "B",
      netPolyB,
      seamCm
    );
    return {
      partA,
      partB,
      cutLinePreview: [
        { x: xEdge, y: 0 },
        { x: xTip, y: yMid },
      ],
    };
  }

  let pStart: Point2D;
  let pEnd: Point2D;
  let nx = 0;
  let ny = 0;
  let d = 0;

  if (rule.axis === "horizontal") {
    // Cắt ngang trên màn hình xem rập (theo chiều Y: Phần Trên = Y lớn hơn hoặc nhỏ hơn tùy SVG)
    // Trong hệ tọa độ local của piece: y=0 ở dưới, y=H ở trên.
    // Trong UI SVG ta lật y để y=H ở trên -> để user chọn % từ Đỉnh trên xuống:
    const cutY = H * (1 - pct);
    pStart = { x: 0, y: cutY };
    pEnd = { x: W, y: cutY };
    // Part A = phần trên (y >= cutY -> -y <= -cutY); Part B = phần dưới (y <= cutY -> +y <= +cutY)
    nx = 0;
    ny = -1;
    d = -cutY;
  } else if (rule.axis === "vertical") {
    const cutX = W * pct;
    pStart = { x: cutX, y: 0 };
    pEnd = { x: cutX, y: H };
    // Part A = phần trái (x <= cutX); Part B = phần phải (x >= cutX)
    nx = 1;
    ny = 0;
    d = cutX;
  } else {
    // Đường cắt xéo từ mép trái sang mép phải
    const deltaRatio = Math.max(-35, Math.min(35, rule.diagonalDeltaPct ?? 15)) / 100;
    const yLeft = H * (1 - Math.max(0.05, Math.min(0.95, pct - deltaRatio / 2)));
    const yRight = H * (1 - Math.max(0.05, Math.min(0.95, pct + deltaRatio / 2)));
    pStart = { x: 0, y: yLeft };
    pEnd = { x: W, y: yRight };
    // Pháp tuyến hướng xuống (về phía Part B, y nhỏ hơn):
    const dx = pEnd.x - pStart.x;
    const dy = pEnd.y - pStart.y;
    const len = Math.hypot(dx, dy) || 1;
    // Vector (dx, dy) đi sang phải -> pháp tuyến hướng xuống dưới là (dy, -dx)
    nx = dy / len;
    ny = -dx / len;
    d = nx * pStart.x + ny * pStart.y;
  }

  // Part A giữ phần nx*x + ny*y <= d, bù +0.7cm về phía Part B -> d + seamUnits
  const polyA = clipPolygonHalfPlane(piece.polygon, nx, ny, d + seamUnits);
  const netPolyA = clipPolygonHalfPlane(piece.polygon, nx, ny, d);
  // Part B giữ phần -(nx*x + ny*y) <= -d, bù +0.7cm về phía Part A -> -d + seamUnits
  const polyB = clipPolygonHalfPlane(piece.polygon, -nx, -ny, -d + seamUnits);
  const netPolyB = clipPolygonHalfPlane(piece.polygon, -nx, -ny, -d);

  // Giữ đường may tham chiếu (dài 0.3cm notch 2 đầu mép cắt gốc nếu giao với rập)
  const seamLineMarker = seamUnits > 0 ? [[pStart, pEnd]] : [];

  const partA = buildFinalPieceFromPolygon(
    piece,
    polyA,
    [...piece.internals.filter((line) => {
      const m = line[Math.floor(line.length / 2)];
      return nx * m.x + ny * m.y <= d + seamUnits;
    }), ...seamLineMarker.filter(() => false)],
    rule.partALabel?.trim() || `${piece.pieceName} (CHÍNH)`,
    rule.partAGroup,
    "A",
    netPolyA,
    seamCm
  );

  const partB = buildFinalPieceFromPolygon(
    piece,
    polyB,
    piece.internals.filter((line) => {
      const m = line[Math.floor(line.length / 2)];
      return nx * m.x + ny * m.y >= d - seamUnits;
    }),
    rule.partBLabel?.trim() || `${piece.pieceName} (PHỐI)`,
    rule.partBGroup,
    "B",
    netPolyB,
    seamCm
  );

  return {
    partA,
    partB,
    cutLinePreview: [pStart, pEnd],
  };
}

// ============ BỘ GIÁC SƠ ĐỒ MẬT ĐỘ CAO (0° / 180°, KHE HỞ 0MM, ĐA CHIẾN LƯỢC) ============

function transformPolygon(
  pts: Point2D[],
  widthUnits: number,
  heightUnits: number,
  rotation: NestRotation
): Point2D[] {
  if (rotation === 0) return pts.map((p) => ({ ...p }));
  if (rotation === 180) {
    return pts.map((p) => ({
      x: widthUnits - p.x,
      y: heightUnits - p.y,
    }));
  }
  if (rotation === 90) {
    return pts.map((p) => ({
      x: p.y,
      y: widthUnits - p.x,
    }));
  }
  return pts.map((p) => ({
    x: heightUnits - p.y,
    y: p.x,
  }));
}

export function isAuxiliaryStripPiece(piece: PltPiece): boolean {
  if (piece.category === "quan_lung" || piece.category === "co_tru") return true;
  if (piece.category === "than_truoc" || piece.category === "than_sau" || piece.category === "quan_than") {
    return false;
  }
  const minSide = Math.min(piece.widthCm, piece.heightCm);
  const maxSide = Math.max(piece.widthCm, piece.heightCm);
  return minSide <= 18 && maxSide / Math.max(1, minSide) >= 2.2;
}

type RasterTemplate = {
  rotation: NestRotation;
  wCells: number;
  hCells: number;
  areaCells: number;
  /** Với mỗi cột dx (0..wCells-1), lưu mảng bitmask (Uint32Array wordCount) theo trục Y */
  colWords: Uint32Array[];
  /** Mức độ phẳng/đặc ở mép trái (2 cột đầu) & mép phải (2 cột cuối) để khóa 0°↔180° chống hốc chết */
  leftSolidFrac: number;
  rightSolidFrac: number;
  /** Thứ tự cột kiểm tra nhanh (giữa -> 2 mép -> phần còn lại) để loại sớm va chạm trong O(1) */
  probeCols: number[];
  /** Cột tâm & độ dài dải bit 1 liên tiếp dài nhất tại cột tâm để lọc O(1) cột bàn không đủ khe hở */
  midProbeCol: number;
  midProbeMinRun: number;
  wordCount: number;
  poly: Point2D[];
  internals: Point2D[][];
};

// Lưới 0.3 cm (3 mm) + lọc khe hở dọc O(1) + trượt ép sát đa giác thực từng 1 mm -> cân bằng tốc độ & mật độ cao nhất
const RASTER_CELL_CM = 0.3;
const RASTER_CELL_UNITS = RASTER_CELL_CM * HPGL_UNITS_PER_CM; // 120 units = 3 mm

function maxContigBitsZeroOrOne(col: Uint32Array, totalBits: number, targetBit: 0 | 1): number {
  let best = 0;
  let cur = 0;
  const fullWords = Math.floor(totalBits / 32);
  const fullMatch = targetBit === 0 ? 0 : 0xffffffff;
  const fullSkip = targetBit === 0 ? 0xffffffff : 0;

  for (let w = 0; w < fullWords; w++) {
    const word = col[w] >>> 0;
    if (word === fullMatch) {
      cur += 32;
      if (cur > best) best = cur;
    } else if (word === fullSkip) {
      cur = 0;
    } else {
      for (let b = 0; b < 32; b++) {
        if (((word >>> b) & 1) === targetBit) {
          cur++;
          if (cur > best) best = cur;
        } else {
          cur = 0;
        }
      }
    }
  }
  for (let bitIdx = fullWords * 32; bitIdx < totalBits; bitIdx++) {
    const bit = (col[bitIdx >>> 5] >>> (bitIdx & 31)) & 1;
    if (bit === targetBit) {
      cur++;
      if (cur > best) best = cur;
    } else {
      cur = 0;
    }
  }
  return best;
}

function segmentsIntersectStrict(a: Point2D, b: Point2D, c: Point2D, d: Point2D): boolean {
  const ccw = (p1: Point2D, p2: Point2D, p3: Point2D) =>
    (p3.y - p1.y) * (p2.x - p1.x) - (p2.y - p1.y) * (p3.x - p1.x);
  const d1 = ccw(c, d, a);
  const d2 = ccw(c, d, b);
  const d3 = ccw(a, b, c);
  const d4 = ccw(a, b, d);
  return ((d1 > 1e-3 && d2 < -1e-3) || (d1 < -1e-3 && d2 > 1e-3)) &&
    ((d3 > 1e-3 && d4 < -1e-3) || (d3 < -1e-3 && d4 > 1e-3));
}

function polygonsOverlapExact(
  polyA: Point2D[],
  boxA: { minX: number; maxX: number; minY: number; maxY: number },
  polyB: Point2D[],
  boxB: { minX: number; maxX: number; minY: number; maxY: number }
): boolean {
  if (boxA.maxX <= boxB.minX + 1 || boxB.maxX <= boxA.minX + 1) return false;
  if (boxA.maxY <= boxB.minY + 1 || boxB.maxY <= boxA.minY + 1) return false;

  for (let i = 0; i < polyA.length; i++) {
    const a1 = polyA[i];
    const a2 = polyA[(i + 1) % polyA.length];
    for (let j = 0; j < polyB.length; j++) {
      const b1 = polyB[j];
      const b2 = polyB[(j + 1) % polyB.length];
      if (segmentsIntersectStrict(a1, a2, b1, b2)) return true;
    }
  }
  if (polyA.length > 0 && pointInPolygon(polyA[0].x, polyA[0].y, polyB)) return true;
  if (polyB.length > 0 && pointInPolygon(polyB[0].x, polyB[0].y, polyA)) return true;
  return false;
}

function rasterizePiece(
  piece: PltPiece,
  rotation: NestRotation,
  gapUnits: number
): RasterTemplate {
  const rotW = rotation === 90 || rotation === 270 ? piece.heightUnits : piece.widthUnits;
  const rotH = rotation === 90 || rotation === 270 ? piece.widthUnits : piece.heightUnits;
  const poly = transformPolygon(piece.polygon, piece.widthUnits, piece.heightUnits, rotation);
  const internals = piece.internals.map((ln) =>
    transformPolygon(ln, piece.widthUnits, piece.heightUnits, rotation)
  );
  const wCells = Math.max(1, Math.ceil((rotW + gapUnits) / RASTER_CELL_UNITS));
  const hCells = Math.max(1, Math.ceil((rotH + gapUnits) / RASTER_CELL_UNITS));
  const wordCount = Math.max(1, Math.ceil(hCells / 32));
  const colWords = Array.from({ length: wCells }, () => new Uint32Array(wordCount));

  // Scanline Y trên tâm ô + gờ mép mảnh 0.24 cell để bitmap tìm vị trí thô hoàn toàn không chồng đè mà không phình biên
  for (let cx = 0; cx < wCells; cx++) {
    const sampleX = Math.min(rotW - 1e-3, cx * RASTER_CELL_UNITS + RASTER_CELL_UNITS * 0.5);
    const ys: number[] = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      if ((a.x <= sampleX && b.x > sampleX) || (b.x <= sampleX && a.x > sampleX)) {
        const t = (sampleX - a.x) / (b.x - a.x);
        ys.push(a.y + t * (b.y - a.y));
      }
      const segMinX = Math.floor(Math.min(a.x, b.x) / RASTER_CELL_UNITS);
      const segMaxX = Math.floor(Math.max(a.x, b.x) / RASTER_CELL_UNITS);
      if (cx >= segMinX && cx <= segMaxX) {
        const cy1 = Math.max(0, Math.min(hCells - 1, Math.floor(Math.min(a.y, b.y) / RASTER_CELL_UNITS)));
        const cy2 = Math.max(0, Math.min(hCells - 1, Math.floor(Math.max(a.y, b.y) / RASTER_CELL_UNITS)));
        for (let cy = cy1; cy <= cy2; cy++) {
          const cellMidX = cx * RASTER_CELL_UNITS + RASTER_CELL_UNITS * 0.5;
          const cellMidY = cy * RASTER_CELL_UNITS + RASTER_CELL_UNITS * 0.5;
          if (pointToSegmentDistSq(cellMidX, cellMidY, a, b) <= (RASTER_CELL_UNITS * 0.24 + gapUnits) ** 2) {
            colWords[cx][cy >>> 5] |= 1 << (cy & 31);
          }
        }
      }
    }
    ys.sort((u, v) => u - v);
    for (let k = 0; k + 1 < ys.length; k += 2) {
      const cyStart = Math.max(0, Math.floor(ys[k] / RASTER_CELL_UNITS));
      const cyEnd = Math.min(hCells - 1, Math.floor(ys[k + 1] / RASTER_CELL_UNITS));
      for (let cy = cyStart; cy <= cyEnd; cy++) {
        colWords[cx][cy >>> 5] |= 1 << (cy & 31);
      }
    }
  }

  let areaCells = 0;
  for (let cx = 0; cx < wCells; cx++) {
    for (let w = 0; w < wordCount; w++) {
      let v = colWords[cx][w];
      while (v) {
        v &= v - 1;
        areaCells++;
      }
    }
  }

  const probeCols: number[] = [];
  const seenCols = new Set<number>();
  const seed = [
    Math.floor(wCells * 0.5),
    0,
    wCells - 1,
    Math.floor(wCells * 0.25),
    Math.floor(wCells * 0.75),
  ];
  for (const c of seed) {
    if (c >= 0 && c < wCells && !seenCols.has(c)) {
      seenCols.add(c);
      probeCols.push(c);
    }
  }
  for (let cx = 0; cx < wCells; cx++) {
    if (!seenCols.has(cx)) probeCols.push(cx);
  }
  const midProbeCol = Math.floor(wCells * 0.5);
  const midProbeMinRun = maxContigBitsZeroOrOne(colWords[midProbeCol], hCells, 1);

  const countColBits = (colIdx: number): number => {
    const col = colWords[Math.max(0, Math.min(wCells - 1, colIdx))];
    let c = 0;
    for (let w = 0; w < wordCount; w++) {
      let v = col[w];
      while (v) {
        v &= v - 1;
        c++;
      }
    }
    return c;
  };
  const leftSolidFrac = countColBits(Math.min(1, wCells - 1)) / Math.max(1, hCells);
  const rightSolidFrac = countColBits(Math.max(0, wCells - 2)) / Math.max(1, hCells);

  return {
    rotation,
    wCells,
    hCells,
    areaCells,
    colWords,
    leftSolidFrac,
    rightSolidFrac,
    probeCols,
    midProbeCol,
    midProbeMinRun,
    wordCount,
    poly,
    internals,
  };
}

function canPlaceRaster(
  boardCols: Uint32Array[],
  boardWordCount: number,
  boardHeightCells: number,
  tpl: RasterTemplate,
  gx: number,
  gy: number
): boolean {
  if (gy < 0 || gy + tpl.hCells > boardHeightCells) return false;
  const wordShift = gy >>> 5;
  const bitShift = gy & 31;
  const invShift = 32 - bitShift;
  const boardLen = boardCols.length;

  for (let i = 0; i < tpl.probeCols.length; i++) {
    const dx = tpl.probeCols[i];
    const bx = gx + dx;
    if (bx >= boardLen) continue;
    const col = boardCols[bx];
    const srcCol = tpl.colWords[dx];
    for (let w = 0; w < tpl.wordCount; w++) {
      const bits = srcCol[w];
      if (bits === 0) continue;
      const targetWord = wordShift + w;
      if (targetWord < boardWordCount && (col[targetWord] & (bits << bitShift)) !== 0) {
        return false;
      }
      if (bitShift !== 0 && targetWord + 1 < boardWordCount && (col[targetWord + 1] & (bits >>> invShift)) !== 0) {
        return false;
      }
    }
  }
  return true;
}

function popcount32(v: number): number {
  let x = v >>> 0;
  x = x - ((x >>> 1) & 0x55555555);
  x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
  return ((((x + (x >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24);
}

/** Đếm độ áp sát thật (popcount theo từng cell biên + phạt hốc kẹt giữa tường phẳng & cổ khoét cong) */
function computeContactScore(
  boardCols: Uint32Array[],
  boardWordCount: number,
  boardHeightCells: number,
  tpl: RasterTemplate,
  gx: number,
  gy: number
): number {
  let score = 0;
  // Áp sát biên trên / biên dưới khổ vải (lưu ý: tính điểm tỷ lệ với chiều dài mảnh áp biên)
  if (gy === 0 || gy + tpl.hCells === boardHeightCells) score += tpl.wCells * 4;
  if (gx === 0) {
    // Mép đầu bàn (x=0) thẳng tuyệt đối -> ưu tiên đặt cạnh phẳng (0° gấu lai) áp sát 0mm, phạt cạnh cổ khoét hốc
    score += tpl.hCells * 4;
    if (tpl.wCells >= 40) {
      if (tpl.leftSolidFrac >= 0.84) score += 260;
      else if (tpl.leftSolidFrac < 0.72) score -= 220;
    }
  }

  const leftCol = gx > 0 ? boardCols[gx - 1] : undefined;
  const leftCol2 = gx > 1 ? boardCols[gx - 2] : undefined;
  const rightCol = gx + tpl.wCells < boardCols.length ? boardCols[gx + tpl.wCells] : undefined;
  const wordShift = gy >>> 5;
  const bitShift = gy & 31;
  const invShift = 32 - bitShift;

  let leftOverlapBits = 0;
  let leftWallBits = 0;
  let trappedPocketBits = 0;
  const lookCol1 = tpl.colWords[Math.min(1, tpl.wCells - 1)];
  const lookCol3 = tpl.colWords[Math.min(4, tpl.wCells - 1)];

  for (let w = 0; w < tpl.wordCount; w++) {
    const tWord = wordShift + w;
    if (tWord >= boardWordCount) break;
    const leftEdgeBits = tpl.colWords[0][w];
    if (leftCol) {
      const boardBits = leftCol[tWord];
      const boardPrevBits = leftCol2 ? leftCol2[tWord] : boardBits;
      const wallMask = boardBits | boardPrevBits;
      leftWallBits += popcount32(wallMask);
      if (leftEdgeBits !== 0) {
        const kissMask =
          (wallMask & (leftEdgeBits << bitShift)) |
          (bitShift !== 0 && tWord + 1 < boardWordCount ? leftCol[tWord + 1] & (leftEdgeBits >>> invShift) : 0);
        leftOverlapBits += popcount32(kissMask);
      }
      // Phạt nặng nếu bên trái là bức tường phẳng (wallMask có bit) mà bên phải trong 1.2cm đầu của mảnh lại trống rỗng (hốc cổ kẹt giữa!)
      const edgeOccupied = (leftEdgeBits | lookCol1[w] | lookCol3[w]) << bitShift;
      const trapped = wallMask & ~edgeOccupied;
      trappedPocketBits += popcount32(trapped);
    }
    const rightEdgeBits = tpl.colWords[tpl.wCells - 1][w];
    if (rightCol && rightEdgeBits !== 0) {
      const overlap =
        (rightCol[tWord] & (rightEdgeBits << bitShift)) |
        (bitShift !== 0 && tWord + 1 < boardWordCount ? rightCol[tWord + 1] & (rightEdgeBits >>> invShift) : 0);
      score += popcount32(overlap) * 2;
    }
  }

  score += leftOverlapBits * 6;
  // Nếu tường bên trái đặc phẳng (>= 80% chiều cao mảnh) nhưng chỉ chạm vài điểm mỏm vai -> phạt mạnh để lật đầu phẳng (180°↔0°) áp sát tường!
  if (tpl.wCells >= 40 && leftWallBits >= tpl.hCells * 0.65) {
    if (tpl.leftSolidFrac >= 0.84) {
      score += 240;
    } else if (trappedPocketBits > tpl.hCells * 0.28) {
      score -= Math.min(340, trappedPocketBits * 3);
    }
  }

  // Kiểm tra áp sát theo chiều dọc trên 5 cột đặc trưng để mảnh tam giác/cong khóa răng cưa
  const checkCols = [
    0,
    Math.floor(tpl.wCells * 0.25),
    tpl.midProbeCol,
    Math.floor(tpl.wCells * 0.75),
    Math.max(0, tpl.wCells - 1),
  ];
  for (let c = 0; c < checkCols.length; c++) {
    const dx = checkCols[c];
    const col = boardCols[gx + dx];
    const prevCol = gx + dx > 0 ? boardCols[gx + dx - 1] : undefined;
    if (!col) continue;
    const srcCol = tpl.colWords[dx];
    for (let w = 0; w < tpl.wordCount; w++) {
      const bits = srcCol[w];
      if (bits === 0) continue;
      const tWord = wordShift + w;
      if (tWord < boardWordCount) {
        const placed = bits << bitShift;
        if ((col[tWord] & (placed << 1)) !== 0 || (col[tWord] & (placed >>> 1)) !== 0) score += 4;
        if (prevCol && (prevCol[tWord] & placed) !== 0) score += 2;
      }
    }
  }
  return score;
}

function stampRaster(
  boardCols: Uint32Array[],
  boardWordCount: number,
  tpl: RasterTemplate,
  gx: number,
  gy: number
): void {
  const wordShift = gy >>> 5;
  const bitShift = gy & 31;
  for (let dx = 0; dx < tpl.wCells; dx++) {
    while (boardCols.length <= gx + dx) {
      boardCols.push(new Uint32Array(boardWordCount));
    }
    const col = boardCols[gx + dx];
    const srcCol = tpl.colWords[dx];
    for (let w = 0; w < tpl.wordCount; w++) {
      const bits = srcCol[w];
      if (bits === 0) continue;
      const targetWord = wordShift + w;
      if (targetWord < boardWordCount) {
        col[targetWord] |= bits << bitShift;
      }
      if (bitShift !== 0 && targetWord + 1 < boardWordCount) {
        col[targetWord + 1] |= bits >>> (32 - bitShift);
      }
    }
  }
}

export interface AutoNestOptions {
  colorGroup: FabricColorGroup;
  markerName: string;
  bucketId?: string;
  bucketLabel?: string;
  fabricSku?: string;
  baseProductSp?: { productCode: string; spCount: number }[];
  productSpScale?: number;
  fabricWidthCm: number;
  totalSpInMarker: number;
  gapMm?: number;
  allowedRotations?: readonly NestRotation[];
  /** Cho phép chi tiết dải phụ (lưng quần Q LUNG, nẹp, cổ dải hẹp) xoay đứng 90°/270° như Optitex (>90%), trong khi giữ 0°/180° cho thân chính */
  allowAux90Deg?: boolean;
  /** Cho phép Tay áo (TAY) xoay đứng 90°/270° để lấp kín khe dọc giữa các cột thân (khi vải không kén chiều) */
  allowSleeve90Deg?: boolean;
  cmPerKg?: number;
  fastMode?: boolean;
}

type NestQueueEntry = { piece: PltPiece; colorGroup: FabricColorGroup; bundleCode: string };

function runSingleNestPass(
  orderedQueue: NestQueueEntry[],
  boardHeightCells: number,
  boardWordCount: number,
  getPieceRotations: (p: PltPiece, idx: number, rotBias: number) => readonly NestRotation[],
  getRaster: (p: PltPiece, rot: NestRotation) => RasterTemplate,
  startRotBias: number,
  placementPolicy: "tight" | "outer_pocket" = "tight"
): { placements: { entry: NestQueueEntry; xUnits: number; yUnits: number; tpl: RasterTemplate }[]; maxEndX: number; maxPlacedXUnits: number } {
  const boardCols: Uint32Array[] = [];
  const colEmptyCells: number[] = [];
  const colEmptyPrefix: number[] = [0];
  const colMaxEmptyRun: number[] = [];
  const placements: { entry: NestQueueEntry; xUnits: number; yUnits: number; tpl: RasterTemplate }[] = [];
  const placedBoxes: { poly: Point2D[]; box: { minX: number; maxX: number; minY: number; maxY: number } }[] = [];
  let maxUsedXCells = 0;
  let firstOpenCol = 0;
  let maxPlacedXUnits = 1400;
  const HEADER_LEFT_MARGIN_UNITS = 1400;
  const BOTTOM_MARGIN_UNITS = 160;
  const usableMaxYUnits = BOTTOM_MARGIN_UNITS + boardHeightCells * RASTER_CELL_UNITS + 40;
  const STEP_X = orderedQueue.length > 75 ? 2 : 1;
  const STEP_Y = orderedQueue.length > 75 ? 3 : 2;

  const hasCollisionAtUnits = (tpl: RasterTemplate, xUnits: number, yUnits: number): boolean => {
    if (xUnits < HEADER_LEFT_MARGIN_UNITS || yUnits < BOTTOM_MARGIN_UNITS) return true;
    const boxA = {
      minX: xUnits,
      maxX: xUnits + tpl.poly.reduce((m, p) => Math.max(m, p.x), 0),
      minY: yUnits,
      maxY: yUnits + tpl.poly.reduce((m, p) => Math.max(m, p.y), 0),
    };
    if (boxA.maxY > usableMaxYUnits) return true;
    let movedPoly: Point2D[] | null = null;
    for (const existing of placedBoxes) {
      if (boxA.maxX <= existing.box.minX + 1 || existing.box.maxX <= boxA.minX + 1) continue;
      if (boxA.maxY <= existing.box.minY + 1 || existing.box.maxY <= boxA.minY + 1) continue;
      if (!movedPoly) {
        movedPoly = tpl.poly.map((p) => ({ x: p.x + xUnits, y: p.y + yUnits }));
      }
      if (polygonsOverlapExact(movedPoly, boxA, existing.poly, existing.box)) {
        return true;
      }
    }
    return false;
  };

  for (let idx = 0; idx < orderedQueue.length; idx++) {
    const entry = orderedQueue[idx];
    let best: { gx: number; gy: number; endX: number; rightEdge: number; contact: number; tpl: RasterTemplate } | null = null;
    const rotOrder = getPieceRotations(entry.piece, idx, startRotBias);

    while (firstOpenCol < colEmptyCells.length && colEmptyCells[firstOpenCol] <= 8) {
      firstOpenCol++;
    }

    for (const rot of rotOrder) {
      const tpl = getRaster(entry.piece, rot);
      if (tpl.hCells > boardHeightCells) continue;

      let rotFirstHitGx: number | null = null;
      const maxScanX = best ? Math.min(maxUsedXCells, best.rightEdge - tpl.wCells + 2) : maxUsedXCells;
      for (let gx = firstOpenCol; gx <= maxScanX; gx += STEP_X) {
        if (rotFirstHitGx !== null && best && best.endX <= maxUsedXCells && gx > rotFirstHitGx + 8) break;
        if (rotFirstHitGx !== null && gx > rotFirstHitGx + 18) break;
        const rightEdge = gx + tpl.wCells;
        if (best && rightEdge > best.endX && best.endX <= maxUsedXCells) break;

        const midCheckCol = gx + tpl.midProbeCol;
        const midRunAvail = midCheckCol < colMaxEmptyRun.length ? colMaxEmptyRun[midCheckCol] : boardHeightCells;
        if (midRunAvail < tpl.midProbeMinRun) continue;

        const endCol = gx + tpl.wCells;
        const prefLen = colEmptyCells.length;
        const availCells =
          (endCol <= prefLen
            ? colEmptyPrefix[endCol]
            : colEmptyPrefix[prefLen] + (endCol - prefLen) * boardHeightCells) -
          (gx <= prefLen
            ? colEmptyPrefix[gx]
            : colEmptyPrefix[prefLen] + (gx - prefLen) * boardHeightCells);
        if (availCells < tpl.areaCells) continue;

        let colHasValid = false;
        let prevValid = false;
        const topGy = boardHeightCells - tpl.hCells;

        for (let gy = 0; gy <= topGy; gy += STEP_Y) {
          const ok = canPlaceRaster(boardCols, boardWordCount, boardHeightCells, tpl, gx, gy);
          if (!ok) {
            prevValid = false;
            continue;
          }
          colHasValid = true;
          const nextOk =
            gy + STEP_Y <= topGy && canPlaceRaster(boardCols, boardWordCount, boardHeightCells, tpl, gx, gy + STEP_Y);
          // Chỉ chấm điểm các vị trí áp sát mép vùng trống (đầu dải dưới hoặc đầu dải trên), tránh đánh giá điểm giữa khoảng trống
          if (prevValid && nextOk && gy > 0 && gy < topGy) {
            prevValid = true;
            continue;
          }
          prevValid = true;

          let tightGx = gx;
          while (tightGx > firstOpenCol && canPlaceRaster(boardCols, boardWordCount, boardHeightCells, tpl, tightGx - 1, gy)) {
            tightGx--;
          }
          const tightRight = tightGx + tpl.wCells;
          const endX = Math.max(maxUsedXCells, tightRight);
          const contact = computeContactScore(boardCols, boardWordCount, boardHeightCells, tpl, tightGx, gy);
          const edgeDist = Math.min(gy, topGy - gy);
          // Chế độ outer_pocket: mảnh thân lớn ép sát 2 biên trên/dưới để chừa hốc hành lang giữa cho tay & mảnh nhỏ lọt vào
          const isLargeTorso = tpl.hCells >= boardHeightCells * 0.24;
          const policyEdgePenalty =
            placementPolicy === "outer_pocket" && isLargeTorso ? edgeDist * 2 : edgeDist;
          const effectiveContact =
            placementPolicy === "outer_pocket" && !isLargeTorso
              ? contact + (tightRight <= maxUsedXCells ? 18 : 0)
              : contact;

          const curBestYDist = best ? Math.min(best.gy, topGy - best.gy) : 0;
          const endDiff = best ? endX - best.endX : -9999;
          const curScore = endX * 22 + tightRight * 10 - effectiveContact * 0.14 + policyEdgePenalty * 0.6;
          const bestScore = best
            ? best.endX * 22 + best.rightEdge * 10 - best.contact * 0.14 + (placementPolicy === "outer_pocket" && isLargeTorso ? curBestYDist * 2 : curBestYDist) * 0.6
            : Infinity;

          const isBetter =
            !best ||
            endDiff < -2 ||
            (endDiff <= 2 &&
              (curScore < bestScore - 1e-4 ||
                (Math.abs(curScore - bestScore) <= 1e-4 && tightGx < best.gx)));

          if (isBetter) {
            best = { gx: tightGx, gy, endX, rightEdge: tightRight, contact: effectiveContact, tpl };
          }
        }

        if (topGy % STEP_Y !== 0 && canPlaceRaster(boardCols, boardWordCount, boardHeightCells, tpl, gx, topGy)) {
          colHasValid = true;
          let tightGx = gx;
          while (tightGx > firstOpenCol && canPlaceRaster(boardCols, boardWordCount, boardHeightCells, tpl, tightGx - 1, topGy)) {
            tightGx--;
          }
          const tightRight = tightGx + tpl.wCells;
          const endX = Math.max(maxUsedXCells, tightRight);
          const contact = computeContactScore(boardCols, boardWordCount, boardHeightCells, tpl, tightGx, topGy);
          const isBetter =
            !best ||
            endX < best.endX ||
            (endX === best.endX &&
              (tightRight < best.rightEdge ||
                (tightRight === best.rightEdge && (tightGx < best.gx || (tightGx === best.gx && contact > best.contact)))));
          if (isBetter) {
            best = { gx: tightGx, gy: topGy, endX, rightEdge: tightRight, contact, tpl };
          }
        }

        if (colHasValid && rotFirstHitGx === null) {
          rotFirstHitGx = gx;
        }
      }
    }

    if (!best) {
      const tpl = getRaster(entry.piece, 0);
      best = { gx: maxUsedXCells, gy: 0, endX: maxUsedXCells + tpl.wCells, rightEdge: maxUsedXCells + tpl.wCells, contact: 0, tpl };
    }

    // Trượt ép sát đa giác thực 2D (-X và chéo ±Y) để mảnh lọt sâu vào đường cong nách/cổ -> khe hở 0.0 mm thật
    let xUnits = HEADER_LEFT_MARGIN_UNITS + best.gx * RASTER_CELL_UNITS;
    let yUnits = BOTTOM_MARGIN_UNITS + best.gy * RASTER_CELL_UNITS;
    for (let guard = 0; guard < 12 && hasCollisionAtUnits(best.tpl, xUnits, yUnits); guard++) {
      xUnits += HPGL_UNITS_PER_MM * 2;
    }
    const SLIDE_STEP = HPGL_UNITS_PER_MM; // 1 mm = 40 units
    for (let step = 0; step < 22; step++) {
      if (!hasCollisionAtUnits(best.tpl, xUnits - SLIDE_STEP, yUnits)) {
        xUnits -= SLIDE_STEP;
      } else if (!hasCollisionAtUnits(best.tpl, xUnits - SLIDE_STEP, yUnits - SLIDE_STEP)) {
        xUnits -= SLIDE_STEP;
        yUnits -= SLIDE_STEP;
      } else if (!hasCollisionAtUnits(best.tpl, xUnits - SLIDE_STEP, yUnits + SLIDE_STEP)) {
        xUnits -= SLIDE_STEP;
        yUnits += SLIDE_STEP;
      } else {
        break;
      }
    }
    const midYUnits = BOTTOM_MARGIN_UNITS + Math.floor((boardHeightCells * RASTER_CELL_UNITS) / 2);
    const yDir = yUnits + best.tpl.hCells * RASTER_CELL_UNITS * 0.5 <= midYUnits ? -SLIDE_STEP : SLIDE_STEP;
    for (let step = 0; step < 8; step++) {
      if (!hasCollisionAtUnits(best.tpl, xUnits, yUnits + yDir)) {
        yUnits += yDir;
      } else {
        break;
      }
    }

    const finalGx = Math.max(0, Math.floor((xUnits - HEADER_LEFT_MARGIN_UNITS) / RASTER_CELL_UNITS));
    const finalGy = Math.max(0, Math.floor((yUnits - BOTTOM_MARGIN_UNITS) / RASTER_CELL_UNITS));
    stampRaster(boardCols, boardWordCount, best.tpl, finalGx, finalGy);
    while (colEmptyCells.length < finalGx + best.tpl.wCells) {
      const nextPref = colEmptyPrefix[colEmptyPrefix.length - 1] + boardHeightCells;
      colEmptyCells.push(boardHeightCells);
      colEmptyPrefix.push(nextPref);
      colMaxEmptyRun.push(boardHeightCells);
    }
    for (let dx = 0; dx < best.tpl.wCells; dx++) {
      const cx = finalGx + dx;
      let used = 0;
      const col = boardCols[cx];
      for (let w = 0; w < boardWordCount; w++) {
        let v = col[w];
        while (v) {
          v &= v - 1;
          used++;
        }
      }
      colEmptyCells[cx] = Math.max(0, boardHeightCells - used);
      colMaxEmptyRun[cx] = maxContigBitsZeroOrOne(col, boardHeightCells, 0);
    }
    for (let c = finalGx; c < colEmptyCells.length; c++) {
      colEmptyPrefix[c + 1] = colEmptyPrefix[c] + colEmptyCells[c];
    }

    const finalPoly = best.tpl.poly.map((p) => ({ x: Math.round(p.x + xUnits), y: Math.round(p.y + yUnits) }));
    const box = computeBBox(finalPoly);
    placedBoxes.push({ poly: finalPoly, box });

    maxUsedXCells = Math.max(maxUsedXCells, finalGx + best.tpl.wCells);
    if (box.maxX > maxPlacedXUnits) maxPlacedXUnits = box.maxX;

    placements.push({ entry, xUnits, yUnits, tpl: best.tpl });
  }

  return { placements, maxEndX: maxUsedXCells, maxPlacedXUnits };
}

export function autoNestMarker(
  items: NestingPieceInput[],
  options: AutoNestOptions
): NestedMarkerResult {
  const fabricWidthCm = Math.max(40, Number(options.fabricWidthCm) || 182);
  const gapUnits = Math.max(0, (options.gapMm ?? DEFAULT_NESTING_GAP_MM) * HPGL_UNITS_PER_MM);
  const rotations = options.allowedRotations?.length ? options.allowedRotations : ALLOWED_NESTING_ROTATIONS;
  // Trừ biên vải thực tế 0.8 cm (0.4 cm mỗi mép khổ vải, khớp file .PLT xưởng)
  const usableHeightUnits = Math.max(40 * HPGL_UNITS_PER_CM, (fabricWidthCm - 0.8) * HPGL_UNITS_PER_CM);
  const boardHeightCells = Math.max(10, Math.floor(usableHeightUnits / RASTER_CELL_UNITS));
  const boardWordCount = Math.ceil(boardHeightCells / 32);

  const baseQueue: NestQueueEntry[] = [];
  for (const item of items) {
    const qty = Math.max(0, Math.round(item.quantity));
    for (let q = 0; q < qty; q++) {
      baseQueue.push({
        piece: item.templatePiece,
        colorGroup: item.colorGroup,
        bundleCode: item.templatePiece.bundleCode || String.fromCharCode(65 + (q % 26)),
      });
    }
  }

  const rasterCache = new Map<string, RasterTemplate>();
  const getRaster = (p: PltPiece, rot: NestRotation): RasterTemplate => {
    const key = `${p.id}_${p.pieceName}_${p.size}_${p.widthUnits}x${p.heightUnits}_${rot}`;
    let hit = rasterCache.get(key);
    if (!hit) {
      hit = rasterizePiece(p, rot, gapUnits);
      rasterCache.set(key, hit);
    }
    return hit;
  };

  const getPieceRotations = (p: PltPiece, idx: number, rotBias: number): readonly NestRotation[] => {
    if (options.allowAux90Deg && isAuxiliaryStripPiece(p)) {
      const alreadyVertical = p.heightUnits > p.widthUnits * 1.4;
      const pairFlip = (idx + rotBias) % 2 === 1;
      if (alreadyVertical) {
        return pairFlip ? ([180, 0, 270, 90] as const) : ([0, 180, 90, 270] as const);
      }
      return pairFlip ? ([270, 90, 180, 0] as const) : ([90, 270, 0, 180] as const);
    }
    if (options.allowSleeve90Deg && p.category === "tay") {
      const pairFlip = (idx + rotBias) % 2 === 1;
      return pairFlip ? ([180, 0, 270, 90] as const) : ([0, 180, 90, 270] as const);
    }
    if (rotations.length > 1 && (idx + rotBias) % 2 === 1) {
      return [rotations[1], rotations[0], ...rotations.slice(2)];
    }
    return rotations;
  };

  // Xây dựng các thứ tự chiến lược tối ưu mật độ + học từ Gerber AccuMark & Optitex
  const nestStartMs = Date.now();
  const timeBudgetMs = options.fastMode ? 1300 : 5200;

  const byAreaDesc = [...baseQueue].sort(
    (a, b) => b.piece.areaCm2 - a.piece.areaCm2 || b.piece.heightUnits - a.piece.heightUnits
  );
  const byHeightDesc = [...baseQueue].sort(
    (a, b) => b.piece.heightUnits - a.piece.heightUnits || b.piece.areaCm2 - a.piece.areaCm2
  );
  // Chiến lược Gerber Sleeve-Corridor Wave (chuẩn bo-tron 87-90%+):
  // Ghép đôi 1 thân cao nhất + 1 thân thấp nhất (VD 3XL+L ≈ 110cm) ở 2 biên (outer_pocket), chừa hành lang giữa 70-74cm để nhồi trọn 3 dải tay!
  const buildGerberCorridorWaveQueue = (bigToSmall: boolean): NestQueueEntry[] => {
    const torsPool = [...byAreaDesc.filter(
      (e) => e.piece.category === "than_truoc" || e.piece.category === "than_sau" || e.piece.category === "quan_than"
    )].sort((a, b) => b.piece.heightUnits - a.piece.heightUnits || b.piece.areaCm2 - a.piece.areaCm2);
    const pairedTorsos: NestQueueEntry[] = [];
    let lo = 0;
    let hi = torsPool.length - 1;
    while (lo <= hi) {
      if (bigToSmall) {
        pairedTorsos.push(torsPool[lo++]);
        if (lo <= hi) pairedTorsos.push(torsPool[hi--]);
      } else {
        pairedTorsos.push(torsPool[hi--]);
        if (lo <= hi) pairedTorsos.push(torsPool[lo++]);
      }
    }
    const sleeves = byAreaDesc.filter((e) => e.piece.category === "tay");
    const smalls = byAreaDesc.filter(
      (e) =>
        e.piece.category !== "than_truoc" &&
        e.piece.category !== "than_sau" &&
        e.piece.category !== "quan_than" &&
        e.piece.category !== "tay"
    );
    const out: NestQueueEntry[] = [];
    let ti = 0;
    let si = 0;
    let mi = 0;
    let wave = 0;
    while (ti < pairedTorsos.length || si < sleeves.length || mi < smalls.length) {
      const torsoCount = wave % 2 === 0 ? 2 : 3;
      const sleeveCount = wave % 2 === 0 ? 3 : 1;
      for (let k = 0; k < torsoCount && ti < pairedTorsos.length; k++) out.push(pairedTorsos[ti++]);
      for (let k = 0; k < sleeveCount && si < sleeves.length; k++) out.push(sleeves[si++]);
      if (mi < smalls.length) {
        const sTake = Math.min(2, smalls.length - mi);
        for (let k = 0; k < sTake; k++) out.push(smalls[mi++]);
      }
      wave++;
    }
    return out;
  };
  const gerberCorridorWaveDesc = buildGerberCorridorWaveQueue(true);
  const gerberCorridorWaveAsc = buildGerberCorridorWaveQueue(false);
  // Chiến lược Gerber Paired-Mirror: ghép cặp Thân theo nhóm cao gần nhau + chèn Tay/Trụ/Cổ sau mỗi cụm để nhồi kín khe hở giữa cặp thân
  const buildGerberPairedQueue = (): NestQueueEntry[] => {
    const torsos = byAreaDesc.filter(
      (e) => e.piece.category === "than_truoc" || e.piece.category === "than_sau" || e.piece.category === "quan_than"
    );
    const sleeves = byAreaDesc.filter((e) => e.piece.category === "tay");
    const smalls = byAreaDesc.filter(
      (e) =>
        e.piece.category !== "than_truoc" &&
        e.piece.category !== "than_sau" &&
        e.piece.category !== "quan_than" &&
        e.piece.category !== "tay"
    );
    const out: NestQueueEntry[] = [];
    let ti = 0;
    let si = 0;
    let mi = 0;
    const perClusterSleeves = Math.max(1, Math.ceil(sleeves.length / Math.max(1, Math.ceil(torsos.length / 4))));
    const perClusterSmalls = Math.max(1, Math.ceil(smalls.length / Math.max(1, Math.ceil(torsos.length / 4))));
    while (ti < torsos.length || si < sleeves.length || mi < smalls.length) {
      for (let k = 0; k < 4 && ti < torsos.length; k++) out.push(torsos[ti++]);
      for (let k = 0; k < perClusterSleeves && si < sleeves.length; k++) out.push(sleeves[si++]);
      for (let k = 0; k < perClusterSmalls && mi < smalls.length; k++) out.push(smalls[mi++]);
    }
    return out;
  };
  const gerberPairedQueue = buildGerberPairedQueue();
  // Chiến lược Optitex 1: Xen kẽ cụm Thân lớn -> cụm Tay/Phối vừa để mảnh nhỏ chui vào hốc giữa trước khi cột sau bịt kín
  const bigPieces = byAreaDesc.filter((e) => e.piece.areaCm2 >= 1100);
  const mediumPieces = byAreaDesc.filter((e) => e.piece.areaCm2 >= 260 && e.piece.areaCm2 < 1100);
  const smallTrimPieces = byAreaDesc.filter((e) => e.piece.areaCm2 < 260);
  const interleavedPocketQueue: NestQueueEntry[] = [];
  let bi = 0, mi = 0, si = 0;
  while (bi < bigPieces.length || mi < mediumPieces.length || si < smallTrimPieces.length) {
    for (let k = 0; k < 3 && bi < bigPieces.length; k++) interleavedPocketQueue.push(bigPieces[bi++]);
    for (let k = 0; k < 2 && mi < mediumPieces.length; k++) interleavedPocketQueue.push(mediumPieces[mi++]);
    if (si < smallTrimPieces.length) {
      interleavedPocketQueue.push(smallTrimPieces[si++]);
    }
  }

  // Chiến lược Optitex 2: Gom các mảnh cùng hình dạng (tam giác tay, vành cổ C, phối sườn) liền nhau để khóa răng cưa 0°↔180°
  const sameShapeZipperQueue = [...baseQueue].sort(
    (a, b) =>
      a.piece.pieceName.localeCompare(b.piece.pieceName) ||
      b.piece.areaCm2 - a.piece.areaCm2
  );

  // Chiến lược Optitex 3 (TINA-15 92.82% & BAN-209 90.34% & BO TRON MAU 87.16%):
  // - corridorQueue: Lưng/cổ dải hẹp + Thân ép 2 biên + Quần/Tay nhồi hành lang giữa (luôn chạy kể cả khi giữ 0/180)
  // - bodiesThenPocketsAsc: Thân nhỏ (L/XL) đặt 2 biên tạo hốc lớn -> Tay nhồi hốc -> Thân lớn 2XL/3XL xếp 3 tầng -> Viền cổ lấp khe dọc
  const auxStrips = byAreaDesc.filter((e) => isAuxiliaryStripPiece(e.piece));
  const nonAuxBody = byAreaDesc.filter((e) => !isAuxiliaryStripPiece(e.piece));
  const shirtBodies = nonAuxBody.filter((e) => e.piece.category === "than_truoc" || e.piece.category === "than_sau");
  const pantAndSleeves = nonAuxBody.filter((e) => e.piece.category !== "than_truoc" && e.piece.category !== "than_sau");
  const corridorQueue: NestQueueEntry[] = [...auxStrips, ...shirtBodies, ...pantAndSleeves];

  const pureBodiesDesc = byAreaDesc.filter(
    (e) => e.piece.category === "than_truoc" || e.piece.category === "than_sau" || e.piece.category === "quan_than"
  );
  const pureBodiesAsc = [...pureBodiesDesc].reverse();
  const nonBodiesDesc = byAreaDesc.filter(
    (e) => e.piece.category !== "than_truoc" && e.piece.category !== "than_sau" && e.piece.category !== "quan_than"
  );
  const bodiesAscPocketQueue: NestQueueEntry[] = [...pureBodiesAsc, ...nonBodiesDesc];
  const bodiesDescPocketQueue: NestQueueEntry[] = [...pureBodiesDesc, ...nonBodiesDesc];

  // Chiến lược Optitex 4 (Column-Mix Size Packing): ghép trộn size lớn+nhỏ + tay vào từng cột 180cm thay vì dồn hết tay ra đuôi bàn
  const buildColumnMixQueue = (source: NestQueueEntry[], preferLargestFirst: boolean): NestQueueEntry[] => {
    const usableH = usableHeightUnits / HPGL_UNITS_PER_CM;
    const pool = [...source].sort((a, b) =>
      preferLargestFirst ? b.piece.heightCm - a.piece.heightCm : a.piece.heightCm - b.piece.heightCm
    );
    const bodyCats = new Set(["than_truoc", "than_sau", "quan_than"]);
    const remaining = [...pool];
    const mixed: NestQueueEntry[] = [];
    while (remaining.length > 0) {
      let remH = usableH + 1.5; // cho phép lồng nhẹ phần eo/nách ~1.5 cm
      // Chọn thân lớn nhất làm hạt nhân cột mới (nếu còn thân)
      const firstIdx = remaining.findIndex((e) => bodyCats.has(e.piece.category));
      const seedIdx = firstIdx >= 0 ? firstIdx : 0;
      const seed = remaining.splice(seedIdx, 1)[0];
      mixed.push(seed);
      remH -= seed.piece.heightCm;
      // Tìm thêm các thân vừa khớp phần chiều cao cột còn lại (VD: 3XL + 2XL + L hoặc XL + L + TAY)
      while (remaining.length > 0 && remH >= 15) {
        const fitIdx = remaining.findIndex((e) => {
          const effH =
            options.allowSleeve90Deg && e.piece.category === "tay"
              ? Math.min(e.piece.heightCm, e.piece.widthCm)
              : options.allowAux90Deg && isAuxiliaryStripPiece(e.piece)
                ? Math.min(e.piece.heightCm, e.piece.widthCm)
                : e.piece.heightCm;
          return effH <= remH;
        });
        if (fitIdx < 0) break;
        const picked = remaining.splice(fitIdx, 1)[0];
        const usedH =
          options.allowSleeve90Deg && picked.piece.category === "tay"
            ? Math.min(picked.piece.heightCm, picked.piece.widthCm)
            : options.allowAux90Deg && isAuxiliaryStripPiece(picked.piece)
              ? Math.min(picked.piece.heightCm, picked.piece.widthCm)
              : picked.piece.heightCm;
        mixed.push(picked);
        remH -= usedH;
      }
    }
    return mixed;
  };

  const columnMixDescQueue = buildColumnMixQueue(byAreaDesc, true);
  const columnMixAscQueue = buildColumnMixQueue(byAreaDesc, false);

  const strategyCandidates: { queue: NestQueueEntry[]; policy: "tight" | "outer_pocket"; rotBias: number }[] = [
    { queue: gerberCorridorWaveDesc, policy: "outer_pocket", rotBias: 0 },
    { queue: gerberCorridorWaveAsc, policy: "outer_pocket", rotBias: 1 },
    { queue: gerberPairedQueue, policy: "tight", rotBias: 0 },
    { queue: corridorQueue, policy: "outer_pocket", rotBias: 0 },
    { queue: columnMixDescQueue, policy: "tight", rotBias: 0 },
    { queue: columnMixAscQueue, policy: "outer_pocket", rotBias: 1 },
    { queue: byAreaDesc, policy: "tight", rotBias: 0 },
    { queue: bodiesDescPocketQueue, policy: "outer_pocket", rotBias: 0 },
    { queue: bodiesAscPocketQueue, policy: "outer_pocket", rotBias: 1 },
    { queue: byHeightDesc, policy: "tight", rotBias: 0 },
    { queue: interleavedPocketQueue, policy: "outer_pocket", rotBias: 1 },
    { queue: sameShapeZipperQueue, policy: "tight", rotBias: 1 },
    {
      queue: [...baseQueue].sort((a, b) => b.piece.widthUnits - a.piece.widthUnits || b.piece.areaCm2 - a.piece.areaCm2),
      policy: "tight",
      rotBias: 0,
    },
  ];
  const activeStrategies = options.fastMode ? strategyCandidates.slice(0, 7) : strategyCandidates;

  let bestPass: ReturnType<typeof runSingleNestPass> | null = null;
  let bestOrderedQueue = baseQueue;
  let bestPolicy: "tight" | "outer_pocket" = "tight";

  for (let sIdx = 0; sIdx < activeStrategies.length; sIdx++) {
    if (sIdx >= 3 && Date.now() - nestStartMs > timeBudgetMs) break;
    const st = activeStrategies[sIdx];
    const pass = runSingleNestPass(
      st.queue,
      boardHeightCells,
      boardWordCount,
      getPieceRotations,
      getRaster,
      st.rotBias,
      st.policy
    );
    if (!bestPass || pass.maxPlacedXUnits < bestPass.maxPlacedXUnits) {
      bestPass = pass;
      bestOrderedQueue = st.queue;
      bestPolicy = st.policy;
    }
  }

  // Tinh chỉnh cục bộ kiểu Simulated Annealing (nhiều vòng hoán đổi mảnh đuôi + đảo cặp cột)
  const swapRounds = options.fastMode ? 5 : 18;
  let saSeed = 133791;
  const nextRand = () => {
    saSeed = (saSeed * 1664525 + 1013904223) >>> 0;
    return saSeed / 4294967296;
  };
  if (bestPass && bestOrderedQueue.length >= 6) {
    for (let round = 0; round < swapRounds; round++) {
      if (Date.now() - nestStartMs > timeBudgetMs) break;
      const tailThreshold = bestPass.maxPlacedXUnits * 0.72;
      const tailIdxs = bestPass.placements
        .map((pl, idx) => ({ idx, endX: pl.xUnits + pl.entry.piece.widthUnits, area: pl.entry.piece.areaCm2 }))
        .filter((item) => item.endX >= tailThreshold)
        .sort((a, b) => b.area - a.area)
        .slice(0, 6);

      const mutated = [...bestOrderedQueue];
      if (tailIdxs.length > 0 && round % 3 !== 2) {
        // Kéo 1 mảnh đang bị lòi ra đuôi vào vùng giữa/đầu để lấp hốc trống
        const pick = tailIdxs[Math.floor(nextRand() * tailIdxs.length)];
        const [moved] = mutated.splice(pick.idx, 1);
        const insertPos = Math.min(mutated.length - 1, Math.floor(nextRand() * mutated.length * 0.65));
        mutated.splice(insertPos, 0, moved);
      } else {
        // Hoán đổi chéo 2 mảnh ở nửa đầu và nửa sau (trộn size & tay vào hốc)
        const i1 = Math.floor(nextRand() * mutated.length);
        const i2 = Math.floor(nextRand() * mutated.length);
        if (i1 !== i2) {
          const tmp = mutated[i1];
          mutated[i1] = mutated[i2];
          mutated[i2] = tmp;
        }
      }

      const tryPolicy: "tight" | "outer_pocket" = round % 2 === 0 ? bestPolicy : (bestPolicy === "tight" ? "outer_pocket" : "tight");
      const pass = runSingleNestPass(mutated, boardHeightCells, boardWordCount, getPieceRotations, getRaster, round % 2, tryPolicy);
      if (pass.maxPlacedXUnits < bestPass.maxPlacedXUnits) {
        bestPass = pass;
        bestOrderedQueue = mutated;
        bestPolicy = tryPolicy;
      }
    }
  }

  const finalPass = bestPass || runSingleNestPass(baseQueue, boardHeightCells, boardWordCount, getPieceRotations, getRaster, 0, "tight");
  const HEADER_LEFT_MARGIN_UNITS = 1400;
  const BOTTOM_MARGIN_UNITS = 160;
  const usableMaxYUnits = BOTTOM_MARGIN_UNITS + usableHeightUnits;

  // Nén trượt đa giác thực toàn bàn lần cuối (Post-BLF 1mm Polygon Compaction) -> khử sạch khe hở 2-10mm do lưới rời rạc
  const mutableItems = finalPass.placements.map((pl) => {
    const poly = pl.tpl.poly.map((pt) => ({ x: Math.round(pt.x + pl.xUnits), y: Math.round(pt.y + pl.yUnits) }));
    return { pl, xUnits: pl.xUnits, yUnits: pl.yUnits, poly, box: computeBBox(poly) };
  });
  const orderByX = mutableItems.map((_, idx) => idx).sort((a, b) => mutableItems[a].xUnits - mutableItems[b].xUnits);
  const midYBoard = BOTTOM_MARGIN_UNITS + usableHeightUnits * 0.5;
  for (const idx of orderByX) {
    const cur = mutableItems[idx];
    const collides = (dx: number, dy: number): boolean => {
      const nbMinX = cur.box.minX + dx;
      const nbMaxX = cur.box.maxX + dx;
      const nbMinY = cur.box.minY + dy;
      const nbMaxY = cur.box.maxY + dy;
      if (nbMinX < HEADER_LEFT_MARGIN_UNITS || nbMinY < BOTTOM_MARGIN_UNITS || nbMaxY > usableMaxYUnits) return true;
      const movedBox = { minX: nbMinX, maxX: nbMaxX, minY: nbMinY, maxY: nbMaxY };
      let shiftedPoly: Point2D[] | null = null;
      for (let j = 0; j < mutableItems.length; j++) {
        if (j === idx) continue;
        const other = mutableItems[j];
        if (nbMaxX <= other.box.minX + 1 || other.box.maxX <= nbMinX + 1) continue;
        if (nbMaxY <= other.box.minY + 1 || other.box.maxY <= nbMinY + 1) continue;
        if (!shiftedPoly) {
          shiftedPoly = cur.poly.map((pt) => ({ x: pt.x + dx, y: pt.y + dy }));
        }
        if (polygonsOverlapExact(shiftedPoly, movedBox, other.poly, other.box)) return true;
      }
      return false;
    };

    let accDx = 0;
    let accDy = 0;
    // Nén thô 4mm (-160u) rồi tinh chỉnh 1mm (-40u) về trái + trượt chéo NFP theo đường xéo tam giác/đường cong
    for (let s = 0; s < 10 && !collides(accDx - 160, accDy); s++) accDx -= 160;
    for (let s = 0; s < 14 && !collides(accDx - 40, accDy); s++) accDx -= 40;
    const yStep = (cur.box.minY + cur.box.maxY) * 0.5 <= midYBoard ? -40 : 40;
    for (let s = 0; s < 8 && !collides(accDx, accDy + yStep); s++) accDy += yStep;
    // Trượt chéo (-X, -Y) và (-X, +Y) để mảnh tam giác/cổ cong lọt sâu vào khe răng cưa
    for (let s = 0; s < 14; s++) {
      if (!collides(accDx - 40, accDy - 40)) {
        accDx -= 40;
        accDy -= 40;
      } else if (!collides(accDx - 40, accDy + 40)) {
        accDx -= 40;
        accDy += 40;
      } else {
        break;
      }
    }
    for (let s = 0; s < 6 && !collides(accDx - 40, accDy); s++) accDx -= 40;

    if (accDx !== 0 || accDy !== 0) {
      cur.xUnits += accDx;
      cur.yUnits += accDy;
      cur.poly = cur.poly.map((pt) => ({ x: pt.x + accDx, y: pt.y + accDy }));
      cur.box = {
        minX: cur.box.minX + accDx,
        maxX: cur.box.maxX + accDx,
        minY: cur.box.minY + accDy,
        maxY: cur.box.maxY + accDy,
        width: cur.box.width,
        height: cur.box.height,
      };
    }
  }

  const placedPieces: PlacedMarkerPiece[] = [];
  let totalAreaCm2 = 0;
  let maxPlacedXUnits = HEADER_LEFT_MARGIN_UNITS;

  for (const item of mutableItems) {
    const xUnits = item.xUnits;
    const yUnits = item.yUnits;
    const placedPolygon = item.poly;
    if (item.box.maxX > maxPlacedXUnits) maxPlacedXUnits = item.box.maxX;
    const placedInternals = item.pl.tpl.internals.map((line) =>
      line.map((pt) => ({
        x: Math.round(pt.x + xUnits),
        y: Math.round(pt.y + yUnits),
      }))
    );

    totalAreaCm2 += item.pl.entry.piece.areaCm2;
    placedPieces.push({
      piece: item.pl.entry.piece,
      xUnits,
      yUnits,
      rotationDeg: item.pl.tpl.rotation,
      colorGroup: item.pl.entry.colorGroup,
      bundleCode: item.pl.entry.bundleCode,
      placedPolygon,
      placedInternals,
    });
  }

  const netLengthUnits = Math.max(0, maxPlacedXUnits - HEADER_LEFT_MARGIN_UNITS);
  const lengthCm = Math.round((netLengthUnits / HPGL_UNITS_PER_CM) * 100) / 100;
  // Tính hiệu suất theo khổ hữu ích (trừ biên vải 0.8 cm mỗi bên, đồng bộ chuẩn Optitex)
  const netWidthCm = Math.max(20, fabricWidthCm - 1.6);
  const boardAreaCm2 = Math.max(1, lengthCm * netWidthCm);
  const utilizationPct = placedPieces.length > 0
    ? Math.min(99.9, Math.round((totalAreaCm2 / boardAreaCm2) * 10000) / 100)
    : 0;
  const cmPerKg = options.cmPerKg || 190;
  const totalSp = Math.max(1, options.totalSpInMarker || 1);
  const dinhMucKgPerSp = lengthCm > 0 ? Math.round((lengthCm / cmPerKg / totalSp) * 10000) / 10000 : 0;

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
  };

  return {
    ...partialResult,
    pltContent: exportMarkerToPlt(partialResult),
  };
}

export interface MultiGarmentSearchCandidate {
  multiplier: number;
  totalSp: number;
  result: NestedMarkerResult;
  fitsMaxTableLength: boolean;
}

/**
 * Thử tự động nhân bộ tỷ lệ size (×1, ×2, ×3, ×4...) trên cùng 1 bàn giác
 * trong giới hạn chiều dài bàn cắt của xưởng để tìm số lượng áo tối đa có hiệu suất U% cao nhất.
 */
export function optimizeMultiGarmentMarker(
  baseItems: NestingPieceInput[],
  options: AutoNestOptions & { maxTableLengthCm: number; maxMultiplier?: number }
): {
  best: MultiGarmentSearchCandidate;
  candidates: MultiGarmentSearchCandidate[];
} {
  const maxLen = Math.max(100, Number(options.maxTableLengthCm) || 800);
  const baseMaxMult = Math.max(1, Math.min(8, options.maxMultiplier || 4));
  const candidates: MultiGarmentSearchCandidate[] = [];

  for (let m = 1; m <= 8; m++) {
    // Sau ×4, chỉ tiếp tục thử ×6 / ×8 nếu chiều dài bàn còn ngắn (nhiều chi tiết nhỏ cổ/bo/trụ < 250cm cần bàn dài để lấp khoảng trống 90%+)
    if (m > baseMaxMult) {
      if (m === 5 || m === 7) continue;
      const lastCand = candidates[candidates.length - 1];
      if (!lastCand || lastCand.result.lengthCm > Math.min(250, maxLen * 0.3) || lastCand.result.utilizationPct >= 90) break;
    }
    const scaledItems = baseItems.map((it) => ({ ...it, quantity: it.quantity * m }));
    const res = autoNestMarker(scaledItems, {
      ...options,
      markerName: `${options.markerName}-X${m}`,
      totalSpInMarker: options.totalSpInMarker * m,
      productSpScale: (options.productSpScale || 1) * m,
      fastMode: true,
    });
    const fitsMaxTableLength = res.lengthCm <= maxLen;
    candidates.push({
      multiplier: m,
      totalSp: options.totalSpInMarker * m,
      result: res,
      fitsMaxTableLength,
    });
    if (!fitsMaxTableLength && m >= 1) break;
  }

  const valid = candidates.filter((c) => c.fitsMaxTableLength);
  const pool = valid.length > 0 ? valid : [candidates[0]];
  pool.sort((a, b) => {
    const uDiff = b.result.utilizationPct - a.result.utilizationPct;
    if (Math.abs(uDiff) >= 0.4) return uDiff;
    return b.multiplier - a.multiplier;
  });

  // Chạy tinh chỉnh đầy đủ (fullMode) cho top-2 phương án tốt nhất để không bỏ sót bội số đạt U% cao hơn
  for (let k = 0; k < Math.min(2, pool.length); k++) {
    const cand = pool[k];
    const refinedItems = baseItems.map((it) => ({ ...it, quantity: it.quantity * cand.multiplier }));
    cand.result = autoNestMarker(refinedItems, {
      ...options,
      markerName: `${options.markerName}-X${cand.multiplier}`,
      totalSpInMarker: options.totalSpInMarker * cand.multiplier,
      productSpScale: (options.productSpScale || 1) * cand.multiplier,
      fastMode: false,
    });
  }
  pool.sort((a, b) => {
    const uDiff = b.result.utilizationPct - a.result.utilizationPct;
    if (Math.abs(uDiff) >= 0.35) return uDiff;
    return b.multiplier - a.multiplier;
  });
  const winner = pool[0];

  return {
    best: winner,
    candidates,
  };
}

// ============ CHUẨN GERBER ACCUMARK: MŨI TÊN CANH SỢI, NÉT ĐỨT & XUẤT .PLT ============

function rotateDirectionVector(ux: number, uy: number, rotation: NestRotation): Point2D {
  if (rotation === 0) return { x: ux, y: uy };
  if (rotation === 180) return { x: -ux, y: -uy };
  if (rotation === 90) return { x: uy, y: -ux };
  return { x: -uy, y: ux };
}

/**
 * Trích xuất chuẩn Gerber AccuMark cho từng mảnh đã giác:
 * - Đường canh sợi liền kèm đầu mũi tên hướng đúng chiều xoay (0°/90°/180°/270°)
 * - Tách riêng dấu bấm (solidNotches) và đường may/đường gấp nét đứt (dashedInternals + seamDashedPolygon)
 */
export function computeGerberPieceAnnotations(pl: PlacedMarkerPiece): GerberPieceAnnotation {
  const box = computeBBox(pl.placedPolygon);
  const center: Point2D = {
    x: (box.minX + box.maxX) / 2,
    y: (box.minY + box.maxY) / 2,
  };
  const minDim = Math.min(box.width, box.height);
  const maxDim = Math.max(box.width, box.height);

  // Xác định hướng canh sợi chuẩn gốc (dài theo canh sợi dọc vải, đầu cổ/mũi tên hướng về topEnd)
  const piece = pl.piece;
  const lm = detectPieceAnatomicalLandmarks(piece);
  const isHorizontalSleeve = piece.category === "tay" && piece.widthUnits >= piece.heightUnits * 1.15;
  const localGrainUx = isHorizontalSleeve
    ? 1
    : lm.lengthAxis === "x"
      ? (lm.topEnd === "max" ? 1 : -1)
      : 0;
  const localGrainUy = isHorizontalSleeve
    ? 0
    : lm.lengthAxis === "y"
      ? (lm.topEnd === "max" ? 1 : -1)
      : 0;
  const rotU = rotateDirectionVector(localGrainUx, localGrainUy, pl.rotationDeg);

  const dashedIdxSet = new Set(piece.dashedInternalIndices || []);
  let grainIdx = -1;
  let grainBestLen = 0;

  for (let i = 0; i < pl.placedInternals.length; i++) {
    if (dashedIdxSet.has(i)) continue;
    const ln = pl.placedInternals[i];
    if (ln.length < 2) continue;
    const a = ln[0];
    const b = ln[ln.length - 1];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    if (len < Math.max(600, minDim * 0.22)) continue;
    const align = Math.abs(dx * rotU.x + dy * rotU.y) / len;
    if (align >= 0.85 && len > grainBestLen) {
      grainBestLen = len;
      grainIdx = i;
    }
  }

  let grainArrow: GerberGrainArrow | null = null;
  if (grainIdx >= 0) {
    const ln = pl.placedInternals[grainIdx];
    const a = ln[0];
    const b = ln[ln.length - 1];
    const dot = (b.x - a.x) * rotU.x + (b.y - a.y) * rotU.y;
    const start = dot >= 0 ? a : b;
    const tip = dot >= 0 ? b : a;
    const dx = tip.x - start.x;
    const dy = tip.y - start.y;
    const len = Math.max(1, Math.hypot(dx, dy));
    const ux = dx / len;
    const uy = dy / len;
    const px = -uy;
    const py = ux;
    const arrowLen = Math.max(180, Math.min(460, len * 0.11));
    const wingSpan = arrowLen * 0.44;
    grainArrow = {
      start,
      tip,
      wing1: { x: tip.x - ux * arrowLen + px * wingSpan, y: tip.y - uy * arrowLen + py * wingSpan },
      wing2: { x: tip.x - ux * arrowLen - px * wingSpan, y: tip.y - uy * arrowLen - py * wingSpan },
      axisDeg: Math.round((Math.atan2(uy, ux) * 180) / Math.PI),
    };
  } else if (maxDim >= 900 && minDim >= 400 && pl.placedPolygon.length >= 3) {
    // Tổng hợp đường canh sợi trung tâm chuẩn Gerber nếu mảnh gốc chưa vẽ sẵn (VD: TAY1 hoặc mảnh mới cắt tách)
    const alongHorizontal = Math.abs(rotU.x) >= Math.abs(rotU.y);
    const axisSpan = alongHorizontal ? box.width : box.height;
    let halfLen = Math.min(axisSpan * 0.28, Math.max(axisSpan * 0.16, 2600));
    if (halfLen * 2 > axisSpan * 0.72) halfLen = axisSpan * 0.32;

    // Thử đặt ở tâm và co nhẹ nếu điểm đầu chạm vùng khoét cổ
    let start: Point2D = {
      x: center.x - rotU.x * halfLen,
      y: center.y - rotU.y * halfLen,
    };
    let tip: Point2D = {
      x: center.x + rotU.x * halfLen,
      y: center.y + rotU.y * halfLen,
    };
    for (let shrink = 0; shrink < 3; shrink++) {
      if (pointInPolygon(start.x, start.y, pl.placedPolygon) && pointInPolygon(tip.x, tip.y, pl.placedPolygon)) {
        break;
      }
      halfLen *= 0.72;
      start = { x: center.x - rotU.x * halfLen, y: center.y - rotU.y * halfLen };
      tip = { x: center.x + rotU.x * halfLen, y: center.y + rotU.y * halfLen };
    }
    const len = Math.hypot(tip.x - start.x, tip.y - start.y);
    if (len >= 400) {
      const ux = (tip.x - start.x) / len;
      const uy = (tip.y - start.y) / len;
      const px = -uy;
      const py = ux;
      const arrowLen = Math.max(160, Math.min(440, len * 0.14));
      const wingSpan = arrowLen * 0.44;
      grainArrow = {
        start,
        tip,
        wing1: { x: tip.x - ux * arrowLen + px * wingSpan, y: tip.y - uy * arrowLen + py * wingSpan },
        wing2: { x: tip.x - ux * arrowLen - px * wingSpan, y: tip.y - uy * arrowLen - py * wingSpan },
        axisDeg: Math.round((Math.atan2(uy, ux) * 180) / Math.PI),
      };
    }
  }

  const solidNotches: Point2D[][] = [];
  const dashedInternals: Point2D[][] = [];
  for (let i = 0; i < pl.placedInternals.length; i++) {
    if (i === grainIdx) continue;
    const ln = pl.placedInternals[i];
    if (ln.length < 2) continue;
    let totalLen = 0;
    for (let k = 1; k < ln.length; k++) {
      totalLen += Math.hypot(ln[k].x - ln[k - 1].x, ln[k].y - ln[k - 1].y);
    }
    if (dashedIdxSet.has(i) || totalLen >= 1600) {
      dashedInternals.push(ln);
    } else {
      solidNotches.push(ln);
    }
  }

  let seamDashedPolygon: Point2D[] | undefined;
  if (piece.netPolygon && piece.netPolygon.length >= 3) {
    seamDashedPolygon = transformPolygon(
      piece.netPolygon,
      piece.widthUnits,
      piece.heightUnits,
      pl.rotationDeg
    ).map((pt) => ({
      x: Math.round(pt.x + pl.xUnits),
      y: Math.round(pt.y + pl.yUnits),
    }));
  }

  return {
    grainArrow,
    solidNotches,
    dashedInternals,
    seamDashedPolygon,
    center,
  };
}

function formatMarkerLengthLabel(lengthCm: number): string {
  const meters = Math.floor(lengthCm / 100);
  const remCm = (lengthCm - meters * 100).toFixed(2);
  return `${meters}M ${remCm}CM`;
}

export function exportMarkerToPlt(marker: Omit<NestedMarkerResult, "pltContent">): string {
  const ETX = "\x03";
  const maxX = Math.max(
    4000,
    Math.round(1400 + marker.lengthCm * HPGL_UNITS_PER_CM + 400)
  );
  const maxY = Math.round(marker.fabricWidthCm * HPGL_UNITS_PER_CM);

  // Tóm tắt size/qty từ các mảnh đã đặt
  const sizeCounts = new Map<string, number>();
  for (const pl of marker.placedPieces) {
    sizeCounts.set(pl.piece.size, (sizeCounts.get(pl.piece.size) || 0) + 1);
  }
  const szSummary = Array.from(sizeCounts.entries())
    .map(([sz, cnt]) => `${sz}/${cnt}`)
    .join(",");

  const modelSummary =
    marker.productSummary && marker.productSummary.length > 1
      ? `MODELS:${marker.productSummary.map((p) => `${p.productCode}(${p.spCount})`).join(",")} `
      : "";

  const lines: string[] = [
    "IN;",
    "IP0,0,1016,1016;",
    "SC0,1000,0,1000;",
    "SP1;DI0.000,1.000;SI0.423,0.635;LO1;",
    `PU249,0;LB${marker.markerName} ${modelSummary}SZ/QTY:${szSummary}${ETX}`,
    `PU999,0;LBW=${marker.fabricWidthCm.toFixed(2)}CM L=${formatMarkerLengthLabel(marker.lengthCm)} U=${marker.utilizationPct.toFixed(2)}%${ETX}`,
    `PU1374,0;PD${maxX},0,${maxX},${maxY},1374,${maxY},1374,0;`,
    "DI1.000,0.000;SI0.212,0.318;LO5;",
  ];

  for (const pl of marker.placedPieces) {
    if (pl.placedPolygon.length < 3) continue;
    const polyPts = [...pl.placedPolygon, pl.placedPolygon[0]];
    const start = polyPts[0];
    const coords = polyPts.slice(1).map((p) => `${Math.round(p.x)},${Math.round(p.y)}`).join(",");
    lines.push(`PU${Math.round(start.x)},${Math.round(start.y)};PD${coords};`);

    const ann = computeGerberPieceAnnotations(pl);

    // Dấu bấm ngắn & nét liền nội vi
    for (const ln of ann.solidNotches) {
      if (ln.length < 2) continue;
      const s0 = ln[0];
      const rest = ln.slice(1).map((p) => `${Math.round(p.x)},${Math.round(p.y)}`).join(",");
      lines.push(`PU${Math.round(s0.x)},${Math.round(s0.y)};PD${rest};`);
    }

    // Mũi tên canh sợi chuẩn Gerber AccuMark (trục liền + đầu V mũi tên hướng chiều xoay)
    if (ann.grainArrow) {
      const { start: gs, tip: gt, wing1, wing2 } = ann.grainArrow;
      lines.push(`PU${Math.round(gs.x)},${Math.round(gs.y)};PD${Math.round(gt.x)},${Math.round(gt.y)};`);
      lines.push(
        `PU${Math.round(wing1.x)},${Math.round(wing1.y)};PD${Math.round(gt.x)},${Math.round(gt.y)},${Math.round(wing2.x)},${Math.round(wing2.y)};`
      );
    }

    // Đường may/gấp nét đứt chuẩn HPGL (LT3,40 -> LT)
    if (ann.dashedInternals.length > 0 || (ann.seamDashedPolygon && ann.seamDashedPolygon.length >= 3)) {
      lines.push("LT3,40;");
      for (const ln of ann.dashedInternals) {
        if (ln.length < 2) continue;
        const s0 = ln[0];
        const rest = ln.slice(1).map((p) => `${Math.round(p.x)},${Math.round(p.y)}`).join(",");
        lines.push(`PU${Math.round(s0.x)},${Math.round(s0.y)};PD${rest};`);
      }
      if (ann.seamDashedPolygon && ann.seamDashedPolygon.length >= 3) {
        const netRing = [...ann.seamDashedPolygon, ann.seamDashedPolygon[0]];
        const n0 = netRing[0];
        const nRest = netRing.slice(1).map((p) => `${Math.round(p.x)},${Math.round(p.y)}`).join(",");
        lines.push(`PU${Math.round(n0.x)},${Math.round(n0.y)};PD${nRest};`);
      }
      lines.push("LT;");
    }

    const cx = Math.round(ann.center.x);
    const cy = Math.round(ann.center.y);
    const codeTag = (pl.piece.productCode || "").trim();
    const pieceLabel =
      codeTag && !pl.piece.pieceName.toUpperCase().startsWith(codeTag.toUpperCase())
        ? `${codeTag} | ${pl.piece.pieceName}`
        : pl.piece.pieceName;
    lines.push(`PU${cx},${Math.max(600, cy + 200)};LB${pieceLabel}${ETX}`);
    lines.push(`PU${cx},${Math.max(550, cy)};LB${pl.piece.size}${ETX}`);
    lines.push(`PU${cx},${Math.max(500, cy - 200)};LB${pl.bundleCode}${ETX}`);
  }

  lines.push("PU;");
  return lines.join("\r\n");
}
