// Real data from Excel v2 - Nhan_su + Doi_tac_NCC + Data_Setup
// Generated: 2026-07-23
import type { AccountAccess } from "./account-access";
import type { LenhCat, CongDoanItem } from "./lenh-cat-store";
import type { PhieuDatNccPhuLieu } from "./phieu-dat-ncc";

/** Local preview accounts: company scope within each role's existing permissions. */
export function createLocalStageAccounts(): AccountAccess[] {
  const stages = [
    ["ke-hoach", "Kế hoạch SX", "planner"],
    ["lenh-cat", "Lệnh cắt", "planner"],
    ["cat", "Tổ Cắt", "cutting"],
    ["in-theu", "In/Thêu", "printing"],
    ["may", "Tổ May", "sewing"],
    ["qc", "QC", "qc"],
    ["khuy-nut", "Khuy nút", "buttoning"],
    ["ui", "Tổ Ủi", "ironing"],
    ["dong-goi", "Đóng gói nhập kho", "packaging"],
    ["hoan-thien", "Hoàn thiện", "finishing"],
  ] as const;
  return stages.map(([stage, name, role], index) => ({
    id: `TK-LOCAL-${stage}`, name: `LOCAL · ${String(index + 1).padStart(2, "0")} · ${name}`,
    email: `local-${stage}@example.test`, roles: [role], kind: "employee",
    employeeCode: `NV-LOCAL-${stage}`, partnerCode: "", supplierCode: "",
    department: "SX-LOCAL", team: stage, scope: "COMPANY", active: true,
  }));
}

/** Opt-in fixtures for the isolated local test. Never seeded into Supabase. */
export function createAccountAssignmentTestData(adminId: string): { accounts: AccountAccess[]; production: LenhCat[]; purchases: PhieuDatNccPhuLieu[] } {
  const stages = [["cat", "Cắt", "cutting"], ["in_theu", "In/Thêu", "printing"], ["may_ao", "May áo", "sewing"], ["qc", "QC", "qc"], ["khuy_nut", "Khuy nút", "buttoning"], ["ui", "Ủi", "ironing"], ["dong_goi", "Đóng gói", "packaging"]] as const;
  const accounts: AccountAccess[] = stages.map(([id, name, role]) => ({ id: `TK-TEST-${id}`, name: `TEST · ${name} A`, email: `test-${id}@example.test`, roles: [role], kind: "employee", employeeCode: `NV-TEST-${id}`, partnerCode: "", supplierCode: "", department: "SX-TEST", team: `${id}-A`, scope: "ASSIGNED", active: true }));
  accounts.push({ ...accounts[0], id: "TK-TEST-cat-B", name: "TEST · Cắt B", email: "test-cat-b@example.test", employeeCode: "NV-TEST-cat-B", team: "cat-B" });
  for (const kind of ["partner", "supplier"] as const) for (const suffix of ["A", "B"]) accounts.push({ id: `TK-TEST-${kind}-${suffix}`, name: `TEST · ${kind === "partner" ? "Xưởng" : "NCC"} ${suffix}`, email: `test-${kind}-${suffix.toLowerCase()}@example.test`, roles: [kind], kind, employeeCode: "", partnerCode: kind === "partner" ? `DT-TEST-${suffix}` : "", supplierCode: kind === "supplier" ? `NCC-TEST-${suffix}` : "", department: "", team: "", scope: "ASSIGNED", active: true });
  const production: LenhCat[] = ["A", "B"].map(suffix => ({
    id: `LC-TEST-${suffix}`, loaiLenh: "HangNha", loaiSP: "AoTru", maSP: `SP-TEST-${suffix}`, tenSP: `Áo test phân công ${suffix}`, tongSL: 100, hanHoanThanh: "2026-09-30", tiLeSize: "1:1", trangThai: "DaTao", phienBanDinhMuc: 1, ngayTao: "2026-09-16", nguoiTao: adminId,
    phuTrachCat: suffix === "A" ? "NV-TEST-cat" : "NV-TEST-cat-B", phuTrachSX: adminId, userIds: [adminId], department: "SX-TEST",
    dsMau: [{ ten: "Đen", maVai: "", dinhMuc: 0, slDuKien: 100, ghiChu: "Dữ liệu test local", img: "", phanBoSize: [{ size: "M", sl: 50 }, { size: "L", sl: 50 }] }], dsPhuLieu: [], chiPhiCoDinh: {},
    phanCong: stages.map(([id, name]) => {
      const external = id === "may_ao";
      const employee = `TK-TEST-${id}${id === "cat" && suffix === "B" ? "-B" : ""}`;
      const assignee = accounts.find(item => item.id === (external ? `TK-TEST-partner-${suffix}` : employee))!;
      return { id, tenCongDoan: name, nguoiMa: external ? assignee.partnerCode : assignee.employeeCode, nguoiTen: assignee.name, loaiNguoi: external ? "xuong_ngoai" : "noi_bo", userIds: [assignee.id], department: "SX-TEST", team: assignee.team, donGia: 1000, soLuong: 100, thanhTien: 100000, daThanhToan: 0, conLai: 100000, trangThaiTT: "chua_tra", trangThaiCD: "cho_giao" } as CongDoanItem;
    }),
  }));
  const purchases: PhieuDatNccPhuLieu[] = ["A", "B"].map(suffix => ({ id: `PD-TEST-${suffix}`, maPhieu: `PD-TEST-${suffix}`, ngayDat: "2026-09-16", ngayGiao: "2026-09-30", nguoiTao: adminId, maKhachHang: "", maNcc: `NCC-TEST-${suffix}`, maVatTu: "VT-TEST", tenVatTu: "Vải test phân quyền", mauSac: "Đen", quyCach: "", donVi: "kg", soLuong: 100, donGiaMua: 100000, donGiaBan: 120000, phiVanChuyen: 0, chiPhiKhac: 0, thueVat: 0, giaoThangKhach: false, diaChiGiao: "Kho test", ghiChu: "Dữ liệu test local", hinhAnh: [], trangThai: "Đã gửi NCC", createdAt: "2026-09-16T00:00:00.000Z" }));
  return { accounts, production, purchases };
}

export type NhanSu = {
  stt: number;
  maNV: string;
  hoTen: string;
  boPhan: string;
  chucVu: string;
  ngaySinh: string;
  gioiTinh: string;
  cccd: string;
  ngayCap: string;
  noiCap: string;
  sdt: string;
  email: string;
  facebookUrl?: string; // 2026-08-08 - them link FB
  diaChiTT: string;
  diaChiTamTru: string;
  viTri: string;
  ngayVaoLam: string;
  loaiHD: string;
  tinhTrangHN: string;
  soTK: string;
  nganHang: string;
  mst: string;
  bhxh: string;
  trangThai: string;
  luongCB: number;
  loaiLuong: string;
};
export type DoiTac = {
  stt: number;
  maDT: string;
  tenDonVi: string;
  nguoiLH: string;
  sdt: string;
  email: string;
  diaChi: string;
  boPhan: string;
  chucVu: string;
  soTK: string;
  nganHang: string;
  mst: string;
  loaiDT: string;
  trangThai: "Đang hợp tác" | "Ít làm" | "Ngưng";
  congDoan: string;
  ghiChu: string;
};
export type LuongCung = {
  stt: number;
  hoTen: string;
  viecChinh: string;
  luongThang: number;
};
export type LuongSP = {
  stt: number;
  hoTen: string;
  viecChinh: string;
  donGia: string;
  ghiChu: string;
  rates?: { label: string; value: number }[];
};
export type NCC = {
  stt: number;
  ten: string;
  vaiTro: string;
  donGia: string;
  congNo: number;
};
export type KhachHang = {
  stt: number;
  maKH: string;
  ten: string;
  sdt: string;
  email?: string;
  diaChi?: string;
  mst?: string;
  congNo: number;
  rating?: number;
  ghiChu?: string;
};
// Dữ liệu khách hàng lấy trực tiếp từ Supabase (902 khách hàng)
export const KHACH_HANG_DATA: KhachHang[] = [];
// ========== 1. NHÂN SỰ HIỆN TẠI (5 NV) - từ Supabase ==========
export const NHAN_SU: NhanSu[] = [
  { stt: 1, maNV: "NV01", hoTen: "Hồ Minh Sang", boPhan: "Quản lý", chucVu: "Giám Đốc", ngaySinh: "1994-06-27", gioiTinh: "Nam", cccd: "051094015433", ngayCap: "", noiCap: "", sdt: "0774480916", email: "sang@mimin.vn", diaChiTT: "Thôn Bàu Chuốc, Bình Chánh, Bình Sơn, Quảng Ngãi", diaChiTamTru: "", viTri: "Giám Đốc", ngayVaoLam: "2020-01-01", loaiHD: "HĐ không xác định thời hạn", tinhTrangHN: "Đã đóng BHXH", soTK: "", nganHang: "", mst: "", bhxh: "7910000001", trangThai: "dang_lam", luongCB: 25000000, loaiLuong: "Thời gian" },
  { stt: 2, maNV: "NV02", hoTen: "Lê Định", boPhan: "Kho vận", chucVu: "Nhân viên", ngaySinh: "2004-09-23", gioiTinh: "Nam", cccd: "051094015433", ngayCap: "", noiCap: "", sdt: "0334047628", email: "dinh@mimin.vn", diaChiTT: "Thôn Hải Thế, Phong Hải, Phong Điền, Thừa Thiên Huế", diaChiTamTru: "", viTri: "Nhân viên Kho", ngayVaoLam: "2020-02-01", loaiHD: "HĐ có thời hạn", tinhTrangHN: "Đã đóng BHXH", soTK: "", nganHang: "", mst: "", bhxh: "7910000002", trangThai: "dang_lam", luongCB: 8000000, loaiLuong: "Thời gian" },
  { stt: 3, maNV: "NV03", hoTen: "Nguyễn Triết Khang", boPhan: "Sản xuất", chucVu: "Nhân Viên", ngaySinh: "2003-11-22", gioiTinh: "Nam", cccd: "051203013171", ngayCap: "", noiCap: "", sdt: "0354370534", email: "khang@mimin.vn", diaChiTT: "Thôn Quang Trung, Bình Sơn, Quảng Ngãi", diaChiTamTru: "", viTri: "Nhân viên Sản xuất", ngayVaoLam: "2020-03-01", loaiHD: "HĐ có thời hạn", tinhTrangHN: "Đã đóng BHXH", soTK: "", nganHang: "", mst: "", bhxh: "7910000003", trangThai: "dang_lam", luongCB: 7000000, loaiLuong: "Thời gian + Sản phẩm" },
  { stt: 4, maNV: "NV04", hoTen: "Lương Hoàng Phi", boPhan: "Quản lý", chucVu: "Quản Lý", ngaySinh: "1994-05-22", gioiTinh: "Nam", cccd: "079094005478", ngayCap: "", noiCap: "", sdt: "0938625594", email: "phi@mimin.vn", diaChiTT: "32/37 Gò Dầu, Tân Quý, Tân Phú, TPHCM", diaChiTamTru: "", viTri: "Quản Lý", ngayVaoLam: "2020-04-01", loaiHD: "HĐ không xác định thời hạn", tinhTrangHN: "Đã đóng BHXH", soTK: "", nganHang: "", mst: "", bhxh: "7910000004", trangThai: "dang_lam", luongCB: 12000000, loaiLuong: "Thời gian" },
  { stt: 5, maNV: "NV05", hoTen: "Trần Lương Hùng", boPhan: "Kinh doanh", chucVu: "Trưởng Phòng", ngaySinh: "1998-06-11", gioiTinh: "Nam", cccd: "034098013787", ngayCap: "", noiCap: "", sdt: "0835228999", email: "mrhung@mimin.vn", diaChiTT: "Sn37-39 Phan Bội Châu, Phường Thái Bình, Tỉnh Hưng Yên", diaChiTamTru: "", viTri: "Trưởng Phòng KD", ngayVaoLam: "2020-05-01", loaiHD: "HĐ không xác định thời hạn", tinhTrangHN: "Đã đóng BHXH", soTK: "", nganHang: "", mst: "", bhxh: "7910000005", trangThai: "dang_lam", luongCB: 12000000, loaiLuong: "Thời gian" },
];
// ========== 2. ĐỐI TÁC GIA CÔNG (35 đối tác) - từ Excel ==========
export const DOI_TAC: DoiTac[] = [
  { stt: 1, maDT: "GC-IN-001", tenDonVi: "Xưởng in/thêu/dập Bảo Ngân", nguoiLH: "Bảo Ngân", sdt: "978417243", email: "", diaChi: "b13/1a/15c ấp 2, xã tân vĩnh lộc, tphcm", boPhan: "Sản xuất", chucVu: "Công nhân", soTK: "", nganHang: "", mst: "", loaiDT: "doi_tac_gia_cong", trangThai: "Đang hợp tác", congDoan: "In / Thêu / Dập", ghiChu: "CCCD: --- - Cấp: --- - MST: ---" },
  { stt: 2, maDT: "GC-IN-002", tenDonVi: "Xưởng in/thêu/dập Hạnh", nguoiLH: "Hạnh", sdt: "374592478", email: "", diaChi: "ấp mỹ hòa 2, xuân thới sơn, hcm", boPhan: "Sản xuất", chucVu: "Công nhân", soTK: "", nganHang: "", mst: "", loaiDT: "doi_tac_gia_cong", trangThai: "Đang hợp tác", congDoan: "In / Thêu / Dập", ghiChu: "" },
  { stt: 3, maDT: "GC-IN-003", tenDonVi: "Xưởng in/thêu/dập Thanh Sơn", nguoiLH: "Thanh Sơn", sdt: "937557261", email: "", diaChi: "219/1/1 đường 12,bình tân", boPhan: "Sản xuất", chucVu: "Công nhân", soTK: "", nganHang: "", mst: "", loaiDT: "doi_tac_gia_cong", trangThai: "Đang hợp tác", congDoan: "In / Thêu / Dập", ghiChu: "" },
  { stt: 4, maDT: "GC-IN-004", tenDonVi: "Xưởng in/thêu/dập Tiến Đạt", nguoiLH: "Tiến Đạt", sdt: "987700589", email: "", diaChi: "48 nguyễn văn vinh, phú thạnh, hcm", boPhan: "Sản xuất", chucVu: "Công nhân", soTK: "", nganHang: "", mst: "", loaiDT: "doi_tac_gia_cong", trangThai: "Đang hợp tác", congDoan: "In / Thêu / Dập", ghiChu: "" },
  { stt: 5, maDT: "GC-IN-005", tenDonVi: "Xưởng in/thêu/dập Trung", nguoiLH: "Trung", sdt: "", email: "", diaChi: "khánh hòa nha trang", boPhan: "Sản xuất", chucVu: "Công nhân", soTK: "", nganHang: "", mst: "", loaiDT: "doi_tac_gia_cong", trangThai: "Đang hợp tác", congDoan: "In / Thêu / Dập", ghiChu: "" },
  { stt: 6, maDT: "GC-IN-006", tenDonVi: "Xưởng in/thêu/dập Vui", nguoiLH: "Vui", sdt: "373779959", email: "", diaChi: "đông hưng thuận 03, quận 12", boPhan: "Sản xuất", chucVu: "Công nhân", soTK: "", nganHang: "", mst: "", loaiDT: "doi_tac_gia_cong", trangThai: "Đang hợp tác", congDoan: "In / Thêu / Dập", ghiChu: "" },
  { stt: 7, maDT: "GC-IN-007", tenDonVi: "NGỌC QUÝ TP", nguoiLH: "Huỳnh Thanh Phong", sdt: "932003935", email: "", diaChi: "3/23, Hẻm 161, đường ĐHT02, Q. Tân Bình, TP.HCM", boPhan: "Sản xuất", chucVu: "Công nhân", soTK: "", nganHang: "", mst: "72085011458", loaiDT: "doi_tac_gia_cong", trangThai: "Đang hợp tác", congDoan: "In / Thêu / Dập", ghiChu: "CCCD: 072085011458 - Cấp: 10/02/2025 - MST: 072085011458" },
  { stt: 8, maDT: "GC-QUAN-001", tenDonVi: "NGUYỄN THỊ NGỌC DUNG", nguoiLH: "Nguyễn Thị Ngọc Dung", sdt: "383373415", email: "", diaChi: "Số 45C đường 26 ấp trung, Xã Tân Thông Hội, Huyện Củ Chi, TP.HCM", boPhan: "Sản xuất", chucVu: "Công nhân", soTK: "", nganHang: "", mst: "8898968687-001", loaiDT: "doi_tac_gia_cong", trangThai: "Đang hợp tác", congDoan: "May quần", ghiChu: "CCCD: 091183000355 - Cấp: 27/03/2022" },
  { stt: 9, maDT: "GC-QUAN-002", tenDonVi: "NHÀ MAY MINH VY", nguoiLH: "Tổng Thị Minh", sdt: "362044839", email: "", diaChi: "27/6C Hưng Lân, Xã Bà Điểm, TP.HCM", boPhan: "Sản xuất", chucVu: "Công nhân", soTK: "", nganHang: "", mst: "---", loaiDT: "doi_tac_gia_cong", trangThai: "Đang hợp tác", congDoan: "May quần", ghiChu: "CCCD: 38187008969 - Cấp: 25/08/2022" },
  { stt: 10, maDT: "GC-QUAN-003", tenDonVi: "Xưởng may quần anh Thơ", nguoiLH: "Tăng Văn Thơ", sdt: "766769562", email: "", diaChi: "Ấp 12, Xã Vĩnh Lộc, TP.Hồ Chí Minh", boPhan: "Sản xuất", chucVu: "Công nhân", soTK: "", nganHang: "", mst: "---", loaiDT: "doi_tac_gia_cong", trangThai: "Đang hợp tác", congDoan: "May quần", ghiChu: "CCCD: 83084003261" },
  { stt: 11, maDT: "GC-QUAN-004", tenDonVi: "LÊ THỊ HOÀI HƯƠNG", nguoiLH: "Lê Thị Hoài Hương", sdt: "941104007", email: "", diaChi: "Thôn Xuân Thuận, Xã Phú Xuân, Tỉnh Đăk Lăk", boPhan: "Sản xuất", chucVu: "Công nhân", soTK: "", nganHang: "", mst: "66190017850", loaiDT: "doi_tac_gia_cong", trangThai: "Đang hợp tác", congDoan: "May quần", ghiChu: "CCCD: 066190017850" },
  { stt: 12, maDT: "GC-TRON-001", tenDonVi: "Xưởng may tròn anh Trai", nguoiLH: "Nguyễn Ngọc Trai", sdt: "908908167", email: "", diaChi: "Ấp 19, Xã Vĩnh Lộc, Huyện Bình Chánh, TP.HCM", boPhan: "Sản xuất", chucVu: "Công nhân", soTK: "", nganHang: "", mst: "---", loaiDT: "doi_tac_gia_cong", trangThai: "Đang hợp tác", congDoan: "May áo tròn", ghiChu: "CCCD: 0520082013001" },
  { stt: 13, maDT: "GC-TRON-002", tenDonVi: "Xưởng may tròn chị Hằng", nguoiLH: "Hằng", sdt: "909802852", email: "", diaChi: "41/1C Hưng Lân, Bà Điểm, Hóc Môn", boPhan: "Sản xuất", chucVu: "Công nhân", soTK: "", nganHang: "", mst: "---", loaiDT: "doi_tac_gia_cong", trangThai: "Đang hợp tác", congDoan: "May áo tròn", ghiChu: "" },
  { stt: 14, maDT: "GC-TRON-003", tenDonVi: "Xưởng may tròn anh Chiến", nguoiLH: "Chiến", sdt: "986747344", email: "", diaChi: "1/8/13 Tân Thới Nhất 22, hẻm 123, Q.12", boPhan: "Sản xuất", chucVu: "Công nhân", soTK: "", nganHang: "", mst: "---", loaiDT: "doi_tac_gia_cong", trangThai: "Đang hợp tác", congDoan: "May áo tròn", ghiChu: "" },
  { stt: 15, maDT: "GC-TRON-004", tenDonVi: "Xưởng may tròn anh Thuận", nguoiLH: "Thuận", sdt: "903071501", email: "", diaChi: "28/10/15 KP40, Tân Thới Nhất 11, Q.12", boPhan: "Sản xuất", chucVu: "Công nhân", soTK: "", nganHang: "", mst: "---", loaiDT: "doi_tac_gia_cong", trangThai: "Đang hợp tác", congDoan: "May áo tròn", ghiChu: "" },
  { stt: 16, maDT: "GC-TRON-005", tenDonVi: "Xưởng may quang", nguoiLH: "Quang", sdt: "966670624", email: "", diaChi: "133/42 liên khu 4, khu phố 5, phường binh hưng hòa B, quận bình tân", boPhan: "Sản xuất", chucVu: "Công nhân", soTK: "", nganHang: "", mst: "---", loaiDT: "doi_tac_gia_cong", trangThai: "Đang hợp tác", congDoan: "May áo tròn", ghiChu: "" },
  { stt: 17, maDT: "GC-TRON-006", tenDonVi: "Xưởng may tròn cô Liên", nguoiLH: "Cô Liên", sdt: "0937522934", email: "", diaChi: "19/5 đường trần văn mười ấp 12 xã xuân thới thượng hóc môn", boPhan: "Sản xuất", chucVu: "Đối tác gia công", soTK: "", nganHang: "", mst: "---", loaiDT: "doi_tac_gia_cong", trangThai: "Đang hợp tác", congDoan: "May áo tròn", ghiChu: "Chuyên may áo cổ tròn (GC cô Liên cổ tròn)" },
  { stt: 18, maDT: "GC-TRON-007", tenDonVi: "Xưởng may ánh", nguoiLH: "đinh văn ánh", sdt: "", email: "", diaChi: "17/2 xtt 7-2-1 trần vưn mười, ấp 14, bà điểm, hcm", boPhan: "Sản xuất", chucVu: "Công nhân", soTK: "", nganHang: "", mst: "319106963", loaiDT: "doi_tac_gia_cong", trangThai: "Ngưng", congDoan: "May áo tròn", ghiChu: "" },
  { stt: 19, maDT: "GC-TRON-008", tenDonVi: "Xưởng may kiếm", nguoiLH: "Kiếm", sdt: "", email: "", diaChi: "", boPhan: "Sản xuất", chucVu: "Công nhân", soTK: "", nganHang: "", mst: "---", loaiDT: "doi_tac_gia_cong", trangThai: "Đang hợp tác", congDoan: "May áo tròn", ghiChu: "" },
  { stt: 20, maDT: "GC-TRON-009", tenDonVi: "Xưởng may kiên", nguoiLH: "Kiên", sdt: "", email: "", diaChi: "", boPhan: "Sản xuất", chucVu: "Công nhân", soTK: "", nganHang: "", mst: "---", loaiDT: "doi_tac_gia_cong", trangThai: "Đang hợp tác", congDoan: "May áo tròn", ghiChu: "" },
  { stt: 21, maDT: "GC-TRON-010", tenDonVi: "Xưởng may mộng", nguoiLH: "Mộng", sdt: "", email: "", diaChi: "", boPhan: "Sản xuất", chucVu: "Công nhân", soTK: "", nganHang: "", mst: "---", loaiDT: "doi_tac_gia_cong", trangThai: "Đang hợp tác", congDoan: "May áo tròn", ghiChu: "" },
  { stt: 22, maDT: "GC-TRON-011", tenDonVi: "Xưởng may phúc", nguoiLH: "lê hoàng phúc", sdt: "", email: "", diaChi: "", boPhan: "Sản xuất", chucVu: "Công nhân", soTK: "", nganHang: "", mst: "---", loaiDT: "doi_tac_gia_cong", trangThai: "Đang hợp tác", congDoan: "May áo tròn", ghiChu: "" },
  { stt: 23, maDT: "GC-TRON-012", tenDonVi: "Xưởng may thắng", nguoiLH: "Thắng", sdt: "", email: "", diaChi: "", boPhan: "Sản xuất", chucVu: "Công nhân", soTK: "", nganHang: "", mst: "---", loaiDT: "doi_tac_gia_cong", trangThai: "Đang hợp tác", congDoan: "May áo tròn", ghiChu: "" },
  { stt: 24, maDT: "GC-TRON-013", tenDonVi: "Xưởng may thiện", nguoiLH: "Thiện", sdt: "", email: "", diaChi: "", boPhan: "Sản xuất", chucVu: "Công nhân", soTK: "", nganHang: "", mst: "---", loaiDT: "doi_tac_gia_cong", trangThai: "Đang hợp tác", congDoan: "May áo tròn", ghiChu: "" },
  { stt: 25, maDT: "GC-TRON-014", tenDonVi: "Xưởng may trí", nguoiLH: "Trí", sdt: "", email: "", diaChi: "", boPhan: "Sản xuất", chucVu: "Công nhân", soTK: "", nganHang: "", mst: "---", loaiDT: "doi_tac_gia_cong", trangThai: "Đang hợp tác", congDoan: "May áo tròn", ghiChu: "" },
  { stt: 26, maDT: "GC-TRU-001", tenDonVi: "NGUYỄN THỊ NGỌC LIỄU", nguoiLH: "Nguyễn Thị Ngọc Liễu", sdt: "933305465", email: "", diaChi: "594/59 Âu Cơ, KP 4, P. Bảy Hiền, TP.HCM", boPhan: "Sản xuất", chucVu: "Công nhân", soTK: "", nganHang: "", mst: "83182011101", loaiDT: "doi_tac_gia_cong", trangThai: "Đang hợp tác", congDoan: "May áo trụ", ghiChu: "CCCD: 083182011101" },
  { stt: 27, maDT: "GC-TRU-002", tenDonVi: "Xưởng may trụ anh Tý Sơn", nguoiLH: "Nguyễn Hữu Kim Ly Sơn", sdt: "794953483", email: "", diaChi: "Nhà không số ấp 29, Xã Tân Vĩnh Lộc, TP.HCM", boPhan: "Sản xuất", chucVu: "Công nhân", soTK: "", nganHang: "", mst: "---", loaiDT: "doi_tac_gia_cong", trangThai: "Đang hợp tác", congDoan: "May áo trụ", ghiChu: "CCCD: 066188019712" },
  { stt: 28, maDT: "GC-TRU-003", tenDonVi: "Xưởng may trụ anh Duẩn", nguoiLH: "Dương Xuân Duẩn", sdt: "966266775", email: "", diaChi: "Đường N11, tổ 1 KP 2, P. Thới Hòa, TP.HCM", boPhan: "Sản xuất", chucVu: "Công nhân", soTK: "", nganHang: "", mst: "---", loaiDT: "doi_tac_gia_cong", trangThai: "Đang hợp tác", congDoan: "May áo trụ", ghiChu: "CCCD: 034086003445" },
  { stt: 29, maDT: "GC-TRU-004", tenDonVi: "Xưởng may cổ trụ anh Toàn", nguoiLH: "Anh Toàn", sdt: "0799962940", email: "", diaChi: "59/10H ấp7 xã Bà Điểm", boPhan: "Sản xuất", chucVu: "Đối tác gia công", soTK: "", nganHang: "", mst: "---", loaiDT: "doi_tac_gia_cong", trangThai: "Đang hợp tác", congDoan: "May áo trụ", ghiChu: "" },
  { stt: 30, maDT: "GC-TRU-005", tenDonVi: "THÔNG THƯƠNG", nguoiLH: "Nguyễn Văn Thông", sdt: "933305465", email: "", diaChi: "28/8 Ấp 46, Xã Hóc Môn, TP.HCM", boPhan: "Sản xuất", chucVu: "Công nhân", soTK: "", nganHang: "", mst: "86090005870", loaiDT: "doi_tac_gia_cong", trangThai: "Đang hợp tác", congDoan: "May áo trụ", ghiChu: "CCCD: 086090005870" },
  { stt: 31, maDT: "GC-TRU-006", tenDonVi: "Xưởng may trụ cô Cúc", nguoiLH: "Cúc", sdt: "907869422", email: "", diaChi: "1/5B KP49 Nguyễn Văn Quá, P.Đông Hưng Thuận", boPhan: "Sản xuất", chucVu: "Công nhân", soTK: "", nganHang: "", mst: "---", loaiDT: "doi_tac_gia_cong", trangThai: "Đang hợp tác", congDoan: "May áo trụ", ghiChu: "" },
  { stt: 32, maDT: "GC-TRU-007", tenDonVi: "Xưởng may trụ anh Sản", nguoiLH: "Nguyễn Gia Sản", sdt: "906042853", email: "", diaChi: "Tổ 16 đường Lê Văn Chi, Linh Xuân", boPhan: "Sản xuất", chucVu: "Công nhân", soTK: "", nganHang: "", mst: "---", loaiDT: "doi_tac_gia_cong", trangThai: "Đang hợp tác", congDoan: "May áo trụ", ghiChu: "CCCD: 030080000661" },
  { stt: 33, maDT: "GC-TRU-008", tenDonVi: "Xưởng may bình", nguoiLH: "Bình", sdt: "", email: "", diaChi: "", boPhan: "Sản xuất", chucVu: "Công nhân", soTK: "", nganHang: "", mst: "---", loaiDT: "doi_tac_gia_cong", trangThai: "Đang hợp tác", congDoan: "May áo trụ", ghiChu: "" },
  { stt: 34, maDT: "GC-TRU-009", tenDonVi: "Xưởng may hiền", nguoiLH: "Hiền", sdt: "352186386", email: "", diaChi: "ấp mới 1, xã myc hạnh nam huyện đức hòa, long an", boPhan: "Sản xuất", chucVu: "Công nhân", soTK: "", nganHang: "", mst: "---", loaiDT: "doi_tac_gia_cong", trangThai: "Đang hợp tác", congDoan: "May áo trụ", ghiChu: "" },
  { stt: 35, maDT: "GC-TRU-010", tenDonVi: "Xưởng may toản", nguoiLH: "Toản", sdt: "942044799", email: "", diaChi: "30 đường tk8, ấp tiền lân, bà ddiemr, hóc môn", boPhan: "Sản xuất", chucVu: "Công nhân", soTK: "", nganHang: "", mst: "313905409", loaiDT: "doi_tac_gia_cong", trangThai: "Ngưng", congDoan: "May áo trụ", ghiChu: "" },
  { stt: 36, maDT: "GC-TRU-008", tenDonVi: "GC chị Vân cổ tròn trụ", nguoiLH: "Vân Anh", sdt: "0903627835", email: "", diaChi: "442/20/44 quốc lộ 1A, phường An Phú Đông, quận 12", boPhan: "Sản xuất", chucVu: "Đối tác gia công", soTK: "", nganHang: "", mst: "---", loaiDT: "doi_tac_gia_cong", trangThai: "Đang hợp tác", congDoan: "May áo trụ", ghiChu: "Chuyên may cổ tròn, cổ trụ" },
  { stt: 37, maDT: "GC-TRON-015", tenDonVi: "Xưởng may áo tròn anh Lanh", nguoiLH: "Anh Lanh", sdt: "0868344679", email: "", diaChi: "A5/82g Ấp 1, Liên Ấp 1-2, Xã Vĩnh Lộc, Bình Chánh", boPhan: "Sản xuất", chucVu: "Đối tác gia công", soTK: "", nganHang: "", mst: "---", loaiDT: "doi_tac_gia_cong", trangThai: "Đang hợp tác", congDoan: "May áo tròn", ghiChu: "Chuyên may áo cổ tròn" },
];
// ========== DANH SÁCH NHÀ CUNG CẤP VẢI / PHỤ LIỆU ==========
export const NHA_CUNG_CAP = [
  { maNCC: "NCC-001", tenDonVi: "Công ty Dệt kim Đông Xuân" },
  { maNCC: "NCC-002", tenDonVi: "Nhà máy dệt Thái Tuấn" },
  { maNCC: "NCC-003", tenDonVi: "Nhà cung cấp vải sợi Hưng Thịnh" },
  { maNCC: "NCC-004", tenDonVi: "Công ty Phụ liệu may mặc YKK" },
  { maNCC: "NCC-005", tenDonVi: "Chợ vải Soái Kình Lâm - Sạp A1" },
  { maNCC: "NCC-006", tenDonVi: "Công ty CP Dệt May Đầu Tư Thương Mại Hoà Thọ" },
];
// ========== 3. LOOKUP DATA (Bộ phận + Chức vụ) ==========
export const BO_PHAN: string[] = [
  "Ban Giám Đốc", "Kinh doanh", "Sản xuất", "Kế toán", "Nhân sự", "Kho vận", "Marketing", "Thiết kế", "IT",
];
export const CHUC_VU: string[] = [
  "Giám đốc", "Phó Giám đốc", "Trưởng phòng", "Phó phòng", "Tổ trưởng", "Nhân viên", "Công nhân", "Thực tập sinh",
];
// ========== 4. LƯƠNG CỨNG (giữ từ data cũ) ==========
export const LUONG_CUNG: LuongCung[] = [
  { stt: 8, hoTen: "BÙI THỊ THANH", viecChinh: "Kế toán điều phối SX", luongThang: 8_000_000 },
  { stt: 9, hoTen: "ĐỖ THỊ HUYỀN", viecChinh: "QL Khách hàng Sỉ", luongThang: 7_000_000 },
  { stt: 10, hoTen: "NGUYỄN NGỌC CẨM VY", viecChinh: "Content - Media", luongThang: 8_000_000 },
  { stt: 11, hoTen: "HUỲNH XUÂN HÒA", viecChinh: "Chưa phân công", luongThang: 10_000_000 },
  { stt: 12, hoTen: "NGUYỄN QUỐC HẬU", viecChinh: "Nhân viên Kho", luongThang: 7_000_000 },
  { stt: 13, hoTen: "NGUYỄN THỊ HOÀNG OANH", viecChinh: "Chưa phân công", luongThang: 12_000_000 },
];
// ========== 5. LƯƠNG SẢN PHẨM (giữ từ data cũ) ==========
export const LUONG_SP: LuongSP[] = [
  { stt: 1, hoTen: "Nguyễn Văn Ruộng", viecChinh: "Khuy nút", donGia: "750", ghiChu: "Áp dụng chung", rates: [{ label: "Mỗi nút", value: 750 }] },
  { stt: 2, hoTen: "Nguyễn Minh Đức", viecChinh: "Ủi", donGia: "800/700/600", ghiChu: "Áo trụ: 800, Áo tròn: 700, Quần: 600", rates: [
    { label: "Áo trụ", value: 800 }, { label: "Áo tròn", value: 700 }, { label: "Quần", value: 600 },
  ] },
  { stt: 3, hoTen: "Lê Định", viecChinh: "Ủi", donGia: "800/700/600", ghiChu: "Áo trụ: 800, Áo tròn: 700, Quần: 600", rates: [
    { label: "Áo trụ", value: 800 }, { label: "Áo tròn", value: 700 }, { label: "Quần", value: 600 },
  ] },
  { stt: 4, hoTen: "Trương Minh Tâm", viecChinh: "Ủi", donGia: "800/700/600", ghiChu: "Áo trụ: 800, Áo tròn: 700, Quần: 600", rates: [
    { label: "Áo trụ", value: 800 }, { label: "Áo tròn", value: 700 }, { label: "Quần", value: 600 },
  ] },
  { stt: 5, hoTen: "Nguyễn Thị Mỹ Nhi", viecChinh: "Gấp xếp", donGia: "1300/800/1500/1000", ghiChu: "Bộ thường: 1300, Áo thường: 800, Bộ trắng: 1500, Áo trắng: 1000", rates: [
    { label: "Bộ thường", value: 1300 }, { label: "Áo thường", value: 800 }, { label: "Bộ trắng", value: 1500 }, { label: "Áo trắng", value: 1000 },
  ] },
  { stt: 6, hoTen: "Võ Thị Mỹ Phương", viecChinh: "Gấp xếp", donGia: "1300/800/1500/1000", ghiChu: "Bộ thường: 1300, Áo thường: 800, Bộ trắng: 1500, Áo trắng: 1000", rates: [
    { label: "Bộ thường", value: 1300 }, { label: "Áo thường", value: 800 }, { label: "Bộ trắng", value: 1500 }, { label: "Áo trắng", value: 1000 },
  ] },
  { stt: 7, hoTen: "Nguyễn Thị Bé", viecChinh: "Gấp xếp", donGia: "1300/800/1500/1000", ghiChu: "Bộ thường: 1300, Áo thường: 800, Bộ trắng: 1500, Áo trắng: 1000", rates: [
    { label: "Bộ thường", value: 1300 }, { label: "Áo thường", value: 800 }, { label: "Bộ trắng", value: 1500 }, { label: "Áo trắng", value: 1000 },
  ] },
  { stt: 14, hoTen: "PHẠM VĂN ĐỆ", viecChinh: "Cắt", donGia: "1400/1200/900", ghiChu: "Áo trụ: 1400, Áo tròn: 1200, Quần: 900", rates: [
    { label: "Áo trụ", value: 1400 }, { label: "Áo tròn", value: 1200 }, { label: "Quần", value: 900 },
  ] },
  { stt: 15, hoTen: "DƯƠNG TẤN VĨNH", viecChinh: "Cắt", donGia: "1400/1200/900", ghiChu: "Áo trụ: 1400, Áo tròn: 1200, Quần: 900", rates: [
    { label: "Áo trụ", value: 1400 }, { label: "Áo tròn", value: 1200 }, { label: "Quần", value: 900 },
  ] },
  { stt: 16, hoTen: "NGUYỄN QUỐC MINH", viecChinh: "Cắt", donGia: "1400/1200/900", ghiChu: "Áo trụ: 1400, Áo tròn: 1200, Quần: 900", rates: [
    { label: "Áo trụ", value: 1400 }, { label: "Áo tròn", value: 1200 }, { label: "Quần", value: 900 },
  ] },
  { stt: 17, hoTen: "TRƯƠNG VĂN NHẪN", viecChinh: "Cắt", donGia: "1400/1200/900", ghiChu: "Áo trụ: 1400, Áo tròn: 1200, Quần: 900", rates: [
    { label: "Áo trụ", value: 1400 }, { label: "Áo tròn", value: 1200 }, { label: "Quần", value: 900 },
  ] },
];
// ========== 6. NHÀ CUNG CẤP (16 NCC) ==========
export const NCCS: NCC[] = [
  { stt: 1, ten: "Công ty Lucky Avanti", vaiTro: "Bán sợi", donGia: "", congNo: 0 },
  { stt: 2, ten: "Công ty TNHH Thương mại Quốc tế Sammoon", vaiTro: "Bán sợi", donGia: "", congNo: 909_052_000 },
  { stt: 3, ten: "Công ty TNHH Sản xuất Thương mại Dệt May Hải Dương", vaiTro: "Dệt", donGia: "10.000 đ/kg", congNo: 183_944_000 },
  { stt: 4, ten: "Công ty TNHH Một thành viên Dệt Nhuộm Thái Thành", vaiTro: "Nhuộm", donGia: "", congNo: 0 },
  { stt: 5, ten: "Công ty Cổ phần Dệt Nhuộm Phú Long", vaiTro: "Bo cổ", donGia: "", congNo: 184_369_120 },
  { stt: 6, ten: "Hộ kinh doanh Vũ Văn Hiệp", vaiTro: "Bo cổ", donGia: "", congNo: 74_315_000 },
  { stt: 7, ten: "Công ty TNHH Phụ liệu May mặc Tường Vy", vaiTro: "Thun & Giấy gấp xếp", donGia: "", congNo: 10_200_000 },
  { stt: 8, ten: "Công ty TNHH Thương mại Dịch vụ Hằng Lữ", vaiTro: "Dây kéo", donGia: "", congNo: 91_500_000 },
  { stt: 9, ten: "(chưa có tên) — Dây xỏ mạc", vaiTro: "Dây xỏ mạc", donGia: "", congNo: 0 },
  { stt: 10, ten: "(chưa có tên) — Dây luồn quần", vaiTro: "Dây luồn quần", donGia: "", congNo: 0 },
  { stt: 11, ten: "Công ty TNHH Sản xuất và Thương mại Nhãn mác Hải Nam", vaiTro: "Nhãn thẻ bài", donGia: "", congNo: 0 },
  { stt: 12, ten: "Công ty TNHH In ấn Thông Anh", vaiTro: "Nhãn size", donGia: "", congNo: 21_047_904 },
  { stt: 13, ten: "Công ty TNHH Sản xuất Kinh doanh Thương mại Bao bì Đại Hoàng Phúc", vaiTro: "Túi zip", donGia: "", congNo: 0 },
  { stt: 14, ten: "CÔNG TY GIGATEX = Dệt Nhuộm Thái Thành (anh Hùng)", vaiTro: "Nhuộm", donGia: "", congNo: 639_347_450 },
  { stt: 15, ten: "CÔNG TY TNHH DỆT BO HẢI ÂU", vaiTro: "Bo cổ", donGia: "", congNo: 31_795_000 },
  { stt: 16, ten: "CÔNG TY TNHH BAO BÌ PHÚC VINH", vaiTro: "Khác", donGia: "", congNo: 3_450_000 },
];
// ========== HELPERS ==========
export const formatVND = (n: number) => {
  const safe = Number(n) || 0;
  if (safe === 0) return "0 đ";
  return safe.toLocaleString("vi-VN") + " đ";
};
export const formatVNDShort = (n: number) => {
  const safe = Number(n) || 0;
  if (safe === 0) return "0";
  // Trước đây dùng .toFixed(0) cho "tr" -> làm tròn cụt mất hết phần thập
  // phân (VD 7.400.000đ hiển thị "7 tr" như đúng 7.000.000đ, sai lệch tới
  // gần 1 triệu ở trường hợp xấu nhất). toLocaleString maximumFractionDigits
  // giữ tối đa 1-2 chữ số thập phân khi cần, không thêm ".0" thừa khi số tròn.
  if (safe >= 1_000_000_000) {
    return (safe / 1_000_000_000).toLocaleString("vi-VN", { maximumFractionDigits: 2 }) + " tỷ";
  }
  if (safe >= 1_000_000) {
    return (safe / 1_000_000).toLocaleString("vi-VN", { maximumFractionDigits: 1 }) + " tr";
  }
  return safe.toLocaleString("vi-VN") + " đ";
};
// ========== 7. KHO VẢI (29 loại vải) ==========
export type ThuongHieuVai = "manpj" | "polomimin";

export type KhoVai = {
  maVT: string; tenVT: string; loai: string; dvt: string;
  donGia: number; tonKho: number; tonToiThieu: number;
  kho: string; mauSac: string; ghiChu: string; hinhAnh?: string;
  soCayNhap: number; tonCay: number;
  // === P2 - 2026-08-07 - Hao hut mac dinh theo vai ===
  tyLeHaoHut?: number; // % (VD: 3 = 3%)
  // === 2026-08-15 - Chuẩn hóa danh mục vải (a Sang) ===
  // maVT (mã cũ) GIỮ NGUYÊN làm khóa nội bộ - không đổi vì đã có dữ liệu thật
  // tham chiếu theo mã cũ trong Supabase (giao_dich_kho, lệnh cắt đã lưu).
  // maMoi/tenChuan/mauChuan chỉ là nhãn hiển thị chuẩn hóa, không thay khóa.
  maMoi?: string;      // Mã vải mới chuẩn hóa, VD: "VAI09"
  tenChuan?: string;   // Tên vải chuẩn, VD: "XÁM CHÌ 035"
  mauChuan?: string;   // Màu chuẩn dùng cho SKU/màu phối, VD: "Xám chì"
  metTrenKg?: number;  // Định lượng vải (Ví dụ: 1kg = 4m)
  /** Phân loại thương hiệu/chủ sở hữu: Vải ManPJ hoặc Vải của Polomimin */
  thuongHieu?: ThuongHieuVai;
  /** Mã màu nội bộ / NCC (VD: M-01, 029...) */
  maMau?: string;
  /** Mã màu Pantone (Ptn) (VD: 19-4024 TCX...) */
  maMauPtn?: string;
};
export const KHO_VAI: KhoVai[] = [
  { maVT: "V-XAMCHI035", tenVT: "XÁM CHÌ 035", loai: "Vải", dvt: "kg", donGia: 74000.0, tonKho: 0.0, tonToiThieu: 0.0, kho: "Kho vải", mauSac: "Xám chì", ghiChu: "Vải chính", soCayNhap: 0.0, tonCay: 0.0, maMoi: "VAI09", tenChuan: "XÁM CHÌ 035", mauChuan: "Xám chì" },
  { maVT: "V-XANHDENCM", tenVT: "XANH ĐEN CM", loai: "Vải", dvt: "kg", donGia: 96000.0, tonKho: 0.0, tonToiThieu: 0.0, kho: "Kho vải", mauSac: "Xanh đen", ghiChu: "Vải chính", soCayNhap: 0.0, tonCay: 0.0, maMoi: "VAI11", tenChuan: "XANH ĐEN CM", mauChuan: "Xanh đen" },
  { maVT: "V-MAU11", tenVT: "MÀU 11", loai: "Vải", dvt: "kg", donGia: 75000.0, tonKho: 0.0, tonToiThieu: 0.0, kho: "Kho vải", mauSac: "Màu 11", ghiChu: "Vải chính", soCayNhap: 0.0, tonCay: 0.0, maMoi: "VAI13", tenChuan: "MÀU 11", mauChuan: "Màu 11" },
  { maVT: "V-XAM6", tenVT: "XÁM 6 ( 005)", loai: "Vải", dvt: "kg", donGia: 67500.0, tonKho: 0.0, tonToiThieu: 0.0, kho: "Kho vải", mauSac: "Xám", ghiChu: "Vải chính", soCayNhap: 0.0, tonCay: 0.0 },
  { maVT: "V-BO068", tenVT: "BÒ (068) 26", loai: "Vải", dvt: "kg", donGia: 75000.0, tonKho: 0.0, tonToiThieu: 0.0, kho: "Kho vải", mauSac: "Bò", ghiChu: "Vải chính", soCayNhap: 0.0, tonCay: 0.0, maMoi: "VAI20", tenChuan: "BÒ 068", mauChuan: "Bò" },
  { maVT: "V-XAMMON109", tenVT: "XÁM MÔN 109", loai: "Vải", dvt: "kg", donGia: 0.0, tonKho: 0.0, tonToiThieu: 0.0, kho: "Kho vải", mauSac: "Xám môn", ghiChu: "Vải chính", soCayNhap: 0.0, tonCay: 0.0, maMoi: "VAI32", tenChuan: "XÁM MÔN 109", mauChuan: "Xám môn" },
  { maVT: "V-DAUXANH114", tenVT: "ĐẬU XANH 114", loai: "Vải", dvt: "kg", donGia: 0.0, tonKho: 0.0, tonToiThieu: 0.0, kho: "Kho vải", mauSac: "Đậu xanh", ghiChu: "Vải chính", soCayNhap: 0.0, tonCay: 0.0, maMoi: "VAI33", tenChuan: "ĐẬU XANH 114", mauChuan: "Đậu xanh" },
  { maVT: "V-DO112", tenVT: "ĐỎ 112", loai: "Vải", dvt: "kg", donGia: 96000.0, tonKho: 0.0, tonToiThieu: 0.0, kho: "Kho vải", mauSac: "Đỏ", ghiChu: "Vải chính", soCayNhap: 0.0, tonCay: 0.0, maMoi: "VAI34", tenChuan: "ĐỎ 112", mauChuan: "Đỏ" },
  { maVT: "V-XAMXANH111", tenVT: "XÁM XANH 111", loai: "Vải", dvt: "kg", donGia: 0.0, tonKho: 0.0, tonToiThieu: 0.0, kho: "Kho vải", mauSac: "Xám xanh", ghiChu: "Vải chính", soCayNhap: 0.0, tonCay: 0.0, maMoi: "VAI31", tenChuan: "XÁM XANH 111", mauChuan: "Xám xanh" },
  { maVT: "V-TRANG003", tenVT: "TRẮNG 003(1)", loai: "Vải", dvt: "kg", donGia: 69000.0, tonKho: 0.0, tonToiThieu: 0.0, kho: "Kho vải", mauSac: "Trắng", ghiChu: "Vải chính", soCayNhap: 0.0, tonCay: 0.0, maMoi: "VAI01", tenChuan: "TRẮNG 003", mauChuan: "Trắng" },
  { maVT: "V-COUA044", tenVT: "CỔ UẢ 044", loai: "Vải", dvt: "kg", donGia: 71000.0, tonKho: 0.0, tonToiThieu: 0.0, kho: "Kho vải", mauSac: "Cổ uả", ghiChu: "Vải chính", soCayNhap: 0.0, tonCay: 0.0, maMoi: "VAI07", tenChuan: "CỔ ÚA 044", mauChuan: "Cổ úa" },
  { maVT: "V-XANHNGOC", tenVT: "XANH NGỌC", loai: "Vải", dvt: "kg", donGia: 0.0, tonKho: 0.0, tonToiThieu: 0.0, kho: "Kho vải", mauSac: "Xanh ngọc", ghiChu: "Vải chính", soCayNhap: 0.0, tonCay: 0.0, maMoi: "VAI40", tenChuan: "XANH NGỌC", mauChuan: "Xanh ngọc" },
  { maVT: "V-XANHBICH", tenVT: "VẢI XANH BÍCH", loai: "Vải", dvt: "kg", donGia: 91000.0, tonKho: 0.0, tonToiThieu: 0.0, kho: "Kho vải", mauSac: "Xanh bích", ghiChu: "Vải chính", soCayNhap: 0.0, tonCay: 0.0, maMoi: "VAI39", tenChuan: "XANH BÍCH", mauChuan: "Xanh bích" },
  { maVT: "V-XAMLO061", tenVT: "XÁM LỢT 061", loai: "Vải", dvt: "kg", donGia: 72000.0, tonKho: 0.0, tonToiThieu: 0.0, kho: "Kho vải", mauSac: "Xám lợt", ghiChu: "Vải chính", soCayNhap: 0.0, tonCay: 0.0, maMoi: "VAI19", tenChuan: "XÁM LỢT 061", mauChuan: "Xám lợt" },
  { maVT: "V-KEM3", tenVT: "KEM 3", loai: "Vải", dvt: "kg", donGia: 69000.0, tonKho: 0.0, tonToiThieu: 0.0, kho: "Kho vải", mauSac: "Kem", ghiChu: "Vải chính", soCayNhap: 0.0, tonCay: 0.0, maMoi: "VAI03", tenChuan: "KEM 3", mauChuan: "Kem" },
  { maVT: "V-CACAO21", tenVT: "CACAO 21", loai: "Vải", dvt: "kg", donGia: 71000.0, tonKho: 0.0, tonToiThieu: 0.0, kho: "Kho vải", mauSac: "Cacao", ghiChu: "Vải chính", soCayNhap: 0.0, tonCay: 0.0, maMoi: "VAI17", tenChuan: "CACAO 21", mauChuan: "Cacao" },
  { maVT: "V-XAMCHI066", tenVT: "XÁM CHÌ 066 ( 20 )", loai: "Vải", dvt: "kg", donGia: 74000.0, tonKho: 0.0, tonToiThieu: 0.0, kho: "Kho vải", mauSac: "Xám chì", ghiChu: "Vải chính", soCayNhap: 0.0, tonCay: 0.0, maMoi: "VAI15", tenChuan: "XÁM CHÌ 066 (20)", mauChuan: "Xám chì" },
  { maVT: "V-DAXANH", tenVT: "ĐÁ XANH", loai: "Vải", dvt: "kg", donGia: 71000.0, tonKho: 0.0, tonToiThieu: 0.0, kho: "Kho vải", mauSac: "Đá xanh", ghiChu: "Vải chính", soCayNhap: 0.0, tonCay: 0.0, maMoi: "VAI23", tenChuan: "ĐÁ XANH", mauChuan: "Đá xanh" },
  { maVT: "V-XAMTRANG2", tenVT: "XÁM TRẮNG 2", loai: "Vải", dvt: "kg", donGia: 64000.0, tonKho: 0.0, tonToiThieu: 0.0, kho: "Kho vải", mauSac: "Xám trắng", ghiChu: "Vải chính", soCayNhap: 0.0, tonCay: 0.0, maMoi: "VAI02", tenChuan: "XÁM TRẮNG 2", mauChuan: "Xám trắng" },
  { maVT: "V-XANHDENTH", tenVT: "XANH ĐEN THƯỜNG", loai: "Vải", dvt: "kg", donGia: 69000.0, tonKho: 0.0, tonToiThieu: 0.0, kho: "Kho vải", mauSac: "Xanh đen", ghiChu: "Vải chính", soCayNhap: 0.0, tonCay: 0.0, maMoi: "VAI12", tenChuan: "XANH ĐEN THƯỜNG", mauChuan: "Xanh đen" },
  { maVT: "V-VANG14", tenVT: "VÀNG 14", loai: "Vải", dvt: "kg", donGia: 71000.0, tonKho: 0.0, tonToiThieu: 0.0, kho: "Kho vải", mauSac: "Vàng", ghiChu: "Vải chính", soCayNhap: 0.0, tonCay: 0.0, maMoi: "VAI22", tenChuan: "VÀNG 14", mauChuan: "Vàng" },
  { maVT: "V-XAMCHI035N", tenVT: "Poly Nano Xám 035", loai: "Vải", dvt: "kg", donGia: 70000.0, tonKho: 0.0, tonToiThieu: 0.0, kho: "Kho vải", mauSac: "Xám", ghiChu: "Vải chính", soCayNhap: 0.0, tonCay: 0.0, maMoi: "VAI24", tenChuan: "POLY NANO XÁM 035", mauChuan: "Xám chì" },
  { maVT: "V-DENNANO", tenVT: "Poly Nano Đen", loai: "Vải", dvt: "kg", donGia: 91000.0, tonKho: 0.0, tonToiThieu: 0.0, kho: "Kho vải", mauSac: "Đen", ghiChu: "Vải chính", soCayNhap: 0.0, tonCay: 0.0, maMoi: "VAI25", tenChuan: "POLY NANO ĐEN", mauChuan: "Đen" },
  { maVT: "V-XAMNANO", tenVT: "Poly Nano Xám", loai: "Vải", dvt: "kg", donGia: 71000.0, tonKho: 0.0, tonToiThieu: 0.0, kho: "Kho vải", mauSac: "Xám", ghiChu: "Vải chính", soCayNhap: 0.0, tonCay: 0.0, maMoi: "VAI27", tenChuan: "POLY NANO XÁM", mauChuan: "Xám" },
  { maVT: "V-REUNANO", tenVT: "Poly Nano Rêu", loai: "Vải", dvt: "kg", donGia: 71000.0, tonKho: 0.0, tonToiThieu: 0.0, kho: "Kho vải", mauSac: "Rêu", ghiChu: "Vải chính", soCayNhap: 0.0, tonCay: 0.0, maMoi: "VAI28", tenChuan: "POLY NANO RÊU", mauChuan: "Rêu" },
  { maVT: "V-2DADEN", tenVT: "VẢI 2DA ĐEN", loai: "Vải", dvt: "kg", donGia: 69000.0, tonKho: 0.0, tonToiThieu: 0.0, kho: "Kho vải", mauSac: "Đen", ghiChu: "Vải chính", soCayNhap: 0.0, tonCay: 0.0, maMoi: "VAI38", tenChuan: "VẢI 2DA ĐEN", mauChuan: "Đen" },
  { maVT: "V-2DAREU", tenVT: "VẢI 2DA RÊU", loai: "Vải", dvt: "kg", donGia: 71000.0, tonKho: 0.0, tonToiThieu: 0.0, kho: "Kho vải", mauSac: "Rêu", ghiChu: "Vải chính", soCayNhap: 0.0, tonCay: 0.0, maMoi: "VAI41", tenChuan: "VẢI 2DA RÊU", mauChuan: "Rêu" },
  { maVT: "V-2DANAU", tenVT: "VẢI 2DA NÂU ĐẤT", loai: "Vải", dvt: "kg", donGia: 71000.0, tonKho: 0.0, tonToiThieu: 0.0, kho: "Kho vải", mauSac: "Nâu đất", ghiChu: "Vải chính", soCayNhap: 0.0, tonCay: 0.0, maMoi: "VAI42", tenChuan: "VẢI 2DA NÂU ĐẤT", mauChuan: "Nâu đất" },
  { maVT: "V-2DAXAMCHI", tenVT: "VẢI 2DA XÁM CHÌ", loai: "Vải", dvt: "kg", donGia: 71000.0, tonKho: 0.0, tonToiThieu: 0.0, kho: "Kho vải", mauSac: "Xám chì", ghiChu: "Vải chính", soCayNhap: 0.0, tonCay: 0.0, maMoi: "VAI43", tenChuan: "VẢI 2DA XÁM CHÌ", mauChuan: "Xám chì" },
  // === Vải mới thêm 2026-08-15 (theo bảng chuẩn hóa của a Sang - chưa có trong hệ thống trước đó) ===
  { maVT: "V-GUNG040", tenVT: "GỪNG 040", loai: "Vải", dvt: "kg", donGia: 75000.0, tonKho: 0.0, tonToiThieu: 0.0, kho: "Kho vải", mauSac: "Gừng", ghiChu: "Vải chính", soCayNhap: 0.0, tonCay: 0.0, maMoi: "VAI04", tenChuan: "GỪNG 040", mauChuan: "Gừng" },
  { maVT: "V-BEIGE5V7036", tenVT: "BEIGE 5V7036", loai: "Vải", dvt: "kg", donGia: 71000.0, tonKho: 0.0, tonToiThieu: 0.0, kho: "Kho vải", mauSac: "Beige", ghiChu: "Vải chính", soCayNhap: 0.0, tonCay: 0.0, maMoi: "VAI05", tenChuan: "BEIGE 5V7036", mauChuan: "Beige" },
  { maVT: "V-REU036", tenVT: "RÊU 036", loai: "Vải", dvt: "kg", donGia: 75000.0, tonKho: 0.0, tonToiThieu: 0.0, kho: "Kho vải", mauSac: "Rêu", ghiChu: "Vải chính", soCayNhap: 0.0, tonCay: 0.0, maMoi: "VAI08", tenChuan: "RÊU 036", mauChuan: "Rêu" },
  { maVT: "V-COVIT012", tenVT: "CỔ VỊT 012", loai: "Vải", dvt: "kg", donGia: 75000.0, tonKho: 0.0, tonToiThieu: 0.0, kho: "Kho vải", mauSac: "Cổ vịt", ghiChu: "Vải chính", soCayNhap: 0.0, tonCay: 0.0, maMoi: "VAI10", tenChuan: "CỔ VỊT 012", mauChuan: "Cổ vịt" },
  { maVT: "V-DENCAMMAU", tenVT: "ĐEN CẦM MÀU", loai: "Vải", dvt: "kg", donGia: 96000.0, tonKho: 0.0, tonToiThieu: 0.0, kho: "Kho vải", mauSac: "Đen", ghiChu: "Vải chính", soCayNhap: 0.0, tonCay: 0.0, maMoi: "VAI14", tenChuan: "ĐEN CẦM MÀU", mauChuan: "Đen" },
  { maVT: "V-XAM81", tenVT: "XÁM 81", loai: "Vải", dvt: "kg", donGia: 72000.0, tonKho: 0.0, tonToiThieu: 0.0, kho: "Kho vải", mauSac: "Xám", ghiChu: "Vải chính", soCayNhap: 0.0, tonCay: 0.0, maMoi: "VAI18", tenChuan: "XÁM 81", mauChuan: "Xám" },
  { maVT: "V-XANHNHOT069", tenVT: "XANH NHỚT 069 (28)", loai: "Vải", dvt: "kg", donGia: 75000.0, tonKho: 0.0, tonToiThieu: 0.0, kho: "Kho vải", mauSac: "Xanh nhớt", ghiChu: "Vải chính", soCayNhap: 0.0, tonCay: 0.0, maMoi: "VAI21", tenChuan: "XANH NHỚT 069 (28)", mauChuan: "Xanh nhớt" },
  { maVT: "V-KEM108", tenVT: "KEM 108", loai: "Vải", dvt: "kg", donGia: 71000.0, tonKho: 0.0, tonToiThieu: 0.0, kho: "Kho vải", mauSac: "Kem", ghiChu: "Vải chính", soCayNhap: 0.0, tonCay: 0.0, maMoi: "VAI30", tenChuan: "KEM 108", mauChuan: "Kem" },
  { maVT: "V-COTTON100-TRANG", tenVT: "VẢI COTTON 100% TRẮNG", loai: "Vải", dvt: "kg", donGia: 85000.0, tonKho: 0.0, tonToiThieu: 0.0, kho: "Kho vải", mauSac: "Trắng", ghiChu: "Vải mới thêm", soCayNhap: 0.0, tonCay: 0.0 },
  { maVT: "V-CASAUDEN", tenVT: "VẢI CÁ SẤU ĐEN", loai: "Vải", dvt: "kg", donGia: 95000.0, tonKho: 0.0, tonToiThieu: 0.0, kho: "Kho vải", mauSac: "Đen", ghiChu: "Vải mới thêm", soCayNhap: 0.0, tonCay: 0.0 },
];
// ========== 8. KHO PHỤ LIỆU / BO VẬT TƯ (Đồng bộ chuẩn 28 màu theo Vải Thành Phẩm) ==========
export type KhoVatTu = KhoVai; // Same structure
export const KHO_VAT_TU: KhoVatTu[] = [
  { maVT: "BO-01", tenVT: "Bo Cổ Trơn - TRẮNG", loai: "Bo cổ", dvt: "bộ", donGia: 6000, tonKho: 0, tonToiThieu: 0.0, kho: "Kho phụ liệu", mauSac: "TRẮNG", ghiChu: "Đồng bộ từ vải VAI-01 (TRẮNG)", soCayNhap: 0.0, tonCay: 0.0, maMoi: "BT-01", tenChuan: "Bo trơn TRẮNG", mauChuan: "TRẮNG", hinhAnh: "https://ejcuqyaiwabfygyesvxj.supabase.co/storage/v1/object/public/san-pham-media/kho-vai-moi/swatch_VAI-01.jpg" },
  { maVT: "BO-02", tenVT: "Bo Cổ Trơn - XÁM TRẮNG", loai: "Bo cổ", dvt: "bộ", donGia: 6000, tonKho: 0, tonToiThieu: 0.0, kho: "Kho phụ liệu", mauSac: "XÁM TRẮNG", ghiChu: "Đồng bộ từ vải VAI-02 (XÁM TRẮNG)", soCayNhap: 0.0, tonCay: 0.0, maMoi: "BT-02", tenChuan: "Bo trơn XÁM TRẮNG", mauChuan: "XÁM TRẮNG", hinhAnh: "https://ejcuqyaiwabfygyesvxj.supabase.co/storage/v1/object/public/san-pham-media/kho-vai-moi/swatch_VAI-02.jpg" },
  { maVT: "BO-03", tenVT: "Bo Cổ Trơn - KEM", loai: "Bo cổ", dvt: "bộ", donGia: 6000, tonKho: 0, tonToiThieu: 0.0, kho: "Kho phụ liệu", mauSac: "KEM", ghiChu: "Đồng bộ từ vải VAI-03 (KEM)", soCayNhap: 0.0, tonCay: 0.0, maMoi: "BT-03", tenChuan: "Bo trơn KEM", mauChuan: "KEM", hinhAnh: "https://ejcuqyaiwabfygyesvxj.supabase.co/storage/v1/object/public/san-pham-media/kho-vai-moi/swatch_VAI-03.jpg" },
  { maVT: "BO-04", tenVT: "Bo Cổ Trơn - GỪNG 040", loai: "Bo cổ", dvt: "bộ", donGia: 6000, tonKho: 0, tonToiThieu: 0.0, kho: "Kho phụ liệu", mauSac: "GỪNG 040", ghiChu: "Đồng bộ từ vải VAI-04 (GỪNG 040)", soCayNhap: 0.0, tonCay: 0.0, maMoi: "BT-04", tenChuan: "Bo trơn GỪNG 040", mauChuan: "GỪNG 040", hinhAnh: "https://ejcuqyaiwabfygyesvxj.supabase.co/storage/v1/object/public/san-pham-media/kho-vai-moi/swatch_VAI-04.jpg" },
  { maVT: "BO-05", tenVT: "Bo Cổ Trơn - ĐẬU (BEIGE SW7036)", loai: "Bo cổ", dvt: "bộ", donGia: 6000, tonKho: 0, tonToiThieu: 0.0, kho: "Kho phụ liệu", mauSac: "ĐẬU (BEIGE SW7036)", ghiChu: "Đồng bộ từ vải VAI-05 (ĐẬU (BEIGE SW7036))", soCayNhap: 0.0, tonCay: 0.0, maMoi: "BT-05", tenChuan: "Bo trơn ĐẬU (BEIGE SW7036)", mauChuan: "ĐẬU (BEIGE SW7036)", hinhAnh: "https://ejcuqyaiwabfygyesvxj.supabase.co/storage/v1/object/public/san-pham-media/kho-vai-moi/swatch_VAI-05.jpg" },
  { maVT: "BO-06", tenVT: "Bo Cổ Trơn - XÁM 005", loai: "Bo cổ", dvt: "bộ", donGia: 6000, tonKho: 0, tonToiThieu: 0.0, kho: "Kho phụ liệu", mauSac: "XÁM 005", ghiChu: "Đồng bộ từ vải VAI-06 (XÁM 005)", soCayNhap: 0.0, tonCay: 0.0, maMoi: "BT-06", tenChuan: "Bo trơn XÁM 005", mauChuan: "XÁM 005", hinhAnh: "https://ejcuqyaiwabfygyesvxj.supabase.co/storage/v1/object/public/san-pham-media/kho-vai-moi/swatch_VAI-06.jpg" },
  { maVT: "BO-07", tenVT: "Bo Cổ Trơn - BÒ 027", loai: "Bo cổ", dvt: "bộ", donGia: 6000, tonKho: 0, tonToiThieu: 0.0, kho: "Kho phụ liệu", mauSac: "BÒ 027", ghiChu: "Đồng bộ từ vải VAI-07 (BÒ 027)", soCayNhap: 0.0, tonCay: 0.0, maMoi: "BT-07", tenChuan: "Bo trơn BÒ 027", mauChuan: "BÒ 027", hinhAnh: "https://ejcuqyaiwabfygyesvxj.supabase.co/storage/v1/object/public/san-pham-media/kho-vai-moi/swatch_VAI-07.jpg" },
  { maVT: "BO-08", tenVT: "Bo Cổ Trơn - RÊU", loai: "Bo cổ", dvt: "bộ", donGia: 6000, tonKho: 0, tonToiThieu: 0.0, kho: "Kho phụ liệu", mauSac: "RÊU", ghiChu: "Đồng bộ từ vải VAI-08 (RÊU)", soCayNhap: 0.0, tonCay: 0.0, maMoi: "BT-08", tenChuan: "Bo trơn RÊU", mauChuan: "RÊU", hinhAnh: "https://ejcuqyaiwabfygyesvxj.supabase.co/storage/v1/object/public/san-pham-media/kho-vai-moi/swatch_VAI-08.jpg" },
  { maVT: "BO-09", tenVT: "Bo Cổ Trơn - RÊU 036", loai: "Bo cổ", dvt: "bộ", donGia: 6000, tonKho: 0, tonToiThieu: 0.0, kho: "Kho phụ liệu", mauSac: "RÊU 036", ghiChu: "Đồng bộ từ vải VAI-09 (RÊU 036)", soCayNhap: 0.0, tonCay: 0.0, maMoi: "BT-09", tenChuan: "Bo trơn RÊU 036", mauChuan: "RÊU 036", hinhAnh: "https://ejcuqyaiwabfygyesvxj.supabase.co/storage/v1/object/public/san-pham-media/kho-vai-moi/swatch_VAI-09.jpg" },
  { maVT: "BO-10", tenVT: "Bo Cổ Trơn - XÁM CHÌ 035", loai: "Bo cổ", dvt: "bộ", donGia: 6000, tonKho: 0, tonToiThieu: 0.0, kho: "Kho phụ liệu", mauSac: "XÁM CHÌ 035", ghiChu: "Đồng bộ từ vải VAI-10 (XÁM CHÌ 035)", soCayNhap: 0.0, tonCay: 0.0, maMoi: "BT-10", tenChuan: "Bo trơn XÁM CHÌ 035", mauChuan: "XÁM CHÌ 035", hinhAnh: "https://ejcuqyaiwabfygyesvxj.supabase.co/storage/v1/object/public/san-pham-media/kho-vai-moi/swatch_VAI-10.jpg" },
  { maVT: "BO-11", tenVT: "Bo Cổ Trơn - CỔ VỊT 012", loai: "Bo cổ", dvt: "bộ", donGia: 6000, tonKho: 0, tonToiThieu: 0.0, kho: "Kho phụ liệu", mauSac: "CỔ VỊT 012", ghiChu: "Đồng bộ từ vải VAI-11 (CỔ VỊT 012)", soCayNhap: 0.0, tonCay: 0.0, maMoi: "BT-11", tenChuan: "Bo trơn CỔ VỊT 012", mauChuan: "CỔ VỊT 012", hinhAnh: "https://ejcuqyaiwabfygyesvxj.supabase.co/storage/v1/object/public/san-pham-media/kho-vai-moi/swatch_VAI-11.jpg" },
  { maVT: "BO-12", tenVT: "Bo Cổ Trơn - XANH ĐEN CM", loai: "Bo cổ", dvt: "bộ", donGia: 6000, tonKho: 0, tonToiThieu: 0.0, kho: "Kho phụ liệu", mauSac: "XANH ĐEN CM", ghiChu: "Đồng bộ từ vải VAI-12 (XANH ĐEN CM)", soCayNhap: 0.0, tonCay: 0.0, maMoi: "BT-12", tenChuan: "Bo trơn XANH ĐEN CM", mauChuan: "XANH ĐEN CM", hinhAnh: "https://ejcuqyaiwabfygyesvxj.supabase.co/storage/v1/object/public/san-pham-media/kho-vai-moi/swatch_VAI-12.jpg" },
  { maVT: "BO-13", tenVT: "Bo Cổ Trơn - ĐEN CM 030", loai: "Bo cổ", dvt: "bộ", donGia: 6000, tonKho: 0, tonToiThieu: 0.0, kho: "Kho phụ liệu", mauSac: "ĐEN CM 030", ghiChu: "Đồng bộ từ vải VAI-13 (ĐEN CM 030)", soCayNhap: 0.0, tonCay: 0.0, maMoi: "BT-13", tenChuan: "Bo trơn ĐEN CM 030", mauChuan: "ĐEN CM 030", hinhAnh: "https://ejcuqyaiwabfygyesvxj.supabase.co/storage/v1/object/public/san-pham-media/kho-vai-moi/swatch_VAI-13.jpg" },
  { maVT: "BO-14", tenVT: "Bo Cổ Trơn - ĐEN THƯỜNG", loai: "Bo cổ", dvt: "bộ", donGia: 6000, tonKho: 0, tonToiThieu: 0.0, kho: "Kho phụ liệu", mauSac: "ĐEN THƯỜNG", ghiChu: "Đồng bộ từ vải VAI-14 (ĐEN THƯỜNG)", soCayNhap: 0.0, tonCay: 0.0, maMoi: "BT-14", tenChuan: "Bo trơn ĐEN THƯỜNG", mauChuan: "ĐEN THƯỜNG", hinhAnh: "https://ejcuqyaiwabfygyesvxj.supabase.co/storage/v1/object/public/san-pham-media/kho-vai-moi/swatch_VAI-14.jpg" },
  { maVT: "BO-15", tenVT: "Bo Cổ Trơn - XANH ĐEN THƯỜNG", loai: "Bo cổ", dvt: "bộ", donGia: 6000, tonKho: 0, tonToiThieu: 0.0, kho: "Kho phụ liệu", mauSac: "XANH ĐEN THƯỜNG", ghiChu: "Đồng bộ từ vải VAI-15 (XANH ĐEN THƯỜNG)", soCayNhap: 0.0, tonCay: 0.0, maMoi: "BT-15", tenChuan: "Bo trơn XANH ĐEN THƯỜNG", mauChuan: "XANH ĐEN THƯỜNG", hinhAnh: "https://ejcuqyaiwabfygyesvxj.supabase.co/storage/v1/object/public/san-pham-media/kho-vai-moi/swatch_VAI-15.jpg" },
  { maVT: "BO-16", tenVT: "Bo Cổ Trơn - XANH ĐÁ 08", loai: "Bo cổ", dvt: "bộ", donGia: 6000, tonKho: 0, tonToiThieu: 0.0, kho: "Kho phụ liệu", mauSac: "XANH ĐÁ 08", ghiChu: "Đồng bộ từ vải VAI-16 (XANH ĐÁ 08)", soCayNhap: 0.0, tonCay: 0.0, maMoi: "BT-16", tenChuan: "Bo trơn XANH ĐÁ 08", mauChuan: "XANH ĐÁ 08", hinhAnh: "https://ejcuqyaiwabfygyesvxj.supabase.co/storage/v1/object/public/san-pham-media/kho-vai-moi/swatch_VAI-16.jpg" },
  { maVT: "BO-17", tenVT: "Bo Cổ Trơn - CÀ PHÊ", loai: "Bo cổ", dvt: "bộ", donGia: 6000, tonKho: 0, tonToiThieu: 0.0, kho: "Kho phụ liệu", mauSac: "CÀ PHÊ", ghiChu: "Đồng bộ từ vải VAI-17 (CÀ PHÊ)", soCayNhap: 0.0, tonCay: 0.0, maMoi: "BT-17", tenChuan: "Bo trơn CÀ PHÊ", mauChuan: "CÀ PHÊ", hinhAnh: "https://ejcuqyaiwabfygyesvxj.supabase.co/storage/v1/object/public/san-pham-media/kho-vai-moi/swatch_VAI-17.jpg" },
  { maVT: "BO-18", tenVT: "Bo Cổ Trơn - CỎ ÚA 044", loai: "Bo cổ", dvt: "bộ", donGia: 6000, tonKho: 0, tonToiThieu: 0.0, kho: "Kho phụ liệu", mauSac: "CỎ ÚA 044", ghiChu: "Đồng bộ từ vải VAI-18 (CỎ ÚA 044)", soCayNhap: 0.0, tonCay: 0.0, maMoi: "BT-18", tenChuan: "Bo trơn CỎ ÚA 044", mauChuan: "CỎ ÚA 044", hinhAnh: "https://ejcuqyaiwabfygyesvxj.supabase.co/storage/v1/object/public/san-pham-media/kho-vai-moi/swatch_VAI-18.jpg" },
  { maVT: "BO-19", tenVT: "Bo Cổ Trơn - XÁM LỢT 06", loai: "Bo cổ", dvt: "bộ", donGia: 6000, tonKho: 0, tonToiThieu: 0.0, kho: "Kho phụ liệu", mauSac: "XÁM LỢT 06", ghiChu: "Đồng bộ từ vải VAI-19 (XÁM LỢT 06)", soCayNhap: 0.0, tonCay: 0.0, maMoi: "BT-19", tenChuan: "Bo trơn XÁM LỢT 06", mauChuan: "XÁM LỢT 06", hinhAnh: "https://ejcuqyaiwabfygyesvxj.supabase.co/storage/v1/object/public/san-pham-media/kho-vai-moi/swatch_VAI-19.jpg" },
  { maVT: "BO-20", tenVT: "Bo Cổ Trơn - XÁM CHÌ 066", loai: "Bo cổ", dvt: "bộ", donGia: 6000, tonKho: 0, tonToiThieu: 0.0, kho: "Kho phụ liệu", mauSac: "XÁM CHÌ 066", ghiChu: "Đồng bộ từ vải VAI-20 (XÁM CHÌ 066)", soCayNhap: 0.0, tonCay: 0.0, maMoi: "BT-20", tenChuan: "Bo trơn XÁM CHÌ 066", mauChuan: "XÁM CHÌ 066", hinhAnh: "https://ejcuqyaiwabfygyesvxj.supabase.co/storage/v1/object/public/san-pham-media/kho-vai-moi/swatch_VAI-20.jpg" },
  { maVT: "BO-21", tenVT: "Bo Cổ Trơn - CA CAO 063", loai: "Bo cổ", dvt: "bộ", donGia: 6000, tonKho: 0, tonToiThieu: 0.0, kho: "Kho phụ liệu", mauSac: "CA CAO 063", ghiChu: "Đồng bộ từ vải VAI-21 (CA CAO 063)", soCayNhap: 0.0, tonCay: 0.0, maMoi: "BT-21", tenChuan: "Bo trơn CA CAO 063", mauChuan: "CA CAO 063", hinhAnh: "https://ejcuqyaiwabfygyesvxj.supabase.co/storage/v1/object/public/san-pham-media/kho-vai-moi/swatch_VAI-21.jpg" },
  { maVT: "BO-22", tenVT: "Bo Cổ Trơn - BÒ 068", loai: "Bo cổ", dvt: "bộ", donGia: 6000, tonKho: 0, tonToiThieu: 0.0, kho: "Kho phụ liệu", mauSac: "BÒ 068", ghiChu: "Đồng bộ từ vải VAI-22 (BÒ 068)", soCayNhap: 0.0, tonCay: 0.0, maMoi: "BT-22", tenChuan: "Bo trơn BÒ 068", mauChuan: "BÒ 068", hinhAnh: "https://ejcuqyaiwabfygyesvxj.supabase.co/storage/v1/object/public/san-pham-media/kho-vai-moi/swatch_VAI-22.jpg" },
  { maVT: "BO-23", tenVT: "Bo Cổ Trơn - XANH NHỚT 069", loai: "Bo cổ", dvt: "bộ", donGia: 6000, tonKho: 0, tonToiThieu: 0.0, kho: "Kho phụ liệu", mauSac: "XANH NHỚT 069", ghiChu: "Đồng bộ từ vải VAI-23 (XANH NHỚT 069)", soCayNhap: 0.0, tonCay: 0.0, maMoi: "BT-23", tenChuan: "Bo trơn XANH NHỚT 069", mauChuan: "XANH NHỚT 069", hinhAnh: "https://ejcuqyaiwabfygyesvxj.supabase.co/storage/v1/object/public/san-pham-media/kho-vai-moi/swatch_VAI-23.jpg" },
  { maVT: "BO-24", tenVT: "Bo Cổ Trơn - KEM VÀNG", loai: "Bo cổ", dvt: "bộ", donGia: 6000, tonKho: 0, tonToiThieu: 0.0, kho: "Kho phụ liệu", mauSac: "KEM VÀNG", ghiChu: "Đồng bộ từ vải VAI-24 (KEM VÀNG)", soCayNhap: 0.0, tonCay: 0.0, maMoi: "BT-24", tenChuan: "Bo trơn KEM VÀNG", mauChuan: "KEM VÀNG", hinhAnh: "https://ejcuqyaiwabfygyesvxj.supabase.co/storage/v1/object/public/san-pham-media/kho-vai-moi/swatch_VAI-24.jpg" },
  { maVT: "BO-25", tenVT: "Bo Cổ Trơn - XÁM NHẠT 81", loai: "Bo cổ", dvt: "bộ", donGia: 6000, tonKho: 0, tonToiThieu: 0.0, kho: "Kho phụ liệu", mauSac: "XÁM NHẠT 81", ghiChu: "Đồng bộ từ vải VAI-25 (XÁM NHẠT 81)", soCayNhap: 0.0, tonCay: 0.0, maMoi: "BT-25", tenChuan: "Bo trơn XÁM NHẠT 81", mauChuan: "XÁM NHẠT 81", hinhAnh: "https://ejcuqyaiwabfygyesvxj.supabase.co/storage/v1/object/public/san-pham-media/kho-vai-moi/swatch_VAI-25.jpg" },
  { maVT: "BO-26", tenVT: "Bo Cổ Trơn - NÂU 11", loai: "Bo cổ", dvt: "bộ", donGia: 6000, tonKho: 0, tonToiThieu: 0.0, kho: "Kho phụ liệu", mauSac: "NÂU 11", ghiChu: "Đồng bộ từ vải VAI-26 (NÂU 11)", soCayNhap: 0.0, tonCay: 0.0, maMoi: "BT-26", tenChuan: "Bo trơn NÂU 11", mauChuan: "NÂU 11", hinhAnh: "https://ejcuqyaiwabfygyesvxj.supabase.co/storage/v1/object/public/san-pham-media/kho-vai-moi/swatch_VAI-26.jpg" },
  { maVT: "BO-27", tenVT: "Bo Cổ Trơn - TRẮNG BỘT 100", loai: "Bo cổ", dvt: "bộ", donGia: 6000, tonKho: 0, tonToiThieu: 0.0, kho: "Kho phụ liệu", mauSac: "TRẮNG BỘT 100", ghiChu: "Đồng bộ từ vải VAI-27 (TRẮNG BỘT 100)", soCayNhap: 0.0, tonCay: 0.0, maMoi: "BT-27", tenChuan: "Bo trơn TRẮNG BỘT 100", mauChuan: "TRẮNG BỘT 100", hinhAnh: "https://ejcuqyaiwabfygyesvxj.supabase.co/storage/v1/object/public/san-pham-media/kho-vai-moi/swatch_VAI-27.jpg" },
  { maVT: "BO-28", tenVT: "Bo Cổ Trơn - TRẮNG IN", loai: "Bo cổ", dvt: "bộ", donGia: 6000, tonKho: 0, tonToiThieu: 0.0, kho: "Kho phụ liệu", mauSac: "TRẮNG IN", ghiChu: "Đồng bộ từ vải VAI-28 (TRẮNG IN)", soCayNhap: 0.0, tonCay: 0.0, maMoi: "BT-28", tenChuan: "Bo trơn TRẮNG IN", mauChuan: "TRẮNG IN", hinhAnh: "https://ejcuqyaiwabfygyesvxj.supabase.co/storage/v1/object/public/san-pham-media/kho-vai-moi/swatch_VAI-28.jpg" },
  { maVT: "BAOBI_GIAY", tenVT: "Bao bì + Giấy", loai: "Phụ liệu", dvt: "sp", donGia: 700, tonKho: 0, tonToiThieu: 0.0, kho: "Kho phụ liệu", mauSac: "", ghiChu: "Chi phí cố định", soCayNhap: 0.0, tonCay: 0.0 },
  { maVT: "THEBAI", tenVT: "Thẻ bài", loai: "Phụ liệu", dvt: "sp", donGia: 700, tonKho: 0, tonToiThieu: 0.0, kho: "Kho phụ liệu", mauSac: "", ghiChu: "Chi phí cố định", soCayNhap: 0.0, tonCay: 0.0, maMoi: "TB-MIN", tenChuan: "Thẻ bài MIN", mauChuan: "" },
  { maVT: "DAYKEO", tenVT: "Dây kéo", loai: "Phụ liệu", dvt: "sp", donGia: 1400, tonKho: 0, tonToiThieu: 0.0, kho: "Kho phụ liệu", mauSac: "", ghiChu: "Chi phí cố định", soCayNhap: 0.0, tonCay: 0.0, maMoi: "DK", tenChuan: "Dây kéo", mauChuan: "" },
  { maVT: "THUNQUAN", tenVT: "Thun quần", loai: "Phụ liệu", dvt: "sp", donGia: 1500, tonKho: 0, tonToiThieu: 0.0, kho: "Kho phụ liệu", mauSac: "", ghiChu: "Chi phí cố định", soCayNhap: 0.0, tonCay: 0.0, maMoi: "TQ", tenChuan: "Thun quần", mauChuan: "" },
  { maVT: "EPKEOTRU", tenVT: "Ép keo trụ", loai: "Phụ liệu", dvt: "cái", donGia: 300, tonKho: 0, tonToiThieu: 0.0, kho: "Kho phụ liệu", mauSac: "", ghiChu: "Keo ép cổ trụ (Áo Trụ / Bộ Trụ)", soCayNhap: 0.0, tonCay: 0.0, maMoi: "EPKEOTRU", tenChuan: "Ép keo trụ", mauChuan: "" },
  // === NÚT ÁO (Đồng bộ chuẩn 28 màu theo Vải Thành Phẩm) ===
  { maVT: "NUT-01", tenVT: "Nút - TRẮNG", loai: "Nút", dvt: "bộ", donGia: 1000, tonKho: 0, tonToiThieu: 0.0, kho: "Kho phụ liệu", mauSac: "TRẮNG", ghiChu: "Đồng bộ từ vải VAI-01 (TRẮNG)", soCayNhap: 0.0, tonCay: 0.0, maMoi: "N-01", tenChuan: "Nút TRẮNG", mauChuan: "TRẮNG", hinhAnh: "https://ejcuqyaiwabfygyesvxj.supabase.co/storage/v1/object/public/san-pham-media/kho-vai-moi/swatch_VAI-01.jpg" },
  { maVT: "NUT-02", tenVT: "Nút - XÁM TRẮNG", loai: "Nút", dvt: "bộ", donGia: 1000, tonKho: 0, tonToiThieu: 0.0, kho: "Kho phụ liệu", mauSac: "XÁM TRẮNG", ghiChu: "Đồng bộ từ vải VAI-02 (XÁM TRẮNG)", soCayNhap: 0.0, tonCay: 0.0, maMoi: "N-02", tenChuan: "Nút XÁM TRẮNG", mauChuan: "XÁM TRẮNG", hinhAnh: "https://ejcuqyaiwabfygyesvxj.supabase.co/storage/v1/object/public/san-pham-media/kho-vai-moi/swatch_VAI-02.jpg" },
  { maVT: "NUT-03", tenVT: "Nút - KEM", loai: "Nút", dvt: "bộ", donGia: 1000, tonKho: 0, tonToiThieu: 0.0, kho: "Kho phụ liệu", mauSac: "KEM", ghiChu: "Đồng bộ từ vải VAI-03 (KEM)", soCayNhap: 0.0, tonCay: 0.0, maMoi: "N-03", tenChuan: "Nút KEM", mauChuan: "KEM", hinhAnh: "https://ejcuqyaiwabfygyesvxj.supabase.co/storage/v1/object/public/san-pham-media/kho-vai-moi/swatch_VAI-03.jpg" },
  { maVT: "NUT-04", tenVT: "Nút - GỪNG 040", loai: "Nút", dvt: "bộ", donGia: 1000, tonKho: 0, tonToiThieu: 0.0, kho: "Kho phụ liệu", mauSac: "GỪNG 040", ghiChu: "Đồng bộ từ vải VAI-04 (GỪNG 040)", soCayNhap: 0.0, tonCay: 0.0, maMoi: "N-04", tenChuan: "Nút GỪNG 040", mauChuan: "GỪNG 040", hinhAnh: "https://ejcuqyaiwabfygyesvxj.supabase.co/storage/v1/object/public/san-pham-media/kho-vai-moi/swatch_VAI-04.jpg" },
  { maVT: "NUT-05", tenVT: "Nút - ĐẬU (BEIGE SW7036)", loai: "Nút", dvt: "bộ", donGia: 1000, tonKho: 0, tonToiThieu: 0.0, kho: "Kho phụ liệu", mauSac: "ĐẬU (BEIGE SW7036)", ghiChu: "Đồng bộ từ vải VAI-05 (ĐẬU (BEIGE SW7036))", soCayNhap: 0.0, tonCay: 0.0, maMoi: "N-05", tenChuan: "Nút ĐẬU (BEIGE SW7036)", mauChuan: "ĐẬU (BEIGE SW7036)", hinhAnh: "https://ejcuqyaiwabfygyesvxj.supabase.co/storage/v1/object/public/san-pham-media/kho-vai-moi/swatch_VAI-05.jpg" },
  { maVT: "NUT-06", tenVT: "Nút - XÁM 005", loai: "Nút", dvt: "bộ", donGia: 1000, tonKho: 0, tonToiThieu: 0.0, kho: "Kho phụ liệu", mauSac: "XÁM 005", ghiChu: "Đồng bộ từ vải VAI-06 (XÁM 005)", soCayNhap: 0.0, tonCay: 0.0, maMoi: "N-06", tenChuan: "Nút XÁM 005", mauChuan: "XÁM 005", hinhAnh: "https://ejcuqyaiwabfygyesvxj.supabase.co/storage/v1/object/public/san-pham-media/kho-vai-moi/swatch_VAI-06.jpg" },
  { maVT: "NUT-07", tenVT: "Nút - BÒ 027", loai: "Nút", dvt: "bộ", donGia: 1000, tonKho: 0, tonToiThieu: 0.0, kho: "Kho phụ liệu", mauSac: "BÒ 027", ghiChu: "Đồng bộ từ vải VAI-07 (BÒ 027)", soCayNhap: 0.0, tonCay: 0.0, maMoi: "N-07", tenChuan: "Nút BÒ 027", mauChuan: "BÒ 027", hinhAnh: "https://ejcuqyaiwabfygyesvxj.supabase.co/storage/v1/object/public/san-pham-media/kho-vai-moi/swatch_VAI-07.jpg" },
  { maVT: "NUT-08", tenVT: "Nút - RÊU", loai: "Nút", dvt: "bộ", donGia: 1000, tonKho: 0, tonToiThieu: 0.0, kho: "Kho phụ liệu", mauSac: "RÊU", ghiChu: "Đồng bộ từ vải VAI-08 (RÊU)", soCayNhap: 0.0, tonCay: 0.0, maMoi: "N-08", tenChuan: "Nút RÊU", mauChuan: "RÊU", hinhAnh: "https://ejcuqyaiwabfygyesvxj.supabase.co/storage/v1/object/public/san-pham-media/kho-vai-moi/swatch_VAI-08.jpg" },
  { maVT: "NUT-09", tenVT: "Nút - RÊU 036", loai: "Nút", dvt: "bộ", donGia: 1000, tonKho: 0, tonToiThieu: 0.0, kho: "Kho phụ liệu", mauSac: "RÊU 036", ghiChu: "Đồng bộ từ vải VAI-09 (RÊU 036)", soCayNhap: 0.0, tonCay: 0.0, maMoi: "N-09", tenChuan: "Nút RÊU 036", mauChuan: "RÊU 036", hinhAnh: "https://ejcuqyaiwabfygyesvxj.supabase.co/storage/v1/object/public/san-pham-media/kho-vai-moi/swatch_VAI-09.jpg" },
  { maVT: "NUT-10", tenVT: "Nút - XÁM CHÌ 035", loai: "Nút", dvt: "bộ", donGia: 1000, tonKho: 0, tonToiThieu: 0.0, kho: "Kho phụ liệu", mauSac: "XÁM CHÌ 035", ghiChu: "Đồng bộ từ vải VAI-10 (XÁM CHÌ 035)", soCayNhap: 0.0, tonCay: 0.0, maMoi: "N-10", tenChuan: "Nút XÁM CHÌ 035", mauChuan: "XÁM CHÌ 035", hinhAnh: "https://ejcuqyaiwabfygyesvxj.supabase.co/storage/v1/object/public/san-pham-media/kho-vai-moi/swatch_VAI-10.jpg" },
  { maVT: "NUT-11", tenVT: "Nút - CỔ VỊT 012", loai: "Nút", dvt: "bộ", donGia: 1000, tonKho: 0, tonToiThieu: 0.0, kho: "Kho phụ liệu", mauSac: "CỔ VỊT 012", ghiChu: "Đồng bộ từ vải VAI-11 (CỔ VỊT 012)", soCayNhap: 0.0, tonCay: 0.0, maMoi: "N-11", tenChuan: "Nút CỔ VỊT 012", mauChuan: "CỔ VỊT 012", hinhAnh: "https://ejcuqyaiwabfygyesvxj.supabase.co/storage/v1/object/public/san-pham-media/kho-vai-moi/swatch_VAI-11.jpg" },
  { maVT: "NUT-12", tenVT: "Nút - XANH ĐEN CM", loai: "Nút", dvt: "bộ", donGia: 1000, tonKho: 0, tonToiThieu: 0.0, kho: "Kho phụ liệu", mauSac: "XANH ĐEN CM", ghiChu: "Đồng bộ từ vải VAI-12 (XANH ĐEN CM)", soCayNhap: 0.0, tonCay: 0.0, maMoi: "N-12", tenChuan: "Nút XANH ĐEN CM", mauChuan: "XANH ĐEN CM", hinhAnh: "https://ejcuqyaiwabfygyesvxj.supabase.co/storage/v1/object/public/san-pham-media/kho-vai-moi/swatch_VAI-12.jpg" },
  { maVT: "NUT-13", tenVT: "Nút - ĐEN CM 030", loai: "Nút", dvt: "bộ", donGia: 1000, tonKho: 0, tonToiThieu: 0.0, kho: "Kho phụ liệu", mauSac: "ĐEN CM 030", ghiChu: "Đồng bộ từ vải VAI-13 (ĐEN CM 030)", soCayNhap: 0.0, tonCay: 0.0, maMoi: "N-13", tenChuan: "Nút ĐEN CM 030", mauChuan: "ĐEN CM 030", hinhAnh: "https://ejcuqyaiwabfygyesvxj.supabase.co/storage/v1/object/public/san-pham-media/kho-vai-moi/swatch_VAI-13.jpg" },
  { maVT: "NUT-14", tenVT: "Nút - ĐEN THƯỜNG", loai: "Nút", dvt: "bộ", donGia: 1000, tonKho: 0, tonToiThieu: 0.0, kho: "Kho phụ liệu", mauSac: "ĐEN THƯỜNG", ghiChu: "Đồng bộ từ vải VAI-14 (ĐEN THƯỜNG)", soCayNhap: 0.0, tonCay: 0.0, maMoi: "N-14", tenChuan: "Nút ĐEN THƯỜNG", mauChuan: "ĐEN THƯỜNG", hinhAnh: "https://ejcuqyaiwabfygyesvxj.supabase.co/storage/v1/object/public/san-pham-media/kho-vai-moi/swatch_VAI-14.jpg" },
  { maVT: "NUT-15", tenVT: "Nút - XANH ĐEN THƯỜNG", loai: "Nút", dvt: "bộ", donGia: 1000, tonKho: 0, tonToiThieu: 0.0, kho: "Kho phụ liệu", mauSac: "XANH ĐEN THƯỜNG", ghiChu: "Đồng bộ từ vải VAI-15 (XANH ĐEN THƯỜNG)", soCayNhap: 0.0, tonCay: 0.0, maMoi: "N-15", tenChuan: "Nút XANH ĐEN THƯỜNG", mauChuan: "XANH ĐEN THƯỜNG", hinhAnh: "https://ejcuqyaiwabfygyesvxj.supabase.co/storage/v1/object/public/san-pham-media/kho-vai-moi/swatch_VAI-15.jpg" },
  { maVT: "NUT-16", tenVT: "Nút - XANH ĐÁ 08", loai: "Nút", dvt: "bộ", donGia: 1000, tonKho: 0, tonToiThieu: 0.0, kho: "Kho phụ liệu", mauSac: "XANH ĐÁ 08", ghiChu: "Đồng bộ từ vải VAI-16 (XANH ĐÁ 08)", soCayNhap: 0.0, tonCay: 0.0, maMoi: "N-16", tenChuan: "Nút XANH ĐÁ 08", mauChuan: "XANH ĐÁ 08", hinhAnh: "https://ejcuqyaiwabfygyesvxj.supabase.co/storage/v1/object/public/san-pham-media/kho-vai-moi/swatch_VAI-16.jpg" },
  { maVT: "NUT-17", tenVT: "Nút - CÀ PHÊ", loai: "Nút", dvt: "bộ", donGia: 1000, tonKho: 0, tonToiThieu: 0.0, kho: "Kho phụ liệu", mauSac: "CÀ PHÊ", ghiChu: "Đồng bộ từ vải VAI-17 (CÀ PHÊ)", soCayNhap: 0.0, tonCay: 0.0, maMoi: "N-17", tenChuan: "Nút CÀ PHÊ", mauChuan: "CÀ PHÊ", hinhAnh: "https://ejcuqyaiwabfygyesvxj.supabase.co/storage/v1/object/public/san-pham-media/kho-vai-moi/swatch_VAI-17.jpg" },
  { maVT: "NUT-18", tenVT: "Nút - CỎ ÚA 044", loai: "Nút", dvt: "bộ", donGia: 1000, tonKho: 0, tonToiThieu: 0.0, kho: "Kho phụ liệu", mauSac: "CỎ ÚA 044", ghiChu: "Đồng bộ từ vải VAI-18 (CỎ ÚA 044)", soCayNhap: 0.0, tonCay: 0.0, maMoi: "N-18", tenChuan: "Nút CỎ ÚA 044", mauChuan: "CỎ ÚA 044", hinhAnh: "https://ejcuqyaiwabfygyesvxj.supabase.co/storage/v1/object/public/san-pham-media/kho-vai-moi/swatch_VAI-18.jpg" },
  { maVT: "NUT-19", tenVT: "Nút - XÁM LỢT 06", loai: "Nút", dvt: "bộ", donGia: 1000, tonKho: 0, tonToiThieu: 0.0, kho: "Kho phụ liệu", mauSac: "XÁM LỢT 06", ghiChu: "Đồng bộ từ vải VAI-19 (XÁM LỢT 06)", soCayNhap: 0.0, tonCay: 0.0, maMoi: "N-19", tenChuan: "Nút XÁM LỢT 06", mauChuan: "XÁM LỢT 06", hinhAnh: "https://ejcuqyaiwabfygyesvxj.supabase.co/storage/v1/object/public/san-pham-media/kho-vai-moi/swatch_VAI-19.jpg" },
  { maVT: "NUT-20", tenVT: "Nút - XÁM CHÌ 066", loai: "Nút", dvt: "bộ", donGia: 1000, tonKho: 0, tonToiThieu: 0.0, kho: "Kho phụ liệu", mauSac: "XÁM CHÌ 066", ghiChu: "Đồng bộ từ vải VAI-20 (XÁM CHÌ 066)", soCayNhap: 0.0, tonCay: 0.0, maMoi: "N-20", tenChuan: "Nút XÁM CHÌ 066", mauChuan: "XÁM CHÌ 066", hinhAnh: "https://ejcuqyaiwabfygyesvxj.supabase.co/storage/v1/object/public/san-pham-media/kho-vai-moi/swatch_VAI-20.jpg" },
  { maVT: "NUT-21", tenVT: "Nút - CA CAO 063", loai: "Nút", dvt: "bộ", donGia: 1000, tonKho: 0, tonToiThieu: 0.0, kho: "Kho phụ liệu", mauSac: "CA CAO 063", ghiChu: "Đồng bộ từ vải VAI-21 (CA CAO 063)", soCayNhap: 0.0, tonCay: 0.0, maMoi: "N-21", tenChuan: "Nút CA CAO 063", mauChuan: "CA CAO 063", hinhAnh: "https://ejcuqyaiwabfygyesvxj.supabase.co/storage/v1/object/public/san-pham-media/kho-vai-moi/swatch_VAI-21.jpg" },
  { maVT: "NUT-22", tenVT: "Nút - BÒ 068", loai: "Nút", dvt: "bộ", donGia: 1000, tonKho: 0, tonToiThieu: 0.0, kho: "Kho phụ liệu", mauSac: "BÒ 068", ghiChu: "Đồng bộ từ vải VAI-22 (BÒ 068)", soCayNhap: 0.0, tonCay: 0.0, maMoi: "N-22", tenChuan: "Nút BÒ 068", mauChuan: "BÒ 068", hinhAnh: "https://ejcuqyaiwabfygyesvxj.supabase.co/storage/v1/object/public/san-pham-media/kho-vai-moi/swatch_VAI-22.jpg" },
  { maVT: "NUT-23", tenVT: "Nút - XANH NHỚT 069", loai: "Nút", dvt: "bộ", donGia: 1000, tonKho: 0, tonToiThieu: 0.0, kho: "Kho phụ liệu", mauSac: "XANH NHỚT 069", ghiChu: "Đồng bộ từ vải VAI-23 (XANH NHỚT 069)", soCayNhap: 0.0, tonCay: 0.0, maMoi: "N-23", tenChuan: "Nút XANH NHỚT 069", mauChuan: "XANH NHỚT 069", hinhAnh: "https://ejcuqyaiwabfygyesvxj.supabase.co/storage/v1/object/public/san-pham-media/kho-vai-moi/swatch_VAI-23.jpg" },
  { maVT: "NUT-24", tenVT: "Nút - KEM VÀNG", loai: "Nút", dvt: "bộ", donGia: 1000, tonKho: 0, tonToiThieu: 0.0, kho: "Kho phụ liệu", mauSac: "KEM VÀNG", ghiChu: "Đồng bộ từ vải VAI-24 (KEM VÀNG)", soCayNhap: 0.0, tonCay: 0.0, maMoi: "N-24", tenChuan: "Nút KEM VÀNG", mauChuan: "KEM VÀNG", hinhAnh: "https://ejcuqyaiwabfygyesvxj.supabase.co/storage/v1/object/public/san-pham-media/kho-vai-moi/swatch_VAI-24.jpg" },
  { maVT: "NUT-25", tenVT: "Nút - XÁM NHẠT 81", loai: "Nút", dvt: "bộ", donGia: 1000, tonKho: 0, tonToiThieu: 0.0, kho: "Kho phụ liệu", mauSac: "XÁM NHẠT 81", ghiChu: "Đồng bộ từ vải VAI-25 (XÁM NHẠT 81)", soCayNhap: 0.0, tonCay: 0.0, maMoi: "N-25", tenChuan: "Nút XÁM NHẠT 81", mauChuan: "XÁM NHẠT 81", hinhAnh: "https://ejcuqyaiwabfygyesvxj.supabase.co/storage/v1/object/public/san-pham-media/kho-vai-moi/swatch_VAI-25.jpg" },
  { maVT: "NUT-26", tenVT: "Nút - NÂU 11", loai: "Nút", dvt: "bộ", donGia: 1000, tonKho: 0, tonToiThieu: 0.0, kho: "Kho phụ liệu", mauSac: "NÂU 11", ghiChu: "Đồng bộ từ vải VAI-26 (NÂU 11)", soCayNhap: 0.0, tonCay: 0.0, maMoi: "N-26", tenChuan: "Nút NÂU 11", mauChuan: "NÂU 11", hinhAnh: "https://ejcuqyaiwabfygyesvxj.supabase.co/storage/v1/object/public/san-pham-media/kho-vai-moi/swatch_VAI-26.jpg" },
  { maVT: "NUT-27", tenVT: "Nút - TRẮNG BỘT 100", loai: "Nút", dvt: "bộ", donGia: 1000, tonKho: 0, tonToiThieu: 0.0, kho: "Kho phụ liệu", mauSac: "TRẮNG BỘT 100", ghiChu: "Đồng bộ từ vải VAI-27 (TRẮNG BỘT 100)", soCayNhap: 0.0, tonCay: 0.0, maMoi: "N-27", tenChuan: "Nút TRẮNG BỘT 100", mauChuan: "TRẮNG BỘT 100", hinhAnh: "https://ejcuqyaiwabfygyesvxj.supabase.co/storage/v1/object/public/san-pham-media/kho-vai-moi/swatch_VAI-27.jpg" },
  { maVT: "NUT-28", tenVT: "Nút - TRẮNG IN", loai: "Nút", dvt: "bộ", donGia: 1000, tonKho: 0, tonToiThieu: 0.0, kho: "Kho phụ liệu", mauSac: "TRẮNG IN", ghiChu: "Đồng bộ từ vải VAI-28 (TRẮNG IN)", soCayNhap: 0.0, tonCay: 0.0, maMoi: "N-28", tenChuan: "Nút TRẮNG IN", mauChuan: "TRẮNG IN", hinhAnh: "https://ejcuqyaiwabfygyesvxj.supabase.co/storage/v1/object/public/san-pham-media/kho-vai-moi/swatch_VAI-28.jpg" },
  { maVT: "DAYXOMAC", tenVT: "Dây xỏ mác", loai: "Phụ liệu", dvt: "sp", donGia: 200, tonKho: 0, tonToiThieu: 0.0, kho: "Kho phụ liệu", mauSac: "", ghiChu: "", soCayNhap: 0.0, tonCay: 0.0, maMoi: "DXM", tenChuan: "Dây xỏ mác", mauChuan: "" },
  { maVT: "GIAYCOTRON", tenVT: "Giấy cổ tròn", loai: "Phụ liệu", dvt: "sp", donGia: 300, tonKho: 0, tonToiThieu: 0.0, kho: "Kho phụ liệu", mauSac: "", ghiChu: "", soCayNhap: 0.0, tonCay: 0.0, maMoi: "GCT", tenChuan: "Giấy cổ tròn", mauChuan: "" },
  { maVT: "GIAYCOVUONG", tenVT: "Giấy cổ vuông", loai: "Phụ liệu", dvt: "sp", donGia: 300, tonKho: 0, tonToiThieu: 0.0, kho: "Kho phụ liệu", mauSac: "", ghiChu: "", soCayNhap: 0.0, tonCay: 0.0, maMoi: "GCV", tenChuan: "Giấy cổ vuông", mauChuan: "" },
  { maVT: "BOCTRANG", tenVT: "Bọc trắng", loai: "Phụ liệu", dvt: "sp", donGia: 500, tonKho: 0, tonToiThieu: 0.0, kho: "Kho phụ liệu", mauSac: "Trắng", ghiChu: "", soCayNhap: 0.0, tonCay: 0.0, maMoi: "BOC-T", tenChuan: "Bọc trắng", mauChuan: "Trắng" },
  { maVT: "BOCMIN", tenVT: "Bọc MIN", loai: "Phụ liệu", dvt: "sp", donGia: 500, tonKho: 0, tonToiThieu: 0.0, kho: "Kho phụ liệu", mauSac: "", ghiChu: "", soCayNhap: 0.0, tonCay: 0.0, maMoi: "BOC-M", tenChuan: "Bọc MIN", mauChuan: "" },
  { maVT: "BOCMYLE", tenVT: "Bọc Mỹ Lệ", loai: "Phụ liệu", dvt: "sp", donGia: 500, tonKho: 0, tonToiThieu: 0.0, kho: "Kho phụ liệu", mauSac: "", ghiChu: "", soCayNhap: 0.0, tonCay: 0.0, maMoi: "BOC-ML", tenChuan: "Bọc Mỹ Lệ", mauChuan: "" },
  { maVT: "BOCKIENGDEN", tenVT: "Bọc kiếng đen", loai: "Phụ liệu", dvt: "sp", donGia: 500, tonKho: 0, tonToiThieu: 0.0, kho: "Kho phụ liệu", mauSac: "Đen", ghiChu: "", soCayNhap: 0.0, tonCay: 0.0, maMoi: "BOC-KD", tenChuan: "Bọc kiếng đen", mauChuan: "Đen" },
];
