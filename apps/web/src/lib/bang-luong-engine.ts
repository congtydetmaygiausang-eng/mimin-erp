/**
 * Bảng lương tự động Engine (2026-08-03 - Cập nhật)
 * Tính lương cho 17 NV mới từ Excel:
 * - Lương sản phẩm: SL đạt × đơn giá (theo NV)
 * - Phạt lỗi: 30% đơn giá / sp lỗi
 * - Thưởng vượt: 20% đơn giá / sp vượt
 * - Phạt trễ hạn: 50K / task trễ
 * - Lương theo ngày công (admin/kế toán/kho/content...): lương tháng × (ngày công thực tế / 28), không giới hạn trần, nghỉ phép = 0 công
 */

import { REAL_NHAN_VIEN, REAL_DON_GIA } from "./real-workflow-data";
import { KH_SI_FULL } from "./master-data-full";
import {
  CHUAN_NGAY_CONG_THANG,
  CHUAN_GIO_LAM_MOI_NGAY,
  TONG_GIO_CHUAN_THANG,
  getHeSoTangCa,
  tinhDonGiaGio,
  tinhTienTangCa,
  tinhLuongTheoNgayCong,
  tinhPhanTramNgayCong,
  tongHopChamCong,
  tinhBuCongChuNhatNghi,
  type ChamCongRecord,
} from "./cham-cong";
import { normalizeThuChiDateIso, type GiaoDichThuChi } from "./data/thu-chi";
import type { BaoCaoCongViecRecord } from "./bao-cao-cong-viec-utils";
import {
  formatEmployeePieceRateSummary,
  hasDetailedPieceRates,
  isGapXepOrUiPosition,
  normalizeIsoDateOnly,
  parseEmployeePieceRateConfig,
  tinhLuongSanPhamTuBaoCao,
  type PieceRateSalaryLine,
} from "./piece-rate-pricing";

/**
 * Helper so khớp nhân viên giữa Bảng Lương và phiếu Thu Chi nội bộ (Tạm ứng)
 * Hỗ trợ khớp chính xác theo:
 * 1. Mã đối tác (maDoiTac) hoặc mã NV trong người nhận (nguoiNhan)
 * 2. Họ tên đầy đủ (có dấu/không dấu)
 * 3. Nội dung cụ thể chỉ đích danh nhân viên
 * Tuyệt đối không gán nhầm khi phiếu đã có mã nhân viên khác, hoặc từ đồng âm (như "chi phí", "lệ phí", "quản lý"...)
 */
export function matchNhanVienThuChi(
  nv: { ma: string; ten: string },
  nguoiNhanText?: string,
  noiDungText?: string,
  maDoiTac?: string,
  tenDoiTac?: string,
  loaiTamUng?: string,
  options?: { allowExactUniqueFirstName?: boolean }
): boolean {
  // Loại trừ phiếu tạm ứng gia công ngoài (không tính vào lương nhân sự nội bộ)
  if (
    loaiTamUng === "gia_cong" ||
    (maDoiTac && maDoiTac.toUpperCase().startsWith("GC-")) ||
    (nguoiNhanText && (nguoiNhanText.toUpperCase().startsWith("GC-") || /xưởng/i.test(nguoiNhanText)))
  ) {
    return false;
  }

  const targetMa = nv.ma.trim().toUpperCase().replace(/-/g, "");
  const targetTen = nv.ten.trim().toLowerCase();

  const removeAccents = (str: string) =>
    str.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D");

  const targetTenNo = removeAccents(targetTen);
  const tenParts = nv.ten.trim().split(/\s+/).filter(Boolean);
  const lastNameTwo =
    tenParts.length >= 2 ? `${tenParts[tenParts.length - 2]} ${tenParts[tenParts.length - 1]}`.toLowerCase() : "";
  const lastNameTwoNo = lastNameTwo ? removeAccents(lastNameTwo) : "";
  const firstName = tenParts.length >= 1 ? tenParts[tenParts.length - 1].toLowerCase() : "";
  const firstNameNo = firstName ? removeAccents(firstName) : "";

  const cleanAccountingNoise = (s: string) =>
    s
      .toLowerCase()
      .replace(/(chi|học|lệ|viện|kinh|cước)\s+phí|phí\s+(ship|xe|vận\s+chuyển|phát\s+sinh|khác)/g, " ")
      .replace(/quản\s+lý|xử\s+lý|hợp\s+lý|đại\s+lý/g, " ")
      .replace(/thu\s+chi|chi\s+tiêu|chi\s+trả|chi\s+lương|chi\s+tạm\s+ứng/g, " ")
      .replace(/của\s+nhân\s+sự|nhân\s+sự/g, " ")
      .trim();

  const matchesShortNameInText = (rawText: string, allowUniqueBareFirstName: boolean): boolean => {
    const low = rawText.trim().toLowerCase();
    const no = removeAccents(low);
    if (!low) return false;
    if (low.includes(targetTen) || no.includes(targetTenNo)) return true;

    const cleaned = cleanAccountingNoise(rawText);
    const cleanedNo = removeAccents(cleaned);

    if (lastNameTwo) {
      if (cleaned.includes(lastNameTwo) || cleanedNo.includes(lastNameTwoNo)) {
        return true;
      }
    }
    if (firstName) {
      const titleRegex = new RegExp(
        `(^|[^a-zA-Z0-9À-ỹ])(anh|chị|chi|em|bạn|cô|chú)\\s+${firstName}([^a-zA-Z0-9À-ỹ]|$)`,
        "i"
      );
      const titleRegexNo = new RegExp(
        `(^|[^a-zA-Z0-9])(anh|chi|em|ban|co|chu)\\s+${firstNameNo}([^a-zA-Z0-9]|$)`,
        "i"
      );
      if (titleRegex.test(cleaned) || titleRegexNo.test(cleanedNo)) {
        return true;
      }
      if (
        allowUniqueBareFirstName &&
        options?.allowExactUniqueFirstName &&
        (cleaned === firstName || cleanedNo === firstNameNo)
      ) {
        return true;
      }
    }
    return false;
  };

  // 1. Kiểm tra mã đối tác trực tiếp (ưu tiên số 1)
  if (maDoiTac) {
    const dtMa = maDoiTac.trim().toUpperCase().replace(/-/g, "");
    if (dtMa.startsWith("NV")) {
      return dtMa === targetMa;
    }
  }

  // 2. Kiểm tra thông tin người nhận (nguoiNhanText) — hỗ trợ cả tên đầy đủ, 2 từ cuối (Quốc Vĩ) & anh/chị + tên
  const nguoiNhan = (nguoiNhanText || "").trim();
  if (nguoiNhan) {
    const matchMaNV = nguoiNhan.match(/\b(NV-?\d+)\b/i);
    if (matchMaNV) {
      const foundMa = matchMaNV[1].toUpperCase().replace(/-/g, "");
      return foundMa === targetMa;
    }
    if (matchesShortNameInText(nguoiNhan, true)) {
      return true;
    }
  }

  // 3. So khớp họ tên đối tác trực tiếp (tenDoiTac)
  if (tenDoiTac && matchesShortNameInText(tenDoiTac, true)) {
    return true;
  }

  // 4. Nếu phiếu đã có người nhận ghi rõ tên nhân sự khác thì không match vào nội dung nữa
  if (nguoiNhan && nguoiNhan !== "null" && nguoiNhan !== "Chưa xác định") {
    return false;
  }

  // 5. Kiểm tra nội dung (noiDungText) khi chưa xác định người nhận
  const noiDung = (noiDungText || "").trim();
  if (!noiDung) return false;

  const maRegex = new RegExp(`(^|[^a-zA-Z0-9])${nv.ma.replace(/-/g, "-?")}([^a-zA-Z0-9]|$)`, "i");
  if (maRegex.test(noiDung)) return true;

  return matchesShortNameInText(noiDung, false);
}

export interface BangLuongNV {
  maNV: string;
  tenNV: string;
  boPhan: string;          // Cắt / Gấp xếp / Ủi / Khuy nút / Content / Kho / ...
  chucVu?: string;         // Gấp Xếp / Nhân viên Ủi / ...
  donGia: number;          // đ/sp (0 nếu lương cứng; bình quân thực tế nếu có nhiều mức giá)
  donGiaHienThi?: string;  // Chuỗi mô tả bảng giá SP theo từng loại (nếu có)
  donVi: string;            // cái/sp
  luongCung: number;        // Lương cơ bản tháng (mức chuẩn 28 công)
  isLuongSP: boolean;      // true = lương sản phẩm, false = lương theo ngày công
  isLuongSanPhamTuBaoCao?: boolean;
  pieceRateStartDate?: string;
  ngayCongLuongThangTruocSP?: number;
  tienLuongThangTruocSP?: number;
  tienLuongSP?: number;
  chiTietLuongSP?: PieceRateSalaryLine[];
  soBaoCaoCongViec?: number;
  soBaoCaoDaDuyet?: number;
  ngayCongThucTe: number;  // Số công thực tế đi làm (đi-làm/đi-trễ=1, nửa-ngày=0.5, CN làm=1)
  ngayChuNhatNghi: number; // Số ngày Chủ Nhật nghỉ cách tuần được tính bù hưởng lương
  ngayCongHuongLuong: number; // Tổng số công tính lương = ngayCongThucTe + ngayPhep + ngayChuNhatNghi
  ngayCongChuan: number;   // Chuẩn 28 ngày công/tháng
  tyLeNgayCong: number;    // % tính lương so với chuẩn 28 công (không giới hạn trần)
  ngayPhep: number;        // Số ngày nghỉ phép hưởng lương (được tính vào lương)
  ngayKhongPhep: number;   // Số ngày nghỉ không phép (trừ lương)
  soLanDiTre: number;
  gioTangCa: number;
  heSoTangCa?: number;      // Hệ số nhân lương tăng ca (1.5 từ T11/2026 trở đi)
  donGiaGioTangCa: number;  // Đơn giá 1h tăng ca = round((Lương cơ bản / (28 * 8.5)) * heSoTangCa)
  tienTangCa: number;       // Tiền tăng ca = gioTangCa * donGiaGioTangCa
  coDuLieuChamCong: boolean;
  soLuongGiao: number;      // Tổng SL được giao
  soLuongDat: number;       // SL hoàn thành đúng
  soLuongLoi: number;       // SL bị lỗi
  soLuongVuot: number;      // SL vượt (nếu có)
  tienCong: number;         // Tiền công = slDat × donGia (SP) hoặc lương × (công hưởng lương / 28)
  phatLoi: number;          // Phạt lỗi (30% đơn giá / sp lỗi)
  thuongVuot: number;       // Thưởng vượt (+20% đơn giá / sp vượt)
  phatTreHan: number;       // Phạt trễ hạn (nếu có)
  tamUng: number;           // Tổng số tiền tạm ứng trong tháng từ Thu Chi nội bộ
  danhSachTamUng: GiaoDichThuChi[]; // Danh sách các lần tạm ứng chi tiết trong tháng
  thucNhan: number;         // Thực nhận = Tiền công + Thưởng - Phạt - Tạm ứng
  ngayTra: string;          // Ngày trả dự kiến (ngày 10 tháng sau)
  tasks: string[];          // Danh sách task IDs đã làm
  ghiChu?: string;
}

const PHAT_LOI_RATE = 0.3;       // Phạt 30% đơn giá / sp lỗi
const THUONG_VUOT_RATE = 0.2;    // Thưởng 20% đơn giá / sp vượt
const PHAT_TRE_HAN = 50000;      // Phạt trễ hạn 50K / task

// Lương cứng mặc định chuẩn hóa cho tất cả các bộ phận của MIMIN
export const LUONG_CUNG_DEFAULT: Record<string, number> = {
  "ban-giam-doc": 25_000_000,
  "Quản lý": 12_000_000,
  "Kế toán": 10_000_000,
  "Kế toán điều phối SX": 10_000_000,
  "ke-toan": 10_000_000,
  "Kinh doanh": 10_000_000,
  "kinh-doanh": 10_000_000,
  "QL Khách hàng Sỉ": 8_000_000,
  "Media": 10_000_000,
  "marketing": 10_000_000,
  "Content - Media": 8_000_000,
  "Kho": 8_000_000,
  "Kho vận": 8_000_000,
  "Nhân viên Kho": 8_000_000,
  "kho": 8_000_000,
  "Sản xuất": 7_000_000,
  "to-may": 7_000_000,
  "to-cat": 7_000_000,
  "to-khuy-nut": 7_000_000,
  "to-ui": 7_000_000,
  "to-dong-goi": 7_000_000,
  "Cắt": 7_000_000,
  "May": 7_000_000,
  "Ủi": 7_000_000,
  "Khuy nút": 7_000_000,
  "Gấp xếp": 7_000_000,
};

export interface NhanSuLuongInput {
  ma: string;
  ten: string;
  boPhan: string;
  chucVu?: string;
  donGia?: number;
  donGiaSP?: string;
  luongCung?: number;
  pieceRateStartDate?: string;
  ghiChu?: string;
}

/**
 * Tính bảng lương cho tất cả NV trong 1 tháng
 * @param thang 1-12
 * @param nam yyyy
 * @param allPhieu PhieuWorkflow[] (mặc định ALL_REAL_PHIEU - có thể truyền task từ localStorage)
 * @param customEmployees NhanSuLuongInput[] (danh sách nhân sự hiện tại từ Supabase / Store)
 * @param chamCongRecords Danh sách chấm công
 * @param danhSachThuChi Sổ Thu Chi nội bộ (tạm ứng)
 * @param baoCaoRecords Báo cáo công việc sản lượng hằng ngày (tính lương SP cho Gấp xếp / Ủi)
 * @returns BangLuongNV[]
 */
export function tinhBangLuongThang(
  thang: number,
  nam: number,
  allPhieu: any[] = [],
  customEmployees?: NhanSuLuongInput[],
  chamCongRecords?: ChamCongRecord[],
  danhSachThuChi?: GiaoDichThuChi[],
  baoCaoRecords?: ReadonlyArray<BaoCaoCongViecRecord>
): BangLuongNV[] {
  // Lấy tasks trong tháng
  const startDate = new Date(nam, thang - 1, 1);
  const endDate = new Date(nam, thang, 0, 23, 59, 59);
  const monthPrefix = `${nam}-${String(thang).padStart(2, "0")}`;
  const lastDayNum = new Date(nam, thang, 0).getDate();
  const monthStartIso = `${monthPrefix}-01`;
  const monthEndIso = `${monthPrefix}-${String(lastDayNum).padStart(2, "0")}`;
  const monthAttendanceRecords = (chamCongRecords || []).filter(
    (r) => typeof r.ngay === "string" && r.ngay.startsWith(monthPrefix)
  );
  const hasMonthAttendanceData = monthAttendanceRecords.length > 0;

  // Lọc các giao dịch tạm ứng trong tháng từ sổ Thu Chi nội bộ (chuẩn hóa ngày để không rớt định dạng DD/MM/YYYY hay ISO timestamp)
  const monthTamUngRecords = (danhSachThuChi || []).filter(
    (tc) =>
      tc.loai === "chi" &&
      tc.danhMuc === "tam_ung" &&
      normalizeThuChiDateIso(tc.ngay).startsWith(monthPrefix)
  );

  const tasksTrongThang = allPhieu.filter((p) => {
    const taskDate = p.ngayHoanThanh ? new Date(p.ngayHoanThanh) :
                     p.ngayNhan ? new Date(p.ngayNhan) :
                     p.ngayGiao ? new Date(p.ngayGiao) : null;
    return taskDate && taskDate >= startDate && taskDate <= endDate;
  });

  const empList: NhanSuLuongInput[] = (customEmployees && customEmployees.length > 0)
    ? customEmployees
    : REAL_NHAN_VIEN;

  // Đếm tên gọi (first name) trong danh sách để chỉ cho phép match 1 từ khi tên đó duy nhất không trùng lặp
  const firstNameCounts = new Map<string, number>();
  for (const emp of empList) {
    const parts = emp.ten.trim().split(/\s+/).filter(Boolean);
    if (parts.length > 0) {
      const fn = parts[parts.length - 1]
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/đ/gi, "d")
        .toLowerCase();
      firstNameCounts.set(fn, (firstNameCounts.get(fn) || 0) + 1);
    }
  }

  // Tính cho từng NV
  const result: BangLuongNV[] = [];

  for (const nv of empList) {
    const isPieceRole = isGapXepOrUiPosition(nv.chucVu, nv.boPhan);
    const parsedPieceCfg = parseEmployeePieceRateConfig(nv.donGiaSP);
    const pieceRateStartDate = normalizeIsoDateOnly(
      nv.pieceRateStartDate ?? parsedPieceCfg.pieceRateStartDate
    );
    const rawLuongCung =
      nv.luongCung !== undefined
        ? Number(nv.luongCung) || 0
        : (LUONG_CUNG_DEFAULT[nv.boPhan] || 0);

    const isFullMonthBeforePieceRate = Boolean(
      isPieceRole && pieceRateStartDate && pieceRateStartDate > monthEndIso
    );
    const isHybridTransitionMonth = Boolean(
      isPieceRole &&
        pieceRateStartDate &&
        pieceRateStartDate > monthStartIso &&
        pieceRateStartDate <= monthEndIso
    );
    const isPieceActiveInMonth = Boolean(isPieceRole && !isFullMonthBeforePieceRate);

    // Chức vụ Gấp xếp / Nhân viên Ủi khi đã áp dụng lương SP cả tháng thì không tính lương tháng;
    // riêng tháng chuyển đổi giữa tháng hoặc tháng trước mốc thì giữ nguyên lương cơ bản cũ để tính phần ngày công trước mốc.
    const luongCung = isPieceActiveInMonth && !isHybridTransitionMonth ? 0 : rawLuongCung;
    const isLuongSP = isPieceActiveInMonth || luongCung === 0;

    // Lấy báo cáo công việc sản lượng hằng ngày trong tháng (chỉ tính từ pieceRateStartDate trở đi nếu có mốc chuyển)
    const reportSalary = isPieceActiveInMonth
      ? tinhLuongSanPhamTuBaoCao({
          maNV: nv.ma,
          donGiaSP: nv.donGiaSP,
          fallbackSinglePrice: nv.donGia || 0,
          thang,
          nam,
          baoCaoRecords,
          startDate: pieceRateStartDate,
        })
      : null;

    const hasDetailedRates = hasDetailedPieceRates(nv.donGiaSP);
    const donGiaHienThi =
      isPieceActiveInMonth && (hasDetailedRates || Boolean(nv.donGiaSP))
        ? formatEmployeePieceRateSummary(nv.donGiaSP, { chucVu: nv.chucVu, boPhan: nv.boPhan })
        : undefined;

    // Lấy đơn giá đại diện (bình quân thực tế từ báo cáo nếu có, hoặc đơn giá cài đặt)
    let donGia = reportSalary?.effectiveUnitPrice || nv.donGia || 0;

    // Tổng hợp chấm công tháng của NV theo chuẩn 28 ngày (không giới hạn trần, nghỉ phép = 0 công)
    const normalizedMa = nv.ma.trim().toUpperCase();
    const cleanCode = (s?: string) => (s || "").replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
    const myAttendance = monthAttendanceRecords.filter(
      (r) => r.maNV.trim().toUpperCase() === normalizedMa || cleanCode(r.maNV) === cleanCode(nv.ma)
    );
    const attSummary = tongHopChamCong(myAttendance);
    const ngayCongChuan = CHUAN_NGAY_CONG_THANG;
    const ngayCongThucTe = attSummary.ngayCong;
    const ngayChuNhatNghi = tinhBuCongChuNhatNghi(nam, thang, myAttendance, attSummary);
    // Nghỉ phép năm (có phép) + Chủ Nhật nghỉ quy chế được hưởng nguyên lương
    const ngayCongHuongLuong = ngayCongThucTe + (attSummary.ngayPhep || 0) + ngayChuNhatNghi;
    const tyLeNgayCong = tinhPhanTramNgayCong(ngayCongHuongLuong, ngayCongChuan);

    // Khi chuyển sang ăn lương SP (từ pieceRateStartDate trở đi), KHÔNG tính tăng ca theo giờ;
    // riêng những ngày trước mốc chuyển (giai đoạn ăn lương tháng) vẫn tính tăng ca theo mức lương cơ bản cũ.
    const preTransitionAttendance = isHybridTransitionMonth && pieceRateStartDate
      ? myAttendance.filter((r) => r.ngay.slice(0, 10) < pieceRateStartDate)
      : isPieceActiveInMonth
        ? []
        : myAttendance;
    const preAttSummary = isHybridTransitionMonth
      ? tongHopChamCong(preTransitionAttendance)
      : attSummary;
    const preNgayChuNhatNghi = isHybridTransitionMonth
      ? tinhBuCongChuNhatNghi(nam, thang, preTransitionAttendance, preAttSummary)
      : ngayChuNhatNghi;
    const ngayCongLuongThangTruocSP = isHybridTransitionMonth
      ? preAttSummary.ngayCong + (preAttSummary.ngayPhep || 0) + preNgayChuNhatNghi
      : 0;
    const tienLuongThangTruocSP =
      isHybridTransitionMonth && rawLuongCung > 0 && preTransitionAttendance.length > 0
        ? Math.round(tinhLuongTheoNgayCong(rawLuongCung, ngayCongLuongThangTruocSP, ngayCongChuan))
        : 0;

    // Lấy tasks của NV trong tháng (kết hợp báo cáo công việc hằng ngày cho Gấp xếp / Ủi)
    const myTasks = tasksTrongThang.filter((t) =>
      t.nguoiNhan === nv.ma ||
      (t.tenNguoiNhan && t.tenNguoiNhan.toLowerCase() === nv.ten.toLowerCase())
    );
    const tasksMa = myTasks.map((t) => t.id);

    const taskQtyGiao = myTasks.reduce((s, t) => s + (t.soLuongGiao || 0), 0);
    const taskQtyDat = myTasks.reduce((s, t) => s + (t.soLuongDat || 0), 0);
    const taskQtyLoi = myTasks.reduce((s, t) => s + (t.soLuongLoi || 0), 0);

    const useWorkReportPieceSalary = Boolean(isPieceActiveInMonth && reportSalary && reportSalary.hasReports);
    const soLuongGiao = useWorkReportPieceSalary ? reportSalary!.tongSanLuong : (isPieceActiveInMonth ? 0 : taskQtyGiao);
    const soLuongDat = useWorkReportPieceSalary ? reportSalary!.tongSanLuong : (isPieceActiveInMonth ? 0 : taskQtyDat);
    const soLuongLoi = useWorkReportPieceSalary ? reportSalary!.tongLoi : (isPieceActiveInMonth ? 0 : taskQtyLoi);
    const soLuongVuot = useWorkReportPieceSalary || isPieceActiveInMonth ? 0 : Math.max(0, soLuongDat - soLuongGiao);

    // Phạt trễ hạn: task có deadline < ngayHoanThanh (nếu có)
    let phatTreHan = 0;
    for (const t of myTasks) {
      if (t.hanHoanThanh && t.ngayHoanThanh && t.ngayHoanThanh > t.hanHoanThanh) {
        phatTreHan += PHAT_TRE_HAN;
      }
    }

    // Lấy các lần tạm ứng trong tháng của NV từ Thu Chi nội bộ (khớp theo mã đối tác, người nhận hoặc nội dung chuẩn xác)
    const nvParts = nv.ten.trim().split(/\s+/).filter(Boolean);
    const nvFirstNo =
      nvParts.length > 0
        ? nvParts[nvParts.length - 1]
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .replace(/đ/gi, "d")
            .toLowerCase()
        : "";
    const isUniqueFirstName = Boolean(nvFirstNo && firstNameCounts.get(nvFirstNo) === 1);
    const myTamUngRecords = monthTamUngRecords.filter((tc) =>
      matchNhanVienThuChi(
        { ma: nv.ma, ten: nv.ten },
        tc.nguoiNhan,
        tc.noiDung,
        tc.maDoiTac,
        tc.tenDoiTac,
        tc.loaiTamUng,
        { allowExactUniqueFirstName: isUniqueFirstName }
      )
    );
    const tamUng = myTamUngRecords.reduce((sum, item) => sum + (Number(item.soTien) || 0), 0);

    // Tính tiền tăng ca:
    // Cơ sở 28 ngày công / 1 tháng, mỗi ngày 8.5 tiếng làm việc chuẩn = 238 giờ chuẩn; hệ số ×1.5 từ T11/2026 trở đi.
    // Khi đã chuyển sang ăn lương SP (isPieceActiveInMonth && !isHybridTransitionMonth) -> không tính tăng ca giờ (0h / 0đ).
    // Trong tháng chuyển đổi giữa tháng -> chỉ tính giờ OT của những ngày trước pieceRateStartDate theo lương cơ bản cũ.
    const luongCoBanTinhTangCa = (luongCung && luongCung > 0)
      ? luongCung
      : (LUONG_CUNG_DEFAULT[nv.boPhan] || 7_000_000);
    const heSoTangCa = getHeSoTangCa(thang, nam);
    const donGiaGioTangCa = isPieceActiveInMonth && !isHybridTransitionMonth
      ? 0
      : tinhDonGiaGio(
          luongCoBanTinhTangCa,
          ngayCongChuan,
          CHUAN_GIO_LAM_MOI_NGAY,
          heSoTangCa
        );
    const gioTangCa = isPieceActiveInMonth
      ? (isHybridTransitionMonth ? (preAttSummary.gioTangCa || 0) : 0)
      : (attSummary.gioTangCa || 0);
    const tienTangCa = gioTangCa > 0
      ? tinhTienTangCa(
          gioTangCa,
          luongCoBanTinhTangCa,
          ngayCongChuan,
          CHUAN_GIO_LAM_MOI_NGAY,
          heSoTangCa
        )
      : 0;

    // Tính tiền công & thực nhận (Tiền tăng ca được cộng thêm vào bảng lương)
    const tienLuongSP = useWorkReportPieceSalary && reportSalary ? Math.round(reportSalary.tongTienCong) : 0;
    let tienCong = 0;
    let phatLoi = 0;
    let thuongVuot = 0;
    let thucNhan = 0;

    if (useWorkReportPieceSalary && reportSalary) {
      // Tính chính xác theo từng loại sản phẩm (từ pieceRateStartDate trở đi) + lương ngày công trước mốc (nếu có)
      tienCong = tienLuongThangTruocSP + tienLuongSP;
      phatLoi = soLuongLoi * donGia * PHAT_LOI_RATE;
      thuongVuot = 0;
      thucNhan = Math.max(0, tienCong + tienTangCa - phatLoi - phatTreHan - tamUng);
    } else if (isHybridTransitionMonth) {
      // Tháng chuyển đổi giữa tháng nhưng từ mốc mới chưa có phiếu báo cáo SP nào -> vẫn trả phần lương ngày công trước mốc + OT trước mốc
      tienCong = tienLuongThangTruocSP;
      thucNhan = Math.max(0, tienCong + tienTangCa - phatTreHan - tamUng);
    } else if (isLuongSP) {
      tienCong = soLuongDat * donGia;
      phatLoi = soLuongLoi * donGia * PHAT_LOI_RATE;
      thuongVuot = soLuongVuot * donGia * THUONG_VUOT_RATE;
      thucNhan = Math.max(0, tienCong + tienTangCa - phatLoi - phatTreHan + thuongVuot - tamUng);
    } else if (hasMonthAttendanceData) {
      // Lương theo ngày công: tính trên tổng số công hưởng lương (đi làm + nghỉ phép năm)
      tienCong = tinhLuongTheoNgayCong(luongCung, ngayCongHuongLuong, ngayCongChuan);
      thucNhan = Math.max(0, tienCong + tienTangCa - phatTreHan - tamUng);
    } else {
      // Tháng chưa có dữ liệu chấm công (hoặc caller chưa truyền dữ liệu chấm công): giữ nguyên mức cơ bản để không gãy lịch sử
      tienCong = luongCung;
      thucNhan = Math.max(0, luongCung + tienTangCa - phatTreHan - tamUng);
    }

    // Ngày trả: ngày 10 tháng sau (handle rollover năm khi thang = 12) - Quy định MIMIN: Mùng 10 hàng tháng
    const nextThang = thang === 12 ? 1 : thang + 1;
    const nextNam = thang === 12 ? nam + 1 : nam;
    const ngayTra = `${nextNam}-${String(nextThang).padStart(2, "0")}-10`;

    result.push({
      maNV: nv.ma,
      tenNV: nv.ten,
      boPhan: nv.boPhan,
      chucVu: nv.chucVu,
      donGia,
      donGiaHienThi,
      donVi: isLuongSP || donGia > 0 ? "sp" : "tháng",
      luongCung,
      isLuongSP,
      isLuongSanPhamTuBaoCao: useWorkReportPieceSalary || isPieceActiveInMonth,
      ...(pieceRateStartDate ? { pieceRateStartDate } : {}),
      ...(isHybridTransitionMonth ? { ngayCongLuongThangTruocSP, tienLuongThangTruocSP, tienLuongSP } : {}),
      chiTietLuongSP: reportSalary?.lines && reportSalary.lines.length > 0 ? reportSalary.lines : undefined,
      soBaoCaoCongViec: reportSalary?.reportCount || undefined,
      soBaoCaoDaDuyet: reportSalary?.approvedReportCount || undefined,
      ngayCongThucTe,
      ngayChuNhatNghi,
      ngayCongHuongLuong,
      ngayCongChuan,
      tyLeNgayCong,
      ngayPhep: attSummary.ngayPhep,
      ngayKhongPhep: attSummary.ngayKhongPhep,
      soLanDiTre: attSummary.soLanDiTre,
      gioTangCa,
      heSoTangCa,
      donGiaGioTangCa,
      tienTangCa: Math.round(tienTangCa),
      coDuLieuChamCong: hasMonthAttendanceData,
      soLuongGiao,
      soLuongDat,
      soLuongLoi,
      soLuongVuot,
      tienCong: Math.round(tienCong),
      phatLoi: Math.round(phatLoi),
      thuongVuot: Math.round(thuongVuot),
      phatTreHan: Math.round(phatTreHan),
      tamUng: Math.round(tamUng),
      danhSachTamUng: myTamUngRecords,
      thucNhan: Math.round(thucNhan),
      ngayTra,
      tasks: tasksMa,
      ghiChu: nv.ghiChu,
    });
  }

  return result;
}

/**
 * Tổng kết bảng lương tháng
 */
export interface TongKetBangLuong {
  tongNV: number;
  tongLuongCung: number;
  tongLuongSP: number;
  tongPhatLoi: number;
  tongThuongVuot: number;
  tongPhatTreHan: number;
  tongTamUng: number;           // Tổng số tiền tạm ứng đã chi trong tháng
  tongSoLuotTamUng: number;     // Tổng số lượt tạm ứng trong tháng
  tongGioTangCa: number;        // Tổng số giờ tăng ca của toàn bộ nhân viên
  tongTienTangCa: number;       // Tổng số tiền tăng ca phải trả trong tháng
  tongThucNhan: number;
  theoBoPhan: { boPhan: string; ten: string; tongNV: number; thucNhan: number; mau: string }[];
}

const BO_PHAN_INFO: Record<string, { ten: string; mau: string }> = {
  "Quản lý": { ten: "Quản lý", mau: "#2563eb" },
  "Hành chính": { ten: "Hành chính", mau: "#7c3aed" },
  "Kho vận": { ten: "Kho vận", mau: "#ea580c" },
  "Sản xuất": { ten: "Sản xuất", mau: "#059669" },
  "Kinh doanh": { ten: "Kinh doanh", mau: "#7c3aed" },
  "cắt": { ten: "Cắt", mau: "#0284c7" },
  "Cắt": { ten: "Cắt", mau: "#0284c7" },
  "Gấp xếp": { ten: "Gấp xếp", mau: "#7c3aed" },
  "Ủi": { ten: "Ủi", mau: "#e11d48" },
  "Khuy nút": { ten: "Khuy nút", mau: "#ca8a04" },
  "Content - Media": { ten: "Content - Media", mau: "#db2777" },
  "QL Khách hàng Sỉ": { ten: "QL Khách hàng Sỉ", mau: "#0891b2" },
  "Kế toán điều phối SX": { ten: "Kế toán", mau: "#2563eb" },
  "Nhân viên Kho": { ten: "Kho", mau: "#ea580c" },
  "Media": { ten: "Media", mau: "#db2777" },
};

export function tongKetBangLuong(blList: BangLuongNV[]): TongKetBangLuong {
  const byBoPhan: Record<string, { count: number; total: number }> = {};
  for (const bl of blList) {
    if (!byBoPhan[bl.boPhan]) byBoPhan[bl.boPhan] = { count: 0, total: 0 };
    byBoPhan[bl.boPhan].count++;
    byBoPhan[bl.boPhan].total += bl.thucNhan;
  }

  return {
    tongNV: blList.length,
    tongLuongCung: blList.filter(b => !b.isLuongSP).reduce((s, b) => s + b.luongCung, 0),
    tongLuongSP: blList.filter(b => b.isLuongSP).reduce((s, b) => s + b.thucNhan, 0),
    tongPhatLoi: blList.reduce((s, b) => s + b.phatLoi, 0),
    tongThuongVuot: blList.reduce((s, b) => s + b.thuongVuot, 0),
    tongPhatTreHan: blList.reduce((s, b) => s + b.phatTreHan, 0),
    tongTamUng: blList.reduce((s, b) => s + b.tamUng, 0),
    tongSoLuotTamUng: blList.reduce((s, b) => s + (b.danhSachTamUng ? b.danhSachTamUng.length : 0), 0),
    tongGioTangCa: blList.reduce((s, b) => s + (b.gioTangCa || 0), 0),
    tongTienTangCa: blList.reduce((s, b) => s + (b.tienTangCa || 0), 0),
    tongThucNhan: blList.reduce((s, b) => s + b.thucNhan, 0),
    theoBoPhan: Object.entries(byBoPhan).map(([bp, d]) => ({
      boPhan: bp,
      ten: BO_PHAN_INFO[bp]?.ten || bp,
      mau: BO_PHAN_INFO[bp]?.mau || "#64748b",
      tongNV: d.count,
      thucNhan: d.total,
    })),
  };
}

export interface ChiTietNghiPhieuLuong {
  congHuongLuong: number;
  soNgayNghiPhep: number;
  soNgayNghiKhongPhep: number;
  soNgayChuaChamHoacNghiChuNhat: number;
  diLamDu: boolean;
}

/**
 * Tính chi tiết ngày nghỉ hiển thị trên Phiếu Lương từ dữ liệu chấm công thật:
 * - Không suy diễn phần công còn thiếu so với chuẩn 28 ngày là "Nghỉ không phép".
 * - Chỉ tính nghỉ không phép theo đúng số ngày có trạng thái "nghi-khong-phep".
 */
export function tinhChiTietNghiPhieuLuong(
  slip: Pick<
    BangLuongNV,
    | "ngayCongHuongLuong"
    | "ngayCongThucTe"
    | "ngayCongChuan"
    | "ngayPhep"
    | "ngayKhongPhep"
    | "coDuLieuChamCong"
  >
): ChiTietNghiPhieuLuong {
  const congChuan = slip.ngayCongChuan || CHUAN_NGAY_CONG_THANG;
  const congHuongLuong = slip.ngayCongHuongLuong ?? slip.ngayCongThucTe ?? 0;
  const soNgayNghiPhep = Math.max(0, slip.ngayPhep || 0);
  const soNgayNghiKhongPhep = Math.max(0, slip.ngayKhongPhep || 0);
  const soNgayChuaChamHoacNghiChuNhat = slip.coDuLieuChamCong
    ? Math.max(0, Math.round((congChuan - congHuongLuong - soNgayNghiKhongPhep) * 10) / 10)
    : 0;
  const diLamDu =
    Boolean(slip.coDuLieuChamCong) &&
    soNgayNghiPhep === 0 &&
    soNgayNghiKhongPhep === 0 &&
    congHuongLuong >= congChuan;

  return {
    congHuongLuong,
    soNgayNghiPhep,
    soNgayNghiKhongPhep,
    soNgayChuaChamHoacNghiChuNhat,
    diLamDu,
  };
}

/**
 * Format VND
 */
export function fmtVND(n: number): string {
  if (n === 0) return "0";
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1) + " tr";
  if (n >= 1_000) return (n / 1_000).toFixed(0) + "K";
  return n.toLocaleString("vi-VN");
}

/**
 * Format VND đầy đủ (cho chi tiết)
 */
export function fmtVNDFull(n: number): string {
  return n.toLocaleString("vi-VN") + " đ";
}
