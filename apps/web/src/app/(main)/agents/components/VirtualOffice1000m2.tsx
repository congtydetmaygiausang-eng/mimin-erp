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
import { USERS } from "@/lib/users";
import { useSession } from "@/components/session-provider";
import { FactoryWalkthrough3DGame } from "./FactoryWalkthrough3DGame";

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

// 9 khu vực khớp 100% mô hình 3D thực tế ảo 1601x982 — Tổng diện tích: 1.000 m²
// 240 + 130 + 110 + 80 + 120 + 100 + 60 + 60 + 100 = 1.000 m²
const VR_ZONES_1000M2: VrZoneSpec[] = [
  {
    id: "khau-cat",
    agentId: "minh",
    zoneCode: "KHU 01",
    title: "Khu vực Khâu Cắt (POLOMIMIN & MAN PJ)",
    shortLabel: "Khu vực khâu cắt",
    areaM2: 240,
    xPct: 2.3,
    yPct: 1.5,
    wPct: 42.1,
    hPct: 48.0,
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
    xPct: 44.8,
    yPct: 1.5,
    wPct: 24.8,
    hPct: 32.5,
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
    xPct: 44.8,
    yPct: 34.4,
    wPct: 53.0,
    hPct: 15.2,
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
    xPct: 2.0,
    yPct: 50.2,
    wPct: 17.5,
    hPct: 41.2,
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
    xPct: 19.7,
    yPct: 50.2,
    wPct: 34.0,
    hPct: 21.3,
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
    xPct: 54.0,
    yPct: 50.2,
    wPct: 44.3,
    hPct: 21.3,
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
    xPct: 19.7,
    yPct: 72.0,
    wPct: 19.4,
    hPct: 19.5,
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
    xPct: 39.3,
    yPct: 72.0,
    wPct: 19.8,
    hPct: 19.5,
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
    xPct: 59.5,
    yPct: 72.0,
    wPct: 39.2,
    hPct: 19.5,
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
  const { user: currentUser } = useSession();
  const [tiltX, setTiltX] = useState(0);
  const [rotateZ, setRotateZ] = useState(0);
  const [zoom, setZoom] = useState(1);

  // Chuẩn hoá 1 nhân sự = 1 tài khoản user (ghép useNhanSu + USERS theo maNV/email)
  const staffByZone = useMemo(() => {
    const activeStaff = (dsNhanSu || []).filter(
      (nv) => !/nghỉ|nghi|tạm ngưng/i.test(String(nv.trangThai || ""))
    );

    const unifiedUsers: Array<{
      id: string;
      maNV: string;
      name: string;
      username: string;
      email: string;
      role: string;
      searchText: string;
      avatar?: string;
      isOnline: boolean;
    }> = [];

    const seenMa = new Set<string>();

    for (const nv of activeStaff) {
      const maKey = String(nv.maNV || "").trim().toUpperCase();
      if (maKey) seenMa.add(maKey);
      const matchedAcc = USERS.find(
        (u) =>
          (maKey && u.maNV.toUpperCase() === maKey) ||
          (nv.email && u.email.toLowerCase() === nv.email.toLowerCase()) ||
          (nv.taiKhoan && u.id.toLowerCase() === nv.taiKhoan.toLowerCase())
      );
      const email = nv.email || matchedAcc?.email || `${(nv.maNV || "user").toLowerCase()}@mimin.vn`;
      const username = matchedAcc?.id || nv.taiKhoan || email.split("@")[0] || nv.maNV;
      const isOnline = Boolean(
        currentUser &&
          ((currentUser.maNV && currentUser.maNV.toUpperCase() === maKey) ||
            (currentUser.email && currentUser.email.toLowerCase() === email.toLowerCase()) ||
            (currentUser.id && currentUser.id === matchedAcc?.id))
      );
      unifiedUsers.push({
        id: nv.maNV || username,
        maNV: nv.maNV || matchedAcc?.maNV || "",
        name: nv.hoTen || matchedAcc?.name || username,
        username,
        email,
        role: nv.viTri || nv.chucVu || matchedAcc?.chucVu || nv.boPhan || "Nhân sự",
        searchText: `${nv.boPhan || ""} ${nv.chucVu || ""} ${nv.viTri || ""} ${nv.ghiChu || ""} ${matchedAcc?.phongBan || ""} ${matchedAcc?.nhom || ""} ${matchedAcc?.module || ""}`,
        avatar: nv.avatar,
        isOnline,
      });
    }

    // Bổ sung các tài khoản user thực trong USERS chưa có trong activeStaff (trừ mock)
    for (const u of USERS) {
      if (u.isMock) continue;
      const maKey = String(u.maNV || "").trim().toUpperCase();
      if (maKey && seenMa.has(maKey)) continue;
      const isOnline = Boolean(
        currentUser &&
          (currentUser.id === u.id ||
            (currentUser.email && currentUser.email.toLowerCase() === u.email.toLowerCase()))
      );
      unifiedUsers.push({
        id: u.id,
        maNV: u.maNV,
        name: u.name,
        username: u.id,
        email: u.email,
        role: u.chucVu || u.role,
        searchText: `${u.phongBan} ${u.chucVu} ${u.nhom} ${u.module || ""} ${u.role}`,
        isOnline,
      });
    }

    const map: Record<string, typeof unifiedUsers> = {};
    for (const zone of VR_ZONES_1000M2) {
      const matched = unifiedUsers
        .filter((u) => zone.staffMatcher.test(u.searchText))
        .slice(0, 8);

      map[zone.id] =
        matched.length > 0
          ? matched
          : zone.defaultRoles.map((d, i) => ({
              id: `${zone.id}-acc-${i}`,
              maNV: `TK-${zone.zoneCode.replace(/\s+/g, "")}-${i + 1}`,
              name: d.name,
              username: `${zone.id.replace(/-/g, "_")}_${i + 1}`,
              email: `${zone.id.replace(/-/g, ".")}@mimin.vn`,
              role: d.role,
              searchText: d.role,
              isOnline: false,
            }));
    }
    return map;
  }, [dsNhanSu, currentUser]);
  const [autoTour, setAutoTour] = useState(false);
  const [activeZoneId, setActiveZoneId] = useState<string>("khau-cat");
  const [vrSceneTab, setVrSceneTab] = useState<"walk3d" | "tong-the-1000m2">("tong-the-1000m2");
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

      {/* CHUYỂN NHANH: BƯỚC 1 (BẢN ĐỒ 2D TRÊN NHÌN XUỐNG) → BƯỚC 2 (ĐI BỘ 3D NHƯ NGƯỜI THẬT) */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setVrSceneTab("tong-the-1000m2")}
          className={`px-3.5 py-2 rounded-xl text-xs font-extrabold border transition cursor-pointer ${
            vrSceneTab === "tong-the-1000m2"
              ? "bg-emerald-500 text-slate-950 border-emerald-400 shadow-lg"
              : "bg-white/10 hover:bg-white/20 text-white border-white/15"
          }`}
        >
          1️⃣ Bản đồ 2D Nhìn Từ Trên Xuống (1.000m² · 9 Khu)
        </button>
        <button
          type="button"
          onClick={() => setVrSceneTab("walk3d")}
          className={`px-3.5 py-2 rounded-xl text-xs font-extrabold border transition cursor-pointer ${
            vrSceneTab === "walk3d"
              ? "bg-amber-400 text-slate-950 border-amber-300 shadow-lg"
              : "bg-white/10 hover:bg-white/20 text-white border-white/15"
          }`}
        >
          2️⃣ 🚶 Đi bộ 3D như người thật (Nhìn qua nhìn lại 360°)
        </button>
      </div>

      {/* MAIN GRID: 9 COLS (3D WALKTHROUGH OR 1000M2 MAP) + 3 COLS LIVE USER & CHAT INSPECTOR */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
        {/* LEFT VIEWPORT */}
        <div className="xl:col-span-9 flex flex-col gap-3">
          {vrSceneTab === "walk3d" ? (
            <FactoryWalkthrough3DGame
              activeZoneId={activeZoneId}
              onSelectZone={(id) => {
                setActiveZoneId(id);
                const z = VR_ZONES_1000M2.find((item) => item.id === id);
                if (z) onSelectAgent(z.agentId);
              }}
              onBackToMap={() => setVrSceneTab("tong-the-1000m2")}
            />
          ) : (
            <>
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
            className={`relative rounded-2xl border border-emerald-500/25 bg-[#090d0c] overflow-hidden flex items-center justify-center p-1 sm:p-2 ${
              isFullscreen ? "h-[84vh] min-h-[640px]" : "h-[calc(100vh-230px)] min-h-[600px]"
            }`}
            style={{ perspective: "1400px" }}
          >
            {/* Photorealistic 3D Cutaway Render 1000m2 (1601x982) + 9 Interactive Live Hotspots */}
            <div
              className="relative w-full max-w-[1440px] aspect-[1601/982] max-h-full rounded-xl overflow-hidden shadow-[0_28px_80px_rgba(0,0,0,0.85)] transition-transform duration-500 ease-out"
              style={{
                transformStyle: "preserve-3d",
                transform: `scale(${zoom}) rotateX(${tiltX}deg) rotateZ(${rotateZ}deg)`,
              }}
            >
              <img
                src="/company/vr-factory/mo-hinh-3d-1000m2-render.jpg"
                alt="Mô hình thực tế ảo 3D nhà xưởng 1.000m² POLOMIMIN & MAN PJ"
                className="w-full h-full object-contain select-none pointer-events-none"
              />

              {/* 9 INTERACTIVE HOTSPOT OVERLAYS */}
              {VR_ZONES_1000M2.map((zone) => {
                const node = nodes.find((n) => n.persona.agent_id === zone.agentId);
                const isActive = activeZoneId === zone.id;
                const staffList = staffByZone[zone.id] || [];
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
                    }}
                    title={`Bấm để vào & chat trực tiếp với ${zone.title}`}
                    className={`group absolute rounded-lg transition-all duration-300 cursor-pointer flex flex-col justify-end p-1 sm:p-1.5 text-left ${
                      isActive
                        ? "border-2 border-amber-300 bg-emerald-400/10 shadow-[inset_0_0_24px_rgba(250,204,21,0.35),0_0_24px_rgba(250,204,21,0.65)] z-20"
                        : "border border-transparent hover:border-amber-300/85 hover:bg-emerald-400/10 z-10"
                    }`}
                  >
                    {/* Live status pill at bottom of each 3D room (does not cover the 3D render!) */}
                    <div className="flex items-center justify-between gap-1">
                      <div className="inline-flex items-center gap-1 rounded-full bg-slate-950/85 backdrop-blur-xs border border-amber-300/60 px-1.5 py-0.5 shadow-md">
                        <span className="w-1.5 h-1.5 rounded-full bg-lime-400 animate-pulse shrink-0" />
                        <span className="text-[8px] sm:text-[9px] font-extrabold text-amber-200 whitespace-nowrap">
                          {staffList.length} NS
                        </span>
                      </div>

                      {node && (
                        <div className="inline-flex items-center gap-1 rounded-full bg-slate-950/90 backdrop-blur-xs border border-emerald-400/70 px-1.5 py-0.5 shadow-md max-w-[70%]">
                          {node.persona.avatar && (
                            <img
                              src={node.persona.avatar}
                              alt={node.persona.name}
                              className="w-3.5 h-3.5 sm:w-4 sm:h-4 rounded-full object-cover border border-emerald-300 shrink-0"
                            />
                          )}
                          <span className="text-[8px] sm:text-[9px] font-black text-emerald-200 truncate">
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
            </>
          )}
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

                {/* NHÂN SỰ BỘ PHẬN (1 NHÂN SỰ = 1 TÀI KHOẢN USER) */}
                <div className="rounded-xl bg-white/5 border border-amber-400/25 p-2.5 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-bold text-amber-200">
                    <span className="flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5 text-amber-300" />
                      Tài khoản nhân sự ({(staffByZone[activeZone.id] || []).length} user)
                    </span>
                    <span className="text-[10px] text-slate-300">
                      Bấm để giao việc
                    </span>
                  </div>
                  <div className="space-y-1 max-h-28 overflow-y-auto pr-0.5">
                    {(staffByZone[activeZone.id] || []).map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() =>
                          setChatInput(
                            `Giao việc cho ${st.name} (@${st.username} - ${st.maNV}): `
                          )
                        }
                        className="w-full flex items-center justify-between gap-2 rounded-lg bg-black/35 hover:bg-emerald-500/20 border border-white/10 hover:border-emerald-400/50 px-2 py-1.5 text-left transition cursor-pointer"
                        title={`Tài khoản: ${st.email} · Bấm để nhắn AI giao việc cho ${st.name}`}
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="relative w-5 h-5 rounded-full bg-emerald-700 text-white text-[9px] font-bold flex items-center justify-center overflow-hidden shrink-0">
                            {st.avatar ? (
                              <img src={st.avatar} alt={st.name} className="w-full h-full object-cover" />
                            ) : (
                              st.name.trim().slice(0, 1).toUpperCase()
                            )}
                            <span
                              className={`absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full border border-slate-950 ${
                                st.isOnline ? "bg-lime-400 animate-pulse" : "bg-emerald-400"
                              }`}
                            />
                          </span>
                          <div className="min-w-0">
                            <div className="text-[11px] font-bold text-white truncate">
                              {st.name}{" "}
                              <span className="font-mono text-[9px] text-amber-300">
                                @{st.username}
                              </span>
                            </div>
                            <div className="text-[9px] text-slate-400 truncate">
                              {st.role} · {st.email}
                            </div>
                          </div>
                        </div>
                        <span
                          className={`shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-bold ${
                            st.isOnline
                              ? "bg-lime-400/20 text-lime-300 border border-lime-400/40"
                              : "bg-white/10 text-slate-300"
                          }`}
                        >
                          {st.isOnline ? "Online" : st.maNV || "User"}
                        </span>
                      </button>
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
                {vrSceneTab !== "walk3d" && (
                  <button
                    type="button"
                    onClick={() => setVrSceneTab("walk3d")}
                    className="px-3 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs flex items-center justify-center gap-1 transition cursor-pointer shrink-0"
                  >
                    🎮 Vào 3D
                  </button>
                )}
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
