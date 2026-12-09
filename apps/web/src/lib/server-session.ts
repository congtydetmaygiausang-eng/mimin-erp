import "server-only";
import crypto from "node:crypto";
import type { NextRequest } from "next/server";

export const FALLBACK_AUTH_COOKIE = "mimin_erp_srv_session";

export interface FallbackSessionPayload {
  id: string;
  email: string;
  role: string;
  maNV?: string;
  exp: number;
}

function getSigningSecret(): string {
  return (
    process.env.SESSION_SIGNING_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    "mimin-erp-fallback-signing-key"
  );
}

export function signFallbackSession(payload: Omit<FallbackSessionPayload, "exp">, ttlSeconds = 7 * 24 * 3600): string {
  const fullPayload: FallbackSessionPayload = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload), "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", getSigningSecret())
    .update(encoded)
    .digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifyFallbackSession(token: string | undefined): FallbackSessionPayload | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expectedSig = crypto
    .createHmac("sha256", getSigningSecret())
    .update(encoded)
    .digest("base64url");

  const sigBuf = Buffer.from(sig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as FallbackSessionPayload;
    if (!parsed?.email || !parsed?.role || typeof parsed.exp !== "number") return null;
    if (parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function getFallbackSessionFromRequest(req: NextRequest): FallbackSessionPayload | null {
  const raw = req.cookies.get(FALLBACK_AUTH_COOKIE)?.value;
  return verifyFallbackSession(raw);
}
