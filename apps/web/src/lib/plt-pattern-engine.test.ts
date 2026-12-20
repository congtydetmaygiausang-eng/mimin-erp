import test from "node:test";
import assert from "node:assert/strict";
import {
  ALLOWED_NESTING_ROTATIONS,
  DEFAULT_NESTING_GAP_MM,
  DEFAULT_SPLICE_SEAM_CM,
  HPGL_UNITS_PER_CM,
  autoNestMarker,
  optimizeMultiGarmentMarker,
  parsePltFile,
  splitPieceWithSeamAllowance,
  type PltPiece,
} from "./plt-pattern-engine";
import { analyzeGarmentPixelGrid } from "./garment-photo-analyzer";

function buildRectPiece(name: string, size: string, wCm: number, hCm: number): PltPiece {
  const w = wCm * HPGL_UNITS_PER_CM;
  const h = hCm * HPGL_UNITS_PER_CM;
  return {
    id: `${name}-${size}`,
    pieceName: name,
    size,
    bundleCode: "A",
    category: "than_truoc",
    defaultGroup: "chinh",
    polygon: [
      { x: 0, y: 0 },
      { x: w, y: 0 },
      { x: w, y: h },
      { x: 0, y: h },
    ],
    internals: [[{ x: w * 0.2, y: h * 0.5 }, { x: w * 0.8, y: h * 0.5 }]],
    widthUnits: w,
    heightUnits: h,
    widthCm: wCm,
    heightCm: hCm,
    areaCm2: wCm * hCm,
    perimeterCm: (wCm + hCm) * 2,
    notchCount: 0,
    markerX: 0,
    markerY: 0,
  };
}

test("1. parsePltFile parses factory HPGL (.PLT) with ETX labels, 400 units/cm scale, and header dimensions", () => {
  const ETX = "\x03";
  const rect = (x: number, y: number, w: number, h: number) =>
    `PU${x},${y};PD${x + w},${y},${x + w},${y + h},${x},${y + h},${x},${y};`;

  const samplePlt = [
    "IN;",
    "IP0,0,1016,1016;",
    "SC0,1000,0,1000;",
    "SP1;DI0.000,1.000;SI0.423,0.635;LO1;",
    `PU249,0;LBMK:TEST-AOPOLO MODEL:SZ/QTY:TEST-AOPOLO:L/1,XL/1${ETX}`,
    `PU999,0;LBW=182.00CM L=1M 20.00CM U=80.00%${ETX}`,
    "PU1374,0;PD49374,0,49374,72800,1374,72800,1374,0;",
    "DI1.000,0.000;SI0.212,0.318;LO5;",
    rect(2000, 2000, 24000, 20000),
    `PU8000,12000;LBMAU-TT${ETX}PU8000,11600;LBL${ETX}PU8000,11200;LBA${ETX}`,
    rect(2000, 25000, 14000, 8000),
    `PU5000,29000;LBMAU-TAY PHOI${ETX}PU5000,28600;LBXL${ETX}PU5000,28200;LBB${ETX}`,
    "PU;",
  ].join("\r\n");

  const parsed = parsePltFile(samplePlt, "TEST.PLT");
  assert.equal(parsed.unlabelledCount, 0);
  assert.equal(parsed.pieces.length, 2);
  assert.equal(parsed.header.widthCm, 182);
  assert.equal(parsed.header.lengthCm, 120);

  const tt = parsed.pieces.find((p) => p.pieceName === "MAU-TT");
  assert.ok(tt);
  assert.equal(tt.size, "L");
  assert.equal(tt.bundleCode, "A");
  assert.equal(tt.widthCm, 60);
  assert.equal(tt.heightCm, 50);
  assert.equal(tt.defaultGroup, "chinh");

  const tayPhoi = parsed.pieces.find((p) => p.pieceName === "MAU-TAY PHOI");
  assert.ok(tayPhoi);
  assert.equal(tayPhoi.size, "XL");
  assert.equal(tayPhoi.defaultGroup, "phoi1");
});

test("2. splitPieceWithSeamAllowance adds exact +0.7 cm (280 units) seam allowance to BOTH cut edges", () => {
  assert.equal(DEFAULT_SPLICE_SEAM_CM, 0.7);
  const frontTorso = buildRectPiece("TT-GOC", "L", 70, 50);

  const { partA, partB } = splitPieceWithSeamAllowance(frontTorso, {
    id: "RULE-1",
    targetPieceName: "TT-GOC",
    axis: "horizontal",
    positionPct: 40,
    seamAllowanceCm: 0.7,
    partAGroup: "phoi1",
    partBGroup: "chinh",
  });

  assert.ok(partA && partB);
  assert.equal(partA.defaultGroup, "phoi1");
  assert.equal(partB.defaultGroup, "chinh");
  // Part A = 40% của 50cm (20cm) + 0.7cm đường may = 20.7cm
  assert.ok(Math.abs(partA.heightCm - 20.7) < 0.02, `Expected 20.7cm, got ${partA.heightCm}`);
  // Part B = 60% của 50cm (30cm) + 0.7cm đường may = 30.7cm
  assert.ok(Math.abs(partB.heightCm - 30.7) < 0.02, `Expected 30.7cm, got ${partB.heightCm}`);
  assert.equal(partA.widthCm, 70);
  assert.equal(partB.widthCm, 70);
  assert.equal(partA.seamAllowanceCm, 0.7);
  assert.ok(partA.netPolygon && partA.netPolygon.length >= 4);
  assert.ok(Math.abs(partA.perimeterCm - (70 + 20.7) * 2) < 0.05);
});

test("3. autoNestMarker obeys 0°/180° rotation, 0mm gap, stays within fabric width, and exports valid re-parsable .PLT", () => {
  assert.deepEqual(ALLOWED_NESTING_ROTATIONS, [0, 180]);
  assert.equal(DEFAULT_NESTING_GAP_MM, 0);

  const pieces = [
    { templatePiece: buildRectPiece("TT-CHINH", "L", 70, 52), quantity: 2, colorGroup: "chinh" as const },
    { templatePiece: buildRectPiece("TS-CHINH", "L", 72, 52), quantity: 2, colorGroup: "chinh" as const },
    { templatePiece: buildRectPiece("TAY-CHINH", "XL", 35, 22), quantity: 4, colorGroup: "chinh" as const },
  ];

  const marker = autoNestMarker(pieces, {
    colorGroup: "chinh",
    markerName: "MK:AUTO-TEST-CHINH",
    fabricWidthCm: 182,
    totalSpInMarker: 2,
    gapMm: 0,
    allowedRotations: [0, 180],
  });

  assert.equal(marker.totalPieces, 8);
  assert.ok(marker.lengthCm > 0 && marker.lengthCm < 300);
  assert.ok(marker.utilizationPct > 65);
  assert.ok(marker.dinhMucKgPerSp > 0);
  for (const placed of marker.placedPieces) {
    assert.ok(placed.rotationDeg === 0 || placed.rotationDeg === 180);
    for (const pt of placed.placedPolygon) {
      assert.ok(pt.y >= 0 && pt.y <= 182 * HPGL_UNITS_PER_CM);
    }
  }

  // Round-trip kiểm tra xuất .PLT -> đọc lại
  const reparsed = parsePltFile(marker.pltContent, "OUT.PLT");
  assert.equal(reparsed.pieces.length, 8);
  assert.equal(reparsed.unlabelledCount, 0);
  assert.equal(reparsed.header.widthCm, 182);
});

test("4. analyzeGarmentPixelGrid detects chest color-block splice + different sleeve color", () => {
  const w = 100;
  const h = 100;
  const buf = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      buf[idx + 3] = 255;
      // Nền trắng ngoài khung áo
      if (x < 10 || x > 90 || y < 10 || y > 90) {
        buf[idx] = 255; buf[idx + 1] = 255; buf[idx + 2] = 255;
        continue;
      }
      // Tay trái / phải màu đen
      if ((x < 28 || x > 72) && y >= 22 && y <= 55) {
        buf[idx] = 24; buf[idx + 1] = 26; buf[idx + 2] = 30;
        continue;
      }
      // Thân trên (< 42%) màu đen, thân dưới màu trắng kem
      if (y < 42) {
        buf[idx] = 24; buf[idx + 1] = 26; buf[idx + 2] = 30;
      } else {
        buf[idx] = 230; buf[idx + 1] = 216; buf[idx + 2] = 190;
      }
    }
  }

  const front = buildRectPiece("MAU-TT", "L", 70, 50);
  const sleeve = buildRectPiece("MAU-TAY", "L", 35, 22);
  const templates = [
    { pieceName: "MAU-TT", category: "than_truoc" as const, defaultGroup: "chinh" as const, defaultMultiplier: 1, sizes: ["L"], piecesBySize: { L: front }, samplePiece: front },
    { pieceName: "MAU-TAY", category: "tay" as const, defaultGroup: "chinh" as const, defaultMultiplier: 2, sizes: ["L"], piecesBySize: { L: sleeve }, samplePiece: sleeve },
  ];

  const analysis = analyzeGarmentPixelGrid(buf, w, h, templates, []);
  assert.ok(analysis.colors.length >= 2);
  const tayAssign = analysis.assignments.find((a) => a.pieceName === "MAU-TAY");
  assert.equal(tayAssign?.group, "phoi1");
  assert.ok(analysis.suggestedSpliceRules.length >= 1);
  assert.equal(analysis.suggestedSpliceRules[0].seamAllowanceCm, 0.7);
});

test("5. parsePltFile auto-detects defaultMultiplier (x1 torso vs x2 sleeves/symmetrical parts)", () => {
  const ETX = "\x03";
  const rect = (x: number, y: number, w: number, h: number) =>
    `PU${x},${y};PD${x + w},${y},${x + w},${y + h},${x},${y + h},${x},${y};`;

  const plt = [
    "IN;",
    `PU249,0;LBMK:MULT-CHECK MODEL:SZ/QTY:MULT-CHECK:L/1,XL/1${ETX}`,
    `PU999,0;LBW=182.00CM L=1M 50.00CM U=82.00%${ETX}`,
    "PU1374,0;PD61374,0,61374,72800,1374,72800,1374,0;",
    // 1 TS size L
    rect(2000, 2000, 24000, 20000),
    `PU12000,12000;LBMAU-TS${ETX}PU12000,11600;LBL${ETX}PU12000,11200;LBA${ETX}`,
    // 2 TAY size L
    rect(2000, 26000, 14000, 8000),
    `PU7000,30000;LBMAU-TAY${ETX}PU7000,29600;LBL${ETX}PU7000,29200;LBA${ETX}`,
    rect(20000, 26000, 14000, 8000),
    `PU25000,30000;LBMAU-TAY${ETX}PU25000,29600;LBL${ETX}PU25000,29200;LBB${ETX}`,
    "PU;",
  ].join("\r\n");

  const parsed = parsePltFile(plt, "MULT-CHECK.PLT");
  assert.equal(parsed.unlabelledCount, 0);
  const ts = parsed.templates.find((t) => t.pieceName === "MAU-TS");
  const tay = parsed.templates.find((t) => t.pieceName === "MAU-TAY");
  assert.equal(ts?.defaultMultiplier, 1);
  assert.equal(tay?.defaultMultiplier, 2);
});

test("6. optimizeMultiGarmentMarker searches x1..x3 within maxTableLengthCm and improves packing efficiency", () => {
  const baseItems = [
    { templatePiece: buildRectPiece("TS-WIDE", "L", 70, 56), quantity: 1, colorGroup: "chinh" as const },
    { templatePiece: buildRectPiece("TT-WIDE", "L", 68, 56), quantity: 1, colorGroup: "chinh" as const },
    { templatePiece: buildRectPiece("TAY-PAIR", "L", 34, 22), quantity: 2, colorGroup: "chinh" as const },
    { templatePiece: buildRectPiece("CO-STRIP", "L", 44, 8), quantity: 1, colorGroup: "chinh" as const },
  ];

  const opt = optimizeMultiGarmentMarker(baseItems, {
    colorGroup: "chinh",
    markerName: "MK:MULTI-OPT",
    fabricWidthCm: 182,
    totalSpInMarker: 1,
    gapMm: 0,
    allowedRotations: [0, 180],
    maxTableLengthCm: 600,
    maxMultiplier: 3,
  });

  assert.ok(opt.candidates.length >= 2);
  assert.ok(opt.best.fitsMaxTableLength);
  assert.ok(opt.best.result.utilizationPct >= opt.candidates[0].result.utilizationPct - 0.1);
  assert.equal(opt.best.result.totalPieces, 5 * opt.best.multiplier);
});

test("7. analyzeGarmentPixelGrid filters gray/white wall background, avoids false collar cut, and auto-excludes unused splice pieces on solid polo", () => {
  const w = 120;
  const h = 120;
  const buf = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      buf[idx + 3] = 255;
      // Nền tường hai tông (trắng ở nửa trái, xám ở nửa phải)
      const isLeftWall = x < 24 || (x > 96);
      const isBottomWall = y > 106;
      const isTopHangerBg = y < 14;
      if (isLeftWall || isBottomWall || isTopHangerBg) {
        const v = x < 60 ? 242 : 168;
        buf[idx] = v; buf[idx + 1] = v; buf[idx + 2] = v;
        continue;
      }
      // Vùng cổ bo màu trắng kem ở 14%..20% chiều cao giữa áo
      if (y >= 14 && y <= 23 && x >= 46 && x <= 74) {
        buf[idx] = 232; buf[idx + 1] = 224; buf[idx + 2] = 205;
        continue;
      }
      // Bo tay mảnh ở mép dưới vùng tay (y 48..54)
      if (y >= 48 && y <= 54 && (x < 34 || x > 86)) {
        buf[idx] = 232; buf[idx + 1] = 224; buf[idx + 2] = 205;
        continue;
      }
      // Toàn bộ thân & tay đều xanh rêu đậm đồng nhất (không rã thân, không phối sườn)
      buf[idx] = 26; buf[idx + 1] = 52; buf[idx + 2] = 36;
    }
  }

  const templates = [
    { pieceName: "TT-CHINH", category: "than_truoc" as const, defaultGroup: "chinh" as const, defaultMultiplier: 1, sizes: ["L"], piecesBySize: { L: buildRectPiece("TT-CHINH", "L", 68, 50) }, samplePiece: buildRectPiece("TT-CHINH", "L", 68, 50) },
    { pieceName: "TT-SUON", category: "suon_phoi" as const, defaultGroup: "phoi1" as const, defaultMultiplier: 2, sizes: ["L"], piecesBySize: { L: buildRectPiece("TT-SUON", "L", 60, 20) }, samplePiece: buildRectPiece("TT-SUON", "L", 60, 20) },
    { pieceName: "TAY-CHINH", category: "tay" as const, defaultGroup: "chinh" as const, defaultMultiplier: 2, sizes: ["L"], piecesBySize: { L: buildRectPiece("TAY-CHINH", "L", 34, 19) }, samplePiece: buildRectPiece("TAY-CHINH", "L", 34, 19) },
    { pieceName: "TAY-PHOI", category: "tay" as const, defaultGroup: "phoi1" as const, defaultMultiplier: 2, sizes: ["L"], piecesBySize: { L: buildRectPiece("TAY-PHOI", "L", 34, 6) }, samplePiece: buildRectPiece("TAY-PHOI", "L", 34, 6) },
    { pieceName: "CO-AO", category: "co_tru" as const, defaultGroup: "chinh" as const, defaultMultiplier: 1, sizes: ["L"], piecesBySize: { L: buildRectPiece("CO-AO", "L", 40, 6) }, samplePiece: buildRectPiece("CO-AO", "L", 40, 6) },
  ];

  const res = analyzeGarmentPixelGrid(buf, w, h, templates, []);
  assert.equal(res.suggestedSpliceRules.length, 0, "Không được tự bịa đường cắt ngang thân từ bo cổ");
  assert.equal(res.assignments.find((a) => a.pieceName === "TT-CHINH")?.included, true);
  assert.equal(res.assignments.find((a) => a.pieceName === "TT-CHINH")?.group, "chinh");
  assert.equal(res.assignments.find((a) => a.pieceName === "TAY-CHINH")?.group, "chinh");
  assert.equal(res.assignments.find((a) => a.pieceName === "TT-SUON")?.included, false);
  assert.equal(res.assignments.find((a) => a.pieceName === "TAY-PHOI")?.included, false);
  assert.equal(res.assignments.find((a) => a.pieceName === "CO-AO")?.isTrimOnly, true);
});
