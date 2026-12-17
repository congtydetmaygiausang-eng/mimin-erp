import { NextResponse } from "next/server";
import { deepSeekGateway } from "@/lib/ai/deepseek-gateway";

export async function GET() {
  try {
    const agents = await deepSeekGateway.listAgents();
    return NextResponse.json({ ok: true, count: agents.length, agents });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Không thể tải danh sách agent" },
      { status: 500 }
    );
  }
}
