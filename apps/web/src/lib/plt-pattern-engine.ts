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
  category: PatternPieceCategory;
  defaultGroup: FabricColorGroup;
  /** Tọa độ đã chuẩn hóa về gốc (0, 0) theo bounding box (đơn vị HPGL: 400 units = 1 cm) */
  polygon: Point2D[];
  /** Các nét nội vi đi kèm mảnh (canh sợi, dấu bấm, đường định vị...) theo tọa độ cục bộ */
  internals: Point2D[][];
  widthUnits: number;
  heightUnits: number;
  widthCm: number;
  heightCm: number;
  areaCm2: number;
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
  rawHeaderLabels: string[];
}

export interface PltPatternTemplate {
  pieceName: string;
  category: PatternPieceCategory;
  defaultGroup: FabricColorGroup;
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

export type SpliceCutAxis = "horizontal" | "vertical" | "diagonal";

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

export interface PlacedMarkerPiece {
  piece: PltPiece;
  xUnits: number;
  yUnits: number;
  rotationDeg: 0 | 180;
  colorGroup: FabricColorGroup;
  bundleCode: string;
  placedPolygon: Point2D[];
  placedInternals: Point2D[][];
}

export interface NestedMarkerResult {
  colorGroup: FabricColorGroup;
  markerName: string;
  fabricWidthCm: number;
  lengthCm: number;
  utilizationPct: number;
  totalPieces: number;
  placedPieces: PlacedMarkerPiece[];
  dinhMucKgPerSp: number;
  totalSpInMarker: number;
  pltContent: string;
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

// ============ PHÂN LOẠI TÊN CHI TIẾT & SIZE ============

const SIZE_REGEX = /^(XXS|XS|S|M|L|XL|XXL|2X|2XL|3X|3XL|4X|4XL|5X|5XL|[2-6]X)$/i;
const BUNDLE_REGEX = /^[A-Z]$/;

export function normalizeSizeLabel(raw?: string): string {
  const clean = String(raw || "").trim().toUpperCase();
  if (!clean) return "M";
  if (clean === "2X") return "2XL";
  if (clean === "3X") return "3XL";
  if (clean === "4X") return "4XL";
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

  const isPhoi = upper.includes("PHOI") || upper.includes("SUON") || upper.includes("LINE") || upper.includes("COI");
  const defaultGroup: FabricColorGroup = isPhoi ? "phoi1" : "chinh";

  if (upper.includes("Q TT") || upper.includes("QTT") || upper.includes("Q TS") || upper.includes("QTS")) {
    return { category: isPhoi ? "suon_phoi" : "quan_than", defaultGroup };
  }
  if (upper.includes("Q LUNG") || upper.includes("LUNG")) {
    return { category: "quan_lung", defaultGroup };
  }
  if (upper.includes("Q TUI") || upper.includes("TUI")) {
    return { category: "quan_tui", defaultGroup };
  }
  if (upper.includes("TAY")) {
    return { category: "tay", defaultGroup };
  }
  if (upper.includes("CO") || upper.includes("TRU") || upper.includes("NEP")) {
    return { category: "co_tru", defaultGroup };
  }
  if (upper.includes("SUON") || upper.includes("PHOI")) {
    return { category: "suon_phoi", defaultGroup };
  }
  if (upper.includes("TT")) {
    return { category: "than_truoc", defaultGroup };
  }
  if (upper.includes("TS")) {
    return { category: "than_sau", defaultGroup };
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

  return {
    fileName,
    markerName: mkMatch ? mkMatch[1].trim() : fileName.replace(/\.plt$/i, ""),
    modelSummary: modelMatch ? modelMatch[1].replace(/;+$/, "").trim() : "",
    widthCm,
    lengthCm,
    utilizationPct,
    rawHeaderLabels,
  };
}

function mergeContiguousOpenStrokes(strokes: Point2D[][]): Point2D[][] {
  const closed: Point2D[][] = [];
  const open: Point2D[][] = [];
  const CLOSE_TOL = 35; // ~0.87 mm

  for (const s of strokes) {
    if (s.length < 2) continue;
    const first = s[0];
    const last = s[s.length - 1];
    if (s.length >= 4 && Math.hypot(first.x - last.x, first.y - last.y) <= CLOSE_TOL) {
      closed.push(s);
    } else {
      open.push(s);
    }
  }

  // Nối các đường mở có điểm cuối trùng điểm đầu (một số máy xuất 1 mảnh bằng 2-3 lệnh PU/PD nối tiếp)
  const used = new Array<boolean>(open.length).fill(false);
  const remainingOpen: Point2D[][] = [];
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
  const rawLabels: PltLabelItem[] = [];
  let pos: Point2D = { x: 0, y: 0 };
  let curPts: Point2D[] | null = null;

  for (const t of tokens) {
    if (t.op === "PU") {
      if (curPts && curPts.length > 1) rawStrokes.push(curPts);
      curPts = null;
      const nums = t.arg.split(/[,\s]+/).filter(Boolean).map(Number).filter((n) => Number.isFinite(n));
      if (nums.length >= 2) {
        pos = { x: nums[nums.length - 2], y: nums[nums.length - 1] };
      }
    } else if (t.op === "PD") {
      const nums = t.arg.split(/[,\s]+/).filter(Boolean).map(Number).filter((n) => Number.isFinite(n));
      if (!curPts) curPts = [{ ...pos }];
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
  if (curPts && curPts.length > 1) rawStrokes.push(curPts);

  const normalizedStrokes = mergeContiguousOpenStrokes(rawStrokes);
  const headerLabels: string[] = [];
  const pieceLabels: PltLabelItem[] = [];

  for (const lb of rawLabels) {
    if (lb.y <= 500 || lb.text.startsWith("MK:") || lb.text.startsWith("W=") || lb.text.startsWith("/1;")) {
      headerLabels.push(lb.text);
    } else {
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

  // Gán nhãn cho mảnh chứa nhãn (ưu tiên mảnh chưa có đủ nhãn, hoặc mảnh nhỏ nhất chứa nhãn)
  for (const lb of pieceLabels) {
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
        const aNeed = a.labels.length < 3 ? 0 : 1;
        const bNeed = b.labels.length < 3 ? 0 : 1;
        if (aNeed !== bNeed) return aNeed - bNeed;
        return a.area - b.area;
      });
      insideCandidates[0].labels.push(lb);
      continue;
    }

    let bestPoly: RawPoly | null = null;
    let bestScore = Infinity;
    const maxSearchDist = HPGL_UNITS_PER_CM * 18;
    for (const p of polys) {
      if (
        lb.x < p.box.minX - maxSearchDist ||
        lb.x > p.box.maxX + maxSearchDist ||
        lb.y < p.box.minY - maxSearchDist ||
        lb.y > p.box.maxY + maxSearchDist
      ) {
        continue;
      }
      const d = pointToPolygonDist(lb.x, lb.y, p.pts);
      if (d >= maxSearchDist) continue;
      // Ưu tiên mảnh chưa có nhãn nếu khoảng cách tương đương
      const penalty = p.labels.length >= 3 ? HPGL_UNITS_PER_CM * 12 : 0;
      if (d + penalty < bestScore) {
        bestScore = d + penalty;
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
  const pieces: PltPiece[] = polys.map((p, idx) => {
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
        pieceName = txt;
      }
    }

    if (!pieceName) {
      unlabelledCount++;
      pieceName = `CHI_TIET_${idx + 1}`;
    }
    if (!size) size = "M";
    if (!bundleCode) bundleCode = "A";

    const ox = p.box.minX;
    const oy = p.box.minY;
    const localPoly = p.pts.map((pt) => ({ x: pt.x - ox, y: pt.y - oy }));
    const localInternals = p.internals.map((line) => line.map((pt) => ({ x: pt.x - ox, y: pt.y - oy })));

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
      widthUnits: p.box.width,
      heightUnits: p.box.height,
      widthCm: Math.round((p.box.width / HPGL_UNITS_PER_CM) * 100) / 100,
      heightCm: Math.round((p.box.height / HPGL_UNITS_PER_CM) * 100) / 100,
      areaCm2: Math.round(polygonAreaCm2(localPoly) * 100) / 100,
      markerX: ox,
      markerY: oy,
    };
  });

  // Gom nhóm thành Thư viện Rập gốc theo Tên mảnh + Size
  const templateMap = new Map<string, PltPatternTemplate>();
  const sizeOrder = ["XXS", "XS", "S", "M", "L", "XL", "2XL", "3XL", "4XL", "5XL"];

  for (const piece of pieces) {
    let tpl = templateMap.get(piece.pieceName);
    if (!tpl) {
      tpl = {
        pieceName: piece.pieceName,
        category: piece.category,
        defaultGroup: piece.defaultGroup,
        sizes: [],
        piecesBySize: {},
        samplePiece: piece,
      };
      templateMap.set(piece.pieceName, tpl);
    }
    if (!tpl.piecesBySize[piece.size]) {
      tpl.piecesBySize[piece.size] = piece;
      tpl.sizes.push(piece.size);
    }
  }

  const templates = Array.from(templateMap.values()).map((tpl) => {
    tpl.sizes.sort((a, b) => {
      const ia = sizeOrder.indexOf(a);
      const ib = sizeOrder.indexOf(b);
      if (ia >= 0 && ib >= 0) return ia - ib;
      if (ia >= 0) return -1;
      if (ib >= 0) return 1;
      return a.localeCompare(b);
    });
    tpl.samplePiece = tpl.piecesBySize[tpl.sizes[0]] || tpl.samplePiece;
    return tpl;
  });

  const fallbackW = Math.round((totalBox.height / HPGL_UNITS_PER_CM) * 100) / 100 || 182;
  const fallbackL = Math.round((totalBox.width / HPGL_UNITS_PER_CM) * 100) / 100 || 100;
  const header = parseHeaderMetadata(headerLabels, fileName, fallbackW, fallbackL);

  return {
    header,
    pieces,
    templates,
    unlabelledCount,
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
  suffixId: string
): PltPiece | null {
  if (rawPoly.length < 3) return null;
  const box = computeBBox(rawPoly);
  if (box.width < 100 || box.height < 100) return null; // < 2.5mm

  const localPoly = rawPoly.map((p) => ({ x: p.x - box.minX, y: p.y - box.minY }));
  const localInternals = extraInternals
    .map((line) => line.map((p) => ({ x: p.x - box.minX, y: p.y - box.minY })))
    .filter((line) => line.length >= 2);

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
    derivedFrom: base.pieceName,
  };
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
  // Part B giữ phần -(nx*x + ny*y) <= -d, bù +0.7cm về phía Part A -> -d + seamUnits
  const polyB = clipPolygonHalfPlane(piece.polygon, -nx, -ny, -d + seamUnits);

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
    "A"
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
    "B"
  );

  return {
    partA,
    partB,
    cutLinePreview: [pStart, pEnd],
  };
}

// ============ BỘ GIÁC SƠ ĐỒ TỰ ĐỘNG (AUTO-NESTING 0° / 180°, KHE HỞ 0MM) ============

function transformPolygon(
  pts: Point2D[],
  widthUnits: number,
  heightUnits: number,
  rotation: 0 | 180
): Point2D[] {
  if (rotation === 0) return pts.map((p) => ({ ...p }));
  return pts.map((p) => ({
    x: widthUnits - p.x,
    y: heightUnits - p.y,
  }));
}

type RasterTemplate = {
  rotation: 0 | 180;
  wCells: number;
  hCells: number;
  /** Với mỗi cột dx (0..wCells-1), lưu mảng bitmask (Uint32Array wordCount) theo trục Y */
  colWords: Uint32Array[];
  wordCount: number;
  poly: Point2D[];
  internals: Point2D[][];
};

const RASTER_CELL_CM = 0.5;
const RASTER_CELL_UNITS = RASTER_CELL_CM * HPGL_UNITS_PER_CM; // 200 units = 5 mm

function rasterizePiece(
  piece: PltPiece,
  rotation: 0 | 180,
  gapUnits: number
): RasterTemplate {
  const poly = transformPolygon(piece.polygon, piece.widthUnits, piece.heightUnits, rotation);
  const internals = piece.internals.map((ln) =>
    transformPolygon(ln, piece.widthUnits, piece.heightUnits, rotation)
  );
  const wCells = Math.max(1, Math.ceil((piece.widthUnits + gapUnits) / RASTER_CELL_UNITS));
  const hCells = Math.max(1, Math.ceil((piece.heightUnits + gapUnits) / RASTER_CELL_UNITS));
  const wordCount = Math.max(1, Math.ceil(hCells / 32));
  const colWords = Array.from({ length: wCells }, () => new Uint32Array(wordCount));

  // Scanline Y trên từng cột cx để tô chính xác phần bên trong + biên polygon
  for (let cx = 0; cx < wCells; cx++) {
    const sampleX = Math.min(piece.widthUnits - 1e-3, cx * RASTER_CELL_UNITS + RASTER_CELL_UNITS * 0.5);
    // Tìm mọi giao điểm cạnh polygon với đường thẳng x = sampleX
    const ys: number[] = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      if ((a.x <= sampleX && b.x > sampleX) || (b.x <= sampleX && a.x > sampleX)) {
        const t = (sampleX - a.x) / (b.x - a.x);
        ys.push(a.y + t * (b.y - a.y));
      }
      // Đánh dấu mọi ô chứa cạnh
      const segMinX = Math.floor(Math.min(a.x, b.x) / RASTER_CELL_UNITS);
      const segMaxX = Math.floor(Math.max(a.x, b.x) / RASTER_CELL_UNITS);
      if (cx >= segMinX && cx <= segMaxX) {
        const cy1 = Math.max(0, Math.min(hCells - 1, Math.floor(Math.min(a.y, b.y) / RASTER_CELL_UNITS)));
        const cy2 = Math.max(0, Math.min(hCells - 1, Math.floor(Math.max(a.y, b.y) / RASTER_CELL_UNITS)));
        for (let cy = cy1; cy <= cy2; cy++) {
          // Kiểm tra đoạn có đi gần ô này không
          const cellMidX = cx * RASTER_CELL_UNITS + RASTER_CELL_UNITS * 0.5;
          const cellMidY = cy * RASTER_CELL_UNITS + RASTER_CELL_UNITS * 0.5;
          if (pointToSegmentDistSq(cellMidX, cellMidY, a, b) <= (RASTER_CELL_UNITS * 0.8) ** 2) {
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

  return {
    rotation,
    wCells,
    hCells,
    colWords,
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

  for (let dx = 0; dx < tpl.wCells; dx++) {
    const col = boardCols[gx + dx];
    if (!col) continue;
    const srcCol = tpl.colWords[dx];
    for (let w = 0; w < tpl.wordCount; w++) {
      const bits = srcCol[w];
      if (bits === 0) continue;
      const targetWord = wordShift + w;
      if (targetWord < boardWordCount && (col[targetWord] & (bits << bitShift)) !== 0) {
        return false;
      }
      if (bitShift !== 0 && targetWord + 1 < boardWordCount && (col[targetWord + 1] & (bits >>> (32 - bitShift))) !== 0) {
        return false;
      }
    }
  }
  return true;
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
  fabricWidthCm: number;
  totalSpInMarker: number;
  gapMm?: number;
  allowedRotations?: readonly (0 | 180)[];
  cmPerKg?: number;
}

export function autoNestMarker(
  items: NestingPieceInput[],
  options: AutoNestOptions
): NestedMarkerResult {
  const fabricWidthCm = Math.max(40, Number(options.fabricWidthCm) || 182);
  const gapUnits = Math.max(0, (options.gapMm ?? DEFAULT_NESTING_GAP_MM) * HPGL_UNITS_PER_MM);
  const rotations = options.allowedRotations?.length ? options.allowedRotations : ALLOWED_NESTING_ROTATIONS;
  const usableHeightUnits = Math.max(40 * HPGL_UNITS_PER_CM, (fabricWidthCm - 2) * HPGL_UNITS_PER_CM);
  const boardHeightCells = Math.max(10, Math.floor(usableHeightUnits / RASTER_CELL_UNITS));
  const boardWordCount = Math.ceil(boardHeightCells / 32);
  const boardCols: Uint32Array[] = [];

  // Bung danh sách mảnh theo quantity và sắp xếp diện tích giảm dần (mảnh lớn đặt trước, mảnh nhỏ chêm hốc)
  const queue: { piece: PltPiece; colorGroup: FabricColorGroup; bundleCode: string }[] = [];
  for (const item of items) {
    const qty = Math.max(0, Math.round(item.quantity));
    for (let q = 0; q < qty; q++) {
      queue.push({
        piece: item.templatePiece,
        colorGroup: item.colorGroup,
        bundleCode: item.templatePiece.bundleCode || String.fromCharCode(65 + (q % 26)),
      });
    }
  }

  queue.sort((a, b) => {
    const areaDiff = b.piece.areaCm2 - a.piece.areaCm2;
    if (Math.abs(areaDiff) > 5) return areaDiff;
    return Math.max(b.piece.widthUnits, b.piece.heightUnits) - Math.max(a.piece.widthUnits, a.piece.heightUnits);
  });

  // Cache rasterization theo id mảnh + rotation
  const rasterCache = new Map<string, RasterTemplate>();
  const getRaster = (p: PltPiece, rot: 0 | 180): RasterTemplate => {
    const key = `${p.id}_${rot}`;
    let hit = rasterCache.get(key);
    if (!hit) {
      hit = rasterizePiece(p, rot, gapUnits);
      rasterCache.set(key, hit);
    }
    return hit;
  };

  const placedPieces: PlacedMarkerPiece[] = [];
  let maxUsedXCells = 0;
  let totalAreaCm2 = 0;
  const HEADER_LEFT_MARGIN_UNITS = 1400; // 3.5 cm lề tiêu đề đầu bàn giống file .PLT xưởng
  const BOTTOM_MARGIN_UNITS = 400; // 1 cm biên dưới

  for (const entry of queue) {
    let bestPlacement: { gx: number; gy: number; endX: number; tpl: RasterTemplate } | null = null;
    const searchLimitX = maxUsedXCells + 2;

    for (const rot of rotations) {
      const tpl = getRaster(entry.piece, rot);
      if (tpl.hCells > boardHeightCells) continue;

      for (let gx = 0; gx <= searchLimitX; gx++) {
        // Nếu đã có placement kết thúc nhỏ hơn gx thì dừng tìm cột lớn hơn
        if (bestPlacement && gx + tpl.wCells > bestPlacement.endX) break;

        for (let gy = 0; gy + tpl.hCells <= boardHeightCells; gy++) {
          if (canPlaceRaster(boardCols, boardWordCount, boardHeightCells, tpl, gx, gy)) {
            const endX = Math.max(maxUsedXCells, gx + tpl.wCells);
            if (
              !bestPlacement ||
              endX < bestPlacement.endX ||
              (endX === bestPlacement.endX && (gx < bestPlacement.gx || (gx === bestPlacement.gx && gy < bestPlacement.gy)))
            ) {
              bestPlacement = { gx, gy, endX, tpl };
            }
            break; // Với cột gx này, lấy gy thấp nhất hợp lệ là đủ
          }
        }
      }
    }

    if (!bestPlacement) {
      // Dự phòng nếu mảnh quá rộng vượt boardHeightCells -> đặt cuối bàn
      const tpl = getRaster(entry.piece, 0);
      bestPlacement = { gx: maxUsedXCells, gy: 0, endX: maxUsedXCells + tpl.wCells, tpl };
    }

    stampRaster(boardCols, boardWordCount, bestPlacement.tpl, bestPlacement.gx, bestPlacement.gy);
    maxUsedXCells = Math.max(maxUsedXCells, bestPlacement.gx + bestPlacement.tpl.wCells);

    const xUnits = HEADER_LEFT_MARGIN_UNITS + bestPlacement.gx * RASTER_CELL_UNITS;
    const yUnits = BOTTOM_MARGIN_UNITS + bestPlacement.gy * RASTER_CELL_UNITS;
    const placedPolygon = bestPlacement.tpl.poly.map((pt) => ({
      x: Math.round(pt.x + xUnits),
      y: Math.round(pt.y + yUnits),
    }));
    const placedInternals = bestPlacement.tpl.internals.map((line) =>
      line.map((pt) => ({
        x: Math.round(pt.x + xUnits),
        y: Math.round(pt.y + yUnits),
      }))
    );

    totalAreaCm2 += entry.piece.areaCm2;
    placedPieces.push({
      piece: entry.piece,
      xUnits,
      yUnits,
      rotationDeg: bestPlacement.tpl.rotation,
      colorGroup: entry.colorGroup,
      bundleCode: entry.bundleCode,
      placedPolygon,
      placedInternals,
    });
  }

  let maxPlacedXUnits = HEADER_LEFT_MARGIN_UNITS;
  for (const pl of placedPieces) {
    for (const pt of pl.placedPolygon) {
      if (pt.x > maxPlacedXUnits) maxPlacedXUnits = pt.x;
    }
  }
  const netLengthUnits = Math.max(0, maxPlacedXUnits - HEADER_LEFT_MARGIN_UNITS);
  const lengthCm = Math.round((netLengthUnits / HPGL_UNITS_PER_CM) * 100) / 100;
  const boardAreaCm2 = Math.max(1, lengthCm * fabricWidthCm);
  const utilizationPct = placedPieces.length > 0
    ? Math.min(99.9, Math.round((totalAreaCm2 / boardAreaCm2) * 10000) / 100)
    : 0;
  const cmPerKg = options.cmPerKg || 190;
  const totalSp = Math.max(1, options.totalSpInMarker || 1);
  const dinhMucKgPerSp = lengthCm > 0 ? Math.round((lengthCm / cmPerKg / totalSp) * 10000) / 10000 : 0;

  const partialResult: Omit<NestedMarkerResult, "pltContent"> = {
    colorGroup: options.colorGroup,
    markerName: options.markerName,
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

// ============ XUẤT FILE HPGL (.PLT) CHUẨN MÁY SƠ ĐỒ XƯỞNG ============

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

  const lines: string[] = [
    "IN;",
    "IP0,0,1016,1016;",
    "SC0,1000,0,1000;",
    "SP1;DI0.000,1.000;SI0.423,0.635;LO1;",
    `PU249,0;LB${marker.markerName} SZ/QTY:${szSummary}${ETX}`,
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

    for (const ln of pl.placedInternals) {
      if (ln.length < 2) continue;
      const s0 = ln[0];
      const rest = ln.slice(1).map((p) => `${Math.round(p.x)},${Math.round(p.y)}`).join(",");
      lines.push(`PU${Math.round(s0.x)},${Math.round(s0.y)};PD${rest};`);
    }

    const box = computeBBox(pl.placedPolygon);
    const cx = Math.round((box.minX + box.maxX) / 2);
    const cy = Math.round((box.minY + box.maxY) / 2);
    lines.push(`PU${cx},${Math.max(600, cy + 200)};LB${pl.piece.pieceName}${ETX}`);
    lines.push(`PU${cx},${Math.max(550, cy)};LB${pl.piece.size}${ETX}`);
    lines.push(`PU${cx},${Math.max(500, cy - 200)};LB${pl.bundleCode}${ETX}`);
  }

  lines.push("PU;");
  return lines.join("\r\n");
}
