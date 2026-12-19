import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { requireAuth } from "@/lib/api-auth";
import { getFallbackSessionFromRequest } from "@/lib/server-session";
import { isPrivilegedFinanceAttendanceUser } from "@/lib/permissions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EXTERNAL_ROLES = new Set(["partner", "supplier", "workshop_customer", "buyer_customer"]);

function normalizeCode(value?: string | null): string {
  return String(value ?? "").replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
}

async function resolveVerifiedCaller(req: NextRequest): Promise<
  | { ok: true; caller: { id: string; email: string; role: string; maNV?: string } }
  | { ok: false; response: NextResponse }
> {
  const bearer = req.headers.get("authorization") || "";
  if (bearer.startsWith("Bearer ") && bearer.length > 10) {
    const auth = await requireAuth(req);
    if (auth.ok) {
      let maNV: string | undefined;
      if (supabaseAdmin) {
        const { data: uRow } = await supabaseAdmin
          .from("users")
          .select('"maNV"')
          .eq("id", auth.caller.id)
          .maybeSingle();
        maNV = (uRow as { maNV?: string } | null)?.maNV;
      }
      return { ok: true, caller: { ...auth.caller, maNV } };
    }
  }

  const fallback = getFallbackSessionFromRequest(req);
  if (fallback) {
    return {
      ok: true,
      caller: {
        id: fallback.id,
        email: fallback.email,
        role: fallback.role,
        maNV: fallback.maNV,
      },
    };
  }

  return {
    ok: false,
    response: NextResponse.json(
      { ok: false, error: "Phiên đăng nhập chưa được xác thực." },
      { status: 401 },
    ),
  };
}

export async function GET(req: NextRequest) {
  const auth = await resolveVerifiedCaller(req);
  if (!auth.ok) return auth.response;
  if (EXTERNAL_ROLES.has(auth.caller.role)) {
    return NextResponse.json({ ok: false, error: "Không có quyền truy cập chấm công." }, { status: 403 });
  }
  if (!supabaseAdmin) {
    return NextResponse.json({ ok: false, error: "Supabase Admin chưa cấu hình" }, { status: 500 });
  }

  const { data, error } = await supabaseAdmin
    .from("cham_cong")
    .select("*")
    .order("ngay", { ascending: false });

  if (error) {
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }

  const canManageAll = isPrivilegedFinanceAttendanceUser(auth.caller.email);
  const callerCode = normalizeCode(auth.caller.maNV);
  const rows = canManageAll
    ? data || []
    : callerCode
      ? (data || []).filter((r: { ma_nv?: string | null }) => normalizeCode(r.ma_nv) === callerCode)
      : [];

  return NextResponse.json({ ok: true, records: rows });
}

export async function POST(req: NextRequest) {
  const auth = await resolveVerifiedCaller(req);
  if (!auth.ok) return auth.response;
  if (EXTERNAL_ROLES.has(auth.caller.role)) {
    return NextResponse.json({ ok: false, error: "Không có quyền ghi chấm công." }, { status: 403 });
  }
  if (!supabaseAdmin) {
    return NextResponse.json({ ok: false, error: "Supabase Admin chưa cấu hình" }, { status: 500 });
  }

  let body: {
    action?: "upsert" | "delete" | "clear";
    record?: Record<string, unknown>;
    id?: string;
    maNV?: string;
    ngay?: string;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Dữ liệu không hợp lệ" }, { status: 400 });
  }

  const isAdmin = isPrivilegedFinanceAttendanceUser(auth.caller.email);
  const action = body.action || "upsert";

  if (action === "clear") {
    if (!isAdmin) {
      return NextResponse.json(
        { ok: false, error: "Chỉ sang@mimin.vn hoặc phi@mimin.vn mới được xóa toàn bộ dữ liệu." },
        { status: 403 },
      );
    }
    const { error } = await supabaseAdmin.from("cham_cong").delete().neq("id", "none");
    if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  }

  if (action === "delete") {
    if (!isAdmin) {
      return NextResponse.json(
        { ok: false, error: "Chỉ sang@mimin.vn hoặc phi@mimin.vn mới được xóa dòng chấm công." },
        { status: 403 },
      );
    }
    const id = String(body.id || "");
    if (!id) {
      return NextResponse.json({ ok: false, error: "Thiếu id bản ghi chấm công." }, { status: 400 });
    }
    const { error } = await supabaseAdmin.from("cham_cong").delete().eq("id", id);
    if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  }

  const rec = body.record;
  if (!rec || typeof rec !== "object") {
    return NextResponse.json({ ok: false, error: "Thiếu dữ liệu chấm công." }, { status: 400 });
  }

  const targetMaNV = String(rec.ma_nv ?? rec.maNV ?? "").trim();
  const targetNgay = String(rec.ngay ?? "").slice(0, 10);
  if (!targetMaNV || !targetNgay) {
    return NextResponse.json({ ok: false, error: "Thiếu mã nhân viên hoặc ngày." }, { status: 400 });
  }

  // Nhân sự không phải Admin chỉ được tự chấm công cho đúng mã nhân viên của mình
  if (!isAdmin) {
    if (!auth.caller.maNV || normalizeCode(auth.caller.maNV) !== normalizeCode(targetMaNV)) {
      return NextResponse.json(
        { ok: false, error: "Bạn chỉ có thể chấm công cho mã nhân viên của mình." },
        { status: 403 },
      );
    }
  }

  const rawAuthUserId = String(rec.auth_user_id ?? rec.authUserId ?? "");
  const payload = {
    id: String(rec.id || `CC-${targetMaNV}-${targetNgay}`),
    ma_nv: targetMaNV,
    auth_user_id: UUID_RE.test(rawAuthUserId)
      ? rawAuthUserId
      : UUID_RE.test(auth.caller.id)
        ? auth.caller.id
        : null,
    bo_phan: rec.bo_phan ?? rec.boPhan ?? null,
    ngay: targetNgay,
    trang_thai: rec.trang_thai ?? rec.trangThai ?? "di-lam",
    gio_vao: rec.gio_vao ?? rec.gioVao ?? null,
    gio_ra: rec.gio_ra ?? rec.gioRa ?? null,
    so_gio_tang_ca: Number(rec.so_gio_tang_ca ?? rec.soGioTangCa ?? 0),
    ghi_chu: rec.ghi_chu ?? rec.ghiChu ?? null,
    created_at: rec.created_at ?? rec.createdAt ?? new Date().toISOString(),
    updated_at: rec.updated_at ?? rec.updatedAt ?? new Date().toISOString(),
  };

  const { data, error } = await supabaseAdmin
    .from("cham_cong")
    .upsert(payload, { onConflict: "ma_nv,ngay" })
    .select("*")
    .maybeSingle();

  if (error) {
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, record: data });
}
