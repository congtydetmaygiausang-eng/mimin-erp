import crypto from "node:crypto";
import * as webpush from "web-push";
import { after, NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase/admin";
import {
  buildCommentDeepLink,
  extractUniqueMentions,
  formatMentionNotificationCopy,
  fromDbCommentRow,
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
      id?: string;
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

    const rawMentions = Array.isArray(body.mentions) ? body.mentions : [];
    const verifiedMentions = extractUniqueMentions(content, rawMentions);
    const hasMentions = verifiedMentions.length > 0;

    // Chạy song song các truy vấn đọc để phản hồi cực nhanh (<150ms)
    const [authorRes, allUsersRes, pushSubsRes] = await Promise.all([
      supabaseAdmin
        .from("users")
        .select('id,email,name,"maNV"')
        .eq("id", auth.caller.id)
        .maybeSingle(),
      hasMentions
        ? supabaseAdmin.from("users").select('id,email,name,"maNV","isActive"')
        : Promise.resolve({ data: null }),
      hasMentions
        ? supabaseAdmin.from("push_subscriptions").select("*")
        : Promise.resolve({ data: null }),
    ]);

    const authorProfile = authorRes.data;
    const authorName = authorProfile?.name || auth.caller.email || "Nhân sự";
    const authorEmail = normEmail(authorProfile?.email || auth.caller.email);
    const allUsers = allUsersRes.data || [];

    const resolvedMentions: CommentMention[] = verifiedMentions.map((m) => {
      const target = allUsers.find((u: any) => {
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

    const requestedId = String(body.id || "").trim();
    const commentId = /^CMT-[A-Za-z0-9_-]{6,48}$/.test(requestedId)
      ? requestedId
      : `CMT-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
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

    const deepLink = buildCommentDeepLink(stage, lenhCatId);
    const { title: notiTitle, body: notiBody } = formatMentionNotificationCopy({
      authorName,
      stage,
      lenhCatId,
      maSP,
      tenSP,
      content,
      mentions: resolvedMentions,
    });

    const commentInsertPromise = supabaseAdmin.from("lenh_cat_comments").insert(insertRow);
    const notificationInsertPromise = hasMentions
      ? supabaseAdmin.from("notifications").insert(
          resolvedMentions.map((m) => ({
            id: crypto.randomUUID(),
            user_id: m.userId || null,
            type: "mention",
            title: notiTitle,
            body: notiBody,
            link: deepLink,
            recipient_email: m.email || null,
            recipient_ma_nv: m.maNV || null,
            sender_name: authorName,
            sender_email: authorEmail,
            lenh_cat_id: lenhCatId,
            stage,
            comment_id: commentId,
            created_at: nowIso,
          }))
        )
      : Promise.resolve({ error: null });

    const [commentResult, notiResult] = await Promise.all([
      commentInsertPromise,
      notificationInsertPromise,
    ]);

    if (commentResult.error) {
      if (isMissingTableError(commentResult.error.message)) {
        return NextResponse.json(
          {
            error: "Bảng lenh_cat_comments chưa được tạo trên Supabase. Vui lòng chạy file SQL migration 20261215134500_lenh_cat_comments_and_mentions.sql.",
            missingTable: true,
          },
          { status: 503 }
        );
      }
      return NextResponse.json({ error: commentResult.error.message }, { status: 500 });
    }

    let notificationsCreated = hasMentions ? resolvedMentions.length : 0;
    if (hasMentions && notiResult.error) {
      // Fallback schema cơ bản nếu bảng notifications thiếu cột mở rộng
      const baseRows = resolvedMentions.map((m) => ({
        id: crypto.randomUUID(),
        user_id: m.userId || null,
        type: "mention",
        title: notiTitle,
        body: notiBody,
        link: deepLink,
        created_at: nowIso,
      }));
      const { error: baseNotiErr } = await supabaseAdmin.from("notifications").insert(baseRows);
      notificationsCreated = baseNotiErr ? 0 : baseRows.length;
    }

    let expectedPushCount = 0;
    const missingPushRecipients: CommentMention[] = [];

    if (hasMentions) {
      const pushReady = configureWebPush();
      const allSubs = (pushSubsRes.data || []) as Array<Record<string, any>>;
      const dispatchTargets: Array<{ endpoint: string; authKey: string; p256dhKey: string }> = [];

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

        let validSubForRecipient = 0;
        for (const sub of matchedSubs) {
          const authKey = String(sub.auth_key || sub.auth || "");
          const p256dhKey = String(sub.p256dh_key || sub.p256dh || "");
          if (!sub.endpoint || !authKey || !p256dhKey) continue;
          validSubForRecipient += 1;
          dispatchTargets.push({ endpoint: String(sub.endpoint), authKey, p256dhKey });
        }
        expectedPushCount += validSubForRecipient;
        if (validSubForRecipient === 0) {
          missingPushRecipients.push(m);
        }
      }

      // Bắn Web Push song song ngay sau khi trả response (không làm khựng UI khi bấm Gửi)
      if (dispatchTargets.length > 0 && supabaseAdmin) {
        const adminClient = supabaseAdmin;
        const payloadStr = JSON.stringify({
          title: notiTitle,
          body: notiBody,
          icon: "/icons/icon-192.png",
          badge: "/icons/badge-96.png",
          tag: `mention-${lenhCatId}-${stage}`,
          requireInteraction: true,
          data: { link: deepLink, lenhCatId, stage, commentId },
        });

        after(async () => {
          const staleEndpoints: string[] = [];
          await Promise.allSettled(
            dispatchTargets.map(async (target) => {
              try {
                await webpush.sendNotification(
                  {
                    endpoint: target.endpoint,
                    keys: { auth: target.authKey, p256dh: target.p256dhKey },
                  },
                  payloadStr,
                  { timeout: 5000 }
                );
              } catch (pushErr: any) {
                const statusCode = Number(pushErr?.statusCode || 0);
                if (statusCode === 404 || statusCode === 410) {
                  staleEndpoints.push(target.endpoint);
                }
              }
            })
          );
          if (staleEndpoints.length > 0) {
            await adminClient.from("push_subscriptions").delete().in("endpoint", staleEndpoints);
          }
        });
      }
    }

    return NextResponse.json({
      ok: true,
      comment: fromDbCommentRow(insertRow as unknown as Record<string, unknown>),
      notificationsCreated,
      pushedCount: expectedPushCount,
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
