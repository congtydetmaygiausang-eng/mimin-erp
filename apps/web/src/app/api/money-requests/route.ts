import { NextResponse } from "next/server";
import { mavisOrchestrator } from "@/lib/ai/mavis-orchestrator";

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const status = url.searchParams.get("status") || undefined;
    const result = await mavisOrchestrator.listMoneyRequests(status);
    return NextResponse.json(result, { status: result.ok ? 200 : 500 });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Lỗi tải money_requests" },
      { status: 500 }
    );
  }
}
