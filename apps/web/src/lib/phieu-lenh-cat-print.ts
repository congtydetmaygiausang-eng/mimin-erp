// =================================================================
// MODULE IN PHIẾU LỆNH CẮT & SẢN XUẤT CHUẨN A4 - POLOMIMIN / MANPJ
// Thiết kế dựa 100% từ thông tin trên Lệnh Cắt Sản Xuất (LenhCatModal)
// Cập nhật:
//  - Ảnh / Swatch MÀU VẢI CHÍNH to rõ nổi bật (58px)
//  - Thông tin tên công ty lớn hơn, bố cục xuống dòng rõ ràng
//  - KHÔNG hiển thị cột đơn giá và chi phí trên phiếu in
//  - Vừa vặn 100% đúng 1 trang A4 không khoảng trắng thừa
// =================================================================

import { LOAI_SP_LABELS, type LenhCat, type LoaiSP, type MauVai } from "./data/lenh-cat-store";
import { DOI_TAC_GIA_CONG } from "./doi-tac-gia-cong";
import { buildOutsourceQrUrl, renderQrSvgMarkup } from "./qr-gia-cong";

export interface PhieuLenhCatPrintOptions {
  tenCongTy?: string;
  mst?: string;
  diaChi?: string;
  thuongHieu?: string;
  soDienThoai?: string;
  nguoiLapPhieu?: string;
}

const DEFAULT_OPTIONS: PhieuLenhCatPrintOptions = {
  tenCongTy: "CÔNG TY TNHH DỆT MAY GIÀU SANG",
  mst: "0318507560",
  diaChi: "12/39 Xuân Thới Thượng 58C, Hóc Môn, TP.HCM",
  thuongHieu: "MANPJ - POLOMIMIN",
  soDienThoai: "0774480916",
  nguoiLapPhieu: "Hồ Minh Sang",
};

/**
 * Trả về mã màu swatch và màu chữ tương phản cho từng tên màu may mặc Việt Nam
 */
function getColorSwatch(colorName?: string): { hex: string; text: string; short: string; border: string } {
  const c = (colorName || "").toLowerCase().trim();
  if (c.includes("đen") || c.includes("black")) return { hex: "#0f172a", text: "#ffffff", short: "ĐEN", border: "#334155" };
  if (c.includes("trắng") || c.includes("white")) return { hex: "#ffffff", text: "#0f172a", short: "TRẮNG", border: "#94a3b8" };
  if (c.includes("xám nhạt") || c.includes("tiêu nhạt") || c.includes("muối tiêu nhạt")) return { hex: "#cbd5e1", text: "#0f172a", short: "XÁM", border: "#94a3b8" };
  if (c.includes("xám") || c.includes("grey") || c.includes("gray") || c.includes("tiêu")) return { hex: "#64748b", text: "#ffffff", short: "XÁM", border: "#475569" };
  if (c.includes("xanh nhớt") || c.includes("nhớt") || c.includes("rêu") || c.includes("cỏ úa")) return { hex: "#365314", text: "#ffffff", short: "RÊU", border: "#4d7c0f" };
  if (c.includes("xanh đen") || c.includes("navy")) return { hex: "#172554", text: "#ffffff", short: "NAVY", border: "#1e3a8a" };
  if (c.includes("xanh dương") || c.includes("blue") || c.includes("bích")) return { hex: "#1d4ed8", text: "#ffffff", short: "XANH", border: "#2563eb" };
  if (c.includes("xanh lá") || c.includes("green")) return { hex: "#15803d", text: "#ffffff", short: "LÁ", border: "#16a34a" };
  if (c.includes("xanh ngọc") || c.includes("ngọc") || c.includes("mint")) return { hex: "#0d9488", text: "#ffffff", short: "NGỌC", border: "#14b8a6" };
  if (c.includes("da") || c.includes("kem") || c.includes("be") || c.includes("beige") || c.includes("nude")) return { hex: "#fde68a", text: "#78350f", short: "DA", border: "#f59e0b" };
  if (c.includes("nâu") || c.includes("brown") || c.includes("cà phê") || c.includes("cafe")) return { hex: "#78350f", text: "#ffffff", short: "NÂU", border: "#92400e" };
  if (c.includes("đỏ đô") || c.includes("maroon") || c.includes("đô")) return { hex: "#881337", text: "#ffffff", short: "ĐÔ", border: "#9f1239" };
  if (c.includes("đỏ") || c.includes("red")) return { hex: "#b91c1c", text: "#ffffff", short: "ĐỎ", border: "#dc2626" };
  if (c.includes("vàng") || c.includes("yellow")) return { hex: "#eab308", text: "#713f12", short: "VÀNG", border: "#ca8a04" };
  if (c.includes("cam") || c.includes("orange")) return { hex: "#ea580c", text: "#ffffff", short: "CAM", border: "#c2410c" };
  if (c.includes("hồng") || c.includes("pink")) return { hex: "#db2777", text: "#ffffff", short: "HỒNG", border: "#be185d" };
  if (c.includes("tím") || c.includes("purple")) return { hex: "#7e22ce", text: "#ffffff", short: "TÍM", border: "#6b21a8" };
  return { hex: "#e2e8f0", text: "#1e293b", short: (colorName || "MÀU").substring(0, 4).toUpperCase(), border: "#cbd5e1" };
}

function formatPrintDate(d?: string): string {
  if (!d) return "—";
  if (d.includes("/")) return d;
  try {
    const parsed = new Date(d);
    if (!isNaN(parsed.getTime())) {
      return parsed.toLocaleDateString("vi-VN");
    }
  } catch {}
  return d;
}

/**
 * Sinh mã HTML hoàn chỉnh cho Phiếu Lệnh Cắt Sản Xuất trên khổ A4
 * Dựa 100% trên dữ liệu của Lệnh Cắt Sản Xuất (LenhCatModal)
 */
export function generatePhieuLenhCatA4HTML(
  lc: Partial<LenhCat> & {
    id?: string;
    maSP?: string;
    tenSP?: string;
    loaiSP?: LoaiSP;
    loaiLenh?: string;
    khachHang?: string;
    tongSL?: number | string;
    tongSLThucTe?: number | string;
    tiLeSize?: string;
    hanHoanThanh?: string;
    ngayTao?: string;
    phuTrachCat?: string;
    phuTrachSX?: string;
    ghiChuKyThuat?: string;
    ghiChu?: string;
    ghiChuInTheu?: string;
    ghiChuSoDoChinh?: string;
    ghiChuSoDoPhoi?: string;
    dsMau?: MauVai[];
    phanCong?: any[];
    daiSoDoChinh?: string;
    khoSoDoChinh?: string;
    daiSoDoPhoi?: string;
    khoSoDoPhoi?: string;
    hinhAnhDaiDien?: string;
  },
  customOptions?: PhieuLenhCatPrintOptions
): string {
  const opts = { ...DEFAULT_OPTIONS, ...customOptions };

  const maLenh = lc.id || `LC-${new Date().getFullYear()}-0001`;
  const lenhQrUrl = buildOutsourceQrUrl({ lc: maLenh });
  const lenhQrSvg = renderQrSvgMarkup(lenhQrUrl, { sizePx: 66 });
  const ngayBatDauText = formatPrintDate(lc.ngayTao);
  const hanHoanThanhText = formatPrintDate(lc.hanHoanThanh);

  const isBo = (lc.loaiSP || "").toLowerCase().includes("bo");
  const loaiSPText = lc.loaiSP ? (LOAI_SP_LABELS[lc.loaiSP] || lc.loaiSP) : (isBo ? "Bộ Trụ" : "Áo Polo");
  const isHangDat = lc.loaiLenh === "HangDat";
  const loaiLenhText = isHangDat ? "Hàng Đặt" : "Hàng Nhà";
  const khachHangText = isHangDat 
    ? (lc.khachHang && lc.khachHang.trim() && lc.khachHang !== "-- Chọn Khách Hàng --" ? lc.khachHang : "Khách Hàng Đặt")
    : "MANPJ / POLOMIMIN";

  const dsMau = lc.dsMau || [];
  const soMau = dsMau.length || 1;
  const tongSL = Number(lc.tongSLThucTe || lc.tongSL || 0);
  const donViTinh = isBo ? "BỘ" : "CÁI";

  // Cơ cấu màu sắc
  const slBinhQuan = soMau > 0 ? Math.round(tongSL / soMau) : tongSL;
  const coCauText = `${soMau} MÀU × ~${slBinhQuan} ${donViTinh}/MÀU`;

  // Quét tìm mã M01..M29 để lấy ảnh sản phẩm gốc có độ phân giải cao (chỉ dùng các mã có file thật trong /product-models/)
  const KNOWN_M_MODEL_NUMS = new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 20, 22, 23, 24, 25, 26, 27, 28, 29]);
  const scanCode = `${lc.maSP || ""} ${lc.tenSP || ""}`.toUpperCase();
  const mMatch = scanCode.match(/\bM0?([1-9]|[12][0-9])\b/);
  const mNum = mMatch ? parseInt(mMatch[1], 10) : 0;
  const normalizedMCode = mNum && KNOWN_M_MODEL_NUMS.has(mNum) ? (mNum < 10 ? `M0${mNum}` : `M${mNum}`) : "";

  // Tìm ảnh sản phẩm đại diện (Ưu tiên ảnh chụp mẫu lớn từ /product-models/)
  let productImg = "";
  let pantsImg = "";
  let fallbackImg = "";
  if (lc.hinhAnhDaiDien && !lc.hinhAnhDaiDien.includes("Phieu_Giao_Nhan")) {
    fallbackImg = lc.hinhAnhDaiDien;
  }
  if (dsMau.length > 0) {
    if (!fallbackImg) {
      const foundWithImg = dsMau.find(m => m.img && m.img.trim().length > 0 && !m.img.includes("Phieu_Giao_Nhan"));
      if (foundWithImg) fallbackImg = foundWithImg.img;
    }
    const foundWithPants = dsMau.find(m => m.imgQuan && m.imgQuan.trim().length > 0 && !m.imgQuan.includes("Phieu_Giao_Nhan"));
    if (foundWithPants) pantsImg = foundWithPants.imgQuan || "";
  }
  if (normalizedMCode) {
    productImg = `/product-models/${normalizedMCode}.png`;
  } else {
    productImg = fallbackImg;
  }
  if (!productImg && normalizedMCode) {
    productImg = `/phieu-cat/Phieu_Giao_Nhan_${normalizedMCode}.png`;
  }
  if (!productImg && lc.hinhAnhDaiDien) {
    productImg = lc.hinhAnhDaiDien;
  }

  // Thu thập danh sách size có trong bảng phân bổ size
  const allSizesSet = new Set<string>();
  dsMau.forEach(m => {
    (m.phanBoSize || []).forEach(p => {
      if (p.size) allSizesSet.add(p.size);
    });
  });

  let sizeList = Array.from(allSizesSet);
  if (sizeList.length === 0) {
    const rawRatio = lc.tiLeSize || "1:1:1:1";
    const parts = rawRatio.split(/[:,-]/);
    if (parts.length === 4) sizeList = ["M", "L", "XL", "2XL"];
    else if (parts.length === 5) sizeList = ["M", "L", "XL", "2XL", "3XL"];
    else if (parts.length === 6) sizeList = ["S", "M", "L", "XL", "2XL", "3XL"];
    else sizeList = ["M", "L", "XL", "2XL"];
  }

  const tiLeDisplay = lc.tiLeSize ? lc.tiLeSize.replace(/:/g, " - ") : "1 - 1 - 1 - 1";
  const firstDinhMuc = dsMau[0]?.dinhMuc || (isBo ? 0.26 : 0.22);

  const escapeHtml = (val?: string) =>
    (val || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  // Ghi chú và thông số sơ đồ cắt may (trích xuất chuẩn xác từ Lệnh Cắt)
  const rawNoteLines = [
    lc.ghiChu ? `Ghi chú chung: ${escapeHtml(lc.ghiChu)}` : "",
    lc.ghiChuKyThuat ? `Kỹ thuật: ${escapeHtml(lc.ghiChuKyThuat)}` : "",
    lc.ghiChuInTheu ? `In/Thêu: ${escapeHtml(lc.ghiChuInTheu)}` : "",
    lc.ghiChuSoDoChinh ? `Sơ đồ chính: ${escapeHtml(lc.ghiChuSoDoChinh)}` : "",
    lc.ghiChuSoDoPhoi ? `Sơ đồ phối: ${escapeHtml(lc.ghiChuSoDoPhoi)}` : "",
    lc.daiSoDoChinh ? `KT Sơ đồ chính: ${escapeHtml(lc.daiSoDoChinh)}${lc.khoSoDoChinh ? ` / khổ ${escapeHtml(lc.khoSoDoChinh)}` : ""}` : "",
    lc.daiSoDoPhoi ? `KT Sơ đồ phối: ${escapeHtml(lc.daiSoDoPhoi)}${lc.khoSoDoPhoi ? ` / khổ ${escapeHtml(lc.khoSoDoPhoi)}` : ""}` : "",
  ].filter(Boolean);
  const ghiChuTongHop = rawNoteLines.join(" | ");
  const toTruongCatName = escapeHtml(
    !lc.phuTrachCat || lc.phuTrachCat === "XUONG_NHA"
      ? "Xưởng nhà"
      : lc.phuTrachCat
  );

  // Danh sách công đoạn phân công sản xuất lấy từ Lệnh Cắt (KHÔNG CÓ ĐƠN GIÁ THEO YÊU CẦU)
  const rawPhanCong = lc.phanCong && Array.isArray(lc.phanCong) && lc.phanCong.length > 0 ? lc.phanCong : [];
  
  const congDoanList = rawPhanCong.length > 0 ? rawPhanCong.map((p: any, idx: number) => {
    const isOutsource = p.loaiNguoi === "xuong_ngoai" || (p.nguoiMa && String(p.nguoiMa).startsWith("GC-"));
    return {
      stt: idx + 1,
      tenCongDoan: p.tenCongDoan || "Công đoạn",
      nguoiTen: p.nguoiTen || (p.nguoiMa === "XUONG_NHA" ? "Xưởng nhà" : p.nguoiMa) || "—",
      hinhThuc: isOutsource ? "Gia công ngoài" : "Nội bộ",
    };
  }) : [
    { stt: 1, tenCongDoan: "Cắt bộ", nguoiTen: lc.phuTrachCat || "Xưởng nhà", hinhThuc: "Nội bộ" },
    { stt: 2, tenCongDoan: "In/Thêu", nguoiTen: "Xưởng in/thêu", hinhThuc: "Gia công ngoài" },
    { stt: 3, tenCongDoan: isBo ? "May áo" : "May thành phẩm", nguoiTen: "Xưởng may", hinhThuc: "Gia công ngoài" },
    ...(isBo ? [{ stt: 4, tenCongDoan: "May quần", nguoiTen: "Xưởng may quần", hinhThuc: "Gia công ngoài" }] : []),
    { stt: isBo ? 5 : 4, tenCongDoan: "QC (Kiểm hàng)", nguoiTen: "Tổ QC", hinhThuc: "Nội bộ" },
    { stt: isBo ? 6 : 5, tenCongDoan: "Khuy nút", nguoiTen: "Tổ Khuy Nút", hinhThuc: "Nội bộ" },
    { stt: isBo ? 7 : 6, tenCongDoan: "Ủi", nguoiTen: "Tổ Ủi", hinhThuc: "Nội bộ" },
    { stt: isBo ? 8 : 7, tenCongDoan: "Đóng gói", nguoiTen: "Tổ Đóng Gói", hinhThuc: "Nội bộ" },
    { stt: isBo ? 9 : 8, tenCongDoan: "Nhập kho", nguoiTen: "Kho thành phẩm", hinhThuc: "Nội bộ" },
  ];

  // Luôn lấy Tên + SĐT của tất cả người phụ trách / gia công trong lệnh (chỉ hiển thị Tên & SĐT)
  const normalizeLookup = (s?: string) =>
    String(s || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/gi, "d")
      .toLowerCase()
      .trim();
  const lienHePhuTrachList = rawPhanCong
    .map((p: any) => {
      const ma = String(p?.nguoiMa || "").trim();
      const ten = String(p?.nguoiTen || "").trim();
      const partner = DOI_TAC_GIA_CONG.find((d) => {
        if (ma && d.ma.toUpperCase() === ma.toUpperCase()) return true;
        const nt = normalizeLookup(ten);
        if (!nt) return false;
        const nd = normalizeLookup(d.tenDonVi);
        return nd === nt || nd.includes(nt) || nt.includes(nd);
      });
      const sdt = String(p?.nguoiSDT || p?.sdt || p?.soDienThoai || partner?.sdt || "").trim();
      const displayTen = ten || partner?.tenDonVi || "";
      if (!displayTen || !sdt) return null;
      return { ten: displayTen, sdt };
    })
    .filter((x): x is { ten: string; sdt: string } => Boolean(x))
    .filter((item, index, arr) => arr.findIndex((o) => o.ten === item.ten && o.sdt === item.sdt) === index);

  // Kích thước swatch / ảnh màu lớn tự động co giãn để vừa khít 100% 1 trang A4 (kể cả khi có 6-8 màu)
  const swatchSize = dsMau.length <= 4 ? 72 : (dsMau.length === 5 ? 60 : (dsMau.length === 6 ? 48 : 40));
  const photoBoxHeight = dsMau.length <= 4 ? 266 : (dsMau.length === 5 ? 246 : (dsMau.length === 6 ? 216 : 190));

  // Tính tổng theo từng cột size
  const totalPerSize: Record<string, number> = {};
  sizeList.forEach(s => { totalPerSize[s] = 0; });

  let grandTotalQty = 0;
  let grandTotalMet = 0;
  let grandTotalDuKien = 0;

  const mauTableRows = dsMau.map((m, idx) => {
    const stt = idx + 1;
    const tenMauChinh = m.ten || `Màu ${stt}`;
    const swatch = getColorSwatch(tenMauChinh);
    const hasRealImg = m.img && m.img.trim().length > 0 && !m.img.includes("Phieu_Giao_Nhan");

    const mauQuan = isBo 
      ? (m.imgQuan ? `${tenMauChinh} (Bộ)` : (m.mauPhoi?.[0] || m.maVaiQuan || "Theo bộ")) 
      : (m.mauPhoi?.[0] || "—");
    const boDay = m.mauPhoi && m.mauPhoi.length > 1 
      ? m.mauPhoi[1] 
      : (m.mauPhoi?.[0] || "Bo dệt viền");

    // Lấy số lượng từng size
    let rowTotal = 0;
    const sizeCells = sizeList.map(s => {
      const found = (m.phanBoSize || []).find(p => p.size === s);
      const sl = found ? found.sl : 0;
      rowTotal += sl;
      totalPerSize[s] += sl;
      return `<td class="text-center font-bold" style="font-size: 13.5px; padding: 6px 3px;">${sl > 0 ? sl : "—"}</td>`;
    }).join("");

    const rowActual = m.slThucTe || (rowTotal > 0 ? rowTotal : m.slDuKien || 0);
    grandTotalQty += rowActual;
    grandTotalDuKien += (m.slDuKien || 0);

    const soMetUocTinh = m.slDuKien ? Math.round(m.slDuKien * (m.dinhMuc || firstDinhMuc) * 3.3) : "";
    if (typeof soMetUocTinh === "number") grandTotalMet += soMetUocTinh;
    const soCayUocTinh = typeof soMetUocTinh === "number" && soMetUocTinh > 0 ? (soMetUocTinh / 40).toFixed(1) : "";
    const soLopUocTinh = rowActual > 0 ? Math.ceil(rowActual / Math.max(1, sizeList.length)) : "";

    const bgRow = idx % 2 === 0 ? "bg-white" : "bg-slate-50";

    return `
      <tr class="${bgRow}">
        <td class="text-center font-mono font-bold" style="font-size: 11.5px; color: #475569;">${stt}</td>
        <td style="padding: 4.5px 7px;">
          <div style="display: flex; align-items: center; gap: 9px;">
            ${hasRealImg ? `
              <div style="width: ${swatchSize}px; height: ${swatchSize}px; border-radius: 7px; border: 1.5px solid #cbd5e1; background: #ffffff; padding: 1.5px; flex-shrink: 0; box-shadow: 0 1px 3px rgba(15,23,42,0.1); overflow: hidden;">
                <img src="${m.img}" style="width: 100%; height: 100%; object-fit: cover; object-position: center 16%; border-radius: 5px; display: block;" alt="${tenMauChinh}" />
              </div>
            ` : `
              <div style="width: ${swatchSize}px; height: ${swatchSize}px; border-radius: 7px; border: 2px solid ${swatch.border}; background: ${swatch.hex}; box-shadow: inset 0 0 10px rgba(0,0,0,0.28), 0 1px 3px rgba(15,23,42,0.12); display: flex; align-items: center; justify-content: center; font-size: 12px; font-weight: 900; color: ${swatch.text}; flex-shrink: 0; letter-spacing: 0.3px; text-transform: uppercase;">
                ${swatch.short}
              </div>
            `}
            <div style="min-width: 0;">
              <div class="font-bold text-slate-900" style="font-size: 13px; line-height: 1.25;">${tenMauChinh}</div>
              ${m.maSKU ? `<div style="display: inline-block; font-size: 10px; color: #334155; background: #f1f5f9; border: 1px solid #cbd5e1; border-radius: 4px; padding: 1px 5px; font-family: ui-monospace, monospace; font-weight: 700; margin-top: 3px;">${m.maSKU}</div>` : ""}
            </div>
          </div>
        </td>
        <td style="padding: 4.5px 7px;">
          <div style="display: flex; align-items: center; gap: 6px;">
            ${m.imgQuan && !m.imgQuan.includes("Phieu_Giao_Nhan") ? `
              <div style="width: 44px; height: 44px; border-radius: 6px; border: 1.5px solid #cbd5e1; background: #ffffff; padding: 1.5px; flex-shrink: 0; overflow: hidden; box-shadow: 0 1px 2px rgba(15,23,42,0.08);">
                <img src="${m.imgQuan}" style="width: 100%; height: 100%; object-fit: cover; object-position: center 16%; border-radius: 4px; display: block;" alt="Quần" />
              </div>
            ` : ""}
            <span class="text-slate-800 font-bold" style="font-size: 11.5px;">${mauQuan}</span>
          </div>
        </td>
        <td class="text-slate-800 font-semibold" style="font-size: 11px;">${boDay}</td>
        <td class="text-center font-mono font-bold" style="font-size: 12px; color: #0f172a;">${soLopUocTinh || ""}</td>
        ${sizeCells}
        <td class="text-center font-black bg-amber-50 text-slate-900" style="font-size: 13.5px; color: #92400e;">${rowActual}</td>
        <td class="text-center font-mono font-semibold" style="font-size: 11px; color: #334155;">${soMetUocTinh || ""}</td>
        <td class="text-center font-mono font-semibold" style="font-size: 11px; color: #334155;">${soCayUocTinh || ""}</td>
        <td class="text-center font-bold text-slate-800" style="font-size: 12px;">${m.slDuKien || rowActual}</td>
      </tr>
    `;
  }).join("");

  const totalSizeFooterCells = sizeList.map(s => {
    return `<td class="text-center font-black bg-emerald-100 text-emerald-950" style="font-size: 13.5px; padding: 6px 3px;">${totalPerSize[s]}</td>`;
  }).join("");

  const originUrl = typeof window !== "undefined" ? window.location.origin : "";

  return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="utf-8">
  <title>Phiếu Lệnh Cắt Sản Xuất - ${lc.maSP || "MIMIN"} - ${maLenh}</title>
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  ${originUrl ? `<base href="${originUrl}/">` : ""}
  <style>
    /* ================= A4 EXACT PRINT OPTIMIZATION (100% VỪA VẶN 1 TRANG A4 DỌC) ================= */
    @page {
      size: A4 portrait;
      margin: 4mm 6mm 4mm 6mm;
    }

    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }

    html, body {
      margin: 0;
      padding: 0;
      font-family: "Segoe UI", Roboto, Arial, "Helvetica Neue", Helvetica, sans-serif;
      font-size: 11px;
      line-height: 1.25;
      color: #0f172a;
      background: #e2e8f0;
      height: 100%;
    }

    /* Khung A4 sheet */
    .a4-sheet {
      width: 198mm;
      height: 286mm;
      max-height: 286mm;
      margin: 8px auto;
      background: #ffffff;
      padding: 0;
      box-shadow: 0 10px 30px rgba(6, 46, 34, 0.18);
      border: 1.5px solid #062e22;
      border-radius: 4px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      overflow: hidden;
    }

    /* Nút in nổi trên thanh công cụ */
    .toolbar-no-print {
      position: sticky;
      top: 0;
      z-index: 9999;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      background: linear-gradient(135deg, #062e22 0%, #0a4f3c 100%);
      color: #ffffff;
      padding: 8px 16px;
      border-radius: 10px;
      margin: 6px auto;
      max-width: 198mm;
      box-shadow: 0 6px 18px rgba(6, 46, 34, 0.28);
      border: 1px solid rgba(255, 255, 255, 0.14);
    }
    .btn-print {
      background: linear-gradient(135deg, #f59e0b 0%, #d97706 100%);
      color: #062e22;
      border: none;
      padding: 7px 16px;
      border-radius: 7px;
      font-weight: 800;
      font-size: 12.5px;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      box-shadow: 0 2px 6px rgba(0, 0, 0, 0.2);
    }
    .btn-print:hover { filter: brightness(1.06); }
    .btn-close {
      background: rgba(255, 255, 255, 0.14);
      color: #ffffff;
      border: 1px solid rgba(255, 255, 255, 0.22);
      padding: 7px 14px;
      border-radius: 7px;
      font-size: 12.5px;
      font-weight: 600;
      cursor: pointer;
    }
    .btn-close:hover { background: rgba(255, 255, 255, 0.22); }

    /* ================= CÁC PHẦN TỬ BẢNG & LƯỚI ================= */
    .a4-main-content {
      flex: 1 1 auto;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
    }

    .top-header-wrap {
      display: flex;
      align-items: stretch;
      border-bottom: 2.5px solid #d97706;
      background: #ffffff;
    }
    .top-header-left {
      flex: 1 1 auto;
      min-width: 0;
      display: flex;
      flex-direction: column;
    }
    .banner-header {
      background: linear-gradient(135deg, #062e22 0%, #0a4f3c 65%, #0d5c46 100%);
      color: #ffffff;
      padding: 7px 12px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }
    .banner-brand-left {
      display: flex;
      align-items: center;
      gap: 10px;
      min-width: 0;
    }
    .banner-logo-wrap {
      width: 36px;
      height: 36px;
      border-radius: 8px;
      background: #ffffff;
      padding: 3px;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      box-shadow: 0 2px 6px rgba(0, 0, 0, 0.22);
    }
    .banner-logo-wrap img {
      width: 100%;
      height: 100%;
      object-fit: contain;
      display: block;
    }
    .banner-title {
      font-size: 16px;
      font-weight: 900;
      letter-spacing: 0.6px;
      text-transform: uppercase;
      line-height: 1.15;
      color: #ffffff;
    }
    .banner-brand-pill {
      display: inline-block;
      margin-top: 2px;
      font-size: 9.5px;
      font-weight: 800;
      letter-spacing: 0.9px;
      text-transform: uppercase;
      color: #fde68a;
    }
    .banner-code-badge {
      background: rgba(255, 255, 255, 0.12);
      border: 1px solid rgba(253, 230, 138, 0.45);
      border-radius: 6px;
      padding: 4px 9px;
      text-align: right;
      flex-shrink: 0;
    }
    .banner-code-label {
      font-size: 8px;
      text-transform: uppercase;
      letter-spacing: 0.6px;
      color: #a7f3d0;
      font-weight: 700;
    }
    .banner-code-val {
      font-size: 12.5px;
      font-weight: 900;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      color: #fef3c7;
      line-height: 1.2;
    }

    /* Phần thông tin công ty lớn hơn, bố cục xuống dòng rõ ràng */
    .company-banner {
      background: #f8fafc;
      padding: 5px 12px;
      display: flex;
      flex-direction: column;
      justify-content: center;
    }
    .company-name {
      font-size: 13.5px;
      font-weight: 900;
      color: #062e22;
      letter-spacing: 0.4px;
      text-transform: uppercase;
      margin-bottom: 2px;
    }
    .company-sub {
      font-size: 10.5px;
      color: #334155;
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 6px;
    }
    .company-sep {
      color: #cbd5e1;
      font-weight: bold;
    }

    .qr-header-box {
      flex: 0 0 92px;
      width: 92px;
      background: #ffffff;
      border-left: 1.5px solid #cbd5e1;
      padding: 4px;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
    }
    .qr-header-label {
      font-size: 7.5px;
      font-weight: 900;
      color: #062e22;
      letter-spacing: 0.3px;
      margin-top: 2px;
      font-family: ui-monospace, monospace;
      text-align: center;
      line-height: 1.1;
    }

    .section-title {
      background: linear-gradient(90deg, #064e3b 0%, #0a5c46 100%);
      color: #ffffff;
      padding: 4px 10px;
      font-size: 11px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.45px;
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .sec-num {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      background: #f59e0b;
      color: #062e22;
      font-weight: 900;
      font-size: 9.5px;
      border-radius: 3px;
      padding: 1px 5px;
      line-height: 1.1;
    }

    .section-title-sub {
      background: linear-gradient(90deg, #fef3c7 0%, #fffbeb 100%);
      border-top: 1.5px solid #d97706;
      border-bottom: 1px solid #cbd5e1;
      padding: 4px 10px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 11px;
      font-weight: 800;
      color: #062e22;
    }

    table.excel-table {
      width: 100%;
      border-collapse: collapse;
      table-layout: auto;
    }
    table.excel-table th, table.excel-table td {
      border: 1px solid #cbd5e1;
      padding: 3.5px 6px;
      vertical-align: middle;
      font-size: 11px;
      line-height: 1.25;
    }
    table.excel-table th {
      background: #064e3b;
      color: #ffffff;
      font-weight: 800;
      text-align: center;
      border-color: #0a5c46;
    }
    table.excel-table td.label-cell {
      background: #f1f5f9;
      font-weight: 800;
      color: #334155;
      width: 105px;
      font-size: 10.5px;
    }

    .text-center { text-align: center; }
    .text-right { text-align: right; }
    .font-bold { font-weight: bold; }
    .font-black { font-weight: 900; }
    .font-mono { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; }
    .bg-white { background: #ffffff; }
    .bg-slate-50 { background: #f8fafc; }
    .bg-amber-50 { background: #fffbeb; }
    .bg-emerald-50 { background: #ecfdf5; }
    .text-emerald-700 { color: #047857; }

    /* Khối Section 2: Bảng quy trình gia công + HÌNH ẢNH MẪU SẢN PHẨM STUDIO SẮC NÉT */
    .section-two-container {
      display: flex;
      align-items: stretch;
      width: 100%;
      border-bottom: 1.5px solid #cbd5e1;
    }
    .section-two-left {
      flex: 0 0 ${pantsImg ? 50 : 58}%;
      width: ${pantsImg ? 50 : 58}%;
      border-right: 1.5px solid #cbd5e1;
      display: flex;
      flex-direction: column;
    }
    .section-two-right {
      flex: 0 0 ${pantsImg ? 50 : 42}%;
      width: ${pantsImg ? 50 : 42}%;
      display: flex;
      flex-direction: column;
      background: #f8fafc;
    }

    .photo-header-bar {
      background: #062e22;
      color: #fef3c7;
      text-align: center;
      font-weight: 800;
      font-size: 10.5px;
      padding: 4px 8px;
      letter-spacing: 0.4px;
      display: flex;
      align-items: center;
      justify-content: space-between;
    }
    .product-img-box {
      flex: 1 1 auto;
      display: flex;
      align-items: stretch;
      justify-content: stretch;
      padding: 6px;
      gap: 6px;
      background: #f1f5f9;
      overflow: hidden;
      width: 100%;
      height: ${photoBoxHeight}px;
      min-height: ${Math.max(175, photoBoxHeight - 16)}px;
      max-height: ${photoBoxHeight}px;
    }
    .product-photo-card {
      flex: 1 1 0;
      min-width: 0;
      height: 100%;
      background: #ffffff;
      border: 1.5px solid #cbd5e1;
      border-radius: 8px;
      overflow: hidden;
      position: relative;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 3px;
      box-shadow: 0 1px 4px rgba(15, 23, 42, 0.08);
    }
    .product-img {
      width: 100%;
      height: 100%;
      max-width: 100%;
      max-height: 100%;
      object-fit: contain;
      object-position: center center;
      border-radius: 5px;
      background: #ffffff;
      display: block;
    }
    .photo-caption-pill {
      position: absolute;
      left: 6px;
      bottom: 6px;
      background: rgba(6, 46, 34, 0.86);
      color: #ffffff;
      font-size: 8.5px;
      font-weight: 800;
      letter-spacing: 0.4px;
      padding: 2px 6px;
      border-radius: 4px;
      text-transform: uppercase;
    }

    /* Khối Ghi chú & Xác nhận bàn giao ngay trên chữ ký */
    .notes-box {
      border-top: 1.5px solid #cbd5e1;
      background: #fffbeb;
      padding: 5px 10px 6px 10px;
      font-size: 10.5px;
      line-height: 1.38;
      color: #1e293b;
    }
    .notes-box-title {
      font-weight: 800;
      text-transform: uppercase;
      color: #92400e;
      font-size: 10px;
      letter-spacing: 0.35px;
      margin-bottom: 2px;
    }
    .notes-hand-line {
      border-bottom: 1px dashed #cbd5e1;
      height: 15px;
      margin-top: 2px;
    }

    .contacts-strip {
      padding: 4px 10px;
      border-top: 1px solid #cbd5e1;
      background: #f8fafc;
      font-size: 10.5px;
      line-height: 1.4;
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 4px 12px;
    }
    .contact-pill {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      background: #ffffff;
      border: 1px solid #cbd5e1;
      border-radius: 4px;
      padding: 1px 6px;
      font-size: 10px;
    }

    /* Footer chữ ký 4 bên ghim sát đáy */
    .sign-table {
      width: 100%;
      border-collapse: collapse;
      border-top: 2px solid #062e22;
      margin-top: auto;
    }
    .sign-table td {
      border: 1px solid #cbd5e1;
      width: 25%;
      text-align: center;
      padding: 6px 6px 9px 6px;
      font-size: 10.5px;
      font-weight: bold;
      vertical-align: top;
      background: #ffffff;
    }
    .sign-table td .sign-title {
      text-transform: uppercase;
      color: #062e22;
      margin-bottom: 2px;
      font-size: 10px;
      letter-spacing: 0.3px;
    }
    .sign-table td .sign-sub {
      font-weight: normal;
      font-style: italic;
      color: #64748b;
      font-size: 9px;
    }
    .sign-table td .sign-name {
      margin-top: 30px;
      font-weight: 800;
      color: #0f172a;
      font-size: 11px;
    }
    .sign-table td .sign-blank {
      margin-top: 32px;
      color: #94a3b8;
      font-weight: normal;
      letter-spacing: 1px;
      font-size: 9.5px;
    }

    /* ================= PRINT MEDIA ================= */
    @media print {
      html, body {
        width: 210mm !important;
        height: 297mm !important;
        background: #ffffff !important;
        padding: 0 !important;
        margin: 0 !important;
        overflow: hidden !important;
      }
      .toolbar-no-print {
        display: none !important;
      }
      .a4-sheet {
        width: 100% !important;
        height: 286mm !important;
        max-height: 286mm !important;
        box-shadow: none !important;
        border: 1.5px solid #062e22 !important;
        border-radius: 0 !important;
        margin: 0 !important;
        padding: 0 !important;
        overflow: hidden !important;
        page-break-after: avoid !important;
        page-break-before: avoid !important;
        page-break-inside: avoid !important;
        display: flex !important;
        flex-direction: column !important;
        justify-content: space-between !important;
      }
    }
  </style>
</head>
<body>

  <!-- Thanh công cụ (ẩn khi in) -->
  <div class="toolbar-no-print">
    <div>
      <strong>LỆNH CẮT SẢN XUẤT (CHUẨN KHỔ A4)</strong>
      <span style="opacity: 0.7; font-size: 12px; margin-left: 8px;">Mã: ${maLenh} · ${lc.maSP || ""} ${lc.tenSP || ""}</span>
    </div>
    <div style="display: flex; gap: 8px;">
      <button class="btn-print" onclick="window.print()">🖨️ In Phiếu (Khổ A4)</button>
      <button class="btn-close" onclick="window.close()">Đóng</button>
    </div>
  </div>

  <!-- Trang giấy A4 Chuẩn Vừa Vặn 100% Đầy Khổ Giấy Không Tràn Trang -->
  <div class="a4-sheet">
    <div class="a4-main-content">
      <!-- 1 & 2. Header Banner POLOMIMIN + QR định danh Lệnh Cắt -->
      <div class="top-header-wrap">
        <div class="top-header-left">
          <div class="banner-header">
            <div class="banner-brand-left">
              <div class="banner-logo-wrap">
                <img src="/logos/polomimin.png" alt="POLOMIMIN" onerror="this.style.display='none'" />
              </div>
              <div>
                <div class="banner-title">PHIẾU LỆNH CẮT SẢN XUẤT</div>
                <div class="banner-brand-pill">${opts.thuongHieu}</div>
              </div>
            </div>
            <div class="banner-code-badge">
              <div class="banner-code-label">Mã lệnh sản xuất</div>
              <div class="banner-code-val">${maLenh}</div>
            </div>
          </div>
          <div class="company-banner">
            <div class="company-name">${opts.tenCongTy}</div>
            <div class="company-sub">
              <span>Địa chỉ: <b>${opts.diaChi}</b></span>
              <span class="company-sep">•</span>
              <span>MST: <b>${opts.mst}</b></span>
              <span class="company-sep">•</span>
              <span>Hotline: <b>${opts.soDienThoai}</b></span>
            </div>
          </div>
        </div>
        <div class="qr-header-box">
          ${lenhQrSvg}
          <div class="qr-header-label">QUÉT QR LỆNH</div>
        </div>
      </div>

      <!-- 3. Section 1: Thông tin chung & Kế hoạch (Dựa 100% từ Lệnh Cắt) -->
      <div class="section-title"><span class="sec-num">01</span><span>THÔNG TIN CHUNG &amp; KẾ HOẠCH CẮT SẢN XUẤT</span></div>
      <table class="excel-table">
        <tr>
          <td class="label-cell">Mã Lệnh Cắt</td>
          <td class="font-bold font-mono" style="font-size: 13px; color: #b45309; background: #fffbeb; width: 140px;">${maLenh}</td>
          <td class="label-cell" style="width: 80px;">Loại lệnh</td>
          <td class="font-bold" style="font-size: 11.5px; width: 110px;">
            <span style="display: inline-block; padding: 1.5px 7px; border-radius: 4px; font-size: 10.5px; ${isHangDat ? "background: #fef3c7; color: #92400e; border: 1px solid #fcd34d;" : "background: #ecfdf5; color: #065f46; border: 1px solid #a7f3d0;"}">${loaiLenhText}</span>
          </td>
          <td class="label-cell" style="width: 85px;">Khách hàng</td>
          <td class="font-bold text-slate-900" style="font-size: 11.5px;">${khachHangText}</td>
        </tr>
        <tr>
          <td class="label-cell">Mã sản phẩm</td>
          <td class="font-bold font-mono" style="font-size: 13.5px; color: #064e3b; background: #ecfdf5;">${lc.maSP || "—"}</td>
          <td class="label-cell">Tên sản phẩm</td>
          <td colspan="3" class="font-bold" style="font-size: 13px; color: #0f172a;">${lc.tenSP || "—"}</td>
        </tr>
        <tr>
          <td class="label-cell">Loại SP</td>
          <td class="font-bold" style="font-size: 11.5px;">${loaiSPText}</td>
          <td class="label-cell">Tổng SL dự kiến</td>
          <td class="font-black" style="font-size: 15px; color: #047857; background: #ecfdf5;">
            ${tongSL} <span style="font-size: 10.5px; font-weight: 700;">${donViTinh}</span>
          </td>
          <td class="label-cell">Tỉ lệ size</td>
          <td class="font-bold font-mono" style="font-size: 12.5px; color: #3730a3; background: #eef2ff;">${tiLeDisplay}</td>
        </tr>
        <tr>
          <td class="label-cell">Ngày bắt đầu</td>
          <td class="font-bold font-mono" style="font-size: 11.5px;">${ngayBatDauText}</td>
          <td class="label-cell">Hạn hoàn thành</td>
          <td class="font-bold font-mono" style="font-size: 11.5px; color: #b91c1c; background: #fef2f2;">${hanHoanThanhText}</td>
          <td class="label-cell">Cơ cấu</td>
          <td class="font-bold text-slate-800" style="font-size: 11px;">${coCauText}</td>
        </tr>
      </table>

      <!-- 4. Section 2: Quy trình gia công (Trái) & HÌNH ẢNH MẪU SẢN PHẨM LỚN (Phải) -->
      <!-- ĐÃ BỎ HOÀN TOÀN CỘT ĐƠN GIÁ THEO YÊU CẦU -->
      <div class="section-title"><span class="sec-num">02</span><span>QUY TRÌNH GIA CÔNG SẢN XUẤT &amp; HÌNH ẢNH MẪU SẢN PHẨM</span></div>
      <div class="section-two-container">
        <!-- Cột Trái: Bảng quy trình gia công từ Lệnh Cắt (KHÔNG CÓ ĐƠN GIÁ) -->
        <div class="section-two-left">
          <table class="excel-table" style="border: none; height: 100%;">
            <thead>
              <tr>
                <th style="width: 30px; font-size: 10px; padding: 4px 2px;">STT</th>
                <th style="font-size: 10px; padding: 4px 6px;">CÔNG ĐOẠN</th>
                <th style="font-size: 10px; padding: 4px 6px;">ĐƠN VỊ PHỤ TRÁCH / GIA CÔNG</th>
                <th style="width: 92px; font-size: 10px; padding: 4px 2px;">HÌNH THỨC</th>
              </tr>
            </thead>
            <tbody>
              ${congDoanList.map((cd, i) => `
                <tr class="${i % 2 === 0 ? "bg-white" : "bg-slate-50"}">
                  <td class="text-center font-mono font-bold" style="font-size: 10.5px; padding: 4px 2px; color: #475569;">${cd.stt}</td>
                  <td class="font-bold text-slate-900" style="font-size: 11px; padding: 4px 6px;">${cd.tenCongDoan}</td>
                  <td class="text-slate-800 font-semibold" style="font-size: 11px; padding: 4px 6px;">${cd.nguoiTen}</td>
                  <td class="text-center" style="font-size: 10px; padding: 4px 2px;">
                    <span style="display: inline-block; padding: 1.5px 6px; border-radius: 4px; font-weight: 800; font-size: 9.5px; ${cd.hinhThuc === "Gia công ngoài" ? "background: #fdf2f8; color: #be185d; border: 1px solid #fbcfe8;" : "background: #ecfdf5; color: #047857; border: 1px solid #a7f3d0;"}">
                      ${cd.hinhThuc}
                    </span>
                  </td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>

        <!-- Cột Phải: HÌNH ẢNH MẪU SẢN PHẨM LỚN RÕ NÉT (KHUNG STUDIO, KHÔNG CẮT XÉN ÁO/QUẦN) -->
        <div class="section-two-right">
          <div class="photo-header-bar">
            <span>HÌNH ẢNH MẪU SẢN PHẨM</span>
            ${lc.maSP ? `<span style="background: rgba(255,255,255,0.16); padding: 1px 6px; border-radius: 4px; font-family: ui-monospace, monospace; color: #ffffff;">${lc.maSP}</span>` : ""}
          </div>
          <div class="product-img-box">
            ${productImg ? `
              <div class="product-photo-card">
                <img src="${productImg}" class="product-img" ${fallbackImg && fallbackImg !== productImg ? `onerror="if(!this.dataset.fb){this.dataset.fb='1';this.src='${fallbackImg}';}"` : ""} alt="${lc.tenSP || "Mẫu sản phẩm"}" />
                <span class="photo-caption-pill">${pantsImg ? "Mẫu Áo / Bộ" : "Ảnh Mẫu Chính"}</span>
              </div>
              ${pantsImg ? `
                <div class="product-photo-card">
                  <img src="${pantsImg}" class="product-img" alt="Mẫu quần" />
                  <span class="photo-caption-pill">Mẫu Quần</span>
                </div>
              ` : ""}
            ` : `
              <div class="product-photo-card" style="flex-direction: column; color: #94a3b8; font-size: 12px;">
                <div style="font-size: 38px; margin-bottom: 6px;">👕</div>
                <i>Chưa có ảnh mẫu sản phẩm</i>
              </div>
            `}
          </div>
        </div>
      </div>

      <!-- 5. Section 3: Bảng Tỉ Lệ Size & Phân bổ chi tiết màu -->
      <div class="section-title-sub">
        <span style="display: inline-flex; align-items: center; gap: 6px;">
          <span class="sec-num">03</span>
          <span>BẢNG TỈ LỆ SIZE &amp; CHI TIẾT CẮT THEO MÀU (${soMau} MÀU)</span>
        </span>
        <span class="font-mono" style="color: #92400e; background: #ffffff; border: 1px solid #fcd34d; padding: 1.5px 8px; border-radius: 4px; font-size: 11px;">Tỉ lệ size: ${sizeList.map(s => `${s}: 1`).join(" | ")} (${tiLeDisplay})</span>
      </div>

      <table class="excel-table">
        <thead>
          <tr>
            <th style="width: 28px; font-size: 10px; padding: 5px 2px;">STT</th>
            <th style="min-width: 175px; font-size: 10.5px; padding: 5px 6px;">MÀU VẢI CHÍNH (ẢNH / SWATCH)</th>
            <th style="width: 115px; font-size: 10px; padding: 5px 4px;">${isBo ? "MÀU QUẦN" : "MÀU PHỐI"}</th>
            <th style="width: 75px; font-size: 10px; padding: 5px 4px;">BO / DÂY</th>
            <th style="width: 44px; font-size: 10px; padding: 5px 2px;">SỐ LỚP</th>
            ${sizeList.map(s => `<th style="width: 36px; font-size: 11px; padding: 5px 2px;">${s}</th>`).join("")}
            <th style="width: 65px; background: #b45309; border-color: #92400e; font-size: 11px; padding: 5px 2px;">TỔNG ${donViTinh}</th>
            <th style="width: 46px; font-size: 9.5px; padding: 5px 2px;">SỐ MÉT</th>
            <th style="width: 42px; font-size: 9.5px; padding: 5px 2px;">SỐ CÂY</th>
            <th style="width: 58px; font-size: 10px; padding: 5px 2px;">SL DỰ KIẾN</th>
          </tr>
        </thead>
        <tbody>
          ${mauTableRows}
          <!-- Hàng tổng cộng -->
          <tr style="background: #ecfdf5; font-weight: bold; border-top: 2px solid #062e22;">
            <td colspan="4" class="text-center font-black" style="font-size: 12px; color: #064e3b; padding: 6px 4px; letter-spacing: 0.4px;">TỔNG CỘNG (${soMau} MÀU)</td>
            <td class="text-center font-mono font-bold" style="font-size: 11px;">—</td>
            ${totalSizeFooterCells}
            <td class="text-center font-black" style="background: #a7f3d0; color: #064e3b; font-size: 14.5px; padding: 6px 2px;">${grandTotalQty}</td>
            <td class="text-center font-mono font-bold" style="font-size: 11.5px;">${grandTotalMet > 0 ? grandTotalMet : "—"}</td>
            <td class="text-center font-mono font-bold" style="font-size: 11.5px;">${grandTotalMet > 0 ? (grandTotalMet / 40).toFixed(1) : "—"}</td>
            <td class="text-center font-black" style="color: #065f46; font-size: 12.5px;">${grandTotalDuKien || grandTotalQty}</td>
          </tr>
        </tbody>
      </table>
      <!-- 6. Ghi chú & Lưu ý giao nhận -->
      <div class="notes-box">
        <div class="notes-box-title">04. GHI CHÚ &amp; XÁC NHẬN GIAO NHẬN:</div>
        ${ghiChuTongHop ? `<div style="font-weight: 600; color: #0f172a; margin-bottom: 2px;">${ghiChuTongHop}</div>` : ""}
        <div class="notes-hand-line"></div>
        ${!ghiChuTongHop ? `<div class="notes-hand-line"></div>` : ""}
      </div>
      ${lienHePhuTrachList.length > 0 ? `
      <div class="contacts-strip">
        <span style="font-weight: 800; color: #064e3b; font-size: 10px; text-transform: uppercase;">Liên hệ phụ trách / GC:</span>
        ${lienHePhuTrachList.map((lh) => `<span class="contact-pill"><b>${escapeHtml(lh.ten)}</b> <span style="color:#94a3b8;">·</span> <span style="font-family: ui-monospace, monospace; font-weight: 700; color: #064e3b;">${escapeHtml(lh.sdt)}</span></span>`).join("")}
      </div>
      ` : ""}
    </div>

    <!-- 7. Footer: Chữ ký 4 bên ghim sát đáy bảng A4 -->
    <table class="sign-table">
      <tr>
        <td>
          <div class="sign-title">GIA CÔNG NHẬN HÀNG</div>
          <div class="sign-sub">(Ký &amp; ghi rõ họ tên)</div>
          <div class="sign-blank">....................................</div>
        </td>
        <td>
          <div class="sign-title">TỔ TRƯỞNG CẮT</div>
          <div class="sign-sub">(Ký &amp; ghi rõ họ tên)</div>
          <div class="sign-name">${toTruongCatName}</div>
        </td>
        <td>
          <div class="sign-title">GIA CÔNG GIAO HÀNG</div>
          <div class="sign-sub">(Ký &amp; ghi rõ họ tên)</div>
          <div class="sign-blank">....................................</div>
        </td>
        <td>
          <div class="sign-title">GIÁM ĐỐC DUYỆT</div>
          <div class="sign-sub">(Ký &amp; ghi rõ họ tên)</div>
          <div class="sign-name">Hồ Minh Sang</div>
        </td>
      </tr>
    </table>
  </div>

  <script>
    window.onload = function() {
      var imgs = Array.from(document.images);
      var pending = imgs.length;
      if (pending === 0) {
        setTimeout(function() { window.print(); }, 200);
        return;
      }
      var printed = false;
      function triggerPrint() {
        if (!printed) {
          printed = true;
          window.print();
        }
      }
      function onImgDone() {
        pending--;
        if (pending <= 0) {
          setTimeout(triggerPrint, 150);
        }
      }
      imgs.forEach(function(img) {
        if (img.complete) {
          onImgDone();
        } else {
          img.onload = onImgDone;
          img.onerror = onImgDone;
        }
      });
      // Fallback sau 1s nếu có ảnh tải chậm
      setTimeout(triggerPrint, 1000);
    };
  </script>
</body>
</html>`;
}

/**
 * Mở cửa sổ in Phiếu Lệnh Cắt & Sản Xuất trên trình duyệt
 */
export function inPhieuLenhCatA4(
  lc: Parameters<typeof generatePhieuLenhCatA4HTML>[0],
  customOptions?: PhieuLenhCatPrintOptions
): boolean {
  if (typeof window === "undefined") return false;

  const html = generatePhieuLenhCatA4HTML(lc, customOptions);
  const win = window.open("", "_blank", "width=960,height=1080");
  if (!win) {
    return false;
  }
  win.document.write(html);
  win.document.close();
  return true;
}
