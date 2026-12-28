"use client";

import type { Agent3DNode } from "./Agent3DStage";

export interface ZoneUserAccount {
  id: string;
  maNV: string;
  name: string;
  username: string;
  email: string;
  role: string;
  avatar?: string;
  isOnline: boolean;
}

// Vị trí chỗ ngồi / đứng thực tế cho từng nhân sự trong 9 khu (1 người = 1 tài khoản hệ thống)
const ZONE_SEAT_SLOTS: Record<
  string,
  Array<{ x: number; y: number; rotate: number; shirt: string }>
> = {
  "khau-cat": [
    { x: 94, y: 175, rotate: 90, shirt: "#ffffff" },
    { x: 436, y: 165, rotate: -90, shirt: "#ffffff" },
    { x: 94, y: 295, rotate: 90, shirt: "#ffffff" },
    { x: 436, y: 285, rotate: -90, shirt: "#ffffff" },
    { x: 264, y: 230, rotate: 0, shirt: "#10b981" },
    { x: 264, y: 315, rotate: 0, shirt: "#ffffff" },
  ],
  "kho-vai": [
    { x: 630, y: 248, rotate: 0, shirt: "#10b981" },
    { x: 716, y: 248, rotate: 0, shirt: "#ffffff" },
    { x: 560, y: 248, rotate: 0, shirt: "#ffffff" },
  ],
  "soan-npl": [
    { x: 633, y: 340, rotate: 180, shirt: "#ffffff" },
    { x: 726, y: 380, rotate: 90, shirt: "#ffffff" },
    { x: 860, y: 380, rotate: 0, shirt: "#10b981" },
  ],
  "thiet-ke-so-do": [
    { x: 126, y: 599, rotate: 90, shirt: "#ffffff" },
    { x: 126, y: 695, rotate: 90, shirt: "#ffffff" },
  ],
  "dong-goi-tp": [
    { x: 318, y: 518, rotate: 180, shirt: "#ffffff" },
    { x: 426, y: 518, rotate: 180, shirt: "#ffffff" },
    { x: 534, y: 518, rotate: 180, shirt: "#ffffff" },
    { x: 372, y: 594, rotate: 0, shirt: "#10b981" },
  ],
  "khu-ui": [
    { x: 736, y: 554, rotate: 0, shirt: "#ffffff" },
    { x: 844, y: 554, rotate: 0, shirt: "#ffffff" },
    { x: 952, y: 554, rotate: 0, shirt: "#ffffff" },
    { x: 1060, y: 554, rotate: 0, shirt: "#ffffff" },
  ],
  "he-thong-ung-dung": [
    { x: 252, y: 760, rotate: 90, shirt: "#facc15" }, // Ghế Ban Giám Đốc lưng tựa tường nhìn ra
    { x: 354, y: 768, rotate: 0, shirt: "#0284c7" }, // Bàn ERP 1 nhìn ra xưởng
    { x: 426, y: 768, rotate: 0, shirt: "#0284c7" }, // Bàn ERP 2 nhìn ra xưởng
    { x: 390, y: 792, rotate: 0, shirt: "#38bdf8" },
  ],
  "ban-hang-trung-bay": [
    { x: 516, y: 766, rotate: 90, shirt: "#10b981" },
    { x: 652, y: 766, rotate: -90, shirt: "#10b981" },
    { x: 587, y: 794, rotate: 0, shirt: "#ffffff" },
  ],
  "giao-hang-gia-cong": [
    { x: 797, y: 792, rotate: 0, shirt: "#10b981" },
    { x: 892, y: 792, rotate: 0, shirt: "#ffffff" },
    { x: 984, y: 792, rotate: 0, shirt: "#ffffff" },
  ],
};

interface BlueprintZone {
  id: string;
  agentId: string;
  title: string;
  areaM2: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

// Khớp 100% bản vẽ mặt bằng gốc + 2 cổng mặt tiền bên PHẢI (viewBox 1240 x 860)
const BLUEPRINT_ZONES: BlueprintZone[] = [
  {
    id: "khau-cat",
    agentId: "minh",
    title: "KHU VỰC KHÂU CẮT",
    areaM2: 240,
    x: 24,
    y: 24,
    w: 500,
    h: 416,
  },
  {
    id: "kho-vai",
    agentId: "lan",
    title: "KHU VỰC KHO VẢI",
    areaM2: 130,
    x: 536,
    y: 24,
    w: 276,
    h: 276,
  },
  {
    id: "soan-npl",
    agentId: "lan",
    title: "KHU VỰC SOẠN NGUYÊN PHỤ LIỆU",
    areaM2: 110,
    x: 536,
    y: 312,
    w: 608,
    h: 128,
  },
  {
    id: "thiet-ke-so-do",
    agentId: "mimin-help",
    title: "PHÒNG THIẾT KẾ ĐI SƠ ĐỒ",
    areaM2: 80,
    x: 24,
    y: 454,
    w: 196,
    h: 374,
  },
  {
    id: "dong-goi-tp",
    agentId: "lan",
    title: "KHU VỰC GẤP XẾP ĐÓNG GÓI THÀNH PHẨM",
    areaM2: 120,
    x: 232,
    y: 454,
    w: 382,
    h: 162,
  },
  {
    id: "khu-ui",
    agentId: "minh",
    title: "KHU VỰC 4 BÀN ỦI & KHUY NÚT",
    areaM2: 100,
    x: 678,
    y: 454,
    w: 466,
    h: 162,
  },
  {
    id: "he-thong-ung-dung",
    agentId: "mavis",
    title: "PHÒNG HỆ THỐNG ỨNG DỤNG",
    areaM2: 60,
    x: 232,
    y: 688,
    w: 234,
    h: 140,
  },
  {
    id: "ban-hang-trung-bay",
    agentId: "vy",
    title: "PHÒNG BÁN HÀNG & TRƯNG BÀY",
    areaM2: 60,
    x: 478,
    y: 688,
    w: 218,
    h: 140,
  },
  {
    id: "giao-hang-gia-cong",
    agentId: "ha",
    title: "KHU VỰC GIAO HÀNG GIA CÔNG",
    areaM2: 100,
    x: 708,
    y: 688,
    w: 436,
    h: 140,
  },
];

// Biểu tượng nhân sự nhìn từ trên xuống (đầu + vai áo đồng phục + chấm xanh đang làm việc)
function TopDownWorker({
  x,
  y,
  shirt = "#ffffff",
  rotate = 0,
  label,
  isOnline = false,
}: {
  x: number;
  y: number;
  shirt?: string;
  rotate?: number;
  label?: string;
  isOnline?: boolean;
}) {
  return (
    <g transform={`translate(${x}, ${y})`}>
      <g transform={`rotate(${rotate})`}>
        {/* Bóng đổ nhẹ */}
        <ellipse cx="1" cy="2" rx="13" ry="8" fill="rgba(0,0,0,0.35)" />
        {/* Vai áo đồng phục */}
        <rect
          x="-12"
          y="-6"
          width="24"
          height="12"
          rx="6"
          fill={shirt}
          stroke="#0f172a"
          strokeWidth="1.2"
        />
        {/* Cánh tay đưa về phía bàn */}
        <circle cx="-9" cy="-6" r="3" fill="#f1c27d" />
        <circle cx="9" cy="-6" r="3" fill="#f1c27d" />
        {/* Đầu & tóc */}
        <circle cx="0" cy="0" r="6.5" fill="#1e293b" stroke="#f8fafc" strokeWidth="1" />
        {/* Chấm xanh trạng thái tài khoản */}
        <circle
          cx="9"
          cy="5"
          r={isOnline ? "3.2" : "2.4"}
          fill={isOnline ? "#a3e635" : "#34d399"}
          stroke="#052e16"
          strokeWidth="0.9"
        />
      </g>
      {label && (
        <g transform="translate(0, 16)">
          <rect
            x="-26"
            y="-7"
            width="52"
            height="12"
            rx="6"
            fill="rgba(2, 24, 18, 0.92)"
            stroke={isOnline ? "#a3e635" : "rgba(255,255,255,0.28)"}
            strokeWidth="0.9"
          />
          <text
            x="0"
            y="2"
            textAnchor="middle"
            fill={isOnline ? "#bef264" : "#f8fafc"}
            fontSize="7"
            fontWeight="800"
          >
            @{label.slice(0, 9)}
          </text>
        </g>
      )}
    </g>
  );
}

// Biểu tượng áo polo gấp gọn nhìn từ trên xuống
function FoldedPoloIcon({ x, y, color }: { x: number; y: number; color: string }) {
  return (
    <g transform={`translate(${x}, ${y})`}>
      <rect x="0" y="0" width="22" height="26" rx="3" fill={color} stroke="rgba(15,23,42,0.5)" strokeWidth="1" />
      {/* Cổ áo polo */}
      <path d="M 7 1 L 11 6 L 15 1" fill="none" stroke="rgba(255,255,255,0.65)" strokeWidth="1.2" />
      <line x1="11" y1="6" x2="11" y2="11" stroke="rgba(255,255,255,0.5)" strokeWidth="1" />
    </g>
  );
}

// Biểu tượng chậu cây xanh văn phòng
function PlantIcon({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x}, ${y})`}>
      <circle cx="0" cy="0" r="10" fill="#14532d" opacity="0.65" />
      <circle cx="-4" cy="-3" r="5" fill="#22c55e" />
      <circle cx="4" cy="-2" r="5" fill="#16a34a" />
      <circle cx="0" cy="4" r="5" fill="#4ade80" />
      <circle cx="0" cy="0" r="2.5" fill="#bbf7d0" />
    </g>
  );
}

export function Factory2DBlueprintMap({
  nodes,
  activeZoneId,
  staffByZone,
  onSelectZone,
  onEnter3D,
}: {
  nodes: Agent3DNode[];
  activeZoneId: string;
  staffByZone: Record<string, ZoneUserAccount[]>;
  onSelectZone: (zoneId: string, agentId: string) => void;
  onEnter3D: (zoneId: string) => void;
}) {
  return (
    <div className="relative w-full h-[calc(100vh-205px)] min-h-[600px] rounded-2xl border border-emerald-400/35 bg-[#05140f] p-2 sm:p-3 flex items-center justify-center overflow-hidden">
      <svg
        viewBox="0 0 1240 860"
        className="w-full h-full max-w-[1460px] select-none"
        role="img"
        aria-label="Sơ đồ mặt bằng 2D nhà máy 1.000m² POLOMIMIN & MAN PJ có biểu tượng thiết bị & nhân sự thực tế"
      >
        <defs>
          <pattern id="epoxyGridReal" width="24" height="24" patternUnits="userSpaceOnUse">
            <path
              d="M 24 0 L 0 0 0 24"
              fill="none"
              stroke="rgba(255,255,255,0.06)"
              strokeWidth="1"
            />
          </pattern>
          <linearGradient id="epoxyFloorGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#19984e" />
            <stop offset="50%" stopColor="#148543" />
            <stop offset="100%" stopColor="#11763b" />
          </linearGradient>
          <filter id="tableShadow" x="-10%" y="-10%" width="125%" height="125%">
            <feDropShadow dx="2" dy="4" stdDeviation="3" floodColor="#02120b" floodOpacity="0.45" />
          </filter>
        </defs>

        {/* KHỐI SÀN EPOXY XANH LÁ HÌNH CHỮ L (KHỚP 100% BẢN VẼ GỐC) */}
        <polygon
          points="18,18 818,18 818,306 1152,306 1152,836 18,836"
          fill="url(#epoxyFloorGrad)"
          stroke="#f8fafc"
          strokeWidth="11"
          strokeLinejoin="round"
        />
        <polygon
          points="22,22 814,22 814,310 1148,310 1148,832 22,832"
          fill="url(#epoxyGridReal)"
        />

        {/* HÀNH LANG LỐI ĐI CHÍNH TỪ CỔNG CHÍNH (CẠNH PHẢI) ĐI THẲNG SANG TRÁI */}
        <rect x="224" y="622" width="924" height="60" fill="rgba(22, 163, 74, 0.45)" />
        <line
          x1="230"
          y1="624"
          x2="1146"
          y2="624"
          stroke="#facc15"
          strokeWidth="3.5"
          strokeDasharray="10 6"
        />
        <line
          x1="230"
          y1="680"
          x2="1146"
          y2="680"
          stroke="#facc15"
          strokeWidth="3.5"
          strokeDasharray="10 6"
        />
        <text
          x="740"
          y="656"
          textAnchor="middle"
          fill="#fef08a"
          fontSize="11.5"
          fontWeight="900"
          letterSpacing="3"
        >
          ◀── LỐI ĐI CHÍNH TỪ CỔNG VÀO XƯỞNG (SÀN EPOXY · VẠCH VÀNG) ──◀
        </text>

        {/* CÁC BỨC TƯỜNG NGĂN PHÒNG & CỔNG THÔNG CHUẨN VIDEO */}
        {/* Tường ngang giữa Khu Cắt/NPL và Khu dưới: mở 2 cổng (Cổng Khu Cắt x=238..364 & Cổng Thông NPL x=618..676) */}
        <line x1="18" y1="447" x2="238" y2="447" stroke="#f8fafc" strokeWidth="9" />
        <line x1="364" y1="447" x2="618" y2="447" stroke="#f8fafc" strokeWidth="9" />
        <line x1="676" y1="447" x2="1152" y2="447" stroke="#f8fafc" strokeWidth="9" />
        <rect x="236" y="435" width="130" height="24" rx="5" fill="#0f2d52" stroke="#facc15" strokeWidth="2" />
        <text x="301" y="451" textAnchor="middle" fill="#ffffff" fontSize="9.5" fontWeight="900">
          CỔNG KHU CẮT VẢI
        </text>
        {/* Lối thông mở (không tường) giữa Đóng gói & 4 Bàn ủi đi thẳng lên Khu Soạn NPL */}
        <rect x="620" y="440" width="54" height="184" fill="rgba(22, 163, 74, 0.35)" />
        <line x1="647" y1="444" x2="647" y2="622" stroke="#facc15" strokeWidth="2.5" strokeDasharray="6 5" />
        <rect x="615" y="435" width="64" height="22" rx="5" fill="#065f46" stroke="#facc15" strokeWidth="1.8" />
        <text x="647" y="450" textAnchor="middle" fill="#fef08a" fontSize="8.5" fontWeight="900">
          ▲ CỔNG NPL
        </text>

        {/* Tường ngăn Khâu Cắt & Kho Vải (cửa mở thông y=170..240) */}
        <line x1="530" y1="18" x2="530" y2="168" stroke="#f8fafc" strokeWidth="9" />
        <line x1="530" y1="242" x2="530" y2="447" stroke="#f8fafc" strokeWidth="9" />

        {/* Tường & vách kính khu văn phòng dưới (có cánh cửa thông giữa Phòng ERP & Phòng Bán Hàng tại y=740..802) */}
        <line x1="226" y1="447" x2="226" y2="836" stroke="#f8fafc" strokeWidth="8" />
        <line x1="226" y1="684" x2="700" y2="684" stroke="#38bdf8" strokeWidth="6" />
        <line x1="472" y1="684" x2="472" y2="740" stroke="#f8fafc" strokeWidth="7" />
        <line x1="472" y1="802" x2="472" y2="836" stroke="#f8fafc" strokeWidth="7" />
        <line x1="472" y1="740" x2="472" y2="802" stroke="#22c55e" strokeWidth="4" strokeDasharray="5 4" />
        <line x1="702" y1="684" x2="702" y2="836" stroke="#f8fafc" strokeWidth="7" />

        {/* 2 CỔNG MẶT TIỀN CẠNH PHẢI (ĐÚNG 2 KHUNG ĐỎ) */}
        <rect x="1142" y="340" width="18" height="72" rx="4" fill="#ef4444" stroke="#fef08a" strokeWidth="2.5" />
        <rect x="1164" y="334" width="72" height="84" rx="8" fill="rgba(127, 29, 29, 0.94)" stroke="#f87171" strokeWidth="1.5" />
        <text x="1200" y="362" textAnchor="middle" fill="#fef08a" fontSize="10" fontWeight="900">
          ◀ CỔNG
        </text>
        <text x="1200" y="378" textAnchor="middle" fill="#ffffff" fontSize="9" fontWeight="800">
          LẤY HÀNG
        </text>
        <text x="1200" y="393" textAnchor="middle" fill="#ffffff" fontSize="9" fontWeight="800">
          GC &amp; NPL
        </text>

        <rect x="1142" y="616" width="18" height="72" rx="4" fill="#ef4444" stroke="#fef08a" strokeWidth="2.5" />
        <rect x="1164" y="612" width="72" height="80" rx="8" fill="rgba(185, 28, 28, 0.96)" stroke="#fef08a" strokeWidth="2" />
        <text x="1200" y="644" textAnchor="middle" fill="#fef08a" fontSize="10.5" fontWeight="900">
          ◀ CỔNG
        </text>
        <text x="1200" y="661" textAnchor="middle" fill="#ffffff" fontSize="10.5" fontWeight="900">
          CHÍNH
        </text>
        <text x="1200" y="676" textAnchor="middle" fill="#fecaca" fontSize="8.5" fontWeight="700">
          VÀO XƯỞNG
        </text>

        {/* 9 PHÂN KHU TƯƠNG TÁC + BIỂU TƯỢNG THIẾT BỊ & NHÂN SỰ THỰC TẾ */}
        {BLUEPRINT_ZONES.map((z) => {
          const isActive = activeZoneId === z.id;
          const node = nodes.find((n) => n.persona.agent_id === z.agentId);
          const zoneUsers = staffByZone[z.id] || [];
          const staffCount = zoneUsers.length;
          const seatSlots = ZONE_SEAT_SLOTS[z.id] || [];

          return (
            <g
              key={z.id}
              onClick={() => onSelectZone(z.id, z.agentId)}
              onDoubleClick={() => onEnter3D(z.id)}
              className="cursor-pointer"
            >
              <rect
                x={z.x}
                y={z.y}
                width={z.w}
                height={z.h}
                rx="8"
                fill={isActive ? "rgba(250, 204, 21, 0.14)" : "rgba(2, 24, 18, 0.1)"}
                stroke={isActive ? "#facc15" : "rgba(255,255,255,0.2)"}
                strokeWidth={isActive ? "4" : "1.5"}
              />

              {/* 1. KHU VỰC KHÂU CẮT: 2 BÀN CẮT 12M + VẢI TRẢI + MÁY TRẢI VẢI + PALLET VẢI + 4 THỢ CẮT */}
              {z.id === "khau-cat" && (
                <g>
                  {/* 4 Máy chuyên dụng dọc tường trái Khu Cắt: Ép trụ (đỏ), Mổ trụ (xanh lá), 2 Máy ép nhiệt (xanh biển) */}
                  {[
                    {
                      y: 78,
                      label: "ÉP TRỤ",
                      sub: "Máy ép trụ",
                      border: "#ef4444",
                      fill: "#7f1d1d",
                      plate: "#fca5a5",
                    },
                    {
                      y: 150,
                      label: "MỔ TRỤ",
                      sub: "Máy mổ trụ",
                      border: "#22c55e",
                      fill: "#14532d",
                      plate: "#86efac",
                    },
                    {
                      y: 222,
                      label: "ÉP NHIỆT",
                      sub: "Máy ép nhiệt 1",
                      border: "#0ea5e9",
                      fill: "#0c4a6e",
                      plate: "#7dd3fc",
                    },
                    {
                      y: 294,
                      label: "ÉP NHIỆT",
                      sub: "Máy ép nhiệt 2",
                      border: "#0ea5e9",
                      fill: "#0c4a6e",
                      plate: "#7dd3fc",
                    },
                  ].map((m, idx) => (
                    <g key={idx} filter="url(#tableShadow)">
                      <title>{m.sub}</title>
                      <rect
                        x="30"
                        y={m.y}
                        width="52"
                        height="62"
                        rx="5"
                        fill={m.fill}
                        stroke={m.border}
                        strokeWidth="2.5"
                      />
                      {/* Mâm ép / đầu máy nhìn từ trên xuống */}
                      <rect
                        x="38"
                        y={m.y + 8}
                        width="36"
                        height="26"
                        rx="3"
                        fill="#f8fafc"
                        stroke={m.plate}
                        strokeWidth="1.5"
                      />
                      <rect x="46" y={m.y + 14} width="20" height="14" rx="2" fill={m.border} opacity="0.85" />
                      <text
                        x="56"
                        y={m.y + 50}
                        textAnchor="middle"
                        fill="#ffffff"
                        fontSize="7.5"
                        fontWeight="900"
                      >
                        {m.label}
                      </text>
                    </g>
                  ))}

                  {/* BÀN CẮT POLOMIMIN (Vải xanh navy + đường sơ đồ rập + máy trải vải) */}
                  <rect x="92" y="76" width="152" height="292" rx="4" fill="none" stroke="#facc15" strokeWidth="3.5" />
                  <g filter="url(#tableShadow)">
                    <rect x="102" y="86" width="132" height="272" rx="4" fill="#f8fafc" stroke="#334155" strokeWidth="1.5" />
                    <rect x="109" y="102" width="118" height="240" rx="2" fill="#1e3a5f" />
                    {/* Đường phấn sơ đồ rập cắt áo */}
                    <rect x="118" y="114" width="44" height="54" rx="4" fill="none" stroke="rgba(255,255,255,0.45)" strokeWidth="1" strokeDasharray="4 3" />
                    <rect x="172" y="114" width="44" height="54" rx="4" fill="none" stroke="rgba(255,255,255,0.45)" strokeWidth="1" strokeDasharray="4 3" />
                    <rect x="118" y="256" width="98" height="62" rx="4" fill="none" stroke="rgba(255,255,255,0.4)" strokeWidth="1" strokeDasharray="4 3" />
                    {/* Thanh máy trải vải kim loại */}
                    <rect x="98" y="92" width="140" height="12" rx="3" fill="#cbd5e1" stroke="#475569" strokeWidth="1.5" />
                    <rect x="122" y="192" width="92" height="44" rx="4" fill="rgba(255,255,255,0.95)" />
                    <text x="168" y="210" textAnchor="middle" fill="#475569" fontSize="9.5" fontWeight="800">
                      ✂️ BÀN CẮT
                    </text>
                    <text x="168" y="226" textAnchor="middle" fill="#0A4F3C" fontSize="12" fontWeight="900">
                      POLOMIMIN
                    </text>
                  </g>

                  {/* BÀN CẮT MAN PJ (Vải xám tiêu + máy trải vải) */}
                  <rect x="284" y="76" width="152" height="292" rx="4" fill="none" stroke="#facc15" strokeWidth="3.5" />
                  <g filter="url(#tableShadow)">
                    <rect x="294" y="86" width="132" height="272" rx="4" fill="#f8fafc" stroke="#334155" strokeWidth="1.5" />
                    <rect x="301" y="102" width="118" height="240" rx="2" fill="#94a3b8" />
                    <rect x="310" y="114" width="44" height="54" rx="4" fill="none" stroke="rgba(15,23,42,0.4)" strokeWidth="1" strokeDasharray="4 3" />
                    <rect x="364" y="114" width="44" height="54" rx="4" fill="none" stroke="rgba(15,23,42,0.4)" strokeWidth="1" strokeDasharray="4 3" />
                    <rect x="290" y="92" width="140" height="12" rx="3" fill="#cbd5e1" stroke="#475569" strokeWidth="1.5" />
                    <rect x="314" y="192" width="92" height="44" rx="4" fill="rgba(255,255,255,0.95)" />
                    <text x="360" y="210" textAnchor="middle" fill="#475569" fontSize="9.5" fontWeight="800">
                      ✂️ BÀN CẮT
                    </text>
                    <text x="360" y="226" textAnchor="middle" fill="#0f172a" fontSize="12" fontWeight="900">
                      MAN PJ
                    </text>
                  </g>

                  {/* Kệ chất hàng thành phẩm sau đóng gói — Góc dưới-trái Khu Cắt */}
                  <g filter="url(#tableShadow)">
                    <title>Kệ chất hàng thành phẩm sau đóng gói (Góc dưới-trái Khu Cắt)</title>
                    <rect x="30" y="382" width="206" height="20" rx="3" fill="#0f172a" stroke="#38bdf8" strokeWidth="1.5" />
                    {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
                      <rect
                        key={i}
                        x={36 + i * 24}
                        y="386"
                        width="18"
                        height="12"
                        rx="2"
                        fill={["#1e3a8a", "#f8fafc", "#3f6212", "#cbd5e1", "#111827", "#d6d3d1"][i % 6]}
                      />
                    ))}
                    <text x="133" y="378" textAnchor="middle" fill="#bae6fd" fontSize="8" fontWeight="900">
                      📦 KỆ CHẤT HÀNG THÀNH PHẨM
                    </text>
                  </g>

                  {/* Kệ chất hàng thành phẩm sau đóng gói — Dọc tường phải Khu Cắt */}
                  <g filter="url(#tableShadow)">
                    <title>Kệ chất hàng thành phẩm sau đóng gói (Tường phải Khu Cắt)</title>
                    <rect x="494" y="246" width="22" height="156" rx="3" fill="#0f172a" stroke="#38bdf8" strokeWidth="1.5" />
                    {[0, 1, 2, 3, 4, 5, 6].map((i) => (
                      <rect
                        key={i}
                        x="498"
                        y={252 + i * 21}
                        width="14"
                        height="16"
                        rx="2"
                        fill={["#1e3a8a", "#f8fafc", "#3f6212", "#cbd5e1", "#111827", "#d6d3d1"][i % 6]}
                      />
                    ))}
                  </g>
                </g>
              )}

              {/* 2. KHU VỰC KHO VẢI: 3 DÃY KỆ SẮT CHỨA CUỘN VẢI ĐỦ MÀU + XE ĐẨY VẢI */}
              {z.id === "kho-vai" && (
                <g>
                  {[0, 1, 2].map((col) => (
                    <g key={col} filter="url(#tableShadow)">
                      <rect
                        x={552 + col * 86}
                        y={72}
                        width={72}
                        height={186}
                        rx="4"
                        fill="#0f291e"
                        stroke="#facc15"
                        strokeWidth="2.5"
                      />
                      {/* Thanh kệ sắt xanh dương */}
                      <line x1={554 + col * 86} y1={72} x2={554 + col * 86} y2={258} stroke="#38bdf8" strokeWidth="2.5" />
                      <line x1={622 + col * 86} y1={72} x2={622 + col * 86} y2={258} stroke="#38bdf8" strokeWidth="2.5" />
                      {[0, 1, 2, 3, 4, 5, 6].map((row) => {
                        const c = ["#dc2626", "#1e3a8a", "#f8fafc", "#3f6212", "#334155", "#eab308", "#d6d3d1"][(col * 2 + row) % 7];
                        return (
                          <g key={row}>
                            <rect
                              x={559 + col * 86}
                              y={81 + row * 24}
                              width={58}
                              height={15}
                              rx="7"
                              fill={c}
                              stroke="rgba(0,0,0,0.35)"
                              strokeWidth="1"
                            />
                            <circle cx={563 + col * 86} cy={88.5 + row * 24} r="3" fill="rgba(255,255,255,0.45)" />
                          </g>
                        );
                      })}
                    </g>
                  ))}
                </g>
              )}

              {/* 3. KHU VỰC SOẠN NGUYÊN PHỤ LIỆU: Ô SOẠN + KHAY PHỤ LIỆU + 2 DÃY KỆ DÀI */}
              {z.id === "soan-npl" && (
                <g>
                  <rect x="554" y="344" width="158" height="72" rx="5" fill="rgba(6, 78, 59, 0.55)" stroke="#facc15" strokeWidth="3" />
                  {/* Khay chỉ, nút, bo cổ trong ô soạn */}
                  <rect x="566" y="356" width="38" height="22" rx="3" fill="#e2e8f0" />
                  <rect x="612" y="356" width="38" height="22" rx="3" fill="#fde68a" />
                  <rect x="658" y="356" width="42" height="22" rx="3" fill="#bfdbfe" />
                  <text x="633" y="401" textAnchor="middle" fill="#fef08a" fontSize="10" fontWeight="900">
                    🧵 Ô SOẠN NPL · CHỈ · BO · NÚT
                  </text>

                  {/* 2 dãy kệ phụ liệu dẫn thẳng ra Cổng Lấy Hàng GC & NPL */}
                  <line x1="738" y1="348" x2="1136" y2="348" stroke="#facc15" strokeWidth="3.5" />
                  <line x1="738" y1="414" x2="1136" y2="414" stroke="#facc15" strokeWidth="3.5" />
                  {[0, 1, 2, 3, 4].map((k) => (
                    <g key={k} filter="url(#tableShadow)">
                      <rect x={752 + k * 74} y="356" width="60" height="22" rx="3" fill="#f8fafc" stroke="#38bdf8" strokeWidth="1.2" />
                      <rect x={752 + k * 74} y="384" width="60" height="22" rx="3" fill="#cbd5e1" stroke="#38bdf8" strokeWidth="1.2" />
                    </g>
                  ))}
                </g>
              )}

              {/* 4. PHÒNG THIẾT KẾ ĐI SƠ ĐỒ & TẠO LỆNH CẮT: PLOTTER + BÀN CAD + GHẾ XOAY + CÂY XANH */}
              {z.id === "thiet-ke-so-do" && (
                <g>
                  {/* Máy in sơ đồ Plotter khổ lớn + cuộn giấy trắng có rập */}
                  <g filter="url(#tableShadow)">
                    <rect x="42" y="492" width="156" height="26" rx="4" fill="#1e293b" stroke="#94a3b8" strokeWidth="1.5" />
                    <rect x="58" y="514" width="124" height="24" rx="2" fill="#f8fafc" stroke="#cbd5e1" strokeWidth="1" />
                    <line x1="68" y1="524" x2="170" y2="524" stroke="#94a3b8" strokeWidth="1" strokeDasharray="4 3" />
                    <text x="120" y="509" textAnchor="middle" fill="#38bdf8" fontSize="9" fontWeight="900">
                      🖨️ MÁY IN PLOTTER
                    </text>
                  </g>

                  {/* 2 Bàn máy tính CAD bên phải + màn hình */}
                  {[562, 658].map((by, idx) => (
                    <g key={by} filter="url(#tableShadow)">
                      <rect x="142" y={by} width="58" height="74" rx="4" fill="#f8fafc" stroke="#475569" strokeWidth="1.2" />
                      <rect x="180" y={by + 16} width="12" height="42" rx="2" fill="#0f172a" stroke="#38bdf8" strokeWidth="1.5" />
                      <text x="74" y={by + 38} textAnchor="middle" fill="#fef08a" fontSize="9.5" fontWeight="900">
                        {idx === 0 ? "📐 ĐI SƠ ĐỒ" : "📋 TẠO LỆNH"}
                      </text>
                    </g>
                  ))}
                  <PlantIcon x={48} y={765} />
                </g>
              )}

              {/* 5. KHU VỰC GẤP XẾP ĐÓNG GÓI THÀNH PHẨM: BÀN DÀI + ÁO POLO ĐỦ MÀU + THÙNG CARTON + 3 NV */}
              {z.id === "dong-goi-tp" && (
                <g>
                  <path
                    d="M 254 494 L 254 584 L 598 584 L 598 494"
                    fill="none"
                    stroke="#facc15"
                    strokeWidth="3.5"
                  />
                  {/* Kệ chất hàng thành phẩm sau đóng gói dọc tường trên Khu Đóng Gói */}
                  <g filter="url(#tableShadow)">
                    <title>Kệ chất hàng thành phẩm sau đóng gói (Khu Đóng Gói)</title>
                    <rect x="260" y="484" width="224" height="20" rx="3" fill="#0f172a" stroke="#38bdf8" strokeWidth="1.5" />
                    {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
                      <rect
                        key={i}
                        x={265 + i * 24}
                        y="488"
                        width="18"
                        height="12"
                        rx="2"
                        fill={["#1e3a8a", "#f8fafc", "#111827", "#3f6212", "#d6d3d1", "#cbd5e1"][i % 6]}
                      />
                    ))}
                  </g>
                  {/* Thùng carton đóng hàng bên phải */}
                  {[0, 1, 2].map((c) => (
                    <g key={c} filter="url(#tableShadow)">
                      <rect x={496 + c * 32} y={484} width="26" height="22" rx="3" fill="#b45309" stroke="#fde68a" strokeWidth="1" />
                      <line x1={496 + c * 32} y1={495} x2={522 + c * 32} y2={495} stroke="#fef08a" strokeWidth="1.2" />
                    </g>
                  ))}
                  {/* Bàn gấp xếp & đóng túi Ri */}
                  <g filter="url(#tableShadow)">
                    <rect x="266" y="528" width="320" height="48" rx="5" fill="#f8fafc" stroke="#334155" strokeWidth="1.5" />
                    <FoldedPoloIcon x={278} y={539} color="#1e3a8a" />
                    <FoldedPoloIcon x={312} y={539} color="#e2e8f0" />
                    <FoldedPoloIcon x={346} y={539} color="#111827" />
                    <FoldedPoloIcon x={380} y={539} color="#d6d3d1" />
                    <FoldedPoloIcon x={414} y={539} color="#3f6212" />
                    <FoldedPoloIcon x={448} y={539} color="#1e3a8a" />
                    <FoldedPoloIcon x={482} y={539} color="#ffffff" />
                    <rect x="526" y="534" width="44" height="34" rx="3" fill="#d97706" stroke="#fef08a" strokeWidth="1.2" />
                  </g>
                </g>
              )}

              {/* 6. KHU VỰC 4 BÀN ỦI & 3 MÁY KHUY NÚT: 4 BÀN ỦI + BÌNH HƠI + ÁO */}
              {z.id === "khu-ui" && (
                <g>
                  <rect x="688" y="486" width="444" height="114" rx="4" fill="none" stroke="#facc15" strokeWidth="3.5" />
                  {[1, 2, 3, 4].map((idx) => {
                    const bx = 698 + (idx - 1) * 108;
                    return (
                      <g key={idx}>
                        <g filter="url(#tableShadow)">
                          <rect x={bx} y={496} width="76" height="44" rx="4" fill="#ffffff" stroke="#0f172a" strokeWidth="1.2" />
                          <FoldedPoloIcon x={bx + 25} y={505} color={idx % 2 === 0 ? "#1e3a8a" : "#334155"} />
                          <rect x={bx + 80} y={504} width="17" height="28" rx="4" fill="#cbd5e1" stroke="#475569" strokeWidth="1.2" />
                          <circle cx={bx + 88.5} cy={514} r="4" fill="#38bdf8" />
                        </g>
                        <text x={bx + 38} y={578} textAnchor="middle" fill="#fef08a" fontSize="9.5" fontWeight="900">
                          ♨️ Bàn ủi {idx}
                        </text>
                      </g>
                    );
                  })}
                </g>
              )}

              {/* 7. PHÒNG HỆ THỐNG ỨNG DỤNG (MIMIN ERP) & BÀN BAN GIÁM ĐỐC */}
              {z.id === "he-thong-ung-dung" && (
                <g>
                  <g filter="url(#tableShadow)">
                    <rect x="266" y="726" width="38" height="68" rx="4" fill="#78350f" stroke="#facc15" strokeWidth="2" />
                    <rect x="284" y="744" width="12" height="32" rx="2" fill="#0f172a" stroke="#facc15" strokeWidth="1" />
                  </g>
                  <rect x="240" y="715" width="76" height="14" rx="4" fill="#78350f" stroke="#facc15" strokeWidth="1" />
                  <text x="278" y="725" textAnchor="middle" fill="#fef08a" fontSize="7.5" fontWeight="900">
                    👑 BAN GIÁM ĐỐC
                  </text>

                  <g filter="url(#tableShadow)">
                    <rect x="322" y="726" width="64" height="28" rx="3" fill="#ffffff" stroke="#475569" strokeWidth="1" />
                    <rect x="394" y="726" width="64" height="28" rx="3" fill="#ffffff" stroke="#475569" strokeWidth="1" />
                    <rect x="336" y="732" width="36" height="9" rx="2" fill="#0ea5e9" />
                    <rect x="408" y="732" width="36" height="9" rx="2" fill="#0ea5e9" />
                  </g>
                </g>
              )}

              {/* 8. PHÒNG BÁN HÀNG & TRƯNG BÀY MẪU */}
              {z.id === "ban-hang-trung-bay" && (
                <g>
                  <rect x="498" y="718" width="178" height="14" rx="4" fill="#1e293b" stroke="#94a3b8" strokeWidth="1" />
                  {["#ffffff", "#1e3a8a", "#38bdf8", "#3f6212", "#991b1b", "#111827", "#d6d3d1"].map((c, idx) => (
                    <rect key={idx} x={506 + idx * 24} y={720} width="16" height="10" rx="2" fill={c} />
                  ))}
                  <g filter="url(#tableShadow)">
                    <rect x="536" y="748" width="102" height="34" rx="4" fill="#ffffff" stroke="#0A4F3C" strokeWidth="1.2" />
                    <FoldedPoloIcon x={548} y={752} color="#1e3a8a" />
                    <FoldedPoloIcon x={578} y={752} color="#cbd5e1" />
                    <FoldedPoloIcon x={608} y={752} color="#3f6212" />
                  </g>
                  <PlantIcon x={674} y={768} />
                </g>
              )}

              {/* 9. KHU VỰC GIAO HÀNG GIA CÔNG */}
              {z.id === "giao-hang-gia-cong" && (
                <g>
                  <rect x="724" y="722" width="404" height="84" rx="4" fill="rgba(6, 78, 59, 0.42)" stroke="#facc15" strokeWidth="3.5" />
                  <g filter="url(#tableShadow)">
                    <rect x="738" y="736" width="118" height="44" rx="4" fill="#ffffff" stroke="#334155" strokeWidth="1.2" />
                    <rect x="778" y="742" width="36" height="10" rx="2" fill="#0f172a" />
                    <text x="797" y="772" textAnchor="middle" fill="#0A4F3C" fontSize="8.5" fontWeight="900">
                      📋 QUẦY PHIẾU GC
                    </text>
                  </g>

                  {/* 2 Xe đẩy lồng thép */}
                  {[874, 920].map((tx) => (
                    <g key={tx} filter="url(#tableShadow)">
                      <rect x={tx} y="736" width="36" height="52" rx="3" fill="#475569" stroke="#cbd5e1" strokeWidth="1.5" />
                      <line x1={tx + 12} y1="736" x2={tx + 12} y2="788" stroke="#94a3b8" strokeWidth="1" />
                      <line x1={tx + 24} y1="736" x2={tx + 24} y2="788" stroke="#94a3b8" strokeWidth="1" />
                    </g>
                  ))}

                  {/* Bao hàng gia công & Thùng carton xuất xưởng */}
                  {[0, 1, 2, 3].map((b) => (
                    <g key={b} filter="url(#tableShadow)">
                      <circle cx={984 + b * 36} cy={748} r={13} fill={b % 2 === 0 ? "#374151" : "#3f6212"} stroke="#facc15" strokeWidth="1.5" />
                      <rect x={972 + b * 36} y={766} width="24" height="20" rx="3" fill="#b45309" stroke="#fde68a" strokeWidth="1" />
                    </g>
                  ))}

                  {/* Kệ chất hàng thành phẩm sau đóng gói dọc tường dưới Khu Giao Hàng Gia Công */}
                  <g filter="url(#tableShadow)">
                    <title>Kệ chất hàng thành phẩm sau đóng gói (Tường dưới Khu Giao Hàng)</title>
                    <rect x="786" y="806" width="244" height="16" rx="3" fill="#0f172a" stroke="#38bdf8" strokeWidth="1.5" />
                    {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => (
                      <rect
                        key={i}
                        x={791 + i * 24}
                        y="809"
                        width="18"
                        height="10"
                        rx="2"
                        fill={["#1e3a8a", "#f8fafc", "#3f6212", "#cbd5e1", "#111827", "#d6d3d1"][i % 6]}
                      />
                    ))}
                  </g>
                </g>
              )}

              {/* NHÂN SỰ THỰC TẾ TRONG KHU (1 NGƯỜI = 1 TÀI KHOẢN HỆ THỐNG) */}
              {zoneUsers.slice(0, seatSlots.length).map((u, idx) => {
                const slot = seatSlots[idx];
                if (!slot) return null;
                return (
                  <g key={u.id}>
                    <title>{`${u.name} (@${u.username} · ${u.role} · ${u.email})`}</title>
                    <TopDownWorker
                      x={slot.x}
                      y={slot.y}
                      shirt={slot.shirt}
                      rotate={slot.rotate}
                      label={u.username}
                      isOnline={u.isOnline}
                    />
                  </g>
                );
              })}

              {/* HEADER LABEL + DIỆN TÍCH */}
              <rect
                x={z.x + 8}
                y={z.y + 8}
                width={Math.min(z.w - 72, 265)}
                height={22}
                rx="6"
                fill="rgba(2, 24, 18, 0.92)"
              />
              <text x={z.x + 15} y={z.y + 23} fill="#fef08a" fontSize="10.5" fontWeight="900">
                {z.title}
              </text>

              <rect
                x={z.x + z.w - 58}
                y={z.y + 8}
                width={50}
                height={22}
                rx="6"
                fill="rgba(2, 24, 18, 0.92)"
              />
              <text x={z.x + z.w - 33} y={z.y + 23} textAnchor="middle" fill="#ffffff" fontSize="10.5" fontWeight="800">
                {z.areaM2}m²
              </text>

              {/* FOOTER PILLS: SỐ USER + AI QUẢN LÝ */}
              <rect
                x={z.x + 8}
                y={z.y + z.h - 26}
                width={64}
                height={19}
                rx="9.5"
                fill="rgba(2, 24, 18, 0.94)"
                stroke="#facc15"
                strokeWidth="1.2"
              />
              <text x={z.x + 40} y={z.y + z.h - 13} textAnchor="middle" fill="#bef264" fontSize="9.5" fontWeight="800">
                ● {staffCount} User
              </text>

              {node && (
                <>
                  <rect
                    x={z.x + z.w - 110}
                    y={z.y + z.h - 26}
                    width={102}
                    height={19}
                    rx="9.5"
                    fill="rgba(6, 78, 59, 0.96)"
                    stroke="#34d399"
                    strokeWidth="1.2"
                  />
                  <text x={z.x + z.w - 59} y={z.y + z.h - 13} textAnchor="middle" fill="#ecfdf5" fontSize="9.5" fontWeight="800">
                    QL: {node.persona.name.split(" ")[0]}
                  </text>
                </>
              )}
            </g>
          );
        })}
      </svg>

      {/* CHÚ THÍCH NHANH */}
      <div className="pointer-events-none absolute bottom-3 left-3 rounded-lg bg-slate-950/85 border border-white/15 px-2.5 py-1 text-[10px] text-emerald-200">
        Bấm 1 lần chọn khu &amp; Chat AI · Bấm đúp để bước thẳng vào 3D đi như người thật
      </div>
    </div>
  );
}
