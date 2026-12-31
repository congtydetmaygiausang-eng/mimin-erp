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
  resolvePlanSizeRowsForColor,
  type BoComponentTarget,
} from "./production-stage-order";
import { buildOutsourceQrUrl, renderQrSvgMarkup } from "./qr-gia-cong";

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
    resolvePlanSizeRowsForColor(m, true).forEach((p) => {
      if (p.size) sizeSet.add(p.size);
    });
  });
  if (sizeSet.size > 0) return Array.from(sizeSet);

  const parts = (lc.tiLeSize || "1:1:1:1").split(/[:,-]/);
  if (parts.length === 5) return ["M", "L", "XL", "2XL", "3XL"];
  if (parts.length === 6) return ["S", "M", "L", "XL", "2XL", "3XL"];
  return ["M", "L", "XL", "2XL"];
}

function classifyAccessoryTarget(pl: LenhCatPhuLieu): { isShirtOnly: boolean; isPantsOnly: boolean } {
  const normalizedCode = normalizeText(pl.maPL).trim();
  const normalizedName = normalizeText(pl.tenPL).trim();
  const combined = `${normalizedCode} ${normalizedName}`;

  const isExplicitShirt = /\bao\b/.test(normalizedName) && !/\bquan\s*ao\b/.test(normalizedName);
  const isExplicitPants = /\bquan\b/.test(normalizedName) && !/\bquan\s*ao\b/.test(normalizedName);

  const isPantsOnly =
    !isExplicitShirt &&
    (isExplicitPants ||
      /^(daykeo|dk|thunquan|tq|dayluon|dayrut|tuilot)$/.test(normalizedCode) ||
      /\b(thun quan|thun lung|lung thun|day keo|day luon|day rut|tui lot|lot tui)\b/.test(combined));

  const isShirtOnly =
    !isExplicitPants &&
    (isExplicitShirt ||
      /^(bo-\d+|bt-\d+|boco-|nut-\d+|n-\d+|epkeotru|epnhan|giaycotron|giaycovuong)/.test(normalizedCode) ||
      /\b(bo co|bo tay|bo tron|bo det|bo soc|nut|khuy|cuc|ep keo tru|keo tru|ep nhan|giay co)\b/.test(combined));

  return { isShirtOnly, isPantsOnly };
}

/**
 * Lọc danh sách vật tư / bo / phụ liệu phù hợp cho từng công đoạn gia công.
 * - Xưởng In/Thêu không nhận phụ liệu may.
 * - Xưởng May Áo CHỈ nhận vật tư Áo / dùng chung (tuyệt đối loại bỏ dây kéo, thun quần, túi lót, dây luồn...).
 * - Xưởng May Quần CHỈ nhận vật tư Quần / dùng chung (tuyệt đối loại bỏ bo cổ, nút, keo trụ, giấy cổ...).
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
    if (category === "may" && pl.apDungCho === "chung") return false;
    if (componentScope === "bo") return true;

    const { isShirtOnly, isPantsOnly } = classifyAccessoryTarget(pl);
    if (componentScope === "ao") {
      if (isPantsOnly) return false;
      if (pl.apDungCho === "quan" && !isShirtOnly) return false;
      return true;
    }
    if (componentScope === "quan") {
      if (isShirtOnly) return false;
      if (pl.apDungCho === "ao" && !isPantsOnly) return false;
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

    const isSingleShirt = !isBo && (lc.loaiSP === "AoCoTron" || lc.loaiSP === "AoTru" || lc.loaiSP === "AoPolo");
    const isSinglePants = !isBo && (lc.loaiSP === "Quan" || lc.loaiSP === "PhuKien");

    const componentScope: BoComponentTarget =
      category === "in_theu"
        ? isBo
          ? getInTheuTarget(stageIdentity)
          : "bo"
        : category === "may"
          ? isBo
            ? getMayComponent(stageIdentity)
            : isSingleShirt
              ? "ao"
              : isSinglePants
                ? "quan"
                : "bo"
          : "bo";

    const scopeLabel =
      category === "in_theu"
        ? isBo
          ? getInTheuTargetLabel(componentScope)
          : PRINT_LOAI_SP_LABELS[lc.loaiSP || "AoCoTron"] || "Nguyên sản phẩm"
        : isBo
          ? componentScope === "ao"
            ? "Phần ÁO (Set Bộ)"
            : componentScope === "quan"
              ? "Phần QUẦN (Set Bộ)"
              : "Nguyên Bộ (Áo + Quần)"
          : PRINT_LOAI_SP_LABELS[lc.loaiSP || "AoCoTron"] || "Thành phẩm";

    const partner = findPartnerInfo(stage.nguoiMa, stage.nguoiTen);
    const xuongMa = stage.nguoiMa || partner?.ma || "GC";
    const xuongTen = partner?.tenDonVi || stage.nguoiTen || xuongMa;

    const mauItems = dsMau.map((m, idx) => {
      const useQuanOnly = isBo && componentScope === "quan";
      const sizeSource = resolvePlanSizeRowsForColor(m, useQuanOnly);
      const sizeCells = sizeList.map((sz) => ({
        size: sz,
        sl: sizeSource.find((x) => x.size === sz)?.sl || 0,
      }));
      const sumSizes = sizeCells.reduce((s, c) => s + c.sl, 0);
      const rowQty = Number(m.slThucTe || (sumSizes > 0 ? sumSizes : m.slDuKien) || 0);
      const soLop = rowQty > 0 ? Math.ceil(rowQty / Math.max(1, sizeList.length)) : 0;

      // Bóc tách màu phối & bo cổ / vật tư riêng theo đúng phần Áo hoặc Quần
      const mauPhuLieuRieng = filterPhuLieuForStage(
        dsPhuLieu.filter((pl) => pl.mauIdx === idx),
        category,
        componentScope
      ).map((pl) => `${pl.tenPL} (${pl.soLuong} ${pl.dvt})`);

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
          ? [
              phoiAo.join(", "),
              m.maVaiQuan ? `Quần: ${m.tenVaiQuan || phoiQuan.join(", ") || m.ten}` : "",
            ]
              .filter(Boolean)
              .join(" / ") || "Theo mẫu"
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

const KNOWN_M_MODEL_NUMS = new Set([
  1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 20, 22, 23, 24, 25, 26, 27, 28, 29,
]);

function resolveProductImages(lc: PrintLenhCatInput): {
  productImg: string;
  pantsImg: string;
  fallbackImg: string;
} {
  const dsMau = lc.dsMau || [];
  const scanCode = `${lc.maSP || ""} ${lc.tenSP || ""}`.toUpperCase();
  const mMatch = scanCode.match(/\bM0?([1-9]|[12][0-9])\b/);
  const mNum = mMatch ? parseInt(mMatch[1], 10) : 0;
  const normalizedMCode =
    mNum && KNOWN_M_MODEL_NUMS.has(mNum) ? (mNum < 10 ? `M0${mNum}` : `M${mNum}`) : "";

  let fallbackImg = "";
  if (lc.hinhAnhDaiDien && !lc.hinhAnhDaiDien.includes("Phieu_Giao_Nhan")) {
    fallbackImg = lc.hinhAnhDaiDien;
  }
  let pantsImg = "";
  if (dsMau.length > 0) {
    if (!fallbackImg) {
      const foundImg = dsMau.find((m) => m.img && !m.img.includes("Phieu_Giao_Nhan"));
      if (foundImg) fallbackImg = foundImg.img;
    }
    const foundPants = dsMau.find((m) => m.imgQuan && !m.imgQuan.includes("Phieu_Giao_Nhan"));
    if (foundPants) pantsImg = foundPants.imgQuan || "";
  }
  const productImg = normalizedMCode ? `/product-models/${normalizedMCode}.png` : fallbackImg;
  return { productImg, pantsImg, fallbackImg };
}

function renderSingleSlipSheet(
  lc: PrintLenhCatInput,
  slip: OutsourcePrintSlip,
  isLast: boolean
): string {
  const rawMaLenh = lc.id || `LC-${new Date().getFullYear()}-0001`;
  const maLenh = escapeHtml(rawMaLenh);
  const qrUrl = buildOutsourceQrUrl({
    lc: rawMaLenh,
    st: slip.stageId,
    gc: slip.xuongMa,
  });
  const qrSvg = renderQrSvgMarkup(qrUrl, { sizePx: 66 });
  const ngayGiaoText = formatPrintDate(new Date().toISOString().slice(0, 10));
  const hanTraText = formatPrintDate(lc.hanHoanThanh);
  const { productImg, pantsImg, fallbackImg } = resolveProductImages(lc);
  const isInTheu = slip.category === "in_theu";
  const donVi = slip.componentScope === "bo" && (lc.loaiSP || "").toLowerCase().includes("bo") ? "BỘ" : "CÁI";

  const bannerTitle = isInTheu
    ? `PHIẾU GIAO NHẬN GIA CÔNG IN / THÊU (${slip.scopeLabel.toUpperCase()})`
    : `PHIẾU XUẤT KHO & GIAO NHẬN GIA CÔNG ${slip.tenCongDoan.toUpperCase()}`;

  const colorCount = slip.mauItems.length;
  const effectiveAccRows =
    slip.phuLieuItems.length >= 7
      ? Math.ceil(slip.phuLieuItems.length / 2)
      : Math.max(1, slip.phuLieuItems.length);
  const isDenseSlip = colorCount >= 5 || effectiveAccRows >= 5;
  const swatchSize =
    colorCount <= 4 && effectiveAccRows <= 5
      ? 76
      : colorCount <= 5 && effectiveAccRows <= 5
        ? 62
        : 48;
  const previewBoxMinH = isDenseSlip ? 230 : 258;
  const previewBoxMaxH = isDenseSlip ? 248 : 275;
  const rowCellPad = isDenseSlip ? "2px 4px" : "3px 5px";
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
          <td class="text-center font-mono font-bold" style="padding:${rowCellPad};">${m.stt}</td>
          <td style="padding:${rowCellPad};">
            <div style="display:flex;align-items:center;gap:8px;">
              ${
                m.img
                  ? `<img src="${escapeHtml(m.img)}" style="width:${swatchSize}px;height:${swatchSize}px;object-fit:cover;object-position:center 18%;background:#ffffff;border-radius:6px;border:1.5px solid #cbd5e1;flex-shrink:0;" alt="${escapeHtml(m.tenMau)}" />`
                  : `<div style="width:${swatchSize}px;height:${swatchSize}px;border-radius:6px;border:1.5px solid ${swatch.border};background:${swatch.hex};color:${swatch.text};display:flex;align-items:center;justify-content:center;font-weight:900;font-size:12px;flex-shrink:0;">${swatch.short}</div>`
              }
              <div style="min-width:0;">
                <div class="font-bold" style="font-size:12px;color:#0f172a;">${escapeHtml(m.tenMau)}</div>
                <div class="font-mono" style="font-size:10px;color:#475569;">${escapeHtml(m.maSKU || m.maVai)}${m.ghiChu ? ` · ${escapeHtml(m.ghiChu)}` : ""}</div>
              </div>
            </div>
          </td>
          ${
            isInTheu
              ? `<td style="font-size:11px;font-weight:600;color:#1e293b;padding:${rowCellPad};">${escapeHtml(m.mauPhoi)}</td>
                 <td style="font-size:11px;font-weight:600;color:#1e293b;padding:${rowCellPad};">${escapeHtml(m.maVai)}</td>`
              : `<td style="font-size:11px;font-weight:600;color:#1e293b;padding:${rowCellPad};">${escapeHtml(m.mauPhoi)}</td>
                 <td style="font-size:10.5px;font-weight:700;color:#0f766e;padding:${rowCellPad};">${escapeHtml(m.boDay)}</td>`
          }
          <td class="text-center font-mono font-bold" style="font-size:12px;padding:${rowCellPad};">${m.soLop || "—"}</td>
          ${m.sizeCells
            .map((c) => `<td class="text-center font-bold" style="font-size:12px;padding:${rowCellPad};">${c.sl > 0 ? c.sl : "—"}</td>`)
            .join("")}
          <td class="text-center font-black" style="background:#fefce8;font-size:13px;color:#92400e;padding:${rowCellPad};">${m.tongSL}</td>
        </tr>
      `;
    })
    .join("");

  const extractMediaUrl = (raw?: string): string => {
    const trimmed = String(raw || "").trim();
    if (!trimmed) return "";
    if (trimmed.startsWith("{")) {
      try {
        const parsed = JSON.parse(trimmed) as { url?: string };
        return String(parsed?.url || "").trim();
      } catch {
        return "";
      }
    }
    return trimmed;
  };
  const extractMediaName = (raw?: string): string => {
    const trimmed = String(raw || "").trim();
    if (!trimmed) return "";
    if (trimmed.startsWith("{")) {
      try {
        const parsed = JSON.parse(trimmed) as { name?: string };
        return String(parsed?.name || "").trim();
      } catch {
        return "";
      }
    }
    return trimmed;
  };
  const resolvedInTheuImg = extractMediaUrl(lc.hinhMauInTheu);
  const resolvedInTheuFileName = extractMediaName(lc.fileGocInTheu);

  const rightPreviewImage = isInTheu
    ? resolvedInTheuImg || productImg
    : slip.componentScope === "quan" && pantsImg
      ? pantsImg
      : productImg;
  const secondaryInTheuImage =
    isInTheu && resolvedInTheuImg && productImg && resolvedInTheuImg !== productImg
      ? productImg
      : "";

  const renderAccessoryRow = (pl: LenhCatPhuLieu, rowNumber: number, compact: boolean) => {
    const scopeText =
      pl.mauIdx !== undefined && lc.dsMau?.[pl.mauIdx]?.ten
        ? escapeHtml(lc.dsMau[pl.mauIdx].ten)
        : pl.apDungCho === "ao"
          ? "Chỉ Áo"
          : pl.apDungCho === "quan"
            ? "Chỉ Quần"
            : "Dùng chung";
    if (compact) {
      return `
        <tr>
          <td class="text-center font-mono" style="padding:2px 3px;font-size:10px;">${rowNumber}</td>
          <td class="font-bold" style="color:#0f172a;padding:2px 4px;font-size:10.5px;">${escapeHtml(pl.tenPL)} <span style="font-weight:normal;color:#475569;">(${scopeText})</span></td>
          <td class="text-right font-mono font-bold" style="padding:2px 4px;font-size:10.5px;">${(Number(pl.soLuong) || 0).toLocaleString("vi-VN")} ${escapeHtml(pl.dvt || "cái")}</td>
          <td class="text-center" style="color:#64748b;padding:2px 3px;font-size:10px;">[ ] Đủ</td>
        </tr>
      `;
    }
    return `
      <tr>
        <td class="text-center font-mono" style="padding:2.5px 4px;">${rowNumber}</td>
        <td class="font-mono font-bold" style="font-size:10.5px;padding:2.5px 5px;">${escapeHtml(pl.maPL)}</td>
        <td class="font-bold" style="color:#0f172a;padding:2.5px 5px;">${escapeHtml(pl.tenPL)}</td>
        <td class="text-center" style="font-size:10px;padding:2.5px 4px;">${scopeText}</td>
        <td class="text-right font-mono font-bold" style="padding:2.5px 5px;">${(Number(pl.soLuong) || 0).toLocaleString("vi-VN")}</td>
        <td class="text-center" style="padding:2.5px 4px;">${escapeHtml(pl.dvt || "cái")}</td>
        <td class="text-center" style="color:#64748b;padding:2.5px 4px;">[ &nbsp; ] Đủ</td>
      </tr>
    `;
  };

  const renderAccessoryBlock = () => {
    if (slip.phuLieuItems.length >= 7) {
      const mid = Math.ceil(slip.phuLieuItems.length / 2);
      const leftItems = slip.phuLieuItems.slice(0, mid);
      const rightItems = slip.phuLieuItems.slice(mid);
      const colHead = `
        <thead>
          <tr>
            <th style="width:24px;">STT</th>
            <th>TÊN VẬT TƯ / MÀU</th>
            <th style="width:68px;">SỐ LƯỢNG</th>
            <th style="width:46px;">ĐỦ</th>
          </tr>
        </thead>`;
      return `
        <div style="display:flex;border-bottom:1px solid #64748b;">
          <div style="flex:1 1 50%;width:50%;border-right:1px solid #64748b;">
            <table class="tbl" style="border:none;">${colHead}<tbody>${leftItems.map((pl, i) => renderAccessoryRow(pl, i + 1, true)).join("")}</tbody></table>
          </div>
          <div style="flex:1 1 50%;width:50%;">
            <table class="tbl" style="border:none;">${colHead}<tbody>${rightItems.map((pl, i) => renderAccessoryRow(pl, mid + i + 1, true)).join("")}</tbody></table>
          </div>
        </div>
      `;
    }

    return `
      <table class="tbl">
        <thead>
          <tr>
            <th style="width:30px;">STT</th>
            <th style="width:95px;">MÃ VT</th>
            <th>TÊN VẬT TƯ / BO / PHỤ LIỆU</th>
            <th style="width:90px;">ÁP DỤNG</th>
            <th style="width:75px;">SỐ LƯỢNG</th>
            <th style="width:50px;">ĐVT</th>
            <th style="width:80px;">ĐÃ NHẬN ĐỦ</th>
          </tr>
        </thead>
        <tbody>
          ${
            slip.phuLieuItems.length === 0
              ? `<tr><td colspan="7" class="text-center" style="padding:7px;color:#64748b;font-style:italic;">Không có vật tư/phụ liệu riêng kèm theo công đoạn này (chỉ giao bán thành phẩm cắt).</td></tr>`
              : slip.phuLieuItems.map((pl, i) => renderAccessoryRow(pl, i + 1, false)).join("")
          }
        </tbody>
      </table>
    `;
  };

  const accessoriesSection = !isInTheu
    ? `
      <div class="sec-title">3. THÔNG TIN VẬT TƯ / BO / PHỤ LIỆU XUẤT KÈM (${slip.phuLieuItems.length} MỤC)</div>
      ${renderAccessoryBlock()}
    `
    : `
      <div class="sec-title">3. TÀI LIỆU MẪU &amp; YÊU CẦU IN / THÊU (${escapeHtml(slip.scopeLabel.toUpperCase())})</div>
      <table class="tbl">
        <tr>
          <td class="lbl" style="width:130px;">Phạm vi In/Thêu</td>
          <td class="font-bold" style="color:#b45309;background:#fffbeb;">${escapeHtml(slip.scopeLabel)}</td>
          <td class="lbl" style="width:120px;">File thiết kế gốc</td>
          <td class="font-mono font-bold" style="color:#1e3a8a;">${escapeHtml(resolvedInTheuFileName || "Theo mẫu đính kèm")}</td>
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
        <div style="display:flex;align-items:stretch;border-bottom:2px solid #102a45;">
          <div style="flex:1 1 auto;min-width:0;display:flex;flex-direction:column;">
            <div class="banner" style="flex:1 1 auto;display:flex;align-items:center;justify-content:center;">${bannerTitle}</div>
            <div class="sub-banner" style="border-bottom:none;">
              <b>CÔNG TY TNHH DỆT MAY GIÀU SANG (MANPJ - POLOMIMIN)</b> · 12/39 Xuân Thới Thượng 58C, Hóc Môn, TP.HCM · Hotline: 0774480916
            </div>
          </div>
          <div style="flex:0 0 88px;width:88px;background:#ffffff;border-left:2px solid #102a45;padding:3px;display:flex;flex-direction:column;align-items:center;justify-content:center;" title="${escapeHtml(qrUrl)}">
            ${qrSvg}
            <div style="font-size:7.5px;font-weight:900;color:#0f172a;letter-spacing:0.2px;margin-top:2px;font-family:monospace;text-align:center;line-height:1;">QUÉT QR KHÂU</div>
          </div>
        </div>

        <div class="sec-title">1. THÔNG TIN ĐƠN VỊ GIA CÔNG &amp; LỆNH SẢN XUẤT</div>
        <div style="display:flex;align-items:stretch;border-bottom:1.5px solid #475569;">
          <div style="flex:1 1 64%;width:64%;border-right:1.5px solid #475569;display:flex;flex-direction:column;">
            <table class="tbl" style="border:none;height:100%;">
              <tr>
                <td class="lbl">Mã Lệnh Cắt</td>
                <td class="font-mono font-bold" style="color:#b45309;background:#fefce8;">${maLenh}</td>
                <td class="lbl">Công đoạn giao</td>
                <td class="font-bold" style="color:#0f766e;">${escapeHtml(slip.tenCongDoan)} · ${escapeHtml(slip.scopeLabel)}</td>
              </tr>
              <tr>
                <td class="lbl">Mã / Tên SP</td>
                <td colspan="3" class="font-bold" style="font-size:12.5px;">[${escapeHtml(lc.maSP || "SP")}] ${escapeHtml(lc.tenSP || "Sản phẩm")}</td>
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
                <td class="font-black" style="color:#047857;font-size:13.5px;">${grandTotal || slip.soLuong} ${donVi}</td>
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
              ${(() => {
                const rawPC = Array.isArray(lc.phanCong) ? lc.phanCong : [];
                const contacts = rawPC
                  .map((p: any) => {
                    const partner = findPartnerInfo(p?.nguoiMa, p?.nguoiTen);
                    const sdt = String(p?.nguoiSDT || p?.sdt || p?.soDienThoai || partner?.sdt || "").trim();
                    const ten = String(p?.nguoiTen || partner?.tenDonVi || "").trim();
                    const cd = String(p?.tenCongDoan || "").trim();
                    if (!ten || !sdt) return null;
                    return { cd, ten, sdt };
                  })
                  .filter((x): x is { cd: string; ten: string; sdt: string } => Boolean(x))
                  .filter((item, idx, arr) => arr.findIndex((o) => o.ten === item.ten && o.sdt === item.sdt) === idx);
                if (contacts.length === 0) return "";
                return `
              <tr>
                <td class="lbl">Liên hệ GC</td>
                <td colspan="3" style="font-size:11px;line-height:1.45;background:#f8fafc;">
                  ${contacts
                    .map(
                      (c) =>
                        `<span style="display:inline-block;margin-right:12px;">${c.cd ? `<b style="color:#1b365d;">${escapeHtml(c.cd)}:</b> ` : ""}<b>${escapeHtml(c.ten)}</b> · <span class="font-mono font-bold">${escapeHtml(c.sdt)}</span></span>`
                    )
                    .join("")}
                </td>
              </tr>`;
              })()}
            </table>
          </div>
          <div style="flex:0 0 36%;width:36%;display:flex;flex-direction:column;background:#ffffff;">
            <div style="background:#1b365d;color:#ffffff;text-align:center;font-weight:800;font-size:10.5px;padding:3.5px 6px;letter-spacing:0.3px;text-transform:uppercase;">
              ${isInTheu && resolvedInTheuImg ? `MẪU IN / THÊU [${escapeHtml(lc.maSP || "SP")}]` : `HÌNH ẢNH MẪU SẢN PHẨM [${escapeHtml(lc.maSP || "SP")}]`}
            </div>
            <div class="preview-img-box" style="height:${previewBoxMinH}px;min-height:${previewBoxMinH}px;max-height:${previewBoxMaxH}px;">
              ${
                rightPreviewImage
                  ? `<img src="${escapeHtml(rightPreviewImage)}" ${fallbackImg && fallbackImg !== rightPreviewImage ? `onerror="if(!this.dataset.fb){this.dataset.fb='1';this.src='${escapeHtml(fallbackImg)}';}"` : ""} class="preview-img" alt="Mẫu" />${secondaryInTheuImage ? `<img src="${escapeHtml(secondaryInTheuImage)}" class="preview-img" alt="Mẫu sản phẩm" />` : ""}`
                  : `<div style="color:#94a3b8;font-size:12px;padding:36px 0;text-align:center;"><i>Chưa có ảnh mẫu sản phẩm</i></div>`
              }
            </div>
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
                  ? `<th style="width:105px;">MÀU PHỐI</th>
                     <th style="width:82px;">MÃ VẢI</th>`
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
              <td colspan="4" class="text-center" style="color:#065f46;">TỔNG CỘNG GIAO</td>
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
    @page { size: A4 portrait; margin: 4mm 6mm 4mm 6mm; }
    * { box-sizing: border-box; margin: 0; padding: 0; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    html, body {
      margin: 0;
      padding: 0;
      font-family: Arial, "Helvetica Neue", Helvetica, "Segoe UI", Roboto, sans-serif;
      background: #f1f5f9;
      color: #0f172a;
      font-size: 11px;
      line-height: 1.25;
      height: 100%;
    }
    .toolbar-no-print { position: sticky; top: 0; z-index: 999; background: #0f172a; color: #ffffff; padding: 8px 18px; display: flex; justify-content: space-between; align-items: center; max-width: 198mm; margin: 6px auto; border-radius: 8px; box-shadow: 0 4px 12px rgba(0,0,0,0.2); }
    .btn-print { background: #0d9488; color: #ffffff; border: none; padding: 7px 16px; border-radius: 6px; font-weight: bold; font-size: 13px; cursor: pointer; }
    .btn-close { background: #475569; color: #ffffff; border: none; padding: 7px 14px; border-radius: 6px; font-weight: bold; font-size: 13px; cursor: pointer; }
    .a4-sheet { width: 198mm; height: 286mm; max-height: 286mm; margin: 8px auto; background: #ffffff; border: 1.5px solid #0f172a; display: flex; flex-direction: column; justify-content: space-between; box-shadow: 0 4px 20px rgba(0,0,0,0.15); overflow: hidden; }
    .a4-body { flex: 1 1 auto; display: flex; flex-direction: column; min-height: 0; }
    .banner { background: #102a45; color: #ffffff; text-align: center; font-size: 15px; font-weight: 900; padding: 5px 10px; letter-spacing: 0.4px; border-bottom: 2px solid #0a1b2d; text-transform: uppercase; }
    .sub-banner { background: #f8fafc; text-align: center; font-size: 11px; color: #334155; padding: 3.5px 10px; border-bottom: 2px solid #102a45; }
    .sec-title { background: #1b365d; color: #ffffff; padding: 3px 10px; font-size: 11px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.3px; }
    table.tbl { width: 100%; border-collapse: collapse; }
    table.tbl th, table.tbl td { border: 1px solid #64748b; padding: 3px 5px; vertical-align: middle; font-size: 11px; line-height: 1.2; }
    table.tbl th { background: #1b365d; color: #ffffff; font-weight: 800; text-align: center; font-size: 10.5px; }
    td.lbl { background: #f1f5f9; font-weight: 800; color: #1e293b; width: 100px; font-size: 10.5px; }
    .preview-img-box { flex: 1 1 auto; display: flex; align-items: stretch; justify-content: stretch; gap: 2px; padding: 0; background: #ffffff; min-height: 230px; max-height: 275px; width: 100%; overflow: hidden; }
    .preview-img { flex: 1 1 0; min-width: 0; width: 100%; height: 100%; max-width: 100%; max-height: 100%; object-fit: cover; object-position: center 15%; border-radius: 0; background: #ffffff; display: block; }
    .text-center { text-align: center; }
    .text-right { text-align: right; }
    .font-bold { font-weight: 700; }
    .font-black { font-weight: 900; }
    .font-mono { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; }
    .notes-box { flex: 1 1 auto; border-top: 1.5px solid #475569; background: #fffbeb; padding: 5px 10px 6px 10px; display: flex; flex-direction: column; justify-content: flex-start; min-height: 36px; }
    .hand-line { border-bottom: 1px dashed #94a3b8; height: 15px; }
    .sign-table { width: 100%; border-collapse: collapse; border-top: 2px solid #0f172a; margin-top: auto; flex-shrink: 0; }
    .sign-table td { width: 25%; border: 1px solid #94a3b8; text-align: center; padding: 5px 6px 8px 6px; vertical-align: top; background: #ffffff; }
    .sign-title { font-size: 10.5px; font-weight: 800; text-transform: uppercase; color: #0f172a; }
    .sign-sub { font-size: 9.5px; font-style: italic; color: #64748b; margin-top: 1px; }
    .sign-name { margin-top: 24px; font-weight: 800; font-size: 11px; color: #0f172a; }
    .sign-blank { margin-top: 26px; color: #94a3b8; font-size: 10px; }
    @media print {
      html, body { width: 210mm !important; height: auto !important; background: #ffffff !important; margin: 0 !important; padding: 0 !important; }
      .toolbar-no-print { display: none !important; }
      .a4-sheet { width: 100% !important; height: 286mm !important; max-height: 286mm !important; margin: 0 !important; box-shadow: none !important; border: 1.5px solid #0f172a !important; overflow: hidden !important; page-break-inside: avoid !important; }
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
