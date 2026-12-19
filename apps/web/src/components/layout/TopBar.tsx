"use client";

import { Sun, Moon, LogOut, Menu, Sparkles } from "lucide-react";
import { useTheme } from "next-themes";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import GlobalSearch from "@/components/GlobalSearch";
import type { AppUser } from "@/components/session-provider";
import { DemoBanner } from "@/components/DemoBanner";
import { NotificationBell } from "@/components/NotificationBell";
import { RoleSwitcher } from "@/components/RoleSwitcher";
import { InstallPWAButton } from "@/components/InstallPWAButton";
import { NotificationToggle } from "@/components/notification/NotificationToggle";
import { UserAssignmentTicker } from "@/components/notification/UserAssignmentTicker";
import { Avatar } from "@/components/Avatar";

export function TopBar({ user, onSignOut, onMenuClick }: { user: AppUser; onSignOut: () => Promise<void>; onMenuClick?: () => void }) {
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  const router = useRouter();
  useEffect(() => setMounted(true), []);

  return (
    <header className="sticky top-0 z-50 bg-[#0B4D5D] text-white border-b border-white/10 shadow-sm pt-[env(safe-area-inset-top,0px)]">
      <DemoBanner user={user} />
      <div className="flex items-center gap-2 sm:gap-3 px-3 sm:px-4 md:px-6 h-16 sm:h-14 min-w-0">
        {onMenuClick && (
          <button
            onClick={onMenuClick}
            className="md:hidden p-1.5 -ml-1 rounded-lg hover:bg-white/10 transition-colors shrink-0"
            aria-label="Mở menu"
          >
            <Menu className="w-6 h-6 text-white" />
          </button>
        )}
        <div className="md:hidden flex items-center gap-2.5 min-w-0 shrink-0">
          <div className="w-10 h-10 rounded-xl overflow-hidden bg-white/15 border border-white/25 shadow-lg shadow-black/15 flex items-center justify-center shrink-0">
            <img src="/logo.png" alt="MIMIN" className="w-full h-full object-cover p-0.5" />
          </div>
          <div className="font-black text-2xl leading-none tracking-wider text-white drop-shadow-md bg-gradient-to-r from-white to-cyan-200 text-transparent bg-clip-text">MIMIN</div>
        </div>
        
        <GlobalSearch />
        
        {/* Thanh thông báo thời gian thực theo người phụ trách các khâu bộ phận */}
        <UserAssignmentTicker user={user} />
        <div className="flex-1 md:hidden min-w-0" />
        
        <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
          <InstallPWAButton />
          
          <button
            className="p-2 rounded-lg hover:bg-white/10 transition-colors text-white hidden sm:block relative"
            onClick={() => window.dispatchEvent(new Event("mimin_toggle_agent_panel"))}
            title="Bật/tắt AI Agent Panel"
          >
            <Sparkles className="w-5 h-5 text-amber-300" />
          </button>
          <button
            className="p-2 rounded-lg hover:bg-white/10 transition-colors text-white hidden sm:block"
            onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
            aria-label="Đổi theme"
          >
            {mounted && theme === "dark" ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
          </button>
          
          <div className="hidden sm:block">
            <NotificationToggle />
          </div>
          
          <NotificationBell />
          
          {/* <RoleSwitcher /> - Đã ẩn theo yêu cầu bố cục mới */}
          
          {/* Mobile/PWA dùng nút Đăng xuất trong Menu Sidebar nên ẩn nút Thoát trên TopBar mobile */}
          <div className="hidden sm:flex items-center gap-3 pl-3 border-l border-white/10 shrink-0">
            <Avatar name={user.name} src={user.avatar} size="sm" />
            <div className="hidden lg:block leading-tight">
              <div className="text-sm font-bold text-white">{user.name}</div>
              <div className="text-xs font-medium text-slate-300">{user.title}</div>
            </div>
            <button
              onClick={async () => {
                await onSignOut();
                router.replace("/login");
              }}
              className="p-2 rounded-xl bg-red-500/25 hover:bg-red-500/35 text-red-100 border border-red-400/35 transition-all shrink-0 flex items-center gap-1 cursor-pointer shadow-xs active:scale-95 font-bold text-xs whitespace-nowrap"
              aria-label="Đăng xuất"
              title="Đăng xuất khỏi hệ thống"
            >
              <LogOut className="w-4 h-4 text-red-200 shrink-0" />
            </button>
          </div>
        </div>
      </div>
    </header>
  );
}
