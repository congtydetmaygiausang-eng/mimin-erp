// POST /api/auth/login - xác thực mật khẩu cho các tài khoản "demo/fallback"
// (nguồn lib/users.server.ts) NGAY TRÊN SERVER, không còn so sánh mật khẩu ở
// trình duyệt. Trước đây session-provider.tsx import trực tiếp lib/users.ts
// (chứa password thật) để so sánh - toàn bộ mảng đó bị bundle xuống mọi client.
import { NextRequest, NextResponse } from "next/server";
import { findUserByEmailFull } from "@/lib/users.server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { FALLBACK_AUTH_COOKIE, signFallbackSession } from "@/lib/server-session";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  let body: { email?: string; password?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Body không hợp lệ" }, { status: 400 });
  }

  const email = (body.email || "").trim().toLowerCase();
  const password = body.password || "";
  if (!email || !password) {
    return NextResponse.json({ ok: false, error: "Thiếu email hoặc mật khẩu" }, { status: 400 });
  }

  const record = findUserByEmailFull(email);
  if (!record || record.password !== password) {
    // Không tiết lộ "email không tồn tại" hay "sai mật khẩu" riêng biệt - tránh dò email
    return NextResponse.json({ ok: false, error: "Email hoặc mật khẩu không đúng" }, { status: 401 });
  }

  let resolvedUserId = record.id;
  let supabaseSynced = false;

  // Đồng bộ tự động sang Supabase Auth + public.users để tài khoản có JWT Realtime thật
  if (supabaseAdmin) {
    try {
      const { data: existingProfile } = await supabaseAdmin
        .from("users")
        .select("id")
        .ilike("email", record.email)
        .maybeSingle();

      if (existingProfile?.id) {
        resolvedUserId = existingProfile.id;
        await supabaseAdmin.auth.admin.updateUserById(existingProfile.id, {
          password,
          email_confirm: true,
          user_metadata: {
            full_name: record.name,
            role: record.role,
            maNV: record.maNV,
            phongBan: record.phongBan,
            laCongNhan: record.laCongNhan,
            has_set_password: true,
          },
          app_metadata: {
            role: record.role,
            provider: "email",
            providers: ["email"],
          },
        });
        await supabaseAdmin.from("users").upsert({
          id: existingProfile.id,
          email: record.email.toLowerCase(),
          name: record.name,
          role: record.role,
          chucVu: record.chucVu || record.role,
          phongBan: record.phongBan || "khac",
          maNV: record.maNV || null,
          laCongNhan: record.laCongNhan ?? false,
          isActive: true,
        });
        supabaseSynced = true;
      } else {
        const { data: createdAuth, error: createErr } = await supabaseAdmin.auth.admin.createUser({
          email: record.email.toLowerCase(),
          password,
          email_confirm: true,
          user_metadata: {
            full_name: record.name,
            role: record.role,
            maNV: record.maNV,
            phongBan: record.phongBan,
            laCongNhan: record.laCongNhan,
            has_set_password: true,
          },
          app_metadata: {
            role: record.role,
            provider: "email",
            providers: ["email"],
          },
        });

        let authId = createdAuth?.user?.id;
        if (!authId && createErr) {
          const { data: listed } = await supabaseAdmin.auth.admin.listUsers({ perPage: 200 });
          const matched = listed?.users?.find(
            (u) => (u.email || "").toLowerCase() === record.email.toLowerCase(),
          );
          if (matched?.id) {
            authId = matched.id;
            await supabaseAdmin.auth.admin.updateUserById(authId, {
              password,
              email_confirm: true,
              user_metadata: {
                full_name: record.name,
                role: record.role,
                maNV: record.maNV,
                phongBan: record.phongBan,
                laCongNhan: record.laCongNhan,
                has_set_password: true,
              },
              app_metadata: {
                role: record.role,
                provider: "email",
                providers: ["email"],
              },
            });
          }
        }

        if (authId) {
          resolvedUserId = authId;
          await supabaseAdmin.from("users").upsert({
            id: authId,
            email: record.email.toLowerCase(),
            name: record.name,
            role: record.role,
            chucVu: record.chucVu || record.role,
            phongBan: record.phongBan || "khac",
            maNV: record.maNV || null,
            laCongNhan: record.laCongNhan ?? false,
            isActive: true,
          });
          supabaseSynced = true;
        }
      }
    } catch {
      // Nếu Supabase Auth tạm lỗi vẫn cho đăng nhập fallback kèm signed server cookie
    }
  }

  const cookieToken = signFallbackSession({
    id: resolvedUserId,
    email: record.email.toLowerCase(),
    role: record.role,
    maNV: record.maNV,
  });

  // Trả về đúng các field công khai - KHÔNG bao giờ trả password/passwordHash
  const res = NextResponse.json({
    ok: true,
    supabaseSynced,
    user: {
      id: resolvedUserId,
      email: record.email,
      name: record.name,
      role: record.role,
      chucVu: record.chucVu,
      maNV: record.maNV,
      phongBan: record.phongBan,
      donGia: record.donGia,
      laCongNhan: record.laCongNhan,
    },
  });

  res.cookies.set(FALLBACK_AUTH_COOKIE, cookieToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 7 * 24 * 3600,
  });

  return res;
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.delete(FALLBACK_AUTH_COOKIE);
  return res;
}
