"use client";

import { useEffect, useMemo, useRef, useState } from "react";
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
  Send,
  Loader2,
  Users,
  Bot,
} from "lucide-react";
import type { Agent3DNode } from "./Agent3DStage";
import { useNhanSu } from "@/lib/data/nhan-su-store";

interface VrZoneSpec {
  id: string;
  agentId: string;
  zoneCode: string;
  title: string;
  shortLabel: string;
  areaM2: number;
  // Exact blueprint coordinates (%)
  xPct: number;
  yPct: number;
  wPct: number;
  hPct: number;
  elevationPx: number;
  props3D: string[];
  capacity: string;
  realPhoto: string;
  photoPos: string;
  quickPrompts: string[];
  staffMatcher: RegExp;
  defaultRoles: Array<{ name: string; role: string }>;
  kind:
    | "cutting"
    | "fabric"
    | "prep"
    | "design"
    | "packing"
    | "ironing"
    | "erp"
    | "showroom"
    | "outsourcing";
}

// 9 khu vực khớp 100% sơ đồ mặt bằng thực tế công ty — Tổng diện tích: 1.000 m²
// 240 + 130 + 110 + 80 + 120 + 100 + 60 + 60 + 100 = 1.000 m²
const VR_ZONES_1000M2: VrZoneSpec[] = [
  {
    id: "khau-cat",
    agentId: "minh",
    zoneCode: "KHU 01",
    title: "Khu vực Khâu Cắt (POLOMIMIN & MAN PJ)",
    shortLabel: "Khu vực khâu cắt",
    areaM2: 240,
    xPct: 1,
    yPct: 1.5,
    wPct: 44,
    hPct: 52.5,
    elevationPx: 18,
    props3D: ["✂️ Bàn cắt POLOMIMIN", "✂️ Bàn cắt MAN PJ", "📏 Máy trải vải & Cắt đầu bàn"],
    capacity: "2 bàn cắt công nghiệp khổ lớn · Vạch vàng an toàn",
    realPhoto: "/company/vr-factory/xuong-cat-kho-1000m2.jpg",
    photoPos: "left center",
    quickPrompts: ["Báo cáo lệnh cắt chưa hoàn thành", "Tiến độ bàn cắt POLOMIMIN & MAN PJ"],
    staffMatcher: /cắt|cat|may|chuyền|san-xuat|sản xuất/i,
    defaultRoles: [
      { name: "Tổ trưởng Cắt", role: "Trải vải & Cắt POLOMIMIN" },
      { name: "Thợ cắt 02", role: "Bàn cắt MAN PJ" },
    ],
    kind: "cutting",
  },
  {
    id: "kho-vai",
    agentId: "lan",
    zoneCode: "KHU 02",
    title: "Khu vực Kho Vải (3 Dãy Kệ)",
    shortLabel: "Khu vực kho vải",
    areaM2: 130,
    xPct: 45.5,
    yPct: 1.5,
    wPct: 24,
    hPct: 34.5,
    elevationPx: 24,
    props3D: ["🧶 3 Dãy kệ vải cuộn PTN", "📦 Phân khu vải mộc & thành phẩm", "🏷️ Tem lô nhuộm"],
    capacity: "3 dãy kệ 24 tầng lưu trữ cây vải chuẩn màu",
    realPhoto: "/company/vr-factory/xuong-cat-kho-1000m2.jpg",
    photoPos: "right center",
    quickPrompts: ["Vải nào đang tồn kho thấp?", "Tổng quan kho vải hiện tại"],
    staffMatcher: /kho|vải|vai|nhuộm|dệt/i,
    defaultRoles: [
      { name: "Thủ kho Vải", role: "Kiểm cây vải & màu PTN" },
    ],
    kind: "fabric",
  },
  {
    id: "soan-npl",
    agentId: "lan",
    zoneCode: "KHU 03",
    title: "Khu vực Soạn Nguyên Phụ Liệu",
    shortLabel: "Khu soạn nguyên phụ liệu",
    areaM2: 110,
    xPct: 45.5,
    yPct: 36.5,
    wPct: 53.5,
    hPct: 17.5,
    elevationPx: 16,
    props3D: ["🧵 Kệ chỉ, bo cổ, nút, nhãn mác", "📋 Ô soạn NPL theo Lệnh cắt", "🚚 Lối cấp hàng ra chuyền"],
    capacity: "Cấp phát NPL đồng bộ theo từng Lệnh cắt",
    realPhoto: "/company/vr-factory/xuong-cat-kho-1000m2.jpg",
    photoPos: "center center",
    quickPrompts: ["Phụ liệu nào cần đặt thêm?", "Kiểm tra NPL cho lệnh đang chạy"],
    staffMatcher: /phụ liệu|npl|soạn|cấp phát/i,
    defaultRoles: [
      { name: "NV Soạn NPL", role: "Cấp chỉ, bo, nút, tem nhãn" },
    ],
    kind: "prep",
  },
  {
    id: "thiet-ke-so-do",
    agentId: "mimin_help",
    zoneCode: "KHU 04",
    title: "Phòng Thiết Kế Đi Sơ Đồ",
    shortLabel: "Phòng thiết kế đi sơ đồ",
    areaM2: 80,
    xPct: 1,
    yPct: 55,
    wPct: 17,
    hPct: 43.5,
    elevationPx: 26,
    props3D: ["🖨️ Máy in sơ đồ rập", "💻 6 Trạm thiết kế & giác sơ đồ", "📐 Bàn kiểm định mức vải"],
    capacity: "Thiết kế mẫu, nhảy size S–XXL & tối ưu định mức",
    realPhoto: "/company/vr-factory/xuong-cat-kho-1000m2.jpg",
    photoPos: "center center",
    quickPrompts: ["Phân tích định mức vải & hao hụt", "Đề xuất tối ưu sơ đồ cắt"],
    staffMatcher: /thiết kế|rập|sơ đồ|kỹ thuật|ky-thuat|mẫu/i,
    defaultRoles: [
      { name: "Kỹ thuật Rập", role: "Đi sơ đồ & nhảy size" },
    ],
    kind: "design",
  },
  {
    id: "dong-goi-tp",
    agentId: "lan",
    zoneCode: "KHU 05",
    title: "Khu vực Gấp Xếp Đóng Gói Thành Phẩm",
    shortLabel: "Gấp xếp đóng gói thành phẩm",
    areaM2: 120,
    xPct: 18.5,
    yPct: 55,
    wPct: 36.5,
    hPct: 24.5,
    elevationPx: 18,
    props3D: ["📦 Bàn gấp xếp & đóng túi zip", "🏷️ Bắn thẻ treo POLOMIMIN/MAN PJ", "📊 Nhập kho theo Ri"],
    capacity: "Đóng gói chuẩn Ri (1 ri = 8 cái) & nhập kho thành phẩm",
    realPhoto: "/company/vr-factory/xuong-ui-hoan-thien-1000m2.jpg",
    photoPos: "left center",
    quickPrompts: ["Tổng tồn kho thành phẩm hiện tại", "Mã nào bán chạy cần đóng gói thêm?"],
    staffMatcher: /đóng gói|dong-goi|thành phẩm|qc|kiểm|gấp/i,
    defaultRoles: [
      { name: "Tổ Đóng gói", role: "Gấp xếp & đóng túi theo Ri" },
      { name: "QC Thành phẩm", role: "Kiểm lỗi trước nhập kho" },
    ],
    kind: "packing",
  },
  {
    id: "khu-ui",
    agentId: "minh",
    zoneCode: "KHU 06",
    title: "Khu vực Ủi Hoàn Thiện (4 Bàn Ủi)",
    shortLabel: "Khu vực 4 bàn ủi",
    areaM2: 100,
    xPct: 55.5,
    yPct: 55,
    wPct: 43.5,
    hPct: 20,
    elevationPx: 20,
    props3D: ["♨️ 4 Bàn ủi hơi công nghiệp", "🔍 Kiểm lỗi bề mặt trước đóng gói", "🌬️ Hệ thống hút ẩm"],
    capacity: "4 bàn ủi liên hoàn · Kiểm soát hao hụt sau may",
    realPhoto: "/company/vr-factory/xuong-ui-hoan-thien-1000m2.jpg",
    photoPos: "center center",
    quickPrompts: ["Kiểm tra hàng lỗi QC / ủi", "Tiến độ hoàn thiện các lệnh cắt"],
    staffMatcher: /ủi|ui|khuy|nút|hoàn thiện/i,
    defaultRoles: [
      { name: "Tổ Ủi 1–2", role: "Ủi hơi thành phẩm" },
      { name: "Tổ Ủi 3–4", role: "Hoàn thiện & kiểm form" },
    ],
    kind: "ironing",
  },
  {
    id: "he-thong-ung-dung",
    agentId: "mavis",
    zoneCode: "KHU 07",
    title: "Phòng Hệ Thống Ứng Dụng (MIMIN ERP)",
    shortLabel: "Phòng hệ thống ứng dụng",
    areaM2: 60,
    xPct: 18.5,
    yPct: 80.5,
    wPct: 21,
    hPct: 18,
    elevationPx: 28,
    props3D: ["🧭 Trung tâm điều phối Mavis", "📡 Live Supabase ERP Hub", "📊 Màn hình giám sát 10 bước"],
    capacity: "Điều hành hệ thống ERP, 6 AI Agent & số liệu realtime",
    realPhoto: "/company/vr-factory/xuong-ui-hoan-thien-1000m2.jpg",
    photoPos: "right center",
    quickPrompts: ["Báo cáo tổng hợp toàn xưởng hôm nay", "Có cảnh báo nào cần xử lý gấp?"],
    staffMatcher: /giám đốc|ban-giam-doc|admin|điều hành|hệ thống|it|marketing/i,
    defaultRoles: [
      { name: "Ban Giám Đốc", role: "Điều hành hệ thống ERP" },
    ],
    kind: "erp",
  },
  {
    id: "ban-hang-trung-bay",
    agentId: "vy",
    zoneCode: "KHU 08",
    title: "Phòng Bán Hàng & Trưng Bày Mẫu",
    shortLabel: "Phòng bán hàng & trưng bày",
    areaM2: 60,
    xPct: 40,
    yPct: 80.5,
    wPct: 19.5,
    hPct: 18,
    elevationPx: 26,
    props3D: ["👕 Kệ trưng bày POLOMIMIN & MAN PJ", "🤝 Bàn tiếp khách sỉ & OEM", "💬 Tư vấn viên Vy AI"],
    capacity: "Showroom tiếp đối tác sỉ, kiểm chất vải & lên đơn theo Ri",
    realPhoto: "/company/vr-factory/xuong-cat-kho-1000m2.jpg",
    photoPos: "center center",
    quickPrompts: ["Báo giá sỉ theo Ri POLOMIMIN & MAN PJ", "Chính sách đại lý & OEM"],
    staffMatcher: /kinh doanh|kinh-doanh|bán hàng|sale|cskh|tư vấn/i,
    defaultRoles: [
      { name: "NV Kinh doanh", role: "Tiếp khách sỉ & Showroom" },
    ],
    kind: "showroom",
  },
  {
    id: "giao-hang-gia-cong",
    agentId: "ha",
    zoneCode: "KHU 09",
    title: "Khu vực Giao Hàng Gia Công & Xuất Kho",
    shortLabel: "Khu giao hàng gia công",
    areaM2: 100,
    xPct: 60,
    yPct: 77,
    wPct: 39,
    hPct: 21.5,
    elevationPx: 20,
    props3D: ["🚚 Cổng giao nhận xưởng gia công", "🧾 Đối soát phiếu xuất & công nợ", "💰 Kế toán Hà duyệt chi"],
    capacity: "Giao nhận bán thành phẩm gia công & xuất đơn hàng sỉ",
    realPhoto: "/company/vr-factory/xuong-ui-hoan-thien-1000m2.jpg",
    photoPos: "right center",
    quickPrompts: ["Tổng công nợ gia công hiện tại", "Báo cáo thu chi & lệnh chờ duyệt"],
    staffMatcher: /kế toán|ke-toan|giao hàng|vận chuyển|gia công|tài chính/i,
    defaultRoles: [
      { name: "Kế toán công nợ", role: "Đối soát phiếu & giao nhận" },
      { name: "NV Giao nhận", role: "Xuất/nhập hàng gia công" },
    ],
    kind: "outsourcing",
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
  const { list: dsNhanSu } = useNhanSu();
  const [tiltX, setTiltX] = useState(0);
  const [rotateZ, setRotateZ] = useState(0);
  const [zoom, setZoom] = useState(1);

  // Phân bổ nhân sự thực tế từ useNhanSu() vào đúng 9 khu vực đang làm việc
  const staffByZone = useMemo(() => {
    const activeStaff = (dsNhanSu || []).filter(
      (nv) => !/nghỉ|nghi|tạm ngưng/i.test(String(nv.trangThai || ""))
    );
    const map: Record<
      string,
      Array<{ id: string; name: string; role: string; avatar?: string; isReal: boolean }>
    > = {};

    for (const zone of VR_ZONES_1000M2) {
      const matched = activeStaff
        .filter((nv) => {
          const hay = `${nv.boPhan || ""} ${nv.chucVu || ""} ${nv.viTri || ""} ${nv.ghiChu || ""}`;
          return zone.staffMatcher.test(hay);
        })
        .slice(0, 6)
        .map((nv) => ({
          id: nv.maNV,
          name: nv.hoTen || nv.maNV || "Nhân sự",
          role: nv.viTri || nv.chucVu || nv.boPhan || "Nhân viên",
          avatar: nv.avatar,
          isReal: true,
        }));

      map[zone.id] =
        matched.length > 0
          ? matched
          : zone.defaultRoles.map((d, i) => ({
              id: `${zone.id}-role-${i}`,
              name: d.name,
              role: d.role,
              isReal: false,
            }));
    }
    return map;
  }, [dsNhanSu]);
  const [autoTour, setAutoTour] = useState(false);
  const [activeZoneId, setActiveZoneId] = useState<string>("khau-cat");
  const [previewPhoto, setPreviewPhoto] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Chat trực tiếp theo từng khâu trên bản đồ
  const [zoneMessages, setZoneMessages] = useState<
    Record<string, Array<{ role: "user" | "assistant"; content: string }>>
  >({});
  const [chatInput, setChatInput] = useState("");
  const [chatLoading, setChatLoading] = useState(false);
  const chatEndRef = useRef<HTMLDivElement>(null);

  const currentZoneChat = zoneMessages[activeZoneId] || [];

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [currentZoneChat.length, activeZoneId, chatLoading]);

  const sendZoneMessage = async (textOverride?: string) => {
    const text = (textOverride ?? chatInput).trim();
    if (!text || chatLoading) return;
    const zone = VR_ZONES_1000M2.find((z) => z.id === activeZoneId) || VR_ZONES_1000M2[0];
    const prevList = zoneMessages[zone.id] || [];
    const nextList: Array<{ role: "user" | "assistant"; content: string }> = [
      ...prevList,
      { role: "user", content: text },
    ];
    setZoneMessages((m) => ({ ...m, [zone.id]: nextList }));
    if (!textOverride) setChatInput("");
    setChatLoading(true);
    try {
      const apiMessages = nextList.slice(-8).map((msg, idx) =>
        idx === nextList.slice(-8).length - 1 && msg.role === "user"
          ? {
              role: "user" as const,
              content: `[Đang hỏi trực tiếp tại ${zone.title} (${zone.areaM2}m²)]: ${msg.content}`,
            }
          : msg
      );
      const res = await fetch("/api/gateway/chat/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          agentId: zone.agentId,
          sessionId: `vr-zone-${zone.id}`,
          messages: apiMessages,
        }),
      });
      const json = await res.json();
      const reply =
        json?.reply ||
        json?.content ||
        json?.error ||
        "Không nhận được phản hồi từ Agent.";
      setZoneMessages((m) => ({
        ...m,
        [zone.id]: [...nextList, { role: "assistant", content: String(reply) }],
      }));
    } catch {
      setZoneMessages((m) => ({
        ...m,
        [zone.id]: [
          ...nextList,
          { role: "assistant", content: "Lỗi kết nối tới Gateway AI của khâu này." },
        ],
      }));
    } finally {
      setChatLoading(false);
    }
  };

  const activeZone =
    VR_ZONES_1000M2.find((z) => z.id === activeZoneId) || VR_ZONES_1000M2[0];
  const activeNode =
    nodes.find((n) => n.persona.agent_id === activeZone.agentId) ||
    nodes.find((n) => n.persona.agent_id === (selectedId || "mavis")) ||
    nodes[0];

  useEffect(() => {
    if (!autoTour) return;
    const timer = setInterval(() => {
      const idx = VR_ZONES_1000M2.findIndex((z) => z.id === activeZoneId);
      const next = VR_ZONES_1000M2[(idx + 1) % VR_ZONES_1000M2.length];
      setActiveZoneId(next.id);
      onSelectAgent(next.agentId);
    }, 3000);
    return () => clearInterval(timer);
  }, [autoTour, activeZoneId, onSelectAgent]);

  const setPreset = (preset: "vr3d" | "top2d" | "isometric") => {
    if (preset === "vr3d") {
      setTiltX(46);
      setRotateZ(-16);
      setZoom(1);
    } else if (preset === "top2d") {
      setTiltX(0);
      setRotateZ(0);
      setZoom(1);
    } else {
      setTiltX(38);
      setRotateZ(18);
      setZoom(1);
    }
  };

  return (
    <div
      className={
        isFullscreen
          ? "fixed inset-2 sm:inset-4 z-[110] overflow-y-auto rounded-2xl border-2 border-emerald-400/60 bg-gradient-to-br from-[#031A14] via-[#052920] to-[#02120E] p-4 sm:p-5 text-white shadow-2xl space-y-4"
          : "rounded-2xl border border-emerald-400/30 bg-gradient-to-br from-[#031A14] via-[#052920] to-[#02120E] p-4 sm:p-5 text-white shadow-xl space-y-4"
      }
    >
      {/* HUD HEADER */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-emerald-500/20 pb-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 px-2.5 py-0.5 text-[11px] font-bold text-emerald-200">
              <Compass className="w-3.5 h-3.5" />
              MÔ HÌNH THỰC TẾ ẢO XƯỞNG &amp; VĂN PHÒNG 1.000 M²
            </span>
            <span className="rounded-full bg-amber-400/20 border border-amber-300/50 px-2.5 py-0.5 text-[10px] font-bold text-amber-200">
              9 Phân Khu Theo Đúng Sơ Đồ Công Ty · 6 AI Agent Live
            </span>
          </div>
          <p className="text-xs text-emerald-100/75 mt-1">
            Mô phỏng chuẩn mặt bằng thực tế: 2 bàn cắt POLOMIMIN &amp; MAN PJ, 3 dãy kho vải, khu soạn NPL, 4 bàn ủi, đóng gói, phòng sơ đồ, ERP, trưng bày &amp; giao nhận gia công.
          </p>
        </div>

        {/* CAMERA CONTROLS */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setPreset("top2d")}
            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1 border transition cursor-pointer ${
              tiltX === 0 && rotateZ === 0
                ? "bg-amber-400 text-slate-950 border-amber-300"
                : "bg-white/10 hover:bg-white/20 text-white border-white/15"
            }`}
          >
            <Maximize2 className="w-3.5 h-3.5" />
            2D Nhìn từ trên xuống
          </button>
          <button
            type="button"
            onClick={() => setPreset("vr3d")}
            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1 border transition cursor-pointer ${
              tiltX > 0 && rotateZ < 0
                ? "bg-emerald-500 text-slate-950 border-emerald-400"
                : "bg-white/10 hover:bg-white/20 text-white border-white/15"
            }`}
          >
            <Eye className="w-3.5 h-3.5" />
            VR 3D
          </button>
          <button
            type="button"
            onClick={() => setPreset("isometric")}
            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1 border transition cursor-pointer ${
              tiltX > 0 && rotateZ > 0
                ? "bg-cyan-400 text-slate-950 border-cyan-300"
                : "bg-white/10 hover:bg-white/20 text-white border-white/15"
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            Góc chéo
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
            onClick={() => setIsFullscreen((v) => !v)}
            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1 border transition cursor-pointer ${
              isFullscreen
                ? "bg-rose-500 text-white border-rose-400"
                : "bg-emerald-500/20 hover:bg-emerald-500/35 text-emerald-200 border-emerald-400/40"
            }`}
            title="Phóng to toàn màn hình"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            {isFullscreen ? "Thu gọn" : "Toàn màn hình"}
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

      {/* MAIN GRID: 3D BLUEPRINT + INSPECTOR */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
        {/* 3D PERSPECTIVE VIEWPORT */}
        <div className="xl:col-span-9 flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-4 text-[11px] text-emerald-100/80 bg-black/25 rounded-xl px-3 py-2 border border-white/10">
            <label className="flex items-center gap-2">
              <span>Độ nghiêng: {tiltX}°</span>
              <input
                type="range"
                min={0}
                max={62}
                value={tiltX}
                onChange={(e) => setTiltX(Number(e.target.value))}
                className="w-24 accent-emerald-400 cursor-pointer"
              />
            </label>
            <label className="flex items-center gap-2">
              <span>Xoay trục: {rotateZ}°</span>
              <input
                type="range"
                min={-40}
                max={40}
                value={rotateZ}
                onChange={(e) => setRotateZ(Number(e.target.value))}
                className="w-24 accent-cyan-400 cursor-pointer"
              />
            </label>
            <span className="ml-auto font-mono text-[10px] text-amber-300">
              Sàn Epoxy Xanh · Tổng 1.000 m²
            </span>
          </div>

          <div
            className={`relative rounded-2xl border border-emerald-500/25 bg-[radial-gradient(circle_at_center,rgba(16,185,129,0.16),rgba(2,18,14,0.96))] overflow-hidden flex items-center justify-center p-2 sm:p-4 ${
              isFullscreen ? "h-[78vh] min-h-[600px]" : "h-[540px] sm:h-[660px] lg:h-[740px]"
            }`}
            style={{ perspective: "1350px" }}
          >
            {/* L-shaped / Stepped 1000m2 Floorplate matching company CAD */}
            <div
              className="relative w-[98%] max-w-[1160px] aspect-[100/86] max-h-full transition-transform duration-500 ease-out"
              style={{
                transformStyle: "preserve-3d",
                transform: `scale(${zoom}) rotateX(${tiltX}deg) rotateZ(${rotateZ}deg)`,
              }}
            >
              {/* Base Epoxy Green Floor (L-shape cut out at top-right like CAD) */}
              <div
                aria-hidden
                className="absolute inset-0 rounded-xl shadow-[0_32px_90px_rgba(0,0,0,0.8)]"
                style={{
                  clipPath: "polygon(0 0, 70% 0, 70% 36%, 100% 36%, 100% 100%, 0 100%)",
                  backgroundColor: "#148f44",
                  backgroundImage:
                    "linear-gradient(to right, rgba(255,255,255,0.08) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.08) 1px, transparent 1px)",
                  backgroundSize: "4% 5%",
                }}
              />

              {/* 9 EXACT BLUEPRINT ZONES */}
              {VR_ZONES_1000M2.map((zone) => {
                const node = nodes.find((n) => n.persona.agent_id === zone.agentId);
                const isActive = activeZoneId === zone.id;
                return (
                  <button
                    key={zone.id}
                    type="button"
                    onClick={() => {
                      setActiveZoneId(zone.id);
                      onSelectAgent(zone.agentId);
                    }}
                    style={{
                      left: `${zone.xPct}%`,
                      top: `${zone.yPct}%`,
                      width: `${zone.wPct}%`,
                      height: `${zone.hPct}%`,
                      transform:
                        tiltX === 0 && rotateZ === 0
                          ? "translateZ(0px)"
                          : isActive
                            ? `translateZ(${zone.elevationPx + 14}px)`
                            : `translateZ(${zone.elevationPx}px)`,
                      transformStyle: "preserve-3d",
                    }}
                    className={`absolute rounded-lg border-2 bg-[#169648]/95 p-1.5 text-left transition-all duration-300 cursor-pointer overflow-hidden flex flex-col justify-between ${
                      isActive
                        ? "border-white shadow-[0_0_28px_rgba(250,204,21,0.75)] ring-2 ring-amber-300 z-20"
                        : "border-slate-900/75 hover:border-amber-300 z-10"
                    }`}
                  >
                    {/* Zone Top Tag */}
                    <div className="relative z-10 flex items-center justify-between gap-1">
                      <span className="rounded bg-slate-950/75 px-1.5 py-0.5 text-[8px] sm:text-[9px] font-black text-amber-300 truncate">
                        {zone.shortLabel}
                      </span>
                      <span className="rounded bg-black/50 px-1 py-0.5 text-[8px] font-mono font-bold text-white shrink-0">
                        {zone.areaM2}m²
                      </span>
                    </div>

                    {/* INTERIOR ARCHITECTURAL FIXTURES (EXACT FROM BLUEPRINT) */}
                    {zone.kind === "cutting" && (
                      <div className="relative z-10 flex-1 grid grid-cols-2 gap-2 px-2 py-1.5 items-stretch">
                        <div className="rounded border-2 border-amber-300 p-1 flex items-center justify-center">
                          <div className="w-full h-full rounded-sm bg-white text-slate-900 flex flex-col items-center justify-center text-center shadow-md px-1">
                            <span className="text-[8px] font-bold uppercase text-slate-500">Bàn cắt</span>
                            <span className="text-[9px] sm:text-[10px] font-black text-[#0A4F3C]">POLOMIMIN</span>
                          </div>
                        </div>
                        <div className="rounded border-2 border-amber-300 p-1 flex items-center justify-center">
                          <div className="w-full h-full rounded-sm bg-white text-slate-900 flex flex-col items-center justify-center text-center shadow-md px-1">
                            <span className="text-[8px] font-bold uppercase text-slate-500">Bàn cắt</span>
                            <span className="text-[9px] sm:text-[10px] font-black text-slate-800">MAN PJ</span>
                          </div>
                        </div>
                      </div>
                    )}

                    {zone.kind === "fabric" && (
                      <div className="relative z-10 flex-1 grid grid-cols-3 gap-1.5 px-1 py-1">
                        {[0, 1, 2].map((col) => (
                          <div
                            key={col}
                            className="rounded border-2 border-amber-300 p-0.5 flex flex-col justify-between bg-emerald-900/40"
                          >
                            {[0, 1, 2, 3, 4, 5].map((slot) => (
                              <div
                                key={slot}
                                className="h-1.5 rounded-[1px] bg-emerald-950/75 border border-emerald-300/40"
                              />
                            ))}
                          </div>
                        ))}
                      </div>
                    )}

                    {zone.kind === "prep" && (
                      <div className="relative z-10 flex-1 grid grid-cols-12 gap-2 items-center px-1.5 py-0.5">
                        <div className="col-span-4 h-full rounded border-2 border-amber-300 bg-emerald-800/40 flex items-center justify-center text-[8px] font-bold text-amber-100">
                          Ô soạn NPL
                        </div>
                        <div className="col-span-8 flex flex-col justify-around h-full py-1">
                          <div className="h-[2px] bg-amber-300 rounded" />
                          <div className="h-[2px] bg-amber-300 rounded" />
                        </div>
                      </div>
                    )}

                    {zone.kind === "design" && (
                      <div className="relative z-10 flex-1 flex flex-col justify-between py-1 px-0.5 gap-1">
                        <div className="h-2 rounded bg-slate-950 border border-slate-600" title="Máy in sơ đồ" />
                        <div className="grid grid-cols-3 gap-1 my-auto">
                          {[0, 1, 2, 3, 4, 5].map((seat) => (
                            <div
                              key={seat}
                              className="h-2.5 rounded-sm bg-slate-950 border border-white/60"
                            />
                          ))}
                        </div>
                        <div className="grid grid-cols-2 gap-1">
                          <div className="h-4 rounded-sm bg-white/95" />
                          <div className="h-4 rounded-sm bg-white/95" />
                        </div>
                      </div>
                    )}

                    {zone.kind === "packing" && (
                      <div className="relative z-10 flex-1 mx-2 my-1 rounded-b border-x-2 border-b-2 border-amber-300 p-1.5 flex items-center justify-center">
                        <div className="w-full h-full rounded border border-slate-900/70 bg-emerald-700/50 flex items-center justify-center text-[9px] font-extrabold text-white text-center">
                          Bàn gấp xếp &amp; đóng gói Ri
                        </div>
                      </div>
                    )}

                    {zone.kind === "ironing" && (
                      <div className="relative z-10 flex-1 rounded border-2 border-amber-300 p-1 grid grid-cols-4 gap-1 items-start bg-emerald-800/35">
                        {[1, 2, 3, 4].map((idx) => (
                          <div
                            key={idx}
                            className="h-5 sm:h-6 rounded-sm bg-white text-slate-900 text-[8px] font-black flex items-center justify-center shadow"
                          >
                            Bàn ủi {idx}
                          </div>
                        ))}
                      </div>
                    )}

                    {zone.kind === "erp" && (
                      <div className="relative z-10 flex-1 flex items-end justify-between gap-1 px-1 py-0.5">
                        <div className="w-3 h-full rounded-sm bg-white/95" />
                        <div className="flex-1 flex flex-col gap-1 items-end">
                          <div className="flex gap-1 w-full">
                            <div className="h-3 flex-1 rounded-sm bg-white/95" />
                            <div className="h-3 flex-1 rounded-sm bg-white/95" />
                          </div>
                          <span className="text-[8px] font-bold text-emerald-100">MIMIN ERP</span>
                        </div>
                      </div>
                    )}

                    {zone.kind === "showroom" && (
                      <div className="relative z-10 flex-1 flex flex-col items-center justify-center gap-1">
                        <div className="w-2/3 h-4 rounded-sm bg-white/95 shadow text-[7px] font-black text-[#0A4F3C] flex items-center justify-center">
                          Bàn trưng bày
                        </div>
                      </div>
                    )}

                    {zone.kind === "outsourcing" && (
                      <div className="relative z-10 flex-1 rounded border-2 border-amber-300 bg-emerald-800/30 flex items-center justify-center text-[9px] font-black text-amber-100">
                        Khu giao nhận hàng gia công
                      </div>
                    )}

                    {/* Nhân sự đang làm việc + AI Agent Quản lý vận hành */}
                    <div className="relative z-10 flex items-center justify-between gap-1 pt-0.5 border-t border-black/25 mt-0.5">
                      {/* Cụm nhân sự đang làm việc trong khu */}
                      <div className="flex items-center gap-1 min-w-0">
                        <div className="flex -space-x-1.5 shrink-0">
                          {(staffByZone[zone.id] || []).slice(0, 3).map((st) => (
                            <span
                              key={st.id}
                              title={`${st.name} · ${st.role} (Đang làm việc)`}
                              className="relative inline-flex w-4 h-4 rounded-full bg-slate-900 border border-amber-300 items-center justify-center text-[7px] font-black text-amber-200 overflow-hidden"
                            >
                              {st.avatar ? (
                                <img src={st.avatar} alt={st.name} className="w-full h-full object-cover" />
                              ) : (
                                st.name.trim().slice(0, 1).toUpperCase()
                              )}
                              <span className="absolute -bottom-0.5 -right-0.5 w-1.5 h-1.5 rounded-full bg-lime-400 animate-pulse" />
                            </span>
                          ))}
                        </div>
                        <span className="text-[8px] font-bold text-amber-100 truncate">
                          {(staffByZone[zone.id] || []).length} NS
                        </span>
                      </div>

                      {/* AI Agent Quản lý vận hành */}
                      {node && (
                        <div
                          className="flex items-center gap-1 rounded-full bg-slate-950/80 border border-emerald-400/60 px-1.5 py-0.5 shrink-0 max-w-[65%]"
                          title={`Người vận hành quản lý (AI Agent): ${node.persona.name}`}
                        >
                          {node.persona.avatar && (
                            <img
                              src={node.persona.avatar}
                              alt={node.persona.name}
                              className="w-3.5 h-3.5 rounded-full object-cover border border-emerald-300 shrink-0"
                            />
                          )}
                          <span className="text-[8px] font-extrabold text-emerald-200 truncate">
                            QL: {node.persona.name.split(" ")[0]}
                          </span>
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* RIGHT INSPECTOR */}
        <div className="xl:col-span-3 rounded-2xl border border-emerald-400/25 bg-black/30 p-4 flex flex-col justify-between gap-3">
          {activeNode && (
            <>
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded-full bg-amber-400/20 border border-amber-300/50 px-2.5 py-0.5 text-[11px] font-extrabold text-amber-200">
                    {activeZone.zoneCode} · {activeZone.areaM2} m² / 1.000 m²
                  </span>
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-300">
                    <Sparkles className="w-3.5 h-3.5" /> Live ERP
                  </span>
                </div>

                <div className="flex items-center gap-3">
                  {activeNode.persona.avatar ? (
                    <img
                      src={activeNode.persona.avatar}
                      alt={activeNode.persona.name}
                      className="w-12 h-12 rounded-2xl object-cover border-2 border-emerald-400/70 shadow-lg shrink-0"
                    />
                  ) : null}
                  <div className="min-w-0">
                    <h4 className="text-sm font-black text-white leading-tight">{activeZone.title}</h4>
                    <p className="text-xs text-emerald-300 font-bold mt-0.5 flex items-center gap-1">
                      <Bot className="w-3.5 h-3.5 shrink-0" />
                      Quản lý vận hành (AI): {activeNode.persona.name}
                    </p>
                    <p className="text-[11px] text-slate-300 mt-0.5">{activeZone.capacity}</p>
                  </div>
                </div>

                {/* NHÂN SỰ BỘ PHẬN ĐANG LÀM VIỆC TRONG KHÂU NÀY */}
                <div className="rounded-xl bg-white/5 border border-amber-400/25 p-2.5 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-bold text-amber-200">
                    <span className="flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5 text-amber-300" />
                      Nhân sự đang làm việc ({(staffByZone[activeZone.id] || []).length} người)
                    </span>
                    <span className="inline-flex items-center gap-1 text-[10px] text-lime-300">
                      <span className="w-1.5 h-1.5 rounded-full bg-lime-400 animate-ping" />
                      Đang trực ca
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(staffByZone[activeZone.id] || []).map((st) => (
                      <div
                        key={st.id}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-black/35 border border-white/10 px-2 py-1 text-[10px]"
                      >
                        <span className="w-4 h-4 rounded-full bg-emerald-700 text-white font-bold flex items-center justify-center overflow-hidden shrink-0">
                          {st.avatar ? (
                            <img src={st.avatar} alt={st.name} className="w-full h-full object-cover" />
                          ) : (
                            st.name.trim().slice(0, 1).toUpperCase()
                          )}
                        </span>
                        <span className="font-bold text-white">{st.name}</span>
                        <span className="text-slate-400">· {st.role}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-xl bg-white/5 border border-white/10 p-2.5">
                    <div className="text-[10px] text-slate-400">Chỉ số Live ERP</div>
                    <div className="font-black text-emerald-300 mt-0.5">{activeNode.kpiValue}</div>
                    <div className="text-[10px] text-slate-400">{activeNode.kpiLabel}</div>
                  </div>
                  <div className="rounded-xl bg-white/5 border border-white/10 p-2.5">
                    <div className="text-[10px] text-slate-400">Tác vụ bộ phận</div>
                    <div className="font-black text-amber-300 mt-0.5">
                      {activeNode.pendingTasks} việc chờ
                    </div>
                    <div className="text-[10px] text-slate-400">
                      {activeNode.callsToday} lượt gọi AI
                    </div>
                  </div>
                </div>

                {/* KHUNG CHAT TRỰC TIẾP VỚI KHÂU ĐANG CHỌN */}
                <div className="rounded-xl border border-emerald-400/30 bg-[#031913]/90 p-2.5 flex flex-col gap-2">
                  <div className="flex items-center justify-between text-[11px] font-bold text-emerald-200">
                    <span className="flex items-center gap-1.5">
                      <MessageSquare className="w-3.5 h-3.5 text-emerald-400" />
                      Chat trực tiếp · {activeZone.shortLabel}
                    </span>
                    <span className="text-[10px] text-amber-300 font-semibold">
                      {activeNode.persona.name}
                    </span>
                  </div>

                  {/* Gợi ý hỏi nhanh theo đúng khâu */}
                  <div className="flex flex-wrap gap-1">
                    {activeZone.quickPrompts.map((qp) => (
                      <button
                        key={qp}
                        type="button"
                        disabled={chatLoading}
                        onClick={() => sendZoneMessage(qp)}
                        className="rounded-full bg-emerald-500/15 hover:bg-emerald-500/30 border border-emerald-400/35 px-2 py-0.5 text-[10px] text-emerald-100 transition cursor-pointer disabled:opacity-50"
                      >
                        ⚡ {qp}
                      </button>
                    ))}
                  </div>

                  {/* Lịch sử tin nhắn của khâu */}
                  <div className="h-44 overflow-y-auto space-y-2 pr-1 text-xs">
                    {currentZoneChat.length === 0 ? (
                      <div className="rounded-lg bg-white/5 border border-white/10 p-2 text-[11px] text-slate-300 leading-relaxed">
                        Xin chào anh! Em là <strong className="text-emerald-300">{activeNode.persona.name}</strong> phụ trách{" "}
                        <strong className="text-amber-200">{activeZone.title}</strong>. Anh cứ nhắn hoặc bấm câu hỏi nhanh ở trên để em trích xuất số liệu Supabase thời gian thực cho khâu này ạ.
                      </div>
                    ) : (
                      currentZoneChat.map((m, idx) => (
                        <div
                          key={idx}
                          className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}
                        >
                          <div
                            className={`max-w-[90%] rounded-xl px-2.5 py-1.5 text-[11px] leading-relaxed whitespace-pre-wrap ${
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
                        {activeNode.persona.name} đang trích xuất dữ liệu {activeZone.shortLabel}...
                      </div>
                    )}
                    <div ref={chatEndRef} />
                  </div>

                  {/* Ô nhập tin nhắn trực tiếp */}
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      sendZoneMessage();
                    }}
                    className="flex items-center gap-1.5"
                  >
                    <input
                      type="text"
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                      placeholder={`Nhắn trực tiếp ${activeZone.shortLabel}...`}
                      className="flex-1 min-w-0 rounded-lg border border-emerald-400/35 bg-black/40 px-2.5 py-1.5 text-xs text-white placeholder:text-slate-400 outline-none focus:border-emerald-400"
                    />
                    <button
                      type="submit"
                      disabled={chatLoading || !chatInput.trim()}
                      className="px-2.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-slate-950 font-bold text-xs flex items-center gap-1 transition cursor-pointer shrink-0"
                    >
                      <Send className="w-3.5 h-3.5" />
                    </button>
                  </form>
                </div>

                {/* ẢNH THỰC TẾ & SƠ ĐỒ GỐC */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-bold text-emerald-200/90">
                    <span>Ảnh thực tế &amp; Bản vẽ 1.000m²:</span>
                    <button
                      type="button"
                      onClick={() => setPreviewPhoto("/company/vr-factory/so-do-mat-bang-1000m2.png")}
                      className="text-[10px] text-amber-300 hover:underline cursor-pointer"
                    >
                      Xem sơ đồ gốc ↗
                    </button>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setPreviewPhoto("/company/vr-factory/so-do-mat-bang-1000m2.png")}
                      className="group relative h-16 rounded-lg overflow-hidden border border-amber-300/50 hover:border-white transition cursor-pointer bg-white"
                    >
                      <img
                        src="/company/vr-factory/so-do-mat-bang-1000m2.png"
                        alt="Sơ đồ mặt bằng công ty 1.000m²"
                        className="w-full h-full object-cover group-hover:scale-105 transition"
                      />
                      <span className="absolute inset-x-0 bottom-0 bg-black/70 px-1 py-0.5 text-[8px] font-bold text-amber-200 truncate">
                        Sơ đồ gốc
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewPhoto("/company/vr-factory/xuong-cat-kho-1000m2.jpg")}
                      className="group relative h-16 rounded-lg overflow-hidden border border-white/20 hover:border-amber-300 transition cursor-pointer"
                    >
                      <img
                        src="/company/vr-factory/xuong-cat-kho-1000m2.jpg"
                        alt="Khu vực cắt vải & Kho thành phẩm"
                        className="w-full h-full object-cover group-hover:scale-105 transition"
                      />
                      <span className="absolute inset-x-0 bottom-0 bg-black/70 px-1 py-0.5 text-[8px] font-bold text-white truncate">
                        Khu Cắt &amp; Kho
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewPhoto("/company/vr-factory/xuong-ui-hoan-thien-1000m2.jpg")}
                      className="group relative h-16 rounded-lg overflow-hidden border border-white/20 hover:border-amber-300 transition cursor-pointer"
                    >
                      <img
                        src="/company/vr-factory/xuong-ui-hoan-thien-1000m2.jpg"
                        alt="Khu vực Ủi & Hoàn thiện"
                        className="w-full h-full object-cover group-hover:scale-105 transition"
                      />
                      <span className="absolute inset-x-0 bottom-0 bg-black/70 px-1 py-0.5 text-[8px] font-bold text-white truncate">
                        Khu 4 Bàn Ủi
                      </span>
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold text-emerald-200/90">
                    Hạng mục trong {activeZone.shortLabel}:
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {activeZone.props3D.map((prop) => (
                      <span
                        key={prop}
                        className="rounded-lg bg-white/10 border border-white/10 px-2 py-1 text-[10px] text-slate-100"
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
                  className="flex-1 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-emerald-200 font-bold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  Mở khung chat lớn ({activeNode.persona.name})
                </button>
                <button
                  type="button"
                  onClick={() => onOpenConfig(activeNode.persona.agent_id)}
                  className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer"
                >
                  <Shield className="w-3.5 h-3.5" />
                  Hồ sơ
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      {/* LIGHTBOX PHÓNG TO */}
      {previewPhoto && (
        <div
          onClick={() => setPreviewPhoto(null)}
          className="fixed inset-0 z-[120] bg-black/85 backdrop-blur-sm flex items-center justify-center p-4 cursor-zoom-out"
        >
          <img
            src={previewPhoto}
            alt="Mô hình & ảnh thực tế nhà xưởng 1.000m² POLOMIMIN & MAN PJ"
            className="max-w-full max-h-[90vh] rounded-2xl border-2 border-emerald-400/60 shadow-2xl object-contain bg-white"
          />
        </div>
      )}
    </div>
  );
}
