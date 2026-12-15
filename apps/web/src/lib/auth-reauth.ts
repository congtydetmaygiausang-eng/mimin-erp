/**
 * Pure URL & error-classification helpers for admin auth, API trailing-slash normalization,
 * and safe re-authentication redirects.
 */

export function normalizeApiUrl(url: string): string {
  if (!url.startsWith("/api/")) return url;
  const qIdx = url.indexOf("?");
  const pathname = qIdx >= 0 ? url.slice(0, qIdx) : url;
  const query = qIdx >= 0 ? url.slice(qIdx) : "";
  const normalized = pathname.endsWith("/") ? pathname : `${pathname}/`;
  return `${normalized}${query}`;
}

export function getSafeRedirectPath(raw?: string | null): string | null {
  const trimmed = (raw || "").trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) return null;
  if (trimmed.startsWith("/login")) return null;
  return trimmed;
}

export function buildReauthLoginUrl(email?: string | null, redirectPath?: string | null): string {
  const params = new URLSearchParams({ reauth: "1" });
  const cleanEmail = (email || "").trim();
  if (cleanEmail) params.set("email", cleanEmail);
  const safeRedirect = getSafeRedirectPath(redirectPath);
  if (safeRedirect) params.set("redirect", safeRedirect);
  return `/login/?${params.toString()}`;
}

export function isAuthExpiredError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err || "")).toLowerCase();
  return (
    msg.includes("token") ||
    msg.includes("hết hạn") ||
    msg.includes("đăng nhập lại") ||
    msg.includes("xác thực") ||
    msg.includes("expired") ||
    msg.includes("jwt")
  );
}
