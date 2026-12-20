import test from "node:test";
import assert from "node:assert/strict";
import {
  ALLOWED_NESTING_ROTATIONS,
  DEFAULT_NESTING_GAP_MM,
  DEFAULT_SPLICE_SEAM_CM,
  HPGL_UNITS_PER_CM,
  autoNestMarker,
  classifyPieceCategory,
  detectPieceAnatomicalLandmarks,
  mapGarmentCutToPatternRule,
  mergePltSizeGradings,
  optimizeMultiGarmentMarker,
  parsePltFile,
  splitPieceWithSeamAllowance,
  type PltPiece,
} from "./plt-pattern-engine";
import { analyzeGarmentPixelGrid } from "./garment-photo-analyzer";
import { recommendMasterPattern } from "./plt-master-library";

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

test("8. parsePltFile normalizes 5X..7X sizes (5XL..7XL) and respects multi-SP header ratio (XL/2) for defaultMultiplier", () => {
  const ETX = "\x03";
  const rect = (x: number, y: number, w: number, h: number) =>
    `PU${x},${y};PD${x + w},${y},${x + w},${y + h},${x},${y + h},${x},${y};`;

  const plt = [
    "IN;",
    `PU249,0;LBMK:BIGSIZE-SET MODEL:SZ/QTY:BIGSIZE-SET:5X/2,7X/2${ETX}`,
    `PU999,0;LBW=182.00CM L=2M 10.00CM U=89.00%${ETX}`,
    "PU1374,0;PD85374,0,85374,72800,1374,72800,1374,0;",
    // 2 TS cho 5X (tức 1 TS/áo) & 2 TS cho 7X
    rect(2000, 2000, 24000, 20000),
    `PU12000,12000;LBMAU-TS${ETX}PU12000,11600;LB5X${ETX}PU12000,11200;LBA${ETX}`,
    rect(28000, 2000, 24000, 20000),
    `PU38000,12000;LBMAU-TS${ETX}PU38000,11600;LB5X${ETX}PU38000,11200;LBB${ETX}`,
    rect(2000, 26000, 25000, 21000),
    `PU12000,36000;LBMAU-TS${ETX}PU12000,35600;LB7X${ETX}PU12000,35200;LBC${ETX}`,
    rect(29000, 26000, 25000, 21000),
    `PU39000,36000;LBMAU-TS${ETX}PU39000,35600;LB7X${ETX}PU39000,35200;LBD${ETX}`,
    "PU;",
  ].join("\r\n");

  const parsed = parsePltFile(plt, "BIGSIZE-SET.PLT");
  assert.equal(parsed.unlabelledCount, 0);
  assert.equal(parsed.header.productsPerSize, 2);
  assert.equal(parsed.header.sizeQuantities["5XL"], 2);
  assert.equal(parsed.header.sizeQuantities["7XL"], 2);
  assert.equal(parsed.templates.length, 1);
  assert.deepEqual(parsed.templates[0].sizes, ["5XL", "7XL"]);
  assert.equal(parsed.templates[0].defaultMultiplier, 1);
});

test("9. allowAux90Deg keeps main torso panels at 0/180 while rotating auxiliary waistband strips 90/270 cleanly", () => {
  const torso = buildRectPiece("TINA-TS", "L", 70, 56);
  const waistband = {
    ...buildRectPiece("TINA-Q LUNG", "L", 85, 14),
    category: "quan_lung" as const,
  };
  const items = [
    { templatePiece: torso, quantity: 3, colorGroup: "chinh" as const },
    { templatePiece: waistband, quantity: 3, colorGroup: "chinh" as const },
  ];

  const res = autoNestMarker(items, {
    colorGroup: "chinh",
    markerName: "MK:CORRIDOR-CHECK",
    fabricWidthCm: 182,
    totalSpInMarker: 3,
    allowAux90Deg: true,
  });

  assert.equal(res.totalPieces, 6);
  for (const placed of res.placedPieces) {
    if (placed.piece.category === "than_truoc" || placed.piece.category === "than_sau") {
      assert.ok(placed.rotationDeg === 0 || placed.rotationDeg === 180);
    }
    for (const pt of placed.placedPolygon) {
      assert.ok(pt.y >= 0 && pt.y <= 182 * HPGL_UNITS_PER_CM);
    }
  }
  const reparsed = parsePltFile(res.pltContent, "CORRIDOR.PLT");
  assert.equal(reparsed.pieces.length, 6);
});

test("10. parsePltFile handles top-positioned MODEL headers, strips RECTANGLE noise labels, and splits inline trailing sizes", () => {
  const ETX = "\x03";
  const rect = (x: number, y: number, w: number, h: number) =>
    `PU${x},${y};PD${x + w},${y},${x + w},${y + h},${x},${y + h},${x},${y};`;

  const plt = [
    "IN;",
    "PU1374,0;PD85374,0,85374,72600,1374,72600,1374,0;",
    `PU27618,71831;LBMK:ALONG-TEST W=181.50CM L=1M 20.00CM${ETX}`,
    `PU27618,71400;LBMODEL:SZ/QTY:ALONG 05:L/2,XL/3${ETX}`,
    rect(2000, 2000, 24000, 20000),
    `PU12000,12000;LBALONG 05 CT4 XL${ETX}PU12000,11600;LBRECTANGLE${ETX}`,
    rect(28000, 2000, 22000, 19000),
    `PU38000,12000;LBALONG 05 CT4 L${ETX}PU38000,11600;LBRECTANGLE${ETX}`,
    "PU;",
  ].join("\r\n");

  const parsed = parsePltFile(plt, "ALONG-TEST.PLT");
  assert.equal(parsed.unlabelledCount, 0);
  assert.equal(parsed.header.markerName, "ALONG-TEST");
  assert.equal(parsed.header.sizeQuantities["L"], 2);
  assert.equal(parsed.header.sizeQuantities["XL"], 3);
  assert.equal(parsed.templates.length, 1);
  assert.equal(parsed.templates[0].pieceName, "ALONG 05 CT4");
  assert.deepEqual(parsed.templates[0].sizes, ["L", "XL"]);
});

test("11. parsePltFile extracts closed polygon from stroke with leading grainline spur (interior closure)", () => {
  const ETX = "\x03";
  // Bắt đầu từ tâm canh sợi (10000,10000) -> cạnh trái (0,10000) -> đi vòng kín quay lại (0,10000)
  const spurPlusBody =
    "PU10000,10000;PD0,10000,0,20000,28000,20000,28000,200,0,200,0,10000;";
  const plt = [
    "IN;",
    `PU500,100;LBMK:ALONG-SPUR W=181.50CM L=1M 00.00CM${ETX}`,
    spurPlusBody,
    `PU14000,10500;LBALONG--01 TS${ETX}PU14000,9800;LB3X${ETX}`,
    "PU;",
  ].join("\r\n");

  const parsed = parsePltFile(plt, "ALONG-SPUR.PLT");
  assert.equal(parsed.pieces.length, 1);
  assert.equal(parsed.unlabelledCount, 0);
  assert.equal(parsed.pieces[0].pieceName, "ALONG--01 TS");
  assert.equal(parsed.pieces[0].size, "3XL");
  assert.ok(parsed.pieces[0].widthCm >= 69 && parsed.pieces[0].widthCm <= 71);
  assert.ok(parsed.pieces[0].internals.length >= 1);
});

test("12. classifyPieceCategory classifies TRU-TMDT and BO TRON MAU body, pants, welt pocket, and collar accurately", () => {
  assert.equal(classifyPieceCategory("TRU-TMDT-THAN-TRUOC-1").category, "than_truoc");
  assert.equal(classifyPieceCategory("TRU-TMDT-THAN-SAU-1").category, "than_sau");
  assert.equal(classifyPieceCategory("TRU-TMDT-QUAN-TT").category, "quan_than");
  assert.equal(classifyPieceCategory("TRU-TMDT-QUAN-TS").category, "quan_than");
  assert.equal(classifyPieceCategory("TRU-TMDT-QUAN-LUNG-").category, "quan_lung");
  assert.equal(classifyPieceCategory("TRU-TMDT-QUAN-COI").category, "quan_tui");
  assert.equal(classifyPieceCategory("TRU-TMDT-TAY-DOC-1").category, "tay");
  assert.equal(classifyPieceCategory("TRU-TMDT-TRU").category, "co_tru");
  assert.equal(classifyPieceCategory("BO TRON MAU CO").category, "co_tru");
  assert.equal(classifyPieceCategory("BO TRON MAU COI").category, "quan_tui");
});

test("13. recommendMasterPattern selects optimal MIMIN master pattern from garment & collar features", () => {
  assert.equal(
    recommendMasterPattern({ garmentType: "Áo Polo", collarType: "Cổ trụ", hasColorBlockTorso: false }).pattern.id,
    "bo-tru-tmdt-ao"
  );
  assert.equal(
    recommendMasterPattern({ garmentType: "Áo Polo", collarType: "Cổ trụ", hasColorBlockTorso: true }).pattern.id,
    "along-05-ao"
  );
  assert.equal(
    recommendMasterPattern({ garmentType: "Áo Cổ Tròn", collarType: "Cổ tròn" }).pattern.id,
    "bo-tron-mau-ao"
  );
  assert.equal(
    recommendMasterPattern({ garmentType: "Bộ / Quần", collarType: "Cổ trụ" }).pattern.id,
    "bo-tru-tmdt-bo"
  );
  assert.equal(
    recommendMasterPattern({ garmentType: "Bộ / Quần", collarType: "Cổ tròn" }).pattern.id,
    "bo-tron-mau-bo"
  );
  assert.equal(
    recommendMasterPattern({ garmentType: "Bộ / Quần", collarType: "Cổ trụ", hasSidePanelSplice: true }).pattern.id,
    "tina-11-bo"
  );
  assert.equal(
    recommendMasterPattern({ garmentType: "Áo Polo", collarType: "Khóa kéo", hasZipper: true }).pattern.id,
    "ping-05-khoakeo"
  );
});

test("14. analyzeGarmentPixelGrid auto-recommends ALONG-05 on color-block polo and BO-TRON-MAU-BO on tall two-leg set", () => {
  // Color-block polo (upper black, lower beige) -> should recommend along-05-ao
  const w = 100;
  const h = 100;
  const blockBuf = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      blockBuf[idx + 3] = 255;
      if (x < 10 || x > 90 || y < 10 || y > 90) {
        blockBuf[idx] = 255; blockBuf[idx + 1] = 255; blockBuf[idx + 2] = 255;
        continue;
      }
      if (y < 42) {
        blockBuf[idx] = 24; blockBuf[idx + 1] = 26; blockBuf[idx + 2] = 30;
      } else {
        blockBuf[idx] = 230; blockBuf[idx + 1] = 216; blockBuf[idx + 2] = 190;
      }
    }
  }
  const blockRes = analyzeGarmentPixelGrid(blockBuf, w, h, [], [], "ao-polo-phoi.jpg");
  assert.equal(blockRes.masterRecommendation?.pattern.id, "along-05-ao");

  // Tall full outfit silhouette with leg split at bottom (0%..200px tall) + round neck hint -> bo-tron-mau-bo
  const setW = 80;
  const setH = 180;
  const setBuf = new Uint8ClampedArray(setW * setH * 4);
  for (let y = 0; y < setH; y++) {
    for (let x = 0; x < setW; x++) {
      const idx = (y * setW + x) * 4;
      setBuf[idx + 3] = 255;
      const inBgEdge = x < 8 || x > 72 || y < 10 || y > 170;
      const inLegGap = y > 130 && x >= 34 && x <= 46;
      if (inBgEdge || inLegGap) {
        setBuf[idx] = 250; setBuf[idx + 1] = 250; setBuf[idx + 2] = 250;
      } else {
        setBuf[idx] = 30; setBuf[idx + 1] = 55; setBuf[idx + 2] = 90;
      }
    }
  }
  const setRes = analyzeGarmentPixelGrid(setBuf, setW, setH, [], [], "bo-co-tron-navy.jpg");
  assert.equal(setRes.masterRecommendation?.pattern.id, "bo-tron-mau-bo");
});

test("15. mergePltSizeGradings merges L-XL and 2XL files into unified template sizes", () => {
  const ETX = "\x03";
  const rect = (x: number, y: number, w: number, h: number) =>
    `PU${x},${y};PD${x + w},${y},${x + w},${y + h},${x},${y + h},${x},${y};`;
  const pltA = [
    "IN;",
    `PU200,0;LBMK:BO-LXL MODEL:SZ/QTY:BO TRON MAU:L/1,XL/1${ETX}`,
    rect(1000, 1000, 20000, 18000),
    `PU8000,8000;LBBO TRON MAU TT${ETX}PU8000,7600;LBL${ETX}`,
    rect(24000, 1000, 22000, 19000),
    `PU32000,8000;LBBO TRON MAU TT${ETX}PU32000,7600;LBXL${ETX}`,
    "PU;",
  ].join("\r\n");
  const pltB = [
    "IN;",
    `PU200,0;LBMK:BO-2XL MODEL:SZ/QTY:BO TRON MAU:2XL/1${ETX}`,
    rect(1000, 1000, 24000, 20000),
    `PU8000,8000;LBBO TRON MAU TT${ETX}PU8000,7600;LB2XL${ETX}`,
    "PU;",
  ].join("\r\n");

  const merged = mergePltSizeGradings(parsePltFile(pltA, "a.plt"), parsePltFile(pltB, "b.plt"));
  assert.equal(merged.templates.length, 1);
  assert.deepEqual(merged.templates[0].sizes, ["L", "XL", "2XL"]);
  assert.equal(merged.pieces.length, 3);
});

test("16. analyzeGarmentPixelGrid keeps TAY in Vải Chính when sleeve matches body color even if cuff edge contrasts", () => {
  // Áo thun trắng (toàn bộ thân + tay trắng) chỉ có dải bo cửa tay xám mỏng ở mép dưới tay (y = 50..55)
  const w = 120;
  const h = 120;
  const buf = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      buf[idx + 3] = 255;
      // Nền xám đậm ngoài biên để tách áo trắng ở giữa
      if (x < 16 || x > 104 || y < 12 || y > 108) {
        buf[idx] = 90; buf[idx + 1] = 95; buf[idx + 2] = 100;
        continue;
      }
      // Bo cửa tay xám chỉ ở dải mỏng y = 50..56 hai bên tay
      if (y >= 50 && y <= 56 && (x < 32 || x > 88)) {
        buf[idx] = 85; buf[idx + 1] = 88; buf[idx + 2] = 92;
        continue;
      }
      // Thân & toàn bộ ống tay màu trắng đồng nhất
      buf[idx] = 246; buf[idx + 1] = 246; buf[idx + 2] = 246;
    }
  }
  const templates = [
    { pieceName: "BO TRON MAU TT", category: "than_truoc" as const, defaultGroup: "chinh" as const, defaultMultiplier: 1, sizes: ["L"], piecesBySize: { L: buildRectPiece("BO TRON MAU TT", "L", 68, 50) }, samplePiece: buildRectPiece("BO TRON MAU TT", "L", 68, 50) },
    { pieceName: "BO TRON MAU TAY", category: "tay" as const, defaultGroup: "chinh" as const, defaultMultiplier: 2, sizes: ["L"], piecesBySize: { L: buildRectPiece("BO TRON MAU TAY", "L", 44, 22) }, samplePiece: buildRectPiece("BO TRON MAU TAY", "L", 44, 22) },
  ];
  const res = analyzeGarmentPixelGrid(buf, w, h, templates, [], "ao-thun-trang-co-tron.jpg");
  assert.equal(res.garmentFeatures?.hasContrastSleeve, false);
  assert.equal(res.assignments.find((a) => a.pieceName === "BO TRON MAU TAY")?.group, "chinh");
});

test("17. allowSleeve90Deg permits vertical sleeve rotation while locking torso panels at 0/180", () => {
  const torso = { ...buildRectPiece("MAU-TT", "L", 70, 56), category: "than_truoc" as const };
  const sleeve = { ...buildRectPiece("MAU-TAY", "L", 44, 22), category: "tay" as const };
  const res = autoNestMarker(
    [
      { templatePiece: torso, quantity: 3, colorGroup: "chinh" },
      { templatePiece: sleeve, quantity: 4, colorGroup: "chinh" },
    ],
    {
      colorGroup: "chinh",
      markerName: "MK:SLEEVE90-TEST",
      fabricWidthCm: 182,
      totalSpInMarker: 2,
      allowAux90Deg: true,
      allowSleeve90Deg: true,
    }
  );
  assert.equal(res.totalPieces, 7);
  for (const placed of res.placedPieces) {
    if (placed.piece.category === "than_truoc") {
      assert.ok(placed.rotationDeg === 0 || placed.rotationDeg === 180);
    }
  }
});

test("18. detectPieceAnatomicalLandmarks & mapGarmentCutToPatternRule map chest cuts accurately onto real factory torso & sleeve axes", () => {
  // Thân áo nằm ngang: gấu phẳng ở x=0 (chiều rộng 50cm, ít đỉnh), cổ/nách cong ở x=68cm (nhiều đỉnh, hẹp hơn 42cm)
  const u = HPGL_UNITS_PER_CM;
  const torsoPoly = [
    { x: 0, y: 0 },
    { x: 45 * u, y: 0 },
    { x: 48 * u, y: 3 * u },
    { x: 52 * u, y: 4 * u },
    { x: 58 * u, y: 4 * u },
    { x: 64 * u, y: 5 * u },
    { x: 68 * u, y: 6 * u },
    { x: 68 * u, y: 16 * u },
    { x: 65 * u, y: 20 * u },
    { x: 63 * u, y: 25 * u },
    { x: 65 * u, y: 30 * u },
    { x: 68 * u, y: 34 * u },
    { x: 68 * u, y: 44 * u },
    { x: 64 * u, y: 45 * u },
    { x: 58 * u, y: 46 * u },
    { x: 52 * u, y: 46 * u },
    { x: 48 * u, y: 47 * u },
    { x: 45 * u, y: 50 * u },
    { x: 0, y: 50 * u },
  ];
  const torso: PltPiece = {
    ...buildRectPiece("BO TRON MAU TT", "L", 68, 50),
    category: "than_truoc",
    polygon: torsoPoly,
  };
  const lm = detectPieceAnatomicalLandmarks(torso);
  assert.equal(lm.lengthAxis, "x");
  assert.equal(lm.topEnd, "max");

  const rule = mapGarmentCutToPatternRule(torso, {
    cutShape: "horizontal",
    fromTopPct: 35,
    upperColorGroup: "phoi1",
    lowerColorGroup: "chinh",
  });
  assert.equal(rule.axis, "vertical");
  assert.equal(rule.positionPct, 65);
  assert.equal(rule.partAGroup, "chinh");
  assert.equal(rule.partBGroup, "phoi1");

  // Tay áo: cửa tay phẳng ở y=0 (rộng 36cm, 2 điểm), đỉnh đầu tay cong hẹp ở y=22cm (rộng 14cm, nhiều đỉnh)
  const sleevePoly = [
    { x: 4 * u, y: 0 },
    { x: 40 * u, y: 0 },
    { x: 38 * u, y: 8 * u },
    { x: 32 * u, y: 14 * u },
    { x: 28 * u, y: 19 * u },
    { x: 24 * u, y: 21 * u },
    { x: 22 * u, y: 22 * u },
    { x: 20 * u, y: 21 * u },
    { x: 16 * u, y: 19 * u },
    { x: 12 * u, y: 14 * u },
    { x: 6 * u, y: 8 * u },
  ];
  const sleeve: PltPiece = {
    ...buildRectPiece("BO TRON MAU TAY", "L", 44, 22),
    category: "tay",
    polygon: sleevePoly,
  };
  const sleeveLm = detectPieceAnatomicalLandmarks(sleeve);
  assert.equal(sleeveLm.lengthAxis, "y");
  assert.equal(sleeveLm.topEnd, "max");
  const sleeveRule = mapGarmentCutToPatternRule(sleeve, {
    cutShape: "horizontal",
    fromTopPct: 50,
    upperColorGroup: "phoi1",
    lowerColorGroup: "chinh",
  });
  assert.equal(sleeveRule.axis, "horizontal");
  assert.equal(sleeveRule.partAGroup, "phoi1");
  assert.equal(sleeveRule.partBGroup, "chinh");
});

test("19. splitPieceWithSeamAllowance supports symmetric V-cut with exact +0.7 cm seam overlap", () => {
  const base = buildRectPiece("MAU-TT-VCUT", "L", 68, 50);
  const { partA, partB } = splitPieceWithSeamAllowance(base, {
    id: "VCUT-1",
    targetPieceName: "MAU-TT-VCUT",
    axis: "v_cut",
    positionPct: 60,
    diagonalDeltaPct: 12,
    seamAllowanceCm: 0.7,
    partAGroup: "chinh",
    partBGroup: "phoi1",
  });
  assert.ok(partA && partA.polygon.length >= 4);
  assert.ok(partB && partB.polygon.length >= 4);
  // Mỗi nửa đều được bù +0.7 cm nên tổng diện tích 2 nửa lớn hơn rập gốc đúng dải đường may
  assert.ok(partA.areaCm2 + partB.areaCm2 > base.areaCm2 + 30);
});

test("20. analyzeGarmentPixelGrid ignores chest graphic prints when flanks stay solid and detects V/diagonal cuts across flanks", () => {
  const w = 120;
  const h = 120;
  // A: Áo trắng có khối chữ in đen ở giữa ngực (x = 46..74, y = 34..46) nhưng 2 bên sườn đều trắng -> không được tự rã thân!
  const logoBuf = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      logoBuf[idx + 3] = 255;
      if (x < 16 || x > 104 || y < 10 || y > 110) {
        logoBuf[idx] = 85; logoBuf[idx + 1] = 90; logoBuf[idx + 2] = 95;
        continue;
      }
      const inCenterLogo = x >= 46 && x <= 74 && y >= 34 && y <= 50;
      if (inCenterLogo) {
        logoBuf[idx] = 20; logoBuf[idx + 1] = 20; logoBuf[idx + 2] = 25;
      } else {
        logoBuf[idx] = 245; logoBuf[idx + 1] = 245; logoBuf[idx + 2] = 245;
      }
    }
  }
  const templates = [
    { pieceName: "TT-CHINH", category: "than_truoc" as const, defaultGroup: "chinh" as const, defaultMultiplier: 1, sizes: ["L"], piecesBySize: { L: buildRectPiece("TT-CHINH", "L", 68, 50) }, samplePiece: buildRectPiece("TT-CHINH", "L", 68, 50) },
  ];
  const logoRes = analyzeGarmentPixelGrid(logoBuf, w, h, templates, [], "ao-chu-in.jpg");
  assert.equal(logoRes.suggestedSpliceRules.length, 0);
  assert.equal(logoRes.anatomicalCut?.cutShape, "none");

  // B: Cúp phối màu thật cắt chữ V (sườn y=38, giữa ngực V xuống y=54) xuyên suốt hai sườn
  const vBuf = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      vBuf[idx + 3] = 255;
      if (x < 16 || x > 104 || y < 10 || y > 110) {
        vBuf[idx] = 245; vBuf[idx + 1] = 245; vBuf[idx + 2] = 245;
        continue;
      }
      const relX = Math.abs(x - 60) / 44; // 0 ở giữa, 1 ở mép
      const vCutY = 58 - relX * 22; // 58 ở giữa, 36 ở sườn
      if (y < vCutY) {
        vBuf[idx] = 25; vBuf[idx + 1] = 35; vBuf[idx + 2] = 55;
      } else {
        vBuf[idx] = 225; vBuf[idx + 1] = 212; vBuf[idx + 2] = 190;
      }
    }
  }
  const vRes = analyzeGarmentPixelGrid(vBuf, w, h, templates, [], "ao-cup-v.jpg");
  assert.equal(vRes.anatomicalCut?.cutShape, "v_cut");
  assert.ok(vRes.suggestedSpliceRules.length >= 1);
  assert.equal(vRes.suggestedSpliceRules[0].axis, "v_cut");
});
