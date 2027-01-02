"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { supabase, DEMO_USERS, isSupabaseEnabled, supabaseUpsert, supabaseFetchAll } from "@/lib/supabase/client";
import { checkRateLimit, recordLoginFailure, clearLoginFailures, getSessionWithTTL, clearSession, createSessionWithTTL } from "@/lib/security";
import { is2FAEnabled, generate2FACode, verify2FACode } from "@/lib/two-factor";
import { migrateLegacyKeys } from "@/lib/migrate-legacy-keys";
import { migrateLarkConfig } from "@/lib/lark-config";
import { toast } from "sonner";
import { getDefaultLandingRoute, loadSharedPermissionMatrix, subscribeSharedPermissionMatrix } from "@/lib/permissions";
import { LOCAL_ACCOUNT_MODE } from "@/lib/local-account-mode";
import { localActiveAccount, readLocalAccounts, selectLocalAccount, useLocalAccountRevision } from "@/lib/local-account-store";
import { LocalAccountBar } from "@/components/local-account-bar";
import { useAccountDisplayProfile } from "@/lib/use-account-display-profile";
import { getFreshAccessToken } from "@/lib/auth-fetch";
import { getSafeRedirectPath } from "@/lib/admin-users-client";

export type AppUser = {
  id: string;
  email: string;
  name: string;
  avatar?: string;
  role: string;
  title: string;
  source: "supabase" | "demo";
  maNV?: string;
  phongBan?: string;
  donGia?: number;
  laCongNhan?: boolean;
  organizationId?: string;
  organizationCode?: string;
  organizationName?: string;
  workspaceRole?: string;
  dataScope?: string;
  roles?: string[];
};

type SessionContextValue = {
  user: AppUser | null;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<{ ok: boolean; error?: string; user?: AppUser }>;
  signOut: () => Promise<void>;
  authSource: "supabase" | "demo" | "none";
};

const SessionContext = createContext<SessionContextValue | null>(null);

const STORAGE_KEY = "mimin_erp_session";

// Danh sách email MOCK cũ - nếu session còn dùng thì force logout
const MOCK_EMAILS = [
  "admin@mimin.vn",
  "sewing@mimin.vn",
  "planner@mimin.vn",
  "qc@mimin.vn",
  "finishing@mimin.vn",
  "accountant@mimin.vn",
  "warehouse@mimin.vn",
];

function clearMockSession() {
  if (typeof window === "undefined") return;
  const stored = localStorage.getItem(STORAGE_KEY);
  if (!stored) return;
  try {
    const parsed = JSON.parse(stored);
    if (parsed?.email && MOCK_EMAILS.includes(parsed.email.toLowerCase())) {
      console.log(`[session] Force logout mock user: ${parsed.email}`);
      localStorage.removeItem(STORAGE_KEY);
      localStorage.removeItem("mimin_erp_session_ttl");
    }
  } catch {
    // ignore
  }
}

export function SessionProvider({ children }: { children: React.ReactNode }) {
  return LOCAL_ACCOUNT_MODE ? <LocalSessionProvider>{children}</LocalSessionProvider> : <LiveSessionProvider>{children}</LiveSessionProvider>;
}

function LocalSessionProvider({ children }: { children: React.ReactNode }) {
  useLocalAccountRevision();
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);
  const account = mounted ? localActiveAccount() : null;
  const profile = useAccountDisplayProfile(account?.email, account?.kind === "employee" ? account.employeeCode : undefined);
  const user: AppUser | null = account?.active ? {
    id: account.id, name: profile?.name || account.name, avatar: profile?.avatar, email: account.email, role: account.roles[0], roles: account.roles,
    title: profile?.title || account.department, source: "demo", maNV: account.employeeCode || account.partnerCode || account.supplierCode,
    phongBan: account.department, dataScope: account.scope,
  } : null;
  return <SessionContext.Provider value={{ user, loading: !mounted, authSource: "demo",
    signIn: async () => ({ ok: false, error: "Chọn tài khoản trên thanh Test local" }),
    signOut: async () => { const admin = readLocalAccounts().find(item => item.active && item.roles.includes("admin")); if (admin) selectLocalAccount(admin.id); },
  }}>{children}</SessionContext.Provider>;
}

const ROLE_TITLES: Record<string, string> = {
  admin: "Quản trị viên",
  admin_restricted: "Sản xuất Sợi · Dệt · Nhuộm",
  supplier: "Nhà cung cấp · Dệt gia công",
  planner: "Chuyên viên kế hoạch",
  warehouse: "Quản lý kho",
  sewing: "Tổ trưởng may",
  qc: "Kiểm tra chất lượng",
  finishing: "Tổ trưởng hoàn thiện",
  accountant: "Kế toán",
  attendance: "Nhân viên Chấm công",
  sales: "Nhân viên Bán hàng",
  outsource_checker: "Kiểm đếm Gia công",
  printing_partner: "Gia công In / Thêu",
  sewing_partner: "Gia công Tổ May",
  accessory_supplier: "Nhà cung cấp Phụ liệu · Bo cổ",
  cutting_staff: "Nhân viên xưởng cắt",
  buttoning_staff: "Nhân viên khuy nút",
  ironing_staff: "Nhân viên ủi",
  packaging_staff: "Nhân viên đóng gói",
  folding_staff: "Nhân viên gấp xếp",
};

async function buildAppUserFromSupabase(
  client: NonNullable<typeof supabase>,
  authUser: {
    id: string;
    email?: string;
    app_metadata?: unknown;
    user_metadata?: unknown;
  },
  fallbackEmail = "",
): Promise<AppUser> {
  const appMeta = (authUser.app_metadata as Record<string, unknown>) || {};
  const userMeta = (authUser.user_metadata as Record<string, unknown>) || {};
  let role = String(appMeta.role || userMeta.role || "");
  let name = String(userMeta.full_name || authUser.email?.split("@")[0] || "User");
  let maNV = (userMeta.maNV || userMeta.ma_nv || appMeta.ma_nv) as string | undefined;
  let phongBan = userMeta.phongBan as string | undefined;
  let donGia = userMeta.donGia as number | undefined;
  let laCongNhan = userMeta.laCongNhan as boolean | undefined;
  let title = "";

  // Tự động đồng bộ quyền và hồ sơ từ bảng public.users để mọi máy luôn có đúng quyền và mã NV
  try {
    const cleanEmail = (authUser.email || fallbackEmail).trim().toLowerCase();
    if (cleanEmail) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4000);
      try {
        const { data: dbUser } = await client
          .from("users")
          .select('name, role, "chucVu", "phongBan", "maNV", "donGia", "laCongNhan"')
          .eq("email", cleanEmail)
          .abortSignal(controller.signal)
          .maybeSingle();
        if (dbUser) {
          if (dbUser.role) role = dbUser.role;
          if (dbUser.name) name = dbUser.name;
          if (dbUser.chucVu) title = dbUser.chucVu;
          if (dbUser.phongBan) phongBan = dbUser.phongBan;
          if (dbUser.maNV) maNV = dbUser.maNV;
          if (typeof dbUser.donGia === "number") donGia = dbUser.donGia;
          if (typeof dbUser.laCongNhan === "boolean") laCongNhan = dbUser.laCongNhan;
        }
      } finally {
        clearTimeout(timer);
      }
    }
  } catch {
    // ignore network error
  }

  if (!role) role = "user";

  return {
    id: authUser.id,
    email: authUser.email || fallbackEmail,
    name,
    role,
    title: title || ROLE_TITLES[role] || role,
    source: "supabase",
    maNV,
    phongBan,
    donGia,
    laCongNhan,
    organizationId: userMeta.organization_id as string | undefined,
    organizationCode: userMeta.organization_code as string | undefined,
    organizationName: userMeta.organization_name as string | undefined,
    workspaceRole: userMeta.workspace_role as string | undefined,
    dataScope: userMeta.data_scope as string | undefined,
  };
}

function LiveSessionProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AppUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [authSource, setAuthSource] = useState<"supabase" | "demo" | "none">("none");
  const profile = useAccountDisplayProfile(user?.email, user?.maNV);
  const displayUser = user ? { ...user, name: profile?.name || user.name, avatar: profile?.avatar || user.avatar, title: profile?.title || user.title } : null;

  useEffect(() => {
    void loadSharedPermissionMatrix();
    return subscribeSharedPermissionMatrix(() => {});
  }, []);

  useEffect(() => {
    if (!isSupabaseEnabled || !supabase || !user?.email) return;
    const email = user.email.toLowerCase();
    const channel = supabase.channel(`user-role-${email}`).on(
      "postgres_changes",
      { event: "UPDATE", schema: "public", table: "users", filter: `email=eq.${email}` },
      (payload) => {
        const next = payload.new as { role?: string; chucVu?: string; chuc_vu?: string; phongBan?: string; phong_ban?: string };
        setUser((current) => current ? {
          ...current,
          role: next.role || current.role,
          title: next.chucVu || next.chuc_vu || current.title,
          phongBan: next.phongBan || next.phong_ban || current.phongBan,
        } : current);
      },
    ).subscribe();
    return () => { void supabase?.removeChannel(channel); };
  }, [user?.email]);

  useEffect(() => {
    // Auto-migrate legacy keys
    migrateLegacyKeys();
    migrateLarkConfig();
    // Xoá session nếu còn dùng email mock cũ (force re-login)
    clearMockSession();
    let currentUserSource: "supabase" | "demo" | "none" = "none";
    let lastDispatchedIdentity = "";

    const ttlUser = getSessionWithTTL();
    if (ttlUser) {
      lastDispatchedIdentity = `${ttlUser.id}:${ttlUser.role}:${ttlUser.maNV || ""}`;
      setUser(ttlUser);
      currentUserSource = ttlUser.source === "supabase" ? "supabase" : "demo";
      setAuthSource(currentUserSource);
      setLoading(false);
      // Bỏ 'return;' ở đây để code chạy tiếp xuống dưới, 
      // cho phép đăng ký supabase.auth.onAuthStateChange!
    } else {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) {
        try {
          const parsed = JSON.parse(stored);
          if (parsed?.id) {
            lastDispatchedIdentity = `${parsed.id}:${parsed.role || ""}:${parsed.maNV || ""}`;
          }
          setUser(parsed);
          // Những session cũ (trước khi thêm field 'source') nếu không có TTL (rơi xuống else block này)
          // thì CHẮC CHẮN là Supabase session. Mặc định phải là "supabase", không phải "demo".
          currentUserSource = parsed.source === "demo" ? "demo" : "supabase";
          setAuthSource(currentUserSource);
        } catch {
          // ignore
        }
      }
      setLoading(false);
    }
    
    // Lắng nghe thay đổi trạng thái từ Supabase (đặc biệt quan trọng cho OAuth/Google Login)
    if (isSupabaseEnabled && supabase) {
      const client = supabase;
      // Verify session hiện tại với Supabase — auto-refresh nếu token gần hết hạn
      // BẢO VỆ PHIÊN ĐĂNG NHẬP: Tuyệt đối không xóa session offline của user nếu Supabase Unhealthy/lỗi mạng
      client.auth.getSession().then(async ({ data, error }) => {
        if (error) {
          console.warn("[session] Lỗi đọc session Supabase (do server Unhealthy/mạng chậm):", error.message);
          return; // Giữ nguyên phiên local, không xóa!
        }
        const isSessionStale =
          !data.session ||
          (typeof data.session.expires_at === "number" &&
            data.session.expires_at * 1000 < Date.now() + 60_000);
        if (isSessionStale) {
          // Chỉ thử refresh nếu session là từ Supabase Auth GoTrue
          if (currentUserSource === "supabase") {
            try {
              const refreshedToken = await getFreshAccessToken(true);
              if (!refreshedToken) {
                console.warn("[session] Token Supabase hết hạn hoặc không kết nối được");
              } else {
                console.log("[session] Token được refresh thành công tự động");
              }
            } catch (err) {
              console.warn("[session] Không refresh được session Supabase, giữ phiên local:", err);
            }
          }
        }
      }).catch((err) => {
        console.warn("[session] Kết nối Supabase Auth thất bại, tiếp tục dùng local cache:", err);
      });

      const { data: { subscription } } = client.auth.onAuthStateChange(async (event, session) => {
        if ((event === "SIGNED_IN" || event === "INITIAL_SESSION" || event === "TOKEN_REFRESHED") && session?.user) {
          if (session.access_token) {
            try {
              client.realtime.setAuth(session.access_token);
            } catch {}
          }
          const u = await buildAppUserFromSupabase(client, session.user);
          setUser(u);
          setAuthSource("supabase");
          createSessionWithTTL(u);
          const nextIdentity = `${u.id}:${u.role}:${u.maNV || ""}`;
          if (typeof window !== "undefined" && nextIdentity !== lastDispatchedIdentity) {
            lastDispatchedIdentity = nextIdentity;
            window.dispatchEvent(new CustomEvent("mimin_auth_changed"));
          }

          if (event === "SIGNED_IN") {
            const appMeta = (session.user.app_metadata as Record<string, unknown>) || {};
            const userMeta = (session.user.user_metadata as Record<string, unknown>) || {};
            const providers = (appMeta.providers as string[]) || [];
            const hasSetPassword = userMeta.has_set_password === true || providers.includes("email");

            if (typeof window !== "undefined") {
              const path = window.location.pathname;
              if (!hasSetPassword && !path.includes("/setup-password")) {
                window.location.href = "/setup-password";
              } else if (hasSetPassword && path.includes("/login")) {
                await loadSharedPermissionMatrix().catch(() => {});
                const params = new URLSearchParams(window.location.search);
                const safeRedirect = getSafeRedirectPath(params.get("redirect"));
                const target = safeRedirect || getDefaultLandingRoute(u.role);
                window.location.href = target;
              }
            }
          }
        } else if (event === "SIGNED_OUT") {
          setUser((prev) => {
            if (prev && prev.source === "supabase") {
              setAuthSource("none");
              clearSession();
              return null;
            }
            return prev;
          });
          if (typeof window !== "undefined") {
            window.dispatchEvent(new CustomEvent("mimin_auth_changed"));
          }
        }
      });
      
      setLoading(false);
      return () => {
        subscription.unsubscribe();
      };
    }

    setLoading(false);
  }, []);

  const signIn = async (email: string, password: string) => {
    // Rate-limit check
    const limit = checkRateLimit(email);
    if (!limit.allowed) {
      return { ok: false, error: limit.message || "Quá nhiều lần thử. Vui lòng đợi." };
    }
    // 2FA check (nếu user đã bật)
    if (is2FAEnabled(email)) {
      const code = generate2FACode(email);
      const inputCode = prompt(`🔐 Mã 2FA của ${email}: ${code}\n(Nhập mã để xác nhận)`);
      if (inputCode === null) return { ok: false, error: "Đã hủy xác thực 2FA" };
      const verify = verify2FACode(email, inputCode);
      if (!verify.ok) {
        const fail = recordLoginFailure(email);
        return { ok: false, error: verify.error + (fail.locked ? " — Tài khoản bị khoá 5 phút" : "") };
      }
    }
    // Try Supabase first (if enabled)
    if (isSupabaseEnabled && supabase) {
      try {
        const { data, error } = await supabase.auth.signInWithPassword({ email, password });
        if (!error && data.user) {
          if (data.session?.access_token) {
            try {
              supabase.realtime.setAuth(data.session.access_token);
            } catch {}
          }
          const [u] = await Promise.all([
            buildAppUserFromSupabase(supabase, data.user, email),
            loadSharedPermissionMatrix().catch(() => {}),
          ]);
          setUser(u);
          setAuthSource("supabase");
          createSessionWithTTL(u);
          clearLoginFailures(email);
          if (typeof window !== "undefined") {
            window.dispatchEvent(new CustomEvent("mimin_auth_changed"));
          }

          // Auto-sync profile vao bang users trong Supabase (neu chua co)
          if (u.maNV) {
            try {
              const existing = await supabaseFetchAll<{ id: string }>("users");
              const hasProfile = existing.some((p) => p.id === u.id);
              if (!hasProfile) {
                await supabaseUpsert("users", {
                  id: u.id,
                  email: u.email,
                  maNV: u.maNV,
                  name: u.name,
                  role: u.role,
                  chucVu: u.title,
                  phongBan: u.phongBan || "khac",
                  donGia: u.donGia || 0,
                  laCongNhan: u.laCongNhan ?? false,
                  isActive: true,
                });
                console.log(`[session] Synced user ${u.email} to Supabase users table`);
              }
            } catch (syncErr) {
              console.warn("[session] Failed to sync user profile to Supabase:", syncErr);
            }
          }
          return { ok: true, user: u };
        }
        if (error) {
          const errMsg = error.message?.toLowerCase() || "";
          if (errMsg.includes("email not confirmed") || errMsg.includes("email_not_confirmed")) {
            return { ok: false, error: "Tài khoản chưa được kích hoạt email. Vui lòng liên hệ Admin để duyệt tài khoản." };
          }
          if (errMsg.includes("user is banned") || errMsg.includes("user_banned")) {
            return { ok: false, error: "Tài khoản đã bị tạm khóa. Vui lòng liên hệ Admin." };
          }
        }
        // Để các lỗi khác (ví dụ tài khoản không có trong Supabase Auth) rơi xuống thử tiếp fallback demo bên dưới.
      } catch {
        // network fail, fall through to demo
      }
    }

    // Fallback 1: tài khoản demo/nội bộ - mật khẩu được so sánh SERVER-SIDE qua
    // /api/auth/login (lib/users.server.ts, guard "server-only"). Trước đây so
    // sánh thẳng trong trình duyệt với dữ liệu từ lib/users.ts, khiến toàn bộ
    // mật khẩu thật của 18+ nhân viên bị bundle xuống JS gửi cho mọi client.
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      if (res.ok) {
        const resJson = await res.json();
        const userRecord = resJson.user;
        let finalUser: AppUser = {
          id: userRecord.id,
          email: userRecord.email,
          name: userRecord.name,
          role: userRecord.role,
          title: userRecord.chucVu || userRecord.role,
          source: "demo",
          maNV: userRecord.maNV,
          phongBan: userRecord.phongBan,
          donGia: userRecord.donGia,
          laCongNhan: userRecord.laCongNhan,
        };

        // Nếu server đã tạo/đồng bộ user sang Supabase Auth, tự nâng cấp lên JWT session thật để nhận Realtime
        if (resJson.supabaseSynced && isSupabaseEnabled && supabase) {
          try {
            const { data: sbData } = await supabase.auth.signInWithPassword({ email, password });
            if (sbData?.user) {
              if (sbData.session?.access_token) {
                try {
                  supabase.realtime.setAuth(sbData.session.access_token);
                } catch {}
              }
              finalUser = await buildAppUserFromSupabase(supabase, sbData.user, email);
              await loadSharedPermissionMatrix().catch(() => {});
            }
          } catch {
            // Giữ fallback session nếu tạm thời chưa nâng cấp được JWT
          }
        }

        setUser(finalUser);
        setAuthSource(finalUser.source);
        createSessionWithTTL(finalUser);
        clearLoginFailures(email);
        updateUserActivity(email, true);
        if (typeof window !== "undefined") {
          window.dispatchEvent(new CustomEvent("mimin_auth_changed"));
        }
        return { ok: true, user: finalUser };
      }
    } catch {
      // network fail, fall through to legacy
    }

    // Fallback 2: Legacy DEMO_USERS từ supabase/client.ts (back-compat)
    const legacy = DEMO_USERS.find((u: any) => u.email === email && u.password === password);
    if (legacy) {
      const u: AppUser = {
        id: (legacy as any).id || email,
        email: legacy.email,
        name: (legacy as any).name || legacy.email.split("@")[0],
        role: (legacy as any).role || "user",
        title: (legacy as any).title || (legacy as any).role || "User",
        source: "demo",
      };
      setUser(u);
      setAuthSource("demo");
      localStorage.setItem(STORAGE_KEY, JSON.stringify(u));
      return { ok: true, user: u };
    }

    const fail = recordLoginFailure(email);
    return { ok: false, error: fail.locked ? "Quá 5 lần sai. Khoá 5 phút." : "Email hoặc mật khẩu không đúng" };
  };

  const signOut = async () => {
    if (isSupabaseEnabled && supabase) {
      // Chỉ đăng xuất trên trình duyệt hiện tại, tránh thu hồi refresh token của các máy khác dùng chung tài khoản.
      try { await supabase.auth.signOut({ scope: "local" }); } catch {}
    }
    try {
      await fetch("/api/auth/login", { method: "DELETE" });
    } catch {}
    setUser(null);
    setAuthSource("none");
    clearSession();
    toast.dismiss();
    toast.success("Đăng xuất thành công!", { id: "auth-toast", duration: 2000 });
  };

  return (
    <SessionContext.Provider value={{ user: displayUser, loading, signIn, signOut, authSource }}>
      {children}
    </SessionContext.Provider>
  );
}



/**
 * Cập nhật hoạt động user (last active, login count)
 */
function updateUserActivity(email: string, isLogin: boolean = false) {
  if (typeof window === "undefined") return;
  try {
    const key = "mimin_user_activity_v1";
    const raw = localStorage.getItem(key);
    const activities: Record<string, { lastLogin?: string; lastActive?: string; loginCount?: number }> = raw ? JSON.parse(raw) : {};
    const now = new Date().toISOString();
    const prev = activities[email] || { loginCount: 0 };
    activities[email] = {
      lastLogin: isLogin ? now : prev.lastLogin,
      lastActive: now,
      loginCount: isLogin ? (prev.loginCount || 0) + 1 : prev.loginCount,
    };
    localStorage.setItem(key, JSON.stringify(activities));
  } catch {}
}

export function useSession() {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error("useSession must be used within SessionProvider");
  return ctx;
}
