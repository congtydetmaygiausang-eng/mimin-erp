"use client";

// @codex MIMIN GROUP - Thanh điều hướng 4 tab dùng chung cho phân hệ Mạng lưới sản xuất.
// Bố cục không dùng `.card` sticky top-0 (gây lệch layer đè lên PageHeader khi cuộn).

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Link2,
  Search,
  Building2,
} from "lucide-react";

const TABS: { href: string; label: string; icon: typeof LayoutDashboard }[] = [
  { href: "/mang-luoi-san-xuat", label: "Tổng quan", icon: LayoutDashboard },
  { href: "/mang-luoi-san-xuat/tim-doi-tac", label: "Tìm đối tác AI", icon: Search },
  { href: "/mang-luoi-san-xuat/danh-ba-doi-tac", label: "Danh bạ đối tác", icon: Building2 },
  { href: "/mang-luoi-san-xuat/co-hoi-hop-tac", label: "Cơ hội hợp tác", icon: Link2 },
];

export default function MiminGroupLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-white/95 dark:bg-slate-900/95 border border-slate-200/90 dark:border-slate-800 p-1.5 shadow-xs">
        <nav className="flex gap-1 overflow-x-auto no-scrollbar">
          {TABS.map((tab) => {
            const isActive =
              tab.href === "/mang-luoi-san-xuat"
                ? pathname === tab.href || pathname === `${tab.href}/`
                : pathname === tab.href || pathname.startsWith(`${tab.href}/`);
            const Icon = tab.icon;
            return (
              <Link
                key={tab.href}
                href={tab.href}
                className={`shrink-0 inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs sm:text-sm font-bold transition-all whitespace-nowrap ${
                  isActive
                    ? "bg-gradient-to-r from-teal-600 to-cyan-600 text-white shadow-xs"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{tab.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>
      {children}
    </div>
  );
}
