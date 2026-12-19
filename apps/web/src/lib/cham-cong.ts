export const CHUAN_NGAY_CONG_THANG = 28;
export const CHUAN_GIO_LAM_MOI_NGAY = 8.5;
export const TONG_GIO_CHUAN_THANG = CHUAN_NGAY_CONG_THANG * CHUAN_GIO_LAM_MOI_NGAY; // 238 giờ
export const GIO_VAO_CA_CHUAN = "07:30:00";
export const GIO_KET_THUC_CA_CHUAN = "17:30:00";
// Quy chế tăng ca MIMIN: tan làm 17:30, nghỉ ngơi 30 phút, bắt đầu tính giờ tăng ca từ 18:00
export const PHUT_NGHI_TRUOC_TANG_CA = 30;
export const GIO_BAT_DAU_TANG_CA = "18:00:00";
export const HE_SO_TANG_CA_CHUAN = 1.5;

/**
 * Hệ số nhân đơn giá giờ tăng ca theo kỳ lương:
 * - Từ tháng 11/2026 trở đi (tháng 11, 12/2026 và các tháng tiếp theo): ×1.5.
 * - Trước tháng 11/2026: giữ ×1.0.
 */
export function getHeSoTangCa(thang: number, nam: number): number {
  if (nam > 2026 || (nam === 2026 && thang >= 11)) {
    return HE_SO_TANG_CA_CHUAN;
  }
  return 1;
}

const RESIGNED_EMPLOYEE_STATUSES = new Set([
  "nghi_viec",
  "nghi viec",
  "da_nghi",
  "da_nghi_viec",
  "đã nghỉ",
  "đã nghỉ việc",
  "nghỉ việc",
  "inactive",
]);

/**
 * Kiểm tra nhân sự có đang làm việc hay không (loại bỏ nhân sự đã nghỉ việc khỏi tab Chấm công).
 */
export function isWorkingEmployee(
  emp?: {
    trangThai?: string | null;
    trang_thai?: string | null;
    isActive?: boolean | null;
  } | null
): boolean {
  if (!emp) return false;
  if (emp.isActive === false) return false;
  const rawStatus = String(emp.trangThai ?? emp.trang_thai ?? "")
    .trim()
    .toLowerCase();
  if (!rawStatus) return true;
  return !RESIGNED_EMPLOYEE_STATUSES.has(rawStatus);
}

/**
 * Lọc danh sách chỉ giữ nhân sự đang làm việc.
 */
export function filterWorkingEmployees<
  T extends { trangThai?: string | null; trang_thai?: string | null; isActive?: boolean | null }
>(employees: ReadonlyArray<T>): T[] {
  return employees.filter((emp) => isWorkingEmployee(emp));
}

// Quy chế ca làm việc Chủ Nhật (cách tuần làm nửa buổi, bắt đầu 08:00 sáng, tính trọn 1 ngày công):
export const GIO_VAO_CA_CHU_NHAT = "08:00:00";
export const GIO_KET_THUC_CA_CHU_NHAT = "12:00:00";
export const NGAY_CHU_NHAT_MOC_LAM = "2026-11-29"; // Mốc bắt đầu tuần làm Chủ Nhật

/**
 * Kiểm tra xem một ngày có phải là Chủ Nhật làm việc (cách tuần) theo quy chế MIMIN hay không:
 * - Mốc tham chiếu: Chủ Nhật ngày 29/11/2026 (làm nửa buổi).
 * - Tuần tiếp theo: Chủ Nhật nghỉ (06/12/2026).
 * - Tuần sau đó: Chủ Nhật làm (13/12/2026)... luân phiên cách tuần.
 * - Ngày làm nửa buổi Chủ Nhật vẫn tính đủ 1 ngày công (không phải 0.5 công).
 */
export function isWorkingSunday(dateInput: Date | string): boolean {
  if (!dateInput) return false;
  let y: number, m: number, d: number;
  if (typeof dateInput === "string") {
    const parts = dateInput.slice(0, 10).split("-").map(Number);
    if (parts.length !== 3 || isNaN(parts[0]) || isNaN(parts[1]) || isNaN(parts[2])) return false;
    [y, m, d] = parts;
  } else {
    y = dateInput.getFullYear();
    m = dateInput.getMonth() + 1;
    d = dateInput.getDate();
  }

  // Sử dụng 12:00 trưa local để không bị ảnh hưởng bởi timezone
  const targetDate = new Date(y, m - 1, d, 12, 0, 0);
  if (targetDate.getDay() !== 0) return false; // Không phải Chủ Nhật

  // Mốc tham chiếu: 29/11/2026 (Chủ Nhật làm việc)
  const refDate = new Date(2026, 10, 29, 12, 0, 0); // Tháng 11 (0-indexed = 10)
  const diffDays = Math.round((targetDate.getTime() - refDate.getTime()) / (24 * 60 * 60 * 1000));
  const diffWeeks = Math.round(diffDays / 7);

  // Cách tuần: tuần làm, tuần nghỉ (hiệu số tuần chẵn = tuần làm)
  return Math.abs(diffWeeks) % 2 === 0;
}

/** Kiểm tra Chủ Nhật được nghỉ theo quy chế cách tuần. */
export function isSundayOff(dateInput: Date | string): boolean {
  if (!dateInput) return false;
  let y: number, m: number, d: number;
  if (typeof dateInput === "string") {
    const parts = dateInput.slice(0, 10).split("-").map(Number);
    if (parts.length !== 3 || isNaN(parts[0]) || isNaN(parts[1]) || isNaN(parts[2])) return false;
    [y, m, d] = parts;
  } else {
    y = dateInput.getFullYear();
    m = dateInput.getMonth() + 1;
    d = dateInput.getDate();
  }
  const targetDate = new Date(y, m - 1, d, 12, 0, 0);
  if (targetDate.getDay() !== 0) return false;
  return !isWorkingSunday(dateInput);
}

/** Lấy giờ bắt đầu ca chuẩn: Chủ Nhật làm việc là 08:00, các ngày khác là 07:30. */
export function getShiftStartTime(dateInput?: Date | string): string {
  if (dateInput && isWorkingSunday(dateInput)) {
    return GIO_VAO_CA_CHU_NHAT;
  }
  return GIO_VAO_CA_CHUAN;
}

/** Lấy giờ kết thúc ca chuẩn: Chủ Nhật làm việc nửa buổi là 12:00, các ngày khác là 17:30. */
export function getShiftEndTime(dateInput?: Date | string): string {
  if (dateInput && isWorkingSunday(dateInput)) {
    return GIO_KET_THUC_CA_CHU_NHAT;
  }
  return GIO_KET_THUC_CA_CHUAN;
}

/**
 * Lấy giờ bắt đầu tính tăng ca:
 * - Ngày thường: tan làm lúc 17:30, nghỉ 30 phút rồi bắt đầu tính tăng ca từ 18:00.
 * - Chủ Nhật làm nửa buổi: kết thúc ca lúc 12:00.
 */
export function getOvertimeStartTime(dateInput?: Date | string): string {
  if (dateInput && isWorkingSunday(dateInput)) {
    return GIO_KET_THUC_CA_CHU_NHAT;
  }
  return GIO_BAT_DAU_TANG_CA;
}

/** Quy đổi số giờ tăng ca thành khung giờ (HH:MM - HH:MM) theo mốc bắt đầu tăng ca. */
export function getOvertimeTimeRange(
  soGioTangCa: number,
  dateInput?: Date | string
): { start: string; end: string } | null {
  if (!Number.isFinite(soGioTangCa) || soGioTangCa <= 0) return null;
  const start = getOvertimeStartTime(dateInput).slice(0, 5);
  const [h, m] = start.split(":").map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return null;
  const totalMinutes = h * 60 + m + Math.round(soGioTangCa * 60);
  const endH = Math.floor(totalMinutes / 60) % 24;
  const endM = totalMinutes % 60;
  const end = `${String(endH).padStart(2, "0")}:${String(endM).padStart(2, "0")}`;
  return { start, end };
}

export type TrangThaiChamCong = "di-lam" | "nghi-phep" | "nghi-khong-phep" | "nua-cong" | "di-tre";

export interface ChamCongRecord {
  id: string;
  maNV: string;
  authUserId?: string;
  boPhan?: string;
  ngay: string;
  trangThai: TrangThaiChamCong;
  gioVao?: string;
  gioRa?: string;
  soGioTangCa: number;
  ghiChu?: string;
  createdAt: string;
  updatedAt: string;
}

/** Chuẩn hóa mã nhân viên (bỏ ký tự ngăn cách) để NV-018 và NV018 khớp 1:1. */
export function normalizeChamCongCode(maNV?: string): string {
  return String(maNV ?? "").replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
}

/** Chuẩn hóa khóa duy nhất theo (mã NV, ngày YYYY-MM-DD). */
export function chamCongRecordKey(maNV: string, ngay: string): string {
  return `${maNV.trim().toUpperCase()}|${ngay.slice(0, 10)}`;
}

export function chamCongNormalizedKey(maNV: string, ngay: string): string {
  return `${normalizeChamCongCode(maNV)}|${ngay.slice(0, 10)}`;
}

/** Chuyển row snake_case từ Supabase về ChamCongRecord camelCase chính xác. */
export function normalizeChamCongFromDB(row: Record<string, unknown>): ChamCongRecord {
  const ngay = String(row.ngay ?? "").slice(0, 10);
  let trangThai = (row.trang_thai ?? row.trangThai) as ChamCongRecord["trangThai"];
  const gioVao = ((row.gio_vao ?? row.gioVao) ?? undefined) as string | undefined;

  // Chuẩn hóa theo quy chế Chủ Nhật làm việc cách tuần (ca sáng 08:00 - 12:00 tính đủ 1 ngày công):
  // 1. Nếu trên Chủ Nhật làm việc mà bản ghi bị lưu là "nua-cong" -> tự động quy về "di-lam" (1 công)
  // 2. Nếu gioVao <= 08:00 mà bị ghi "di-tre" do mốc 07:30 cũ -> chuẩn hóa về "di-lam"
  if (ngay && isWorkingSunday(ngay)) {
    if (trangThai === "nua-cong") {
      trangThai = "di-lam";
    } else if (trangThai === "di-tre" && gioVao && gioVao.slice(0, 5) <= "08:00") {
      trangThai = "di-lam";
    }
  }

  return {
    id: String(row.id ?? ""),
    maNV: String(row.ma_nv ?? row.maNV ?? "").trim().toUpperCase(),
    authUserId: ((row.auth_user_id ?? row.authUserId) ?? undefined) as string | undefined,
    boPhan: ((row.bo_phan ?? row.boPhan) ?? undefined) as string | undefined,
    ngay,
    trangThai,
    gioVao,
    gioRa: ((row.gio_ra ?? row.gioRa) ?? undefined) as string | undefined,
    soGioTangCa: Number(row.so_gio_tang_ca ?? row.soGioTangCa ?? 0),
    ghiChu: ((row.ghi_chu ?? row.ghiChu) ?? undefined) as string | undefined,
    createdAt: String(row.created_at ?? row.createdAt ?? ""),
    updatedAt: String(row.updated_at ?? row.updatedAt ?? ""),
  };
}

export function toLocalTime(date: Date): string {
  return [date.getHours(), date.getMinutes(), date.getSeconds()]
    .map((value) => String(value).padStart(2, "0"))
    .join(":");
}

/** So sánh theo HH:MM để mốc 07:30:xx vẫn tính đúng giờ, từ 07:31 trở đi tính đi trễ. */
export function isLateArrival(time: string, shiftStart = GIO_VAO_CA_CHUAN): boolean {
  if (!time) return false;
  return time.slice(0, 5) > shiftStart.slice(0, 5);
}

/** Kiểm tra kết thúc ca sớm trước giờ chuẩn 17:30. */
export function isEarlyLeave(time: string, shiftEnd = GIO_KET_THUC_CA_CHUAN): boolean {
  if (!time) return false;
  return time.slice(0, 5) < shiftEnd.slice(0, 5);
}

/** Tỷ lệ công so với chuẩn 28 ngày/tháng (không chặn trần khi tháng có 29-31 ngày công). */
export function tinhTyLeNgayCong(ngayCong: number, ngayCongChuan = CHUAN_NGAY_CONG_THANG): number {
  if (ngayCongChuan <= 0) return 0;
  return Math.max(0, ngayCong) / ngayCongChuan;
}

/** Phần trăm ngày công so với chuẩn 28 ngày, làm tròn 1 chữ số thập phân. */
export function tinhPhanTramNgayCong(ngayCong: number, ngayCongChuan = CHUAN_NGAY_CONG_THANG): number {
  return Math.round(tinhTyLeNgayCong(ngayCong, ngayCongChuan) * 1000) / 10;
}

/** Quy đổi lương tháng theo đúng số ngày công chấm thực tế trên chuẩn 28 ngày. */
export function tinhLuongTheoNgayCong(
  luongThang: number,
  ngayCong: number,
  ngayCongChuan = CHUAN_NGAY_CONG_THANG
): number {
  if (luongThang <= 0) return 0;
  return Math.round(luongThang * tinhTyLeNgayCong(ngayCong, ngayCongChuan));
}

/**
 * Đơn giá 1 giờ làm việc chuẩn (hoặc giờ tăng ca khi truyền hệ số) theo quy chế MIMIN ERP:
 * Cơ sở 28 ngày công/tháng, mỗi ngày 8.5 tiếng làm việc chuẩn (238 giờ/tháng).
 * Đơn giá = Math.round((Lương cơ bản / 238) * heSo)
 */
export function tinhDonGiaGio(
  luongCoBan: number,
  ngayCongChuan = CHUAN_NGAY_CONG_THANG,
  gioLamChuan = CHUAN_GIO_LAM_MOI_NGAY,
  heSo = 1
): number {
  const tongGioChuan = ngayCongChuan * gioLamChuan;
  if (luongCoBan <= 0 || tongGioChuan <= 0 || heSo <= 0) return 0;
  return Math.round((luongCoBan / tongGioChuan) * heSo);
}

/**
 * Tiền tăng ca = Số giờ tăng ca * Đơn giá 1 giờ tăng ca (mặc định hệ số ×1.5)
 */
export function tinhTienTangCa(
  soGioTangCa: number,
  luongCoBan: number,
  ngayCongChuan = CHUAN_NGAY_CONG_THANG,
  gioLamChuan = CHUAN_GIO_LAM_MOI_NGAY,
  heSoTangCa = HE_SO_TANG_CA_CHUAN
): number {
  if (soGioTangCa <= 0 || luongCoBan <= 0 || heSoTangCa <= 0) return 0;
  const donGiaGio = tinhDonGiaGio(luongCoBan, ngayCongChuan, gioLamChuan, heSoTangCa);
  return Math.round(soGioTangCa * donGiaGio);
}

export interface TongHopChamCong {
  ngayCong: number;
  ngayPhep: number;
  ngayKhongPhep: number;
  soLanDiTre: number;
  gioTangCa: number;
}

export const TRANG_THAI_CHAM_CONG: Array<{
  value: TrangThaiChamCong;
  label: string;
  shortLabel: string;
  className: string;
}> = [
  { value: "di-lam", label: "Đi làm", shortLabel: "X", className: "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300" },
  { value: "nghi-phep", label: "Nghỉ phép", shortLabel: "P", className: "bg-sky-100 text-sky-700 dark:bg-sky-500/20 dark:text-sky-300" },
  { value: "nghi-khong-phep", label: "Nghỉ không phép", shortLabel: "KP", className: "bg-red-100 text-red-700 dark:bg-red-500/20 dark:text-red-300" },
  { value: "nua-cong", label: "Nửa công", shortLabel: "0.5", className: "bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300" },
  { value: "di-tre", label: "Đi trễ", shortLabel: "L", className: "bg-orange-100 text-orange-700 dark:bg-orange-500/20 dark:text-orange-300" },
];

export function getDaysInMonth(monthKey: string): Date[] {
  const [year, month] = monthKey.split("-").map(Number);
  if (!year || !month) return [];
  const count = new Date(year, month, 0).getDate();
  return Array.from({ length: count }, (_, index) => new Date(year, month - 1, index + 1));
}

export function toIsoDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function tongHopChamCong(records: ChamCongRecord[]): TongHopChamCong {
  return records.reduce<TongHopChamCong>((total, record) => {
    // Theo quy chế công ty: Chủ Nhật làm nửa buổi vẫn được tính đủ 1 ngày công (không phải 0.5 công)
    const isSunWork = Boolean(record.ngay && isWorkingSunday(record.ngay));

    if (record.trangThai === "di-lam" || record.trangThai === "di-tre") {
      total.ngayCong += 1;
    } else if (record.trangThai === "nua-cong") {
      total.ngayCong += isSunWork ? 1 : 0.5;
    } else if (record.trangThai === "nghi-phep") {
      total.ngayPhep += 1;
    } else if (record.trangThai === "nghi-khong-phep") {
      total.ngayKhongPhep += 1;
    }

    if (record.trangThai === "di-tre") total.soLanDiTre += 1;
    total.gioTangCa += record.soGioTangCa || 0;
    return total;
  }, { ngayCong: 0, ngayPhep: 0, ngayKhongPhep: 0, soLanDiTre: 0, gioTangCa: 0 });
}

export interface LichCongThangInfo {
  soNgayTrongThang: number;
  soNgayThuong: number;
  chuNhatLamDates: string[];
  chuNhatNghiDates: string[];
  soNgayMoXuong: number;
}

/**
 * Thống kê lịch công chuẩn của 1 tháng theo quy chế MIMIN:
 * - Ngày thường (T2–T7): 1 công/ngày.
 * - Chủ Nhật làm việc cách tuần (từ mốc 29/11/2026 trở đi): nửa buổi sáng tính đủ 1 công/ngày.
 * - Chủ Nhật nghỉ cách tuần (và các CN trước mốc 29/11/2026): ngày nghỉ được hưởng lương.
 */
export function thongKeLichCongThang(nam: number, thang: number): LichCongThangInfo {
  const monthKey = `${nam}-${String(thang).padStart(2, "0")}`;
  const days = getDaysInMonth(monthKey);
  let soNgayThuong = 0;
  const chuNhatLamDates: string[] = [];
  const chuNhatNghiDates: string[] = [];

  for (const day of days) {
    const iso = toIsoDate(day);
    if (day.getDay() !== 0) {
      soNgayThuong += 1;
    } else if (iso >= NGAY_CHU_NHAT_MOC_LAM && isWorkingSunday(iso)) {
      chuNhatLamDates.push(iso);
    } else {
      chuNhatNghiDates.push(iso);
    }
  }

  return {
    soNgayTrongThang: days.length,
    soNgayThuong,
    chuNhatLamDates,
    chuNhatNghiDates,
    soNgayMoXuong: soNgayThuong + chuNhatLamDates.length,
  };
}

/**
 * Tính số ngày Chủ Nhật nghỉ được cộng bù hưởng lương (giữ chuẩn 28 công/tháng):
 * - Nếu tháng có ít hơn 28 ngày mở xưởng (VD: tháng 2 có 26 ngày, hoặc T11/2026 trước mốc 29/11 có 26 ngày),
 *   nhân sự đi làm đầy đủ sẽ được cộng bù phần Chủ Nhật nghỉ để đủ 28/28 = 100% lương.
 * - Tháng 30-31 ngày đã có >= 28 ngày mở xưởng sẽ không cộng dôi vượt 28 công chuẩn.
 */
export function tinhBuCongChuNhatNghi(
  nam: number,
  thang: number,
  records: ChamCongRecord[],
  summary?: TongHopChamCong
): number {
  if (!records || records.length === 0) return 0;
  const att = summary ?? tongHopChamCong(records);
  const lich = thongKeLichCongThang(nam, thang);
  const soNgayThieuTuLich = Math.max(0, CHUAN_NGAY_CONG_THANG - lich.soNgayMoXuong);
  if (soNgayThieuTuLich <= 0) return 0;

  const congCoBan = att.ngayCong + (att.ngayPhep || 0);
  if (congCoBan >= CHUAN_NGAY_CONG_THANG) return 0;

  const tongNgayCoMatHoacNghi = att.ngayCong + (att.ngayPhep || 0) + (att.ngayKhongPhep || 0);
  const nguongCaThang = Math.max(20, lich.soNgayMoXuong - 5);
  if (tongNgayCoMatHoacNghi < nguongCaThang) return 0;

  const recordedDates = new Set(records.map((r) => r.ngay.slice(0, 10)));
  const soCNNghiKhongDiLam = lich.chuNhatNghiDates.filter((d) => !recordedDates.has(d)).length;

  return Math.min(
    soNgayThieuTuLich,
    soCNNghiKhongDiLam,
    Math.max(0, CHUAN_NGAY_CONG_THANG - congCoBan)
  );
}

/** Cập nhật hoặc thêm 1 bản ghi vào mảng, chống trùng lặp theo id hoặc (maNV chuẩn hóa, ngay). */
export function upsertChamCongList(current: ChamCongRecord[], record: ChamCongRecord): ChamCongRecord[] {
  const key = chamCongRecordKey(record.maNV, record.ngay);
  const normKey = chamCongNormalizedKey(record.maNV, record.ngay);
  const idx = current.findIndex(
    (item) =>
      item.id === record.id ||
      chamCongRecordKey(item.maNV, item.ngay) === key ||
      chamCongNormalizedKey(item.maNV, item.ngay) === normKey,
  );
  if (idx < 0) return [record, ...current];
  return current.map((item, i) => (i === idx ? record : item));
}

/** Áp dụng sự kiện Realtime (INSERT / UPDATE / DELETE) lên danh sách chấm công bất biến. */
export function applyChamCongRealtimeChange(
  current: ChamCongRecord[],
  eventType: "INSERT" | "UPDATE" | "DELETE",
  newRow?: Record<string, unknown> | null,
  oldRow?: Record<string, unknown> | null,
): ChamCongRecord[] {
  if (eventType === "DELETE") {
    const oldId = String(oldRow?.id ?? "");
    const oldMa = String(oldRow?.ma_nv ?? oldRow?.maNV ?? "");
    const oldNgay = String(oldRow?.ngay ?? "").slice(0, 10);
    const oldNormKey = oldMa && oldNgay ? chamCongNormalizedKey(oldMa, oldNgay) : "";
    return current.filter((item) => {
      if (oldId && item.id === oldId) return false;
      if (oldNormKey && chamCongNormalizedKey(item.maNV, item.ngay) === oldNormKey) return false;
      return true;
    });
  }
  if (!newRow) return current;
  return upsertChamCongList(current, normalizeChamCongFromDB(newRow));
}

export type AdminProxyPunchAction = "check_in" | "check_out" | "status_change" | "overtime" | "custom_times";

export interface AdminProxyRecordParams {
  employeeMaNV: string;
  boPhan?: string;
  adminAuthUserId?: string;
  ngay: string;
  todayIso: string;
  nowTime: string;
  nowIso: string;
  existing?: ChamCongRecord;
  action: AdminProxyPunchAction;
  trangThai?: TrangThaiChamCong;
  hours?: number;
  ghiChu?: string;
  gioVao?: string;
  gioRa?: string;
}

function normalizeClockTime(value?: string): string | undefined {
  const clean = (value || "").trim();
  if (!clean) return undefined;
  const parts = clean.split(":");
  if (parts.length < 2) return undefined;
  const h = Number(parts[0]);
  const m = Number(parts[1]);
  const s = parts.length >= 3 ? Number(parts[2]) : 0;
  if (!Number.isFinite(h) || !Number.isFinite(m) || h < 0 || h > 23 || m < 0 || m > 59) {
    return undefined;
  }
  const pad = (n: number) => String(Math.max(0, Math.min(59, Math.trunc(n)))).padStart(2, "0");
  return `${pad(h)}:${pad(m)}:${Number.isFinite(s) ? pad(s) : "00"}`;
}

function resolveStatusFromClockTimes(args: {
  ngay: string;
  gioVao?: string;
  gioRa?: string;
  fallbackStatus?: TrangThaiChamCong;
}): TrangThaiChamCong {
  const { ngay, gioVao, gioRa, fallbackStatus } = args;
  const isSunWork = isWorkingSunday(ngay);
  const shiftStart = getShiftStartTime(ngay);

  if (gioVao && gioRa) {
    const clockAnomaly = gioRa < gioVao;
    const [inH, inM] = gioVao.split(":").map(Number);
    const [outH, outM] = gioRa.split(":").map(Number);
    const durationHours = !clockAnomaly ? (outH * 60 + outM - (inH * 60 + inM)) / 60 : 8;
    const isHalfDay = !isSunWork && !clockAnomaly && (durationHours < 5.0 || gioRa < "12:30");
    if (isHalfDay) return "nua-cong";
    return isLateArrival(gioVao, shiftStart) ? "di-tre" : "di-lam";
  }

  if (gioVao) {
    const isAfternoon = !isSunWork && gioVao.slice(0, 5) >= "12:30";
    if (isAfternoon) return "nua-cong";
    return isLateArrival(gioVao, shiftStart) ? "di-tre" : "di-lam";
  }

  return fallbackStatus || "di-lam";
}

/**
 * Tạo bản ghi chấm công chuẩn xác khi Admin thao tác thay nhân sự
 * (Vào làm hộ / Kết thúc hộ / Đổi trạng thái / Chấm tăng ca / Chỉnh giờ trực tiếp trên lịch),
 * đảm bảo luôn cập nhật đủ gioVao / gioRa / trangThai để giao diện nhân sự đồng bộ ngay.
 */
export function buildAdminProxyAttendanceRecord(params: AdminProxyRecordParams): ChamCongRecord {
  const {
    employeeMaNV,
    boPhan,
    adminAuthUserId,
    ngay,
    todayIso,
    nowTime,
    nowIso,
    existing,
    action,
  } = params;

  const isToday = ngay === todayIso;
  const isSunWork = isWorkingSunday(ngay);
  const shiftStart = getShiftStartTime(ngay);
  const shiftEnd = getShiftEndTime(ngay);
  const baseId = existing?.id || `CC-${employeeMaNV}-${ngay}`;
  const baseAuthUserId = existing?.authUserId || adminAuthUserId;
  const baseBoPhan = existing?.boPhan || boPhan;
  const baseCreatedAt = existing?.createdAt || nowIso;

  if (action === "check_in") {
    const gioVao = existing?.gioVao || (isToday ? nowTime : shiftStart);
    const trangThai = resolveStatusFromClockTimes({ ngay, gioVao });
    return {
      id: baseId,
      maNV: employeeMaNV,
      authUserId: baseAuthUserId,
      boPhan: baseBoPhan,
      ngay,
      trangThai,
      gioVao,
      gioRa: existing?.gioRa,
      soGioTangCa: existing?.soGioTangCa || 0,
      ghiChu: params.ghiChu !== undefined ? params.ghiChu : existing?.ghiChu,
      createdAt: baseCreatedAt,
      updatedAt: nowIso,
    };
  }

  if (action === "check_out") {
    const gioVao = existing?.gioVao || shiftStart;
    const gioRa = existing?.gioRa || (isToday ? nowTime : shiftEnd);
    const trangThai = resolveStatusFromClockTimes({
      ngay,
      gioVao,
      gioRa,
      fallbackStatus: existing?.trangThai,
    });

    return {
      id: baseId,
      maNV: employeeMaNV,
      authUserId: baseAuthUserId,
      boPhan: baseBoPhan,
      ngay,
      trangThai,
      gioVao,
      gioRa,
      soGioTangCa: existing?.soGioTangCa || 0,
      ghiChu: params.ghiChu !== undefined ? params.ghiChu : existing?.ghiChu,
      createdAt: baseCreatedAt,
      updatedAt: nowIso,
    };
  }

  if (action === "custom_times") {
    const gioVao = normalizeClockTime(params.gioVao);
    const gioRa = normalizeClockTime(params.gioRa);
    const trangThai = resolveStatusFromClockTimes({
      ngay,
      gioVao,
      gioRa,
      fallbackStatus: existing?.trangThai,
    });

    return {
      id: baseId,
      maNV: employeeMaNV,
      authUserId: baseAuthUserId,
      boPhan: baseBoPhan,
      ngay,
      trangThai,
      gioVao,
      gioRa,
      soGioTangCa: existing?.soGioTangCa || 0,
      ghiChu: params.ghiChu !== undefined ? params.ghiChu : existing?.ghiChu,
      createdAt: baseCreatedAt,
      updatedAt: nowIso,
    };
  }

  if (action === "overtime") {
    const targetHours = Math.max(0, Math.round((Number(params.hours) || 0) * 100) / 100);
    const gioVao = existing?.gioVao || (targetHours > 0 ? shiftStart : undefined);
    const gioRa = existing?.gioRa || (targetHours > 0 ? shiftEnd : undefined);
    const trangThai: TrangThaiChamCong = existing?.trangThai || "di-lam";
    return {
      id: baseId,
      maNV: employeeMaNV,
      authUserId: baseAuthUserId,
      boPhan: baseBoPhan,
      ngay,
      trangThai,
      gioVao,
      gioRa,
      soGioTangCa: targetHours,
      ghiChu: params.ghiChu !== undefined ? params.ghiChu : existing?.ghiChu,
      createdAt: baseCreatedAt,
      updatedAt: nowIso,
    };
  }

  const nextStatus = params.trangThai || "di-lam";
  const isAbsent = nextStatus === "nghi-phep" || nextStatus === "nghi-khong-phep";
  return {
    id: baseId,
    maNV: employeeMaNV,
    authUserId: baseAuthUserId,
    boPhan: baseBoPhan,
    ngay,
    trangThai: nextStatus,
    gioVao: isAbsent ? undefined : existing?.gioVao || (isToday ? nowTime : shiftStart),
    gioRa: isAbsent ? undefined : existing?.gioRa,
    soGioTangCa: isAbsent ? 0 : existing?.soGioTangCa || 0,
    ghiChu: params.ghiChu !== undefined ? params.ghiChu : existing?.ghiChu,
    createdAt: baseCreatedAt,
    updatedAt: nowIso,
  };
}

/**
 * Hợp nhất dữ liệu Supabase với các bản ghi local đang chờ đồng bộ (pending)
 * để tránh mất dữ liệu chấm công sáng/chiều khi F5 hoặc rớt mạng tạm thời.
 */
export function mergeChamCongRecords(
  remote: ChamCongRecord[],
  localPending: ChamCongRecord[]
): ChamCongRecord[] {
  const byKey = new Map<string, ChamCongRecord>();
  for (const r of remote) {
    const key = chamCongNormalizedKey(r.maNV, r.ngay);
    const existing = byKey.get(key);
    if (!existing || r.updatedAt >= existing.updatedAt) {
      byKey.set(key, r);
    }
  }
  for (const p of localPending) {
    const key = chamCongNormalizedKey(p.maNV, p.ngay);
    const normalizedMaNV = p.maNV.trim().toUpperCase();
    const isSunWork = Boolean(p.ngay && isWorkingSunday(p.ngay));
    const normalizedPTrangThai: TrangThaiChamCong =
      isSunWork && p.trangThai === "nua-cong" ? "di-lam" : p.trangThai;
    const sanitizedP: ChamCongRecord = {
      ...p,
      maNV: normalizedMaNV,
      trangThai: normalizedPTrangThai,
    };

    const r = byKey.get(key);
    if (!r) {
      byKey.set(key, sanitizedP);
      continue;
    }
    const localNewer = p.updatedAt >= r.updatedAt;
    const localHasMoreCheckout = Boolean(p.gioRa && !r.gioRa);
    const localHasMoreCheckin = Boolean(p.gioVao && !r.gioVao);
    if (localNewer || localHasMoreCheckout || localHasMoreCheckin) {
      byKey.set(key, {
        ...sanitizedP,
        id: r.id || p.id,
        authUserId: r.authUserId || p.authUserId,
        gioVao: p.gioVao || r.gioVao,
        gioRa: p.gioRa || r.gioRa,
      });
    }
  }
  return Array.from(byKey.values()).sort((a, b) => b.ngay.localeCompare(a.ngay));
}
