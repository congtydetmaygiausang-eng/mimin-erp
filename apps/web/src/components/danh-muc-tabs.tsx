"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Users,
  Building2,
  Scissors,
  Hammer,
  Database,
  type LucideIcon,
} from "lucide-react";
import { useSession } from "@/components/session-provider";
import { canView, type Module } from "@/lib/permissions";
import { usePermissionRevision } from "@/lib/use-permission-revision";

export interface TabItem {
  href: string;
  label: string;
  icon: LucideIcon;
  permModule: Module;
  badge?: string;
}

const tabs: ReadonlyArray<TabItem> = [
  { href: "/danh-muc-du-lieu", label: "Tổng quan danh mục", icon: LayoutDashboard, permModule: "nha-cung-cap" },
  { href: "/nhan-su", label: "Nhân sự", icon: Users, permModule: "nhan-su" },
  { href: "/khach-hang", label: "Khách hàng", icon: Users, permModule: "khach-hang" },
  { href: "/nha-cung-cap", label: "Nhà cung cấp", icon: Building2, permModule: "nha-cung-cap" },
  { href: "/doi-tac-gia-cong", label: "Đối tác gia công", icon: Scissors, permModule: "nha-cung-cap" },
  { href: "/cong-nhan-gia-cong", label: "Công nhân dự phòng", icon: Hammer, permModule: "nha-cung-cap" },
  { href: "/master-data", label: "Master Data · 4 Danh Mục", icon: Database, permModule: "nha-cung-cap" },
];

export function DanhMucDuLieuTabs() {
  const pathname = usePathname();
  const { user } = useSession();
  usePermissionRevision();

  const visibleTabs = tabs.filter((tab) => canView(user?.role, tab.permModule, user));
  if (visibleTabs.length <= 1) return null;

  return (
    <nav aria-label="Quản lý danh mục dữ liệu" className="card flex w-full max-w-full gap-1 overflow-x-auto no-scrollbar tab-scroll-mobile p-1.5 bg-slate-100/80 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800 rounded-2xl mb-4 shadow-xs">
      {visibleTabs.map((tab) => {
        const Icon = tab.icon;
        // Kiểm tra tab active chính xác: với /nha-cung-cap thì không làm active /nha-cung-cap/... nếu là sub-item khác trừ khi ở chính trang đó
        const active = tab.href === "/danh-muc-du-lieu"
          ? pathname === "/danh-muc-du-lieu"
          : pathname.startsWith(tab.href.replace(/\/$/, ""));
        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={active ? "page" : undefined}
            className={`flex shrink-0 whitespace-nowrap items-center gap-1.5 sm:gap-2 rounded-xl px-3 sm:px-4 py-2 text-xs sm:text-sm font-bold transition-all ${
              active
                ? "bg-gradient-to-r from-teal-700 to-cyan-700 text-white shadow-md shadow-teal-700/20"
                : "text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800 hover:text-teal-700 dark:hover:text-teal-400"
            }`}
          >
            <Icon className={`h-4 w-4 ${active ? "text-teal-200" : "text-slate-400"}`} />
            <span>{tab.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
