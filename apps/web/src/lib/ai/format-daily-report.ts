export async function fetchFormattedDailyReport(): Promise<{
  ok: boolean;
  text: string;
}> {
  try {
    const res = await fetch("/api/agents/daily-report/", { cache: "no-store" });
    const json = await res.json();
    if (!res.ok || !json.ok || !Array.isArray(json.departments)) {
      return {
        ok: false,
        text: `Chưa lấy được bảng báo cáo (${json.error || "lỗi kết nối"}).`,
      };
    }

    const lines: string[] = [
      `BÁO CÁO NGÀY ${json.date} — TỔNG HỢP 6 BỘ PHẬN (MAVIS)`,
      "",
    ];

    for (const d of json.departments) {
      lines.push(`${d.roomCode} · ${d.department} (${d.agentName}) — ${d.statusLabel}`);
      if (Array.isArray(d.primaryMetrics) && d.primaryMetrics.length > 0) {
        lines.push(`• Số liệu: ${d.primaryMetrics.join(" | ")}`);
      }
      if (d.detailSummary) {
        lines.push(`• Chi tiết: ${d.detailSummary}`);
      }
      if (d.actionNote) {
        lines.push(`• Đề xuất: ${d.actionNote}`);
      }
      lines.push("");
    }

    const fb = json.financeBalance;
    if (fb) {
      const dauRa = Math.round(Number(fb.dauRaTong || 0)).toLocaleString("vi-VN");
      const daThu = Math.round(Number(fb.dauRaDaThu || 0)).toLocaleString("vi-VN");
      const conNo = Math.round(Number(fb.dauRaConPhaiThu || 0)).toLocaleString("vi-VN");
      const dauVao = Math.round(Number(fb.dauVaoTong || 0)).toLocaleString("vi-VN");
      const canDoiHd = Math.round(Number(fb.canDoiHoaDon || 0));
      const canDoiTc = Math.round(Number(fb.canDoiThuChi || 0));
      lines.push("CÂN ĐỐI HÓA ĐƠN ĐẦU VÀO - ĐẦU RA & THU CHI CÔNG TY");
      lines.push(`• Đầu ra (đơn hàng): ${dauRa}đ (Đã thu: ${daThu}đ · Còn nợ: ${conNo}đ)`);
      lines.push(`• Đầu vào (nhập kho, gia công, chi): ${dauVao}đ`);
      lines.push(
        `• Cân đối Hóa đơn (Đầu ra - Đầu vào): ${canDoiHd >= 0 ? "+" : ""}${canDoiHd.toLocaleString("vi-VN")}đ`
      );
      lines.push(
        `• Dòng tiền Thu - Chi thực tế: ${canDoiTc >= 0 ? "+" : ""}${canDoiTc.toLocaleString("vi-VN")}đ`
      );
      lines.push("");
    }

    const exec = json.mavisExecutiveSummary;
    if (exec) {
      if (Array.isArray(exec.topCustomerDebts) && exec.topCustomerDebts.length > 0) {
        lines.push("CHI TIẾT CÔNG NỢ KHÁCH HÀNG CẦN THU");
        for (const c of exec.topCustomerDebts) {
          lines.push(`• ${c.name}: ${Number(c.amount || 0).toLocaleString("vi-VN")}đ`);
        }
        lines.push("");
      }
      if (Array.isArray(exec.topWorkshopDebts) && exec.topWorkshopDebts.length > 0) {
        lines.push("CHI TIẾT CÔNG NỢ GIA CÔNG CẦN ĐỐI SOÁT");
        for (const w of exec.topWorkshopDebts) {
          lines.push(`• ${w.name}: ${Number(w.amount || 0).toLocaleString("vi-VN")}đ`);
        }
        lines.push("");
      }
      if (Array.isArray(exec.urgentOrders) && exec.urgentOrders.length > 0) {
        lines.push("LỆNH CẮT / SẢN XUẤT CẦN ƯU TIÊN XỬ LÝ");
        for (const o of exec.urgentOrders) {
          lines.push(`• ${o.maLenh} (${o.tenSP}) · Hạn: ${o.hanGiao || "Chưa chốt"} · ${o.trangThai}`);
        }
        lines.push("");
      }
      if (Array.isArray(exec.lowStockFabrics) && exec.lowStockFabrics.length > 0) {
        lines.push("MÃ MÀU VẢI TỒN THẤP (<100KG)");
        lines.push(
          `• ${exec.lowStockFabrics.map((v: any) => `${v.sku} (${v.tonKho}kg)`).join(", ")}`
        );
      }
    }

    return { ok: true, text: lines.join("\n").trim() };
  } catch {
    return { ok: false, text: "Không kết nối được /api/agents/daily-report/." };
  }
}
