"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Cpu,
  MessageSquare,
  Sparkles,
  Send,
  Loader2,
  Shield,
  Zap,
  Monitor,
  Building2,
  Scissors,
  ExternalLink,
} from "lucide-react";

function extractLenhCatCodes(text: string): string[] {
  const matches = text.match(/\bLC-\d{4}-\d+\b/gi) || [];
  return Array.from(new Set(matches.map((m) => m.toUpperCase())));
}
import type { AgentPersona } from "@/lib/agent-personas";
import { VirtualOffice1000m2 } from "./VirtualOffice1000m2";

export interface Agent3DNode {
  persona: AgentPersona;
  kpiValue: string;
  kpiLabel: string;
  pendingTasks: number;
  callsToday: number;
}

interface OfficeRoomMeta {
  roomCode: string;
  roomName: string;
  deskItems: string[];
  screenTitle: string;
  wallColor: string;
  deskColor: string;
  accentRing: string;
  glow: string;
  badge: string;
}

const OFFICE_ROOMS: Record<string, OfficeRoomMeta> = {
  mavis: {
    roomCode: "P.01",
    roomName: "Phòng Điều Phối Trung Tâm",
    deskItems: ["🧭 Bảng điều phối", "📡 Live ERP Hub", "📋 Giao việc"],
    screenTitle: "ORCHESTRATOR MONITOR",
    wallColor: "from-[#06382B] via-[#084435] to-[#04231B]",
    deskColor: "from-[#0A4F3C]/90 to-[#04231B]/95",
    accentRing: "border-emerald-400/50",
    glow: "shadow-[0_0_38px_rgba(16,185,129,0.35)]",
    badge: "bg-emerald-500/25 text-emerald-200 border-emerald-400/40",
  },
  minh: {
    roomCode: "P.02",
    roomName: "Phòng Sản Xuất & QC",
    deskItems: ["✂️ Rập & Định mức", "🧵 Tiến độ chuyền", "🔍 Kiểm lỗi QC"],
    screenTitle: "PRODUCTION & QC",
    wallColor: "from-[#06382B] via-[#074236] to-[#04241C]",
    deskColor: "from-[#094A39]/90 to-[#04231B]/95",
    accentRing: "border-emerald-400/45",
    glow: "shadow-[0_0_28px_rgba(16,185,129,0.3)]",
    badge: "bg-emerald-500/20 text-emerald-200 border-emerald-400/40",
  },
  lan: {
    roomCode: "P.03",
    roomName: "Phòng Kho Vải & Bán Hàng",
    deskItems: ["🧶 Cây vải tồn kho", "📦 Nhập / Xuất", "🏷️ Bảng màu PTN"],
    screenTitle: "INVENTORY LIVE",
    wallColor: "from-[#06382B] via-[#074236] to-[#04241C]",
    deskColor: "from-[#094A39]/90 to-[#04231B]/95",
    accentRing: "border-emerald-400/45",
    glow: "shadow-[0_0_28px_rgba(16,185,129,0.3)]",
    badge: "bg-emerald-500/20 text-emerald-200 border-emerald-400/40",
  },
  ha: {
    roomCode: "P.04",
    roomName: "Phòng Tài Chính & Kế Toán",
    deskItems: ["💰 Sổ công nợ", "🧾 Phiếu chi / VAT", "🧮 Bảng lương"],
    screenTitle: "FINANCE & DEBT",
    wallColor: "from-[#06382B] via-[#074236] to-[#04241C]",
    deskColor: "from-[#094A39]/90 to-[#04231B]/95",
    accentRing: "border-emerald-400/45",
    glow: "shadow-[0_0_28px_rgba(16,185,129,0.3)]",
    badge: "bg-emerald-500/20 text-emerald-200 border-emerald-400/40",
  },
  vy: {
    roomCode: "P.05",
    roomName: "Phòng Tư Vấn & CSKH",
    deskItems: ["🎧 Tai nghe CSKH", "👕 Mẫu POLOMIMIN", "🤝 Hồ sơ Sỉ/OEM"],
    screenTitle: "CUSTOMER CARE",
    wallColor: "from-[#06382B] via-[#074236] to-[#04241C]",
    deskColor: "from-[#094A39]/90 to-[#04231B]/95",
    accentRing: "border-emerald-400/45",
    glow: "shadow-[0_0_28px_rgba(16,185,129,0.3)]",
    badge: "bg-emerald-500/20 text-emerald-200 border-emerald-400/40",
  },
  "mimin-help": {
    roomCode: "P.06",
    roomName: "Phòng Phân Tích Dữ Liệu BI",
    deskItems: ["📊 Biểu đồ xu hướng", "📐 Tối ưu định mức", "🧠 Reasoner"],
    screenTitle: "BI ANALYTICS",
    wallColor: "from-[#06382B] via-[#074236] to-[#04241C]",
    deskColor: "from-[#094A39]/90 to-[#04231B]/95",
    accentRing: "border-emerald-400/45",
    glow: "shadow-[0_0_28px_rgba(16,185,129,0.3)]",
    badge: "bg-emerald-500/20 text-emerald-200 border-emerald-400/40",
  },
};

export function Agent3DStage({
  nodes,
  onSelectChat,
  onSelectConfig,
  onAfterOrchestrate,
}: {
  nodes: Agent3DNode[];
  onSelectChat: (persona: AgentPersona) => void;
  onSelectConfig: (persona: AgentPersona) => void;
  onAfterOrchestrate?: () => void;
}) {
  const [tilt, setTilt] = useState({ x: 0, y: 0 });
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [officeViewMode, setOfficeViewMode] = useState<"both" | "vr1000" | "rooms">("vr1000");
  const [quickQuery, setQuickQuery] = useState("");
  const [asking, setAsking] = useState(false);
  const [orchAnswer, setOrchAnswer] = useState<{
    routed: string[];
    reply: string;
    moneyId?: string;
  } | null>(null);

  const mavisNode = nodes.find((n) => n.persona.agent_id === "mavis");
  const specialistNodes = nodes.filter((n) => n.persona.agent_id !== "mavis");

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (officeViewMode === "vr1000") return;
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({ x: -ny * 5, y: nx * 7 });
  };

  const handleOrchestrate = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = quickQuery.trim();
    if (!q || asking) return;
    setAsking(true);
    try {
      const res = await fetch("/api/orchestrator/route/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: q, sessionId: `office-3d-${Date.now()}` }),
      });
      const json = await res.json();
      if (json.ok) {
        const routed: string[] = Array.isArray(json.classification?.target_agents)
          ? json.classification.target_agents
          : ["mavis"];
        setOrchAnswer({
          routed,
          reply: String(json.reply || ""),
          moneyId: json.money_request?.id,
        });
        if (routed[0]) setHoveredId(routed[0]);
        onAfterOrchestrate?.();
      } else {
        setOrchAnswer({
          routed: ["mavis"],
          reply: `Lỗi điều phối: ${json.error || "Không kết nối được Gateway"}`,
        });
      }
    } catch {
      setOrchAnswer({
        routed: ["mavis"],
        reply: "Không kết nối được /api/orchestrator/route/.",
      });
    } finally {
      setAsking(false);
    }
  };

  return (
    <div
      onMouseMove={handleMouseMove}
      onMouseLeave={() => setTilt({ x: 0, y: 0 })}
      className="relative rounded-3xl overflow-hidden border border-emerald-500/35 bg-gradient-to-br from-[#041F18] via-[#062E24] to-[#083D30] text-white shadow-2xl p-5 md:p-7"
      style={{ perspective: "1500px" }}
    >
      {/* 3D Office Floor Tiles */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 bottom-0 h-80 opacity-25"
        style={{
          backgroundImage:
            "linear-gradient(to right, rgba(148,163,184,0.35) 1px, transparent 1px), linear-gradient(to bottom, rgba(56,189,248,0.28) 1px, transparent 1px)",
          backgroundSize: "48px 48px",
          transform: "perspective(560px) rotateX(62deg) scale(1.35)",
          transformOrigin: "bottom center",
          maskImage: "linear-gradient(to top, black 35%, transparent 100%)",
          WebkitMaskImage: "linear-gradient(to top, black 35%, transparent 100%)",
        }}
      />

      {/* Ambient Office Lighting */}
      <div
        aria-hidden
        className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-[560px] h-[240px] rounded-full bg-indigo-500/20 blur-3xl"
      />

      {/* Office Header */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-3 mb-5">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-500/20 border border-indigo-400/40 text-indigo-200 text-[11px] font-bold tracking-wide">
            <Building2 className="w-3.5 h-3.5 text-cyan-300" /> VĂN PHÒNG LÀM VIỆC 3D · 6 PHÒNG BAN AI
          </span>
          <span className="text-xs text-slate-300/80 hidden sm:inline">
            Mỗi Agent có phòng &amp; bàn làm việc riêng · Bấm vào phòng để giao việc
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl bg-black/35 border border-white/15 p-0.5 text-[11px] font-bold">
            <button
              type="button"
              onClick={() => setOfficeViewMode("both")}
              className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                officeViewMode === "both" ? "bg-emerald-500 text-slate-950" : "text-slate-300 hover:text-white"
              }`}
            >
              ⚡ VR 1.000m² + Phòng
            </button>
            <button
              type="button"
              onClick={() => setOfficeViewMode("vr1000")}
              className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                officeViewMode === "vr1000" ? "bg-emerald-500 text-slate-950" : "text-slate-300 hover:text-white"
              }`}
            >
              🌐 Chỉ VR 1.000m²
            </button>
            <button
              type="button"
              onClick={() => setOfficeViewMode("rooms")}
              className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                officeViewMode === "rooms" ? "bg-emerald-500 text-slate-950" : "text-slate-300 hover:text-white"
              }`}
            >
              🏢 6 Phòng ban
            </button>
          </div>
          <div className="flex items-center gap-2 text-[11px] font-mono text-emerald-300">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
            6/6 PHÒNG ĐANG LÀM VIỆC
          </div>
        </div>
      </div>

      {/* MÔ HÌNH THỰC TẾ ẢO VR 1.000M² + DOCK 6 AI AGENT */}
      {(officeViewMode === "both" || officeViewMode === "vr1000") && (
        <div className="relative z-10 space-y-4 mb-4">
          <VirtualOffice1000m2
            nodes={nodes}
            selectedId={hoveredId}
            onSelectAgent={(id) => setHoveredId(id)}
            onOpenChat={(id) => {
              const found = nodes.find((n) => n.persona.agent_id === id);
              if (found) onSelectChat(found.persona);
            }}
            onOpenConfig={(id) => {
              const found = nodes.find((n) => n.persona.agent_id === id);
              if (found) onSelectConfig(found.persona);
            }}
          />

          {/* THANH DOCK 6 AI AGENT TRỰC TUYẾN (PHONG CÁCH AI TOWN / SPATIAL OS) */}
          <div className="rounded-2xl border border-emerald-400/25 bg-black/40 backdrop-blur-md p-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="text-[11px] font-extrabold text-emerald-200 px-2 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-amber-300" />
              Đội ngũ 6 AI Agent vận hành:
            </div>
            <div className="flex flex-wrap items-center gap-2 flex-1 justify-end">
              {nodes.map((node) => {
                const isSel = hoveredId === node.persona.agent_id;
                return (
                  <button
                    key={node.persona.agent_id}
                    type="button"
                    onClick={() => onSelectChat(node.persona)}
                    className={`group flex items-center gap-2 rounded-xl border px-2.5 py-1.5 text-left transition cursor-pointer ${
                      isSel
                        ? "bg-emerald-500/25 border-amber-300 shadow-[0_0_16px_rgba(16,185,129,0.4)]"
                        : "bg-white/5 hover:bg-emerald-500/20 border-white/10 hover:border-emerald-400/50"
                    }`}
                  >
                    <div className="relative shrink-0">
                      <img
                        src={node.persona.avatar}
                        alt={node.persona.name}
                        className="w-8 h-8 rounded-full object-cover border border-emerald-300/70"
                      />
                      <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-lime-400 border-2 border-slate-950" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-[11px] font-black text-white leading-tight truncate max-w-[120px]">
                        {node.persona.name}
                      </div>
                      <div className="text-[9px] text-emerald-300 font-bold truncate">
                        {node.kpiValue} · {node.kpiLabel}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* 3D Office Scene */}
      {officeViewMode !== "vr1000" && (
      <div
        className="relative z-10 transition-transform duration-300 ease-out space-y-5"
        style={{
          transformStyle: "preserve-3d",
          transform: `rotateX(${tilt.x}deg) rotateY(${tilt.y}deg)`,
        }}
      >
        {/* P.01: EXECUTIVE ORCHESTRATOR OFFICE (MAVIS) */}
        {mavisNode && (
          <div className="flex flex-col items-center">
            <div
              onMouseEnter={() => setHoveredId("mavis")}
              onMouseLeave={() => setHoveredId(null)}
              className={`relative w-full rounded-3xl border ${OFFICE_ROOMS.mavis.accentRing} bg-gradient-to-b ${OFFICE_ROOMS.mavis.wallColor} backdrop-blur-xl overflow-hidden ${OFFICE_ROOMS.mavis.glow} transition-transform duration-300`}
              style={{ transform: "translateZ(30px)" }}
            >
              {/* Glass Room Nameplate Bar */}
              <div className="px-4 py-2 bg-white/5 border-b border-white/10 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded-md bg-emerald-600 text-white font-mono text-[10px] font-black">
                    {OFFICE_ROOMS.mavis.roomCode}
                  </span>
                  <span className="text-xs font-extrabold tracking-wide text-emerald-100 uppercase">
                    {OFFICE_ROOMS.mavis.roomName}
                  </span>
                </div>
                <div className="flex items-center gap-2 text-[10px] font-mono text-slate-300">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
                    ● Đang trực điều phối
                  </span>
                  <span>{mavisNode.persona.model}</span>
                </div>
              </div>

              <div className="p-4 sm:p-5 grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
                {/* Left: Character at Executive Desk */}
                <div className="lg:col-span-5 flex items-center gap-4">
                  <div className="relative shrink-0">
                    <div className="w-28 h-32 rounded-2xl overflow-hidden border-2 border-emerald-300/60 bg-gradient-to-b from-[#0B523F] to-[#031B14] shadow-[0_14px_28px_rgba(0,0,0,0.55)]">
                      <img
                        src={mavisNode.persona.avatar}
                        alt={mavisNode.persona.name}
                        className="w-full h-full object-cover object-top"
                        style={{
                          maskImage: "linear-gradient(to bottom, black 82%, transparent 100%)",
                          WebkitMaskImage: "linear-gradient(to bottom, black 82%, transparent 100%)",
                        }}
                      />
                    </div>
                    {/* Mini 3D Desk Edge */}
                    <div className="mt-1.5 h-2 rounded-full bg-gradient-to-r from-emerald-400/60 via-teal-300/60 to-emerald-400/60 blur-[1px]" />
                  </div>

                  <div className="min-w-0 space-y-1.5">
                    <h2 className="text-lg font-black text-white flex items-center gap-2">
                      {mavisNode.persona.name}
                      <Sparkles className="w-4 h-4 text-amber-300" />
                    </h2>
                    <p className="text-xs text-slate-300">{mavisNode.persona.role_title}</p>
                    <div className="flex flex-wrap gap-1 pt-0.5">
                      {OFFICE_ROOMS.mavis.deskItems.map((item) => (
                        <span
                          key={item}
                          className="text-[10px] px-2 py-0.5 rounded-md bg-white/10 border border-white/10 text-slate-200"
                        >
                          {item}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Right: Live Desk Monitor + Ask Mavis Console */}
                <div className="lg:col-span-7 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-slate-950/70 border border-white/10 px-3.5 py-2.5">
                    <div className="flex items-center gap-2.5">
                      <Monitor className="w-4 h-4 text-cyan-300 shrink-0" />
                      <div>
                        <div className="text-[10px] font-mono text-cyan-300">
                          {OFFICE_ROOMS.mavis.screenTitle}
                        </div>
                        <div className="text-xs font-bold text-white">
                          {mavisNode.kpiValue} · {mavisNode.kpiLabel}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onSelectConfig(mavisNode.persona)}
                        className="px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Shield className="w-3.5 h-3.5" /> Hồ sơ
                      </button>
                      <button
                        type="button"
                        onClick={() => onSelectChat(mavisNode.persona)}
                        className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-bold inline-flex items-center gap-1 cursor-pointer shadow-md"
                      >
                        <MessageSquare className="w-3.5 h-3.5" /> Vào phòng chat
                      </button>
                    </div>
                  </div>

                  <form onSubmit={handleOrchestrate} className="flex items-center gap-2">
                    <div className="relative flex-1">
                      <Zap className="w-3.5 h-3.5 text-amber-300 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={quickQuery}
                        onChange={(e) => setQuickQuery(e.target.value)}
                        placeholder="Giao việc / hỏi nhanh Mavis tại bàn điều phối..."
                        className="w-full rounded-xl bg-slate-950/80 border border-white/15 pl-8 pr-3 py-2 text-xs text-white placeholder:text-slate-400 focus:border-cyan-400 focus:outline-none"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={asking}
                      className="px-3.5 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-black text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 shrink-0"
                    >
                      {asking ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Send className="w-3.5 h-3.5" />
                      )}
                      <span>Điều phối</span>
                    </button>
                  </form>

                  {orchAnswer && (
                    <div className="rounded-2xl bg-slate-950/85 border border-cyan-400/35 p-3 text-xs space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-cyan-300">
                          Mavis đã chuyển xuống phòng → {orchAnswer.routed.join(" + ")}
                          {orchAnswer.moneyId ? ` · 💰 Lệnh ${orchAnswer.moneyId}` : ""}
                        </span>
                        <button
                          type="button"
                          onClick={() => setOrchAnswer(null)}
                          className="text-[11px] text-slate-400 hover:text-white cursor-pointer"
                        >
                          Đóng
                        </button>
                      </div>
                      <div className="text-slate-200 whitespace-pre-line max-h-40 overflow-y-auto leading-relaxed">
                        {orchAnswer.reply}
                      </div>
                      {extractLenhCatCodes(orchAnswer.reply).length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-1.5 border-t border-white/10">
                          {extractLenhCatCodes(orchAnswer.reply).map((code) => (
                            <Link
                              key={code}
                              href={`/lenh-cat/?id=${encodeURIComponent(code)}`}
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white px-2.5 py-1 text-[11px] font-bold transition"
                            >
                              <Scissors className="w-3 h-3" />
                              <span>Đi tới {code}</span>
                              <ExternalLink className="w-2.5 h-2.5 opacity-80" />
                            </Link>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* 5 DEPARTMENT OFFICE CUBICLES (P.02 -> P.06) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
          {specialistNodes.map((node) => {
            const id = node.persona.agent_id;
            const room = OFFICE_ROOMS[id] || OFFICE_ROOMS.minh;
            const isHighlighted =
              hoveredId === id || (orchAnswer?.routed?.includes(id) ?? false);
            return (
              <div
                key={id}
                onMouseEnter={() => setHoveredId(id)}
                onMouseLeave={() => setHoveredId(null)}
                onClick={() => onSelectChat(node.persona)}
                className={`group relative rounded-2xl border ${room.accentRing} bg-gradient-to-b ${room.wallColor} backdrop-blur-md overflow-hidden transition-all duration-300 cursor-pointer flex flex-col justify-between ${
                  isHighlighted ? `${room.glow} -translate-y-2 scale-[1.02]` : "hover:-translate-y-1.5"
                }`}
                style={{
                  transform: isHighlighted ? "translateZ(26px) translateY(-6px)" : "translateZ(12px)",
                }}
              >
                {/* Room Door / Glass Header */}
                <div className="px-3 py-2 bg-white/5 border-b border-white/10 flex items-center justify-between gap-1.5">
                  <span className="font-mono text-[10px] font-black px-1.5 py-0.5 rounded bg-white/15 text-white">
                    {room.roomCode}
                  </span>
                  <span className="text-[10px] font-bold text-slate-200 truncate flex-1">
                    {room.roomName}
                  </span>
                  <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" title="Đang làm việc" />
                </div>

                {/* Workstation Scene */}
                <div className="p-3 space-y-2.5">
                  {/* Agent Avatar at Desk */}
                  <div className="relative flex items-end justify-center">
                    <div className="w-full h-36 rounded-2xl overflow-hidden border border-emerald-400/30 bg-gradient-to-b from-[#0C5A45]/60 to-[#031B14] shadow-[0_12px_22px_rgba(0,0,0,0.45)]">
                      <img
                        src={node.persona.avatar}
                        alt={node.persona.name}
                        className="w-full h-full object-cover object-top group-hover:scale-105 transition-transform duration-300"
                        style={{
                          maskImage: "linear-gradient(to bottom, black 80%, transparent 100%)",
                          WebkitMaskImage: "linear-gradient(to bottom, black 80%, transparent 100%)",
                        }}
                      />
                    </div>
                    {node.pendingTasks > 0 && (
                      <span className="absolute top-2 right-2 px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[9px] font-black shadow">
                        {node.pendingTasks} việc
                      </span>
                    )}
                  </div>

                  {/* Name & Model */}
                  <div className="text-center">
                    <div className="font-black text-sm text-white">{node.persona.name}</div>
                    <div className="text-[10px] text-slate-300/90 line-clamp-1">
                      {node.persona.role_title}
                    </div>
                  </div>

                  {/* 3D Desk Surface + Glowing Computer Monitor */}
                  <div
                    className={`rounded-xl border border-white/15 bg-gradient-to-b ${room.deskColor} p-2.5 space-y-1.5 shadow-inner`}
                  >
                    <div className="flex items-center justify-between text-[9px] font-mono text-cyan-300">
                      <span className="inline-flex items-center gap-1">
                        <Monitor className="w-3 h-3" /> {room.screenTitle}
                      </span>
                      <span className="text-slate-300 flex items-center gap-0.5">
                        <Cpu className="w-2.5 h-2.5" /> {node.persona.model.replace("deepseek-", "")}
                      </span>
                    </div>
                    <div className="rounded-lg bg-slate-950/75 border border-white/10 px-2 py-1.5 text-center">
                      <div className="text-xs font-black text-white">{node.kpiValue}</div>
                      <div className="text-[9px] text-slate-400 truncate">{node.kpiLabel}</div>
                    </div>
                    {/* Desk Props */}
                    <div className="flex flex-wrap gap-1 justify-center pt-0.5">
                      {room.deskItems.slice(0, 2).map((item) => (
                        <span
                          key={item}
                          className="text-[9px] px-1.5 py-0.5 rounded bg-white/5 text-slate-300 truncate max-w-full"
                        >
                          {item}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Room Actions */}
                <div className="px-3 pb-3 flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectConfig(node.persona);
                    }}
                    className="flex-1 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-bold text-slate-200 cursor-pointer"
                  >
                    Cấu hình
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectChat(node.persona);
                    }}
                    className="flex-1 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-[11px] font-bold text-white cursor-pointer"
                  >
                    Vào phòng
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
      )}
    </div>
  );
}
