import * as XLSX from "xlsx";
import { COMPANY_INFO } from "./company-info";
import {
  ADJUSTMENT_CATEGORY_LABELS,
  GIA_CONG_STAGE_LABELS,
  type BrandScope,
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

/** Chuẩn hóa số điện thoại Việt Nam (thêm số 0 ở đầu nếu DB lưu 9 chữ số bắt đầu bằng 3/5/7/8/9). */
export function formatPhoneVN(sdt?: string): string {
  const raw = String(sdt || "").trim();
  if (!raw) return "";
  const compact = raw.replace(/\s+/g, "");
  if (/^[35789]\d{8}$/.test(compact)) {
    return `0${compact}`;
  }
  return raw;
}

const VN_DIGITS = ["không", "một", "hai", "ba", "bốn", "năm", "sáu", "bảy", "tám", "chín"];
const VN_UNITS = ["", " nghìn", " triệu", " tỷ", " nghìn tỷ", " triệu tỷ"];

function readThreeDigitsVN(n: number, showZeroHundred: boolean): string {
  const tram = Math.floor(n / 100);
  const chuc = Math.floor((n % 100) / 10);
  const donVi = n % 10;
  const parts: string[] = [];

  if (tram > 0 || showZeroHundred) {
    parts.push(`${VN_DIGITS[tram]} trăm`);
  }

  if (chuc > 1) {
    parts.push(`${VN_DIGITS[chuc]} mươi`);
    if (donVi === 1) parts.push("mốt");
    else if (donVi === 5) parts.push("lăm");
    else if (donVi > 0) parts.push(VN_DIGITS[donVi]);
  } else if (chuc === 1) {
    parts.push("mười");
    if (donVi === 5) parts.push("lăm");
    else if (donVi > 0) parts.push(VN_DIGITS[donVi]);
  } else if (donVi > 0) {
    if (tram > 0 || showZeroHundred) {
      parts.push("lẻ");
    }
    parts.push(VN_DIGITS[donVi]);
  }

  return parts.join(" ");
}

/** Chuyển số tiền VNĐ (nguyên) sang chữ tiếng Việt chuẩn chứng từ kế toán. */
export function numberToVietnameseWords(amount: number): string {
  const rounded = Math.round(Number(amount) || 0);
  if (rounded === 0) return "Không đồng";
  const isNegative = rounded < 0;
  let remaining = Math.abs(rounded);

  const groups: number[] = [];
  while (remaining > 0) {
    groups.push(remaining % 1000);
    remaining = Math.floor(remaining / 1000);
  }

  const parts: string[] = [];
  for (let i = groups.length - 1; i >= 0; i--) {
    const val = groups[i];
    if (val === 0) continue;
    const hasHigherNonZero = i < groups.length - 1;
    const text = readThreeDigitsVN(val, hasHigherNonZero);
    if (text) {
      parts.push(`${text}${VN_UNITS[i] || ""}`);
    }
  }

  const joined = parts.join(" ").replace(/\s+/g, " ").trim();
  const capitalized = joined.charAt(0).toUpperCase() + joined.slice(1);
  return `${isNegative ? "Âm " : ""}${capitalized} đồng`;
}

function getBrandScopeShortLabel(brandScope?: BrandScope): string {
  if (brandScope === "manpj") return "MAN PJ (TÁCH RIÊNG)";
  if (brandScope === "all") return "TỔNG HỢP 2 HÃNG";
  return "POLOMIMIN";
}

function getBrandScopeFileSlug(brandScope?: BrandScope): string {
  if (brandScope === "manpj") return "manpj";
  if (brandScope === "all") return "tat-ca";
  return "polomimin";
}

function formatLineBrandTag(line: GiaCongOrderLineItem): string {
  if (line.thuongHieuNormalized === "ManPJ") {
    return line.coCheManPJ === "chi-ho-thu-lai" ? "Man PJ · Chi hộ" : "Man PJ · Tự chi";
  }
  return "Polomimin";
}

function lineToExcelRow(line: GiaCongOrderLineItem, statusLabel: string) {
  return {
    "Trạng thái": statusLabel,
    "Thương hiệu": formatLineBrandTag(line),
    "Mã xưởng": line.maXuong,
    "Tên xưởng": line.tenXuong,
    "Mã lệnh cắt": line.lenhCatId,
    "Mã SP": line.maSP,
    "Loại SP": line.loaiSP,
    "Công đoạn": GIA_CONG_STAGE_LABELS[line.stageCategory],
    "Chi tiết khâu": line.tenCongDoan,
    "Ngày tạo lệnh": formatDateVN(line.ngayTaoLenh),
    "Ngày về kho / Đóng gói": formatDateVN(line.ngayDongGoiNhapKho),
    "SL cắt thực tế": line.slCatThucTe,
    "SL tính công": line.soLuong,
    "SL đóng gói NK": line.slDongGoiNK,
    "SL lỗi": line.slLoi,
    "Đơn giá (đ)": line.donGia,
    "Thành tiền (đ)": line.thanhTien,
    "Cảnh báo": line.auditNotes.join(" | "),
  };
}

/** Xuất Excel tổng hợp toàn bộ các xưởng gia công trong tháng (2-3 sheet). */
export function exportMonthlyOutsourceExcel(
  result: MonthlyOutsourceReconciliationResult
): void {
  const { period, workshops, brandScope } = result;
  const activeWorkshops = workshops.filter(
    (w) => w.tongMaLenhTrongThang > 0 || w.daTamUngTrongKy > 0 || w.dsDieuChinh.length > 0
  );

  const summaryRows = activeWorkshops.map((w, idx) => ({
    "STT": idx + 1,
    "Phạm vi": getBrandScopeShortLabel(brandScope),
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
    "Cộng thêm (đ)": w.tongCongThem,
    "Khấu trừ (đ)": w.tongKhauTru,
    "Đã tạm ứng trong kỳ (đ)": w.daTamUngTrongKy,
    [`Còn phát lương ${period.ngayPhatLuongLabel} (đ)`]: w.conPhaiTraNgay10,
    "Số dư chuyển kỳ sau (đ)": w.soDuChuyenKySau,
    "Dự kiến đang làm (chưa chốt)": w.tongTienDuKienChuaChot,
    "Số cảnh báo kiểm toán": w.auditIssueCount,
    "Số dòng thiếu đơn giá": w.soDongThieuDonGia,
    "STK": w.soTaiKhoan,
    "Ngân hàng": w.nganHang,
    "SĐT": formatPhoneVN(w.sdt),
  }));

  const detailRows: Record<string, string | number>[] = [];
  const adjRows: Record<string, string | number>[] = [];
  for (const w of activeWorkshops) {
    for (const line of w.linesDaChot) {
      detailRows.push(lineToExcelRow(line, `Đã chốt (${period.labelThang})`));
    }
    for (const line of w.linesChuaChot) {
      detailRows.push(lineToExcelRow(line, "Đang làm (Chưa chốt)"));
    }
    for (const adj of w.dsDieuChinh) {
      adjRows.push({
        "Mã xưởng": w.maXuong,
        "Tên xưởng": w.tenXuong,
        "Ngày": formatDateVN(adj.ngay),
        "Loại": adj.loai === "cong" ? "Cộng thêm (+)" : "Khấu trừ (-)",
        "Nhóm": ADJUSTMENT_CATEGORY_LABELS[adj.nhom] || adj.nhom,
        "Mã lệnh cắt": adj.maLenhCat || "",
        "Lý do": adj.lyDo,
        "Số tiền (đ)": adj.loai === "cong" ? adj.soTien : -adj.soTien,
      });
    }
  }

  const wb = XLSX.utils.book_new();
  const wsSummary = XLSX.utils.json_to_sheet(summaryRows);
  const wsDetail = XLSX.utils.json_to_sheet(detailRows);
  XLSX.utils.book_append_sheet(wb, wsSummary, "Tong_Hop_Gia_Cong");
  XLSX.utils.book_append_sheet(wb, wsDetail, "Chi_Tiet_Lenh_Cat");
  if (adjRows.length > 0) {
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(adjRows), "Dieu_chinh_cong_no");
  }
  const slug = getBrandScopeFileSlug(brandScope);
  XLSX.writeFile(wb, `DoiSoatGiaCong_${slug}_${period.ky}_PhatLuong_${period.ngayPhatLuong}.xlsx`);
}

/** Xuất Excel bảng kê đối soát công nợ riêng cho 1 xưởng gia công. */
export function exportWorkshopPayrollExcel(
  workshop: WorkshopPayrollSummary,
  period: PayrollPeriodInfo,
  brandScope?: BrandScope
): void {
  const wb = XLSX.utils.book_new();

  const settledRows = workshop.linesDaChot.map((line, i) => ({
    "STT": i + 1,
    ...lineToExcelRow(line, "Đã chốt lương ngày 10"),
  }));
  settledRows.push({
    "STT": settledRows.length + 1,
    "Trạng thái": "TỔNG CỘNG CHỐT KỲ",
    "Thương hiệu": getBrandScopeShortLabel(brandScope),
    "Mã xưởng": workshop.maXuong,
    "Tên xưởng": workshop.tenXuong,
    "Mã lệnh cắt": `${workshop.soMaLenhDaChot} mã lệnh`,
    "Mã SP": "",
    "Loại SP": "",
    "Công đoạn": "",
    "Chi tiết khâu": "",
    "Ngày tạo lệnh": "",
    "Ngày về kho / Đóng gói": "",
    "SL cắt thực tế": 0,
    "SL tính công": workshop.tongSLDaChot,
    "SL đóng gói NK": 0,
    "SL lỗi": 0,
    "Đơn giá (đ)": 0,
    "Thành tiền (đ)": workshop.tongTienChot,
    "Cảnh báo": `Điều chỉnh: ${workshop.tongDieuChinhNet >= 0 ? "+" : ""}${formatMoneyVN(workshop.tongDieuChinhNet)} | Trừ tạm ứng: ${formatMoneyVN(workshop.daTamUngTrongKy)} | Còn trả: ${formatMoneyVN(workshop.conPhaiTraNgay10)}`,
  });

  const pendingRows = workshop.linesChuaChot.map((line, i) => ({
    "STT": i + 1,
    ...lineToExcelRow(line, "Đang gia công (Chưa chốt)"),
  }));

  const adjRows = workshop.dsDieuChinh.map((adj, i) => ({
    "STT": i + 1,
    "Ngày": formatDateVN(adj.ngay),
    "Loại": adj.loai === "cong" ? "Cộng thêm (+)" : "Khấu trừ (-)",
    "Nhóm": ADJUSTMENT_CATEGORY_LABELS[adj.nhom] || adj.nhom,
    "Mã lệnh cắt": adj.maLenhCat || "",
    "Lý do": adj.lyDo,
    "Số tiền (đ)": adj.loai === "cong" ? adj.soTien : -adj.soTien,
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
  if (adjRows.length > 0) {
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(adjRows), "Dieu_chinh_cong_no");
  }
  if (advanceRows.length > 0) {
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(advanceRows), "Tam_Ung_Trong_Ky");
  }

  const safeCode = workshop.maXuong.replace(/[^A-Za-z0-9-_]/g, "_");
  const slug = getBrandScopeFileSlug(brandScope);
  XLSX.writeFile(wb, `DoiSoat_${safeCode}_${slug}_${period.ky}.xlsx`);
}

function getStageBadgeCss(cat: GiaCongOrderLineItem["stageCategory"]): string {
  if (cat === "may_ao") return "background:#ecfdf5;color:#065f46;border:1px solid #a7f3d0;";
  if (cat === "may_quan") return "background:#f0f9ff;color:#075985;border:1px solid #bae6fd;";
  return "background:#f5f3ff;color:#5b21b6;border:1px solid #ddd6fe;";
}

/**
 * Tạo HTML phiếu in A4 đối soát tiền công gia công chuẩn chứng từ MIMIN ERP:
 * - Đầy đủ thông tin pháp lý công ty (`COMPANY_INFO`): logo, tên Việt/Anh, MST, địa chỉ trụ sở, hotline, nhãn hiệu, đại diện.
 * - Bố cục full-height A4 (`190mm × 277mm`), cân đối sát lề không thừa khoảng trắng.
 * - Tự co giãn đệm dòng theo số lượng lệnh cắt, tự ngắt trang hợp lý khi bảng dài.
 */
export function buildWorkshopPayrollPrintHtml(
  workshop: WorkshopPayrollSummary,
  period: PayrollPeriodInfo,
  options?: { origin?: string; printedAtLabel?: string; brandScope?: BrandScope }
): string {
  const brandScopeLabel = getBrandScopeShortLabel(options?.brandScope ?? "polomimin");
  const rowCount = workshop.linesDaChot.length;
  const cellPad = rowCount <= 8 ? "6px 7px" : rowCount <= 16 ? "4.5px 6px" : "3.5px 5px";
  const fontSizeTable = rowCount <= 16 ? "10.5px" : "9.5px";
  const phoneFormatted = formatPhoneVN(workshop.sdt);
  const printedAt =
    options?.printedAtLabel ||
    new Date().toLocaleString("vi-VN", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  const docCode = `DSGC-${workshop.maXuong}-${period.ky.replace("-", "")}`;
  const baseTag = options?.origin
    ? `<base href="${escapeHtml(options.origin.replace(/\/+$/, ""))}/" />`
    : "";

  const settledRowsHtml = workshop.linesDaChot
    .map((line, idx) => {
      const brandTag = formatLineBrandTag(line);
      const isManPj = line.thuongHieuNormalized === "ManPJ";
      return `
      <tr class="${idx % 2 === 1 ? "row-alt" : ""}">
        <td class="c">${idx + 1}</td>
        <td class="mono b">${escapeHtml(line.lenhCatId)}<div class="sub">Tạo: ${escapeHtml(formatDateVN(line.ngayTaoLenh))}</div></td>
        <td>
          <span class="b">${escapeHtml(line.maSP)}</span>
          <span style="display:inline-block;margin-left:4px;padding:1px 4px;border-radius:3px;font-size:8px;font-weight:700;${
            isManPj
              ? "background:#eef2ff;color:#3730a3;border:1px solid #c7d2fe;"
              : "background:#ecfdf5;color:#065f46;border:1px solid #a7f3d0;"
          }">${escapeHtml(brandTag)}</span>
          <div class="sub">${escapeHtml(line.loaiSP || "—")}</div>
        </td>
        <td class="c"><span class="stage-pill" style="${getStageBadgeCss(line.stageCategory)}">${escapeHtml(GIA_CONG_STAGE_LABELS[line.stageCategory])}</span></td>
        <td class="c mono">${escapeHtml(formatDateVN(line.ngayDongGoiNhapKho || line.ngayVeCongTy))}</td>
        <td class="r mono b">${line.soLuong.toLocaleString("vi-VN")}</td>
        <td class="r mono">${line.thieuDonGia ? `<span style="color:#b45309;font-weight:700">0 đ*</span>` : line.donGia.toLocaleString("vi-VN")}</td>
        <td class="r mono b" style="color:#065f46">${line.thanhTien.toLocaleString("vi-VN")}</td>
      </tr>`;
    })
    .join("");

  const adjustmentsSectionHtml =
    workshop.dsDieuChinh.length > 0
      ? `
      <div class="section">
        <div class="sec-head">
          <span>Điều chỉnh công nợ kỳ này (+ Cộng thêm / − Khấu trừ)</span>
          <span class="mono" style="color:${workshop.tongDieuChinhNet >= 0 ? "#065f46" : "#b91c1c"}">${workshop.tongDieuChinhNet >= 0 ? "+" : ""}${formatMoneyVN(workshop.tongDieuChinhNet)}</span>
        </div>
        <table>
          <thead>
            <tr>
              <th style="width:32px">STT</th>
              <th style="width:76px">Ngày</th>
              <th style="width:86px">Loại</th>
              <th style="width:120px">Nhóm</th>
              <th>Lý do điều chỉnh</th>
              <th style="width:105px" class="r">Số tiền (đ)</th>
            </tr>
          </thead>
          <tbody>
            ${workshop.dsDieuChinh
              .map(
                (adj, i) => `
              <tr class="${i % 2 === 1 ? "row-alt" : ""}">
                <td class="c">${i + 1}</td>
                <td class="c mono">${escapeHtml(formatDateVN(adj.ngay))}</td>
                <td class="c b" style="color:${adj.loai === "cong" ? "#065f46" : "#b91c1c"}">${adj.loai === "cong" ? "+ Cộng thêm" : "− Khấu trừ"}</td>
                <td>${escapeHtml(ADJUSTMENT_CATEGORY_LABELS[adj.nhom] || adj.nhom)}</td>
                <td>${escapeHtml(adj.lyDo)}${adj.maLenhCat ? ` <span class="mono">(${escapeHtml(adj.maLenhCat)})</span>` : ""}</td>
                <td class="r mono b" style="color:${adj.loai === "cong" ? "#065f46" : "#b91c1c"}">${adj.loai === "cong" ? "+" : "−"} ${adj.soTien.toLocaleString("vi-VN")}</td>
              </tr>`
              )
              .join("")}
          </tbody>
        </table>
      </div>`
      : "";

  const advanceSectionHtml =
    workshop.dsTamUng.length > 0
      ? `
      <div class="section">
        <div class="sec-head">
          <span>${workshop.dsDieuChinh.length > 0 ? "III" : "II"}. Các khoản tạm ứng / chi trả trong ${escapeHtml(period.labelThang)}</span>
          <span class="mono" style="color:#0369a1">- ${formatMoneyVN(workshop.daTamUngTrongKy)}</span>
        </div>
        <table>
          <thead>
            <tr>
              <th style="width:32px">STT</th>
              <th style="width:118px">Mã phiếu chi</th>
              <th style="width:82px">Ngày chi</th>
              <th>Nội dung tạm ứng / chi trả</th>
              <th style="width:110px" class="r">Số tiền (đ)</th>
            </tr>
          </thead>
          <tbody>
            ${workshop.dsTamUng
              .map(
                (tu, i) => `
              <tr class="${i % 2 === 1 ? "row-alt" : ""}">
                <td class="c">${i + 1}</td>
                <td class="mono b">${escapeHtml(tu.id)}</td>
                <td class="c mono">${escapeHtml(formatDateVN(tu.ngay))}</td>
                <td>${escapeHtml(tu.noiDung || tu.nguoiNhan || "Tạm ứng gia công")}</td>
                <td class="r mono b" style="color:#0369a1">${tu.soTien.toLocaleString("vi-VN")}</td>
              </tr>`
              )
              .join("")}
          </tbody>
        </table>
      </div>`
      : "";

  const pendingNoteHtml =
    workshop.soMaLenhChuaChot > 0
      ? `
      <div class="pending-strip">
        <div class="pending-title">Đơn hàng đang gia công chuyển kỳ sau (CHƯA tính vào kỳ lương ${escapeHtml(period.ngayPhatLuongLabel)}):</div>
        <div class="pending-body">
          <b>${workshop.soMaLenhChuaChot} mã lệnh cắt</b> (${escapeHtml(workshop.maLenhChuaChotIds.slice(0, 10).join(", "))}${workshop.maLenhChuaChotIds.length > 10 ? ", ..." : ""}) · SL dự kiến: <b>${workshop.tongSLChuaChot.toLocaleString("vi-VN")} sp</b> · Giá trị tạm tính: <b>${formatMoneyVN(workshop.tongTienDuKienChuaChot)}</b> (chờ hàng giao về công ty &amp; hoàn thành Đóng gói / Nhập kho).
        </div>
      </div>`
      : "";

  const missingPriceNote =
    workshop.soDongThieuDonGia > 0
      ? `<div style="color:#b45309;font-weight:700;margin-top:3px">* Lưu ý: Có ${workshop.soDongThieuDonGia} dòng đang để đơn giá 0 đ — đề nghị đối chiếu bổ sung trước ngày phát lương.</div>`
      : "";

  return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  ${baseTag}
  <title>Phiếu đối soát ${escapeHtml(workshop.tenXuong)} - ${escapeHtml(period.labelThang)}</title>
  <style>
    * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    body {
      margin: 0;
      padding: 12px;
      background: #e2e8f0;
      font-family: Arial, "Segoe UI", Tahoma, sans-serif;
      color: #0f172a;
      font-size: 11px;
      line-height: 1.38;
    }
    .no-print {
      width: 190mm;
      margin: 0 auto 10px;
      background: #0f172a;
      color: #fff;
      padding: 8px 14px;
      border-radius: 10px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 12px;
    }
    .no-print button {
      border: none;
      border-radius: 7px;
      padding: 6px 14px;
      font-weight: 700;
      font-size: 12px;
      cursor: pointer;
      margin-left: 6px;
    }
    .btn-print { background: #10b981; color: #fff; }
    .btn-close { background: #334155; color: #e2e8f0; }

    .a4-sheet {
      width: 190mm;
      min-height: 277mm;
      margin: 0 auto;
      background: #ffffff;
      padding: 8mm 8mm 7mm;
      box-shadow: 0 8px 30px rgba(15, 23, 42, 0.16);
      display: flex;
      flex-direction: column;
      justify-content: space-between;
    }
    .top-content { flex: 1 0 auto; }

    /* OFFICIAL COMPANY HEADER */
    .co-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 12px;
      border-bottom: 2.5px solid #0f766e;
      padding-bottom: 8px;
      margin-bottom: 10px;
    }
    .co-left { display: flex; gap: 10px; align-items: flex-start; flex: 1; min-width: 0; }
    .co-logo {
      width: 52px;
      height: 52px;
      object-fit: contain;
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      padding: 2px;
      background: #fff;
      flex-shrink: 0;
    }
    .co-name { font-size: 14px; font-weight: 900; color: #0f766e; letter-spacing: 0.2px; line-height: 1.2; }
    .co-en { font-size: 9.5px; font-weight: 700; color: #475569; letter-spacing: 0.4px; margin-bottom: 2px; }
    .co-meta { font-size: 9.5px; color: #334155; line-height: 1.38; }
    .co-right {
      text-align: right;
      min-width: 165px;
      flex-shrink: 0;
      background: #f0fdfa;
      border: 1px solid #99f6e4;
      border-radius: 8px;
      padding: 6px 9px;
    }
    .doc-badge { font-size: 9.5px; font-weight: 900; color: #0f766e; text-transform: uppercase; letter-spacing: 0.4px; }
    .doc-code { font-size: 10px; font-family: Consolas, monospace; font-weight: 700; color: #0f172a; margin: 2px 0; }
    .doc-date { font-size: 9px; color: #475569; line-height: 1.35; }

    /* TITLE BAND */
    .title-band {
      text-align: center;
      margin: 6px 0 9px;
    }
    .title-main { font-size: 17px; font-weight: 900; color: #0f172a; letter-spacing: 0.4px; margin: 0; text-transform: uppercase; }
    .title-sub { font-size: 10.5px; color: #475569; margin-top: 2px; }

    /* WORKSHOP INFO BOX */
    .info-grid {
      display: grid;
      grid-template-columns: 1.15fr 0.85fr;
      gap: 6px 14px;
      background: #f8fafc;
      border: 1px solid #cbd5e1;
      border-left: 4px solid #0f766e;
      border-radius: 6px;
      padding: 8px 11px;
      margin-bottom: 10px;
      font-size: 10.5px;
    }
    .info-row { display: flex; gap: 5px; align-items: baseline; }
    .info-k { color: #64748b; min-width: 96px; flex-shrink: 0; }
    .info-v { font-weight: 700; color: #0f172a; word-break: break-word; }

    /* MINI KPI STRIP */
    .kpi-strip {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 6px;
      margin-bottom: 10px;
    }
    .kpi-box {
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      padding: 6px 8px;
      background: #fff;
    }
    .kpi-box.highlight { background: #ecfdf5; border-color: #10b981; }
    .kpi-l { font-size: 8.5px; font-weight: 700; color: #64748b; text-transform: uppercase; letter-spacing: 0.25px; }
    .kpi-v { font-size: 13px; font-weight: 900; font-family: Consolas, monospace; color: #0f172a; margin-top: 2px; }
    .kpi-box.highlight .kpi-v { color: #065f46; }
    .kpi-s { font-size: 8.5px; color: #64748b; margin-top: 1px; }

    /* SECTION & TABLE */
    .section { margin-bottom: 9px; }
    .sec-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 10.5px;
      font-weight: 800;
      text-transform: uppercase;
      color: #0f766e;
      letter-spacing: 0.2px;
      padding: 3px 0 4px;
      border-bottom: 1.5px solid #cbd5e1;
      margin-bottom: 4px;
    }
    table { width: 100%; border-collapse: collapse; }
    thead { display: table-header-group; }
    tr { page-break-inside: avoid; }
    th, td {
      border: 1px solid #cbd5e1;
      padding: ${cellPad};
      font-size: ${fontSizeTable};
      vertical-align: middle;
    }
    th {
      background: #0f766e;
      color: #ffffff;
      font-weight: 700;
      text-transform: uppercase;
      font-size: 9px;
      letter-spacing: 0.2px;
      text-align: center;
      border-color: #0d665f;
    }
    .row-alt { background: #f8fafc; }
    .tfoot-row td {
      background: #f0fdfa;
      font-weight: 900;
      border-top: 2px solid #0f766e;
      color: #0f172a;
    }
    .c { text-align: center; }
    .r { text-align: right; }
    .b { font-weight: 700; }
    .mono { font-family: Consolas, "Courier New", monospace; }
    .sub { font-size: 8.5px; color: #64748b; font-weight: 400; margin-top: 1px; }
    .stage-pill {
      display: inline-block;
      padding: 1.5px 6px;
      border-radius: 4px;
      font-size: 9px;
      font-weight: 700;
      white-space: nowrap;
    }

    /* PENDING ORDERS NOTE */
    .pending-strip {
      background: #fffbeb;
      border: 1px dashed #f59e0b;
      border-radius: 6px;
      padding: 6px 10px;
      font-size: 9.5px;
      color: #78350f;
      margin-bottom: 10px;
    }
    .pending-title { font-weight: 800; color: #92400e; margin-bottom: 1px; }

    /* BOTTOM ANCHORED SUMMARY + SIGNATURES */
    .bottom-block {
      margin-top: 10px;
      page-break-inside: avoid;
      flex-shrink: 0;
    }
    .summary-grid {
      display: grid;
      grid-template-columns: 1.15fr 0.85fr;
      gap: 10px;
      align-items: stretch;
      margin-bottom: 14px;
    }
    .notes-box {
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      padding: 8px 10px;
      background: #f8fafc;
      font-size: 9.5px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
    }
    .words-line {
      background: #fff;
      border: 1px solid #cbd5e1;
      border-radius: 5px;
      padding: 5px 8px;
      margin: 4px 0 6px;
      font-size: 10px;
      font-style: italic;
      font-weight: 700;
      color: #0f766e;
    }
    .stage-mini {
      display: flex;
      flex-wrap: wrap;
      gap: 5px;
      margin-bottom: 5px;
    }
    .stage-mini span {
      padding: 2px 6px;
      border-radius: 4px;
      font-size: 9px;
      font-weight: 700;
    }

    .totals-box {
      border: 1.5px solid #0f766e;
      border-radius: 8px;
      overflow: hidden;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
    }
    .totals-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 5.5px 10px;
      border-bottom: 1px solid #e2e8f0;
      font-size: 10.5px;
    }
    .totals-row.grand {
      background: #0f766e;
      color: #ffffff;
      border-bottom: none;
      padding: 8px 10px;
      font-size: 12px;
      font-weight: 900;
    }

    .sign-grid {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 14px;
      text-align: center;
      margin-top: 6px;
      padding-top: 8px;
      border-top: 1px solid #e2e8f0;
    }
    .sign-role { font-size: 10px; font-weight: 800; text-transform: uppercase; color: #0f172a; }
    .sign-hint { font-size: 8.5px; color: #64748b; font-style: italic; margin-top: 1px; }
    .sign-space { height: 52px; }
    .sign-name { font-size: 10.5px; font-weight: 800; color: #0f172a; }

    .legal-footer {
      margin-top: 10px;
      padding-top: 5px;
      border-top: 1px dashed #cbd5e1;
      display: flex;
      justify-content: space-between;
      font-size: 8.5px;
      color: #64748b;
    }

    @media print {
      body { background: #fff; padding: 0; }
      .no-print { display: none !important; }
      .a4-sheet {
        width: 100%;
        min-height: 280mm;
        margin: 0;
        padding: 0;
        box-shadow: none;
      }
      @page {
        size: A4 portrait;
        margin: 8mm 10mm;
      }
    }
  </style>
</head>
<body>
  <div class="no-print">
    <div>
      <b>Xem trước bản in A4</b> · ${escapeHtml(workshop.tenXuong)} (${escapeHtml(period.labelThang)})
    </div>
    <div>
      <button class="btn-print" onclick="window.print()">In phiếu A4 / Lưu PDF</button>
      <button class="btn-close" onclick="window.close()">Đóng</button>
    </div>
  </div>

  <div class="a4-sheet">
    <div class="top-content">
      <!-- HEADER CÔNG TY -->
      <div class="co-header">
        <div class="co-left">
          <img src="${escapeHtml(COMPANY_INFO.logoUrl)}" alt="Logo" class="co-logo" onerror="this.style.display='none'" />
          <div>
            <div class="co-name">${escapeHtml(COMPANY_INFO.tenTiengViet)}</div>
            <div class="co-en">${escapeHtml(COMPANY_INFO.tenTiengAnh)} · POLOMIMIN® &amp; MAN PJ®</div>
            <div class="co-meta">
              MST: <b>${escapeHtml(COMPANY_INFO.maSoThue)}</b> · Hotline: <b>${escapeHtml(COMPANY_INFO.dienThoai)}</b><br />
              Địa chỉ: ${escapeHtml(COMPANY_INFO.diaChiTruSoChinh)}
            </div>
          </div>
        </div>
        <div class="co-right">
          <div class="doc-badge">Phiếu Đối Soát · ${escapeHtml(brandScopeLabel)}</div>
          <div class="doc-code">${escapeHtml(docCode)}</div>
          <div class="doc-date">
            Kỳ chốt: <b>${escapeHtml(period.tuNgayLabel)} – ${escapeHtml(period.denNgayLabel)}</b><br />
            Ngày phát lương: <b>${escapeHtml(period.ngayPhatLuongLabel)}</b><br />
            Ngày in: ${escapeHtml(printedAt)}
          </div>
        </div>
      </div>

      <!-- TIÊU ĐỀ -->
      <div class="title-band">
        <h1 class="title-main">Bảng Đối Soát Tiền Công Gia Công ${escapeHtml(period.labelThang)} · ${escapeHtml(brandScopeLabel)}</h1>
        <div class="title-sub">
          Căn cứ các lệnh cắt đã giao hàng về công ty &amp; hoàn thành <b>Đóng gói / Nhập kho</b> từ ${escapeHtml(period.tuNgayLabel)} đến ${escapeHtml(period.denNgayLabel)}
        </div>
      </div>

      <!-- THÔNG TIN XƯỞNG -->
      <div class="info-grid">
        <div class="info-row"><span class="info-k">Đơn vị gia công:</span><span class="info-v">${escapeHtml(workshop.tenXuong)}</span></div>
        <div class="info-row"><span class="info-k">Mã xưởng / Chuyên:</span><span class="info-v mono">${escapeHtml(workshop.maXuong)} · ${escapeHtml(workshop.chuyenMon)}</span></div>
        <div class="info-row"><span class="info-k">Người liên hệ:</span><span class="info-v">${escapeHtml(workshop.nguoiLienHe || "—")}${phoneFormatted ? ` · SĐT: ${escapeHtml(phoneFormatted)}` : ""}</span></div>
        <div class="info-row"><span class="info-k">Tài khoản nhận:</span><span class="info-v mono">${escapeHtml(workshop.soTaiKhoan || "Chưa cập nhật")}${workshop.nganHang ? ` (${escapeHtml(workshop.nganHang)})` : ""}</span></div>
        ${workshop.maSoThue && !/^[-—]+$/.test(workshop.maSoThue.trim()) ? `<div class="info-row"><span class="info-k">MST đối tác:</span><span class="info-v mono">${escapeHtml(workshop.maSoThue)}</span></div>` : `<div class="info-row"><span class="info-k">Phụ trách chi:</span><span class="info-v">${escapeHtml(COMPANY_INFO.tenTiengViet)}</span></div>`}
        <div class="info-row"><span class="info-k">Lịch phát lương:</span><span class="info-v" style="color:#0f766e">Ngày ${escapeHtml(period.ngayPhatLuongLabel)} (chuyển khoản)</span></div>
      </div>

      <!-- 4 KPI MINI -->
      <div class="kpi-strip">
        <div class="kpi-box">
          <div class="kpi-l">Mã lệnh chốt kỳ</div>
          <div class="kpi-v">${workshop.soMaLenhDaChot} mã</div>
          <div class="kpi-s">Tổng nhận tháng: ${workshop.tongMaLenhTrongThang} mã</div>
        </div>
        <div class="kpi-box">
          <div class="kpi-l">Tổng SL hoàn thành</div>
          <div class="kpi-v">${workshop.tongSLDaChot.toLocaleString("vi-VN")} sp</div>
          <div class="kpi-s">${workshop.linesDaChot.length} dòng công đoạn</div>
        </div>
        <div class="kpi-box">
          <div class="kpi-l">Đã tạm ứng trong kỳ</div>
          <div class="kpi-v" style="color:#0369a1">${formatMoneyVN(workshop.daTamUngTrongKy)}</div>
          <div class="kpi-s">${workshop.dsTamUng.length} phiếu chi</div>
        </div>
        <div class="kpi-box highlight">
          <div class="kpi-l">Thực nhận ${escapeHtml(period.ngayPhatLuongLabel)}</div>
          <div class="kpi-v">${formatMoneyVN(workshop.conPhaiTraNgay10)}</div>
          <div class="kpi-s">= Chốt kỳ ${workshop.tongDieuChinhNet !== 0 ? (workshop.tongDieuChinhNet > 0 ? `+ ${formatMoneyVN(workshop.tongDieuChinhNet)} ` : `- ${formatMoneyVN(Math.abs(workshop.tongDieuChinhNet))} `) : ""}− Tạm ứng</div>
        </div>
      </div>

      <!-- BẢNG CHI TIẾT LỆNH CẮT -->
      <div class="section">
        <div class="sec-head">
          <span>I. Chi tiết mã lệnh cắt đã hoàn thành đóng gói nhập kho (Đủ điều kiện chốt lương)</span>
          <span class="mono">${workshop.soMaLenhDaChot} mã · ${formatMoneyVN(workshop.tongTienChot)}</span>
        </div>
        <table>
          <thead>
            <tr>
              <th style="width:28px">STT</th>
              <th style="width:94px">Mã lệnh cắt</th>
              <th>Mã SP / Loại</th>
              <th style="width:66px">Công đoạn</th>
              <th style="width:68px">Ngày về kho</th>
              <th style="width:54px">SL SP</th>
              <th style="width:66px">Đơn giá</th>
              <th style="width:86px">Thành tiền (đ)</th>
            </tr>
          </thead>
          <tbody>
            ${
              settledRowsHtml ||
              `<tr><td colspan="8" class="c" style="padding:18px;color:#64748b">Chưa có mã lệnh cắt đủ điều kiện chốt lương trong ${escapeHtml(period.labelThang)}.</td></tr>`
            }
            ${
              rowCount > 0
                ? `<tr class="tfoot-row">
                    <td colspan="5" class="r">CỘNG TIỀN CÔNG CHỐT KỲ (${workshop.soMaLenhDaChot} mã lệnh cắt)</td>
                    <td class="r mono">${workshop.tongSLDaChot.toLocaleString("vi-VN")}</td>
                    <td class="c">—</td>
                    <td class="r mono" style="color:#065f46">${workshop.tongTienChot.toLocaleString("vi-VN")}</td>
                  </tr>`
                : ""
            }
          </tbody>
        </table>
      </div>

      ${adjustmentsSectionHtml}
      ${advanceSectionHtml}
      ${pendingNoteHtml}
    </div>

    <!-- KHỐI TỔNG KẾT + BẰNG CHỮ + CHỮ KÝ GHIM ĐÁY TRANG A4 -->
    <div class="bottom-block">
      <div class="summary-grid">
        <div class="notes-box">
          <div>
            <div class="stage-mini">
              <span style="background:#ecfdf5;color:#065f46;border:1px solid #a7f3d0">May áo: ${workshop.theoCongDoan.may_ao.tongSL.toLocaleString("vi-VN")} sp · ${formatMoneyVN(workshop.theoCongDoan.may_ao.tongTien)}</span>
              <span style="background:#f0f9ff;color:#075985;border:1px solid #bae6fd">May quần: ${workshop.theoCongDoan.may_quan.tongSL.toLocaleString("vi-VN")} sp · ${formatMoneyVN(workshop.theoCongDoan.may_quan.tongTien)}</span>
              <span style="background:#f5f3ff;color:#5b21b6;border:1px solid #ddd6fe">In/Thêu: ${workshop.theoCongDoan.in_theu.tongSL.toLocaleString("vi-VN")} sp · ${formatMoneyVN(workshop.theoCongDoan.in_theu.tongTien)}</span>
            </div>
            <div style="font-weight:700;color:#334155">Số tiền thực nhận bằng chữ:</div>
            <div class="words-line">${escapeHtml(numberToVietnameseWords(workshop.conPhaiTraNgay10))}</div>
          </div>
          <div style="color:#475569;line-height:1.38">
            <b>Quy định đối soát:</b> Chỉ chốt thanh toán các đơn đã giao về công ty và hoàn thành <b>Đóng gói / Nhập kho</b> từ ngày 01 đến cuối tháng. Quý xưởng vui lòng kiểm tra và phản hồi trước ngày 08 hàng tháng để công ty chi lương đúng ngày <b>${escapeHtml(period.ngayPhatLuongLabel)}</b>.
            ${missingPriceNote}
          </div>
        </div>

        <div class="totals-box">
          <div>
            <div class="totals-row"><span>Tổng tiền công May áo</span><span class="mono b">${formatMoneyVN(workshop.theoCongDoan.may_ao.tongTien)}</span></div>
            <div class="totals-row"><span>Tổng tiền công May quần</span><span class="mono b">${formatMoneyVN(workshop.theoCongDoan.may_quan.tongTien)}</span></div>
            <div class="totals-row"><span>Tổng tiền công In / Thêu</span><span class="mono b">${formatMoneyVN(workshop.theoCongDoan.in_theu.tongTien)}</span></div>
            <div class="totals-row" style="background:#f8fafc"><span><b>Tổng công nợ chốt kỳ</b></span><span class="mono b">${formatMoneyVN(workshop.tongTienChot)}</span></div>
            ${workshop.tongCongThem > 0 ? `<div class="totals-row"><span>Cộng thêm điều chỉnh</span><span class="mono b" style="color:#065f46">+ ${formatMoneyVN(workshop.tongCongThem)}</span></div>` : ""}
            ${workshop.tongKhauTru > 0 ? `<div class="totals-row"><span>Khấu trừ điều chỉnh</span><span class="mono b" style="color:#b91c1c">- ${formatMoneyVN(workshop.tongKhauTru)}</span></div>` : ""}
            <div class="totals-row"><span>Trừ đã tạm ứng trong kỳ</span><span class="mono b" style="color:#0369a1">- ${formatMoneyVN(workshop.daTamUngTrongKy)}</span></div>
            ${workshop.soDuChuyenKySau > 0 ? `<div class="totals-row" style="background:#fefce8"><span>Số dư dư ứng chuyển kỳ sau</span><span class="mono b" style="color:#92400e">${formatMoneyVN(workshop.soDuChuyenKySau)}</span></div>` : ""}
          </div>
          <div class="totals-row grand">
            <span>THỰC TRẢ ${escapeHtml(period.ngayPhatLuongLabel.slice(0, 5))}</span>
            <span class="mono">${formatMoneyVN(workshop.conPhaiTraNgay10)}</span>
          </div>
        </div>
      </div>

      <div class="sign-grid">
        <div>
          <div class="sign-role">Đại diện xưởng gia công</div>
          <div class="sign-hint">(Ký, ghi rõ họ tên xác nhận số liệu)</div>
          <div class="sign-space"></div>
          <div class="sign-name">${escapeHtml(workshop.nguoiLienHe || workshop.tenXuong)}</div>
        </div>
        <div>
          <div class="sign-role">Kế toán công nợ</div>
          <div class="sign-hint">(Ký, ghi rõ họ tên lập bảng)</div>
          <div class="sign-space"></div>
          <div class="sign-name">Phòng Kế Toán</div>
        </div>
        <div>
          <div class="sign-role">Giám đốc duyệt chi</div>
          <div class="sign-hint">(Ký tên &amp; đóng dấu)</div>
          <div class="sign-space"></div>
          <div class="sign-name">${escapeHtml(COMPANY_INFO.nguoiDaiDien)}</div>
        </div>
      </div>

      <div class="legal-footer">
        <span>${escapeHtml(COMPANY_INFO.tenTiengViet)} · MST: ${escapeHtml(COMPANY_INFO.maSoThue)} · ĐT: ${escapeHtml(COMPANY_INFO.dienThoai)}</span>
        <span>Chứng từ in tự động từ MIMIN ERP · Mã: ${escapeHtml(docCode)}</span>
      </div>
    </div>
  </div>
</body>
</html>`;
}

export function openWorkshopPayrollPrintWindow(
  workshop: WorkshopPayrollSummary,
  period: PayrollPeriodInfo,
  brandScope?: BrandScope
): boolean {
  if (typeof window === "undefined") return false;
  const html = buildWorkshopPayrollPrintHtml(workshop, period, {
    origin: window.location.origin,
    brandScope,
  });
  const win = window.open("", "_blank", "width=980,height=840");
  if (!win) return false;
  win.document.open();
  win.document.write(html);
  win.document.close();
  win.focus();
  return true;
}
