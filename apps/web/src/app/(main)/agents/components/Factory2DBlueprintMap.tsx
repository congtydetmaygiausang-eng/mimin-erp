"use client";

import type { Agent3DNode } from "./Agent3DStage";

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

// Khớp 100% bản vẽ mặt bằng gốc + 2 cổng mặt tiền bên PHẢI (viewBox 1200 x 860)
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
    agentId: "mimin_help",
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
    w: 410,
    h: 214,
  },
  {
    id: "khu-ui",
    agentId: "minh",
    title: "KHU VỰC 4 BÀN ỦI & KHUY NÚT",
    areaM2: 100,
    x: 654,
    y: 454,
    w: 490,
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
        viewBox="0 0 1240 860"
        className="w-full h-full max-w-[1460px] select-none"
        role="img"
        aria-label="Sơ đồ mặt bằng 2D nhà máy 1.000m² POLOMIMIN & MAN PJ đúng 2 cổng mặt tiền bên phải"
      >
        <defs>
          <pattern id="epoxyGrid2" width="24" height="24" patternUnits="userSpaceOnUse">
            <path
              d="M 24 0 L 0 0 0 24"
              fill="none"
              stroke="rgba(255,255,255,0.06)"
              strokeWidth="1"
            />
          </pattern>
        </defs>

        {/* KHỐI SÀN EPOXY XANH LÁ HÌNH CHỮ L (KHỚP 100% BẢN VẼ GỐC) */}
        <polygon
          points="18,18 818,18 818,306 1152,306 1152,836 18,836"
          fill="#158c47"
          stroke="#f8fafc"
          strokeWidth="10"
          strokeLinejoin="round"
        />
        <polygon
          points="22,22 814,22 814,310 1148,310 1148,832 22,832"
          fill="url(#epoxyGrid2)"
        />

        {/* HÀNH LANG LỐI ĐI CHÍNH TỪ CỔNG CHÍNH (CẠNH PHẢI) ĐI THẲNG SANG TRÁI */}
        <rect x="224" y="622" width="924" height="60" fill="#189c51" />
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
          y="657"
          textAnchor="middle"
          fill="#fef08a"
          fontSize="12"
          fontWeight="900"
          letterSpacing="3"
        >
          ◀── LỐI ĐI CHÍNH TỪ CỔNG VÀO XƯỞNG (VẠCH VÀNG AN TOÀN) ──◀
        </text>

        {/* CÁC BỨC TƯỜNG NGĂN PHÒNG & CỬA MỞ THÔNG PHÒNG CHUẨN VIDEO */}
        {/* Tường ngang giữa Khâu Cắt / NPL và Khu dưới (cổng vòm Khu Cắt ở x=240..360) */}
        <line x1="18" y1="447" x2="238" y2="447" stroke="#f8fafc" strokeWidth="9" />
        <line x1="364" y1="447" x2="1152" y2="447" stroke="#f8fafc" strokeWidth="9" />
        <rect x="236" y="435" width="130" height="24" rx="5" fill="#0f2d52" stroke="#facc15" strokeWidth="2" />
        <text x="301" y="451" textAnchor="middle" fill="#ffffff" fontSize="9.5" fontWeight="900">
          CỔNG KHU CẮT VẢI
        </text>

        {/* Tường dọc ngăn Khâu Cắt & Kho Vải (cửa mở thông sang Kho Vải tại y=170..240) */}
        <line x1="530" y1="18" x2="530" y2="168" stroke="#f8fafc" strokeWidth="9" />
        <line x1="530" y1="242" x2="530" y2="447" stroke="#f8fafc" strokeWidth="9" />

        {/* Tường dọc & vách kính phòng Thiết kế đi sơ đồ + Văn phòng dưới */}
        <line x1="226" y1="447" x2="226" y2="836" stroke="#f8fafc" strokeWidth="8" />
        <line x1="226" y1="684" x2="700" y2="684" stroke="#38bdf8" strokeWidth="6" />
        <line x1="472" y1="684" x2="472" y2="836" stroke="#f8fafc" strokeWidth="7" />
        <line x1="702" y1="684" x2="702" y2="836" stroke="#f8fafc" strokeWidth="7" />

        {/* 2 CỔNG MẶT TIỀN CẠNH PHẢI (ĐÚNG 2 KHUNG ĐỎ ANH KHOANH) */}
        {/* CỔNG 1 (TRÊN): CỔNG VÀO LẤY HÀNG GIA CÔNG & NGUYÊN PHỤ LIỆU */}
        <rect x="1142" y="340" width="18" height="72" rx="4" fill="#ef4444" stroke="#fef08a" strokeWidth="2.5" />
        <rect x="1164" y="334" width="72" height="84" rx="8" fill="rgba(127, 29, 29, 0.92)" stroke="#f87171" strokeWidth="1.5" />
        <text x="1200" y="362" textAnchor="middle" fill="#fef08a" fontSize="10" fontWeight="900">
          ◀ CỔNG
        </text>
        <text x="1200" y="378" textAnchor="middle" fill="#ffffff" fontSize="9" fontWeight="800">
          LẤY HÀNG
        </text>
        <text x="1200" y="393" textAnchor="middle" fill="#ffffff" fontSize="9" fontWeight="800">
          GC &amp; NPL
        </text>

        {/* CỔNG 2 (DƯỚI): CỔNG CHÍNH VÀO XƯỞNG */}
        <rect x="1142" y="616" width="18" height="72" rx="4" fill="#ef4444" stroke="#fef08a" strokeWidth="2.5" />
        <rect x="1164" y="612" width="72" height="80" rx="8" fill="rgba(185, 28, 28, 0.95)" stroke="#fef08a" strokeWidth="2" />
        <text x="1200" y="644" textAnchor="middle" fill="#fef08a" fontSize="10.5" fontWeight="900">
          ◀ CỔNG
        </text>
        <text x="1200" y="661" textAnchor="middle" fill="#ffffff" fontSize="10.5" fontWeight="900">
          CHÍNH
        </text>
        <text x="1200" y="676" textAnchor="middle" fill="#fecaca" fontSize="8.5" fontWeight="700">
          VÀO XƯỞNG
        </text>

        {/* 9 PHÂN KHU TƯƠNG TÁC + NỘI THẤT CHI TIẾT */}
        {BLUEPRINT_ZONES.map((z) => {
          const isActive = activeZoneId === z.id;
          const node = nodes.find((n) => n.persona.agent_id === z.agentId);
          const staffCount = staffCountByZone[z.id] ?? 1;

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
                fill={isActive ? "rgba(250, 204, 21, 0.14)" : "rgba(3, 28, 20, 0.16)"}
                stroke={isActive ? "#facc15" : "rgba(255,255,255,0.2)"}
                strokeWidth={isActive ? "4" : "1.5"}
              />

              {/* 1. KHU VỰC KHÂU CẮT: 2 BÀN CẮT POLOMIMIN & MAN PJ VIỀN VÀNG */}
              {z.id === "khau-cat" && (
                <g>
                  <rect x="92" y="80" width="150" height="278" rx="4" fill="none" stroke="#facc15" strokeWidth="4" />
                  <rect x="104" y="92" width="126" height="254" rx="3" fill="#ffffff" stroke="#0f172a" strokeWidth="1.5" />
                  <text x="167" y="205" textAnchor="middle" fill="#475569" fontSize="11" fontWeight="700">
                    bàn cắt
                  </text>
                  <text x="167" y="224" textAnchor="middle" fill="#0A4F3C" fontSize="14" fontWeight="900">
                    POLOMIMIN
                  </text>

                  <rect x="284" y="80" width="150" height="278" rx="4" fill="none" stroke="#facc15" strokeWidth="4" />
                  <rect x="296" y="92" width="126" height="254" rx="3" fill="#ffffff" stroke="#0f172a" strokeWidth="1.5" />
                  <text x="359" y="205" textAnchor="middle" fill="#475569" fontSize="11" fontWeight="700">
                    bàn cắt
                  </text>
                  <text x="359" y="224" textAnchor="middle" fill="#0f172a" fontSize="14" fontWeight="900">
                    MAN PJ
                  </text>
                </g>
              )}

              {/* 2. KHU VỰC KHO VẢI: 3 DÃY KỆ CUỘN VẢI VIỀN VÀNG */}
              {z.id === "kho-vai" && (
                <g>
                  {[0, 1, 2].map((col) => (
                    <g key={col}>
                      <rect
                        x={552 + col * 86}
                        y={82}
                        width={72}
                        height={178}
                        rx="3"
                        fill="rgba(6, 78, 59, 0.5)"
                        stroke="#facc15"
                        strokeWidth="3"
                      />
                      {[0, 1, 2, 3, 4, 5, 6].map((row) => (
                        <rect
                          key={row}
                          x={559 + col * 86}
                          y={92 + row * 22}
                          width={58}
                          height={13}
                          rx="6"
                          fill={["#dc2626", "#1e3a8a", "#f8fafc", "#3f6212", "#334155", "#d6d3d1"][(col + row) % 6]}
                        />
                      ))}
                    </g>
                  ))}
                </g>
              )}

              {/* 3. KHU VỰC SOẠN NGUYÊN PHỤ LIỆU: Ô SOẠN NPL + 2 VẠCH VÀNG THÔNG RA CỔNG PHẢI */}
              {z.id === "soan-npl" && (
                <g>
                  <rect x="556" y="346" width="154" height="76" rx="4" fill="rgba(6, 78, 59, 0.45)" stroke="#facc15" strokeWidth="3.5" />
                  <text x="633" y="388" textAnchor="middle" fill="#fef08a" fontSize="11" fontWeight="900">
                    Ô SOẠN NPL
                  </text>
                  <line x1="744" y1="354" x2="1136" y2="354" stroke="#facc15" strokeWidth="4" />
                  <line x1="744" y1="416" x2="1136" y2="416" stroke="#facc15" strokeWidth="4" />
                  <text x="940" y="390" textAnchor="middle" fill="#fef08a" fontSize="11" fontWeight="800">
                    ◀ LỐI LẤY HÀNG GIA CÔNG &amp; NPL
                  </text>
                </g>
              )}

              {/* 4. PHÒNG THIẾT KẾ ĐI SƠ ĐỒ & TẠO LỆNH CẮT */}
              {z.id === "thiet-ke-so-do" && (
                <g>
                  <rect x="42" y="492" width="160" height="22" rx="3" fill="#0f172a" stroke="#94a3b8" strokeWidth="1.5" />
                  <text x="122" y="507" textAnchor="middle" fill="#e2e8f0" fontSize="9.5" fontWeight="800">
                    MÁY IN PLOTTER
                  </text>
                  <rect x="156" y="528" width="44" height="96" rx="3" fill="#ffffff" />
                  <rect x="156" y="636" width="44" height="82" rx="3" fill="#ffffff" />
                  <text x="92" y="616" textAnchor="middle" fill="#fef08a" fontSize="11" fontWeight="900">
                    TẠO LỆNH CẮT
                  </text>
                  <text x="92" y="634" textAnchor="middle" fill="#d1fae5" fontSize="9.5" fontWeight="700">
                    Đi sơ đồ · Nhảy size
                  </text>
                </g>
              )}

              {/* 5. KHU VỰC GẤP XẾP ĐÓNG GÓI THÀNH PHẨM */}
              {z.id === "dong-goi-tp" && (
                <g>
                  <path
                    d="M 274 510 L 274 632 L 604 632 L 604 510"
                    fill="none"
                    stroke="#facc15"
                    strokeWidth="4"
                  />
                  <rect x="294" y="514" width="290" height="98" rx="4" fill="rgba(6, 78, 59, 0.45)" stroke="#0f172a" strokeWidth="1.5" />
                  <text x="439" y="567" textAnchor="middle" fill="#ffffff" fontSize="12" fontWeight="900">
                    BÀN GẤP XẾP · ĐÓNG GÓI RI
                  </text>
                </g>
              )}

              {/* 6. KHU VỰC 4 BÀN ỦI & 3 MÁY KHUY NÚT */}
              {z.id === "khu-ui" && (
                <g>
                  <rect x="668" y="486" width="464" height="114" rx="4" fill="none" stroke="#facc15" strokeWidth="4" />
                  {[1, 2, 3, 4].map((idx) => (
                    <g key={idx}>
                      <rect
                        x={680 + (idx - 1) * 112}
                        y={496}
                        width={102}
                        height={44}
                        rx="4"
                        fill="#ffffff"
                        stroke="#0f172a"
                        strokeWidth="1.5"
                      />
                      <text
                        x={731 + (idx - 1) * 112}
                        y={522}
                        textAnchor="middle"
                        fill="#0f172a"
                        fontSize="11"
                        fontWeight="900"
                      >
                        Bàn ủi {idx}
                      </text>
                    </g>
                  ))}
                  <text x="900" y="574" textAnchor="middle" fill="#fef08a" fontSize="10.5" fontWeight="800">
                    3 Máy khuy nút · Kệ áo sau ủi đủ màu
                  </text>
                </g>
              )}

              {/* 7. PHÒNG HỆ THỐNG ỨNG DỤNG (MIMIN ERP) */}
              {z.id === "he-thong-ung-dung" && (
                <g>
                  <rect x="246" y="744" width="34" height="62" rx="3" fill="#ffffff" />
                  <rect x="292" y="724" width="76" height="32" rx="3" fill="#ffffff" />
                  <rect x="378" y="724" width="76" height="32" rx="3" fill="#ffffff" />
                  <text x="368" y="782" textAnchor="middle" fill="#7dd3fc" fontSize="10.5" fontWeight="900">
                    PJ MAN PJ · MIMIN ERP
                  </text>
                </g>
              )}

              {/* 8. PHÒNG BÁN HÀNG & TRƯNG BÀY MẪU */}
              {z.id === "ban-hang-trung-bay" && (
                <g>
                  <rect x="536" y="724" width="102" height="36" rx="3" fill="#ffffff" />
                  <text x="587" y="746" textAnchor="middle" fill="#0A4F3C" fontSize="10" fontWeight="900">
                    Bàn mẫu &amp; TV
                  </text>
                </g>
              )}

              {/* 9. KHU VỰC GIAO HÀNG GIA CÔNG */}
              {z.id === "giao-hang-gia-cong" && (
                <g>
                  <rect x="724" y="722" width="404" height="84" rx="4" fill="rgba(6, 78, 59, 0.4)" stroke="#facc15" strokeWidth="4" />
                  <text x="926" y="768" textAnchor="middle" fill="#fef08a" fontSize="12" fontWeight="900">
                    KHU GIAO NHẬN HÀNG GIA CÔNG · MAY THÀNH PHẨM
                  </text>
                </g>
              )}

              {/* HEADER LABEL + DIỆN TÍCH */}
              <rect
                x={z.x + 8}
                y={z.y + 8}
                width={Math.min(z.w - 72, 265)}
                height={22}
                rx="6"
                fill="rgba(2, 24, 18, 0.9)"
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
                fill="rgba(2, 24, 18, 0.9)"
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
                fill="rgba(2, 24, 18, 0.92)"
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
