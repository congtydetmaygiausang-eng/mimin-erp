import { NextResponse } from "next/server";
import {
  buildVietnameseProviderHint,
  classifyOpenAiErrorAction,
  collectGeminiApiKeys,
  extractGeminiImageFromResponse,
  isValidImageDataUrl,
  normalizeStraightenSubject,
  parseProviderErrorMessage,
  resolveGeminiImageModels,
  resolveOpenAiEditSize,
  resolveOpenAiImageModels,
  resolveProviderPlan,
  stripImageDataUrl,
  type GarmentStraightenProvider,
} from "@/lib/garment-straighten";
import {
  buildSemanticPartsPrompt,
  normalizePatternStyle,
  type SegmentGarmentPartsResponse,
} from "@/lib/garment-semantic-parts";

// ============================================
// POST /api/v1/ai/segment-garment-parts
// Phase 1: Uses OpenAI / Gemini / Worker image-edit models to generate a pixel-aligned
// flat-color semantic part segmentation mask (Body, Collar, Placket, Cuffs, Shoulder Stripes,
// Color-Block Panel, Chest Stripes, Logo/Neck Label) for Studio Phối Màu.
// ============================================

export const maxDuration = 60;

const REQUEST_TIMEOUT_MS = 45_000;
const TOTAL_RETRY_BUDGET_MS = 50_000;

interface PartMaskProviderResult {
  maskDataUrl: string;
  provider: GarmentStraightenProvider;
  model: string;
}

async function fetchRemoteImageAsDataUrl(url: string): Promise<string> {
  const imgRes = await fetch(url, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  if (!imgRes.ok) {
    throw new Error(`Không tải được ảnh phân vùng (${imgRes.status}).`);
  }
  const contentType = imgRes.headers.get("content-type") || "image/png";
  const cleanMime = contentType.split(";")[0].trim().toLowerCase();
  const safeMime = cleanMime.startsWith("image/") ? cleanMime : "image/png";
  const arrayBuffer = await imgRes.arrayBuffer();
  const base64 = Buffer.from(arrayBuffer).toString("base64");
  return `data:${safeMime};base64,${base64}`;
}

async function callPartsWorker(
  base64: string,
  mimeType: string,
  subject: string,
  prompt: string
): Promise<PartMaskProviderResult> {
  const workerUrl = process.env.GARMENT_PARTS_WORKER_URL?.trim();
  if (!workerUrl || !/^https?:\/\/[^\s/]+/i.test(workerUrl)) {
    throw new Error("GARMENT_PARTS_WORKER_URL chưa hợp lệ.");
  }
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  const token = process.env.GARMENT_TRYOFF_WORKER_TOKEN?.trim();
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(workerUrl, {
    method: "POST",
    headers,
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    body: JSON.stringify({ imageBase64: base64, mimeType, subject, prompt }),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    const parsed = parseProviderErrorMessage(errText);
    throw new Error(`Worker phân vùng HTTP ${res.status}${parsed.message ? `: ${parsed.message}` : ""}`);
  }
  const data = (await res.json()) as { maskDataUrl?: unknown; imageDataUrl?: unknown; model?: unknown };
  const url = isValidImageDataUrl(data.maskDataUrl)
    ? data.maskDataUrl
    : isValidImageDataUrl(data.imageDataUrl)
      ? data.imageDataUrl
      : "";
  if (!url) throw new Error("Worker phân vùng không trả về dữ liệu ảnh hợp lệ.");
  return {
    maskDataUrl: url,
    provider: "worker",
    model: typeof data.model === "string" && data.model ? data.model : "parts-worker",
  };
}

async function callGeminiPartsMask(
  base64: string,
  mimeType: string,
  prompt: string,
  startedAt: number
): Promise<PartMaskProviderResult> {
  const keys = collectGeminiApiKeys(process.env);
  if (keys.length === 0) throw new Error("Thiếu GEMINI_API_KEY.");
  const models = resolveGeminiImageModels(process.env);
  let lastReason = "Gemini không trả về ảnh phân vùng";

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
              parts: [{ text: prompt }, { inlineData: { mimeType, data: base64 } }],
            },
          ],
          generationConfig: {
            responseModalities: ["IMAGE", "TEXT"],
            temperature: 0.1,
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
          maskDataUrl: `data:${extracted.mimeType};base64,${extracted.base64}`,
          provider: "gemini",
          model,
        };
      }
      lastReason = `Gemini ${model} chỉ trả văn bản, chưa trả ảnh phân vùng.`;
    }
  }

  const hint = buildVietnameseProviderHint(lastReason);
  throw new Error(hint ? `${lastReason} — ${hint}` : lastReason);
}

async function callFalPartsMask(
  base64: string,
  mimeType: string,
  prompt: string
): Promise<PartMaskProviderResult> {
  const falKey = process.env.FAL_KEY?.trim();
  if (!falKey) throw new Error("Thiếu FAL_KEY.");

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
    }),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    const parsed = parseProviderErrorMessage(errText);
    const reason = `fal.ai FLUX Kontext HTTP ${res.status}${parsed.message ? `: ${parsed.message}` : ""}`;
    const hint = buildVietnameseProviderHint(reason);
    throw new Error(hint ? `${reason} — ${hint}` : reason);
  }
  const json = (await res.json()) as { images?: Array<{ url?: string }> };
  const imageUrl = json.images?.[0]?.url;
  if (!imageUrl || !/^https?:\/\//i.test(imageUrl)) {
    throw new Error("fal.ai FLUX Kontext không trả URL ảnh phân vùng.");
  }
  const maskDataUrl = await fetchRemoteImageAsDataUrl(imageUrl);
  return { maskDataUrl, provider: "fal_kontext", model: "fal-ai/flux-pro/kontext" };
}

async function callOpenAiPartsMask(
  base64: string,
  mimeType: string,
  prompt: string,
  imageSize: "1024x1536" | "1536x1024" | "1024x1024",
  startedAt: number
): Promise<PartMaskProviderResult> {
  const openAiKey = process.env.OPENAI_API_KEY?.trim();
  if (!openAiKey) throw new Error("Thiếu OPENAI_API_KEY.");

  const ext = mimeType.includes("png") ? "png" : mimeType.includes("webp") ? "webp" : "jpg";
  const buffer = Buffer.from(base64, "base64");
  const models = resolveOpenAiImageModels(process.env);
  let lastReason = "OpenAI không trả về ảnh phân vùng";

  for (const model of models) {
    const paramProfiles: Array<{
      useTransparent: boolean;
      useHighQuality: boolean;
      useHighFidelity: boolean;
    }> = [
      { useTransparent: true, useHighQuality: true, useHighFidelity: true },
      { useTransparent: true, useHighQuality: true, useHighFidelity: false },
      { useTransparent: true, useHighQuality: false, useHighFidelity: false },
      { useTransparent: false, useHighQuality: false, useHighFidelity: false },
    ];
    let abortAll = false;

    for (const profile of paramProfiles) {
      if (Date.now() - startedAt >= TOTAL_RETRY_BUDGET_MS) {
        lastReason = `${lastReason} (hết thời gian chờ)`;
        abortAll = true;
        break;
      }

      const remainingMs = Math.max(5_000, TOTAL_RETRY_BUDGET_MS - (Date.now() - startedAt));
      const blob = new Blob([buffer], { type: mimeType });
      const form = new FormData();
      form.append("model", model);
      form.append("prompt", prompt);
      form.append("size", imageSize);
      if (profile.useHighQuality) {
        form.append("quality", "high");
      }
      if (profile.useHighFidelity) {
        form.append("input_fidelity", "high");
      }
      if (profile.useTransparent) {
        form.append("background", "transparent");
        form.append("output_format", "png");
      }
      form.append("image", blob, `garment-parts.${ext}`);

      const res = await fetch("https://api.openai.com/v1/images/edits", {
        method: "POST",
        headers: { Authorization: `Bearer ${openAiKey}` },
        signal: AbortSignal.timeout(Math.min(REQUEST_TIMEOUT_MS, remainingMs)),
        body: form,
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => "");
        const parsed = parseProviderErrorMessage(errText);
        const codePart = parsed.code ? ` [${parsed.code}]` : "";
        lastReason = `OpenAI ${model} HTTP ${res.status}${codePart}${parsed.message ? `: ${parsed.message}` : ""}`;
        if (classifyOpenAiErrorAction(res.status, parsed.message, parsed.code) === "abort_provider") {
          abortAll = true;
          break;
        }
        const paramRejected =
          res.status === 400 &&
          /background|output_format|transparent|quality|input_fidelity|unknown parameter/i.test(
            parsed.message
          );
        if (paramRejected) continue;
        break;
      }

      const json = (await res.json()) as {
        data?: Array<{ b64_json?: string; url?: string }>;
      };
      const first = json.data?.[0];
      if (first?.b64_json && first.b64_json.trim().length > 0) {
        return {
          maskDataUrl: `data:image/png;base64,${first.b64_json.replace(/\s+/g, "")}`,
          provider: "openai",
          model,
        };
      }
      if (first?.url && /^https?:\/\//i.test(first.url)) {
        const maskDataUrl = await fetchRemoteImageAsDataUrl(first.url);
        return { maskDataUrl, provider: "openai", model };
      }
      lastReason = `OpenAI ${model} không trả về ảnh phân vùng.`;
      break;
    }

    if (abortAll) break;
  }

  const hint = buildVietnameseProviderHint(lastReason);
  throw new Error(hint ? `${lastReason} — ${hint}` : lastReason);
}

export async function POST(req: Request) {
  const startedAt = Date.now();
  let body: {
    imageBase64?: unknown;
    mimeType?: unknown;
    subject?: unknown;
    patternStyle?: unknown;
    width?: unknown;
    height?: unknown;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json<SegmentGarmentPartsResponse>(
      { ok: false, error: "Payload JSON không hợp lệ." },
      { status: 400 }
    );
  }

  let parsedImage: { base64: string; mimeType: string };
  try {
    parsedImage = stripImageDataUrl(
      typeof body.imageBase64 === "string" ? body.imageBase64 : "",
      typeof body.mimeType === "string" ? body.mimeType : "image/png"
    );
  } catch (err: unknown) {
    return NextResponse.json<SegmentGarmentPartsResponse>(
      { ok: false, error: err instanceof Error ? err.message : "Ảnh đầu vào không hợp lệ." },
      { status: 400 }
    );
  }

  const subject = normalizeStraightenSubject(body.subject);
  const patternStyle = normalizePatternStyle(body.patternStyle, subject);
  const prompt = buildSemanticPartsPrompt(subject, patternStyle);
  const openAiSize = resolveOpenAiEditSize(body.width, body.height);

  const plan = resolveProviderPlan({
    ...process.env,
    GARMENT_TRYOFF_WORKER_URL: process.env.GARMENT_PARTS_WORKER_URL,
  });

  if (plan.length === 0) {
    return NextResponse.json<SegmentGarmentPartsResponse>(
      {
        ok: false,
        error: "Chưa cấu hình API AI tách chi tiết rập trên máy chủ.",
        hint: "Cần OPENAI_API_KEY, GEMINI_API_KEY, hoặc FAL_KEY trên Vercel.",
      },
      { status: 500 }
    );
  }

  const errors: string[] = [];
  for (const entry of plan) {
    try {
      let result: PartMaskProviderResult;
      if (entry.provider === "worker") {
        result = await callPartsWorker(parsedImage.base64, parsedImage.mimeType, subject, prompt);
      } else if (entry.provider === "gemini") {
        result = await callGeminiPartsMask(parsedImage.base64, parsedImage.mimeType, prompt, startedAt);
      } else if (entry.provider === "fal_kontext") {
        result = await callFalPartsMask(parsedImage.base64, parsedImage.mimeType, prompt);
      } else {
        result = await callOpenAiPartsMask(
          parsedImage.base64,
          parsedImage.mimeType,
          prompt,
          openAiSize,
          startedAt
        );
      }

      return NextResponse.json<SegmentGarmentPartsResponse>({
        ok: true,
        maskDataUrl: result.maskDataUrl,
        provider: result.provider,
        model: result.model,
        durationMs: Date.now() - startedAt,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Lỗi không xác định";
      errors.push(`${entry.label}: ${msg.slice(0, 260)}`);
      console.warn(`[segment-garment-parts] Provider ${entry.provider} failed:`, msg.slice(0, 260));
    }
  }

  return NextResponse.json<SegmentGarmentPartsResponse>(
    {
      ok: false,
      error: "Không chạy được AI phân tách chi tiết rập.",
      hint: errors.join(" | "),
    },
    { status: 502 }
  );
}
