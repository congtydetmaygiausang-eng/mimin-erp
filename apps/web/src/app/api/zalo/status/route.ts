import { NextRequest, NextResponse } from "next/server";
import { getZaloConnectionStatus } from "@/lib/zalo/oa-client";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const status = await getZaloConnectionStatus(req.nextUrl.origin);
    return NextResponse.json(status, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    return NextResponse.json(
      {
        configured: false,
        connected: false,
        error: err instanceof Error ? err.message : "Không kiểm tra được trạng thái Zalo OA",
      },
      { status: 500 }
    );
  }
}
