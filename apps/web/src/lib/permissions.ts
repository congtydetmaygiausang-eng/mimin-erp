// Permission Matrix cho MIMIN ERP
// 9 role × 30 module × 4 action (view/create/edit/delete)
// 2026-08-05: thêm 2 role content + partner (cho 44 user @mimin.vn)
// 2026-08-05: thêm 4 module gia-cong-mobile (trang-chu-gia-cong, cong-viec, san-luong, tien-cong)

import { isSupabaseEnabled, supabase } from "./supabase/client";

export type Role =
  | "admin"
  | "admin_restricted"
  | "planner"
  | "warehouse"
  | "sewing"
  | "qc"
  | "finishing"
  | "accountant"
  | "content"
  | "partner"
  | "supplier"
  | "workshop_customer"
  | "buyer_customer"
  | "cutting"
  | "cutting_staff"
  | "printing"
  | "buttoning"
  | "buttoning_staff"
  | "ironing"
  | "ironing_staff"
  | "packaging"
  | "packaging_staff"
  | "folding_staff"
  | "attendance"
  | "sales"
  | "outsource_checker"
  | "printing_partner"
  | "sewing_partner"
  | "accessory_supplier";
export type Action = "view" | "create" | "edit" | "delete";

export type Module =
  | "dashboard"
  | "lenh-cat"
  | "khach-hang"
  | "ke-hoach-sx"
  | "nhan-su"
  | "kho-vai"
  | "kho-phu-lieu"
  | "kho-thanh-pham"
  | "don-hang"
  | "cong-no-cong-doan"
  | "kiem-tra-chat-luong"
  | "to-may"
  | "hoan-thien"
  | "giao-hang"
  | "cham-cong"
  | "bang-luong"
  | "nha-cung-cap"
  | "cong-no-tong"
  | "gia-cong-ngoai"
  | "bao-cao"
  | "ai-tinh-gia"
  | "khach-hang-tiem-nang"
  | "so-do-chien-luoc"
  | "realtime"
  | "cai-dat"
  | "trang-chu-gia-cong"
  | "bang-dieu-hanh-sx"
  | "soi-det-nhuom"
  | "doi-soat-tien-cong"
  | "audit-log"
  | "phan-quyen-tuy-chinh"
  | "danh-muc-sp"
  | "dat-ncc-phu-lieu"
  | "hoa-don"
  | "van-chuyen"
  | "tin-nhan"
  | "workspace"
  // Modules gia cong mobile (cho NCC + cong nhan)
  | "cong-viec-gia-cong"
  | "ban-giao-gia-cong"
  | "san-luong-gia-cong"
  | "tien-cong-gia-cong"
  // Modules chi tiết sản xuất
  | "to-cat"
  | "to-in-theu"
  | "to-khuy-nut"
  | "to-ui"
  | "to-dong-goi"
  | "thu-chi"
  | "kiem-dem-gia-cong";

export const PRIVILEGED_FINANCE_ATTENDANCE_EMAILS: ReadonlySet<string> = new Set([
  "sang@mimin.vn",
  "phi@mimin.vn",
]);

export const EXECUTIVE_RESTRICTED_MODULES: ReadonlySet<Module> = new Set([
  "thu-chi",
  "bang-luong",
  "khach-hang",
]);

export type UserEmailInput = { email?: string | null } | string | null | undefined;

export function extractNormalizedUserEmail(userOrEmail?: UserEmailInput): string {
  if (!userOrEmail) return "";
  const raw = typeof userOrEmail === "string" ? userOrEmail : userOrEmail.email || "";
  return String(raw).trim().toLowerCase();
}

/** Chỉ sang@mimin.vn và phi@mimin.vn được phép xem Thu chi nội bộ, Bảng lương, Danh sách khách hàng. */
export function isPrivilegedFinanceAttendanceUser(userOrEmail?: UserEmailInput): boolean {
  const email = extractNormalizedUserEmail(userOrEmail);
  return email !== "" && PRIVILEGED_FINANCE_ATTENDANCE_EMAILS.has(email);
}

/** Chỉ sang@mimin.vn và phi@mimin.vn được phép điều chỉnh chấm công / vào làm hộ nhân sự khác. */
export function canManageAttendanceOverride(userOrEmail?: UserEmailInput): boolean {
  return isPrivilegedFinanceAttendanceUser(userOrEmail);
}

export const ROLE_LABELS: Record<Role, string> = {
  admin: "Quản trị viên",
  admin_restricted: "Sản xuất Sợi · Dệt · Nhuộm",
  planner: "Chuyên viên kế hoạch",
  warehouse: "Quản lý kho",
  sewing: "Tổ trưởng may",
  qc: "Kiểm tra chất lượng",
  finishing: "Tổ trưởng hoàn thiện",
  accountant: "Kế toán",
  content: "Content / Media",
  partner: "Đối tác gia công",
  supplier: "Nhà cung cấp",
  workshop_customer: "Khách hàng xưởng",
  buyer_customer: "Khách mua hàng",
  cutting: "Tổ trưởng cắt",
  cutting_staff: "Nhân viên xưởng cắt",
  printing: "Tổ trưởng in thêu",
  buttoning: "Tổ trưởng khuy nút",
  buttoning_staff: "Nhân viên khuy nút",
  ironing: "Tổ trưởng ủi",
  ironing_staff: "Nhân viên ủi",
  packaging: "Tổ trưởng đóng gói",
  packaging_staff: "Nhân viên đóng gói",
  folding_staff: "Nhân viên gấp xếp",
  attendance: "Nhân viên Chấm công",
  sales: "Nhân viên Bán hàng",
  outsource_checker: "Kiểm đếm Gia công",
  printing_partner: "Gia công In / Thêu",
  sewing_partner: "Gia công Tổ May",
  accessory_supplier: "Nhà cung cấp Phụ liệu · Bo cổ",
};

export const ROLE_COLORS: Record<Role, string> = {
  admin: "from-rose-500 to-pink-500",
  admin_restricted: "from-amber-500 to-rose-600",
  planner: "from-violet-500 to-purple-500",
  warehouse: "from-amber-500 to-orange-500",
  sewing: "from-sky-500 to-cyan-500",
  qc: "from-emerald-500 to-green-500",
  finishing: "from-fuchsia-500 to-pink-500",
  accountant: "from-blue-500 to-indigo-500",
  content: "from-pink-500 to-rose-500",
  partner: "from-purple-500 to-fuchsia-500",
  supplier: "from-emerald-500 to-teal-500",
  workshop_customer: "from-blue-500 to-cyan-500",
  buyer_customer: "from-orange-500 to-amber-500",
  cutting: "from-red-500 to-orange-500",
  cutting_staff: "from-rose-400 to-orange-400",
  printing: "from-indigo-500 to-blue-500",
  buttoning: "from-teal-500 to-emerald-500",
  buttoning_staff: "from-teal-400 to-cyan-500",
  ironing: "from-orange-500 to-yellow-500",
  ironing_staff: "from-amber-400 to-yellow-500",
  packaging: "from-stone-500 to-neutral-500",
  packaging_staff: "from-emerald-500 to-green-600",
  folding_staff: "from-lime-500 to-emerald-500",
  attendance: "from-teal-500 to-cyan-500",
  sales: "from-emerald-500 to-teal-600",
  outsource_checker: "from-emerald-600 to-teal-700",
  printing_partner: "from-violet-500 to-purple-500",
  sewing_partner: "from-sky-500 to-cyan-500",
  accessory_supplier: "from-teal-500 to-emerald-600",
};

export const MODULE_LABELS: Record<Module, string> = {
  "dashboard": "Dashboard",
  "lenh-cat": "Lệnh cắt",
  "khach-hang": "Khách hàng",
  "ke-hoach-sx": "Kế hoạch SX",
  "nhan-su": "Nhân sự",
  "kho-vai": "Kho vải",
  "kho-phu-lieu": "Kho phụ liệu",
  "kho-thanh-pham": "Kho thành phẩm",
  "don-hang": "Đơn hàng",
  "cong-no-cong-doan": "Công nợ công đoạn",
  "kiem-tra-chat-luong": "Kiểm tra chất lượng",
  "to-may": "Tổ may",
  "hoan-thien": "Hoàn thiện",
  "giao-hang": "Giao hàng",
  "cham-cong": "Chấm công",
  "bang-luong": "Bảng lương",
  "nha-cung-cap": "Nhà cung cấp",
  "cong-no-tong": "Công nợ tổng",
  "gia-cong-ngoai": "Gia công ngoài",
  "bao-cao": "Báo cáo",
  "ai-tinh-gia": "AI Tính Giá Vốn",
  "khach-hang-tiem-nang": "Khách Hàng Tiềm Năng",
  "so-do-chien-luoc": "Sơ Đồ Chiến Lược",
  "realtime": "Real-time Dashboard",
  "cai-dat": "Cài đặt",
  "trang-chu-gia-cong": "Trang chủ gia công",
  "bang-dieu-hanh-sx": "Bảng điều hành SX",
  "soi-det-nhuom": "Sản xuất Sợi · Dệt · Nhuộm",
  "doi-soat-tien-cong": "Đối soát tiền công",
  "audit-log": "Audit log (lịch sử thao tác)",
  "phan-quyen-tuy-chinh": "Phân quyền tùy chỉnh",
  "danh-muc-sp": "Danh mục sản phẩm",
  "dat-ncc-phu-lieu": "Đơn đặt nhà cung cấp",
  "hoa-don": "Hóa đơn điện tử",
  "van-chuyen": "Vận chuyển",
  "tin-nhan": "Tin nhắn & bảng tin",
  "workspace": "Không gian làm việc",
  "cong-viec-gia-cong": "Công việc gia công",
  "ban-giao-gia-cong": "Bàn giao gia công",
  "san-luong-gia-cong": "Sản lượng gia công",
  "tien-cong-gia-cong": "Tiền công gia công",
  "to-cat": "Tổ Cắt",
  "to-in-theu": "Tổ In/Thêu",
  "to-khuy-nut": "Tổ Khuy Nút",
  "to-ui": "Tổ Ủi",
  "to-dong-goi": "Tổ Đóng Gói",
  "thu-chi": "Thu chi nội bộ",
  "kiem-dem-gia-cong": "Kiểm đếm Gia công",
};

// Permission Matrix: 7 role × 21 module × 4 action
// 'r' = view, 'c' = create, 'u' = edit (update), 'd' = delete
// Empty string = no access
const PERMISSIONS: Record<Role, Partial<Record<Module, string>>> = {
  // Admin: toàn quyền tất cả
  admin: {
    "dashboard": "rcud",
    "lenh-cat": "rcud",
    "khach-hang": "rcud",
    "ke-hoach-sx": "rcud",
    "nhan-su": "rcud",
    "kho-vai": "rcud",
    "kho-phu-lieu": "rcud",
    "kho-thanh-pham": "rcud",
    "don-hang": "rcud",
    "cong-no-cong-doan": "rcud",
    "kiem-tra-chat-luong": "rcud",
    "to-may": "rcud",
    "hoan-thien": "rcud",
    "giao-hang": "rcud",
    "cham-cong": "rcud",
    "bang-luong": "rcud",
    "nha-cung-cap": "rcud",
    "cong-no-tong": "rcud",
    "gia-cong-ngoai": "rcud",
    "bao-cao": "rcud",
    "ai-tinh-gia": "rcud",
    "khach-hang-tiem-nang": "rcud",
    "so-do-chien-luoc": "rcud",
    "realtime": "rcud",
    "cai-dat": "rcud",
    "trang-chu-gia-cong": "rcud",
    "bang-dieu-hanh-sx": "rcud",
    "soi-det-nhuom": "rcud",
    "doi-soat-tien-cong": "rcud",
    "audit-log": "rcud",
    "phan-quyen-tuy-chinh": "rcud",
    "danh-muc-sp": "rcud",
    "dat-ncc-phu-lieu": "rcud",
    "cong-viec-gia-cong": "rcud",
    "ban-giao-gia-cong": "rcud",
    "san-luong-gia-cong": "rcud",
    "tien-cong-gia-cong": "rcud",
    "to-cat": "rcud",
    "to-in-theu": "rcud",
    "to-khuy-nut": "rcud",
    "to-ui": "rcud",
    "to-dong-goi": "rcud",
    "thu-chi": "rcud",
    "kiem-dem-gia-cong": "rcud",
  },
  // Công ty Hải Dương (ctyhaiduong@mimin.vn): CHỈ được xem & thao tác tab Sản xuất Sợi · Dệt · Nhuộm (/san-xuat-erp).
  admin_restricted: {
    "soi-det-nhuom": "rcud",
  },
  // Planner (chuyên viên kế hoạch): tạo lệnh cắt, KH, đơn hàng, KHSX. Xem các phần liên quan
  planner: {
    "dashboard": "r",
    "lenh-cat": "rcu",
    "khach-hang": "",
    "ke-hoach-sx": "rcu",
    "nhan-su": "r",
    "kho-vai": "r",
    "kho-phu-lieu": "r",
    "kho-thanh-pham": "r",
    "don-hang": "rcu",
    "cong-no-cong-doan": "r",
    "kiem-tra-chat-luong": "r",
    "to-may": "r",
    "hoan-thien": "r",
    "giao-hang": "r",
    "cham-cong": "rcu",
    "bang-luong": "",
    "nha-cung-cap": "rcu",
    "cong-no-tong": "rcu",
    "bao-cao": "r",
    "ai-tinh-gia": "r",
    "khach-hang-tiem-nang": "rcu",
    "so-do-chien-luoc": "rcu",
    "realtime": "r",
    "cai-dat": "",
    "trang-chu-gia-cong": "r",
    "bang-dieu-hanh-sx": "rcu",
    "soi-det-nhuom": "rcu",
    "doi-soat-tien-cong": "r",
    "audit-log": "",
    "phan-quyen-tuy-chinh": "",
    "danh-muc-sp": "rcu",
    "dat-ncc-phu-lieu": "rcu",
    "cong-viec-gia-cong": "r",
    "ban-giao-gia-cong": "r",
    "san-luong-gia-cong": "r",
    "tien-cong-gia-cong": "r",
    "thu-chi": "",
    "kiem-dem-gia-cong": "r",
  },
  // Warehouse (quản lý kho): CRUD kho, xem các phần liên quan
  warehouse: {
    "dashboard": "r",
    "lenh-cat": "r",
    "khach-hang": "",
    "ke-hoach-sx": "r",
    "nhan-su": "r",
    "kho-vai": "rcu",
    "kho-phu-lieu": "rcu",
    "kho-thanh-pham": "rcu",
    "don-hang": "r",
    "cong-no-cong-doan": "",
    "kiem-tra-chat-luong": "r",
    "to-may": "",
    "hoan-thien": "r",
    "giao-hang": "r",
    "cham-cong": "rcu",
    "bang-luong": "",
    "nha-cung-cap": "rcu",
    "cong-no-tong": "rcu",
    "gia-cong-ngoai": "r",
    "bao-cao": "r",
    "realtime": "r",
    "cai-dat": "",
    "trang-chu-gia-cong": "r",
    "bang-dieu-hanh-sx": "r",
    "soi-det-nhuom": "r",
    "doi-soat-tien-cong": "",
    "audit-log": "",
    "phan-quyen-tuy-chinh": "",
    "danh-muc-sp": "r",
    "thu-chi": "",
  },
  // Sewing (tổ trưởng may): quản lý tổ may, chấm công, xem lệnh cắt
  sewing: {
    "dashboard": "r",
    "lenh-cat": "r",
    "khach-hang": "",
    "ke-hoach-sx": "r",
    "nhan-su": "r",
    "kho-vai": "r",
    "kho-phu-lieu": "r",
    "kho-thanh-pham": "r",
    "don-hang": "r",
    "cong-no-cong-doan": "r",
    "kiem-tra-chat-luong": "r",
    "to-may": "rcu",
    "hoan-thien": "r",
    "giao-hang": "",
    "cham-cong": "rcu",
    "bang-luong": "",
    "nha-cung-cap": "",
    "gia-cong-ngoai": "r",
    "bao-cao": "r",
    "realtime": "r",
    "cai-dat": "",
    "trang-chu-gia-cong": "rcu",
    "bang-dieu-hanh-sx": "r",
    "soi-det-nhuom": "r",
    "doi-soat-tien-cong": "r",
    "audit-log": "",
    "phan-quyen-tuy-chinh": "",
    "danh-muc-sp": "r",
    "cong-viec-gia-cong": "rcu",
    "ban-giao-gia-cong": "rcu",
    "san-luong-gia-cong": "r",
    "tien-cong-gia-cong": "r",
    "thu-chi": "",
  },
  // QC (kiểm tra chất lượng): CRUD QC, xem các phần liên quan SX
  qc: {
    "dashboard": "r",
    "lenh-cat": "r",
    "khach-hang": "",
    "ke-hoach-sx": "r",
    "nhan-su": "r",
    "kho-vai": "r",
    "kho-phu-lieu": "r",
    "kho-thanh-pham": "r",
    "don-hang": "r",
    "cong-no-cong-doan": "",
    "kiem-tra-chat-luong": "rcu",
    "to-may": "r",
    "hoan-thien": "r",
    "giao-hang": "r",
    "cham-cong": "rcu",
    "bang-luong": "",
    "nha-cung-cap": "",
    "gia-cong-ngoai": "r",
    "bao-cao": "r",
    "realtime": "r",
    "cai-dat": "",
    "trang-chu-gia-cong": "r",
    "bang-dieu-hanh-sx": "r",
    "soi-det-nhuom": "r",
    "doi-soat-tien-cong": "",
    "audit-log": "",
    "phan-quyen-tuy-chinh": "",
    "danh-muc-sp": "r",
    "cong-viec-gia-cong": "r",
    "ban-giao-gia-cong": "r",
    "san-luong-gia-cong": "r",
    "tien-cong-gia-cong": "r",
    "thu-chi": "",
    "kiem-dem-gia-cong": "rcu",
  },
  // Finishing (tổ trưởng hoàn thiện): CRUD hoàn thiện, giao hàng
  finishing: {
    "dashboard": "r",
    "lenh-cat": "r",
    "khach-hang": "",
    "ke-hoach-sx": "r",
    "nhan-su": "r",
    "kho-vai": "r",
    "kho-phu-lieu": "r",
    "kho-thanh-pham": "rcu",
    "don-hang": "r",
    "cong-no-cong-doan": "r",
    "kiem-tra-chat-luong": "r",
    "to-may": "r",
    "hoan-thien": "rcu",
    "giao-hang": "rcu",
    "cham-cong": "rcu",
    "bang-luong": "",
    "nha-cung-cap": "",
    "gia-cong-ngoai": "r",
    "bao-cao": "r",
    "realtime": "r",
    "cai-dat": "",
    "trang-chu-gia-cong": "rcu",
    "bang-dieu-hanh-sx": "r",
    "soi-det-nhuom": "r",
    "doi-soat-tien-cong": "r",
    "audit-log": "",
    "phan-quyen-tuy-chinh": "",
    "danh-muc-sp": "r",
    "cong-viec-gia-cong": "rcu",
    "ban-giao-gia-cong": "rcu",
    "san-luong-gia-cong": "r",
    "tien-cong-gia-cong": "r",
    "thu-chi": "",
    "kiem-dem-gia-cong": "rcu",
  },
  // Các role sản xuất chi tiết mới thêm
  cutting: {
    "dashboard": "r",
    "lenh-cat": "r",
    "to-cat": "rcu",
    "cham-cong": "rcu",
    "thu-chi": "",
  },
  printing: {
    "dashboard": "r",
    "lenh-cat": "r",
    "to-in-theu": "rcu",
    "cham-cong": "rcu",
    "thu-chi": "",
  },
  buttoning: {
    "dashboard": "r",
    "lenh-cat": "r",
    "to-khuy-nut": "rcu",
    "cham-cong": "rcu",
    "thu-chi": "",
  },
  ironing: {
    "dashboard": "r",
    "lenh-cat": "r",
    "to-ui": "rcu",
    "cham-cong": "rcu",
    "thu-chi": "",
  },
  packaging: {
    "dashboard": "r",
    "lenh-cat": "r",
    "to-dong-goi": "rcu",
    "cham-cong": "rcu",
    "thu-chi": "",
  },
  // Nhân viên từng bộ phận: mặc định chỉ vào đúng khâu phụ trách + Chấm công (admin bật thêm trong Phân quyền tùy chỉnh nếu cần)
  cutting_staff: {
    "to-cat": "rcu",
    "cham-cong": "rcu",
  },
  buttoning_staff: {
    "to-khuy-nut": "rcu",
    "cham-cong": "rcu",
  },
  ironing_staff: {
    "to-ui": "rcu",
    "cham-cong": "rcu",
  },
  packaging_staff: {
    "to-dong-goi": "rcu",
    "cham-cong": "rcu",
  },
  folding_staff: {
    "to-dong-goi": "rcu",
    "cham-cong": "rcu",
  },
  // Accountant (kế toán): CRUD bảng lương, công nợ, NCC, xem báo cáo
  accountant: {
    "dashboard": "r",
    "lenh-cat": "r",
    "khach-hang": "",
    "ke-hoach-sx": "r",
    "nhan-su": "r",
    "kho-vai": "r",
    "kho-phu-lieu": "r",
    "kho-thanh-pham": "r",
    "don-hang": "r",
    "cong-no-cong-doan": "rcu",
    "kiem-tra-chat-luong": "r",
    "to-may": "",
    "hoan-thien": "r",
    "giao-hang": "r",
    "cham-cong": "rcu",
    "bang-luong": "",
    "nha-cung-cap": "rcu",
    "cong-no-tong": "rcu",
    "gia-cong-ngoai": "rcu",
    "bao-cao": "r",
    "ai-tinh-gia": "r",
    "realtime": "r",
    "cai-dat": "",
    "trang-chu-gia-cong": "r",
    "bang-dieu-hanh-sx": "r",
    "soi-det-nhuom": "r",
    "doi-soat-tien-cong": "rcu",
    "audit-log": "",
    "phan-quyen-tuy-chinh": "",
    "danh-muc-sp": "r",
    "cong-viec-gia-cong": "r",
    "ban-giao-gia-cong": "r",
    "san-luong-gia-cong": "r",
    "tien-cong-gia-cong": "r",
    "thu-chi": "",
    "kiem-dem-gia-cong": "r",
  },
  // Content (Content / Media): CRUD danh mục SP, xem đơn hàng + sản xuất để chụp ảnh, báo cáo marketing
  content: {
    "dashboard": "r",
    "lenh-cat": "r",
    "khach-hang": "",
    "ke-hoach-sx": "r",
    "nhan-su": "",
    "kho-vai": "",
    "kho-phu-lieu": "",
    "kho-thanh-pham": "r",
    "don-hang": "r",
    "cong-no-cong-doan": "",
    "kiem-tra-chat-luong": "",
    "to-may": "",
    "hoan-thien": "",
    "giao-hang": "",
    "cham-cong": "rcu",
    "bang-luong": "",
    "nha-cung-cap": "r",
    "cong-no-tong": "r",
    "gia-cong-ngoai": "",
    "bao-cao": "r",
    "khach-hang-tiem-nang": "rcu",
    "so-do-chien-luoc": "rcu",
    "realtime": "",
    "cai-dat": "",
    "trang-chu-gia-cong": "",
    "bang-dieu-hanh-sx": "",
    "doi-soat-tien-cong": "",
    "audit-log": "",
    "phan-quyen-tuy-chinh": "",
    "danh-muc-sp": "rcu",
    "cong-viec-gia-cong": "",
    "ban-giao-gia-cong": "",
    "san-luong-gia-cong": "",
    "tien-cong-gia-cong": "",
    "thu-chi": "",
  },
  // Partner (đối tác gia công may): CHỈ thấy phiếu giao cho mình - dùng cho 20 NCC
  partner: {
    "dashboard": "",
    "lenh-cat": "r",
    "khach-hang": "",
    "ke-hoach-sx": "",
    "nhan-su": "",
    "kho-vai": "",
    "kho-phu-lieu": "",
    "kho-thanh-pham": "",
    "don-hang": "",
    "cong-no-cong-doan": "",
    "kiem-tra-chat-luong": "",
    "to-may": "",
    "hoan-thien": "",
    "giao-hang": "",
    "cham-cong": "",
    "bang-luong": "",
    "nha-cung-cap": "r",
    "cong-no-tong": "r",
    "gia-cong-ngoai": "r",
    "bao-cao": "",
    "realtime": "",
    "cai-dat": "",
    "trang-chu-gia-cong": "ru",
    "bang-dieu-hanh-sx": "",
    "doi-soat-tien-cong": "",
    "audit-log": "",
    "phan-quyen-tuy-chinh": "",
    "danh-muc-sp": "",
    "cong-viec-gia-cong": "ru",
    "ban-giao-gia-cong": "ru",
    "san-luong-gia-cong": "r",
    "tien-cong-gia-cong": "r",
  },
  // Nhà cung cấp (dệt / nhuộm gia công): CHỈ xem & thao tác phân hệ Sản xuất Sợi · Dệt · Nhuộm.
  supplier: {
    "soi-det-nhuom": "rcud",
  },
  // Khách hàng xưởng: tạo và chỉnh sửa đơn của chính xưởng mình.
  workshop_customer: {
    "dashboard": "r",
    "don-hang": "rcu",
    "danh-muc-sp": "r",
    "dat-ncc-phu-lieu": "r",
    "giao-hang": "r",
  },
  // Khách mua hàng: đặt mua, sửa đơn chưa xác nhận và theo dõi giao hàng.
  buyer_customer: {
    "dashboard": "r",
    "don-hang": "rcu",
    "danh-muc-sp": "r",
    "giao-hang": "r",
  },
  // Nhân viên chỉ vào chấm công hằng ngày (không xem các phân hệ quản trị/sản xuất khác).
  attendance: {
    "cham-cong": "rcu",
  },
  // Nhân viên Bán hàng: Chấm công + Đơn hàng + Kho thành phẩm + Danh mục sản phẩm.
  sales: {
    "cham-cong": "rcu",
    "don-hang": "rcu",
    "kho-thanh-pham": "rcu",
    "danh-muc-sp": "rcu",
  },
  // Nhân viên Kiểm đếm Gia công (chị Kim Chi NV-011): Chấm công + Kiểm đếm nhận hàng gia công (ảnh + chữ ký).
  outsource_checker: {
    "cham-cong": "rcu",
    "kiem-dem-gia-cong": "rcu",
  },
  // Đối tác gia công In / Thêu: CHỈ xem & cập nhật đúng khâu Tổ In / Thêu cho các lệnh giao cho xưởng mình.
  printing_partner: {
    "to-in-theu": "rcu",
  },
  // Đối tác gia công May: CHỈ xem & cập nhật đúng khâu Tổ May cho các lệnh giao cho xưởng mình.
  sewing_partner: {
    "to-may": "rcu",
  },
  // Nhà cung cấp Phụ liệu / Bo cổ (VD: Vũ Văn Hiệp NCC-006): CHỈ thấy tab Đặt NCC phụ liệu để nhận & thực hiện đơn.
  accessory_supplier: {
    "dat-ncc-phu-lieu": "ru",
  },
};

/** Quyền cho các phân hệ dùng chung và tài khoản ngoài hệ thống. */
const ADDITIONAL_PERMISSIONS: Partial<Record<Role, Partial<Record<Module, string>>>> = {
  admin: { "hoa-don": "rcud", "van-chuyen": "rcud", "tin-nhan": "rcud", "workspace": "rcud" },
  planner: { "hoa-don": "r", "van-chuyen": "r", "tin-nhan": "rcu", "workspace": "r" },
  warehouse: { "van-chuyen": "rcu", "tin-nhan": "r", "workspace": "r" },
  sewing: { "tin-nhan": "r", "workspace": "r" },
  qc: { "tin-nhan": "r", "workspace": "r" },
  finishing: { "van-chuyen": "rcu", "tin-nhan": "r", "workspace": "r" },
  accountant: { "hoa-don": "rcu", "van-chuyen": "r", "tin-nhan": "r", "workspace": "r" },
  content: { "tin-nhan": "rcu", "workspace": "r" },
  partner: {
    "dashboard": "r", "dat-ncc-phu-lieu": "ru", "cong-no-cong-doan": "r", "cham-cong": "ru",
    "hoa-don": "r", "tin-nhan": "ru", "workspace": "r",
  },
  workshop_customer: { "hoa-don": "r", "tin-nhan": "r", "workspace": "r" },
  buyer_customer: { "hoa-don": "r", "tin-nhan": "r", "workspace": "r" },
  cutting: { "tin-nhan": "r", "workspace": "r" },
  printing: { "tin-nhan": "r", "workspace": "r" },
  buttoning: { "tin-nhan": "r", "workspace": "r" },
  ironing: { "tin-nhan": "r", "workspace": "r" },
  packaging: { "tin-nhan": "r", "workspace": "r" },
};

// ============================================
// CUSTOM PERMISSION MATRIX (admin có thể tùy chỉnh)
// Cache local-first + đồng bộ Supabase giữa các máy.
// ============================================
const CUSTOM_MATRIX_KEY = "mimin_permission_matrix_v3_admin_only";
export const PERMISSION_MATRIX_CHANGED_EVENT = "mimin:permission-matrix-changed";
export type PermissionMatrix = Record<Role, Partial<Record<Module, string>>>;

/** Read the previous browser cache without replacing either saved version. */
export function getLegacyPermissionMatrix(): PermissionMatrix | null {
  if (typeof window === "undefined") return null;
  const raw = localStorage.getItem("mimin_permission_matrix_v2");
  if (!raw) return null;
  const parsed: unknown = JSON.parse(raw);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Bản phân quyền cũ không hợp lệ");
  }
  const custom = parsed as Record<string, unknown>;
  if (!Object.keys(PERMISSIONS).some((role) => role in custom)) {
    throw new Error("Bản phân quyền cũ không có vai trò hợp lệ");
  }
  const restored = {} as PermissionMatrix;
  for (const role of Object.keys(PERMISSIONS) as Role[]) {
    const overrides = custom[role];
    restored[role] = { ...PERMISSIONS[role] };
    if (overrides === undefined) continue;
    if (!overrides || typeof overrides !== "object" || Array.isArray(overrides)) {
      throw new Error(`Quyền cũ của ${role} không hợp lệ`);
    }
    for (const [module, value] of Object.entries(overrides)) {
      if (typeof value !== "string" || !/^[rcud]*$/.test(value)) {
        throw new Error(`Quyền cũ của ${role}/${module} không hợp lệ`);
      }
      if (Object.prototype.hasOwnProperty.call(MODULE_LABELS, module)) {
        restored[role][module as Module] = value;
      }
    }
  }
  return normalizeMatrix(restored);
}

function getAdminOnlyMatrix(): PermissionMatrix {
  const modules = Object.keys(MODULE_LABELS) as Module[];
  return Object.fromEntries(
    (Object.keys(PERMISSIONS) as Role[]).map((role) => [
      role,
      Object.fromEntries(modules.map((module) => [module, role === "admin" ? "rcud" : (PERMISSIONS[role]?.[module] || "")])),
    ]),
  ) as PermissionMatrix;
}

const INTERNAL_ATTENDANCE_ROLES: Role[] = [
  "planner",
  "warehouse",
  "sewing",
  "qc",
  "finishing",
  "accountant",
  "content",
  "cutting",
  "cutting_staff",
  "printing",
  "buttoning",
  "buttoning_staff",
  "ironing",
  "ironing_staff",
  "packaging",
  "packaging_staff",
  "folding_staff",
  "attendance",
  "sales",
  "outsource_checker",
];

function normalizeMatrixInternal(matrix?: PermissionMatrix): PermissionMatrix {
  const base = getAdminOnlyMatrix();
  if (!matrix) return base;
  (Object.keys(base) as Role[]).forEach((role) => {
    if (role === "admin") return;
    (Object.keys(MODULE_LABELS) as Module[]).forEach((module) => {
      base[role][module] = matrix[role]?.[module] ?? (PERMISSIONS[role]?.[module] || "");
    });
  });

  // Auto-heal ma trận cũ trong DB/localStorage khi mới mở quyền Chấm công cho toàn bộ nhân viên nội bộ
  const isLegacyAttendanceMatrix =
    matrix.cutting?.["cham-cong"] === undefined ||
    matrix.attendance?.["cham-cong"] === undefined ||
    (!matrix.warehouse?.["cham-cong"] &&
      !matrix.qc?.["cham-cong"] &&
      !matrix.content?.["cham-cong"] &&
      !matrix.cutting?.["cham-cong"]);
  if (isLegacyAttendanceMatrix) {
    INTERNAL_ATTENDANCE_ROLES.forEach((role) => {
      if (!base[role]["cham-cong"]) {
        base[role]["cham-cong"] = "rcu";
      }
    });
  }

  // Auto-heal ma trận cũ trong DB khi mới thêm phân hệ kiem-dem-gia-cong
  if (matrix.outsource_checker?.["kiem-dem-gia-cong"] === undefined) {
    base.outsource_checker["cham-cong"] = base.outsource_checker["cham-cong"] || "rcu";
    base.outsource_checker["kiem-dem-gia-cong"] = "rcu";
    if (!base.qc["kiem-dem-gia-cong"]) base.qc["kiem-dem-gia-cong"] = "rcu";
    if (!base.finishing["kiem-dem-gia-cong"]) base.finishing["kiem-dem-gia-cong"] = "rcu";
    if (!base.accountant["kiem-dem-gia-cong"]) base.accountant["kiem-dem-gia-cong"] = "r";
    if (!base.planner["kiem-dem-gia-cong"]) base.planner["kiem-dem-gia-cong"] = "r";
  }

  // Auto-heal ma trận cũ trong DB khi mới tách phân hệ công nợ tổng (/nha-cung-cap/cong-no-tong)
  if (matrix.admin?.["cong-no-tong"] === undefined) {
    (Object.keys(base) as Role[]).forEach((role) => {
      if (role === "admin" || role === "admin_restricted") return;
      if (matrix[role]?.["cong-no-tong"] === undefined) {
        base[role]["cong-no-tong"] = base[role]["nha-cung-cap"] || "";
      }
    });
  }

  // Auto-heal ma trận cũ trong DB khi mới tách phân hệ Sản xuất Sợi · Dệt · Nhuộm (/san-xuat-erp)
  if (matrix.admin?.["soi-det-nhuom"] === undefined) {
    (Object.keys(base) as Role[]).forEach((role) => {
      if (role === "admin" || role === "admin_restricted" || role === "supplier") return;
      if (matrix[role]?.["soi-det-nhuom"] === undefined) {
        base[role]["soi-det-nhuom"] = base[role]["bang-dieu-hanh-sx"] || "";
      }
    });
  }

  // Khóa role admin_restricted và supplier (ctyhaiduong@mimin.vn) CHỈ xem & thao tác Sản xuất Sợi · Dệt · Nhuộm
  for (const lockedRole of ["admin_restricted", "supplier"] as const) {
    if (
      matrix[lockedRole]?.["soi-det-nhuom"] === undefined ||
      (Object.keys(MODULE_LABELS) as Module[]).some(
        (module) => module !== "soi-det-nhuom" && Boolean(matrix[lockedRole]?.[module]),
      )
    ) {
      (Object.keys(MODULE_LABELS) as Module[]).forEach((module) => {
        base[lockedRole][module] = module === "soi-det-nhuom" ? "rcud" : "";
      });
    }
  }

  // Khóa role đối tác gia công chuyên khâu & NCC phụ liệu chuyên biệt
  const lockedPartnerStages: Array<{ role: "printing_partner" | "sewing_partner" | "accessory_supplier"; module: Module; perms: string }> = [
    { role: "printing_partner", module: "to-in-theu", perms: "rcu" },
    { role: "sewing_partner", module: "to-may", perms: "rcu" },
    { role: "accessory_supplier", module: "dat-ncc-phu-lieu", perms: "ru" },
  ];
  for (const { role: partnerRole, module: allowedModule, perms } of lockedPartnerStages) {
    if (
      matrix[partnerRole]?.[allowedModule] === undefined ||
      matrix[partnerRole]?.[allowedModule] !== perms ||
      (Object.keys(MODULE_LABELS) as Module[]).some(
        (module) => module !== allowedModule && Boolean(matrix[partnerRole]?.[module]),
      )
    ) {
      (Object.keys(MODULE_LABELS) as Module[]).forEach((module) => {
        base[partnerRole][module] = module === allowedModule ? perms : "";
      });
    }
  }

  // Khóa 3 phân hệ tài chính/nhạy cảm ("thu-chi", "bang-luong", "khach-hang") khỏi toàn bộ role không phải admin;
  // với admin cũng chỉ sang@mimin.vn và phi@mimin.vn được truy cập ở lớp kiểm tra user.
  (Object.keys(base) as Role[]).forEach((role) => {
    if (role === "admin") return;
    EXECUTIVE_RESTRICTED_MODULES.forEach((mod) => {
      base[role][mod] = "";
    });
  });

  return base;
}

export function normalizeMatrix(matrix?: PermissionMatrix): PermissionMatrix {
  return normalizeMatrixInternal(matrix);
}

function cacheMatrix(matrix: PermissionMatrix): PermissionMatrix {
  const normalized = normalizeMatrix(matrix);
  if (typeof window !== "undefined") {
    localStorage.setItem(CUSTOM_MATRIX_KEY, JSON.stringify(normalized));
    window.dispatchEvent(new CustomEvent(PERMISSION_MATRIX_CHANGED_EVENT, { detail: normalized }));
  }
  return normalized;
}

/** Load matrix hiệu lực: ưu tiên localStorage (admin tùy chỉnh), fallback PERMISSIONS mặc định */
export function getEffectivePermissions(): PermissionMatrix {
  const defaults = getAdminOnlyMatrix();
  if (typeof window === "undefined") return defaults;
  try {
    const raw = localStorage.getItem(CUSTOM_MATRIX_KEY);
    if (raw) {
      return normalizeMatrix(JSON.parse(raw) as PermissionMatrix);
    }
  } catch {}
  return defaults;
}

/** Lưu cache ngay để UI phản hồi nhanh, sau đó đồng bộ dùng chung lên Supabase. */
export async function saveCustomMatrix(matrix: PermissionMatrix): Promise<{ synced: boolean; warning?: string }> {
  if (typeof window === "undefined") return { synced: false };
  try {
    const normalized = cacheMatrix(matrix);
    if (isSupabaseEnabled && supabase) {
      let { data: sessionData } = await supabase.auth.getSession();
      const session = sessionData.session;
      const isStale =
        !session?.access_token ||
        (typeof session.expires_at === "number" &&
          session.expires_at * 1000 < Date.now() + 60_000);
      if (isStale) {
        const refreshed = await supabase.auth.refreshSession().catch(() => null);
        if (refreshed?.data) {
          sessionData = { session: refreshed.data.session };
        }
      }
      if (!sessionData.session) {
        return {
          synced: false,
          warning: "Đã lưu ma trận vào máy này. Phiên Supabase đã hết hạn nên chưa đồng bộ lên mây.",
        };
      }
      
      const { error } = await supabase.from("permission_settings").upsert({
        id: "global",
        matrix: normalized,
        updated_at: new Date().toISOString(),
      });

      if (error) {
        // Nếu lỗi phân quyền bảng permission_settings (mã 42501 hoặc permission denied)
        if (error.code === "42501" || error.message?.toLowerCase().includes("permission denied")) {
          console.warn("[permissions] Supabase thiếu GRANT cho bảng permission_settings:", error);
          return {
            synced: false,
            warning: "Đã lưu ma trận trên máy này! Để đồng bộ đa máy, hãy chạy script SQL cấp quyền bảng permission_settings trên Supabase.",
          };
        }
        throw new Error(error.message || JSON.stringify(error));
      }
    }
    return { synced: true };
  } catch (err: any) {
    console.error("[permissions] Không lưu được custom matrix:", err);
    throw new Error(err.message || "Lỗi không xác định");
  }
}

export async function loadSharedPermissionMatrix(): Promise<PermissionMatrix> {
  if (!isSupabaseEnabled || !supabase) return getEffectivePermissions();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    const { data, error } = await supabase
      .from("permission_settings")
      .select("matrix")
      .eq("id", "global")
      .abortSignal(controller.signal)
      .maybeSingle();
    if (error || !data?.matrix) return getEffectivePermissions();
    return cacheMatrix(data.matrix as PermissionMatrix);
  } catch {
    return getEffectivePermissions();
  } finally {
    clearTimeout(timer);
  }
}

export function subscribeSharedPermissionMatrix(onChange: (matrix: PermissionMatrix) => void): () => void {
  if (!isSupabaseEnabled || !supabase) return () => {};
  const channelId = `permission-settings-global-${Date.now()}-${Math.random()}`;
  const channel = supabase.channel(channelId).on(
    "postgres_changes",
    { event: "*", schema: "public", table: "permission_settings", filter: "id=eq.global" },
    (payload) => {
      const matrix = (payload.new as { matrix?: PermissionMatrix })?.matrix;
      if (matrix) onChange(cacheMatrix(matrix));
    },
  ).subscribe();
  return () => { void supabase?.removeChannel(channel); };
}

/** Reset về mặc định */
export function resetCustomMatrix(): void {
  if (typeof window === "undefined") return;
  localStorage.removeItem(CUSTOM_MATRIX_KEY);
  window.dispatchEvent(new Event(PERMISSION_MATRIX_CHANGED_EVENT));
}

export function can(
  role: Role | string | undefined,
  module: Module,
  action: Action,
  userOrEmail?: UserEmailInput,
): boolean {
  if (!role) return false;
  if (EXECUTIVE_RESTRICTED_MODULES.has(module) && userOrEmail !== undefined) {
    if (!isPrivilegedFinanceAttendanceUser(userOrEmail)) return false;
  }
  const matrix = getEffectivePermissions();
  const r = matrix[role as Role];
  if (!r) return false;
  const perms = r[module] || "";
  switch (action) {
    case "view": return perms.includes("r");
    case "create": return perms.includes("c");
    case "edit": return perms.includes("u");
    case "delete": return perms.includes("d");
    default: return false;
  }
}

export const canView = (role: Role | string | undefined, mod: Module, userOrEmail?: UserEmailInput) =>
  can(role, mod, "view", userOrEmail);
export const canCreate = (role: Role | string | undefined, mod: Module, userOrEmail?: UserEmailInput) =>
  can(role, mod, "create", userOrEmail);
export const canEdit = (role: Role | string | undefined, mod: Module, userOrEmail?: UserEmailInput) =>
  can(role, mod, "edit", userOrEmail);
export const canDelete = (role: Role | string | undefined, mod: Module, userOrEmail?: UserEmailInput) =>
  can(role, mod, "delete", userOrEmail);

export function getAccessibleModules(role: Role | string | undefined, userOrEmail?: UserEmailInput): Module[] {
  if (!role) return [];
  const matrix = getEffectivePermissions();
  const r = matrix[role as Role];
  if (!r) return [];
  return (Object.keys(r) as Module[]).filter((m) => can(role, m, "view", userOrEmail));
}

export function getFullMatrix(): Record<Role, Partial<Record<Module, string>>> {
  return getEffectivePermissions();
}

export const ALL_ROLES: Role[] = [
  "admin", "admin_restricted", "planner", "warehouse", "sewing", "qc", "finishing", "accountant", "content", "partner", "printing_partner", "sewing_partner", "supplier", "accessory_supplier", "workshop_customer", "buyer_customer",
  "cutting", "cutting_staff", "printing", "buttoning", "buttoning_staff", "ironing", "ironing_staff", "packaging", "packaging_staff", "folding_staff", "attendance", "sales", "outsource_checker"
];

/** Kiểm tra role có thuộc nhóm đối tác gia công ngoài hay không. */
export function isOutsourcePartnerRole(role?: string | null): boolean {
  const r = String(role || "").trim().toLowerCase();
  return r === "partner" || r === "printing_partner" || r === "sewing_partner";
}

/** Kiểm tra role có phải NCC Phụ liệu / Bo cổ chuyên biệt hay không. */
export function isAccessorySupplierRole(role?: string | null): boolean {
  return String(role || "").trim().toLowerCase() === "accessory_supplier";
}

/** Tuyến mặc định sau khi đăng nhập hoặc quay về trang chính theo vai trò. */
export function getDefaultLandingRoute(role?: string | null): string {
  if (!role) return "/login/";
  if (role === "printing_partner") return "/ui-intd/";
  if (role === "sewing_partner") return "/to-may-work/";
  if (role === "accessory_supplier") return "/phieu-dat-ncc-phu-lieu/";
  if (role === "partner") return "/trang-chu-gia-cong/";
  if (role === "supplier" && canView(role, "soi-det-nhuom")) return "/san-xuat-erp/?tab=flow&step=detmoc";
  if (role === "admin_restricted" && canView(role, "soi-det-nhuom")) return "/san-xuat-erp/";
  if (role === "outsource_checker" && canView(role, "kiem-dem-gia-cong")) return "/kiem-dem-gia-cong/";
  if (canView(role, "dashboard")) return "/dashboard/";
  const departmentStaffRoles = new Set<string>([
    "cutting_staff",
    "buttoning_staff",
    "ironing_staff",
    "packaging_staff",
    "folding_staff",
  ]);
  const fallbackRoutes: ReadonlyArray<readonly [Module, string]> = [
    ["soi-det-nhuom", "/san-xuat-erp/"],
    ["to-cat", "/to-cat-work/"],
    ["to-may", "/to-may-work/"],
    ["to-in-theu", "/ui-intd/"],
    ["to-khuy-nut", "/ui-khuy-nut/"],
    ["to-ui", "/ui-ui/"],
    ["to-dong-goi", "/ui-dong-goi/"],
    ["hoan-thien", "/to-ht-work/"],
    ["kiem-tra-chat-luong", "/qc/"],
    ["kho-thanh-pham", "/kho-thanh-pham/"],
  ];
  if (departmentStaffRoles.has(role)) {
    for (const [mod, href] of fallbackRoutes) {
      if (canView(role, mod)) return href;
    }
  }
  if (canView(role, "cham-cong")) return "/cham-cong/";
  for (const [mod, href] of fallbackRoutes) {
    if (canView(role, mod)) return href;
  }
  return "/dashboard/";
}

export const ALL_MODULES: Module[] = [
  "dashboard", "lenh-cat", "khach-hang", "ke-hoach-sx", "nhan-su",
  "kho-vai", "kho-phu-lieu", "kho-thanh-pham", "don-hang",
  "cong-no-cong-doan", "kiem-tra-chat-luong", "to-may", "hoan-thien",
  "giao-hang", "cham-cong", "bang-luong", "nha-cung-cap", "cong-no-tong",
  "gia-cong-ngoai", "bao-cao", "ai-tinh-gia", "khach-hang-tiem-nang",
  "so-do-chien-luoc", "realtime", "cai-dat",
  "trang-chu-gia-cong", "bang-dieu-hanh-sx", "soi-det-nhuom", "doi-soat-tien-cong",
  "audit-log", "phan-quyen-tuy-chinh", "danh-muc-sp", "dat-ncc-phu-lieu",
  "hoa-don", "van-chuyen", "tin-nhan", "workspace",
  "cong-viec-gia-cong", "ban-giao-gia-cong", "san-luong-gia-cong", "tien-cong-gia-cong",
  "to-cat", "to-in-theu", "to-khuy-nut", "to-ui", "to-dong-goi", "thu-chi", "kiem-dem-gia-cong"
];
