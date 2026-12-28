// Zalo Official Account (OA) API client - kết nối OAuth v4 + đăng bài sản phẩm qua Article API v2.0
import crypto from "crypto";
import { supabaseAdmin } from "@/lib/supabase/admin";

const ZALO_APP_ID = (process.env.ZALO_APP_ID || "").trim();
const ZALO_APP_SECRET = (process.env.ZALO_APP_SECRET || "").trim();
const ZALO_OA_CALLBACK_URL = (process.env.ZALO_OA_CALLBACK_URL || "").trim();

const OAUTH_BASE = "https://oauth.zaloapp.com/v4/oa";
const OPENAPI_V3_BASE = "https://openapi.zalo.me/v3.0/oa";
const ARTICLE_V2_CREATE_URL = "https://openapi.zalo.me/v2.0/article/create";
const PUBLIC_WEB_ORIGIN = "https://mimin.vn";

export interface ZaloEnvStatus {
  configured: boolean;
  missingVars: string[];
  appId: string | null;
  callbackUrl: string;
}

export function resolveZaloCallbackUrl(fallbackOrigin?: string): string {
  if (ZALO_OA_CALLBACK_URL) return ZALO_OA_CALLBACK_URL;
  if (fallbackOrigin) return `${fallbackOrigin.replace(/\/+$/, "")}/api/zalo/callback/`;
  return `${PUBLIC_WEB_ORIGIN}/api/zalo/callback/`;
}

export function getZaloEnvStatus(fallbackOrigin?: string): ZaloEnvStatus {
  const missingVars: string[] = [];
  if (!ZALO_APP_ID) missingVars.push("ZALO_APP_ID");
  if (!ZALO_APP_SECRET) missingVars.push("ZALO_APP_SECRET");
  return {
    configured: missingVars.length === 0,
    missingVars,
    appId: ZALO_APP_ID || null,
    callbackUrl: resolveZaloCallbackUrl(fallbackOrigin),
  };
}

/** Tính chữ ký HMAC-SHA256(access_token, AppSecret) khi bật kiểm tra appsecret_proof trên Zalo Developers. */
export function computeAppSecretProof(accessToken: string, appSecret = ZALO_APP_SECRET): string {
  if (!accessToken || !appSecret) return "";
  return crypto.createHmac("sha256", appSecret).update(accessToken).digest("hex");
}

export function buildZaloAuthorizeUrl(state: string, fallbackOrigin?: string): string {
  const params = new URLSearchParams({
    app_id: ZALO_APP_ID,
    redirect_uri: resolveZaloCallbackUrl(fallbackOrigin),
    state,
  });
  return `${OAUTH_BASE}/permission?${params.toString()}`;
}

interface ZaloTokenResponse {
  access_token?: string;
  refresh_token?: string;
  expires_in?: string | number;
  error?: number;
  error_name?: string;
  error_reason?: string;
  error_description?: string;
}

async function exchangeCodeForToken(code: string): Promise<ZaloTokenResponse> {
  const body = new URLSearchParams({
    code,
    app_id: ZALO_APP_ID,
    grant_type: "authorization_code",
  });
  const r = await fetch(`${OAUTH_BASE}/access_token`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      secret_key: ZALO_APP_SECRET,
    },
    body,
  });
  return (await r.json()) as ZaloTokenResponse;
}

export async function connectZaloOA(
  code: string,
  connectedBy?: string,
  oaId?: string
): Promise<{ ok: boolean; error?: string }> {
  const env = getZaloEnvStatus();
  if (!env.configured) {
    return {
      ok: false,
      error: `Thiếu biến môi trường trên server: ${env.missingVars.join(", ")}`,
    };
  }
  if (!supabaseAdmin) return { ok: false, error: "Supabase chưa được cấu hình (SUPABASE_SERVICE_ROLE_KEY)" };

  const tokenRes = await exchangeCodeForToken(code);
  if (!tokenRes.access_token) {
    return {
      ok: false,
      error:
        tokenRes.error_description ||
        tokenRes.error_reason ||
        tokenRes.error_name ||
        "Không lấy được access token từ Zalo",
    };
  }
  const expiresAt = new Date(Date.now() + Number(tokenRes.expires_in || 0) * 1000).toISOString();
  const payload: Record<string, unknown> = {
    id: "default",
    access_token: tokenRes.access_token,
    refresh_token: tokenRes.refresh_token || null,
    token_expires_at: expiresAt,
    connected_by: connectedBy || null,
    updated_at: new Date().toISOString(),
  };
  if (oaId) payload.oa_id = oaId;

  const { error } = await supabaseAdmin.from("zalo_oa_config").upsert(payload);
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

async function refreshAccessToken(refreshToken: string): Promise<ZaloTokenResponse> {
  const body = new URLSearchParams({
    refresh_token: refreshToken,
    app_id: ZALO_APP_ID,
    grant_type: "refresh_token",
  });
  const r = await fetch(`${OAUTH_BASE}/access_token`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      secret_key: ZALO_APP_SECRET,
    },
    body,
  });
  return (await r.json()) as ZaloTokenResponse;
}

export async function getZaloConnectionStatus(fallbackOrigin?: string): Promise<{
  configured: boolean;
  missingVars: string[];
  connected: boolean;
  oaId: string | null;
  tokenExpiresAt: string | null;
  updatedAt: string | null;
  callbackUrl: string;
}> {
  const env = getZaloEnvStatus(fallbackOrigin);
  if (!supabaseAdmin) {
    return {
      configured: env.configured,
      missingVars: env.missingVars,
      connected: false,
      oaId: null,
      tokenExpiresAt: null,
      updatedAt: null,
      callbackUrl: env.callbackUrl,
    };
  }
  const { data } = await supabaseAdmin
    .from("zalo_oa_config")
    .select("oa_id, access_token, refresh_token, token_expires_at, updated_at")
    .eq("id", "default")
    .maybeSingle();

  return {
    configured: env.configured,
    missingVars: env.missingVars,
    connected: Boolean(data?.access_token || data?.refresh_token),
    oaId: (data?.oa_id as string | null) || null,
    tokenExpiresAt: (data?.token_expires_at as string | null) || null,
    updatedAt: (data?.updated_at as string | null) || null,
    callbackUrl: env.callbackUrl,
  };
}

/** Lấy access token còn hạn; tự refresh nếu đã hết hạn. */
export async function getValidAccessToken(): Promise<{ token?: string; error?: string }> {
  const env = getZaloEnvStatus();
  if (!env.configured) {
    return { error: `Chưa cấu hình ${env.missingVars.join(", ")} trên Vercel/server.` };
  }
  if (!supabaseAdmin) return { error: "Supabase chưa được cấu hình (SUPABASE_SERVICE_ROLE_KEY)" };

  const { data, error } = await supabaseAdmin.from("zalo_oa_config").select("*").eq("id", "default").single();
  if (error || !data?.access_token) {
    return { error: "Chưa kết nối Zalo OA. Vào Danh mục sản phẩm → Kết nối Zalo OA." };
  }

  const expiresAt = data.token_expires_at ? new Date(data.token_expires_at).getTime() : 0;
  if (expiresAt > Date.now() + 60_000) {
    return { token: data.access_token };
  }

  if (!data.refresh_token) return { error: "Token Zalo OA đã hết hạn, cần kết nối lại." };
  const refreshed = await refreshAccessToken(data.refresh_token);
  if (!refreshed.access_token) {
    return { error: refreshed.error_description || refreshed.error_reason || "Không làm mới được token Zalo OA" };
  }

  const newExpiresAt = new Date(Date.now() + Number(refreshed.expires_in || 0) * 1000).toISOString();
  await supabaseAdmin
    .from("zalo_oa_config")
    .update({
      access_token: refreshed.access_token,
      refresh_token: refreshed.refresh_token || data.refresh_token,
      token_expires_at: newExpiresAt,
      updated_at: new Date().toISOString(),
    })
    .eq("id", "default");

  return { token: refreshed.access_token };
}

export interface SanPhamDangBai {
  maSP?: string;
  tenSP: string;
  loaiSP?: string;
  moTa?: string;
  gia?: number;
  giaLe?: number;
  soLuongTon?: number;
  hinhAnhUrl?: string;
  chiTietMau?: Array<{ tenMau: string; anhUrl?: string }>;
  linkSanPham?: string;
}

/**
 * Chuẩn hóa ảnh thành URL công khai HTTPS để Zalo Article API tải được.
 * Nếu ảnh đang là dataUrl base64, upload lên Supabase Storage bucket công khai (`chung-tu-san-xuat`).
 */
async function resolvePublicImageUrl(rawUrl?: string, tag = "cover"): Promise<string | undefined> {
  const s = (rawUrl || "").trim();
  if (!s) return undefined;
  if (s.startsWith("https://") || s.startsWith("http://")) return s;
  if (s.startsWith("/")) return `${PUBLIC_WEB_ORIGIN}${s}`;

  if (s.startsWith("data:") && supabaseAdmin) {
    try {
      const match = s.match(/^data:([^;]+);base64,(.+)$/);
      if (!match) return undefined;
      const mime = match[1];
      const ext = mime.includes("png") ? "png" : mime.includes("webp") ? "webp" : "jpg";
      const buf = Buffer.from(match[2], "base64");
      const filePath = `zalo-articles/${Date.now()}-${tag}.${ext}`;
      const { error } = await supabaseAdmin.storage
        .from("chung-tu-san-xuat")
        .upload(filePath, buf, { contentType: mime, upsert: true });
      if (!error) {
        const { data } = supabaseAdmin.storage.from("chung-tu-san-xuat").getPublicUrl(filePath);
        if (data?.publicUrl) return data.publicUrl;
      }
    } catch {
      return undefined;
    }
  }
  return undefined;
}

function buildOpenApiHeaders(token: string): Record<string, string> {
  const proof = computeAppSecretProof(token);
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    access_token: token,
  };
  if (proof) headers.appsecret_proof = proof;
  return headers;
}

/**
 * Đăng bài giới thiệu sản phẩm mới từ web lên Zalo OA thông qua Article API v2.0
 * (`https://openapi.zalo.me/v2.0/article/create`), có kèm chữ ký `appsecret_proof`.
 */
export async function postProductToZaloOA(
  sp: SanPhamDangBai
): Promise<{ ok: boolean; articleId?: string; error?: string; raw?: unknown }> {
  const { token, error } = await getValidAccessToken();
  if (!token) return { ok: false, error };

  const coverUrl =
    (await resolvePublicImageUrl(sp.hinhAnhUrl, "cover")) || `${PUBLIC_WEB_ORIGIN}/logo.png`;

  const cleanedTenSP = sp.tenSP.trim();
  const rawMa = sp.maSP?.trim() || "";
  const maPrefix = rawMa ? `[${rawMa}]` : "";
  const alreadyHasCode =
    Boolean(rawMa) &&
    (cleanedTenSP.toUpperCase().startsWith(maPrefix.toUpperCase()) ||
      cleanedTenSP.toUpperCase().startsWith(`${rawMa.toUpperCase()} `) ||
      cleanedTenSP.toUpperCase() === rawMa.toUpperCase());
  const titleRaw = rawMa && !alreadyHasCode ? `${maPrefix} ${cleanedTenSP}` : cleanedTenSP;
  const title = titleRaw.slice(0, 150);

  const summaryParts = [
    sp.loaiSP ? `Dòng: ${sp.loaiSP}` : undefined,
    sp.gia ? `Giá sỉ từ ${sp.gia.toLocaleString("vi-VN")}đ` : undefined,
    sp.giaLe ? `Giá lẻ ${sp.giaLe.toLocaleString("vi-VN")}đ` : undefined,
  ].filter(Boolean);
  const description = (
    sp.moTa?.trim() ||
    summaryParts.join(" • ") ||
    `${sp.tenSP} — Xưởng dệt may POLOMIMIN (GIÀU SANG TEXTILE) trực tiếp sản xuất.`
  ).slice(0, 300);

  const bodyBlocks: Array<Record<string, string>> = [];
  const infoLines = [
    `📌 Sản phẩm: ${title}`,
    sp.loaiSP ? `• Phân loại: ${sp.loaiSP}` : undefined,
    sp.gia ? `• Giá sỉ xưởng: ${sp.gia.toLocaleString("vi-VN")} ₫` : undefined,
    sp.giaLe ? `• Giá bán lẻ tham khảo: ${sp.giaLe.toLocaleString("vi-VN")} ₫` : undefined,
    sp.soLuongTon !== undefined
      ? `• Tồn kho hiện sẵn: ${sp.soLuongTon.toLocaleString("vi-VN")} SP`
      : undefined,
    sp.chiTietMau && sp.chiTietMau.length > 0
      ? `• Bảng màu (${sp.chiTietMau.length} màu): ${sp.chiTietMau.map((m) => m.tenMau).join(", ")}`
      : undefined,
  ].filter(Boolean);

  bodyBlocks.push({ type: "text", content: infoLines.join("\n") });
  const trimmedMoTa = sp.moTa?.trim() || "";
  if (trimmedMoTa && trimmedMoTa !== description) {
    bodyBlocks.push({ type: "text", content: trimmedMoTa });
  }

  // Đính kèm tối đa 5 ảnh màu sản phẩm (nếu có URL công khai HTTPS)
  if (sp.chiTietMau && sp.chiTietMau.length > 0) {
    const colorResolved = await Promise.all(
      sp.chiTietMau.slice(0, 5).map(async (m, idx) => ({
        tenMau: m.tenMau,
        url: await resolvePublicImageUrl(m.anhUrl, `color-${idx}`),
      }))
    );
    for (const c of colorResolved) {
      if (c.url) {
        bodyBlocks.push({
          type: "image",
          url: c.url,
          caption: `${sp.maSP ? `${sp.maSP} - ` : ""}Màu ${c.tenMau}`.slice(0, 120),
        });
      }
    }
  }

  bodyBlocks.push({
    type: "text",
    content: `🏭 Tổng kho sỉ POLOMIMIN — GIÀU SANG TEXTILE (tự sản xuất Dệt • Nhuộm • May).\n🌐 Xem chi tiết tại: ${sp.linkSanPham || `${PUBLIC_WEB_ORIGIN}/danh-muc-sp/`}`,
  });

  const payload = {
    type: "normal",
    title,
    author: "POLOMIMIN",
    cover: {
      cover_type: "photo",
      photo_url: coverUrl,
      status: "show",
    },
    description,
    body: bodyBlocks,
    status: "show",
    comment: "show",
  };

  const r = await fetch(ARTICLE_V2_CREATE_URL, {
    method: "POST",
    headers: buildOpenApiHeaders(token),
    body: JSON.stringify(payload),
  });
  const json = (await r.json().catch(() => ({}))) as {
    error?: number;
    message?: string;
    data?: { id?: string; token?: string };
  };

  if (json.error && json.error !== 0) {
    const hint =
      json.error === -1241 || json.error === -242
        ? " (Kiểm tra lại ZALO_APP_SECRET cho appsecret_proof)"
        : json.error === -216 || json.error === -201
          ? " (Token hết hạn hoặc chưa cấp đủ quyền Article API)"
          : "";
    return {
      ok: false,
      error: `${json.message || "Zalo Article API trả lỗi"} [code ${json.error}]${hint}`,
      raw: json,
    };
  }

  return {
    ok: true,
    articleId: json.data?.id || json.data?.token,
    raw: json,
  };
}

/** Kiểm tra thông tin OA bằng access token hiện tại (kèm appsecret_proof). */
export async function fetchZaloOAProfile(): Promise<{ ok: boolean; data?: unknown; error?: string }> {
  const { token, error } = await getValidAccessToken();
  if (!token) return { ok: false, error };
  const r = await fetch(`${OPENAPI_V3_BASE}/getoa`, {
    method: "GET",
    headers: buildOpenApiHeaders(token),
  });
  const json = (await r.json().catch(() => ({}))) as { error?: number; message?: string; data?: unknown };
  if (json.error && json.error !== 0) {
    return { ok: false, error: json.message || `Mã lỗi ${json.error}` };
  }
  return { ok: true, data: json.data };
}

/**
 * Xác thực chữ ký Webhook `X-ZEvent-Signature: mac=<hex>` từ Zalo Developers.
 * Chỉ kích hoạt chặn 401 bắt buộc khi đã cấu hình `ZALO_OA_SECRET_KEY` (OA Secret Key trên mục Webhook);
 * nếu chưa set `ZALO_OA_SECRET_KEY`, không dùng nhầm `ZALO_APP_SECRET` để tránh chặn nút "Kiểm tra" từ Zalo.
 */
export function isZaloWebhookSecretConfigured(): boolean {
  return Boolean((process.env.ZALO_OA_SECRET_KEY || "").trim());
}

export function verifyZaloOaWebhookSignature(args: {
  rawBody: string;
  signatureHeader?: string | null;
  appId?: string;
  timestamp?: string | number;
}): boolean {
  const oaSecret = (process.env.ZALO_OA_SECRET_KEY || "").trim();
  const sig = String(args.signatureHeader || "").trim();
  if (!oaSecret) return true; // Chưa bật khóa OA Secret Key -> cho qua bước setup/ping từ Zalo
  if (!sig) return false;
  const providedMac = sig.replace(/^mac=/i, "").trim().toLowerCase();
  const appId = String(args.appId || ZALO_APP_ID || "").trim();
  const ts = args.timestamp !== undefined ? String(args.timestamp) : "";
  const secrets = Array.from(new Set([oaSecret, ZALO_APP_SECRET].filter(Boolean)));
  const candidates: string[] = [];
  for (const secret of secrets) {
    candidates.push(
      crypto.createHash("sha256").update(`${appId}${args.rawBody}${ts}${secret}`).digest("hex"),
      crypto.createHmac("sha256", secret).update(args.rawBody).digest("hex")
    );
  }
  return candidates.some((expected) => {
    try {
      const a = Buffer.from(providedMac, "hex");
      const b = Buffer.from(expected, "hex");
      return a.length > 0 && a.length === b.length && crypto.timingSafeEqual(a, b);
    } catch {
      return false;
    }
  });
}

/**
 * Gửi tin nhắn văn bản 1-1 qua Zalo OA CS API v3.0 (miễn phí trong 48h kể từ lúc xưởng tương tác).
 */
export async function sendZaloOaTextMessage(
  userId: string,
  text: string
): Promise<{ ok: boolean; error?: string }> {
  const uid = String(userId || "").trim();
  const msgText = String(text || "").trim();
  if (!uid || !msgText) return { ok: false, error: "Thiếu userId hoặc nội dung tin nhắn." };

  const { token, error } = await getValidAccessToken();
  if (!token) return { ok: false, error };

  try {
    const r = await fetch(`${OPENAPI_V3_BASE}/message/cs`, {
      method: "POST",
      headers: buildOpenApiHeaders(token),
      body: JSON.stringify({
        recipient: { user_id: uid },
        message: { text: msgText.slice(0, 2000) },
      }),
    });
    const json = (await r.json().catch(() => ({}))) as { error?: number; message?: string };
    if (json.error && json.error !== 0) {
      return { ok: false, error: json.message || `Zalo CS API lỗi [${json.error}]` };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Lỗi gửi tin Zalo OA" };
  }
}
