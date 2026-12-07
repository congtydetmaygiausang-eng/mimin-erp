import type { DoiTacGiaCong } from "./doi-tac-gia-cong";

function escapeHtml(value: string | number | null | undefined): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function getSpecialtyMeta(dt: DoiTacGiaCong): { label: string; bg: string; fg: string; border: string } {
  const ma = (dt.ma || "").toUpperCase();
  if (ma.startsWith("GC-IN-")) {
    return { label: dt.chuyenMon || "In – Dập", bg: "#f3e8ff", fg: "#6b21a8", border: "#d8b4fe" };
  }
  if (ma.startsWith("GC-QUAN-")) {
    return { label: dt.chuyenMon || "May quần", bg: "#dbeafe", fg: "#1e40af", border: "#93c5fd" };
  }
  if (ma.startsWith("GC-TRON-")) {
    return { label: dt.chuyenMon || "May áo tròn", bg: "#d1fae5", fg: "#065f46", border: "#6ee7b7" };
  }
  if (ma.startsWith("GC-TRU-")) {
    return { label: dt.chuyenMon || "May áo trụ", bg: "#fef3c7", fg: "#92400e", border: "#fcd34d" };
  }
  const extra = Array.isArray(dt.chuyenMonChiTiet) && dt.chuyenMonChiTiet.length > 0
    ? dt.chuyenMonChiTiet.join(", ")
    : (dt.chuyenMon || "Gia công may");
  return { label: extra, bg: "#ccfbf1", fg: "#115e59", border: "#5eead4" };
}

function extractLegalDetails(dt: DoiTacGiaCong): { legalText: string; contactExtra: string } {
  const parts: string[] = [];
  if (dt.maSoThue && !/^[-—]+$/.test(dt.maSoThue.trim())) {
    parts.push(`MST: ${dt.maSoThue.trim()}`);
  }
  if (dt.cccd && !/^[-—]+$/.test(dt.cccd.trim())) {
    parts.push(
      dt.cccdNgayCap && !/^[-—]+$/.test(dt.cccdNgayCap.trim())
        ? `CCCD: ${dt.cccd.trim()} (${dt.cccdNgayCap.trim()})`
        : `CCCD: ${dt.cccd.trim()}`
    );
  }
  if (parts.length === 0 && dt.ghiChu && !/^CCCD:\s*---/i.test(dt.ghiChu.trim())) {
    parts.push(dt.ghiChu.trim());
  }
  return {
    legalText: parts.join(" · ") || "—",
    contactExtra: dt.email ? dt.email.trim() : "",
  };
}

/**
 * Generates an edge-to-edge A4 Landscape HTML print document listing every outsourcing
 * partner cleanly on full-height A4 sheets (26 rows fit on exact 1 A4 sheet with 0 blank space).
 */
export function buildDoiTacA4PrintHtml(
  partners: DoiTacGiaCong[],
  options?: { exportedDateLabel?: string }
): string {
  const ordered = [...partners].sort((a, b) => (a.stt || 999) - (b.stt || 999));
  const totalCount = ordered.length;
  const rowsPerPage = totalCount <= 30 ? Math.max(totalCount, 1) : 28;

  const chunks: DoiTacGiaCong[][] = [];
  for (let i = 0; i < ordered.length; i += rowsPerPage) {
    chunks.push(ordered.slice(i, i + rowsPerPage));
  }
  if (chunks.length === 0) chunks.push([]);

  const countIn = ordered.filter((d) => d.ma.startsWith("GC-IN-")).length;
  const countQuan = ordered.filter((d) => d.ma.startsWith("GC-QUAN-")).length;
  const countTron = ordered.filter((d) => d.ma.startsWith("GC-TRON-")).length;
  const countTru = ordered.filter((d) => d.ma.startsWith("GC-TRU-")).length;
  const countOther = totalCount - (countIn + countQuan + countTron + countTru);
  const dateLabel =
    options?.exportedDateLabel ||
    new Date().toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric" });

  const sheetMarkup = chunks
    .map((group, pageIdx) => {
      const rowHeightMm = group.length > 0 ? Math.min(18, 177.5 / group.length) : 12;
      const rowsHtml = group
        .map((dt, rowIdx) => {
          const globalStt = pageIdx * rowsPerPage + rowIdx + 1;
          const spec = getSpecialtyMeta(dt);
          const { legalText, contactExtra } = extractLegalDetails(dt);
          const isActive = dt.trangThai !== "ngung_hop_tac";
          const bankText =
            dt.soTaiKhoan || dt.nganHang
              ? `<div class="cell-strong">${escapeHtml(dt.soTaiKhoan || "—")}</div><div class="cell-sub">${escapeHtml(dt.nganHang || "Chưa rõ NH")}</div>`
              : `<span class="muted">Chưa cập nhật</span>`;

          const contactSecondLine = [
            dt.sdt ? `<span class="phone-val">${escapeHtml(dt.sdt)}</span>` : `<span class="muted">Chưa có SĐT</span>`,
            contactExtra ? `<span class="email-val"> · ${escapeHtml(contactExtra)}</span>` : "",
          ].join("");

          return `
            <tr class="${rowIdx % 2 === 1 ? "row-alt" : ""}" style="height:${rowHeightMm.toFixed(2)}mm">
              <td class="col-stt">${globalStt}</td>
              <td class="col-code">
                <div class="code-pill" style="background:${spec.bg};color:${spec.fg};border-color:${spec.border}">${escapeHtml(dt.ma)}</div>
                <div class="spec-text" style="color:${spec.fg}">${escapeHtml(spec.label)}</div>
              </td>
              <td class="col-name">
                <div class="unit-name">
                  <span class="status-dot ${isActive ? "dot-ok" : "dot-off"}" title="${isActive ? "Đang hợp tác" : "Ngừng hợp tác"}"></span>
                  <span>${escapeHtml(dt.tenDonVi)}</span>
                </div>
                <div class="status-text">${isActive ? "Đang hợp tác" : "Ngừng hợp tác"}</div>
              </td>
              <td class="col-contact">
                <div class="cell-strong">${escapeHtml(dt.nguoiLienHe || "—")}</div>
                <div class="contact-sub">${contactSecondLine}</div>
              </td>
              <td class="col-addr">${escapeHtml(dt.diaChi || "Chưa cập nhật địa chỉ")}</td>
              <td class="col-bank">${bankText}</td>
              <td class="col-legal">${escapeHtml(legalText)}</td>
            </tr>`;
        })
        .join("\n");

      return `
    <section class="a4-sheet">
      <header class="sheet-header">
        <div class="brand-left">
          <div class="brand-kicker">MIMIN ERP · POLOMIMIN &amp; MAN PJ · DANH BẠ XƯỞNG GIA CÔNG</div>
          <h1 class="sheet-title">DANH SÁCH TOÀN BỘ ĐỐI TÁC GIA CÔNG (${totalCount} ĐƠN VỊ)</h1>
        </div>
        <div class="kpi-chips">
          <span class="chip chip-violet">In/Thêu/Dập: <b>${countIn}</b></span>
          <span class="chip chip-blue">May quần: <b>${countQuan}</b></span>
          <span class="chip chip-emerald">May áo tròn: <b>${countTron}</b></span>
          <span class="chip chip-amber">May áo trụ: <b>${countTru}</b></span>
          ${countOther > 0 ? `<span class="chip chip-teal">Tổng hợp: <b>${countOther}</b></span>` : ""}
          <span class="chip chip-dark">Ngày xuất: <b>${escapeHtml(dateLabel)}</b></span>
        </div>
      </header>

      <div class="table-wrap">
        <table class="partner-table">
          <colgroup>
            <col style="width:3%" />
            <col style="width:10.5%" />
            <col style="width:18%" />
            <col style="width:18%" />
            <col style="width:23.5%" />
            <col style="width:14%" />
            <col style="width:13%" />
          </colgroup>
          <thead>
            <tr>
              <th class="col-stt">STT</th>
              <th>Mã &amp; Chuyên môn</th>
              <th>Tên đơn vị / Trạng thái</th>
              <th>Người liên hệ / SĐT / Email</th>
              <th>Địa chỉ xưởng</th>
              <th>Tài khoản ngân hàng</th>
              <th>MST / CCCD / Ghi chú</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
        </table>
      </div>

      <footer class="sheet-footer">
        <span>MIMIN ERP — Hệ thống quản lý sản xuất may mặc POLOMIMIN · Khổ in chuẩn A4 Ngang (297 × 210 mm)</span>
        <span>Trang ${pageIdx + 1}/${chunks.length} · Tổng ${totalCount} đối tác gia công</span>
      </footer>
    </section>`;
    })
    .join("\n");

  return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <title>DANH SÁCH ĐỐI TÁC GIA CÔNG MIMIN ERP (${totalCount} ĐƠN VỊ) - KHỔ A4</title>
  <style>
    @page {
      size: A4 landscape;
      margin: 0;
    }

    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }

    html, body {
      margin: 0;
      padding: 0;
      font-family: "Inter", "Segoe UI", Arial, Helvetica, sans-serif;
      background: #e2e8f0;
      color: #0f172a;
    }

    .toolbar {
      position: sticky;
      top: 0;
      z-index: 50;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 10px 18px;
      background: #0f766e;
      color: #ffffff;
      box-shadow: 0 2px 10px rgba(0, 0, 0, 0.2);
    }

    .toolbar-info {
      font-size: 13px;
      font-weight: 700;
    }

    .toolbar-actions {
      display: flex;
      gap: 8px;
    }

    .btn-print {
      border: none;
      border-radius: 8px;
      padding: 8px 16px;
      font-size: 13px;
      font-weight: 800;
      background: #ffffff;
      color: #0f766e;
      cursor: pointer;
    }

    .btn-print:hover {
      background: #f0fdfa;
    }

    .preview-wrap {
      padding: 14px 0 24px;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 14px;
    }

    /* Đúng kích thước chuẩn A4 Ngang 297mm x 210mm — tràn đủ 100% không dư khoảng trắng */
    .a4-sheet {
      width: 297mm;
      height: 210mm;
      padding: 3.5mm 5mm 3mm;
      background: #ffffff;
      display: flex;
      flex-direction: column;
      gap: 1.8mm;
      overflow: hidden;
      page-break-after: always;
      break-after: page;
      box-shadow: 0 8px 28px rgba(15, 23, 42, 0.16);
    }

    .a4-sheet:last-child {
      page-break-after: auto;
      break-after: auto;
    }

    .sheet-header {
      flex-shrink: 0;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 1.8mm 3mm;
      border-radius: 5px;
      background: linear-gradient(90deg, #0f766e 0%, #115e59 100%);
      color: #ffffff;
    }

    .brand-kicker {
      font-size: 7px;
      font-weight: 700;
      letter-spacing: 0.08em;
      color: #99f6e4;
      line-height: 1.1;
    }

    .sheet-title {
      margin: 1px 0 0;
      font-size: 12.5px;
      font-weight: 800;
      letter-spacing: 0.01em;
      line-height: 1.12;
      color: #ffffff;
    }

    .kpi-chips {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: flex-end;
      gap: 4px;
    }

    .chip {
      display: inline-flex;
      align-items: center;
      gap: 3px;
      padding: 1.5px 5.5px;
      border-radius: 4px;
      font-size: 8px;
      font-weight: 600;
      border: 1px solid rgba(255, 255, 255, 0.25);
      background: rgba(255, 255, 255, 0.14);
      color: #ffffff;
      white-space: nowrap;
    }

    .table-wrap {
      flex: 1 1 auto;
      min-height: 0;
      display: flex;
      flex-direction: column;
      border: 1px solid #cbd5e1;
      border-radius: 5px;
      overflow: hidden;
    }

    .partner-table {
      width: 100%;
      border-collapse: collapse;
      table-layout: fixed;
      font-variant-numeric: tabular-nums;
    }

    .partner-table thead th {
      background: #f1f5f9;
      color: #0f172a;
      font-size: 7.8px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.03em;
      padding: 2.5px 4px;
      text-align: left;
      border-bottom: 1.5px solid #94a3b8;
      border-right: 1px solid #cbd5e1;
      height: 5.5mm;
    }

    .partner-table thead th:last-child,
    .partner-table tbody td:last-child {
      border-right: none;
    }

    .partner-table tbody tr {
      border-bottom: 1px solid #cbd5e1;
    }

    .partner-table tbody tr:last-child {
      border-bottom: none;
    }

    .partner-table tbody tr.row-alt {
      background: #f8fafc;
    }

    .partner-table tbody td {
      padding: 1.2px 4px;
      vertical-align: middle;
      border-right: 1px solid #e2e8f0;
      font-size: 7.7px;
      line-height: 1.12;
      color: #1e293b;
      overflow-wrap: anywhere;
    }

    .col-stt {
      text-align: center !important;
      font-weight: 800;
      color: #475569;
    }

    .code-pill {
      display: inline-block;
      padding: 0.5px 3.5px;
      border-radius: 3px;
      border: 1px solid transparent;
      font-size: 7.2px;
      font-weight: 800;
      line-height: 1.12;
    }

    .spec-text {
      font-size: 6.9px;
      font-weight: 700;
      margin-top: 1px;
      line-height: 1.05;
    }

    .unit-name {
      display: flex;
      align-items: center;
      gap: 3px;
      font-weight: 800;
      font-size: 8px;
      color: #0f172a;
      line-height: 1.1;
    }

    .status-text {
      font-size: 6.8px;
      font-weight: 600;
      color: #475569;
      margin-top: 0.5px;
      padding-left: 8px;
    }

    .status-dot {
      width: 5px;
      height: 5px;
      border-radius: 999px;
      display: inline-block;
      flex-shrink: 0;
    }

    .dot-ok { background: #10b981; }
    .dot-off { background: #ef4444; }

    .cell-strong {
      font-weight: 700;
      color: #0f172a;
      line-height: 1.12;
    }

    .contact-sub {
      margin-top: 0.5px;
      line-height: 1.1;
    }

    .phone-val {
      font-weight: 800;
      color: #0f766e;
      font-size: 7.8px;
    }

    .email-val {
      font-size: 6.8px;
      color: #475569;
      word-break: break-all;
    }

    .cell-sub {
      font-size: 7px;
      color: #475569;
      font-weight: 600;
    }

    .muted {
      color: #94a3b8;
      font-style: italic;
    }

    .col-addr {
      font-size: 7.5px !important;
      color: #334155;
    }

    .col-legal {
      font-size: 7.1px !important;
      color: #334155;
    }

    .sheet-footer {
      flex-shrink: 0;
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 7.3px;
      font-weight: 600;
      color: #475569;
      padding: 0 2px;
      height: 4mm;
    }

    @media print {
      html, body {
        background: #ffffff;
      }
      .toolbar {
        display: none !important;
      }
      .preview-wrap {
        padding: 0;
        gap: 0;
      }
      .a4-sheet {
        box-shadow: none;
        margin: 0;
      }
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <div class="toolbar-info">
      Danh sách ${totalCount} đối tác gia công MIMIN ERP · Khổ A4 Ngang (${chunks.length} trang vừa khít, không dư khoảng trắng)
    </div>
    <div class="toolbar-actions">
      <button type="button" class="btn-print" onclick="window.print()">🖨️ In / Lưu PDF (Khổ A4 Ngang)</button>
    </div>
  </div>
  <div class="preview-wrap">
    ${sheetMarkup}
  </div>
</body>
</html>`;
}
