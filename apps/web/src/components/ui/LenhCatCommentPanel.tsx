"use client";

import React, { useMemo, useRef, useState } from "react";
import {
  AtSign,
  BellRing,
  Loader2,
  MessageCircle,
  MessageSquare,
  Send,
  Trash2,
  UserCheck,
  X,
} from "lucide-react";
import { toast } from "sonner";
import type { LenhCat } from "@/lib/data/lenh-cat-store";
import { useNhanSu } from "@/lib/data/nhan-su-store";
import { useSession } from "@/components/session-provider";
import { normalizeSearchText } from "@/lib/assignee-search";
import {
  buildMentionCandidates,
  STAGE_COMMENT_LABELS,
  type CommentMention,
  type MentionCandidate,
} from "@/lib/lenh-cat-comments";
import { useLenhCatComments } from "@/lib/use-lenh-cat-comments";
import { getZaloOpenMode, openZaloTarget } from "@/lib/zalo-open";

interface Props {
  lc: LenhCat;
  stage: string;
  onClose?: () => void;
}

function formatTimeShort(iso: string): string {
  try {
    const d = new Date(iso);
    const now = Date.now();
    const mins = Math.floor((now - d.getTime()) / 60000);
    if (mins < 1) return "Vừa xong";
    if (mins < 60) return `${mins} phút trước`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `${hours} giờ trước`;
    return d.toLocaleString("vi-VN", {
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

function renderCommentWithMentions(content: string, mentions: CommentMention[]) {
  if (!mentions || mentions.length === 0) {
    return <span>{content}</span>;
  }
  const names = mentions
    .map((m) => `@${m.name}`.trim())
    .filter(Boolean)
    .sort((a, b) => b.length - a.length);
  if (names.length === 0) return <span>{content}</span>;

  const escaped = names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const regex = new RegExp(`(${escaped.join("|")})`, "gi");
  const parts = content.split(regex);

  return (
    <>
      {parts.map((part, idx) => {
        const isMention = names.some((n) => n.toLowerCase() === part.toLowerCase());
        if (isMention) {
          return (
            <span
              key={idx}
              className="inline-flex items-center px-1.5 py-0.2 mx-0.5 rounded-md bg-teal-50 text-teal-800 border border-teal-200 font-bold text-[11px]"
            >
              {part}
            </span>
          );
        }
        return <React.Fragment key={idx}>{part}</React.Fragment>;
      })}
    </>
  );
}

export function LenhCatCommentPanel({ lc, stage, onClose }: Props) {
  const { user } = useSession();
  const { list: dsNhanSu } = useNhanSu();
  const { commentsByOrder, directoryUsers, missingTable, submitComment, removeComment } =
    useLenhCatComments();

  const [scopeFilter, setScopeFilter] = useState<"all" | "stage">("all");
  const [content, setContent] = useState("");
  const [pickedMentions, setPickedMentions] = useState<CommentMention[]>([]);
  const [sending, setSending] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [highlightIndex, setHighlightIndex] = useState(0);
  const [zaloFallbackTargets, setZaloFallbackTargets] = useState<CommentMention[]>([]);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  const allOrderComments = commentsByOrder[lc.id] || [];
  const stageComments = useMemo(
    () => allOrderComments.filter((c) => c.stage === stage),
    [allOrderComments, stage]
  );
  const visibleComments = scopeFilter === "stage" ? stageComments : allOrderComments;

  const candidates = useMemo(
    () =>
      buildMentionCandidates({
        lc,
        stage,
        nhanSuList: dsNhanSu as any[],
        directoryUsers,
      }),
    [lc, stage, dsNhanSu, directoryUsers]
  );

  const stageOwners = useMemo(() => candidates.filter((c) => c.isStageOwner), [candidates]);

  const filteredCandidates = useMemo(() => {
    if (mentionQuery === null) return [];
    const q = normalizeSearchText(mentionQuery);
    const list = q
      ? candidates.filter(
          (c) =>
            normalizeSearchText(c.name).includes(q) ||
            normalizeSearchText(c.maNV || "").includes(q) ||
            normalizeSearchText(c.email || "").includes(q)
        )
      : candidates;
    return list.slice(0, 8);
  }, [candidates, mentionQuery]);

  const insertMention = (candidate: MentionCandidate) => {
    const el = inputRef.current;
    const tagText = `@${candidate.name} `;
    if (el && mentionQuery !== null) {
      const caret = el.selectionStart ?? content.length;
      const before = content.slice(0, caret);
      const after = content.slice(caret);
      const match = before.match(/(?:^|\s)@([^\s@]*)$/);
      if (match) {
        const prefixKeep = match[0].startsWith(" ") ? " " : match[0].startsWith("\n") ? "\n" : "";
        const startIdx = before.length - match[0].length + prefixKeep.length;
        const nextContent = `${before.slice(0, startIdx)}${tagText}${after}`;
        setContent(nextContent);
        requestAnimationFrame(() => {
          el.focus();
          const nextPos = startIdx + tagText.length;
          el.setSelectionRange(nextPos, nextPos);
        });
      } else {
        setContent((prev) => `${prev}${prev && !prev.endsWith(" ") ? " " : ""}${tagText}`);
      }
    } else {
      setContent((prev) => `${prev}${prev && !prev.endsWith(" ") ? " " : ""}${tagText}`);
      requestAnimationFrame(() => inputRef.current?.focus());
    }

    setPickedMentions((prev) => {
      if (prev.some((m) => m.key === candidate.key)) return prev;
      return [
        ...prev,
        {
          key: candidate.key,
          userId: candidate.userId,
          email: candidate.email,
          maNV: candidate.maNV,
          name: candidate.name,
          role: candidate.role,
          phone: candidate.phone,
          stageOwnerLabel: candidate.stageOwnerLabel,
        },
      ];
    });
    setMentionQuery(null);
    setHighlightIndex(0);
  };

  const handleTextChange = (val: string, caretPos?: number | null) => {
    setContent(val);
    const caret = caretPos ?? val.length;
    const before = val.slice(0, caret);
    const match = before.match(/(?:^|\s)@([^\s@]*)$/);
    if (match) {
      setMentionQuery(match[1] || "");
      setHighlightIndex(0);
    } else {
      setMentionQuery(null);
    }
  };

  const handleSend = async () => {
    const trimmed = content.trim();
    if (!trimmed || sending) return;
    const savedContent = content;
    const savedMentions = pickedMentions;

    // Xóa ô nhập ngay lập tức (0ms) để bấm gửi mượt mà không phải chờ API
    setContent("");
    setPickedMentions([]);
    setMentionQuery(null);
    setZaloFallbackTargets([]);
    setSending(true);

    const result = await submitComment({
      lenhCatId: lc.id,
      maSP: lc.maSP,
      tenSP: lc.tenSP,
      stage,
      content: trimmed,
      mentions: savedMentions,
      authorId: user?.id,
      authorName: user?.name || user?.email || "Bạn",
      authorEmail: user?.email,
    });

    setSending(false);
    if (!result.ok) {
      setContent(savedContent);
      setPickedMentions(savedMentions);
      toast.error(result.error || "Không gửi được bình luận");
      return;
    }

    const mentionCount = result.comment?.mentions?.length || 0;
    const pushedCount = result.pushedCount || 0;
    if (mentionCount > 0) {
      toast.success(
        pushedCount > 0
          ? `Đã nhắc tên & gửi thông báo về điện thoại (${pushedCount})`
          : "Đã nhắc tên & gửi chuông thông báo real-time"
      );
      if (result.missingPushRecipients && result.missingPushRecipients.length > 0) {
        setZaloFallbackTargets(result.missingPushRecipients.filter((r) => Boolean(r.phone)));
      }
    }
  };

  const handleDelete = async (commentId: string) => {
    setDeletingId(commentId);
    const res = await removeComment(commentId);
    setDeletingId(null);
    if (!res.ok) {
      toast.error(res.error || "Không xóa được bình luận");
      return;
    }
    toast.success("Đã xóa bình luận");
  };

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className="rounded-xl border border-teal-200/90 bg-white shadow-xs overflow-hidden"
    >
      {/* Header gọn — đồng bộ mobile & desktop */}
      <div className="px-3 py-2.5 bg-gradient-to-r from-teal-50/90 via-slate-50 to-sky-50/70 border-b border-slate-200/80 space-y-2 sm:space-y-0 sm:flex sm:items-center sm:justify-between sm:gap-2">
        <div className="flex items-start justify-between gap-2 min-w-0 sm:flex-1">
          <div className="flex items-start sm:items-center gap-2 min-w-0">
            <span className="inline-flex items-center justify-center w-6 h-6 rounded-lg bg-teal-600 text-white shrink-0 mt-0.5 sm:mt-0">
              <MessageSquare className="w-3.5 h-3.5" />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-xs font-extrabold text-slate-800 whitespace-nowrap">
                  Bình luận · {lc.id}
                </span>
                <span className="px-1.5 py-0.5 rounded bg-teal-100 text-teal-800 border border-teal-200 text-[10px] font-bold whitespace-nowrap">
                  {STAGE_COMMENT_LABELS[stage] || stage}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 truncate mt-0.5">
                {lc.maSP ? `${lc.maSP} · ` : ""}{lc.tenSP}
              </p>
            </div>
          </div>

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="sm:hidden p-1.5 -mr-1 -mt-0.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition shrink-0"
              title="Đóng khung bình luận"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <div className="grid grid-cols-2 sm:inline-flex w-full sm:w-auto rounded-lg bg-slate-100 p-0.5 border border-slate-200/80 text-[11px] font-bold">
            <button
              type="button"
              onClick={() => setScopeFilter("all")}
              className={`px-2 py-1 sm:py-0.5 rounded-md text-center whitespace-nowrap transition ${
                scopeFilter === "all" ? "bg-white text-teal-700 shadow-2xs" : "text-slate-500 hover:text-slate-700"
              }`}
            >
              Tất cả khâu ({allOrderComments.length})
            </button>
            <button
              type="button"
              onClick={() => setScopeFilter("stage")}
              className={`px-2 py-1 sm:py-0.5 rounded-md text-center whitespace-nowrap transition ${
                scopeFilter === "stage" ? "bg-white text-teal-700 shadow-2xs" : "text-slate-500 hover:text-slate-700"
              }`}
            >
              Khâu này ({stageComments.length})
            </button>
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="hidden sm:inline-flex p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition shrink-0"
              title="Đóng khung bình luận"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {missingTable && (
        <div className="px-3 py-2 bg-amber-50 border-b border-amber-200 text-[11px] text-amber-900">
          Bảng <code>lenh_cat_comments</code> chưa được tạo trên Supabase. Hãy chạy file SQL migration{" "}
          <code>20261215134500_lenh_cat_comments_and_mentions.sql</code> để kích hoạt lưu &amp; realtime.
        </div>
      )}

      {/* Danh sách bình luận */}
      <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 px-3">
        {visibleComments.length === 0 ? (
          <div className="py-5 text-center text-xs text-slate-400">
            Chưa có bình luận nào. Gõ <span className="font-mono font-bold text-teal-700">@</span> hoặc bấm tên nhân sự bên dưới để nhắc vào xem.
          </div>
        ) : (
          visibleComments.map((c) => {
            const canDelete = Boolean(
              user && (user.role === "admin" || (c.authorId && c.authorId === user.id))
            );
            return (
              <div key={c.id} className="py-2.5 flex items-start gap-2.5 group">
                <div className="w-7 h-7 rounded-full bg-teal-600/15 text-teal-800 font-black text-[11px] flex items-center justify-center shrink-0 mt-0.5 border border-teal-200">
                  {c.authorName.charAt(0).toUpperCase()}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap text-[11px]">
                    <span className="font-bold text-slate-800">{c.authorName}</span>
                    <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200 text-[10px] font-semibold whitespace-nowrap">
                      {STAGE_COMMENT_LABELS[c.stage] || c.stage}
                    </span>
                    <span className="text-[10px] text-slate-400 whitespace-nowrap">{formatTimeShort(c.createdAt)}</span>
                  </div>
                  <p className="text-xs text-slate-700 mt-0.5 whitespace-pre-wrap break-words leading-relaxed">
                    {renderCommentWithMentions(c.content, c.mentions)}
                  </p>
                </div>
                {canDelete && (
                  <button
                    type="button"
                    disabled={deletingId === c.id}
                    onClick={() => void handleDelete(c.id)}
                    className="p-1 rounded text-slate-300 hover:text-rose-600 hover:bg-rose-50 opacity-70 group-hover:opacity-100 transition shrink-0"
                    title="Xóa bình luận"
                  >
                    {deletingId === c.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="w-3.5 h-3.5" />
                    )}
                  </button>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Gợi ý gửi Zalo nhanh nếu nhân sự được tag chưa bật Web Push trên điện thoại */}
      {zaloFallbackTargets.length > 0 && (
        <div className="px-3 py-1.5 bg-sky-50 border-t border-sky-200 flex flex-wrap items-center justify-between gap-2 text-[11px] text-sky-900">
          <span className="inline-flex items-center gap-1">
            <BellRing className="w-3.5 h-3.5 text-sky-600 shrink-0" />
            <span>Một số máy chưa bật Web Push — gửi nhanh qua Zalo để báo ngay:</span>
          </span>
          <div className="flex items-center gap-1.5 flex-wrap">
            {zaloFallbackTargets.map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() =>
                  openZaloTarget(
                    String(t.phone || ""),
                    getZaloOpenMode(),
                    `[${STAGE_COMMENT_LABELS[stage] || stage}] Lệnh ${lc.id}: mời ${t.name} vào ERP kiểm tra bình luận mới.`
                  )
                }
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-600 hover:bg-sky-700 text-white font-bold text-[10px]"
              >
                <MessageCircle className="w-3 h-3" /> Zalo {t.name}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Khung nhập + Tag @ nhân sự */}
      <div className="p-2.5 bg-slate-50/90 border-t border-slate-200/80 space-y-2 relative">
        {/* Nút tag nhanh phụ trách khâu này */}
        {stageOwners.length > 0 && (
          <div className="flex items-center gap-1.5 flex-wrap text-[11px]">
            <span className="inline-flex items-center gap-1 text-slate-500 font-semibold whitespace-nowrap">
              <UserCheck className="w-3 h-3 text-emerald-600 shrink-0" /> Phụ trách:
            </span>
            {stageOwners.map((owner) => (
              <button
                key={owner.key}
                type="button"
                onClick={() => insertMention(owner)}
                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 font-bold text-[11px] whitespace-nowrap transition"
                title={owner.subtitle || owner.name}
              >
                <span>@{owner.name}</span>
              </button>
            ))}
          </div>
        )}

        {/* Dropdown gợi ý @ khi đang gõ */}
        {mentionQuery !== null && filteredCandidates.length > 0 && (
          <div className="absolute left-2.5 right-2.5 bottom-full mb-1 z-50 rounded-xl border border-slate-200 bg-white shadow-xl max-h-56 overflow-y-auto divide-y divide-slate-100">
            {filteredCandidates.map((cand, idx) => (
              <button
                key={cand.key}
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  insertMention(cand);
                }}
                className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 text-xs transition ${
                  idx === highlightIndex ? "bg-teal-50 text-teal-900" : "hover:bg-slate-50 text-slate-700"
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-6 h-6 rounded-full bg-teal-600/15 text-teal-800 font-bold text-[10px] flex items-center justify-center shrink-0">
                    {cand.name.charAt(0).toUpperCase()}
                  </span>
                  <div className="min-w-0">
                    <div className="font-bold truncate">{cand.name}</div>
                    {cand.subtitle && (
                      <div className="text-[10px] text-slate-400 truncate">{cand.subtitle}</div>
                    )}
                  </div>
                </div>
                {cand.isStageOwner ? (
                  <span className="shrink-0 px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold text-[10px]">
                    Phụ trách khâu này
                  </span>
                ) : cand.isOrderOwner ? (
                  <span className="shrink-0 px-1.5 py-0.5 rounded bg-sky-100 text-sky-800 font-bold text-[10px]">
                    Trong lệnh
                  </span>
                ) : null}
              </button>
            ))}
          </div>
        )}

        <div className="space-y-2">
          <div className="relative">
            <textarea
              ref={inputRef}
              rows={2}
              value={content}
              onChange={(e) => handleTextChange(e.target.value, e.target.selectionStart)}
              onClick={(e) => handleTextChange(content, (e.target as HTMLTextAreaElement).selectionStart)}
              onKeyDown={(e) => {
                if (mentionQuery !== null && filteredCandidates.length > 0) {
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    setHighlightIndex((i) => (i + 1) % filteredCandidates.length);
                    return;
                  }
                  if (e.key === "ArrowUp") {
                    e.preventDefault();
                    setHighlightIndex((i) => (i - 1 + filteredCandidates.length) % filteredCandidates.length);
                    return;
                  }
                  if (e.key === "Enter" || e.key === "Tab") {
                    e.preventDefault();
                    const picked = filteredCandidates[highlightIndex];
                    if (picked) insertMention(picked);
                    return;
                  }
                  if (e.key === "Escape") {
                    setMentionQuery(null);
                    return;
                  }
                }
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void handleSend();
                }
              }}
              placeholder={`Nhận xét ở ${STAGE_COMMENT_LABELS[stage] || stage}... (gõ @ để tag)`}
              className="w-full min-h-[56px] rounded-xl border border-slate-200 bg-white px-3 py-2 text-[13px] sm:text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-500 resize-none leading-relaxed"
            />
          </div>

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={() => {
                  const next = `${content}${content && !content.endsWith(" ") ? " " : ""}@`;
                  handleTextChange(next, next.length);
                  requestAnimationFrame(() => inputRef.current?.focus());
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-[11px] font-semibold transition shrink-0"
                title="Chèn @ để chọn nhân sự"
              >
                <AtSign className="w-3.5 h-3.5 text-teal-600" />
                <span>Tag nhân sự</span>
              </button>
              <span className="hidden sm:inline text-[11px] text-slate-400 truncate">
                Enter để gửi · Shift+Enter xuống dòng
              </span>
            </div>

            <button
              type="button"
              disabled={sending || !content.trim()}
              onClick={() => void handleSend()}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold transition disabled:opacity-50 shrink-0 shadow-xs"
            >
              {sending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
              <span>Gửi</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
