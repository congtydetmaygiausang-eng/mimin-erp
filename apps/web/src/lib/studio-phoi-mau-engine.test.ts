import test from "node:test";
import assert from "node:assert/strict";
import {
  applyBrushToLayerMap,
  applyMaskToLayerMap,
  autoDetectGarmentLayers,
  deltaE76,
  exportLayersToCorelSvg,
  hexToRgb,
  labToRgb,
  magicSelectRegion,
  recolorGarment25D,
  removeBackgroundSmart,
  rgbToLab,
  type GarmentLayer,
} from "./studio-phoi-mau-engine";
import { resolveKhoVaiColorHex } from "./fabric-color-palette";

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
