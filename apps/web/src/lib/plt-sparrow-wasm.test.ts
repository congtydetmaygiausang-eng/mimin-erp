import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  HPGL_UNITS_PER_CM,
  parsePltFile,
  polygonSignedArea,
  type NestingPieceInput,
} from "./plt-pattern-engine";
import {
  buildMarkerResultFromSparrowOutput,
  buildSparrowInstanceJson,
  sanitizePolygonForSparrow,
} from "./plt-sparrow-wasm";

const realPltPath =
  "C:/Users/POLOMIMIN/.gemini/antigravity/brain/6d876684-63ab-4763-ad44-fc7f42b62710/.user_uploaded/media_1797742755469_d1cd8432.plt";

function runTests() {
  assert.ok(fs.existsSync(realPltPath), `Missing real PLT fixture at ${path.basename(realPltPath)}`);
  const raw = fs.readFileSync(realPltPath, "utf8");
  const parsed = parsePltFile(raw, "ALONG-01-TI-LE-2-3-2-1.PLT");
  assert.ok(parsed.pieces.length > 0, "Expected parsed pieces from ALONG-01");

  // 1. Test sanitizePolygonForSparrow on every real piece
  for (const piece of parsed.pieces) {
    const clean = sanitizePolygonForSparrow(piece.polygon);
    assert.ok(clean.length >= 3, `Sanitized polygon too small for ${piece.pieceName}`);
    const signed = polygonSignedArea(clean.map(([x, y]) => ({ x, y })));
    assert.ok(signed > 0, `Expected CCW positive area for ${piece.pieceName}, got ${signed}`);
  }

  // 2. Test buildSparrowInstanceJson matches jagua-rs 2.0.0 ExtSPInstance schema
  const sampleItems: NestingPieceInput[] = parsed.pieces.slice(0, 2).map((p, idx) => ({
    templatePiece: { ...p, id: `P-${idx}`, productCode: "ALONG-01" },
    quantity: 2,
    colorGroup: "chinh",
  }));

  const { instance, itemLookup } = buildSparrowInstanceJson(sampleItems, {
    colorGroup: "chinh",
    markerName: "TEST-ALONG01",
    fabricWidthCm: 182,
    totalSpInMarker: 2,
    gapMm: 0,
    allowedRotations: [0, 180],
    allowAux90Deg: false,
    allowSleeve90Deg: false,
    baseProductSp: [{ productCode: "ALONG-01", spCount: 2 }],
  });

  assert.equal(instance.strip_height, 180.4); // 182 - 1.6
  assert.equal(instance.min_item_separation, undefined); // 0mm omitted per default
  assert.equal(instance.items.length, 2);
  for (const it of instance.items) {
    assert.equal(it.demand, 2);
    assert.deepEqual(it.orientation.rotation, { mode: "discrete", angles: [0, 180] });
    assert.equal(it.shape.type, "simple_polygon");
    const first = it.shape.data[0];
    const last = it.shape.data[it.shape.data.length - 1];
    assert.deepEqual(first, last, "Polygon must be explicitly closed for jagua-rs");
  }

  // 3. Test buildMarkerResultFromSparrowOutput transforms 0° & 180° accurately and round-trips .PLT
  const p0 = itemLookup.get(0)!.piece;
  const p1 = itemLookup.get(1)!.piece;
  const fakePlacements = [
    { item_id: 0, x: 0, y: 0, rotation_deg: 0, reflected: false },
    { item_id: 0, x: p0.widthCm + 5, y: p0.heightCm + 10, rotation_deg: 180, reflected: false },
    { item_id: 1, x: 0, y: 90, rotation_deg: 0, reflected: false },
    { item_id: 1, x: p1.widthCm + 5, y: 90 + p1.heightCm + 10, rotation_deg: 180, reflected: false },
  ];

  const result = buildMarkerResultFromSparrowOutput(
    {
      strip_width: Math.max(p0.widthCm, p1.widthCm) + 5,
      density: 0.85,
      utilization_pct: 85,
      placements: fakePlacements,
    },
    itemLookup,
    {
      colorGroup: "chinh",
      markerName: "TEST-ALONG01",
      fabricWidthCm: 182,
      totalSpInMarker: 2,
      baseProductSp: [{ productCode: "ALONG-01", spCount: 2 }],
    }
  );

  assert.equal(result.engineUsed, "sparrow-wasm");
  assert.equal(result.totalPieces, 4);
  assert.equal(result.placedPieces[0].rotationDeg, 0);
  assert.equal(result.placedPieces[1].rotationDeg, 180);
  assert.equal(result.placedPieces[0].xUnits, 1400);
  assert.equal(result.placedPieces[0].yUnits, 160);
  assert.ok(result.lengthCm > 0 && result.utilizationPct > 0);
  assert.ok(
    Math.abs(result.placedPieces[1].placedPolygon[0].x - (1400 + Math.round((p0.widthCm + 5 - p0.polygon[0].x / HPGL_UNITS_PER_CM) * HPGL_UNITS_PER_CM))) <= 2,
    "180° rotated vertex X mismatch"
  );

  // Round-trip parse exported PLT
  const reParsed = parsePltFile(result.pltContent, "TEST-ROUNDTRIP.PLT");
  assert.equal(reParsed.pieces.length, 4, `Expected 4 pieces after PLT round-trip, got ${reParsed.pieces.length}`);

  console.log(
    `[OK] plt-sparrow-wasm.test passed | pieces=${parsed.pieces.length} | items=${instance.items.length} | roundTripPieces=${reParsed.pieces.length} | L=${result.lengthCm}cm | U=${result.utilizationPct}%`
  );
}

runTests();
