/**
 * Helpers cấu hình đơn giá sản phẩm (Gấp xếp & Ủi) theo 4 loại hàng:
 * Áo Tròn, Áo Trụ, Bộ Tròn, Bộ Trụ
 * và tổng hợp sản lượng + tiền công từ Báo cáo công việc hằng ngày.
 */

import type { BaoCaoChiTietLoaiSP, BaoCaoCongViecRecord } from "./bao-cao-cong-viec-utils";

export type ProductRateStageKey = "gapXep" | "ui";
export type ProductTypeKey = keyof BaoCaoChiTietLoaiSP; // "aoTron" | "aoTru" | "boTron" | "boTru"

export type ProductPriceByType = {
  aoTron: number;
  aoTru: number;
  boTron: number;
  boTru: number;
};

export interface EmployeePieceRateConfig {
  version: 2;
  gapXep: ProductPriceByType;
  ui: ProductPriceByType;
  legacyPrice?: number;
  pieceRateStartDate?: string; // ISO YYYY-MM-DD (ngày bắt đầu áp dụng lương SP; trống = cả tháng)
  noteText?: string;
}

export function normalizeIsoDateOnly(raw?: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  const m = trimmed.match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : undefined;
}

export function formatPieceRateStartDateLabel(iso?: string | null): string {
  const norm = normalizeIsoDateOnly(iso);
  if (!norm) return "";
  const [y, m, d] = norm.split("-");
  return `${d}/${m}/${y}`;
}

export interface PieceRateSalaryLine {
  khau: "gap_xep" | "ui" | "khac";
  khauLabel: string;
  loaiSP: ProductTypeKey | "khac";
  loaiSPLabel: string;
  soLuong: number;
  donGia: number;
  thanhTien: number;
}

export interface PieceRateWorkReportSalary {
  hasReports: boolean;
  reportCount: number;
  approvedReportCount: number;
  tongSanLuong: number;
  tongLoi: number;
  tongTienCong: number;
  effectiveUnitPrice: number;
  lines: PieceRateSalaryLine[];
}

export const PRODUCT_TYPE_DEFS: readonly { key: ProductTypeKey; label: string; shortLabel: string }[] = [
  { key: "aoTron", label: "Áo Tròn", shortLabel: "Áo Tròn" },
  { key: "aoTru", label: "Áo Trụ", shortLabel: "Áo Trụ" },
  { key: "boTron", label: "Bộ Tròn", shortLabel: "Bộ Tròn" },
  { key: "boTru", label: "Bộ Trụ", shortLabel: "Bộ Trụ" },
] as const;

export const EMPTY_PRODUCT_PRICES: ProductPriceByType = {
  aoTron: 0,
  aoTru: 0,
  boTron: 0,
  boTru: 0,
};

function removeVietnameseAccents(str: string): string {
  return str
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D");
}

function normalizeEmpCode(code?: string | null): string {
  return String(code || "")
    .replace(/[^a-zA-Z0-9]/g, "")
    .toUpperCase();
}

function parsePriceNumber(val: unknown): number {
  if (typeof val === "number") {
    return Number.isFinite(val) && val > 0 ? Math.round(val) : 0;
  }
  if (typeof val === "string") {
    const cleaned = val.trim().replace(/[.,\s](?=\d{3}(?:\D|$))/g, "").replace(/[^\d.]/g, "");
    const num = Number(cleaned);
    return Number.isFinite(num) && num > 0 ? Math.round(num) : 0;
  }
  return 0;
}

function normalizePriceGroup(raw: unknown): ProductPriceByType {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ...EMPTY_PRODUCT_PRICES };
  }
  const obj = raw as Record<string, unknown>;
  return {
    aoTron: parsePriceNumber(obj.aoTron ?? obj.ao_tron),
    aoTru: parsePriceNumber(obj.aoTru ?? obj.ao_tru),
    boTron: parsePriceNumber(obj.boTron ?? obj.bo_tron),
    boTru: parsePriceNumber(obj.boTru ?? obj.bo_tru),
  };
}

export function isGapXepPosition(chucVu?: string | null, boPhan?: string | null): boolean {
  const norm = removeVietnameseAccents(`${chucVu || ""} ${boPhan || ""}`.toLowerCase());
  return norm.includes("gap xep") || norm.includes("dong goi");
}

export function isUiPosition(chucVu?: string | null, boPhan?: string | null): boolean {
  const raw = `${chucVu || ""} ${boPhan || ""}`.toLowerCase();
  const norm = removeVietnameseAccents(raw);
  return (
    /(^|[^a-zà-ỹ])ủi([^a-zà-ỹ]|$)/i.test(raw) ||
    /(^|[^a-z])ui([^a-z]|$)/i.test(norm) ||
    norm.includes("nhan vien ui") ||
    norm.includes("to ui")
  );
}

/**
 * Chức vụ Gấp xếp hoặc Nhân viên Ủi luôn hưởng lương theo sản phẩm (không tính lương tháng).
 */
export function isGapXepOrUiPosition(chucVu?: string | null, boPhan?: string | null): boolean {
  return isGapXepPosition(chucVu, boPhan) || isUiPosition(chucVu, boPhan);
}

export function createEmptyPieceRateConfig(): EmployeePieceRateConfig {
  return {
    version: 2,
    gapXep: { ...EMPTY_PRODUCT_PRICES },
    ui: { ...EMPTY_PRODUCT_PRICES },
  };
}

export function parseEmployeePieceRateConfig(raw?: string | number | null): EmployeePieceRateConfig {
  if (raw === null || raw === undefined || raw === "") {
    return createEmptyPieceRateConfig();
  }
  if (typeof raw === "number") {
    return {
      ...createEmptyPieceRateConfig(),
      legacyPrice: raw > 0 ? Math.round(raw) : undefined,
    };
  }
  const trimmed = String(raw).trim();
  if (!trimmed) return createEmptyPieceRateConfig();

  if (trimmed.startsWith("{")) {
    try {
      const parsed = JSON.parse(trimmed) as Record<string, unknown>;
      const gapXep = normalizePriceGroup(parsed.gapXep ?? parsed.gap_xep);
      const ui = normalizePriceGroup(parsed.ui);
      const legacyPrice = parsePriceNumber(parsed.legacyPrice ?? parsed.legacy_price ?? parsed.donGia);
      const pieceRateStartDate = normalizeIsoDateOnly(
        parsed.pieceRateStartDate ?? parsed.piece_rate_start_date ?? parsed.ngayApDungLuongSP
      );
      const noteText = typeof parsed.noteText === "string" ? parsed.noteText.trim() : undefined;
      return {
        version: 2,
        gapXep,
        ui,
        legacyPrice: legacyPrice > 0 ? legacyPrice : undefined,
        ...(pieceRateStartDate ? { pieceRateStartDate } : {}),
        noteText: noteText || undefined,
      };
    } catch {
      // Fallback sang text bên dưới
    }
  }

  if (/^\d[\d.,\s]*$/.test(trimmed)) {
    const legacy = parsePriceNumber(trimmed);
    return {
      ...createEmptyPieceRateConfig(),
      legacyPrice: legacy > 0 ? legacy : undefined,
    };
  }

  return {
    ...createEmptyPieceRateConfig(),
    noteText: trimmed,
  };
}

export function hasAnyPriceInGroup(group: ProductPriceByType): boolean {
  return group.aoTron > 0 || group.aoTru > 0 || group.boTron > 0 || group.boTru > 0;
}

export function hasDetailedPieceRates(raw?: string | number | null): boolean {
  const cfg = parseEmployeePieceRateConfig(raw);
  return hasAnyPriceInGroup(cfg.gapXep) || hasAnyPriceInGroup(cfg.ui);
}

export function hasAnyPieceRateValue(raw?: string | number | null): boolean {
  const cfg = parseEmployeePieceRateConfig(raw);
  return (
    hasAnyPriceInGroup(cfg.gapXep) ||
    hasAnyPriceInGroup(cfg.ui) ||
    Boolean(cfg.legacyPrice && cfg.legacyPrice > 0) ||
    Boolean(cfg.pieceRateStartDate)
  );
}

export function serializeEmployeePieceRateConfig(cfg: EmployeePieceRateConfig): string {
  const cleanGapXep = normalizePriceGroup(cfg.gapXep);
  const cleanUi = normalizePriceGroup(cfg.ui);
  const legacy = parsePriceNumber(cfg.legacyPrice);
  const pieceRateStartDate = normalizeIsoDateOnly(cfg.pieceRateStartDate);
  const noteText = (cfg.noteText || "").trim();

  if (hasAnyPriceInGroup(cleanGapXep) || hasAnyPriceInGroup(cleanUi) || pieceRateStartDate) {
    const payload: EmployeePieceRateConfig = {
      version: 2,
      gapXep: cleanGapXep,
      ui: cleanUi,
      ...(legacy > 0 ? { legacyPrice: legacy } : {}),
      ...(pieceRateStartDate ? { pieceRateStartDate } : {}),
      ...(noteText ? { noteText } : {}),
    };
    return JSON.stringify(payload);
  }

  if (legacy > 0) return String(legacy);
  return noteText;
}

function formatPriceGroupCompact(group: ProductPriceByType): string {
  const parts: string[] = [];
  if (group.aoTron > 0) parts.push(`ÁTròn ${group.aoTron.toLocaleString("vi-VN")}đ`);
  if (group.aoTru > 0) parts.push(`ÁTrụ ${group.aoTru.toLocaleString("vi-VN")}đ`);
  if (group.boTron > 0) parts.push(`BTròn ${group.boTron.toLocaleString("vi-VN")}đ`);
  if (group.boTru > 0) parts.push(`BTrụ ${group.boTru.toLocaleString("vi-VN")}đ`);
  return parts.join(" · ");
}

export function formatEmployeePieceRateSummary(
  raw?: string | number | null,
  options?: { chucVu?: string | null; boPhan?: string | null }
): string {
  const cfg = parseEmployeePieceRateConfig(raw);
  const sections: string[] = [];
  const gapStr = formatPriceGroupCompact(cfg.gapXep);
  const uiStr = formatPriceGroupCompact(cfg.ui);

  if (gapStr) sections.push(`Gấp xếp: ${gapStr}`);
  if (uiStr) sections.push(`Ủi: ${uiStr}`);
  const startSuffix = cfg.pieceRateStartDate
    ? ` (Từ ${formatPieceRateStartDateLabel(cfg.pieceRateStartDate)})`
    : "";
  if (sections.length > 0) return `${sections.join(" | ")}${startSuffix}`;
  if (cfg.legacyPrice && cfg.legacyPrice > 0) {
    return `${cfg.legacyPrice.toLocaleString("vi-VN")} đ/sp${startSuffix}`;
  }
  if (cfg.noteText) return `${cfg.noteText}${startSuffix}`;
  if (isGapXepOrUiPosition(options?.chucVu, options?.boPhan)) {
    return cfg.pieceRateStartDate ? `Chưa cài giá SP${startSuffix}` : "Chưa cài giá SP";
  }
  return "—";
}

function pickFallbackUnitPriceForStage(
  cfg: EmployeePieceRateConfig,
  stage: "gap_xep" | "ui" | "other",
  fallbackSinglePrice: number
): number {
  const group = stage === "gap_xep" ? cfg.gapXep : stage === "ui" ? cfg.ui : null;
  if (group) {
    const prices = [group.aoTron, group.aoTru, group.boTron, group.boTru].filter((p) => p > 0);
    if (prices.length > 0 && prices.every((p) => p === prices[0])) {
      return prices[0];
    }
  }
  return cfg.legacyPrice || fallbackSinglePrice || 0;
}

/**
 * Tổng hợp sản lượng & tiền công tháng từ BaoCaoCongViecRecord của 1 nhân sự.
 * Cộng dồn riêng từng khâu (Gấp xếp / Ủi) và 4 loại SP (Áo Tròn, Áo Trụ, Bộ Tròn, Bộ Trụ).
 */
export function tinhLuongSanPhamTuBaoCao(params: {
  maNV: string;
  donGiaSP?: string | number | null;
  fallbackSinglePrice?: number;
  thang: number;
  nam: number;
  baoCaoRecords?: ReadonlyArray<BaoCaoCongViecRecord>;
  startDate?: string | null;
}): PieceRateWorkReportSalary {
  const { maNV, donGiaSP, fallbackSinglePrice = 0, thang, nam, baoCaoRecords = [], startDate } = params;
  const targetCode = normalizeEmpCode(maNV);
  const monthPrefix = `${nam}-${String(thang).padStart(2, "0")}`;

  const cfg = parseEmployeePieceRateConfig(donGiaSP);
  const effectiveStartDate = normalizeIsoDateOnly(startDate ?? cfg.pieceRateStartDate);
  const legacyRate = cfg.legacyPrice || (fallbackSinglePrice > 0 ? Math.round(fallbackSinglePrice) : 0);

  const empReports = baoCaoRecords.filter(
    (r) =>
      r &&
      typeof r.ngay === "string" &&
      r.ngay.startsWith(monthPrefix) &&
      (!effectiveStartDate || r.ngay >= effectiveStartDate) &&
      normalizeEmpCode(r.maNV) === targetCode
  );

  if (empReports.length === 0) {
    return {
      hasReports: false,
      reportCount: 0,
      approvedReportCount: 0,
      tongSanLuong: 0,
      tongLoi: 0,
      tongTienCong: 0,
      effectiveUnitPrice: pickFallbackUnitPriceForStage(cfg, "gap_xep", legacyRate) || pickFallbackUnitPriceForStage(cfg, "ui", legacyRate),
      lines: [],
    };
  }

  let approvedReportCount = 0;
  let tongSanLuong = 0;
  let tongLoi = 0;

  // Gom nhóm theo `${khau}__${loaiSP}__${donGia}` để hiển thị rõ trong Phiếu Lương
  const lineMap = new Map<string, PieceRateSalaryLine>();
  const addLine = (
    khau: "gap_xep" | "ui" | "khac",
    khauLabel: string,
    loaiSP: ProductTypeKey | "khac",
    loaiSPLabel: string,
    soLuong: number,
    donGia: number
  ) => {
    if (soLuong <= 0) return;
    const key = `${khau}__${loaiSP}__${donGia}`;
    const existing = lineMap.get(key);
    if (existing) {
      existing.soLuong += soLuong;
      existing.thanhTien += soLuong * donGia;
    } else {
      lineMap.set(key, {
        khau,
        khauLabel,
        loaiSP,
        loaiSPLabel,
        soLuong,
        donGia,
        thanhTien: soLuong * donGia,
      });
    }
  };

  for (const r of empReports) {
    if (r.trangThaiDuyet === "da_duyet") approvedReportCount++;
    const qtyTotal = Math.max(0, Number(r.sanLuong) || 0);
    const qtyLoi = Math.max(0, Number(r.sanLuongLoi) || 0);
    tongSanLuong += qtyTotal;
    tongLoi += qtyLoi;

    const stageKey: "gap_xep" | "ui" | "khac" =
      r.khau === "gap_xep" ? "gap_xep" : r.khau === "ui" ? "ui" : "khac";
    const stageLabel = stageKey === "gap_xep" ? "Gấp xếp" : stageKey === "ui" ? "Ủi" : "Công việc khác";
    const groupPrices = stageKey === "gap_xep" ? cfg.gapXep : stageKey === "ui" ? cfg.ui : null;
    const hasStagePrices = Boolean(groupPrices && hasAnyPriceInGroup(groupPrices));

    if ((stageKey === "gap_xep" || stageKey === "ui") && r.chiTiet) {
      let chiTietSum = 0;
      for (const def of PRODUCT_TYPE_DEFS) {
        const qty = Math.max(0, Number(r.chiTiet[def.key]) || 0);
        if (qty <= 0) continue;
        chiTietSum += qty;
        const unitPrice = hasStagePrices
          ? groupPrices![def.key] || 0
          : legacyRate;
        addLine(stageKey, stageLabel, def.key, def.label, qty, unitPrice);
      }
      const extraQty = Math.max(0, qtyTotal - chiTietSum);
      if (extraQty > 0) {
        const fallbackUnit = pickFallbackUnitPriceForStage(cfg, stageKey, legacyRate);
        addLine(stageKey, stageLabel, "khac", "Khác / Chưa chia loại", extraQty, fallbackUnit);
      }
    } else if (qtyTotal > 0) {
      const fallbackUnit = pickFallbackUnitPriceForStage(
        cfg,
        stageKey === "khac" ? "other" : stageKey,
        legacyRate
      );
      addLine(stageKey, stageLabel, "khac", "Sản lượng báo cáo", qtyTotal, fallbackUnit);
    }
  }

  const lines = Array.from(lineMap.values());
  const tongTienCong = lines.reduce((sum, l) => sum + l.thanhTien, 0);
  const effectiveUnitPrice = tongSanLuong > 0 ? Math.round(tongTienCong / tongSanLuong) : legacyRate;

  return {
    hasReports: true,
    reportCount: empReports.length,
    approvedReportCount,
    tongSanLuong,
    tongLoi,
    tongTienCong,
    effectiveUnitPrice,
    lines,
  };
}
