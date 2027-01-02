
// ============ LENH CAT STORE (Giai đoạn 3 - Nâng cấp) ============
// Quản lý Lệnh Cắt mới tạo (CuttingOrder)
// Lưu localStorage `mimin_lenh_cat_v2` + sync Supabase
// Auto-generate ID theo format LC-2026-XXXX
// CRUD: themLenhCat, suaLenhCat, xoaLenhCat
// 2026-08-03: Thêm sync Supabase (sếp Sang bật lại schema)

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { logWorkflow } from "../audit-log";
import { safeSet } from "@/lib/safe-storage";
import {
  supabaseUpsert,
  supabaseDelete,
  supabaseFetchAll,
  isSupabaseEnabled,
  enqueueSupabaseRead,
  shouldSkipBackgroundSync,
  markSupabaseFailure,
  recordSupabaseSuccess,
} from "@/lib/supabase/client";
import { useSession, type AppUser } from "@/components/session-provider";
import type { RecordAssignment } from "./account-access";
import { LOCAL_ACCOUNT_MODE } from "../local-account-mode";
import { localActiveAccount } from "../local-account-store";
import { canAccessProductionOrder, canAccessStage, hasAccountPermission } from "../account-access";
import { can } from "../permissions";
import { assertLocalProductionPatch, canManageLocalOrder } from "../local-record-access";
import { usePhanCong } from "./cong-no-store";
import {
  STANDARD_MAU_CONG_DOAN,
  STANDARD_MAU_CONG_DOAN_IDS,
  ensureCompleteMauCongDoan,
} from "../mau-cong-doan-defaults";
import {
  applyHiddenOverrideToOrder,
  computeRemainingDeletedIds,
  computeRemainingHiddenMap,
  mergeLocalOrdersWithDefaults,
  mergeRemoteOrdersWithDefaults,
  prependCreatedOrder,
} from "./lenh-cat-visibility";
import {
  applyRealtimeDeleteLenhCat,
  applyRealtimeInsertOrUpdateLenhCat,
  isInternalConfigDocId,
  LENH_CAT_VISIBILITY_DOC_ID,
  mergeAuthoritativeBangCogs,
  normalizeCachedLenhCatList,
  normalizeRemoteDummyVisibility,
  pickOptionalFiniteNumber,
  planBangCogsHydrationBatches,
  preserveMediaOnLightOrder,
  serializeCompactLenhCatCache,
} from "./lenh-cat-sync-utils";
import { prepareRestoredLenhCat } from "./lenh-cat-restore";
import { buildCompletedOrderSyncPatch, buildReopenedOrderPatch } from "../lenh-cat-complete";
import { resolveConsistentLenhCatStatus } from "../lenh-cat-list-helpers";

export type LoaiSP = "AoTru" | "AoCoTron" | "BoTru" | "BoCoTron" | "AoPolo" | "Quan" | "PhuKien";
export type LoaiLenh = "HangNha" | "HangDat";
export type ThuongHieuLenhCat = "ManPJ" | "Polomimin";
export type CoCheManPJ = "tinh-ho-khong-chi" | "chi-ho-thu-lai";

export const CO_CHE_MAN_PJ_LABELS: Record<CoCheManPJ, string> = {
  "tinh-ho-khong-chi": "Man PJ tự chi trả toàn bộ Chi phí sản xuất (Polo chỉ thu phí ERP)",
  "chi-ho-thu-lai": "Polomimin ứng trước toàn bộ Chi phí sản xuất (Thu lại từ Man PJ)",
};

export const THUONG_HIEU_LABELS: Record<ThuongHieuLenhCat, string> = {
  ManPJ: "Man PJ",
  Polomimin: "Polomimin",
};

export const LOAI_SP_LABELS: Record<LoaiSP, string> = {
  "AoTru": "Áo Trụ",
  "AoCoTron": "Áo Cổ Tròn",
  "BoTru": "Bộ Trụ",
  "BoCoTron": "Bộ Cổ Tròn",
  "AoPolo": "Áo Polo",
  "Quan": "Quần",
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
  if (checkStr.includes("quần") || checkStr.includes("quan")) return "Quan";
  if (checkStr.includes("phụ kiện") || checkStr.includes("phu kien")) return "PhuKien";
  if (checkStr.includes("áo thun") || checkStr.includes("áo") || checkStr.includes("ao")) return "AoCoTron";
  return "BoTru";
}

export function isBoProduct(loai?: string): boolean {
  if (!loai) return false;
  const s = loai.toLowerCase();
  return s.includes("bo") || s.includes("bộ");
}

export function isQuanOnlyProduct(loai?: string): boolean {
  if (!loai) return false;
  const s = loai.toLowerCase();
  return s === "quan" || s === "quần" || (s.includes("quan") && !s.includes("bo") && !s.includes("bộ"));
}

export const BANG_CHI_PHI_CO_DINH: Record<LoaiSP, ChiPhiCoDinh> = {
  "BoTru": { "EPKEOTRU": 300, "EPNHAN": 300, "BAOBI_GIAY": 700, "THEBAI": 700, "DAYKEO": 1400, "THUNQUAN": 1500 },
  "AoTru": { "EPKEOTRU": 300, "EPNHAN": 300, "BAOBI_GIAY": 700, "THEBAI": 700, "DAYKEO": 0, "THUNQUAN": 0 },
  "BoCoTron": { "EPKEOTRU": 0, "EPNHAN": 300, "BAOBI_GIAY": 700, "THEBAI": 700, "DAYKEO": 1400, "THUNQUAN": 1500 },
  "AoCoTron": { "EPKEOTRU": 0, "EPNHAN": 300, "BAOBI_GIAY": 700, "THEBAI": 700, "DAYKEO": 0, "THUNQUAN": 0 },
  "AoPolo": { "EPKEOTRU": 300, "EPNHAN": 300, "BAOBI_GIAY": 700, "THEBAI": 700, "DAYKEO": 0, "THUNQUAN": 0 },
  "Quan": { "EPKEOTRU": 0, "EPNHAN": 300, "BAOBI_GIAY": 700, "THEBAI": 700, "DAYKEO": 1400, "THUNQUAN": 1500 },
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

export type BoCoSocSpec = {
  coSoc: boolean;
  kieuBo: "Bo cổ sọc" | "Bo cổ + Bo tay sọc" | "Bo trơn";
  mauNen: string;
  soSoc: string;
  mauSoc: string;
  mauNenHex?: string;
  mauSocHex?: string;
  tuDongNhanDien?: boolean;
  ghiChuDet?: string;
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
  // Màu phối riêng cho QUẦN (hàng Bộ) - không set thì dùng chung mauPhoi ở trên.
  mauPhoiQuan?: string[];

  // Bo cổ tự động chọn theo màu (Áo trụ/Bộ trụ) - "ao" = theo màu áo chính,
  // "phoiAo" = theo màu phối áo, "quan"/"phoiQuan" = theo màu quần (hàng Bộ),
  // "boSoc" = Bo cổ sọc nhận diện từ ảnh áo hoặc nhập tay.
  // Không set = không tự động (nhập tay vật tư như cũ).
  boCoTheoMau?: "ao" | "phoiAo" | "quan" | "phoiQuan" | "boSoc";

  // Quy cách Bo cổ sọc (Áo trụ / Bộ trụ) - tự nhận diện từ ảnh mẫu áo hoặc chỉnh tay
  // để tiến hành đặt bên NCC bo cổ chính xác màu nền & màu sọc.
  boCoSoc?: BoCoSocSpec;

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
  // Vật tư thuộc Áo, Quần, hay Đóng gói & Chung (không set = dùng chung dữ liệu cũ)
  apDungCho?: "ao" | "quan" | "chung";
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

  // Số kg vải ĐÃ TRỪ khỏi kho của lệnh này, theo từng mã vải: { "VAI-01": 62.24 }.
  // Chỉ ghi khi lệnh "Lưu & chuyển khâu". Dùng để lần lưu sau chỉ xử lý phần CHÊNH
  // LỆCH (xuất thêm / hoàn lại), tránh trừ kho 2 lần khi sửa & lưu lại lệnh cũ.
  khoDaTru?: Record<string, number>;

  // Số lượng phụ liệu ĐÃ TRỪ khỏi Kho phụ liệu của lệnh này, theo từng SKU: { "PL-110": 750 }.
  // Chỉ ghi khi lệnh "Hoàn tất lệnh" (DaTao) hoặc "Lưu & chuyển khâu" (ChuyenTiep).
  // Lần sửa sau chỉ xử lý phần CHÊNH LỆCH, tránh trừ đúp và hoàn lại nếu giảm SL.
  phuLieuDaTru?: Record<string, number>;

  // Đánh dấu lệnh từng hoàn thành và được mở lại sang Đang làm để không cộng/trừ tồn kho lần 2.
  vatTuDaChotTruocDo?: boolean;
};

export type LenhCat = RecordAssignment & {
  id: string; // Tự sinh VD: LC-2026-0001
  loaiLenh: LoaiLenh;
  thuongHieu?: ThuongHieuLenhCat;
  /** Phí vận hành ERP thu từ Man PJ trên mỗi SP (VND/SP) khi `thuongHieu === "ManPJ"` */
  donGiaPhiERP?: number;
  /** Cơ chế hạch toán NVL & công nợ gia công cho lô Man PJ */
  coCheManPJ?: CoCheManPJ;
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

const DEFAULT_MAU_CONG_DOAN: MauCongDoanItem[] = STANDARD_MAU_CONG_DOAN;

const DEFAULT_MAU_CHI_PHI: MauChiPhiItem[] = [];

const STORAGE_KEY_MCD = "mimin_mau_cong_doan";
const STORAGE_KEY_MCD_DELETED = "mimin_mau_cong_doan_deleted_v2";
const STORAGE_KEY_MCD_CUSTOMIZED = "mimin_mau_cong_doan_customized_v1";
const MCD_VISIBILITY_DOC_ID = "__mau_cong_doan_visibility_v1__";
const STORAGE_KEY_MCP = "mimin_mau_chi_phi";

function readIdListFromStorage(storageKey: string): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(storageKey);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.map((id) => String(id || "").trim()).filter(Boolean) : [];
  } catch {
    return [];
  }
}

function writeIdListToStorage(storageKey: string, ids: Iterable<string>): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(storageKey, JSON.stringify(Array.from(new Set(ids)).filter(Boolean)));
  } catch {}
}

function readDeletedMcdIds(): string[] {
  return readIdListFromStorage(STORAGE_KEY_MCD_DELETED);
}

function addDeletedMcdId(id: string): void {
  const clean = String(id || "").trim();
  if (!clean) return;
  writeIdListToStorage(STORAGE_KEY_MCD_DELETED, [...readDeletedMcdIds(), clean]);
}

function removeDeletedMcdId(id: string): void {
  const clean = String(id || "").trim();
  if (!clean) return;
  writeIdListToStorage(
    STORAGE_KEY_MCD_DELETED,
    readDeletedMcdIds().filter((x) => x !== clean)
  );
}

function readCustomizedMcdIds(): string[] {
  return readIdListFromStorage(STORAGE_KEY_MCD_CUSTOMIZED);
}

function addCustomizedMcdId(id: string): void {
  const clean = String(id || "").trim();
  if (!clean) return;
  writeIdListToStorage(STORAGE_KEY_MCD_CUSTOMIZED, [...readCustomizedMcdIds(), clean]);
}
const STORAGE_KEY = "mimin_lenh_cat_v4";
const DELETED_STORAGE_KEY = "mimin_lenh_cat_deleted_v4";
const HIDDEN_STORAGE_KEY = "mimin_lenh_cat_hidden_v4";
const DUMMY_HIDDEN_MIGRATION_KEY = "mimin_lenh_cat_dummy_hidden_v2";

function needsDummyHiddenMigration(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return localStorage.getItem(DUMMY_HIDDEN_MIGRATION_KEY) !== "1";
  } catch {
    return false;
  }
}

function markDummyHiddenMigrated(): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(DUMMY_HIDDEN_MIGRATION_KEY, "1");
  } catch {}
}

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

function saveDeletedLenhCatIds(ids: string[]): void {
  if (typeof window === "undefined") return;
  try {
    if (ids.length === 0) localStorage.removeItem(DELETED_STORAGE_KEY);
    else localStorage.setItem(DELETED_STORAGE_KEY, JSON.stringify(ids));
  } catch {}
}

function addDeletedLenhCatIds(ids: string[]): Set<string> {
  const current = loadDeletedLenhCatIds();
  ids.forEach((id) => { if (id) current.add(id); });
  saveDeletedLenhCatIds(Array.from(current));
  return current;
}

function removeDeletedLenhCatIds(ids: string[]): Set<string> {
  const current = loadDeletedLenhCatIds();
  let changed = false;
  ids.forEach((id) => {
    if (id && current.delete(id)) changed = true;
  });
  if (changed) saveDeletedLenhCatIds(Array.from(current));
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

function saveHiddenLenhCatMap(map: Record<string, boolean>): void {
  if (typeof window === "undefined") return;
  try {
    if (Object.keys(map).length === 0) localStorage.removeItem(HIDDEN_STORAGE_KEY);
    else localStorage.setItem(HIDDEN_STORAGE_KEY, JSON.stringify(map));
  } catch {}
}

function updateHiddenLenhCatMap(ids: string[], an: boolean | null): Record<string, boolean> {
  const current = loadHiddenLenhCatMap();
  ids.forEach((id) => {
    if (!id) return;
    if (an === null) delete current[id];
    else current[id] = an;
  });
  saveHiddenLenhCatMap(current);
  return current;
}

function applyHiddenOverride(item: LenhCat, hiddenMap: Record<string, boolean>): LenhCat {
  return applyHiddenOverrideToOrder(item, hiddenMap);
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
  getOrderById: (id: string) => LenhCat | undefined;
  themLenhCat: (lenh: LenhCat, nguoiTao: AppUser) => Promise<LenhCat>;
  restoreLenhCat: (rawSnapshot: unknown, nguoiKhoiPhuc: AppUser) => Promise<LenhCat>;
  suaLenhCat: (id: string, lenh: Partial<LenhCat>, nguoiSua: AppUser) => Promise<void>;
  xoaLenhCat: (id: string, nguoiXoa: AppUser) => Promise<void>;
  anNhieuLenhCat: (ids: string[], an: boolean, nguoiThucHien: AppUser) => Promise<void>;
  xoaNhieuLenhCat: (ids: string[], nguoiXoa: AppUser) => Promise<void>;
  refreshLenhCat: () => Promise<void>;
  dsMauCongDoan: MauCongDoanItem[];
  themMauCongDoan: (mau: MauCongDoanItem) => void;
  xoaMauCongDoan: (id: string) => void;
  dsMauChiPhi: MauChiPhiItem[];
  themMauChiPhi: (mau: MauChiPhiItem) => void;
  xoaMauChiPhi: (id: string) => void;
  capNhatTrangThai: (id: string, tt: TrangThaiLenhCat, u: any) => Promise<void>;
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
    tongSLThucTe?: number;
    trangThai?: TrangThaiLenhCat;
  }) => Promise<boolean>;
  ensureLenhCatDetailLoaded: (id: string) => Promise<LenhCat | undefined>;
  isLenhCatDetailHydrated: (id: string) => boolean;
  reset: () => void;
  loading: boolean;
}

import defaultOrdersData from "./cutting-orders-m01-m15.json";

const LenhCatContext = createContext<LenhCatStore | null>(null);

// 70 lệnh cắt mẫu mặc định nằm trong mục Đã ẩn để không trồi lên/tụt xuống ở tab Tất cả.
const DUMMY_DATA: LenhCat[] = (defaultOrdersData as unknown as LenhCat[]).map((item) => ({
  ...item,
  daAn: true,
}));
const DUMMY_DATA_MAP = new Map(DUMMY_DATA.map((item) => [item.id, item]));
const DUMMY_ORDER_IDS = new Set(DUMMY_DATA.map((item) => item.id));

function saveLenhCatCache(items: LenhCat[]): void {
  if (typeof window === "undefined") return;
  const serialized = serializeCompactLenhCatCache(items, DUMMY_ORDER_IDS);
  import("@/lib/safe-storage").then(({ safeSet }) => safeSet(STORAGE_KEY, serialized));
}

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

function buildTaiLieuSanXuatPayload(
  patch: Partial<LenhCat>,
  fallback?: Partial<LenhCat>,
  existingTaiLieu: Record<string, any> = {}
): Record<string, unknown> {
  const pick = <K extends keyof LenhCat>(key: K) =>
    patch[key] !== undefined ? patch[key] : (fallback?.[key] ?? existingTaiLieu[key as string]);
  return {
    loaiSoDoPhoi: pick("loaiSoDoPhoi"),
    daiSoDoAo: pick("daiSoDoAo"),
    soDoAo: pick("soDoAo"),
    daiSoDoQuan: pick("daiSoDoQuan"),
    soDoQuan: pick("soDoQuan"),
    soDoChinh: pick("soDoChinh"),
    pdfSoDoChinh: pick("pdfSoDoChinh"),
    khoSoDoChinh: pick("khoSoDoChinh"),
    daiSoDoChinh: pick("daiSoDoChinh"),
    soDoPhoi: pick("soDoPhoi"),
    pdfSoDoPhoi: pick("pdfSoDoPhoi"),
    khoSoDoPhoi: pick("khoSoDoPhoi"),
    daiSoDoPhoi: pick("daiSoDoPhoi"),
    ghiChuSoDoChinh: pick("ghiChuSoDoChinh"),
    ghiChuSoDoPhoi: pick("ghiChuSoDoPhoi"),
    daCoSoDo: Boolean(pick("daCoSoDo") ?? false),
    hinhMauInTheu: pick("hinhMauInTheu"),
    fileGocInTheu: pick("fileGocInTheu"),
    ghiChuInTheu: pick("ghiChuInTheu"),
    ghiChuKyThuat: pick("ghiChuKyThuat"),
    phuTrachSoDo: pick("phuTrachSoDo"),
    thuongHieu: pick("thuongHieu"),
    donGiaPhiERP: pick("donGiaPhiERP"),
    coCheManPJ: pick("coCheManPJ"),
    daAn: Boolean(pick("daAn") ?? false),
  };
}

function buildLenhCatInsertRow(
  id: string,
  lenh: LenhCat,
  cogsWithDocs: BangCOGS,
  dateStr: string,
  normalizedHanHT: string
): Record<string, unknown> {
  return {
    id,
    loai_lenh: lenh.loaiLenh,
    khach_hang: lenh.khachHang,
    loai_sp: lenh.loaiSP,
    ma_sp: lenh.maSP,
    ten_sp: lenh.tenSP,
    tong_sl: lenh.tongSL,
    tong_sl_thuc_te: lenh.tongSLThucTe,
    han_hoan_thanh: normalizedHanHT || null,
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
    ngay_tao: dateStr || null,
    nguoi_tao: lenh.nguoiTao,
  };
}

/**
 * Cập nhật một phần cột của lệnh cắt trên Supabase; nếu lệnh thuộc nhóm mặc định/offline
 * chưa từng có dòng trên bảng `lenh_cat` thì tự insert đầy đủ để không báo lỗi nhầm RLS.
 */
async function updateOrInsertLenhCatRow(params: {
  supabase: any;
  id: string;
  updatePayload: Record<string, unknown>;
  fallbackOrder?: LenhCat;
  overrideCogs?: BangCOGS;
  patchTaiLieu?: Partial<LenhCat>;
}): Promise<{ ok: boolean; inserted: boolean; reason?: string }> {
  const { supabase, id, updatePayload, fallbackOrder, overrideCogs, patchTaiLieu } = params;
  const { data: updatedRows, error } = await supabase
    .from("lenh_cat")
    .update(updatePayload)
    .eq("id", id)
    .select("id");

  if (error) {
    return { ok: false, inserted: false, reason: error.message };
  }
  if (Array.isArray(updatedRows) && updatedRows.length > 0) {
    return { ok: true, inserted: false };
  }

  const { data: remoteExists, error: existsErr } = await supabase
    .from("lenh_cat")
    .select("id")
    .eq("id", id)
    .maybeSingle();

  if (existsErr) {
    return { ok: false, inserted: false, reason: existsErr.message };
  }

  if (!remoteExists && fallbackOrder) {
    const insertDate =
      normalizeDateStr(fallbackOrder.ngayTao || fallbackOrder.ngayBatDau) ||
      new Date().toISOString().slice(0, 10);
    const insertHanHT = normalizeDateStr(fallbackOrder.hanHoanThanh);
    const baseCogs = (overrideCogs ?? fallbackOrder.bangCOGS ?? {}) as Record<string, any>;
    const insertCogs = (
      overrideCogs
        ? overrideCogs
        : {
            ...baseCogs,
            taiLieuSanXuat: buildTaiLieuSanXuatPayload(
              patchTaiLieu || fallbackOrder,
              fallbackOrder,
              (baseCogs.taiLieuSanXuat || {}) as Record<string, any>
            ),
          }
    ) as BangCOGS;
    const { error: insErr } = await supabase
      .from("lenh_cat")
      .insert(buildLenhCatInsertRow(id, fallbackOrder, insertCogs, insertDate, insertHanHT));
    if (insErr) {
      return { ok: false, inserted: false, reason: insErr.message };
    }
    return { ok: true, inserted: true };
  }

  return {
    ok: false,
    inserted: false,
    reason: "Không có quyền cập nhật hoặc không tìm thấy lệnh trên Supabase (RLS).",
  };
}

const LENH_CAT_LIGHT_SELECT = [
  "id",
  "loai_lenh",
  "khach_hang",
  "loai_sp",
  "ma_sp",
  "ten_sp",
  "tong_sl",
  "tong_sl_thuc_te",
  "han_hoan_thanh",
  "ti_le_size",
  "phu_trach_cat",
  "phu_trach_sx",
  "trang_thai",
  "phien_ban_dinh_muc",
  "ngay_tao",
  "nguoi_tao",
  "ghi_chu",
  "ds_mau",
  "ds_phu_lieu",
  "phan_cong",
  "chi_phi_co_dinh",
  "mau_cong_doan",
  "mau_chi_phi",
  "created_at",
  "updated_at",
  "bc_tong_vai:bang_cogs->tongTienVai",
  "bc_tong_pl:bang_cogs->tongTienPhuLieu",
  "bc_gc_1sp:bang_cogs->giaCong1SP",
  "bc_cp_cd:bang_cogs->tongChiPhiCoDinh",
  "bc_gv_bq:bang_cogs->giaVonBinhQuan",
  "bc_gv_1sp:bang_cogs->giaVon1SP",
  "bc_tong_gv:bang_cogs->tongGiaVon",
  "bc_kho_tru:bang_cogs->khoDaTru",
  "bc_pl_tru:bang_cogs->phuLieuDaTru",
  "bc_dp:bang_cogs->dieuPhoi",
  "bc_tl_loai:bang_cogs->taiLieuSanXuat->loaiSoDoPhoi",
  "bc_tl_daiao:bang_cogs->taiLieuSanXuat->daiSoDoAo",
  "bc_tl_daiquan:bang_cogs->taiLieuSanXuat->daiSoDoQuan",
  "bc_tl_khochinh:bang_cogs->taiLieuSanXuat->khoSoDoChinh",
  "bc_tl_daichinh:bang_cogs->taiLieuSanXuat->daiSoDoChinh",
  "bc_tl_khophoi:bang_cogs->taiLieuSanXuat->khoSoDoPhoi",
  "bc_tl_daiphoi:bang_cogs->taiLieuSanXuat->daiSoDoPhoi",
  "bc_tl_gcchinh:bang_cogs->taiLieuSanXuat->ghiChuSoDoChinh",
  "bc_tl_gcphoi:bang_cogs->taiLieuSanXuat->ghiChuSoDoPhoi",
  "bc_tl_dacod:bang_cogs->taiLieuSanXuat->daCoSoDo",
  "bc_tl_gcint:bang_cogs->taiLieuSanXuat->ghiChuInTheu",
  "bc_tl_gckt:bang_cogs->taiLieuSanXuat->ghiChuKyThuat",
  "bc_tl_ptsd:bang_cogs->taiLieuSanXuat->phuTrachSoDo",
  "bc_tl_th:bang_cogs->taiLieuSanXuat->thuongHieu",
  "bc_tl_erp:bang_cogs->taiLieuSanXuat->donGiaPhiERP",
  "bc_tl_manpj:bang_cogs->taiLieuSanXuat->coCheManPJ",
  "bc_tl_daan:bang_cogs->taiLieuSanXuat->daAn",
  "bc_tl_slao:bang_cogs->taiLieuSanXuat->tongSLThucTeAo",
  "bc_tl_slquan:bang_cogs->taiLieuSanXuat->tongSLThucTeQuan",
].join(",");

function buildBangCogsFromLightRow(
  item: Record<string, any>,
  cachedFullBangCogs?: Record<string, any> | null
): Record<string, any> {
  if (item.bang_cogs || item.bangCogs || item.bangCOGS) {
    return item.bang_cogs || item.bangCogs || item.bangCOGS;
  }
  const cachedTl = (cachedFullBangCogs?.taiLieuSanXuat || {}) as Record<string, any>;
  return {
    ...(cachedFullBangCogs || {}),
    ...(item.bc_tong_vai !== null && item.bc_tong_vai !== undefined ? { tongTienVai: Number(item.bc_tong_vai) || 0 } : {}),
    ...(item.bc_tong_pl !== null && item.bc_tong_pl !== undefined ? { tongTienPhuLieu: Number(item.bc_tong_pl) || 0 } : {}),
    ...(item.bc_gc_1sp !== null && item.bc_gc_1sp !== undefined ? { giaCong1SP: Number(item.bc_gc_1sp) || 0 } : {}),
    ...(item.bc_cp_cd !== null && item.bc_cp_cd !== undefined ? { tongChiPhiCoDinh: Number(item.bc_cp_cd) || 0 } : {}),
    ...(item.bc_gv_bq !== null && item.bc_gv_bq !== undefined ? { giaVonBinhQuan: Number(item.bc_gv_bq) || 0 } : {}),
    ...(item.bc_gv_1sp !== null && item.bc_gv_1sp !== undefined ? { giaVon1SP: Number(item.bc_gv_1sp) || 0 } : {}),
    ...(item.bc_tong_gv !== null && item.bc_tong_gv !== undefined ? { tongGiaVon: Number(item.bc_tong_gv) || 0 } : {}),
    ...(item.bc_kho_tru !== null && item.bc_kho_tru !== undefined ? { khoDaTru: item.bc_kho_tru } : {}),
    ...(item.bc_pl_tru !== null && item.bc_pl_tru !== undefined ? { phuLieuDaTru: item.bc_pl_tru } : {}),
    ...(item.bc_dp !== null && item.bc_dp !== undefined ? { dieuPhoi: item.bc_dp } : {}),
    taiLieuSanXuat: {
      ...cachedTl,
      ...(item.bc_tl_loai !== null && item.bc_tl_loai !== undefined ? { loaiSoDoPhoi: item.bc_tl_loai } : {}),
      ...(item.bc_tl_daiao !== null && item.bc_tl_daiao !== undefined ? { daiSoDoAo: item.bc_tl_daiao } : {}),
      ...(item.bc_tl_daiquan !== null && item.bc_tl_daiquan !== undefined ? { daiSoDoQuan: item.bc_tl_daiquan } : {}),
      ...(item.bc_tl_khochinh !== null && item.bc_tl_khochinh !== undefined ? { khoSoDoChinh: item.bc_tl_khochinh } : {}),
      ...(item.bc_tl_daichinh !== null && item.bc_tl_daichinh !== undefined ? { daiSoDoChinh: item.bc_tl_daichinh } : {}),
      ...(item.bc_tl_khophoi !== null && item.bc_tl_khophoi !== undefined ? { khoSoDoPhoi: item.bc_tl_khophoi } : {}),
      ...(item.bc_tl_daiphoi !== null && item.bc_tl_daiphoi !== undefined ? { daiSoDoPhoi: item.bc_tl_daiphoi } : {}),
      ...(item.bc_tl_gcchinh !== null && item.bc_tl_gcchinh !== undefined ? { ghiChuSoDoChinh: item.bc_tl_gcchinh } : {}),
      ...(item.bc_tl_gcphoi !== null && item.bc_tl_gcphoi !== undefined ? { ghiChuSoDoPhoi: item.bc_tl_gcphoi } : {}),
      ...(item.bc_tl_dacod !== null && item.bc_tl_dacod !== undefined ? { daCoSoDo: Boolean(item.bc_tl_dacod) } : {}),
      ...(item.bc_tl_gcint !== null && item.bc_tl_gcint !== undefined ? { ghiChuInTheu: item.bc_tl_gcint } : {}),
      ...(item.bc_tl_gckt !== null && item.bc_tl_gckt !== undefined ? { ghiChuKyThuat: item.bc_tl_gckt } : {}),
      ...(item.bc_tl_ptsd !== null && item.bc_tl_ptsd !== undefined ? { phuTrachSoDo: item.bc_tl_ptsd } : {}),
      ...(item.bc_tl_th !== null && item.bc_tl_th !== undefined ? { thuongHieu: item.bc_tl_th } : {}),
      ...(item.bc_tl_erp !== null && item.bc_tl_erp !== undefined ? { donGiaPhiERP: Number(item.bc_tl_erp) } : {}),
      ...(item.bc_tl_manpj !== null && item.bc_tl_manpj !== undefined ? { coCheManPJ: item.bc_tl_manpj } : {}),
      ...(item.bc_tl_daan !== null && item.bc_tl_daan !== undefined ? { daAn: Boolean(item.bc_tl_daan) } : {}),
      ...(item.bc_tl_slao !== null && item.bc_tl_slao !== undefined ? { tongSLThucTeAo: Number(item.bc_tl_slao) } : {}),
      ...(item.bc_tl_slquan !== null && item.bc_tl_slquan !== undefined ? { tongSLThucTeQuan: Number(item.bc_tl_slquan) } : {}),
    },
  };
}

const mapLenhCatFromDB = (item: any, cachedFullBangCogs?: Record<string, any> | null): LenhCat => {
  const effectiveBangCogs = buildBangCogsFromLightRow(item, cachedFullBangCogs);
  const tl = effectiveBangCogs?.taiLieuSanXuat || {};
  const dateStr = normalizeDateStr(item.ngay_bat_dau || item.ngayBatDau || item.ngay_tao || item.ngayTao || item.created_at);
  const raw: LenhCat = {
    id: item.id,
    loaiLenh: item.loai_lenh || item.loaiLenh,
    thuongHieu: (item.thuong_hieu || item.thuongHieu || tl.thuongHieu || undefined) as ThuongHieuLenhCat | undefined,
    donGiaPhiERP:
      item.don_gia_phi_erp !== undefined
        ? Number(item.don_gia_phi_erp)
        : tl.donGiaPhiERP !== undefined
          ? Number(tl.donGiaPhiERP)
          : undefined,
    coCheManPJ: (item.co_che_man_pj || tl.coCheManPJ || undefined) as CoCheManPJ | undefined,
    khachHang: item.khach_hang || item.khachHang,
    loaiSP: item.loai_sp || item.loaiSP,
    maSP: item.ma_sp || item.maSp || item.maSP,
    tenSP: item.ten_sp || item.tenSp || item.tenSP,
    tongSL: pickOptionalFiniteNumber(item.tong_sl, item.tongSl, item.tongSL) ?? 0,
    tongSLThucTe: pickOptionalFiniteNumber(item.tong_sl_thuc_te, item.tongSlThucTe, item.tongSLThucTe),
    tongSLThucTeAo: pickOptionalFiniteNumber(item.tong_sl_thuc_te_ao, item.tongSlThucTeAo, item.tongSLThucTeAo, tl.tongSLThucTeAo),
    tongSLThucTeQuan: pickOptionalFiniteNumber(item.tong_sl_thuc_te_quan, item.tongSlThucTeQuan, item.tongSLThucTeQuan, tl.tongSLThucTeQuan),
    hanHoanThanh: normalizeDateStr(item.han_hoan_thanh || item.hanHoanThanh),
    tiLeSize: item.ti_le_size || item.tiLeSize,
    dsMau: item.ds_mau || item.dsMau || [],
    dsPhuLieu: item.ds_phu_lieu || item.dsPhuLieu || [],
    mauCongDoan: item.mau_cong_doan || item.mauCongDoan,
    phanCong: item.phan_cong || item.phanCong || [],
    mauChiPhi: item.mau_chi_phi || item.mauChiPhi,
    chiPhiCoDinh: item.chi_phi_co_dinh || item.chiPhiCoDinh || {},
    bangCOGS: effectiveBangCogs,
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
  raw.trangThai = resolveConsistentLenhCatStatus(raw);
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
  const { upsertTuLenhCat, dongBoToanBoCongNoTuLenhCat, reopenCongNoTuLenhCat } = usePhanCong();
  // Instant Load: nạp ngay từ local cache để render 0 giây
  const [dsLenhCat, setDsLenhCat] = useState<LenhCat[]>(() => {
    const deletedIds = loadDeletedLenhCatIds();
    const forceHideDefaults = needsDummyHiddenMigration();
    const hiddenMap = forceHideDefaults ? {} : loadHiddenLenhCatMap();
    let parsedStored: LenhCat[] | null = null;
    if (typeof window !== "undefined") {
      try {
        localStorage.removeItem("mimin_lenh_cat_v3");
        localStorage.removeItem("mimin_lenh_cat_v2");
        localStorage.removeItem("mimin_lenh_cat");
        const stored = localStorage.getItem(STORAGE_KEY);
        if (stored) {
          parsedStored = normalizeCachedLenhCatList(JSON.parse(stored));
        }
      } catch {}
    }
    return mergeLocalOrdersWithDefaults({
      stored: parsedStored,
      defaults: DUMMY_DATA,
      deletedIds,
      hiddenMap,
      forceHideDefaults,
      sanitize: sanitizeLenhCat,
      syncWithDefault: syncOrderWithDefault,
    });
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
  const [authRev, setAuthRev] = useState(0);
  const dsLenhCatRef = useRef<LenhCat[]>(dsLenhCat);
  const pendingHiddenRef = useRef<Map<string, boolean>>(new Map());
  const pendingDeleteRef = useRef<Set<string>>(new Set());
  const recentlyDeletedAtRef = useRef<Map<string, number>>(new Map());
  const pendingCreateRef = useRef<Set<string>>(new Set());
  const pendingWriteCountRef = useRef<Map<string, number>>(new Map());
  const perOrderWriteChainRef = useRef<Map<string, Promise<void>>>(new Map());
  const lastRemoteSyncAtRef = useRef(0);
  const fullCogsCacheRef = useRef<Map<string, { updatedAt: string; bangCogs: Record<string, any> }>>(new Map());
  const inFlightDetailRef = useRef<Map<string, Promise<LenhCat | undefined>>>(new Map());
  const hydrationRunIdRef = useRef(0);
  const clientInstanceIdRef = useRef<string>(
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `lc-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`
  );
  const realtimeChannelRef = useRef<any>(null);
  useEffect(() => {
    dsLenhCatRef.current = dsLenhCat;
  }, [dsLenhCat]);

  const broadcastLenhCatChanged = useCallback((action: string = "sync", id?: string) => {
    if (typeof window !== "undefined" && typeof BroadcastChannel !== "undefined") {
      try {
        const bc = new BroadcastChannel("mimin_lenh_cat_sync");
        bc.postMessage({ type: "sync", action, id, senderId: clientInstanceIdRef.current, ts: Date.now() });
        bc.close();
      } catch {}
    }
    const rtChannel = realtimeChannelRef.current;
    if (rtChannel && typeof rtChannel.send === "function") {
      try {
        void rtChannel.send({
          type: "broadcast",
          event: "lenh_cat_sync",
          payload: { action, id, senderId: clientInstanceIdRef.current, ts: Date.now() },
        });
      } catch {}
    }
  }, []);

  const syncDummyVisibilityToSupabase = useCallback(async (patchHidden?: Record<string, boolean | null>, patchDeletedIds?: string[]) => {
    if (LOCAL_ACCOUNT_MODE || !isSupabaseEnabled) return;
    try {
      const { supabase } = await import("@/lib/supabase/client");
      if (!supabase) return;
      const { data: existingDoc } = await supabase
        .from("mau_chi_phi")
        .select("chi_phi")
        .eq("id", LENH_CAT_VISIBILITY_DOC_ID)
        .maybeSingle();
      const current = normalizeRemoteDummyVisibility(existingDoc?.chi_phi);
      const nextHidden = { ...current.hiddenMap };
      if (patchHidden) {
        for (const [k, v] of Object.entries(patchHidden)) {
          if (!DUMMY_ORDER_IDS.has(k)) continue;
          if (v === null) delete nextHidden[k];
          else nextHidden[k] = v;
        }
      }
      const nextDeletedSet = new Set(current.deletedIds.filter((x) => DUMMY_ORDER_IDS.has(x)));
      if (patchDeletedIds) {
        for (const id of patchDeletedIds) {
          if (DUMMY_ORDER_IDS.has(id)) nextDeletedSet.add(id);
        }
      }
      await supabase.from("mau_chi_phi").upsert(
        {
          id: LENH_CAT_VISIBILITY_DOC_ID,
          ten: "Lenh Cat Dummy Visibility",
          chi_phi: {
            hiddenMap: nextHidden,
            deletedIds: Array.from(nextDeletedSet),
          },
        },
        { onConflict: "id" }
      );
    } catch {}
  }, []);

  // Nạp lại cache local nếu lúc SSR chưa đọc được (chỉ dùng làm cache hiển thị tức thì trước khi Supabase trả về)
  useEffect(() => {
    try {
      localStorage.removeItem("mimin_lenh_cat_v3");
      localStorage.removeItem("mimin_lenh_cat_v2");
      localStorage.removeItem("mimin_lenh_cat");
      const deletedIds = loadDeletedLenhCatIds();
      const forceHideDefaults = needsDummyHiddenMigration();
      let hiddenMap = loadHiddenLenhCatMap();
      if (forceHideDefaults) {
        const cleanedHidden: Record<string, boolean> = {};
        for (const [id, val] of Object.entries(hiddenMap)) {
          if (!DUMMY_ORDER_IDS.has(id)) cleanedHidden[id] = val;
        }
        hiddenMap = cleanedHidden;
        saveHiddenLenhCatMap(hiddenMap);
      }

      let parsedStored: LenhCat[] | null = null;
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) {
        parsedStored = normalizeCachedLenhCatList(JSON.parse(stored));
      }

      const fullMerged = mergeLocalOrdersWithDefaults({
        stored: parsedStored,
        defaults: DUMMY_DATA,
        deletedIds,
        hiddenMap,
        forceHideDefaults,
        sanitize: sanitizeLenhCat,
        syncWithDefault: syncOrderWithDefault,
      });

      if (forceHideDefaults) {
        markDummyHiddenMigrated();
      }
      dsLenhCatRef.current = fullMerged;
      setDsLenhCat(fullMerged);
      saveLenhCatCache(fullMerged);
      setLoading(false);
    } catch {}
  }, []);

  // Luôn đồng bộ dữ liệu Lệnh cắt xuống localStorage cache để lần sau mở trang có ngay
  useEffect(() => {
    if (isLoaded) {
      saveLenhCatCache(dsLenhCat);
    }
  }, [dsLenhCat, isLoaded]);

  // Fetch chuẩn từ Supabase (Single Source of Truth cho tất cả user & trình duyệt)
  const fetchAndSyncFromSupabase = useCallback(async (force = false) => {
    if (LOCAL_ACCOUNT_MODE) {
      setLoading(false);
      setIsSupabaseDone(true);
      return;
    }
    if (!force && shouldSkipBackgroundSync()) {
      setLoading(false);
      return;
    }
    const now = Date.now();
    if (!force && now - lastRemoteSyncAtRef.current < 8_000) return;
    lastRemoteSyncAtRef.current = now;

    const fetchStartedAt = Date.now();
    try {
      const { supabase } = await import("@/lib/supabase/client");
      if (!supabase) return;
      const [lcResult, visResult] = await enqueueSupabaseRead(async () => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 15_000);
        try {
          const out = await Promise.all([
            supabase
              .from("lenh_cat")
              .select(LENH_CAT_LIGHT_SELECT)
              .order("created_at", { ascending: false })
              .abortSignal(controller.signal),
            supabase
              .from("mau_chi_phi")
              .select("chi_phi")
              .eq("id", LENH_CAT_VISIBILITY_DOC_ID)
              .abortSignal(controller.signal)
              .maybeSingle(),
          ]);
          if (!out[0].error) recordSupabaseSuccess();
          return out;
        } catch (err) {
          markSupabaseFailure();
          throw err;
        } finally {
          clearTimeout(timer);
        }
      });
      if (lcResult.error) throw lcResult.error;

      if (lcResult.data) {
        const localById = new Map(dsLenhCatRef.current.map((item) => [item.id, item]));
        const mapped = lcResult.data.map((row: any) => {
          const cached = fullCogsCacheRef.current.get(row.id);
          const remoteUpdatedAt = String(row.updated_at || "");
          if (cached && remoteUpdatedAt && cached.updatedAt !== remoteUpdatedAt) {
            fullCogsCacheRef.current.delete(row.id);
          }
          const validCachedCogs =
            cached && (!remoteUpdatedAt || cached.updatedAt === remoteUpdatedAt)
              ? cached.bangCogs
              : null;
          const mappedOrder = mapLenhCatFromDB(row, validCachedCogs);
          return validCachedCogs
            ? mappedOrder
            : preserveMediaOnLightOrder(mappedOrder, localById.get(row.id));
        });
        const remoteIds = new Set(mapped.map((item) => item.id));
        const inFlightHides = pendingHiddenRef.current;
        const inFlightDeletes = new Set(pendingDeleteRef.current);
        for (const [deletedId, deletedAt] of recentlyDeletedAtRef.current) {
          if (deletedAt >= fetchStartedAt || fetchStartedAt - deletedAt < 15_000) {
            inFlightDeletes.add(deletedId);
          } else {
            recentlyDeletedAtRef.current.delete(deletedId);
          }
        }
        const inFlightCreates = pendingCreateRef.current;
        for (const remoteId of remoteIds) {
          inFlightCreates.delete(remoteId);
        }

        const remoteVis = normalizeRemoteDummyVisibility(visResult?.data?.chi_phi);
        const currentDeleted = loadDeletedLenhCatIds();
        const mergedDeleted = new Set(currentDeleted);
        for (const dId of remoteVis.deletedIds) {
          if (DUMMY_ORDER_IDS.has(dId) && !remoteIds.has(dId)) {
            mergedDeleted.add(dId);
          }
        }
        const remainingDeleted = computeRemainingDeletedIds(
          mergedDeleted,
          DUMMY_ORDER_IDS,
          remoteIds,
          inFlightDeletes
        );
        saveDeletedLenhCatIds(remainingDeleted);

        const currentHidden = loadHiddenLenhCatMap();
        const mergedHidden: Record<string, boolean> = { ...currentHidden };
        for (const [dId, val] of Object.entries(remoteVis.hiddenMap)) {
          if (DUMMY_ORDER_IDS.has(dId) && !remoteIds.has(dId) && !inFlightHides.has(dId)) {
            mergedHidden[dId] = val;
          }
        }
        const remainingHidden = computeRemainingHiddenMap(mergedHidden, remoteIds, inFlightHides);
        saveHiddenLenhCatMap(remainingHidden);

        const syncedList = mergeRemoteOrdersWithDefaults({
          remoteItems: mapped,
          defaults: DUMMY_DATA,
          localItems: dsLenhCatRef.current,
          deletedIds: new Set(remainingDeleted),
          inFlightDeletes,
          hiddenMap: remainingHidden,
          inFlightHides,
          inFlightCreates,
          sanitize: sanitizeLenhCat,
          syncWithDefault: syncOrderWithDefault,
        });

        const nextList = syncedList.map((item) => {
          if ((pendingWriteCountRef.current.get(item.id) || 0) > 0) {
            return dsLenhCatRef.current.find((local) => local.id === item.id) || item;
          }
          return item;
        });

        dsLenhCatRef.current = nextList;
        setDsLenhCat(nextList);
        saveLenhCatCache(nextList);

        // Nạp bù nền trường bang_cogs đầy đủ (ảnh In/Thêu, sơ đồ...) cho các lệnh chưa cache
        // theo từng lô nhỏ: ưu tiên lệnh đang làm/nháp trước, lệnh hoàn thành sau.
        const cachedUpdatedMap = new Map<string, string>();
        for (const [cid, cval] of fullCogsCacheRef.current.entries()) {
          cachedUpdatedMap.set(cid, cval.updatedAt);
        }
        const hydrationPlan = planBangCogsHydrationBatches({
          rows: (lcResult.data as any[]).map((r) => ({
            id: String(r?.id || ""),
            trang_thai: r?.trang_thai ? String(r.trang_thai) : undefined,
            updated_at: r?.updated_at ? String(r.updated_at) : undefined,
          })),
          cachedUpdatedAtById: cachedUpdatedMap,
          activeBatchSize: 5,
          doneBatchSize: 10,
        });
        const allBatches = [...hydrationPlan.activeBatches, ...hydrationPlan.doneBatches];
        if (allBatches.length > 0) {
          const runId = ++hydrationRunIdRef.current;
          void (async () => {
            const applyHydratedRows = (rows: Array<{ id: string; updated_at?: string; bang_cogs?: any }>) => {
              if (!Array.isArray(rows) || rows.length === 0) return;
              const hydratedById = new Map<string, Record<string, any>>();
              for (const hr of rows) {
                if (hr?.id && hr.bang_cogs && typeof hr.bang_cogs === "object") {
                  const fullCogs = hr.bang_cogs as Record<string, any>;
                  fullCogsCacheRef.current.set(hr.id, {
                    updatedAt: String(hr.updated_at || ""),
                    bangCogs: fullCogs,
                  });
                  hydratedById.set(hr.id, fullCogs);
                }
              }
              if (hydratedById.size === 0) return;
              let changed = false;
              const updatedList = dsLenhCatRef.current.map((item) => {
                if ((pendingWriteCountRef.current.get(item.id) || 0) > 0) return item;
                const fullCogs = hydratedById.get(item.id);
                if (!fullCogs) return item;
                changed = true;
                const tl = (fullCogs.taiLieuSanXuat || {}) as Record<string, any>;
                return {
                  ...item,
                  bangCOGS: fullCogs as BangCOGS,
                  hinhMauInTheu: tl.hinhMauInTheu ?? item.hinhMauInTheu,
                  fileGocInTheu: tl.fileGocInTheu ?? item.fileGocInTheu,
                  soDoAo: tl.soDoAo ?? item.soDoAo,
                  soDoQuan: tl.soDoQuan ?? item.soDoQuan,
                  soDoChinh: tl.soDoChinh ?? item.soDoChinh,
                  pdfSoDoChinh: tl.pdfSoDoChinh ?? item.pdfSoDoChinh,
                  soDoPhoi: tl.soDoPhoi ?? item.soDoPhoi,
                  pdfSoDoPhoi: tl.pdfSoDoPhoi ?? item.pdfSoDoPhoi,
                  ghiChuInTheu: tl.ghiChuInTheu ?? item.ghiChuInTheu,
                  ghiChuKyThuat: tl.ghiChuKyThuat ?? item.ghiChuKyThuat,
                  daAn: tl.daAn !== undefined ? Boolean(tl.daAn) : item.daAn,
                };
              });
              if (changed) {
                dsLenhCatRef.current = updatedList;
                setDsLenhCat(updatedList);
                saveLenhCatCache(updatedList);
              }
            };

            for (const batch of allBatches) {
              if (hydrationRunIdRef.current !== runId) return;
              if (shouldSkipBackgroundSync()) return;
              try {
                const { data: batchRows, error: batchErr } = await enqueueSupabaseRead(async () =>
                  supabase
                    .from("lenh_cat")
                    .select("id,updated_at,bang_cogs")
                    .in("id", batch)
                );
                if (hydrationRunIdRef.current !== runId) return;
                if (!batchErr && Array.isArray(batchRows)) {
                  applyHydratedRows(batchRows);
                } else if (batch.length > 1) {
                  for (const singleId of batch) {
                    if (hydrationRunIdRef.current !== runId) return;
                    try {
                      const { data: singleRow } = await supabase
                        .from("lenh_cat")
                        .select("id,updated_at,bang_cogs")
                        .eq("id", singleId)
                        .maybeSingle();
                      if (singleRow) applyHydratedRows([singleRow]);
                    } catch {}
                  }
                }
              } catch {
                // Bỏ qua lỗi mạng nền, lần đồng bộ sau sẽ tự nạp tiếp
              }
            }
          })();
        }
      }
    } catch (err) {
      console.error("Lỗi fetch Lệnh cắt từ Supabase:", err);
    } finally {
      setLoading(false);
      setIsSupabaseDone(true);
    }
  }, []);

  const fetchTemplatesFromSupabase = useCallback(async (isActiveCheck: () => boolean = () => true) => {
    if (LOCAL_ACCOUNT_MODE || !isSupabaseEnabled) return;
    try {
      const { supabase } = await import("@/lib/supabase/client");
      if (!supabase || !isActiveCheck()) return;

      const [{ data: remoteMcd }, { data: remoteMcp }] = await enqueueSupabaseRead(async () => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 6000);
        try {
          const out = await Promise.all([
            supabase.from("mau_cong_doan").select("id, ten, gia_cong").order("created_at", { ascending: true }).abortSignal(controller.signal),
            supabase.from("mau_chi_phi").select("id, ten, chi_phi").order("created_at", { ascending: true }).abortSignal(controller.signal),
          ]);
          if (!out[0].error || !out[1].error) recordSupabaseSuccess();
          return out;
        } catch (e) {
          markSupabaseFailure();
          throw e;
        } finally {
          clearTimeout(timer);
        }
      });

      if (!isActiveCheck()) return;
      if (Array.isArray(remoteMcd)) {
        const mappedMcd: MauCongDoanItem[] = remoteMcd.map((row: any) => ({
          id: row.id,
          ten: row.ten,
          giaCong: Array.isArray(row.gia_cong) ? row.gia_cong : [],
        }));

        const remoteVisRow = Array.isArray(remoteMcp)
          ? (remoteMcp as any[]).find((r) => r?.id === MCD_VISIBILITY_DOC_ID)
          : null;
        const remoteVisObj =
          remoteVisRow?.chi_phi && typeof remoteVisRow.chi_phi === "object" ? remoteVisRow.chi_phi : {};
        const remoteDeletedIds: string[] = Array.isArray(remoteVisObj.deletedIds)
          ? remoteVisObj.deletedIds.map((x: unknown) => String(x || "").trim()).filter(Boolean)
          : [];
        const remoteCustomizedIds: string[] = Array.isArray(remoteVisObj.customizedIds)
          ? remoteVisObj.customizedIds.map((x: unknown) => String(x || "").trim()).filter(Boolean)
          : [];

        const mergedDeletedIds = Array.from(new Set([...readDeletedMcdIds(), ...remoteDeletedIds]));
        const mergedCustomizedIds = Array.from(new Set([...readCustomizedMcdIds(), ...remoteCustomizedIds]));
        if (remoteDeletedIds.length > 0) writeIdListToStorage(STORAGE_KEY_MCD_DELETED, mergedDeletedIds);
        if (remoteCustomizedIds.length > 0) writeIdListToStorage(STORAGE_KEY_MCD_CUSTOMIZED, mergedCustomizedIds);

        const remoteIds = new Set(mappedMcd.map((m) => m.id));
        const ensuredRemote = ensureCompleteMauCongDoan(mappedMcd, mergedDeletedIds, mergedCustomizedIds);

        setDsMauCongDoan((prev) => {
          const customExtra = prev.filter(
            (m) => m?.id && !remoteIds.has(m.id) && !STANDARD_MAU_CONG_DOAN_IDS.has(m.id) && !mergedDeletedIds.includes(m.id)
          );
          const merged = [...ensuredRemote.items, ...customExtra];
          safeSet(STORAGE_KEY_MCD, JSON.stringify(merged));
          return merged;
        });

        // Nếu trên Supabase chưa có đủ 4 mẫu chuẩn (Áo tròn, Áo trụ, Bộ tròn, Bộ trụ), tự động đồng bộ lên
        if (!LOCAL_ACCOUNT_MODE && ensuredRemote.upsertedStandardItems.length > 0) {
          try {
            const { data: sessionData } = await supabase.auth.getSession();
            if (sessionData?.session) {
              await supabase.from("mau_cong_doan").upsert(
                ensuredRemote.upsertedStandardItems.map((m) => ({
                  id: m.id,
                  ten: m.ten,
                  gia_cong: m.giaCong,
                  updated_at: new Date().toISOString(),
                })),
                { onConflict: "id" }
              );
            }
          } catch {}
        }
      }
      if (Array.isArray(remoteMcp)) {
        const filteredMcp = remoteMcp.filter((row: any) => !isInternalConfigDocId(row?.id));
        const mappedMcp: MauChiPhiItem[] = filteredMcp.map((row: any) => ({
          id: row.id,
          ten: row.ten,
          chiPhi: row.chi_phi && typeof row.chi_phi === "object" ? row.chi_phi : {},
        }));
        setDsMauChiPhi(() => {
          safeSet(STORAGE_KEY_MCP, JSON.stringify(mappedMcp));
          return mappedMcp;
        });
      }
    } catch (err) {
      console.warn("[LenhCat] Đồng bộ mẫu công đoạn / chi phí từ Supabase lỗi:", err);
    }
  }, []);

  useEffect(() => {
    void fetchAndSyncFromSupabase(true);

    const onAuthChanged = () => {
      setAuthRev((r) => r + 1);
      void fetchAndSyncFromSupabase(true);
      void fetchTemplatesFromSupabase();
    };
    const onOnline = () => { void fetchAndSyncFromSupabase(true); };
    const onFocusOrVisible = () => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      void fetchAndSyncFromSupabase(false);
    };
    const onPwaResume = () => {
      if (Date.now() - lastRemoteSyncAtRef.current > 2_500) {
        void fetchAndSyncFromSupabase(true);
      }
    };

    let bc: BroadcastChannel | null = null;
    let bcSyncTimer: ReturnType<typeof setTimeout> | null = null;
    if (typeof window !== "undefined") {
      window.addEventListener("mimin_auth_changed", onAuthChanged);
      window.addEventListener("online", onOnline);
      window.addEventListener("focus", onFocusOrVisible);
      window.addEventListener("mimin:pwa-resume", onPwaResume);
      document.addEventListener("visibilitychange", onFocusOrVisible);
      if (typeof BroadcastChannel !== "undefined") {
        try {
          bc = new BroadcastChannel("mimin_lenh_cat_sync");
          bc.onmessage = (evt) => {
            if (evt?.data?.senderId && evt.data.senderId === clientInstanceIdRef.current) return;
            if (bcSyncTimer) clearTimeout(bcSyncTimer);
            bcSyncTimer = setTimeout(() => { void fetchAndSyncFromSupabase(true); }, 120);
          };
        } catch {}
      }
    }

    // Fallback poll mỗi ~25 giây khi tab đang mở (Realtime + Broadcast đảm nhận cập nhật tức thì)
    const pollMs = 25_000 + Math.floor(Math.random() * 5_000);
    const pollTimer = setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState === "visible" && !shouldSkipBackgroundSync()) {
        void fetchAndSyncFromSupabase(false);
      }
    }, pollMs);

    return () => {
      clearInterval(pollTimer);
      if (bcSyncTimer) clearTimeout(bcSyncTimer);
      if (typeof window !== "undefined") {
        window.removeEventListener("mimin_auth_changed", onAuthChanged);
        window.removeEventListener("online", onOnline);
        window.removeEventListener("focus", onFocusOrVisible);
        window.removeEventListener("mimin:pwa-resume", onPwaResume);
        document.removeEventListener("visibilitychange", onFocusOrVisible);
      }
      try { bc?.close(); } catch {}
    };
  }, [fetchAndSyncFromSupabase, fetchTemplatesFromSupabase]);

  // Sync realtime lenh_cat + mau_cong_doan + mau_chi_phi + Broadcast giữa mọi user/máy (100% ưu tiên Supabase)
  useEffect(() => {
    if (LOCAL_ACCOUNT_MODE || !isSupabaseEnabled) return;
    let cancelled = false;
    let channel: any = null;
    let clientRef: any = null;
    let broadcastSyncTimer: ReturnType<typeof setTimeout> | null = null;

    const scheduleRemoteRefresh = () => {
      if (cancelled) return;
      if (broadcastSyncTimer) clearTimeout(broadcastSyncTimer);
      broadcastSyncTimer = setTimeout(() => {
        if (!cancelled) void fetchAndSyncFromSupabase(true);
      }, 200);
    };

    (async () => {
      try {
        const { supabase } = await import("@/lib/supabase/client");
        if (!supabase || cancelled) return;
        clientRef = supabase;

        channel = supabase
          .channel(`mimin-lenh-cat-realtime-v2-${authRev}`)
          .on(
            "postgres_changes",
            { event: "*", schema: "public", table: "lenh_cat" },
            (payload) => {
              if (cancelled) return;
              if (payload.eventType === "INSERT" || payload.eventType === "UPDATE") {
                const rawNew = (payload.new || {}) as Record<string, any>;
                const id = String(rawNew.id || "");
                if (!id || rawNew.ma_sp === undefined) {
                  // Trường hợp payload bị Supabase Realtime rút gọn (>1MB WAL) -> fetch bản chuẩn ngay
                  scheduleRemoteRefresh();
                  return;
                }
                if (rawNew.bang_cogs && typeof rawNew.bang_cogs === "object") {
                  fullCogsCacheRef.current.set(id, {
                    updatedAt: String(rawNew.updated_at || ""),
                    bangCogs: rawNew.bang_cogs as Record<string, any>,
                  });
                }
                const mapped = mapLenhCatFromDB(rawNew);
                if ((pendingWriteCountRef.current.get(mapped.id) || 0) > 0) {
                  return;
                }
                const synced = syncOrderWithDefault(mapped, DUMMY_DATA_MAP.get(mapped.id));
                pendingCreateRef.current.delete(synced.id);
                if (!pendingHiddenRef.current.has(synced.id)) {
                  updateHiddenLenhCatMap([synced.id], null);
                }
                const nextList = applyRealtimeInsertOrUpdateLenhCat({
                  currentList: dsLenhCatRef.current,
                  incomingOrder: synced,
                  pendingHiddenMap: pendingHiddenRef.current,
                  pendingDeleteSet: pendingDeleteRef.current,
                  recentlyDeletedAtMap: recentlyDeletedAtRef.current,
                });
                dsLenhCatRef.current = nextList;
                saveLenhCatCache(nextList);
                setDsLenhCat(nextList);
              } else if (payload.eventType === "DELETE") {
                const oldRow = (payload.old || {}) as Record<string, any>;
                const deletedId = String(oldRow.id || "");
                if (!deletedId) {
                  scheduleRemoteRefresh();
                  return;
                }
                recentlyDeletedAtRef.current.set(deletedId, Date.now());
                updateHiddenLenhCatMap([deletedId], null);
                if (DUMMY_ORDER_IDS.has(deletedId)) {
                  addDeletedLenhCatIds([deletedId]);
                } else {
                  removeDeletedLenhCatIds([deletedId]);
                }
                const nextList = applyRealtimeDeleteLenhCat(dsLenhCatRef.current, deletedId);
                dsLenhCatRef.current = nextList;
                saveLenhCatCache(nextList);
                setDsLenhCat(nextList);
              }
            }
          )
          .on(
            "postgres_changes",
            { event: "*", schema: "public", table: "mau_cong_doan" },
            () => {
              if (!cancelled) void fetchTemplatesFromSupabase(() => !cancelled);
            }
          )
          .on(
            "postgres_changes",
            { event: "*", schema: "public", table: "mau_chi_phi" },
            (payload) => {
              if (cancelled) return;
              const rowId = String((payload.new as any)?.id || (payload.old as any)?.id || "");
              if (rowId === LENH_CAT_VISIBILITY_DOC_ID) {
                scheduleRemoteRefresh();
              } else if (!isInternalConfigDocId(rowId)) {
                void fetchTemplatesFromSupabase(() => !cancelled);
              }
            }
          )
          .on("broadcast", { event: "lenh_cat_sync" }, (msg) => {
            if (cancelled) return;
            if (msg?.payload?.senderId && msg.payload.senderId === clientInstanceIdRef.current) return;
            scheduleRemoteRefresh();
          })
          .subscribe((status) => {
            if (cancelled) return;
            if (status === "SUBSCRIBED") {
              if (Date.now() - lastRemoteSyncAtRef.current > 2000) {
                void fetchAndSyncFromSupabase(true);
              }
            } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
              scheduleRemoteRefresh();
            }
          });

        realtimeChannelRef.current = channel;
      } catch (err) {
        console.warn("[LenhCat] Khởi tạo Realtime channel lỗi:", err);
      }
    })();

    return () => {
      cancelled = true;
      if (broadcastSyncTimer) clearTimeout(broadcastSyncTimer);
      if (realtimeChannelRef.current === channel) {
        realtimeChannelRef.current = null;
      }
      if (clientRef && channel) {
        void clientRef.removeChannel(channel);
      }
    };
  }, [authRev, fetchAndSyncFromSupabase, fetchTemplatesFromSupabase]);

  // Load Mẫu từ localStorage + đồng bộ hai chiều với Supabase (mau_cong_doan, mau_chi_phi)
  useEffect(() => {
    let active = true;
    try {
      const deletedMcdIds = readDeletedMcdIds();
      const customizedMcdIds = readCustomizedMcdIds();
      let initialMcd = DEFAULT_MAU_CONG_DOAN;
      const storedMCD = localStorage.getItem(STORAGE_KEY_MCD);
      if (storedMCD) {
        try {
          const parsed = JSON.parse(storedMCD);
          initialMcd = ensureCompleteMauCongDoan(
            Array.isArray(parsed) ? parsed : [],
            deletedMcdIds,
            customizedMcdIds
          ).items;
        } catch {
          initialMcd = ensureCompleteMauCongDoan([], deletedMcdIds, customizedMcdIds).items;
        }
      } else {
        initialMcd = ensureCompleteMauCongDoan([], deletedMcdIds, customizedMcdIds).items;
      }
      setDsMauCongDoan(initialMcd);
      safeSet(STORAGE_KEY_MCD, JSON.stringify(initialMcd));

      const storedMCP = localStorage.getItem(STORAGE_KEY_MCP);
      if (storedMCP) {
        try {
          const parsed = JSON.parse(storedMCP);
          if (Array.isArray(parsed) && parsed.every((p: any) => p && typeof p.id === "string")) {
            setDsMauChiPhi(parsed);
          } else {
            setDsMauChiPhi(DEFAULT_MAU_CHI_PHI);
            safeSet(STORAGE_KEY_MCP, JSON.stringify(DEFAULT_MAU_CHI_PHI));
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

    void fetchTemplatesFromSupabase(() => active);

    return () => { active = false; };
  }, [fetchTemplatesFromSupabase]);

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
      taiLieuSanXuat: buildTaiLieuSanXuatPayload(lenh),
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
        daAn: Boolean(lenh.daAn),
        hanHoanThanh: normalizeDateStr(lenh.hanHoanThanh),
        ngayTao: dateStr,
        ngayBatDau: dateStr,
        bangCOGS: cogsWithDocs,
      };
      pendingDeleteRef.current.delete(resolvedId);
      removeDeletedLenhCatIds([resolvedId]);
      updateHiddenLenhCatMap([resolvedId], lenh.daAn ? true : null);
      const nextList = prependCreatedOrder(dsLenhCatRef.current, fullLenh);
      dsLenhCatRef.current = nextList;
      saveLenhCatCache(nextList);
      setDsLenhCat((prev) => prependCreatedOrder(prev, fullLenh));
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

    const normalizedHanHT = normalizeDateStr(lenh.hanHoanThanh);
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const { error } = await supabase
        .from("lenh_cat")
        .insert(buildLenhCatInsertRow(savedId, lenh, cogsWithDocs, dateStr, normalizedHanHT));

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
      daAn: Boolean(lenh.daAn),
      hanHoanThanh: normalizedHanHT,
      ngayTao: dateStr,
      ngayBatDau: dateStr,
      bangCOGS: cogsWithDocs,
    };
    pendingDeleteRef.current.delete(savedId);
    recentlyDeletedAtRef.current.delete(savedId);
    pendingCreateRef.current.add(savedId);
    removeDeletedLenhCatIds([savedId]);
    updateHiddenLenhCatMap([savedId], lenh.daAn ? true : null);
    const nextList = prependCreatedOrder(dsLenhCatRef.current, fullLenh);
    dsLenhCatRef.current = nextList;
    saveLenhCatCache(nextList);
    setDsLenhCat((prev) => prependCreatedOrder(prev, fullLenh));
    broadcastLenhCatChanged("create", fullLenh.id);
    logWorkflow(u, "create", `Tạo lệnh cắt ${fullLenh.id}`, fullLenh.id, { module: "lenh-cat" });
    return fullLenh;
  }, [broadcastLenhCatChanged]);

  const restoreLenhCat = useCallback(async (rawSnapshot: unknown, _u: AppUser): Promise<LenhCat> => {
    const { order: restoredOrder, dbRow } = prepareRestoredLenhCat(rawSnapshot);
    const id = restoredOrder.id;

    if (!LOCAL_ACCOUNT_MODE) {
      const { supabase } = await import("@/lib/supabase/client");
      if (!supabase) throw new Error("Supabase chưa kết nối");

      const { data: savedRows, error } = await supabase
        .from("lenh_cat")
        .upsert(dbRow, { onConflict: "id" })
        .select("id");

      if (error) {
        throw new Error(`Không thể khôi phục ${id} lên Supabase: ${error.message}`);
      }
      if (!savedRows || savedRows.length === 0) {
        throw new Error(`Không có quyền khôi phục ${id} lên Supabase (bị chặn bởi chính sách RLS).`);
      }

      if (DUMMY_ORDER_IDS.has(id)) {
        await syncDummyVisibilityToSupabase({ [id]: Boolean(restoredOrder.daAn) });
      }
    }

    pendingDeleteRef.current.delete(id);
    recentlyDeletedAtRef.current.delete(id);
    pendingCreateRef.current.add(id);
    removeDeletedLenhCatIds([id]);
    updateHiddenLenhCatMap([id], restoredOrder.daAn ? true : (DUMMY_ORDER_IDS.has(id) ? false : null));

    const nextList = dsLenhCatRef.current.some((item) => item.id === id)
      ? dsLenhCatRef.current.map((item) => (item.id === id ? restoredOrder : item))
      : prependCreatedOrder(dsLenhCatRef.current, restoredOrder);
    dsLenhCatRef.current = nextList;
    saveLenhCatCache(nextList);
    setDsLenhCat(nextList);
    broadcastLenhCatChanged("create", id);
    return restoredOrder;
  }, [broadcastLenhCatChanged, syncDummyVisibilityToSupabase]);

  const suaLenhCat = useCallback(async (id: string, lenh: Partial<LenhCat>, u: AppUser) => {
    if (lenh.daAn !== undefined) {
      updateHiddenLenhCatMap([id], Boolean(lenh.daAn));
    }
    const targetDate = lenh.ngayTao !== undefined ? normalizeDateStr(lenh.ngayTao) : ((lenh as any).ngayBatDau !== undefined ? normalizeDateStr((lenh as any).ngayBatDau) : undefined);
    const targetHanHT = lenh.hanHoanThanh !== undefined ? normalizeDateStr(lenh.hanHoanThanh) : undefined;
    const TAI_LIEU_KEYS: (keyof LenhCat)[] = [
      "loaiSoDoPhoi", "daiSoDoAo", "soDoAo", "daiSoDoQuan", "soDoQuan",
      "soDoChinh", "pdfSoDoChinh", "khoSoDoChinh", "daiSoDoChinh",
      "soDoPhoi", "pdfSoDoPhoi", "khoSoDoPhoi", "daiSoDoPhoi",
      "ghiChuSoDoChinh", "ghiChuSoDoPhoi", "daCoSoDo",
      "hinhMauInTheu", "fileGocInTheu", "ghiChuInTheu", "ghiChuKyThuat",
      "phuTrachSoDo", "thuongHieu", "donGiaPhiERP", "coCheManPJ", "daAn",
    ];
    const hasDocOrCogsUpdate =
      lenh.bangCOGS !== undefined ||
      TAI_LIEU_KEYS.some((key) => lenh[key] !== undefined);
    const baseList = dsLenhCatRef.current;
    const currentItem = baseList.find((item) => item.id === id);
    const targetCogs = lenh.bangCOGS !== undefined ? lenh.bangCOGS : currentItem?.bangCOGS;
    const existingCogsObj = ((typeof targetCogs === "object" && targetCogs !== null) ? targetCogs : {}) as BangCOGS;
    const updatedTaiLieu = hasDocOrCogsUpdate
      ? buildTaiLieuSanXuatPayload(lenh, currentItem, ((existingCogsObj as any).taiLieuSanXuat || {}) as Record<string, any>)
      : undefined;
    const nextBangCogs = hasDocOrCogsUpdate
      ? ({
          ...existingCogsObj,
          taiLieuSanXuat: updatedTaiLieu,
        } as BangCOGS)
      : currentItem?.bangCOGS;
    const mergedOrder: LenhCat | undefined = currentItem
      ? {
          ...currentItem,
          ...lenh,
          ...(targetDate !== undefined ? { ngayTao: targetDate, ngayBatDau: targetDate } : {}),
          ...(targetHanHT !== undefined ? { hanHoanThanh: targetHanHT } : {}),
          ...(nextBangCogs !== undefined ? { bangCOGS: nextBangCogs } : {}),
        }
      : undefined;
    const nextList = baseList.map((item) => (item.id === id && mergedOrder ? mergedOrder : item));
    dsLenhCatRef.current = nextList;
    setDsLenhCat(nextList);
    if (typeof window !== "undefined") {
      window.setTimeout(() => saveLenhCatCache(dsLenhCatRef.current), 0);
    } else {
      saveLenhCatCache(nextList);
    }

    const rollbackLocalUpdate = () => {
      if (!currentItem) return;
      if ((pendingWriteCountRef.current.get(id) || 0) > 1) return;
      if (lenh.daAn !== undefined) {
        updateHiddenLenhCatMap([id], currentItem.daAn ?? null);
      }
      const rolledBack = dsLenhCatRef.current.map((item) => (item.id === id ? currentItem : item));
      dsLenhCatRef.current = rolledBack;
      saveLenhCatCache(rolledBack);
      setDsLenhCat(rolledBack);
    };

    if (LOCAL_ACCOUNT_MODE) {
      logWorkflow(u, "update", `Cập nhật lệnh cắt ${id}`, id, { module: "lenh-cat" });
      return;
    }

    const updateData: any = {};
    if (lenh.loaiLenh !== undefined)         updateData.loai_lenh = lenh.loaiLenh;
    if (lenh.khachHang !== undefined)        updateData.khach_hang = lenh.khachHang;
    if (lenh.loaiSP !== undefined)           updateData.loai_sp = lenh.loaiSP;
    if (lenh.maSP !== undefined)             updateData.ma_sp = lenh.maSP;
    if (lenh.tenSP !== undefined)            updateData.ten_sp = lenh.tenSP;
    if (lenh.tongSL !== undefined)           updateData.tong_sl = lenh.tongSL;
    if (lenh.tongSLThucTe !== undefined)     updateData.tong_sl_thuc_te = lenh.tongSLThucTe;
    if (targetHanHT !== undefined)           updateData.han_hoan_thanh = targetHanHT || null;
    if (lenh.tiLeSize !== undefined)         updateData.ti_le_size = lenh.tiLeSize;
    if (lenh.dsMau !== undefined)            updateData.ds_mau = lenh.dsMau;
    if (lenh.dsPhuLieu !== undefined)        updateData.ds_phu_lieu = lenh.dsPhuLieu;
    if (lenh.mauCongDoan !== undefined)      updateData.mau_cong_doan = lenh.mauCongDoan;
    if (lenh.phanCong !== undefined)         updateData.phan_cong = lenh.phanCong;
    if (lenh.mauChiPhi !== undefined)        updateData.mau_chi_phi = lenh.mauChiPhi;
    if (lenh.chiPhiCoDinh !== undefined)     updateData.chi_phi_co_dinh = lenh.chiPhiCoDinh;
    if (lenh.phuTrachCat !== undefined)      updateData.phu_trach_cat = lenh.phuTrachCat;
    if (lenh.phuTrachSX !== undefined)       updateData.phu_trach_sx = lenh.phuTrachSX;
    if (lenh.ghiChu !== undefined)           updateData.ghi_chu = lenh.ghiChu;
    if (lenh.trangThai !== undefined)        updateData.trang_thai = lenh.trangThai;
    if (lenh.phienBanDinhMuc !== undefined)  updateData.phien_ban_dinh_muc = lenh.phienBanDinhMuc;
    if (targetDate !== undefined)            updateData.ngay_tao = targetDate || null;
    updateData.updated_at = new Date().toISOString();
    if (hasDocOrCogsUpdate) {
      updateData.bang_cogs = nextBangCogs;
    }

    pendingWriteCountRef.current.set(id, (pendingWriteCountRef.current.get(id) || 0) + 1);
    const prevChain = perOrderWriteChainRef.current.get(id) || Promise.resolve();
    const writeTask = prevChain.catch(() => {}).then(async () => {
      const { supabase } = await import("@/lib/supabase/client");
      if (!supabase) {
        rollbackLocalUpdate();
        throw new Error("Supabase chưa kết nối");
      }

      let remoteCogs: Record<string, any> | null = fullCogsCacheRef.current.get(id)?.bangCogs || null;
      if (hasDocOrCogsUpdate && !remoteCogs) {
        const { data: fullRow, error: fullFetchErr } = await supabase
          .from("lenh_cat")
          .select("bang_cogs,updated_at")
          .eq("id", id)
          .maybeSingle();
        if (fullFetchErr) {
          rollbackLocalUpdate();
          throw new Error(`Không đọc được dữ liệu chi tiết hiện có của ${id} trên Supabase để ghép an toàn: ${fullFetchErr.message}`);
        }
        if (fullRow?.bang_cogs && typeof fullRow.bang_cogs === "object") {
          remoteCogs = fullRow.bang_cogs as Record<string, any>;
          fullCogsCacheRef.current.set(id, {
            updatedAt: String(fullRow.updated_at || ""),
            bangCogs: remoteCogs,
          });
        }
      }

      const overrideCogs = mergeAuthoritativeBangCogs({
        remoteCogs,
        currentOrder: currentItem,
        patchOrder: lenh,
      }) as unknown as BangCOGS;

      if (hasDocOrCogsUpdate) {
        updateData.bang_cogs = overrideCogs;
        fullCogsCacheRef.current.set(id, {
          updatedAt: updateData.updated_at,
          bangCogs: overrideCogs as Record<string, any>,
        });
        const overrideTl = ((overrideCogs as Record<string, any>).taiLieuSanXuat || {}) as Record<string, any>;
        const hydratedList = dsLenhCatRef.current.map((item) =>
          item.id === id
            ? {
                ...item,
                bangCOGS: overrideCogs,
                hinhMauInTheu: overrideTl.hinhMauInTheu ?? item.hinhMauInTheu,
                fileGocInTheu: overrideTl.fileGocInTheu ?? item.fileGocInTheu,
                soDoAo: overrideTl.soDoAo ?? item.soDoAo,
                soDoQuan: overrideTl.soDoQuan ?? item.soDoQuan,
                soDoChinh: overrideTl.soDoChinh ?? item.soDoChinh,
                pdfSoDoChinh: overrideTl.pdfSoDoChinh ?? item.pdfSoDoChinh,
                soDoPhoi: overrideTl.soDoPhoi ?? item.soDoPhoi,
                pdfSoDoPhoi: overrideTl.pdfSoDoPhoi ?? item.pdfSoDoPhoi,
                ghiChuInTheu: overrideTl.ghiChuInTheu ?? item.ghiChuInTheu,
                ghiChuKyThuat: overrideTl.ghiChuKyThuat ?? item.ghiChuKyThuat,
              }
            : item
        );
        dsLenhCatRef.current = hydratedList;
        setDsLenhCat(hydratedList);
        saveLenhCatCache(hydratedList);
      }

      const writeRes = await updateOrInsertLenhCatRow({
        supabase,
        id,
        updatePayload: updateData,
        fallbackOrder: mergedOrder,
        overrideCogs,
        patchTaiLieu: lenh,
      });

      if (!writeRes.ok) {
        rollbackLocalUpdate();
        throw new Error(
          writeRes.reason ||
            `Không lưu được thay đổi lệnh ${id} lên Supabase (bảng lenh_cat trả về 0 dòng cập nhật — kiểm tra quyền RLS UPDATE hoặc đăng nhập lại).`
        );
      }
      const persistedOnRemote = true;

      if (persistedOnRemote && lenh.daAn !== undefined) {
        updateHiddenLenhCatMap([id], null);
      } else if (DUMMY_ORDER_IDS.has(id) && lenh.daAn !== undefined) {
        void syncDummyVisibilityToSupabase({ [id]: Boolean(lenh.daAn) });
      }
      lastRemoteSyncAtRef.current = Date.now();
      logWorkflow(u, "update", `Cập nhật lệnh cắt ${id}`, id, { module: "lenh-cat" });
      broadcastLenhCatChanged("update", id);
    });

    const trackedChain = writeTask.then(() => undefined, () => undefined);
    perOrderWriteChainRef.current.set(id, trackedChain);
    try {
      await writeTask;
    } finally {
      const remaining = Math.max(0, (pendingWriteCountRef.current.get(id) || 1) - 1);
      if (remaining === 0) {
        pendingWriteCountRef.current.delete(id);
        if (perOrderWriteChainRef.current.get(id) === trackedChain) {
          perOrderWriteChainRef.current.delete(id);
        }
      } else {
        pendingWriteCountRef.current.set(id, remaining);
      }
    }
  }, [broadcastLenhCatChanged, syncDummyVisibilityToSupabase]);

  const xoaLenhCat = useCallback(async (id: string, u: AppUser) => {
    const previousItem = dsLenhCatRef.current.find((item) => item.id === id);
    const previousIndex = dsLenhCatRef.current.findIndex((item) => item.id === id);
    const previousHiddenValue = loadHiddenLenhCatMap()[id];
    pendingDeleteRef.current.add(id);
    addDeletedLenhCatIds([id]);
    updateHiddenLenhCatMap([id], null);

    const next = dsLenhCatRef.current.filter((item) => item.id !== id);
    dsLenhCatRef.current = next;
    saveLenhCatCache(next);
    setDsLenhCat(next);

    if (LOCAL_ACCOUNT_MODE) {
      logWorkflow(u, "delete", `Xoá lệnh cắt ${id}`, id, { module: "lenh-cat", oldValue: previousItem });
      pendingDeleteRef.current.delete(id);
      return;
    }

    const rollbackDelete = () => {
      recentlyDeletedAtRef.current.delete(id);
      removeDeletedLenhCatIds([id]);
      if (previousHiddenValue !== undefined) {
        updateHiddenLenhCatMap([id], previousHiddenValue);
      }
      if (previousItem && !dsLenhCatRef.current.some((x) => x.id === id)) {
        const restored = [...dsLenhCatRef.current];
        const insertAt = previousIndex >= 0 && previousIndex <= restored.length ? previousIndex : 0;
        restored.splice(insertAt, 0, previousItem);
        dsLenhCatRef.current = restored;
        saveLenhCatCache(restored);
        setDsLenhCat(restored);
      }
    };

    try {
      const { supabase } = await import("@/lib/supabase/client");
      if (!supabase) throw new Error("Supabase chưa kết nối");
      const { error } = await supabase.from("lenh_cat").delete().eq("id", id);
      if (error) {
        rollbackDelete();
        toast.error(`Chưa thể xóa ${id} trên Supabase: ${error.message}`);
        throw error;
      }
      recentlyDeletedAtRef.current.set(id, Date.now());
      if (!DUMMY_ORDER_IDS.has(id)) {
        removeDeletedLenhCatIds([id]);
      } else {
        void syncDummyVisibilityToSupabase({ [id]: null }, [id]);
      }
      logWorkflow(u, "delete", `Xoá lệnh cắt ${id}`, id, { module: "lenh-cat", oldValue: previousItem });
      broadcastLenhCatChanged("delete", id);
    } catch (e: any) {
      rollbackDelete();
      if (!e?.message?.includes("Chưa thể xóa")) {
        toast.error(`Lỗi xóa ${id} trên Supabase: ${e?.message || "Không xác định"}`);
      }
      throw e;
    } finally {
      pendingDeleteRef.current.delete(id);
    }
  }, [broadcastLenhCatChanged, syncDummyVisibilityToSupabase]);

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
    saveLenhCatCache(nextList);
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
    const confirmedRemoteIds: string[] = [];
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
              let baseCogs: Record<string, any> | null = fullCogsCacheRef.current.get(id)?.bangCogs || null;
              if (!baseCogs) {
                try {
                  const { data: fullRow, error: fullErr } = await supabase
                    .from("lenh_cat")
                    .select("bang_cogs,updated_at")
                    .eq("id", id)
                    .maybeSingle();
                  if (!fullErr && fullRow?.bang_cogs && typeof fullRow.bang_cogs === "object") {
                    baseCogs = fullRow.bang_cogs as Record<string, any>;
                  }
                } catch {}
              }
              if (!baseCogs) {
                failedCount += 1;
                return;
              }
              const payloadCogs: Record<string, any> = {
                ...baseCogs,
                taiLieuSanXuat: {
                  ...(baseCogs.taiLieuSanXuat || {}),
                  daAn: an,
                },
              };
              const { data, error } = await supabase
                .from("lenh_cat")
                .update({ bang_cogs: payloadCogs })
                .eq("id", id)
                .select("id,updated_at");
              if (error) {
                failedCount += 1;
                console.warn(`[LenhCat] Đồng bộ ${an ? "ẩn" : "hiện"} ${id} lên Supabase lỗi:`, error.message);
              } else if (Array.isArray(data) && data.length > 0) {
                fullCogsCacheRef.current.set(id, {
                  updatedAt: String((data[0] as any)?.updated_at || fullCogsCacheRef.current.get(id)?.updatedAt || ""),
                  bangCogs: payloadCogs,
                });
                confirmedRemoteIds.push(id);
              }
            })
          );
        }
      }
      if (failedCount > 0) {
        toast.error(`Có ${failedCount} lệnh cắt chưa đồng bộ trạng thái ẩn lên máy chủ.`);
      }
      if (confirmedRemoteIds.length > 0) {
        updateHiddenLenhCatMap(confirmedRemoteIds, null);
      }
      const unconfirmedDummyIds = uniqueIds.filter(
        (id) => DUMMY_ORDER_IDS.has(id) && !confirmedRemoteIds.includes(id)
      );
      if (unconfirmedDummyIds.length > 0) {
        const patch: Record<string, boolean> = {};
        unconfirmedDummyIds.forEach((id) => { patch[id] = an; });
        await syncDummyVisibilityToSupabase(patch);
      }
      if (confirmedRemoteIds.length > 0 || unconfirmedDummyIds.length > 0) {
        broadcastLenhCatChanged("hide", uniqueIds[0]);
      }
    } catch (e) {
      console.error("[LenhCat] Đồng bộ ẩn/hiện hàng loạt lên Supabase lỗi:", e);
      toast.error("Chưa thể đồng bộ ẩn/hiện lệnh cắt lên Supabase.");
    } finally {
      uniqueIds.forEach((id) => pendingHiddenRef.current.delete(id));
    }
  }, [broadcastLenhCatChanged, syncDummyVisibilityToSupabase]);

  const xoaNhieuLenhCat = useCallback(async (ids: string[], u: AppUser) => {
    const uniqueIds = Array.from(new Set(ids.filter(Boolean)));
    if (uniqueIds.length === 0) return;
    const idSet = new Set(uniqueIds);
    const previousList = dsLenhCatRef.current;
    const deletedItems = previousList.filter((item) => idSet.has(item.id));
    const previousHiddenMap = loadHiddenLenhCatMap();

    uniqueIds.forEach((id) => pendingDeleteRef.current.add(id));
    addDeletedLenhCatIds(uniqueIds);
    updateHiddenLenhCatMap(uniqueIds, null);

    const next = previousList.filter((item) => !idSet.has(item.id));
    dsLenhCatRef.current = next;
    saveLenhCatCache(next);
    setDsLenhCat(next);

    if (LOCAL_ACCOUNT_MODE) {
      logWorkflow(
        u,
        "delete",
        `Xoá ${uniqueIds.length} lệnh cắt (${uniqueIds.join(", ")})`,
        uniqueIds[0],
        { module: "lenh-cat", oldValue: deletedItems.map((d) => d.id) }
      );
      uniqueIds.forEach((id) => pendingDeleteRef.current.delete(id));
      return;
    }

    const rollbackBulkDelete = () => {
      uniqueIds.forEach((id) => recentlyDeletedAtRef.current.delete(id));
      removeDeletedLenhCatIds(uniqueIds);
      const hiddenToRestore = uniqueIds.filter((id) => previousHiddenMap[id] === true);
      const visibleToRestore = uniqueIds.filter((id) => previousHiddenMap[id] === false);
      if (hiddenToRestore.length > 0) updateHiddenLenhCatMap(hiddenToRestore, true);
      if (visibleToRestore.length > 0) updateHiddenLenhCatMap(visibleToRestore, false);

      const currentIds = new Set(dsLenhCatRef.current.map((x) => x.id));
      const missingItems = deletedItems.filter((item) => !currentIds.has(item.id));
      if (missingItems.length > 0) {
        const restored = [...missingItems, ...dsLenhCatRef.current];
        dsLenhCatRef.current = restored;
        saveLenhCatCache(restored);
        setDsLenhCat(restored);
      }
    };

    try {
      const { supabase } = await import("@/lib/supabase/client");
      if (!supabase) throw new Error("Supabase chưa kết nối");
      const { error } = await supabase.from("lenh_cat").delete().in("id", uniqueIds);
      if (error) {
        rollbackBulkDelete();
        toast.error(`Chưa thể xóa hàng loạt trên Supabase: ${error.message}`);
        throw error;
      }
      const deletedAt = Date.now();
      uniqueIds.forEach((id) => recentlyDeletedAtRef.current.set(id, deletedAt));
      const nonDefaultDeletedIds = uniqueIds.filter((id) => !DUMMY_ORDER_IDS.has(id));
      if (nonDefaultDeletedIds.length > 0) {
        removeDeletedLenhCatIds(nonDefaultDeletedIds);
      }
      const dummyDeletedIds = uniqueIds.filter((id) => DUMMY_ORDER_IDS.has(id));
      if (dummyDeletedIds.length > 0) {
        const patch: Record<string, null> = {};
        dummyDeletedIds.forEach((id) => { patch[id] = null; });
        void syncDummyVisibilityToSupabase(patch, dummyDeletedIds);
      }
      logWorkflow(
        u,
        "delete",
        `Xoá ${uniqueIds.length} lệnh cắt (${uniqueIds.join(", ")})`,
        uniqueIds[0],
        { module: "lenh-cat", oldValue: deletedItems.map((d) => d.id) }
      );
      broadcastLenhCatChanged("delete", uniqueIds[0]);
    } catch (e: any) {
      rollbackBulkDelete();
      console.error("[LenhCat] Xóa hàng loạt trên Supabase lỗi:", e);
      throw e;
    } finally {
      uniqueIds.forEach((id) => pendingDeleteRef.current.delete(id));
    }
  }, [broadcastLenhCatChanged, syncDummyVisibilityToSupabase]);
  
  const syncMcdVisibilityDoc = useCallback(async () => {
    if (LOCAL_ACCOUNT_MODE || !isSupabaseEnabled) return;
    try {
      const { supabase } = await import("@/lib/supabase/client");
      if (!supabase) return;
      const { data: existingDoc } = await supabase
        .from("mau_chi_phi")
        .select("chi_phi")
        .eq("id", MCD_VISIBILITY_DOC_ID)
        .maybeSingle();
      const currentObj =
        existingDoc?.chi_phi && typeof existingDoc.chi_phi === "object"
          ? (existingDoc.chi_phi as { deletedIds?: unknown[]; customizedIds?: unknown[] })
          : {};
      const nextDeleted = Array.from(
        new Set([
          ...(Array.isArray(currentObj.deletedIds) ? currentObj.deletedIds.map(String) : []),
          ...readDeletedMcdIds(),
        ])
      ).filter(Boolean);
      const nextCustomized = Array.from(
        new Set([
          ...(Array.isArray(currentObj.customizedIds) ? currentObj.customizedIds.map(String) : []),
          ...readCustomizedMcdIds(),
        ])
      ).filter((id) => Boolean(id) && !nextDeleted.includes(id));

      await supabase.from("mau_chi_phi").upsert(
        {
          id: MCD_VISIBILITY_DOC_ID,
          ten: "Mau Cong Doan Visibility",
          chi_phi: {
            deletedIds: nextDeleted,
            customizedIds: nextCustomized,
            updatedAt: new Date().toISOString(),
          },
          updated_at: new Date().toISOString(),
        },
        { onConflict: "id" }
      );
    } catch {}
  }, []);

  const themMauCongDoan = useCallback((mau: MauCongDoanItem) => {
    removeDeletedMcdId(mau.id);
    if (STANDARD_MAU_CONG_DOAN_IDS.has(mau.id)) {
      addCustomizedMcdId(mau.id);
    }
    setDsMauCongDoan(prev => {
      const exists = prev.some(x => x.id === mau.id);
      const next = exists ? prev.map(x => x.id === mau.id ? mau : x) : [...prev, mau];
      safeSet(STORAGE_KEY_MCD, JSON.stringify(next));
      return next;
    });
    if (!LOCAL_ACCOUNT_MODE && isSupabaseEnabled) {
      (async () => {
        try {
          const { supabase } = await import("@/lib/supabase/client");
          if (!supabase) return;
          const nowIso = new Date().toISOString();
          const { data, error } = await supabase
            .from("mau_cong_doan")
            .upsert(
              {
                id: mau.id,
                ten: mau.ten,
                gia_cong: mau.giaCong,
                updated_at: nowIso,
              },
              { onConflict: "id" }
            )
            .select("id");
          if (error || !Array.isArray(data) || data.length === 0) {
            toast.error(`Chưa lưu được mẫu công đoạn lên Supabase: ${error?.message || "Không có quyền ghi"}`);
            return;
          }
          await syncMcdVisibilityDoc();
          broadcastLenhCatChanged("mau_cong_doan", mau.id);
        } catch (err: any) {
          console.error("[LenhCat] Lưu mau_cong_doan lỗi:", err);
        }
      })();
    }
  }, [broadcastLenhCatChanged, syncMcdVisibilityDoc]);

  const xoaMauCongDoan = useCallback((id: string) => {
    addDeletedMcdId(id);
    setDsMauCongDoan(prev => {
      const next = prev.filter(x => x.id !== id);
      safeSet(STORAGE_KEY_MCD, JSON.stringify(next));
      return next;
    });
    if (!LOCAL_ACCOUNT_MODE && isSupabaseEnabled) {
      (async () => {
        try {
          const { supabase } = await import("@/lib/supabase/client");
          if (!supabase) return;
          const { error } = await supabase.from("mau_cong_doan").delete().eq("id", id);
          if (error) {
            toast.error(`Chưa xóa được mẫu công đoạn trên Supabase: ${error.message}`);
            return;
          }
          await syncMcdVisibilityDoc();
          broadcastLenhCatChanged("mau_cong_doan_delete", id);
        } catch (err: any) {
          console.error("[LenhCat] Xóa mau_cong_doan lỗi:", err);
        }
      })();
    }
  }, [broadcastLenhCatChanged, syncMcdVisibilityDoc]);

  const themMauChiPhi = useCallback((mau: MauChiPhiItem) => {
    setDsMauChiPhi(prev => {
      const exists = prev.some(x => x.id === mau.id);
      const next = exists ? prev.map(x => x.id === mau.id ? mau : x) : [...prev, mau];
      safeSet(STORAGE_KEY_MCP, JSON.stringify(next));
      return next;
    });
    if (!LOCAL_ACCOUNT_MODE && isSupabaseEnabled) {
      (async () => {
        try {
          const { supabase } = await import("@/lib/supabase/client");
          if (!supabase) return;
          const { data, error } = await supabase
            .from("mau_chi_phi")
            .upsert(
              {
                id: mau.id,
                ten: mau.ten,
                chi_phi: mau.chiPhi,
                updated_at: new Date().toISOString(),
              },
              { onConflict: "id" }
            )
            .select("id");
          if (error || !Array.isArray(data) || data.length === 0) {
            toast.error(`Chưa lưu được bảng chi phí lên Supabase: ${error?.message || "Không có quyền ghi"}`);
            return;
          }
          broadcastLenhCatChanged("mau_chi_phi", mau.id);
        } catch (err: any) {
          console.error("[LenhCat] Lưu mau_chi_phi lỗi:", err);
        }
      })();
    }
  }, [broadcastLenhCatChanged]);

  const xoaMauChiPhi = useCallback((id: string) => {
    setDsMauChiPhi(prev => {
      const next = prev.filter(x => x.id !== id);
      safeSet(STORAGE_KEY_MCP, JSON.stringify(next));
      return next;
    });
    if (!LOCAL_ACCOUNT_MODE && isSupabaseEnabled) {
      (async () => {
        try {
          const { supabase } = await import("@/lib/supabase/client");
          if (!supabase) return;
          const { error } = await supabase.from("mau_chi_phi").delete().eq("id", id);
          if (error) {
            toast.error(`Chưa xóa được bảng chi phí trên Supabase: ${error.message}`);
            return;
          }
          broadcastLenhCatChanged("mau_chi_phi_delete", id);
        } catch (err: any) {
          console.error("[LenhCat] Xóa mau_chi_phi lỗi:", err);
        }
      })();
    }
  }, [broadcastLenhCatChanged]);
  const capNhatTrangThai = useCallback(async (id: string, tt: TrangThaiLenhCat, u: any) => {
    const baseList = dsLenhCatRef.current;
    const lenhHienTai = baseList.find(x => x.id === id);
    const isReopenFromCompleted = Boolean(lenhHienTai?.trangThai === "HoanThanh" && tt === "DangCat");
    const completedSyncPatch =
      tt === "HoanThanh" && lenhHienTai
        ? buildCompletedOrderSyncPatch(lenhHienTai)
        : undefined;
    const reopenSyncPatch =
      isReopenFromCompleted && lenhHienTai
        ? buildReopenedOrderPatch(lenhHienTai)
        : undefined;
    const effectivePatch = reopenSyncPatch || completedSyncPatch;

    const updatedOrder = lenhHienTai
      ? {
          ...lenhHienTai,
          trangThai: tt,
          ...(effectivePatch
            ? {
                ...(effectivePatch.phanCong ? { phanCong: effectivePatch.phanCong } : {}),
                ...(effectivePatch.dsMau ? { dsMau: effectivePatch.dsMau } : {}),
                ...(effectivePatch.tongSLThucTe !== undefined
                  ? { tongSLThucTe: effectivePatch.tongSLThucTe }
                  : {}),
                ...((effectivePatch as Partial<LenhCat>).bangCOGS
                  ? { bangCOGS: (effectivePatch as Partial<LenhCat>).bangCOGS }
                  : {}),
              }
            : {}),
        }
      : undefined;
    const nextList = baseList.map(x => (x.id === id && updatedOrder ? updatedOrder : x));
    dsLenhCatRef.current = nextList;
    saveLenhCatCache(nextList);
    setDsLenhCat(nextList);

    if (!LOCAL_ACCOUNT_MODE) {
      const { supabase } = await import("@/lib/supabase/client");
      if (!supabase) throw new Error("Supabase chưa kết nối");

      let remoteCogs: Record<string, any> | null = fullCogsCacheRef.current.get(id)?.bangCogs || null;
      if (isReopenFromCompleted && !remoteCogs) {
        const { data: fullRow, error: fullFetchErr } = await supabase
          .from("lenh_cat")
          .select("bang_cogs,updated_at")
          .eq("id", id)
          .maybeSingle();
        if (!fullFetchErr && fullRow?.bang_cogs && typeof fullRow.bang_cogs === "object") {
          remoteCogs = fullRow.bang_cogs as Record<string, any>;
          fullCogsCacheRef.current.set(id, {
            updatedAt: String(fullRow.updated_at || ""),
            bangCogs: remoteCogs,
          });
        }
      }

      const updatePayload: Record<string, unknown> = {
        trang_thai: tt,
        updated_at: new Date().toISOString(),
      };
      if (effectivePatch) {
        if (effectivePatch.phanCong) updatePayload.phan_cong = effectivePatch.phanCong;
        if (effectivePatch.dsMau) updatePayload.ds_mau = effectivePatch.dsMau;
        if (effectivePatch.tongSLThucTe !== undefined) {
          updatePayload.tong_sl_thuc_te = effectivePatch.tongSLThucTe;
        }
        if ((effectivePatch as Partial<LenhCat>).bangCOGS) {
          const mergedCogs = mergeAuthoritativeBangCogs({
            remoteCogs,
            currentOrder: lenhHienTai,
            patchOrder: effectivePatch as Partial<LenhCat>,
          }) as unknown as BangCOGS;
          updatePayload.bang_cogs = mergedCogs;
          fullCogsCacheRef.current.set(id, {
            updatedAt: String(updatePayload.updated_at),
            bangCogs: mergedCogs as Record<string, any>,
          });
        }
      }

      const writeRes = await updateOrInsertLenhCatRow({
        supabase,
        id,
        updatePayload,
        fallbackOrder: updatedOrder,
      });

      if (!writeRes.ok) {
        if (lenhHienTai) {
          const rolledBack = dsLenhCatRef.current.map(x => x.id === id ? lenhHienTai : x);
          dsLenhCatRef.current = rolledBack;
          saveLenhCatCache(rolledBack);
          setDsLenhCat(rolledBack);
        }
        const reason = writeRes.reason || "Không có quyền cập nhật hoặc không tìm thấy lệnh trên Supabase (RLS).";
        toast.error(`Chưa cập nhật được trạng thái ${id} lên Supabase: ${reason}`);
        throw new Error(reason);
      }
      if (writeRes.inserted) {
        updateHiddenLenhCatMap([id], null);
      }
      broadcastLenhCatChanged("status", id);
    }

    // Khi Lệnh cắt hoàn thành: Tự động chốt và chuyển công nợ toàn bộ công đoạn vào sổ công nợ
    if (tt === "HoanThanh" && updatedOrder) {
      dongBoToanBoCongNoTuLenhCat(updatedOrder);
    } else if (isReopenFromCompleted) {
      // Mở lại lệnh từ Hoàn thành -> Đang làm: chuyển công nợ chưa thanh toán sang "Đang làm" (SL về 0)
      reopenCongNoTuLenhCat(id);
    }
  }, [dongBoToanBoCongNoTuLenhCat, reopenCongNoTuLenhCat, broadcastLenhCatChanged]);
  const capNhatCongDoan = useCallback(async (lenhId: string, congDoanId: string, data: {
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
    tongSLThucTe?: number;
    trangThai?: TrangThaiLenhCat;
  }): Promise<boolean> => {
    // 1. Lấy thông tin bản ghi mới nhất từ ref (tránh mất dữ liệu khi gọi nối tiếp trong 1 tick)
    const baseList = dsLenhCatRef.current;
    const lcCurrent = baseList.find(x => x.id === lenhId);
    if (!lcCurrent) return false; // Không tìm thấy lệnh cắt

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

    const nextTongSLThucTe = data.tongSLThucTe !== undefined ? data.tongSLThucTe : lcCurrent.tongSLThucTe;
    const nextTrangThai = resolveConsistentLenhCatStatus({
      ...lcCurrent,
      phanCong: finalPhanCong,
      tongSLThucTe: nextTongSLThucTe,
      trangThai: data.trangThai ?? lcCurrent.trangThai,
    });

    const nextList = baseList.map(lc => lc.id === lenhId ? {
      ...lc,
      phanCong: finalPhanCong,
      ...(data.tongSLThucTe !== undefined ? { tongSLThucTe: data.tongSLThucTe } : {}),
      trangThai: nextTrangThai,
    } : lc);
    dsLenhCatRef.current = nextList;
    saveLenhCatCache(nextList);
    setDsLenhCat(nextList);

    const newPhanCong = finalPhanCong;

    // Đồng bộ Supabase (nguồn sự thật) trước, sau đó mới chốt công nợ sang bảng phan_cong
    if (newPhanCong && !LOCAL_ACCOUNT_MODE) {
      pendingWriteCountRef.current.set(lenhId, (pendingWriteCountRef.current.get(lenhId) || 0) + 1);
      const prevChain = perOrderWriteChainRef.current.get(lenhId) || Promise.resolve();
      const stageWriteTask = prevChain.catch(() => {}).then(async (): Promise<boolean> => {
        try {
          const { supabase } = await import("@/lib/supabase/client");
          if (supabase) {
            const lenhUpdatePayload: Record<string, any> = { phan_cong: newPhanCong };
            if (data.tongSLThucTe !== undefined) lenhUpdatePayload.tong_sl_thuc_te = data.tongSLThucTe;
            if (data.trangThai !== undefined || nextTrangThai !== lcCurrent.trangThai) {
              lenhUpdatePayload.trang_thai = nextTrangThai;
            }
            const fallbackStageOrder: LenhCat = {
              ...lcCurrent,
              phanCong: newPhanCong,
              ...(data.tongSLThucTe !== undefined ? { tongSLThucTe: data.tongSLThucTe } : {}),
              trangThai: nextTrangThai,
            };
            const writeRes = await updateOrInsertLenhCatRow({
              supabase,
              id: lenhId,
              updatePayload: lenhUpdatePayload,
              fallbackOrder: fallbackStageOrder,
            });
            if (!writeRes.ok) {
              if ((pendingWriteCountRef.current.get(lenhId) || 0) <= 1) {
                const rolledBack = dsLenhCatRef.current.map(lc => lc.id === lenhId ? lcCurrent : lc);
                dsLenhCatRef.current = rolledBack;
                saveLenhCatCache(rolledBack);
                setDsLenhCat(rolledBack);
              }
              console.error("[LenhCat] Đồng bộ phan_cong lên Supabase thất bại:", writeRes.reason);
              toast.error(`Chưa đồng bộ được khâu của ${lenhId} lên máy chủ: ${writeRes.reason}`);
              return false;
            }
            if (writeRes.inserted) {
              updateHiddenLenhCatMap([lenhId], null);
            }
            lastRemoteSyncAtRef.current = Date.now();
            broadcastLenhCatChanged("stage", lenhId);
          }
          return true;
        } catch (e: any) {
          if ((pendingWriteCountRef.current.get(lenhId) || 0) <= 1) {
            const rolledBack = dsLenhCatRef.current.map(lc => lc.id === lenhId ? lcCurrent : lc);
            dsLenhCatRef.current = rolledBack;
            saveLenhCatCache(rolledBack);
            setDsLenhCat(rolledBack);
          }
          console.error("[LenhCat] Đồng bộ phan_cong lên Supabase lỗi:", e);
          toast.error(`Lỗi mạng khi đồng bộ ${lenhId} lên Supabase.`);
          return false;
        }
      });

      const trackedChain = stageWriteTask.then(() => undefined, () => undefined);
      perOrderWriteChainRef.current.set(lenhId, trackedChain);
      try {
        const ok = await stageWriteTask;
        if (!ok) return false;
      } finally {
        const remaining = Math.max(0, (pendingWriteCountRef.current.get(lenhId) || 1) - 1);
        if (remaining === 0) {
          pendingWriteCountRef.current.delete(lenhId);
          if (perOrderWriteChainRef.current.get(lenhId) === trackedChain) {
            perOrderWriteChainRef.current.delete(lenhId);
          }
        } else {
          pendingWriteCountRef.current.set(lenhId, remaining);
        }
      }
    }

    if (congNoSyncInfo) {
      upsertTuLenhCat(congNoSyncInfo);
    }
    return true;
  }, [upsertTuLenhCat, broadcastLenhCatChanged]);

  const refreshLenhCat = useCallback(async () => {
    await fetchAndSyncFromSupabase(true);
  }, [fetchAndSyncFromSupabase]);

  const reset = useCallback(() => {
    // Không bao giờ xóa dữ liệu thật trên Supabase khi bấm Làm mới / Reset;
    // chỉ đồng bộ lại từ Supabase để bảo đảm không mất dữ liệu.
    void fetchAndSyncFromSupabase(true);
  }, [fetchAndSyncFromSupabase]);


  const getOrderById = useCallback(
    (id: string) => dsLenhCatRef.current.find((item) => item.id === id),
    []
  );

  const ensureLenhCatDetailLoaded = useCallback(async (id: string): Promise<LenhCat | undefined> => {
    const cleanId = String(id || "").trim();
    if (!cleanId) return undefined;
    const localItem = dsLenhCatRef.current.find((item) => item.id === cleanId);
    if (LOCAL_ACCOUNT_MODE || !isSupabaseEnabled) return localItem;
    if (fullCogsCacheRef.current.has(cleanId) && localItem) return localItem;

    const existingPromise = inFlightDetailRef.current.get(cleanId);
    if (existingPromise) return existingPromise;

    let task!: Promise<LenhCat | undefined>;
    task = (async (): Promise<LenhCat | undefined> => {
      try {
        const { supabase } = await import("@/lib/supabase/client");
        if (!supabase) return localItem;
        const { data, error } = await supabase
          .from("lenh_cat")
          .select("*")
          .eq("id", cleanId)
          .maybeSingle();
        if (error || !data) return localItem;
        if (data.bang_cogs && typeof data.bang_cogs === "object") {
          fullCogsCacheRef.current.set(cleanId, {
            updatedAt: String(data.updated_at || ""),
            bangCogs: data.bang_cogs as Record<string, any>,
          });
        }
        const hydrated = syncOrderWithDefault(mapLenhCatFromDB(data), DUMMY_DATA_MAP.get(cleanId));
        if ((pendingWriteCountRef.current.get(cleanId) || 0) === 0) {
          const nextList = dsLenhCatRef.current.some((item) => item.id === cleanId)
            ? dsLenhCatRef.current.map((item) => (item.id === cleanId ? hydrated : item))
            : [hydrated, ...dsLenhCatRef.current];
          dsLenhCatRef.current = nextList;
          setDsLenhCat(nextList);
          saveLenhCatCache(nextList);
        }
        return hydrated;
      } catch {
        return localItem;
      } finally {
        if (inFlightDetailRef.current.get(cleanId) === task) {
          inFlightDetailRef.current.delete(cleanId);
        }
      }
    })();

    inFlightDetailRef.current.set(cleanId, task);
    return task;
  }, []);

  const isLenhCatDetailHydrated = useCallback((id: string): boolean => {
    if (LOCAL_ACCOUNT_MODE || !isSupabaseEnabled) return true;
    const cleanId = String(id || "").trim();
    return Boolean(cleanId && fullCogsCacheRef.current.has(cleanId));
  }, []);

  // Không chặn render toàn app khi đang chờ Supabase (đã có localStorage cache render 0ms chống trắng trang)
  if (!isLoaded) return null;

  return (
    <LenhCatContext.Provider value={{ dsLenhCat, getOrderById, themLenhCat, restoreLenhCat, suaLenhCat, xoaLenhCat, anNhieuLenhCat, xoaNhieuLenhCat, refreshLenhCat, dsMauCongDoan, themMauCongDoan, xoaMauCongDoan, dsMauChiPhi, themMauChiPhi, xoaMauChiPhi, capNhatTrangThai, capNhatCongDoan, ensureLenhCatDetailLoaded, isLenhCatDetailHydrated, reset, loading }}>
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
      const order = ctx.getOrderById(id) || ctx.dsLenhCat.find(item => item.id === id);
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
      restoreLenhCat: async (...args: Parameters<typeof ctx.restoreLenhCat>) => {
        if (!hasAccountPermission(localActiveAccount(), "lenh-cat", "create", can)) throw new Error("Không có quyền khôi phục lệnh");
        return ctx.restoreLenhCat(...args);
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
