
// ============ LENH CAT STORE (Giai đoạn 3 - Nâng cấp) ============
// Quản lý Lệnh Cắt mới tạo (CuttingOrder)
// Lưu localStorage `mimin_lenh_cat_v2` + sync Supabase
// Auto-generate ID theo format LC-2026-XXXX
// CRUD: themLenhCat, suaLenhCat, xoaLenhCat
// 2026-08-03: Thêm sync Supabase (sếp Sang bật lại schema)

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { logWorkflow } from "../audit-log";
import { useSupabaseRealtime } from "@/lib/supabase/sync-helper";
import { supabaseUpsert, supabaseDelete, supabaseFetchAll, isSupabaseEnabled } from "@/lib/supabase/client";
import { useSession, type AppUser } from "@/components/session-provider";
import type { RecordAssignment } from "./account-access";
import { LOCAL_ACCOUNT_MODE } from "../local-account-mode";
import { localActiveAccount } from "../local-account-store";
import { canAccessProductionOrder, canAccessStage, hasAccountPermission } from "../account-access";
import { can } from "../permissions";
import { assertLocalProductionPatch, canManageLocalOrder } from "../local-record-access";
import { usePhanCong } from "./cong-no-store";

export type LoaiSP = "AoTru" | "AoCoTron" | "BoTru" | "BoCoTron" | "AoPolo" | "PhuKien";
export type LoaiLenh = "HangNha" | "HangDat";

export const LOAI_SP_LABELS: Record<LoaiSP, string> = {
  "AoTru": "Áo Trụ",
  "AoCoTron": "Áo Cổ Tròn",
  "BoTru": "Bộ Trụ",
  "BoCoTron": "Bộ Cổ Tròn",
  "AoPolo": "Áo Polo",
  "PhuKien": "Phụ Kiện",
};

export function detectLoaiSP(text: string): LoaiSP {
  const checkStr = (text || "").toLowerCase();
  if (checkStr.includes("áo polo") || checkStr.includes("ao polo")) return "AoTru";
  // "bộ polo" is a polo set, so it's a "bộ trụ" (BoTru)
  if (checkStr.includes("bộ polo") || checkStr.includes("bo polo")) return "BoTru";
  if (checkStr.includes("áo trụ") || checkStr.includes("ao tru") || checkStr.includes("cổ trụ") || checkStr.includes("co tru")) return "AoTru";
  if (checkStr.includes("áo tròn") || checkStr.includes("áo cổ tròn") || checkStr.includes("cổ tròn") || checkStr.includes("co tron")) return "AoCoTron";
  if (checkStr.includes("bộ tròn") || checkStr.includes("bộ cổ tròn") || checkStr.includes("bo tron") || checkStr.includes("bo co tron")) return "BoCoTron";
  if (checkStr.includes("bộ trụ") || checkStr.includes("bo tru")) return "BoTru";
  if (checkStr.includes("bộ") || checkStr.includes("bo")) return "BoTru";
  if (checkStr.includes("phụ kiện") || checkStr.includes("quần") || checkStr.includes("quan")) return "PhuKien";
  if (checkStr.includes("áo thun") || checkStr.includes("áo") || checkStr.includes("ao")) return "AoCoTron";
  return "BoTru";
}

export function isBoProduct(loai?: string): boolean {
  if (!loai) return false;
  const s = loai.toLowerCase();
  return s.includes("bo") || s.includes("bộ");
}

export const BANG_CHI_PHI_CO_DINH: Record<LoaiSP, ChiPhiCoDinh> = {
  "BoTru": { "EPKEOTRU": 300, "EPNHAN": 300, "BAOBI_GIAY": 700, "THEBAI": 700, "DAYKEO": 1400, "THUNQUAN": 1500 },
  "AoTru": { "EPKEOTRU": 300, "EPNHAN": 300, "BAOBI_GIAY": 700, "THEBAI": 700, "DAYKEO": 0, "THUNQUAN": 0 },
  "BoCoTron": { "EPKEOTRU": 0, "EPNHAN": 300, "BAOBI_GIAY": 700, "THEBAI": 700, "DAYKEO": 1400, "THUNQUAN": 1500 },
  "AoCoTron": { "EPKEOTRU": 0, "EPNHAN": 300, "BAOBI_GIAY": 700, "THEBAI": 700, "DAYKEO": 0, "THUNQUAN": 0 },
  "AoPolo": { "EPKEOTRU": 300, "EPNHAN": 300, "BAOBI_GIAY": 700, "THEBAI": 700, "DAYKEO": 0, "THUNQUAN": 0 },
  "PhuKien": { "BAOBI_GIAY": 0, "THEBAI": 0 }
};

export type TrangThaiLenhCat = "Nhap" | "DaTao" | "DangCat" | "HoanThanh" | "ChuyenTiep";

export const TRANG_THAI_LC_LABELS: Record<TrangThaiLenhCat, string> = {
  "Nhap": "Bản nháp",
  "DaTao": "Đã tạo",
  "DangCat": "Đang làm",
  "HoanThanh": "Hoàn thành",
  "ChuyenTiep": "Chuyển tiếp",
};

export const TRANG_THAI_LC_STYLE: Record<TrangThaiLenhCat, { bg: string; color: string }> = {
  "Nhap": { bg: "bg-slate-500/15", color: "text-slate-700" },
  "DaTao": { bg: "bg-blue-500/15", color: "text-blue-700" },
  "DangCat": { bg: "bg-amber-500/15", color: "text-amber-700" },
  "HoanThanh": { bg: "bg-emerald-500/15", color: "text-emerald-700" },
  "ChuyenTiep": { bg: "bg-purple-500/15", color: "text-purple-700" },
};

export type MauVai = {
  ten: string;
  maSKU?: string;
  maVai: string;
  donGiaVai?: number;
  dinhMuc: number;
  slDuKien: number;
  slThucTe?: number;
  kgThucTe?: number;
  haoHut?: number;
  ghiChu: string;
  img: string;
  phanBoSize: { size: string; sl: number }[];
  
  // NẾU LÀ BỘ THÌ CÓ THÊM QUẦN
  maVaiQuan?: string;
  tenVaiQuan?: string;
  donGiaVaiQuan?: number;
  dinhMucQuan?: number;
  imgQuan?: string;    // Ảnh mẫu QUẦN (hàng Bộ) - img ở trên là ảnh ÁO
  phanBoSizeQuan?: { size: string; sl: number }[];

  // Màu phối - danh sách TÊN MÀU dùng để phối (viền, phối màu...), không gắn mã vải trong kho.
  // CHỈ mang tính tham khảo, KHÔNG tính vào định mức/tiền vải (chỉ vải chính maVai/maVaiQuan mới tính).
  mauPhoi?: string[];
  mauPhoiQuan?: string[];

  // Tracking tỉ lệ size chi tiết theo từng khâu (Cắt, May Áo, May Quần, In/Thêu, Ủi/QC...)
  // Key: id khâu (vidu: "cat", "mayAo") -> Value: list size distribution
  tyLeSizeChiTiet?: Record<string, { size: string; sl: number }[]>;

  // Kết quả Ghép Áo+Quần theo Size tại khâu QC (2026-08-22) - phần dư 1 bên
  // không có bên kia ghép cùng, giữ lại theo từng size để QC/quản lý biết còn
  // tồn Áo/Quần lẻ chưa ghép được thành Bộ. Không dùng cho tính SL nhận của
  // khâu sau (đã ghi vào tyLeSizeChiTiet["qc"]) - chỉ để hiển thị/theo dõi.
  aoDuTheoSize?: { size: string; sl: number }[];
  quanDuTheoSize?: { size: string; sl: number }[];
};

export type LenhCatPhuLieu = {
  maPL: string;
  tenPL: string;
  soLuong: number;
  donGia: number;
  dvt: string;
  // Vật tư thuộc Áo hay Quần (hàng Bộ) - không set = dùng chung
  apDungCho?: "ao" | "quan";
  // Index vào dsMau - vật tư này gắn với màu vải nào (để hiện ngay trong card màu đó
  // cho bên gia công biết đúng màu). Không set = dùng chung mọi màu (dữ liệu cũ).
  mauIdx?: number;
};

// P0 - 2026-08-07 - Tach ro NV noi bo vs Xuong ngoai (FK + tracking thanh toan)
export type TrangThaiThanhToan = "chua_tra" | "tra_mot_phan" | "da_tra_du";

// Type chung cho moi cong doan
export type TrangThaiCongDoan = "cho_giao" | "dang_lam" | "cho_qc" | "hoan_thanh" | "co_loi" | "chua_bat_dau";

export const TRANG_THAI_CD_LABELS: Record<string, string> = {
  "cho_giao":    "Chờ giao",
  "dang_lam":    "Đang làm",
  "cho_qc":      "Chờ QC duyệt",
  "hoan_thanh":  "Hoàn thành",
  "co_loi":      "Có lỗi",
  "chua_bat_dau": "Chờ giao",
};

export const TRANG_THAI_CD_STYLE: Record<string, { bg: string; text: string; dot: string }> = {
  "cho_giao":   { bg: "bg-slate-100",   text: "text-slate-600",   dot: "bg-slate-400" },
  "dang_lam":   { bg: "bg-amber-100",   text: "text-amber-700",   dot: "bg-amber-400" },
  "cho_qc":     { bg: "bg-sky-100",     text: "text-sky-700",     dot: "bg-sky-500" },
  "hoan_thanh": { bg: "bg-emerald-100", text: "text-emerald-700", dot: "bg-emerald-500" },
  "co_loi":     { bg: "bg-rose-100",    text: "text-rose-700",    dot: "bg-rose-500" },
  "chua_bat_dau": { bg: "bg-slate-100", text: "text-slate-600",   dot: "bg-slate-400" },
};

export type CatChiTietTrangThai = "cho_lam" | "hoan_thanh" | "khong_can";

export type CatChiTiet = {
  nhanLieu: CatChiTietTrangThai;
  traiVai: CatChiTietTrangThai;
  catHang: CatChiTietTrangThai;
  epNhan: CatChiTietTrangThai;
  epKeo: CatChiTietTrangThai;
};

// Lịch sử 1 lần QC kiểm tra (mỗi lần kiểm = 1 phần tử)
export type LichSuQCItem = {
  lan: number;                       // Lần kiểm thứ mấy (1, 2, 3...)
  ngay: string;                      // ISO date
  slDat: number;                     // SL đạt lần này
  slLoi: number;                     // SL lỗi lần này
  loaiLoi?: string;                  // Loại lỗi
  khauGayLoi?: string;               // Khâu gây ra lỗi (Tổ May, Tổ Cắt...)
  nguoiKiem?: string;                // Người QC kiểm
  ketQua: "dat" | "tra_lai" | "hoan_tat"; // dat=đạt hết, tra_lai=trả về sửa, hoan_tat=đã xong vòng lặp
  ghiChu?: string;
  daPhatQuaHan?: boolean;
};

// Lịch sử nhập SL từng sự kiện (dùng cho nhập kho + công nợ + lương)
export type LichSuNhapSLItem = {
  ngay: string;                      // ISO date
  nguoiNhap?: string;               // Người nhập
  soLuong: number;                   // SL tại sự kiện này
  loai: "nhan_viec" | "hoan_thanh" | "sua_loi" | "qc_dat" | "tra_loi" | "nhap_kho";
  ghiChu?: string;
};

type CongDoanBase = {
  id: string; // e.g. "cat", "mayAo", "in", "theu" or auto-generated
  tenCongDoan: string; // e.g. "Cắt", "May Áo", "In", "Thêu", "Ủi", "Đóng Gói", "In Chuyển Nhiệt"
  donGia: number;
  soLuong: number;          // So luong SP giao cho cong doan nay
  thanhTien: number;        // = donGia * soLuong
  // Thanh toan (P0 - moi)
  daThanhToan: number;      // So tien da tra
  conLai: number;           // = thanhTien - daThanhToan
  trangThaiTT: TrangThaiThanhToan;
  ngayThanhToan?: string;   // Ngay thanh toan gan nhat
  ghiChu?: string;
  // Workflow tracking (P1 - 2026-08-09)
  trangThaiCD?: TrangThaiCongDoan; // Trạng thái công đoạn
  soLuongHoanThanh?: number;       // SP đã làm xong (tổng đạt cuối)
  soLuongLoi?: number;             // SP lỗi (còn tồn)
  lyDoLoi?: string;                // Lý do lỗi
  ngayNhanViec?: string;           // Ngày nhận việc
  ngayHoanThanh?: string;          // Ngày hoàn thành thực tế
  // Chi tiết 4 bước dành riêng cho khâu Cắt
  catChiTiet?: CatChiTiet;
  // Khai báo chi tiết số lượng theo màu (Mới)
  chiTietMau?: {
    mau: string;
    soLuongNhan: number;
    soLuongDat: number;
    soLuongLoi: number;
  }[];
  // === QC DEFECT RETURN FLOW (P2 - 2026-08-22) ===
  // Lịch sử các lần QC kiểm tra (vòng lặp May ↔ QC)
  lichSuQC?: LichSuQCItem[];
  // SL đã sửa xong (Tổ May sửa và trả lại QC)
  soLuongSuaXong?: number;
  // SL phế phẩm (lỗi không sửa được - loại bỏ)
  soLuongPhePham?: number;
  // SL đạt cuối cùng = tổng SL đạt qua tất cả vòng QC (dùng để tính công nợ/lương)
  soLuongDatCuoi?: number;
  // Lịch sử nhập SL toàn bộ sự kiện (dùng cho nhập kho, công nợ, lương)
  lichSuNhapSL?: LichSuNhapSLItem[];
  // Danh sách link ảnh bằng chứng hoàn thành (Proof of Work)
  bangChungURLs?: string[];
  // Chữ ký người hoàn thành
  chuKy?: string;
};


// NV noi bo (nhan vien trong nha may)
export type PhanCongNoiBo = CongDoanBase & {
  loaiNguoi: "noi_bo";
  nguoiMa: string;     // ma_nv
  nguoiTen: string;
  nhanSuId?: string;   // FK -> nhan_su.ma_nv (backward compat alias)
};

// Xuong gia cong ngoai
export type PhanCongXuongNgoai = CongDoanBase & {
  loaiNguoi: "xuong_ngoai";
  nguoiMa: string;     // ma_xuong
  nguoiTen: string;
  maXuong?: string;    // FK -> xuong_gia_cong.ma_xuong (backward compat alias)
  hanThanhToan?: string; // Deadline tra tien xuong
};

// Discriminated union
export type CongDoanItem = (PhanCongNoiBo | PhanCongXuongNgoai) & RecordAssignment;
export type PhanCongGiaCong = CongDoanItem[];

export type ChiPhiCoDinh = {
  [key: string]: number;
};

export type BangCOGS = {
  tongTienVai: number;
  tongTienPhuLieu: number;
  giaCong1SP: number;
  tongChiPhiCoDinh: number;
  giaVonBinhQuan: number;
  // Aliases cho UI hiển thị (Antigravity dùng trong page.tsx)
  giaVon1SP?: number;       // = giaVonBinhQuan
  tongGiaVon?: number;      // = giaVonBinhQuan * tongSL
};

export type LenhCat = RecordAssignment & {
  id: string; // Tự sinh VD: LC-2026-0001
  loaiLenh: LoaiLenh;
  khachHang?: string; // Nếu là Hàng Đặt
  loaiSP: LoaiSP;
  maSP: string;
  tenSP: string;
  tongSL: number;
  tongSLThucTe?: number;
  tongSLThucTeAo?: number;
  tongSLThucTeQuan?: number;
  hanHoanThanh: string;
  tiLeSize: string; // VD 1:2:2:1
  // Màu sắc & Vải
  dsMau: MauVai[];
  // Phụ liệu
  dsPhuLieu: LenhCatPhuLieu[];
  // Gia Công
  mauCongDoan?: string;
  phanCong: PhanCongGiaCong;
  // Chi Phí Cố Định
  mauChiPhi?: string;
  chiPhiCoDinh: ChiPhiCoDinh;
  // Bảng tính
  bangCOGS?: BangCOGS;
  // Sơ đồ áo/quần (PLT) - dùng để tự tính định mức kg/SP
  daiSoDoAo?: string;
  soDoAo?: string;
  daiSoDoQuan?: string;
  soDoQuan?: string;
  // Sơ đồ cắt
  loaiSoDoPhoi?: string;
  soDoChinh?: string;
  pdfSoDoChinh?: string;
  khoSoDoChinh?: string;
  daiSoDoChinh?: string;
  soDoPhoi?: string;
  pdfSoDoPhoi?: string;
  khoSoDoPhoi?: string;
  daiSoDoPhoi?: string;
  ghiChuSoDoChinh?: string;
  ghiChuSoDoPhoi?: string;
  daCoSoDo?: boolean;
  ghiChuKyThuat?: string;
  // Tài liệu In/Thêu (mẫu)
  hinhMauInTheu?: string;
  fileGocInTheu?: string;
  ghiChuInTheu?: string;

  // Hình ảnh đại diện sản phẩm
  hinhAnh?: string;
  
  // Meta
  phuTrachCat: string;
  phuTrachSX?: string;
  phuTrachSoDo?: string;
  ghiChu?: string;
  trangThai: TrangThaiLenhCat;
  phienBanDinhMuc: number;
  ngayTao: string;
  ngayBatDau?: string;
  nguoiTao?: string;
  daAn?: boolean;
};


export type MauCongDoanItem = {
  id: string;
  ten: string;
  giaCong: PhanCongGiaCong;
};

export type MauChiPhiItem = {
  id: string;
  ten: string;
  chiPhi: ChiPhiCoDinh;
};

const DEFAULT_MAU_CONG_DOAN: MauCongDoanItem[] = [
  {
    id: "MCD-AO-TRON",
    ten: "Áo tròn",
    giaCong: [
      { id: "cat", loaiNguoi: "noi_bo", tenCongDoan: "Cắt áo", nguoiMa: "XUONG_NHA", nguoiTen: "Xưởng nhà", donGia: 1400, soLuong: 0, thanhTien: 0, daThanhToan: 0, conLai: 0, trangThaiTT: "chua_tra", catChiTiet: { nhanLieu: "cho_lam", traiVai: "cho_lam", catHang: "cho_lam", epNhan: "cho_lam", epKeo: "khong_can" } },
      { id: "in_theu", loaiNguoi: "xuong_ngoai", tenCongDoan: "In/Thêu", nguoiMa: "GC-IN-007", nguoiTen: "Xưởng in anh Trung Nha Trang", donGia: 1500, soLuong: 0, thanhTien: 0, daThanhToan: 0, conLai: 0, trangThaiTT: "chua_tra" },
      { id: "may_ao", loaiNguoi: "xuong_ngoai", tenCongDoan: "May áo", nguoiMa: "GC-TRON-001", nguoiTen: "Xưởng may tròn anh Trai", donGia: 13000, soLuong: 0, thanhTien: 0, daThanhToan: 0, conLai: 0, trangThaiTT: "chua_tra" },
      { id: "qc", loaiNguoi: "noi_bo", tenCongDoan: "QC (Kiểm hàng)", nguoiMa: "TO_QC", nguoiTen: "Tổ QC", donGia: 500, soLuong: 0, thanhTien: 0, daThanhToan: 0, conLai: 0, trangThaiTT: "chua_tra" },
      { id: "ui", loaiNguoi: "noi_bo", tenCongDoan: "Ủi", nguoiMa: "TO_UI", nguoiTen: "Tổ Ủi", donGia: 900, soLuong: 0, thanhTien: 0, daThanhToan: 0, conLai: 0, trangThaiTT: "chua_tra" },
      { id: "dong_goi", loaiNguoi: "noi_bo", tenCongDoan: "Đóng gói", nguoiMa: "TO_DONG_GOI", nguoiTen: "Tổ Đóng Gói", donGia: 700, soLuong: 0, thanhTien: 0, daThanhToan: 0, conLai: 0, trangThaiTT: "chua_tra" },
      { id: "nhap_kho", loaiNguoi: "noi_bo", tenCongDoan: "Nhập kho", nguoiMa: "KHO_THANH_PHAM", nguoiTen: "Kho thành phẩm", donGia: 0, soLuong: 0, thanhTien: 0, daThanhToan: 0, conLai: 0, trangThaiTT: "chua_tra" }
    ]
  },
  {
    id: "MCD-AO-TRU",
    ten: "Áo trụ",
    giaCong: [
      { id: "cat", loaiNguoi: "noi_bo", tenCongDoan: "Cắt áo", nguoiMa: "XUONG_NHA", nguoiTen: "Xưởng nhà", donGia: 1400, soLuong: 0, thanhTien: 0, daThanhToan: 0, conLai: 0, trangThaiTT: "chua_tra", catChiTiet: { nhanLieu: "cho_lam", traiVai: "cho_lam", catHang: "cho_lam", epNhan: "cho_lam", epKeo: "cho_lam" } },
      { id: "in_theu", loaiNguoi: "xuong_ngoai", tenCongDoan: "In/Thêu", nguoiMa: "GC-IN-006", nguoiTen: "Xưởng thêu anh Vui", donGia: 1500, soLuong: 0, thanhTien: 0, daThanhToan: 0, conLai: 0, trangThaiTT: "chua_tra" },
      { id: "may_ao", loaiNguoi: "xuong_ngoai", tenCongDoan: "May áo", nguoiMa: "GC-TRU-006", nguoiTen: "Xưởng may trụ cô Cúc", donGia: 15000, soLuong: 0, thanhTien: 0, daThanhToan: 0, conLai: 0, trangThaiTT: "chua_tra" },
      { id: "qc", loaiNguoi: "noi_bo", tenCongDoan: "QC (Kiểm hàng)", nguoiMa: "TO_QC", nguoiTen: "Tổ QC", donGia: 500, soLuong: 0, thanhTien: 0, daThanhToan: 0, conLai: 0, trangThaiTT: "chua_tra" },
      { id: "khuy_nut", loaiNguoi: "noi_bo", tenCongDoan: "Khuy nút", nguoiMa: "TO_KHUY_NUT", nguoiTen: "Tổ Khuy Nút", donGia: 750, soLuong: 0, thanhTien: 0, daThanhToan: 0, conLai: 0, trangThaiTT: "chua_tra" },
      { id: "ui", loaiNguoi: "noi_bo", tenCongDoan: "Ủi", nguoiMa: "TO_UI", nguoiTen: "Tổ Ủi", donGia: 900, soLuong: 0, thanhTien: 0, daThanhToan: 0, conLai: 0, trangThaiTT: "chua_tra" },
      { id: "dong_goi", loaiNguoi: "noi_bo", tenCongDoan: "Đóng gói", nguoiMa: "TO_DONG_GOI", nguoiTen: "Tổ Đóng Gói", donGia: 700, soLuong: 0, thanhTien: 0, daThanhToan: 0, conLai: 0, trangThaiTT: "chua_tra" },
      { id: "nhap_kho", loaiNguoi: "noi_bo", tenCongDoan: "Nhập kho", nguoiMa: "KHO_THANH_PHAM", nguoiTen: "Kho thành phẩm", donGia: 0, soLuong: 0, thanhTien: 0, daThanhToan: 0, conLai: 0, trangThaiTT: "chua_tra" }
    ]
  },
  {
    id: "MCD-BO-TRON",
    ten: "Bộ tròn",
    giaCong: [
      { id: "cat", loaiNguoi: "noi_bo", tenCongDoan: "Cắt bộ", nguoiMa: "XUONG_NHA", nguoiTen: "Xưởng nhà", donGia: 2300, soLuong: 0, thanhTien: 0, daThanhToan: 0, conLai: 0, trangThaiTT: "chua_tra", catChiTiet: { nhanLieu: "cho_lam", traiVai: "cho_lam", catHang: "cho_lam", epNhan: "cho_lam", epKeo: "khong_can" } },
      { id: "in_theu", loaiNguoi: "xuong_ngoai", tenCongDoan: "In/Thêu", nguoiMa: "GC-IN-007", nguoiTen: "Xưởng in anh Trung Nha Trang", donGia: 1500, soLuong: 0, thanhTien: 0, daThanhToan: 0, conLai: 0, trangThaiTT: "chua_tra" },
      { id: "may_ao", loaiNguoi: "xuong_ngoai", tenCongDoan: "May áo", nguoiMa: "GC-TRON-001", nguoiTen: "Xưởng may tròn anh Trai", donGia: 13000, soLuong: 0, thanhTien: 0, daThanhToan: 0, conLai: 0, trangThaiTT: "chua_tra" },
      { id: "may_quan", loaiNguoi: "xuong_ngoai", tenCongDoan: "May quần", nguoiMa: "GC-QUAN-001", nguoiTen: "Xưởng may quần chị Dung", donGia: 9500, soLuong: 0, thanhTien: 0, daThanhToan: 0, conLai: 0, trangThaiTT: "chua_tra" },
      { id: "qc", loaiNguoi: "noi_bo", tenCongDoan: "QC (Kiểm hàng)", nguoiMa: "TO_QC", nguoiTen: "Tổ QC", donGia: 500, soLuong: 0, thanhTien: 0, daThanhToan: 0, conLai: 0, trangThaiTT: "chua_tra" },
      { id: "ui", loaiNguoi: "noi_bo", tenCongDoan: "Ủi", nguoiMa: "TO_UI", nguoiTen: "Tổ Ủi", donGia: 1500, soLuong: 0, thanhTien: 0, daThanhToan: 0, conLai: 0, trangThaiTT: "chua_tra" },
      { id: "dong_goi", loaiNguoi: "noi_bo", tenCongDoan: "Đóng gói", nguoiMa: "TO_DONG_GOI", nguoiTen: "Tổ Đóng Gói", donGia: 1200, soLuong: 0, thanhTien: 0, daThanhToan: 0, conLai: 0, trangThaiTT: "chua_tra" },
      { id: "nhap_kho", loaiNguoi: "noi_bo", tenCongDoan: "Nhập kho", nguoiMa: "KHO_THANH_PHAM", nguoiTen: "Kho thành phẩm", donGia: 0, soLuong: 0, thanhTien: 0, daThanhToan: 0, conLai: 0, trangThaiTT: "chua_tra" }
    ]
  },
  {
    id: "MCD-BO-TRU",
    ten: "Bộ trụ",
    giaCong: [
      { id: "cat", loaiNguoi: "noi_bo", tenCongDoan: "Cắt bộ", nguoiMa: "XUONG_NHA", nguoiTen: "Xưởng nhà", donGia: 2300, soLuong: 0, thanhTien: 0, daThanhToan: 0, conLai: 0, trangThaiTT: "chua_tra", catChiTiet: { nhanLieu: "cho_lam", traiVai: "cho_lam", catHang: "cho_lam", epNhan: "cho_lam", epKeo: "cho_lam" } },
      { id: "in_theu", loaiNguoi: "xuong_ngoai", tenCongDoan: "In/Thêu", nguoiMa: "GC-IN-006", nguoiTen: "Xưởng thêu anh Vui", donGia: 1500, soLuong: 0, thanhTien: 0, daThanhToan: 0, conLai: 0, trangThaiTT: "chua_tra" },
      { id: "may_ao", loaiNguoi: "xuong_ngoai", tenCongDoan: "May áo", nguoiMa: "GC-TRU-006", nguoiTen: "Xưởng may trụ cô Cúc", donGia: 15000, soLuong: 0, thanhTien: 0, daThanhToan: 0, conLai: 0, trangThaiTT: "chua_tra" },
      { id: "may_quan", loaiNguoi: "xuong_ngoai", tenCongDoan: "May quần", nguoiMa: "GC-QUAN-001", nguoiTen: "Xưởng may quần chị Dung", donGia: 9500, soLuong: 0, thanhTien: 0, daThanhToan: 0, conLai: 0, trangThaiTT: "chua_tra" },
      { id: "qc", loaiNguoi: "noi_bo", tenCongDoan: "QC (Kiểm hàng)", nguoiMa: "TO_QC", nguoiTen: "Tổ QC", donGia: 500, soLuong: 0, thanhTien: 0, daThanhToan: 0, conLai: 0, trangThaiTT: "chua_tra" },
      { id: "khuy_nut", loaiNguoi: "noi_bo", tenCongDoan: "Khuy nút", nguoiMa: "TO_KHUY_NUT", nguoiTen: "Tổ Khuy Nút", donGia: 750, soLuong: 0, thanhTien: 0, daThanhToan: 0, conLai: 0, trangThaiTT: "chua_tra" },
      { id: "ui", loaiNguoi: "noi_bo", tenCongDoan: "Ủi", nguoiMa: "TO_UI", nguoiTen: "Tổ Ủi", donGia: 1500, soLuong: 0, thanhTien: 0, daThanhToan: 0, conLai: 0, trangThaiTT: "chua_tra" },
      { id: "dong_goi", loaiNguoi: "noi_bo", tenCongDoan: "Đóng gói", nguoiMa: "TO_DONG_GOI", nguoiTen: "Tổ Đóng Gói", donGia: 1200, soLuong: 0, thanhTien: 0, daThanhToan: 0, conLai: 0, trangThaiTT: "chua_tra" },
      { id: "nhap_kho", loaiNguoi: "noi_bo", tenCongDoan: "Nhập kho", nguoiMa: "KHO_THANH_PHAM", nguoiTen: "Kho thành phẩm", donGia: 0, soLuong: 0, thanhTien: 0, daThanhToan: 0, conLai: 0, trangThaiTT: "chua_tra" }
    ]
  }
];

const DEFAULT_MAU_CHI_PHI: MauChiPhiItem[] = [];

const STORAGE_KEY_MCD = "mimin_mau_cong_doan";
const STORAGE_KEY_MCP = "mimin_mau_chi_phi";
const STORAGE_KEY = "mimin_lenh_cat_v4";
const DELETED_STORAGE_KEY = "mimin_lenh_cat_deleted_v4";
const HIDDEN_STORAGE_KEY = "mimin_lenh_cat_hidden_v4";

function loadDeletedLenhCatIds(): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = localStorage.getItem(DELETED_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? new Set(parsed.map(String)) : new Set();
  } catch {
    return new Set();
  }
}

function addDeletedLenhCatIds(ids: string[]): Set<string> {
  const current = loadDeletedLenhCatIds();
  ids.forEach((id) => { if (id) current.add(id); });
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(DELETED_STORAGE_KEY, JSON.stringify(Array.from(current)));
    } catch {}
  }
  return current;
}

function loadHiddenLenhCatMap(): Record<string, boolean> {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(HIDDEN_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      const out: Record<string, boolean> = {};
      for (const [k, v] of Object.entries(parsed)) {
        if (typeof v === "boolean") out[k] = v;
      }
      return out;
    }
    return {};
  } catch {
    return {};
  }
}

function updateHiddenLenhCatMap(ids: string[], an: boolean | null): Record<string, boolean> {
  const current = loadHiddenLenhCatMap();
  ids.forEach((id) => {
    if (!id) return;
    if (an === null) delete current[id];
    else current[id] = an;
  });
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(HIDDEN_STORAGE_KEY, JSON.stringify(current));
    } catch {}
  }
  return current;
}

function applyHiddenOverride(item: LenhCat, hiddenMap: Record<string, boolean>): LenhCat {
  if (Object.prototype.hasOwnProperty.call(hiddenMap, item.id)) {
    const override = hiddenMap[item.id];
    if (Boolean(item.daAn) !== override) {
      return { ...item, daAn: override };
    }
  }
  return item;
}

function isAutoLenhCatId(id?: string): boolean {
  if (!id) return false;
  return /^LC-\d{4}-\d+$/.test(id.trim());
}

export function generateLenhCatId(
  existing: Array<Pick<LenhCat, "id"> | string>,
  extraOccupiedIds?: Iterable<string>
): string {
  const year = new Date().getFullYear();
  const yearPrefix = `LC-${year}-`;
  const allIds = new Set<string>();
  for (const item of existing) {
    const id = typeof item === "string" ? item : item?.id;
    if (id) allIds.add(id);
  }
  if (extraOccupiedIds) {
    for (const id of extraOccupiedIds) {
      if (id) allIds.add(id);
    }
  }
  let maxNum = 0;
  for (const id of allIds) {
    if (id.startsWith(yearPrefix)) {
      const n = parseInt(id.replace(yearPrefix, ""), 10);
      if (!isNaN(n) && n > maxNum) maxNum = n;
    }
  }
  let next = maxNum + 1;
  let candidate = `${yearPrefix}${String(next).padStart(4, "0")}`;
  while (allIds.has(candidate)) {
    next += 1;
    candidate = `${yearPrefix}${String(next).padStart(4, "0")}`;
  }
  return candidate;
}

// Bỏ hàm tính COGS tĩnh, sẽ tính động trong component và lưu lúc submit

interface LenhCatStore {
  dsLenhCat: LenhCat[];
  themLenhCat: (lenh: LenhCat, nguoiTao: AppUser) => Promise<LenhCat>;
  suaLenhCat: (id: string, lenh: Partial<LenhCat>, nguoiSua: AppUser) => void;
  xoaLenhCat: (id: string, nguoiXoa: AppUser) => void;
  anNhieuLenhCat: (ids: string[], an: boolean, nguoiThucHien: AppUser) => Promise<void>;
  xoaNhieuLenhCat: (ids: string[], nguoiXoa: AppUser) => Promise<void>;
  dsMauCongDoan: MauCongDoanItem[];
  themMauCongDoan: (mau: MauCongDoanItem) => void;
  xoaMauCongDoan: (id: string) => void;
  dsMauChiPhi: MauChiPhiItem[];
  themMauChiPhi: (mau: MauChiPhiItem) => void;
  xoaMauChiPhi: (id: string) => void;
  capNhatTrangThai: (id: string, tt: TrangThaiLenhCat, u: any) => void;
  capNhatCongDoan: (lenhId: string, congDoanId: string, data: {
    trangThaiCD?: TrangThaiCongDoan;
    soLuongHoanThanh?: number;
    soLuongLoi?: number;
    lyDoLoi?: string;
    thanhTien?: number;
    conLai?: number;
    catChiTiet?: CatChiTiet;
    catChiTietUpdate?: Partial<CatChiTiet>;
    chiTietMau?: any;
    lichSuQC?: any[];
    soLuongSuaXong?: number;
    soLuongPhePham?: number;
    soLuongDatCuoi?: number;
    lichSuNhapSL?: any[];
    bangChungURLs?: string[];
    chuKy?: string;
  }) => void;
  reset: () => void;
  loading: boolean;
}

import defaultOrdersData from "./cutting-orders-m01-m15.json";

const LenhCatContext = createContext<LenhCatStore | null>(null);

const DUMMY_DATA: LenhCat[] = defaultOrdersData as unknown as LenhCat[];

export const normalizeDateStr = (val: any): string => {
  if (!val) return "";
  const s = String(val).trim();
  if (s.length >= 10 && /^\d{4}-\d{2}-\d{2}/.test(s)) {
    return s.slice(0, 10);
  }
  const parts = s.split("/");
  if (parts.length === 3 && parts[2].length === 4) {
    return `${parts[2]}-${parts[1].padStart(2, "0")}-${parts[0].padStart(2, "0")}`;
  }
  try {
    const d = new Date(s);
    if (!isNaN(d.getTime())) {
      const year = d.getFullYear();
      const month = String(d.getMonth() + 1).padStart(2, "0");
      const day = String(d.getDate()).padStart(2, "0");
      return `${year}-${month}-${day}`;
    }
  } catch {}
  return s;
};

export function sanitizeLenhCat(item: LenhCat): LenhCat {
  if (!item) return item;
  let res = { ...item };

  // Đảm bảo trạng thái lệnh cắt luôn là DangCat (Đang làm), loại bỏ hoàn toàn HoanThanh
  if (res.trangThai === "HoanThanh" || !res.trangThai) {
    res.trangThai = "DangCat";
  }

  // Chuẩn hóa toàn bộ phanCong: khâu cắt là dang_lam, các khâu khác là cho_giao. Reset toàn bộ số lượng hoàn thành về 0
  if (Array.isArray(res.phanCong)) {
    res.phanCong = res.phanCong.map((p) => {
      const isCat = p.id === "cat" || p.tenCongDoan?.toLowerCase().includes("cắt");
      return {
        ...p,
        trangThaiCD: isCat ? "dang_lam" : "cho_giao",
        soLuongHoanThanh: 0,
        soLuongDatCuoi: 0,
        soLuongLoi: 0,
        soLuongPhePham: 0,
        soLuongSuaXong: 0,
        catChiTiet: isCat ? {
          nhanLieu: "cho_lam",
          traiVai: "cho_lam",
          catHang: "cho_lam",
          epNhan: "cho_lam",
          epKeo: "khong_can"
        } : p.catChiTiet,
        chiTietMau: Array.isArray(p.chiTietMau) ? p.chiTietMau.map((m: any) => ({
          ...m,
          soLuongNhan: 0,
          soLuongDat: 0,
          soLuongLoi: 0,
        })) : p.chiTietMau,
      };
    });
  }

  return res;
}

const mapLenhCatFromDB = (item: any): LenhCat => {
  const tl = item.bang_cogs?.taiLieuSanXuat || item.bangCogs?.taiLieuSanXuat || item.bangCOGS?.taiLieuSanXuat || {};
  const dateStr = normalizeDateStr(item.ngay_bat_dau || item.ngayBatDau || item.ngay_tao || item.ngayTao || item.created_at);
  const raw: LenhCat = {
    id: item.id,
    loaiLenh: item.loai_lenh || item.loaiLenh,
    khachHang: item.khach_hang || item.khachHang,
    loaiSP: item.loai_sp || item.loaiSP,
    maSP: item.ma_sp || item.maSp || item.maSP,
    tenSP: item.ten_sp || item.tenSp || item.tenSP,
    tongSL: item.tong_sl || item.tongSl || item.tongSL,
    tongSLThucTe: item.tong_sl_thuc_te || item.tongSlThucTe || item.tongSLThucTe,
    tongSLThucTeAo: item.tong_sl_thuc_te_ao || item.tongSlThucTeAo || item.tongSLThucTeAo,
    tongSLThucTeQuan: item.tong_sl_thuc_te_quan || item.tongSlThucTeQuan || item.tongSLThucTeQuan,
    hanHoanThanh: normalizeDateStr(item.han_hoan_thanh || item.hanHoanThanh),
    tiLeSize: item.ti_le_size || item.tiLeSize,
    dsMau: item.ds_mau || item.dsMau || [],
    dsPhuLieu: item.ds_phu_lieu || item.dsPhuLieu || [],
    mauCongDoan: item.mau_cong_doan || item.mauCongDoan,
    phanCong: item.phan_cong || item.phanCong || [],
    mauChiPhi: item.mau_chi_phi || item.mauChiPhi,
    chiPhiCoDinh: item.chi_phi_co_dinh || item.chiPhiCoDinh || {},
    bangCOGS: item.bang_cogs || item.bangCogs || item.bangCOGS,
    phuTrachCat: item.phu_trach_cat || item.phuTrachCat,
    phuTrachSX: item.phu_trach_sx || item.phuTrachSX,
    phuTrachSoDo: item.phu_trach_so_do || item.phuTrachSoDo || tl.phuTrachSoDo,
    ghiChu: item.ghi_chu || item.ghiChu,
    trangThai: (item.trang_thai || item.trangThai || "DangCat") as TrangThaiLenhCat,
    phienBanDinhMuc: item.phien_ban_dinh_muc || item.phienBanDinhMuc,
    ngayTao: dateStr,
    ngayBatDau: dateStr,
    nguoiTao: item.nguoi_tao || item.nguoiTao,

    // Sơ đồ & tài liệu sản xuất (Lưu trong bang_cogs.taiLieuSanXuat để đồng bộ bền vững với Supabase)
    loaiSoDoPhoi: item.loai_so_do_phoi || item.loaiSoDoPhoi || tl.loaiSoDoPhoi,
    daiSoDoAo: item.dai_so_do_ao || item.daiSoDoAo || tl.daiSoDoAo,
    soDoAo: item.so_do_ao || item.soDoAo || tl.soDoAo,
    daiSoDoQuan: item.dai_so_do_quan || item.daiSoDoQuan || tl.daiSoDoQuan,
    soDoQuan: item.so_do_quan || item.soDoQuan || tl.soDoQuan,
    soDoChinh: item.so_do_chinh || item.soDoChinh || tl.soDoChinh,
    pdfSoDoChinh: item.pdf_so_do_chinh || item.pdfSoDoChinh || tl.pdfSoDoChinh,
    khoSoDoChinh: item.kho_so_do_chinh || item.khoSoDoChinh || tl.khoSoDoChinh,
    daiSoDoChinh: item.dai_so_do_chinh || item.daiSoDoChinh || tl.daiSoDoChinh,
    soDoPhoi: item.so_do_phoi || item.soDoPhoi || tl.soDoPhoi,
    pdfSoDoPhoi: item.pdf_so_do_phoi || item.pdfSoDoPhoi || tl.pdfSoDoPhoi,
    khoSoDoPhoi: item.kho_so_do_phoi || item.khoSoDoPhoi || tl.khoSoDoPhoi,
    daiSoDoPhoi: item.dai_so_do_phoi || item.daiSoDoPhoi || tl.daiSoDoPhoi,
    ghiChuSoDoChinh: item.ghi_chu_so_do_chinh || item.ghiChuSoDoChinh || tl.ghiChuSoDoChinh,
    ghiChuSoDoPhoi: item.ghi_chu_so_do_phoi || item.ghiChuSoDoPhoi || tl.ghiChuSoDoPhoi,
    daCoSoDo: item.da_co_so_do ?? item.daCoSoDo ?? tl.daCoSoDo ?? false,
    hinhMauInTheu: item.hinh_mau_in_theu || item.hinhMauInTheu || tl.hinhMauInTheu,
    fileGocInTheu: item.file_goc_in_theu || item.fileGocInTheu || tl.fileGocInTheu,
    ghiChuInTheu: item.ghi_chu_in_theu || item.ghiChuInTheu || tl.ghiChuInTheu,
    ghiChuKyThuat: item.ghi_chu_ky_thuat || item.ghiChuKyThuat || tl.ghiChuKyThuat,
    hinhAnh: item.hinh_anh || item.hinhAnh || tl.hinhAnh || (item.ds_mau?.[0]?.img) || (item.dsMau?.[0]?.img),
    daAn: Boolean(item.da_an ?? item.daAn ?? tl.daAn ?? false),
  } as LenhCat;
  return raw;
};

export function syncOrderWithDefault(item: LenhCat, defaultVer?: LenhCat): LenhCat {
  if (!defaultVer) return item;
  let res = { ...item };

  // Chỉ gán mặc định DangCat nếu chưa có trạng thái; tuyệt đối giữ nguyên tiến độ & HoanThanh đã lưu
  if (!res.trangThai) {
    res.trangThai = "DangCat";
  }

  // Đồng bộ xưởng may quần & áo & in thêu từ defaultVer nếu thiếu hoặc chưa gán người/đơn giá
  if (Array.isArray(defaultVer.phanCong)) {
    const mayQuanDef = defaultVer.phanCong.find((p) => p.id === "may_quan" || (p.tenCongDoan && p.tenCongDoan.toLowerCase().includes("quần")));
    const hasMayQuan = (res.phanCong || []).some((p) => p.id === "may_quan" || (p.tenCongDoan && p.tenCongDoan.toLowerCase().includes("quần")));
    
    if (mayQuanDef) {
      if (!hasMayQuan) {
        res.phanCong = [...(res.phanCong || []), { ...mayQuanDef, trangThaiCD: "cho_giao", soLuongHoanThanh: 0, soLuongDatCuoi: 0 }];
      } else {
        res.phanCong = (res.phanCong || []).map((p) => {
          if (p.id === "may_quan" || (p.tenCongDoan && p.tenCongDoan.toLowerCase().includes("quần"))) {
            return {
              ...p,
              nguoiMa: (p.nguoiMa && p.nguoiMa !== "" && p.nguoiMa !== "---") ? p.nguoiMa : mayQuanDef.nguoiMa,
              nguoiTen: (p.nguoiTen && p.nguoiTen !== "" && p.nguoiTen !== "Chưa giao" && !p.nguoiTen.includes("---")) ? p.nguoiTen : mayQuanDef.nguoiTen,
              donGia: (p.donGia && p.donGia > 0) ? p.donGia : (mayQuanDef.donGia || 9500),
              soLuong: (p.soLuong && p.soLuong > 0) ? p.soLuong : (mayQuanDef.soLuong || res.tongSL),
              thanhTien: (p.thanhTien && p.thanhTien > 0) ? p.thanhTien : (mayQuanDef.thanhTien || (res.tongSL * 9500)),
              chiTietMau: (p.chiTietMau && p.chiTietMau.length > 0) ? p.chiTietMau : mayQuanDef.chiTietMau,
            };
          }
          return p;
        });
      }
    }

    const mayAoDef = defaultVer.phanCong.find((p) => p.id === "may_ao" || (p.tenCongDoan && p.tenCongDoan.toLowerCase().includes("may") && !p.tenCongDoan.toLowerCase().includes("quần")));
    if (mayAoDef) {
      const hasMayAo = (res.phanCong || []).some((p) => p.id === "may_ao" || (p.tenCongDoan && p.tenCongDoan.toLowerCase().includes("may") && !p.tenCongDoan.toLowerCase().includes("quần")));
      if (!hasMayAo) {
        res.phanCong = [...(res.phanCong || []), { ...mayAoDef, trangThaiCD: "cho_giao", soLuongHoanThanh: 0, soLuongDatCuoi: 0 }];
      } else {
        res.phanCong = (res.phanCong || []).map((p) => {
          if (p.id === "may_ao" || (p.tenCongDoan && p.tenCongDoan.toLowerCase().includes("may") && !p.tenCongDoan.toLowerCase().includes("quần"))) {
            return {
              ...p,
              nguoiMa: (p.nguoiMa && p.nguoiMa !== "" && p.nguoiMa !== "---") ? p.nguoiMa : mayAoDef.nguoiMa,
              nguoiTen: (p.nguoiTen && p.nguoiTen !== "" && p.nguoiTen !== "Chưa giao" && !p.nguoiTen.includes("---")) ? p.nguoiTen : mayAoDef.nguoiTen,
              donGia: (p.donGia && p.donGia > 0) ? p.donGia : mayAoDef.donGia,
            };
          }
          return p;
        });
      }
    }

    const inTheuDef = defaultVer.phanCong.find((p) => p.id === "in_theu" || p.tenCongDoan?.toLowerCase().includes("in") || p.tenCongDoan?.toLowerCase().includes("thêu"));
    if (inTheuDef) {
      const hasInTheu = (res.phanCong || []).some((p) => p.id === "in_theu" || p.tenCongDoan?.toLowerCase().includes("in") || p.tenCongDoan?.toLowerCase().includes("thêu"));
      if (!hasInTheu) {
        res.phanCong = [...(res.phanCong || []), { ...inTheuDef, trangThaiCD: "cho_giao", soLuongHoanThanh: 0, soLuongDatCuoi: 0 }];
      } else {
        res.phanCong = (res.phanCong || []).map((p) => {
          if (p.id === "in_theu" || p.tenCongDoan?.toLowerCase().includes("in") || p.tenCongDoan?.toLowerCase().includes("thêu")) {
            return {
              ...p,
              nguoiMa: (p.nguoiMa && p.nguoiMa !== "" && p.nguoiMa !== "---") ? p.nguoiMa : inTheuDef.nguoiMa,
              nguoiTen: (p.nguoiTen && p.nguoiTen !== "" && p.nguoiTen !== "Chưa giao" && !p.nguoiTen.includes("---")) ? p.nguoiTen : inTheuDef.nguoiTen,
              donGia: (p.donGia && p.donGia > 0) ? p.donGia : inTheuDef.donGia,
            };
          }
          return p;
        });
      }
    }
  }

  // 2. Sơ đồ cắt & số lượng thực tế
  res = {
    ...res,
    loaiSoDoPhoi: res.loaiSoDoPhoi || defaultVer.loaiSoDoPhoi,
    soDoQuan: res.soDoQuan || defaultVer.soDoQuan,
    daiSoDoQuan: res.daiSoDoQuan || defaultVer.daiSoDoQuan,
    soDoAo: res.soDoAo || defaultVer.soDoAo,
    daiSoDoAo: res.daiSoDoAo || defaultVer.daiSoDoAo,
    soDoChinh: res.soDoChinh || defaultVer.soDoChinh,
    pdfSoDoChinh: res.pdfSoDoChinh || defaultVer.pdfSoDoChinh,
    khoSoDoChinh: res.khoSoDoChinh || defaultVer.khoSoDoChinh,
    daiSoDoChinh: res.daiSoDoChinh || defaultVer.daiSoDoChinh,
    soDoPhoi: res.soDoPhoi || defaultVer.soDoPhoi,
    pdfSoDoPhoi: res.pdfSoDoPhoi || defaultVer.pdfSoDoPhoi,
    khoSoDoPhoi: res.khoSoDoPhoi || defaultVer.khoSoDoPhoi,
    daiSoDoPhoi: res.daiSoDoPhoi || defaultVer.daiSoDoPhoi,
    ghiChuSoDoChinh: res.ghiChuSoDoChinh || defaultVer.ghiChuSoDoChinh,
    ghiChuSoDoPhoi: res.ghiChuSoDoPhoi || defaultVer.ghiChuSoDoPhoi,
    daCoSoDo: res.daCoSoDo ?? defaultVer.daCoSoDo,
    tongSLThucTeAo: res.tongSLThucTeAo || defaultVer.tongSLThucTeAo || res.tongSL,
    tongSLThucTeQuan: res.tongSLThucTeQuan || defaultVer.tongSLThucTeQuan || res.tongSL,
    hinhMauInTheu: (defaultVer.hinhMauInTheu && defaultVer.hinhMauInTheu.startsWith("http")) ? defaultVer.hinhMauInTheu : (res.hinhMauInTheu || defaultVer.hinhMauInTheu),
    fileGocInTheu: res.fileGocInTheu || defaultVer.fileGocInTheu,
    ghiChuInTheu: res.ghiChuInTheu || defaultVer.ghiChuInTheu,
    ghiChuKyThuat: res.ghiChuKyThuat || defaultVer.ghiChuKyThuat,
    phuTrachSoDo: res.phuTrachSoDo || defaultVer.phuTrachSoDo,
    hinhAnh: (defaultVer.hinhAnh && defaultVer.hinhAnh.startsWith("http")) ? defaultVer.hinhAnh : (res.hinhAnh || defaultVer.hinhAnh || res.dsMau?.[0]?.img || defaultVer.dsMau?.[0]?.img),
  };

  // 3. Danh sách màu & Vải quần
  if (Array.isArray(defaultVer.dsMau) && defaultVer.dsMau.length > 0) {
    if (res.dsMau && res.dsMau.length === defaultVer.dsMau.length) {
      res.dsMau = res.dsMau.map((m: any, idx: number) => {
        const defM = defaultVer.dsMau[idx];
        return {
          ...m,
          ten: defM?.ten || m.ten,
          img: (defM?.img && defM.img.startsWith("http")) ? defM.img : (defM?.img || m.img),
          imgQuan: (defM?.imgQuan && defM.imgQuan.startsWith("http")) ? defM.imgQuan : (defM?.imgQuan || m.imgQuan),
          maVai: m.maVai || defM?.maVai || "",
          donGiaVai: (m.donGiaVai && m.donGiaVai > 0) ? m.donGiaVai : (defM?.donGiaVai || 0),
          maVaiQuan: defM?.maVaiQuan || m.maVaiQuan || "",
          tenVaiQuan: defM?.tenVaiQuan || m.tenVaiQuan || "",
          donGiaVaiQuan: (defM?.donGiaVaiQuan && defM.donGiaVaiQuan > 0) ? defM.donGiaVaiQuan : (m.donGiaVaiQuan || 0),
          dinhMucQuan: (defM?.dinhMucQuan && defM.dinhMucQuan > 0) ? defM.dinhMucQuan : (m.dinhMucQuan || 0.18),
          phanBoSizeQuan: (defM?.phanBoSizeQuan && defM.phanBoSizeQuan.length > 0) ? defM.phanBoSizeQuan : (m.phanBoSizeQuan && m.phanBoSizeQuan.length > 0 ? m.phanBoSizeQuan : m.phanBoSize),
        };
      });
    } else {
      res.dsMau = defaultVer.dsMau;
    }
  }

  return res;
}

export function LenhCatProvider({ children }: { children: ReactNode }) {
  const { upsertTuLenhCat, dongBoToanBoCongNoTuLenhCat } = usePhanCong();
  // Instant Load: nạp ngay từ local cache để render 0 giây
  const [dsLenhCat, setDsLenhCat] = useState<LenhCat[]>(() => {
    const deletedIds = loadDeletedLenhCatIds();
    const hiddenMap = loadHiddenLenhCatMap();
    if (typeof window !== "undefined") {
      try {
        localStorage.removeItem("mimin_lenh_cat_v3");
        localStorage.removeItem("mimin_lenh_cat_v2");
        localStorage.removeItem("mimin_lenh_cat");
        const stored = localStorage.getItem(STORAGE_KEY);
        if (stored) {
          const parsed = JSON.parse(stored) as LenhCat[];
          if (Array.isArray(parsed)) {
            const dummyMap = new Map(DUMMY_DATA.map((d) => [d.id, d]));
            const existingIds = new Set(parsed.map((item) => item.id));
            const missingFromDummy = DUMMY_DATA
              .filter((d) => !existingIds.has(d.id) && !deletedIds.has(d.id))
              .map((d) => applyHiddenOverride(sanitizeLenhCat(d), hiddenMap));
            const updated = parsed
              .filter((item) => !deletedIds.has(item.id))
              .map((item) => applyHiddenOverride(syncOrderWithDefault(item, dummyMap.get(item.id)), hiddenMap));
            return [...missingFromDummy, ...updated];
          }
        }
      } catch {}
    }
    return DUMMY_DATA
      .filter((d) => !deletedIds.has(d.id))
      .map((d) => applyHiddenOverride(sanitizeLenhCat(d), hiddenMap));
  });
  const [dsMauCongDoan, setDsMauCongDoan] = useState<MauCongDoanItem[]>([]);
  const [dsMauChiPhi, setDsMauChiPhi] = useState<MauChiPhiItem[]>([]);
  const [isLoaded, setIsLoaded] = useState(false);

  // Không chặn loading spinner nếu máy đã có cache sẵn
  const [loading, setLoading] = useState<boolean>(() => {
    if (typeof window !== "undefined") {
      try {
        const stored = localStorage.getItem(STORAGE_KEY);
        if (stored) {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed) && parsed.length > 0) return false;
        }
      } catch {}
    }
    return true;
  });

  const [isSupabaseDone, setIsSupabaseDone] = useState(false);
  const dsLenhCatRef = useRef<LenhCat[]>(dsLenhCat);
  const pendingHiddenRef = useRef<Map<string, boolean>>(new Map());
  const pendingDeleteRef = useRef<Set<string>>(new Set());
  const lastRemoteSyncAtRef = useRef(0);
  useEffect(() => {
    dsLenhCatRef.current = dsLenhCat;
  }, [dsLenhCat]);

  const broadcastLenhCatChanged = useCallback(() => {
    if (typeof window === "undefined" || typeof BroadcastChannel === "undefined") return;
    try {
      const bc = new BroadcastChannel("mimin_lenh_cat_sync");
      bc.postMessage({ type: "sync", ts: Date.now() });
      bc.close();
    } catch {}
  }, []);

  // Nạp lại cache local nếu lúc SSR chưa đọc được (chỉ dùng làm cache hiển thị tức thì trước khi Supabase trả về)
  useEffect(() => {
    try {
      localStorage.removeItem("mimin_lenh_cat_v3");
      localStorage.removeItem("mimin_lenh_cat_v2");
      localStorage.removeItem("mimin_lenh_cat");
      const deletedIds = loadDeletedLenhCatIds();
      const hiddenMap = loadHiddenLenhCatMap();
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored) as LenhCat[];
        if (Array.isArray(parsed)) {
          const dummyMap = new Map(DUMMY_DATA.map((d) => [d.id, d]));
          const existingIds = new Set(parsed.map((item) => item.id));
          const missingFromDummy = DUMMY_DATA
            .filter((d) => !existingIds.has(d.id) && !deletedIds.has(d.id))
            .map((d) => applyHiddenOverride(sanitizeLenhCat(d), hiddenMap));
          const merged = parsed
            .filter((item) => !deletedIds.has(item.id))
            .map((item) => applyHiddenOverride(syncOrderWithDefault(item, dummyMap.get(item.id)), hiddenMap));
          const fullMerged = [...missingFromDummy, ...merged];
          setDsLenhCat(fullMerged);
          try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(fullMerged));
          } catch {}
          setLoading(false);
          return;
        }
      }
      const initialSanitized = DUMMY_DATA
        .filter((d) => !deletedIds.has(d.id))
        .map((d) => applyHiddenOverride(sanitizeLenhCat(d), hiddenMap));
      setDsLenhCat(initialSanitized);
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(initialSanitized));
      } catch {}
      setLoading(false);
    } catch {}
  }, []);

  // Luôn đồng bộ dữ liệu Lệnh cắt xuống localStorage cache để lần sau mở trang có ngay
  useEffect(() => {
    if (isLoaded) {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(dsLenhCat));
      } catch {}
    }
  }, [dsLenhCat, isLoaded]);

  // Fetch chuẩn từ Supabase (Single Source of Truth cho tất cả trình duyệt)
  const fetchAndSyncFromSupabase = useCallback(async (force = false) => {
    if (LOCAL_ACCOUNT_MODE) {
      setLoading(false);
      setIsSupabaseDone(true);
      return;
    }
    const now = Date.now();
    if (!force && now - lastRemoteSyncAtRef.current < 2000) return;
    lastRemoteSyncAtRef.current = now;

    try {
      const { supabase } = await import("@/lib/supabase/client");
      if (!supabase) return;
      const { data, error } = await supabase.from("lenh_cat").select("*").order("created_at", { ascending: false });
      if (error) throw error;

      if (data) {
        const mapped = data.map(mapLenhCatFromDB);
        // Xóa cache cờ ẩn/xóa cũ khỏi localStorage khi không có thao tác đang bay,
        // đảm bảo 2 trình duyệt cùng login 1 tài khoản luôn nhìn thấy đúng 1 dữ liệu từ Supabase!
        const inFlightHides = pendingHiddenRef.current;
        const inFlightDeletes = pendingDeleteRef.current;
        if (inFlightHides.size === 0) {
          try { localStorage.removeItem(HIDDEN_STORAGE_KEY); } catch {}
        }
        if (inFlightDeletes.size === 0) {
          try { localStorage.removeItem(DELETED_STORAGE_KEY); } catch {}
        }

        const dummyMap = new Map(DUMMY_DATA.map((d) => [d.id, d]));
        const nextList: LenhCat[] = mapped
          .filter((r) => !inFlightDeletes.has(r.id))
          .map((item) => {
            const synced = syncOrderWithDefault(item, dummyMap.get(item.id));
            if (inFlightHides.has(synced.id)) {
              return { ...synced, daAn: Boolean(inFlightHides.get(synced.id)) };
            }
            return synced;
          });

        dsLenhCatRef.current = nextList;
        setDsLenhCat(nextList);
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(nextList));
        } catch {}
      }
    } catch (err) {
      console.error("Lỗi fetch Lệnh cắt từ Supabase:", err);
    } finally {
      setLoading(false);
      setIsSupabaseDone(true);
    }
  }, []);

  useEffect(() => {
    void fetchAndSyncFromSupabase(true);

    const onAuthOrOnline = () => { void fetchAndSyncFromSupabase(true); };
    const onFocusOrVisible = () => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      void fetchAndSyncFromSupabase(false);
    };

    let bc: BroadcastChannel | null = null;
    if (typeof window !== "undefined") {
      window.addEventListener("mimin_auth_changed", onAuthOrOnline);
      window.addEventListener("online", onAuthOrOnline);
      window.addEventListener("focus", onFocusOrVisible);
      document.addEventListener("visibilitychange", onFocusOrVisible);
      if (typeof BroadcastChannel !== "undefined") {
        try {
          bc = new BroadcastChannel("mimin_lenh_cat_sync");
          bc.onmessage = () => { void fetchAndSyncFromSupabase(true); };
        } catch {}
      }
    }

    // Fallback poll mỗi 10 giây khi tab đang mở để bảo đảm realtime không bao giờ bị trễ
    const pollTimer = setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState === "visible") {
        void fetchAndSyncFromSupabase(false);
      }
    }, 10000);

    return () => {
      clearInterval(pollTimer);
      if (typeof window !== "undefined") {
        window.removeEventListener("mimin_auth_changed", onAuthOrOnline);
        window.removeEventListener("online", onAuthOrOnline);
        window.removeEventListener("focus", onFocusOrVisible);
        document.removeEventListener("visibilitychange", onFocusOrVisible);
      }
      try { bc?.close(); } catch {}
    };
  }, [fetchAndSyncFromSupabase]);

  // Sync realtime lenh_cat updates (ưu tiên dữ liệu Supabase mới nhất, lưu ngay xuống STORAGE_KEY)
  useSupabaseRealtime("lenh_cat", setDsLenhCat, {
    mapIn: (item) => {
      const mapped = mapLenhCatFromDB(item);
      if (pendingHiddenRef.current.has(mapped.id)) {
        return { ...mapped, daAn: Boolean(pendingHiddenRef.current.get(mapped.id)) };
      }
      return mapped;
    },
    primaryKey: "id",
    localStorageKey: STORAGE_KEY,
    onReconnect: () => { void fetchAndSyncFromSupabase(true); },
  });

  // Load Mẫu từ localStorage
  useEffect(() => {
    try {
      const storedMCD = localStorage.getItem(STORAGE_KEY_MCD);
      if (storedMCD) {
        try {
          const parsed = JSON.parse(storedMCD);
          // If old format or missing assigned workshops, refresh to DEFAULT_MAU_CONG_DOAN
          if (parsed.length > 0 && (!Array.isArray(parsed[0].giaCong) || !parsed[0].giaCong.some((g: any) => g.nguoiMa))) {
            setDsMauCongDoan(DEFAULT_MAU_CONG_DOAN);
            localStorage.setItem(STORAGE_KEY_MCD, JSON.stringify(DEFAULT_MAU_CONG_DOAN));
          } else {
            setDsMauCongDoan(parsed);
          }
        } catch {
          setDsMauCongDoan(DEFAULT_MAU_CONG_DOAN);
        }
      } else {
        setDsMauCongDoan(DEFAULT_MAU_CONG_DOAN);
        localStorage.setItem(STORAGE_KEY_MCD, JSON.stringify(DEFAULT_MAU_CONG_DOAN));
      }

      const storedMCP = localStorage.getItem(STORAGE_KEY_MCP);
      if (storedMCP) {
        try {
          const parsed = JSON.parse(storedMCP);
          if (Array.isArray(parsed) && parsed.every((p: any) => p && typeof p.id === "string")) {
            setDsMauChiPhi(parsed);
          } else {
            setDsMauChiPhi(DEFAULT_MAU_CHI_PHI);
            localStorage.setItem(STORAGE_KEY_MCP, JSON.stringify(DEFAULT_MAU_CHI_PHI));
          }
        } catch {
          setDsMauChiPhi([]);
        }
      } else {
        setDsMauChiPhi(DEFAULT_MAU_CHI_PHI);
        localStorage.setItem(STORAGE_KEY_MCP, JSON.stringify(DEFAULT_MAU_CHI_PHI));
      }

    } catch (err) {
      console.error(err);
    }
    setIsLoaded(true);
  }, []);

  const themLenhCat = useCallback(async (lenh: LenhCat, u: AppUser): Promise<LenhCat> => {
    const year = new Date().getFullYear();
    const yearPrefix = `LC-${year}-`;
    const localIds = new Set(dsLenhCatRef.current.map((item) => item.id).filter(Boolean));
    const preferredId = lenh.id?.trim() || "";
    const shouldAutoResolve = !preferredId || isAutoLenhCatId(preferredId);

    // Đóng gói tài liệu sản xuất & sơ đồ vào bang_cogs (JSONB) để lưu trữ bền vững trên Supabase
    const existingCogs = ((typeof lenh.bangCOGS === "object" && lenh.bangCOGS !== null) ? lenh.bangCOGS : {}) as BangCOGS;
    const cogsWithDocs: BangCOGS & { taiLieuSanXuat: Record<string, unknown> } = {
      ...existingCogs,
      taiLieuSanXuat: {
        loaiSoDoPhoi: lenh.loaiSoDoPhoi,
        daiSoDoAo: lenh.daiSoDoAo,
        soDoAo: lenh.soDoAo,
        daiSoDoQuan: lenh.daiSoDoQuan,
        soDoQuan: lenh.soDoQuan,
        soDoChinh: lenh.soDoChinh,
        pdfSoDoChinh: lenh.pdfSoDoChinh,
        khoSoDoChinh: lenh.khoSoDoChinh,
        daiSoDoChinh: lenh.daiSoDoChinh,
        soDoPhoi: lenh.soDoPhoi,
        pdfSoDoPhoi: lenh.pdfSoDoPhoi,
        khoSoDoPhoi: lenh.khoSoDoPhoi,
        daiSoDoPhoi: lenh.daiSoDoPhoi,
        ghiChuSoDoChinh: lenh.ghiChuSoDoChinh,
        ghiChuSoDoPhoi: lenh.ghiChuSoDoPhoi,
        daCoSoDo: lenh.daCoSoDo,
        hinhMauInTheu: lenh.hinhMauInTheu,
        fileGocInTheu: lenh.fileGocInTheu,
        ghiChuInTheu: lenh.ghiChuInTheu,
        ghiChuKyThuat: lenh.ghiChuKyThuat,
        phuTrachSoDo: lenh.phuTrachSoDo,
        daAn: Boolean(lenh.daAn),
      }
    };
    const dateStr = normalizeDateStr(lenh.ngayTao || (lenh as any).ngayBatDau) || new Date().toISOString().slice(0, 10);

    if (LOCAL_ACCOUNT_MODE) {
      const resolvedId =
        preferredId && !localIds.has(preferredId)
          ? preferredId
          : generateLenhCatId(dsLenhCatRef.current);
      const fullLenh: LenhCat = {
        ...lenh,
        id: resolvedId,
        hanHoanThanh: normalizeDateStr(lenh.hanHoanThanh),
        ngayTao: dateStr,
        ngayBatDau: dateStr,
        bangCOGS: cogsWithDocs,
      };
      setDsLenhCat((prev) => (prev.some((x) => x.id === fullLenh.id) ? prev : [fullLenh, ...prev]));
      logWorkflow(u, "create", `Tạo lệnh cắt ${fullLenh.id}`, fullLenh.id, { module: "lenh-cat" });
      return fullLenh;
    }

    const { supabase } = await import("@/lib/supabase/client");
    if (!supabase) throw new Error("Supabase chưa kết nối");

    const fetchOccupiedIds = async (): Promise<Set<string>> => {
      const occupied = new Set<string>(localIds);
      const { data: remoteRows } = await supabase
        .from("lenh_cat")
        .select("id")
        .like("id", `${yearPrefix}%`)
        .limit(5000);
      if (Array.isArray(remoteRows)) {
        for (const row of remoteRows) {
          if (row?.id) occupied.add(String(row.id));
        }
      }
      return occupied;
    };

    const occupiedIds = await fetchOccupiedIds();
    let candidateId = preferredId;

    if (!candidateId || occupiedIds.has(candidateId)) {
      if (!shouldAutoResolve && candidateId) {
        const { data: exactDup } = await supabase
          .from("lenh_cat")
          .select("id")
          .eq("id", candidateId)
          .limit(1)
          .maybeSingle();
        if (exactDup) {
          candidateId = generateLenhCatId(dsLenhCatRef.current, occupiedIds);
        }
      } else {
        candidateId = generateLenhCatId(dsLenhCatRef.current, occupiedIds);
      }
    }

    // Bảo đảm kiểm tra trực tiếp candidateId trên Supabase (tránh trường hợp ngoài prefix năm hiện tại hoặc RLS)
    let savedId = candidateId;
    const maxAttempts = 20;
    let lastError: unknown = null;

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const { error } = await supabase.from("lenh_cat").insert({
        id: savedId,
        loai_lenh: lenh.loaiLenh,
        khach_hang: lenh.khachHang,
        loai_sp: lenh.loaiSP,
        ma_sp: lenh.maSP,
        ten_sp: lenh.tenSP,
        tong_sl: lenh.tongSL,
        tong_sl_thuc_te: lenh.tongSLThucTe,
        han_hoan_thanh: normalizeDateStr(lenh.hanHoanThanh),
        ti_le_size: lenh.tiLeSize,
        ds_mau: lenh.dsMau,
        ds_phu_lieu: lenh.dsPhuLieu,
        mau_cong_doan: lenh.mauCongDoan,
        phan_cong: lenh.phanCong,
        mau_chi_phi: lenh.mauChiPhi,
        chi_phi_co_dinh: lenh.chiPhiCoDinh,
        bang_cogs: cogsWithDocs,
        phu_trach_cat: lenh.phuTrachCat,
        phu_trach_sx: lenh.phuTrachSX,
        ghi_chu: lenh.ghiChu,
        trang_thai: lenh.trangThai,
        phien_ban_dinh_muc: lenh.phienBanDinhMuc,
        ngay_tao: dateStr,
        nguoi_tao: lenh.nguoiTao,
      });

      if (!error) {
        lastError = null;
        break;
      }

      const errCode = (error as { code?: string })?.code;
      const errMsg = String((error as { message?: string })?.message || "");
      const isDuplicate =
        errCode === "23505" ||
        errMsg.toLowerCase().includes("duplicate") ||
        errMsg.toLowerCase().includes("unique");

      if (isDuplicate && attempt < maxAttempts - 1) {
        occupiedIds.add(savedId);
        const latestOccupied = await fetchOccupiedIds();
        for (const id of latestOccupied) occupiedIds.add(id);
        savedId = generateLenhCatId(dsLenhCatRef.current, occupiedIds);
        lastError = error;
        continue;
      }

      throw error;
    }

    if (lastError) throw lastError;

    const fullLenh: LenhCat = {
      ...lenh,
      id: savedId,
      hanHoanThanh: normalizeDateStr(lenh.hanHoanThanh),
      ngayTao: dateStr,
      ngayBatDau: dateStr,
      bangCOGS: cogsWithDocs,
    };
    setDsLenhCat((prev) => (prev.some((x) => x.id === fullLenh.id) ? prev : [fullLenh, ...prev]));
    logWorkflow(u, "create", `Tạo lệnh cắt ${fullLenh.id}`, fullLenh.id, { module: "lenh-cat" });
    return fullLenh;
  }, []);

  const suaLenhCat = useCallback(async (id: string, lenh: Partial<LenhCat>, u: AppUser) => {
    if (lenh.daAn !== undefined) {
      updateHiddenLenhCatMap([id], Boolean(lenh.daAn));
    }
    const targetDate = lenh.ngayTao !== undefined ? normalizeDateStr(lenh.ngayTao) : ((lenh as any).ngayBatDau !== undefined ? normalizeDateStr((lenh as any).ngayBatDau) : undefined);
    const targetHanHT = lenh.hanHoanThanh !== undefined ? normalizeDateStr(lenh.hanHoanThanh) : undefined;
    const baseList = dsLenhCatRef.current;
    const currentItem = baseList.find((item) => item.id === id);
    const targetCogs = lenh.bangCOGS !== undefined ? lenh.bangCOGS : currentItem?.bangCOGS;
    const existingCogsObj = ((typeof targetCogs === "object" && targetCogs !== null) ? targetCogs : {}) as BangCOGS;
    const existingTaiLieu = (existingCogsObj as any).taiLieuSanXuat || {};
    const updatedTaiLieu = {
      loaiSoDoPhoi: lenh.loaiSoDoPhoi !== undefined ? lenh.loaiSoDoPhoi : (currentItem?.loaiSoDoPhoi ?? existingTaiLieu.loaiSoDoPhoi),
      daiSoDoAo: lenh.daiSoDoAo !== undefined ? lenh.daiSoDoAo : (currentItem?.daiSoDoAo ?? existingTaiLieu.daiSoDoAo),
      soDoAo: lenh.soDoAo !== undefined ? lenh.soDoAo : (currentItem?.soDoAo ?? existingTaiLieu.soDoAo),
      daiSoDoQuan: lenh.daiSoDoQuan !== undefined ? lenh.daiSoDoQuan : (currentItem?.daiSoDoQuan ?? existingTaiLieu.daiSoDoQuan),
      soDoQuan: lenh.soDoQuan !== undefined ? lenh.soDoQuan : (currentItem?.soDoQuan ?? existingTaiLieu.soDoQuan),
      soDoChinh: lenh.soDoChinh !== undefined ? lenh.soDoChinh : (currentItem?.soDoChinh ?? existingTaiLieu.soDoChinh),
      pdfSoDoChinh: lenh.pdfSoDoChinh !== undefined ? lenh.pdfSoDoChinh : (currentItem?.pdfSoDoChinh ?? existingTaiLieu.pdfSoDoChinh),
      khoSoDoChinh: lenh.khoSoDoChinh !== undefined ? lenh.khoSoDoChinh : (currentItem?.khoSoDoChinh ?? existingTaiLieu.khoSoDoChinh),
      daiSoDoChinh: lenh.daiSoDoChinh !== undefined ? lenh.daiSoDoChinh : (currentItem?.daiSoDoChinh ?? existingTaiLieu.daiSoDoChinh),
      soDoPhoi: lenh.soDoPhoi !== undefined ? lenh.soDoPhoi : (currentItem?.soDoPhoi ?? existingTaiLieu.soDoPhoi),
      pdfSoDoPhoi: lenh.pdfSoDoPhoi !== undefined ? lenh.pdfSoDoPhoi : (currentItem?.pdfSoDoPhoi ?? existingTaiLieu.pdfSoDoPhoi),
      khoSoDoPhoi: lenh.khoSoDoPhoi !== undefined ? lenh.khoSoDoPhoi : (currentItem?.khoSoDoPhoi ?? existingTaiLieu.khoSoDoPhoi),
      daiSoDoPhoi: lenh.daiSoDoPhoi !== undefined ? lenh.daiSoDoPhoi : (currentItem?.daiSoDoPhoi ?? existingTaiLieu.daiSoDoPhoi),
      ghiChuSoDoChinh: lenh.ghiChuSoDoChinh !== undefined ? lenh.ghiChuSoDoChinh : (currentItem?.ghiChuSoDoChinh ?? existingTaiLieu.ghiChuSoDoChinh),
      ghiChuSoDoPhoi: lenh.ghiChuSoDoPhoi !== undefined ? lenh.ghiChuSoDoPhoi : (currentItem?.ghiChuSoDoPhoi ?? existingTaiLieu.ghiChuSoDoPhoi),
      daCoSoDo: lenh.daCoSoDo !== undefined ? lenh.daCoSoDo : (currentItem?.daCoSoDo ?? existingTaiLieu.daCoSoDo ?? false),
      hinhMauInTheu: lenh.hinhMauInTheu !== undefined ? lenh.hinhMauInTheu : (currentItem?.hinhMauInTheu ?? existingTaiLieu.hinhMauInTheu),
      fileGocInTheu: lenh.fileGocInTheu !== undefined ? lenh.fileGocInTheu : (currentItem?.fileGocInTheu ?? existingTaiLieu.fileGocInTheu),
      ghiChuInTheu: lenh.ghiChuInTheu !== undefined ? lenh.ghiChuInTheu : (currentItem?.ghiChuInTheu ?? existingTaiLieu.ghiChuInTheu),
      ghiChuKyThuat: lenh.ghiChuKyThuat !== undefined ? lenh.ghiChuKyThuat : (currentItem?.ghiChuKyThuat ?? existingTaiLieu.ghiChuKyThuat),
      phuTrachSoDo: lenh.phuTrachSoDo !== undefined ? lenh.phuTrachSoDo : (currentItem?.phuTrachSoDo ?? existingTaiLieu.phuTrachSoDo),
      daAn: lenh.daAn !== undefined ? Boolean(lenh.daAn) : Boolean(currentItem?.daAn ?? existingTaiLieu.daAn ?? false),
    };
    const nextList = baseList.map((item) => item.id === id ? {
      ...item,
      ...lenh,
      ...(targetDate !== undefined ? { ngayTao: targetDate, ngayBatDau: targetDate } : {}),
      ...(targetHanHT !== undefined ? { hanHoanThanh: targetHanHT } : {}),
      bangCOGS: {
        ...existingCogsObj,
        taiLieuSanXuat: updatedTaiLieu,
      } as BangCOGS
    } : item);
    dsLenhCatRef.current = nextList;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(nextList));
    } catch {}
    setDsLenhCat(nextList);
    logWorkflow(u, "update", `Cập nhật lệnh cắt ${id}`, id, { module: "lenh-cat" });
    if (LOCAL_ACCOUNT_MODE) return;
    const { supabase } = await import("@/lib/supabase/client");
    if (supabase) {
      const updateData: any = {};
      if (lenh.loaiLenh !== undefined)         updateData.loai_lenh = lenh.loaiLenh;
      if (lenh.khachHang !== undefined)         updateData.khach_hang = lenh.khachHang;
      if (lenh.loaiSP !== undefined)            updateData.loai_sp = lenh.loaiSP;
      if (lenh.maSP !== undefined)              updateData.ma_sp = lenh.maSP;
      if (lenh.tenSP !== undefined)             updateData.ten_sp = lenh.tenSP;
      if (lenh.tongSL !== undefined)            updateData.tong_sl = lenh.tongSL;
      if (lenh.tongSLThucTe !== undefined)      updateData.tong_sl_thuc_te = lenh.tongSLThucTe;
      if (targetHanHT !== undefined)            updateData.han_hoan_thanh = targetHanHT;
      if (lenh.tiLeSize !== undefined)          updateData.ti_le_size = lenh.tiLeSize;
      if (lenh.dsMau !== undefined)             updateData.ds_mau = lenh.dsMau;
      if (lenh.dsPhuLieu !== undefined)         updateData.ds_phu_lieu = lenh.dsPhuLieu;
      if (lenh.mauCongDoan !== undefined)       updateData.mau_cong_doan = lenh.mauCongDoan;
      if (lenh.phanCong !== undefined)          updateData.phan_cong = lenh.phanCong;
      if (lenh.chiPhiCoDinh !== undefined)      updateData.chi_phi_co_dinh = lenh.chiPhiCoDinh;
      if (lenh.phuTrachCat !== undefined)       updateData.phu_trach_cat = lenh.phuTrachCat;
      if (lenh.phuTrachSX !== undefined)        updateData.phu_trach_sx = lenh.phuTrachSX;
      if (lenh.ghiChu !== undefined)            updateData.ghi_chu = lenh.ghiChu;
      if (lenh.trangThai !== undefined)         updateData.trang_thai = lenh.trangThai;
      if (lenh.phienBanDinhMuc !== undefined)   updateData.phien_ban_dinh_muc = lenh.phienBanDinhMuc;
      if (targetDate !== undefined)             updateData.ngay_tao = targetDate;

      // Đóng gói tài liệu sản xuất & sơ đồ vào bang_cogs (JSONB)
      const targetCogs = lenh.bangCOGS !== undefined ? lenh.bangCOGS : currentItem?.bangCOGS;
      const existingCogsObj = (typeof targetCogs === "object" && targetCogs !== null) ? targetCogs : {};
      const existingTaiLieu = (existingCogsObj as any).taiLieuSanXuat || {};

      const updatedTaiLieu = {
        loaiSoDoPhoi: lenh.loaiSoDoPhoi !== undefined ? lenh.loaiSoDoPhoi : (currentItem?.loaiSoDoPhoi ?? existingTaiLieu.loaiSoDoPhoi),
        daiSoDoAo: lenh.daiSoDoAo !== undefined ? lenh.daiSoDoAo : (currentItem?.daiSoDoAo ?? existingTaiLieu.daiSoDoAo),
        soDoAo: lenh.soDoAo !== undefined ? lenh.soDoAo : (currentItem?.soDoAo ?? existingTaiLieu.soDoAo),
        daiSoDoQuan: lenh.daiSoDoQuan !== undefined ? lenh.daiSoDoQuan : (currentItem?.daiSoDoQuan ?? existingTaiLieu.daiSoDoQuan),
        soDoQuan: lenh.soDoQuan !== undefined ? lenh.soDoQuan : (currentItem?.soDoQuan ?? existingTaiLieu.soDoQuan),
        soDoChinh: lenh.soDoChinh !== undefined ? lenh.soDoChinh : (currentItem?.soDoChinh ?? existingTaiLieu.soDoChinh),
        pdfSoDoChinh: lenh.pdfSoDoChinh !== undefined ? lenh.pdfSoDoChinh : (currentItem?.pdfSoDoChinh ?? existingTaiLieu.pdfSoDoChinh),
        khoSoDoChinh: lenh.khoSoDoChinh !== undefined ? lenh.khoSoDoChinh : (currentItem?.khoSoDoChinh ?? existingTaiLieu.khoSoDoChinh),
        daiSoDoChinh: lenh.daiSoDoChinh !== undefined ? lenh.daiSoDoChinh : (currentItem?.daiSoDoChinh ?? existingTaiLieu.daiSoDoChinh),
        soDoPhoi: lenh.soDoPhoi !== undefined ? lenh.soDoPhoi : (currentItem?.soDoPhoi ?? existingTaiLieu.soDoPhoi),
        pdfSoDoPhoi: lenh.pdfSoDoPhoi !== undefined ? lenh.pdfSoDoPhoi : (currentItem?.pdfSoDoPhoi ?? existingTaiLieu.pdfSoDoPhoi),
        khoSoDoPhoi: lenh.khoSoDoPhoi !== undefined ? lenh.khoSoDoPhoi : (currentItem?.khoSoDoPhoi ?? existingTaiLieu.khoSoDoPhoi),
        daiSoDoPhoi: lenh.daiSoDoPhoi !== undefined ? lenh.daiSoDoPhoi : (currentItem?.daiSoDoPhoi ?? existingTaiLieu.daiSoDoPhoi),
        ghiChuSoDoChinh: lenh.ghiChuSoDoChinh !== undefined ? lenh.ghiChuSoDoChinh : (currentItem?.ghiChuSoDoChinh ?? existingTaiLieu.ghiChuSoDoChinh),
        ghiChuSoDoPhoi: lenh.ghiChuSoDoPhoi !== undefined ? lenh.ghiChuSoDoPhoi : (currentItem?.ghiChuSoDoPhoi ?? existingTaiLieu.ghiChuSoDoPhoi),
        daCoSoDo: lenh.daCoSoDo !== undefined ? lenh.daCoSoDo : (currentItem?.daCoSoDo ?? existingTaiLieu.daCoSoDo ?? false),
        hinhMauInTheu: lenh.hinhMauInTheu !== undefined ? lenh.hinhMauInTheu : (currentItem?.hinhMauInTheu ?? existingTaiLieu.hinhMauInTheu),
        fileGocInTheu: lenh.fileGocInTheu !== undefined ? lenh.fileGocInTheu : (currentItem?.fileGocInTheu ?? existingTaiLieu.fileGocInTheu),
        ghiChuInTheu: lenh.ghiChuInTheu !== undefined ? lenh.ghiChuInTheu : (currentItem?.ghiChuInTheu ?? existingTaiLieu.ghiChuInTheu),
        ghiChuKyThuat: lenh.ghiChuKyThuat !== undefined ? lenh.ghiChuKyThuat : (currentItem?.ghiChuKyThuat ?? existingTaiLieu.ghiChuKyThuat),
        phuTrachSoDo: lenh.phuTrachSoDo !== undefined ? lenh.phuTrachSoDo : (currentItem?.phuTrachSoDo ?? existingTaiLieu.phuTrachSoDo),
        daAn: lenh.daAn !== undefined ? Boolean(lenh.daAn) : Boolean(currentItem?.daAn ?? existingTaiLieu.daAn ?? false),
      };

      updateData.bang_cogs = {
        ...existingCogsObj,
        taiLieuSanXuat: updatedTaiLieu
      };

      if (Object.keys(updateData).length > 0) {
        const { error } = await supabase!.from("lenh_cat").update(updateData).eq("id", id);
        if (error) throw error;
        broadcastLenhCatChanged();
      }
    } else {
      throw new Error("Supabase chưa kết nối");
    }
  }, [broadcastLenhCatChanged]);

  const xoaLenhCat = useCallback(async (id: string, u: AppUser) => {
    pendingDeleteRef.current.add(id);
    addDeletedLenhCatIds([id]);
    updateHiddenLenhCatMap([id], null);
    setDsLenhCat((prev) => {
      const deletedItem = prev.find((item) => item.id === id);
      if (deletedItem) {
        logWorkflow(u, "delete", `Xoá lệnh cắt ${id}`, id, { module: "lenh-cat", oldValue: deletedItem });
      } else {
        logWorkflow(u, "delete", `Xoá lệnh cắt ${id}`, id, { module: "lenh-cat" });
      }
      const next = prev.filter((item) => item.id !== id);
      dsLenhCatRef.current = next;
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
    if (LOCAL_ACCOUNT_MODE) {
      pendingDeleteRef.current.delete(id);
      return;
    }
    try {
      const { supabase } = await import("@/lib/supabase/client");
      if (supabase) {
        const { error } = await supabase.from("lenh_cat").delete().eq("id", id);
        if (error) {
          toast.error(`Chưa thể xóa ${id} trên Supabase: ${error.message}`);
        } else {
          broadcastLenhCatChanged();
        }
      }
    } catch (e) {
      console.error(e);
    } finally {
      pendingDeleteRef.current.delete(id);
    }
  }, [broadcastLenhCatChanged]);

  const anNhieuLenhCat = useCallback(async (ids: string[], an: boolean, u: AppUser) => {
    const uniqueIds = Array.from(new Set(ids.filter(Boolean)));
    if (uniqueIds.length === 0) return;
    const idSet = new Set(uniqueIds);

    uniqueIds.forEach((id) => pendingHiddenRef.current.set(id, an));
    updateHiddenLenhCatMap(uniqueIds, an);

    const updatedCogsById = new Map<string, BangCOGS>();
    for (const item of dsLenhCatRef.current) {
      if (!idSet.has(item.id)) continue;
      const existingCogsObj = ((typeof item.bangCOGS === "object" && item.bangCOGS !== null) ? item.bangCOGS : {}) as BangCOGS;
      const existingTaiLieu = (existingCogsObj as any).taiLieuSanXuat || {};
      updatedCogsById.set(item.id, {
        ...existingCogsObj,
        taiLieuSanXuat: {
          ...existingTaiLieu,
          daAn: an,
        },
      } as BangCOGS);
    }

    const nextList = dsLenhCatRef.current.map((item) => {
      if (!idSet.has(item.id)) return item;
      const nextCogs = updatedCogsById.get(item.id);
      return {
        ...item,
        daAn: an,
        ...(nextCogs ? { bangCOGS: nextCogs } : {}),
      };
    });
    dsLenhCatRef.current = nextList;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(nextList));
    } catch {}
    setDsLenhCat(nextList);

    logWorkflow(
      u,
      "update",
      `${an ? "Ẩn" : "Hiện lại"} ${uniqueIds.length} lệnh cắt (${uniqueIds.join(", ")})`,
      uniqueIds[0],
      { module: "lenh-cat" }
    );

    if (LOCAL_ACCOUNT_MODE) {
      uniqueIds.forEach((id) => pendingHiddenRef.current.delete(id));
      return;
    }

    let failedCount = 0;
    try {
      const { supabase } = await import("@/lib/supabase/client");
      if (supabase) {
        const BATCH_SIZE = 10;
        for (let i = 0; i < uniqueIds.length; i += BATCH_SIZE) {
          const batch = uniqueIds.slice(i, i + BATCH_SIZE);
          await Promise.all(
            batch.map(async (id) => {
              const nextCogs = updatedCogsById.get(id);
              if (!nextCogs) return;
              const { error } = await supabase
                .from("lenh_cat")
                .update({ bang_cogs: nextCogs })
                .eq("id", id);
              if (error) {
                failedCount += 1;
                console.warn(`[LenhCat] Đồng bộ ${an ? "ẩn" : "hiện"} ${id} lên Supabase lỗi:`, error.message);
              }
            })
          );
        }
      }
      if (failedCount > 0) {
        toast.error(`Có ${failedCount} lệnh cắt chưa đồng bộ trạng thái ẩn lên máy chủ.`);
      } else {
        updateHiddenLenhCatMap(uniqueIds, null);
        broadcastLenhCatChanged();
      }
    } catch (e) {
      console.error("[LenhCat] Đồng bộ ẩn/hiện hàng loạt lên Supabase lỗi:", e);
      toast.error("Chưa thể đồng bộ ẩn/hiện lệnh cắt lên Supabase.");
    } finally {
      uniqueIds.forEach((id) => pendingHiddenRef.current.delete(id));
    }
  }, [broadcastLenhCatChanged]);

  const xoaNhieuLenhCat = useCallback(async (ids: string[], u: AppUser) => {
    const uniqueIds = Array.from(new Set(ids.filter(Boolean)));
    if (uniqueIds.length === 0) return;
    const idSet = new Set(uniqueIds);
    uniqueIds.forEach((id) => pendingDeleteRef.current.add(id));
    addDeletedLenhCatIds(uniqueIds);
    updateHiddenLenhCatMap(uniqueIds, null);

    setDsLenhCat((prev) => {
      const deletedItems = prev.filter((item) => idSet.has(item.id));
      logWorkflow(
        u,
        "delete",
        `Xoá ${uniqueIds.length} lệnh cắt (${uniqueIds.join(", ")})`,
        uniqueIds[0],
        { module: "lenh-cat", oldValue: deletedItems.map((d) => d.id) }
      );
      const next = prev.filter((item) => !idSet.has(item.id));
      dsLenhCatRef.current = next;
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });

    if (LOCAL_ACCOUNT_MODE) {
      uniqueIds.forEach((id) => pendingDeleteRef.current.delete(id));
      return;
    }
    try {
      const { supabase } = await import("@/lib/supabase/client");
      if (supabase) {
        const { error } = await supabase.from("lenh_cat").delete().in("id", uniqueIds);
        if (error) {
          toast.error(`Chưa thể xóa hàng loạt trên Supabase: ${error.message}`);
        } else {
          broadcastLenhCatChanged();
        }
      }
    } catch (e) {
      console.error("[LenhCat] Xóa hàng loạt trên Supabase lỗi:", e);
    } finally {
      uniqueIds.forEach((id) => pendingDeleteRef.current.delete(id));
    }
  }, [broadcastLenhCatChanged]);
  
  const themMauCongDoan = useCallback((mau: MauCongDoanItem) => {
    setDsMauCongDoan(prev => {
      const exists = prev.some(x => x.id === mau.id);
      const next = exists ? prev.map(x => x.id === mau.id ? mau : x) : [...prev, mau];
      localStorage.setItem(STORAGE_KEY_MCD, JSON.stringify(next));
      return next;
    });
  }, []);
  const xoaMauCongDoan = useCallback((id: string) => {
    setDsMauCongDoan(prev => { const next = prev.filter(x => x.id !== id); localStorage.setItem(STORAGE_KEY_MCD, JSON.stringify(next)); return next; });
  }, []);
  const themMauChiPhi = useCallback((mau: MauChiPhiItem) => {
    setDsMauChiPhi(prev => {
      const exists = prev.some(x => x.id === mau.id);
      const next = exists ? prev.map(x => x.id === mau.id ? mau : x) : [...prev, mau];
      localStorage.setItem(STORAGE_KEY_MCP, JSON.stringify(next));
      return next;
    });
  }, []);
  const xoaMauChiPhi = useCallback((id: string) => {
    setDsMauChiPhi(prev => { const next = prev.filter(x => x.id !== id); localStorage.setItem(STORAGE_KEY_MCP, JSON.stringify(next)); return next; });
  }, []);
  const capNhatTrangThai = useCallback(async (id: string, tt: TrangThaiLenhCat, u: any) => {
    const baseList = dsLenhCatRef.current;
    const lenhHienTai = baseList.find(x => x.id === id);
    const updatedOrder = lenhHienTai ? { ...lenhHienTai, trangThai: tt } : undefined;
    const nextList = baseList.map(x => x.id === id ? { ...x, trangThai: tt } : x);
    dsLenhCatRef.current = nextList;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(nextList));
    } catch {}
    setDsLenhCat(nextList);

    // Khi Lệnh cắt hoàn thành: Tự động chốt và chuyển công nợ toàn bộ công đoạn vào sổ công nợ
    if (tt === "HoanThanh" && updatedOrder) {
      dongBoToanBoCongNoTuLenhCat(updatedOrder);
    }

    // ĐÃ BỎ auto-xuất-kho ở đây (trước gọi xuatKhoChoLenhCat của inventory-engine).
    // Lý do: có 2 luồng trừ kho chạy song song cho cùng 1 lần bắt đầu cắt ->
    //   (1) handleNhanViec ở to-cat-work/page.tsx: ghi qua useKho().themGiaoDich
    //       (có React state + đồng bộ Supabase)
    //   (2) xuatKhoChoLenhCat: ghi thẳng localStorage "mimin_kho_vai_v2" bằng
    //       ghiXuatKho(), không qua React state, không lên Supabase
    // Cả 2 ghi cùng 1 key nên useEffect lưu state của kho-store sẽ ghi đè, XOÁ MẤT
    // các dòng do (2) tạo -> vừa trừ kho 2 lần vừa mất dữ liệu.
    // Nay giữ DUY NHẤT luồng (1), và đã port công thức đúng của (2) sang
    // (định mức × slDuKien từng màu + % hao hụt + đơn giá thật) tại to-cat-work.

    try {
      const { supabase } = await import("@/lib/supabase/client");
      if (supabase) await supabase!.from("lenh_cat").update({ trang_thai: tt }).eq("id", id);
    } catch(e) { console.error(e); }
  }, [dongBoToanBoCongNoTuLenhCat]);
  const capNhatCongDoan = useCallback((lenhId: string, congDoanId: string, data: {
    trangThaiCD?: TrangThaiCongDoan;
    soLuongHoanThanh?: number;
    soLuongLoi?: number;
    lyDoLoi?: string;
    thanhTien?: number;
    conLai?: number;
    catChiTiet?: CatChiTiet;
    catChiTietUpdate?: Partial<CatChiTiet>;
    chiTietMau?: any;
    lichSuQC?: LichSuQCItem[];
    soLuongSuaXong?: number;
    soLuongPhePham?: number;
    soLuongDatCuoi?: number;
    lichSuNhapSL?: LichSuNhapSLItem[];
    bangChungURLs?: string[];
    chuKy?: string;
  }) => {
    // 1. Lấy thông tin bản ghi mới nhất từ ref (tránh mất dữ liệu khi gọi nối tiếp trong 1 tick)
    const baseList = dsLenhCatRef.current;
    const lcCurrent = baseList.find(x => x.id === lenhId);
    if (!lcCurrent) return; // Không tìm thấy lệnh cắt

    // 2. Tính toán finalPhanCong
    const finalPhanCong = (lcCurrent.phanCong || []).map((pc: any) => {
      if (pc.id === congDoanId) {
        return {
          ...pc,
          trangThaiCD: data.trangThaiCD ?? pc.trangThaiCD,
          soLuongHoanThanh: data.soLuongHoanThanh ?? pc.soLuongHoanThanh,
          soLuongLoi: data.soLuongLoi ?? pc.soLuongLoi,
          lyDoLoi: data.lyDoLoi ?? pc.lyDoLoi,
          thanhTien: data.thanhTien ?? pc.thanhTien,
          conLai: data.conLai ?? pc.conLai,
          catChiTiet: data.catChiTietUpdate 
            ? { ...(pc.catChiTiet || {}), ...data.catChiTietUpdate } 
            : (data.catChiTiet ?? pc.catChiTiet),
          chiTietMau: data.chiTietMau ?? pc.chiTietMau,
          lichSuQC: data.lichSuQC ?? pc.lichSuQC,
          soLuongSuaXong: data.soLuongSuaXong ?? pc.soLuongSuaXong,
          soLuongPhePham: data.soLuongPhePham ?? pc.soLuongPhePham,
          soLuongDatCuoi: data.soLuongDatCuoi ?? pc.soLuongDatCuoi,
          lichSuNhapSL: data.lichSuNhapSL
            ? [...(pc.lichSuNhapSL || []), ...data.lichSuNhapSL]
            : pc.lichSuNhapSL,
          ngayNhanViec: data.trangThaiCD === 'dang_lam' && !pc.ngayNhanViec
            ? new Date().toISOString().slice(0, 10)
            : pc.ngayNhanViec,
          ngayHoanThanh: data.trangThaiCD === 'hoan_thanh'
            ? new Date().toISOString().slice(0, 10)
            : pc.ngayHoanThanh,
          bangChungURLs: data.bangChungURLs !== undefined ? data.bangChungURLs : pc.bangChungURLs,
          chuKy: data.chuKy !== undefined ? data.chuKy : pc.chuKy,
        };
      }
      return pc;
    });

    // 3. Tính toán thông tin công nợ nếu cần
    let congNoSyncInfo: any = null;
    if (data.trangThaiCD === 'hoan_thanh') {
      const pc = finalPhanCong.find((x: any) => x.id === congDoanId);
      if (pc && pc.nguoiMa) {
        const slDeTinhCongNo =
          data.soLuongDatCuoi ?? pc.soLuongDatCuoi ??
          data.soLuongHoanThanh ?? pc.soLuongHoanThanh ??
          pc.soLuong ?? lcCurrent.tongSL;
        congNoSyncInfo = {
          lenhCatId: lenhId,
          congDoan: pc.tenCongDoan || "Gia công",
          nguoiMa: pc.nguoiMa,
          nguoiTen: pc.nguoiTen || "Chưa rõ",
          donGia: pc.donGia || 0,
          soLuongGiao: slDeTinhCongNo,
          ngayGiao: pc.ngayNhanViec,
          daThanhToan: pc.daThanhToan || 0,
        };
      }
    }

    const nextList = baseList.map(lc => lc.id === lenhId ? { ...lc, phanCong: finalPhanCong } : lc);
    dsLenhCatRef.current = nextList;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(nextList));
    } catch {}
    setDsLenhCat(nextList);

    const newPhanCong = finalPhanCong;

    // Đồng bộ công nợ công đoạn qua store thật (=> lên Supabase) - KHÔNG ghi thẳng
    // localStorage["mimin_phan_cong_v2"] nữa, vì làm vậy sẽ bị useSupabaseSync ghi
    // đè mất ở lần tải trang kế tiếp (Supabase là nguồn sự thật, không biết dòng
    // này tồn tại vì chưa từng được đẩy lên).
    if (congNoSyncInfo) {
      upsertTuLenhCat(congNoSyncInfo);
    }

    // Đồng bộ Supabase (nguồn sự thật) - thiếu bước này thì effect load-lại-từ-Supabase
    // khi mount trang sẽ ghi đè mất thay đổi công đoạn vừa lưu (chỉ có ở localStorage).
    if (newPhanCong) {
      broadcastLenhCatChanged();
      (async () => {
        try {
          const { supabase } = await import("@/lib/supabase/client");
          if (supabase) {
            const { error } = await supabase.from("lenh_cat").update({ phan_cong: newPhanCong }).eq("id", lenhId);
            if (error) {
              console.error("[LenhCat] Đồng bộ phan_cong lên Supabase thất bại:", error);
              toast.error(`Chưa đồng bộ được khâu của ${lenhId} lên máy chủ: ${error.message}`);
            }
          }
        } catch (e: any) {
          console.error("[LenhCat] Đồng bộ phan_cong lên Supabase lỗi:", e);
          toast.error(`Lỗi mạng khi đồng bộ ${lenhId} lên Supabase.`);
        }
      })();
    }
  }, [upsertTuLenhCat, broadcastLenhCatChanged]);

  const reset = useCallback(() => {
    try {
      localStorage.removeItem(HIDDEN_STORAGE_KEY);
      localStorage.removeItem(DELETED_STORAGE_KEY);
    } catch {}
    setDsLenhCat(prev => { prev.forEach(lc => { if (isSupabaseEnabled) supabaseDelete("lenh_cat", lc.id); }); return []; }); localStorage.setItem(STORAGE_KEY, JSON.stringify([]));
    setDsMauCongDoan(DEFAULT_MAU_CONG_DOAN); localStorage.setItem(STORAGE_KEY_MCD, JSON.stringify(DEFAULT_MAU_CONG_DOAN));
  }, []);


  // Chỉ render khi cả localStorage và Supabase đều đã sẵn sàng
  if (!isLoaded || !isSupabaseDone) return null;

  return (
    <LenhCatContext.Provider value={{ dsLenhCat, themLenhCat, suaLenhCat, xoaLenhCat, anNhieuLenhCat, xoaNhieuLenhCat, dsMauCongDoan, themMauCongDoan, xoaMauCongDoan, dsMauChiPhi, themMauChiPhi, xoaMauChiPhi, capNhatTrangThai, capNhatCongDoan, reset, loading }}>
      {children}
    </LenhCatContext.Provider>
  );
}

export function useLenhCat() {
  const ctx = useContext(LenhCatContext);
  useSession();
  if (!ctx) throw new Error("useLenhCat must be used within LenhCatProvider");
  if (LOCAL_ACCOUNT_MODE) {
    const account = localActiveAccount();
    const getOrder = (id: string) => {
      const order = ctx.dsLenhCat.find(item => item.id === id);
      if (!order || !canAccessProductionOrder(localActiveAccount(), order, can)) throw new Error("Lệnh không thuộc phạm vi được giao");
      return order;
    };
    return {
      ...ctx,
      dsLenhCat: ctx.dsLenhCat.filter(order => canAccessProductionOrder(account, order, can)),
      themLenhCat: async (...args: Parameters<typeof ctx.themLenhCat>) => {
        if (!hasAccountPermission(localActiveAccount(), "lenh-cat", "create", can)) throw new Error("Không có quyền tạo lệnh");
        return ctx.themLenhCat(...args);
      },
      suaLenhCat: async (...args: Parameters<typeof ctx.suaLenhCat>) => {
        assertLocalProductionPatch(getOrder(args[0]), args[1]);
        return ctx.suaLenhCat(...args);
      },
      xoaLenhCat: async (...args: Parameters<typeof ctx.xoaLenhCat>) => {
        if (!canManageLocalOrder(getOrder(args[0])) || !hasAccountPermission(localActiveAccount(), "lenh-cat", "delete", can)) throw new Error("Không có quyền xóa lệnh");
        return ctx.xoaLenhCat(...args);
      },
      anNhieuLenhCat: async (ids: string[], an: boolean, u: AppUser) => {
        for (const id of ids) {
          if (!canManageLocalOrder(getOrder(id))) throw new Error("Không có quyền ẩn/hiện lệnh");
        }
        return ctx.anNhieuLenhCat(ids, an, u);
      },
      xoaNhieuLenhCat: async (ids: string[], u: AppUser) => {
        if (!hasAccountPermission(localActiveAccount(), "lenh-cat", "delete", can)) throw new Error("Không có quyền xóa lệnh");
        for (const id of ids) {
          if (!canManageLocalOrder(getOrder(id))) throw new Error("Không có quyền xóa lệnh");
        }
        return ctx.xoaNhieuLenhCat(ids, u);
      },
      capNhatCongDoan: (...args: Parameters<typeof ctx.capNhatCongDoan>) => {
        const stage = getOrder(args[0]).phanCong.find(item => item.id === args[1]);
        if (!stage || !canAccessStage(localActiveAccount(), stage, "edit", can)) throw new Error("Không có quyền cập nhật công đoạn được giao");
        return ctx.capNhatCongDoan(...args);
      },
      capNhatTrangThai: (...args: Parameters<typeof ctx.capNhatTrangThai>) => {
        const order = getOrder(args[0]);
        const cutting = order.phanCong.find(stage => stage.id === "cat");
        if (!canManageLocalOrder(order) && !(args[1] === "DangCat" && cutting && canAccessStage(localActiveAccount(), cutting, "edit", can))) throw new Error("Không có quyền chuyển trạng thái lệnh");
        return ctx.capNhatTrangThai(...args);
      },
      reset: () => { if (!localActiveAccount()?.roles.includes("admin")) throw new Error("Chỉ quản trị viên được đặt lại dữ liệu"); return ctx.reset(); },
    };
  }
  return ctx;
}
