import {
  buildAccessoryProductImageDataUrl,
  isGenericFabricSwatchUrl,
  parseAccessoryNote,
  type KhoAccessoryItem,
} from "../../app/(main)/kho-phu-lieu/accessory-utils";

export type PhuLieuCategoryKind =
  | "tag"
  | "collar"
  | "button"
  | "packaging"
  | "paper"
  | "elastic"
  | "other";

/**
 * Classifies an accessory/material item into a semantic icon category based on
 * its name, warehouse category (`loai`), and section (`apDungCho`).
 */
export function resolvePhuLieuCategoryKind(params: {
  ten?: string;
  loai?: string;
  apDungCho?: "ao" | "quan" | "chung";
}): PhuLieuCategoryKind {
  const combined = `${params.loai || ""} ${params.ten || ""}`.toLowerCase();

  if (
    combined.includes("thẻ bài") ||
    combined.includes("the bai") ||
    combined.includes("nhãn") ||
    combined.includes("nhan") ||
    combined.includes("size") ||
    combined.includes("mác") ||
    combined.includes("mac") ||
    combined.includes("tem") ||
    combined.includes("dây xỏ") ||
    combined.includes("day xo")
  ) {
    return "tag";
  }

  if (combined.includes("bao") || combined.includes("túi") || combined.includes("tui")) {
    return "packaging";
  }

  if (combined.includes("giấy") || combined.includes("giay") || combined.includes("bìa")) {
    return "paper";
  }

  if (combined.includes("bo cổ") || combined.includes("bo co") || /\bbo\b/.test(combined)) {
    return "collar";
  }

  if (combined.includes("nút") || combined.includes("nut") || combined.includes("khuy") || combined.includes("bấm")) {
    return "button";
  }

  if (
    combined.includes("thun") ||
    combined.includes("kéo") ||
    combined.includes("keo") ||
    combined.includes("dây") ||
    combined.includes("chỉ") ||
    params.apDungCho === "quan"
  ) {
    return "elastic";
  }

  return "other";
}

export interface ResolvedPhuLieuVisual {
  categoryKind: PhuLieuCategoryKind;
  realPhotoUrl: string;
  previewImageUrl: string;
  isRealPhoto: boolean;
}

/**
 * Normalizes cached Kho Phụ Liệu image map keys to uppercase trimmed SKUs,
 * dropping empty strings and generic legacy fabric swatch URLs.
 */
export function normalizeAccessoryImagesMap(
  raw?: Record<string, string> | null
): Record<string, string> {
  if (!raw || typeof raw !== "object") return {};
  const out: Record<string, string> = {};
  for (const [key, val] of Object.entries(raw)) {
    const cleanKey = (key || "").trim().toUpperCase();
    const cleanVal = typeof val === "string" ? val.trim() : "";
    if (cleanKey && cleanVal && !isGenericFabricSwatchUrl(cleanVal)) {
      out[cleanKey] = cleanVal;
    }
  }
  return out;
}

/**
 * Resolves the live accessory photo from Kho Phụ Liệu (hydrated Supabase notes,
 * cached `hinhAnh`, or `ghiChu`), falling back to a generated product card URL
 * for the preview modal while flagging `isRealPhoto: false`.
 */
export function resolvePhuLieuVisual(params: {
  maPL?: string;
  tenPL?: string;
  apDungCho?: "ao" | "quan" | "chung";
  matchedKho?: KhoAccessoryItem;
  hydratedImages?: Record<string, string>;
}): ResolvedPhuLieuVisual {
  const rawSku = (params.maPL || "").trim();
  const skuKey = rawSku.toUpperCase();
  const matched = params.matchedKho;
  const matchedRawSku = (matched?.maVT || "").trim();
  const matchedUpperSku = matchedRawSku.toUpperCase();

  const candidates = [
    skuKey ? params.hydratedImages?.[skuKey] : "",
    rawSku ? params.hydratedImages?.[rawSku] : "",
    matchedUpperSku ? params.hydratedImages?.[matchedUpperSku] : "",
    matchedRawSku ? params.hydratedImages?.[matchedRawSku] : "",
    matched?.hinhAnh || "",
    parseAccessoryNote(matched?.ghiChu).imageUrl,
  ];

  let realPhotoUrl = "";
  for (const raw of candidates) {
    const clean = typeof raw === "string" ? raw.trim() : "";
    if (clean && !isGenericFabricSwatchUrl(clean)) {
      realPhotoUrl = clean;
      break;
    }
  }

  const categoryKind = resolvePhuLieuCategoryKind({
    ten: matched?.tenVT || params.tenPL,
    loai: matched?.loai,
    apDungCho: params.apDungCho,
  });

  const previewImageUrl =
    realPhotoUrl ||
    buildAccessoryProductImageDataUrl({
      maVT: matched?.maVT || params.maPL || "PL",
      tenVT: matched?.tenVT || params.tenPL || params.maPL || "Nguyên phụ liệu",
      loai:
        matched?.loai ||
        (params.apDungCho === "chung"
          ? "Đóng gói & Chung"
          : params.apDungCho === "quan"
            ? "Vật tư Quần"
            : "Vật tư Áo"),
      mauSac: matched?.mauSac,
    });

  return {
    categoryKind,
    realPhotoUrl,
    previewImageUrl,
    isRealPhoto: Boolean(realPhotoUrl),
  };
}
