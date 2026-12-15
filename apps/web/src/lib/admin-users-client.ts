"use client";

import { authFetch, getFreshAccessToken } from "./auth-fetch";
import { isSupabaseEnabled, supabase } from "./supabase/client";

export interface AdminUserUpdatePayload {
  name?: string;
  role?: string;
  chucVu?: string | null;
  phongBan?: string | null;
  maNV?: string | null;
  isActive?: boolean;
  password?: string;
}

export function isAuthExpiredError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err || "")).toLowerCase();
  return (
    msg.includes("token") ||
    msg.includes("hết hạn") ||
    msg.includes("đăng nhập lại") ||
    msg.includes("expired") ||
    msg.includes("jwt")
  );
}

function shouldTryDirectSupabaseFallback(status: number, message: string): boolean {
  if (status === 404 || status === 405 || status === 503) return true;
  return message.toLowerCase().includes("supabase admin chua cau hinh");
}

function buildDirectUserProfilePatch(payload: AdminUserUpdatePayload): Record<string, unknown> {
  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (payload.name !== undefined) patch.name = payload.name;
  if (payload.role !== undefined) patch.role = payload.role;
  if (payload.chucVu !== undefined) patch.chucVu = payload.chucVu;
  if (payload.phongBan !== undefined) patch.phongBan = payload.phongBan;
  if (payload.maNV !== undefined) patch.maNV = payload.maNV;
  if (payload.isActive !== undefined) patch.isActive = payload.isActive;
  return patch;
}

/**
 * Cập nhật thông tin/vai trò user lên `/api/admin/users/[id]` (kèm auto-refresh token).
 * Nếu endpoint server không khả dụng (404/405/chưa cấu hình service role) nhưng admin đang có
 * Supabase JWT hợp lệ, fallback cập nhật trực tiếp vào `public.users` theo RLS admin để
 * dữ liệu sửa lưu bền vững sau F5.
 */
export async function updateAdminUser(
  userId: string,
  payload: AdminUserUpdatePayload
): Promise<{ warning?: string }> {
  const res = await authFetch(`/api/admin/users/${encodeURIComponent(userId)}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const json = (await res.json().catch(() => ({}))) as { error?: string };

  if (res.ok && !json.error) {
    return {};
  }

  const errMsg = json.error || `Lỗi cập nhật (${res.status})`;
  if (
    !payload.password &&
    shouldTryDirectSupabaseFallback(res.status, errMsg) &&
    isSupabaseEnabled &&
    supabase
  ) {
    const token = await getFreshAccessToken(false);
    if (token) {
      const patch = buildDirectUserProfilePatch(payload);
      const { data, error } = await supabase
        .from("users")
        .update(patch)
        .eq("id", userId)
        .select("id");
      if (!error && Array.isArray(data) && data.length > 0) {
        return {
          warning: "Đã cập nhật trực tiếp vào bảng users trên Supabase.",
        };
      }
      if (error) {
        throw new Error(error.message);
      }
    }
  }

  throw new Error(errMsg);
}

/**
 * Xóa tài khoản qua `/api/admin/users/[id]`, có fallback trực tiếp `public.users`
 * cho admin đã xác thực nếu route server không khả dụng.
 */
export async function deleteAdminUser(userId: string): Promise<{ warning?: string }> {
  const res = await authFetch(`/api/admin/users/${encodeURIComponent(userId)}`, {
    method: "DELETE",
  });
  const json = (await res.json().catch(() => ({}))) as { error?: string };

  if (res.ok && !json.error) {
    return {};
  }

  const errMsg = json.error || `Lỗi xóa tài khoản (${res.status})`;
  if (shouldTryDirectSupabaseFallback(res.status, errMsg) && isSupabaseEnabled && supabase) {
    const token = await getFreshAccessToken(false);
    if (token) {
      const { data, error } = await supabase
        .from("users")
        .delete()
        .eq("id", userId)
        .select("id");
      if (!error && Array.isArray(data) && data.length > 0) {
        return {
          warning: "Đã xóa hồ sơ khỏi bảng users trên Supabase.",
        };
      }
      if (error) {
        throw new Error(error.message);
      }
    }
  }

  throw new Error(errMsg);
}
