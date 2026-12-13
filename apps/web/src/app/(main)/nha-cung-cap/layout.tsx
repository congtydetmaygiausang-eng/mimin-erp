"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Building2, FileText, ShoppingBag, Wallet, CreditCard, History, type LucideIcon } from "lucide-react";
import { DanhMucDuLieuTabs } from "@/components/danh-muc-tabs";
import { useSession } from "@/components/session-provider";
import { canView, type Module } from "@/lib/permissions";
import { usePermissionRevision } from "@/lib/use-permission-revision";

const TABS: ReadonlyArray<{ href: string; label: string; icon: LucideIcon; permModule: Module }> = [
  { href: "/nha-cung-cap", label: "Tổng quan", icon: Building2, permModule: "nha-cung-cap" },
  { href: "/nha-cung-cap/hop-dong", label: "Hợp đồng", icon: FileText, permModule: "nha-cung-cap" },
  { href: "/nha-cung-cap/giao-dich-mua", label: "Giao dịch mua NCC", icon: ShoppingBag, permModule: "nha-cung-cap" },
  { href: "/nha-cung-cap/cong-no-tong", label: "Công nợ tổng", icon: Wallet, permModule: "cong-no-tong" },
  { href: "/nha-cung-cap/thanh-toan", label: "Thanh toán", icon: CreditCard, permModule: "nha-cung-cap" },
  { href: "/nha-cung-cap/lich-su", label: "Lịch sử hoạt động", icon: History, permModule: "nha-cung-cap" },
];

export default function NhaCungCapLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { user } = useSession();
  usePermissionRevision();
  const visibleTabs = TABS.filter((tab) => canView(user?.role, tab.permModule));

  return (
    <div className="space-y-4 animate-fade-in w-full max-w-full overflow-x-hidden">
      {/* Tab navigation chuyển nhanh giữa các trang Danh Mục Dữ Liệu */}
      <DanhMucDuLieuTabs />

      {/* Sub-nav nội bộ Nhà Cung Cấp */}
      <nav className="card p-1.5 sticky top-0 z-10 overflow-x-auto tab-scroll-mobile no-scrollbar bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border border-slate-200/80 dark:border-slate-800 rounded-2xl shadow-sm">
        <div className="flex min-w-max gap-1">
          {visibleTabs.map(({ href, label, icon: Icon }) => {
            const active = href === "/nha-cung-cap" ? pathname === href : pathname.startsWith(href);
            return (
              <Link
                key={href}
                href={href}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs sm:text-sm font-bold transition-all ${
                  active
                    ? "bg-teal-600 text-white shadow-xs"
                    : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                }`}
              >
                <Icon className="w-4 h-4" />
                {label}
              </Link>
            );
          })}
        </div>
      </nav>
      {children}
    </div>
  );
}
