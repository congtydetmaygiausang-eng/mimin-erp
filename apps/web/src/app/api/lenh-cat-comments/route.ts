import crypto from "node:crypto";
import * as webpush from "web-push";
import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase/admin";
import {
  buildCommentDeepLink,
  extractUniqueMentions,
  fromDbCommentRow,
  STAGE_COMMENT_LABELS,
  type CommentMention,
} from "@/lib/lenh-cat-comments";
import { VAPID_PUBLIC_KEY } from "@/lib/push-vapid";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function normCode(value?: string | null): string {
  return String(value || "").replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
}

function normEmail(value?: string | null): string {
  return String(value || "").trim().toLowerCase();
}

function normalizeName(value?: string | null): string {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .trim()
    .toLowerCase();
}

function isMissingTableError(message?: string): boolean {
  const m = String(message || "").toLowerCase();
  return m.includes("does not exist") || m.includes("42p01") || m.includes("schema cache");
}

function configureWebPush(): boolean {
  const pub = (process.env.VAPID_PUBLIC_KEY || VAPID_PUBLIC_KEY || "").trim();
  const priv = (process.env.VAPID_PRIVATE_KEY || "").trim();
  const subject = (process.env.VAPID_SUBJECT || "mailto:admin@mimin.vn").trim();
  if (!pub || !priv) return false;
  webpush.setVapidDetails(subject, pub, priv);
  return true;
}

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if (!auth.ok) return auth.response;
  if (!supabaseAdmin) {
    return NextResponse.json({ error: "Supabase Admin chưa cấu hình" }, { status: 500 });
  }

  try {
    const lenhCatId = req.nextUrl.searchParams.get("lenhCatId");
    let query = supabaseAdmin
      .from("lenh_cat_comments")
      .select("*")
      .order("created_at", { ascending: true });

    if (lenhCatId) {
      query = query.eq("lenh_cat_id", lenhCatId);
    } else {
      query = query.limit(500);
    }

    const { data, error } = await query;
    if (error) {
      if (isMissingTableError(error.message)) {
        return NextResponse.json({ comments: [], missingTable: true });
      }
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({
      comments: (data || []).map((row) => fromDbCommentRow(row as Record<string, unknown>)),
    });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req);
  if (!auth.ok) return auth.response;
  if (!supabaseAdmin) {
    return NextResponse.json({ error: "Supabase Admin chưa cấu hình" }, { status: 500 });
  }

  try {
    const body = (await req.json()) as {
      lenhCatId?: string;
      maSP?: string;
      tenSP?: string;
      stage?: string;
      content?: string;
      mentions?: CommentMention[];
    };

    const lenhCatId = String(body.lenhCatId || "").trim();
    const stage = String(body.stage || "lenh-cat").trim();
    const content = String(body.content || "").trim();
    const maSP = String(body.maSP || "").trim();
    const tenSP = String(body.tenSP || "").trim();

    if (!lenhCatId || !content) {
      return NextResponse.json({ error: "Thiếu mã lệnh cắt hoặc nội dung bình luận" }, { status: 400 });
    }
    if (content.length > 2000) {
      return NextResponse.json({ error: "Nội dung bình luận tối đa 2000 ký tự" }, { status: 400 });
    }

    const { data: authorProfile } = await supabaseAdmin
      .from("users")
      .select('id,email,name,"maNV"')
      .eq("id", auth.caller.id)
      .maybeSingle();

    const authorName = authorProfile?.name || auth.caller.email || "Nhân sự";
    const authorEmail = normEmail(authorProfile?.email || auth.caller.email);

    const rawMentions = Array.isArray(body.mentions) ? body.mentions : [];
    const verifiedMentions = extractUniqueMentions(content, rawMentions);

    // Đối chiếu danh sách users thực tế trên Supabase để lấy đúng userId / email / maNV
    const { data: allUsers } = await supabaseAdmin
      .from("users")
      .select('id,email,name,"maNV","isActive"');

    const resolvedMentions: CommentMention[] = verifiedMentions.map((m) => {
      const target = (allUsers || []).find((u: any) => {
        if (m.userId && u.id === m.userId) return true;
        if (m.email && normEmail(u.email) === normEmail(m.email)) return true;
        if (m.maNV && u.maNV && normCode(u.maNV) === normCode(m.maNV)) return true;
        return normalizeName(u.name) === normalizeName(m.name);
      });
      return {
        ...m,
        userId: target?.id || m.userId,
        email: normEmail(target?.email || m.email) || undefined,
        maNV: target?.maNV || m.maNV,
        name: target?.name || m.name,
      };
    });

    const commentId = `CMT-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const nowIso = new Date().toISOString();

    const insertRow = {
      id: commentId,
      lenh_cat_id: lenhCatId,
      stage,
      author_id: auth.caller.id,
      author_name: authorName,
      author_email: authorEmail,
      content,
      mentions: resolvedMentions,
      created_at: nowIso,
      updated_at: nowIso,
    };

    const { error: insertErr } = await supabaseAdmin.from("lenh_cat_comments").insert(insertRow);
    if (insertErr) {
      if (isMissingTableError(insertErr.message)) {
        return NextResponse.json(
          {
            error: "Bảng lenh_cat_comments chưa được tạo trên Supabase. Vui lòng chạy file SQL migration 20261215134500_lenh_cat_comments_and_mentions.sql.",
            missingTable: true,
          },
          { status: 503 }
        );
      }
      return NextResponse.json({ error: insertErr.message }, { status: 500 });
    }

    const stageLabel = STAGE_COMMENT_LABELS[stage] || stage;
    const orderLabel = maSP ? `${lenhCatId} (${maSP})` : lenhCatId;
    const deepLink = buildCommentDeepLink(stage, lenhCatId);
    const previewBody = `${authorName}: ${content.length > 140 ? `${content.slice(0, 140)}…` : content}`;
    const notiTitle = `💬 ${authorName} nhắc bạn ở ${stageLabel} · ${orderLabel}`;

    let notificationsCreated = 0;
    let pushedCount = 0;
    const missingPushRecipients: CommentMention[] = [];

    if (resolvedMentions.length > 0) {
      // 1. Tạo thông báo trên Chuông cho từng nhân sự được tag
      const extendedRows = resolvedMentions.map((m) => ({
        id: crypto.randomUUID(),
        user_id: m.userId || null,
        type: "mention",
        title: notiTitle,
        body: tenSP ? `${tenSP} — ${previewBody}` : previewBody,
        link: deepLink,
        recipient_email: m.email || null,
        recipient_ma_nv: m.maNV || null,
        sender_name: authorName,
        sender_email: authorEmail,
        lenh_cat_id: lenhCatId,
        stage,
        comment_id: commentId,
        created_at: nowIso,
      }));

      const { error: notiErr } = await supabaseAdmin.from("notifications").insert(extendedRows);
      if (notiErr) {
        // Fallback nếu bảng notifications chưa chạy migration thêm các cột mở rộng
        const baseRows = resolvedMentions.map((m) => ({
          id: crypto.randomUUID(),
          user_id: m.userId || null,
          type: "mention",
          title: notiTitle,
          body: tenSP ? `${tenSP} — ${previewBody}` : previewBody,
          link: deepLink,
          created_at: nowIso,
        }));
        const { error: baseNotiErr } = await supabaseAdmin.from("notifications").insert(baseRows);
        if (!baseNotiErr) notificationsCreated = baseRows.length;
      } else {
        notificationsCreated = extendedRows.length;
      }

      // 2. Gửi Web Push trực tiếp về điện thoại đã bật thông báo
      const pushReady = configureWebPush();
      const { data: pushSubs } = await supabaseAdmin.from("push_subscriptions").select("*");
      const allSubs = (pushSubs || []) as Array<Record<string, any>>;
      const staleEndpoints: string[] = [];

      for (const m of resolvedMentions) {
        const matchedSubs = allSubs.filter((sub) => {
          if (m.userId && sub.user_id && sub.user_id === m.userId) return true;
          if (m.email && sub.user_email && normEmail(sub.user_email) === normEmail(m.email)) return true;
          if (m.maNV && sub.ma_nv && normCode(sub.ma_nv) === normCode(m.maNV)) return true;
          const subUserName = normalizeName(sub.user_name);
          if (subUserName && (subUserName === normalizeName(m.name) || (m.email && subUserName === normEmail(m.email)))) {
            return true;
          }
          return false;
        });

        if (!pushReady || matchedSubs.length === 0) {
          missingPushRecipients.push(m);
          continue;
        }

        const payloadStr = JSON.stringify({
          title: notiTitle,
          body: previewBody,
          icon: "/icons/icon-192.png",
          badge: "/icons/badge-96.png",
          tag: `mention-${lenhCatId}-${stage}`,
          requireInteraction: true,
          data: { link: deepLink, lenhCatId, stage, commentId },
        });

        let recipientDelivered = 0;
        for (const sub of matchedSubs) {
          const authKey = String(sub.auth_key || sub.auth || "");
          const p256dhKey = String(sub.p256dh_key || sub.p256dh || "");
          if (!sub.endpoint || !authKey || !p256dhKey) continue;
          try {
            await webpush.sendNotification(
              {
                endpoint: sub.endpoint,
                keys: { auth: authKey, p256dh: p256dhKey },
              },
              payloadStr
            );
            recipientDelivered += 1;
            pushedCount += 1;
          } catch (pushErr: any) {
            const statusCode = Number(pushErr?.statusCode || 0);
            if (statusCode === 404 || statusCode === 410) {
              staleEndpoints.push(String(sub.endpoint));
            }
          }
        }
        if (recipientDelivered === 0) {
          missingPushRecipients.push(m);
        }
      }

      if (staleEndpoints.length > 0) {
        await supabaseAdmin
          .from("push_subscriptions")
          .delete()
          .in("endpoint", staleEndpoints);
      }
    }

    return NextResponse.json({
      ok: true,
      comment: fromDbCommentRow(insertRow as unknown as Record<string, unknown>),
      notificationsCreated,
      pushedCount,
      missingPushRecipients,
    });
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
    const id = req.nextUrl.searchParams.get("id") || "";
    if (!id) {
      return NextResponse.json({ error: "Thiếu id bình luận" }, { status: 400 });
    }

    const { data: existing, error: fetchErr } = await supabaseAdmin
      .from("lenh_cat_comments")
      .select("id,author_id")
      .eq("id", id)
      .maybeSingle();

    if (fetchErr) {
      return NextResponse.json({ error: fetchErr.message }, { status: 500 });
    }
    if (!existing) {
      return NextResponse.json({ error: "Không tìm thấy bình luận" }, { status: 404 });
    }

    if (existing.author_id !== auth.caller.id && auth.caller.role !== "admin") {
      return NextResponse.json({ error: "Chỉ người viết hoặc Admin mới được xóa bình luận này" }, { status: 403 });
    }

    const { error: delErr } = await supabaseAdmin.from("lenh_cat_comments").delete().eq("id", id);
    if (delErr) {
      return NextResponse.json({ error: delErr.message }, { status: 500 });
    }
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
