import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const action = String(body.action || "accept");
    const guestId = String(body.guestId || "").trim().slice(0, 120);
    const legalVersion = String(body.legalVersion || "").trim().slice(0, 32);

    if (!guestId || !legalVersion) {
      return NextResponse.json(
        { ok: false, error: "Thiếu guestId hoặc legalVersion" },
        { status: 400 }
      );
    }

    if (!supabaseAdmin) {
      return NextResponse.json({ ok: true, persisted: false });
    }

    const userAgent = (req.headers.get("user-agent") || "").slice(0, 400);

    if (action === "revoke") {
      const { error } = await supabaseAdmin
        .from("user_legal_consents")
        .update({ revoked_at: new Date().toISOString() })
        .eq("guest_id", guestId)
        .eq("legal_version", legalVersion)
        .is("revoked_at", null);

      return NextResponse.json({ ok: true, persisted: !error });
    }

    const audience = body.audience === "internal" ? "internal" : "public";
    const { error } = await supabaseAdmin.from("user_legal_consents").insert({
      user_id: body.userId ? String(body.userId).slice(0, 120) : null,
      user_email: body.userEmail ? String(body.userEmail).slice(0, 160) : null,
      guest_id: guestId,
      audience,
      legal_version: legalVersion,
      accepted_terms: Boolean(body.acceptedTerms),
      accepted_privacy: Boolean(body.acceptedPrivacy),
      accepted_nda: Boolean(body.acceptedNda),
      accepted_marketing: Boolean(body.acceptedMarketing),
      user_agent: userAgent,
      accepted_at: new Date().toISOString(),
    });

    if (error) {
      // Nếu bảng chưa được migrate trên Supabase, vẫn trả ok để không chặn trải nghiệm người dùng
      console.warn("[legal/consent] Supabase insert skipped:", error.message);
      return NextResponse.json({ ok: true, persisted: false });
    }

    return NextResponse.json({ ok: true, persisted: true });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Lỗi ghi nhận đồng ý" },
      { status: 500 }
    );
  }
}
