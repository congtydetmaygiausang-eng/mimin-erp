import { NextResponse } from "next/server";
import { mavisOrchestrator } from "@/lib/ai/mavis-orchestrator";

export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => ({}))) as {
      query?: string;
      message?: string;
      sessionId?: string;
      userId?: string;
    };

    const query = (body.query || body.message || "").trim();
    if (!query) {
      return NextResponse.json(
        { ok: false, error: "Thiếu query hoặc message trong request body." },
        { status: 400 }
      );
    }

    const result = await mavisOrchestrator.routeAndExecute({
      query,
      sessionId: body.sessionId,
      userId: body.userId,
    });

    return NextResponse.json(result, { status: result.ok ? 200 : 502 });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Lỗi orchestrator" },
      { status: 500 }
    );
  }
}
