import test from "node:test";
import assert from "node:assert/strict";
import {
  analyzeShirtCollarRegionFromRgba,
  computeCollarCropRect,
} from "./collar-crop-engine";

function makeSolidShirtWithNeckTag(opts: {
  width: number;
  height: number;
  shirtRgb: [number, number, number];
  tagRgb: [number, number, number];
  tagXRatio: number;
  tagYRatio: number;
}): Uint8ClampedArray {
  const { width, height, shirtRgb, tagRgb, tagXRatio, tagYRatio } = opts;
  const rgba = new Uint8ClampedArray(width * height * 4);
  const tagCx = Math.round(width * tagXRatio);
  const tagCy = Math.round(height * tagYRatio);
  const halfW = Math.max(4, Math.round(width * 0.04));
  const halfH = Math.max(3, Math.round(height * 0.03));

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const inTag =
        Math.abs(x - tagCx) <= halfW &&
        Math.abs(y - tagCy) <= halfH;
      const [r, g, b] = inTag ? tagRgb : shirtRgb;
      rgba[idx] = r;
      rgba[idx + 1] = g;
      rgba[idx + 2] = b;
      rgba[idx + 3] = 255;
    }
  }
  return rgba;
}

test("analyzeShirtCollarRegionFromRgba detects off-center neck label on light and dark shirts", () => {
  // Áo trắng đặt hơi lệch trái (x=0.44, y=0.26) với nhãn cổ đen
  const whiteShirt = makeSolidShirtWithNeckTag({
    width: 120,
    height: 120,
    shirtRgb: [242, 244, 246],
    tagRgb: [25, 25, 28],
    tagXRatio: 0.44,
    tagYRatio: 0.26,
  });
  const whiteAnalysis = analyzeShirtCollarRegionFromRgba(whiteShirt, 120, 120);
  assert.equal(whiteAnalysis.confidence, "high");
  assert.ok(Math.abs(whiteAnalysis.centerXRatio - 0.44) < 0.03);
  assert.ok(whiteAnalysis.topYRatio >= 0.10 && whiteAnalysis.topYRatio <= 0.22);

  // Áo đen với chữ/nhãn sáng ở giữa cổ (x=0.52, y=0.27)
  const darkShirt = makeSolidShirtWithNeckTag({
    width: 120,
    height: 120,
    shirtRgb: [28, 32, 42],
    tagRgb: [230, 235, 240],
    tagXRatio: 0.52,
    tagYRatio: 0.27,
  });
  const darkAnalysis = analyzeShirtCollarRegionFromRgba(darkShirt, 120, 120);
  assert.equal(darkAnalysis.confidence, "high");
  assert.ok(Math.abs(darkAnalysis.centerXRatio - 0.52) < 0.03);
});

test("computeCollarCropRect produces bounded collar box and fallback works cleanly", () => {
  const uniform = new Uint8ClampedArray(80 * 80 * 4).fill(200);
  const fb = analyzeShirtCollarRegionFromRgba(uniform, 80, 80);
  assert.equal(fb.confidence, "fallback");

  const rect = computeCollarCropRect(1000, 1000, {
    centerXRatio: 0.44,
    topYRatio: 0.17,
    collarWidthRatio: 0.36,
  });
  assert.equal(rect.sw, 360);
  assert.equal(rect.sh, 288);
  assert.equal(rect.sx, 260);
  assert.equal(rect.sy, 170);
  assert.ok(rect.sx + rect.sw <= 1000);
  assert.ok(rect.sy + rect.sh <= 1000);
});
