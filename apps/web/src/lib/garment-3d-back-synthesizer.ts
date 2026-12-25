// ============ CLO 3D-GRADE GARMENT BACK-VIEW SYNTHESIZER ============
// Pure client-side module (Static Export safe) that synthesizes an anatomically accurate
// Back View (Thân sau) directly from the segmented Front Garment layers:
//  1. Mirrors the garment horizontally so Left/Right sleeves, panels & cuffs align 1:1 in 360° 3D rotation
//  2. Removes front-only button placket & buttons, inpaints smoothly from adjacent torso/panel fabric
//  3. Removes front-only low neck scoop / inner neck hangtag & reconstructs a clean high Back Neckline
//  4. Preserves all layerMap indices so every Kho Vải color change updates Front + Back live together!

import type { GarmentLayer } from "./studio-phoi-mau-engine";

export interface BackViewTemplateBuffers {
  width: number;
  height: number;
  sourceRgba: Uint8ClampedArray;
  fgMask: Uint8Array;
  layerMap: Int16Array;
}

function normalizeVi(raw?: string): string {
  return (raw || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .trim();
}

function inpaintHoleHorizontally(
  rgba: Uint8ClampedArray,
  fgMask: Uint8Array,
  layerMap: Int16Array,
  holeMask: Uint8Array,
  width: number,
  height: number,
  fallbackRgb: [number, number, number],
  fallbackLayerId: number
) {
  for (let y = 0; y < height; y++) {
    const rowOff = y * width;
    let x = 0;
    while (x < width) {
      const idx = rowOff + x;
      if (!holeMask[idx]) {
        x++;
        continue;
      }

      const startX = x;
      while (x < width && holeMask[rowOff + x]) x++;
      const endX = x - 1;

      // Find nearest valid clean interior pixels to the left and right on the same scanline
      let leftX = -1;
      for (let lx = startX - 1; lx >= Math.max(0, startX - 28); lx--) {
        const lIdx = rowOff + lx;
        if (!holeMask[lIdx] && fgMask[lIdx] >= 180 && layerMap[lIdx] >= 0) {
          leftX = lx;
          break;
        }
      }

      let rightX = -1;
      for (let rx = endX + 1; rx <= Math.min(width - 1, endX + 28); rx++) {
        const rIdx = rowOff + rx;
        if (!holeMask[rIdx] && fgMask[rIdx] >= 180 && layerMap[rIdx] >= 0) {
          rightX = rx;
          break;
        }
      }

      // Sample slight interior offset (1px away from seam) to avoid seam anti-alias color bleed
      const sampleLeftX = leftX > 0 && !holeMask[rowOff + leftX - 1] && fgMask[rowOff + leftX - 1] >= 180 ? leftX - 1 : leftX;
      const sampleRightX =
        rightX >= 0 && rightX < width - 1 && !holeMask[rowOff + rightX + 1] && fgMask[rowOff + rightX + 1] >= 180
          ? rightX + 1
          : rightX;

      const span = Math.max(1, endX - startX + 1);
      for (let fillX = startX; fillX <= endX; fillX++) {
        const fIdx = rowOff + fillX;
        const fo = fIdx * 4;
        if (sampleLeftX >= 0 && sampleRightX >= 0) {
          const t = (fillX - startX + 0.5) / span;
          const lo = (rowOff + sampleLeftX) * 4;
          const ro = (rowOff + sampleRightX) * 4;
          rgba[fo] = Math.round(rgba[lo] * (1 - t) + rgba[ro] * t);
          rgba[fo + 1] = Math.round(rgba[lo + 1] * (1 - t) + rgba[ro + 1] * t);
          rgba[fo + 2] = Math.round(rgba[lo + 2] * (1 - t) + rgba[ro + 2] * t);
          rgba[fo + 3] = 255;
          fgMask[fIdx] = 255;
          layerMap[fIdx] = t < 0.5 ? layerMap[rowOff + sampleLeftX] : layerMap[rowOff + sampleRightX];
        } else if (sampleLeftX >= 0) {
          const lo = (rowOff + sampleLeftX) * 4;
          rgba[fo] = rgba[lo];
          rgba[fo + 1] = rgba[lo + 1];
          rgba[fo + 2] = rgba[lo + 2];
          rgba[fo + 3] = 255;
          fgMask[fIdx] = 255;
          layerMap[fIdx] = layerMap[rowOff + sampleLeftX];
        } else if (sampleRightX >= 0) {
          const ro = (rowOff + sampleRightX) * 4;
          rgba[fo] = rgba[ro];
          rgba[fo + 1] = rgba[ro + 1];
          rgba[fo + 2] = rgba[ro + 2];
          rgba[fo + 3] = 255;
          fgMask[fIdx] = 255;
          layerMap[fIdx] = layerMap[rowOff + sampleRightX];
        } else {
          rgba[fo] = fallbackRgb[0];
          rgba[fo + 1] = fallbackRgb[1];
          rgba[fo + 2] = fallbackRgb[2];
          rgba[fo + 3] = 255;
          fgMask[fIdx] = 255;
          layerMap[fIdx] = fallbackLayerId;
        }
      }
    }
  }
}

export function synthesizeBackViewTemplate(
  sourceRgba: Uint8ClampedArray,
  fgMask: Uint8Array,
  layerMap: Int16Array,
  layers: GarmentLayer[],
  width: number,
  height: number
): BackViewTemplateBuffers {
  const count = width * height;
  if (
    count <= 0 ||
    sourceRgba.length !== count * 4 ||
    fgMask.length !== count ||
    layerMap.length !== count ||
    layers.length === 0
  ) {
    return {
      width,
      height,
      sourceRgba: new Uint8ClampedArray(sourceRgba),
      fgMask: new Uint8Array(fgMask),
      layerMap: new Int16Array(layerMap),
    };
  }

  // 1. Horizontal mirror so left sleeve / right sleeve / color-blocks align cleanly at 180° rotation
  const backRgba = new Uint8ClampedArray(count * 4);
  const backFg = new Uint8Array(count);
  const backMap = new Int16Array(count);

  let minX = width;
  let maxX = -1;
  let minY = height;
  let maxY = -1;

  for (let y = 0; y < height; y++) {
    const rowOff = y * width;
    for (let x = 0; x < width; x++) {
      const srcX = width - 1 - x;
      const srcIdx = rowOff + srcX;
      const dstIdx = rowOff + x;
      const so = srcIdx * 4;
      const doff = dstIdx * 4;
      backRgba[doff] = sourceRgba[so];
      backRgba[doff + 1] = sourceRgba[so + 1];
      backRgba[doff + 2] = sourceRgba[so + 2];
      backRgba[doff + 3] = sourceRgba[so + 3];
      backFg[dstIdx] = fgMask[srcIdx];
      backMap[dstIdx] = layerMap[srcIdx];

      if (backFg[dstIdx] >= 40) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX <= minX || maxY <= minY) {
    return { width, height, sourceRgba: backRgba, fgMask: backFg, layerMap: backMap };
  }

  const bw = maxX - minX + 1;
  const bh = maxY - minY + 1;
  const midX = (minX + maxX) * 0.5;

  // Compute average color of body (index 0) and collar (if present) as clean fallbacks
  const sampleLayerRgb = (targetLid: number): [number, number, number] => {
    let sr = 0;
    let sg = 0;
    let sb = 0;
    let n = 0;
    for (let i = 0; i < count; i++) {
      if (backMap[i] === targetLid && backFg[i] >= 200) {
        const o = i * 4;
        sr += backRgba[o];
        sg += backRgba[o + 1];
        sb += backRgba[o + 2];
        n++;
      }
    }
    return n > 0 ? [Math.round(sr / n), Math.round(sg / n), Math.round(sb / n)] : [240, 240, 240];
  };

  const bodyFallbackRgb = sampleLayerRgb(0);
  const collarLayerIdx = layers.findIndex((l) => l.role === "collar");
  const collarRgb = collarLayerIdx >= 0 ? sampleLayerRgb(collarLayerIdx) : bodyFallbackRgb;

  // 2. Identify front-only neck region, button placket, and woven neck tag/buttons
  // Raise & close the collar across the upper back neckline so there is no deep front V/scoop on the back
  const holeMask = new Uint8Array(count);
  const placketLids = new Set<number>();
  const lockedLogoLids = new Set<number>();

  for (let i = 0; i < layers.length; i++) {
    const l = layers[i];
    if (l.id === "layer-ai-placket" || /\b(tru|nep tru|khoa keo)\b/.test(normalizeVi(l.name))) {
      placketLids.add(i);
    }
    if (l.locked || l.role === "logo" || l.role === "tag") {
      lockedLogoLids.add(i);
    }
  }

  // Locate collar top & bottom Y bounds near center neck
  let neckLeftX = Math.floor(minX + bw * 0.36);
  let neckRightX = Math.ceil(minX + bw * 0.64);
  let collarTopY = height;
  let collarBotY = -1;

  const neckScanY0 = minY;
  const neckScanY1 = Math.min(maxY, Math.floor(minY + bh * 0.24));
  for (let y = neckScanY0; y <= neckScanY1; y++) {
    const rowOff = y * width;
    for (let x = neckLeftX; x <= neckRightX; x++) {
      const idx = rowOff + x;
      if (backFg[idx] >= 40 && backMap[idx] === collarLayerIdx) {
        if (y < collarTopY) collarTopY = y;
        if (y > collarBotY) collarBotY = y;
      }
    }
  }

  // Fill any transparent inner-neck scoop cutout above the collar bottom into solid high back neck + collar
  const neckCenterY = collarBotY > minY ? Math.min(minY + Math.round(bh * 0.14), collarBotY) : minY + Math.round(bh * 0.1);
  const backCollarRimThickness = Math.max(6, Math.round(bh * 0.032));
  const neckSpanHalfW = bw * 0.14;

  // Determine per-column highest shoulder/collar top around neck
  for (let x = Math.floor(midX - neckSpanHalfW); x <= Math.ceil(midX + neckSpanHalfW); x++) {
    if (x < minX || x > maxX) continue;
    const dxNorm = (x - midX) / Math.max(1, neckSpanHalfW);
    // Gentle curved back neckline slightly higher than front scoop
    const backTopY = Math.max(
      minY,
      Math.round(minY + bh * 0.012 + (1 - dxNorm * dxNorm) * bh * 0.014)
    );
    const backCollarEndY = Math.min(neckCenterY + backCollarRimThickness, Math.round(backTopY + backCollarRimThickness + bh * 0.03));

    for (let y = backTopY; y <= Math.min(maxY, neckCenterY + Math.round(bh * 0.05)); y++) {
      const idx = y * width + x;
      const isTransparentNeckHole = backFg[idx] < 160;
      const isInnerTag = lockedLogoLids.has(backMap[idx]);
      const isPlacketTop = placketLids.has(backMap[idx]);

      if (isTransparentNeckHole || isInnerTag || isPlacketTop) {
        if (y <= backCollarEndY && collarLayerIdx >= 0) {
          const o = idx * 4;
          backRgba[o] = collarRgb[0];
          backRgba[o + 1] = collarRgb[1];
          backRgba[o + 2] = collarRgb[2];
          backRgba[o + 3] = 255;
          backFg[idx] = 255;
          backMap[idx] = collarLayerIdx;
        } else {
          holeMask[idx] = 1;
        }
      }
    }
  }

  // Mark front placket & chest-only front logos/tags/buttons to be cleanly removed on back view
  for (let y = minY; y <= maxY; y++) {
    const rowOff = y * width;
    const yNorm = (y - minY) / bh;
    for (let x = minX; x <= maxX; x++) {
      const idx = rowOff + x;
      if (backFg[idx] < 40) continue;
      const lid = backMap[idx];
      if (placketLids.has(lid)) {
        holeMask[idx] = 1;
      } else if (lockedLogoLids.has(lid) && yNorm <= 0.72) {
        // Erase front chest logos, hangtags, and placket buttons on synthesized plain back
        holeMask[idx] = 1;
      }
    }
  }

  // 3. Inpaint all front-only openings/plackets/tags smoothly from adjacent horizontal fabric
  inpaintHoleHorizontally(
    backRgba,
    backFg,
    backMap,
    holeMask,
    width,
    height,
    bodyFallbackRgb,
    0
  );

  // Subtle upper-back shoulder shading polish along neckline
  for (let y = minY; y <= Math.min(maxY, neckCenterY + 6); y++) {
    const rowOff = y * width;
    for (let x = neckLeftX; x <= neckRightX; x++) {
      const idx = rowOff + x;
      if (backFg[idx] >= 200 && backMap[idx] === collarLayerIdx) {
        const o = idx * 4;
        backRgba[o] = Math.round(backRgba[o] * 0.96);
        backRgba[o + 1] = Math.round(backRgba[o + 1] * 0.96);
        backRgba[o + 2] = Math.round(backRgba[o + 2] * 0.96);
      }
    }
  }

  return {
    width,
    height,
    sourceRgba: backRgba,
    fgMask: backFg,
    layerMap: backMap,
  };
}
