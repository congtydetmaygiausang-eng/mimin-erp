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

export type BrandScope = "polomimin" | "manpj" | "all";

export type OutsourceAuditFlag =
  | "qty_mismatch"
  | "no_kiem_dem"
  | "price_issue"
  | "fallback_date"
  | "duplicate_stage";

export type AdjustmentCategory =
  | "den_loi"
  | "phu_lieu_ship"
  | "cong_sua_thuong"
  | "ton_ky_truoc"
  | "khac";

export const ADJUSTMENT_CATEGORY_LABELS: Record<AdjustmentCategory, string> = {
  den_loi: "Đền lỗi / Hư vải",
  phu_lieu_ship: "Phụ liệu / Ship hộ",
  cong_sua_thuong: "Công sửa / Thưởng gấp",
  ton_ky_truoc: "Chuyển kỳ trước",
  khac: "Điều chỉnh khác",
};

export const STAGE_UNIT_PRICE_BOUNDS: Record<GiaCongStageCategory, { min: number; max: number }> = {
  may_ao: { min: 2000, max: 45000 },
  may_quan: { min: 2000, max: 45000 },
  in_theu: { min: 300, max: 25000 },
};

export const GIA_CONG_STAGE_LABELS: Record<GiaCongStageCategory, string> = {
  may_ao: "May áo",
  may_quan: "May quần",
  in_theu: "In / Thêu",
};

export function normalizeOrderBrand(thuongHieu?: string | null): "Polomimin" | "ManPJ" {
  const norm = String(thuongHieu || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "");
  if (norm === "manpj" || norm === "mpj") return "ManPJ";
  return "Polomimin";
}

export interface GiaCongAdjustmentItem {
  id: string;
  ky: string; // YYYY-MM
  maXuong: string;
  brandScope: "polomimin" | "manpj";
  loai: "cong" | "tru";
  nhom: AdjustmentCategory;
  soTien: number;
  lyDo: string;
  maLenhCat?: string;
  ngay: string; // YYYY-MM-DD
  nguoiTao?: string;
  createdAt: string;
}

export interface SuspectWorkshopExpense {
  id: string;
  ngay: string;
  soTien: number;
  danhMuc: string;
  nguoiNhan?: string;
  noiDung: string;
  maXuong: string;
  tenXuong: string;
}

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
  thuongHieuNormalized: "Polomimin" | "ManPJ";
  coCheManPJ?: "tinh-ho-khong-chi" | "chi-ho-thu-lai";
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
  nguonNgay: "kiem_dem" | "dong_goi" | "nhap_kho" | "cong_doan" | "ngay_cap_nhat" | "ngay_tao";
  daDongGoiNhapKho: boolean;
  duDieuKienChotTrongKy: boolean;
  soLuong: number;
  nguonSL: "kiem_dem" | "cong_doan_dat" | "cong_doan_ht" | "dong_goi" | "lenh_cat_thuc_te" | "lenh_cat_du_kien";
  slCatThucTe: number;
  slDuKien: number;
  slDongGoiNK: number;
  slKiemDemDat: number;
  slLoi: number;
  slPhePham: number;
  coPhieuKiemDem: boolean;
  chenhLechCatVsTinhCong: number;
  chenhLechTinhCongVsDongGoi: number;
  donGia: number;
  thanhTien: number;        // = Math.round(soLuong * donGia)
  thieuDonGia: boolean;
  donGiaBatThuong: boolean;
  ngayFallback: boolean;
  auditFlags: OutsourceAuditFlag[];
  auditNotes: string[];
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
  tongTienChotPolomimin: number;
  tongTienChotManPJ: number;
  tongTienChotManPJTuChi: number;
  tongTienChotManPJChiHo: number;
  soMaLenhDaChotPolomimin: number;
  soMaLenhDaChotManPJ: number;
  // Tiền & số lượng đang làm / chưa đóng gói nhập kho (chưa tính lương kỳ này)
  tongSLChuaChot: number;
  tongTienDuKienChuaChot: number;
  tongTienChuaChotPolomimin: number;
  tongTienChuaChotManPJ: number;
  // Số liệu hãng khác đang bị ẩn khi lọc 1 hãng (Polo hoặc Man PJ) để cảnh báo không bỏ sót
  otherBrandSummary: {
    polomimin: { soMaDaChot: number; tongTienChot: number; soMaChuaChot: number; tongTienChuaChot: number };
    manpj: { soMaDaChot: number; tongTienChot: number; soMaChuaChot: number; tongTienChuaChot: number };
  };
  // Điều chỉnh cộng/trừ kỳ này
  tongCongThem: number;
  tongKhauTru: number;
  tongDieuChinhNet: number; // = tongCongThem - tongKhauTru
  // Tạm ứng / chi trả gia công trong kỳ
  daTamUngTrongKy: number;
  conPhaiTraNgay10: number;
  soDuChuyenKySau: number;
  // Cảnh báo dữ liệu & kiểm toán
  soDongThieuDonGia: number;
  thieuSTK: boolean;
  auditIssueCount: number;
  // Chi tiết dòng
  linesDaChot: GiaCongOrderLineItem[];
  linesChuaChot: GiaCongOrderLineItem[];
  dsTamUng: GiaCongTamUngItem[];
  dsDieuChinh: GiaCongAdjustmentItem[];
  dsChiNghiTamUng: SuspectWorkshopExpense[];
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
  tongTienChotPolomimin: number;
  tongTienChotManPJ: number;
  tongCongThem: number;
  tongKhauTru: number;
  tongDieuChinhNet: number;
  tongTienDuKienChuaChot: number;
  tongDaTamUng: number;
  tongConPhaiTraNgay10: number;
  tongConPhaiTraNgay10Polomimin: number;
  tongDongThieuDonGia: number;
}

export interface ManPjPeriodSummary {
  soXuong: number;
  soMaLenhDaChot: number;
  soMaLenhChuaChot: number;
  tongTienChot: number;
  tongTienTuChi: number;
  tongTienChiHo: number;
  tongTienChuaChot: number;
}

export interface OutsourceAuditSummary {
  qtyMismatchCount: number;
  noKiemDemCount: number;
  priceIssueCount: number;
  fallbackDateCount: number;
  duplicateStageCount: number;
  missingBankWorkshopCount: number;
  suspectThuChiCount: number;
  totalAlerts: number;
}

export interface MonthlyOutsourceReconciliationResult {
  period: PayrollPeriodInfo;
  brandScope: BrandScope;
  createdMonthOnly: boolean;
  workshops: WorkshopPayrollSummary[];
  totals: MonthlyOutsourceTotals;
  manPjSummary: ManPjPeriodSummary;
  auditSummary: OutsourceAuditSummary;
}

export interface BuildReconciliationOptions {
  ky: string;
  orders: LenhCat[];
  partners: DoiTacGiaCong[];
  kiemDemRecords?: KiemDemRecord[];
  thuChiList?: ThuChiTamUngInput[];
  adjustments?: GiaCongAdjustmentItem[];
  brandScope?: BrandScope;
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

function isQuanOnlyOrder(loaiSP?: string): boolean {
  const s = normalizeSearchText(loaiSP || "");
  return s === "quan" || (s.includes("quan") && !isBoOrder(loaiSP));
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

  if (isQuanOnlyOrder(loaiSP) && (id === "may" || name === "may")) {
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
    return name.includes("quan") || isQuanOnlyOrder(loaiSP) ? "may_quan" : "may_ao";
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
  const escaped = phrase.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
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
  if (strippedPartner && matchesPhraseBoundary(normTen, strippedPartner)) return true;
  const contact = normalizeSearchText(partner.nguoiLienHe || "");
  if (contact && contact.length >= 4 && matchesPhraseBoundary(normTen, contact)) return true;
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
    tongTienChotPolomimin: 0,
    tongTienChotManPJ: 0,
    tongTienChotManPJTuChi: 0,
    tongTienChotManPJChiHo: 0,
    soMaLenhDaChotPolomimin: 0,
    soMaLenhDaChotManPJ: 0,
    tongSLChuaChot: 0,
    tongTienDuKienChuaChot: 0,
    tongTienChuaChotPolomimin: 0,
    tongTienChuaChotManPJ: 0,
    otherBrandSummary: {
      polomimin: { soMaDaChot: 0, tongTienChot: 0, soMaChuaChot: 0, tongTienChuaChot: 0 },
      manpj: { soMaDaChot: 0, tongTienChot: 0, soMaChuaChot: 0, tongTienChuaChot: 0 },
    },
    tongCongThem: 0,
    tongKhauTru: 0,
    tongDieuChinhNet: 0,
    daTamUngTrongKy: 0,
    conPhaiTraNgay10: 0,
    soDuChuyenKySau: 0,
    soDongThieuDonGia: 0,
    thieuSTK: !String(p?.soTaiKhoan || "").trim(),
    auditIssueCount: 0,
    linesDaChot: [],
    linesChuaChot: [],
    dsTamUng: [],
    dsDieuChinh: [],
    dsChiNghiTamUng: [],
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
  const brandScope: BrandScope = options.brandScope ?? "polomimin";
  const createdMonthOnly = Boolean(options.createdMonthOnly);
  const includeCurrentMonthCarryover = options.includeCurrentMonthCarryoverInProgress ?? true;
  const isViewingCurrentMonth = period.ky === getCurrentMonthKy();
  const kiemDemRecords = options.kiemDemRecords || [];
  const thuChiList = options.thuChiList || [];
  const adjustments = options.adjustments || [];
  const partners = options.partners || [];

  // Chỉ mục kiểm đếm hợp lệ theo (lenhCatId, congDoan)
  const kiemDemMap = new Map<string, { tongDat: number; tongLoi: number; lastDate: string }>();
  for (const rec of kiemDemRecords) {
    if (rec.trangThai === "da_huy") continue;
    const mapKey = `${rec.lenhCatId}::${rec.congDoan}`;
    const prev = kiemDemMap.get(mapKey) || { tongDat: 0, tongLoi: 0, lastDate: "" };
    const recDate = toIsoDateOnly(rec.ngayGiaoThucTe);
    kiemDemMap.set(mapKey, {
      tongDat: prev.tongDat + Math.max(0, Number(rec.slDat) || 0),
      tongLoi: prev.tongLoi + Math.max(0, Number(rec.slLoi) || 0),
      lastDate: recDate > prev.lastDate ? recDate : prev.lastDate,
    });
  }

  // Tập mã lệnh Man PJ để tách tạm ứng chính xác theo thương hiệu
  const manPjOrderIds = new Set<string>();
  for (const lc of options.orders) {
    if (normalizeOrderBrand(lc.thuongHieu) === "ManPJ") {
      manPjOrderIds.add(String(lc.id || "").trim().toUpperCase());
    }
  }

  // Theo dõi riêng tổng hợp Man PJ trong kỳ (luôn tính dù đang ở chế độ lọc Polomimin)
  const manPjWorkshops = new Set<string>();
  const manPjSettledOrders = new Set<string>();
  const manPjPendingOrders = new Set<string>();
  let manPjTienChot = 0;
  let manPjTienTuChi = 0;
  let manPjTienChiHo = 0;
  let manPjTienChuaChot = 0;

  // Theo dõi hãng bị loại bởi brandScope cho từng xưởng để cảnh báo nếu người dùng đang lọc 1 hãng
  const hiddenByBrandMap = new Map<
    string,
    {
      poloSettledIds: Set<string>;
      poloPendingIds: Set<string>;
      poloSettledAmt: number;
      poloPendingAmt: number;
      manPjSettledIds: Set<string>;
      manPjPendingIds: Set<string>;
      manPjSettledAmt: number;
      manPjPendingAmt: number;
    }
  >();
  const getHiddenBrandTracker = (maXuong: string) => {
    let entry = hiddenByBrandMap.get(maXuong);
    if (!entry) {
      entry = {
        poloSettledIds: new Set<string>(),
        poloPendingIds: new Set<string>(),
        poloSettledAmt: 0,
        poloPendingAmt: 0,
        manPjSettledIds: new Set<string>(),
        manPjPendingIds: new Set<string>(),
        manPjSettledAmt: 0,
        manPjPendingAmt: 0,
      };
      hiddenByBrandMap.set(maXuong, entry);
    }
    return entry;
  };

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
    const thuongHieuNormalized = normalizeOrderBrand(lc.thuongHieu);
    const coCheManPJ: "tinh-ho-khong-chi" | "chi-ho-thu-lai" | undefined =
      thuongHieuNormalized === "ManPJ"
        ? lc.coCheManPJ === "chi-ho-thu-lai"
          ? "chi-ho-thu-lai"
          : "tinh-ho-khong-chi"
        : undefined;
    const khachHang = String(lc.khachHang || "").trim() || undefined;
    const ngayCapNhat = toIsoDateOnly(
      (lc as { ngayCapNhat?: string; updatedAt?: string }).ngayCapNhat ||
      (lc as { ngayCapNhat?: string; updatedAt?: string }).updatedAt
    );

    const dsMauCutSum = Array.isArray(lc.dsMau)
      ? lc.dsMau.reduce((s, m) => s + Math.max(0, Number(m?.slThucTe) || 0), 0)
      : 0;
    const slCatThucTe =
      Math.max(0, Number(lc.tongSLThucTe) || 0) > 0
        ? Math.max(0, Number(lc.tongSLThucTe) || 0)
        : dsMauCutSum;
    const slDuKien = Math.max(0, Number(lc.tongSL) || 0);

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
        nguonNgay = "ngay_cap_nhat";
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
      const slKiemDemDat = kdInfo?.tongDat || 0;
      const coPhieuKiemDem = Boolean(kdInfo && kdInfo.tongDat > 0);

      if (coPhieuKiemDem) {
        soLuong = slKiemDemDat;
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
      } else if (slCatThucTe > 0) {
        soLuong = slCatThucTe;
        nguonSL = "lenh_cat_thuc_te";
      } else {
        soLuong = slDuKien;
        nguonSL = "lenh_cat_du_kien";
      }

      // LUÔN tính từ Đơn giá × SL (không dùng cd.thanhTien vì nhiều lệnh trên DB lưu = 0)
      const donGia = Math.max(0, Number(cd.donGia) || 0);
      const thanhTien = Math.round(soLuong * donGia);
      const thieuDonGia = donGia <= 0 && soLuong > 0;

      // Luôn cập nhật thống kê tách riêng Man PJ dù đang ở chế độ lọc nào
      if (thuongHieuNormalized === "ManPJ") {
        manPjWorkshops.add(resolved.maXuong);
        if (isSettledInPeriod) {
          manPjSettledOrders.add(lc.id);
          manPjTienChot += thanhTien;
          if (coCheManPJ === "chi-ho-thu-lai") {
            manPjTienChiHo += thanhTien;
          } else {
            manPjTienTuChi += thanhTien;
          }
        } else {
          manPjPendingOrders.add(lc.id);
          manPjTienChuaChot += thanhTien;
        }
      }

      // Lọc theo phạm vi thương hiệu đang xem & ghi nhận phần hãng bị ẩn cho từng xưởng
      if (brandScope === "polomimin" && thuongHieuNormalized === "ManPJ") {
        const tr = getHiddenBrandTracker(resolved.maXuong);
        if (isSettledInPeriod) {
          tr.manPjSettledIds.add(lc.id);
          tr.manPjSettledAmt += thanhTien;
        } else {
          tr.manPjPendingIds.add(lc.id);
          tr.manPjPendingAmt += thanhTien;
        }
        continue;
      }
      if (brandScope === "manpj" && thuongHieuNormalized !== "ManPJ") {
        const tr = getHiddenBrandTracker(resolved.maXuong);
        if (isSettledInPeriod) {
          tr.poloSettledIds.add(lc.id);
          tr.poloSettledAmt += thanhTien;
        } else {
          tr.poloPendingIds.add(lc.id);
          tr.poloPendingAmt += thanhTien;
        }
        continue;
      }

      const slLoi = Math.max(kdInfo?.tongLoi || 0, Math.max(0, Number(cd.soLuongLoi) || 0));
      const slPhePham = Math.max(0, Number(cd.soLuongPhePham) || 0);
      const chenhLechCatVsTinhCong = slCatThucTe > 0 ? soLuong - slCatThucTe : 0;
      const chenhLechTinhCongVsDongGoi =
        isSettledInPeriod && dongGoiQty > 0 ? soLuong - dongGoiQty : 0;

      const bounds = STAGE_UNIT_PRICE_BOUNDS[stageCategory];
      const donGiaBatThuong = donGia > 0 && (donGia < bounds.min || donGia > bounds.max);
      const ngayFallback =
        isSettledInPeriod &&
        (nguonNgay === "ngay_cap_nhat" || nguonNgay === "cong_doan" || nguonNgay === "ngay_tao");

      const auditFlags: OutsourceAuditFlag[] = [];
      const auditNotes: string[] = [];

      if (
        (slCatThucTe > 0 && soLuong !== slCatThucTe) ||
        (isSettledInPeriod && dongGoiQty > 0 && soLuong !== dongGoiQty) ||
        slLoi > 0 ||
        slPhePham > 0
      ) {
        auditFlags.push("qty_mismatch");
        const parts: string[] = [];
        if (slCatThucTe > 0 && soLuong !== slCatThucTe) {
          parts.push(`Cắt ${slCatThucTe} ≠ Tính công ${soLuong}`);
        }
        if (isSettledInPeriod && dongGoiQty > 0 && soLuong !== dongGoiQty) {
          parts.push(`Tính công ${soLuong} ≠ Đóng gói ${dongGoiQty}`);
        }
        if (slLoi > 0) parts.push(`Lỗi ${slLoi} sp`);
        if (slPhePham > 0) parts.push(`Phế phẩm ${slPhePham} sp`);
        auditNotes.push(parts.join(" · "));
      }

      if (!coPhieuKiemDem && (nguonSL === "lenh_cat_du_kien" || nguonSL === "lenh_cat_thuc_te")) {
        auditFlags.push("no_kiem_dem");
        auditNotes.push(
          nguonSL === "lenh_cat_du_kien"
            ? "Chưa có phiếu kiểm đếm (đang lấy SL dự kiến)"
            : "Chưa có phiếu kiểm đếm (đang lấy SL cắt thực tế)"
        );
      }

      if (thieuDonGia) {
        auditFlags.push("price_issue");
        auditNotes.push("Thiếu đơn giá (0 đ)");
      } else if (donGiaBatThuong) {
        auditFlags.push("price_issue");
        auditNotes.push(
          `Đơn giá ${donGia.toLocaleString("vi-VN")} đ bất thường (ngưỡng ${bounds.min.toLocaleString("vi-VN")}–${bounds.max.toLocaleString("vi-VN")} đ)`
        );
      }

      if (ngayFallback) {
        auditFlags.push("fallback_date");
        const dateSourceText =
          nguonNgay === "ngay_cap_nhat"
            ? "ngày cập nhật"
            : nguonNgay === "cong_doan"
              ? "ngày HT công đoạn"
              : "ngày tạo lệnh";
        auditNotes.push(`Thiếu ngày đóng gói chuẩn (đang dùng ${dateSourceText})`);
      }

      const line: GiaCongOrderLineItem = {
        key: `${lc.id}::${stageCategory}::${cd.id || idx}::${resolved.maXuong}`,
        lenhCatId: lc.id,
        maSP: lc.maSP || lc.id,
        tenSP: lc.tenSP || "",
        loaiSP: lc.loaiSP || "",
        hinhAnh,
        thuongHieu,
        thuongHieuNormalized,
        coCheManPJ,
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
        slCatThucTe,
        slDuKien,
        slDongGoiNK: dongGoiQty,
        slKiemDemDat,
        slLoi,
        slPhePham,
        coPhieuKiemDem,
        chenhLechCatVsTinhCong,
        chenhLechTinhCongVsDongGoi,
        donGia,
        thanhTien,
        thieuDonGia,
        donGiaBatThuong,
        ngayFallback,
        auditFlags,
        auditNotes,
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

  // Cộng tạm ứng / chi trả gia công & phát hiện phiếu chi khác nghi là tạm ứng xưởng
  let polomiminAdvanceTotal = 0;
  for (const tc of thuChiList) {
    if (tc.loai !== "chi") continue;
    const tcDate = toIsoDateOnly(tc.ngay);
    if (tcDate.slice(0, 7) !== period.ky) continue;

    let rawMa = tc.maDoiTac || "";
    let rawTen = tc.tenDoiTac || tc.nguoiNhan || tc.noiDung || "";
    if (!rawMa && rawTen) {
      const m = rawTen.match(/\b(GC-[A-Z0-9-]+)\b/i);
      if (m) rawMa = m[1].toUpperCase();
    }

    if (isGiaCongAdvance(tc)) {
      const maLcUpper = String(tc.maLenhCat || "").trim().toUpperCase();
      const normContent = normalizeSearchText(`${tc.noiDung || ""} ${tc.nguoiNhan || ""}`);
      const isManPjAdvance =
        (maLcUpper && manPjOrderIds.has(maLcUpper)) ||
        normContent.includes("man pj") ||
        normContent.includes("manpj");

      if (!isManPjAdvance) {
        polomiminAdvanceTotal += Math.max(0, Number(tc.soTien) || 0);
      }

      if (brandScope === "polomimin" && isManPjAdvance) continue;
      if (brandScope === "manpj" && !isManPjAdvance) continue;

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
    } else if (tc.danhMuc !== "tam_ung") {
      // Phát hiện phiếu chi ở danh mục khác (VD: "khac") nhưng có nhắc đúng tên/mã xưởng trong danh bạ.
      // Bỏ qua các danh mục chi phí vận hành nội bộ rõ ràng trừ khi có ghi tường minh mã GC-*.
      const INTERNAL_EXPENSE_CATEGORIES = new Set([
        "an_uong",
        "dien_nuoc",
        "mat_bang",
        "vat_dung",
        "sua_chua",
        "tiep_khach",
      ]);
      const rawHay = `${tc.maDoiTac || ""} ${tc.nguoiNhan || ""} ${tc.noiDung || ""}`;
      const hasExplicitGcCode = /\bgc-[a-z0-9-]+\b/i.test(rawHay);
      if (!hasExplicitGcCode && INTERNAL_EXPENSE_CATEGORIES.has(tc.danhMuc)) {
        continue;
      }
      const resolved = canonicalizeWorkshop(rawMa, rawTen, partners);
      if (!resolved.isCustomWorkshop && resolved.partner) {
        const normHay = normalizeSearchText(rawHay);
        if (hasExplicitGcCode || partnerNameMatches(resolved.partner, normHay)) {
          const bucket = ensureWorkshopBucket(workshopMap, resolved);
          bucket.dsChiNghiTamUng.push({
            id: tc.id,
            ngay: tcDate,
            soTien: Math.max(0, Number(tc.soTien) || 0),
            danhMuc: tc.danhMuc,
            nguoiNhan: tc.nguoiNhan,
            noiDung: tc.noiDung || "",
            maXuong: resolved.maXuong,
            tenXuong: resolved.tenXuong,
          });
        }
      }
    }
  }

  // Áp dụng các khoản Điều chỉnh công nợ (+/-) trong kỳ theo (ky, maXuong, brandScope)
  let polomiminAdjNetTotal = 0;
  for (const adj of adjustments) {
    if (adj.ky !== period.ky) continue;
    const signed = adj.loai === "cong" ? Math.max(0, Number(adj.soTien) || 0) : -Math.max(0, Number(adj.soTien) || 0);
    if (adj.brandScope === "polomimin") {
      polomiminAdjNetTotal += signed;
    }
    if (brandScope !== "all" && adj.brandScope !== brandScope) continue;
    const resolved = canonicalizeWorkshop(adj.maXuong, "", partners);
    const bucket = ensureWorkshopBucket(workshopMap, resolved);
    bucket.dsDieuChinh.push(adj);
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
  let tongTienChotPolomimin = 0;
  let tongTienChotManPJ = 0;
  let tongCongThem = 0;
  let tongKhauTru = 0;
  let tongDieuChinhNet = 0;
  let tongTienDuKienChuaChot = 0;
  let tongDaTamUng = 0;
  let tongConPhaiTraNgay10 = 0;
  let tongDongThieuDonGia = 0;

  let qtyMismatchCount = 0;
  let noKiemDemCount = 0;
  let priceIssueCount = 0;
  let fallbackDateCount = 0;
  let duplicateStageCount = 0;
  let missingBankWorkshopCount = 0;
  let suspectThuChiCount = 0;

  const markDuplicateStages = (lines: GiaCongOrderLineItem[]) => {
    const counts = new Map<string, number>();
    for (const line of lines) {
      const k = `${line.lenhCatId}::${line.stageCategory}`;
      counts.set(k, (counts.get(k) || 0) + 1);
    }
    for (const line of lines) {
      const k = `${line.lenhCatId}::${line.stageCategory}`;
      if ((counts.get(k) || 0) > 1 && !line.auditFlags.includes("duplicate_stage")) {
        line.auditFlags.push("duplicate_stage");
        line.auditNotes.push("Lệnh bị gán trùng công đoạn trên cùng xưởng");
      }
    }
  };

  for (const bucket of workshopMap.values()) {
    markDuplicateStages(bucket.linesDaChot);
    markDuplicateStages(bucket.linesChuaChot);

    bucket.linesDaChot.sort((a, b) =>
      b.ngayVeCongTy.localeCompare(a.ngayVeCongTy) || a.lenhCatId.localeCompare(b.lenhCatId)
    );
    bucket.linesChuaChot.sort((a, b) =>
      b.ngayTaoLenh.localeCompare(a.ngayTaoLenh) || a.lenhCatId.localeCompare(b.lenhCatId)
    );
    bucket.dsTamUng.sort((a, b) => b.ngay.localeCompare(a.ngay));
    bucket.dsDieuChinh.sort((a, b) => b.ngay.localeCompare(a.ngay) || b.createdAt.localeCompare(a.createdAt));
    bucket.dsChiNghiTamUng.sort((a, b) => b.ngay.localeCompare(a.ngay));

    const settledIds = new Set<string>();
    const settledPoloIds = new Set<string>();
    const settledManPjIds = new Set<string>();
    const pendingIds = new Set<string>();
    const stageOrderSets: Record<GiaCongStageCategory, Set<string>> = {
      may_ao: new Set<string>(),
      may_quan: new Set<string>(),
      in_theu: new Set<string>(),
    };

    const tallyAuditFlags = (line: GiaCongOrderLineItem) => {
      if (line.auditFlags.length > 0) bucket.auditIssueCount += 1;
      if (line.auditFlags.includes("qty_mismatch")) qtyMismatchCount += 1;
      if (line.auditFlags.includes("no_kiem_dem")) noKiemDemCount += 1;
      if (line.auditFlags.includes("price_issue")) priceIssueCount += 1;
      if (line.auditFlags.includes("fallback_date")) fallbackDateCount += 1;
      if (line.auditFlags.includes("duplicate_stage")) duplicateStageCount += 1;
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
      if (line.thuongHieuNormalized === "ManPJ") {
        settledManPjIds.add(line.lenhCatId);
        bucket.tongTienChotManPJ += line.thanhTien;
        if (line.coCheManPJ === "chi-ho-thu-lai") bucket.tongTienChotManPJChiHo += line.thanhTien;
        else bucket.tongTienChotManPJTuChi += line.thanhTien;
        tongTienChotManPJ += line.thanhTien;
      } else {
        settledPoloIds.add(line.lenhCatId);
        bucket.tongTienChotPolomimin += line.thanhTien;
        tongTienChotPolomimin += line.thanhTien;
      }
      if (line.thieuDonGia) bucket.soDongThieuDonGia += 1;
      tallyAuditFlags(line);
    }

    for (const line of bucket.linesChuaChot) {
      pendingIds.add(line.lenhCatId);
      globalAllOrderIds.add(line.lenhCatId);
      globalPendingOrderIds.add(line.lenhCatId);
      bucket.tongSLChuaChot += line.soLuong;
      bucket.tongTienDuKienChuaChot += line.thanhTien;
      if (line.thuongHieuNormalized === "ManPJ") bucket.tongTienChuaChotManPJ += line.thanhTien;
      else bucket.tongTienChuaChotPolomimin += line.thanhTien;
      if (line.thieuDonGia) bucket.soDongThieuDonGia += 1;
      tallyAuditFlags(line);
    }

    bucket.soMaLenhDaChotPolomimin = settledPoloIds.size;
    bucket.soMaLenhDaChotManPJ = settledManPjIds.size;
    const hiddenTr = hiddenByBrandMap.get(bucket.maXuong);
    if (hiddenTr) {
      bucket.otherBrandSummary = {
        polomimin: {
          soMaDaChot: hiddenTr.poloSettledIds.size,
          tongTienChot: hiddenTr.poloSettledAmt,
          soMaChuaChot: hiddenTr.poloPendingIds.size,
          tongTienChuaChot: hiddenTr.poloPendingAmt,
        },
        manpj: {
          soMaDaChot: hiddenTr.manPjSettledIds.size,
          tongTienChot: hiddenTr.manPjSettledAmt,
          soMaChuaChot: hiddenTr.manPjPendingIds.size,
          tongTienChuaChot: hiddenTr.manPjPendingAmt,
        },
      };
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

    bucket.tongCongThem = bucket.dsDieuChinh
      .filter((a) => a.loai === "cong")
      .reduce((s, a) => s + Math.max(0, Number(a.soTien) || 0), 0);
    bucket.tongKhauTru = bucket.dsDieuChinh
      .filter((a) => a.loai === "tru")
      .reduce((s, a) => s + Math.max(0, Number(a.soTien) || 0), 0);
    bucket.tongDieuChinhNet = bucket.tongCongThem - bucket.tongKhauTru;

    bucket.daTamUngTrongKy = bucket.dsTamUng.reduce((s, item) => s + item.soTien, 0);
    const netPayable = bucket.tongTienChot + bucket.tongDieuChinhNet - bucket.daTamUngTrongKy;
    bucket.conPhaiTraNgay10 = Math.max(0, netPayable);
    bucket.soDuChuyenKySau = Math.max(0, -netPayable);

    const hasActivity =
      bucket.tongMaLenhTrongThang > 0 ||
      bucket.daTamUngTrongKy > 0 ||
      bucket.dsDieuChinh.length > 0;
    if (hasActivity) soXuongPhatSinh += 1;
    if (bucket.tongTienChot > 0 || bucket.conPhaiTraNgay10 > 0) soXuongCoCongNoChot += 1;

    if (bucket.conPhaiTraNgay10 > 0 && bucket.thieuSTK) {
      missingBankWorkshopCount += 1;
    }
    suspectThuChiCount += bucket.dsChiNghiTamUng.length;

    tongSLDaChot += bucket.tongSLDaChot;
    tongTienMayAo += bucket.theoCongDoan.may_ao.tongTien;
    tongTienMayQuan += bucket.theoCongDoan.may_quan.tongTien;
    tongTienInTheu += bucket.theoCongDoan.in_theu.tongTien;
    tongTienChot += bucket.tongTienChot;
    tongCongThem += bucket.tongCongThem;
    tongKhauTru += bucket.tongKhauTru;
    tongDieuChinhNet += bucket.tongDieuChinhNet;
    tongTienDuKienChuaChot += bucket.tongTienDuKienChuaChot;
    tongDaTamUng += bucket.daTamUngTrongKy;
    tongConPhaiTraNgay10 += bucket.conPhaiTraNgay10;
    tongDongThieuDonGia += bucket.soDongThieuDonGia;

    workshops.push(bucket);
  }

  workshops.sort(
    (a, b) =>
      b.conPhaiTraNgay10 - a.conPhaiTraNgay10 ||
      b.tongTienChot - a.tongTienChot ||
      b.tongMaLenhTrongThang - a.tongMaLenhTrongThang ||
      b.tongTienDuKienChuaChot - a.tongTienDuKienChuaChot ||
      a.tenXuong.localeCompare(b.tenXuong, "vi")
  );

  const tongConPhaiTraNgay10Polomimin =
    brandScope === "polomimin"
      ? tongConPhaiTraNgay10
      : brandScope === "manpj"
        ? 0
        : Math.max(0, tongTienChotPolomimin + polomiminAdjNetTotal - polomiminAdvanceTotal);

  const totalAlerts =
    qtyMismatchCount +
    noKiemDemCount +
    priceIssueCount +
    fallbackDateCount +
    duplicateStageCount +
    missingBankWorkshopCount +
    suspectThuChiCount;

  return {
    period,
    brandScope,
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
      tongTienChotPolomimin,
      tongTienChotManPJ,
      tongCongThem,
      tongKhauTru,
      tongDieuChinhNet,
      tongTienDuKienChuaChot,
      tongDaTamUng,
      tongConPhaiTraNgay10,
      tongConPhaiTraNgay10Polomimin,
      tongDongThieuDonGia,
    },
    manPjSummary: {
      soXuong: manPjWorkshops.size,
      soMaLenhDaChot: manPjSettledOrders.size,
      soMaLenhChuaChot: manPjPendingOrders.size,
      tongTienChot: manPjTienChot,
      tongTienTuChi: manPjTienTuChi,
      tongTienChiHo: manPjTienChiHo,
      tongTienChuaChot: manPjTienChuaChot,
    },
    auditSummary: {
      qtyMismatchCount,
      noKiemDemCount,
      priceIssueCount,
      fallbackDateCount,
      duplicateStageCount,
      missingBankWorkshopCount,
      suspectThuChiCount,
      totalAlerts,
    },
  };
}
