import { NextRequest, NextResponse } from "next/server";
import { mavisOrchestrator } from "@/lib/ai/mavis-orchestrator";
import { requireAuth } from "@/lib/api-auth";
import { isPrivilegedFinanceAttendanceUser } from "@/lib/permissions";

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if (!auth.ok) return auth.response;
  if (!isPrivilegedFinanceAttendanceUser(auth.caller.email)) {
    return NextResponse.json(
      { ok: false, error: "Chỉ sang@mimin.vn hoặc phi@mimin.vn mới được xem thu chi nội bộ." },
      { status: 403 }
    );
  }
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
