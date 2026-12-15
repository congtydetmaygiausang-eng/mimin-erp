import type { LenhCat } from "./data/lenh-cat-store";
import { normalizeSearchText } from "./assignee-search";
import {
  isCuttingStage,
  isDongGoiStage,
  isInTheuStage,
  isKhuyNutStage,
  isMayStage,
  isQCStage,
  isUiStage,
} from "./production-stage-order";
import { USERS } from "./users";

export type CommentStageKey =
  | "lenh-cat"
  | "cat"
  | "in-theu"
  | "may"
  | "qc"
  | "khuy-nut"
  | "ui"
  | "dong-goi"
  | "hoan-thien";

export interface CommentMention {
  key: string;
  userId?: string;
  email?: string;
  maNV?: string;
  name: string;
  role?: string;
  phone?: string;
  stageOwnerLabel?: string;
}

export interface LenhCatComment {
  id: string;
  lenhCatId: string;
  stage: CommentStageKey | string;
  authorId: string;
  authorName: string;
  authorEmail: string;
  content: string;
  mentions: CommentMention[];
  createdAt: string;
  updatedAt?: string;
}

export interface DirectoryUserLite {
  id?: string;
  email?: string;
  name?: string;
  maNV?: string | null;
  role?: string;
  chucVu?: string | null;
  phongBan?: string | null;
  sdt?: string | null;
  isActive?: boolean;
}

export interface NhanSuLite {
  maNV?: string;
  ma_nv?: string;
  hoTen?: string;
  ho_ten?: string;
  email?: string;
  sdt?: string;
  boPhan?: string;
  chucVu?: string;
  taiKhoan?: string;
}

export interface MentionCandidate extends CommentMention {
  isStageOwner: boolean;
  isOrderOwner: boolean;
  subtitle: string;
}

export interface DbNotificationRecord {
  id: string;
  user_id?: string | null;
  type: string;
  title: string;
  body: string;
  link?: string | null;
  read_at?: string | null;
  created_at: string;
  recipient_email?: string | null;
  recipient_ma_nv?: string | null;
  sender_name?: string | null;
  sender_email?: string | null;
  lenh_cat_id?: string | null;
  stage?: string | null;
  comment_id?: string | null;
}

export const STAGE_COMMENT_LABELS: Record<string, string> = {
  "lenh-cat": "Lệnh cắt",
  cat: "Tổ Cắt",
  "in-theu": "In / Thêu",
  may: "Tổ May",
  qc: "QC",
  "khuy-nut": "Khuy nút",
  ui: "Tổ Ủi",
  "dong-goi": "Đóng gói nhập kho",
  "hoan-thien": "Hoàn thiện",
};

export const STAGE_COMMENT_ROUTES: Record<string, string> = {
  "lenh-cat": "/lenh-cat/",
  cat: "/to-cat-work/",
  "in-theu": "/ui-intd/",
  may: "/to-may-work/",
  qc: "/to-qc-work/",
  "khuy-nut": "/ui-khuy-nut/",
  ui: "/ui-ui/",
  "dong-goi": "/ui-dong-goi/",
  "hoan-thien": "/to-ht-work/",
};

function normCode(value?: string | null): string {
  return String(value || "").replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
}

function normEmail(value?: string | null): string {
  return String(value || "").trim().toLowerCase();
}

function matchesPhanCongStage(pc: any, stage: string): boolean {
  const id = String(pc?.id || "").toLowerCase();
  const name = normalizeSearchText(pc?.tenCongDoan || "");
  switch (stage) {
    case "lenh-cat":
      return true;
    case "cat":
      return isCuttingStage(pc) && !isInTheuStage(pc) && !isMayStage(pc);
    case "in-theu":
      return isInTheuStage(pc);
    case "may":
      return isMayStage(pc);
    case "qc":
      return isQCStage(pc);
    case "khuy-nut":
      return isKhuyNutStage(pc);
    case "ui":
      return isUiStage(pc);
    case "dong-goi":
      return isDongGoiStage(pc);
    case "hoan-thien":
      return id.includes("hoan") || name.includes("hoan thien");
    default:
      return false;
  }
}

export function buildCommentDeepLink(stage: string, lenhCatId: string): string {
  const baseRoute = STAGE_COMMENT_ROUTES[stage] || "/lenh-cat/";
  const params = new URLSearchParams({
    highlight: lenhCatId,
    comment: "1",
  });
  return `${baseRoute}?${params.toString()}`;
}

/**
 * Rút gọn nội dung bình luận để hiển thị thông báo ngắn gọn, chuyên nghiệp:
 * bỏ các @Tên lặp thừa ở đầu/trong câu nếu đã ghi người nhắc ở tiêu đề.
 */
export function stripMentionTokensForPreview(
  content: string,
  mentions: Array<Pick<CommentMention, "name">>
): string {
  let cleaned = String(content || "").trim();
  const sortedNames = [...mentions]
    .map((m) => String(m.name || "").trim())
    .filter(Boolean)
    .sort((a, b) => b.length - a.length);

  for (const name of sortedNames) {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    cleaned = cleaned.replace(new RegExp(`@${escaped}\\b`, "gi"), "");
  }
  cleaned = cleaned.replace(/\s+/g, " ").trim();
  if (cleaned.length > 90) {
    return `${cleaned.slice(0, 90).trimEnd()}…`;
  }
  return cleaned;
}

export function formatMentionNotificationCopy(params: {
  authorName: string;
  stage: string;
  lenhCatId: string;
  maSP?: string;
  tenSP?: string;
  content: string;
  mentions: Array<Pick<CommentMention, "name">>;
}): { title: string; body: string } {
  const stageLabel = STAGE_COMMENT_LABELS[params.stage] || params.stage;
  const orderRef = params.maSP ? `${params.maSP} · ${params.lenhCatId}` : params.lenhCatId;
  const title = `🔔 Nhắc việc · ${stageLabel} · ${orderRef}`;
  const snippet = stripMentionTokensForPreview(params.content, params.mentions);
  const body = snippet
    ? `${params.authorName}: ${snippet}`
    : `${params.authorName} mời bạn vào xem lệnh cắt này`;
  return { title, body };
}

/**
 * Xây dựng danh sách gợi ý tag `@` cho 1 lệnh cắt ở 1 khâu cụ thể:
 * 1. Nhân sự phụ trách chính của khâu đang đứng (lên đầu, gắn badge "Phụ trách ...").
 * 2. Nhân sự phụ trách các khâu khác trong cùng lệnh cắt.
 * 3. Toàn bộ nhân sự/tài khoản nội bộ đang hoạt động.
 */
export function buildMentionCandidates(params: {
  lc: Pick<LenhCat, "id" | "phanCong" | "phuTrachCat" | "phuTrachSX">;
  stage: string;
  nhanSuList?: NhanSuLite[];
  directoryUsers?: DirectoryUserLite[];
}): MentionCandidate[] {
  const { lc, stage, nhanSuList = [], directoryUsers = [] } = params;

  const userByCode = new Map<string, DirectoryUserLite>();
  const userByEmail = new Map<string, DirectoryUserLite>();
  const userByName = new Map<string, DirectoryUserLite>();

  const registerUser = (u: DirectoryUserLite) => {
    if (u.isActive === false) return;
    const code = normCode(u.maNV);
    const email = normEmail(u.email);
    const nameNorm = normalizeSearchText(u.name || "");
    if (code && !userByCode.has(code)) userByCode.set(code, u);
    if (email && !userByEmail.has(email)) userByEmail.set(email, u);
    if (nameNorm && !userByName.has(nameNorm)) userByName.set(nameNorm, u);
  };

  for (const u of directoryUsers) registerUser(u);
  for (const u of USERS) {
    if (u.isMock || u.role === "partner" || u.role === "supplier" || u.role === "admin_restricted") continue;
    registerUser({
      id: u.id,
      email: u.email,
      name: u.name,
      maNV: u.maNV,
      role: u.role,
      chucVu: u.chucVu,
      phongBan: u.phongBan,
      sdt: u.sdt,
      isActive: true,
    });
  }

  const nsByCode = new Map<string, NhanSuLite>();
  const nsByName = new Map<string, NhanSuLite>();
  for (const ns of nhanSuList) {
    const code = normCode(ns.maNV || ns.ma_nv);
    const nameNorm = normalizeSearchText(ns.hoTen || ns.ho_ten || "");
    if (code && !nsByCode.has(code)) nsByCode.set(code, ns);
    if (nameNorm && !nsByName.has(nameNorm)) nsByName.set(nameNorm, ns);
  }

  const resolvePerson = (rawCode?: string | null, rawName?: string | null, rawEmail?: string | null) => {
    const code = normCode(rawCode);
    const email = normEmail(rawEmail);
    const nameNorm = normalizeSearchText(rawName || "");

    const matchedUser =
      (email ? userByEmail.get(email) : undefined) ||
      (code ? userByCode.get(code) : undefined) ||
      (nameNorm ? userByName.get(nameNorm) : undefined);

    const matchedNs =
      (code ? nsByCode.get(code) : undefined) ||
      (matchedUser?.maNV ? nsByCode.get(normCode(matchedUser.maNV)) : undefined) ||
      (nameNorm ? nsByName.get(nameNorm) : undefined);

    const resolvedName =
      matchedUser?.name ||
      matchedNs?.hoTen ||
      matchedNs?.ho_ten ||
      (rawName || "").split(" (")[0].trim() ||
      rawCode ||
      "Nhân sự";

    const resolvedEmail = normEmail(matchedUser?.email || matchedNs?.email || rawEmail);
    const resolvedMaNV = matchedUser?.maNV || matchedNs?.maNV || matchedNs?.ma_nv || rawCode || undefined;
    const resolvedPhone = matchedUser?.sdt || matchedNs?.sdt || undefined;

    return {
      userId: matchedUser?.id,
      email: resolvedEmail || undefined,
      maNV: resolvedMaNV || undefined,
      name: resolvedName,
      role: matchedUser?.role,
      phone: resolvedPhone || undefined,
      chucVu: matchedUser?.chucVu || matchedNs?.chucVu || undefined,
    };
  };

  const map = new Map<string, MentionCandidate>();
  const upsertCandidate = (
    info: ReturnType<typeof resolvePerson>,
    flags: { isStageOwner?: boolean; isOrderOwner?: boolean; stageOwnerLabel?: string }
  ) => {
    const cleanName = info.name.trim();
    const normCodeVal = normCode(info.maNV);
    const normNameVal = normalizeSearchText(cleanName);
    if (
      !cleanName ||
      normCodeVal === "XUONGNHA" ||
      normCodeVal === "XUONG_NHA" ||
      normNameVal === "xuong nha" ||
      normNameVal === "xuongnha" ||
      normNameVal === "xuong_nha"
    ) {
      return;
    }
    const key = info.email || normCode(info.maNV) || normalizeSearchText(cleanName);
    if (!key) return;

    const existing = map.get(key);
    const isStageOwner = Boolean(existing?.isStageOwner || flags.isStageOwner);
    const isOrderOwner = Boolean(existing?.isOrderOwner || flags.isOrderOwner);
    const stageOwnerLabel = flags.stageOwnerLabel || existing?.stageOwnerLabel;

    const subtitleParts = [
      info.maNV || "",
      stageOwnerLabel || info.chucVu || "",
      info.email || "",
    ].filter(Boolean);

    map.set(key, {
      key,
      userId: info.userId || existing?.userId,
      email: info.email || existing?.email,
      maNV: info.maNV || existing?.maNV,
      name: cleanName,
      role: info.role || existing?.role,
      phone: info.phone || existing?.phone,
      stageOwnerLabel,
      isStageOwner,
      isOrderOwner,
      subtitle: subtitleParts.join(" · "),
    });
  };

  // 1 & 2. Phụ trách khâu hiện tại và các khâu khác trong lệnh cắt
  for (const pc of lc.phanCong || []) {
    if (!pc?.nguoiMa && !pc?.nguoiTen) continue;
    // Bỏ qua xưởng gia công ngoài khi gợi ý tag nội bộ, vẫn giữ nếu có tài khoản ERP trùng
    const isStageOwner = stage !== "lenh-cat" && matchesPhanCongStage(pc, stage);
    const person = resolvePerson(pc.nguoiMa, pc.nguoiTen);
    const isOutsourceCode = String(pc.nguoiMa || "").toUpperCase().startsWith("GC-") && !person.email;
    if (isOutsourceCode) continue;

    upsertCandidate(person, {
      isStageOwner,
      isOrderOwner: true,
      stageOwnerLabel: isStageOwner
        ? `Phụ trách ${STAGE_COMMENT_LABELS[stage] || pc.tenCongDoan || "khâu này"}`
        : pc.tenCongDoan
        ? `Phụ trách ${pc.tenCongDoan}`
        : undefined,
    });
  }

  if (lc.phuTrachCat) {
    const isCatStage = stage === "cat" || stage === "lenh-cat";
    upsertCandidate(resolvePerson(lc.phuTrachCat, lc.phuTrachCat), {
      isStageOwner: isCatStage,
      isOrderOwner: true,
      stageOwnerLabel: isCatStage ? "Phụ trách Tổ Cắt" : "Phụ trách Cắt",
    });
  }

  if (lc.phuTrachSX) {
    upsertCandidate(resolvePerson(lc.phuTrachSX, lc.phuTrachSX), {
      isStageOwner: stage === "lenh-cat",
      isOrderOwner: true,
      stageOwnerLabel: "Phụ trách SX",
    });
  }

  // 3. Toàn bộ nhân sự nội bộ có tài khoản ERP (để anh tag thêm quản lý/kế hoạch/kho)
  for (const u of directoryUsers) {
    if (u.isActive === false) continue;
    if (u.role === "partner" || u.role === "supplier" || u.role === "admin_restricted") continue;
    upsertCandidate(resolvePerson(u.maNV, u.name, u.email), {});
  }
  for (const u of USERS) {
    if (u.isMock || u.role === "partner" || u.role === "supplier" || u.role === "admin_restricted") continue;
    upsertCandidate(resolvePerson(u.maNV, u.name, u.email), {});
  }

  return Array.from(map.values()).sort((a, b) => {
    if (a.isStageOwner !== b.isStageOwner) return a.isStageOwner ? -1 : 1;
    if (a.isOrderOwner !== b.isOrderOwner) return a.isOrderOwner ? -1 : 1;
    return a.name.localeCompare(b.name, "vi");
  });
}

/**
 * Lọc lại danh sách mention thực sự vẫn còn nằm trong nội dung text trước khi gửi (tránh gửi nhầm nếu user đã xóa `@Tên`).
 */
export function extractUniqueMentions(content: string, pickedMentions: CommentMention[]): CommentMention[] {
  const normalizedContent = normalizeSearchText(content);
  const seen = new Set<string>();
  const result: CommentMention[] = [];

  for (const m of pickedMentions) {
    const needle = `@${normalizeSearchText(m.name)}`;
    if (!normalizedContent.includes(needle)) continue;
    const dedupKey = normEmail(m.email) || normCode(m.maNV) || normalizeSearchText(m.name);
    if (!dedupKey || seen.has(dedupKey)) continue;
    seen.add(dedupKey);
    result.push(m);
  }
  return result;
}

/**
 * Kiểm tra một bản ghi `notifications` trên Supabase có thuộc về người dùng hiện tại không.
 */
export function doesNotificationBelongToUser(
  row: Pick<DbNotificationRecord, "user_id" | "recipient_email" | "recipient_ma_nv">,
  user?: { id?: string | null; email?: string | null; maNV?: string | null } | null
): boolean {
  if (!user) return false;
  if (row.user_id && user.id && row.user_id === user.id) return true;
  if (row.recipient_email && user.email && normEmail(row.recipient_email) === normEmail(user.email)) return true;
  if (row.recipient_ma_nv && user.maNV && normCode(row.recipient_ma_nv) === normCode(user.maNV)) return true;
  return false;
}

export function fromDbCommentRow(row: Record<string, unknown>): LenhCatComment {
  return {
    id: String(row.id || ""),
    lenhCatId: String(row.lenh_cat_id || ""),
    stage: String(row.stage || "lenh-cat"),
    authorId: String(row.author_id || ""),
    authorName: String(row.author_name || "Nhân sự"),
    authorEmail: String(row.author_email || ""),
    content: String(row.content || ""),
    mentions: Array.isArray(row.mentions) ? (row.mentions as CommentMention[]) : [],
    createdAt: String(row.created_at || new Date().toISOString()),
    updatedAt: row.updated_at ? String(row.updated_at) : undefined,
  };
}
