// ============ CLO 3D-GRADE GARMENT BACK-VIEW SYNTHESIZER ============
// Pure client-side module (Static Export safe) that synthesizes an anatomically accurate
// Back View (Thân sau) directly from the segmented Front Garment layers:
//  1. Mirrors the garment horizontally so Left/Right sleeves, panels & cuffs align 1:1 in 360° 3D rotation
//  2. Removes front-only button placket & buttons, inpaints smoothly from adjacent torso/panel fabric
//  3. Removes front-only low neck scoop / inner neck hangtag & reconstructs a clean high Back Neckline
//  4. Preserves all layerMap indices so every Kho Vải color change updates Front + Back live together!

import { deltaE76, rgbToLab, type GarmentLayer } from "./studio-phoi-mau-engine";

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

function dilateBinaryMask(
  mask: Uint8Array,
  fgMask: Uint8Array,
  width: number,
  height: number,
  radius: number
): Uint8Array {
  let cur: Uint8Array = new Uint8Array(mask);
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
    [1, 1],
    [-1, 1],
    [1, -1],
    [-1, -1],
  ];
  for (let step = 0; step < radius; step++) {
    const next = new Uint8Array(cur);
    for (let y = 1; y < height - 1; y++) {
      const rowOff = y * width;
      for (let x = 1; x < width - 1; x++) {
        const idx = rowOff + x;
        if (!cur[idx]) continue;
        for (const [dx, dy] of dirs) {
          const nIdx = (y + dy) * width + (x + dx);
          if (fgMask[nIdx] >= 40) next[nIdx] = 1;
        }
      }
    }
    cur = next;
  }
  return cur;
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

      // Scan the FULL garment width so even wide hangtags or chest prints always anchor to real clean body fabric
      let leftX = -1;
      for (let lx = startX - 1; lx >= 0; lx--) {
        const lIdx = rowOff + lx;
        if (!holeMask[lIdx] && fgMask[lIdx] >= 200 && layerMap[lIdx] === 0) {
          leftX = lx;
          break;
        }
      }
      if (leftX < 0) {
        for (let lx = startX - 1; lx >= 0; lx--) {
          const lIdx = rowOff + lx;
          if (!holeMask[lIdx] && fgMask[lIdx] >= 180 && layerMap[lIdx] >= 0) {
            leftX = lx;
            break;
          }
        }
      }

      let rightX = -1;
      for (let rx = endX + 1; rx < width; rx++) {
        const rIdx = rowOff + rx;
        if (!holeMask[rIdx] && fgMask[rIdx] >= 200 && layerMap[rIdx] === 0) {
          rightX = rx;
          break;
        }
      }
      if (rightX < 0) {
        for (let rx = endX + 1; rx < width; rx++) {
          const rIdx = rowOff + rx;
          if (!holeMask[rIdx] && fgMask[rIdx] >= 180 && layerMap[rIdx] >= 0) {
            rightX = rx;
            break;
          }
        }
      }

      // Sample slight interior offset (2px away from seam) to avoid anti-alias edge bleed
      const sampleLeftX =
        leftX >= 2 && !holeMask[rowOff + leftX - 2] && fgMask[rowOff + leftX - 2] >= 200 ? leftX - 2 : leftX;
      const sampleRightX =
        rightX >= 0 &&
        rightX < width - 2 &&
        !holeMask[rowOff + rightX + 2] &&
        fgMask[rowOff + rightX + 2] >= 200
          ? rightX + 2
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

  // 2. Identify front-only neck region, button placket, chest stripes, hangtags & tonal chest prints
  // Goal: synthesized Back View must be 100% PLAIN ("thân sau trơn"), keeping shoulder stripes, cuffs & clean high collar.
  const rawHoleMask = new Uint8Array(count);
  const frontOnlyLids = new Set<number>();

  for (let i = 0; i < layers.length; i++) {
    const l = layers[i];
    const normName = normalizeVi(l.name);
    if (
      l.id === "layer-ai-placket" ||
      l.id === "layer-ai-chest_stripe" ||
      l.id === "layer-ai-logo_tag" ||
      l.locked ||
      l.role === "logo" ||
      l.role === "tag" ||
      /\b(tru|nep tru|khoa keo|soc ngang nguc|logo|mac co|tag)\b/.test(normName)
    ) {
      frontOnlyLids.add(i);
    }
  }

  // Locate collar top & bottom Y bounds near center neck
  const neckLeftX = Math.floor(minX + bw * 0.36);
  const neckRightX = Math.ceil(minX + bw * 0.64);
  let collarTopY = height;
  let collarBotY = -1;

  const neckScanY0 = minY;
  const neckScanY1 = Math.min(maxY, Math.floor(minY + bh * 0.25));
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

  // Sample unprinted clean lower-torso Lab so tonal chest prints (embossed "DESIGN", hangtag strings) are detected & wiped cleanly
  let sumCleanL = 0;
  let sumCleanA = 0;
  let sumCleanB = 0;
  let cleanN = 0;
  const cleanTorsoY0 = Math.floor(minY + bh * 0.64);
  const cleanTorsoY1 = Math.min(maxY, Math.floor(minY + bh * 0.9));
  for (let y = cleanTorsoY0; y <= cleanTorsoY1; y++) {
    const rowOff = y * width;
    for (let x = Math.floor(minX + bw * 0.3); x <= Math.ceil(minX + bw * 0.7); x++) {
      const idx = rowOff + x;
      if (backFg[idx] >= 200 && backMap[idx] === 0) {
        const o = idx * 4;
        const [L, a, b] = rgbToLab(backRgba[o], backRgba[o + 1], backRgba[o + 2]);
        sumCleanL += L;
        sumCleanA += a;
        sumCleanB += b;
        cleanN++;
      }
    }
  }
  const cleanTorsoLab: [number, number, number] =
    cleanN > 20
      ? [sumCleanL / cleanN, sumCleanA / cleanN, sumCleanB / cleanN]
      : rgbToLab(bodyFallbackRgb[0], bodyFallbackRgb[1], bodyFallbackRgb[2]);

  // Fill any transparent inner-neck scoop cutout above the collar bottom into solid high back neck + collar
  const neckCenterY = collarBotY > minY ? Math.min(minY + Math.round(bh * 0.14), collarBotY) : minY + Math.round(bh * 0.1);
  const backCollarRimThickness = Math.max(6, Math.round(bh * 0.032));
  const neckSpanHalfW = bw * 0.15;

  for (let x = Math.floor(midX - neckSpanHalfW); x <= Math.ceil(midX + neckSpanHalfW); x++) {
    if (x < minX || x > maxX) continue;
    const dxNorm = (x - midX) / Math.max(1, neckSpanHalfW);
    const backTopY = Math.max(
      minY,
      Math.round(minY + bh * 0.012 + (1 - dxNorm * dxNorm) * bh * 0.014)
    );
    const backCollarEndY = Math.min(
      neckCenterY + backCollarRimThickness,
      Math.round(backTopY + backCollarRimThickness + bh * 0.03)
    );

    for (let y = backTopY; y <= Math.min(maxY, neckCenterY + Math.round(bh * 0.06)); y++) {
      const idx = y * width + x;
      const isTransparentNeckHole = backFg[idx] < 160;
      const lid = backMap[idx];
      const isFrontOnlyTrim = lid >= 0 && frontOnlyLids.has(lid);

      if (isTransparentNeckHole || isFrontOnlyTrim) {
        if (y <= backCollarEndY && collarLayerIdx >= 0) {
          const o = idx * 4;
          backRgba[o] = collarRgb[0];
          backRgba[o + 1] = collarRgb[1];
          backRgba[o + 2] = collarRgb[2];
          backRgba[o + 3] = 255;
          backFg[idx] = 255;
          backMap[idx] = collarLayerIdx;
        } else {
          rawHoleMask[idx] = 1;
        }
      }
    }
  }

  // Mark front placket, chest stripes, chest logos, hangtags, and any tonal embossed chest print inside chest zone
  const chestTopY = Math.max(minY, neckCenterY + 2);
  const chestBotY = Math.min(maxY, Math.floor(minY + bh * 0.66));
  const chestHalfW = bw * 0.23;

  for (let y = minY; y <= maxY; y++) {
    const rowOff = y * width;
    for (let x = minX; x <= maxX; x++) {
      const idx = rowOff + x;
      if (backFg[idx] < 40) continue;
      const lid = backMap[idx];
      if (frontOnlyLids.has(lid)) {
        rawHoleMask[idx] = 1;
        continue;
      }

      // Wipe tonal chest embossing / cords / front collar drop residues inside central chest torso zone
      if (lid === 0 && y >= chestTopY && y <= chestBotY && Math.abs(x - midX) <= chestHalfW) {
        const o = idx * 4;
        const pxLab = rgbToLab(backRgba[o], backRgba[o + 1], backRgba[o + 2]);
        if (deltaE76(pxLab, cleanTorsoLab) >= 5.2) {
          rawHoleMask[idx] = 1;
        }
      }
    }
  }

  // Dilate removal mask by 4px so dark hangtag borders / embossed edges never bleed into plain back fill
  const dilatedHoleMask = dilateBinaryMask(rawHoleMask, backFg, width, height, 4);

  // 3. Inpaint all front-only openings/plackets/tags/prints cleanly across torso width
  inpaintHoleHorizontally(
    backRgba,
    backFg,
    backMap,
    dilatedHoleMask,
    width,
    height,
    bodyFallbackRgb,
    0
  );

  // Gentle 2-pass smoothing strictly on repaired back-chest pixels so reconstructed plain torso blends like studio silk
  const smoothed = new Uint8ClampedArray(backRgba);
  for (let pass = 0; pass < 2; pass++) {
    const src = pass === 0 ? backRgba : smoothed;
    const dst = pass === 0 ? smoothed : backRgba;
    for (let y = Math.max(minY + 1, 1); y < Math.min(maxY, height - 1); y++) {
      const rowOff = y * width;
      for (let x = Math.max(minX + 1, 1); x < Math.min(maxX, width - 1); x++) {
        const idx = rowOff + x;
        if (!dilatedHoleMask[idx] || backFg[idx] < 160) continue;
        const o = idx * 4;
        const lO = (idx - 1) * 4;
        const rO = (idx + 1) * 4;
        const uO = (idx - width) * 4;
        const dO = (idx + width) * 4;
        for (let ch = 0; ch < 3; ch++) {
          dst[o + ch] = Math.round(
            (src[o + ch] * 4 + src[lO + ch] + src[rO + ch] + src[uO + ch] + src[dO + ch]) / 8
          );
        }
      }
    }
  }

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
