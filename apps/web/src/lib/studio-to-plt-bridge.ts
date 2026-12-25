// ============ PHASE 2: STUDIO PHỐI MÀU -> RẬP & GIÁC SƠ ĐỒ (.PLT) BRIDGE ============
// Pure, deterministic bridge converting pixel-accurate Studio garment layers + Kho Vải
// assignments into factory structural features, ranked .PLT master pattern recommendations,
// +0.7cm splice cut rules, and pre-assigned fabric groups (chinh / phoi1 / phoi2).

import type { KhoVai } from "@/lib/data/real-data";
import {
  DEFAULT_SPLICE_SEAM_CM,
  mapGarmentCutToPatternRule,
  type FabricColorGroup,
  type PatternSpliceRule,
  type PltPatternTemplate,
} from "./plt-pattern-engine";
import {
  MIMIN_MASTER_PATTERNS,
  recommendMasterPattern,
  type MasterMatchInput,
  type MiminMasterPattern,
} from "./plt-master-library";
import {
  classifyVietnameseColorName,
  matchClusterToKhoVai,
  type DetectedColorCluster,
  type GarmentAnatomicalCutHint,
  type GarmentPhotoAnalysisResult,
  type GarmentStructuralFeatures,
  type SuggestedPieceAssignment,
} from "./garment-photo-analyzer";
import {
  deltaE76,
  labToRgb,
  type GarmentLayer,
  type GarmentSubjectMode,
} from "./studio-phoi-mau-engine";
import type { DecodedSemanticPartMeta, GarmentPatternStyle } from "./garment-semantic-parts";

export const STUDIO_TO_PLT_HANDOFF_KEY = "mimin_studio_to_plt_handoff_v1";

export interface RankedMasterPatternCandidate {
  patternId: string;
  shortLabel: string;
  name: string;
  utilizationPct: number;
  score: number;
  reasons: string[];
}

export interface StudioHandoffLayerItem {
  id: string;
  name: string;
  role: GarmentLayer["role"];
  areaPct: number;
  hex: string;
  rgb: [number, number, number];
  fabricCode?: string;
  fabricName?: string;
  isTrimOnly: boolean;
  locked: boolean;
}

export interface StudioToPltHandoff {
  version: 1;
  createdAt: string;
  productCode: string;
  garmentImageDataUrl: string;
  subjectMode: GarmentSubjectMode;
  features: GarmentStructuralFeatures;
  anatomicalCut?: GarmentAnatomicalCutHint;
  recommendedMasterId: string;
  recommendedReasons: string[];
  rankedMasters: RankedMasterPatternCandidate[];
  fabricSkuByGroup: Record<FabricColorGroup, string>;
  layerBreakdown: StudioHandoffLayerItem[];
  sourceEngine: "openai-semantic" | "studio-layers";
}

export interface BuildStudioToPltHandoffInput {
  layers: GarmentLayer[];
  layerMap: Int16Array;
  fgMask: Uint8Array;
  width: number;
  height: number;
  subjectMode: GarmentSubjectMode;
  patternStyle?: GarmentPatternStyle;
  productCode: string;
  garmentImageDataUrl: string;
  assignments?: Record<string, string>;
  fabricLookup?: (code: string) => { maVT: string; maMoi: string; tenChuan: string; hex: string } | undefined;
  semanticPartsMeta?: DecodedSemanticPartMeta[] | null;
}

function normalizeVi(raw?: string): string {
  return (raw || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .trim();
}

export function rankMasterPatterns(
  input: MasterMatchInput,
  catalog: MiminMasterPattern[] = MIMIN_MASTER_PATTERNS
): RankedMasterPatternCandidate[] {
  const primaryRec = recommendMasterPattern(input, catalog);
  const garmentNorm = normalizeVi(input.garmentType);
  const collarNorm = normalizeVi(input.collarType);
  const wantBo = /\b(bo|quan|set)\b/.test(garmentNorm);
  const wantZip = Boolean(input.hasZipper) || collarNorm.includes("khoa keo") || collarNorm.includes("zip");
  const wantTron = !wantZip && (collarNorm.includes("tron") || collarNorm.includes("crew") || collarNorm.includes("round"));
  const wantCollar = wantZip ? "khoa_keo" : wantTron ? "co_tron" : "co_tru";

  const scored = catalog.map((pattern) => {
    let score = 50;
    const reasons: string[] = [];

    const patternIsBo = pattern.garmentType === "bo";
    if (patternIsBo === wantBo) {
      score += 24;
      reasons.push(wantBo ? "Đúng loại Hàng Bộ (Áo + Quần)" : "Đúng loại Áo lẻ");
    } else {
      score -= 35;
    }

    if (pattern.collarType === wantCollar) {
      score += 20;
      reasons.push(
        wantCollar === "co_tru"
          ? "Khớp kiểu Cổ Trụ / Polo"
          : wantCollar === "co_tron"
            ? "Khớp kiểu Cổ Tròn"
            : "Khớp kiểu Cổ Khóa Kéo"
      );
    } else {
      score -= 22;
    }

    if (input.hasColorBlockTorso) {
      if (pattern.supportsColorBlock) {
        score += 8;
        reasons.push("Hỗ trợ cắt phối ngang / mảng cầu vai");
      } else {
        score -= 4;
      }
    }

    if (input.hasSidePanelSplice) {
      if (pattern.supportsSideSplice) {
        score += 9;
        reasons.push("Có sẵn mảnh phối sườn");
      }
    }

    if (pattern.id === primaryRec.pattern.id) {
      score = Math.max(score, primaryRec.confidence);
      if (primaryRec.reasons.length > 0 && !reasons.includes(primaryRec.reasons[0])) {
        reasons.unshift(primaryRec.reasons[0]);
      }
    }

    return {
      patternId: pattern.id,
      shortLabel: pattern.shortLabel,
      name: pattern.name,
      utilizationPct: pattern.utilizationPct,
      score: Math.max(10, Math.min(99, Math.round(score))),
      reasons,
      usageRank: pattern.usageRank,
      isPrimary: pattern.id === primaryRec.pattern.id,
    };
  });

  scored.sort((a, b) => {
    if (a.isPrimary !== b.isPrimary) return a.isPrimary ? -1 : 1;
    if (b.score !== a.score) return b.score - a.score;
    return a.usageRank - b.usageRank;
  });

  return scored.slice(0, 3).map(({ patternId, shortLabel, name, utilizationPct, score, reasons }) => ({
    patternId,
    shortLabel,
    name,
    utilizationPct,
    score,
    reasons,
  }));
}

export function buildStudioToPltHandoff(
  input: BuildStudioToPltHandoffInput
): StudioToPltHandoff {
  const {
    layers,
    layerMap,
    fgMask,
    width,
    height,
    subjectMode,
    patternStyle,
    productCode,
    garmentImageDataUrl,
    assignments = {},
    fabricLookup,
    semanticPartsMeta,
  } = input;

  const count = width * height;
  let minX = width;
  let maxX = -1;
  let minY = height;
  let maxY = -1;
  let totalFg = 0;

  for (let y = 0; y < height; y++) {
    const rowOff = y * width;
    for (let x = 0; x < width; x++) {
      if (fgMask[rowOff + x] >= 40) {
        totalFg++;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  const bw = Math.max(1, maxX - minX + 1);
  const bh = Math.max(1, maxY - minY + 1);
  const bodyLayer = layers[0];
  const bodyLab: [number, number, number] = bodyLayer?.originalLab ?? [50, 0, 0];
  const bodyCode = bodyLayer ? assignments[bodyLayer.id] : undefined;

  // Measure per-layer pixel geometry & identify semantic roles
  const layerMinY = new Int32Array(layers.length).fill(height);
  const layerMaxY = new Int32Array(layers.length).fill(-1);
  const layerPx = new Int32Array(layers.length);
  for (let y = 0; y < height; y++) {
    const rowOff = y * width;
    for (let x = 0; x < width; x++) {
      const lid = layerMap[rowOff + x];
      if (lid >= 0 && lid < layers.length) {
        layerPx[lid]++;
        if (y < layerMinY[lid]) layerMinY[lid] = y;
        if (y > layerMaxY[lid]) layerMaxY[lid] = y;
      }
    }
  }

  const hasSemanticPlacket =
    Boolean(semanticPartsMeta?.some((m) => m.key === "placket" && m.areaRatio >= 0.0015)) ||
    layers.some((l) => l.id === "layer-ai-placket" || /\b(tru|nep tru)\b/.test(normalizeVi(l.name)));
  const hasZipperHint =
    layers.some(
      (l) => l.id !== "layer-ai-placket" && /\b(khoa keo|zip)\b/.test(normalizeVi(l.name))
    ) || /\b(khoa|zip)\b/.test(normalizeVi(productCode));

  const collarIdx = layers.findIndex((l) => l.role === "collar");
  const collarRelH =
    collarIdx >= 0 && layerMaxY[collarIdx] >= layerMinY[collarIdx]
      ? (layerMaxY[collarIdx] - layerMinY[collarIdx] + 1) / bh
      : 0;
  const collarAreaRatio = collarIdx >= 0 ? layerPx[collarIdx] / Math.max(1, totalFg) : 0;

  // Polo turn-down collars occupy significantly more vertical height/area than thin crewnecks
  const looksLikePoloCollar =
    patternStyle === "ao_co_tru" || patternStyle === "bo_co_tru"
      ? true
      : patternStyle === "ao_co_tron" || patternStyle === "bo_co_tron"
        ? false
        : hasSemanticPlacket ||
          (collarIdx >= 0 && (collarRelH >= 0.115 || collarAreaRatio >= 0.032));

  const collarType = hasZipperHint
    ? "Cổ khóa kéo"
    : looksLikePoloCollar
      ? "Cổ trụ (Polo)"
      : "Cổ tròn";

  const isSetFromStyle = patternStyle === "bo_co_tru" || patternStyle === "bo_co_tron";
  const isLowerFromStyle = patternStyle === "quan_le";

  const garmentType =
    subjectMode === "both" || isSetFromStyle
      ? collarType === "Cổ tròn"
        ? "Bộ (Áo cổ tròn + Quần)"
        : "Bộ (Áo cổ trụ + Quần)"
      : subjectMode === "lower" || isLowerFromStyle
        ? "Quần"
        : collarType === "Cổ tròn"
          ? "Áo thun cổ tròn"
          : "Áo Polo cổ trụ";

  const hasCollarTrim = collarIdx >= 0 && layerPx[collarIdx] > 0;
  const hasCuffTrim = layers.some((l, idx) => l.role === "cuff" && layerPx[idx] > 0);

  const placketLayerIdx = layers.findIndex(
    (l) => l.id === "layer-ai-placket" || /\b(tru|nep tru)\b/.test(normalizeVi(l.name))
  );
  const hasPlacketContrast =
    placketLayerIdx >= 0 &&
    (Boolean(
      assignments[layers[placketLayerIdx].id] &&
        bodyCode &&
        assignments[layers[placketLayerIdx].id] !== bodyCode
    ) ||
      deltaE76(layers[placketLayerIdx].originalLab, bodyLab) >= 14);

  // Identify cut-fabric contrast panel layers (excluding collar, cuffs, shoulder tape, logo/tag, placket)
  const isPanelOrContrastFabricLayer = (lid: number): boolean => {
    if (lid <= 0 || lid >= layers.length) return false;
    const l = layers[lid];
    if (l.locked || l.role === "logo" || l.role === "tag" || l.role === "collar" || l.role === "cuff") {
      return false;
    }
    if (l.id === "layer-ai-placket" || l.id === "layer-ai-shoulder_stripe") return false;
    const assignedDiff = Boolean(assignments[l.id] && bodyCode && assignments[l.id] !== bodyCode);
    const colorDiff = deltaE76(l.originalLab, bodyLab) >= 14;
    return assignedDiff || colorDiff || l.id === "layer-ai-panel" || l.id === "layer-ai-chest_stripe";
  };

  // Detect contrasting sleeves (outer left & right 24% of garment width, upper-mid zone)
  let sleeveTotal = 0;
  let sleeveContrast = 0;
  const leftSleeveMaxX = Math.floor(minX + bw * 0.24);
  const rightSleeveMinX = Math.ceil(maxX - bw * 0.24);
  const sleeveY0 = Math.floor(minY + bh * 0.16);
  const sleeveY1 = Math.min(height - 1, Math.ceil(minY + bh * 0.6));
  for (let y = sleeveY0; y <= sleeveY1; y++) {
    const rowOff = y * width;
    for (let x = minX; x <= maxX; x++) {
      if (x > leftSleeveMaxX && x < rightSleeveMinX) continue;
      const lid = layerMap[rowOff + x];
      if (lid < 0) continue;
      const role = layers[lid]?.role;
      if (role === "cuff" || role === "stripe" || role === "logo" || role === "tag") continue;
      sleeveTotal++;
      if (isPanelOrContrastFabricLayer(lid)) sleeveContrast++;
    }
  }
  const hasContrastSleeve = sleeveTotal > 20 && sleeveContrast / sleeveTotal >= 0.42;

  // Detect torso color-block & exact horizontal cut line % from neck (0%) to hem (100%)
  const torsoX0 = Math.floor(minX + bw * 0.28);
  const torsoX1 = Math.ceil(maxX - bw * 0.28);
  const rowContrastFrac = new Float32Array(bh);
  const rowBodyFrac = new Float32Array(bh);

  for (let dy = 0; dy < bh; dy++) {
    const y = minY + dy;
    const rowOff = y * width;
    let rTot = 0;
    let rCon = 0;
    let rBody = 0;
    for (let x = torsoX0; x <= torsoX1; x++) {
      const lid = layerMap[rowOff + x];
      if (lid < 0) continue;
      const l = layers[lid];
      if (l.locked || l.role === "logo" || l.role === "tag" || l.role === "collar" || l.id === "layer-ai-placket") {
        continue;
      }
      rTot++;
      if (lid === 0) rBody++;
      else if (isPanelOrContrastFabricLayer(lid)) rCon++;
    }
    if (rTot > 0) {
      rowContrastFrac[dy] = rCon / rTot;
      rowBodyFrac[dy] = rBody / rTot;
    }
  }

  // Scan top-down to detect upper yoke / horizontal chest color-block
  let upperContrastRows = 0;
  let lastUpperContrastDy = -1;
  let firstContrastDy = -1;
  let lastContrastDy = -1;
  let totalContrastRows = 0;

  for (let dy = Math.floor(bh * 0.06); dy < Math.floor(bh * 0.85); dy++) {
    if (rowContrastFrac[dy] >= 0.35) {
      totalContrastRows++;
      if (firstContrastDy < 0) firstContrastDy = dy;
      lastContrastDy = dy;
      if (dy <= Math.floor(bh * 0.58)) {
        upperContrastRows++;
        lastUpperContrastDy = dy;
      }
    }
  }

  let lowerBodyRows = 0;
  const lowerStartDy = Math.max(Math.floor(bh * 0.45), lastUpperContrastDy + 1);
  for (let dy = lowerStartDy; dy < Math.floor(bh * 0.92); dy++) {
    if (rowBodyFrac[dy] >= 0.55) lowerBodyRows++;
  }

  const hasUpperYokeBlock =
    upperContrastRows >= Math.max(4, Math.round(bh * 0.08)) &&
    lowerBodyRows >= Math.max(6, Math.round(bh * 0.15));
  const hasChestBandBlock =
    !hasUpperYokeBlock && totalContrastRows >= Math.max(3, Math.round(bh * 0.04));
  const hasColorBlockTorso = hasUpperYokeBlock || hasChestBandBlock;

  let anatomicalCut: GarmentAnatomicalCutHint | undefined;
  if (hasUpperYokeBlock && lastUpperContrastDy > 0) {
    const cutPct = Math.max(14, Math.min(72, Math.round((lastUpperContrastDy / bh) * 100)));
    anatomicalCut = {
      targetRegion: "torso",
      cutShape: "horizontal",
      fromTopPct: cutPct,
      upperColorGroup: "phoi1",
      lowerColorGroup: "chinh",
      reason: `Đo trực tiếp từ Studio Phối Màu: mảng phối cầu vai/ngực kết thúc tại ~${cutPct}% chiều dài thân áo (từ cổ xuống lai).`,
    };
  } else if (hasChestBandBlock && firstContrastDy >= 0 && lastContrastDy >= firstContrastDy) {
    const midPct = Math.max(
      14,
      Math.min(72, Math.round((((firstContrastDy + lastContrastDy) / 2) / bh) * 100))
    );
    anatomicalCut = {
      targetRegion: "torso",
      cutShape: "horizontal",
      fromTopPct: midPct,
      upperColorGroup: "phoi1",
      lowerColorGroup: "chinh",
      reason: `Đo trực tiếp từ Studio Phối Màu: phát hiện dải phối ngang ngực quanh ~${midPct}% chiều dài thân áo.`,
    };
  }

  // Detect vertical side-panel splice along left & right lower torso edges
  let sideTotal = 0;
  let sideContrast = 0;
  const sideY0 = Math.floor(minY + bh * 0.48);
  const sideY1 = Math.min(height - 1, Math.floor(minY + bh * 0.92));
  for (let y = sideY0; y <= sideY1; y++) {
    const rowOff = y * width;
    let rMin = -1;
    let rMax = -1;
    for (let x = minX; x <= maxX; x++) {
      if (fgMask[rowOff + x] >= 40) {
        if (rMin < 0) rMin = x;
        rMax = x;
      }
    }
    if (rMin < 0 || rMax - rMin < 20) continue;
    const band = Math.max(3, Math.round((rMax - rMin) * 0.1));
    for (let x = rMin; x < rMin + band; x++) {
      const lid = layerMap[rowOff + x];
      if (lid >= 0) {
        sideTotal++;
        if (isPanelOrContrastFabricLayer(lid)) sideContrast++;
      }
    }
    for (let x = rMax - band + 1; x <= rMax; x++) {
      const lid = layerMap[rowOff + x];
      if (lid >= 0) {
        sideTotal++;
        if (isPanelOrContrastFabricLayer(lid)) sideContrast++;
      }
    }
  }
  const hasSidePanelSplice =
    !hasUpperYokeBlock && sideTotal > 20 && sideContrast / sideTotal >= 0.48;

  const features: GarmentStructuralFeatures = {
    garmentType,
    collarType,
    hasCollarTrim,
    hasCuffTrim,
    hasContrastSleeve,
    hasSidePanelSplice,
    hasColorBlockTorso,
    hasPlacketContrast,
  };

  const matchInput: MasterMatchInput = {
    garmentType,
    collarType,
    hasColorBlockTorso,
    hasSidePanelSplice,
    hasContrastSleeve,
    hasZipper: hasZipperHint,
    fileNameHint: productCode,
  };

  const primaryRec = recommendMasterPattern(matchInput, MIMIN_MASTER_PATTERNS);
  const rankedMasters = rankMasterPatterns(matchInput, MIMIN_MASTER_PATTERNS);

  // Build layer breakdown & extract Kho Vải codes mapped to chinh / phoi1 / phoi2
  const layerBreakdown: StudioHandoffLayerItem[] = layers.map((l, idx) => {
    const code = assignments[l.id];
    const sw = code && fabricLookup ? fabricLookup(code) : undefined;
    const [r, g, b] = labToRgb(l.originalLab[0], l.originalLab[1], l.originalLab[2]);
    const isTrimOnly =
      l.role === "collar" ||
      l.role === "cuff" ||
      l.id === "layer-ai-shoulder_stripe" ||
      l.role === "logo" ||
      l.role === "tag";

    return {
      id: l.id,
      name: l.name,
      role: l.role,
      areaPct: Math.round((layerPx[idx] / Math.max(1, totalFg)) * 1000) / 10,
      hex: sw?.hex || l.previewColor,
      rgb: [r, g, b],
      fabricCode: sw?.maVT || code,
      fabricName: sw?.tenChuan,
      isTrimOnly,
      locked: l.locked,
    };
  });

  const bodyItem = layerBreakdown[0];
  const contrastFabricItems = layerBreakdown
    .slice(1)
    .filter((item) => !item.locked && !item.isTrimOnly && item.areaPct >= 0.5)
    .sort((a, b) => b.areaPct - a.areaPct);

  const fabricSkuByGroup: Record<FabricColorGroup, string> = {
    chinh: bodyItem?.fabricCode || "",
    phoi1: contrastFabricItems[0]?.fabricCode || "",
    phoi2: contrastFabricItems[1]?.fabricCode || "",
  };

  const sourceEngine =
    semanticPartsMeta && semanticPartsMeta.length > 0 ? "openai-semantic" : "studio-layers";

  return {
    version: 1,
    createdAt: new Date().toISOString(),
    productCode: productCode.trim() || "STUDIO",
    garmentImageDataUrl,
    subjectMode,
    features,
    anatomicalCut,
    recommendedMasterId: primaryRec.pattern.id,
    recommendedReasons: primaryRec.reasons,
    rankedMasters,
    fabricSkuByGroup,
    layerBreakdown,
    sourceEngine,
  };
}

/**
 * Converts a `StudioToPltHandoff` directly into a `GarmentPhotoAnalysisResult` compatible
 * with `/rap-so-do-plt/` — pre-filling master recommendation, piece group assignments,
 * +0.7cm splice cut rules (skipping redundant cuts on pre-spliced masters like ALONG-05),
 * and Kho Vải color clusters.
 */
export function buildPltAnalysisFromStudioHandoff(
  handoff: StudioToPltHandoff,
  templates: PltPatternTemplate[],
  khoVai: KhoVai[],
  activeMasterId?: string | null
): GarmentPhotoAnalysisResult {
  const { features, anatomicalCut, layerBreakdown } = handoff;

  // Build detected color clusters prioritizing non-locked fabric layers
  const fabricLayers = layerBreakdown.filter((l) => !l.locked && l.areaPct >= 0.4);
  const colors: DetectedColorCluster[] = fabricLayers.slice(0, 4).map((item) => {
    const rgb = { r: item.rgb[0], g: item.rgb[1], b: item.rgb[2] };
    const matchedFromSku = item.fabricCode
      ? khoVai.find(
          (v) =>
            v.maVT.toUpperCase() === item.fabricCode?.toUpperCase() ||
            v.tenVT.toUpperCase().includes(item.fabricName?.toUpperCase() || "__NONE__")
        )
      : undefined;
    const matchedKhoVai = matchedFromSku
      ? {
          maVT: matchedFromSku.maVT,
          tenVT: matchedFromSku.tenVT,
          mauSac: matchedFromSku.mauSac || item.fabricName || "",
          tonKho: matchedFromSku.tonKho,
        }
      : matchClusterToKhoVai(rgb, khoVai);

    return {
      rgb,
      hex: item.hex,
      labelVi: item.fabricName || classifyVietnameseColorName(rgb),
      ratioPct: item.areaPct,
      matchedKhoVai,
    };
  });

  // Detect whether the loaded .PLT master already contains pre-spliced color-block panels (e.g. ALONG-05)
  const hasPreSplicedTorsoPanels =
    activeMasterId === "along-05-ao" ||
    templates.filter((t) => t.category === "suon_phoi" || t.category === "phoi_khac").length >= 3;

  const assignments: SuggestedPieceAssignment[] = templates.map((tpl) => {
    const normName = normalizeVi(tpl.pieceName);
    const isTrimPiece = /\b(bo co|bo tay|vien co|day co)\b/.test(normName);

    if (isTrimPiece) {
      return {
        pieceName: tpl.pieceName,
        category: tpl.category,
        group: "phoi1",
        included: false,
        isTrimOnly: true,
        reason: "Bo/viền dệt riêng (tách khỏi bàn vải thân theo Studio Phối Màu).",
      };
    }

    if (tpl.category === "tay") {
      return {
        pieceName: tpl.pieceName,
        category: tpl.category,
        group: features.hasContrastSleeve ? "phoi1" : "chinh",
        included: true,
        reason: features.hasContrastSleeve
          ? "Tay áo dùng vải phối khác màu thân (Studio Phối Màu)."
          : "Tay áo cùng vải thân chính.",
      };
    }

    if (tpl.category === "co_tru") {
      return {
        pieceName: tpl.pieceName,
        category: tpl.category,
        group: features.hasPlacketContrast ? "phoi1" : "chinh",
        included: true,
        reason: features.hasPlacketContrast
          ? "Trụ cổ phối khác màu thân (Studio Phối Màu)."
          : "Trụ cổ cùng màu vải chính.",
      };
    }

    if (tpl.category === "suon_phoi" || tpl.category === "phoi_khac") {
      const keepSplice = features.hasColorBlockTorso || features.hasSidePanelSplice;
      return {
        pieceName: tpl.pieceName,
        category: tpl.category,
        group: "phoi1",
        included: keepSplice,
        reason: keepSplice
          ? "Mảnh phối khớp cấu trúc phối trên áo từ Studio Phối Màu."
          : "Ảnh mẫu không có chi tiết phối mảnh này → tự tắt để tiết kiệm vải.",
      };
    }

    return {
      pieceName: tpl.pieceName,
      category: tpl.category,
      group: tpl.defaultGroup || "chinh",
      included: true,
      reason: "Mảnh vải chính theo cấu trúc áo từ Studio Phối Màu.",
    };
  });

  // Auto-generate +0.7cm splice rules ONLY when master pattern is a whole-body base (not pre-spliced)
  const suggestedSpliceRules: PatternSpliceRule[] = [];
  if (
    anatomicalCut &&
    anatomicalCut.cutShape !== "none" &&
    !hasPreSplicedTorsoPanels
  ) {
    const frontTorsoTpl = templates.find((t) => t.category === "than_truoc");
    if (frontTorsoTpl) {
      suggestedSpliceRules.push(
        mapGarmentCutToPatternRule(
          frontTorsoTpl.samplePiece,
          {
            cutShape: anatomicalCut.cutShape,
            fromTopPct: anatomicalCut.fromTopPct,
            deltaPct: anatomicalCut.deltaPct,
            upperColorGroup: anatomicalCut.upperColorGroup,
            lowerColorGroup: anatomicalCut.lowerColorGroup,
            upperLabel: `${frontTorsoTpl.pieceName} (PHỐI TRÊN)`,
            lowerLabel: `${frontTorsoTpl.pieceName} (THÂN DƯỚI)`,
            seamAllowanceCm: DEFAULT_SPLICE_SEAM_CM,
          },
          "STUDIO-AUTO-CUT-FRONT"
        )
      );
    }
  }

  const matchedMaster =
    MIMIN_MASTER_PATTERNS.find((m) => m.id === handoff.recommendedMasterId) ||
    MIMIN_MASTER_PATTERNS[0];

  const summaryParts = [
    `Nhận từ Studio Phối Màu (${handoff.sourceEngine === "openai-semantic" ? "AI OpenAI Semantic" : "Studio Layers"})`,
    `${features.garmentType} · ${features.collarType}`,
    features.hasColorBlockTorso
      ? `Có phối ngang${anatomicalCut ? ` (~${anatomicalCut.fromTopPct}%)` : ""}`
      : "Thân trơn",
    features.hasContrastSleeve ? "Tay phối khác màu" : "",
    suggestedSpliceRules.length > 0
      ? `Đã tạo ${suggestedSpliceRules.length} đường cắt +0.7cm`
      : hasPreSplicedTorsoPanels
        ? "Dùng sẵn mảnh phối của rập"
        : "",
  ].filter(Boolean);

  return {
    colors,
    assignments,
    suggestedSpliceRules,
    detectedStyle: `${features.garmentType} · ${features.collarType}`,
    garmentFeatures: features,
    anatomicalCut,
    masterRecommendation: {
      pattern: matchedMaster,
      confidence: handoff.rankedMasters[0]?.score ?? 92,
      reasons: handoff.recommendedReasons,
    },
    summary: summaryParts.join(" · "),
    method: handoff.sourceEngine === "openai-semantic" ? "openai-vision" : "local-vision",
  };
}
