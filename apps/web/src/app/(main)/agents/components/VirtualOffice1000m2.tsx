"use client";

import { useEffect, useState } from "react";
import {
  Compass,
  RotateCcw,
  ZoomIn,
  ZoomOut,
  Play,
  Pause,
  MessageSquare,
  Shield,
  Maximize2,
  Eye,
  Layers,
  Sparkles,
} from "lucide-react";
import type { Agent3DNode } from "./Agent3DStage";

interface VrZoneSpec {
  agentId: string;
  zoneCode: string;
  title: string;
  areaM2: number;
  dimensions: string;
  // Grid placement inside 40m x 25m (1000 m2) floorplan (percentages)
  xPct: number;
  yPct: number;
  wPct: number;
  hPct: number;
  elevationPx: number;
  accent: string;
  glow: string;
  props3D: string[];
  capacity: string;
  realPhoto: string;
  photoPos: string;
}

// Tổng diện tích chính xác: 120 + 340 + 260 + 90 + 110 + 80 = 1.000 m² (40m x 25m)
const VR_ZONES_1000M2: VrZoneSpec[] = [
  {
    agentId: "mavis",
    zoneCode: "KHU A",
    title: "Phòng Điều Phối Trung Tâm",
    areaM2: 120,
    dimensions: "12m × 10m",
    xPct: 2,
    yPct: 4,
    wPct: 28,
    hPct: 42,
    elevationPx: 26,
    accent: "from-emerald-500/35 to-teal-900/80 border-emerald-300/80",
    glow: "shadow-[0_0_32px_rgba(16,185,129,0.55)]",
    props3D: ["🖥️ Bàn chỉ huy 3 màn hình", "📡 Hub Live Sync", "📋 Bảng 10 bước"],
    capacity: "1 Giám đốc · 1 Điều phối AI",
    realPhoto: "/company/vr-factory/xuong-cat-kho-1000m2.jpg",
    photoPos: "center center",
  },
  {
    agentId: "minh",
    zoneCode: "KHU B",
    title: "Xưởng Cắt · May · QC · Ủi",
    areaM2: 340,
    dimensions: "20m × 17m",
    xPct: 32,
    yPct: 4,
    wPct: 42,
    hPct: 58,
    elevationPx: 20,
    accent: "from-cyan-500/30 to-slate-900/80 border-amber-300/80",
    glow: "shadow-[0_0_32px_rgba(250,204,21,0.45)]",
    props3D: ["✂️ Bàn cắt 12m", "🧵 4 Chuyền may", "🔍 Bàn QC & Ủi hơi"],
    capacity: "28 Thợ may · 4 Tổ trưởng",
    realPhoto: "/company/vr-factory/xuong-cat-kho-1000m2.jpg",
    photoPos: "left center",
  },
  {
    agentId: "lan",
    zoneCode: "KHU C",
    title: "Kho Vải · Phụ Liệu · Thành Phẩm",
    areaM2: 260,
    dimensions: "16m × 16.25m",
    xPct: 76,
    yPct: 4,
    wPct: 22,
    hPct: 58,
    elevationPx: 28,
    accent: "from-teal-500/30 to-emerald-950/85 border-teal-300/80",
    glow: "shadow-[0_0_32px_rgba(20,184,166,0.5)]",
    props3D: ["🧶 6 Kệ vải cuộn", "📦 Khu đóng gói Ri", "🏷️ Trạm xuất hàng"],
    capacity: "Sức chứa 18.000 SP & 450 cây vải",
    realPhoto: "/company/vr-factory/xuong-cat-kho-1000m2.jpg",
    photoPos: "right center",
  },
  {
    agentId: "ha",
    zoneCode: "KHU D",
    title: "Phòng Tài Chính & Kế Toán",
    areaM2: 90,
    dimensions: "9m × 10m",
    xPct: 2,
    yPct: 50,
    wPct: 28,
    hPct: 46,
    elevationPx: 22,
    accent: "from-amber-500/25 to-emerald-950/85 border-amber-400/75",
    glow: "shadow-[0_0_28px_rgba(251,191,36,0.4)]",
    props3D: ["💰 Quầy công nợ", "🧾 Máy in VAT", "🧮 Sổ lương khoán"],
    capacity: "2 Kế toán · Kiểm soát thu/chi",
    realPhoto: "/company/vr-factory/xuong-ui-hoan-thien-1000m2.jpg",
    photoPos: "left center",
  },
  {
    agentId: "vy",
    zoneCode: "KHU E",
    title: "Showroom POLOMIMIN & MAN PJ",
    areaM2: 110,
    dimensions: "11m × 10m",
    xPct: 32,
    yPct: 66,
    wPct: 36,
    hPct: 30,
    elevationPx: 24,
    accent: "from-emerald-400/30 to-teal-950/85 border-emerald-300/80",
    glow: "shadow-[0_0_28px_rgba(52,211,153,0.45)]",
    props3D: ["👕 Giá treo mẫu sỉ", "🤝 Bàn tiếp đại lý", "📸 Studio chụp mẫu"],
    capacity: "Showroom trưng bày & Chốt đơn sỉ",
    realPhoto: "/company/vr-factory/xuong-ui-hoan-thien-1000m2.jpg",
    photoPos: "center center",
  },
  {
    agentId: "mimin_help",
    zoneCode: "KHU F",
    title: "Phòng Dữ Liệu & Định Mức BI",
    areaM2: 80,
    dimensions: "8m × 10m",
    xPct: 70,
    yPct: 66,
    wPct: 28,
    hPct: 30,
    elevationPx: 24,
    accent: "from-indigo-500/30 to-slate-900/85 border-indigo-400/75",
    glow: "shadow-[0_0_28px_rgba(129,140,248,0.45)]",
    props3D: ["📊 Server BI", "📐 Bàn định mức vải", "⚡ Màn hình cảnh báo"],
    capacity: "Phân tích hao hụt & Tối ưu chi phí",
    realPhoto: "/company/vr-factory/xuong-ui-hoan-thien-1000m2.jpg",
    photoPos: "right center",
  },
];

export function VirtualOffice1000m2({
  nodes,
  selectedId,
  onSelectAgent,
  onOpenChat,
  onOpenConfig,
}: {
  nodes: Agent3DNode[];
  selectedId: string | null;
  onSelectAgent: (id: string) => void;
  onOpenChat: (id: string) => void;
  onOpenConfig: (id: string) => void;
}) {
  const [tiltX, setTiltX] = useState(52);
  const [rotateZ, setRotateZ] = useState(-24);
  const [zoom, setZoom] = useState(1);
  const [autoTour, setAutoTour] = useState(false);
  const [previewPhoto, setPreviewPhoto] = useState<string | null>(null);

  const activeAgentId = selectedId || "mavis";
  const activeZone =
    VR_ZONES_1000M2.find((z) => z.agentId === activeAgentId) || VR_ZONES_1000M2[0];
  const activeNode =
    nodes.find((n) => n.persona.agent_id === activeAgentId) || nodes[0];

  useEffect(() => {
    if (!autoTour) return;
    const timer = setInterval(() => {
      const idx = VR_ZONES_1000M2.findIndex((z) => z.agentId === activeAgentId);
      const next = VR_ZONES_1000M2[(idx + 1) % VR_ZONES_1000M2.length];
      onSelectAgent(next.agentId);
    }, 3200);
    return () => clearInterval(timer);
  }, [autoTour, activeAgentId, onSelectAgent]);

  const setPreset = (preset: "vr3d" | "top2d" | "isometric") => {
    if (preset === "vr3d") {
      setTiltX(52);
      setRotateZ(-24);
      setZoom(1);
    } else if (preset === "top2d") {
      setTiltX(0);
      setRotateZ(0);
      setZoom(1);
    } else {
      setTiltX(42);
      setRotateZ(22);
      setZoom(1);
    }
  };

  return (
    <div className="rounded-2xl border border-emerald-400/30 bg-gradient-to-br from-[#031A14] via-[#052920] to-[#02120E] p-4 sm:p-5 text-white shadow-xl space-y-4">
      {/* HUD HEADER */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-emerald-500/20 pb-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 px-2.5 py-0.5 text-[11px] font-bold text-emerald-200">
              <Compass className="w-3.5 h-3.5" />
              MÔ HÌNH THỰC TẾ ẢO VR · 1.000 M² (40m × 25m)
            </span>
            <span className="rounded-full bg-cyan-500/20 border border-cyan-400/40 px-2.5 py-0.5 text-[10px] font-bold text-cyan-200">
              6 Khu Chức Năng · Live ERP
            </span>
          </div>
          <p className="text-xs text-emerald-100/70 mt-1">
            Xoay góc nhìn 3D, phóng to/thu nhỏ hoặc bấm vào từng khu vực để vào phòng làm việc của Agent.
          </p>
        </div>

        {/* CAMERA CONTROLS */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setPreset("vr3d")}
            className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-bold flex items-center gap-1 transition cursor-pointer"
          >
            <Eye className="w-3.5 h-3.5 text-emerald-300" />
            VR 3D
          </button>
          <button
            type="button"
            onClick={() => setPreset("isometric")}
            className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-bold flex items-center gap-1 transition cursor-pointer"
          >
            <Layers className="w-3.5 h-3.5 text-cyan-300" />
            Góc chéo
          </button>
          <button
            type="button"
            onClick={() => setPreset("top2d")}
            className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-bold flex items-center gap-1 transition cursor-pointer"
          >
            <Maximize2 className="w-3.5 h-3.5 text-amber-300" />
            Mặt bằng 2D
          </button>
          <button
            type="button"
            onClick={() => setAutoTour((v) => !v)}
            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1 border transition cursor-pointer ${
              autoTour
                ? "bg-emerald-500 text-slate-950 border-emerald-400"
                : "bg-white/10 hover:bg-white/20 text-white border-white/15"
            }`}
          >
            {autoTour ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            {autoTour ? "Dừng tuần ảo" : "Đi tuần ảo"}
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(1.25, +(z + 0.1).toFixed(2)))}
            className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 cursor-pointer"
            title="Phóng to"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.75, +(z - 0.1).toFixed(2)))}
            className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 cursor-pointer"
            title="Thu nhỏ"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setPreset("vr3d")}
            className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 cursor-pointer"
            title="Đặt lại góc nhìn"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* SLIDERS + VR STAGE + INSPECTOR */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
        {/* 3D PERSPECTIVE VIEWPORT */}
        <div className="xl:col-span-8 flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-4 text-[11px] text-emerald-100/80 bg-black/25 rounded-xl px-3 py-2 border border-white/10">
            <label className="flex items-center gap-2">
              <span>Độ nghiêng: {tiltX}°</span>
              <input
                type="range"
                min={0}
                max={65}
                value={tiltX}
                onChange={(e) => setTiltX(Number(e.target.value))}
                className="w-24 accent-emerald-400 cursor-pointer"
              />
            </label>
            <label className="flex items-center gap-2">
              <span>Xoay trục: {rotateZ}°</span>
              <input
                type="range"
                min={-45}
                max={45}
                value={rotateZ}
                onChange={(e) => setRotateZ(Number(e.target.value))}
                className="w-24 accent-cyan-400 cursor-pointer"
              />
            </label>
            <span className="ml-auto font-mono text-[10px] text-emerald-300">
              Tỷ lệ 1:100 · Tổng 1.000 m²
            </span>
          </div>

          <div
            className="relative h-[420px] sm:h-[480px] rounded-2xl border border-emerald-500/25 bg-[radial-gradient(circle_at_center,rgba(16,185,129,0.14),rgba(2,18,14,0.96))] overflow-hidden flex items-center justify-center"
            style={{ perspective: "1200px" }}
          >
            {/* 40m x 25m 3D Floorplate — Sàn Epoxy xanh lá & vạch vàng an toàn chuẩn xưởng POLOMIMIN */}
            <div
              className="relative w-[92%] max-w-[740px] aspect-[40/25] rounded-xl border-2 border-amber-400/80 bg-[#0d6e41] shadow-[0_30px_80px_rgba(0,0,0,0.75)] transition-transform duration-500 ease-out"
              style={{
                transformStyle: "preserve-3d",
                transform: `scale(${zoom}) rotateX(${tiltX}deg) rotateZ(${rotateZ}deg)`,
                backgroundImage:
                  "linear-gradient(to right, rgba(250,204,21,0.18) 1px, transparent 1px), linear-gradient(to bottom, rgba(250,204,21,0.18) 1px, transparent 1px)",
                backgroundSize: "5% 8%",
              }}
            >
              {/* Lối đi vạch vàng an toàn giữa xưởng */}
              <div
                aria-hidden
                className="pointer-events-none absolute inset-x-[3%] top-[63%] h-[2px] bg-amber-300/80 shadow-[0_0_8px_rgba(250,204,21,0.7)]"
              />
              <div
                aria-hidden
                className="pointer-events-none absolute inset-y-[4%] left-[30.5%] w-[2px] bg-amber-300/80 shadow-[0_0_8px_rgba(250,204,21,0.7)]"
              />
              {/* Dimension labels */}
              <div className="absolute -top-6 left-1/2 -translate-x-1/2 text-[10px] font-mono font-bold text-emerald-300 bg-black/50 px-2 py-0.5 rounded">
                ← 40m Chiều ngang →
              </div>
              <div className="absolute top-1/2 -left-10 -translate-y-1/2 -rotate-90 text-[10px] font-mono font-bold text-emerald-300 bg-black/50 px-2 py-0.5 rounded whitespace-nowrap">
                ← 25m Chiều sâu →
              </div>

              {/* 6 Interactive 3D Zones */}
              {VR_ZONES_1000M2.map((zone) => {
                const node = nodes.find((n) => n.persona.agent_id === zone.agentId);
                const isActive = activeAgentId === zone.agentId;
                return (
                  <button
                    key={zone.zoneCode}
                    type="button"
                    onClick={() => onSelectAgent(zone.agentId)}
                    style={{
                      left: `${zone.xPct}%`,
                      top: `${zone.yPct}%`,
                      width: `${zone.wPct}%`,
                      height: `${zone.hPct}%`,
                      transform: isActive
                        ? `translateZ(${zone.elevationPx + 14}px)`
                        : `translateZ(${zone.elevationPx}px)`,
                      transformStyle: "preserve-3d",
                    }}
                    className={`absolute rounded-xl border bg-gradient-to-br p-2 text-left transition-all duration-300 cursor-pointer flex flex-col justify-between overflow-hidden ${
                      zone.accent
                    } ${isActive ? `${zone.glow} ring-2 ring-white` : "opacity-92 hover:opacity-100"}`}
                  >
                    <img
                      src={zone.realPhoto}
                      alt={zone.title}
                      style={{ objectPosition: zone.photoPos }}
                      className="pointer-events-none absolute inset-0 w-full h-full object-cover opacity-25 mix-blend-luminosity"
                    />
                    <div className="relative z-10 flex items-start justify-between gap-1">
                      <span className="rounded bg-black/45 px-1.5 py-0.5 text-[9px] font-extrabold tracking-wide text-emerald-200">
                        {zone.zoneCode} · {zone.areaM2}m²
                      </span>
                      {node && node.pendingTasks > 0 && (
                        <span className="rounded-full bg-amber-400 text-slate-950 px-1.5 py-0.5 text-[9px] font-black">
                          {node.pendingTasks}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 my-auto">
                      {node?.persona.avatar && (
                        <img
                          src={node.persona.avatar}
                          alt={node.persona.name}
                          className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg object-cover border border-white/40 shrink-0"
                        />
                      )}
                      <div className="min-w-0">
                        <div className="text-[10px] sm:text-xs font-black text-white truncate">
                          {node?.persona.name || zone.agentId}
                        </div>
                        <div className="text-[9px] text-emerald-100/80 truncate">
                          {zone.title}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-[9px] text-emerald-200/90 border-t border-white/15 pt-1">
                      <span className="truncate font-bold">{node?.kpiValue || "LIVE"}</span>
                      <span className="font-mono opacity-75">{zone.dimensions}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* RIGHT INSPECTOR FOR SELECTED VR ZONE */}
        <div className="xl:col-span-4 rounded-2xl border border-emerald-400/25 bg-black/30 p-4 flex flex-col justify-between gap-3">
          {activeNode && (
            <>
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded-full bg-emerald-500/20 border border-emerald-400/40 px-2.5 py-0.5 text-[11px] font-extrabold text-emerald-200">
                    {activeZone.zoneCode} · {activeZone.areaM2} m² ({activeZone.dimensions})
                  </span>
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-300">
                    <Sparkles className="w-3.5 h-3.5" /> Trực tuyến
                  </span>
                </div>

                <div className="flex items-center gap-3">
                  {activeNode.persona.avatar ? (
                    <img
                      src={activeNode.persona.avatar}
                      alt={activeNode.persona.name}
                      className="w-14 h-14 rounded-2xl object-cover border-2 border-emerald-400/60 shadow-lg"
                    />
                  ) : null}
                  <div>
                    <h4 className="text-base font-black text-white">{activeNode.persona.name}</h4>
                    <p className="text-xs text-emerald-200/80">{activeZone.title}</p>
                    <p className="text-[11px] text-slate-300 mt-0.5">{activeZone.capacity}</p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-xl bg-white/5 border border-white/10 p-2.5">
                    <div className="text-[10px] text-slate-400">Chỉ số Live ERP</div>
                    <div className="font-black text-emerald-300 mt-0.5">{activeNode.kpiValue}</div>
                    <div className="text-[10px] text-slate-400">{activeNode.kpiLabel}</div>
                  </div>
                  <div className="rounded-xl bg-white/5 border border-white/10 p-2.5">
                    <div className="text-[10px] text-slate-400">Tác vụ hôm nay</div>
                    <div className="font-black text-amber-300 mt-0.5">
                      {activeNode.pendingTasks} việc chờ
                    </div>
                    <div className="text-[10px] text-slate-400">
                      {activeNode.callsToday} lượt gọi AI
                    </div>
                  </div>
                </div>

                {/* ẢNH THỰC TẾ XƯỞNG 1.000M² */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-bold text-emerald-200/90">
                    <span>Ảnh thực tế xưởng POLOMIMIN · MAN PJ (1.000m²):</span>
                    <button
                      type="button"
                      onClick={() => setPreviewPhoto(activeZone.realPhoto)}
                      className="text-[10px] text-amber-300 hover:underline cursor-pointer"
                    >
                      Phóng to ↗
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setPreviewPhoto("/company/vr-factory/xuong-cat-kho-1000m2.jpg")}
                      className="group relative h-20 rounded-xl overflow-hidden border border-white/20 hover:border-amber-300 transition cursor-pointer"
                    >
                      <img
                        src="/company/vr-factory/xuong-cat-kho-1000m2.jpg"
                        alt="Khu vực cắt vải & Kho thành phẩm POLOMIMIN"
                        className="w-full h-full object-cover group-hover:scale-105 transition"
                      />
                      <span className="absolute inset-x-0 bottom-0 bg-black/65 px-1.5 py-0.5 text-[9px] font-bold text-white truncate">
                        Khu Cắt &amp; Kho 1.000m²
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewPhoto("/company/vr-factory/xuong-ui-hoan-thien-1000m2.jpg")}
                      className="group relative h-20 rounded-xl overflow-hidden border border-white/20 hover:border-amber-300 transition cursor-pointer"
                    >
                      <img
                        src="/company/vr-factory/xuong-ui-hoan-thien-1000m2.jpg"
                        alt="Khu vực Ủi & Hoàn thiện POLOMIMIN"
                        className="w-full h-full object-cover group-hover:scale-105 transition"
                      />
                      <span className="absolute inset-x-0 bottom-0 bg-black/65 px-1.5 py-0.5 text-[9px] font-bold text-white truncate">
                        Khu Ủi &amp; Hoàn thiện
                      </span>
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold text-emerald-200/90">
                    Trang thiết bị trong khu {activeZone.areaM2}m²:
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {activeZone.props3D.map((prop) => (
                      <span
                        key={prop}
                        className="rounded-lg bg-white/10 border border-white/10 px-2.5 py-1 text-[11px] text-slate-100"
                      >
                        {prop}
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 pt-2 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => onOpenChat(activeNode.persona.agent_id)}
                  className="flex-1 px-3 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer"
                >
                  <MessageSquare className="w-4 h-4" />
                  Vào phòng Chat {activeNode.persona.name}
                </button>
                <button
                  type="button"
                  onClick={() => onOpenConfig(activeNode.persona.agent_id)}
                  className="px-3 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold text-xs flex items-center gap-1.5 transition cursor-pointer"
                >
                  <Shield className="w-4 h-4" />
                  Hồ sơ
                </button>
              </div>
            </>
          )}
        </div>
      </div>
      {/* LIGHTBOX PHÓNG TO ẢNH XƯỞNG 1.000M² */}
      {previewPhoto && (
        <div
          onClick={() => setPreviewPhoto(null)}
          className="fixed inset-0 z-[120] bg-black/85 backdrop-blur-sm flex items-center justify-center p-4 cursor-zoom-out"
        >
          <img
            src={previewPhoto}
            alt="Ảnh thực tế nhà xưởng 1.000m² POLOMIMIN & MAN PJ"
            className="max-w-full max-h-[90vh] rounded-2xl border-2 border-emerald-400/60 shadow-2xl object-contain"
          />
        </div>
      )}
    </div>
  );
}
