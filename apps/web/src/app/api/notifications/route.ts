import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { doesNotificationBelongToUser } from "@/lib/lenh-cat-comments";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if (!auth.ok) return auth.response;
  if (!supabaseAdmin) {
    return NextResponse.json({ error: "Supabase Admin chưa cấu hình" }, { status: 500 });
  }

  try {
    const { data: callerProfile } = await supabaseAdmin
      .from("users")
      .select('id,email,"maNV"')
      .eq("id", auth.caller.id)
      .maybeSingle();

    const { data, error } = await supabaseAdmin
      .from("notifications")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(100);

    if (error) {
      return NextResponse.json({ notifications: [], error: error.message }, { status: 200 });
    }

    const identity = {
      id: auth.caller.id,
      email: callerProfile?.email || auth.caller.email,
      maNV: callerProfile?.maNV || null,
    };

    const mine = (data || []).filter((row) =>
      doesNotificationBelongToUser(row as Record<string, any>, identity)
    );

    return NextResponse.json({ notifications: mine });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  const auth = await requireAuth(req);
  if (!auth.ok) return auth.response;
  if (!supabaseAdmin) {
    return NextResponse.json({ error: "Supabase Admin chưa cấu hình" }, { status: 500 });
  }

  try {
    const body = (await req.json()) as { id?: string; markAll?: boolean };
    const nowIso = new Date().toISOString();

    if (body.markAll) {
      const { data: callerProfile } = await supabaseAdmin
        .from("users")
        .select('id,email,"maNV"')
        .eq("id", auth.caller.id)
        .maybeSingle();

      const identity = {
        id: auth.caller.id,
        email: callerProfile?.email || auth.caller.email,
        maNV: callerProfile?.maNV || null,
      };

      const { data: rows } = await supabaseAdmin
        .from("notifications")
        .select("id,user_id,recipient_email,recipient_ma_nv")
        .is("read_at", null)
        .limit(200);

      const idsToUpdate = (rows || [])
        .filter((row) => doesNotificationBelongToUser(row as Record<string, any>, identity))
        .map((row) => String(row.id));

      if (idsToUpdate.length > 0) {
        await supabaseAdmin
          .from("notifications")
          .update({ read_at: nowIso })
          .in("id", idsToUpdate);
      }
      return NextResponse.json({ ok: true, updated: idsToUpdate.length });
    }

    const id = String(body.id || "").trim();
    if (!id) {
      return NextResponse.json({ error: "Thiếu id thông báo" }, { status: 400 });
    }

    const { error } = await supabaseAdmin
      .from("notifications")
      .update({ read_at: nowIso })
      .eq("id", id);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
