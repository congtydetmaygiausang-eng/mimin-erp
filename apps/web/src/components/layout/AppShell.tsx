"use client";

import { useSession } from "@/components/session-provider";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Sidebar, MobileMenu as MobileSidebar } from "./Sidebar";
import { TopBar } from "./TopBar";
import { BottomNav } from "./BottomNav";
import { FloatingAI } from "@/components/FloatingAI";
import { AgentSidePanel } from "./AgentSidePanel";
import { VoiceConfigPanel } from "@/components/VoiceConfigPanel";
import { UserNextDayTasksBanner } from "./UserNextDayTasksBanner";

export function AppShell({ children, moduleClass = "bg-module-default" }: { children: React.ReactNode; moduleClass?: string }) {
  const { user, loading, signOut } = useSession();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [voiceConfigOpen, setVoiceConfigOpen] = useState(false);

  useEffect(() => {
    const toggle = () => setVoiceConfigOpen((o) => !o);
    window.addEventListener("mimin_toggle_voice_config", toggle);
    return () => window.removeEventListener("mimin_toggle_voice_config", toggle);
  }, []);

  // Dọn cache localStorage cũ khi khởi động để tránh quota exceeded
  useEffect(() => {
    import("@/lib/safe-storage").then(({ clearStaleCaches }) => {
      clearStaleCaches();
    });
  }, []);

  useEffect(() => {
    if (!loading && !user) {
      const fullPath =
        typeof window !== "undefined" ? `${window.location.pathname}${window.location.search}` : "/";
      const target =
        fullPath && fullPath !== "/" ? `/login/?redirect=${encodeURIComponent(fullPath)}` : "/login/";
      router.replace(target);
    }
  }, [user, loading, router]);

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-black gap-6">
        <img src="/logos/polomimin.png" alt="POLOMIMIN" className="w-24 h-24 opacity-90" />
        <div className="flex flex-col items-center gap-1">
          <span className="text-white font-black tracking-widest" style={{ fontSize: "3.5rem", lineHeight: 1 }}>MIMIN</span>
          <span className="text-white/60 text-sm font-light tracking-[0.3em]">ERP</span>
        </div>
        <div className="w-40 h-0.5 bg-white/10 rounded-full overflow-hidden mt-2">
          <div className="h-full bg-white/70 rounded-full animate-[loading-bar_1.4s_ease-in-out_infinite]" style={{ width: "60%" }} />
        </div>
        <style>{`@keyframes loading-bar { 0%{transform:translateX(-100%)} 100%{transform:translateX(200%)} }`}</style>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950">
        <div className="animate-pulse text-muted-foreground font-medium text-sm">
          Đang xác thực tài khoản…
        </div>
      </div>
    );
  }

  return (
    <div className={`h-[100dvh] w-full overflow-hidden flex ${moduleClass}`}>
      {/* Sidebar for Desktop */}
      <div className="hidden md:flex print:hidden">
        <Sidebar />
      </div>
      
      {/* Mobile Sidebar */}
      <div className="print:hidden">
        <MobileSidebar isOpen={mobileOpen} onClose={() => setMobileOpen(false)} />
      </div>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 w-full overflow-hidden print:overflow-visible print:h-auto print:block">
        <div className="print:hidden">
          <TopBar user={user} onSignOut={signOut} onMenuClick={() => setMobileOpen(true)} />
        </div>
        
        <main className="relative flex-1 p-2.5 sm:p-4 md:p-6 lg:p-8 pb-6 md:pb-10 overflow-x-hidden overflow-y-auto animate-page-entry bg-transparent w-full print:p-0 print:overflow-visible print:h-auto print:block print:bg-white">
          <UserNextDayTasksBanner />
          {children}
        </main>

        {/* Thanh điều hướng dưới (mobile) đã ẩn theo yêu cầu - dùng nút ☰ ở TopBar để mở menu */}
        <div className="hidden">
          <BottomNav onMenuClick={() => setMobileOpen(true)} />
        </div>
      </div>

      <div className="print:hidden">
        <FloatingAI />
      </div>
      <div className="print:hidden">
        <AgentSidePanel user={user} />
      </div>

      {/* Voice Config Modal */}
      {voiceConfigOpen && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm print:hidden">
          <VoiceConfigPanel onClose={() => setVoiceConfigOpen(false)} />
        </div>
      )}
    </div>
  );
}
