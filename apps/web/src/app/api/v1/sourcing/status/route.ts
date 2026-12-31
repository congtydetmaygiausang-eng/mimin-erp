import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { canView } from "@/lib/permissions";
import { collectAllTokenStatuses } from "@/lib/sourcing/token-checker";

export const maxDuration = 60;

export async function GET(req: NextRequest) {
  try {
    const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key =
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

    if (!token || !url || !key) {
      return NextResponse.json({ error: "Không có quyền - vui lòng đăng nhập lại" }, { status: 401 });
    }

    const client = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: `Bearer ${token}` } },
    });
    const { data, error } = await client.auth.getUser(token);
    if (error || !data.user) {
      return NextResponse.json({ error: "Phiên đăng nhập không hợp lệ" }, { status: 401 });
    }

    const role = String(data.user.app_metadata?.role ?? "");
    if (!canView(role, "nha-cung-cap")) {
      return NextResponse.json(
        { error: "Tài khoản không có quyền kiểm tra API Mạng lưới đối tác" },
        { status: 403 },
      );
    }

    const services = await collectAllTokenStatuses();
    const okCount = services.filter((s) => s.status === "OK").length;
    return NextResponse.json({
      services,
      okCount,
      totalCount: services.length,
      checkedAt: new Date().toISOString(),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Không kiểm tra được trạng thái API" },
      { status: 500 },
    );
  }
}
