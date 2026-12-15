import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req);
  if (!auth.ok) return auth.response;
  if (!supabaseAdmin) {
    return NextResponse.json({ error: "Supabase Admin chưa cấu hình" }, { status: 500 });
  }

  try {
    const body = (await req.json()) as {
      endpoint?: string;
      authKey?: string;
      p256dhKey?: string;
    };
    const endpoint = String(body.endpoint || "").trim();
    const authKey = String(body.authKey || "").trim();
    const p256dhKey = String(body.p256dhKey || "").trim();
    if (!endpoint || !authKey || !p256dhKey) {
      return NextResponse.json({ error: "Thiếu thông tin đăng ký Web Push" }, { status: 400 });
    }

    const { data: userProfile } = await supabaseAdmin
      .from("users")
      .select('id,email,name,"maNV"')
      .eq("id", auth.caller.id)
      .maybeSingle();

    const userName = userProfile?.name || auth.caller.email || "user";
    const userEmail = (userProfile?.email || auth.caller.email || "").toLowerCase() || null;
    const maNV = userProfile?.maNV || null;

    const fullPayload = {
      user_id: auth.caller.id,
      user_email: userEmail,
      ma_nv: maNV,
      user_name: userName,
      endpoint,
      auth_key: authKey,
      p256dh_key: p256dhKey,
      updated_at: new Date().toISOString(),
    };

    const { error: fullErr } = await supabaseAdmin
      .from("push_subscriptions")
      .upsert(fullPayload, { onConflict: "endpoint" });

    if (fullErr) {
      // Fallback tương thích schema cũ nếu chưa chạy migration bổ sung cột
      const { error: legacyErr } = await supabaseAdmin
        .from("push_subscriptions")
        .upsert(
          {
            user_name: userName,
            endpoint,
            auth_key: authKey,
            p256dh_key: p256dhKey,
          },
          { onConflict: "endpoint" }
        );
      if (legacyErr) {
        return NextResponse.json({ error: legacyErr.message }, { status: 500 });
      }
    }

    return NextResponse.json({ ok: true, userName, userEmail, maNV });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const auth = await requireAuth(req);
  if (!auth.ok) return auth.response;
  if (!supabaseAdmin) {
    return NextResponse.json({ error: "Supabase Admin chưa cấu hình" }, { status: 500 });
  }

  try {
    const body = (await req.json().catch(() => ({}))) as { endpoint?: string };
    const endpoint = String(body.endpoint || "").trim();
    if (!endpoint) {
      return NextResponse.json({ error: "Thiếu endpoint" }, { status: 400 });
    }
    const { error } = await supabaseAdmin
      .from("push_subscriptions")
      .delete()
      .eq("endpoint", endpoint);
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
