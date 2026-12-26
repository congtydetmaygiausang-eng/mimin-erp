import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { USERS } from "@/lib/users";

interface UserRow {
  id: string;
  email?: string | null;
  name?: string | null;
  maNV?: string | null;
  is_active?: boolean | null;
}

interface OrderTaskItem {
  maLenh: string;
  tenSP: string;
  stageLabel: string;
  hanGiao: string;
  isUrgent: boolean;
}

const ASSIGNEE_FIELDS: Array<{ field: string; stage: string }> = [
  { field: "phu_trach_sx", stage: "Điều phối SX" },
  { field: "phu_trach_cat", stage: "Tổ Cắt" },
  { field: "phu_trach_in", stage: "In / Thêu" },
  { field: "phu_trach_may", stage: "Tổ May" },
  { field: "phu_trach_qc", stage: "QC Kiểm hàng" },
  { field: "phu_trach_khuy", stage: "Khuy nút" },
  { field: "phu_trach_ui", stage: "Tổ Ủi" },
  { field: "phu_trach_dong_goi", stage: "Đóng gói" },
  { field: "nguoi_phu_trach", stage: "Phụ trách chung" },
];

function normKey(v: unknown): string {
  return String(v || "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export async function POST(req: Request) {
  if (!supabaseAdmin) {
    return NextResponse.json(
      { ok: false, error: "Thiếu SUPABASE_SERVICE_ROLE_KEY trên server." },
      { status: 500 }
    );
  }

  try {
    const body = (await req.json().catch(() => ({}))) as { force?: boolean };
    const force = Boolean(body.force);

    const now = new Date();
    const todayIso = now.toISOString().slice(0, 10);
    const tomorrowDate = new Date(now.getTime() + 86_400_000);
    const tomorrowIso = tomorrowDate.toISOString().slice(0, 10);

    const [usersRes, ordersRes, existingNotiRes] = await Promise.all([
      supabaseAdmin.from("users").select('id, email, name, "maNV", is_active').limit(200),
      supabaseAdmin
        .from("lenh_cat")
        .select("*")
        .neq("trang_thai", "Hoan_thanh")
        .limit(200),
      supabaseAdmin
        .from("notifications")
        .select("user_id, recipient_email, recipient_ma_nv, title, created_at")
        .eq("type", "agent_next_day_plan")
        .gte("created_at", `${todayIso}T00:00:00.000Z`)
        .limit(300),
    ]);

    const dbUsers = (usersRes.data || []) as UserRow[];
    const users: UserRow[] = [...dbUsers];
    for (const u of USERS) {
      if (u.isMock) continue;
      const exists = users.some(
        (x) =>
          (x.email && u.email && normKey(x.email) === normKey(u.email)) ||
          (x.maNV && u.maNV && normKey(x.maNV) === normKey(u.maNV))
      );
      if (!exists) {
        users.push({
          id: u.id,
          email: u.email,
          name: u.name,
          maNV: u.maNV || null,
          is_active: true,
        });
      }
    }
    const orders = (ordersRes.data || []) as Record<string, unknown>[];
    const alreadySentToday = (existingNotiRes.data || []) as Array<Record<string, unknown>>;

    const findUserForAssignee = (rawAssignee: unknown): UserRow | undefined => {
      const key = normKey(rawAssignee);
      if (!key || key === "-" || key === "—") return undefined;
      return users.find((u) => {
        if (u.is_active === false) return false;
        const ma = normKey(u.maNV);
        const em = normKey(u.email);
        const nm = normKey(u.name);
        return (
          (ma && (ma === key || key.includes(ma))) ||
          (em && em === key) ||
          (nm && (nm === key || key.includes(nm)))
        );
      });
    };

    // Gom việc ngày mai theo từng user thật
    const tasksByUserId = new Map<string, { user: UserRow; tasks: OrderTaskItem[] }>();

    for (const order of orders) {
      const maLenh = String(order.ma_lenh || order.maLenh || order.id || "").trim();
      if (!maLenh) continue;
      const tenSP = String(order.ten_sp || order.tenSP || order.ma_sp || order.maSP || "Đơn hàng").trim();
      const hanGiao = String(order.han_giao || order.hanGiao || "").slice(0, 10);
      const isUrgent = Boolean(hanGiao && hanGiao <= tomorrowIso);

      const matchedUsersForOrder = new Map<string, string[]>();
      const registerMatch = (raw: unknown, stageName: string) => {
        if (!raw) return;
        const user = findUserForAssignee(raw);
        if (!user) return;
        const list = matchedUsersForOrder.get(user.id) || [];
        if (!list.includes(stageName)) list.push(stageName);
        matchedUsersForOrder.set(user.id, list);
      };

      for (const { field, stage } of ASSIGNEE_FIELDS) {
        registerMatch(order[field], stage);
      }
      registerMatch(order.phu_trach_so_do ?? order.phuTrachSoDo, "Sơ đồ cắt");
      registerMatch(order.phuTrachSX, "Điều phối SX");
      registerMatch(order.phuTrachCat, "Tổ Cắt");

      const phanCongRaw = order.phan_cong ?? order.phanCong;
      const phanCongArr = Array.isArray(phanCongRaw)
        ? (phanCongRaw as Array<Record<string, unknown>>)
        : [];
      for (const pc of phanCongArr) {
        const stageName = String(pc.tenCongDoan || pc.ten_cong_doan || pc.congDoan || "Công đoạn SX");
        registerMatch(pc.nguoiMa || pc.nguoi_ma, stageName);
        registerMatch(pc.nguoiTen || pc.nguoi_ten, stageName);
      }

      for (const [uid, stages] of matchedUsersForOrder.entries()) {
        const userObj = users.find((u) => u.id === uid);
        if (!userObj) continue;
        const entry = tasksByUserId.get(uid) || { user: userObj, tasks: [] };
        entry.tasks.push({
          maLenh,
          tenSP,
          stageLabel: stages.join(", "),
          hanGiao: hanGiao || "Chưa chốt",
          isUrgent,
        });
        tasksByUserId.set(uid, entry);
      }
    }

    const notificationsToInsert: Array<Record<string, unknown>> = [];
    const recipientsSummary: Array<{
      name: string;
      maNV: string;
      email: string;
      taskCount: number;
    }> = [];

    for (const { user, tasks } of tasksByUserId.values()) {
      if (tasks.length === 0) continue;

      if (!force) {
        const dup = alreadySentToday.some(
          (n) =>
            String(n.user_id || "") === user.id ||
            (user.maNV && normKey(n.recipient_ma_nv) === normKey(user.maNV))
        );
        if (dup) continue;
      }

      // Ưu tiên lệnh trễ/cận hạn lên đầu
      tasks.sort((a, b) => Number(b.isUrgent) - Number(a.isUrgent));
      const topTasks = tasks.slice(0, 5);
      const firstCode = topTasks[0]?.maLenh;

      const lines = topTasks.map(
        (t) =>
          `• ${t.maLenh} (${t.tenSP}) — Khâu: ${t.stageLabel} · Hạn: ${t.hanGiao}${t.isUrgent ? " [Ưu tiên]" : ""}`
      );
      const extraNote =
        tasks.length > 5 ? `\n(+ ${tasks.length - 5} lệnh khác đang phụ trách)` : "";

      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        user.id
      );

      notificationsToInsert.push({
        id: crypto.randomUUID(),
        user_id: isUuid ? user.id : null,
        type: "agent_next_day_plan",
        title: `Việc ngày mai (${tomorrowIso}) · ${tasks.length} lệnh cần xử lý`,
        body: `Mavis AI tổng hợp công việc ngày mai cho ${user.name || user.maNV || "bạn"}:\n${lines.join("\n")}${extraNote}`,
        link: firstCode ? `/lenh-cat/?id=${encodeURIComponent(firstCode)}` : "/lenh-cat/",
        recipient_email: user.email || null,
        recipient_ma_nv: user.maNV || null,
        sender_name: "Mavis (Điều phối AI)",
        sender_email: "mavis-ai@mimin.vn",
        created_at: now.toISOString(),
      });

      recipientsSummary.push({
        name: user.name || user.email || user.id,
        maNV: user.maNV || "",
        email: user.email || "",
        taskCount: tasks.length,
      });
    }

    if (notificationsToInsert.length > 0) {
      const { error: insErr } = await supabaseAdmin
        .from("notifications")
        .insert(notificationsToInsert);

      if (insErr) {
        // Fallback nếu bảng notifications dùng schema tối giản
        const fallbackRows = notificationsToInsert.map((r) => ({
          id: r.id,
          user_id: r.user_id,
          type: r.type,
          title: r.title,
          body: r.body,
          link: r.link,
          created_at: r.created_at,
        }));
        const { error: fbErr } = await supabaseAdmin
          .from("notifications")
          .insert(fallbackRows);
        if (fbErr) {
          return NextResponse.json({ ok: false, error: fbErr.message }, { status: 500 });
        }
      }
    }

    return NextResponse.json({
      ok: true,
      date: todayIso,
      tomorrow: tomorrowIso,
      sentCount: notificationsToInsert.length,
      recipients: recipientsSummary,
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Lỗi gửi thông báo tự động" },
      { status: 500 }
    );
  }
}
