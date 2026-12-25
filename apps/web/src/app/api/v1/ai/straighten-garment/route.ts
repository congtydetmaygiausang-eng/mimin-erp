import { NextResponse } from "next/server";
import {
  buildGarmentStraightenPrompt,
  buildVietnameseProviderHint,
  classifyOpenAiErrorAction,
  collectGeminiApiKeys,
  extractGeminiImageFromResponse,
  isValidImageDataUrl,
  normalizeStraightenStyle,
  normalizeStraightenSubject,
  parseProviderErrorMessage,
  resolveGeminiImageModels,
  resolveOpenAiImageModels,
  resolveProviderPlan,
  shouldRequestTransparentBackground,
  stripImageDataUrl,
  type GarmentStraightenProvider,
  type GarmentStraightenResponse,
  type GarmentStraightenStyle,
  type GarmentStraightenSubject,
} from "@/lib/garment-straighten";

// ============================================
// POST /api/v1/ai/straighten-garment
// Stage 0 Virtual Try-Off: turns on-model or wrinkled garment photos into
// symmetrical straight Studio shots (Ghost Mannequin / Hanger / Flatlay) on
// neutral #E5E7EB studio background before background removal & layer splitting.
// Hybrid priority: GARMENT_TRYOFF_WORKER_URL -> Gemini Image -> FLUX Kontext -> OpenAI
// ============================================

export const maxDuration = 60;

const REQUEST_TIMEOUT_MS = 45_000;
const TOTAL_RETRY_BUDGET_MS = 50_000;

interface ProviderCallResult {
  imageDataUrl: string;
  transparentBg?: boolean;
  provider: GarmentStraightenProvider;
  model: string;
}

async function fetchRemoteImageAsDataUrl(url: string): Promise<string> {
  const imgRes = await fetch(url, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  if (!imgRes.ok) {
    throw new Error(`Không tải được ảnh kết quả (${imgRes.status}).`);
  }
  const contentType = imgRes.headers.get("content-type") || "image/png";
  const cleanMime = contentType.split(";")[0].trim().toLowerCase();
  const safeMime = cleanMime.startsWith("image/") ? cleanMime : "image/png";
  const arrayBuffer = await imgRes.arrayBuffer();
  const base64 = Buffer.from(arrayBuffer).toString("base64");
  return `data:${safeMime};base64,${base64}`;
}

async function callTryoffWorker(
  base64: string,
  mimeType: string,
  style: GarmentStraightenStyle,
  subject: GarmentStraightenSubject,
  prompt: string
): Promise<ProviderCallResult> {
  // SSRF guard: worker URL is strictly server-configured via env var, never from request body.
  const workerUrl = process.env.GARMENT_TRYOFF_WORKER_URL?.trim();
  if (!workerUrl || !/^https?:\/\/[^\s/]+/i.test(workerUrl)) {
    throw new Error("GARMENT_TRYOFF_WORKER_URL chưa hợp lệ.");
  }

  const headers: Record<string, string> = { "Content-Type": "application/json" };
  const token = process.env.GARMENT_TRYOFF_WORKER_TOKEN?.trim();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(workerUrl, {
    method: "POST",
    headers,
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    body: JSON.stringify({
      imageBase64: base64,
      mimeType,
      style,
      subject,
      prompt,
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    const parsed = parseProviderErrorMessage(errText);
    const detail = `Worker nội bộ lỗi HTTP ${res.status}${parsed.message ? `: ${parsed.message}` : ""}`;
    throw new Error(detail);
  }

  const data = (await res.json()) as {
    imageDataUrl?: unknown;
    imageBase64?: unknown;
    mimeType?: unknown;
    model?: unknown;
  };

  if (isValidImageDataUrl(data.imageDataUrl)) {
    return {
      imageDataUrl: data.imageDataUrl,
      provider: "worker",
      model: typeof data.model === "string" && data.model ? data.model : "tryoff-worker",
    };
  }

  if (typeof data.imageBase64 === "string" && data.imageBase64.trim().length > 0) {
    const outMime =
      typeof data.mimeType === "string" && data.mimeType.startsWith("image/")
        ? data.mimeType.toLowerCase()
        : "image/png";
    const cleanB64 = data.imageBase64.replace(/\s+/g, "");
    return {
      imageDataUrl: `data:${outMime};base64,${cleanB64}`,
      provider: "worker",
      model: typeof data.model === "string" && data.model ? data.model : "tryoff-worker",
    };
  }

  throw new Error("Worker nội bộ không trả về dữ liệu ảnh hợp lệ.");
}

async function callGeminiImage(
  base64: string,
  mimeType: string,
  prompt: string,
  startedAt: number
): Promise<ProviderCallResult> {
  const keys = collectGeminiApiKeys(process.env);
  if (keys.length === 0) {
    throw new Error("Thiếu GEMINI_API_KEY.");
  }

  const models = resolveGeminiImageModels(process.env);
  let lastReason = "Gemini không trả về ảnh";

  for (const key of keys) {
    for (const model of models) {
      if (Date.now() - startedAt >= TOTAL_RETRY_BUDGET_MS) {
        throw new Error(`${lastReason} (hết thời gian chờ)`);
      }

      const remainingMs = Math.max(5_000, TOTAL_RETRY_BUDGET_MS - (Date.now() - startedAt));
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        model
      )}:generateContent?key=${encodeURIComponent(key)}`;

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(Math.min(REQUEST_TIMEOUT_MS, remainingMs)),
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { text: prompt },
                { inlineData: { mimeType, data: base64 } },
              ],
            },
          ],
          generationConfig: {
            responseModalities: ["IMAGE", "TEXT"],
            temperature: 0.2,
          },
        }),
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => "");
        const parsed = parseProviderErrorMessage(errText);
        lastReason = `Gemini ${model} HTTP ${res.status}${parsed.message ? `: ${parsed.message}` : ""}`;
        continue;
      }

      const json: unknown = await res.json();
      const extracted = extractGeminiImageFromResponse(json);
      if (extracted) {
        return {
          imageDataUrl: `data:${extracted.mimeType};base64,${extracted.base64}`,
          provider: "gemini",
          model,
        };
      }
      lastReason = `Gemini ${model} chỉ trả văn bản, chưa trả ảnh.`;
    }
  }

  const hint = buildVietnameseProviderHint(lastReason);
  throw new Error(hint ? `${lastReason} — ${hint}` : lastReason);
}

async function callFalKontext(
  base64: string,
  mimeType: string,
  prompt: string
): Promise<ProviderCallResult> {
  const falKey = process.env.FAL_KEY?.trim();
  if (!falKey) {
    throw new Error("Thiếu FAL_KEY.");
  }

  const res = await fetch("https://fal.run/fal-ai/flux-pro/kontext", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Key ${falKey}`,
    },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    body: JSON.stringify({
      prompt,
      image_url: `data:${mimeType};base64,${base64}`,
      output_format: "png",
      aspect_ratio: "3:4",
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    const parsed = parseProviderErrorMessage(errText);
    const reason = `fal.ai FLUX Kontext HTTP ${res.status}${parsed.message ? `: ${parsed.message}` : ""}`;
    const hint = buildVietnameseProviderHint(reason);
    throw new Error(hint ? `${reason} — ${hint}` : reason);
  }

  const json = (await res.json()) as {
    images?: Array<{ url?: string }>;
  };
  const imageUrl = json.images?.[0]?.url;
  if (!imageUrl || !/^https?:\/\//i.test(imageUrl)) {
    throw new Error("fal.ai FLUX Kontext không trả URL ảnh hợp lệ.");
  }

  const imageDataUrl = await fetchRemoteImageAsDataUrl(imageUrl);
  return {
    imageDataUrl,
    provider: "fal_kontext",
    model: "fal-ai/flux-pro/kontext",
  };
}

async function callOpenAiImageEdit(
  base64: string,
  mimeType: string,
  opaquePrompt: string,
  transparentPrompt: string,
  wantTransparent: boolean,
  startedAt: number
): Promise<ProviderCallResult> {
  const openAiKey = process.env.OPENAI_API_KEY?.trim();
  if (!openAiKey) {
    throw new Error("Thiếu OPENAI_API_KEY.");
  }

  const ext = mimeType.includes("png")
    ? "png"
    : mimeType.includes("webp")
      ? "webp"
      : "jpg";
  const buffer = Buffer.from(base64, "base64");
  const models = resolveOpenAiImageModels(process.env);
  let lastReason = "OpenAI không trả về ảnh";

  for (const model of models) {
    const bgModes: boolean[] = wantTransparent ? [true, false] : [false];
    let abortAllModels = false;

    for (const useTransparent of bgModes) {
      if (Date.now() - startedAt >= TOTAL_RETRY_BUDGET_MS) {
        lastReason = `${lastReason} (hết thời gian chờ)`;
        abortAllModels = true;
        break;
      }

      const remainingMs = Math.max(5_000, TOTAL_RETRY_BUDGET_MS - (Date.now() - startedAt));
      const blob = new Blob([buffer], { type: mimeType });
      const form = new FormData();
      form.append("model", model);
      form.append("prompt", useTransparent ? transparentPrompt : opaquePrompt);
      form.append("size", "1024x1536");
      if (useTransparent) {
        form.append("background", "transparent");
        form.append("output_format", "png");
      }
      form.append("image", blob, `garment.${ext}`);

      const res = await fetch("https://api.openai.com/v1/images/edits", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${openAiKey}`,
        },
        signal: AbortSignal.timeout(Math.min(REQUEST_TIMEOUT_MS, remainingMs)),
        body: form,
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => "");
        const parsed = parseProviderErrorMessage(errText);
        const codePart = parsed.code ? ` [${parsed.code}]` : "";
        lastReason = `OpenAI ${model} HTTP ${res.status}${codePart}${parsed.message ? `: ${parsed.message}` : ""}`;
        if (classifyOpenAiErrorAction(res.status, parsed.message, parsed.code) === "abort_provider") {
          abortAllModels = true;
          break;
        }
        // Only retry the same model without transparent params if the error specifically mentions background/output_format
        const paramRejected =
          useTransparent &&
          res.status === 400 &&
          /background|output_format|transparent|unknown parameter/i.test(parsed.message);
        if (paramRejected) {
          continue;
        }
        break;
      }

      const json = (await res.json()) as {
        data?: Array<{ b64_json?: string; url?: string }>;
      };
      const first = json.data?.[0];
      if (first?.b64_json && first.b64_json.trim().length > 0) {
        return {
          imageDataUrl: `data:image/png;base64,${first.b64_json.replace(/\s+/g, "")}`,
          transparentBg: useTransparent,
          provider: "openai",
          model,
        };
      }
      if (first?.url && /^https?:\/\//i.test(first.url)) {
        const imageDataUrl = await fetchRemoteImageAsDataUrl(first.url);
        return {
          imageDataUrl,
          transparentBg: useTransparent,
          provider: "openai",
          model,
        };
      }

      lastReason = `OpenAI ${model} không trả về ảnh.`;
      break;
    }

    if (abortAllModels) break;
  }

  const hint = buildVietnameseProviderHint(lastReason);
  throw new Error(hint ? `${lastReason} — ${hint}` : lastReason);
}

export async function POST(req: Request) {
  const startedAt = Date.now();

  let body: {
    imageBase64?: unknown;
    mimeType?: unknown;
    style?: unknown;
    subject?: unknown;
    extraNote?: unknown;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json<GarmentStraightenResponse>(
      { ok: false, error: "Payload JSON không hợp lệ." },
      { status: 400 }
    );
  }

  let parsedImage: { base64: string; mimeType: string };
  try {
    parsedImage = stripImageDataUrl(
      typeof body.imageBase64 === "string" ? body.imageBase64 : "",
      typeof body.mimeType === "string" ? body.mimeType : "image/jpeg"
    );
  } catch (err: unknown) {
    return NextResponse.json<GarmentStraightenResponse>(
      {
        ok: false,
        error: err instanceof Error ? err.message : "Ảnh đầu vào không hợp lệ.",
      },
      { status: 400 }
    );
  }

  const style = normalizeStraightenStyle(body.style);
  const subject = normalizeStraightenSubject(body.subject);
  const extraNote = typeof body.extraNote === "string" ? body.extraNote : undefined;
  const prompt = buildGarmentStraightenPrompt(style, subject, extraNote);
  const wantTransparent = shouldRequestTransparentBackground(style);
  const transparentPrompt = wantTransparent
    ? buildGarmentStraightenPrompt(style, subject, extraNote, { transparentBg: true })
    : prompt;

  const plan = resolveProviderPlan(process.env);
  if (plan.length === 0) {
    return NextResponse.json<GarmentStraightenResponse>(
      {
        ok: false,
        error: "Chưa cấu hình API AI để làm thẳng form áo trên máy chủ.",
        hint: "Thêm GEMINI_API_KEY (khuyên dùng — dùng chung key với OCR phiếu sợi trên Vercel), FAL_KEY (FLUX.1 Kontext), OPENAI_API_KEY (gpt-image-1), hoặc GARMENT_TRYOFF_WORKER_URL (server GPU nội bộ).",
      },
      { status: 500 }
    );
  }

  const errors: string[] = [];

  for (const entry of plan) {
    try {
      let result: ProviderCallResult;
      if (entry.provider === "worker") {
        result = await callTryoffWorker(
          parsedImage.base64,
          parsedImage.mimeType,
          style,
          subject,
          prompt
        );
      } else if (entry.provider === "gemini") {
        result = await callGeminiImage(
          parsedImage.base64,
          parsedImage.mimeType,
          prompt,
          startedAt
        );
      } else if (entry.provider === "fal_kontext") {
        result = await callFalKontext(
          parsedImage.base64,
          parsedImage.mimeType,
          prompt
        );
      } else {
        result = await callOpenAiImageEdit(
          parsedImage.base64,
          parsedImage.mimeType,
          prompt,
          transparentPrompt,
          wantTransparent,
          startedAt
        );
      }

      return NextResponse.json<GarmentStraightenResponse>({
        ok: true,
        imageDataUrl: result.imageDataUrl,
        transparentBg: Boolean(result.transparentBg),
        provider: result.provider,
        model: result.model,
        durationMs: Date.now() - startedAt,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Lỗi không xác định";
      errors.push(`${entry.label}: ${msg.slice(0, 260)}`);
      console.warn(`[straighten-garment] Provider ${entry.provider} failed:`, msg.slice(0, 260));
    }
  }

  return NextResponse.json<GarmentStraightenResponse>(
    {
      ok: false,
      error: "Tất cả dịch vụ AI làm thẳng form đều chưa phản hồi được.",
      hint: errors.join(" | "),
    },
    { status: 502 }
  );
}
