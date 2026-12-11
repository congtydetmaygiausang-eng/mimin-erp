import { NextRequest, NextResponse } from "next/server";
import { buildZaloAuthorizeUrl, getZaloEnvStatus } from "@/lib/zalo/oa-client";

export async function GET(req: NextRequest) {
  const env = getZaloEnvStatus(req.nextUrl.origin);
  if (!env.configured) {
    const msg = `Chưa cấu hình biến môi trường trên server: ${env.missingVars.join(", ")}`;
    return NextResponse.redirect(
      `${req.nextUrl.origin}/danh-muc-sp/?zalo=error&msg=${encodeURIComponent(msg)}`
    );
  }
  const state = crypto.randomUUID();
  const url = buildZaloAuthorizeUrl(state, req.nextUrl.origin);
  return NextResponse.redirect(url);
}
