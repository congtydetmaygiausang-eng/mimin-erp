export interface ProductColorMedia {
  ten?: string;
  img?: string;
  video?: string;
  hinhAnhChiTiet?: string[];
}

export interface ProductMediaInput {
  id?: string;
  maSP?: string;
  hinhAnh?: string;
  dsMau?: ProductColorMedia[];
}

export interface ResolvedProductMedia {
  coverImage: string;
  initialColorIndex: number;
  initialVideo: string;
  fallbackModelImg: string;
}

const isNonPlaceholderImage = (url?: string): boolean => {
  const clean = (url || "").trim();
  return Boolean(clean && !clean.startsWith("/product-models/"));
};

/**
 * Resolves a single consistent cover image and matching initial color index
 * shared by `ProductLibraryCard` and `ProductDetailModal`, so clicking any
 * product card always opens the exact same photo shown on the card thumbnail.
 */
export function resolveProductDisplayMedia(
  sp: ProductMediaInput | null | undefined
): ResolvedProductMedia {
  if (!sp) {
    return {
      coverImage: "",
      initialColorIndex: 0,
      initialVideo: "",
      fallbackModelImg: "",
    };
  }

  const spCode = (sp.id || sp.maSP || "").trim();
  const fallbackModelImg = spCode ? `/product-models/${spCode}.png` : "";
  const colors = Array.isArray(sp.dsMau) ? sp.dsMau : [];

  const realMainImg = isNonPlaceholderImage(sp.hinhAnh) ? sp.hinhAnh!.trim() : "";
  const firstRealVariantIdx = colors.findIndex((m) => isNonPlaceholderImage(m.img));
  const firstAnyVariantIdx = colors.findIndex((m) => Boolean((m.img || "").trim()));

  const coverImage =
    realMainImg ||
    (firstRealVariantIdx >= 0 ? colors[firstRealVariantIdx].img!.trim() : "") ||
    (sp.hinhAnh || "").trim() ||
    (firstAnyVariantIdx >= 0 ? colors[firstAnyVariantIdx].img!.trim() : "") ||
    fallbackModelImg;

  let initialColorIndex = 0;
  if (colors.length > 0) {
    const exactMatchIdx = coverImage
      ? colors.findIndex((m) => (m.img || "").trim() === coverImage)
      : -1;
    if (exactMatchIdx >= 0) {
      initialColorIndex = exactMatchIdx;
    } else if (firstRealVariantIdx >= 0 && !realMainImg) {
      initialColorIndex = firstRealVariantIdx;
    } else if (firstAnyVariantIdx >= 0 && !realMainImg) {
      initialColorIndex = firstAnyVariantIdx;
    }
  }

  const initialVideo = (colors[initialColorIndex]?.video || "").trim();

  return {
    coverImage,
    initialColorIndex,
    initialVideo,
    fallbackModelImg,
  };
}
