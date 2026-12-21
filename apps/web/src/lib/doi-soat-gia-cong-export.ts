import * as XLSX from "xlsx";
import {
  GIA_CONG_STAGE_LABELS,
  type GiaCongOrderLineItem,
  type MonthlyOutsourceReconciliationResult,
  type PayrollPeriodInfo,
  type WorkshopPayrollSummary,
} from "./doi-soat-gia-cong";

function escapeHtml(value: string | number | null | undefined): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatMoneyVN(amount: number): string {
  return `${Math.round(amount || 0).toLocaleString("vi-VN")} đ`;
}

function formatDateVN(isoDate?: string): string {
  if (!isoDate) return "—";
  const m = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return isoDate;
  return `${m[3]}/${m[2]}/${m[1]}`;
}

function lineToExcelRow(line: GiaCongOrderLineItem, statusLabel: string) {
  return {
    "Trạng thái": statusLabel,
    "Mã xưởng": line.maXuong,
    "Tên xưởng": line.tenXuong,
    "Mã lệnh cắt": line.lenhCatId,
    "Mã SP": line.maSP,
    "Loại SP": line.loaiSP,
    "Công đoạn": GIA_CONG_STAGE_LABELS[line.stageCategory],
    "Chi tiết khâu": line.tenCongDoan,
    "Ngày tạo lệnh": formatDateVN(line.ngayTaoLenh),
    "Ngày về kho / Đóng gói": formatDateVN(line.ngayDongGoiNhapKho),
    "Số lượng SP": line.soLuong,
    "Đơn giá (đ)": line.donGia,
    "Thành tiền (đ)": line.thanhTien,
    "Cảnh báo": line.thieuDonGia ? "Thiếu đơn giá (= 0đ)" : "",
  };
}

/** Xuất Excel tổng hợp toàn bộ các xưởng gia công trong tháng (2 sheet). */
export function exportMonthlyOutsourceExcel(
  result: MonthlyOutsourceReconciliationResult
): void {
  const { period, workshops } = result;
  const activeWorkshops = workshops.filter(
    (w) => w.tongMaLenhTrongThang > 0 || w.daTamUngTrongKy > 0
  );

  const summaryRows = activeWorkshops.map((w, idx) => ({
    "STT": idx + 1,
    "Mã xưởng": w.maXuong,
    "Tên xưởng gia công": w.tenXuong,
    "Chuyên môn": w.chuyenMon,
    "Tổng mã lệnh tháng": w.tongMaLenhTrongThang,
    "Mã đã chốt (Đóng gói NK)": w.soMaLenhDaChot,
    "Mã đang làm (Chưa chốt)": w.soMaLenhChuaChot,
    "SL May áo (Chốt)": w.theoCongDoan.may_ao.tongSL,
    "Tiền May áo (đ)": w.theoCongDoan.may_ao.tongTien,
    "SL May quần (Chốt)": w.theoCongDoan.may_quan.tongSL,
    "Tiền May quần (đ)": w.theoCongDoan.may_quan.tongTien,
    "SL In/Thêu (Chốt)": w.theoCongDoan.in_theu.tongSL,
    "Tiền In/Thêu (đ)": w.theoCongDoan.in_theu.tongTien,
    "Tổng công nợ chốt kỳ (đ)": w.tongTienChot,
    "Đã tạm ứng trong kỳ (đ)": w.daTamUngTrongKy,
    [`Còn phát lương ${period.ngayPhatLuongLabel} (đ)`]: w.conPhaiTraNgay10,
    "Dự kiến đang làm (chưa chốt)": w.tongTienDuKienChuaChot,
    "Số dòng thiếu đơn giá": w.soDongThieuDonGia,
    "STK": w.soTaiKhoan,
    "Ngân hàng": w.nganHang,
    "SĐT": w.sdt,
  }));

  const detailRows: Record<string, string | number>[] = [];
  for (const w of activeWorkshops) {
    for (const line of w.linesDaChot) {
      detailRows.push(lineToExcelRow(line, `Đã chốt (${period.labelThang})`));
    }
    for (const line of w.linesChuaChot) {
      detailRows.push(lineToExcelRow(line, "Đang làm (Chưa chốt)"));
    }
  }

  const wb = XLSX.utils.book_new();
  const wsSummary = XLSX.utils.json_to_sheet(summaryRows);
  const wsDetail = XLSX.utils.json_to_sheet(detailRows);
  XLSX.utils.book_append_sheet(wb, wsSummary, "Tong_Hop_Gia_Cong");
  XLSX.utils.book_append_sheet(wb, wsDetail, "Chi_Tiet_Lenh_Cat");
  XLSX.writeFile(wb, `DoiSoatGiaCong_${period.ky}_PhatLuong_${period.ngayPhatLuong}.xlsx`);
}

/** Xuất Excel bảng kê đối soát công nợ riêng cho 1 xưởng gia công. */
export function exportWorkshopPayrollExcel(
  workshop: WorkshopPayrollSummary,
  period: PayrollPeriodInfo
): void {
  const wb = XLSX.utils.book_new();

  const settledRows = workshop.linesDaChot.map((line, i) => ({
    "STT": i + 1,
    ...lineToExcelRow(line, "Đã chốt lương ngày 10"),
  }));
  settledRows.push({
    "STT": settledRows.length + 1,
    "Trạng thái": "TỔNG CỘNG CHỐT KỲ",
    "Mã xưởng": workshop.maXuong,
    "Tên xưởng": workshop.tenXuong,
    "Mã lệnh cắt": `${workshop.soMaLenhDaChot} mã lệnh`,
    "Mã SP": "",
    "Loại SP": "",
    "Công đoạn": "",
    "Chi tiết khâu": "",
    "Ngày tạo lệnh": "",
    "Ngày về kho / Đóng gói": "",
    "Số lượng SP": workshop.tongSLDaChot,
    "Đơn giá (đ)": 0,
    "Thành tiền (đ)": workshop.tongTienChot,
    "Cảnh báo": workshop.daTamUngTrongKy > 0 ? `Trừ tạm ứng: ${formatMoneyVN(workshop.daTamUngTrongKy)} | Còn trả: ${formatMoneyVN(workshop.conPhaiTraNgay10)}` : "",
  });

  const pendingRows = workshop.linesChuaChot.map((line, i) => ({
    "STT": i + 1,
    ...lineToExcelRow(line, "Đang gia công (Chưa chốt)"),
  }));

  const advanceRows = workshop.dsTamUng.map((tu, i) => ({
    "STT": i + 1,
    "Mã phiếu": tu.id,
    "Ngày chi": formatDateVN(tu.ngay),
    "Số tiền (đ)": tu.soTien,
    "Hình thức": tu.hinhThuc || "",
    "Mã lệnh cắt": tu.maLenhCat || "",
    "Nội dung": tu.noiDung,
  }));

  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(settledRows), "Chot_Luong_Ngay_10");
  if (pendingRows.length > 0) {
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(pendingRows), "Dang_Lam_Chua_Chot");
  }
  if (advanceRows.length > 0) {
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(advanceRows), "Tam_Ung_Trong_Ky");
  }

  const safeCode = workshop.maXuong.replace(/[^A-Za-z0-9-_]/g, "_");
  XLSX.writeFile(wb, `DoiSoat_${safeCode}_${period.ky}.xlsx`);
}

/** Tạo HTML phiếu in A4 đối soát tiền công gia công tháng. */
export function buildWorkshopPayrollPrintHtml(
  workshop: WorkshopPayrollSummary,
  period: PayrollPeriodInfo
): string {
  const settledRowsHtml = workshop.linesDaChot
    .map(
      (line, idx) => `
      <tr>
        <td class="c">${idx + 1}</td>
        <td class="mono b">${escapeHtml(line.lenhCatId)}</td>
        <td>${escapeHtml(line.maSP)}<div class="sub">${escapeHtml(line.loaiSP)}</div></td>
        <td class="c">${escapeHtml(GIA_CONG_STAGE_LABELS[line.stageCategory])}</td>
        <td class="c">${escapeHtml(formatDateVN(line.ngayDongGoiNhapKho))}</td>
        <td class="r mono">${line.soLuong.toLocaleString("vi-VN")}</td>
        <td class="r mono">${line.donGia.toLocaleString("vi-VN")}</td>
        <td class="r mono b">${line.thanhTien.toLocaleString("vi-VN")}</td>
      </tr>`
    )
    .join("");

  const advanceRowsHtml =
    workshop.dsTamUng.length > 0
      ? `
      <h3>II. Các khoản tạm ứng / chi trả trong ${escapeHtml(period.labelThang)}</h3>
      <table>
        <thead>
          <tr>
            <th style="width:40px">STT</th>
            <th style="width:120px">Mã phiếu</th>
            <th style="width:95px">Ngày chi</th>
            <th>Nội dung</th>
            <th style="width:120px" class="r">Số tiền (đ)</th>
          </tr>
        </thead>
        <tbody>
          ${workshop.dsTamUng
            .map(
              (tu, i) => `
            <tr>
              <td class="c">${i + 1}</td>
              <td class="mono">${escapeHtml(tu.id)}</td>
              <td class="c">${escapeHtml(formatDateVN(tu.ngay))}</td>
              <td>${escapeHtml(tu.noiDung)}</td>
              <td class="r mono b">${tu.soTien.toLocaleString("vi-VN")}</td>
            </tr>`
            )
            .join("")}
        </tbody>
      </table>`
      : "";

  return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  <title>Đối soát công nợ ${escapeHtml(workshop.tenXuong)} - ${escapeHtml(period.labelThang)}</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: Arial, "Segoe UI", sans-serif; color: #0f172a; margin: 0; padding: 18px 22px; font-size: 12px; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0f766e; padding-bottom: 10px; margin-bottom: 14px; }
    .brand { font-size: 18px; font-weight: 900; color: #0f766e; letter-spacing: 0.4px; }
    .title { font-size: 16px; font-weight: 800; margin: 4px 0 2px; }
    .meta { font-size: 11px; color: #475569; line-height: 1.5; }
    .box { background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 10px 12px; margin-bottom: 12px; display: grid; grid-template-columns: 1fr 1fr; gap: 6px 16px; }
    .k { color: #64748b; }
    .v { font-weight: 700; color: #0f172a; }
    h3 { font-size: 12px; text-transform: uppercase; letter-spacing: 0.3px; color: #0f766e; margin: 14px 0 6px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 10px; }
    th, td { border: 1px solid #cbd5e1; padding: 6px 8px; font-size: 11px; }
    th { background: #f1f5f9; font-weight: 700; text-transform: uppercase; font-size: 10px; }
    .c { text-align: center; }
    .r { text-align: right; }
    .b { font-weight: 700; }
    .mono { font-family: Consolas, "Courier New", monospace; }
    .sub { font-size: 10px; color: #64748b; }
    .totals { width: 340px; margin-left: auto; margin-top: 8px; border: 1.5px solid #0f766e; border-radius: 8px; overflow: hidden; }
    .totals-row { display: flex; justify-content: space-between; padding: 6px 10px; border-bottom: 1px solid #e2e8f0; }
    .totals-row:last-child { border-bottom: none; background: #ecfdf5; font-size: 13px; font-weight: 900; color: #065f46; }
    .sign { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 16px; margin-top: 28px; text-align: center; font-size: 11px; }
    .sign .role { font-weight: 700; text-transform: uppercase; margin-bottom: 48px; }
    @media print { body { padding: 0; } @page { size: A4 portrait; margin: 12mm; } }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <div class="brand">MIMIN ERP · POLOMIMIN</div>
      <div class="title">PHIẾU ĐỐI SOÁT TIỀN CÔNG GIA CÔNG</div>
      <div class="meta">Kỳ chốt hàng về: <b>${escapeHtml(period.tuNgayLabel)} – ${escapeHtml(period.denNgayLabel)}</b> · Ngày phát lương: <b>${escapeHtml(period.ngayPhatLuongLabel)}</b></div>
    </div>
    <div class="meta" style="text-align:right">
      <div>Mã xưởng: <b>${escapeHtml(workshop.maXuong)}</b></div>
      <div>In ngày: <b>${escapeHtml(new Date().toLocaleDateString("vi-VN"))}</b></div>
    </div>
  </div>

  <div class="box">
    <div><span class="k">Đơn vị gia công:</span> <span class="v">${escapeHtml(workshop.tenXuong)}</span></div>
    <div><span class="k">Chuyên môn:</span> <span class="v">${escapeHtml(workshop.chuyenMon)}</span></div>
    <div><span class="k">Người liên hệ / SĐT:</span> <span class="v">${escapeHtml(workshop.nguoiLienHe || "—")} ${workshop.sdt ? `· ${escapeHtml(workshop.sdt)}` : ""}</span></div>
    <div><span class="k">Tài khoản nhận lương:</span> <span class="v">${escapeHtml(workshop.soTaiKhoan || "Chưa cập nhật")} ${workshop.nganHang ? `(${escapeHtml(workshop.nganHang)})` : ""}</span></div>
    <div><span class="k">Tổng mã lệnh chốt:</span> <span class="v">${workshop.soMaLenhDaChot} mã (đã đóng gói nhập kho)</span></div>
    <div><span class="k">Còn đang làm (chưa chốt):</span> <span class="v">${workshop.soMaLenhChuaChot} mã</span></div>
  </div>

  <h3>I. Chi tiết mã lệnh cắt đã hoàn thành đóng gói nhập kho</h3>
  <table>
    <thead>
      <tr>
        <th style="width:34px">STT</th>
        <th style="width:110px">Mã lệnh cắt</th>
        <th>Mã SP / Loại</th>
        <th style="width:76px">Công đoạn</th>
        <th style="width:82px">Ngày về kho</th>
        <th style="width:68px" class="r">SL SP</th>
        <th style="width:82px" class="r">Đơn giá (đ)</th>
        <th style="width:105px" class="r">Thành tiền (đ)</th>
      </tr>
    </thead>
    <tbody>
      ${settledRowsHtml || `<tr><td colspan="8" class="c" style="padding:14px;color:#64748b">Chưa có mã lệnh cắt đủ điều kiện chốt lương trong kỳ này.</td></tr>`}
    </tbody>
  </table>

  ${advanceRowsHtml}

  <div class="totals">
    <div class="totals-row"><span>May áo (${workshop.theoCongDoan.may_ao.tongSL.toLocaleString("vi-VN")} sp)</span><span class="mono b">${formatMoneyVN(workshop.theoCongDoan.may_ao.tongTien)}</span></div>
    <div class="totals-row"><span>May quần (${workshop.theoCongDoan.may_quan.tongSL.toLocaleString("vi-VN")} sp)</span><span class="mono b">${formatMoneyVN(workshop.theoCongDoan.may_quan.tongTien)}</span></div>
    <div class="totals-row"><span>In / Thêu (${workshop.theoCongDoan.in_theu.tongSL.toLocaleString("vi-VN")} sp)</span><span class="mono b">${formatMoneyVN(workshop.theoCongDoan.in_theu.tongTien)}</span></div>
    <div class="totals-row"><span>Tổng tiền công chốt kỳ</span><span class="mono b">${formatMoneyVN(workshop.tongTienChot)}</span></div>
    <div class="totals-row"><span>Đã tạm ứng trong kỳ</span><span class="mono b">- ${formatMoneyVN(workshop.daTamUngTrongKy)}</span></div>
    <div class="totals-row"><span>Thực trả ngày ${escapeHtml(period.ngayPhatLuongLabel)}</span><span class="mono">${formatMoneyVN(workshop.conPhaiTraNgay10)}</span></div>
  </div>

  <div class="sign">
    <div><div class="role">Đại diện xưởng gia công</div><div>(Ký &amp; ghi rõ họ tên)</div></div>
    <div><div class="role">Kế toán công nợ</div><div>(Ký &amp; ghi rõ họ tên)</div></div>
    <div><div class="role">Ban Giám Đốc duyệt chi</div><div>(Ký &amp; ghi rõ họ tên)</div></div>
  </div>
</body>
</html>`;
}

export function openWorkshopPayrollPrintWindow(
  workshop: WorkshopPayrollSummary,
  period: PayrollPeriodInfo
): boolean {
  if (typeof window === "undefined") return false;
  const html = buildWorkshopPayrollPrintHtml(workshop, period);
  const win = window.open("", "_blank", "width=960,height=780");
  if (!win) return false;
  win.document.open();
  win.document.write(html);
  win.document.close();
  win.focus();
  setTimeout(() => {
    try { win.print(); } catch {}
  }, 250);
  return true;
}
