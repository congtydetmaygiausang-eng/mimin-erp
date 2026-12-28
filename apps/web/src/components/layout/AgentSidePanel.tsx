"use client";

import { useEffect, useState, useRef } from "react";
import { X, MessageSquare, ChevronRight, Zap } from "lucide-react";
import { useRouter } from "next/navigation";
import type { AppUser } from "@/components/session-provider";

const QUICK_AGENTS = [
  {
    id: "mavis",
    name: "Mavis",
    role: "Điều phối Tổng quan",
    avatar: "/avatars/mavis.png",
    bgFrom: "#4F46E5",
    bgTo: "#7C3AED",
    prompts: [
      "Báo cáo tổng quan tiến độ hôm nay",
      "Cảnh báo khẩn cần xử lý ngay?",
    ],
    roles: null, // all
  },
  {
    id: "minh",
    name: "Minh",
    role: "Sản xuất & QC (Cắt → Ủi)",
    avatar: "/avatars/minh.png",
    bgFrom: "#0EA5E9",
    bgTo: "#0284C7",
    prompts: [
      "Lệnh cắt nào đang trễ hạn giao?",
      "Thống kê SP lỗi QC hôm nay",
    ],
    roles: null,
  },
  {
    id: "lan",
    name: "Lan",
    role: "Kho Vải, NPL & Thành Phẩm",
    avatar: "/avatars/lan.png",
    bgFrom: "#10B981",
    bgTo: "#059669",
    prompts: [
      "Vải nào dưới tồn an toàn cần nhập gấp?",
      "Xuất nhập kho vải tuần này",
    ],
    roles: null,
  },
  {
    id: "ha",
    name: "Hà",
    role: "Tài chính · Công nợ · Thu Chi",
    avatar: "/avatars/ha.png",
    bgFrom: "#F59E0B",
    bgTo: "#D97706",
    prompts: [
      "Công nợ khách hàng quá hạn?",
      "Cân đối thu chi & quỹ tiền mặt hôm nay",
    ],
    roles: ["admin", "super_admin", "director", "manager", "ke_toan"],
  },
  {
    id: "vy",
    name: "Vy",
    role: "CSKH & Đơn hàng sỉ",
    avatar: "/avatars/vy.png",
    bgFrom: "#EC4899",
    bgTo: "#E11D48",
    prompts: [
      "Đơn hàng sỉ nào đang xử lý?",
      "Tư vấn bảng giá sỉ POLOMIMIN & MAN PJ",
    ],
    roles: null,
  },
  {
    id: "mimin-help",
    name: "MIMIN Help",
    role: "Phân tích BI & Định mức sơ đồ",
    avatar: "/avatars/mimin-help.png",
    bgFrom: "#6366F1",
    bgTo: "#2563EB",
    prompts: [
      "Phân tích tỷ lệ hao hụt từ Cắt đến Đóng gói",
      "Hướng dẫn quy trình chuẩn 10 bước MIMIN ERP",
    ],
    roles: null,
  },
];

export function AgentSidePanel({ user }: { user: AppUser }) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const toggle = () => setOpen((o) => !o);
    window.addEventListener("mimin_toggle_agent_panel", toggle);
    return () => window.removeEventListener("mimin_toggle_agent_panel", toggle);
  }, []);

  // close on outside click
  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [open]);

  const goChat = (agentId: string, prompt?: string) => {
    setOpen(false);
    const url = prompt
      ? `/agents-chat/?agent=${agentId}&prompt=${encodeURIComponent(prompt)}`
      : `/agents-chat/?agent=${agentId}`;
    router.push(url);
  };

  const isVisible = (agent: typeof QUICK_AGENTS[0]) => {
    if (!agent.roles) return true;
    const r = (user as any).role ?? (user as any).vaiTro ?? "";
    return agent.roles.includes(r) || r === "admin" || r === "super_admin";
  };

  const visibleAgents = QUICK_AGENTS.filter(isVisible);

  return (
    <>
      {/* BACKDROP */}
      {open && (
        <div
          className="fixed inset-0 z-40 bg-black/30 backdrop-blur-[1px]"
          onClick={() => setOpen(false)}
        />
      )}

      {/* SIDE PANEL */}
      <div
        ref={panelRef}
        className={`fixed top-0 right-0 h-full z-50 w-80 bg-slate-950 shadow-2xl transition-transform duration-300 ease-in-out flex flex-col ${
          open ? "translate-x-0" : "translate-x-full"
        }`}
      >
        {/* HEADER */}
        <div className="flex items-center justify-between px-4 py-4 border-b border-white/10 bg-black/40">
          <div className="flex items-center gap-2.5">
            <Zap className="w-4 h-4 text-amber-400" />
            <span className="text-white font-black text-sm tracking-wide">AI AGENT</span>
            <span className="text-[10px] bg-amber-500 text-black rounded-full px-2 py-0.5 font-bold">MIMIN ERP</span>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="p-1.5 rounded-lg hover:bg-white/10 text-white/60 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* AGENTS LIST */}
        <div className="flex-1 overflow-y-auto p-3 space-y-3">
          {visibleAgents.map((agent) => (
            <div
              key={agent.id}
              className="rounded-2xl overflow-hidden border border-white/10"
            >
              {/* AGENT HEADER */}
              <div
                className="flex items-center gap-3 px-3 py-3"
                style={{ background: `linear-gradient(135deg, ${agent.bgFrom}, ${agent.bgTo})` }}
              >
                <img
                  src={agent.avatar}
                  alt={agent.name}
                  className="w-11 h-11 rounded-xl object-cover border-2 border-white/30 shrink-0"
                  onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }}
                />
                <div className="min-w-0">
                  <div className="text-white font-black text-sm">{agent.name}</div>
                  <div className="text-white/70 text-[11px] truncate">{agent.role}</div>
                </div>
                <button
                  type="button"
                  onClick={() => goChat(agent.id)}
                  className="ml-auto shrink-0 flex items-center gap-1 bg-white/20 hover:bg-white/30 text-white rounded-xl px-2.5 py-1.5 text-[11px] font-bold cursor-pointer"
                >
                  <MessageSquare className="w-3 h-3" />
                  Chat
                </button>
              </div>

              {/* QUICK PROMPTS */}
              <div className="bg-slate-900 divide-y divide-white/5">
                {agent.prompts.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => goChat(agent.id, prompt)}
                    className="w-full flex items-center gap-2 px-3 py-2 text-left hover:bg-white/5 cursor-pointer group"
                  >
                    <ChevronRight className="w-3 h-3 text-white/30 group-hover:text-white/60 shrink-0" />
                    <span className="text-[11px] text-white/60 group-hover:text-white/90 leading-snug">{prompt}</span>
                  </button>
                ))}
              </div>
            </div>
          ))}

          {/* LINK TO FULL AGENTS PAGE */}
          <button
            type="button"
            onClick={() => { setOpen(false); router.push("/agents/"); }}
            className="w-full rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/40 py-2.5 text-emerald-200 hover:text-white text-xs font-extrabold cursor-pointer transition mt-2"
          >
            🏭 Mở Xưởng 3D &amp; Báo Cáo Ngày →
          </button>
        </div>

        {/* FOOTER */}
        <div className="px-4 py-3 border-t border-white/10 text-[10px] text-white/30 text-center">
          MIMIN ERP · AI Agent System · v2
        </div>
      </div>
    </>
  );
}
