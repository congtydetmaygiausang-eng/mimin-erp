import type {
  BangCOGS,
  ChiPhiCoDinh,
  CoCheManPJ,
  LenhCat,
  LenhCatPhuLieu,
  LoaiLenh,
  LoaiSP,
  MauVai,
  PhanCongGiaCong,
  ThuongHieuLenhCat,
  TrangThaiLenhCat,
} from "./lenh-cat-store";

type SnapshotRecord = Record<string, unknown>;

export type RestoredLenhCatPayload = {
  order: LenhCat;
  cogsWithDocs: BangCOGS & { taiLieuSanXuat: Record<string, unknown> };
  dbRow: Record<string, unknown>;
};

function asRecord(value: unknown): SnapshotRecord {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {};
  }
  return value as SnapshotRecord;
}

function asArray<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

function pickValue<T = unknown>(source: SnapshotRecord, keys: string[], fallback?: SnapshotRecord): T | undefined {
  for (const key of keys) {
    if (source[key] !== undefined && source[key] !== null) {
      return source[key] as T;
    }
  }
  if (fallback) {
    for (const key of keys) {
      if (fallback[key] !== undefined && fallback[key] !== null) {
        return fallback[key] as T;
      }
    }
  }
  return undefined;
}

function toOptionalNumber(value: unknown): number | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  const num = Number(value);
  return Number.isFinite(num) ? num : undefined;
}

function toRequiredNumber(value: unknown, defaultValue = 0): number {
  const num = Number(value);
  return Number.isFinite(num) ? num : defaultValue;
}

/**
 * Chuẩn hóa chuỗi ngày (ISO YYYY-MM-DD hoặc DD/MM/YYYY) về YYYY-MM-DD.
 * Trả về chuỗi rỗng nếu không hợp lệ để khi ghi Supabase đổi thành null an toàn.
 */
export function normalizeDateForLenhCat(val: unknown): string {
  if (!val) return "";
  const s = String(val).trim();
  if (!s) return "";
  if (s.length >= 10 && /^\d{4}-\d{2}-\d{2}/.test(s)) {
    return s.slice(0, 10);
  }
  const parts = s.split("/");
  if (parts.length === 3 && parts[2].length === 4) {
    return `${parts[2]}-${parts[1].padStart(2, "0")}-${parts[0].padStart(2, "0")}`;
  }
  const d = new Date(s);
  if (!Number.isNaN(d.getTime())) {
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }
  return "";
}

/**
 * Kiểm tra xem snapshot JSON trong Audit Log đã ở định dạng camelCase gốc của app hay chưa.
 * Tránh chạy snakeToCamel đè lên snapshot đã có camelCase khiến các key map có dấu '_' bị đổi tên.
 */
export function isCamelCaseAuditSnapshot(value: unknown): boolean {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const rec = value as SnapshotRecord;
  return (
    "loaiLenh" in rec ||
    "maSP" in rec ||
    "tenSP" in rec ||
    "dsMau" in rec ||
    "phanCong" in rec ||
    "bangCOGS" in rec ||
    "tongSL" in rec ||
    "tenVT" in rec ||
    "maVT" in rec
  );
}

/**
 * Đóng gói đầy đủ phần tài liệu sản xuất và metadata mở rộng vào bang_cogs.taiLieuSanXuat
 * để khớp tuyệt đối với cấu trúc lưu trữ của LenhCatStore trên Supabase.
 */
export function buildRestoredTaiLieuSanXuat(
  order: Partial<LenhCat>,
  existingTaiLieu: SnapshotRecord = {}
): Record<string, unknown> {
  const rec = asRecord(order);
  const pick = <K extends keyof LenhCat>(key: K) => {
    const val = rec[key as string];
    return val !== undefined ? val : existingTaiLieu[key as string];
  };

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
    ...(pick("tongSLThucTeAo") !== undefined ? { tongSLThucTeAo: pick("tongSLThucTeAo") } : {}),
    ...(pick("tongSLThucTeQuan") !== undefined ? { tongSLThucTeQuan: pick("tongSLThucTeQuan") } : {}),
  };
}

/**
 * Chuẩn hóa bản ghi cũ từ Audit Log / cache / Supabase (hỗ trợ cả camelCase, snake_case và alias do snakeToCamel)
 * thành object LenhCat hoàn chỉnh + payload upsert bảng `lenh_cat` trên Supabase.
 */
export function prepareRestoredLenhCat(
  rawSnapshot: unknown,
  fallbackToday?: string
): RestoredLenhCatPayload {
  if (!rawSnapshot || typeof rawSnapshot !== "object" || Array.isArray(rawSnapshot)) {
    throw new Error("Dữ liệu cũ của lệnh cắt không hợp lệ hoặc bị trống.");
  }

  const item = rawSnapshot as SnapshotRecord;
  const id = String(item.id || "").trim();
  if (!id || id === "AUTO") {
    throw new Error("Thiếu mã lệnh cắt (id) hợp lệ trong bản sao lưu để khôi phục.");
  }

  const rawCogs = asRecord(pickValue(item, ["bangCOGS", "bangCogs", "bang_cogs"]));
  const tl = asRecord(rawCogs.taiLieuSanXuat ?? rawCogs.tai_lieu_san_xuat);

  const dateStr =
    normalizeDateForLenhCat(
      pickValue(item, ["ngayBatDau", "ngay_bat_dau", "ngayTao", "ngay_tao", "createdAt", "created_at"])
    ) ||
    normalizeDateForLenhCat(fallbackToday) ||
    new Date().toISOString().slice(0, 10);

  const normalizedHanHT = normalizeDateForLenhCat(
    pickValue(item, ["hanHoanThanh", "han_hoan_thanh"])
  );

  const dsMau = asArray<MauVai>(pickValue(item, ["dsMau", "ds_mau"]));
  const dsPhuLieu = asArray<LenhCatPhuLieu>(pickValue(item, ["dsPhuLieu", "ds_phu_lieu"]));
  const phanCong = asArray<PhanCongGiaCong[number]>(pickValue(item, ["phanCong", "phan_cong"]));
  const chiPhiCoDinh = asRecord(pickValue(item, ["chiPhiCoDinh", "chi_phi_co_dinh"])) as ChiPhiCoDinh;

  const baseOrder: LenhCat = {
    id,
    loaiLenh: (pickValue<string>(item, ["loaiLenh", "loai_lenh"]) || "HangNha") as LoaiLenh,
    thuongHieu: pickValue<ThuongHieuLenhCat>(item, ["thuongHieu", "thuong_hieu"], tl),
    donGiaPhiERP: toOptionalNumber(pickValue(item, ["donGiaPhiERP", "donGiaPhiErp", "don_gia_phi_erp"], tl)),
    coCheManPJ: pickValue<CoCheManPJ>(item, ["coCheManPJ", "coCheManPj", "co_che_man_pj"], tl),
    khachHang: pickValue<string>(item, ["khachHang", "khach_hang"]),
    loaiSP: (pickValue<string>(item, ["loaiSP", "loaiSp", "loai_sp"]) || "AoTru") as LoaiSP,
    maSP: String(pickValue(item, ["maSP", "maSp", "ma_sp"]) || ""),
    tenSP: String(pickValue(item, ["tenSP", "tenSp", "ten_sp"]) || ""),
    tongSL: toRequiredNumber(pickValue(item, ["tongSL", "tongSl", "tong_sl"]), 0),
    tongSLThucTe: toOptionalNumber(pickValue(item, ["tongSLThucTe", "tongSlThucTe", "tong_sl_thuc_te"])),
    tongSLThucTeAo: toOptionalNumber(
      pickValue(item, ["tongSLThucTeAo", "tongSlThucTeAo", "tong_sl_thuc_te_ao"], tl)
    ),
    tongSLThucTeQuan: toOptionalNumber(
      pickValue(item, ["tongSLThucTeQuan", "tongSlThucTeQuan", "tong_sl_thuc_te_quan"], tl)
    ),
    hanHoanThanh: normalizedHanHT,
    tiLeSize: String(pickValue(item, ["tiLeSize", "ti_le_size"]) || ""),
    dsMau,
    dsPhuLieu,
    mauCongDoan: pickValue<string>(item, ["mauCongDoan", "mau_cong_doan"]),
    phanCong,
    mauChiPhi: pickValue<string>(item, ["mauChiPhi", "mau_chi_phi"]),
    chiPhiCoDinh,
    bangCOGS: Object.keys(rawCogs).length > 0 ? (rawCogs as unknown as BangCOGS) : undefined,
    phuTrachCat: String(pickValue(item, ["phuTrachCat", "phu_trach_cat"]) || ""),
    phuTrachSX: pickValue<string>(item, ["phuTrachSX", "phuTrachSx", "phu_trach_sx"]),
    phuTrachSoDo: pickValue<string>(item, ["phuTrachSoDo", "phu_trach_so_do"], tl),
    ghiChu: pickValue<string>(item, ["ghiChu", "ghi_chu"]),
    trangThai: (pickValue<string>(item, ["trangThai", "trang_thai"]) || "DangCat") as TrangThaiLenhCat,
    phienBanDinhMuc: toRequiredNumber(
      pickValue(item, ["phienBanDinhMuc", "phien_ban_dinh_muc"]),
      1
    ),
    ngayTao: dateStr,
    ngayBatDau: dateStr,
    nguoiTao: pickValue<string>(item, ["nguoiTao", "nguoi_tao"]),

    loaiSoDoPhoi: pickValue<string>(item, ["loaiSoDoPhoi", "loai_so_do_phoi"], tl),
    daiSoDoAo: pickValue<string>(item, ["daiSoDoAo", "dai_so_do_ao"], tl),
    soDoAo: pickValue<string>(item, ["soDoAo", "so_do_ao"], tl),
    daiSoDoQuan: pickValue<string>(item, ["daiSoDoQuan", "dai_so_do_quan"], tl),
    soDoQuan: pickValue<string>(item, ["soDoQuan", "so_do_quan"], tl),
    soDoChinh: pickValue<string>(item, ["soDoChinh", "so_do_chinh"], tl),
    pdfSoDoChinh: pickValue<string>(item, ["pdfSoDoChinh", "pdf_so_do_chinh"], tl),
    khoSoDoChinh: pickValue<string>(item, ["khoSoDoChinh", "kho_so_do_chinh"], tl),
    daiSoDoChinh: pickValue<string>(item, ["daiSoDoChinh", "dai_so_do_chinh"], tl),
    soDoPhoi: pickValue<string>(item, ["soDoPhoi", "so_do_phoi"], tl),
    pdfSoDoPhoi: pickValue<string>(item, ["pdfSoDoPhoi", "pdf_so_do_phoi"], tl),
    khoSoDoPhoi: pickValue<string>(item, ["khoSoDoPhoi", "kho_so_do_phoi"], tl),
    daiSoDoPhoi: pickValue<string>(item, ["daiSoDoPhoi", "dai_so_do_phoi"], tl),
    ghiChuSoDoChinh: pickValue<string>(item, ["ghiChuSoDoChinh", "ghi_chu_so_do_chinh"], tl),
    ghiChuSoDoPhoi: pickValue<string>(item, ["ghiChuSoDoPhoi", "ghi_chu_so_do_phoi"], tl),
    daCoSoDo: Boolean(pickValue(item, ["daCoSoDo", "da_co_so_do"], tl) ?? false),
    hinhMauInTheu: pickValue<string>(item, ["hinhMauInTheu", "hinh_mau_in_theu"], tl),
    fileGocInTheu: pickValue<string>(item, ["fileGocInTheu", "file_goc_in_theu"], tl),
    ghiChuInTheu: pickValue<string>(item, ["ghiChuInTheu", "ghi_chu_in_theu"], tl),
    ghiChuKyThuat: pickValue<string>(item, ["ghiChuKyThuat", "ghi_chu_ky_thuat"], tl),
    hinhAnh:
      pickValue<string>(item, ["hinhAnh", "hinh_anh"], tl) ||
      dsMau[0]?.img,
    daAn: Boolean(pickValue(item, ["daAn", "da_an"], tl) ?? false),
  };

  if (!baseOrder.maSP && !baseOrder.tenSP && dsMau.length === 0) {
    throw new Error(`Bản sao lưu của ${id} thiếu thông tin sản phẩm/màu sắc.`);
  }

  const cogsWithDocs: BangCOGS & { taiLieuSanXuat: Record<string, unknown> } = {
    tongTienVai: toRequiredNumber(rawCogs.tongTienVai ?? rawCogs.tong_tien_vai, 0),
    tongTienPhuLieu: toRequiredNumber(rawCogs.tongTienPhuLieu ?? rawCogs.tong_tien_phu_lieu, 0),
    giaCong1SP: toRequiredNumber(rawCogs.giaCong1SP ?? rawCogs.gia_cong_1_sp, 0),
    tongChiPhiCoDinh: toRequiredNumber(rawCogs.tongChiPhiCoDinh ?? rawCogs.tong_chi_phi_co_dinh, 0),
    giaVonBinhQuan: toRequiredNumber(rawCogs.giaVonBinhQuan ?? rawCogs.gia_von_binh_quan, 0),
    ...(rawCogs as unknown as Partial<BangCOGS>),
    taiLieuSanXuat: buildRestoredTaiLieuSanXuat(baseOrder, tl),
  };

  const fullOrder: LenhCat = {
    ...baseOrder,
    bangCOGS: cogsWithDocs,
  };

  const dbRow: Record<string, unknown> = {
    id,
    loai_lenh: fullOrder.loaiLenh,
    khach_hang: fullOrder.khachHang ?? null,
    loai_sp: fullOrder.loaiSP,
    ma_sp: fullOrder.maSP,
    ten_sp: fullOrder.tenSP,
    tong_sl: fullOrder.tongSL,
    tong_sl_thuc_te: fullOrder.tongSLThucTe ?? null,
    han_hoan_thanh: normalizedHanHT || null,
    ti_le_size: fullOrder.tiLeSize,
    ds_mau: fullOrder.dsMau,
    ds_phu_lieu: fullOrder.dsPhuLieu,
    mau_cong_doan: fullOrder.mauCongDoan ?? null,
    phan_cong: fullOrder.phanCong,
    mau_chi_phi: fullOrder.mauChiPhi ?? null,
    chi_phi_co_dinh: fullOrder.chiPhiCoDinh,
    bang_cogs: cogsWithDocs,
    phu_trach_cat: fullOrder.phuTrachCat,
    phu_trach_sx: fullOrder.phuTrachSX ?? null,
    ghi_chu: fullOrder.ghiChu ?? null,
    trang_thai: fullOrder.trangThai,
    phien_ban_dinh_muc: fullOrder.phienBanDinhMuc,
    ngay_tao: dateStr || null,
    nguoi_tao: fullOrder.nguoiTao ?? null,
  };

  return {
    order: fullOrder,
    cogsWithDocs,
    dbRow,
  };
}
