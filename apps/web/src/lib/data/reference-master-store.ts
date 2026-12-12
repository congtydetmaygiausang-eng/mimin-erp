export type RefStatus = "active" | "inactive";

export interface LoaiSanPhamRef {
  id: string;
  ma: string;
  ten: string;
  nhom: "Áo" | "Bộ" | "Quần" | "Phụ kiện";
  coQuan: boolean;
  coNut: boolean;
  coBoCo: boolean;
  dmVaiMacDinh: number;
  dvt: string;
  thuTu: number;
  trangThai: RefStatus;
  ghiChu: string;
}

export interface LoaiHangNccRef {
  id: string;
  ma: string;
  ten: string;
  nhom: "Vật tư" | "Dịch vụ" | "Tài chính";
  dvtChinh: string;
  moTa: string;
  thuTu: number;
  trangThai: RefStatus;
}

export interface DanhMucPhuLieuRef {
  id: string;
  ma: string;
  ten: string;
  nhom: "Bo cổ" | "Nút" | "Lưng thun" | "Dây kéo" | "Bao bì" | "Nhãn / Thẻ bài" | "Phụ liệu khác";
  dvtMacDinh: string;
  thuongHieu: "Chung" | "Polomimin" | "ManPJ";
  apDungCho: string;
  thuTu: number;
  trangThai: RefStatus;
  ghiChu: string;
}

export interface LoaiGiaCongRef {
  id: string;
  ma: string;
  ten: string;
  congDoan: string;
  donViTinh: string;
  donGiaThamKhao: number;
  thuTu: number;
  trangThai: RefStatus;
  ghiChu: string;
}

export interface ReferenceCatalogStoreData {
  loaiSanPham: LoaiSanPhamRef[];
  loaiHangNcc: LoaiHangNccRef[];
  danhMucPhuLieu: DanhMucPhuLieuRef[];
  loaiGiaCong: LoaiGiaCongRef[];
}

export const REF_CATALOG_STORAGE_KEY = "mimin_ref_catalogs_v1";
export const REF_CATALOG_CHANGED_EVENT = "mimin:ref-catalogs-changed";

export const DEFAULT_LOAI_SAN_PHAM: LoaiSanPhamRef[] = [
  { id: "lsp-1", ma: "LSP-BO-TRU", ten: "Bộ Trụ", nhom: "Bộ", coQuan: true, coNut: true, coBoCo: true, dmVaiMacDinh: 0.56, dvt: "Bộ", thuTu: 1, trangThai: "active", ghiChu: "Áo trụ + Quần đồng bộ/phối màu, có nút + thun quần + dây kéo" },
  { id: "lsp-2", ma: "LSP-AO-TRU-M", ten: "Áo Trụ M", nhom: "Áo", coQuan: false, coNut: true, coBoCo: true, dmVaiMacDinh: 0.21, dvt: "Cái", thuTu: 2, trangThai: "active", ghiChu: "Áo polo trụ form M, có bo cổ + nút" },
  { id: "lsp-3", ma: "LSP-AO-TRU", ten: "Áo Trụ lẻ", nhom: "Áo", coQuan: false, coNut: true, coBoCo: true, dmVaiMacDinh: 0.28, dvt: "Cái", thuTu: 3, trangThai: "active", ghiChu: "Áo trụ bán lẻ, có bo cổ + nút" },
  { id: "lsp-4", ma: "LSP-BO-TRON", ten: "Bộ Tròn", nhom: "Bộ", coQuan: true, coNut: false, coBoCo: true, dmVaiMacDinh: 0.52, dvt: "Bộ", thuTu: 4, trangThai: "active", ghiChu: "Áo cổ tròn + Quần, có bo cổ + thun quần + dây kéo, không nút" },
  { id: "lsp-5", ma: "LSP-AO-TRON", ten: "Áo Tròn lẻ", nhom: "Áo", coQuan: false, coNut: false, coBoCo: true, dmVaiMacDinh: 0.24, dvt: "Cái", thuTu: 5, trangThai: "active", ghiChu: "Áo cổ tròn, có bo cổ, không nút/thun" },
  { id: "lsp-6", ma: "LSP-QUAN", ten: "Quần", nhom: "Quần", coQuan: true, coNut: false, coBoCo: false, dmVaiMacDinh: 0.28, dvt: "Cái", thuTu: 6, trangThai: "active", ghiChu: "Quần rời, dùng thun quần + dây kéo" },
  { id: "lsp-7", ma: "LSP-PHU-KIEN", ten: "Phụ kiện", nhom: "Phụ kiện", coQuan: false, coNut: false, coBoCo: false, dmVaiMacDinh: 0.1, dvt: "Cái", thuTu: 7, trangThai: "active", ghiChu: "Phụ kiện may mặc khác" },
];

export const DEFAULT_LOAI_HANG_NCC: LoaiHangNccRef[] = [
  { id: "ncc-cat-1", ma: "NCC-DET-SOI", ten: "Dệt & Sợi", nhom: "Vật tư", dvtChinh: "kg", moTa: "Cung cấp sợi, dệt vải mộc", thuTu: 1, trangThai: "active" },
  { id: "ncc-cat-2", ma: "NCC-NHUOM", ten: "Nhuộm", nhom: "Dịch vụ", dvtChinh: "kg", moTa: "Xưởng nhuộm màu vải chính & bo cổ", thuTu: 2, trangThai: "active" },
  { id: "ncc-cat-3", ma: "NCC-BO-CO", ten: "Bo cổ", nhom: "Vật tư", dvtChinh: "cái / kg", moTa: "Dệt bo cổ trơn, bo cổ sọc theo màu vải", thuTu: 3, trangThai: "active" },
  { id: "ncc-cat-4", ma: "NCC-PHU-LIEU", ten: "Phụ liệu & Bao bì", nhom: "Vật tư", dvtChinh: "cái / cuộn", moTa: "Nút, dây kéo, thun quần, bao bì, nhãn ép, thẻ bài, dây xỏ mác", thuTu: 4, trangThai: "active" },
  { id: "ncc-cat-5", ma: "NCC-GIA-CONG", ten: "Gia công ngoài", nhom: "Dịch vụ", dvtChinh: "SP", moTa: "Xưởng nhận cắt, in/thêu, may áo, may quần, khuy nút, ủi", thuTu: 5, trangThai: "active" },
  { id: "ncc-cat-6", ma: "NCC-CONG-NO", ten: "Cơ công nợ", nhom: "Tài chính", dvtChinh: "VNĐ", moTa: "Nhóm NCC đang phát sinh công nợ cần đối soát", thuTu: 6, trangThai: "active" },
  { id: "ncc-cat-7", ma: "NCC-KHAC", ten: "Khác", nhom: "Vật tư", dvtChinh: "Lô", moTa: "Vật tư phụ trợ hoặc dịch vụ khác", thuTu: 7, trangThai: "active" },
];

export const DEFAULT_DANH_MUC_PHU_LIEU: DanhMucPhuLieuRef[] = [
  { id: "pl-cat-1", ma: "DM-BO-CO", ten: "Bo cổ", nhom: "Bo cổ", dvtMacDinh: "Cái", thuongHieu: "Chung", apDungCho: "Áo Trụ, Bộ Trụ, Áo Tròn, Bộ Tròn", thuTu: 1, trangThai: "active", ghiChu: "Đồng bộ 1-1 theo màu vải Kho Vải" },
  { id: "pl-cat-2", ma: "DM-NUT", ten: "Nút", nhom: "Nút", dvtMacDinh: "Cái", thuongHieu: "Chung", apDungCho: "Áo Trụ, Bộ Trụ (3 nút/áo)", thuTu: 2, trangThai: "active", ghiChu: "Nút đồng màu với Màu Áo" },
  { id: "pl-cat-3", ma: "DM-THUN", ten: "Thun quần (PL-110)", nhom: "Lưng thun", dvtMacDinh: "Mét / Cái", thuongHieu: "Chung", apDungCho: "Bộ Trụ, Bộ Tròn, Quần", thuTu: 3, trangThai: "active", ghiChu: "Định mức ~0.85m/quần" },
  { id: "pl-cat-4", ma: "DM-DAY-KEO", ten: "Dây kéo", nhom: "Dây kéo", dvtMacDinh: "Cái", thuongHieu: "Chung", apDungCho: "Bộ Trụ, Bộ Tròn, Quần", thuTu: 4, trangThai: "active", ghiChu: "1 dây kéo / 1 quần" },
  { id: "pl-cat-5", ma: "DM-BAOBI-POLO", ten: "Bao bì Polomimin (BAOBI_GIAY)", nhom: "Bao bì", dvtMacDinh: "Cái", thuongHieu: "Polomimin", apDungCho: "Tất cả SP thương hiệu Polomimin", thuTu: 5, trangThai: "active", ghiChu: "Mã kho: BAOBI_GIAY" },
  { id: "pl-cat-6", ma: "DM-BAOBI-MANPJ", ten: "Bao bì ManPJ (PL-115)", nhom: "Bao bì", dvtMacDinh: "Cái", thuongHieu: "ManPJ", apDungCho: "Tất cả SP thương hiệu ManPJ", thuTu: 6, trangThai: "active", ghiChu: "Mã kho: PL-115" },
  { id: "pl-cat-7", ma: "DM-NHAN-POLO", ten: "Nhãn size ép Polomimin (PL-111)", nhom: "Nhãn / Thẻ bài", dvtMacDinh: "Cái", thuongHieu: "Polomimin", apDungCho: "Tất cả SP thương hiệu Polomimin", thuTu: 7, trangThai: "active", ghiChu: "Mã kho: PL-111" },
  { id: "pl-cat-8", ma: "DM-NHAN-MANPJ", ten: "Nhãn size ép Man PJ (PL-116)", nhom: "Nhãn / Thẻ bài", dvtMacDinh: "Cái", thuongHieu: "ManPJ", apDungCho: "Tất cả SP thương hiệu ManPJ", thuTu: 8, trangThai: "active", ghiChu: "Mã kho: PL-116" },
  { id: "pl-cat-9", ma: "DM-THEBAI-POLO", ten: "Thẻ bài Polomimin (PL-114)", nhom: "Nhãn / Thẻ bài", dvtMacDinh: "Cái", thuongHieu: "Polomimin", apDungCho: "Tất cả SP thương hiệu Polomimin", thuTu: 9, trangThai: "active", ghiChu: "Mã kho: PL-114" },
  { id: "pl-cat-10", ma: "DM-THEBAI-MANPJ", ten: "Thẻ bài Man PJ (PL-117)", nhom: "Nhãn / Thẻ bài", dvtMacDinh: "Cái", thuongHieu: "ManPJ", apDungCho: "Tất cả SP thương hiệu ManPJ", thuTu: 10, trangThai: "active", ghiChu: "Mã kho: PL-117" },
  { id: "pl-cat-11", ma: "DM-GIAY-CO", ten: "Giấy cổ tròn / Giấy cổ trụ", nhom: "Bao bì", dvtMacDinh: "Cái", thuongHieu: "Chung", apDungCho: "Định hình cổ áo khi đóng gói", thuTu: 11, trangThai: "active", ghiChu: "GIAYCOTRON / GIAYCOVUONG" },
  { id: "pl-cat-12", ma: "DM-DAYXOMAC", ten: "Dây xỏ mác / Túi lót", nhom: "Phụ liệu khác", dvtMacDinh: "Cái", thuongHieu: "Chung", apDungCho: "Đóng gói & treo thẻ bài", thuTu: 12, trangThai: "active", ghiChu: "DAYXOMAC / PL-113" },
];

export const DEFAULT_LOAI_GIA_CONG: LoaiGiaCongRef[] = [
  { id: "gc-1", ma: "GC-CAT", ten: "Gia công Tổ Cắt", congDoan: "Cắt", donViTinh: "SP", donGiaThamKhao: 1500, thuTu: 1, trangThai: "active", ghiChu: "Trải vải, cắt theo sơ đồ & chốt SL thực tế" },
  { id: "gc-2", ma: "GC-IN-THEU", ten: "Gia công In / Thêu", congDoan: "In/Thêu", donViTinh: "SP", donGiaThamKhao: 3500, thuTu: 2, trangThai: "active", ghiChu: "In lụa, in PET, thêu logo ngực/tay" },
  { id: "gc-3", ma: "GC-MAY-AO", ten: "Gia công May Áo", congDoan: "May", donViTinh: "SP", donGiaThamKhao: 18000, thuTu: 3, trangThai: "active", ghiChu: "Ráp thân, tra cổ trụ/tròn, viền lai" },
  { id: "gc-4", ma: "GC-MAY-QUAN", ten: "Gia công May Quần", congDoan: "May", donViTinh: "SP", donGiaThamKhao: 14000, thuTu: 4, trangThai: "active", ghiChu: "Ráp ống, vào lưng thun, may túi/dây kéo" },
  { id: "gc-5", ma: "GC-KHUY-NUT", ten: "Gia công Khuy Nút", congDoan: "Khuy nút", donViTinh: "SP", donGiaThamKhao: 1200, thuTu: 5, trangThai: "active", ghiChu: "Thùa khuy, đơm 3 nút trụ áo" },
  { id: "gc-6", ma: "GC-QC", ten: "Kiểm tra chất lượng (QC)", congDoan: "QC", donViTinh: "SP", donGiaThamKhao: 1000, thuTu: 6, trangThai: "active", ghiChu: "Nhặt chỉ, kiểm lỗi đường may & thông số" },
  { id: "gc-7", ma: "GC-UI", ten: "Gia công Ủi hơi", congDoan: "Ủi", donViTinh: "SP", donGiaThamKhao: 1200, thuTu: 7, trangThai: "active", ghiChu: "Ủi phẳng form áo/quần trước đóng gói" },
  { id: "gc-8", ma: "GC-DONG-GOI", ten: "Đóng gói nhập kho", congDoan: "Đóng gói", donViTinh: "SP", donGiaThamKhao: 1000, thuTu: 8, trangThai: "active", ghiChu: "Bắn thẻ bài, lót giấy cổ, vào bao bì & nhập kho TP" },
];

export function getDefaultReferenceCatalogs(): ReferenceCatalogStoreData {
  return {
    loaiSanPham: DEFAULT_LOAI_SAN_PHAM,
    loaiHangNcc: DEFAULT_LOAI_HANG_NCC,
    danhMucPhuLieu: DEFAULT_DANH_MUC_PHU_LIEU,
    loaiGiaCong: DEFAULT_LOAI_GIA_CONG,
  };
}

export function readReferenceCatalogs(): ReferenceCatalogStoreData {
  const defaults = getDefaultReferenceCatalogs();
  if (typeof window === "undefined") return defaults;
  try {
    const raw = localStorage.getItem(REF_CATALOG_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<ReferenceCatalogStoreData>;
    return {
      loaiSanPham: Array.isArray(parsed.loaiSanPham) && parsed.loaiSanPham.length > 0 ? parsed.loaiSanPham : defaults.loaiSanPham,
      loaiHangNcc: Array.isArray(parsed.loaiHangNcc) && parsed.loaiHangNcc.length > 0 ? parsed.loaiHangNcc : defaults.loaiHangNcc,
      danhMucPhuLieu: Array.isArray(parsed.danhMucPhuLieu) && parsed.danhMucPhuLieu.length > 0 ? parsed.danhMucPhuLieu : defaults.danhMucPhuLieu,
      loaiGiaCong: Array.isArray(parsed.loaiGiaCong) && parsed.loaiGiaCong.length > 0 ? parsed.loaiGiaCong : defaults.loaiGiaCong,
    };
  } catch {
    return defaults;
  }
}

export function saveReferenceCatalogs(next: ReferenceCatalogStoreData): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(REF_CATALOG_STORAGE_KEY, JSON.stringify(next));
  window.dispatchEvent(new CustomEvent(REF_CATALOG_CHANGED_EVENT));
}

export function resetReferenceCatalogs(): ReferenceCatalogStoreData {
  const defaults = getDefaultReferenceCatalogs();
  saveReferenceCatalogs(defaults);
  return defaults;
}

export function getActiveLoaiSanPhamList(): LoaiSanPhamRef[] {
  return readReferenceCatalogs()
    .loaiSanPham.filter((r) => r.trangThai === "active")
    .sort((a, b) => a.thuTu - b.thuTu);
}

export function getActiveLoaiSanPhamOptions(): string[] {
  return getActiveLoaiSanPhamList().map((r) => r.ten);
}

export function getLoaiSanPhamRule(ten?: string | null): LoaiSanPhamRef | undefined {
  const key = String(ten || "").trim().toLowerCase();
  if (!key) return undefined;
  return readReferenceCatalogs().loaiSanPham.find((r) => r.ten.trim().toLowerCase() === key);
}

export function getActiveLoaiHangNccOptions(): string[] {
  return readReferenceCatalogs()
    .loaiHangNcc.filter((r) => r.trangThai === "active")
    .sort((a, b) => a.thuTu - b.thuTu)
    .map((r) => r.ten);
}

export function getActivePhuLieuGroupOptions(): string[] {
  const groups = readReferenceCatalogs()
    .danhMucPhuLieu.filter((r) => r.trangThai === "active")
    .sort((a, b) => a.thuTu - b.thuTu)
    .map((r) => r.nhom);
  return Array.from(new Set(groups));
}

export function getActiveLoaiGiaCongOptions(): LoaiGiaCongRef[] {
  return readReferenceCatalogs()
    .loaiGiaCong.filter((r) => r.trangThai === "active")
    .sort((a, b) => a.thuTu - b.thuTu);
}
