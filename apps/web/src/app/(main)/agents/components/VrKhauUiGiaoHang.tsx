"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Bot,
  Loader2,
  MessageSquare,
  PlayCircle,
  Send,
  Shield,
  Sparkles,
  Users,
  Video,
  Layers,
} from "lucide-react";
import type { Agent3DNode } from "./Agent3DStage";
import { useNhanSu } from "@/lib/data/nhan-su-store";
import { USERS } from "@/lib/users";
import { useSession } from "@/components/session-provider";
import { useLenhCat } from "@/lib/data/lenh-cat-store";
import { usePhanCong } from "@/lib/data/cong-no-store";
import { FactoryWalkthrough3DGame } from "./FactoryWalkthrough3DGame";

interface StationSpec {
  id: string;
  code: string;
  title: string;
  shortTitle: string;
  agentId: string;
  xPct: number;
  yPct: number;
  wPct: number;
  hPct: number;
  sopSteps: string[];
  quickPrompts: string[];
  staffMatcher: RegExp;
  defaultUsers: Array<{ name: string; username: string; role: string }>;
}

const STATIONS_UI_GIAO_HANG: StationSpec[] = [
  {
    id: "khuy-nut",
    code: "TRẠM 01",
    title: "Dãy 3 Máy Khuy Nút (Đơm Khuy · Đóng Nút)",
    shortTitle: "3 Máy Khuy Nút",
    agentId: "minh",
    xPct: 3,
    yPct: 48,
    wPct: 24,
    hPct: 44,
    sopSteps: [
      "Nhận bán thành phẩm pass QC từ Tổ May",
      "Đơm khuy & đóng nút đồng bộ theo màu vải",
      "Chuyển sang bàn phân loại trước khi ủi",
    ],
    quickPrompts: [
      "Có bao nhiêu lệnh đang ở khâu Khuy nút?",
      "Kiểm tra tồn kho nút & chỉ khuy",
    ],
    staffMatcher: /khuy|nút|nut|may|san-xuat|sản xuất/i,
    defaultUsers: [
      { name: "Thợ Khuy Nút 01", username: "khuynut_01", role: "Vận hành máy đơm khuy" },
      { name: "Thợ Khuy Nút 02", username: "khuynut_02", role: "Đóng nút áo POLOMIMIN" },
    ],
  },
  {
    id: "chuan-bi-ui",
    code: "TRẠM 02",
    title: "Khu Chuẩn Bị Trước Khi Ủi (POLOMIMIN)",
    shortTitle: "Chuẩn bị trước ủi",
    agentId: "minh",
    xPct: 2,
    yPct: 16,
    wPct: 24,
    hPct: 30,
    sopSteps: [
      "1. Phân loại hàng theo mã & màu vải",
      "2. Kiểm tra sản phẩm (chỉ thừa, lỗi bẩn)",
      "3. Chuẩn bị thiết bị & nhiệt độ bàn ủi",
    ],
    quickPrompts: [
      "Lệnh nào đang chờ phân loại trước khi ủi?",
      "Báo cáo lỗi phát hiện trước khâu ủi",
    ],
    staffMatcher: /ủi|ui|qc|kiểm|hoàn thiện/i,
    defaultUsers: [
      { name: "NV Phân Loại Ủi", username: "phanloai_ui", role: "Phân loại & QC trước ủi" },
    ],
  },
  {
    id: "ban-ui-hoi",
    code: "TRẠM 03",
    title: "Dãy Bàn Ủi Hơi Công Nghiệp (Thao Tác Ủi)",
    shortTitle: "Dãy Bàn Ủi Hơi",
    agentId: "minh",
    xPct: 27,
    yPct: 14,
    wPct: 24,
    hPct: 44,
    sopSteps: [
      "1. Ủi cổ và nẹp áo chuẩn form",
      "2. Ủi tay áo phẳng không bóng vải",
      "3. Ủi thân áo & đối chiếu số lượng hao hụt",
    ],
    quickPrompts: [
      "Tiến độ khâu Tổ Ủi hôm nay thế nào?",
      "Đối chiếu hao hụt từ Cắt đến Ủi",
    ],
    staffMatcher: /ủi|ui|hoàn thiện|san-xuat/i,
    defaultUsers: [
      { name: "Thợ Ủi 01", username: "to_ui_01", role: "Ủi hơi POLOMIMIN" },
      { name: "Thợ Ủi 02", username: "to_ui_02", role: "Ủi hơi MAN PJ" },
    ],
  },
  {
    id: "ke-sau-ui",
    code: "TRẠM 04",
    title: "Kệ Hàng Sau Ủi (Phân Màu Sẵn Đóng Gói)",
    shortTitle: "Kệ Hàng Sau Ủi",
    agentId: "lan",
    xPct: 28,
    yPct: 60,
    wPct: 22,
    hPct: 34,
    sopSteps: [
      "Xếp chồng theo đúng màu (Be, Navy, Rêu, Đen, Trắng)",
      "Kiểm đếm đủ tỷ lệ size S–XXL trước đóng gói",
      "Chuyển qua Khu Gấp Xếp Đóng Gói nhập kho TP",
    ],
    quickPrompts: [
      "Tổng sản phẩm chờ đóng gói nhập kho?",
      "Kiểm tra tồn kho thành phẩm hiện tại",
    ],
    staffMatcher: /đóng gói|dong-goi|kho|thành phẩm/i,
    defaultUsers: [
      { name: "NV Kệ Thành Phẩm", username: "ke_thanhpham", role: "Phân màu & giao Đóng gói" },
    ],
  },
  {
    id: "giao-hang-gia-cong",
    code: "TRẠM 05",
    title: "Khu Giao Nhận Hàng Gia Công (MAN PJ & POLOMIMIN)",
    shortTitle: "Giao Hàng Gia Công",
    agentId: "ha",
    xPct: 56,
    yPct: 16,
    wPct: 41,
    hPct: 78,
    sopSteps: [
      "Phân khu riêng bao hàng gia công MAN PJ & POLOMIMIN",
      "Kiểm đếm số lượng giao/nhận với xưởng gia công ngoài",
      "Lập phiếu đối soát công nợ gia công (AI Hà kiểm soát)",
    ],
    quickPrompts: [
      "Tổng công nợ gia công ngoài hiện tại?",
      "Danh sách lô hàng gia công đang chờ nhận về",
    ],
    staffMatcher: /kế toán|ke-toan|giao hàng|gia công|kho|quản lý/i,
    defaultUsers: [
      { name: "NV Giao Nhận GC", username: "giaonhan_gc", role: "Kiểm bao hàng MAN PJ & POLOMIMIN" },
      { name: "Kế toán Công nợ", username: "ketoan_gc", role: "Đối soát phiếu & công nợ gia công" },
    ],
  },
];

export function VrKhauUiGiaoHang({
  nodes,
  onOpenChat,
  onOpenConfig,
  onBackToMap,
}: {
  nodes: Agent3DNode[];
  onOpenChat: (agentId: string) => void;
  onOpenConfig: (agentId: string) => void;
  onBackToMap?: () => void;
}) {
  const { list: dsNhanSu } = useNhanSu();
  const { user: currentUser } = useSession();
  const { dsLenhCat } = useLenhCat();
  const { phanCong } = usePhanCong();

  const [activeStationId, setActiveStationId] = useState<string>("ban-ui-hoi");
  const [viewMedia, setViewMedia] = useState<"game3d" | "vr3d" | "video">("game3d");
  const [stationMessages, setStationMessages] = useState<
    Record<string, Array<{ role: "user" | "assistant"; content: string }>>
  >({});
  const [chatInput, setChatInput] = useState("");
  const [chatLoading, setChatLoading] = useState(false);
  const chatEndRef = useRef<HTMLDivElement>(null);

  const activeStation =
    STATIONS_UI_GIAO_HANG.find((s) => s.id === activeStationId) ||
    STATIONS_UI_GIAO_HANG[2];
  const activeNode =
    nodes.find((n) => n.persona.agent_id === activeStation.agentId) || nodes[0];

  // Live ERP telemetry cho riêng Khâu Ủi & Giao Hàng Gia Công
  const liveStats = useMemo(() => {
    const activeLenh = (dsLenhCat || []).filter(
      (lc) => !/hoan/i.test(String(lc.trangThai || ""))
    );
    const lenhKhuyNut = activeLenh.filter((lc) =>
      /khuy|nut|nút/i.test(String(lc.trangThai || ""))
    ).length;
    const lenhUi = activeLenh.filter((lc) =>
      /ui|ủi|hoan/i.test(String(lc.trangThai || ""))
    ).length;
    const loGiaCong = (phanCong || []).filter(
      (pc) => String(pc.trangThai || "") !== "da-thanh-toan"
    ).length;
    return {
      tongLenhDangChay: activeLenh.length,
      lenhKhuyNut,
      lenhUi,
      loGiaCong,
    };
  }, [dsLenhCat, phanCong]);

  // 1 nhân sự = 1 tài khoản user cho từng trạm
  const usersByStation = useMemo(() => {
    const activeStaff = (dsNhanSu || []).filter(
      (nv) => !/nghỉ|nghi|tạm ngưng/i.test(String(nv.trangThai || ""))
    );
    const allUsers = activeStaff.map((nv) => {
      const maKey = String(nv.maNV || "").trim().toUpperCase();
      const acc = USERS.find(
        (u) =>
          (maKey && u.maNV.toUpperCase() === maKey) ||
          (nv.email && u.email.toLowerCase() === nv.email.toLowerCase())
      );
      const email = nv.email || acc?.email || `${(nv.maNV || "user").toLowerCase()}@mimin.vn`;
      const username = acc?.id || nv.taiKhoan || email.split("@")[0];
      const isOnline = Boolean(
        currentUser &&
          ((currentUser.maNV && currentUser.maNV.toUpperCase() === maKey) ||
            (currentUser.email && currentUser.email.toLowerCase() === email.toLowerCase()))
      );
      return {
        id: nv.maNV || username,
        maNV: nv.maNV || acc?.maNV || "",
        name: nv.hoTen || acc?.name || username,
        username,
        email,
        role: nv.viTri || nv.chucVu || acc?.chucVu || nv.boPhan || "Nhân sự",
        searchText: `${nv.boPhan || ""} ${nv.chucVu || ""} ${nv.viTri || ""} ${nv.ghiChu || ""} ${acc?.phongBan || ""} ${acc?.module || ""}`,
        avatar: nv.avatar,
        isOnline,
      };
    });

    const map: Record<string, typeof allUsers> = {};
    for (const st of STATIONS_UI_GIAO_HANG) {
      const matched = allUsers.filter((u) => st.staffMatcher.test(u.searchText)).slice(0, 5);
      map[st.id] =
        matched.length > 0
          ? matched
          : st.defaultUsers.map((d, i) => ({
              id: `${st.id}-u-${i}`,
              maNV: `TK-${i + 1}`,
              name: d.name,
              username: d.username,
              email: `${d.username}@mimin.vn`,
              role: d.role,
              searchText: d.role,
              avatar: undefined,
              isOnline: false,
            }));
    }
    return map;
  }, [dsNhanSu, currentUser]);

  const currentChat = stationMessages[activeStationId] || [];

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [currentChat.length, activeStationId, chatLoading]);

  const sendMessage = async (textOverride?: string) => {
    const text = (textOverride ?? chatInput).trim();
    if (!text || chatLoading) return;
    const prev = stationMessages[activeStation.id] || [];
    const next: Array<{ role: "user" | "assistant"; content: string }> = [
      ...prev,
      { role: "user", content: text },
    ];
    setStationMessages((m) => ({ ...m, [activeStation.id]: next }));
    if (!textOverride) setChatInput("");
    setChatLoading(true);
    try {
      const apiMessages = next.slice(-8).map((msg, idx) =>
        idx === next.slice(-8).length - 1 && msg.role === "user"
          ? {
              role: "user" as const,
              content: `[VR Khâu Ủi & Giao Hàng Gia Công · ${activeStation.title}]: ${msg.content}`,
            }
          : msg
      );
      const res = await fetch("/api/gateway/chat/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          agentId: activeStation.agentId,
          sessionId: `vr-ui-gc-${activeStation.id}`,
          messages: apiMessages,
        }),
      });
      const json = await res.json();
      const reply = json?.reply || json?.content || json?.error || "Không nhận được phản hồi.";
      setStationMessages((m) => ({
        ...m,
        [activeStation.id]: [...next, { role: "assistant", content: String(reply) }],
      }));
    } catch {
      setStationMessages((m) => ({
        ...m,
        [activeStation.id]: [
          ...next,
          { role: "assistant", content: "Lỗi kết nối Gateway AI." },
        ],
      }));
    } finally {
      setChatLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* LIVE STATS BAR + SWITCHER VR 3D vs VIDEO THỰC TẾ */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-black/30 rounded-xl border border-emerald-400/25 px-3 py-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-emerald-500/20 border border-emerald-400/40 px-2.5 py-0.5 text-[11px] font-extrabold text-emerald-200">
            VR THỰC TẾ: KHÂU KHUY NÚT · ỦI &amp; GIAO HÀNG GIA CÔNG
          </span>
          <span className="text-[11px] text-amber-200 font-bold">
            Lệnh SX đang chạy: {liveStats.tongLenhDangChay} · Lô gia công: {liveStats.loGiaCong}
          </span>
        </div>

        <div className="inline-flex flex-wrap rounded-lg bg-black/50 border border-white/15 p-0.5 text-[11px] font-bold">
          <button
            type="button"
            onClick={() => setViewMedia("game3d")}
            className={`px-2.5 py-1 rounded-md flex items-center gap-1 transition cursor-pointer ${
              viewMedia === "game3d"
                ? "bg-emerald-500 text-slate-950"
                : "text-slate-300 hover:text-white"
            }`}
          >
            🎮 Đi bộ 3D như Game
          </button>
          <button
            type="button"
            onClick={() => setViewMedia("vr3d")}
            className={`px-2.5 py-1 rounded-md flex items-center gap-1 transition cursor-pointer ${
              viewMedia === "vr3d"
                ? "bg-cyan-400 text-slate-950"
                : "text-slate-300 hover:text-white"
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            Góc nhìn trên cao (5 Trạm)
          </button>
          <button
            type="button"
            onClick={() => setViewMedia("video")}
            className={`px-2.5 py-1 rounded-md flex items-center gap-1 transition cursor-pointer ${
              viewMedia === "video"
                ? "bg-amber-400 text-slate-950"
                : "text-slate-300 hover:text-white"
            }`}
          >
            <Video className="w-3.5 h-3.5" />
            Video thực tế xưởng
          </button>
        </div>
      </div>

      {/* MAIN GRID: 9 COLS STAGE + 3 COLS DIRECT CHAT & STAFF */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
        <div className="xl:col-span-9 rounded-2xl border border-emerald-400/30 bg-[#070d0b] overflow-hidden flex items-center justify-center p-2 sm:p-3 min-h-[560px] lg:min-h-[680px]">
          {viewMedia === "game3d" ? (
            <FactoryWalkthrough3DGame
              activeStationId={activeStationId}
              onSelectStation={(id) => setActiveStationId(id)}
              onBackToMap={onBackToMap}
            />
          ) : viewMedia === "video" ? (
            <div className="w-full flex flex-col items-center gap-2">
              <video
                src="/company/vr-factory/khau-ui-giao-hang-thuc-te.mp4"
                controls
                playsInline
                className="max-h-[640px] rounded-xl border border-emerald-400/40 shadow-2xl bg-black"
              />
              <span className="text-[11px] text-emerald-200/80">
                Video quay thực tế khu Khuy Nút · Chuẩn bị trước ủi · Thao tác ủi &amp; Khu giao nhận gia công MAN PJ / POLOMIMIN
              </span>
            </div>
          ) : (
            <div className="relative w-full max-w-[1180px] aspect-video rounded-xl overflow-hidden shadow-[0_24px_70px_rgba(0,0,0,0.85)]">
              <img
                src="/company/vr-factory/vr-khau-ui-giao-hang-3d.jpg"
                alt="Mô hình thực tế ảo 3D Khâu Ủi & Giao hàng gia công POLOMIMIN - MAN PJ"
                className="w-full h-full object-cover select-none pointer-events-none"
              />

              {/* 5 INTERACTIVE WORKSTATION HOTSPOTS */}
              {STATIONS_UI_GIAO_HANG.map((st) => {
                const isActive = activeStationId === st.id;
                const node = nodes.find((n) => n.persona.agent_id === st.agentId);
                const staff = usersByStation[st.id] || [];
                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setActiveStationId(st.id)}
                    style={{
                      left: `${st.xPct}%`,
                      top: `${st.yPct}%`,
                      width: `${st.wPct}%`,
                      height: `${st.hPct}%`,
                    }}
                    className={`absolute rounded-xl transition-all duration-300 cursor-pointer p-1.5 flex flex-col justify-between text-left ${
                      isActive
                        ? "border-2 border-amber-300 bg-emerald-400/10 shadow-[inset_0_0_24px_rgba(250,204,21,0.35),0_0_24px_rgba(250,204,21,0.7)] z-20"
                        : "border border-white/25 hover:border-amber-300/90 hover:bg-emerald-400/10 z-10"
                    }`}
                  >
                    <div className="inline-flex items-center gap-1 self-start rounded-full bg-slate-950/85 backdrop-blur-xs border border-amber-300/60 px-2 py-0.5 text-[9px] font-black text-amber-200 shadow">
                      {st.code} · {st.shortTitle}
                    </div>

                    <div className="flex items-center justify-between gap-1">
                      <span className="inline-flex items-center gap-1 rounded-full bg-slate-950/85 border border-lime-400/50 px-1.5 py-0.5 text-[9px] font-bold text-lime-200">
                        <span className="w-1.5 h-1.5 rounded-full bg-lime-400 animate-pulse" />
                        {staff.length} User
                      </span>
                      {node && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-slate-950/90 border border-emerald-400/70 px-1.5 py-0.5 text-[9px] font-extrabold text-emerald-200">
                          {node.persona.avatar && (
                            <img
                              src={node.persona.avatar}
                              alt={node.persona.name}
                              className="w-3.5 h-3.5 rounded-full object-cover border border-emerald-300"
                            />
                          )}
                          QL: {node.persona.name.split(" ")[0]}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* RIGHT PANEL: AI MANAGER + 1-1 USER ACCOUNTS + SOP + DIRECT CHAT */}
        <div className="xl:col-span-3 rounded-2xl border border-emerald-400/25 bg-black/35 p-4 flex flex-col justify-between gap-3">
          {activeNode && (
            <>
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded-full bg-amber-400/20 border border-amber-300/50 px-2.5 py-0.5 text-[10px] font-extrabold text-amber-200">
                    {activeStation.code}
                  </span>
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-300">
                    <Sparkles className="w-3 h-3" /> Đang vận hành
                  </span>
                </div>

                <div className="flex items-center gap-2.5">
                  {activeNode.persona.avatar && (
                    <img
                      src={activeNode.persona.avatar}
                      alt={activeNode.persona.name}
                      className="w-11 h-11 rounded-xl object-cover border-2 border-emerald-400/70 shrink-0"
                    />
                  )}
                  <div className="min-w-0">
                    <h4 className="text-sm font-black text-white leading-tight">
                      {activeStation.title}
                    </h4>
                    <p className="text-[11px] text-emerald-300 font-bold flex items-center gap-1 mt-0.5">
                      <Bot className="w-3.5 h-3.5 shrink-0" />
                      QL vận hành (AI): {activeNode.persona.name}
                    </p>
                  </div>
                </div>

                {/* QUY TRÌNH THAO TÁC CHUẨN TẠI TRẠM */}
                <div className="rounded-xl bg-white/5 border border-white/10 p-2.5 space-y-1">
                  <div className="text-[10px] font-bold uppercase text-emerald-200">
                    Quy trình tại trạm
                  </div>
                  <ul className="space-y-0.5 text-[11px] text-slate-200">
                    {activeStation.sopSteps.map((step) => (
                      <li key={step}>• {step}</li>
                    ))}
                  </ul>
                </div>

                {/* 1 NHÂN SỰ = 1 TÀI KHOẢN USER */}
                <div className="rounded-xl bg-white/5 border border-amber-400/25 p-2.5 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-bold text-amber-200">
                    <span className="flex items-center gap-1">
                      <Users className="w-3.5 h-3.5" />
                      Nhân sự trực trạm ({(usersByStation[activeStation.id] || []).length} user)
                    </span>
                    <span className="text-[9px] text-slate-300">Bấm giao việc</span>
                  </div>
                  <div className="space-y-1 max-h-24 overflow-y-auto">
                    {(usersByStation[activeStation.id] || []).map((u) => (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() =>
                          setChatInput(`Giao việc tại ${activeStation.shortTitle} cho ${u.name} (@${u.username}): `)
                        }
                        className="w-full flex items-center justify-between gap-2 rounded-lg bg-black/40 hover:bg-emerald-500/20 border border-white/10 px-2 py-1 text-left transition cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="text-[11px] font-bold text-white truncate">
                            {u.name}{" "}
                            <span className="font-mono text-[9px] text-amber-300">@{u.username}</span>
                          </div>
                          <div className="text-[9px] text-slate-400 truncate">{u.role}</div>
                        </div>
                        <span className="w-2 h-2 rounded-full bg-lime-400 shrink-0" />
                      </button>
                    ))}
                  </div>
                </div>

                {/* CHAT TRỰC TIẾP VỚI TRẠM */}
                <div className="rounded-xl border border-emerald-400/30 bg-[#031913]/90 p-2.5 flex flex-col gap-2">
                  <div className="flex flex-wrap gap-1">
                    {activeStation.quickPrompts.map((qp) => (
                      <button
                        key={qp}
                        type="button"
                        disabled={chatLoading}
                        onClick={() => sendMessage(qp)}
                        className="rounded-full bg-emerald-500/15 hover:bg-emerald-500/30 border border-emerald-400/35 px-2 py-0.5 text-[10px] text-emerald-100 transition cursor-pointer"
                      >
                        ⚡ {qp}
                      </button>
                    ))}
                  </div>
                  <div className="h-36 overflow-y-auto space-y-1.5 pr-1 text-xs">
                    {currentChat.length === 0 ? (
                      <div className="rounded-lg bg-white/5 p-2 text-[11px] text-slate-300">
                        Chào anh! Em là <strong className="text-emerald-300">{activeNode.persona.name}</strong> phụ trách{" "}
                        <strong className="text-amber-200">{activeStation.shortTitle}</strong>. Anh nhắn trực tiếp tại đây để kiểm tra lệnh cắt, hao hụt hoặc công nợ gia công ạ.
                      </div>
                    ) : (
                      currentChat.map((m, idx) => (
                        <div
                          key={idx}
                          className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}
                        >
                          <div
                            className={`max-w-[92%] rounded-xl px-2.5 py-1.5 text-[11px] whitespace-pre-wrap ${
                              m.role === "user"
                                ? "bg-emerald-500 text-slate-950 font-semibold"
                                : "bg-white/10 text-slate-100 border border-white/10"
                            }`}
                          >
                            {m.content}
                          </div>
                        </div>
                      ))
                    )}
                    {chatLoading && (
                      <div className="flex items-center gap-1.5 text-[11px] text-emerald-300">
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        Đang trích xuất dữ liệu Supabase...
                      </div>
                    )}
                    <div ref={chatEndRef} />
                  </div>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      sendMessage();
                    }}
                    className="flex items-center gap-1.5"
                  >
                    <input
                      type="text"
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                      placeholder={`Nhắn trực tiếp ${activeStation.shortTitle}...`}
                      className="flex-1 min-w-0 rounded-lg border border-emerald-400/35 bg-black/40 px-2.5 py-1.5 text-xs text-white placeholder:text-slate-400 outline-none focus:border-emerald-400"
                    />
                    <button
                      type="submit"
                      disabled={chatLoading || !chatInput.trim()}
                      className="px-2.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-slate-950 font-bold text-xs cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                    </button>
                  </form>
                </div>
              </div>

              <div className="flex items-center gap-2 pt-2 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => onOpenChat(activeNode.persona.agent_id)}
                  className="flex-1 px-2.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-emerald-200 font-bold text-[11px] flex items-center justify-center gap-1 cursor-pointer"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  Chat lớn
                </button>
                <button
                  type="button"
                  onClick={() => onOpenConfig(activeNode.persona.agent_id)}
                  className="px-2.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold text-[11px] flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Shield className="w-3.5 h-3.5" />
                  Hồ sơ
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
