import type { KhoVai } from "./data/real-data";
import type { GarmentPhotoAnalysisResult } from "./garment-photo-analyzer";
import {
  splitPieceWithSeamAllowance,
  type FabricColorGroup,
  type NestingPieceInput,
  type PatternSpliceRule,
  type PltParsedFile,
  type PltPiece,
} from "./plt-pattern-engine";

export type PltPieceConfigState = {
  enabled: boolean;
  group: FabricColorGroup;
  multiplier: number;
};

export type TableMixRuleMode =
  | "flexible-bucket"
  | "merge-by-sku"
  | "merge-chinh-phoi"
  | "single-all-models";

export type BucketTargetKey =
  | "chinh"
  | "phoi1"
  | "phoi2"
  | "free1"
  | "free2"
  | "self";

export interface PltModelSlot {
  id: string;
  productCode: string;
  fileNames: string[];
  masterId: string | null;
  parsed: PltParsedFile;
  sizeQuantities: Record<string, number>;
  pieceConfigs: Record<string, PltPieceConfigState>;
  spliceRules: PatternSpliceRule[];
  skuByGroup: Record<FabricColorGroup, string>;
  targetTableByGroup: Record<FabricColorGroup, BucketTargetKey>;
  photoDataUrl?: string;
  photoFileName?: string;
  photoAnalysis?: GarmentPhotoAnalysisResult | null;
}

export interface BucketBatchOverride {
  mode: "auto" | "manual";
  multiplier: number;
}

export interface PlannedMarkerBucketJob {
  bucketKey: string;
  bucketLabel: string;
  groupKey: FabricColorGroup;
  fabricSku?: string;
  markerPrefix: string;
  mode: "auto" | "manual";
  manualMultiplier: number;
  totalSpInMarker: number;
  baseProductSp: { productCode: string; spCount: number }[];
  items: NestingPieceInput[];
}

export const FLEXIBLE_BUCKET_META: Record<
  Exclude<BucketTargetKey, "self">,
  { label: string; shortTag: string; colorGroup: FabricColorGroup; markerSuffix: string }
> = {
  chinh: {
    label: "Bàn 1 · Vải Chính chung",
    shortTag: "Bàn 1 (Chính)",
    colorGroup: "chinh",
    markerSuffix: "CHINH",
  },
  phoi1: {
    label: "Bàn 2 · Vải Phối 1 chung",
    shortTag: "Bàn 2 (Phối 1)",
    colorGroup: "phoi1",
    markerSuffix: "PHOI-1",
  },
  phoi2: {
    label: "Bàn 3 · Vải Phối 2 chung",
    shortTag: "Bàn 3 (Phối 2)",
    colorGroup: "phoi2",
    markerSuffix: "PHOI-2",
  },
  free1: {
    label: "Bàn 4 · Ghép Tự Do #4",
    shortTag: "Bàn 4 (Tự do)",
    colorGroup: "phoi1",
    markerSuffix: "TU-DO-4",
  },
  free2: {
    label: "Bàn 5 · Ghép Tự Do #5",
    shortTag: "Bàn 5 (Tự do)",
    colorGroup: "phoi2",
    markerSuffix: "TU-DO-5",
  },
};

const SOURCE_GROUP_NAMES: Record<FabricColorGroup, string> = {
  chinh: "Chính",
  phoi1: "Phối 1",
  phoi2: "Phối 2",
};

const MODEL_COLORS: { fill: string; text: string; badge: string }[] = [
  { fill: "#0d9488", text: "#ffffff", badge: "bg-teal-600 text-white" },
  { fill: "#d97706", text: "#ffffff", badge: "bg-amber-600 text-white" },
  { fill: "#7c3aed", text: "#ffffff", badge: "bg-violet-600 text-white" },
  { fill: "#2563eb", text: "#ffffff", badge: "bg-blue-600 text-white" },
  { fill: "#db2777", text: "#ffffff", badge: "bg-pink-600 text-white" },
  { fill: "#059669", text: "#ffffff", badge: "bg-emerald-600 text-white" },
];

/** Sinh màu dễ phân biệt theo từng Mã SP khi bật chế độ tô màu "Theo Mã SP" */
export function getModelColorStyle(
  productCode: string,
  orderedCodes?: string[]
): { fill: string; text: string; badge: string } {
  const clean = (productCode || "MA-1").trim().toUpperCase();
  if (orderedCodes && orderedCodes.length > 0) {
    const idx = orderedCodes.findIndex((c) => c.trim().toUpperCase() === clean);
    if (idx >= 0) return MODEL_COLORS[idx % MODEL_COLORS.length];
  }
  let hash = 0;
  for (let i = 0; i < clean.length; i++) hash = (hash * 31 + clean.charCodeAt(i)) & 0xffff;
  return MODEL_COLORS[hash % MODEL_COLORS.length];
}

/** Rút gọn mã SP mặc định sạch từ header .PLT hoặc tên file (cho phép user sửa lại tự do) */
export function deriveDefaultProductCode(
  parsed: PltParsedFile,
  existingCodes: string[]
): string {
  const rawBase =
    (parsed.header.markerName || parsed.header.fileName || "MA")
      .replace(/\.plt$/i, "")
      .replace(/^MK:/i, "")
      .replace(/\s+/g, "-")
      .replace(/[^A-Za-z0-9-_]/g, "")
      .slice(0, 14) || "MA";
  const used = new Set(existingCodes.map((c) => c.trim().toUpperCase()));
  if (!used.has(rawBase.toUpperCase())) return rawBase;
  for (let i = 2; i <= 99; i++) {
    const cand = `${rawBase.slice(0, 11)}-${i}`;
    if (!used.has(cand.toUpperCase())) return cand;
  }
  return `${rawBase}-${existingCodes.length + 1}`;
}

export function getModelSlotTotalSp(slot: PltModelSlot): number {
  return Object.values(slot.sizeQuantities).reduce(
    (sum, q) => sum + Math.max(0, Math.round(Number(q) || 0)),
    0
  );
}

/** Gắn productCode & id duy nhất theo slot để nhận biết rõ mảnh thuộc mã nào trên sơ đồ và file .PLT */
export function tagPieceWithProductCode(
  piece: PltPiece,
  slotId: string,
  productCode: string
): PltPiece {
  const cleanCode = (productCode || slotId).trim();
  return {
    ...piece,
    id: piece.id.startsWith(`${slotId}-`) ? piece.id : `${slotId}-${piece.id}`,
    productCode: cleanCode,
  };
}

/**
 * Gom mảnh từ nhiều mẫu SP (ModelSlots) vào các bàn giác linh hoạt:
 * - Hỗ trợ mỗi mã có tỷ lệ size riêng
 * - Hỗ trợ trộn Chính ↔ Phối không cố định (chọn đích bàn tự do hoặc tự gom theo Mã Vải Kho)
 * - Hỗ trợ bội số chạy riêng cho từng bàn (VD Chính ×4, Phối ×2 hoặc Auto độc lập)
 */
export function buildFlexibleMarkerJobs(params: {
  slots: PltModelSlot[];
  mixMode: TableMixRuleMode;
  khoVai: KhoVai[];
  fallbackSkuByGroup?: Record<FabricColorGroup, string>;
  tableBatchMode: "auto" | "manual";
  manualMultiplier: number;
  bucketBatchOverrides?: Record<string, BucketBatchOverride>;
}): PlannedMarkerBucketJob[] {
  const {
    slots,
    mixMode,
    khoVai,
    fallbackSkuByGroup,
    tableBatchMode,
    manualMultiplier,
    bucketBatchOverrides,
  } = params;

  type AccumBucket = {
    bucketKey: string;
    bucketLabel: string;
    groupKey: FabricColorGroup;
    markerSuffix: string;
    skusSeen: Set<string>;
    roleTagsSeen: Set<string>;
    spByProductSize: Map<string, { productCode: string; qty: number }>;
    items: NestingPieceInput[];
  };

  const buckets = new Map<string, AccumBucket>();

  const ensureBucket = (
    bucketKey: string,
    bucketLabel: string,
    groupKey: FabricColorGroup,
    markerSuffix: string
  ): AccumBucket => {
    let b = buckets.get(bucketKey);
    if (!b) {
      b = {
        bucketKey,
        bucketLabel,
        groupKey,
        markerSuffix,
        skusSeen: new Set(),
        roleTagsSeen: new Set(),
        spByProductSize: new Map(),
        items: [],
      };
      buckets.set(bucketKey, b);
    }
    return b;
  };

  const pushPieceToBucket = (
    slot: PltModelSlot,
    sourceGroup: FabricColorGroup,
    size: string,
    sizeQty: number,
    piece: PltPiece,
    quantity: number
  ) => {
    const cleanCode = (slot.productCode || slot.id).trim();
    const rawSku = (
      slot.skuByGroup[sourceGroup] ||
      (slot.id === slots[0]?.id ? fallbackSkuByGroup?.[sourceGroup] : "") ||
      ""
    ).trim();

    let bucketKey: string;
    let bucketLabel: string;
    let groupKey: FabricColorGroup = sourceGroup;
    let markerSuffix: string;

    if (mixMode === "single-all-models") {
      bucketKey = "ALL:SINGLE";
      bucketLabel = "1 Bàn Chung Tất Cả Mẫu";
      groupKey = "chinh";
      markerSuffix = "ALL-MAU";
    } else if (mixMode === "merge-chinh-phoi") {
      if (sourceGroup === "chinh") {
        bucketKey = "BUCKET:chinh";
        bucketLabel = "Bàn Chính Chung Tất Cả Mẫu";
        groupKey = "chinh";
        markerSuffix = "CHINH-ALL";
      } else {
        bucketKey = "BUCKET:phoi1";
        bucketLabel = "Bàn Phối Chung Tất Cả Mẫu";
        groupKey = "phoi1";
        markerSuffix = "PHOI-ALL";
      }
    } else if (mixMode === "merge-by-sku" && rawSku) {
      bucketKey = `SKU:${rawSku}`;
      const vaiObj = khoVai.find((v) => v.maVT === rawSku);
      const vaiColor = vaiObj ? vaiObj.mauSac || vaiObj.tenVT : "";
      bucketLabel = `Bàn Vải ${rawSku}${vaiColor ? ` · ${vaiColor}` : ""}`;
      markerSuffix = rawSku.replace(/[^A-Za-z0-9-_]/g, "");
    } else {
      const target = slot.targetTableByGroup[sourceGroup] || sourceGroup;
      if (target === "self") {
        bucketKey = `SELF:${slot.id}:${sourceGroup}`;
        bucketLabel = `Bàn Riêng ${cleanCode} · ${SOURCE_GROUP_NAMES[sourceGroup]}`;
        markerSuffix = `${cleanCode}-${sourceGroup === "chinh" ? "CHINH" : sourceGroup === "phoi1" ? "PHOI1" : "PHOI2"}`;
      } else {
        const meta = FLEXIBLE_BUCKET_META[target];
        bucketKey = `BUCKET:${target}`;
        bucketLabel = meta.label;
        groupKey = meta.colorGroup;
        markerSuffix = meta.markerSuffix;
      }
    }

    const bucket = ensureBucket(bucketKey, bucketLabel, groupKey, markerSuffix);
    if (rawSku) bucket.skusSeen.add(rawSku);
    bucket.roleTagsSeen.add(`${cleanCode} (${SOURCE_GROUP_NAMES[sourceGroup]})`);
    bucket.spByProductSize.set(`${slot.id}::${size}`, {
      productCode: cleanCode,
      qty: sizeQty,
    });
    bucket.items.push({
      templatePiece: tagPieceWithProductCode(piece, slot.id, cleanCode),
      quantity,
      colorGroup: groupKey,
    });
  };

  for (const slot of slots) {
    for (const tpl of slot.parsed.templates) {
      const cfg = slot.pieceConfigs[tpl.pieceName];
      if (cfg && !cfg.enabled) continue;
      const mult = Math.max(1, cfg?.multiplier || tpl.defaultMultiplier || 1);
      const rule = slot.spliceRules.find((r) => r.targetPieceName === tpl.pieceName);

      for (const [sz, qtyRaw] of Object.entries(slot.sizeQuantities)) {
        const qty = Math.max(0, Math.round(Number(qtyRaw) || 0));
        if (qty <= 0) continue;
        const basePiece = tpl.piecesBySize[sz];
        if (!basePiece) continue;

        if (rule) {
          const { partA, partB } = splitPieceWithSeamAllowance(basePiece, rule);
          if (partA) {
            pushPieceToBucket(slot, rule.partAGroup, sz, qty, partA, qty * mult);
          }
          if (partB) {
            pushPieceToBucket(slot, rule.partBGroup, sz, qty, partB, qty * mult);
          }
        } else {
          const sourceGroup = cfg?.group || tpl.defaultGroup;
          pushPieceToBucket(slot, sourceGroup, sz, qty, basePiece, qty * mult);
        }
      }
    }
  }

  const jobs: PlannedMarkerBucketJob[] = [];
  for (const bucket of buckets.values()) {
    if (bucket.items.length === 0) continue;

    // Tính tổng SP thực tế góp vào bàn này theo từng Mã SP
    const spMap = new Map<string, number>();
    for (const { productCode, qty } of bucket.spByProductSize.values()) {
      spMap.set(productCode, (spMap.get(productCode) || 0) + qty);
    }
    const baseProductSp = Array.from(spMap.entries()).map(([productCode, spCount]) => ({
      productCode,
      spCount,
    }));
    const totalSp = Math.max(
      1,
      baseProductSp.reduce((s, p) => s + p.spCount, 0)
    );

    const uniqueSkus = Array.from(bucket.skusSeen);
    const fabricSku = uniqueSkus.length === 1 ? uniqueSkus[0] : undefined;
    const titlePrefix =
      baseProductSp.length > 1
        ? baseProductSp.map((p) => p.productCode).join("+")
        : baseProductSp[0]?.productCode || "MIMIN-AUTO";
    const cleanTitle = titlePrefix.replace(/\s+/g, "-").slice(0, 32);
    const skuTag = fabricSku ? `-${fabricSku}` : "";
    const markerPrefix = `MK:${cleanTitle}-${bucket.markerSuffix}${skuTag}`;

    const roleList = Array.from(bucket.roleTagsSeen);
    const displayLabel =
      roleList.length > 1
        ? `${bucket.bucketLabel} · Trộn: ${roleList.join(" + ")}`
        : slots.length > 1
          ? `${bucket.bucketLabel} · ${roleList[0] || ""}`
          : bucket.bucketLabel;

    const override = bucketBatchOverrides?.[bucket.bucketKey];
    const mode = override?.mode || tableBatchMode;
    const batchMult = Math.max(1, Math.min(6, override?.multiplier || manualMultiplier));

    jobs.push({
      bucketKey: bucket.bucketKey,
      bucketLabel: displayLabel,
      groupKey: bucket.groupKey,
      fabricSku,
      markerPrefix,
      mode,
      manualMultiplier: batchMult,
      totalSpInMarker: totalSp,
      baseProductSp,
      items: bucket.items,
    });
  }

  return jobs;
}
