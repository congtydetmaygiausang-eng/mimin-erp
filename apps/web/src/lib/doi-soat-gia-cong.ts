// ============ ĐỐI SOÁT TIỀN CÔNG GIA CÔNG THEO THÁNG ============
// Logic thuần (không phụ thuộc React/DOM/Supabase) tính chính xác công nợ gia công
// theo quy định của MIMIN ERP:
// - Chỉ tính 3 nhóm công đoạn gia công ngoài: May áo, May quần, In/Thêu (Dập).
// - Chỉ chốt các lệnh cắt đã triển khai đến bước Đóng gói / Nhập kho thành công
//   và giao hàng về công ty trong tháng (01/MM/YYYY -> cuối tháng).
// - Ngày phát lương gia công: ngày 10 của tháng kế tiếp (VD: kỳ 12/2026 -> trả 10/01/2027).
// - Thành tiền = Đơn giá × Tổng SL sản phẩm (KHÔNG tin cd.thanhTien vì nhiều lệnh lưu 0).
// - Tự động chuẩn hóa mã/tên xưởng cũ bị lệch trên DB về đúng mã chuẩn trong danh bạ.

import { normalizeSearchText } from "./assignee-search";
import type { DoiTacGiaCong } from "./doi-tac-gia-cong";
import type { CongDoanItem, LenhCat } from "./data/lenh-cat-store";
import type { KiemDemRecord } from "./kiem-dem-gia-cong";

export type GiaCongStageCategory = "may_ao" | "may_quan" | "in_theu";

export const GIA_CONG_STAGE_LABELS: Record<GiaCongStageCategory, string> = {
  may_ao: "May áo",
  may_quan: "May quần",
  in_theu: "In / Thêu",
};

export interface ThuChiTamUngInput {
  id: string;
  loai: "chi" | "thu";
  danhMuc: string;
  soTien: number;
  ngay: string;
  nguoiNhan?: string;
  noiDung?: string;
  loaiTamUng?: "nhan_su" | "gia_cong";
  maDoiTac?: string;
  tenDoiTac?: string;
  maLenhCat?: string;
  hinhThuc?: string;
}

export interface PayrollPeriodInfo {
  ky: string;               // YYYY-MM
  year: number;
  month: number;            // 1..12
  tuNgay: string;           // YYYY-MM-01
  denNgay: string;          // YYYY-MM-(28|29|30|31)
  tuNgayLabel: string;      // 01/MM/YYYY
  denNgayLabel: string;     // DD/MM/YYYY
  labelThang: string;       // Tháng MM/YYYY
  ngayPhatLuong: string;    // YYYY-(MM+1)-10
  ngayPhatLuongLabel: string; // 10/(MM+1)/YYYY
  lastDayOfMonth: number;
}

export interface GiaCongOrderLineItem {
  key: string;
  lenhCatId: string;
  maSP: string;
  tenSP: string;
  loaiSP: string;
  hinhAnh: string;
  thuongHieu?: string;
  khachHang?: string;
  dsMauNames: string[];
  stageCategory: GiaCongStageCategory;
  stageId: string;
  tenCongDoan: string;
  maXuong: string;
  tenXuong: string;
  rawMaXuong: string;
  rawTenXuong: string;
  ngayTaoLenh: string;      // YYYY-MM-DD
  ngayDongGoiNhapKho: string; // YYYY-MM-DD (nếu đã đóng gói/nhập kho)
  ngayVeCongTy: string;     // YYYY-MM-DD dùng để xác định kỳ chốt lương
  kyChot: string;           // YYYY-MM
  nguonNgay: "kiem_dem" | "dong_goi" | "nhap_kho" | "cong_doan" | "ngay_tao";
  daDongGoiNhapKho: boolean;
  duDieuKienChotTrongKy: boolean;
  soLuong: number;
  nguonSL: "kiem_dem" | "cong_doan_dat" | "cong_doan_ht" | "dong_goi" | "lenh_cat_thuc_te" | "lenh_cat_du_kien";
  donGia: number;
  thanhTien: number;        // = Math.round(soLuong * donGia)
  thieuDonGia: boolean;
  trangThaiLenh: string;
  trangThaiCD?: string;
}

export interface GiaCongTamUngItem {
  id: string;
  ngay: string;
  soTien: number;
  hinhThuc?: string;
  noiDung: string;
  maLenhCat?: string;
  nguoiNhan?: string;
}

export interface StageSubtotal {
  soDong: number;
  soMaLenh: number;
  tongSL: number;
  tongTien: number;
}

export interface WorkshopPayrollSummary {
  maXuong: string;
  tenXuong: string;
  nguoiLienHe: string;
  chuyenMon: string;
  sdt: string;
  soTaiKhoan: string;
  nganHang: string;
  maSoThue: string;
  isCustomWorkshop: boolean;
  // Đếm mã lệnh cắt duy nhất
  tongMaLenhTrongThang: number;
  soMaLenhDaChot: number;
  soMaLenhChuaChot: number;
  maLenhDaChotIds: string[];
  maLenhChuaChotIds: string[];
  // Tổng hợp theo 3 nhóm công đoạn (đã chốt đủ điều kiện lương ngày 10)
  theoCongDoan: Record<GiaCongStageCategory, StageSubtotal>;
  // Tiền & số lượng đã chốt (đủ điều kiện phát lương ngày 10)
  tongSLDaChot: number;
  tongTienChot: number;
  // Tiền & số lượng đang làm / chưa đóng gói nhập kho (chưa tính lương kỳ này)
  tongSLChuaChot: number;
  tongTienDuKienChuaChot: number;
  // Tạm ứng / chi trả gia công trong kỳ
  daTamUngTrongKy: number;
  conPhaiTraNgay10: number;
  // Cảnh báo dữ liệu
  soDongThieuDonGia: number;
  // Chi tiết dòng
  linesDaChot: GiaCongOrderLineItem[];
  linesChuaChot: GiaCongOrderLineItem[];
  dsTamUng: GiaCongTamUngItem[];
}

export interface MonthlyOutsourceTotals {
  soXuongTrongDanhBa: number;
  soXuongPhatSinh: number;
  soXuongCoCongNoChot: number;
  tongMaLenhNhanTrongThang: number;
  tongMaLenhDaChot: number;
  tongMaLenhChuaChot: number;
  tongSLDaChot: number;
  tongTienMayAo: number;
  tongTienMayQuan: number;
  tongTienInTheu: number;
  tongTienChot: number;
  tongTienDuKienChuaChot: number;
  tongDaTamUng: number;
  tongConPhaiTraNgay10: number;
  tongDongThieuDonGia: number;
}

export interface MonthlyOutsourceReconciliationResult {
  period: PayrollPeriodInfo;
  createdMonthOnly: boolean;
  workshops: WorkshopPayrollSummary[];
  totals: MonthlyOutsourceTotals;
}

export interface BuildReconciliationOptions {
  ky: string;
  orders: LenhCat[];
  partners: DoiTacGiaCong[];
  kiemDemRecords?: KiemDemRecord[];
  thuChiList?: ThuChiTamUngInput[];
  createdMonthOnly?: boolean;
  includeCurrentMonthCarryoverInProgress?: boolean;
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function toIsoDateOnly(raw?: string | null): string {
  const s = String(raw || "").trim();
  if (!s) return "";
  const m = s.match(/^(\d{4}-\d{2}-\d{2})/);
  if (m) return m[1];
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function extractKy(raw?: string | null): string {
  const dateOnly = toIsoDateOnly(raw);
  return dateOnly ? dateOnly.slice(0, 7) : "";
}

function getCurrentMonthKy(): string {
  const now = new Date();
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}`;
}

/** Tạo thông tin kỳ đối soát tháng: chốt từ 01 -> cuối tháng, phát lương ngày 10 tháng sau. */
export function buildPayrollPeriodInfo(ky: string): PayrollPeriodInfo {
  const match = String(ky || "").trim().match(/^(\d{4})-(\d{2})$/);
  const fallbackNow = new Date();
  const year = match ? Number(match[1]) : fallbackNow.getFullYear();
  const rawMonth = match ? Number(match[2]) : fallbackNow.getMonth() + 1;
  const month = rawMonth >= 1 && rawMonth <= 12 ? rawMonth : fallbackNow.getMonth() + 1;
  const lastDayOfMonth = new Date(year, month, 0).getDate();

  const nextYear = month === 12 ? year + 1 : year;
  const nextMonth = month === 12 ? 1 : month + 1;

  const kyNorm = `${year}-${pad2(month)}`;
  const tuNgay = `${kyNorm}-01`;
  const denNgay = `${kyNorm}-${pad2(lastDayOfMonth)}`;
  const ngayPhatLuong = `${nextYear}-${pad2(nextMonth)}-10`;

  return {
    ky: kyNorm,
    year,
    month,
    tuNgay,
    denNgay,
    tuNgayLabel: `01/${pad2(month)}/${year}`,
    denNgayLabel: `${pad2(lastDayOfMonth)}/${pad2(month)}/${year}`,
    labelThang: `Tháng ${pad2(month)}/${year}`,
    ngayPhatLuong,
    ngayPhatLuongLabel: `10/${pad2(nextMonth)}/${nextYear}`,
    lastDayOfMonth,
  };
}

/** Cộng/trừ số tháng trên chuỗi "YYYY-MM". */
export function shiftPayrollMonth(ky: string, deltaMonths: number): string {
  const info = buildPayrollPeriodInfo(ky);
  const d = new Date(info.year, info.month - 1 + deltaMonths, 1);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
}

const GENERIC_NON_OUTSOURCE_STAGE_IDS = new Set([
  "cat",
  "cat_ao",
  "cat_quan",
  "qc",
  "kiem_hang",
  "khuy_nut",
  "ui",
  "ui_ao",
  "ui_quan",
  "dong_goi",
  "dong_goi_ao",
  "dong_goi_quan",
  "nhap_kho",
]);

function isExcludedWorkshopText(raw?: string): boolean {
  const norm = normalizeSearchText(raw || "");
  if (!norm) return true;
  return (
    norm === "-" ||
    norm === "—" ||
    norm.includes("khong co") ||
    norm.includes("xuong nha") ||
    norm.includes("chua gan") ||
    norm.includes("chua chon") ||
    norm.includes("to cat") ||
    norm.includes("to qc") ||
    norm.includes("to ui") ||
    norm.includes("to khuy") ||
    norm.includes("to dong goi") ||
    norm.includes("kho thanh pham")
  );
}

function isBoOrder(loaiSP?: string): boolean {
  const s = normalizeSearchText(loaiSP || "");
  return s === "botru" || s === "bocotron" || s.includes("bo");
}

/** Phân loại 1 công đoạn trên lệnh cắt thành 1 trong 3 nhóm gia công ngoài (hoặc null nếu là nội bộ). */
export function classifyOutsourceStage(
  cd: CongDoanItem,
  loaiSP?: string
): GiaCongStageCategory | null {
  const id = normalizeSearchText(cd.id || "");
  const name = normalizeSearchText(cd.tenCongDoan || "");

  if (GENERIC_NON_OUTSOURCE_STAGE_IDS.has(id)) return null;
  if (
    name.includes("cat ") ||
    name === "cat" ||
    name.includes("qc") ||
    name.includes("kiem hang") ||
    name.includes("khuy nut") ||
    name.includes("dong goi") ||
    name.includes("nhap kho") ||
    name === "ui" ||
    name.startsWith("ui ")
  ) {
    return null;
  }

  if (
    id === "in_theu" ||
    id === "in_theu_ao" ||
    id === "in_theu_quan" ||
    id === "intd" ||
    id === "in" ||
    id === "theu" ||
    name.includes("in/theu") ||
    name.includes("in / theu") ||
    name.includes("theu") ||
    name.includes("dap") ||
    name === "in" ||
    name.startsWith("in ")
  ) {
    return "in_theu";
  }

  if (id === "may_quan" || (name.includes("may") && name.includes("quan"))) {
    return "may_quan";
  }

  if (
    id === "may_ao" ||
    id === "may" ||
    id === "may_bo" ||
    name.includes("may ao") ||
    name.includes("may bo") ||
    (name.includes("may") && !name.includes("quan") && !isBoOrder(loaiSP))
  ) {
    return "may_ao";
  }

  if (name.includes("may")) {
    return name.includes("quan") ? "may_quan" : "may_ao";
  }

  return null;
}

/**
 * Kiểm tra lệnh cắt đã triển khai đến bước Đóng gói / Nhập kho thành công hay chưa.
 * Bao phủ cả các lệnh như LC-2026-0391 đang để trangThai="DangCat" nhưng dong_goi/nhap_kho đã hoan_thanh.
 */
export function isOrderPackedAndSettled(lc: LenhCat): {
  settled: boolean;
  ngayDongGoi: string;
  ngayNhapKho: string;
  dongGoiQty: number;
} {
  const pc = Array.isArray(lc.phanCong) ? lc.phanCong : [];
  const dongGoiItems = pc.filter((p) => {
    const id = normalizeSearchText(p.id || "");
    const name = normalizeSearchText(p.tenCongDoan || "");
    return id === "dong_goi" || name.includes("dong goi");
  });
  const nhapKhoItems = pc.filter((p) => {
    const id = normalizeSearchText(p.id || "");
    const name = normalizeSearchText(p.tenCongDoan || "");
    return id === "nhap_kho" || name.includes("nhap kho");
  });

  const dgDone = dongGoiItems.some((p) => p.trangThaiCD === "hoan_thanh");
  const nkDone = nhapKhoItems.some((p) => p.trangThaiCD === "hoan_thanh");
  const settled = lc.trangThai === "HoanThanh" || dgDone || nkDone;

  const dgDateItem = dongGoiItems.find((p) => Boolean(toIsoDateOnly(p.ngayHoanThanh)));
  const nkDateItem = nhapKhoItems.find((p) => Boolean(toIsoDateOnly(p.ngayHoanThanh)));
  const ngayDongGoi = dgDateItem ? toIsoDateOnly(dgDateItem.ngayHoanThanh) : "";
  const ngayNhapKho = nkDateItem ? toIsoDateOnly(nkDateItem.ngayHoanThanh) : "";

  const dongGoiQty = dongGoiItems.reduce((sum, p) => {
    const q = (Number(p.soLuongDatCuoi) || 0) > 0
      ? Number(p.soLuongDatCuoi)
      : Number(p.soLuongHoanThanh) || 0;
    return sum + q;
  }, 0);

  return { settled, ngayDongGoi, ngayNhapKho, dongGoiQty };
}

/** Bảng từ khóa phân biệt chuẩn để tránh gộp nhầm mã cũ / tên viết tắt / xung đột mã (VD Bảo Ngân vs Trung Nha Trang). */
const DISTINCTIVE_PARTNER_ALIASES: Array<{ ma: string; phrases: string[] }> = [
  { ma: "GC-IN-001", phrases: ["bao ngan"] },
  { ma: "GC-IN-007", phrases: ["trung nha trang", "anh trung"] },
  { ma: "GC-IN-002", phrases: ["chi hanh", "dap hanh", "theu hanh", "hanh"] },
  { ma: "GC-IN-003", phrases: ["thanh son"] },
  { ma: "GC-IN-004", phrases: ["tien dat"] },
  { ma: "GC-IN-006", phrases: ["anh vui", "theu vui", "dap vui", "vui"] },
  { ma: "GC-QUAN-001", phrases: ["ngoc dung", "chi dung", "quan dung"] },
  { ma: "GC-QUAN-002", phrases: ["minh vy", "tong thi minh"] },
  { ma: "GC-QUAN-003", phrases: ["anh tho", "tang van tho"] },
  { ma: "GC-QUAN-004", phrases: ["hoai huong", "chi huong"] },
  { ma: "GC-TRON-001", phrases: ["anh trai", "ngoc trai"] },
  { ma: "GC-TRON-002", phrases: ["chi hang", "thuy hang"] },
  { ma: "GC-TRON-003", phrases: ["anh chien"] },
  { ma: "GC-TRON-004", phrases: ["anh thuan"] },
  { ma: "GC-TRON-005", phrases: ["anh quang"] },
  { ma: "GC-TRON-006", phrases: ["co lien"] },
  { ma: "GC-TRON-015", phrases: ["anh lanh"] },
  { ma: "GC-TRU-001", phrases: ["ngoc lieu", "chi lieu"] },
  { ma: "GC-TRU-002", phrases: ["ty son", "ly son"] },
  { ma: "GC-TRU-003", phrases: ["anh duan", "xuan duan"] },
  { ma: "GC-TRU-004", phrases: ["anh toan"] },
  { ma: "GC-TRU-005", phrases: ["anh thong", "van thong", "tru thong", "thong"] },
  { ma: "GC-TRU-006", phrases: ["co cuc", "cuc em"] },
  { ma: "GC-TRU-007", phrases: ["anh san", "gia san"] },
  { ma: "GC-TRU-008", phrases: ["chi van", "van anh"] },
  { ma: "GC-ALL-01", phrases: ["anh long"] },
];

const GENERIC_WORKSHOP_CODE_RE = /^(GC-(MAYAO|MAYQUAN|INTHEU)-01|XUONG-[A-Z0-9-]+)$/i;

function stripWorkshopPrefixes(normText: string): string {
  return normText
    .replace(
      /^(xuong may ao tron|xuong may co tru|xuong may tron|xuong may tru|xuong may quan|xuong may|xuong in\/theu\/dap|xuong in\/theu|xuong in\/dap|xuong in chuyen nhiet|xuong theu|xuong in|xuong|gc)\s+/g,
      ""
    )
    .replace(/\s+/g, " ")
    .trim();
}

function matchesPhraseBoundary(haystack: string, phrase: string): boolean {
  if (!haystack || !phrase) return false;
  if (phrase.includes(" ")) return haystack.includes(phrase);
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`).test(haystack);
}

function findStrongPartnerByName(
  rawTen: string,
  partnersByMa: Map<string, DoiTacGiaCong>
): DoiTacGiaCong | undefined {
  const normTen = normalizeSearchText(rawTen);
  if (!normTen) return undefined;

  // 1. Khớp chính xác tên đơn vị hoặc tên người liên hệ
  for (const partner of partnersByMa.values()) {
    const pTen = normalizeSearchText(partner.tenDonVi || "");
    const pContact = normalizeSearchText(partner.nguoiLienHe || "");
    if (pTen && normTen === pTen) return partner;
    if (pContact && pContact.includes(" ") && normTen === pContact) return partner;
  }

  // 2. Khớp theo bảng từ khóa phân biệt (ưu tiên cụm dài trước)
  for (const entry of DISTINCTIVE_PARTNER_ALIASES) {
    const partner = partnersByMa.get(entry.ma);
    if (!partner) continue;
    const sortedPhrases = [...entry.phrases].sort((a, b) => b.length - a.length);
    for (const phrase of sortedPhrases) {
      if (matchesPhraseBoundary(normTen, phrase)) {
        return partner;
      }
    }
  }

  // 3. Khớp sau khi bỏ tiền tố chung ("Xưởng may ...", "GC ...")
  const strippedTen = stripWorkshopPrefixes(normTen);
  if (strippedTen.length >= 4) {
    for (const partner of partnersByMa.values()) {
      const strippedPartner = stripWorkshopPrefixes(normalizeSearchText(partner.tenDonVi || ""));
      if (strippedPartner && strippedTen === strippedPartner) return partner;
    }
  }

  return undefined;
}

function partnerNameMatches(partner: DoiTacGiaCong, normTen: string): boolean {
  if (!normTen) return false;
  const pMa = partner.ma.toUpperCase();
  const alias = DISTINCTIVE_PARTNER_ALIASES.find((a) => a.ma === pMa);
  if (alias && alias.phrases.some((ph) => matchesPhraseBoundary(normTen, ph))) {
    return true;
  }
  const strippedPartner = stripWorkshopPrefixes(normalizeSearchText(partner.tenDonVi || ""));
  if (strippedPartner && normTen.includes(strippedPartner)) return true;
  const contact = normalizeSearchText(partner.nguoiLienHe || "");
  if (contact && contact.length >= 4 && normTen.includes(contact)) return true;
  return false;
}

/**
 * Chuẩn hóa mã & tên xưởng gia công từ dữ liệu lệnh cắt / thu chi về đúng xưởng trong danh bạ.
 * Xử lý cả mã cũ (GC-MAYQUAN-01, XUONG-THEU...), tên viết tắt (THÔNG, NGUYỄN THỊ NGỌC DUNG),
 * và trường hợp gán nhầm mã nhưng đúng tên (LC-2026-0001: GC-IN-007 / Bảo Ngân -> GC-IN-001).
 */
export function canonicalizeWorkshop(
  rawMa: string | undefined,
  rawTen: string | undefined,
  partners: DoiTacGiaCong[]
): { maXuong: string; tenXuong: string; partner?: DoiTacGiaCong; isCustomWorkshop: boolean } {
  const cleanMa = String(rawMa || "").trim();
  const upperMa = cleanMa.toUpperCase();
  const cleanTen = String(rawTen || "").trim();
  const normTen = normalizeSearchText(cleanTen);

  const partnersByMa = new Map<string, DoiTacGiaCong>();
  for (const p of partners) {
    partnersByMa.set(p.ma.trim().toUpperCase(), p);
  }

  const byCode = upperMa ? partnersByMa.get(upperMa) : undefined;
  const byName = findStrongPartnerByName(cleanTen, partnersByMa);

  // Bước A: Nếu tên khớp rõ ràng 1 xưởng khác và tên KHÔNG chứa đặc điểm của mã đang gán -> ưu tiên tên (sửa xung đột Bảo Ngân / Trung Nha Trang)
  if (byName && byCode && byName.ma.toUpperCase() !== byCode.ma.toUpperCase()) {
    if (!partnerNameMatches(byCode, normTen)) {
      return {
        maXuong: byName.ma,
        tenXuong: byName.tenDonVi,
        partner: byName,
        isCustomWorkshop: false,
      };
    }
  }

  // Bước B: Mã khớp trực tiếp danh bạ
  if (byCode) {
    return {
      maXuong: byCode.ma,
      tenXuong: byCode.tenDonVi,
      partner: byCode,
      isCustomWorkshop: false,
    };
  }

  // Bước C: Không có mã hoặc mã cũ (GC-MAYAO-01, XUONG-THEU...) -> khớp theo tên
  if (byName) {
    return {
      maXuong: byName.ma,
      tenXuong: byName.tenDonVi,
      partner: byName,
      isCustomWorkshop: false,
    };
  }

  // Bước D: Thử suy ra từ chuỗi mã legacy như XUONG-MAY-TRU-THONG
  if (upperMa) {
    const codeAsName = findStrongPartnerByName(upperMa.replace(/[-_]+/g, " "), partnersByMa);
    if (codeAsName) {
      return {
        maXuong: codeAsName.ma,
        tenXuong: codeAsName.tenDonVi,
        partner: codeAsName,
        isCustomWorkshop: false,
      };
    }
  }

  // Bước E: Xưởng mới chưa có trong danh bạ tĩnh (VD: GC-2658 Tâm Đoàn, GC-1374 Ánh)
  const fallbackName = cleanTen || cleanMa || "Xưởng gia công khác";
  const slug = stripWorkshopPrefixes(normTen).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const fallbackCode =
    cleanMa && !GENERIC_WORKSHOP_CODE_RE.test(cleanMa)
      ? upperMa
      : `CUSTOM-${(slug || "KHAC").toUpperCase()}`;

  return {
    maXuong: fallbackCode,
    tenXuong: fallbackName,
    isCustomWorkshop: true,
  };
}

function isGiaCongAdvance(item: ThuChiTamUngInput): boolean {
  if (item.loai !== "chi" || item.danhMuc !== "tam_ung") return false;
  if (item.loaiTamUng === "gia_cong") return true;
  if (item.loaiTamUng === "nhan_su") return false;
  const text = normalizeSearchText(
    `${item.maDoiTac || ""} ${item.nguoiNhan || ""} ${item.noiDung || ""}`
  );
  return (
    text.includes("gc-") ||
    text.includes("xuong") ||
    text.includes("gia cong") ||
    text.includes("may ao") ||
    text.includes("may quan") ||
    text.includes("theu") ||
    text.includes("chi lieu") ||
    text.includes("chi huong") ||
    text.includes("bao ngan")
  );
}

function createEmptyStageSubtotal(): StageSubtotal {
  return { soDong: 0, soMaLenh: 0, tongSL: 0, tongTien: 0 };
}

function ensureWorkshopBucket(
  map: Map<string, WorkshopPayrollSummary>,
  resolved: { maXuong: string; tenXuong: string; partner?: DoiTacGiaCong; isCustomWorkshop: boolean }
): WorkshopPayrollSummary {
  const existing = map.get(resolved.maXuong);
  if (existing) return existing;
  const p = resolved.partner;
  const bucket: WorkshopPayrollSummary = {
    maXuong: resolved.maXuong,
    tenXuong: resolved.tenXuong,
    nguoiLienHe: p?.nguoiLienHe || "",
    chuyenMon: p?.chuyenMon || "Gia công",
    sdt: p?.sdt || "",
    soTaiKhoan: p?.soTaiKhoan || "",
    nganHang: p?.nganHang || "",
    maSoThue: p?.maSoThue || "",
    isCustomWorkshop: resolved.isCustomWorkshop,
    tongMaLenhTrongThang: 0,
    soMaLenhDaChot: 0,
    soMaLenhChuaChot: 0,
    maLenhDaChotIds: [],
    maLenhChuaChotIds: [],
    theoCongDoan: {
      may_ao: createEmptyStageSubtotal(),
      may_quan: createEmptyStageSubtotal(),
      in_theu: createEmptyStageSubtotal(),
    },
    tongSLDaChot: 0,
    tongTienChot: 0,
    tongSLChuaChot: 0,
    tongTienDuKienChuaChot: 0,
    daTamUngTrongKy: 0,
    conPhaiTraNgay10: 0,
    soDongThieuDonGia: 0,
    linesDaChot: [],
    linesChuaChot: [],
    dsTamUng: [],
  };
  map.set(resolved.maXuong, bucket);
  return bucket;
}

/**
 * Giải quyết URL ảnh đại diện của Lệnh cắt (đồng bộ quy tắc với bảng Lệnh cắt):
 * ưu tiên `lc.hinhAnh` (bỏ PDF sơ đồ `/phieu-cat/`), sau đó `lc.dsMau[].img`,
 * `lc.hinhMauInTheu`, cuối cùng là fallback `/product-models/${cleanMaSP}.png`.
 */
export function resolveOrderThumbUrl(lc: Pick<LenhCat, "maSP" | "hinhAnh" | "hinhMauInTheu" | "dsMau">): string {
  const isValidImage = (url?: string): url is string => {
    const trimmed = String(url || "").trim();
    return Boolean(trimmed) && !trimmed.includes("/phieu-cat/");
  };

  if (isValidImage(lc.hinhAnh)) {
    return lc.hinhAnh.trim();
  }
  const mauList = Array.isArray(lc.dsMau) ? lc.dsMau : [];
  for (const m of mauList) {
    if (isValidImage(m?.img)) {
      return m.img.trim();
    }
  }
  if (isValidImage(lc.hinhMauInTheu)) {
    return lc.hinhMauInTheu.trim();
  }
  const cleanMaSP = String(lc.maSP || "").trim().toUpperCase();
  return cleanMaSP ? `/product-models/${cleanMaSP}.png` : "";
}

function extractUniqueColorNames(lc: Pick<LenhCat, "dsMau">): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  const mauList = Array.isArray(lc.dsMau) ? lc.dsMau : [];
  for (const m of mauList) {
    const name = String(m?.ten || "").trim();
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(name);
  }
  return result;
}

/**
 * Thu thập danh sách tất cả các tháng (YYYY-MM) có dữ liệu lệnh cắt / đóng gói / kiểm đếm,
 * cộng thêm tháng hiện tại, sắp xếp giảm dần (mới nhất trước).
 */
export function collectAvailablePayrollMonths(
  orders: LenhCat[],
  kiemDemRecords: KiemDemRecord[] = [],
  fallbackKy?: string
): string[] {
  const months = new Set<string>();
  const currentKy = fallbackKy || getCurrentMonthKy();
  months.add(currentKy);

  for (const lc of orders) {
    if (lc.daAn || lc.trangThai === "Nhap") continue;
    const taoKy = extractKy(lc.ngayTao);
    if (taoKy) months.add(taoKy);
    const { ngayDongGoi, ngayNhapKho } = isOrderPackedAndSettled(lc);
    if (ngayDongGoi) months.add(ngayDongGoi.slice(0, 7));
    if (ngayNhapKho) months.add(ngayNhapKho.slice(0, 7));
  }

  for (const r of kiemDemRecords) {
    if (r.trangThai === "da_huy") continue;
    const kdKy = r.kyDoiSoat || extractKy(r.ngayGiaoThucTe);
    if (kdKy) months.add(kdKy);
  }

  return Array.from(months).sort((a, b) => b.localeCompare(a));
}

/**
 * Tính toán toàn bộ bảng đối soát công nợ gia công trong tháng `ky`.
 * - Chỉ lệnh đã Đóng gói / Nhập kho thành công và về công ty trong tháng mới được chốt lương ngày 10.
 * - Các lệnh đang gia công (chưa đóng gói nhập kho) được tách riêng, không cộng vào tiền phát lương ngày 10.
 */
export function buildMonthlyOutsourceReconciliation(
  options: BuildReconciliationOptions
): MonthlyOutsourceReconciliationResult {
  const period = buildPayrollPeriodInfo(options.ky);
  const createdMonthOnly = Boolean(options.createdMonthOnly);
  const includeCurrentMonthCarryover = options.includeCurrentMonthCarryoverInProgress ?? true;
  const isViewingCurrentMonth = period.ky === getCurrentMonthKy();
  const kiemDemRecords = options.kiemDemRecords || [];
  const thuChiList = options.thuChiList || [];
  const partners = options.partners || [];

  // Chỉ mục kiểm đếm hợp lệ theo (lenhCatId, congDoan)
  const kiemDemMap = new Map<string, { tongDat: number; lastDate: string }>();
  for (const rec of kiemDemRecords) {
    if (rec.trangThai === "da_huy") continue;
    const mapKey = `${rec.lenhCatId}::${rec.congDoan}`;
    const prev = kiemDemMap.get(mapKey) || { tongDat: 0, lastDate: "" };
    const recDate = toIsoDateOnly(rec.ngayGiaoThucTe);
    kiemDemMap.set(mapKey, {
      tongDat: prev.tongDat + Math.max(0, Number(rec.slDat) || 0),
      lastDate: recDate > prev.lastDate ? recDate : prev.lastDate,
    });
  }

  // Khởi tạo trước tất cả đối tác trong danh bạ (để thống kê cả xưởng chưa phát sinh nếu người dùng bỏ lọc)
  const workshopMap = new Map<string, WorkshopPayrollSummary>();
  for (const p of partners) {
    ensureWorkshopBucket(workshopMap, {
      maXuong: p.ma,
      tenXuong: p.tenDonVi,
      partner: p,
      isCustomWorkshop: false,
    });
  }

  // Duyệt từng lệnh cắt thật (bỏ ẩn & bỏ Nhập nháp)
  for (const lc of options.orders) {
    if (lc.daAn || lc.trangThai === "Nhap") continue;
    const ngayTaoLenh = toIsoDateOnly(lc.ngayTao);
    const taoKy = ngayTaoLenh.slice(0, 7);
    if (createdMonthOnly && taoKy !== period.ky) continue;

    const { settled, ngayDongGoi, ngayNhapKho, dongGoiQty } = isOrderPackedAndSettled(lc);
    const hinhAnh = resolveOrderThumbUrl(lc);
    const dsMauNames = extractUniqueColorNames(lc);
    const thuongHieu = String(lc.thuongHieu || "").trim() || undefined;
    const khachHang = String(lc.khachHang || "").trim() || undefined;
    const ngayCapNhat = toIsoDateOnly(
      (lc as { ngayCapNhat?: string; updatedAt?: string }).ngayCapNhat ||
      (lc as { ngayCapNhat?: string; updatedAt?: string }).updatedAt
    );

    const pc = Array.isArray(lc.phanCong) ? lc.phanCong : [];
    for (let idx = 0; idx < pc.length; idx++) {
      const cd = pc[idx];
      const stageCategory = classifyOutsourceStage(cd, lc.loaiSP);
      if (!stageCategory) continue;

      if ((cd as { khongCoInTheu?: boolean }).khongCoInTheu) continue;
      const rawMa = String(cd.nguoiMa || ("maXuong" in cd ? cd.maXuong : "") || "").trim();
      const rawTen = String(cd.nguoiTen || "").trim();
      if (isExcludedWorkshopText(rawTen) && isExcludedWorkshopText(rawMa)) continue;

      const resolved = canonicalizeWorkshop(rawMa, rawTen, partners);
      const kdInfo = kiemDemMap.get(`${lc.id}::${stageCategory}`);

      // Xác định ngày hàng về công ty / ngày chốt kỳ theo đúng thứ tự ưu tiên
      let ngayVeCongTy = "";
      let nguonNgay: GiaCongOrderLineItem["nguonNgay"] = "ngay_tao";
      const cdNgayHT = toIsoDateOnly(cd.ngayHoanThanh);
      if (kdInfo?.lastDate) {
        ngayVeCongTy = kdInfo.lastDate;
        nguonNgay = "kiem_dem";
      } else if (ngayDongGoi) {
        ngayVeCongTy = ngayDongGoi;
        nguonNgay = "dong_goi";
      } else if (ngayNhapKho) {
        ngayVeCongTy = ngayNhapKho;
        nguonNgay = "nhap_kho";
      } else if (cdNgayHT) {
        ngayVeCongTy = cdNgayHT;
        nguonNgay = "cong_doan";
      } else if (ngayCapNhat && settled) {
        ngayVeCongTy = ngayCapNhat;
        nguonNgay = "dong_goi";
      } else {
        ngayVeCongTy = ngayTaoLenh;
        nguonNgay = "ngay_tao";
      }

      const kyChot = extractKy(ngayVeCongTy);

      // Quyết định dòng này có thuộc phạm vi tháng đang xem hay không
      const isSettledInPeriod = settled && kyChot === period.ky;
      const isInProgressInPeriod =
        !settled &&
        (taoKy === period.ky ||
          (includeCurrentMonthCarryover &&
            isViewingCurrentMonth &&
            Boolean(ngayTaoLenh) &&
            ngayTaoLenh <= period.denNgay));

      if (!isSettledInPeriod && !isInProgressInPeriod) continue;

      // Xác định số lượng SP tính công (ưu tiên số lượng kiểm đếm thực tế)
      let soLuong = 0;
      let nguonSL: GiaCongOrderLineItem["nguonSL"] = "lenh_cat_du_kien";
      const cdDat = Math.max(0, Number(cd.soLuongDatCuoi) || 0);
      const cdHT = Math.max(0, Number(cd.soLuongHoanThanh) || 0);
      const cutActual = Math.max(0, Number(lc.tongSLThucTe) || 0);
      const plannedQty = Math.max(0, Number(lc.tongSL) || 0);

      if (kdInfo && kdInfo.tongDat > 0) {
        soLuong = kdInfo.tongDat;
        nguonSL = "kiem_dem";
      } else if (cdDat > 0) {
        soLuong = cdDat;
        nguonSL = "cong_doan_dat";
      } else if (cdHT > 0) {
        soLuong = cdHT;
        nguonSL = "cong_doan_ht";
      } else if (dongGoiQty > 0) {
        soLuong = dongGoiQty;
        nguonSL = "dong_goi";
      } else if (cutActual > 0) {
        soLuong = cutActual;
        nguonSL = "lenh_cat_thuc_te";
      } else {
        soLuong = plannedQty;
        nguonSL = "lenh_cat_du_kien";
      }

      // LUÔN tính từ Đơn giá × SL (không dùng cd.thanhTien vì nhiều lệnh trên DB lưu = 0)
      const donGia = Math.max(0, Number(cd.donGia) || 0);
      const thanhTien = Math.round(soLuong * donGia);
      const thieuDonGia = donGia <= 0 && soLuong > 0;

      const line: GiaCongOrderLineItem = {
        key: `${lc.id}::${stageCategory}::${cd.id || idx}::${resolved.maXuong}`,
        lenhCatId: lc.id,
        maSP: lc.maSP || lc.id,
        tenSP: lc.tenSP || "",
        loaiSP: lc.loaiSP || "",
        hinhAnh,
        thuongHieu,
        khachHang,
        dsMauNames,
        stageCategory,
        stageId: cd.id || stageCategory,
        tenCongDoan: cd.tenCongDoan || GIA_CONG_STAGE_LABELS[stageCategory],
        maXuong: resolved.maXuong,
        tenXuong: resolved.tenXuong,
        rawMaXuong: rawMa,
        rawTenXuong: rawTen,
        ngayTaoLenh,
        ngayDongGoiNhapKho: ngayDongGoi || ngayNhapKho || (settled ? ngayVeCongTy : ""),
        ngayVeCongTy,
        kyChot: kyChot || period.ky,
        nguonNgay,
        daDongGoiNhapKho: settled,
        duDieuKienChotTrongKy: isSettledInPeriod,
        soLuong,
        nguonSL,
        donGia,
        thanhTien,
        thieuDonGia,
        trangThaiLenh: lc.trangThai,
        trangThaiCD: cd.trangThaiCD,
      };

      const bucket = ensureWorkshopBucket(workshopMap, resolved);
      if (isSettledInPeriod) {
        bucket.linesDaChot.push(line);
      } else {
        bucket.linesChuaChot.push(line);
      }
    }
  }

  // Cộng tạm ứng / chi trả gia công trong kỳ từ Sổ quỹ Thu Chi
  for (const tc of thuChiList) {
    if (!isGiaCongAdvance(tc)) continue;
    const tcDate = toIsoDateOnly(tc.ngay);
    if (tcDate.slice(0, 7) !== period.ky) continue;

    let rawMa = tc.maDoiTac || "";
    let rawTen = tc.tenDoiTac || tc.nguoiNhan || tc.noiDung || "";
    if (!rawMa && rawTen) {
      const m = rawTen.match(/\b(GC-[A-Z0-9-]+)\b/i);
      if (m) rawMa = m[1].toUpperCase();
    }
    const resolved = canonicalizeWorkshop(rawMa, rawTen, partners);
    const bucket = ensureWorkshopBucket(workshopMap, resolved);
    bucket.dsTamUng.push({
      id: tc.id,
      ngay: tcDate,
      soTien: Math.max(0, Number(tc.soTien) || 0),
      hinhThuc: tc.hinhThuc,
      noiDung: tc.noiDung || "",
      maLenhCat: tc.maLenhCat,
      nguoiNhan: tc.nguoiNhan,
    });
  }

  // Hoàn tất thống kê từng xưởng & tổng toàn kỳ
  const workshops: WorkshopPayrollSummary[] = [];
  const globalAllOrderIds = new Set<string>();
  const globalSettledOrderIds = new Set<string>();
  const globalPendingOrderIds = new Set<string>();

  let soXuongPhatSinh = 0;
  let soXuongCoCongNoChot = 0;
  let tongSLDaChot = 0;
  let tongTienMayAo = 0;
  let tongTienMayQuan = 0;
  let tongTienInTheu = 0;
  let tongTienChot = 0;
  let tongTienDuKienChuaChot = 0;
  let tongDaTamUng = 0;
  let tongConPhaiTraNgay10 = 0;
  let tongDongThieuDonGia = 0;

  for (const bucket of workshopMap.values()) {
    bucket.linesDaChot.sort((a, b) =>
      b.ngayVeCongTy.localeCompare(a.ngayVeCongTy) || a.lenhCatId.localeCompare(b.lenhCatId)
    );
    bucket.linesChuaChot.sort((a, b) =>
      b.ngayTaoLenh.localeCompare(a.ngayTaoLenh) || a.lenhCatId.localeCompare(b.lenhCatId)
    );
    bucket.dsTamUng.sort((a, b) => b.ngay.localeCompare(a.ngay));

    const settledIds = new Set<string>();
    const pendingIds = new Set<string>();
    const stageOrderSets: Record<GiaCongStageCategory, Set<string>> = {
      may_ao: new Set<string>(),
      may_quan: new Set<string>(),
      in_theu: new Set<string>(),
    };

    for (const line of bucket.linesDaChot) {
      settledIds.add(line.lenhCatId);
      globalAllOrderIds.add(line.lenhCatId);
      globalSettledOrderIds.add(line.lenhCatId);
      stageOrderSets[line.stageCategory].add(line.lenhCatId);

      const st = bucket.theoCongDoan[line.stageCategory];
      st.soDong += 1;
      st.tongSL += line.soLuong;
      st.tongTien += line.thanhTien;
      bucket.tongSLDaChot += line.soLuong;
      bucket.tongTienChot += line.thanhTien;
      if (line.thieuDonGia) bucket.soDongThieuDonGia += 1;
    }

    for (const line of bucket.linesChuaChot) {
      pendingIds.add(line.lenhCatId);
      globalAllOrderIds.add(line.lenhCatId);
      globalPendingOrderIds.add(line.lenhCatId);
      bucket.tongSLChuaChot += line.soLuong;
      bucket.tongTienDuKienChuaChot += line.thanhTien;
      if (line.thieuDonGia) bucket.soDongThieuDonGia += 1;
    }

    bucket.theoCongDoan.may_ao.soMaLenh = stageOrderSets.may_ao.size;
    bucket.theoCongDoan.may_quan.soMaLenh = stageOrderSets.may_quan.size;
    bucket.theoCongDoan.in_theu.soMaLenh = stageOrderSets.in_theu.size;

    const allIds = new Set<string>([...settledIds, ...pendingIds]);
    bucket.maLenhDaChotIds = Array.from(settledIds);
    bucket.maLenhChuaChotIds = Array.from(pendingIds);
    bucket.soMaLenhDaChot = settledIds.size;
    bucket.soMaLenhChuaChot = pendingIds.size;
    bucket.tongMaLenhTrongThang = allIds.size;

    bucket.daTamUngTrongKy = bucket.dsTamUng.reduce((s, item) => s + item.soTien, 0);
    bucket.conPhaiTraNgay10 = Math.max(0, bucket.tongTienChot - bucket.daTamUngTrongKy);

    if (bucket.tongMaLenhTrongThang > 0 || bucket.daTamUngTrongKy > 0) soXuongPhatSinh += 1;
    if (bucket.tongTienChot > 0) soXuongCoCongNoChot += 1;

    tongSLDaChot += bucket.tongSLDaChot;
    tongTienMayAo += bucket.theoCongDoan.may_ao.tongTien;
    tongTienMayQuan += bucket.theoCongDoan.may_quan.tongTien;
    tongTienInTheu += bucket.theoCongDoan.in_theu.tongTien;
    tongTienChot += bucket.tongTienChot;
    tongTienDuKienChuaChot += bucket.tongTienDuKienChuaChot;
    tongDaTamUng += bucket.daTamUngTrongKy;
    tongConPhaiTraNgay10 += bucket.conPhaiTraNgay10;
    tongDongThieuDonGia += bucket.soDongThieuDonGia;

    workshops.push(bucket);
  }

  workshops.sort(
    (a, b) =>
      b.tongTienChot - a.tongTienChot ||
      b.tongMaLenhTrongThang - a.tongMaLenhTrongThang ||
      b.tongTienDuKienChuaChot - a.tongTienDuKienChuaChot ||
      a.tenXuong.localeCompare(b.tenXuong, "vi")
  );

  return {
    period,
    createdMonthOnly,
    workshops,
    totals: {
      soXuongTrongDanhBa: partners.length,
      soXuongPhatSinh,
      soXuongCoCongNoChot,
      tongMaLenhNhanTrongThang: globalAllOrderIds.size,
      tongMaLenhDaChot: globalSettledOrderIds.size,
      tongMaLenhChuaChot: globalPendingOrderIds.size,
      tongSLDaChot,
      tongTienMayAo,
      tongTienMayQuan,
      tongTienInTheu,
      tongTienChot,
      tongTienDuKienChuaChot,
      tongDaTamUng,
      tongConPhaiTraNgay10,
      tongDongThieuDonGia,
    },
  };
}
