import { NextResponse } from "next/server";
import { mavisOrchestrator } from "@/lib/ai/mavis-orchestrator";

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = (await req.json().catch(() => ({}))) as {
      nguoi_duyet?: string;
      nguoiDuyet?: string;
      ghi_chu?: string;
      ghiChu?: string;
    };

    const nguoiDuyet = (body.nguoi_duyet || body.nguoiDuyet || "").trim();
    if (!nguoiDuyet) {
      return NextResponse.json(
        { ok: false, error: "Bắt buộc truyền nguoi_duyet (người thật phê duyệt)." },
        { status: 400 }
      );
    }

    const result = await mavisOrchestrator.decideMoneyRequest({
      id,
      decision: "DA_DUYET",
      nguoiDuyet,
      ghiChu: body.ghi_chu || body.ghiChu,
    });

    return NextResponse.json(result, { status: result.ok ? 200 : 400 });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Lỗi duyệt đề nghị chi" },
      { status: 500 }
    );
  }
}
