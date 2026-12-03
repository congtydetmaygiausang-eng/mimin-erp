// =================================================================
// MODULE IN PHIẾU XUẤT KHO & GIAO NHẬN TÁCH THEO TỪNG ĐƠN VỊ GIA CÔNG (A4)
// Tự động bóc tách dữ liệu từ Lệnh Cắt theo từng công đoạn gia công ngoài:
//   - Gia công May (May áo / May quần / May bộ): màu sắc, phối, bo/dây,
//     số lớp, chia size, vật tư/bo/phụ liệu đi kèm & ghi chú ký nhận.
//   - Gia công In/Thêu: phạm vi (Nguyên bộ / Chỉ Áo / Chỉ Quần), màu sắc,
//     số lớp, ảnh mẫu In/Thêu, file thiết kế gốc & ghi chú In/Thêu.
// =================================================================

import { DOI_TAC_GIA_CONG, type DoiTacGiaCong } from "./doi-tac-gia-cong";
import type {
  CongDoanItem,
  LenhCat,
  LenhCatPhuLieu,
  LoaiSP,
  MauVai,
} from "./data/lenh-cat-store";

const PRINT_LOAI_SP_LABELS: Record<string, string> = {
  AoCoTron: "Áo Cổ Tròn",
  AoTru: "Áo Trụ",
  AoPolo: "Áo Polo",
  BoCoTron: "Bộ Cổ Tròn",
  BoTru: "Bộ Trụ",
  Quan: "Quần",
};
import {
  getInTheuTarget,
  getInTheuTargetLabel,
  getMayComponent,
  isInTheuStage,
  isMayStage,
  type BoComponentTarget,
} from "./production-stage-order";

export type StageSlipCategory = "in_theu" | "may" | "khac";

export interface OutsourcePrintSlip {
  stageId: string;
  tenCongDoan: string;
  category: StageSlipCategory;
  componentScope: BoComponentTarget;
  scopeLabel: string;
  xuongMa: string;
  xuongTen: string;
  xuongSDT: string;
  xuongDiaChi: string;
  nguoiLienHe: string;
  soLuong: number;
  mauItems: Array<{
    stt: number;
    tenMau: string;
    maSKU: string;
    maVai: string;
    mauPhoi: string;
    boDay: string;
    img: string;
    soLop: number;
    sizeCells: Array<{ size: string; sl: number }>;
    tongSL: number;
    ghiChu: string;
  }>;
  sizeList: string[];
  phuLieuItems: LenhCatPhuLieu[];
  ghiChuStage: string;
}

export type PrintLenhCatInput = Partial<LenhCat> & {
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
  hinhMauInTheu?: string;
  fileGocInTheu?: string;
  ghiChuInTheu?: string;
  ghiChuSoDoChinh?: string;
  ghiChuSoDoPhoi?: string;
  dsMau?: MauVai[];
  dsPhuLieu?: LenhCatPhuLieu[];
  phanCong?: any[];
  daiSoDoChinh?: string;
  khoSoDoChinh?: string;
  daiSoDoPhoi?: string;
  khoSoDoPhoi?: string;
  hinhAnhDaiDien?: string;
};

function escapeHtml(val?: string | null): string {
  return String(val || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function normalizeText(value?: string): string {
  return (value || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d");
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

function getColorSwatch(colorName?: string): { hex: string; text: string; short: string; border: string } {
  const c = (colorName || "").toLowerCase().trim();
  if (c.includes("đen") || c.includes("black")) return { hex: "#0f172a", text: "#ffffff", short: "ĐEN", border: "#334155" };
  if (c.includes("trắng") || c.includes("white")) return { hex: "#ffffff", text: "#0f172a", short: "TRẮNG", border: "#94a3b8" };
  if (c.includes("xám nhạt") || c.includes("tiêu nhạt")) return { hex: "#cbd5e1", text: "#0f172a", short: "XÁM", border: "#94a3b8" };
  if (c.includes("xám") || c.includes("grey") || c.includes("gray")) return { hex: "#64748b", text: "#ffffff", short: "XÁM", border: "#475569" };
  if (c.includes("xanh nhớt") || c.includes("nhớt") || c.includes("rêu") || c.includes("cỏ úa")) return { hex: "#365314", text: "#ffffff", short: "RÊU", border: "#4d7c0f" };
  if (c.includes("xanh đen") || c.includes("navy")) return { hex: "#172554", text: "#ffffff", short: "NAVY", border: "#1e3a8a" };
  if (c.includes("xanh dương") || c.includes("bích")) return { hex: "#1d4ed8", text: "#ffffff", short: "XANH", border: "#2563eb" };
  if (c.includes("xanh lá") || c.includes("green")) return { hex: "#15803d", text: "#ffffff", short: "LÁ", border: "#16a34a" };
  if (c.includes("xanh ngọc") || c.includes("ngọc")) return { hex: "#0d9488", text: "#ffffff", short: "NGỌC", border: "#14b8a6" };
  if (c.includes("da") || c.includes("kem") || c.includes("be") || c.includes("begi")) return { hex: "#fde68a", text: "#78350f", short: "BE", border: "#f59e0b" };
  if (c.includes("nâu") || c.includes("cà phê") || c.includes("ca cao")) return { hex: "#78350f", text: "#ffffff", short: "NÂU", border: "#92400e" };
  if (c.includes("đỏ")) return { hex: "#b91c1c", text: "#ffffff", short: "ĐỎ", border: "#dc2626" };
  if (c.includes("vàng")) return { hex: "#eab308", text: "#713f12", short: "VÀNG", border: "#ca8a04" };
  return { hex: "#e2e8f0", text: "#1e293b", short: (colorName || "MÀU").substring(0, 4).toUpperCase(), border: "#cbd5e1" };
}

function findPartnerInfo(nguoiMa?: string, nguoiTen?: string): DoiTacGiaCong | undefined {
  const ma = (nguoiMa || "").trim().toUpperCase();
  if (ma) {
    const byMa = DOI_TAC_GIA_CONG.find((d) => d.ma.toUpperCase() === ma);
    if (byMa) return byMa;
  }
  const ten = normalizeText(nguoiTen);
  if (ten) {
    return DOI_TAC_GIA_CONG.find(
      (d) => normalizeText(d.tenDonVi) === ten || normalizeText(d.tenDonVi).includes(ten)
    );
  }
  return undefined;
}

function isOutsourceAssignment(stage: Partial<CongDoanItem>): boolean {
  const ma = (stage.nguoiMa || "").trim().toUpperCase();
  if (stage.loaiNguoi === "xuong_ngoai") return true;
  if (ma.startsWith("GC-")) return true;
  if (
    ma &&
    !["XUONG_NHA", "TO_QC", "TO_KHUY_NUT", "TO_UI", "TO_DONG_GOI", "KHO_THANH_PHAM"].includes(ma) &&
    !ma.startsWith("NV") &&
    (isInTheuStage({ id: stage.id || "", tenCongDoan: stage.tenCongDoan || "" }) ||
      isMayStage({ id: stage.id || "", tenCongDoan: stage.tenCongDoan || "" }))
  ) {
    return true;
  }
  return false;
}

function resolveSizeList(lc: PrintLenhCatInput, dsMau: MauVai[]): string[] {
  const sizeSet = new Set<string>();
  dsMau.forEach((m) => {
    (m.phanBoSize || []).forEach((p) => {
      if (p.size) sizeSet.add(p.size);
    });
    (m.phanBoSizeQuan || []).forEach((p) => {
      if (p.size) sizeSet.add(p.size);
    });
  });
  if (sizeSet.size > 0) return Array.from(sizeSet);

  const parts = (lc.tiLeSize || "1:1:1:1").split(/[:,-]/);
  if (parts.length === 5) return ["M", "L", "XL", "2XL", "3XL"];
  if (parts.length === 6) return ["S", "M", "L", "XL", "2XL", "3XL"];
  return ["M", "L", "XL", "2XL"];
}

/**
 * Lọc danh sách vật tư / bo / phụ liệu phù hợp cho từng công đoạn gia công.
 * Xưởng In/Thêu không nhận phụ liệu may; Xưởng May nhận đúng bo/vật tư thuộc phần Áo hoặc Quần.
 */
export function filterPhuLieuForStage(
  dsPhuLieu: LenhCatPhuLieu[],
  category: StageSlipCategory,
  componentScope: BoComponentTarget
): LenhCatPhuLieu[] {
  if (category === "in_theu") {
    return [];
  }
  return (dsPhuLieu || []).filter((pl) => {
    if (componentScope === "bo") return true;
    if (pl.apDungCho === componentScope) return true;
    if (pl.apDungCho && pl.apDungCho !== componentScope) return false;

    const name = normalizeText(`${pl.maPL} ${pl.tenPL}`);
    const isPantsOnly = /\bquan\b|thun quan|day keo quan|day rut quan/.test(name);
    const isShirtOnly = /\bbo co\b|\bbo tay\b|nut co|khuy co|co tru|bo det/.test(name);
    if (componentScope === "quan") {
      if (isShirtOnly) return false;
      return isPantsOnly || !pl.apDungCho;
    }
    if (componentScope === "ao") {
      if (isPantsOnly) return false;
      return true;
    }
    return true;
  });
}

/**
 * Tự động bóc tách Lệnh Cắt thành danh sách phiếu giao nhận theo từng công đoạn gia công ngoài.
 */
export function extractOutsourcePrintSlips(lc: PrintLenhCatInput): OutsourcePrintSlip[] {
  const dsMau = Array.isArray(lc.dsMau) ? lc.dsMau : [];
  const dsPhuLieu = Array.isArray(lc.dsPhuLieu) ? lc.dsPhuLieu : [];
  const rawPhanCong = Array.isArray(lc.phanCong) ? lc.phanCong : [];
  const isBo = (lc.loaiSP || "").toLowerCase().includes("bo");
  const sizeList = resolveSizeList(lc, dsMau);

  const outsourceStages = rawPhanCong.filter((p) => p && isOutsourceAssignment(p));
  if (outsourceStages.length === 0) return [];

  return outsourceStages.map((stage) => {
    const stageIdentity = { id: String(stage.id || ""), tenCongDoan: String(stage.tenCongDoan || "") };
    const category: StageSlipCategory = isInTheuStage(stageIdentity)
      ? "in_theu"
      : isMayStage(stageIdentity)
        ? "may"
        : "khac";

    const componentScope: BoComponentTarget =
      category === "in_theu"
        ? isBo
          ? getInTheuTarget(stageIdentity)
          : "bo"
        : category === "may"
          ? isBo
            ? getMayComponent(stageIdentity)
            : "bo"
          : "bo";

    const scopeLabel =
      category === "in_theu"
        ? isBo
          ? getInTheuTargetLabel(componentScope)
          : PRINT_LOAI_SP_LABELS[lc.loaiSP || "AoCoTron"] || "Nguyên sản phẩm"
        : componentScope === "ao"
          ? "Phần ÁO (Set Bộ)"
          : componentScope === "quan"
            ? "Phần QUẦN (Set Bộ)"
            : isBo
              ? "Nguyên Bộ (Áo + Quần)"
              : PRINT_LOAI_SP_LABELS[lc.loaiSP || "AoCoTron"] || "Thành phẩm";

    const partner = findPartnerInfo(stage.nguoiMa, stage.nguoiTen);
    const xuongMa = stage.nguoiMa || partner?.ma || "GC";
    const xuongTen = partner?.tenDonVi || stage.nguoiTen || xuongMa;

    const mauItems = dsMau.map((m, idx) => {
      const useQuanOnly = isBo && componentScope === "quan";
      const sizeSource = useQuanOnly && m.phanBoSizeQuan?.length ? m.phanBoSizeQuan : m.phanBoSize || [];
      const sizeCells = sizeList.map((sz) => ({
        size: sz,
        sl: sizeSource.find((x) => x.size === sz)?.sl || 0,
      }));
      const sumSizes = sizeCells.reduce((s, c) => s + c.sl, 0);
      const rowQty = Number(m.slThucTe || (sumSizes > 0 ? sumSizes : m.slDuKien) || 0);
      const soLop = rowQty > 0 ? Math.ceil(rowQty / Math.max(1, sizeList.length)) : 0;

      // Bóc tách màu phối & bo cổ / vật tư riêng theo màu
      const mauPhuLieuRieng = dsPhuLieu
        .filter((pl) => pl.mauIdx === idx && (!pl.apDungCho || !isBo || componentScope === "bo" || pl.apDungCho === componentScope))
        .map((pl) => `${pl.tenPL} (${pl.soLuong} ${pl.dvt})`);

      const phoiAo = (m.mauPhoi || []).filter(Boolean);
      const phoiQuan = (m.mauPhoiQuan || []).filter(Boolean);

      const boDayText = useQuanOnly
        ? (phoiQuan.length > 0 ? phoiQuan.join(", ") : mauPhuLieuRieng.join(", ") || "Theo quần")
        : mauPhuLieuRieng.length > 0
          ? mauPhuLieuRieng.join(", ")
          : phoiAo[1] || phoiAo[0] || "Theo lệnh cắt";

      const mauPhoiText = useQuanOnly
        ? phoiQuan.join(", ") || `${m.ten || `Màu ${idx + 1}`} (Quần)`
        : isBo && componentScope === "bo"
          ? [phoiAo[0], m.maVaiQuan ? `Quần: ${m.tenVaiQuan || m.mauPhoi?.[0] || m.ten}` : ""].filter(Boolean).join(" / ") || "Theo mẫu"
          : phoiAo.join(", ") || "—";

      const img = useQuanOnly
        ? m.imgQuan && !m.imgQuan.includes("Phieu_Giao_Nhan")
          ? m.imgQuan
          : m.img && !m.img.includes("Phieu_Giao_Nhan")
            ? m.img
            : ""
        : m.img && !m.img.includes("Phieu_Giao_Nhan")
          ? m.img
          : "";

      return {
        stt: idx + 1,
        tenMau: useQuanOnly ? `${m.ten || `Màu ${idx + 1}`} (Quần)` : m.ten || `Màu ${idx + 1}`,
        maSKU: m.maSKU || "",
        maVai: useQuanOnly ? m.maVaiQuan || m.maVai || "—" : m.maVai || "—",
        mauPhoi: mauPhoiText,
        boDay: boDayText,
        img,
        soLop,
        sizeCells,
        tongSL: rowQty,
        ghiChu: m.ghiChu || "",
      };
    });

    const phuLieuItems = filterPhuLieuForStage(dsPhuLieu, category, componentScope);

    const stageNotes = [
      category === "in_theu" && lc.ghiChuInTheu ? `Ghi chú In/Thêu: ${lc.ghiChuInTheu}` : "",
      category === "may" && lc.ghiChuKyThuat ? `Kỹ thuật may: ${lc.ghiChuKyThuat}` : "",
      category === "may" && componentScope !== "quan" && lc.ghiChuSoDoChinh
        ? `Sơ đồ chính: ${lc.ghiChuSoDoChinh}`
        : "",
      category === "may" && componentScope !== "ao" && lc.ghiChuSoDoPhoi
        ? `Sơ đồ phối: ${lc.ghiChuSoDoPhoi}`
        : "",
      stage.ghiChu ? `Lưu ý công đoạn: ${stage.ghiChu}` : "",
      lc.ghiChu ? `Ghi chú lệnh: ${lc.ghiChu}` : "",
    ].filter(Boolean);

    return {
      stageId: stageIdentity.id,
      tenCongDoan: stageIdentity.tenCongDoan || "Gia công",
      category,
      componentScope,
      scopeLabel,
      xuongMa,
      xuongTen,
      xuongSDT: partner?.sdt || "",
      xuongDiaChi: partner?.diaChi || "",
      nguoiLienHe: partner?.nguoiLienHe || "",
      soLuong: Number(stage.soLuong || lc.tongSLThucTe || lc.tongSL || 0),
      mauItems,
      sizeList,
      phuLieuItems,
      ghiChuStage: stageNotes.join(" | "),
    };
  });
}

function resolveProductImages(lc: PrintLenhCatInput): { productImg: string; pantsImg: string } {
  const dsMau = lc.dsMau || [];
  const scanCode = `${lc.maSP || ""} ${lc.tenSP || ""}`.toUpperCase();
  const mMatch = scanCode.match(/\bM0?([1-9]|1[0-6])\b/);
  const normalizedMCode = mMatch
    ? parseInt(mMatch[1], 10) < 10
      ? `M0${parseInt(mMatch[1], 10)}`
      : `M${parseInt(mMatch[1], 10)}`
    : "";

  let productImg = normalizedMCode ? `/product-models/${normalizedMCode}.png` : "";
  let pantsImg = "";

  if (!productImg && lc.hinhAnhDaiDien && !lc.hinhAnhDaiDien.includes("Phieu_Giao_Nhan")) {
    productImg = lc.hinhAnhDaiDien;
  }
  if (dsMau.length > 0) {
    if (!productImg) {
      const foundImg = dsMau.find((m) => m.img && !m.img.includes("Phieu_Giao_Nhan"));
      if (foundImg) productImg = foundImg.img;
    }
    const foundPants = dsMau.find((m) => m.imgQuan && !m.imgQuan.includes("Phieu_Giao_Nhan"));
    if (foundPants) pantsImg = foundPants.imgQuan || "";
  }
  return { productImg, pantsImg };
}

function renderSingleSlipSheet(
  lc: PrintLenhCatInput,
  slip: OutsourcePrintSlip,
  isLast: boolean
): string {
  const maLenh = escapeHtml(lc.id || `LC-${new Date().getFullYear()}-0001`);
  const ngayGiaoText = formatPrintDate(new Date().toISOString().slice(0, 10));
  const hanTraText = formatPrintDate(lc.hanHoanThanh);
  const { productImg, pantsImg } = resolveProductImages(lc);
  const isInTheu = slip.category === "in_theu";
  const donVi = slip.componentScope === "bo" && (lc.loaiSP || "").toLowerCase().includes("bo") ? "BỘ" : "CÁI";

  const bannerTitle = isInTheu
    ? `PHIẾU GIAO NHẬN GIA CÔNG IN / THÊU (${slip.scopeLabel.toUpperCase()})`
    : `PHIẾU XUẤT KHO & GIAO NHẬN GIA CÔNG ${slip.tenCongDoan.toUpperCase()}`;

  const swatchSize = slip.mauItems.length <= 4 ? 50 : 42;
  const totalPerSize: Record<string, number> = {};
  slip.sizeList.forEach((sz) => {
    totalPerSize[sz] = 0;
  });
  let grandTotal = 0;

  const mauRowsHtml = slip.mauItems
    .map((m, idx) => {
      const swatch = getColorSwatch(m.tenMau);
      grandTotal += m.tongSL;
      m.sizeCells.forEach((c) => {
        totalPerSize[c.size] = (totalPerSize[c.size] || 0) + c.sl;
      });
      const bgRow = idx % 2 === 0 ? "#ffffff" : "#f8fafc";
      return `
        <tr style="background:${bgRow};">
          <td class="text-center font-mono font-bold">${m.stt}</td>
          <td style="padding:4px 6px;">
            <div style="display:flex;align-items:center;gap:8px;">
              ${
                m.img
                  ? `<img src="${escapeHtml(m.img)}" style="width:${swatchSize}px;height:${swatchSize}px;object-fit:cover;border-radius:6px;border:1.5px solid #cbd5e1;flex-shrink:0;" alt="${escapeHtml(m.tenMau)}" />`
                  : `<div style="width:${swatchSize}px;height:${swatchSize}px;border-radius:6px;border:1.5px solid ${swatch.border};background:${swatch.hex};color:${swatch.text};display:flex;align-items:center;justify-content:center;font-weight:900;font-size:11px;flex-shrink:0;">${swatch.short}</div>`
              }
              <div style="min-width:0;">
                <div class="font-bold" style="font-size:12px;color:#0f172a;">${escapeHtml(m.tenMau)}</div>
                <div class="font-mono" style="font-size:10px;color:#475569;">${escapeHtml(m.maSKU || m.maVai)}${m.ghiChu ? ` · ${escapeHtml(m.ghiChu)}` : ""}</div>
              </div>
            </div>
          </td>
          ${
            isInTheu
              ? `<td style="font-size:11px;font-weight:600;color:#1e293b;">${escapeHtml(m.maVai)}</td>`
              : `<td style="font-size:11px;font-weight:600;color:#1e293b;">${escapeHtml(m.mauPhoi)}</td>
                 <td style="font-size:11px;font-weight:700;color:#0f766e;">${escapeHtml(m.boDay)}</td>`
          }
          <td class="text-center font-mono font-bold" style="font-size:12px;">${m.soLop || "—"}</td>
          ${m.sizeCells
            .map((c) => `<td class="text-center font-bold" style="font-size:12px;">${c.sl > 0 ? c.sl : "—"}</td>`)
            .join("")}
          <td class="text-center font-black" style="background:#fefce8;font-size:13px;color:#92400e;">${m.tongSL}</td>
        </tr>
      `;
    })
    .join("");

  const rightPreviewImage = isInTheu
    ? lc.hinhMauInTheu || productImg
    : slip.componentScope === "quan" && pantsImg
      ? pantsImg
      : productImg;

  const accessoriesSection = !isInTheu
    ? `
      <div class="sec-title">3. THÔNG TIN VẬT TƯ / BO / PHỤ LIỆU XUẤT KÈM (${slip.phuLieuItems.length} MỤC)</div>
      <table class="tbl">
        <thead>
          <tr>
            <th style="width:30px;">STT</th>
            <th style="width:95px;">MÃ VT</th>
            <th>TÊN VẬT TƯ / BO / PHỤ LIỆU</th>
            <th style="width:85px;">ÁP DỤNG</th>
            <th style="width:75px;">SỐ LƯỢNG</th>
            <th style="width:55px;">ĐVT</th>
            <th style="width:85px;">ĐÃ NHẬN ĐỦ</th>
          </tr>
        </thead>
        <tbody>
          ${
            slip.phuLieuItems.length === 0
              ? `<tr><td colspan="7" class="text-center" style="padding:8px;color:#64748b;font-style:italic;">Không có vật tư/phụ liệu riêng kèm theo công đoạn này (chỉ giao bán thành phẩm cắt).</td></tr>`
              : slip.phuLieuItems
                  .map(
                    (pl, i) => `
                <tr>
                  <td class="text-center font-mono">${i + 1}</td>
                  <td class="font-mono font-bold" style="font-size:10.5px;">${escapeHtml(pl.maPL)}</td>
                  <td class="font-bold" style="color:#0f172a;">${escapeHtml(pl.tenPL)}</td>
                  <td class="text-center" style="font-size:10px;">${
                    pl.mauIdx !== undefined && lc.dsMau?.[pl.mauIdx]?.ten
                      ? escapeHtml(lc.dsMau[pl.mauIdx].ten)
                      : pl.apDungCho === "ao"
                        ? "Chỉ Áo"
                        : pl.apDungCho === "quan"
                          ? "Chỉ Quần"
                          : "Dùng chung"
                  }</td>
                  <td class="text-right font-mono font-bold">${(Number(pl.soLuong) || 0).toLocaleString("vi-VN")}</td>
                  <td class="text-center">${escapeHtml(pl.dvt || "cái")}</td>
                  <td class="text-center" style="color:#64748b;">[ &nbsp; ] Đủ</td>
                </tr>
              `
                  )
                  .join("")
          }
        </tbody>
      </table>
    `
    : `
      <div class="sec-title">3. TÀI LIỆU MẪU &amp; YÊU CẦU IN / THÊU (${escapeHtml(slip.scopeLabel.toUpperCase())})</div>
      <table class="tbl">
        <tr>
          <td class="lbl" style="width:130px;">Phạm vi In/Thêu</td>
          <td class="font-bold" style="color:#b45309;background:#fffbeb;">${escapeHtml(slip.scopeLabel)}</td>
          <td class="lbl" style="width:120px;">File thiết kế gốc</td>
          <td class="font-mono font-bold" style="color:#1e3a8a;">${escapeHtml(lc.fileGocInTheu || "Theo mẫu đính kèm")}</td>
        </tr>
        <tr>
          <td class="lbl">Ghi chú In / Thêu</td>
          <td colspan="3" style="font-weight:600;color:#0f172a;">${escapeHtml(lc.ghiChuInTheu || lc.ghiChuKyThuat || "Kiểm tra đúng vị trí, kích thước và màu chỉ/mực trước khi chạy hàng loạt.")}</td>
        </tr>
      </table>
    `;

  return `
    <div class="a4-sheet" style="${isLast ? "" : "page-break-after: always; break-after: page;"}">
      <div class="a4-body">
        <div class="banner">${bannerTitle}</div>
        <div class="sub-banner">
          <b>CÔNG TY TNHH DỆT MAY GIÀU SANG (MANPJ - POLOMIMIN)</b> · 12/39 Xuân Thới Thượng 58C, Hóc Môn, TP.HCM · Hotline: 0774480916
        </div>

        <div class="sec-title">1. THÔNG TIN ĐƠN VỊ GIA CÔNG &amp; LỆNH SẢN XUẤT</div>
        <div style="display:flex;border-bottom:1.5px solid #475569;">
          <div style="flex:1 1 68%;border-right:1.5px solid #475569;">
            <table class="tbl" style="border:none;">
              <tr>
                <td class="lbl">Mã Lệnh Cắt</td>
                <td class="font-mono font-bold" style="color:#b45309;background:#fefce8;">${maLenh}</td>
                <td class="lbl">Công đoạn giao</td>
                <td class="font-bold" style="color:#0f766e;">${escapeHtml(slip.tenCongDoan)} · ${escapeHtml(slip.scopeLabel)}</td>
              </tr>
              <tr>
                <td class="lbl">Mã / Tên SP</td>
                <td colspan="3" class="font-bold" style="font-size:12px;">[${escapeHtml(lc.maSP || "SP")}] ${escapeHtml(lc.tenSP || "Sản phẩm")}</td>
              </tr>
              <tr>
                <td class="lbl">Đơn vị gia công</td>
                <td colspan="3" class="font-bold" style="font-size:12.5px;color:#1e3a8a;background:#eff6ff;">
                  ${escapeHtml(slip.xuongMa)} — ${escapeHtml(slip.xuongTen)}
                </td>
              </tr>
              <tr>
                <td class="lbl">SĐT / Liên hệ</td>
                <td>${escapeHtml([slip.nguoiLienHe, slip.xuongSDT].filter(Boolean).join(" · ") || "—")}</td>
                <td class="lbl">SL giao dự kiến</td>
                <td class="font-black" style="color:#047857;font-size:13px;">${grandTotal || slip.soLuong} ${donVi}</td>
              </tr>
              <tr>
                <td class="lbl">Địa chỉ xưởng</td>
                <td colspan="3">${escapeHtml(slip.xuongDiaChi || "—")}</td>
              </tr>
              <tr>
                <td class="lbl">Ngày xuất kho</td>
                <td class="font-mono font-bold">${ngayGiaoText}</td>
                <td class="lbl">Hạn trả hàng</td>
                <td class="font-mono font-bold" style="color:#b91c1c;">${hanTraText}</td>
              </tr>
            </table>
          </div>
          <div style="flex:0 0 32%;padding:6px;display:flex;flex-direction:column;align-items:center;justify-content:center;background:#ffffff;">
            <div style="font-size:10px;font-weight:800;color:#1b365d;margin-bottom:4px;text-transform:uppercase;">
              ${isInTheu && lc.hinhMauInTheu ? "Mẫu In / Thêu" : `Ảnh Mẫu [${escapeHtml(lc.maSP || "SP")}]`}
            </div>
            ${
              rightPreviewImage
                ? `<img src="${escapeHtml(rightPreviewImage)}" style="max-width:100%;max-height:145px;object-fit:contain;border-radius:6px;border:1px solid #cbd5e1;" alt="Mẫu" />`
                : `<div style="color:#94a3b8;font-size:11px;padding:24px 0;">Chưa có ảnh mẫu</div>`
            }
          </div>
        </div>

        <div class="sec-title">2. CHI TIẾT MÀU SẮC, SỐ LỚP &amp; PHÂN BỔ SIZE (${slip.mauItems.length} MÀU)</div>
        <table class="tbl">
          <thead>
            <tr>
              <th style="width:28px;">STT</th>
              <th style="min-width:165px;">MÀU VẢI / HÌNH MÀU</th>
              ${
                isInTheu
                  ? `<th style="width:110px;">MÃ VẢI</th>`
                  : `<th style="width:105px;">MÀU PHỐI</th>
                     <th style="width:105px;">VẬT TƯ / BO</th>`
              }
              <th style="width:48px;">SỐ LỚP</th>
              ${slip.sizeList.map((sz) => `<th style="width:36px;">${escapeHtml(sz)}</th>`).join("")}
              <th style="width:62px;background:#b45309;">TỔNG ${donVi}</th>
            </tr>
          </thead>
          <tbody>
            ${mauRowsHtml}
            <tr style="background:#ecfdf5;font-weight:900;">
              <td colspan="${isInTheu ? 3 : 4}" class="text-center" style="color:#065f46;">TỔNG CỘNG GIAO</td>
              <td class="text-center">—</td>
              ${slip.sizeList
                .map((sz) => `<td class="text-center" style="background:#d1fae5;color:#064e3b;">${totalPerSize[sz] || 0}</td>`)
                .join("")}
              <td class="text-center" style="background:#a7f3d0;color:#064e3b;font-size:13.5px;">${grandTotal}</td>
            </tr>
          </tbody>
        </table>

        ${accessoriesSection}

        <div class="notes-box">
          <div style="font-weight:800;font-size:10.5px;color:#0f172a;text-transform:uppercase;margin-bottom:2px;">
            4. GHI CHÚ KỸ THUẬT &amp; XÁC NHẬN XUẤT KHO CHO GIA CÔNG:
          </div>
          ${
            slip.ghiChuStage
              ? `<div style="font-weight:600;color:#1e293b;margin-bottom:3px;">${escapeHtml(slip.ghiChuStage)}</div>`
              : ""
          }
          <div class="hand-line"></div>
          <div class="hand-line"></div>
        </div>
      </div>

      <table class="sign-table">
        <tr>
          <td>
            <div class="sign-title">THỦ KHO / NGƯỜI GIAO</div>
            <div class="sign-sub">(Ký &amp; ghi rõ họ tên)</div>
            <div class="sign-blank">..................................</div>
          </td>
          <td>
            <div class="sign-title">GIA CÔNG NHẬN HÀNG</div>
            <div class="sign-sub">(Ký xác nhận đủ hàng &amp; vật tư)</div>
            <div class="sign-name">${escapeHtml(slip.xuongTen)}</div>
          </td>
          <td>
            <div class="sign-title">GIA CÔNG GIAO TRẢ</div>
            <div class="sign-sub">(Ký &amp; ghi SL giao trả)</div>
            <div class="sign-blank">..................................</div>
          </td>
          <td>
            <div class="sign-title">QUẢN LÝ / DUYỆT XUẤT</div>
            <div class="sign-sub">(Ký &amp; ghi rõ họ tên)</div>
            <div class="sign-name">Hồ Minh Sang</div>
          </td>
        </tr>
      </table>
    </div>
  `;
}

/**
 * Sinh HTML in 1 hoặc nhiều phiếu giao nhận gia công trên khổ A4 chuẩn (ngắt trang từng xưởng).
 */
export function generatePhieuGiaCongHTML(
  lc: PrintLenhCatInput,
  slips: OutsourcePrintSlip[]
): string {
  const originUrl = typeof window !== "undefined" ? window.location.origin : "";
  const title =
    slips.length === 1
      ? `Phiếu Giao Gia Công - ${slips[0].xuongTen} - ${lc.id || lc.maSP || ""}`
      : `Bộ Phiếu Giao Nhận Gia Công (${slips.length} Xưởng) - ${lc.id || lc.maSP || ""}`;

  const pagesHtml = slips
    .map((slip, idx) => renderSingleSlipSheet(lc, slip, idx === slips.length - 1))
    .join("\n");

  return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="utf-8">
  <title>${escapeHtml(title)}</title>
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  ${originUrl ? `<base href="${originUrl}/">` : ""}
  <style>
    @page { size: A4 portrait; margin: 5mm 6mm; }
    * { box-sizing: border-box; margin: 0; padding: 0; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    body { font-family: Arial, Helvetica, sans-serif; background: #cbd5e1; color: #0f172a; font-size: 11px; line-height: 1.3; }
    .toolbar-no-print { position: sticky; top: 0; z-index: 999; background: #0f172a; color: #ffffff; padding: 10px 20px; display: flex; justify-content: space-between; align-items: center; }
    .btn-print { background: #0d9488; color: #ffffff; border: none; padding: 8px 18px; border-radius: 6px; font-weight: bold; font-size: 13px; cursor: pointer; }
    .btn-close { background: #475569; color: #ffffff; border: none; padding: 8px 14px; border-radius: 6px; font-weight: bold; font-size: 13px; cursor: pointer; }
    .a4-sheet { width: 210mm; min-height: 286mm; margin: 12px auto; background: #ffffff; border: 1.5px solid #0f172a; display: flex; flex-direction: column; justify-content: space-between; box-shadow: 0 8px 25px rgba(0,0,0,0.2); }
    .a4-body { flex: 1 0 auto; }
    .banner { background: #134e4a; color: #ffffff; text-align: center; font-size: 14px; font-weight: 900; padding: 7px 10px; letter-spacing: 0.4px; }
    .sub-banner { background: #f8fafc; text-align: center; font-size: 10px; color: #334155; padding: 4px 8px; border-bottom: 1.5px solid #0f172a; }
    .sec-title { background: #e2e8f0; border-top: 1px solid #475569; border-bottom: 1px solid #475569; padding: 4px 10px; font-size: 11px; font-weight: 800; color: #0f172a; text-transform: uppercase; }
    table.tbl { width: 100%; border-collapse: collapse; }
    table.tbl th, table.tbl td { border: 1px solid #64748b; padding: 4px 6px; vertical-align: middle; font-size: 11px; }
    table.tbl th { background: #1b365d; color: #ffffff; font-weight: 800; text-align: center; font-size: 10px; }
    td.lbl { background: #f1f5f9; font-weight: 800; color: #1e293b; width: 105px; font-size: 10.5px; }
    .text-center { text-align: center; }
    .text-right { text-align: right; }
    .font-bold { font-weight: 700; }
    .font-black { font-weight: 900; }
    .font-mono { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; }
    .notes-box { border-top: 1.5px solid #475569; background: #fffbeb; padding: 6px 10px 8px 10px; }
    .hand-line { border-bottom: 1px dashed #94a3b8; height: 17px; }
    .sign-table { width: 100%; border-collapse: collapse; border-top: 2px solid #0f172a; margin-top: auto; }
    .sign-table td { width: 25%; border: 1px solid #94a3b8; text-align: center; padding: 6px 6px 10px 6px; vertical-align: top; }
    .sign-title { font-size: 10.5px; font-weight: 800; text-transform: uppercase; color: #0f172a; }
    .sign-sub { font-size: 9px; font-style: italic; color: #64748b; margin-top: 2px; }
    .sign-name { margin-top: 30px; font-weight: 800; font-size: 11px; color: #0f172a; }
    .sign-blank { margin-top: 32px; color: #94a3b8; font-size: 10px; }
    @media print {
      body { background: #ffffff !important; }
      .toolbar-no-print { display: none !important; }
      .a4-sheet { width: 100% !important; min-height: 284mm !important; margin: 0 !important; box-shadow: none !important; page-break-inside: avoid !important; }
    }
  </style>
</head>
<body>
  <div class="toolbar-no-print">
    <div>
      <strong>${escapeHtml(title)}</strong>
      <span style="opacity:0.75;font-size:12px;margin-left:8px;">(${slips.length} trang A4)</span>
    </div>
    <div style="display:flex;gap:8px;">
      <button class="btn-print" onclick="window.print()">🖨️ In Ngay (${slips.length} Trang A4)</button>
      <button class="btn-close" onclick="window.close()">Đóng</button>
    </div>
  </div>
  ${pagesHtml}
  <script>
    window.onload = function() {
      var imgs = Array.from(document.images);
      var pending = imgs.length;
      if (pending === 0) { setTimeout(function() { window.print(); }, 200); return; }
      var printed = false;
      function triggerPrint() { if (!printed) { printed = true; window.print(); } }
      function onDone() { pending--; if (pending <= 0) setTimeout(triggerPrint, 150); }
      imgs.forEach(function(img) {
        if (img.complete) onDone();
        else { img.onload = onDone; img.onerror = onDone; }
      });
      setTimeout(triggerPrint, 1000);
    };
  </script>
</body>
</html>`;
}

export function inPhieuGiaCongA4(
  lc: PrintLenhCatInput,
  slips: OutsourcePrintSlip[]
): boolean {
  if (typeof window === "undefined" || slips.length === 0) return false;
  const html = generatePhieuGiaCongHTML(lc, slips);
  const win = window.open("", "_blank", "width=960,height=1080");
  if (!win) return false;
  win.document.write(html);
  win.document.close();
  return true;
}
