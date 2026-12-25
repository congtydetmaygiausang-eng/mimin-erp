import test from "node:test";
import assert from "node:assert/strict";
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
  deltaE76,
  enhanceGarmentSharpness,
  exportLayersToCorelSvg,
  extractStraightenedStudioMask,
  guidedFilterAlpha,
  hexToRgb,
  labToRgb,
  magicSelectRegion,
  mapFullFramePointToGarment,
  mergeDetectedPartsIntoLayers,
  purifyGarmentSilhouette,
  recolorGarment25D,
  refineGarmentSubjectMask,
  removeBackgroundSmart,
  removeTrappedCollarBgPockets,
  rgbToLab,
  shouldBlockAccidentalBodyOverwrite,
  snapMaskToImageEdges,
  type GarmentLayer,
} from "./studio-phoi-mau-engine";
import {
  aggregateParsedGarmentMasks,
  buildSamPointsForPartBox,
  classifyDetectedPartLabel,
  classifyGarmentSegmentLabel,
  composeSubjectMaskFromAI,
  computeExteriorMatteSpillRatio,
  detectGarmentPartsDeterministic,
  evaluateMatteCandidate,
  extractOutputTensorFromMatteOutputs,
  extractSamPromptsFromSemanticMask,
  filterAndSanitizeGarmentPartDetections,
  fuseSemanticAndMatteMask,
  GARMENT_PART_DINO_PROMPT,
  GARMENT_PART_DINO_QUERIES,
  isHumanExcludeLabel,
  isRmbgMatteReliable,
  logitsToSoftAlphaMask,
  matteTensorToAlphaMask,
  resolveMatteDevicePlan,
  resolveMatteFallbackOrder,
  resolveMatteInputName,
  scalePartDetectionBoxes,
  selectBestSamCandidateMask,
  selectBestSamCandidateMaskForBox,
} from "./garment-ai-segmenter";
import { resolveKhoVaiColorHex } from "./fabric-color-palette";
import {
  buildGarmentStraightenPrompt,
  buildVietnameseProviderHint,
  classifyOpenAiErrorAction,
  collectGeminiApiKeys,
  extractGeminiImageFromResponse,
  isValidImageDataUrl,
  normalizeStraightenStyle,
  normalizeStraightenSubject,
  parseProviderErrorMessage,
  resolveGeminiImageModels,
  resolveOpenAiEditSize,
  resolveOpenAiImageModels,
  resolveProviderPlan,
  sanitizeStraightenNote,
  shouldRequestTransparentBackground,
  stripImageDataUrl,
} from "./garment-straighten";
import {
  SEMANTIC_PART_PALETTE,
  buildSemanticPartsPrompt,
  decodeAndAlignSemanticPartMap,
} from "./garment-semantic-parts";
import {
  buildPltAnalysisFromStudioHandoff,
  buildStudioToPltHandoff,
  rankMasterPatterns,
} from "./studio-to-plt-bridge";
import { synthesizeBackViewTemplate } from "./garment-3d-back-synthesizer";
import type { PltPatternTemplate, PltPiece } from "./plt-pattern-engine";

function makeSolidBuffer(width: number, height: number, rgb: [number, number, number]): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const o = i * 4;
    buf[o] = rgb[0];
    buf[o + 1] = rgb[1];
    buf[o + 2] = rgb[2];
    buf[o + 3] = 255;
  }
  return buf;
}

function paintRect(
  buf: Uint8ClampedArray,
  width: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  rgb: [number, number, number]
) {
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const o = (y * width + x) * 4;
      buf[o] = rgb[0];
      buf[o + 1] = rgb[1];
      buf[o + 2] = rgb[2];
      buf[o + 3] = 255;
    }
  }
}

function buildSyntheticShirt(): { rgba: Uint8ClampedArray; width: number; height: number } {
  const width = 64;
  const height = 64;
  // Mid-grey studio sofa background (#969BA0)
  const rgba = makeSolidBuffer(width, height, [150, 155, 160]);
  // White garment body (#F0F2F5)
  paintRect(rgba, width, 14, 10, 50, 56, [240, 242, 245]);
  // Dark navy collar (#0F1B35)
  paintRect(rgba, width, 24, 10, 40, 16, [15, 27, 53]);
  // Left & right navy shoulder stripes
  paintRect(rgba, width, 15, 14, 21, 30, [15, 27, 53]);
  paintRect(rgba, width, 43, 14, 49, 30, [15, 27, 53]);
  // Small red logo box on chest (#9E1F24)
  paintRect(rgba, width, 38, 25, 43, 30, [158, 31, 36]);
  return { rgba, width, height };
}

test("CIELAB roundtrip & deltaE76 accuracy", () => {
  const samples: [number, number, number][] = [
    [255, 255, 255],
    [18, 20, 24],
    [15, 27, 53],
    [110, 10, 19],
    [77, 89, 51],
    [233, 227, 206],
  ];
  for (const rgb of samples) {
    const lab = rgbToLab(rgb[0], rgb[1], rgb[2]);
    const back = labToRgb(lab[0], lab[1], lab[2]);
    assert.ok(Math.abs(back[0] - rgb[0]) <= 2, `R mismatch for ${rgb}: got ${back[0]}`);
    assert.ok(Math.abs(back[1] - rgb[1]) <= 2, `G mismatch for ${rgb}: got ${back[1]}`);
    assert.ok(Math.abs(back[2] - rgb[2]) <= 2, `B mismatch for ${rgb}: got ${back[2]}`);
  }
  assert.equal(deltaE76([50, 0, 0], [50, 0, 0]), 0);
  assert.ok(deltaE76(rgbToLab(255, 255, 255), rgbToLab(0, 0, 0)) > 95);
});

test("removeBackgroundSmart clears border background and keeps white shirt intact", () => {
  const { rgba, width, height } = buildSyntheticShirt();
  const mask = removeBackgroundSmart(rgba, width, height, { tolerance: 22 });

  // Outer corners & background borders must be transparent
  assert.equal(mask[0], 0);
  assert.equal(mask[width - 1], 0);
  assert.equal(mask[(height - 1) * width], 0);
  assert.equal(mask[(height - 1) * width + width - 1], 0);

  // Shirt center, collar, and stripe must remain opaque foreground
  assert.equal(mask[35 * width + 32], 255);
  assert.equal(mask[13 * width + 32], 255);
  assert.equal(mask[20 * width + 18], 255);
});

test("magicSelectRegion isolates contiguous stripe vs global matching navy pixels", () => {
  const { rgba, width, height } = buildSyntheticShirt();
  const fg = removeBackgroundSmart(rgba, width, height, { tolerance: 22 });

  // Contiguous click on left stripe must select left stripe, NOT right stripe
  const localSel = magicSelectRegion(rgba, fg, width, height, 18, 20, {
    tolerance: 18,
    contiguous: true,
  });
  assert.equal(localSel[20 * width + 18], 255);
  assert.equal(localSel[20 * width + 46], 0);
  assert.equal(localSel[35 * width + 32], 0);

  // Global click selects BOTH left & right stripes and collar, still excluding white body
  const globalSel = magicSelectRegion(rgba, fg, width, height, 18, 20, {
    tolerance: 18,
    contiguous: false,
  });
  assert.equal(globalSel[20 * width + 18], 255);
  assert.equal(globalSel[20 * width + 46], 255);
  assert.equal(globalSel[13 * width + 32], 255);
  assert.equal(globalSel[35 * width + 32], 0);
});

test("autoDetectGarmentLayers finds body + accent layers with clean layerMap", () => {
  const { rgba, width, height } = buildSyntheticShirt();
  const fg = removeBackgroundSmart(rgba, width, height, { tolerance: 22 });
  const { layers, layerMap } = autoDetectGarmentLayers(rgba, fg, width, height, { maxClusters: 5 });

  assert.ok(layers.length >= 2, `Expected >=2 layers, got ${layers.length}`);
  assert.equal(layers[0].role, "body");
  assert.ok(layers[0].pixelCount > layers[1].pixelCount);
  assert.equal(layerMap[0], -1);

  // Verify immutable mask & brush editing helpers
  const sel = new Uint8Array(width * height);
  sel[40 * width + 30] = 255;
  const mapAfterMask = applyMaskToLayerMap(layerMap, fg, sel, 1);
  assert.equal(mapAfterMask[40 * width + 30], 1);
  assert.notEqual(layerMap[40 * width + 30], 1);

  const mapAfterBrush = applyBrushToLayerMap(layerMap, fg, width, height, 30, 40, 2, 1);
  assert.equal(mapAfterBrush[40 * width + 30], 1);
  assert.notEqual(layerMap[40 * width + 30], 1);
});

test("recolorGarment25D preserves 3D fold contrast and keeps locked layers original", () => {
  const width = 20;
  const height = 10;
  const rgba = makeSolidBuffer(width, height, [235, 235, 235]);
  // Left half bright highlight (242), middle half shadow fold (165), right strip locked logo (20, 120, 210)
  paintRect(rgba, width, 0, 0, 8, height, [242, 242, 242]);
  paintRect(rgba, width, 8, 0, 16, height, [165, 165, 165]);
  paintRect(rgba, width, 16, 0, 20, height, [20, 120, 210]);

  const fg = new Uint8Array(width * height).fill(255);
  const layerMap = new Int16Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      layerMap[y * width + x] = x >= 16 ? 1 : 0;
    }
  }
  const layers: GarmentLayer[] = [
    {
      id: "layer-body",
      name: "Thân",
      role: "body",
      locked: false,
      visible: true,
      previewColor: "#EAEAEA",
      originalLab: rgbToLab(215, 215, 215),
      pixelCount: 160,
    },
    {
      id: "layer-logo",
      name: "Logo",
      role: "logo",
      locked: true,
      visible: true,
      previewColor: "#1478D2",
      originalLab: rgbToLab(20, 120, 210),
      pixelCount: 40,
    },
  ];

  const targets = ["#16171A", "#0F1B35", "#4D5933", "#6E0A13"];
  for (const hex of targets) {
    const out = recolorGarment25D(
      rgba,
      fg,
      layerMap,
      layers,
      { "layer-body": hex, "layer-logo": "#FF0000" },
      width,
      height,
      { shadingStrength: 1.0, backgroundHex: null }
    );
    const brightIdx = (5 * width + 3) * 4;
    const shadowIdx = (5 * width + 12) * 4;
    const brightL = rgbToLab(out[brightIdx], out[brightIdx + 1], out[brightIdx + 2])[0];
    const shadowL = rgbToLab(out[shadowIdx], out[shadowIdx + 1], out[shadowIdx + 2])[0];
    assert.ok(
      brightL > shadowL,
      `Expected highlight (${brightL.toFixed(1)}) > shadow (${shadowL.toFixed(1)}) for target ${hex}`
    );

    // Locked logo pixel MUST stay 100% unchanged
    const logoIdx = (5 * width + 18) * 4;
    assert.deepEqual(
      [out[logoIdx], out[logoIdx + 1], out[logoIdx + 2]],
      [20, 120, 210]
    );
  }

  // Ensure hexToRgb parses shorthand and full hex cleanly
  assert.deepEqual(hexToRgb("#FFF"), [255, 255, 255]);
  assert.deepEqual(hexToRgb("#6E0A13"), [110, 10, 19]);
});

test("exportLayersToCorelSvg outputs valid mm-scaled layered SVG with closed paths", () => {
  const { rgba, width, height } = buildSyntheticShirt();
  const fg = removeBackgroundSmart(rgba, width, height, { tolerance: 22 });
  const { layers, layerMap } = autoDetectGarmentLayers(rgba, fg, width, height, { maxClusters: 4 });
  const colors: Record<string, string> = {};
  layers.forEach((l, idx) => {
    colors[l.id] = idx === 0 ? "#4D5933" : "#0F1B35";
  });

  const svg = exportLayersToCorelSvg(layerMap, width, height, layers, colors, {
    title: "LIONPRO 07",
    widthMm: 210,
  });

  assert.ok(svg.startsWith("<?xml version=\"1.0\""));
  assert.ok(svg.includes("xmlns=\"http://www.w3.org/2000/svg\""));
  assert.ok(svg.includes("width=\"210mm\""));
  assert.ok(svg.includes("fill=\"#4D5933\""));
  assert.ok(svg.includes("fill-rule=\"evenodd\""));
  assert.ok(svg.includes(" Z\""));
  assert.ok(svg.includes(`id="${layers[0].id}"`));
});

test("resolveKhoVaiColorHex maps key Polomimin warehouse fabrics accurately", () => {
  assert.equal(resolveKhoVaiColorHex({ maVT: "V-TRANG003", maMoi: "VAI01", tenVT: "TRẮNG 003", mauSac: "Trắng" }), "#F4F5F7");
  assert.equal(resolveKhoVaiColorHex({ maVT: "V-REU", maMoi: "VAI08", tenVT: "RÊU", mauSac: "Rêu" }), "#4D5933");
  assert.equal(resolveKhoVaiColorHex({ maVT: "V-REU036", maMoi: "VAI09", tenVT: "RÊU 036", mauSac: "Rêu" }), "#2B351C");
  assert.equal(resolveKhoVaiColorHex({ maVT: "V-COVIT012", maMoi: "VAI11", tenVT: "CỔ VỊT 012", mauSac: "Cổ vịt" }), "#0A364A");
  assert.equal(resolveKhoVaiColorHex({ maVT: "V-XANHDENCM", maMoi: "VAI12", tenVT: "XANH ĐEN CM", mauSac: "Xanh đen" }), "#0F1B35");
  assert.equal(resolveKhoVaiColorHex({ maVT: "V-DENCM", maMoi: "VAI13", tenVT: "ĐEN CM 030", mauSac: "Đen" }), "#16171A");
  assert.equal(resolveKhoVaiColorHex({ maVT: "V-XANHDA08", maMoi: "VAI16", tenVT: "XANH ĐÁ 08", mauSac: "Xanh đá" }), "#8EA6B2");
  assert.equal(resolveKhoVaiColorHex({ maVT: "V-BO068", maMoi: "VAI22", tenVT: "BÒ 068", mauSac: "Bò" }), "#887347");
  assert.equal(resolveKhoVaiColorHex({ maVT: "V-NAU11", maMoi: "VAI26", tenVT: "NÂU 11", mauSac: "Nâu" }), "#746C52");
  assert.equal(resolveKhoVaiColorHex({ maVT: "V-DO112", maMoi: "VAI34", tenVT: "ĐỎ ĐÔ BM45", mauSac: "Đỏ đô" }), "#6E0A13");
  // Custom override takes highest priority
  assert.equal(
    resolveKhoVaiColorHex(
      { maVT: "V-REU036", maMoi: "VAI09", tenVT: "RÊU 036", mauSac: "Rêu" },
      { "VAI-09": "#223311" }
    ),
    "#223311"
  );
});

test("removeBackgroundSmart keeps white flatlay shirt on light-gray sofa and removes orange corner amp", () => {
  const width = 80;
  const height = 80;
  // Light-gray sofa background (#D2D6DC) close in luminance to a white shirt
  const rgba = makeSolidBuffer(width, height, [210, 214, 220]);
  // Bright orange Marshall amp in top-right corner (#D9531E) touching border
  paintRect(rgba, width, 62, 0, 80, 18, [217, 83, 30]);
  // White central garment shirt (#F7F8FA) with dark navy collar (#0F1B35)
  paintRect(rgba, width, 20, 14, 60, 68, [247, 248, 250]);
  paintRect(rgba, width, 32, 14, 48, 21, [15, 27, 53]);

  const mask = removeBackgroundSmart(rgba, width, height, { tolerance: 22 });

  // Count surviving shirt pixels
  let shirtTotal = 0;
  let shirtKept = 0;
  for (let y = 14; y < 68; y++) {
    for (let x = 20; x < 60; x++) {
      shirtTotal++;
      if (mask[y * width + x] >= 128) shirtKept++;
    }
  }
  assert.ok(
    shirtKept / shirtTotal >= 0.7,
    `Expected >=70% of white shirt kept, got ${((shirtKept / shirtTotal) * 100).toFixed(1)}%`
  );

  // Orange corner amp must be completely removed
  let ampKept = 0;
  for (let y = 0; y < 18; y++) {
    for (let x = 62; x < 80; x++) {
      if (mask[y * width + x] >= 128) ampKept++;
    }
  }
  assert.equal(ampKept, 0, `Expected 0 corner amp pixels kept, got ${ampKept}`);
});

test("refineGarmentSubjectMask drops stray island and fills enclosed chest logo hole", () => {
  const width = 40;
  const height = 40;
  const raw = new Uint8Array(width * height);

  // Main shirt block (20x24 = 480 px)
  for (let y = 8; y < 32; y++) {
    for (let x = 10; x < 30; x++) {
      raw[y * width + x] = 255;
    }
  }
  // Small enclosed interior logo hole (3x3 = 9 px, ~1.9% < 8%)
  for (let y = 16; y < 19; y++) {
    for (let x = 22; x < 25; x++) {
      raw[y * width + x] = 0;
    }
  }
  // Tiny stray background island (3x3 = 9 px)
  for (let y = 1; y < 4; y++) {
    for (let x = 1; x < 4; x++) {
      raw[y * width + x] = 255;
    }
  }

  const refined = refineGarmentSubjectMask(raw, width, height, {
    minComponentRatio: 0.12,
    fillMaxHoleRatio: 0.08,
    feather: false,
  });

  // Interior logo hole must be filled back to 255
  assert.equal(refined[17 * width + 23], 255);
  // Stray corner island must be eliminated
  assert.equal(refined[2 * width + 2], 0);
  // Main shirt stays intact
  assert.equal(refined[25 * width + 20], 255);
});

test("autoDetectGarmentLayers supports subjectMode lower and both with separate pants layer", () => {
  const width = 60;
  const height = 80;
  const rgba = makeSolidBuffer(width, height, [235, 238, 242]);
  const upperMask = new Uint8Array(width * height);
  const lowerMask = new Uint8Array(width * height);
  const fg = new Uint8Array(width * height);

  // White shirt top zone (y: 8..40) with navy collar
  for (let y = 8; y < 40; y++) {
    for (let x = 14; x < 46; x++) {
      upperMask[y * width + x] = 255;
      fg[y * width + x] = 255;
    }
  }
  paintRect(rgba, width, 22, 8, 38, 14, [15, 27, 53]);

  // Charcoal pants bottom zone (y: 42..72)
  paintRect(rgba, width, 16, 42, 44, 72, [45, 50, 56]);
  for (let y = 42; y < 72; y++) {
    for (let x = 16; x < 44; x++) {
      lowerMask[y * width + x] = 255;
      fg[y * width + x] = 255;
    }
  }

  // mode = "both" keeps dedicated "Quần (Vải quần)" layer
  const bothRes = autoDetectGarmentLayers(rgba, fg, width, height, {
    maxClusters: 4,
    subjectMode: "both",
    subjectZones: { upperMask, lowerMask },
  });
  const pantsLayer = bothRes.layers.find((l) => l.id === "layer-pants");
  assert.ok(pantsLayer, "Expected dedicated layer-pants when subjectMode='both'");
  assert.equal(pantsLayer.name, "Quần (Vải quần)");
  assert.ok(pantsLayer.pixelCount > 0);
  assert.equal(bothRes.layers[0].name, "Thân & Tay Áo (Vải chính)");

  // mode = "lower" names base layer "Quần (Vải chính)"
  const lowerRes = autoDetectGarmentLayers(rgba, lowerMask, width, height, {
    maxClusters: 3,
    subjectMode: "lower",
  });
  assert.equal(lowerRes.layers[0].name, "Quần (Vải chính)");
});

test("snapMaskToImageEdges trims gray sofa halo bleeding outside white shirt boundary", () => {
  const width = 80;
  const height = 80;
  // Exterior gray sofa (#C4C8CE)
  const rgba = makeSolidBuffer(width, height, [196, 200, 206]);
  // Crisp white shirt (#F8F9FB) in center (22..58, 16..66)
  paintRect(rgba, width, 22, 16, 58, 66, [248, 249, 251]);

  // Coarse mask that mistakenly bleeds 5px into the gray sofa all around
  const coarse = new Uint8Array(width * height);
  for (let y = 11; y < 71; y++) {
    for (let x = 17; x < 63; x++) {
      coarse[y * width + x] = 255;
    }
  }

  const snapped = snapMaskToImageEdges(rgba, coarse, width, height, { bandRadius: 8 });
  // Halo pixel on gray sofa (x=18, y=40) must be trimmed to 0
  assert.equal(snapped[40 * width + 18], 0);
  // True shirt interior pixel (x=40, y=40) must remain 255
  assert.equal(snapped[40 * width + 40], 255);
});

test("autoDetectGarmentLayers merges left+right shoulder stripes and auto-locks interior chest print/tag", () => {
  const width = 100;
  const height = 100;
  const rgba = makeSolidBuffer(width, height, [200, 200, 200]);
  const fg = new Uint8Array(width * height);

  // White shirt body silhouette (x: 15..85, y: 12..88)
  paintRect(rgba, width, 15, 12, 85, 88, [246, 247, 249]);
  for (let y = 12; y < 88; y++) {
    for (let x = 15; x < 85; x++) {
      fg[y * width + x] = 255;
    }
  }

  // Left shoulder dark stripe touching left outer edge (x: 15..24, y: 18..42)
  paintRect(rgba, width, 15, 18, 24, 42, [20, 30, 50]);
  // Right shoulder dark stripe touching right outer edge (x: 76..85, y: 18..42)
  paintRect(rgba, width, 76, 18, 85, 42, [20, 30, 50]);
  // Interior chest logo / hangtag (x: 42..58, y: 38..54) — completely inside body, NOT touching outer edge
  paintRect(rgba, width, 42, 38, 58, 54, [20, 30, 50]);

  const { layers, layerMap } = autoDetectGarmentLayers(rgba, fg, width, height, {
    maxClusters: 4,
    subjectMode: "upper",
  });

  const stripeLayers = layers.filter((l) => l.role === "stripe");
  const logoLayer = layers.find((l) => l.role === "logo");

  assert.equal(stripeLayers.length, 1, "Expected left & right stripes merged into ONE layer");
  assert.equal(stripeLayers[0].locked, false);
  assert.ok(logoLayer, "Expected interior chest print/tag separated into logo layer");
  assert.equal(logoLayer.locked, true, "Expected logo/tag layer to be auto-LOCKED");

  // Both stripes share the same stripe layer index
  const stripeIdx = layers.indexOf(stripeLayers[0]);
  assert.equal(layerMap[30 * width + 19], stripeIdx);
  assert.equal(layerMap[30 * width + 80], stripeIdx);

  // Recoloring stripe to KEM 029 (#E9E3CE) must NOT affect locked interior logo pixels
  const recolored = recolorGarment25D(
    rgba,
    fg,
    layerMap,
    layers,
    { [stripeLayers[0].id]: "#E9E3CE", [logoLayer.id]: "#E9E3CE" },
    width,
    height
  );
  const logoPixel = (46 * width + 50) * 4;
  assert.deepEqual(
    [recolored[logoPixel], recolored[logoPixel + 1], recolored[logoPixel + 2]],
    [20, 30, 50]
  );
  const stripePixel = (30 * width + 19) * 4;
  assert.ok(recolored[stripePixel] > 180, "Expected shoulder stripe to be recolored light Kem");
});

test("applyBackgroundBrush erases and restores fgMask and layerMap immutably", () => {
  const width = 30;
  const height = 30;
  const fg = new Uint8Array(width * height).fill(255);
  const map = new Int16Array(width * height).fill(1);

  const erased = applyBackgroundBrush(fg, map, width, height, 15, 15, 4, "erase");
  assert.equal(erased.fgMask[15 * width + 15], 0);
  assert.equal(erased.layerMap[15 * width + 15], -1);
  // Original arrays must stay unmutated
  assert.equal(fg[15 * width + 15], 255);
  assert.equal(map[15 * width + 15], 1);

  const restored = applyBackgroundBrush(erased.fgMask, erased.layerMap, width, height, 15, 15, 4, "restore");
  assert.equal(restored.fgMask[15 * width + 15], 255);
  assert.equal(restored.layerMap[15 * width + 15], 0);
});

test("extractSamPromptsFromSemanticMask places positive prompts inside shirt and negative prompts outside + face", () => {
  const width = 100;
  const height = 100;
  const semantic = new Uint8Array(width * height);
  const exclude = new Uint8Array(width * height);

  // Shirt block (20..80, 15..85)
  for (let y = 15; y <= 85; y++) {
    for (let x = 20; x <= 80; x++) {
      semantic[y * width + x] = 255;
    }
  }
  // Tiny disconnected corner speck (< 8%) should be ignored
  for (let y = 2; y <= 5; y++) {
    for (let x = 2; x <= 5; x++) {
      semantic[y * width + x] = 255;
    }
  }
  // Human face exclude block (38..62, 0..14)
  for (let y = 0; y <= 14; y++) {
    for (let x = 38; x <= 62; x++) {
      exclude[y * width + x] = 255;
    }
  }

  const pts = extractSamPromptsFromSemanticMask(semantic, exclude, width, height);
  const pos = pts.filter((p) => p.label === 1);
  const neg = pts.filter((p) => p.label === 0);

  assert.ok(pos.length >= 3, `Expected >=3 positive points, got ${pos.length}`);
  assert.ok(neg.length >= 4, `Expected >=4 negative points, got ${neg.length}`);

  for (const p of pos) {
    assert.ok(
      p.x >= 20 && p.x <= 80 && p.y >= 15 && p.y <= 85,
      `Positive point (${p.x}, ${p.y}) must stay inside shirt`
    );
  }
  for (const p of neg) {
    const insideShirt = p.x >= 20 && p.x <= 80 && p.y >= 15 && p.y <= 85;
    assert.equal(insideShirt, false, `Negative point (${p.x}, ${p.y}) must stay outside shirt`);
  }
  const hasFaceNeg = neg.some((p) => p.x >= 38 && p.x <= 62 && p.y >= 0 && p.y <= 14);
  assert.equal(hasFaceNeg, true, "Expected at least one negative prompt placed on excluded face");
});

test("selectBestSamCandidateMask resists bloated background mask in object mode and picks fine part in part mode", () => {
  const width = 100;
  const height = 100;
  const count = width * height;
  const guide = new Uint8Array(count);
  for (let y = 15; y < 85; y++) {
    for (let x = 20; x < 80; x++) {
      guide[y * width + x] = 255;
    }
  }

  // Candidate 0: tiny 10x10 patch
  const c0 = new Float32Array(count).fill(-3);
  for (let y = 20; y < 30; y++) {
    for (let x = 25; x < 35; x++) {
      c0[y * width + x] = 3;
    }
  }
  // Candidate 1: exact shirt (20..80, 15..85)
  const c1 = new Float32Array(count).fill(-3);
  for (let y = 15; y < 85; y++) {
    for (let x = 20; x < 80; x++) {
      c1[y * width + x] = 3;
    }
  }
  // Candidate 2: bloated full image (0..100, 0..100) with HIGHER raw IoU score
  const c2 = new Float32Array(count).fill(3);

  const objectIdx = selectBestSamCandidateMask([c0, c1, c2], [0.8, 0.91, 0.95], width, height, {
    mode: "object",
    guideMask: guide,
  });
  assert.equal(objectIdx, 1, "Object mode must pick exact shirt candidate 1, not bloated candidate 2");

  const partIdx = selectBestSamCandidateMask([c0, c1, c2], [0.8, 0.91, 0.95], width, height, {
    mode: "part",
    fgMask: guide,
    maxPartRatio: 0.45,
  });
  assert.equal(partIdx, 0, "Part mode must pick fine detail candidate 0, not full shirt");
});

test("logitsToSoftAlphaMask maps logits smoothly and respects excludeMask & user negative points", () => {
  const width = 20;
  const height = 20;
  const count = width * height;
  const logits = new Float32Array(count);
  const exclude = new Uint8Array(count);

  logits[0] = 2.5; // strong fg
  logits[1] = -2.5; // strong bg
  logits[2] = 0.0; // boundary
  logits[5 * width + 5] = 3.0; // excluded pixel
  exclude[5 * width + 5] = 255;
  logits[10 * width + 10] = 3.0; // user negative point

  const alpha = logitsToSoftAlphaMask(logits, width, height, {
    excludeMask: exclude,
    userNegativePoints: [{ x: 10, y: 10, label: 0, source: "user" }],
  });

  assert.equal(alpha[0], 255);
  assert.equal(alpha[1], 0);
  assert.ok(alpha[2] >= 115 && alpha[2] <= 140, `Expected soft boundary alpha ~128, got ${alpha[2]}`);
  assert.equal(alpha[5 * width + 5], 0);
  assert.equal(alpha[10 * width + 10], 0);
});

test("shouldBlockAccidentalBodyOverwrite blocks dumping torso into detail layers only", () => {
  const bodyLayer: GarmentLayer = {
    id: "layer-body",
    name: "Thân & Tay (Vải chính)",
    role: "body",
    locked: false,
    visible: true,
    previewColor: "#FFFFFF",
    originalLab: [96, 0, 0],
    pixelCount: 208500,
  };
  const stripeLayer: GarmentLayer = {
    id: "layer-stripe",
    name: "Sọc vai / Tay",
    role: "stripe",
    locked: false,
    visible: true,
    previewColor: "#0F1B35",
    originalLab: [20, 0, -10],
    pixelCount: 15000,
  };

  assert.equal(shouldBlockAccidentalBodyOverwrite(stripeLayer, 208500, 224000), true);
  assert.equal(shouldBlockAccidentalBodyOverwrite(stripeLayer, 15000, 224000), false);
  assert.equal(shouldBlockAccidentalBodyOverwrite(bodyLayer, 208500, 224000), false);
});

test("autoDetectGarmentLayers classifies centered hangtag dangling from collar as locked logo", () => {
  const width = 100;
  const height = 100;
  const rgba = makeSolidBuffer(width, height, [200, 200, 200]);
  const fg = new Uint8Array(width * height);

  // White shirt silhouette (x: 15..85, y: 12..88)
  paintRect(rgba, width, 15, 12, 85, 88, [246, 247, 249]);
  for (let y = 12; y < 88; y++) {
    for (let x = 15; x < 85; x++) {
      fg[y * width + x] = 255;
    }
  }

  // Shallow dark collar band right at top neck edge (x: 34..66, y: 12..18)
  paintRect(rgba, width, 34, 12, 66, 18, [20, 30, 50]);
  // Tall centered hangtag dangling down from collar into chest (x: 44..56, y: 19..46)
  paintRect(rgba, width, 44, 19, 56, 46, [20, 30, 50]);

  const { layers, layerMap } = autoDetectGarmentLayers(rgba, fg, width, height, {
    maxClusters: 4,
    subjectMode: "upper",
  });

  // Note: because collar & hangtag are separated by 1px body row (y=18 is white vs y=19 dark) -> distinct comps
  const logoLayer = layers.find((l) => l.role === "logo");
  assert.ok(logoLayer, "Expected hangtag classified as logo/tag layer");
  assert.equal(logoLayer.locked, true, "Expected hangtag layer to be auto-LOCKED");

  const logoIdx = layers.indexOf(logoLayer);
  assert.equal(layerMap[32 * width + 50], logoIdx, "Expected center hangtag pixel to belong to locked logo layer");
});

test("autoDetectGarmentLayers preserves 2px double stripes, unlocked front collar, locked hangtag, and absorbs pale shadows", () => {
  const width = 120;
  const height = 120;
  const rgba = makeSolidBuffer(width, height, [210, 212, 216]);
  const fg = new Uint8Array(width * height);

  // White shirt silhouette (x: 15..105, y: 12..108)
  paintRect(rgba, width, 15, 12, 105, 108, [245, 246, 248]);
  for (let y = 12; y < 108; y++) {
    for (let x = 15; x < 105; x++) {
      fg[y * width + x] = 255;
    }
  }

  // Pale gray shadow fold on lower torso — should absorb into body (layer 0)
  paintRect(rgba, width, 35, 72, 85, 92, [218, 220, 224]);

  // White inner back-neck strip above front collar (y: 12..17, x: 42..78) already white
  // Curved dark charcoal front collar (y: 17..23, x: 38..82)
  paintRect(rgba, width, 38, 17, 82, 23, [48, 52, 58]);

  // Two 2px-wide charcoal double stripes on left and right shoulders
  const stripeRects: [number, number, number, number][] = [
    [16, 18, 18, 50],
    [20, 18, 22, 50],
    [98, 18, 100, 50],
    [102, 18, 104, 50],
  ];
  for (const [x0, y0, x1, y1] of stripeRects) {
    paintRect(rgba, width, x0, y0, x1, y1, [52, 56, 62]);
  }

  // Narrow dark hangtag dangling below collar (x: 54..66, y: 25..52)
  paintRect(rgba, width, 54, 25, 66, 52, [45, 50, 55]);

  const { layers, layerMap } = autoDetectGarmentLayers(rgba, fg, width, height, {
    maxClusters: 4,
    subjectMode: "upper",
  });

  const collarLayer = layers.find((l) => l.role === "collar");
  const stripeLayer = layers.find((l) => l.role === "stripe");
  const logoLayer = layers.find((l) => l.role === "logo");

  assert.ok(collarLayer, `Expected unlocked Bo cổ layer, got layers: ${layers.map((l) => l.name).join(", ")}`);
  assert.equal(collarLayer.locked, false, "Collar layer must be unlocked for recoloring");
  assert.equal(layerMap[20 * width + 60], layers.indexOf(collarLayer), "Front collar center must belong to Bo cổ");

  assert.ok(stripeLayer, `Expected Sọc vai / Tay layer, got layers: ${layers.map((l) => l.name).join(", ")}`);
  assert.equal(stripeLayer.locked, false);
  const stripeIdx = layers.indexOf(stripeLayer);
  let stripeTotal = 0;
  let stripeKept = 0;
  for (const [x0, y0, x1, y1] of stripeRects) {
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        stripeTotal++;
        if (layerMap[y * width + x] === stripeIdx) stripeKept++;
      }
    }
  }
  assert.ok(
    stripeKept / stripeTotal >= 0.8,
    `Expected >=80% of 2px shoulder stripes kept, got ${((stripeKept / stripeTotal) * 100).toFixed(1)}%`
  );

  assert.ok(logoLayer, "Expected dangling hangtag separated into logo layer");
  assert.equal(logoLayer.locked, true, "Hangtag layer must be auto-LOCKED");
  assert.equal(layerMap[40 * width + 60], layers.indexOf(logoLayer), "Hangtag pixel must belong to locked logo layer");

  // Pale shadow fold pixel must remain inside Body (layer 0)
  assert.equal(layerMap[82 * width + 60], 0, "Pale white-shirt shadow fold must stay in body layer");
});

test("extractSamPromptsFromSemanticMask keeps North auto negative points outside concave U-neck dip", () => {
  const width = 100;
  const height = 100;
  const semantic = new Uint8Array(width * height);

  // Shirt block (15..85, 15..85) with U-shaped concave neck dip carved out (x: 38..62, y: 15..26)
  for (let y = 15; y <= 85; y++) {
    for (let x = 15; x <= 85; x++) {
      if (y <= 26 && x >= 38 && x <= 62) continue;
      semantic[y * width + x] = 255;
    }
  }

  const pts = extractSamPromptsFromSemanticMask(semantic, null, width, height);
  const neg = pts.filter((p) => p.label === 0);
  assert.ok(neg.length >= 4, `Expected >=4 negative points, got ${neg.length}`);

  for (const p of neg) {
    const insideNeckPocket = p.x >= 35 && p.x <= 65 && p.y >= 12 && p.y <= 30;
    assert.equal(
      insideNeckPocket,
      false,
      `Negative point (${p.x}, ${p.y}) must NOT land inside concave U-neck dip`
    );
  }
});

test("selectBestSamCandidateMask obeys userNegativePoints over old guideMask", () => {
  const width = 50;
  const height = 50;
  const count = width * height;
  const guide = new Uint8Array(count);
  for (let y = 8; y < 42; y++) {
    for (let x = 8; x < 42; x++) {
      guide[y * width + x] = 255;
    }
  }

  // Candidate 0 excludes clicked region around (15, 20) with slightly lower raw IoU (0.86)
  const c0 = new Float32Array(count).fill(-3);
  for (let y = 8; y < 42; y++) {
    for (let x = 8; x < 42; x++) {
      if (x >= 10 && x <= 20 && y >= 15 && y <= 25) continue;
      c0[y * width + x] = 3;
    }
  }

  // Candidate 1 matches old guideMask identically (includes (15, 20)) with higher raw IoU (0.92)
  const c1 = new Float32Array(count).fill(-3);
  for (let y = 8; y < 42; y++) {
    for (let x = 8; x < 42; x++) {
      c1[y * width + x] = 3;
    }
  }

  const chosen = selectBestSamCandidateMask([c0, c1], [0.86, 0.92], width, height, {
    mode: "object",
    guideMask: guide,
    hasUserPoints: true,
    userNegativePoints: [{ x: 15, y: 20, label: 0, source: "user" }],
  });
  assert.equal(chosen, 0, "Expected candidate 0 (obeying user negative point) to beat old guideMask candidate 1");
});

test("fuseSemanticAndMatteMask tight 2px gating rejects exterior props, keeps dark cuff, and crispens soft haze", () => {
  const width = 80;
  const height = 80;
  const count = width * height;
  const semantic = new Uint8Array(count);
  const rmbg = new Uint8Array(count);

  for (let y = 15; y < 65; y++) {
    for (let x = 20; x < 60; x++) {
      semantic[y * width + x] = 255;
      rmbg[y * width + x] = 220;
    }
  }
  // Dark cuff 1px outside semanticMask edge (x=19, y=35) — kept by tight 2px margin
  rmbg[35 * width + 19] = 240;
  // Faint gray sofa haze inside semanticMask (x=20, y=15) — cleaned to 0
  rmbg[15 * width + 20] = 45;
  // Exterior pillow prop 6px above collar (x=40, y=9) — rejected completely
  rmbg[9 * width + 40] = 255;

  const fused = fuseSemanticAndMatteMask(semantic, rmbg, null, width, height);
  assert.equal(fused[40 * width + 40], 255, "Shirt interior must be crisp opaque 255");
  assert.equal(fused[35 * width + 19], 255, "Dark cuff 1px outside semantic edge must be preserved");
  assert.equal(fused[15 * width + 20], 0, "Faint gray sofa haze must be zeroed");
  assert.equal(fused[9 * width + 40], 0, "Exterior pillow prop 6px above collar must be rejected");
});

test("applyPartCutToFgMask subtracts/adds clicked part immutably without altering crisp shirt interior", () => {
  const width = 20;
  const height = 20;
  const fg = new Uint8Array(width * height).fill(255);
  const map = new Int16Array(width * height).fill(1);
  const part = new Uint8Array(width * height);

  // 4x4 scrap at top-left (2..6, 2..6)
  for (let y = 2; y < 6; y++) {
    for (let x = 2; x < 6; x++) {
      part[y * width + x] = 255;
    }
  }

  const sub = applyPartCutToFgMask(fg, map, part, "subtract");
  assert.equal(sub.changedPixels, 16);
  assert.equal(sub.fgMask[3 * width + 3], 0);
  assert.equal(sub.layerMap[3 * width + 3], -1);
  assert.equal(sub.fgMask[15 * width + 15], 255, "Crisp shirt interior must stay untouched");
  assert.equal(fg[3 * width + 3], 255, "Original fgMask must remain unmutated");

  const added = applyPartCutToFgMask(sub.fgMask, sub.layerMap, part, "add");
  assert.equal(added.changedPixels, 16);
  assert.equal(added.fgMask[3 * width + 3], 255);
  assert.equal(added.layerMap[3 * width + 3], 0);
  assert.equal(sub.fgMask[3 * width + 3], 0, "Subtracted fgMask must remain unmutated");
});

test("computeGarmentCropBox & cropAndResampleMask zoom full-body photo tightly onto garment HD frame", () => {
  const srcW = 200;
  const srcH = 300;
  const mask = new Uint8Array(srcW * srcH);
  // Shirt occupies only 80x100 (~13.3%) of full-body photo
  for (let y = 80; y < 180; y++) {
    for (let x = 60; x < 140; x++) {
      mask[y * srcW + x] = 255;
    }
  }

  const crop = computeGarmentCropBox(mask, srcW, srcH, 0.06);
  assert.equal(crop.shouldCrop, true);
  assert.ok(crop.x0 > 0.2 && crop.x0 < 0.3, `Expected tight x0 ~0.26, got ${crop.x0}`);
  assert.ok(crop.x1 > 0.7 && crop.x1 < 0.8, `Expected tight x1 ~0.74, got ${crop.x1}`);

  const hdW = 400;
  const hdH = 500;
  const croppedMask = cropAndResampleMask(mask, srcW, srcH, crop, hdW, hdH, true);
  let kept = 0;
  for (let i = 0; i < croppedMask.length; i++) {
    if (croppedMask[i] >= 128) kept++;
  }
  const coverage = kept / croppedMask.length;
  assert.ok(
    coverage >= 0.6,
    `Expected cropped HD mask coverage >=60%, got ${(coverage * 100).toFixed(1)}%`
  );
});

test("autoDetectGarmentLayers separates cool light-grey raglan shoulder panels on white shirt", () => {
  const width = 120;
  const height = 120;
  const rgba = makeSolidBuffer(width, height, [215, 218, 222]);
  const fg = new Uint8Array(width * height);

  // White shirt body (x: 15..105, y: 12..108)
  paintRect(rgba, width, 15, 12, 105, 108, [245, 246, 248]);
  for (let y = 12; y < 108; y++) {
    for (let x = 15; x < 105; x++) {
      fg[y * width + x] = 255;
    }
  }

  // Subtle pale shadow fold ([224, 226, 230]) — must absorb into body (layer 0)
  paintRect(rgba, width, 40, 72, 80, 90, [224, 226, 230]);
  // Dark navy collar ([20, 32, 60])
  paintRect(rgba, width, 40, 12, 80, 20, [20, 32, 60]);
  // Cool medium-grey raglan shoulder panels ([162, 166, 174], L ~ 68) — MUST separate as Sọc vai / Tay
  paintRect(rgba, width, 15, 16, 32, 48, [162, 166, 174]);
  paintRect(rgba, width, 88, 16, 105, 48, [162, 166, 174]);

  const { layers, layerMap } = autoDetectGarmentLayers(rgba, fg, width, height, {
    maxClusters: 4,
    subjectMode: "upper",
  });

  const collarLayer = layers.find((l) => l.role === "collar");
  const stripeLayer = layers.find((l) => l.role === "stripe");

  assert.ok(collarLayer, `Expected Bo cổ layer, got: ${layers.map((l) => l.name).join(", ")}`);
  assert.ok(stripeLayer, `Expected Sọc vai / Tay for cool grey raglan panels, got: ${layers.map((l) => l.name).join(", ")}`);
  assert.equal(layerMap[30 * width + 22], layers.indexOf(stripeLayer));
  assert.equal(layerMap[30 * width + 96], layers.indexOf(stripeLayer));
  assert.equal(layerMap[80 * width + 60], 0, "Pale white-shirt shadow fold must stay in body");
});

test("fuseSemanticAndMatteMask rejects broken RMBG matte that mistakes white shirt body for background", () => {
  const width = 80;
  const height = 80;
  const count = width * height;
  const semantic = new Uint8Array(count);
  const brokenRmbg = new Uint8Array(count);

  // Full white shirt semantic mask (50x60 = 3000 px)
  for (let y = 10; y < 70; y++) {
    for (let x = 15; x < 65; x++) {
      semantic[y * width + x] = 255;
      // Simulated broken RMBG: faint uncertain alpha 75 across white shirt body
      brokenRmbg[y * width + x] = 75;
    }
  }
  // Solid alpha 255 only on small dark chest logo (15x20 = 300 px = 10% of shirt)
  for (let y = 20; y < 40; y++) {
    for (let x = 35; x < 50; x++) {
      brokenRmbg[y * width + x] = 255;
    }
  }

  assert.equal(isRmbgMatteReliable(semantic, brokenRmbg), false);

  const fused = fuseSemanticAndMatteMask(semantic, brokenRmbg, null, width, height);
  assert.equal(fused[40 * width + 40], 255, "White shirt body must remain 255 when RMBG matte is unreliable");
  assert.equal(fused[55 * width + 25], 255, "Entire semantic shirt mask must be preserved as fallback");
});

test("color-aware refineGarmentSubjectMask leaves dark polo white collar pocket open and fills chest logo", () => {
  const width = 60;
  const height = 60;
  const rgba = makeSolidBuffer(width, height, [250, 250, 250]);
  const raw = new Uint8Array(width * height);

  // Dark green polo (x: 10..50, y: 10..50)
  paintRect(rgba, width, 10, 10, 50, 50, [20, 44, 28]);
  for (let y = 10; y < 50; y++) {
    for (let x = 10; x < 50; x++) {
      raw[y * width + x] = 255;
    }
  }

  // Enclosed white background triangle/pocket inside collar (x: 26..32, y: 14..20)
  paintRect(rgba, width, 26, 14, 32, 20, [250, 250, 250]);
  for (let y = 14; y < 20; y++) {
    for (let x = 26; x < 32; x++) {
      raw[y * width + x] = 0;
    }
  }

  // Enclosed red chest logo (x: 36..40, y: 26..30) — MUST be filled to 255
  paintRect(rgba, width, 36, 26, 40, 30, [170, 25, 30]);
  for (let y = 26; y < 30; y++) {
    for (let x = 36; x < 40; x++) {
      raw[y * width + x] = 0;
    }
  }

  const refined = refineGarmentSubjectMask(raw, width, height, {
    minComponentRatio: 0.12,
    fillMaxHoleRatio: 0.08,
    feather: false,
    preserveSoftAlpha: true,
    sourceRgba: rgba,
  });

  assert.equal(refined[17 * width + 29], 0, "Trapped white background pocket inside dark polo collar must stay transparent");
  assert.equal(refined[28 * width + 38], 255, "Interior red chest logo hole must be filled to 255");
});

test("removeTrappedCollarBgPockets removes white pocket inside dark polo collar and preserves white shirt", () => {
  const width = 60;
  const height = 60;

  // Case 1: Dark green polo with trapped white pocket near top neck opening
  const darkRgba = makeSolidBuffer(width, height, [252, 252, 252]);
  const darkFg = new Uint8Array(width * height);
  paintRect(darkRgba, width, 10, 10, 50, 52, [20, 44, 28]);
  for (let y = 10; y < 52; y++) {
    for (let x = 10; x < 50; x++) {
      darkFg[y * width + x] = 255;
    }
  }
  // White background pocket inside top collar (x: 26..34, y: 12..18)
  paintRect(darkRgba, width, 26, 12, 34, 18, [252, 252, 252]);

  const cleanedDark = removeTrappedCollarBgPockets(darkRgba, darkFg, width, height);
  assert.equal(cleanedDark[15 * width + 30], 0, "White pocket inside dark polo collar must be removed");
  assert.equal(cleanedDark[35 * width + 30], 255, "Dark polo torso must remain untouched");

  // Case 2: White shirt on white background must stay 100% intact
  const whiteRgba = makeSolidBuffer(width, height, [252, 252, 252]);
  paintRect(whiteRgba, width, 10, 10, 50, 52, [246, 247, 249]);
  const cleanedWhite = removeTrappedCollarBgPockets(whiteRgba, darkFg, width, height);
  assert.equal(cleanedWhite[15 * width + 30], 255, "White shirt neck region must NEVER be erased");
});

test("guidedFilterAlpha aligns blurry transition cleanly to sharp RGB edge while keeping interior opaque", () => {
  const width = 40;
  const height = 20;
  const rgba = makeSolidBuffer(width, height, [250, 250, 250]);
  // Dark shirt on left (x: 0..20), crisp white background on right (x: 20..40)
  paintRect(rgba, width, 0, 0, 20, height, [20, 40, 28]);

  const alpha = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (x <= 16) alpha[y * width + x] = 255;
      else if (x >= 24) alpha[y * width + x] = 0;
      else alpha[y * width + x] = Math.round(((24 - x) / 8) * 255);
    }
  }

  const out = guidedFilterAlpha(rgba, alpha, width, height, { radius: 3, eps: 0.002 });
  assert.equal(out[10 * width + 8], 255, "Solid interior must stay 255");
  assert.equal(out[10 * width + 32], 0, "Clean exterior must stay 0");
  assert.ok(out[10 * width + 19] > out[10 * width + 20], "Guided filter must align drop strictly across RGB step at x=20");
  assert.ok(out[10 * width + 19] >= 190, `Expected inside edge pixel >=190, got ${out[10 * width + 19]}`);
  assert.ok(out[10 * width + 20] <= 90, `Expected outside edge pixel <=90, got ${out[10 * width + 20]}`);
  assert.ok(
    out[10 * width + 19] - out[10 * width + 20] >= 100,
    `Expected sharp edge drop >=100 across x=20, got ${out[10 * width + 19]} -> ${out[10 * width + 20]}`
  );
});

test("decontaminateGarmentEdges removes white fringe color spill around dark green polo", () => {
  const width = 24;
  const height = 24;
  const rgba = makeSolidBuffer(width, height, [255, 255, 255]);
  const fg = new Uint8Array(width * height);

  // Pure dark green polo interior (x: 6..18, y: 6..18)
  paintRect(rgba, width, 6, 6, 18, 18, [22, 46, 30]);
  for (let y = 6; y < 18; y++) {
    for (let x = 6; x < 18; x++) {
      fg[y * width + x] = 255;
    }
  }
  // Contaminated white halo fringe pixel at (x=18, y=12), alpha=180
  const fringeIdx = 12 * width + 18;
  fg[fringeIdx] = 180;
  rgba[fringeIdx * 4] = 195;
  rgba[fringeIdx * 4 + 1] = 205;
  rgba[fringeIdx * 4 + 2] = 198;

  const res = decontaminateGarmentEdges(rgba, fg, width, height);
  assert.ok(res.rgba[fringeIdx * 4] < 60, `Expected decontaminated R < 60, got ${res.rgba[fringeIdx * 4]}`);
  assert.ok(res.rgba[fringeIdx * 4 + 1] < 80, `Expected decontaminated G < 80, got ${res.rgba[fringeIdx * 4 + 1]}`);
  assert.ok(res.rgba[fringeIdx * 4 + 2] < 65, `Expected decontaminated B < 65, got ${res.rgba[fringeIdx * 4 + 2]}`);
  // Original input must stay unmutated
  assert.equal(rgba[fringeIdx * 4], 195);
});

test("removeTrappedCollarBgPockets preserves exposed white polo collar on dark green shirt", () => {
  const width = 60;
  const height = 60;
  const rgba = makeSolidBuffer(width, height, [252, 252, 252]);
  const fg = new Uint8Array(width * height);

  // Dark green polo body (x: 10..50, y: 10..52)
  paintRect(rgba, width, 10, 10, 50, 52, [20, 44, 28]);
  for (let y = 10; y < 52; y++) {
    for (let x = 10; x < 50; x++) {
      fg[y * width + x] = 255;
    }
  }
  // Exposed white polo collar spanning the top neck area (x: 18..42, y: 10..17)
  paintRect(rgba, width, 18, 10, 42, 17, [250, 250, 250]);

  const cleaned = removeTrappedCollarBgPockets(rgba, fg, width, height);
  assert.equal(cleaned[13 * width + 30], 255, "Exposed white polo collar center must stay opaque");
  assert.equal(cleaned[13 * width + 20], 255, "Exposed white polo collar left wing must stay opaque");
  assert.equal(cleaned[13 * width + 40], 255, "Exposed white polo collar right wing must stay opaque");
  assert.equal(cleaned[35 * width + 30], 255, "Dark green polo torso must stay opaque");
});

test("decontaminateGarmentEdges preserves solid white cuff next to dark green sleeve", () => {
  const width = 24;
  const height = 24;
  const rgba = makeSolidBuffer(width, height, [255, 255, 255]);
  const fg = new Uint8Array(width * height);

  // Dark green sleeve interior (x: 6..15, y: 6..18)
  paintRect(rgba, width, 6, 6, 15, 18, [22, 46, 30]);
  for (let y = 6; y < 18; y++) {
    for (let x = 6; x < 15; x++) {
      fg[y * width + x] = 255;
    }
  }
  // 3px solid white cuff (x: 15..18, y: 6..18, alpha = 245)
  paintRect(rgba, width, 15, 6, 18, 18, [248, 248, 248]);
  for (let y = 6; y < 18; y++) {
    for (let x = 15; x < 18; x++) {
      fg[y * width + x] = 245;
    }
  }

  const res = decontaminateGarmentEdges(rgba, fg, width, height);
  const cuffIdx = 12 * width + 16;
  assert.ok(res.fgMask[cuffIdx] >= 240, `Expected white cuff alpha >=240, got ${res.fgMask[cuffIdx]}`);
  assert.ok(res.rgba[cuffIdx * 4] > 220, `Expected white cuff R > 220, got ${res.rgba[cuffIdx * 4]}`);
  assert.ok(res.rgba[cuffIdx * 4 + 1] > 220, `Expected white cuff G > 220, got ${res.rgba[cuffIdx * 4 + 1]}`);
  assert.ok(res.rgba[cuffIdx * 4 + 2] > 220, `Expected white cuff B > 220, got ${res.rgba[cuffIdx * 4 + 2]}`);
});

test("fuseSemanticAndMatteMask recovers 12px white sleeve cuff beyond blocky SegFormer while blocking disconnected props", () => {
  const width = 80;
  const height = 80;
  const semantic = new Uint8Array(width * height);
  const matte = new Uint8Array(width * height);

  // Coarse SegFormer torso: x: 20..50, y: 15..65
  for (let y = 15; y < 65; y++) {
    for (let x = 20; x < 50; x++) {
      semantic[y * width + x] = 255;
    }
  }
  // High-res matte extends 12px right for white sleeve cuff: x: 20..62, y: 15..65
  for (let y = 15; y < 65; y++) {
    for (let x = 20; x < 62; x++) {
      matte[y * width + x] = 255;
    }
  }
  // Disconnected prop outside shirt: x: 68..76, y: 20..35
  for (let y = 20; y < 35; y++) {
    for (let x = 68; x < 76; x++) {
      matte[y * width + x] = 255;
    }
  }

  const fused = fuseSemanticAndMatteMask(semantic, matte, null, width, height);
  assert.equal(fused[35 * width + 58], 255, "12px white sleeve cuff connected to garment must be recovered");
  assert.equal(fused[27 * width + 72], 0, "Disconnected prop outside garment must remain excluded");
});

test("isHumanExcludeLabel excludes human body parts and preserves collar/neck-label-confusable labels", () => {
  for (const lbl of ["face", "hair", "left-arm", "right-arm", "left-leg", "right-leg", "left-shoe", "right-shoe", "bag"]) {
    assert.equal(isHumanExcludeLabel(lbl), true, `Expected '${lbl}' to be excluded`);
  }
  for (const lbl of ["scarf", "sunglasses", "hat", "belt", "upper-clothes", "background"]) {
    assert.equal(isHumanExcludeLabel(lbl), false, `Expected '${lbl}' to NOT be excluded`);
  }
});

test("removeTrappedCollarBgPockets preserves white inner back-collar between white collar wings above dark neck label", () => {
  const width = 60;
  const height = 60;
  const rgba = makeSolidBuffer(width, height, [252, 252, 252]);
  const fg = new Uint8Array(width * height);

  // Dark green polo body (x: 10..50, y: 10..52)
  paintRect(rgba, width, 10, 10, 50, 52, [20, 44, 28]);
  for (let y = 10; y < 52; y++) {
    for (let x = 10; x < 50; x++) {
      fg[y * width + x] = 255;
    }
  }
  // White collar wings on left & right (x: 16..26, x: 34..44, y: 10..20)
  paintRect(rgba, width, 16, 10, 26, 20, [246, 247, 249]);
  paintRect(rgba, width, 34, 10, 44, 20, [246, 247, 249]);
  // White inner back-collar in center above dark neck label (x: 26..34, y: 11..16)
  paintRect(rgba, width, 26, 11, 34, 16, [250, 250, 252]);
  // Dark neck label below it (x: 27..33, y: 16..20)
  paintRect(rgba, width, 27, 16, 33, 20, [18, 20, 22]);

  const cleaned = removeTrappedCollarBgPockets(rgba, fg, width, height);
  assert.equal(cleaned[13 * width + 30], 255, "White inner back-collar between white collar wings must stay opaque");
  assert.equal(cleaned[18 * width + 30], 255, "Dark neck label must stay opaque");
});

test("autoDetectGarmentLayers separates Bo co, Bo tay, 2-tone Day vai (orange + white), and locked Mac co on dark green polo", () => {
  const width = 120;
  const height = 120;
  const rgba = makeSolidBuffer(width, height, [252, 252, 252]);
  const fg = new Uint8Array(width * height);

  const setFgRect = (x0: number, y0: number, x1: number, y1: number, rgb: [number, number, number]) => {
    paintRect(rgba, width, x0, y0, x1, y1, rgb);
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        fg[y * width + x] = 255;
      }
    }
  };

  // Dark green polo torso (x: 28..92, y: 18..108) & sleeves (x: 8..28, x: 92..112, y: 20..56)
  const darkGreen: [number, number, number] = [22, 46, 30];
  setFgRect(28, 18, 92, 108, darkGreen);
  setFgRect(8, 20, 28, 56, darkGreen);
  setFgRect(92, 20, 112, 56, darkGreen);

  // White polo collar (x: 42..78, y: 10..26)
  setFgRect(42, 10, 78, 26, [246, 247, 249]);

  // Black woven POLOMIMIN neck label inside white collar (close to dark green body!)
  setFgRect(55, 15, 65, 22, [18, 18, 18]);

  // Orange shoulder stripes on left & right top sleeve edges
  setFgRect(8, 20, 42, 24, [230, 126, 34]);
  setFgRect(78, 20, 112, 24, [230, 126, 34]);

  // White shoulder stripes below orange stripes (touching collar & sleeves)
  setFgRect(8, 24, 42, 27, [246, 247, 249]);
  setFgRect(78, 24, 112, 27, [246, 247, 249]);

  // White sleeve cuffs along bottom edges of left & right sleeves
  setFgRect(8, 50, 28, 56, [246, 247, 249]);
  setFgRect(92, 50, 112, 56, [246, 247, 249]);

  const { layers, layerMap } = autoDetectGarmentLayers(rgba, fg, width, height, {
    maxClusters: 5,
    subjectMode: "upper",
  });

  const collarLayer = layers.find((l) => l.role === "collar");
  const cuffLayer = layers.find((l) => l.role === "cuff");
  const stripeLayers = layers.filter((l) => l.role === "stripe");
  const logoLayer = layers.find((l) => l.role === "logo");

  assert.ok(collarLayer && !collarLayer.locked, `Expected unlocked Bo cổ layer, got: ${layers.map((l) => `${l.name}(${l.role})`).join(", ")}`);
  assert.equal(layerMap[18 * width + 48], layers.indexOf(collarLayer), "Collar pixel must belong to Bo cổ");

  assert.ok(cuffLayer && !cuffLayer.locked, `Expected unlocked Bo tay layer, got: ${layers.map((l) => `${l.name}(${l.role})`).join(", ")}`);
  assert.equal(layerMap[53 * width + 16], layers.indexOf(cuffLayer), "Left white cuff must belong to Bo tay");
  assert.equal(layerMap[53 * width + 104], layers.indexOf(cuffLayer), "Right white cuff must belong to Bo tay");

  assert.equal(stripeLayers.length, 2, `Expected 2 distinct stripe layers (orange + white), got ${stripeLayers.length}`);
  assert.ok(stripeLayers.every((s) => !s.locked), "Stripe layers must be unlocked");
  const orangeStripeIdx = layerMap[22 * width + 18];
  const whiteStripeIdx = layerMap[25 * width + 18];
  assert.notEqual(orangeStripeIdx, whiteStripeIdx, "Orange and white shoulder stripes must be separate layers");
  assert.equal(layers[orangeStripeIdx]?.role, "stripe");
  assert.equal(layers[whiteStripeIdx]?.role, "stripe");

  assert.ok(logoLayer && logoLayer.locked, `Expected locked Logo / Mạc cổ layer, got: ${layers.map((l) => `${l.name}(${l.role})`).join(", ")}`);
  assert.equal(layerMap[18 * width + 60], layers.indexOf(logoLayer), "Black neck label inside collar must be locked in Logo / Mạc cổ / Tag");
});

test("autoDetectGarmentLayers separates standalone navy sleeve cuffs into Bo tay distinct from collar", () => {
  const width = 120;
  const height = 120;
  const rgba = makeSolidBuffer(width, height, [230, 232, 235]);
  const fg = new Uint8Array(width * height);

  const setFgRect = (x0: number, y0: number, x1: number, y1: number, rgb: [number, number, number]) => {
    paintRect(rgba, width, x0, y0, x1, y1, rgb);
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        fg[y * width + x] = 255;
      }
    }
  };

  setFgRect(28, 18, 92, 108, [246, 247, 249]);
  setFgRect(8, 20, 28, 56, [246, 247, 249]);
  setFgRect(92, 20, 112, 56, [246, 247, 249]);

  // Navy collar
  setFgRect(42, 12, 78, 22, [24, 38, 68]);
  // Standalone navy cuffs
  setFgRect(8, 50, 28, 56, [24, 38, 68]);
  setFgRect(92, 50, 112, 56, [24, 38, 68]);

  const { layers, layerMap } = autoDetectGarmentLayers(rgba, fg, width, height, {
    maxClusters: 4,
    subjectMode: "upper",
  });

  const collarLayer = layers.find((l) => l.role === "collar");
  const cuffLayer = layers.find((l) => l.role === "cuff");
  assert.ok(collarLayer, `Expected Bo cổ layer, got: ${layers.map((l) => `${l.name}(${l.role})`).join(", ")}`);
  assert.ok(cuffLayer, `Expected Bo tay layer, got: ${layers.map((l) => `${l.name}(${l.role})`).join(", ")}`);
  assert.notEqual(layers.indexOf(collarLayer), layers.indexOf(cuffLayer), "Collar and sleeve cuffs must be separate layers");
  assert.equal(layerMap[17 * width + 60], layers.indexOf(collarLayer));
  assert.equal(layerMap[53 * width + 18], layers.indexOf(cuffLayer));
  assert.equal(layerMap[53 * width + 102], layers.indexOf(cuffLayer));
});

function makeRectMask(
  width: number,
  height: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number
): { data: Uint8Array; width: number; height: number; channels: number } {
  const data = new Uint8Array(width * height);
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      data[y * width + x] = 255;
    }
  }
  return { data, width, height, channels: 1 };
}

test("classifyGarmentSegmentLabel and isHumanExcludeLabel map all 18 FASHN B4 and legacy SegFormer-B2 classes", () => {
  // Upper
  for (const lbl of ["top", "Upper-clothes", "upper_cloth", "outerwear", "coat", "shirt"]) {
    assert.equal(classifyGarmentSegmentLabel(lbl), "upper", `Expected '${lbl}' -> upper`);
  }
  assert.equal(classifyGarmentSegmentLabel("dress"), "dress");

  // Lower
  for (const lbl of ["pants", "trousers", "shorts"]) {
    assert.equal(classifyGarmentSegmentLabel(lbl), "lower", `Expected '${lbl}' -> lower`);
  }
  assert.equal(classifyGarmentSegmentLabel("skirt"), "skirt");

  // Conditional human exclude (excluded only on human/model photos)
  for (const lbl of ["torso", "jewelry"]) {
    assert.equal(classifyGarmentSegmentLabel(lbl), "conditional-exclude", `Expected '${lbl}' -> conditional-exclude`);
    assert.equal(isHumanExcludeLabel(lbl), true, `Expected '${lbl}' in isHumanExcludeLabel`);
  }

  // Always excluded body / bag labels
  for (const lbl of [
    "face",
    "hair",
    "arms",
    "hands",
    "legs",
    "feet",
    "Left-arm",
    "right-arm",
    "left-leg",
    "right-leg",
    "left-shoe",
    "right-shoe",
    "bag",
  ]) {
    assert.equal(classifyGarmentSegmentLabel(lbl), "exclude", `Expected '${lbl}' -> exclude`);
    assert.equal(isHumanExcludeLabel(lbl), true, `Expected '${lbl}' in isHumanExcludeLabel`);
  }

  // Ignored (never punched out on flatlay collars / labels / waistbands)
  for (const lbl of ["background", "scarf", "glasses", "Sunglasses", "hat", "belt"]) {
    assert.equal(classifyGarmentSegmentLabel(lbl), "ignore", `Expected '${lbl}' -> ignore`);
    assert.equal(isHumanExcludeLabel(lbl), false, `Expected '${lbl}' NOT excluded`);
  }
});

test("aggregateParsedGarmentMasks separates upper/lower/both on model photo and protects flatlay from false torso/jewelry holes", () => {
  const width = 80;
  const height = 80;

  // Case 1: On-model photo with top + pants + arms + torso skin
  const onModel = aggregateParsedGarmentMasks(
    [
      { label: "top", mask: makeRectMask(width, height, 20, 14, 56, 42) },
      { label: "pants", mask: makeRectMask(width, height, 24, 42, 52, 74) },
      { label: "arms", mask: makeRectMask(width, height, 56, 18, 66, 44) },
      { label: "torso", mask: makeRectMask(width, height, 34, 14, 42, 22) },
    ],
    width,
    height
  );

  assert.equal(onModel.hasHumanBody, true);
  assert.ok(onModel.excludeHumanMask);
  assert.equal(onModel.excludeHumanMask[18 * width + 38], 255, "Bare neck/torso skin must be excluded on model photos");
  assert.equal(onModel.excludeHumanMask[28 * width + 60], 255, "Arms must be excluded on model photos");

  const parsedModel = {
    width,
    height,
    upperMask: onModel.upperMask,
    lowerMask: onModel.lowerMask,
    excludeHumanMask: onModel.excludeHumanMask,
    rmbgAlphaMask: null,
    parserModelUsed: "fashn-b4" as const,
    samSession: null,
    detectedLabels: onModel.detectedLabels,
  };

  const upperOnly = composeSubjectMaskFromAI(parsedModel, "upper");
  assert.equal(upperOnly.mask[30 * width + 38], 255, "Shirt interior kept for upper");
  assert.equal(upperOnly.mask[58 * width + 38], 0, "Pants excluded for upper");
  assert.equal(upperOnly.mask[18 * width + 38], 0, "Bare neck torso excluded for upper");
  assert.equal(upperOnly.mask[28 * width + 60], 0, "Arm skin excluded for upper");

  const lowerOnly = composeSubjectMaskFromAI(parsedModel, "lower");
  assert.equal(lowerOnly.mask[58 * width + 38], 255, "Pants interior kept for lower");
  assert.equal(lowerOnly.mask[30 * width + 38], 0, "Shirt excluded for lower");

  const bothRes = composeSubjectMaskFromAI(parsedModel, "both");
  assert.equal(bothRes.mask[30 * width + 38], 255, "Shirt kept for both");
  assert.equal(bothRes.mask[58 * width + 38], 255, "Pants kept for both");
  assert.equal(bothRes.mask[18 * width + 38], 0, "Bare neck torso excluded for both");
  assert.equal(bothRes.mask[28 * width + 60], 0, "Arm skin excluded for both");

  // Case 2: Flatlay shirt with false torso/jewelry prediction (no face/hair/arms/hands/legs/feet)
  const flatlay = aggregateParsedGarmentMasks(
    [
      { label: "top", mask: makeRectMask(width, height, 16, 12, 64, 68) },
      { label: "torso", mask: makeRectMask(width, height, 34, 16, 44, 24) },
      { label: "jewelry", mask: makeRectMask(width, height, 46, 26, 52, 32) },
    ],
    width,
    height
  );

  assert.equal(flatlay.hasHumanBody, false);
  assert.equal(flatlay.excludeHumanMask, null, "Flatlay must NOT exclude false torso/jewelry labels");
});

test("fuseSemanticAndMatteMask blocks 2px seam leak into excluded skin while recovering 10px outer white cuff", () => {
  const width = 80;
  const height = 80;
  const semantic = new Uint8Array(width * height);
  const exclude = new Uint8Array(width * height);
  const matte = new Uint8Array(width * height);

  // Semantic shirt: x: 20..48, y: 15..65
  for (let y = 15; y < 65; y++) {
    for (let x = 20; x < 48; x++) {
      semantic[y * width + x] = 255;
    }
  }
  // Excluded skin/pants across a 2px unlabeled seam gap (gap at x: 48..50): x: 50..65
  for (let y = 15; y < 65; y++) {
    for (let x = 50; x < 65; x++) {
      exclude[y * width + x] = 255;
    }
  }
  // ORMBG matte is 255 across the 10px outer left white cuff (x: 10..20), shirt (20..48), gap (48..50), and skin (50..65)
  for (let y = 15; y < 65; y++) {
    for (let x = 10; x < 65; x++) {
      matte[y * width + x] = 255;
    }
  }

  const fused = fuseSemanticAndMatteMask(semantic, matte, exclude, width, height);
  assert.equal(fused[40 * width + 13], 255, "10px outer white sleeve cuff against background must be recovered");
  assert.equal(fused[40 * width + 49], 0, "2px unlabeled seam gap next to excluded skin must stay 0");
  assert.equal(fused[40 * width + 55], 0, "Excluded skin/pants must stay 0");
});

test("fuseSemanticAndMatteMask preserves inner back-collar cloth above neck label on flatlay while excluding bare neck skin on model", () => {
  const width = 80;
  const height = 80;
  const semantic = new Uint8Array(width * height);
  const matte = new Uint8Array(width * height);

  // Full polo silhouette including collar & torso: x: 20..60, y: 10..68
  for (let y = 10; y < 68; y++) {
    for (let x = 20; x < 60; x++) {
      semantic[y * width + x] = 255;
      matte[y * width + x] = 255;
    }
  }
  // Simulated ORMBG translucent hole inside inner back-collar above neck label (x: 34..46, y: 12..19)
  for (let y = 12; y < 19; y++) {
    for (let x = 34; x < 46; x++) {
      matte[y * width + x] = 25;
    }
  }

  // Case 1: Flatlay (exclude = null) — inner back-collar cloth MUST be restored to 255 opaque
  const flatlayFused = fuseSemanticAndMatteMask(semantic, matte, null, width, height);
  assert.equal(flatlayFused[15 * width + 40], 255, "Inner back-collar cloth above neck label must stay opaque 255 on flatlay");

  // Case 2: Human model (bare neck skin in excludeMask) — bare neck skin MUST stay 0 transparent
  const exclude = new Uint8Array(width * height);
  for (let y = 12; y < 19; y++) {
    for (let x = 34; x < 46; x++) {
      exclude[y * width + x] = 255;
    }
  }
  const modelFused = fuseSemanticAndMatteMask(semantic, matte, exclude, width, height);
  assert.equal(modelFused[15 * width + 40], 0, "Bare neck skin in excludeMask must stay transparent 0 on model photos");
});

test("autoDetectGarmentLayers separates Bo tay from Day vai on thin sloped sleeves", () => {
  const width = 120;
  const height = 120;
  const rgba = makeSolidBuffer(width, height, [252, 252, 252]);
  const fg = new Uint8Array(width * height);

  const setFgRect = (x0: number, y0: number, x1: number, y1: number, rgb: [number, number, number]) => {
    paintRect(rgba, width, x0, y0, x1, y1, rgb);
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        fg[y * width + x] = 255;
      }
    }
  };

  // Dark green polo torso (x: 32..88, y: 18..108)
  const darkGreen: [number, number, number] = [22, 46, 30];
  setFgRect(32, 18, 88, 108, darkGreen);

  // Narrow sloped outer sleeves (only 12px tall near the tip, shorter than slopeBand + cuffBand)
  setFgRect(18, 22, 32, 42, darkGreen);
  setFgRect(8, 28, 18, 40, darkGreen);
  setFgRect(88, 22, 102, 42, darkGreen);
  setFgRect(102, 28, 112, 40, darkGreen);

  // White polo collar (x: 44..76, y: 10..24)
  setFgRect(44, 10, 76, 24, [246, 247, 249]);

  // Orange + white top shoulder stripes along top edge
  setFgRect(8, 28, 44, 31, [230, 126, 34]);
  setFgRect(76, 28, 112, 31, [230, 126, 34]);
  setFgRect(8, 31, 44, 33, [246, 247, 249]);
  setFgRect(76, 31, 112, 33, [246, 247, 249]);

  // White sleeve cuffs along bottom edge of narrow sleeves
  setFgRect(8, 36, 18, 40, [246, 247, 249]);
  setFgRect(102, 36, 112, 40, [246, 247, 249]);

  const { layers, layerMap } = autoDetectGarmentLayers(rgba, fg, width, height, {
    maxClusters: 5,
    subjectMode: "upper",
  });

  const cuffLayer = layers.find((l) => l.role === "cuff");
  const collarLayer = layers.find((l) => l.role === "collar");
  assert.ok(collarLayer, `Expected Bo cổ layer, got: ${layers.map((l) => `${l.name}(${l.role})`).join(", ")}`);
  assert.ok(cuffLayer, `Expected Bo tay layer on thin sleeves, got: ${layers.map((l) => `${l.name}(${l.role})`).join(", ")}`);
  assert.equal(layerMap[38 * width + 12], layers.indexOf(cuffLayer), "Left thin-sleeve white cuff must belong to Bo tay");
  assert.equal(layerMap[38 * width + 108], layers.indexOf(cuffLayer), "Right thin-sleeve white cuff must belong to Bo tay");
  assert.notEqual(layers.indexOf(cuffLayer), layers.indexOf(collarLayer), "Bo tay must be distinct from Bo cổ");
});

test("compositeRecoloredGarmentOnOriginal and mapFullFramePointToGarment keep model face, jeans, and scene untouched", () => {
  const fullW = 120;
  const fullH = 160;
  const bgRgb: [number, number, number] = [180, 210, 235];
  const faceRgb: [number, number, number] = [230, 185, 160];
  const jeansRgb: [number, number, number] = [35, 48, 72];
  const emeraldRgb: [number, number, number] = [14, 107, 71];

  const fullOrig = makeSolidBuffer(fullW, fullH, bgRgb);
  // Model face (x: 48..72, y: 12..32)
  paintRect(fullOrig, fullW, 48, 12, 72, 32, faceRgb);
  // White shirt inside crop region (x: 34..86, y: 36..84)
  paintRect(fullOrig, fullW, 34, 36, 86, 84, [246, 247, 249]);
  // Dark jeans below shirt (x: 38..82, y: 86..148)
  paintRect(fullOrig, fullW, 38, 86, 82, 148, jeansRgb);

  const cropBox = { x0: 0.25, y0: 0.2, x1: 0.75, y1: 0.55, shouldCrop: true };
  const garW = 60;
  const garH = 56;
  const garRecolored = makeSolidBuffer(garW, garH, emeraldRgb);
  const garFg = new Uint8Array(garW * garH);
  // Shirt mask covers inner region of crop box
  for (let y = 4; y < 52; y++) {
    for (let x = 4; x < 56; x++) {
      garFg[y * garW + x] = 255;
    }
  }

  const origCopyBefore = new Uint8ClampedArray(fullOrig);
  const comp = compositeRecoloredGarmentOnOriginal(
    fullOrig,
    fullW,
    fullH,
    garRecolored,
    garFg,
    garW,
    garH,
    cropBox
  );

  // Immutability check
  assert.deepEqual(fullOrig, origCopyBefore);

  // Face, jeans, and outdoor background MUST remain 100% unchanged
  const assertPx = (x: number, y: number, expected: [number, number, number], label: string) => {
    const o = (y * fullW + x) * 4;
    assert.deepEqual([comp[o], comp[o + 1], comp[o + 2]], expected, `${label} mismatch at (${x},${y})`);
  };
  assertPx(60, 20, faceRgb, "Model face");
  assertPx(60, 120, jeansRgb, "Model jeans");
  assertPx(10, 10, bgRgb, "Outdoor background");
  assertPx(60, 60, emeraldRgb, "Recolored shirt center");

  // Pointer mapping check
  const centerMap = mapFullFramePointToGarment(60, 60, fullW, fullH, garW, garH, cropBox);
  assert.ok(centerMap && centerMap.x >= 28 && centerMap.x <= 32 && centerMap.y >= 26 && centerMap.y <= 30);
  assert.equal(mapFullFramePointToGarment(60, 20, fullW, fullH, garW, garH, cropBox), null);
  assert.equal(mapFullFramePointToGarment(60, 120, fullW, fullH, garW, garH, cropBox), null);
  assert.equal(mapFullFramePointToGarment(10, 10, fullW, fullH, garW, garH, cropBox), null);
});

test("BiRefNet fallback ordering and ONNX tensor I/O resolvers are deterministic", () => {
  assert.deepEqual(resolveMatteFallbackOrder("birefnet"), ["birefnet", "ormbg", "rmbg14"]);
  assert.deepEqual(resolveMatteFallbackOrder("studio"), ["ormbg", "birefnet", "rmbg14"]);
  assert.deepEqual(resolveMatteFallbackOrder("pro"), ["ben2", "birefnet", "ormbg", "rmbg14"]);

  assert.equal(resolveMatteInputName(["input_image"]), "input_image");
  assert.equal(resolveMatteInputName(["pixel_values"]), "pixel_values");
  assert.equal(resolveMatteInputName([]), "input_image");
  assert.equal(resolveMatteInputName(undefined), "input_image");

  const t1 = { dims: [1, 1, 2, 2], data: new Float32Array([0, 1, 1, 0]) };
  const t2 = { dims: [1, 1, 2, 2], data: new Float32Array([1, 1, 1, 1]) };
  assert.equal(extractOutputTensorFromMatteOutputs({ output_image: t1, other: t2 }), t1);
  assert.equal(extractOutputTensorFromMatteOutputs({ custom_mask: t2 }, ["custom_mask"]), t2);
  assert.equal(extractOutputTensorFromMatteOutputs({ logits: t1 }), t1);
  assert.equal(extractOutputTensorFromMatteOutputs({}), null);
  assert.equal(extractOutputTensorFromMatteOutputs(null), null);
});

test("matteTensorToAlphaMask applies stable sigmoid to raw BiRefNet logits and skips double-sigmoid on [0..1] probs", () => {
  // Case 1: Raw BiRefNet logits in [1, 1, 2, 3] including extreme & non-finite values
  const logitsTensor = {
    dims: [1, 1, 2, 3],
    data: new Float32Array([-12, 0, 12, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, Number.NaN]),
  };
  const alphaFromLogits = matteTensorToAlphaMask(logitsTensor, 3, 2);
  assert.ok(alphaFromLogits);
  assert.equal(alphaFromLogits[0], 0, "Negative logit -12 must map to 0");
  assert.equal(alphaFromLogits[1], 128, "Zero logit must map to ~128");
  assert.equal(alphaFromLogits[2], 255, "Positive logit +12 must map to 255");
  assert.equal(alphaFromLogits[3], 255, "+Infinity must safely saturate to 255");
  assert.equal(alphaFromLogits[4], 0, "-Infinity must safely saturate to 0");
  assert.equal(alphaFromLogits[5], 0, "NaN must safely map to 0");

  // Case 2: Already normalized probabilities [0..1] must NOT be double-sigmoided
  const probTensor = {
    dims: [2, 2],
    data: new Float32Array([0, 0.5, 1, 0.25]),
  };
  const alphaFromProb = matteTensorToAlphaMask(probTensor, 2, 2);
  assert.ok(alphaFromProb);
  assert.deepEqual(Array.from(alphaFromProb), [0, 128, 255, 64]);

  // Case 3: Bilinear resample + fuseSemanticAndMatteMask end-to-end with BiRefNet logits
  const srcW = 16;
  const srcH = 16;
  const logitsGrid = new Float32Array(srcW * srcH).fill(-8);
  for (let y = 3; y < 13; y++) {
    for (let x = 3; x < 13; x++) {
      logitsGrid[y * srcW + x] = 8;
    }
  }
  const resampled = matteTensorToAlphaMask({ dims: [1, 1, srcH, srcW], data: logitsGrid }, 32, 32);
  assert.ok(resampled);
  const semantic = new Uint8Array(32 * 32);
  for (let y = 6; y < 26; y++) {
    for (let x = 6; x < 26; x++) {
      semantic[y * 32 + x] = 255;
    }
  }
  const fused = fuseSemanticAndMatteMask(semantic, resampled, null, 32, 32);
  assert.equal(fused[16 * 32 + 16], 255, "Garment center must be 255 opaque");
  assert.equal(fused[0], 0, "Background corner must be 0 transparent");
});

test("Grounding DINO part label classifier & single-phrase queries prevent ONNX multi-phrase label collapse", () => {
  assert.ok(GARMENT_PART_DINO_PROMPT.endsWith("."), "Grounding DINO prompt must end with a dot");
  assert.equal(GARMENT_PART_DINO_PROMPT, GARMENT_PART_DINO_PROMPT.toLowerCase());
  assert.deepEqual(
    GARMENT_PART_DINO_QUERIES.map((q) => q.role),
    ["collar", "cuff", "logo", "tag"]
  );
  for (const q of GARMENT_PART_DINO_QUERIES) {
    assert.ok(q.prompt.endsWith("."), `Single query "${q.prompt}" must end with a dot`);
    assert.equal(q.prompt.split(".").length, 2, `Single query "${q.prompt}" must contain exactly 1 phrase`);
    assert.equal(classifyDetectedPartLabel(q.label), q.role);
  }

  const scaled = scalePartDetectionBoxes(
    [{ score: 0.68, label: "ignored", box: { xmin: 100, ymin: 50, xmax: 200, ymax: 150 } }],
    400,
    500,
    800,
    1000,
    "chest logo"
  );
  assert.equal(scaled.length, 1);
  assert.equal(scaled[0].label, "chest logo");
  assert.deepEqual(scaled[0].box, { xmin: 200, ymin: 100, xmax: 400, ymax: 300 });

  assert.equal(classifyDetectedPartLabel("polo collar"), "collar");
  assert.equal(classifyDetectedPartLabel("shirt collar"), "collar");
  assert.equal(classifyDetectedPartLabel("sleeve cuff"), "cuff");
  assert.equal(classifyDetectedPartLabel("wrist cuff"), "cuff");
  assert.equal(classifyDetectedPartLabel("chest logo"), "logo");
  assert.equal(classifyDetectedPartLabel("embroidered logo"), "logo");
  assert.equal(classifyDetectedPartLabel("neck label"), "tag");
  assert.equal(classifyDetectedPartLabel("clothing tag"), "tag");
  assert.equal(classifyDetectedPartLabel("t-shirt"), null);
  assert.equal(classifyDetectedPartLabel("person"), null);
  assert.equal(classifyDetectedPartLabel(""), null);
});

test("filterAndSanitizeGarmentPartDetections keeps valid collar/cuff/logo/tag, blocks torso blowups, background boxes, and deduplicates NMS", () => {
  const width = 100;
  const height = 120;
  const fg = new Uint8Array(width * height);
  // Shirt silhouette x: 15..85, y: 10..110 (70x100 = 7000 px)
  for (let y = 10; y < 110; y++) {
    for (let x = 15; x < 85; x++) {
      fg[y * width + x] = 255;
    }
  }

  const detections = filterAndSanitizeGarmentPartDetections(
    [
      // Valid collar (top-center)
      { label: "polo collar", score: 0.72, box: { xmin: 34, ymin: 10, xmax: 66, ymax: 26 } },
      // Duplicate lower-score collar (should be suppressed by NMS)
      { label: "shirt collar", score: 0.51, box: { xmin: 35, ymin: 11, xmax: 65, ymax: 25 } },
      // Giant false collar covering whole torso (must be rejected by maxAreaRatio)
      { label: "shirt collar", score: 0.9, box: { xmin: 15, ymin: 10, xmax: 85, ymax: 100 } },
      // Valid left & right sleeve cuffs
      { label: "sleeve cuff", score: 0.61, box: { xmin: 15, ymin: 42, xmax: 26, ymax: 56 } },
      { label: "sleeve cuff", score: 0.58, box: { xmin: 74, ymin: 42, xmax: 85, ymax: 56 } },
      // False sleeve cuff on chest pocket in the interior torso (must be rejected)
      { label: "sleeve cuff", score: 0.69, box: { xmin: 52, ymin: 34, xmax: 64, ymax: 48 } },
      // Valid chest logo
      { label: "chest logo", score: 0.65, box: { xmin: 56, ymin: 36, xmax: 68, ymax: 48 } },
      // Valid compact neck label inside collar
      { label: "neck label", score: 0.55, box: { xmin: 44, ymin: 14, xmax: 56, ymax: 22 } },
      // False giant neck label covering the whole collar (must be rejected by compact tag maxAreaRatio)
      { label: "neck label", score: 0.78, box: { xmin: 34, ymin: 10, xmax: 66, ymax: 32 } },
      // Background noise box outside fgMask (must be rejected)
      { label: "brand logo", score: 0.88, box: { xmin: 0, ymin: 0, xmax: 12, ymax: 12 } },
      // Collar falsely placed at bottom hem (must be rejected anatomically)
      { label: "polo collar", score: 0.82, box: { xmin: 35, ymin: 95, xmax: 65, ymax: 108 } },
    ],
    fg,
    width,
    height
  );

  const collars = detections.filter((d) => d.role === "collar");
  const cuffs = detections.filter((d) => d.role === "cuff");
  const logos = detections.filter((d) => d.role === "logo");
  const tags = detections.filter((d) => d.role === "tag");

  assert.equal(collars.length, 1, "NMS + anatomical guard must keep exactly 1 valid collar");
  assert.equal(collars[0].score, 0.72);
  assert.equal(cuffs.length, 2, "Must keep both left & right sleeve cuffs");
  assert.equal(logos.length, 1, "Must keep chest logo and drop background logo");
  assert.equal(tags.length, 1, "Must keep neck label");
});

test("buildSamPointsForPartBox and selectBestSamCandidateMaskForBox pick tight part over bloated torso", () => {
  const width = 64;
  const height = 64;
  const fg = new Uint8Array(width * height);
  for (let y = 8; y < 56; y++) {
    for (let x = 8; x < 56; x++) {
      fg[y * width + x] = 255;
    }
  }
  const logoBox = { xmin: 36, ymin: 22, xmax: 48, ymax: 34 };
  const pts = buildSamPointsForPartBox(logoBox, fg, width, height);
  assert.ok(pts.some((p) => p.label === 1 && p.x >= 36 && p.x <= 48 && p.y >= 22 && p.y <= 34));
  assert.ok(pts.filter((p) => p.label === 0).length >= 4, "Must place negative anchors outside box edges");

  // Candidate 0: bloated whole torso with slightly higher SAM IoU
  const bloated = new Float32Array(width * height).fill(-4);
  for (let y = 8; y < 56; y++) {
    for (let x = 8; x < 56; x++) {
      bloated[y * width + x] = 3;
    }
  }
  // Candidate 1: tight logo inside logoBox
  const tight = new Float32Array(width * height).fill(-4);
  for (let y = 23; y < 33; y++) {
    for (let x = 37; x < 47; x++) {
      tight[y * width + x] = 3;
    }
  }

  const bestIdx = selectBestSamCandidateMaskForBox([bloated, tight], [0.95, 0.88], logoBox, fg, width, height);
  assert.equal(bestIdx, 1, "Must prefer tight box-matching logo mask over bloated whole-torso mask");
});

test("mergeDetectedPartsIntoLayers splits same-color monochrome shirt into collar, cuff, locked logo & locked tag with tag above collar", () => {
  const width = 60;
  const height = 60;
  // Monochrome white polo shirt where K-Means could only see 1 solid body layer
  const rgba = makeSolidBuffer(width, height, [245, 246, 248]);
  // Dark woven neck label & red chest logo pixels
  paintRect(rgba, width, 26, 12, 34, 17, [20, 22, 26]);
  paintRect(rgba, width, 36, 26, 44, 34, [180, 28, 36]);

  const fg = new Uint8Array(width * height);
  const initialMap = new Int16Array(width * height).fill(-1);
  for (let y = 8; y < 52; y++) {
    for (let x = 10; x < 50; x++) {
      const idx = y * width + x;
      fg[idx] = 255;
      initialMap[idx] = 0;
    }
  }

  const initialLayers: GarmentLayer[] = [
    {
      id: "layer-body",
      name: "Thân áo (Vải chính)",
      role: "body",
      locked: false,
      visible: true,
      previewColor: "#F5F6F8",
      originalLab: rgbToLab(245, 246, 248),
      pixelCount: 40 * 44,
    },
  ];

  const makeMaskRect = (x0: number, y0: number, x1: number, y1: number) => {
    const m = new Uint8Array(width * height);
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        m[y * width + x] = 255;
      }
    }
    return m;
  };

  const mapSnapshotBefore = new Int16Array(initialMap);
  const merged = mergeDetectedPartsIntoLayers(rgba, fg, initialLayers, initialMap, [
    { role: "collar", name: "Bo cổ (AI)", locked: false, mask: makeMaskRect(20, 8, 40, 20) },
    { role: "cuff", name: "Bo tay (AI)", locked: false, mask: makeMaskRect(10, 24, 16, 36) },
    { role: "logo", name: "Logo (AI)", locked: true, mask: makeMaskRect(36, 26, 44, 34) },
    { role: "tag", name: "Mác áo (AI)", locked: true, mask: makeMaskRect(26, 12, 34, 17) },
  ]);

  // Immutability check
  assert.deepEqual(initialMap, mapSnapshotBefore);
  assert.equal(initialLayers.length, 1);

  assert.deepEqual(merged.appliedRoles, ["collar", "cuff", "logo", "tag"]);
  assert.equal(merged.layers.length, 5);

  const collarIdx = merged.layers.findIndex((l) => l.role === "collar");
  const cuffIdx = merged.layers.findIndex((l) => l.role === "cuff");
  const logoIdx = merged.layers.findIndex((l) => l.role === "logo");
  const tagIdx = merged.layers.findIndex((l) => l.role === "tag");

  assert.equal(merged.layers[collarIdx].locked, false, "Bo cổ must stay unlocked for fabric recoloring");
  assert.equal(merged.layers[cuffIdx].locked, false, "Bo tay must stay unlocked for fabric recoloring");
  assert.equal(merged.layers[logoIdx].locked, true, "Logo must be auto-locked");
  assert.equal(merged.layers[tagIdx].locked, true, "Mác áo must be auto-locked");

  // Priority check: Neck tag overlapping inside collar MUST win over collar so it stays protected
  assert.equal(merged.layerMap[14 * width + 30], tagIdx, "Neck label inside collar must belong to locked Mác áo layer");
  assert.equal(merged.layerMap[14 * width + 22], collarIdx, "Collar wing outside neck label must belong to Bo cổ");
  assert.equal(merged.layerMap[30 * width + 12], cuffIdx, "Sleeve cuff pixel must belong to Bo tay");
  assert.equal(merged.layerMap[30 * width + 40], logoIdx, "Chest logo pixel must belong to locked Logo");

  // Running merge again must reuse existing role layers without duplicating them
  const mergedAgain = mergeDetectedPartsIntoLayers(rgba, fg, merged.layers, merged.layerMap, [
    { role: "collar", name: "Bo cổ (AI)", locked: false, mask: makeMaskRect(20, 8, 40, 20) },
  ]);
  assert.equal(mergedAgain.layers.length, 5, "Re-running AI part detection must NOT duplicate existing role layers");
});

test("fuseSemanticAndMatteMask blocks grey pillow halo and black hem prop when ORMBG spills across flatlay scene", () => {
  const width = 120;
  const height = 120;
  const rgba = makeSolidBuffer(width, height, [182, 185, 190]); // Grey studio pillow/sofa background
  const semantic = new Uint8Array(width * height);
  const spilledMatte = new Uint8Array(width * height);

  // White LIONPRO shirt body (x: 30..90, y: 20..92) + dark charcoal cuffs (x: 24..30 & 90..96, y: 30..50)
  paintRect(rgba, width, 30, 20, 90, 92, [246, 247, 249]);
  paintRect(rgba, width, 24, 30, 30, 50, [55, 58, 62]);
  paintRect(rgba, width, 90, 30, 96, 50, [55, 58, 62]);
  for (let y = 20; y < 92; y++) {
    for (let x = 30; x < 90; x++) semantic[y * width + x] = 255;
  }
  for (let y = 30; y < 50; y++) {
    for (let x = 24; x < 30; x++) semantic[y * width + x] = 255;
    for (let x = 90; x < 96; x++) semantic[y * width + x] = 255;
  }

  // Black prop/headphone shadow touching bottom hem (x: 56..68, y: 92..101)
  paintRect(rgba, width, 56, 92, 68, 101, [20, 22, 24]);

  // Spilled ORMBG matte captures shirt + 22px grey pillow halo + black hem prop
  for (let y = 6; y < 112; y++) {
    for (let x = 6; x < 114; x++) spilledMatte[y * width + x] = 255;
  }

  const spillRatio = computeExteriorMatteSpillRatio(semantic, spilledMatte, null, width, height);
  assert.ok(spillRatio >= 0.22, `Expected scene spill ratio >=0.22, got ${spillRatio.toFixed(3)}`);

  const fused = fuseSemanticAndMatteMask(semantic, spilledMatte, null, width, height, {
    sourceRgba: rgba,
  });

  // Shirt interior & dark cuffs MUST stay 255
  assert.equal(fused[55 * width + 60], 255, "White shirt torso must remain opaque");
  assert.equal(fused[40 * width + 27], 255, "Left dark cuff must remain opaque");
  assert.equal(fused[40 * width + 93], 255, "Right dark cuff must remain opaque");

  // Grey pillow halo at 2px, 6px, and 15px outside cuffs MUST be 0
  assert.equal(fused[40 * width + 22], 0, "Grey pillow 2px outside left cuff must be removed");
  assert.equal(fused[40 * width + 18], 0, "Grey pillow 6px outside left cuff must be removed");
  assert.equal(fused[40 * width + 9], 0, "Grey pillow 15px outside left cuff must be removed");
  assert.equal(fused[40 * width + 98], 0, "Grey pillow 2px outside right cuff must be removed");
  assert.equal(fused[40 * width + 109], 0, "Grey pillow 13px outside right cuff must be removed");

  // Black prop touching bottom hem MUST be 0
  assert.equal(fused[94 * width + 62], 0, "Black prop 2px below hem must be removed");
  assert.equal(fused[97 * width + 62], 0, "Black prop 5px below hem must be removed");
});

test("fuseSemanticAndMatteMask still recovers 12px white cuff on clean studio white background with sourceRgba enabled", () => {
  const width = 80;
  const height = 80;
  const rgba = makeSolidBuffer(width, height, [250, 250, 250]);
  const semantic = new Uint8Array(width * height);
  const matte = new Uint8Array(width * height);

  // Dark green shirt core (x: 20..50, y: 15..65)
  paintRect(rgba, width, 20, 15, 50, 65, [22, 46, 30]);
  // Matching white sleeve cuff extending 12px right beyond semantic (x: 49..62)
  paintRect(rgba, width, 48, 15, 62, 65, [242, 244, 246]);

  for (let y = 15; y < 65; y++) {
    for (let x = 20; x < 50; x++) semantic[y * width + x] = 255;
    for (let x = 20; x < 62; x++) matte[y * width + x] = 255;
  }

  const spillRatio = computeExteriorMatteSpillRatio(semantic, matte, null, width, height);
  assert.ok(spillRatio < 0.22, `Expected clean studio spill ratio <0.22, got ${spillRatio.toFixed(3)}`);

  const fused = fuseSemanticAndMatteMask(semantic, matte, null, width, height, {
    sourceRgba: rgba,
  });
  assert.equal(fused[35 * width + 58], 255, "12px white cuff on clean background must still be recovered");
});

test("fuseSemanticAndMatteMask color-boundary guard blocks 2px jump from dark cuff to light grey pillow", () => {
  const width = 100;
  const height = 100;
  const rgba = makeSolidBuffer(width, height, [185, 188, 192]); // Light grey pillow
  const semantic = new Uint8Array(width * height);
  const spilledMatte = new Uint8Array(width * height);

  // Shirt with dark charcoal cuff ending sharply at x = 70
  paintRect(rgba, width, 30, 20, 70, 80, [55, 58, 62]);
  for (let y = 20; y < 80; y++) {
    for (let x = 30; x < 70; x++) semantic[y * width + x] = 255;
  }
  for (let y = 5; y < 95; y++) {
    for (let x = 10; x < 92; x++) spilledMatte[y * width + x] = 255;
  }

  const fused = fuseSemanticAndMatteMask(semantic, spilledMatte, null, width, height, {
    sourceRgba: rgba,
  });
  assert.equal(fused[50 * width + 68], 255, "Dark cuff interior must remain 255");
  assert.equal(fused[50 * width + 71], 0, "Grey pillow 1px outside dark cuff must be blocked by CIELAB guard");
  assert.equal(fused[50 * width + 72], 0, "Grey pillow 2px outside dark cuff must be blocked by CIELAB guard");
});

test("purifyGarmentSilhouette removes left/right cuff wings and translucent hem corner on white shirt (Screenshot 1 scenario)", () => {
  const width = 200;
  const height = 200;
  // Light neutral flatlay studio backdrop matching Screenshot 1
  const rgba = makeSolidBuffer(width, height, [222, 226, 230]);
  const mask = new Uint8Array(width * height);

  // White shirt torso + sleeves (x: 50..150, y: 30..170)
  paintRect(rgba, width, 50, 30, 150, 170, [235, 234, 239]);
  for (let y = 30; y < 170; y++) {
    for (let x = 50; x < 150; x++) {
      mask[y * width + x] = 255;
    }
  }
  // Dark sleeve cuff stripes separating sleeve edge from outer background wings
  paintRect(rgba, width, 50, 48, 56, 118, [58, 60, 66]);
  paintRect(rgba, width, 144, 48, 150, 118, [58, 60, 66]);

  // Protrusion 1: left narrow background wing (RGB 220,224,227) sticking out 11px beside dark cuff stripe
  let wingPixels = 0;
  const isWing = new Uint8Array(width * height);
  for (let y = 78; y < 94; y++) {
    for (let x = 39; x < 50; x++) {
      const o = (y * width + x) * 4;
      rgba[o] = 220; rgba[o + 1] = 224; rgba[o + 2] = 227;
      mask[y * width + x] = 255;
      isWing[y * width + x] = 1;
      wingPixels++;
    }
  }
  // Protrusion 2: right narrow background wing (RGB 230,229,234) sticking out 11px beside dark cuff stripe
  for (let y = 72; y < 88; y++) {
    for (let x = 150; x < 161; x++) {
      const o = (y * width + x) * 4;
      rgba[o] = 230; rgba[o + 1] = 229; rgba[o + 2] = 234;
      mask[y * width + x] = 255;
      isWing[y * width + x] = 1;
      wingPixels++;
    }
  }
  // Protrusion 3: bottom-right translucent wispy hem corner (alpha = 135)
  for (let y = 170; y < 182; y++) {
    for (let x = 132; x < 146; x++) {
      const o = (y * width + x) * 4;
      rgba[o] = 228; rgba[o + 1] = 233; rgba[o + 2] = 239;
      mask[y * width + x] = 135;
      isWing[y * width + x] = 1;
      wingPixels++;
    }
  }

  const purified = purifyGarmentSilhouette(rgba, mask, width, height, {
    preserveSoftAlpha: true,
  });

  let wingRemoved = 0;
  let shirtTotal = 0;
  let shirtKept = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      if (isWing[idx]) {
        if (purified[idx] === 0) wingRemoved++;
      } else if (x >= 50 && x < 150 && y >= 30 && y < 170) {
        shirtTotal++;
        if (purified[idx] >= 200) shirtKept++;
      }
    }
  }

  const removalPct = (wingRemoved / wingPixels) * 100;
  const preservePct = (shirtKept / shirtTotal) * 100;
  assert.ok(removalPct >= 88, `Expected >=88% wing removal, got ${removalPct.toFixed(1)}%`);
  assert.ok(preservePct >= 99, `Expected >=99% white shirt preservation, got ${preservePct.toFixed(1)}%`);
});

test("purifyGarmentSilhouette preserves 100% of real 12px white sleeve cuffs on dark green polo over white background", () => {
  const width = 200;
  const height = 200;
  const rgba = makeSolidBuffer(width, height, [252, 252, 252]);
  const mask = new Uint8Array(width * height);

  // Dark green polo torso & sleeves
  paintRect(rgba, width, 48, 30, 152, 170, [20, 52, 34]);
  for (let y = 30; y < 170; y++) {
    for (let x = 48; x < 152; x++) mask[y * width + x] = 255;
  }
  // Wide flat 12px white sleeve cuffs on both sides (full sleeve mouth span: 72px vs depth: 12px -> spanToDepth = 6.0)
  paintRect(rgba, width, 36, 48, 48, 120, [242, 243, 245]);
  paintRect(rgba, width, 152, 48, 164, 120, [242, 243, 245]);
  for (let y = 48; y < 120; y++) {
    for (let x = 36; x < 48; x++) mask[y * width + x] = 255;
    for (let x = 152; x < 164; x++) mask[y * width + x] = 255;
  }

  const purified = purifyGarmentSilhouette(rgba, mask, width, height, {
    preserveSoftAlpha: true,
  });

  let cuffTotal = 0;
  let cuffKept = 0;
  for (let y = 48; y < 120; y++) {
    for (let x = 36; x < 48; x++) {
      cuffTotal++;
      if (purified[y * width + x] >= 240) cuffKept++;
    }
    for (let x = 152; x < 164; x++) {
      cuffTotal++;
      if (purified[y * width + x] >= 240) cuffKept++;
    }
  }
  assert.equal(cuffKept, cuffTotal, `Expected 100% real white cuff preserved (${cuffKept}/${cuffTotal})`);
});

test("purifyGarmentSilhouette preserves 100% of pure white shirt over pure white studio background", () => {
  const width = 160;
  const height = 160;
  const rgba = makeSolidBuffer(width, height, [252, 252, 252]);
  const mask = new Uint8Array(width * height);
  paintRect(rgba, width, 30, 20, 130, 140, [250, 250, 250]);
  for (let y = 20; y < 140; y++) {
    for (let x = 30; x < 130; x++) mask[y * width + x] = 255;
  }

  const purified = purifyGarmentSilhouette(rgba, mask, width, height, {
    preserveSoftAlpha: true,
  });

  let kept = 0;
  const total = 100 * 120;
  for (let y = 20; y < 140; y++) {
    for (let x = 30; x < 130; x++) {
      if (purified[y * width + x] >= 240) kept++;
    }
  }
  assert.equal(kept, total, `Expected 100% pure white shirt preserved (${kept}/${total})`);
});

test("fuseSemanticAndMatteMask blocks localized grey wing (spillRatio < 0.22) via background-affinity & wispy-tail gates", () => {
  const width = 100;
  const height = 100;
  // Clean neutral background RGB 220,224,228
  const rgba = makeSolidBuffer(width, height, [220, 224, 228]);
  const semantic = new Uint8Array(width * height);
  const matte = new Uint8Array(width * height);

  // Dark green shirt core (x: 25..65, y: 15..85)
  paintRect(rgba, width, 25, 15, 65, 85, [22, 48, 32]);
  for (let y = 15; y < 85; y++) {
    for (let x = 25; x < 65; x++) {
      semantic[y * width + x] = 255;
      matte[y * width + x] = 255;
    }
  }
  // Clean 10px white sleeve cuff on RIGHT side (x: 65..75, y: 20..80, RGB 248,248,250, solid alpha 255)
  paintRect(rgba, width, 65, 20, 75, 80, [248, 248, 250]);
  for (let y = 20; y < 80; y++) {
    for (let x = 65; x < 75; x++) {
      matte[y * width + x] = 255;
    }
  }
  // Localized wispy grey background wing on LEFT side (x: 16..25, y: 42..56, RGB 220,224,228, alpha 135)
  for (let y = 42; y < 56; y++) {
    for (let x = 16; x < 25; x++) {
      matte[y * width + x] = 135;
    }
  }

  const spillRatio = computeExteriorMatteSpillRatio(semantic, matte, null, width, height);
  assert.ok(spillRatio < 0.22, `Expected localized wing spillRatio < 0.22, got ${spillRatio.toFixed(3)}`);

  const fused = fuseSemanticAndMatteMask(semantic, matte, null, width, height, {
    sourceRgba: rgba,
  });
  assert.equal(fused[48 * width + 19], 0, "Localized wispy grey wing must be blocked by wispy-tail/bg-affinity gate");
  assert.equal(fused[50 * width + 73], 255, "Clean 10px white sleeve cuff on opposite side must still be recovered");
});

test("detectGarmentPartsDeterministic finds collar, cuffs, locked tag, and locked logo with 0MB WASM", () => {
  const width = 200;
  const height = 220;
  const rgba = makeSolidBuffer(width, height, [255, 255, 255]);
  const fgMask = new Uint8Array(width * height);

  // White polo silhouette
  paintRect(rgba, width, 24, 20, 176, 200, [240, 241, 243]);
  for (let y = 20; y < 200; y++) {
    for (let x = 24; x < 176; x++) fgMask[y * width + x] = 255;
  }
  // Dark collar band at top center
  paintRect(rgba, width, 66, 24, 134, 42, [34, 38, 44]);
  // Dark inner neck label / tag
  paintRect(rgba, width, 92, 46, 108, 60, [22, 24, 28]);
  // Left & right dark sleeve cuffs on outer flanks
  paintRect(rgba, width, 24, 60, 38, 102, [30, 36, 42]);
  paintRect(rgba, width, 162, 60, 176, 102, [30, 36, 42]);
  // Chest logo on left chest
  paintRect(rgba, width, 120, 82, 146, 104, [18, 92, 74]);

  const dets = detectGarmentPartsDeterministic(rgba, fgMask, width, height);
  const roles = new Set(dets.map((d) => d.role));
  assert.ok(roles.has("collar"), `Expected collar detected, got ${Array.from(roles).join(",")}`);
  assert.ok(roles.has("cuff"), `Expected cuff detected, got ${Array.from(roles).join(",")}`);
  assert.ok(roles.has("tag"), `Expected tag detected, got ${Array.from(roles).join(",")}`);
  assert.ok(roles.has("logo"), `Expected logo detected, got ${Array.from(roles).join(",")}`);
});

test("resolveMatteDevicePlan & evaluateMatteCandidate require WebGPU fp16 for BiRefNet (skipping crash-prone fp32/WASM) and reject washed-out white-shirt mattes", () => {
  const planFp16 = resolveMatteDevicePlan("birefnet", { hasWebGpu: true, hasFp16: true });
  assert.equal(planFp16.length, 1);
  assert.equal(planFp16[0].device, "webgpu");
  assert.equal(planFp16[0].dtype, "fp16");

  // Windows GPUs without shader-f16 crash GPUBuffer on fp32 & OOM WASM32 -> skip immediately to ORMBG q8
  const planFp32 = resolveMatteDevicePlan("birefnet", { hasWebGpu: true, hasFp16: false });
  assert.equal(planFp32.length, 0);

  const planNoGpu = resolveMatteDevicePlan("birefnet", { hasWebGpu: false, hasFp16: false });
  assert.equal(planNoGpu.length, 0);

  const planOrmbg = resolveMatteDevicePlan("ormbg", { hasWebGpu: true, hasFp16: false });
  assert.equal(planOrmbg.length, 1);
  assert.equal(planOrmbg[0].device, "wasm");
  assert.equal(planOrmbg[0].dtype, "q8");

  const sem = new Uint8Array(100).fill(0);
  const washed = new Uint8Array(100).fill(0);
  const solid = new Uint8Array(100).fill(0);
  for (let i = 0; i < 60; i++) {
    sem[i] = 255;
    solid[i] = 255;
    if (i < 20) washed[i] = 255; // only 33% overlap
  }
  const washedEval = evaluateMatteCandidate(sem, washed, null, 10, 10, 0.78);
  assert.equal(washedEval.reliable, false);
  assert.ok(washedEval.overlapRatio < 0.4);

  const solidEval = evaluateMatteCandidate(sem, solid, null, 10, 10, 0.78);
  assert.equal(solidEval.reliable, true);
  assert.equal(solidEval.overlapRatio, 1);
});

test("purifyGarmentSilhouette removes grey pillow wing attached directly to white sleeve with NO black cuff stripe (Screenshot 2 scenario)", () => {
  const width = 220;
  const height = 220;
  const rgba = makeSolidBuffer(width, height, [218, 222, 228]); // Grey pillow/studio backdrop
  const mask = new Uint8Array(width * height);

  // White shirt + white sleeves (NO dark cuff stripe separating left wing!)
  paintRect(rgba, width, 60, 30, 160, 190, [242, 241, 247]);
  for (let y = 30; y < 190; y++) {
    for (let x = 60; x < 160; x++) mask[y * width + x] = 255;
  }

  // Left grey pillow wing (RGB 216,220,228) attached directly beside white sleeve (x: 42..60, y: 88..112)
  let wingTotal = 0;
  const isWing = new Uint8Array(width * height);
  for (let y = 88; y < 112; y++) {
    for (let x = 42; x < 60; x++) {
      const o = (y * width + x) * 4;
      rgba[o] = 216;
      rgba[o + 1] = 220;
      rgba[o + 2] = 228;
      mask[y * width + x] = 255;
      isWing[y * width + x] = 1;
      wingTotal++;
    }
  }

  const purified = purifyGarmentSilhouette(rgba, mask, width, height, {
    preserveSoftAlpha: true,
  });

  let wingRemoved = 0;
  let sleeveTotal = 0;
  let sleeveKept = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      if (isWing[idx]) {
        if (purified[idx] === 0) wingRemoved++;
      } else if (x >= 60 && x < 160 && y >= 30 && y < 190) {
        sleeveTotal++;
        if (purified[idx] >= 200) sleeveKept++;
      }
    }
  }

  const removalPct = (wingRemoved / wingTotal) * 100;
  const preservePct = (sleeveKept / sleeveTotal) * 100;
  assert.ok(removalPct >= 90, `Expected >=90% grey wing removal on white sleeve, got ${removalPct.toFixed(1)}%`);
  assert.ok(preservePct >= 99, `Expected >=99% white sleeve preservation, got ${preservePct.toFixed(1)}%`);
});

test("fuseSemanticAndMatteMask recovers 10px dark sleeve cuff tip even when hasSceneSpill=true while blocking adjacent grey pillow", () => {
  const width = 120;
  const height = 120;
  // Grey pillow scene surrounding the shirt
  const rgba = makeSolidBuffer(width, height, [196, 198, 204]);
  const semantic = new Uint8Array(width * height);
  const spilledMatte = new Uint8Array(width * height);

  // Shirt core (x: 20..70, y: 20..100) with dark charcoal cuff extending 10px right (x: 68..80, y: 42..72)
  paintRect(rgba, width, 20, 20, 70, 100, [242, 242, 246]);
  paintRect(rgba, width, 66, 42, 80, 72, [74, 75, 79]);
  for (let y = 20; y < 100; y++) {
    for (let x = 20; x < 70; x++) semantic[y * width + x] = 255;
  }
  // Matte includes BOTH the dark cuff tip AND a huge spilled grey pillow around the shirt
  for (let y = 4; y < 116; y++) {
    for (let x = 4; x < 116; x++) spilledMatte[y * width + x] = 255;
  }

  const spillRatio = computeExteriorMatteSpillRatio(semantic, spilledMatte, null, width, height);
  assert.ok(spillRatio >= 0.18, `Expected spillRatio >= 0.18, got ${spillRatio.toFixed(3)}`);

  const fused = fuseSemanticAndMatteMask(semantic, spilledMatte, null, width, height, {
    sourceRgba: rgba,
  });
  assert.equal(fused[56 * width + 78], 255, "10px dark sleeve cuff tip must be recovered even under scene spill");
  assert.equal(fused[56 * width + 81], 0, "Grey pillow 1px outside dark cuff tip must be blocked");
  assert.equal(fused[30 * width + 73], 0, "Grey pillow beside white torso must be blocked");
});

test("purifyGarmentSilhouette peels 12px grey pillow wedge outside shoulder stripe on white shirt while preserving pointed sleeve tips and dark cuffs", () => {
  const width = 240;
  const height = 240;
  const rgba = makeSolidBuffer(width, height, [202, 204, 209]);
  const mask = new Uint8Array(width * height);

  // White shirt body (x: 68..172, y: 36..204)
  paintRect(rgba, width, 68, 36, 172, 204, [242, 242, 246]);
  for (let y = 36; y < 204; y++) {
    for (let x = 68; x < 172; x++) mask[y * width + x] = 255;
  }
  // Left shoulder dark stripe along x=68..74
  paintRect(rgba, width, 68, 52, 74, 118, [72, 74, 78]);
  // Right dark sleeve cuff extending outward (x: 172..188, y: 92..118)
  paintRect(rgba, width, 172, 92, 188, 118, [72, 74, 78]);
  for (let y = 92; y < 118; y++) {
    for (let x = 172; x < 188; x++) mask[y * width + x] = 255;
  }
  // 12px grey pillow wedge clinging outside the left shoulder stripe (x: 56..68, y: 66..96)
  let wedgeTotal = 0;
  const isWedge = new Uint8Array(width * height);
  for (let y = 66; y < 96; y++) {
    for (let x = 56; x < 68; x++) {
      const o = (y * width + x) * 4;
      rgba[o] = 200;
      rgba[o + 1] = 202;
      rgba[o + 2] = 208;
      mask[y * width + x] = 255;
      isWedge[y * width + x] = 1;
      wedgeTotal++;
    }
  }

  const purified = purifyGarmentSilhouette(rgba, mask, width, height, {
    preserveSoftAlpha: true,
  });

  let wedgeRemoved = 0;
  let cuffTotal = 0;
  let cuffKept = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      if (isWedge[idx] && purified[idx] === 0) wedgeRemoved++;
      if (x >= 172 && x < 188 && y >= 92 && y < 118) {
        cuffTotal++;
        if (purified[idx] >= 240) cuffKept++;
      }
    }
  }
  assert.ok(
    wedgeRemoved / wedgeTotal >= 0.9,
    `Expected >=90% grey pillow wedge removed, got ${((wedgeRemoved / wedgeTotal) * 100).toFixed(1)}%`
  );
  assert.equal(cuffKept, cuffTotal, `Expected 100% dark sleeve cuff preserved (${cuffKept}/${cuffTotal})`);
});

test("autoDetectGarmentLayers keeps deep grey shadow folds (L* 73..84) inside white Thân & Tay while still separating dark collar, cuffs, shoulder stripes, and locked chest logo", () => {
  const width = 200;
  const height = 220;
  const rgba = makeSolidBuffer(width, height, [255, 255, 255]);
  const fgMask = new Uint8Array(width * height);

  // White shirt silhouette
  paintRect(rgba, width, 24, 20, 176, 200, [242, 242, 246]);
  for (let y = 20; y < 200; y++) {
    for (let x = 24; x < 176; x++) fgMask[y * width + x] = 255;
  }

  // 3 deep neutral grey shadow folds (soft gradient: 212 -> 196 -> 186 -> 196 -> 212, L* ~75..84)
  const isShadow = new Uint8Array(width * height);
  let shadowTotal = 0;
  const drawSoftFold = (x0: number, y0: number, x1: number, y1: number) => {
    const midX = (x0 + x1) * 0.5;
    const halfW = Math.max(1, (x1 - x0) * 0.5);
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const t = Math.min(1, Math.abs(x - midX) / halfW);
        const v = Math.round(186 + t * 28); // 186 center (L* ~75) -> 214 edge (L* ~85)
        const o = (y * width + x) * 4;
        rgba[o] = v;
        rgba[o + 1] = v;
        rgba[o + 2] = v + 4;
        isShadow[y * width + x] = 1;
        shadowTotal++;
      }
    }
  };
  drawSoftFold(46, 108, 66, 148);  // Under left armpit
  drawSoftFold(48, 156, 86, 190);  // Lower-left hem crease
  drawSoftFold(118, 62, 136, 108); // Right chest crease

  // Sharp dark charcoal collar, sleeve cuff, shoulder stripes & medium blue-grey chest logo (placed beside crease)
  paintRect(rgba, width, 68, 20, 132, 34, [55, 56, 60]);
  paintRect(rgba, width, 162, 66, 176, 108, [55, 56, 60]);
  paintRect(rgba, width, 24, 38, 36, 98, [60, 62, 66]);
  paintRect(rgba, width, 138, 72, 156, 90, [108, 122, 132]); // blue-grey print (not neutral crease!)

  const { layers, layerMap } = autoDetectGarmentLayers(rgba, fgMask, width, height, {
    maxClusters: 5,
    subjectMode: "upper",
  });

  let shadowInBody = 0;
  for (let i = 0; i < width * height; i++) {
    if (isShadow[i] && layerMap[i] === 0) shadowInBody++;
  }
  const shadowBodyPct = (shadowInBody / shadowTotal) * 100;
  assert.ok(
    shadowBodyPct >= 98,
    `Expected >=98% neutral shadow folds kept in Thân & Tay, got ${shadowBodyPct.toFixed(1)}%`
  );
  assert.ok(layerMap[26 * width + 100] > 0, "Dark collar must stay separated from Thân & Tay");
  assert.ok(layerMap[82 * width + 168] > 0, "Dark sleeve cuff must stay separated from Thân & Tay");
  assert.ok(layerMap[60 * width + 28] > 0, "Shoulder stripe must stay separated from Thân & Tay");
  assert.ok(layers.some((l) => l.role === "collar"), "Expected Bo cổ layer");
});

test("autoDetectGarmentLayers absorbs same-hue dark lighting folds on colored shirt (Rêu olive green) into Thân & Tay while preserving white collar and orange stripe", () => {
  const width = 200;
  const height = 220;
  const rgba = makeSolidBuffer(width, height, [255, 255, 255]);
  const fgMask = new Uint8Array(width * height);

  // Olive green (Rêu) shirt body
  paintRect(rgba, width, 24, 20, 176, 200, [68, 86, 52]);
  for (let y = 20; y < 200; y++) {
    for (let x = 24; x < 176; x++) fgMask[y * width + x] = 255;
  }

  // Same-hue darker olive lighting crease inside torso
  const isShadow = new Uint8Array(width * height);
  let shadowTotal = 0;
  for (let y = 90; y < 165; y++) {
    for (let x = 70; x < 98; x++) {
      const t = Math.abs(x - 84) / 14;
      const o = (y * width + x) * 4;
      rgba[o] = Math.round(44 + t * 18);
      rgba[o + 1] = Math.round(58 + t * 22);
      rgba[o + 2] = Math.round(34 + t * 14);
      isShadow[y * width + x] = 1;
      shadowTotal++;
    }
  }

  // White collar + orange shoulder stripe
  paintRect(rgba, width, 68, 20, 132, 36, [245, 245, 245]);
  paintRect(rgba, width, 24, 42, 38, 102, [224, 132, 48]);

  const { layerMap } = autoDetectGarmentLayers(rgba, fgMask, width, height, {
    maxClusters: 5,
    subjectMode: "upper",
  });

  let shadowInBody = 0;
  for (let i = 0; i < width * height; i++) {
    if (isShadow[i] && layerMap[i] === 0) shadowInBody++;
  }
  const shadowBodyPct = (shadowInBody / shadowTotal) * 100;
  assert.ok(
    shadowBodyPct >= 95,
    `Expected >=95% same-hue olive shadow folds kept in Thân & Tay, got ${shadowBodyPct.toFixed(1)}%`
  );
  assert.ok(layerMap[28 * width + 100] > 0, "White collar must stay separated from olive body");
  assert.ok(layerMap[70 * width + 30] > 0, "Orange stripe must stay separated from olive body");
});

test("garment-straighten normalizes styles, subjects, and notes safely", () => {
  assert.equal(normalizeStraightenStyle("ghost_mannequin"), "ghost_mannequin");
  assert.equal(normalizeStraightenStyle("hanger_studio"), "hanger_studio");
  assert.equal(normalizeStraightenStyle("flatlay"), "flatlay");
  assert.equal(normalizeStraightenStyle("unknown"), "ghost_mannequin");
  assert.equal(normalizeStraightenStyle(null), "ghost_mannequin");

  assert.equal(normalizeStraightenSubject("upper"), "upper");
  assert.equal(normalizeStraightenSubject("lower"), "lower");
  assert.equal(normalizeStraightenSubject("both"), "both");
  assert.equal(normalizeStraightenSubject("invalid"), "upper");

  const longNote = "  giu   nguyen  2 soc  " + "a".repeat(300);
  const sanitized = sanitizeStraightenNote(longNote);
  assert.ok(sanitized.startsWith("giu nguyen 2 soc "));
  assert.ok(sanitized.length <= 240);
  assert.equal(sanitizeStraightenNote(123), "");
});

test("stripImageDataUrl parses valid data URLs/raw base64 and rejects invalid MIME or empty input", () => {
  const png = stripImageDataUrl("data:image/png;base64,iVBORw0KGgo=");
  assert.equal(png.mimeType, "image/png");
  assert.equal(png.base64, "iVBORw0KGgo=");

  const jpg = stripImageDataUrl("data:image/jpeg;base64,/9j/ 4AAQ\nSkZJRg==");
  assert.equal(jpg.mimeType, "image/jpeg");
  assert.equal(jpg.base64, "/9j/4AAQSkZJRg==");

  const raw = stripImageDataUrl("/9j/4AAQ", "image/webp");
  assert.equal(raw.mimeType, "image/webp");
  assert.equal(raw.base64, "/9j/4AAQ");

  assert.throws(() => stripImageDataUrl("data:application/pdf;base64,JVBERi0="), /không hợp lệ/i);
  assert.throws(() => stripImageDataUrl("   "), /Thiếu dữ liệu/i);
});

test("buildGarmentStraightenPrompt covers all 3 styles x 3 subjects with #E5E7EB studio lock and extra note", () => {
  const styles = ["ghost_mannequin", "hanger_studio", "flatlay"] as const;
  const subjects = ["upper", "lower", "both"] as const;

  for (const style of styles) {
    for (const subject of subjects) {
      const prompt = buildGarmentStraightenPrompt(style, subject, "giữ 2 sọc xanh đen ở ngực");
      assert.ok(prompt.includes("#E5E7EB"), `Missing studio grey #E5E7EB for ${style}/${subject}`);
      assert.ok(prompt.includes("ZERO HALLUCINATION"), `Missing detail-lock clause for ${style}/${subject}`);
      assert.ok(prompt.includes("giữ 2 sọc xanh đen ở ngực"), "Missing sanitized user note");
      if (style === "ghost_mannequin") assert.ok(prompt.includes("NO hanger"));
      if (style === "hanger_studio") assert.ok(prompt.includes("clothes hanger"));
      if (style === "flatlay") assert.ok(prompt.includes("flat-lay"));
      if (subject === "upper") assert.ok(prompt.includes("ONLY the upper garment"));
      if (subject === "lower") assert.ok(prompt.includes("ONLY the lower garment"));
      if (subject === "both") assert.ok(prompt.includes("ONLY the matching garment set"));
      assert.doesNotMatch(
        prompt,
        /remove\s+(the\s+)?(human|skin|pants|shorts|body)/i,
        `Prompt must avoid moderation-trigger undressing phrasing for ${style}/${subject}`
      );
    }
  }
});

test("resolveProviderPlan orders hybrid providers strictly and rejects unsafe worker URLs", () => {
  const fullPlan = resolveProviderPlan({
    GARMENT_TRYOFF_WORKER_URL: "https://gpu.internal.example/tryoff",
    GEMINI_API_KEY: "gem-1",
    FAL_KEY: "fal-1",
    OPENAI_API_KEY: "oa-1",
  });
  assert.deepEqual(
    fullPlan.map((p) => p.provider),
    ["worker", "gemini", "fal_kontext", "openai"]
  );

  const badWorker = resolveProviderPlan({
    GARMENT_TRYOFF_WORKER_URL: "javascript:alert(1)",
    GOOGLE_GENERATIVE_AI_API_KEY: "gem-2",
  });
  assert.deepEqual(
    badWorker.map((p) => p.provider),
    ["gemini"]
  );

  const ftpWorker = resolveProviderPlan({
    GARMENT_TRYOFF_WORKER_URL: "ftp://example.com/worker",
  });
  assert.equal(ftpWorker.length, 0);

  const keys = collectGeminiApiKeys({
    GEMINI_API_KEY: "k1",
    GOOGLE_GENERATIVE_AI_API_KEY: "k1",
    GOOGLE_API_KEY: "k2",
  });
  assert.deepEqual(keys, ["k1", "k2"]);
});

test("extractGeminiImageFromResponse parses camelCase and snake_case inline images and ignores text-only", () => {
  const camel = extractGeminiImageFromResponse({
    candidates: [
      {
        content: {
          parts: [
            { text: "Done" },
            { inlineData: { mimeType: "image/png", data: "YWJj" } },
          ],
        },
      },
    ],
  });
  assert.deepEqual(camel, { mimeType: "image/png", base64: "YWJj" });

  const snake = extractGeminiImageFromResponse({
    candidates: [
      {
        content: {
          parts: [{ inline_data: { mime_type: "image/jpeg", data: "eHl6" } }],
        },
      },
    ],
  });
  assert.deepEqual(snake, { mimeType: "image/jpeg", base64: "eHl6" });

  assert.equal(
    extractGeminiImageFromResponse({
      candidates: [{ content: { parts: [{ text: "Only text" }] } }],
    }),
    null
  );
  assert.equal(extractGeminiImageFromResponse(null), null);

  assert.equal(isValidImageDataUrl("data:image/png;base64,YWJj"), true);
  assert.equal(isValidImageDataUrl("data:image/svg+xml;base64,YWJj"), false);
  assert.equal(isValidImageDataUrl("https://evil.test/a.png"), false);
});

test("resolveOpenAiImageModels and resolveGeminiImageModels order overrides first and deduplicate", () => {
  assert.deepEqual(
    resolveOpenAiImageModels({ OPENAI_STRAIGHTEN_IMAGE_MODEL: "gpt-image-2.6-flare" }),
    [
      "gpt-image-2.6-flare",
      "gpt-image-2.6-sunburst",
      "gpt-image-1.5",
      "gpt-image-1",
      "gpt-image-1-mini",
    ]
  );
  assert.deepEqual(resolveOpenAiImageModels({}), [
    "gpt-image-2.6-sunburst",
    "gpt-image-2.6-flare",
    "gpt-image-1.5",
    "gpt-image-1",
    "gpt-image-1-mini",
  ]);
  assert.deepEqual(
    resolveGeminiImageModels({ GEMINI_STRAIGHTEN_IMAGE_MODEL: "gemini-3-pro-image-preview" }),
    [
      "gemini-3-pro-image-preview",
      "gemini-2.5-flash-image",
      "gemini-2.5-flash-image-preview",
      "gemini-2.0-flash-exp-image-generation",
    ]
  );
});

test("parseProviderErrorMessage, classifyOpenAiErrorAction, and buildVietnameseProviderHint produce accurate diagnostics", () => {
  const jsonErr = parseProviderErrorMessage(
    JSON.stringify({
      error: {
        message: "Your request was rejected as a result of our safety system.",
        code: "moderation_blocked",
      },
    })
  );
  assert.equal(jsonErr.code, "moderation_blocked");
  assert.match(jsonErr.message, /safety system/i);

  const plainErr = parseProviderErrorMessage("Gateway bad request   " + "x".repeat(300));
  assert.ok(plainErr.message.startsWith("Gateway bad request "));
  assert.ok(plainErr.message.length <= 220);

  assert.equal(
    classifyOpenAiErrorAction(401, "Incorrect API key provided", "invalid_api_key"),
    "abort_provider"
  );
  assert.equal(
    classifyOpenAiErrorAction(429, "You exceeded your quota", "insufficient_quota"),
    "abort_provider"
  );
  assert.equal(
    classifyOpenAiErrorAction(400, "Rejected by safety system", "moderation_blocked"),
    "abort_provider"
  );
  assert.equal(
    classifyOpenAiErrorAction(400, "The model gpt-image-1 does not exist", "model_not_found"),
    "retry_next_model"
  );
  assert.equal(
    classifyOpenAiErrorAction(403, "Your organization must be verified", "permission_denied"),
    "retry_next_model"
  );

  assert.match(
    buildVietnameseProviderHint("Your organization must be verified"),
    /Verify Organization/i
  );
  assert.match(
    buildVietnameseProviderHint("moderation_blocked"),
    /Bộ lọc an toàn AI/i
  );
  assert.match(
    buildVietnameseProviderHint("insufficient_quota"),
    /hạn mức/i
  );
  assert.match(
    buildVietnameseProviderHint("The model does not exist"),
    /ngưng hỗ trợ/i
  );
});

test("shouldRequestTransparentBackground enables native alpha PNG for ghost_mannequin/flatlay and prompt switches cleanly", () => {
  assert.equal(shouldRequestTransparentBackground("ghost_mannequin"), true);
  assert.equal(shouldRequestTransparentBackground("flatlay"), true);
  assert.equal(shouldRequestTransparentBackground("hanger_studio"), false);

  const transparentPrompt = buildGarmentStraightenPrompt("ghost_mannequin", "upper", undefined, {
    transparentBg: true,
  });
  assert.match(transparentPrompt, /pure transparent background/i);
  assert.ok(!transparentPrompt.includes("#E5E7EB"));
});

test("extractStraightenedStudioMask preserves 100% native PNG alpha with dark chest stripes untouched and strips stray dust", () => {
  const width = 120;
  const height = 140;
  const rgba = new Uint8ClampedArray(width * height * 4); // alpha = 0 transparent backdrop

  // Opaque white shirt body (x: 24..96, y: 18..126)
  paintRect(rgba, width, 24, 18, 96, 126, [246, 247, 249]);
  // Dark navy double chest stripes inside white body
  paintRect(rgba, width, 30, 44, 90, 56, [18, 32, 68]);
  paintRect(rgba, width, 30, 60, 90, 66, [18, 32, 68]);
  // Tiny stray 3x3 speck in top-left corner
  paintRect(rgba, width, 4, 4, 7, 7, [200, 200, 200]);

  const res = extractStraightenedStudioMask(rgba, width, height);
  assert.equal(res.mode, "native-alpha");
  assert.equal(res.fgMask[0], 0, "Transparent corner must remain 0");
  assert.equal(res.fgMask[5 * width + 5], 0, "Tiny stray dust must be removed");
  assert.equal(res.fgMask[50 * width + 60], 255, "Dark chest stripe interior must stay 100% solid 255");
  assert.equal(res.fgMask[63 * width + 60], 255, "Lower chest stripe must stay 100% solid 255");
  assert.equal(res.fgMask[95 * width + 60], 255, "White torso must stay 100% solid 255");
});

test("extractStraightenedStudioMask cleanly strips uniform #E5E7EB studio background without eroding dark chest stripes", () => {
  const width = 120;
  const height = 140;
  const rgba = makeSolidBuffer(width, height, [229, 231, 235]); // #E5E7EB

  // White shirt body + dark navy chest bars
  paintRect(rgba, width, 24, 18, 96, 126, [248, 249, 250]);
  paintRect(rgba, width, 30, 44, 90, 56, [18, 32, 68]);
  paintRect(rgba, width, 30, 60, 90, 66, [18, 32, 68]);

  const res = extractStraightenedStudioMask(rgba, width, height);
  assert.equal(res.mode, "clean-studio-flood");
  assert.equal(res.fgMask[4 * width + 4], 0, "Studio grey outer corner must be removed");
  assert.equal(res.fgMask[50 * width + 60], 255, "Interior navy stripe must remain 100% solid");
  assert.equal(res.fgMask[95 * width + 60], 255, "White torso interior must remain 100% solid");
});

test("autoDetectGarmentLayers unlocks TPJ-350 wide horizontal navy chest stripes while keeping small neck label locked", () => {
  const width = 200;
  const height = 220;
  const rgba = makeSolidBuffer(width, height, [229, 231, 235]);
  const fgMask = new Uint8Array(width * height);

  // Ghost-mannequin T-shirt silhouette: torso (46..154, y 20..202) + left/right short sleeves (16..184, y 34..102)
  paintRect(rgba, width, 46, 20, 154, 202, [247, 248, 250]);
  paintRect(rgba, width, 16, 34, 46, 102, [247, 248, 250]);
  paintRect(rgba, width, 154, 34, 184, 102, [247, 248, 250]);
  for (let y = 20; y < 202; y++) {
    for (let x = 46; x < 154; x++) fgMask[y * width + x] = 255;
  }
  for (let y = 34; y < 102; y++) {
    for (let x = 16; x < 46; x++) fgMask[y * width + x] = 255;
    for (let x = 154; x < 184; x++) fgMask[y * width + x] = 255;
  }

  // Small dark inner neck woven label (x: 92..108, y: 28..35)
  paintRect(rgba, width, 92, 28, 108, 35, [22, 26, 36]);

  // TPJ-350 double navy horizontal chest stripes across full torso width (x: 48..152)
  paintRect(rgba, width, 48, 74, 152, 92, [18, 34, 72]);
  paintRect(rgba, width, 48, 98, 152, 106, [18, 34, 72]);

  const { layers, layerMap } = autoDetectGarmentLayers(rgba, fgMask, width, height, {
    maxClusters: 5,
    subjectMode: "upper",
  });

  const stripeLid = layerMap[82 * width + 100];
  assert.ok(stripeLid > 0, "Chest stripe must be separated from white Thân & Tay");
  assert.equal(
    layers[stripeLid].locked,
    false,
    `TPJ-350 chest stripe must be UNLOCKED for Kho Vải recoloring, got role=${layers[stripeLid].role} locked=${layers[stripeLid].locked}`
  );
  assert.equal(
    layerMap[102 * width + 100],
    stripeLid,
    "Lower parallel chest stripe should share the same unlocked color layer"
  );

  const neckTagLid = layerMap[31 * width + 100];
  assert.ok(neckTagLid > 0, "Inner neck label must be separated");
  assert.equal(layers[neckTagLid].role, "logo", "Small inner neck label must stay in Logo / Mạc cổ");
  assert.equal(layers[neckTagLid].locked, true, "Small inner neck label must remain auto-locked");
});

test("Phase 1: buildSemanticPartsPrompt includes all exact hex codes per style and decodeAndAlignSemanticPartMap aligns shifted OpenAI mask & snaps contrasting seams", () => {
  const promptUpper = buildSemanticPartsPrompt("upper", "ao_co_tru");
  const promptBoth = buildSemanticPartsPrompt("both", "bo_co_tru");
  for (const spec of SEMANTIC_PART_PALETTE) {
    if (!spec.key.startsWith("pants_")) {
      assert.ok(promptUpper.includes(spec.hex), `Upper prompt must include ${spec.hex} for ${spec.key}`);
    } else {
      assert.ok(!promptUpper.includes(spec.hex), `Upper prompt must NOT leak pants color ${spec.hex}`);
    }
    assert.ok(promptBoth.includes(spec.hex), `Set prompt must include palette color ${spec.hex} for ${spec.key}`);
  }

  // Synthetic M002 Polo: 5 same-color BLACK parts (body, collar, placket, shoulder stripe, cuffs)
  // + CREAM upper yoke & sleeves + chest stripes + small dark neck label
  const width = 180;
  const height = 200;
  const rgba = new Uint8ClampedArray(width * height * 4);
  const fgMask = new Uint8Array(width * height);

  const setFgRect = (x0: number, y0: number, x1: number, y1: number, rgb: [number, number, number]) => {
    paintRect(rgba, width, x0, y0, x1, y1, rgb);
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) fgMask[y * width + x] = 255;
    }
  };

  // Main black lower torso (y: 80..186, x: 42..138)
  setFgRect(42, 80, 138, 186, [22, 24, 28]);
  // Cream upper yoke (y: 22..80, x: 42..138) + cream sleeves (x: 16..42 & 138..164, y: 30..92)
  setFgRect(42, 22, 138, 80, [238, 228, 208]);
  setFgRect(16, 30, 42, 92, [238, 228, 208]);
  setFgRect(138, 30, 164, 92, [238, 228, 208]);
  // Black polo collar (x: 68..112, y: 14..38)
  setFgRect(68, 14, 112, 38, [20, 22, 26]);
  // Black placket (x: 84..96, y: 38..84)
  setFgRect(84, 38, 96, 84, [20, 22, 26]);
  // Black shoulder stripes on top of sleeves
  setFgRect(16, 30, 42, 38, [20, 22, 26]);
  setFgRect(138, 30, 164, 38, [20, 22, 26]);
  // Black cuffs at bottom of sleeves
  setFgRect(16, 84, 42, 92, [20, 22, 26]);
  setFgRect(138, 84, 164, 92, [20, 22, 26]);
  // Horizontal navy/black chest stripe across cream/black border
  setFgRect(42, 68, 84, 74, [22, 24, 28]);
  setFgRect(96, 68, 138, 74, [22, 24, 28]);
  // Small neck label inside collar
  setFgRect(85, 22, 95, 28, [45, 48, 56]);

  // Simulate an OpenAI mask shifted by (+4px, +3px) AND with collar bleeding 3px too far into cream yoke
  const maskRgba = new Uint8ClampedArray(width * height * 4);
  const paintShifted = (x0: number, y0: number, x1: number, y1: number, rgb: [number, number, number]) => {
    const sx0 = Math.max(0, Math.min(width, x0 + 4));
    const sy0 = Math.max(0, Math.min(height, y0 + 3));
    const sx1 = Math.max(0, Math.min(width, x1 + 4));
    const sy1 = Math.max(0, Math.min(height, y1 + 3));
    paintRect(maskRgba, width, sx0, sy0, sx1, sy1, rgb);
  };

  paintShifted(42, 80, 138, 186, [255, 0, 0]); // body
  paintShifted(42, 22, 138, 80, [0, 255, 255]); // cream panel
  paintShifted(16, 30, 42, 92, [0, 255, 255]); // left cream sleeve
  paintShifted(138, 30, 164, 92, [0, 255, 255]); // right cream sleeve
  // Collar deliberately bleeds 3px right into cream chest (x: 68..115) — CIELAB edge-snap must clean it!
  paintShifted(68, 14, 115, 38, [0, 255, 0]); // collar
  paintShifted(84, 38, 96, 84, [255, 255, 0]); // placket
  paintShifted(16, 30, 42, 38, [255, 0, 255]); // left shoulder stripe
  paintShifted(138, 30, 164, 38, [255, 0, 255]); // right shoulder stripe
  paintShifted(16, 84, 42, 92, [0, 0, 255]); // left cuff
  paintShifted(138, 84, 164, 92, [0, 0, 255]); // right cuff
  paintShifted(42, 68, 84, 74, [255, 128, 0]); // chest stripe left
  paintShifted(96, 68, 138, 74, [255, 128, 0]); // chest stripe right
  paintShifted(85, 22, 95, 28, [128, 0, 255]); // neck label

  const decoded = decodeAndAlignSemanticPartMap(
    rgba,
    fgMask,
    width,
    height,
    maskRgba,
    width,
    height,
    "upper"
  );

  assert.ok(decoded.appliedPartKeys.includes("body"));
  assert.ok(decoded.appliedPartKeys.includes("collar"));
  assert.ok(decoded.appliedPartKeys.includes("placket"));
  assert.ok(decoded.appliedPartKeys.includes("panel"));
  assert.ok(decoded.appliedPartKeys.includes("shoulder_stripe"));
  assert.ok(decoded.appliedPartKeys.includes("cuff"));
  assert.ok(decoded.appliedPartKeys.includes("chest_stripe"));
  assert.ok(decoded.appliedPartKeys.includes("logo_tag"));

  const collarLayerIdx = decoded.layers.findIndex((l) => l.id === "layer-ai-collar");
  const placketLayerIdx = decoded.layers.findIndex((l) => l.id === "layer-ai-placket");
  const panelLayerIdx = decoded.layers.findIndex((l) => l.id === "layer-ai-panel");
  const logoLayerIdx = decoded.layers.findIndex((l) => l.id === "layer-ai-logo_tag");

  assert.ok(collarLayerIdx > 0 && placketLayerIdx > 0 && panelLayerIdx > 0 && logoLayerIdx > 0);
  assert.equal(decoded.layers[logoLayerIdx].locked, true, "Logo/neck label must remain locked");
  assert.equal(decoded.layerMap[26 * width + 76], collarLayerIdx, "Black collar must map to Bo cổ");
  assert.equal(decoded.layerMap[55 * width + 90], placketLayerIdx, "Black placket must stay separated from black collar/body");
  assert.equal(
    decoded.layerMap[30 * width + 113],
    panelLayerIdx,
    "CIELAB edge-snap must snap the 3px collar bleed back to the cream panel!"
  );

  // Phase 2: Bridge the decoded M002 Polo directly to .PLT master pattern selection
  const handoff = buildStudioToPltHandoff({
    layers: decoded.layers,
    layerMap: decoded.layerMap,
    fgMask,
    width,
    height,
    subjectMode: "upper",
    productCode: "M002",
    garmentImageDataUrl: "data:image/png;base64,iVBORw0KGgo=",
    assignments: {
      "layer-body": "VAI-13",
      "layer-ai-panel": "VAI-03",
    },
    fabricLookup: (code) =>
      code === "VAI-13"
        ? { maVT: "VAI-13", maMoi: "VAI-13", tenChuan: "ĐEN CM", hex: "#18181B" }
        : code === "VAI-03"
          ? { maVT: "VAI-03", maMoi: "VAI-03", tenChuan: "KEM 029", hex: "#EAE0CC" }
          : undefined,
    semanticPartsMeta: decoded.partsMeta,
  });

  assert.equal(handoff.features.collarType, "Cổ trụ (Polo)");
  assert.equal(handoff.features.hasColorBlockTorso, true);
  assert.equal(handoff.features.hasContrastSleeve, true);
  assert.equal(handoff.recommendedMasterId, "along-05-ao", "M002 color-block polo must recommend ALONG-05 #1");
  assert.equal(handoff.rankedMasters[0].patternId, "along-05-ao");
  assert.equal(handoff.fabricSkuByGroup.chinh, "VAI-13");
  assert.equal(handoff.fabricSkuByGroup.phoi1, "VAI-03");
  assert.ok(
    handoff.anatomicalCut && handoff.anatomicalCut.fromTopPct >= 30 && handoff.anatomicalCut.fromTopPct <= 46,
    `Expected yoke cut near ~38%, got ${handoff.anatomicalCut?.fromTopPct}`
  );

  // Verify buildPltAnalysisFromStudioHandoff generates +0.7cm cut on whole-body BO-TRU-TMDT-AO
  // and skips duplicate cutting on pre-spliced ALONG-05
  const samplePiece: PltPiece = {
    id: "p-front",
    pieceName: "THAN TRUOC",
    size: "XL",
    bundleCode: "B1",
    category: "than_truoc",
    defaultGroup: "chinh",
    polygon: [
      { x: 0, y: 0 },
      { x: 28000, y: 0 },
      { x: 28000, y: 20000 },
      { x: 0, y: 20000 },
    ],
    internals: [],
    widthUnits: 28000,
    heightUnits: 20000,
    widthCm: 70,
    heightCm: 50,
    areaCm2: 3500,
    perimeterCm: 240,
    notchCount: 0,
    markerX: 0,
    markerY: 0,
  };
  const mockTemplates: PltPatternTemplate[] = [
    {
      pieceName: "THAN TRUOC",
      category: "than_truoc",
      defaultGroup: "chinh",
      defaultMultiplier: 1,
      sizes: ["XL"],
      piecesBySize: { XL: samplePiece },
      samplePiece,
    },
    {
      pieceName: "TAY AO",
      category: "tay",
      defaultGroup: "chinh",
      defaultMultiplier: 2,
      sizes: ["XL"],
      piecesBySize: { XL: { ...samplePiece, id: "p-sleeve", pieceName: "TAY AO", category: "tay" } },
      samplePiece: { ...samplePiece, id: "p-sleeve", pieceName: "TAY AO", category: "tay" },
    },
  ];

  const analysisBase = buildPltAnalysisFromStudioHandoff(handoff, mockTemplates, [], "bo-tru-tmdt-ao");
  assert.equal(analysisBase.suggestedSpliceRules.length, 1, "Whole-body base must get automatic +0.7cm cut rule");
  assert.equal(analysisBase.suggestedSpliceRules[0].seamAllowanceCm, 0.7);
  assert.equal(
    analysisBase.assignments.find((a) => a.pieceName === "TAY AO")?.group,
    "phoi1",
    "Contrasting cream sleeve must auto-assign to phoi1"
  );

  const analysisPreSpliced = buildPltAnalysisFromStudioHandoff(handoff, mockTemplates, [], "along-05-ao");
  assert.equal(
    analysisPreSpliced.suggestedSpliceRules.length,
    0,
    "Pre-spliced ALONG-05 master must not receive duplicate torso cut rules"
  );
});

test("Phase 2: rankMasterPatterns ranks Crewneck Tee and Full Set patterns accurately", () => {
  const teeRanked = rankMasterPatterns({
    garmentType: "Áo thun cổ tròn",
    collarType: "Cổ tròn",
    hasColorBlockTorso: true,
  });
  assert.equal(teeRanked[0].patternId, "bo-tron-mau-ao");
  assert.equal(teeRanked.length, 3);

  const setRanked = rankMasterPatterns({
    garmentType: "Bộ (Áo + Quần)",
    collarType: "Cổ trụ (Polo)",
    hasSidePanelSplice: false,
  });
  assert.equal(setRanked[0].patternId, "bo-tru-tmdt-bo");

  const sideSetRanked = rankMasterPatterns({
    garmentType: "Bộ (Áo + Quần)",
    collarType: "Cổ trụ (Polo)",
    hasSidePanelSplice: true,
  });
  assert.equal(sideSetRanked[0].patternId, "tina-11-bo");
});

test("resolveOpenAiEditSize preserves garment aspect ratio (portrait 2:3 vs landscape 3:2 vs square 1:1)", () => {
  assert.equal(resolveOpenAiEditSize(746, 960), "1024x1536");
  assert.equal(resolveOpenAiEditSize(640, 960), "1024x1536");
  assert.equal(resolveOpenAiEditSize(1200, 800), "1536x1024");
  assert.equal(resolveOpenAiEditSize(960, 960), "1024x1024");
  assert.equal(resolveOpenAiEditSize(undefined, undefined), "1024x1024");
});

test("Phase 1 seam healing: decodeAndAlignSemanticPartMap closes horizontal seam sliver above chest stripe & heals disconnected shards", () => {
  const width = 160;
  const height = 180;
  const rgba = new Uint8ClampedArray(width * height * 4);
  const fgMask = new Uint8Array(width * height);
  const maskRgba = new Uint8ClampedArray(width * height * 4);

  const setBoth = (
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    srcRgb: [number, number, number],
    maskRgb: [number, number, number]
  ) => {
    paintRect(rgba, width, x0, y0, x1, y1, srcRgb);
    paintRect(maskRgba, width, x0, y0, x1, y1, maskRgb);
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) fgMask[y * width + x] = 255;
    }
  };

  // Lower dark body (y: 78..164)
  setBoth(30, 78, 130, 164, [38, 40, 44], [255, 0, 0]);
  // Upper light yoke panel (y: 22..70)
  setBoth(30, 22, 130, 70, [195, 198, 202], [0, 255, 255]);
  // Chest stripe below panel (y: 70..78)
  setBoth(30, 70, 130, 78, [242, 244, 246], [255, 128, 0]);
  // Inject a disconnected horizontal sliver (3px tall, x: 52..92, y: 65..68) mislabeled as body [255,0,0] inside panel!
  paintRect(maskRgba, width, 52, 65, 92, 68, [255, 0, 0]);

  const decoded = decodeAndAlignSemanticPartMap(
    rgba,
    fgMask,
    width,
    height,
    maskRgba,
    width,
    height,
    "upper"
  );

  const panelIdx = decoded.layers.findIndex((l) => l.id === "layer-ai-panel");
  assert.ok(panelIdx > 0, "Expected Mảng phối vai / tay layer");
  assert.equal(
    decoded.layerMap[66 * width + 70],
    panelIdx,
    "Disconnected sliver mislabeled inside panel must be absorbed seamlessly into Mảng phối"
  );
});

test("recolorGarment25D applies smooth cross-layer seam anti-aliasing & enhanceGarmentSharpness sharpens interior without edge bleed", () => {
  const width = 40;
  const height = 40;
  const rgba = makeSolidBuffer(width, height, [235, 235, 235]);
  const fgMask = new Uint8Array(width * height).fill(255);
  const layerMap = new Int16Array(width * height).fill(0);

  // Diagonal split between layer 0 (left/top) and layer 1 (right/bottom)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (x + y >= 40) layerMap[y * width + x] = 1;
    }
  }

  const layers = [
    { id: "l0", name: "A", role: "body" as const, locked: false, visible: true, previewColor: "#FFFFFF", originalLab: [92, 0, 0] as [number, number, number], pixelCount: 800 },
    { id: "l1", name: "B", role: "trim" as const, locked: false, visible: true, previewColor: "#111827", originalLab: [92, 0, 0] as [number, number, number], pixelCount: 800 },
  ];

  const recolored = recolorGarment25D(
    rgba,
    fgMask,
    layerMap,
    layers,
    { l0: "#FFFFFF", l1: "#0F172A" },
    width,
    height
  );

  // Seam pixel right on diagonal (x=20, y=20 -> layer 1) must be anti-aliased (brighter than deep interior l1)
  const seamIdx = (20 * width + 20) * 4;
  const deepIdx = (34 * width + 34) * 4;
  assert.ok(
    recolored[seamIdx] > recolored[deepIdx],
    "Cross-layer diagonal seam must be anti-aliased smoothly against jagged staircasing"
  );

  // Sharpness must keep alpha=0 outside edge untouched
  const borderFg = new Uint8Array(width * height);
  paintRect(rgba, width, 10, 10, 30, 30, [140, 140, 140]);
  for (let y = 10; y < 30; y++) {
    for (let x = 10; x < 30; x++) borderFg[y * width + x] = 255;
  }
  paintRect(rgba, width, 18, 18, 22, 22, [170, 170, 170]);
  const sharp = enhanceGarmentSharpness(rgba, borderFg, width, height, 0.25);
  assert.equal(sharp[(2 * width + 2) * 4 + 3], 255);
  assert.ok(sharp[(18 * width + 18) * 4] >= 170, "Interior detail contrast must sharpen crisply");
});

test("CLO 3D Back View synthesizer removes front placket & inner neck tags, builds high back collar, and updates live with Kho Vải", () => {
  const width = 120;
  const height = 140;
  const rgba = new Uint8ClampedArray(width * height * 4);
  const fgMask = new Uint8Array(width * height);
  const layerMap = new Int16Array(width * height).fill(-1);

  const paintPart = (
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    rgb: [number, number, number],
    lid: number
  ) => {
    paintRect(rgba, width, x0, y0, x1, y1, rgb);
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        fgMask[y * width + x] = 255;
        layerMap[y * width + x] = lid;
      }
    }
  };

  // Lower body (lid=0)
  paintPart(26, 66, 94, 128, [245, 245, 245], 0);
  // Upper contrasting yoke + sleeves (lid=1)
  paintPart(26, 20, 94, 66, [220, 215, 200], 1);
  // Front collar band (lid=2)
  paintPart(44, 12, 76, 26, [24, 28, 36], 2);
  // Front-only deep V/scoop hole inside collar (alpha=0) + small inner neck tag (lid=4)
  for (let y = 14; y < 24; y++) {
    for (let x = 52; x < 68; x++) {
      const idx = y * width + x;
      fgMask[idx] = 0;
      layerMap[idx] = -1;
      rgba[idx * 4 + 3] = 0;
    }
  }
  paintPart(56, 17, 64, 22, [30, 30, 30], 4);
  // Front vertical polo placket (lid=3) running x:56..64, y:26..58
  paintPart(56, 26, 64, 58, [24, 28, 36], 3);

  const layers = [
    { id: "layer-body", name: "Thân chính (Vải chính)", role: "body" as const, locked: false, visible: true, previewColor: "#F5F5F5", originalLab: [96, 0, 0] as [number, number, number], pixelCount: 4000 },
    { id: "layer-ai-panel", name: "Mảng phối vai / tay (AI)", role: "trim" as const, locked: false, visible: true, previewColor: "#DCD7C8", originalLab: [86, 0, 8] as [number, number, number], pixelCount: 3000 },
    { id: "layer-ai-collar", name: "Bo cổ (AI)", role: "collar" as const, locked: false, visible: true, previewColor: "#181C24", originalLab: [10, 0, 0] as [number, number, number], pixelCount: 400 },
    { id: "layer-ai-placket", name: "Trụ cổ / Nẹp trụ (AI)", role: "trim" as const, locked: false, visible: true, previewColor: "#181C24", originalLab: [10, 0, 0] as [number, number, number], pixelCount: 256 },
    { id: "layer-ai-logo_tag", name: "Logo / Mạc cổ / Nút (Khóa giữ gốc)", role: "logo" as const, locked: true, visible: true, previewColor: "#1E1E1E", originalLab: [12, 0, 0] as [number, number, number], pixelCount: 40 },
  ];

  const backTpl = synthesizeBackViewTemplate(rgba, fgMask, layerMap, layers, width, height);
  // Center chest where front placket sat (x=60, y=42) must be filled seamlessly as upper panel (lid=1), NEVER placket (lid=3)!
  assert.equal(backTpl.fgMask[42 * width + 60], 255);
  assert.equal(backTpl.layerMap[42 * width + 60], 1, "Back view must erase front placket and fill with adjacent yoke fabric");
  // Inner neck hole/tag at (x=60, y=16) must become solid high collar (lid=2)
  assert.equal(backTpl.fgMask[16 * width + 60], 255, "Back view neck must close cleanly");
  assert.equal(backTpl.layerMap[16 * width + 60], 2, "Back neck top rim must map to collar layer");

  // Live recoloring Back View via Kho Vải (Olive Green #4A5D36 for panel, Black #111827 for body)
  const backRecolored = recolorGarment25D(
    backTpl.sourceRgba,
    backTpl.fgMask,
    backTpl.layerMap,
    layers,
    { "layer-body": "#111827", "layer-ai-panel": "#4A5D36" },
    width,
    height
  );
  const centerChestOff = (42 * width + 60) * 4;
  assert.ok(
    backRecolored[centerChestOff + 1] > backRecolored[centerChestOff] &&
      backRecolored[centerChestOff + 1] > backRecolored[centerChestOff + 2],
    "Synthesized back yoke must recolor live to Olive Green alongside front view!"
  );
});

test("Plain Back View wipes wide hangtags, chest stripes & tonal embossed chest typography while preserving shoulder stripes", () => {
  const width = 120;
  const height = 140;
  const rgba = new Uint8ClampedArray(width * height * 4);
  const fgMask = new Uint8Array(width * height);
  const layerMap = new Int16Array(width * height).fill(-1);

  const paintPart = (
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    rgb: [number, number, number],
    lid: number
  ) => {
    paintRect(rgba, width, x0, y0, x1, y1, rgb);
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        fgMask[y * width + x] = 255;
        layerMap[y * width + x] = lid;
      }
    }
  };

  // White body torso & sleeves (lid=0)
  paintPart(20, 15, 100, 130, [242, 242, 242], 0);
  // Crewneck collar (lid=1)
  paintPart(46, 12, 74, 22, [245, 245, 245], 1);
  // Black shoulder stripes on left/right outer shoulders (lid=2)
  paintPart(20, 18, 30, 56, [25, 25, 25], 2);
  paintPart(90, 18, 100, 56, [25, 25, 25], 2);
  // Wide chest hangtag box (> 56px? No, 36px wide cardboard tag, dark charcoal, lid=3)
  paintPart(42, 26, 78, 52, [48, 58, 65], 3);
  // Tonal silver embossed chest text ("DESIGN") sitting inside body layer (lid=0)
  paintPart(38, 62, 82, 76, [185, 192, 196], 0);

  const layers = [
    { id: "layer-body", name: "Thân chính (Vải chính)", role: "body" as const, locked: false, visible: true, previewColor: "#F2F2F2", originalLab: [95, 0, 0] as [number, number, number], pixelCount: 7000 },
    { id: "layer-ai-collar", name: "Bo cổ (AI)", role: "collar" as const, locked: false, visible: true, previewColor: "#F5F5F5", originalLab: [96, 0, 0] as [number, number, number], pixelCount: 280 },
    { id: "layer-ai-shoulder_stripe", name: "Dây vai / Sọc vai (AI)", role: "stripe" as const, locked: false, visible: true, previewColor: "#191919", originalLab: [8, 0, 0] as [number, number, number], pixelCount: 760 },
    { id: "layer-ai-logo_tag", name: "Logo / Hình in / Mạc cổ / Nút (Khóa gốc)", role: "logo" as const, locked: true, visible: true, previewColor: "#303A41", originalLab: [24, -2, -5] as [number, number, number], pixelCount: 936 },
  ];

  const backTpl = synthesizeBackViewTemplate(rgba, fgMask, layerMap, layers, width, height);
  // Hangtag center (60, 40) & tonal chest print center (60, 68) must be pure clean white body (RGB >= 230)
  const tagOff = (40 * width + 60) * 4;
  const textOff = (68 * width + 60) * 4;
  assert.ok(backTpl.sourceRgba[tagOff] >= 230, "Wide hangtag must be completely erased on plain back");
  assert.ok(backTpl.sourceRgba[textOff] >= 230, "Tonal embossed chest print must be wiped cleanly on plain back");
  assert.equal(backTpl.layerMap[68 * width + 60], 0);
  // Shoulder stripes must remain intact on Back view
  assert.equal(backTpl.layerMap[35 * width + 25], 2, "Shoulder stripes remain intact on back view");
});

test("OpenAI semantic decoder separates 4 pattern styles cleanly without anti-aliased placket bleed on crewneck or set cross-bleed", () => {
  const width = 100;
  const height = 140;
  const sourceRgba = new Uint8ClampedArray(width * height * 4);
  const fgMask = new Uint8Array(width * height);
  const maskRgba = new Uint8ClampedArray(width * height * 4);

  // Build 2-piece set silhouette (Shirt upper + Pants lower)
  for (let y = 10; y < 130; y++) {
    for (let x = 20; x < 80; x++) {
      const idx = y * width + x;
      fgMask[idx] = 255;
      const o = idx * 4;
      // Clean solid white upper shirt (y<75), dark navy pants (y>=75)
      if (y < 75) {
        sourceRgba[o] = 244;
        sourceRgba[o + 1] = 244;
        sourceRgba[o + 2] = 244;
      } else {
        sourceRgba[o] = 25;
        sourceRgba[o + 1] = 35;
        sourceRgba[o + 2] = 58;
      }
      sourceRgba[o + 3] = 255;
    }
  }

  // Paint Red (#FF0000) shirt body & Azure (#0080FF) pants body in semantic mask
  paintRect(maskRgba, width, 20, 10, 80, 75, [255, 0, 0]);
  paintRect(maskRgba, width, 20, 75, 80, 130, [0, 128, 255]);
  // Paint Green (#00FF00) crewneck collar band
  paintRect(maskRgba, width, 40, 12, 60, 22, [0, 255, 0]);
  // Inject a blended Red+Green anti-aliased olive-yellow fringe (130, 130, 0) just under collar!
  paintRect(maskRgba, width, 44, 22, 56, 25, [130, 130, 0]);
  // Paint Lime (#80FF00) pants waistband & Hot Rose (#FF0080) pants side stripe
  paintRect(maskRgba, width, 20, 76, 80, 83, [128, 255, 0]);
  paintRect(maskRgba, width, 20, 83, 25, 130, [255, 0, 128]);

  // 1) Crewneck Set (bo_co_tron): blended border MUST NOT spawn fake placket! Pants parts MUST split cleanly!
  const setTron = decodeAndAlignSemanticPartMap(
    sourceRgba,
    fgMask,
    width,
    height,
    maskRgba,
    width,
    height,
    "both",
    "bo_co_tron"
  );
  assert.ok(!setTron.appliedPartKeys.includes("placket"), "Crewneck style must NEVER spawn a fake placket from collar anti-aliasing");
  assert.ok(setTron.appliedPartKeys.includes("pants_body"), "Two-piece set must detect separate pants body");
  assert.ok(setTron.appliedPartKeys.includes("pants_waist"), "Two-piece set must detect pants waistband");
  assert.ok(setTron.appliedPartKeys.includes("pants_stripe"), "Two-piece set must detect pants side stripe");

  // Bridge handoff must lock exact selected Bộ Cổ Tròn
  const handoff = buildStudioToPltHandoff({
    layers: setTron.layers,
    layerMap: setTron.layerMap,
    fgMask,
    width,
    height,
    subjectMode: "both",
    patternStyle: "bo_co_tron",
    productCode: "BO-TRON-TEST",
    garmentImageDataUrl: "",
    semanticPartsMeta: setTron.partsMeta,
  });
  assert.equal(handoff.features.collarType, "Cổ tròn");
  assert.equal(handoff.features.garmentType, "Bộ (Áo cổ tròn + Quần)");
});
