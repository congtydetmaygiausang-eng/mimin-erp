"use client";

import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";
import { authFetch } from "./auth-fetch";
import { isSupabaseEnabled, supabase } from "./supabase/client";
import {
  fromDbCommentRow,
  type CommentMention,
  type DirectoryUserLite,
  type LenhCatComment,
} from "./lenh-cat-comments";

interface CommentStoreState {
  comments: LenhCatComment[];
  directoryUsers: DirectoryUserLite[];
  loaded: boolean;
  missingTable: boolean;
}

let state: CommentStoreState = {
  comments: [],
  directoryUsers: [],
  loaded: false,
  missingTable: false,
};

const listeners = new Set<() => void>();
let initStarted = false;
let realtimeSubscribed = false;
let directoryLoaded = false;

function emit() {
  for (const l of listeners) l();
}

function setState(updater: (prev: CommentStoreState) => CommentStoreState) {
  state = updater(state);
  emit();
}

function mergeComments(list: LenhCatComment[]): LenhCatComment[] {
  const byId = new Map<string, LenhCatComment>();
  for (const item of list) {
    if (!item.id) continue;
    byId.set(item.id, item);
  }
  return Array.from(byId.values()).sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
  );
}

async function fetchDirectoryUsersOnce() {
  if (directoryLoaded || !isSupabaseEnabled || !supabase) return;
  directoryLoaded = true;
  try {
    const { data, error } = await supabase
      .from("users")
      .select('id,email,name,role,"chucVu","phongBan","maNV","isActive"')
      .order("name", { ascending: true });
    if (!error && Array.isArray(data)) {
      setState((prev) => ({ ...prev, directoryUsers: data as DirectoryUserLite[] }));
    }
  } catch {
    // fallback dùng USERS + nhan_su
  }
}

export async function refreshLenhCatComments(): Promise<void> {
  if (!isSupabaseEnabled || !supabase) return;
  try {
    const res = await authFetch("/api/lenh-cat-comments/", { cache: "no-store" });
    if (res.ok) {
      const json = (await res.json()) as { comments?: LenhCatComment[]; missingTable?: boolean };
      if (json.missingTable) {
        setState((prev) => ({ ...prev, loaded: true, missingTable: true }));
        return;
      }
      if (Array.isArray(json.comments)) {
        setState((prev) => ({
          ...prev,
          comments: mergeComments(json.comments || []),
          loaded: true,
          missingTable: false,
        }));
        return;
      }
    }
  } catch {
    // Fallback direct client select
  }

  try {
    const { data, error } = await supabase
      .from("lenh_cat_comments")
      .select("*")
      .order("created_at", { ascending: true })
      .limit(500);
    if (error) {
      const msg = error.message.toLowerCase();
      setState((prev) => ({
        ...prev,
        loaded: true,
        missingTable: msg.includes("does not exist") || msg.includes("42p01"),
      }));
      return;
    }
    setState((prev) => ({
      ...prev,
      comments: mergeComments((data || []).map((r) => fromDbCommentRow(r as Record<string, unknown>))),
      loaded: true,
      missingTable: false,
    }));
  } catch {
    setState((prev) => ({ ...prev, loaded: true }));
  }
}

function ensureStoreStarted() {
  if (typeof window === "undefined") return;
  if (!initStarted) {
    initStarted = true;
    void refreshLenhCatComments();
    void fetchDirectoryUsersOnce();
  }
  if (!realtimeSubscribed && isSupabaseEnabled && supabase) {
    realtimeSubscribed = true;
    supabase
      .channel("lenh-cat-comments-rt")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "lenh_cat_comments" },
        (payload) => {
          const item = fromDbCommentRow(payload.new as Record<string, unknown>);
          setState((prev) => ({
            ...prev,
            missingTable: false,
            comments: mergeComments([...prev.comments, item]),
          }));
        }
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "lenh_cat_comments" },
        (payload) => {
          const item = fromDbCommentRow(payload.new as Record<string, unknown>);
          setState((prev) => ({
            ...prev,
            comments: mergeComments(prev.comments.map((c) => (c.id === item.id ? item : c))),
          }));
        }
      )
      .on(
        "postgres_changes",
        { event: "DELETE", schema: "public", table: "lenh_cat_comments" },
        (payload) => {
          const oldId = String((payload.old as Record<string, unknown>)?.id || "");
          if (!oldId) return;
          setState((prev) => ({
            ...prev,
            comments: prev.comments.filter((c) => c.id !== oldId),
          }));
        }
      )
      .subscribe();
  }
}

export interface SubmitCommentResult {
  ok: boolean;
  comment?: LenhCatComment;
  notificationsCreated?: number;
  pushedCount?: number;
  missingPushRecipients?: CommentMention[];
  error?: string;
}

export function useLenhCatComments() {
  useEffect(() => {
    ensureStoreStarted();
  }, []);

  const snapshot = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => state,
    () => state
  );

  const commentsByOrder = useMemo(() => {
    const grouped: Record<string, LenhCatComment[]> = {};
    for (const c of snapshot.comments) {
      if (!grouped[c.lenhCatId]) grouped[c.lenhCatId] = [];
      grouped[c.lenhCatId].push(c);
    }
    return grouped;
  }, [snapshot.comments]);

  const submitComment = useCallback(
    async (payload: {
      lenhCatId: string;
      maSP?: string;
      tenSP?: string;
      stage: string;
      content: string;
      mentions: CommentMention[];
      authorId?: string;
      authorName?: string;
      authorEmail?: string;
    }): Promise<SubmitCommentResult> => {
      const optimisticId = `CMT-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const optimisticComment: LenhCatComment = {
        id: optimisticId,
        lenhCatId: payload.lenhCatId,
        stage: payload.stage,
        authorId: payload.authorId || "",
        authorName: payload.authorName || "Bạn",
        authorEmail: payload.authorEmail || "",
        content: payload.content,
        mentions: payload.mentions,
        createdAt: new Date().toISOString(),
      };

      // Cập nhật giao diện tức thì (0ms) trước khi API trả về
      setState((prev) => ({
        ...prev,
        missingTable: false,
        comments: mergeComments([...prev.comments, optimisticComment]),
      }));

      try {
        const res = await authFetch("/api/lenh-cat-comments/", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id: optimisticId,
            lenhCatId: payload.lenhCatId,
            maSP: payload.maSP,
            tenSP: payload.tenSP,
            stage: payload.stage,
            content: payload.content,
            mentions: payload.mentions,
          }),
        });
        const json = (await res.json().catch(() => ({}))) as SubmitCommentResult & { missingTable?: boolean };
        if (!res.ok || json.error || !json.comment) {
          setState((prev) => ({
            ...prev,
            missingTable: Boolean(json.missingTable) || prev.missingTable,
            comments: prev.comments.filter((c) => c.id !== optimisticId),
          }));
          return {
            ok: false,
            error: json.error || `Không gửi được bình luận (${res.status})`,
          };
        }
        setState((prev) => ({
          ...prev,
          missingTable: false,
          comments: mergeComments([
            ...prev.comments.filter((c) => c.id !== optimisticId),
            json.comment!,
          ]),
        }));
        return json;
      } catch (err) {
        setState((prev) => ({
          ...prev,
          comments: prev.comments.filter((c) => c.id !== optimisticId),
        }));
        return {
          ok: false,
          error: (err as Error)?.message || "Không gửi được bình luận",
        };
      }
    },
    []
  );

  const removeComment = useCallback(async (commentId: string): Promise<{ ok: boolean; error?: string }> => {
    const res = await authFetch(`/api/lenh-cat-comments/?id=${encodeURIComponent(commentId)}`, {
      method: "DELETE",
    });
    const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
    if (!res.ok || json.error) {
      return { ok: false, error: json.error || `Không xóa được bình luận (${res.status})` };
    }
    setState((prev) => ({
      ...prev,
      comments: prev.comments.filter((c) => c.id !== commentId),
    }));
    return { ok: true };
  }, []);

  return {
    comments: snapshot.comments,
    commentsByOrder,
    directoryUsers: snapshot.directoryUsers,
    loaded: snapshot.loaded,
    missingTable: snapshot.missingTable,
    submitComment,
    removeComment,
    refresh: refreshLenhCatComments,
  };
}
