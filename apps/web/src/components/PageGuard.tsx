"use client";
import { useEffect, useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import { useSession } from "@/components/session-provider";
import { canView, getAccessibleModules, getDefaultLandingRoute, isAccessorySupplierRole, type Module } from "@/lib/permissions";
import { logAudit } from "@/lib/audit-log";
import { Lock, ShieldCheck, Loader2 } from "lucide-react";
import { getModuleForPath } from "@/lib/route-permissions";
import { usePermissionRevision } from "@/lib/use-permission-revision";

// Map tất cả 50+ routes -> module (mở rộng để fix lỗ hổng)
const ROUTE_TO_MODULE: { match: string; module: Module }[] = [
  // Core
  { match: "/dashboard",       module: "dashboard" },
  { match: "/lenh-cat",        module: "lenh-cat" },
  { match: "/khach-hang",      module: "khach-hang" },
  { match: "/ke-hoach-san-xuat", module: "ke-hoach-sx" },
  { match: "/nhan-su",         module: "nhan-su" },
  // Kho
  { match: "/kho-vai-tinhmann", module: "kho-vai" },
  { match: "/kho-phu-lieu",    module: "kho-phu-lieu" },
  { match: "/kho-thanh-pham",  module: "kho-thanh-pham" },
  { match: "/kho-soi-day-chuyen", module: "kho-vai" },
  { match: "/kho",             module: "kho-vai" },
  // Sản xuất
  { match: "/may",             module: "to-may" },
  { match: "/hoan-thien",      module: "hoan-thien" },
  { match: "/qc",              module: "kiem-tra-chat-luong" },
  { match: "/workflow",        module: "lenh-cat" },
  { match: "/ui-cat",         module: "to-cat" },
  { match: "/to-cat-work",    module: "to-cat" },
  { match: "/ui-intd",        module: "to-in-theu" },
  { match: "/ui-khuy-nut",    module: "to-khuy-nut" },
  { match: "/ui-ui",          module: "to-ui" },
  { match: "/ui-dong-goi",    module: "to-dong-goi" },
  { match: "/to-ht-work",     module: "hoan-thien" },
  { match: "/kiem-dem-gia-cong", module: "kiem-dem-gia-cong" },
  { match: "/to-may-work",    module: "to-may" },
  { match: "/tong-hop-cong-doan", module: "bao-cao" },
  { match: "/lenh-tong",       module: "ke-hoach-sx" },
  { match: "/san-xuat-erp",    module: "soi-det-nhuom" },
  { match: "/so-det-nhuom",    module: "kho-vai" },
  { match: "/soi-det-nhuom-erp", module: "kho-vai" },
  { match: "/mini-soi-det",    module: "kho-vai" },
  { match: "/det-nhuom-flow",  module: "kho-vai" },
  { match: "/flow-tong-quan",  module: "kho-vai" },
  { match: "/lsx-m758-demo",   module: "ke-hoach-sx" },
  { match: "/role-workspaces", module: "nhan-su" },
  // Bán hàng
  { match: "/don-hang",        module: "don-hang" },
  { match: "/phieu-dat-ncc-phu-lieu", module: "dat-ncc-phu-lieu" },
  { match: "/danh-muc-vat-tu-san-xuat", module: "dat-ncc-phu-lieu" },
  { match: "/khach-hang",      module: "khach-hang" },
  // Kho + giao
  { match: "/giao-hang",       module: "giao-hang" },
  { match: "/nha-cung-cap/cong-no-tong", module: "cong-no-tong" },
  { match: "/nha-cung-cap",    module: "nha-cung-cap" },
  { match: "/mau-da-thich",    module: "so-do-chien-luoc" },
  { match: "/master-data",     module: "nha-cung-cap" },
  { match: "/doi-tac-gia-cong", module: "nha-cung-cap" },
  { match: "/gia-cong-ngoai",  module: "gia-cong-ngoai" },
  // Tài chính
  { match: "/cong-no",         module: "cong-no-cong-doan" },
  { match: "/thu-chi",         module: "thu-chi" },
  { match: "/bang-luong",      module: "bang-luong" },
  { match: "/bang-luong-auto", module: "bang-luong" },
  { match: "/cham-cong",       module: "cham-cong" },
  // Cài đặt + Admin
  { match: "/bao-cao",         module: "bao-cao" },
  { match: "/realtime",        module: "realtime" },
  { match: "/audit-log",       module: "cai-dat" },
  { match: "/phan-quyen-tuy-chinh", module: "phan-quyen-tuy-chinh" },
  { match: "/phan-quen-cua-toi", module: "cai-dat" },
  { match: "/quan-ly-tai-khoan", module: "cai-dat" },
  { match: "/thong-tin-cong-ty", module: "cai-dat" },
  { match: "/mohinh-phan-quyen-chuan", module: "cai-dat" },
  { match: "/kien-truc-phan-quyen", module: "cai-dat" },
  { match: "/seed-data",       module: "cai-dat" },
  { match: "/test-kiem-thu",   module: "cai-dat" },
  { match: "/backup-restore",  module: "cai-dat" },
  { match: "/supabase-status", module: "cai-dat" },
  { match: "/canh-bao",        module: "bao-cao" },
  { match: "/cai-dat",         module: "cai-dat" },
  // 3 route thiếu mapping - trước đây không route nào match nên PageGuard render
  // thẳng, KHÔNG kiểm tra quyền gì cả. Cả 3 đều là trang tài chính/điều hành nhạy
  // cảm (duyệt/khoá/thanh toán) - dữ liệu quyền cho các module này đã có sẵn đúng
  // trong permissions.ts (PERMISSIONS), chỉ thiếu chỗ nối URL -> module.
  { match: "/bang-dieu-hanh-sx", module: "bang-dieu-hanh-sx" },
  { match: "/doi-soat-tien-cong", module: "doi-soat-tien-cong" },
  { match: "/doi-soat",        module: "doi-soat-tien-cong" },
  { match: "/profile",         module: "dashboard" },
  { match: "/test-phan-quyen", module: "cai-dat" },
  { match: "/test-real-data",  module: "cai-dat" },
  // Lark
  { match: "/lark-settings",   module: "cai-dat" },
  { match: "/lark-login",      module: "cai-dat" },
  { match: "/lark-base-manager", module: "cai-dat" },
  { match: "/lark-auto-setup", module: "cai-dat" },
  { match: "/lark-sync-engine", module: "cai-dat" },
  { match: "/lark-sync-overview", module: "cai-dat" },
  { match: "/lark-sheet-import", module: "cai-dat" },
  { match: "/lark-callback",   module: "cai-dat" },
];

// /test-phan-quyen và /test-real-data đã có mapping module "cai-dat" (chỉ admin) ở
// trên - trước đây bị liệt kê thêm ở đây nên PUBLIC_ROUTES bypass luôn, mọi role
// đăng nhập đều xem được. Bỏ khỏi danh sách public để module check phía trên có hiệu lực.
const PUBLIC_ROUTES = ["/login"];

function findRouteModule(pathname: string) {
  const module = getModuleForPath(pathname);
  return module ? { match: pathname, module } : undefined;
}

export default function PageGuard({ children }: { children: React.ReactNode }) {
  const { user, loading, signOut } = useSession();
  const router = useRouter();
  const pathname = usePathname();
  const [mounted, setMounted] = useState(false);
  usePermissionRevision();

  useEffect(() => { setMounted(true); }, []);

  const userRoles = user ? (user.roles || [user.role]).filter(Boolean) : [];
  const hasAnyAccessibleModule = userRoles.some((r) => getAccessibleModules(r, user).length > 0);
  const landingRoute = getDefaultLandingRoute(user?.role);
  const normalizedPath = pathname?.replace(/\/+$/, "") || "/";
  const isDashboardEntry = normalizedPath === "/dashboard";
  const canAccessDashboard = userRoles.some((r) => canView(r, "dashboard", user));
  const shouldAutoRedirectFromDashboard = Boolean(
    mounted && !loading && user && isDashboardEntry && !canAccessDashboard && hasAnyAccessibleModule && landingRoute !== "/dashboard"
  );

  useEffect(() => {
    if (shouldAutoRedirectFromDashboard) {
      router.replace(landingRoute);
    }
  }, [shouldAutoRedirectFromDashboard, landingRoute, router]);

  const preRoute = findRouteModule(pathname);
  const preHasQrParam =
    mounted && typeof window !== "undefined" && new URLSearchParams(window.location.search).has("qr_lc");
  const preHasAccess = preRoute ? userRoles.some((role) => canView(role, preRoute.module, user)) : true;

  useEffect(() => {
    if (!mounted || loading || !user || !preRoute) return;
    if (!preHasAccess && preHasQrParam && hasAnyAccessibleModule && landingRoute && typeof window !== "undefined") {
      const target = `${landingRoute}${window.location.search}`;
      if (target !== `${pathname}${window.location.search}`) {
        router.replace(target);
      }
    }
  }, [mounted, loading, user, preRoute, preHasAccess, preHasQrParam, hasAnyAccessibleModule, landingRoute, pathname, router]);

  useEffect(() => {
    if (!mounted || loading) return;
    if (!user) return; // AppShell handles redirect to /login
    const route = findRouteModule(pathname);
    if (route && user.role) {
      // Throttle audit log
      try {
        const lastKey = `last_view_${route.module}`;
        const last = Number(sessionStorage.getItem(lastKey) || "0");
        const now = Date.now();
        if (now - last > 30_000) {
          sessionStorage.setItem(lastKey, String(now));
          logAudit({ user, action: "view", module: route.module as any, description: `View ${pathname}`, }).catch(() => {});
        }
      } catch {}
    }
  }, [user, loading, pathname, mounted]);

  if (loading || !mounted || shouldAutoRedirectFromDashboard) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <Loader2 className="w-6 h-6 animate-spin text-blue-500" />
        <span className="ml-2 text-sm text-slate-500">{shouldAutoRedirectFromDashboard ? "Đang chuyển trang…" : "Đang tải…"}</span>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="flex items-center justify-center min-h-[60vh] p-4">
        <div className="card p-6 max-w-md text-center">
          <Lock className="w-12 h-12 mx-auto text-amber-500 mb-3" />
          <h2 className="text-lg font-bold mb-1">Cần đăng nhập</h2>
          <p className="text-sm text-slate-500 mb-3">Vui lòng đăng nhập để tiếp tục.</p>
          <button
            onClick={() => {
              const fullPath =
                typeof window !== "undefined"
                  ? `${pathname || "/"}${window.location.search || ""}`
                  : pathname || "/";
              const target =
                fullPath && fullPath !== "/" ? `/login/?redirect=${encodeURIComponent(fullPath)}` : "/login/";
              router.replace(target);
            }}
            className="px-4 py-2 bg-blue-500 text-white rounded-lg text-sm font-semibold"
          >
            Đăng nhập
          </button>
        </div>
      </div>
    );
  }

  // Public routes - bypass
  if (PUBLIC_ROUTES.some((p) => pathname === p || pathname.startsWith(p + "/"))) {
    return <>{children}</>;
  }

  const landingLabel =
    landingRoute === "/cham-cong"
      ? "Về Chấm công"
      : landingRoute.startsWith("/san-xuat-erp")
        ? "Về Sợi · Dệt · Nhuộm"
        : landingRoute === "/trang-chu-gia-cong"
          ? "Về Trang gia công"
          : "Về Dashboard";

  const handleSwitchAccount = async () => {
    await signOut();
    router.replace("/login");
  };

  const renderFallbackActions = () => (
    <div className="flex flex-wrap items-center justify-center gap-2">
      {hasAnyAccessibleModule ? (
        <button onClick={() => router.replace(landingRoute)} className="rounded-lg bg-blue-500 px-4 py-2 text-sm font-semibold text-white">
          {landingLabel}
        </button>
      ) : (
        <button onClick={() => void handleSwitchAccount()} className="rounded-lg bg-blue-500 px-4 py-2 text-sm font-semibold text-white">
          Đăng xuất / Đổi tài khoản
        </button>
      )}
    </div>
  );

  const route = findRouteModule(pathname);
  if (!route) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center p-4">
        <div className="card max-w-md p-6 text-center">
          <ShieldCheck className="mx-auto mb-3 h-12 w-12 text-amber-500" />
          <h2 className="mb-1 text-lg font-bold">Trang chưa được khai báo quyền</h2>
          <p className="mb-3 text-sm text-slate-500">Quản trị viên cần gán module cho đường dẫn <b>{pathname}</b>.</p>
          {renderFallbackActions()}
        </div>
      </div>
    );
  }

  const hasQrParam =
    typeof window !== "undefined" && new URLSearchParams(window.location.search).has("qr_lc");
  const normalizedPagePath = pathname?.replace(/\/+$/, "") || "/";
  const isBlockedAccessoryCatalog =
    Boolean(user && isAccessorySupplierRole(user.role)) &&
    normalizedPagePath === "/danh-muc-vat-tu-san-xuat";
  const hasAccess = !isBlockedAccessoryCatalog && userRoles.some((role) => canView(role, route.module, user));

  if (!hasAccess) {
    if (hasQrParam && hasAnyAccessibleModule) {
      return (
        <div className="flex items-center justify-center min-h-[60vh]">
          <Loader2 className="w-6 h-6 animate-spin text-teal-600" />
          <span className="ml-2 text-sm text-slate-500">Đang chuyển vào đúng khâu của bạn...</span>
        </div>
      );
    }
    logAudit({ user, action: "permission_denied", module: route.module as any, description: `Denied ${pathname}`, }).catch(() => {});
    return (
      <div className="flex items-center justify-center min-h-[60vh] p-4">
        <div className="card p-6 max-w-md text-center">
          <ShieldCheck className="w-12 h-12 mx-auto text-rose-500 mb-3" />
          <h2 className="text-lg font-bold mb-1">Không có quyền truy cập</h2>
          <p className="text-sm text-slate-500 mb-1">Module: <b>{route.module}</b></p>
          <p className="text-xs text-slate-400 mb-2">Tài khoản: {user.email || "—"} · Role: {user.role}</p>
          {!hasAnyAccessibleModule && (
            <p className="text-xs text-amber-600 dark:text-amber-400 mb-3">
              Tài khoản này chưa được cấp quyền chấm công/nội bộ. Vui lòng đăng xuất và đăng nhập đúng email @mimin.vn được cấp.
            </p>
          )}
          {renderFallbackActions()}
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
