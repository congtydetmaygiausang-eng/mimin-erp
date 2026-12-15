"use client";
// Helper fetch() có đính kèm access token Supabase Auth thật của người đang
// đăng nhập, dùng cho các API route đã bật requireAdmin/requireAuth (xem
// lib/api-auth.ts) - route server sẽ tự xác minh token này, KHÔNG tin role
// do client tự khai.
import { supabase } from "@/lib/supabase/client";
import { LOCAL_ACCOUNT_MODE } from "./local-account-mode";
import { normalizeApiUrl } from "./auth-reauth";

export { normalizeApiUrl };

let refreshInFlight: Promise<string> | null = null;

async function runSingleRefresh(): Promise<string> {
  if (!supabase) return "";
  if (refreshInFlight) return refreshInFlight;

  refreshInFlight = (async () => {
    try {
      const { data: refreshed, error } = await supabase.auth.refreshSession();
      if (!error && refreshed.session?.access_token) {
        return refreshed.session.access_token;
      }
    } catch {
      // Bỏ qua nếu không refresh được
    } finally {
      refreshInFlight = null;
    }
    return "";
  })();

  return refreshInFlight;
}

/**
 * Lấy access token Supabase Auth còn hiệu lực (tự động refresh có chống đua token
 * giữa nhiều request đồng thời nếu sắp/đã hết hạn).
 */
export async function getFreshAccessToken(forceRefresh = false): Promise<string> {
  if (!supabase) return "";
  if (!forceRefresh) {
    try {
      const { data } = await supabase.auth.getSession();
      const session = data.session;
      const isFresh =
        Boolean(session?.access_token) &&
        (typeof session?.expires_at !== "number" ||
          session.expires_at * 1000 > Date.now() + 60_000);
      if (isFresh && session?.access_token) {
        return session.access_token;
      }
    } catch {
      // Fallback sang refreshSession bên dưới
    }
  }

  return runSingleRefresh();
}

export async function authFetch(url: string, options: RequestInit = {}): Promise<Response> {
  if (LOCAL_ACCOUNT_MODE) return Response.json({ error: "Chế độ test local không gọi API dữ liệu thật" }, { status: 503 });
  const targetUrl = normalizeApiUrl(url);
  const token = await getFreshAccessToken(false);

  const buildHeaders = (accessToken: string) => {
    const headers = new Headers(options.headers);
    headers.delete("X-Demo-Fallback");
    if (accessToken) {
      headers.set("Authorization", `Bearer ${accessToken}`);
    } else {
      headers.delete("Authorization");
    }
    return headers;
  };

  const res = await fetch(targetUrl, {
    ...options,
    credentials: options.credentials ?? "same-origin",
    headers: buildHeaders(token),
  });
  if (res.status === 401 && token) {
    const freshToken = await getFreshAccessToken(true);
    if (freshToken && freshToken !== token) {
      return fetch(targetUrl, {
        ...options,
        credentials: options.credentials ?? "same-origin",
        headers: buildHeaders(freshToken),
      });
    }
  }
  return res;
}
