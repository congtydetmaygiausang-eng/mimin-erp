"use client";

import type { Agent3DNode } from "./Agent3DStage";

interface BlueprintZone {
  id: string;
  agentId: string;
  title: string;
  subtitle: string;
  areaM2: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

// Tọa độ kiến trúc 100% khớp video tham quan 1:26 (từ Cổng chính bên dưới đi thẳng lên Khu Cắt & Kho Vải phía trên)
// Canvas viewBox: 0 0 1200 760
const BLUEPRINT_ZONES: BlueprintZone[] = [
  {
    id: "khau-cat",
    agentId: "minh",
    title: "KHU VỰC CẮT VẢI",
    subtitle: "2 Bàn cắt 12m · POLOMIMIN & MAN PJ",
    areaM2: 240,
    x: 24,
    y: 24,
    w: 710,
    h: 256,
  },
  {
    id: "kho-vai",
    agentId: "lan",
    title: "KHU VỰC KHO VẢI",
    subtitle: "3 Dãy kệ cuộn vải bọc nilon đủ màu",
    areaM2: 130,
    x: 748,
    y: 24,
    w: 428,
    h: 256,
  },
  {
    id: "thiet-ke-so-do",
    agentId: "mimin_help",
    title: "PHÒNG THIẾT KẾ ĐI SƠ ĐỒ",
    subtitle: "Máy in Plotter · Tạo lệnh cắt",
    areaM2: 80,
    x: 24,
    y: 294,
    w: 310,
    h: 124,
  },
  {
    id: "he-thong-ung-dung",
    agentId: "mavis",
    title: "PHÒNG HỆ THỐNG MIMIN ERP",
    subtitle: "Vách kính · Đèn PJ MAN PJ · 3 PC",
    areaM2: 60,
    x: 24,
    y: 430,
    w: 310,
    h: 112,
  },
  {
    id: "ban-hang-trung-bay",
    agentId: "vy",
    title: "PHÒNG BÁN HÀNG & TRƯNG BÀY",
    subtitle: "Vách kính · Studio & Tiếp khách sỉ",
    areaM2: 60,
    x: 24,
    y: 554,
    w: 310,
    h: 82,
  },
  {
    id: "giao-hang-gia-cong",
    agentId: "ha",
    title: "KHU GIAO NHẬN HÀNG GIA CÔNG",
    subtitle: "May thành phẩm · MAN PJ | POLOMIMIN",
    areaM2: 100,
    x: 24,
    y: 648,
    w: 390,
    h: 88,
  },
  {
    id: "dong-goi-tp",
    agentId: "lan",
    title: "GẤP XẾP ĐÓNG GÓI THÀNH PHẨM",
    subtitle: "Đóng túi Ri · Kệ kho TP kịch trần",
    areaM2: 120,
    x: 500,
    y: 294,
    w: 676,
    h: 196,
  },
  {
    id: "soan-npl",
    agentId: "lan",
    title: "KHU SOẠN NGUYÊN PHỤ LIỆU",
    subtitle: "Cửa sắt xanh · Kệ bo cổ, chỉ, nhãn",
    areaM2: 110,
    x: 916,
    y: 504,
    w: 260,
    h: 232,
  },
  {
    id: "khu-ui",
    agentId: "minh",
    title: "KHÂU KHUY NÚT & 4 BÀN ỦI HƠI",
    subtitle: "3 Máy khuy nút · Chuẩn bị & Thao tác ủi",
    areaM2: 100,
    x: 500,
    y: 504,
    w: 402,
    h: 232,
  },
];

export function Factory2DBlueprintMap({
  nodes,
  activeZoneId,
  staffCountByZone,
  onSelectZone,
  onEnter3D,
}: {
  nodes: Agent3DNode[];
  activeZoneId: string;
  staffCountByZone: Record<string, number>;
  onSelectZone: (zoneId: string, agentId: string) => void;
  onEnter3D: (zoneId: string) => void;
}) {
  return (
    <div className="relative w-full h-[calc(100vh-205px)] min-h-[600px] rounded-2xl border border-emerald-400/35 bg-[#061812] p-2 sm:p-3 flex items-center justify-center overflow-hidden">
      <svg
        viewBox="0 0 1200 760"
        className="w-full h-full max-w-[1440px] select-none"
        role="img"
        aria-label="Sơ đồ kiến trúc 2D nhà máy 1.000m² POLOMIMIN & MAN PJ có đầy đủ tường ngăn theo video thực tế"
      >
        <defs>
          <pattern id="epoxyGrid" width="24" height="24" patternUnits="userSpaceOnUse">
            <path
              d="M 24 0 L 0 0 0 24"
              fill="none"
              stroke="rgba(255,255,255,0.06)"
              strokeWidth="1"
            />
          </pattern>
        </defs>

        {/* SÀN EPOXY XANH LÁ TOÀN NHÀ MÁY */}
        <rect
          x="16"
          y="16"
          width="1168"
          height="728"
          rx="14"
          fill="#158546"
          stroke="#e2e8f0"
          strokeWidth="10"
        />
        <rect x="20" y="20" width="1160" height="720" rx="10" fill="url(#epoxyGrid)" />

        {/* HÀNH LANG LỐI ĐI CHÍNH TỪ CỔNG CHÍNH (DƯỚI) LÊN CỔNG KHU CẮT (TRÊN) */}
        <rect x="414" y="284" width="84" height="456" fill="#17944e" />
        <line
          x1="418"
          y1="290"
          x2="418"
          y2="736"
          stroke="#facc15"
          strokeWidth="4"
          strokeDasharray="10 6"
        />
        <line
          x1="494"
          y1="290"
          x2="494"
          y2="736"
          stroke="#facc15"
          strokeWidth="4"
          strokeDasharray="10 6"
        />
        <text
          x="456"
          y="530"
          textAnchor="middle"
          fill="#fef08a"
          fontSize="12"
          fontWeight="800"
          transform="rotate(-90 456 530)"
          letterSpacing="3"
        >
          LỐI ĐI CHÍNH · VẠCH VÀNG AN TOÀN
        </text>

        {/* CỔNG CHÍNH CỬA XẾP TRẮNG (DƯỚI CÙNG) */}
        <rect x="414" y="734" width="86" height="14" fill="#38bdf8" rx="3" />
        <text
          x="457"
          y="756"
          textAnchor="middle"
          fill="#fef08a"
          fontSize="12"
          fontWeight="900"
        >
          ▲ CỔNG CHÍNH VÀO XƯỞNG
        </text>

        {/* BỨC TƯỜNG NGĂN CHÍNH (TRẮNG DÀY) & CÁC CỬA THÔNG PHÒNG CHUẨN VIDEO */}
        {/* Tường ngang ngăn Khu Cắt/Kho Vải với khu dưới (có cổng vòm mở tại x=414..510) */}
        <line x1="20" y1="286" x2="410" y2="286" stroke="#f8fafc" strokeWidth="10" />
        <line x1="510" y1="286" x2="1180" y2="286" stroke="#f8fafc" strokeWidth="10" />
        {/* Biển cổng vòm Khu vực cắt vải */}
        <rect x="386" y="274" width="146" height="24" rx="5" fill="#0f2d52" stroke="#facc15" strokeWidth="2" />
        <text x="459" y="290" textAnchor="middle" fill="#ffffff" fontSize="10" fontWeight="900">
          CỔNG KHU VỰC CẮT VẢI
        </text>

        {/* Tường dọc ngăn Khu Cắt & Kho Vải (có cửa mở thông ở y=155..225) */}
        <line x1="741" y1="20" x2="741" y2="152" stroke="#f8fafc" strokeWidth="10" />
        <line x1="741" y1="226" x2="741" y2="286" stroke="#f8fafc" strokeWidth="10" />

        {/* Tường dọc & vách kính khối Văn phòng bên trái (Sơ đồ / ERP / Trưng bày) */}
        <line x1="340" y1="290" x2="340" y2="640" stroke="#38bdf8" strokeWidth="7" />
        <line x1="20" y1="424" x2="340" y2="424" stroke="#f8fafc" strokeWidth="8" />
        <line x1="20" y1="548" x2="340" y2="548" stroke="#f8fafc" strokeWidth="8" />
        <line x1="20" y1="642" x2="414" y2="642" stroke="#f8fafc" strokeWidth="8" />

        {/* Tường khung sắt xanh ngăn Khâu Ủi & Khu Soạn NPL (có cửa mở y=555..615) */}
        <line x1="909" y1="498" x2="909" y2="555" stroke="#86efac" strokeWidth="8" />
        <line x1="909" y1="615" x2="909" y2="740" stroke="#86efac" strokeWidth="8" />
        <line x1="500" y1="497" x2="1180" y2="497" stroke="#facc15" strokeWidth="4" strokeDasharray="8 5" />

        {/* 9 PHÂN KHU TƯƠNG TÁC + NỘI THẤT CHI TIẾT ĐÚNG VIDEO */}
        {BLUEPRINT_ZONES.map((z) => {
          const isActive = activeZoneId === z.id;
          const node = nodes.find((n) => n.persona.agent_id === z.agentId);
          const staffCount = staffCountByZone[z.id] ?? 1;

          return (
            <g
              key={z.id}
              onClick={() => onSelectZone(z.id, z.agentId)}
              onDoubleClick={() => onEnter3D(z.id)}
              className="cursor-pointer group"
            >
              {/* Nền phòng */}
              <rect
                x={z.x}
                y={z.y}
                width={z.w}
                height={z.h}
                rx="8"
                fill={isActive ? "rgba(250, 204, 21, 0.14)" : "rgba(4, 35, 25, 0.22)"}
                stroke={isActive ? "#facc15" : "rgba(255,255,255,0.22)"}
                strokeWidth={isActive ? "4" : "1.5"}
              />

              {/* NỘI THẤT KIẾN TRÚC TỪNG KHU */}
              {z.id === "khau-cat" && (
                <g>
                  {/* 2 Bàn cắt 12m viền vàng */}
                  <rect x="64" y="64" width="275" height="172" rx="6" fill="none" stroke="#facc15" strokeWidth="3" />
                  <rect x="76" y="76" width="251" height="148" rx="4" fill="#1e3a5f" stroke="#ffffff" strokeWidth="3" />
                  <text x="201" y="148" textAnchor="middle" fill="#ffffff" fontSize="14" fontWeight="900">
                    BÀN CẮT POLOMIMIN
                  </text>
                  <text x="201" y="168" textAnchor="middle" fill="#93c5fd" fontSize="11" fontWeight="700">
                    Dài 12m · Máy trải vải tự động
                  </text>

                  <rect x="380" y="64" width="275" height="172" rx="6" fill="none" stroke="#facc15" strokeWidth="3" />
                  <rect x="392" y="76" width="251" height="148" rx="4" fill="#cbd5e1" stroke="#ffffff" strokeWidth="3" />
                  <text x="517" y="148" textAnchor="middle" fill="#0f172a" fontSize="14" fontWeight="900">
                    BÀN CẮT MAN PJ
                  </text>
                  <text x="517" y="168" textAnchor="middle" fill="#334155" fontSize="11" fontWeight="700">
                    Dài 12m · Cắt chuẩn sơ đồ
                  </text>
                </g>
              )}

              {z.id === "kho-vai" && (
                <g>
                  {[0, 1, 2].map((col) => (
                    <g key={col}>
                      <rect
                        x={780 + col * 128}
                        y={68}
                        width={102}
                        height={166}
                        rx="4"
                        fill="rgba(6,78,59,0.55)"
                        stroke="#facc15"
                        strokeWidth="2.5"
                      />
                      {[0, 1, 2, 3, 4, 5].map((row) => (
                        <rect
                          key={row}
                          x={790 + col * 128}
                          y={78 + row * 25}
                          width={82}
                          height={16}
                          rx="8"
                          fill={["#dc2626", "#1e3a8a", "#f8fafc", "#3f6212", "#334155", "#d6d3d1"][(col + row) % 6]}
                        />
                      ))}
                    </g>
                  ))}
                </g>
              )}

              {z.id === "thiet-ke-so-do" && (
                <g>
                  <rect x="40" y="336" width="120" height="28" rx="4" fill="#0f172a" stroke="#94a3b8" strokeWidth="2" />
                  <text x="100" y="354" textAnchor="middle" fill="#e2e8f0" fontSize="10" fontWeight="800">
                    MÁY IN PLOTTER
                  </text>
                  <rect x="180" y="336" width="134" height="58" rx="4" fill="#f8fafc" />
                  <text x="247" y="369" textAnchor="middle" fill="#0f172a" fontSize="10" fontWeight="800">
                    Bàn tạo lệnh cắt
                  </text>
                </g>
              )}

              {z.id === "he-thong-ung-dung" && (
                <g>
                  <rect x="44" y="472" width="110" height="44" rx="4" fill="#ffffff" stroke="#06b6d4" strokeWidth="2.5" />
                  <text x="99" y="498" textAnchor="middle" fill="#0A4F3C" fontSize="11" fontWeight="900">
                    PJ · MAN PJ
                  </text>
                  <rect x="174" y="468" width="142" height="52" rx="4" fill="#0f172a" stroke="#38bdf8" strokeWidth="2" />
                  <text x="245" y="498" textAnchor="middle" fill="#7dd3fc" fontSize="10" fontWeight="800">
                    3 PC · MIMIN ERP
                  </text>
                </g>
              )}

              {z.id === "ban-hang-trung-bay" && (
                <g>
                  <rect x="44" y="592" width="135" height="30" rx="4" fill="#ffffff" />
                  <text x="111" y="611" textAnchor="middle" fill="#0A4F3C" fontSize="10" fontWeight="800">
                    Bàn mẫu &amp; Studio
                  </text>
                  <rect x="196" y="592" width="118" height="30" rx="4" fill="#0f172a" stroke="#34d399" strokeWidth="1.5" />
                  <text x="255" y="611" textAnchor="middle" fill="#a7f3d0" fontSize="10" fontWeight="800">
                    TV · Giá áo
                  </text>
                </g>
              )}

              {z.id === "giao-hang-gia-cong" && (
                <g>
                  {[0, 1, 2, 3, 4, 5].map((i) => (
                    <circle
                      key={i}
                      cx={64 + i * 54}
                      cy={704}
                      r={18}
                      fill={i % 2 === 0 ? "#374151" : "#3f6212"}
                      stroke="#facc15"
                      strokeWidth="2"
                    />
                  ))}
                </g>
              )}

              {z.id === "dong-goi-tp" && (
                <g>
                  <rect x="528" y="346" width="380" height="106" rx="6" fill="rgba(6,78,59,0.5)" stroke="#facc15" strokeWidth="2.5" />
                  <text x="718" y="403" textAnchor="middle" fill="#ffffff" fontSize="13" fontWeight="900">
                    BÀN GẤP XẾP · ĐÓNG TÚI ZIP THEO RI
                  </text>
                  <rect x="938" y="332" width="218" height="134" rx="6" fill="#0f172a" stroke="#38bdf8" strokeWidth="2" />
                  <text x="1047" y="402" textAnchor="middle" fill="#bae6fd" fontSize="12" fontWeight="900">
                    KỆ KHO TP KỊCH TRẦN
                  </text>
                </g>
              )}

              {z.id === "khu-ui" && (
                <g>
                  {/* 3 Máy khuy nút sát hành lang */}
                  {[0, 1, 2].map((i) => (
                    <rect
                      key={i}
                      x={518}
                      y={554 + i * 50}
                      width={86}
                      height={38}
                      rx="4"
                      fill="#f8fafc"
                      stroke="#facc15"
                      strokeWidth="2"
                    />
                  ))}
                  <text x="561" y="618" textAnchor="middle" fill="#0f172a" fontSize="9" fontWeight="900">
                    3 MÁY KHUY
                  </text>
                  {/* 4 Bàn ủi hơi công nghiệp */}
                  {[0, 1, 2, 3].map((i) => (
                    <g key={i}>
                      <rect
                        x={632 + (i % 2) * 124}
                        y={554 + Math.floor(i / 2) * 74}
                        width={112}
                        height={58}
                        rx="5"
                        fill="#ffffff"
                        stroke="#0A4F3C"
                        strokeWidth="2"
                      />
                      <text
                        x={688 + (i % 2) * 124}
                        y={587 + Math.floor(i / 2) * 74}
                        textAnchor="middle"
                        fill="#0f172a"
                        fontSize="11"
                        fontWeight="900"
                      >
                        Bàn ủi {i + 1}
                      </text>
                    </g>
                  ))}
                </g>
              )}

              {z.id === "soan-npl" && (
                <g>
                  <rect x="936" y="554" width="218" height="62" rx="5" fill="rgba(6,78,59,0.55)" stroke="#facc15" strokeWidth="2" />
                  <text x="1045" y="590" textAnchor="middle" fill="#fef08a" fontSize="11" fontWeight="900">
                    Ô SOẠN NPL THEO LỆNH
                  </text>
                  <rect x="936" y="632" width="218" height="72" rx="5" fill="#0f172a" stroke="#86efac" strokeWidth="2" />
                  <text x="1045" y="672" textAnchor="middle" fill="#bbf7d0" fontSize="11" fontWeight="900">
                    KỆ BO CỔ · CHỈ · TEM NHÃN
                  </text>
                </g>
              )}

              {/* HEADER LABEL TỪNG PHÒNG */}
              <rect
                x={z.x + 8}
                y={z.y + 8}
                width={Math.min(z.w - 78, 252)}
                height={24}
                rx="6"
                fill="rgba(2, 24, 18, 0.88)"
              />
              <text
                x={z.x + 16}
                y={z.y + 24}
                fill="#fef08a"
                fontSize="11"
                fontWeight="900"
              >
                {z.title}
              </text>

              {/* DIỆN TÍCH M² */}
              <rect
                x={z.x + z.w - 62}
                y={z.y + 8}
                width={54}
                height={24}
                rx="6"
                fill="rgba(2, 24, 18, 0.88)"
              />
              <text
                x={z.x + z.w - 35}
                y={z.y + 24}
                textAnchor="middle"
                fill="#ffffff"
                fontSize="11"
                fontWeight="800"
              >
                {z.areaM2}m²
              </text>

              {/* FOOTER PILLS: SỐ USER + AI QUẢN LÝ */}
              <rect
                x={z.x + 8}
                y={z.y + z.h - 28}
                width={66}
                height={20}
                rx="10"
                fill="rgba(2, 24, 18, 0.9)"
                stroke="#facc15"
                strokeWidth="1.2"
              />
              <text
                x={z.x + 41}
                y={z.y + z.h - 14}
                textAnchor="middle"
                fill="#bef264"
                fontSize="10"
                fontWeight="800"
              >
                ● {staffCount} User
              </text>

              {node && (
                <>
                  <rect
                    x={z.x + z.w - 116}
                    y={z.y + z.h - 28}
                    width={108}
                    height={20}
                    rx="10"
                    fill="rgba(6, 78, 59, 0.95)"
                    stroke="#34d399"
                    strokeWidth="1.2"
                  />
                  <text
                    x={z.x + z.w - 62}
                    y={z.y + z.h - 14}
                    textAnchor="middle"
                    fill="#ecfdf5"
                    fontSize="10"
                    fontWeight="800"
                  >
                    QL: {node.persona.name.split(" ")[0]}
                  </text>
                </>
              )}
            </g>
          );
        })}
      </svg>

      {/* CHÚ THÍCH NHANH GÓC DƯỚI PHẢI */}
      <div className="pointer-events-none absolute bottom-3 right-3 rounded-lg bg-slate-950/85 border border-white/15 px-2.5 py-1 text-[10px] text-emerald-200">
        Bấm 1 lần chọn khu &amp; Chat AI · Bấm đúp để bước thẳng vào 3D
      </div>
    </div>
  );
}
