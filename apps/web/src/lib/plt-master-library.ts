/**
 * Thư viện Rập Gốc Chuẩn Xưởng MIMIN (được chọn lọc từ 31 file .PLT thực tế của xưởng)
 * và bộ suy luận logic chọn Rập Gốc tối ưu theo ảnh mẫu upload.
 */

export type MasterPatternGarmentKind = "ao" | "bo";
export type MasterPatternCollarKind = "co_tru" | "co_tron" | "khoa_keo";

export interface MiminMasterPattern {
  id: string;
  shortLabel: string;
  name: string;
  garmentType: MasterPatternGarmentKind;
  collarType: MasterPatternCollarKind;
  supportsColorBlock: boolean;
  supportsSideSplice: boolean;
  /** Thứ hạng tần suất sử dụng thực tế (1 = rập xưởng chạy nhiều nhất) */
  usageRank: number;
  usageCountHint: string;
  sizesLabel: string;
  utilizationPct: number;
  /** Một hoặc nhiều file .PLT nguồn (ghép nối tự động theo thứ tự nếu > 1 file) */
  fileUrls: string[];
  description: string;
}

export const DEFAULT_MASTER_PATTERN_ID = "bo-tru-tmdt-ao";

export const MIMIN_MASTER_PATTERNS: MiminMasterPattern[] = [
  {
    id: "bo-tru-tmdt-ao",
    shortLabel: "Áo Trụ TMĐT (M–3XL)",
    name: "BO-TRU-TMDT-AO (Áo Polo Trụ Chuẩn Xưởng)",
    garmentType: "ao",
    collarType: "co_tru",
    supportsColorBlock: true,
    supportsSideSplice: false,
    usageRank: 1,
    usageCountHint: "Hay dùng nhất (#1 · dòng TRU-TMDT 6/11 rập)",
    sizesLabel: "M, L, XL, 2XL, 3XL (5 size)",
    utilizationPct: 87.35,
    fileUrls: ["/plt-masters/bo-tru-tmdt-ao.plt"],
    description:
      "Rập gốc Áo Cổ Trụ TMĐT dùng nhiều nhất tại xưởng: đủ 5 size M–3XL, chuẩn Thân trước/sau, Tay dọc, Trụ cổ; cắt tách cúp ngang +0.7cm dễ dàng.",
  },
  {
    id: "bo-tru-tmdt-bo",
    shortLabel: "Bộ Trụ TMĐT (L–2XL)",
    name: "BO-TRU-TMDT-AO1 (Bộ Áo Trụ + Quần)",
    garmentType: "bo",
    collarType: "co_tru",
    supportsColorBlock: false,
    supportsSideSplice: false,
    usageRank: 2,
    usageCountHint: "Hay dùng #2 · dòng Bộ Trụ TMĐT",
    sizesLabel: "L, XL, 2XL (Áo + Quần 39 mảnh)",
    utilizationPct: 89.9,
    fileUrls: ["/plt-masters/bo-tru-tmdt-bo.plt"],
    description:
      "Rập Bộ Trụ TMĐT đầy đủ Áo + Quần (Thân quần TT/TS, Lưng quần, Cơi túi, Áo trụ), hiệu suất gốc 89.9%.",
  },
  {
    id: "bo-tron-mau-ao",
    shortLabel: "Áo Cổ Tròn (L–3XL)",
    name: "BO TRON MAU (Áo Thun Cổ Tròn Chuẩn)",
    garmentType: "ao",
    collarType: "co_tron",
    supportsColorBlock: true,
    supportsSideSplice: false,
    usageRank: 3,
    usageCountHint: "Hay dùng #3 · dòng BO TRON MAU 5/11 rập",
    sizesLabel: "L, XL, 2XL, 3XL (4 size)",
    utilizationPct: 87.16,
    fileUrls: ["/plt-masters/bo-tron-mau-ao.plt"],
    description:
      "Rập Áo Cổ Tròn chuẩn xưởng: 4 size L–3XL (Thân trước, Thân sau, Tay, Viền cổ), dùng cho toàn bộ mẫu áo thun cổ tròn trơn hoặc phối.",
  },
  {
    id: "bo-tron-mau-bo",
    shortLabel: "Bộ Cổ Tròn (L–2XL)",
    name: "BO TRON MAU (Bộ Áo Tròn + Quần L–2XL)",
    garmentType: "bo",
    collarType: "co_tron",
    supportsColorBlock: false,
    supportsSideSplice: false,
    usageRank: 4,
    usageCountHint: "Hay dùng #4 · ghép chuẩn Bộ Tròn L–2XL",
    sizesLabel: "L, XL, 2XL (Áo tròn + Quần)",
    utilizationPct: 88.29,
    fileUrls: ["/plt-masters/bo-tron-mau-bo-lxl.plt", "/plt-masters/bo-tron-mau-bo-2xl.plt"],
    description:
      "Bộ Cổ Tròn chuẩn xưởng được ghép đủ L, XL, 2XL (Áo cổ tròn + Quần TT/TS + Lưng + Cơi).",
  },
  {
    id: "along-05-ao",
    shortLabel: "Polo Phối Ngang ALONG-05",
    name: "ALONG-05 (Áo Polo Phối Cúp Ngang · 91.68%)",
    garmentType: "ao",
    collarType: "co_tru",
    supportsColorBlock: true,
    supportsSideSplice: true,
    usageRank: 5,
    usageCountHint: "Rập phối hiệu suất cao nhất (91.68%)",
    sizesLabel: "L, XL, 2XL, 3XL (tỷ lệ 2-3-2-1)",
    utilizationPct: 91.68,
    fileUrls: ["/plt-masters/along-05-ao.plt"],
    description:
      "Rập áo polo đã tách sẵn 8 mảng cắt phối cầu vai/ngực/tay (C, C1, CT1, CT3, CT4, TRU), tối ưu giác 91.68%.",
  },
  {
    id: "tina-11-bo",
    shortLabel: "Bộ Phối Sườn TINA-11",
    name: "TINA-11 (Bộ Áo Quần Có Phối Sườn L–3XL)",
    garmentType: "bo",
    collarType: "co_tru",
    supportsColorBlock: false,
    supportsSideSplice: true,
    usageRank: 6,
    usageCountHint: "Chuẩn hàng bộ phối TINA",
    sizesLabel: "L, XL, 2XL, 3XL (56 mảnh)",
    utilizationPct: 89.97,
    fileUrls: ["/plt-masters/tina-11-bo-l-3xl.plt"],
    description:
      "Rập Bộ thể thao cao cấp TINA-11 có sẵn mảnh phối sườn/quần, thích hợp cho mẫu bộ có phối sọc sườn hoặc nối thân.",
  },
  {
    id: "ping-05-khoakeo",
    shortLabel: "Áo Khóa Kéo PING-05",
    name: "PING-05-KHOAKEO (Áo Polo Cổ Khóa Kéo)",
    garmentType: "ao",
    collarType: "khoa_keo",
    supportsColorBlock: true,
    supportsSideSplice: false,
    usageRank: 7,
    usageCountHint: "Dùng cho mẫu cổ khóa kéo",
    sizesLabel: "XL (mẫu chuẩn khóa kéo)",
    utilizationPct: 65.87,
    fileUrls: ["/plt-masters/ping-05-khoakeo.plt"],
    description:
      "Rập mẫu áo có cổ khóa kéo phối mảng thân/tay (`PING-05-KHOAKEO`).",
  },
];

export interface MasterMatchInput {
  garmentType?: string;
  collarType?: string;
  hasColorBlockTorso?: boolean;
  hasSidePanelSplice?: boolean;
  hasContrastSleeve?: boolean;
  hasZipper?: boolean;
  fileNameHint?: string;
}

export interface MasterRecommendation {
  pattern: MiminMasterPattern;
  confidence: number;
  reasons: string[];
}

function normalizeViText(raw?: string): string {
  return (raw || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .trim();
}

/**
 * Chọn Rập Gốc phù hợp nhất một cách xác định (deterministic) từ kết quả nhận diện ảnh mẫu.
 */
export function recommendMasterPattern(
  input: MasterMatchInput,
  catalog: MiminMasterPattern[] = MIMIN_MASTER_PATTERNS
): MasterRecommendation {
  const byId = new Map(catalog.map((m) => [m.id, m]));
  const garment = normalizeViText(input.garmentType);
  const collar = normalizeViText(input.collarType);
  const hint = normalizeViText(input.fileNameHint);

  const isZip =
    Boolean(input.hasZipper) ||
    collar.includes("khoa keo") ||
    collar.includes("zip") ||
    hint.includes("khoa") ||
    hint.includes("zip");

  const isBo =
    /\b(bo|quan|set)\b/.test(garment) ||
    garment.includes("bo / quan") ||
    (!garment && /\b(bo|quan|set)\b/.test(hint));

  const isTron =
    collar.includes("tron") ||
    collar.includes("crew") ||
    collar.includes("round") ||
    (!collar && /\b(co tron|tron|t-shirt|tee)\b/.test(hint));

  const findOrDefault = (id: string): MiminMasterPattern =>
    byId.get(id) || byId.get(DEFAULT_MASTER_PATTERN_ID) || catalog[0];

  if (isZip) {
    return {
      pattern: findOrDefault("ping-05-khoakeo"),
      confidence: 92,
      reasons: [
        "Nhận diện mẫu áo có cổ khóa kéo → Tự chọn rập PING-05-KHOAKEO.",
      ],
    };
  }

  if (isBo) {
    if (isTron) {
      return {
        pattern: findOrDefault("bo-tron-mau-bo"),
        confidence: 90,
        reasons: [
          "Ảnh mẫu là HÀNG BỘ (Áo + Quần) và cổ áo là CỔ TRÒN.",
          "Khớp thẳng rập chuẩn BO TRON MAU (Bộ L–2XL) của xưởng.",
        ],
      };
    }
    if (input.hasSidePanelSplice && byId.has("tina-11-bo")) {
      return {
        pattern: findOrDefault("tina-11-bo"),
        confidence: 88,
        reasons: [
          "Ảnh mẫu là HÀNG BỘ có chi tiết phối sườn/nẹp thân.",
          "Chọn rập TINA-11 (L–3XL) có sẵn mảng phối đồng bộ Áo + Quần.",
        ],
      };
    }
    return {
      pattern: findOrDefault("bo-tru-tmdt-bo"),
      confidence: 94,
      reasons: [
        "Ảnh mẫu là HÀNG BỘ CỔ TRỤ (Áo Polo + Quần).",
        "Chọn rập hay dùng nhất cho hàng bộ: BO-TRU-TMDT-AO1 (L–2XL · 89.9%).",
      ],
    };
  }

  if (isTron) {
    return {
      pattern: findOrDefault("bo-tron-mau-ao"),
      confidence: 91,
      reasons: [
        "Ảnh mẫu là ÁO LẺ CỔ TRÒN.",
        "Tự chọn rập chuẩn BO TRON MAU Áo (L–3XL · 87.16%) của xưởng.",
      ],
    };
  }

  if (input.hasColorBlockTorso && byId.has("along-05-ao")) {
    return {
      pattern: findOrDefault("along-05-ao"),
      confidence: 89,
      reasons: [
        "Áo Polo Cổ Trụ có phối cắt mảng ngang ngực/cầu vai.",
        "Ưu tiên rập phối ALONG-05 (91.68%) hoặc có thể bấm về Áo Trụ TMĐT để tự cắt +0.7cm theo ý.",
      ],
    };
  }

  return {
    pattern: findOrDefault(DEFAULT_MASTER_PATTERN_ID),
    confidence: 95,
    reasons: [
      "Ảnh mẫu là Áo Polo Cổ Trụ (đồng màu hoặc phối tay/bo cổ/trụ).",
      "Tự chọn Rập Gốc #1 hay dùng nhất của xưởng: BO-TRU-TMDT-AO (5 size M–3XL).",
    ],
  };
}
