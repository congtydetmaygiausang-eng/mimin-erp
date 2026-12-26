import { NextResponse } from "next/server";
import { supabaseAdmin, supabaseRead } from "@/lib/supabase/admin";
import { COMPANY_INFO, SUPPLY_CHAIN_PARTNERS } from "@/lib/company-info";

export interface DepartmentDailyReportRow {
  roomCode: string;
  agentId: string;
  agentName: string;
  department: string;
  status: "on_track" | "attention" | "urgent";
  statusLabel: string;
  primaryMetrics: string[];
  detailSummary: string;
  actionNote: string;
  moduleHref: string;
  moduleLabel: string;
}

export async function GET() {
  const db = supabaseAdmin || supabaseRead;
  const now = new Date();
  const todayIso = now.toISOString().slice(0, 10);

  try {
    const [
      lenhCatRes,
      lenhNhuomRes,
      khoVaiRes,
      khoTpRes,
      donHangRes,
      thuChiRes,
      giaoDichKhoRes,
      phanCongRes,
      moneyReqRes,
      tasksRes,
    ] = await Promise.all([
      db.from("lenh_cat").select("*").limit(200),
      db.from("lenh_det_nhuom").select("*").limit(200),
      db.from("kho").select("*").limit(200),
      db.from("kho_thanh_pham").select("*").limit(200),
      db.from("don_hang").select("*").limit(200),
      db.from("thu_chi").select("*").limit(200),
      db.from("giao_dich_kho").select("*").limit(300),
      db.from("phan_cong").select("*").limit(300),
      db.from("money_requests").select("*").eq("trang_thai", "CHO_DUYET"),
      db.from("agent_tasks").select("*").eq("trang_thai", "pending"),
    ]);

    const lenhCat = (lenhCatRes.data || []) as Record<string, unknown>[];
    const lenhNhuom = (lenhNhuomRes.data || []) as Record<string, unknown>[];
    const khoRows = (khoVaiRes.data || []) as Record<string, unknown>[];
    const khoTp = (khoTpRes.data || []) as Record<string, unknown>[];
    const donHang = (donHangRes.data || []) as Record<string, unknown>[];
    const thuChi = (thuChiRes.data || []) as Record<string, unknown>[];
    const giaoDichKho = (giaoDichKhoRes.data || []) as Record<string, unknown>[];
    const phanCong = (phanCongRes.data || []) as Record<string, unknown>[];
    const moneyReqs = (moneyReqRes.data || []) as Record<string, unknown>[];
    const pendingTasks = (tasksRes.data || []) as Record<string, unknown>[];

    // 1. P.02 Sản xuất & QC (Minh)
    const activeLenhCat = lenhCat.filter(
      (r) => String(r.trang_thai || "") !== "Hoan_thanh"
    );
    const overdueLenhCat = activeLenhCat.filter((r) => {
      const hg = String(r.han_giao || "").slice(0, 10);
      return hg && hg < todayIso;
    });
    const dueSoonLenhCat = activeLenhCat.filter((r) => {
      const hg = String(r.han_giao || "").slice(0, 10);
      if (!hg || hg < todayIso) return false;
      const diffDays = (new Date(hg).getTime() - new Date(todayIso).getTime()) / 86400000;
      return diffDays <= 3;
    });
    const dangNhuom = lenhNhuom.filter(
      (r) => String(r.trang_thai || "") === "Dang_nhuom" || String(r.trang_thai || "") === "Da_det"
    );
    const hoanThanhNhuom = lenhNhuom.filter(
      (r) => String(r.trang_thai || "") === "Hoan_thanh"
    );

    // 2. P.03 Kho Vải & Bán Hàng (Lan)
    const vaiOnly = khoRows.filter((r) =>
      String(r.sku || "").toUpperCase().startsWith("VAI-")
    );
    const totalKgVai = vaiOnly.reduce((s, r) => s + Number(r.ton_kho || 0), 0);
    const totalCayVai = vaiOnly.reduce((s, r) => s + Number(r.ton_cay || 0), 0);
    const lowStockVai = vaiOnly.filter((r) => Number(r.ton_kho || 0) < 100);
    const totalTpQty = khoTp.reduce((s, r) => s + Number(r.so_luong || 0), 0);

    // 3. P.04 Tài chính, Cân đối Hóa đơn Đầu vào / Đầu ra & Thu Chi Công Ty (Hà)
    const thuSoQuy = thuChi
      .filter((r) => String(r.loai || "").toUpperCase() === "THU")
      .reduce((s, r) => s + Number(r.so_tien || 0), 0);
    const chiSoQuy = thuChi
      .filter((r) => String(r.loai || "").toUpperCase() === "CHI")
      .reduce((s, r) => s + Number(r.so_tien || 0), 0);
    const totalPendingMoney = moneyReqs.reduce(
      (s, r) => s + Number(r.so_tien_de_nghi || 0),
      0
    );

    // Đầu ra: Doanh thu đơn hàng & Hóa đơn xuất
    const dauRaTong = donHang.reduce(
      (s, r) => s + Number(r.tong_tien ?? r.thanh_tien ?? 0),
      0
    );
    const dauRaDaThu = donHang.reduce(
      (s, r) => s + Number(r.da_thanh_toan ?? 0),
      0
    );
    const dauRaConPhaiThu = Math.max(0, dauRaTong - dauRaDaThu);

    // Top công nợ khách hàng (từ don_hang)
    const debtByCustomer = new Map<string, number>();
    for (const dh of donHang) {
      const tong = Number(dh.tong_tien ?? dh.thanh_tien ?? 0);
      const daThu = Number(dh.da_thanh_toan ?? 0);
      const no = Math.max(0, tong - daThu);
      if (no <= 0) continue;
      const khName = String(
        dh.ten_khach_hang || dh.khach_hang || dh.ten_kh || dh.ma_kh || "Khách lẻ"
      ).trim();
      debtByCustomer.set(khName, (debtByCustomer.get(khName) || 0) + no);
    }
    const topCustomerDebts = Array.from(debtByCustomer.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([name, amount]) => ({ name, amount: Math.round(amount) }));

    // Công nợ gia công theo xưởng (từ phan_cong)
    const debtByWorkshop = new Map<string, number>();
    for (const pc of phanCong) {
      const tong =
        Number(pc.so_luong_gia_cong || pc.so_luong || 0) *
        Number(pc.don_gia_cong || pc.don_gia || 0);
      const daTra = Number(pc.da_thanh_toan || 0);
      const conNo = Math.max(0, tong - daTra);
      if (conNo <= 0) continue;
      const xuong = String(
        pc.ten_xuong || pc.don_vi_gia_cong || pc.nguoi_nhan || "Xưởng gia công"
      ).trim();
      debtByWorkshop.set(xuong, (debtByWorkshop.get(xuong) || 0) + conNo);
    }
    const topWorkshopDebts = Array.from(debtByWorkshop.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([name, amount]) => ({ name, amount: Math.round(amount) }));

    // Đầu vào: Nhập kho vải/PL + Gia công ngoài
    const dauVaoNhapKho = giaoDichKho
      .filter((r) => String(r.loai || "").toUpperCase() === "NHAP")
      .reduce(
        (s, r) =>
          s + (Number(r.thanh_tien || 0) || Number(r.so_luong || 0) * Number(r.don_gia || 0)),
        0
      );
    const dauVaoGiaCongTong = phanCong.reduce(
      (s, r) =>
        s + Number(r.so_luong_gia_cong || r.so_luong || 0) * Number(r.don_gia_cong || r.don_gia || 0),
      0
    );
    const dauVaoGiaCongDaTra = phanCong.reduce(
      (s, r) => s + Number(r.da_thanh_toan || 0),
      0
    );
    const dauVaoTong = dauVaoNhapKho + dauVaoGiaCongTong + chiSoQuy;
    const tongThuThucTe = dauRaDaThu + thuSoQuy;
    const tongChiThucTe = dauVaoNhapKho + dauVaoGiaCongDaTra + chiSoQuy;
    const canDoiHoaDon = dauRaTong - dauVaoTong;
    const canDoiThuChi = tongThuThucTe - tongChiThucTe;

    // 4. P.05 CSKH & Đơn hàng (Vy POLOMIMIN)
    const donHangMoi = donHang.filter(
      (r) =>
        String(r.ngay_dat || r.created_at || "").slice(0, 10) === todayIso ||
        String(r.trang_thai || "") === "Moi" ||
        String(r.trang_thai || "") === "Cho_duyet"
    );
    const totalDoanhSo = donHang.reduce(
      (s, r) => s + Number(r.tong_tien || r.thanh_tien || 0),
      0
    );

    // 5. P.06 Phân tích BI (MIMIN Help)
    const avgHaoHut =
      hoanThanhNhuom.length > 0
        ? hoanThanhNhuom.reduce((s, r) => {
            const moc = Number(r.so_kg_det_thuc_te || 0);
            const tp = Number(r.so_kg_vai_tp || 0);
            return moc > 0 && tp > 0 ? s + ((moc - tp) / moc) * 100 : s;
          }, 0) / hoanThanhNhuom.length
        : 0;

    const departments: DepartmentDailyReportRow[] = [
      {
        roomCode: "P.01",
        agentId: "mavis",
        agentName: "Mavis",
        department: "Điều Phối Tổng Quan",
        status:
          overdueLenhCat.length > 0 || moneyReqs.length > 0 || pendingTasks.length > 0
            ? "attention"
            : "on_track",
        statusLabel:
          overdueLenhCat.length > 0 || moneyReqs.length > 0
            ? "Có việc cần điều phối"
            : "Ổn định",
        primaryMetrics: [
          `${activeLenhCat.length} lệnh đang chạy`,
          `${moneyReqs.length} lệnh chi chờ duyệt`,
          `${pendingTasks.length} việc chờ xử lý`,
        ],
        detailSummary: `Theo dõi ${lenhCat.length} lệnh cắt, ${vaiOnly.length} mã vải và ${donHang.length} đơn hàng. Có ${overdueLenhCat.length} lệnh quá hạn và ${dueSoonLenhCat.length} lệnh sắp tới hạn trong 3 ngày tới.`,
        actionNote:
          overdueLenhCat.length > 0
            ? `Ưu tiên kiểm tra ${overdueLenhCat.slice(0, 3).map((x) => x.ma_lenh).filter(Boolean).join(", ")}`
            : "Duy trì tiến độ điều phối giữa Kho – Cắt – May",
        moduleHref: "/lenh-cat/",
        moduleLabel: "Xem Lệnh cắt",
      },
      {
        roomCode: "P.02",
        agentId: "minh",
        agentName: "Minh",
        department: "Sản Xuất & QC",
        status:
          overdueLenhCat.length > 0
            ? "urgent"
            : dueSoonLenhCat.length > 0
              ? "attention"
              : "on_track",
        statusLabel:
          overdueLenhCat.length > 0
            ? `${overdueLenhCat.length} lệnh trễ hạn`
            : dueSoonLenhCat.length > 0
              ? `${dueSoonLenhCat.length} lệnh cận hạn`
              : "Đúng tiến độ",
        primaryMetrics: [
          `${activeLenhCat.length} lệnh đang SX`,
          `${dangNhuom.length} lô đang nhuộm/dệt`,
          `${hoanThanhNhuom.length} lô nhuộm xong`,
        ],
        detailSummary: `Xưởng đang chạy ${activeLenhCat.length} lệnh cắt/may; khâu nhuộm có ${dangNhuom.length} lô đang xử lý và ${hoanThanhNhuom.length} lô đã hoàn thành.`,
        actionNote:
          dueSoonLenhCat.length > 0
            ? `Đôn đốc lệnh cận hạn: ${dueSoonLenhCat.slice(0, 3).map((x) => x.ma_lenh).filter(Boolean).join(", ")}`
            : "Theo dõi đối chiếu tỷ lệ size Cắt – May – QC",
        moduleHref: "/lenh-cat/",
        moduleLabel: "Bảng SX",
      },
      {
        roomCode: "P.03",
        agentId: "lan",
        agentName: "Lan",
        department: "Kho Vải & Bán Hàng",
        status: lowStockVai.length >= 5 ? "attention" : "on_track",
        statusLabel:
          lowStockVai.length > 0
            ? `${lowStockVai.length} màu sắp hết (<100kg)`
            : "Kho đầy đủ",
        primaryMetrics: [
          `${Math.round(totalKgVai).toLocaleString("vi-VN")} kg vải (${Math.round(totalCayVai)} cây)`,
          `${vaiOnly.length} mã màu vải`,
          `${totalTpQty.toLocaleString("vi-VN")} SP kho thành phẩm`,
        ],
        detailSummary: `Tổng tồn kho vải ${totalKgVai.toLocaleString("vi-VN", { maximumFractionDigits: 1 })} kg qua ${vaiOnly.length} mã màu; kho thành phẩm còn ${totalTpQty.toLocaleString("vi-VN")} sản phẩm (${khoTp.length} SKU).`,
        actionNote:
          lowStockVai.length > 0
            ? `Màu tồn thấp: ${lowStockVai.slice(0, 4).map((v) => v.sku).join(", ")}`
            : "Tồn kho vải & thành phẩm đang ở mức an toàn",
        moduleHref: "/kho-vai-tinhmann/",
        moduleLabel: "Mở Kho vải",
      },
      {
        roomCode: "P.04",
        agentId: "ha",
        agentName: "Hà",
        department: "Tài Chính & Kế Toán",
        status: moneyReqs.length > 0 || canDoiThuChi < 0 ? "attention" : "on_track",
        statusLabel:
          moneyReqs.length > 0
            ? `${moneyReqs.length} phiếu chờ duyệt`
            : canDoiHoaDon >= 0
              ? "Dương cân đối"
              : "Âm cân đối",
        primaryMetrics: [
          `Đầu ra: ${Math.round(dauRaTong / 1_000_000).toLocaleString("vi-VN")} tr (Đã thu ${Math.round(dauRaDaThu / 1_000_000).toLocaleString("vi-VN")} tr)`,
          `Đầu vào: ${Math.round(dauVaoTong / 1_000_000).toLocaleString("vi-VN")} tr`,
          `Cân đối HĐ: ${canDoiHoaDon >= 0 ? "+" : ""}${Math.round(canDoiHoaDon / 1_000_000).toLocaleString("vi-VN")} tr`,
        ],
        detailSummary: `Hóa đơn đầu ra ${donHang.length} đơn (${Math.round(dauRaTong / 1_000_000).toLocaleString("vi-VN")} tr, còn phải thu ${Math.round(dauRaConPhaiThu / 1_000_000).toLocaleString("vi-VN")} tr) vs Đầu vào nhập kho & gia công (${Math.round(dauVaoTong / 1_000_000).toLocaleString("vi-VN")} tr). Dòng tiền Thu - Chi thực tế: ${canDoiThuChi >= 0 ? "+" : ""}${Math.round(canDoiThuChi / 1_000_000).toLocaleString("vi-VN")} tr.`,
        actionNote:
          dauRaConPhaiThu > 0
            ? `Theo dõi thu hồi công nợ khách hàng ${Math.round(dauRaConPhaiThu / 1_000_000).toLocaleString("vi-VN")} tr & đối soát gia công`
            : "Cân đối hóa đơn đầu vào - đầu ra & thu chi ổn định",
        moduleHref: "/thu-chi/",
        moduleLabel: "Sổ Thu Chi",
      },
      {
        roomCode: "P.05",
        agentId: "vy",
        agentName: "Vy POLOMIMIN",
        department: "CSKH & Thương Hiệu",
        status: donHangMoi.length > 0 ? "attention" : "on_track",
        statusLabel: donHangMoi.length > 0 ? `${donHangMoi.length} đơn mới/chờ` : "Sẵn sàng tư vấn",
        primaryMetrics: [
          `${donHang.length} tổng đơn hàng`,
          `${donHangMoi.length} đơn hôm nay / chờ xử lý`,
          `Doanh số: ${Math.round(totalDoanhSo / 1_000_000).toLocaleString("vi-VN")} tr`,
        ],
        detailSummary: `Tư vấn khách sỉ/OEM cho ${COMPANY_INFO.trademarks.map((t) => t.brand).join(" & ")} (VTRI CR ${COMPANY_INFO.vtriCrCode}), đối tác dệt nhuộm ${SUPPLY_CHAIN_PARTNERS[0]?.name || "Tân Đức Khanh"}.`,
        actionNote: "Phản hồi khách quét QR & tiếp nhận đơn sỉ về từ Kho Sỉ",
        moduleHref: "/don-hang/",
        moduleLabel: "Đơn hàng",
      },
      {
        roomCode: "P.06",
        agentId: "mimin-help",
        agentName: "MIMIN Help",
        department: "Phân Tích Dữ Liệu BI",
        status: avgHaoHut > 5 ? "attention" : "on_track",
        statusLabel: "Cập nhật Realtime",
        primaryMetrics: [
          `HH nhuộm TB: ${avgHaoHut.toFixed(1)}%`,
          `${lenhNhuom.length} lô dệt nhuộm`,
          `${khoVaiRes.error || lenhCatRes.error ? "Có cảnh báo sync" : "Đồng bộ 100%"}`,
        ],
        detailSummary: `Phân tích chéo ${lenhCat.length} lệnh sản xuất, ${lenhNhuom.length} lô dệt nhuộm và tồn kho vải để phát hiện sớm điểm nghẽn định mức & hao hụt.`,
        actionNote:
          overdueLenhCat.length > 0
            ? `Cần giải phóng ${overdueLenhCat.length} lệnh cắt quá hạn để tránh dồn chuyền may`
            : "Hiệu suất vận hành & hao hụt đang trong ngưỡng kiểm soát",
        moduleHref: "/bao-cao/",
        moduleLabel: "Báo cáo BI",
      },
    ];

    return NextResponse.json({
      ok: true,
      date: todayIso,
      updatedAt: now.toISOString(),
      mavisExecutiveSummary: {
        topCustomerDebts,
        topWorkshopDebts,
        urgentOrders: [...overdueLenhCat, ...dueSoonLenhCat].slice(0, 6).map((o) => ({
          maLenh: String(o.ma_lenh || o.id || ""),
          tenSP: String(o.ten_sp || o.ma_sp || ""),
          hanGiao: String(o.han_giao || "").slice(0, 10),
          trangThai: String(o.trang_thai || ""),
        })),
        lowStockFabrics: lowStockVai.slice(0, 8).map((v) => ({
          sku: String(v.sku || ""),
          mau: String(v.mau_sac || v.ten_vat_tu || ""),
          tonKho: Math.round(Number(v.ton_kho || 0) * 100) / 100,
        })),
      },
      financeBalance: {
        dauRaTong,
        dauRaDaThu,
        dauRaConPhaiThu,
        dauVaoNhapKho,
        dauVaoGiaCongTong,
        dauVaoGiaCongDaTra,
        chiSoQuy,
        thuSoQuy,
        dauVaoTong,
        tongThuThucTe,
        tongChiThucTe,
        canDoiHoaDon,
        canDoiThuChi,
        pendingMoney: totalPendingMoney,
      },
      departments,
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Lỗi tổng hợp báo cáo" },
      { status: 500 }
    );
  }
}
