import { NextResponse } from "next/server";
import { deepSeekGateway } from "@/lib/ai/deepseek-gateway";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const config = await deepSeekGateway.getAgentConfig(id);
    if (!config) {
      return NextResponse.json(
        { ok: false, error: `Không tìm thấy agent "${id}"` },
        { status: 404 }
      );
    }
    return NextResponse.json({ ok: true, config });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Lỗi tải cấu hình agent" },
      { status: 500 }
    );
  }
}

export async function PUT(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const patch = await req.json().catch(() => ({}));
    const updated = await deepSeekGateway.updateAgentConfig(id, patch);
    if (!updated.ok) {
      return NextResponse.json(updated, { status: 400 });
    }
    return NextResponse.json(updated);
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Lỗi cập nhật cấu hình agent" },
      { status: 500 }
    );
  }
}
