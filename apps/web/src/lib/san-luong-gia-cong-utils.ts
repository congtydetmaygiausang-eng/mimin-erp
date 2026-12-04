import type { LenhCat, PhanCongGiaCong } from "./data/lenh-cat-store";
import type { DoiTacGiaCong } from "./doi-tac-gia-cong";
import { normalizeSearchText } from "./assignee-search";
import { isInTheuStageEntry } from "./in-theu-display";

export type NhomGiaCong = "may_tru" | "may_tron" | "may_quan" | "theu" | "in" | "may";

export interface PartnerOrderDetail {
  lcId: string;
  maSP: string;
  tenSP: string;
  soLuong: number;
  trangThaiCD: string;
  ngay: string;
  donGia: number;
  congDoan: string;
}

export interface PartnerSanLuongStats {
  doiTac: DoiTacGiaCong;
  nhom: NhomGiaCong;
  sanLuongToiThieu: number;
  sanLuongDaNhan: number;
  sanLuongHoanThanh: number;
  sanLuongDangMay: number;
  soLenh: number;
  tiLe: number;
  chenhLech: number;
  trangThai: "DU_HANG" | "THIEU_HANG";
  dsLenh: PartnerOrderDetail[];
}

export const DEFAULT_SAN_LUONG_TOI_THIEU: Record<string, number> = {
  // May Áo Trụ
  "GC-TRU-001": 1500, // Chị Liễu
  "GC-TRU-002": 1200, // Chị Tý Sơn
  "GC-TRU-003": 1500, // Anh Duẩn
  "GC-TRU-005": 1600, // Anh Thông
  "GC-TRU-006": 1200, // Cô Cúc
  "GC-TRU-007": 1500, // Anh Sản
  "GC-TRU-008": 1500, // GC chị Vân cổ tròn trụ

  // May Áo Tròn
  "GC-TRON-001": 1500, // Anh Trai
  "GC-TRON-002": 1200, // Chị Hằng
  "GC-TRON-003": 1200, // Anh Chiến
  "GC-TRON-004": 1200, // Anh Thuận
  "GC-TRON-005": 1200, // Anh Quang
  "GC-TRON-006": 1200, // GC cô Liên cổ tròn
  "GC-TRON-015": 1200, // Xưởng may áo tròn anh Lanh

  // May Quần
  "GC-QUAN-001": 2000, // Chị Dung
  "GC-QUAN-002": 1500, // Chị Minh Vy
  "GC-QUAN-003": 1600, // Anh Thơ
  "GC-QUAN-004": 1500, // Chị Hương

  // May Chung / Đa Năng
  "GC-ALL-01": 1500, // Xưởng may anh Long

  // XƯỞNG THÊU (Tách riêng)
  "GC-IN-002": 2500, // Thêu chị Hạnh
  "GC-IN-006": 3000, // Thêu anh Vui

  // XƯỞNG IN (Tách riêng)
  "GC-IN-001": 2000, // In/thêu/dập Bảo Ngân
  "GC-IN-003": 3000, // In/dập Thanh Sơn
  "GC-IN-004": 3000, // In chuyển nhiệt Tiến Đạt
  "GC-IN-007": 1500, // In anh Trung Nha Trang
};

export function getNhomGiaCong(dt: DoiTacGiaCong): NhomGiaCong {
  const name = (dt.tenDonVi || "").toLowerCase();
  const ma = (dt.ma || "").toLowerCase();

  if (name.includes("thêu") && !name.includes("in/thêu/dập")) {
    return "theu";
  }
  if (ma === "gc-in-002" || ma === "gc-in-006") {
    return "theu";
  }
  if (ma.startsWith("gc-in-") || name.includes("in") || name.includes("dập")) {
    return "in";
  }
  if (ma.startsWith("gc-quan-") || name.includes("quần")) {
    return "may_quan";
  }
  if (ma.startsWith("gc-tru-") || name.includes("trụ")) {
    return "may_tru";
  }
  if (ma.startsWith("gc-tron-") || name.includes("tròn")) {
    return "may_tron";
  }
  return "may";
}

export function isMayPartner(dt: DoiTacGiaCong): boolean {
  const nhom = getNhomGiaCong(dt);
  return nhom === "may_tru" || nhom === "may_tron" || nhom === "may_quan" || nhom === "may";
}

/**
 * Lấy khóa tháng hiện tại dạng YYYY-MM theo giờ địa phương.
 */
export function getCurrentMonthKey(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

/**
 * Chuẩn hóa chuỗi ngày (YYYY-MM-DD, ISO, DD/MM/YYYY) về khóa tháng YYYY-MM.
 */
export function extractMonthKey(rawDate?: string | null): string {
  const s = String(rawDate || "").trim();
  if (!s) return "";

  const isoMatch = s.match(/^(\d{4})[-/](\d{1,2})/);
  if (isoMatch) {
    const year = isoMatch[1];
    const monthNum = parseInt(isoMatch[2], 10);
    if (monthNum >= 1 && monthNum <= 12) {
      return `${year}-${String(monthNum).padStart(2, "0")}`;
    }
  }

  const dmyMatch = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
  if (dmyMatch) {
    const monthNum = parseInt(dmyMatch[2], 10);
    const year = dmyMatch[3];
    if (monthNum >= 1 && monthNum <= 12) {
      return `${year}-${String(monthNum).padStart(2, "0")}`;
    }
  }

  return "";
}

/**
 * Định dạng khóa tháng YYYY-MM sang "MM/YYYY" (VD "12/2026").
 */
export function formatMonthShort(monthKey: string): string {
  if (!monthKey || monthKey === "ALL") return "Tất cả";
  const parts = monthKey.split("-");
  if (parts.length !== 2) return monthKey;
  return `${parts[1]}/${parts[0]}`;
}

/**
 * Lấy ngày hiển thị và khóa tháng YYYY-MM của một lệnh cắt.
 */
export function resolveLenhCatDateAndMonth(
  lc: Pick<LenhCat, "ngayBatDau" | "ngayTao" | "hanHoanThanh">
): { dateStr: string; monthKey: string } {
  const candidates = [lc.ngayBatDau, lc.ngayTao, lc.hanHoanThanh];
  for (const c of candidates) {
    const mk = extractMonthKey(c);
    if (mk) {
      return { dateStr: String(c || "").trim(), monthKey: mk };
    }
  }
  return {
    dateStr: String(lc.ngayBatDau || lc.ngayTao || lc.hanHoanThanh || "").trim(),
    monthKey: "",
  };
}

const PARTNER_ALIAS_TERMS: Record<string, string[]> = {
  "GC-TRU-005": ["thong thuong", "anh thong", "nguyen van thong"],
  "GC-QUAN-003": ["anh tho", "may quan anh tho"],
  "GC-TRON-006": ["co lien"],
  "GC-TRON-015": ["anh lanh"],
  "GC-TRU-008": ["chi van", "van anh"],
  "GC-ALL-01": ["anh long"],
  "GC-QUAN-001": ["chi dung"],
  "GC-QUAN-004": ["chi huong", "huong"],
  "GC-TRON-001": ["anh trai", "nguyen ngoc trai"],
  "GC-TRON-003": ["anh chien", "chien"],
  "GC-TRU-001": ["chi lieu", "lieu"],
  "GC-TRU-002": ["ty son"],
  "GC-TRU-006": ["co cuc", "cuc"],
  "GC-IN-006": ["anh vui"],
  "GC-IN-002": ["chi hanh"],
  "GC-IN-007": ["nha trang", "anh trung"],
  "GC-IN-003": ["thanh son"],
  "GC-IN-001": ["bao ngan"],
  "GC-IN-004": ["tien dat"],
};

/**
 * Khớp phân công trong lệnh cắt với đối tác gia công, tránh lỗi rỗng includes("") match nhầm mọi xưởng.
 */
export function isMatchOutsourcePartner(
  pcNguoiTen: string | undefined,
  pcNguoiMa: string | undefined,
  partner: DoiTacGiaCong
): boolean {
  const rawMa = String(pcNguoiMa || "").trim();
  const partnerMa = String(partner.ma || "").trim();
  if (!rawMa && !String(pcNguoiTen || "").trim()) return false;

  if (rawMa && rawMa.toLowerCase() === partnerMa.toLowerCase()) {
    return true;
  }

  // Nếu dòng phân công đã gắn mã GC-* cụ thể của xưởng khác, không fallback theo tên để tránh cộng nhầm chéo
  if (rawMa.toUpperCase().startsWith("GC-")) {
    return false;
  }

  const cleanName = normalizeSearchText(pcNguoiTen || "");
  if (cleanName.length < 2) return false;

  const pName = normalizeSearchText(partner.tenDonVi || "");
  const pContact = normalizeSearchText(partner.nguoiLienHe || "");

  if (pName.length >= 2 && (cleanName.includes(pName) || pName.includes(cleanName))) {
    return true;
  }
  if (pContact.length >= 3 && (cleanName.includes(pContact) || pContact.includes(cleanName))) {
    return true;
  }

  const aliases = PARTNER_ALIAS_TERMS[partnerMa.toUpperCase()];
  if (aliases && aliases.some((alias) => cleanName.includes(alias))) {
    return true;
  }

  return false;
}

/**
 * Tính chính xác số lượng hàng của một phân công trên lệnh cắt (hỗ trợ cả lệnh mới lên phiếu khi pc.soLuong === 0).
 */
export function resolveStageQuantityForPartner(
  lc: Pick<LenhCat, "tongSL" | "tongSLThucTe" | "tongSLThucTeAo" | "tongSLThucTeQuan" | "dsMau">,
  pc: Pick<PhanCongGiaCong[number], "id" | "tenCongDoan" | "soLuong">
): number {
  const explicitQty = Number(pc.soLuong) || 0;
  if (explicitQty > 0) return explicitQty;

  const dsMauQty = Array.isArray(lc.dsMau)
    ? lc.dsMau.reduce((sum, m) => sum + (Number(m?.slDuKien) || 0), 0)
    : 0;
  const baseQty = Number(lc.tongSLThucTe) || Number(lc.tongSL) || dsMauQty || 0;

  const id = String(pc.id || "").trim().toLowerCase();
  const ten = normalizeSearchText(pc.tenCongDoan || "");

  if (id === "may_quan" || id === "mayquan" || id === "in_theu_quan" || ten.includes("quan")) {
    return Number(lc.tongSLThucTeQuan) || baseQty;
  }

  if (
    id === "may_ao" ||
    id === "mayao" ||
    id === "in_theu_ao" ||
    ten.includes("may ao") ||
    ten.includes("ao")
  ) {
    return Number(lc.tongSLThucTeAo) || baseQty;
  }

  return baseQty;
}

/**
 * Tính tổng sản lượng đã lên theo lệnh cắt trong 1 tháng & đối chiếu chỉ tiêu tối thiểu của từng gia công.
 */
export function computeAllPartnerMonthlyStats(params: {
  dsLenhCat: LenhCat[];
  partners: DoiTacGiaCong[];
  targets: Record<string, number>;
  monthKey: string; // YYYY-MM hoặc "ALL"
}): {
  items: PartnerSanLuongStats[];
  byPartnerCode: Record<string, PartnerSanLuongStats>;
} {
  const { dsLenhCat, partners, targets, monthKey } = params;
  const activeOrders = (Array.isArray(dsLenhCat) ? dsLenhCat : []).filter(
    (lc) => !lc.daAn
  );

  const byPartnerCode: Record<string, PartnerSanLuongStats> = {};

  const items: PartnerSanLuongStats[] = partners.map((partner) => {
    const nhom = getNhomGiaCong(partner);
    const toiThieu =
      targets[partner.ma] ?? DEFAULT_SAN_LUONG_TOI_THIEU[partner.ma] ?? 1200;

    let daNhan = 0;
    let daHoanThanh = 0;
    let dangMay = 0;
    const dsLenh: PartnerOrderDetail[] = [];

    for (const lc of activeOrders) {
      const { dateStr, monthKey: orderMonthKey } = resolveLenhCatDateAndMonth(lc);
      if (monthKey !== "ALL" && orderMonthKey !== monthKey) {
        continue;
      }

      for (const pc of lc.phanCong || []) {
        if (!isMatchOutsourcePartner(pc.nguoiTen, pc.nguoiMa, partner)) {
          continue;
        }

        // Bảo đảm tính cho công đoạn gia công thực tế (In/Thêu, May áo, May quần, hoặc đối tác ngoài)
        const isOutsourceOrTargetStage =
          pc.loaiNguoi === "xuong_ngoai" ||
          String(pc.nguoiMa || "").toUpperCase().startsWith("GC-") ||
          isInTheuStageEntry(pc) ||
          normalizeSearchText(pc.tenCongDoan || "").includes("may");
        if (!isOutsourceOrTargetStage) continue;

        const sl = resolveStageQuantityForPartner(lc, pc);
        daNhan += sl;
        if (pc.trangThaiCD === "hoan_thanh") {
          daHoanThanh += sl;
        } else {
          dangMay += sl;
        }

        dsLenh.push({
          lcId: lc.id,
          maSP: lc.maSP || "SP",
          tenSP: lc.tenSP || "Sản phẩm",
          soLuong: sl,
          trangThaiCD: pc.trangThaiCD || "cho_giao",
          ngay: dateStr,
          donGia: pc.donGia || 0,
          congDoan: pc.tenCongDoan || "Gia công",
        });
      }
    }

    const chenhLech = daNhan - toiThieu;
    const tiLe = toiThieu > 0 ? Math.round((daNhan / toiThieu) * 100) : 100;
    const trangThai: "DU_HANG" | "THIEU_HANG" =
      daNhan >= toiThieu ? "DU_HANG" : "THIEU_HANG";

    const stat: PartnerSanLuongStats = {
      doiTac: partner,
      nhom,
      sanLuongToiThieu: toiThieu,
      sanLuongDaNhan: daNhan,
      sanLuongHoanThanh: daHoanThanh,
      sanLuongDangMay: dangMay,
      soLenh: dsLenh.length,
      tiLe,
      chenhLech,
      trangThai,
      dsLenh,
    };

    const codeKey = partner.ma.trim().toUpperCase();
    if (!byPartnerCode[codeKey]) {
      byPartnerCode[codeKey] = stat;
    }

    return stat;
  });

  return { items, byPartnerCode };
}
