import { NextResponse } from "next/server";
import { deepSeekGateway } from "@/lib/ai/deepseek-gateway";

export async function POST(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const result = await deepSeekGateway.testConnection(id);
    return NextResponse.json(result, { status: result.ok ? 200 : 502 });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Lỗi kiểm tra kết nối DeepSeek" },
      { status: 500 }
    );
  }
}
