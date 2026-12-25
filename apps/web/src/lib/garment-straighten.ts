// ============ STAGE 0: GARMENT STRAIGHTEN / VIRTUAL TRY-OFF HELPERS ============
// Pure client/server-safe types, prompt builder, input validation & provider routing
// for turning on-model or wrinkled photos into clean straight Studio product shots
// before running background removal & Kho Vải layer segmentation.

export type GarmentStraightenStyle =
  | "ghost_mannequin"
  | "hanger_studio"
  | "flatlay";

export type GarmentStraightenSubject = "upper" | "lower" | "both";

export type GarmentStraightenProvider =
  | "worker"
  | "gemini"
  | "fal_kontext"
  | "openai";

export interface GarmentStraightenStyleOption {
  key: GarmentStraightenStyle;
  label: string;
  badge: string;
  description: string;
}

export interface GarmentStraightenRequest {
  imageBase64: string;
  mimeType?: string;
  style?: GarmentStraightenStyle;
  subject?: GarmentStraightenSubject;
  extraNote?: string;
}

export interface GarmentStraightenResponse {
  ok: boolean;
  imageDataUrl?: string;
  transparentBg?: boolean;
  provider?: GarmentStraightenProvider;
  model?: string;
  durationMs?: number;
  error?: string;
  hint?: string;
}

export interface StraightenProviderPlanEntry {
  provider: GarmentStraightenProvider;
  label: string;
}

const MAX_BASE64_LENGTH = 12_000_000;
const MAX_EXTRA_NOTE_LENGTH = 240;

export const GARMENT_STRAIGHTEN_STYLE_OPTIONS: readonly GarmentStraightenStyleOption[] = [
  {
    key: "ghost_mannequin",
    label: "Ghost Mannequin (Form 3D không móc)",
    badge: "Khuyên dùng phối màu",
    description:
      "Áo dựng đứng chính diện, thấy gọn cổ trong & mạc cổ, không vướng móc treo, tách nền sạch 100%.",
  },
  {
    key: "hanger_studio",
    label: "Treo móc Studio",
    badge: "Chuẩn ảnh gửi khách",
    description:
      "Treo thẳng đối xứng trên móc đen tối giản + nền xám studio chuẩn ảnh bán hàng gửi khách.",
  },
  {
    key: "flatlay",
    label: "Flatlay trải phẳng",
    badge: "Chuẩn rập phẳng",
    description:
      "Trải phẳng vuông vắn chính diện để đối chiếu vị trí sọc, bo tay, bo cổ và tỷ lệ rập.",
  },
];

export function normalizeStraightenStyle(value: unknown): GarmentStraightenStyle {
  if (value === "hanger_studio" || value === "flatlay" || value === "ghost_mannequin") {
    return value;
  }
  return "ghost_mannequin";
}

export function normalizeStraightenSubject(value: unknown): GarmentStraightenSubject {
  if (value === "lower" || value === "both" || value === "upper") {
    return value;
  }
  return "upper";
}

export function sanitizeStraightenNote(note: unknown): string {
  if (typeof note !== "string") return "";
  return note.replace(/\s+/g, " ").trim().slice(0, MAX_EXTRA_NOTE_LENGTH);
}

export function stripImageDataUrl(
  input: string,
  fallbackMime = "image/jpeg"
): { base64: string; mimeType: string } {
  if (typeof input !== "string" || input.trim().length === 0) {
    throw new Error("Thiếu dữ liệu ảnh đầu vào (imageBase64).");
  }

  const trimmed = input.trim();
  let mimeType = fallbackMime.trim().toLowerCase() || "image/jpeg";
  let base64 = trimmed;

  const dataUrlMatch = /^data:([^;,]+);base64,([\s\S]+)$/i.exec(trimmed);
  if (dataUrlMatch) {
    mimeType = dataUrlMatch[1].trim().toLowerCase();
    base64 = dataUrlMatch[2].replace(/\s+/g, "");
  } else {
    base64 = trimmed.replace(/\s+/g, "");
  }

  if (!mimeType.startsWith("image/")) {
    throw new Error(`Định dạng ảnh không hợp lệ (${mimeType}). Chỉ hỗ trợ PNG/JPEG/WEBP.`);
  }
  if (base64.length === 0) {
    throw new Error("Dữ liệu base64 của ảnh rỗng.");
  }
  if (base64.length > MAX_BASE64_LENGTH) {
    throw new Error("Ảnh quá lớn (vượt quá ~9MB sau mã hóa). Vui lòng nén nhỏ ảnh trước khi gửi.");
  }

  return { base64, mimeType };
}

export function shouldRequestTransparentBackground(
  style: GarmentStraightenStyle
): boolean {
  return style === "ghost_mannequin" || style === "flatlay";
}

export type OpenAiImageEditSize = "1024x1536" | "1536x1024" | "1024x1024";

export function resolveOpenAiEditSize(
  width?: unknown,
  height?: unknown
): OpenAiImageEditSize {
  const w = typeof width === "number" && Number.isFinite(width) && width > 0 ? width : 0;
  const h = typeof height === "number" && Number.isFinite(height) && height > 0 ? height : 0;
  if (w > 0 && h > 0) {
    if (h > w * 1.15) return "1024x1536";
    if (w > h * 1.15) return "1536x1024";
  }
  return "1024x1024";
}

export function buildGarmentStraightenPrompt(
  style: GarmentStraightenStyle,
  subject: GarmentStraightenSubject,
  extraNote?: string,
  options?: { transparentBg?: boolean }
): string {
  const subjectClause =
    subject === "lower"
      ? "Create a standalone commercial e-commerce apparel catalog photograph displaying ONLY the lower garment (pants, shorts, or trousers) from the reference photo as an isolated garment-only studio packshot, with no person and no upper-body garments in the frame."
      : subject === "both"
        ? "Create a standalone commercial e-commerce apparel catalog photograph displaying ONLY the matching garment set (upper garment neatly positioned above the lower garment) from the reference photo as an isolated garment-only studio packshot, with no person in the frame."
        : "Create a standalone commercial e-commerce apparel catalog photograph displaying ONLY the upper garment (shirt, polo, or t-shirt) from the reference photo as an isolated garment-only studio packshot, with no person and no lower-body garments in the frame.";

  const styleClause =
    style === "hanger_studio"
      ? "Present the garment hanging straight, dead-center, and perfectly symmetrical front-facing on a clean minimalist matte-black clothes hanger attached to a subtle neutral studio rail (exact high-end commercial apparel catalog style). Zero body tilt, sleeves balanced evenly on both sides, hem crisp and straight."
      : style === "flatlay"
        ? "Present the garment as a strict top-down neatly pressed studio flat-lay photograph, perfectly symmetrical, dead-center, smoothed out with zero deep wrinkles, sleeves neatly angled symmetrically, straight hem and crisp collar edges."
        : "Present the garment as a perfectly symmetrical, upright, front-facing 3D invisible ghost mannequin product photograph. Reconstruct the inner back neckband and woven neck label area naturally as seen on an invisible form — NO hanger, NO rail, NO mannequin stand, NO floating plastic neck. Sleeves balanced symmetrically, torso straight and smoothly steamed with only very gentle natural fabric contour.";

  const lockClause =
    "STRICT DETAIL-LOCK (ZERO HALLUCINATION): Preserve 100% of the exact original garment design without adding, removing, renaming, or distorting any detail. Keep the exact original base fabric color, exact number/thickness/spacing/angle/color of stripes or panels, exact collar rib shape and color, exact sleeve cuff shape and color, exact shoulder taping, exact placket and buttons, exact pockets, exact seams and stitching, and exact printed/embroidered logos, graphics, typography, and neck/chest labels.";

  const studioClause = options?.transparentBg
    ? "BACKGROUND & LIGHTING: Place the garment centered with ~12% clean margin on all four sides on a 100% pure transparent background (alpha = 0, no studio backdrop, no floor, no drop shadow). Use soft, even, shadowless commercial studio lighting with crisp sharp opaque edges along the entire garment silhouette. Keep all garment fabric, stripes, collar, and cuffs 100% solid opaque. No props, no text overlays, no watermarks, no borders."
    : "BACKGROUND & LIGHTING: Place the garment centered with ~12% clean margin on all four sides against a solid, uniform, flat light-neutral studio grey background (#E5E7EB). Use soft, even, shadowless commercial studio lighting with crisp sharp edges along the entire garment silhouette. No harsh cast shadows, no props, no text overlays, no watermarks, no borders.";

  const cleanNote = sanitizeStraightenNote(extraNote);
  const noteClause = cleanNote
    ? `Additional user detail-lock instruction: ${cleanNote}`
    : "";

  return [
    "You are an expert commercial apparel studio retoucher performing Virtual Try-Off (Model-to-Garment normalization).",
    subjectClause,
    styleClause,
    lockClause,
    studioClause,
    noteClause,
  ]
    .filter(Boolean)
    .join(" ");
}

function isValidHttpUrl(value: string | undefined): boolean {
  if (!value) return false;
  const trimmed = value.trim();
  return /^https?:\/\/[^\s/]+/i.test(trimmed);
}

export function collectGeminiApiKeys(
  env: Record<string, string | undefined>
): string[] {
  return Array.from(
    new Set(
      [env.GEMINI_API_KEY, env.GOOGLE_GENERATIVE_AI_API_KEY, env.GOOGLE_API_KEY]
        .map((k) => k?.trim())
        .filter((k): k is string => Boolean(k))
    )
  );
}

export function resolveOpenAiImageModels(
  env: Record<string, string | undefined>
): string[] {
  return Array.from(
    new Set(
      [
        env.OPENAI_STRAIGHTEN_IMAGE_MODEL,
        "gpt-image-2.6-sunburst",
        "gpt-image-2.6-flare",
        "gpt-image-1.5",
        "gpt-image-1",
        "gpt-image-1-mini",
      ]
        .map((m) => m?.trim())
        .filter((m): m is string => Boolean(m))
    )
  );
}

export function resolveGeminiImageModels(
  env: Record<string, string | undefined>
): string[] {
  return Array.from(
    new Set(
      [
        env.GEMINI_STRAIGHTEN_IMAGE_MODEL,
        "gemini-2.5-flash-image",
        "gemini-3-pro-image-preview",
        "gemini-2.5-flash-image-preview",
        "gemini-2.0-flash-exp-image-generation",
      ]
        .map((m) => m?.trim())
        .filter((m): m is string => Boolean(m))
    )
  );
}

export function parseProviderErrorMessage(rawText: string): {
  message: string;
  code?: string;
} {
  const cleanText = rawText.replace(/\s+/g, " ").trim();
  if (!cleanText) return { message: "" };

  try {
    const parsed: unknown = JSON.parse(cleanText);
    if (parsed && typeof parsed === "object") {
      const obj = parsed as {
        error?: { message?: unknown; code?: unknown; type?: unknown };
        message?: unknown;
        detail?: unknown;
      };
      const rawMsg =
        typeof obj.error?.message === "string"
          ? obj.error.message
          : typeof obj.message === "string"
            ? obj.message
            : typeof obj.detail === "string"
              ? obj.detail
              : "";
      const rawCode =
        typeof obj.error?.code === "string"
          ? obj.error.code
          : typeof obj.error?.type === "string"
            ? obj.error.type
            : undefined;
      if (rawMsg) {
        return {
          message: rawMsg.replace(/\s+/g, " ").trim().slice(0, 220),
          code: rawCode?.trim() || undefined,
        };
      }
    }
  } catch {
    // Plain-text error body; fall through
  }

  return { message: cleanText.slice(0, 220) };
}

const FATAL_OPENAI_CODES = new Set([
  "invalid_api_key",
  "insufficient_quota",
  "billing_hard_limit_reached",
  "moderation_blocked",
  "content_policy_violation",
]);

export function classifyOpenAiErrorAction(
  status: number,
  message: string,
  code?: string
): "retry_next_model" | "abort_provider" {
  const normalizedCode = (code || "").trim().toLowerCase();
  const normalizedMsg = (message || "").toLowerCase();

  if (status === 401 || FATAL_OPENAI_CODES.has(normalizedCode)) {
    return "abort_provider";
  }
  if (
    /safety system|moderation|content[_ ]policy|insufficient[_ ]quota|billing|incorrect api key/.test(
      normalizedMsg
    )
  ) {
    return "abort_provider";
  }
  return "retry_next_model";
}

export function buildVietnameseProviderHint(rawReason: string): string {
  const text = (rawReason || "").toLowerCase();
  if (/organization must be verified|verify organization/.test(text)) {
    return "Tài khoản OpenAI cần xác minh tổ chức (Verify Organization) tại platform.openai.com/settings/organization/general, hoặc thêm GEMINI_API_KEY trên Vercel.";
  }
  if (/moderation|safety system|content[_ ]policy|safety/.test(text)) {
    return "Bộ lọc an toàn AI từ chối ảnh — hãy thử cắt gọn bớt phần người mẫu hoặc thêm GEMINI_API_KEY trên Vercel.";
  }
  if (/insufficient[_ ]quota|billing|quota/.test(text)) {
    return "Tài khoản AI hết hạn mức (credit/quota) — cần nạp thêm hoặc dùng GEMINI_API_KEY trên Vercel.";
  }
  if (/deprecated|does not exist|invalid.*model|model.*not found|not found/.test(text)) {
    return "Model ảnh cũ đã ngưng hỗ trợ — hệ thống đã tự thử danh sách model mới nhất.";
  }
  return "";
}

export function resolveProviderPlan(
  env: Record<string, string | undefined>
): StraightenProviderPlanEntry[] {
  const plan: StraightenProviderPlanEntry[] = [];

  if (isValidHttpUrl(env.GARMENT_TRYOFF_WORKER_URL)) {
    plan.push({ provider: "worker", label: "Try-Off Worker nội bộ (GPU)" });
  }
  if (collectGeminiApiKeys(env).length > 0) {
    plan.push({ provider: "gemini", label: "Gemini Image (Nano Banana)" });
  }
  if (env.FAL_KEY?.trim()) {
    plan.push({ provider: "fal_kontext", label: "FLUX.1 Kontext Pro (fal.ai)" });
  }
  if (env.OPENAI_API_KEY?.trim()) {
    plan.push({ provider: "openai", label: "OpenAI gpt-image-1" });
  }

  return plan;
}

export function extractGeminiImageFromResponse(
  json: unknown
): { mimeType: string; base64: string } | null {
  if (!json || typeof json !== "object") return null;
  const candidates = (json as { candidates?: unknown }).candidates;
  if (!Array.isArray(candidates)) return null;

  for (const candidate of candidates) {
    if (!candidate || typeof candidate !== "object") continue;
    const content = (candidate as { content?: unknown }).content;
    if (!content || typeof content !== "object") continue;
    const parts = (content as { parts?: unknown }).parts;
    if (!Array.isArray(parts)) continue;

    for (const part of parts) {
      if (!part || typeof part !== "object") continue;
      const p = part as {
        inlineData?: { mimeType?: unknown; data?: unknown };
        inline_data?: { mime_type?: unknown; data?: unknown };
      };

      const camelMime = p.inlineData?.mimeType;
      const camelData = p.inlineData?.data;
      if (
        typeof camelMime === "string" &&
        camelMime.toLowerCase().startsWith("image/") &&
        typeof camelData === "string" &&
        camelData.trim().length > 0
      ) {
        return { mimeType: camelMime.toLowerCase(), base64: camelData.replace(/\s+/g, "") };
      }

      const snakeMime = p.inline_data?.mime_type;
      const snakeData = p.inline_data?.data;
      if (
        typeof snakeMime === "string" &&
        snakeMime.toLowerCase().startsWith("image/") &&
        typeof snakeData === "string" &&
        snakeData.trim().length > 0
      ) {
        return { mimeType: snakeMime.toLowerCase(), base64: snakeData.replace(/\s+/g, "") };
      }
    }
  }

  return null;
}

export function isValidImageDataUrl(value: unknown): value is string {
  if (typeof value !== "string") return false;
  return /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(value.trim());
}
