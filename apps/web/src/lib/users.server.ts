// SERVER-ONLY: nguồn dữ liệu đầy đủ cho luồng đăng nhập fallback.
// Chỉ dùng cho các tài khoản nội bộ chính thức của MIMIN.
import "server-only";
import type { ModuleSX, Role } from "./users";

export interface UserAccountFull {
  id: string;
  maNV: string;
  email: string;
  password: string;
  passwordHash?: string;
  name: string;
  role: Role;
  chucVu: string;
  phongBan: string;
  nhom: string;
  laCongNhan: boolean;
  module?: ModuleSX;
  donGia?: number;
  donVi?: string;
  sdt?: string;
  isMock?: boolean;
  isActive?: boolean;
  lastLogin?: string;
  lastActiveAt?: string;
  loginCount?: number;
}

// 5 nhân sự chính thức của MIMIN + tài khoản admin dự phòng
export const USERS_FULL: UserAccountFull[] = [
  {
    id: "sang",
    maNV: "NV01",
    email: "sang@mimin.vn",
    password: "sang123",
    name: "Hồ Minh Sang",
    role: "admin",
    chucVu: "Giám Đốc",
    phongBan: "ban-giam-doc",
    nhom: "quan-tri",
    laCongNhan: false,
    sdt: "0774480916",
    isActive: true,
  },
  {
    id: "dinh",
    maNV: "NV02",
    email: "dinh@mimin.vn",
    password: "dinh123",
    name: "Lê Định",
    role: "warehouse",
    chucVu: "Nhân viên Kho",
    phongBan: "kho",
    nhom: "kho",
    laCongNhan: false,
    sdt: "0334047628",
    isActive: true,
  },
  {
    id: "khang",
    maNV: "NV03",
    email: "khang@mimin.vn",
    password: "khang123",
    name: "Nguyễn Triết Khang",
    role: "sewing",
    chucVu: "Nhân Viên Sản Xuất",
    phongBan: "to-may",
    nhom: "cat",
    laCongNhan: true,
    sdt: "0354370534",
    isActive: true,
  },
  {
    id: "phi",
    maNV: "NV04",
    email: "phi@mimin.vn",
    password: "phi123",
    name: "Lương Hoàng Phi",
    role: "admin",
    chucVu: "Quản Lý",
    phongBan: "ban-giam-doc",
    nhom: "quan-tri",
    laCongNhan: false,
    sdt: "0938625594",
    isActive: true,
  },
  {
    id: "ly",
    maNV: "NV-015",
    email: "ly@mimin.vn",
    password: "Mimin@123",
    name: "Đoàn Văn Lý",
    role: "admin",
    chucVu: "Quản Lý",
    phongBan: "ban-giam-doc",
    nhom: "quan-tri",
    laCongNhan: false,
    sdt: "0973590749",
    isActive: true,
  },
  {
    id: "mrhung",
    maNV: "NV05",
    email: "mrhung@mimin.vn",
    password: "Mimin@123",
    name: "Mr Hùng",
    role: "admin",
    chucVu: "Quản trị hệ thống",
    phongBan: "ban-giam-doc",
    nhom: "quan-tri",
    laCongNhan: false,
    sdt: "0835228999",
    isActive: true,
  },
  {
    id: "admin",
    maNV: "ADMIN",
    email: "admin@mimin.com",
    password: "admin",
    name: "Administrator",
    role: "admin",
    chucVu: "Administrator",
    phongBan: "ban-giam-doc",
    nhom: "quan-tri",
    laCongNhan: false,
    isMock: true,
    isActive: true,
  },
  {
    id: "long",
    maNV: "NV16",
    email: "long@mimin.vn",
    password: "123456789",
    name: "Long",
    role: "attendance",
    chucVu: "Nhân viên Chấm công",
    phongBan: "to-may",
    nhom: "cham-cong",
    laCongNhan: true,
    sdt: "",
    isActive: true,
  },
  {
    id: "yenhoa",
    maNV: "NV-018",
    email: "yenhoa@mimin.vn",
    password: "yenhoa123",
    name: "Nguyễn Thị Yến Hoa",
    role: "sales",
    chucVu: "Bán hàng",
    phongBan: "kinh-doanh",
    nhom: "kinh-doanh",
    laCongNhan: false,
    sdt: "0395065827",
    isActive: true,
  },
  {
    id: "chi",
    maNV: "NV-011",
    email: "chi@mimin.vn",
    password: "chi123",
    name: "Lục Thị Kim Chi",
    role: "outsource_checker",
    chucVu: "Kiểm đếm Gia công",
    phongBan: "Sản xuất",
    nhom: "kiem-dem",
    laCongNhan: false,
    sdt: "0900000011",
    isActive: true,
  },
  {
    id: "camthu",
    maNV: "NV-019",
    email: "camthu@mimin.vn",
    password: "camthu123",
    name: "Nguyễn Thị Cẩm Thu",
    role: "attendance",
    chucVu: "Gấp Xếp (Thời Vụ)",
    phongBan: "Sản xuất",
    nhom: "cham-cong",
    laCongNhan: false,
    sdt: "123456789",
    isActive: true,
  },
  {
    id: "khuong",
    maNV: "NV-020",
    email: "khuong@mimin.vn",
    password: "khuong123",
    name: "Lê Hoàng Khương",
    role: "attendance",
    chucVu: "Nhân Viên Ủi",
    phongBan: "Sản xuất",
    nhom: "cham-cong",
    laCongNhan: false,
    sdt: "0932332790",
    isActive: true,
  },
  {
    id: "ctyhaiduong",
    maNV: "NCC-003",
    email: "ctyhaiduong@mimin.vn",
    password: "haiduong123",
    name: "Công ty Hải Dương",
    role: "supplier",
    chucVu: "Nhà cung cấp · Dệt gia công",
    phongBan: "xuong-det",
    nhom: "soi-det-nhuom",
    laCongNhan: false,
    isActive: true,
  },
  {
    id: "thaithanh",
    maNV: "NCC-004",
    email: "nhuomthaithanh@mimin.vn",
    password: "thaithanh123",
    name: "CÔNG TY TNHH TM-SX TÂN THAI THÀNH",
    role: "admin_restricted",
    chucVu: "Sản xuất Sợi · Dệt · Nhuộm",
    phongBan: "xuong-nhuom",
    nhom: "soi-det-nhuom",
    laCongNhan: false,
    sdt: "0901037035",
    isActive: true,
  },
];

export function findUserByEmailFull(email: string): UserAccountFull | undefined {
  return USERS_FULL.find((u) => u.email.toLowerCase() === email.toLowerCase());
}