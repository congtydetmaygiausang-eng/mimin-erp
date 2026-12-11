export type KhauBaoCao = "cat" | "khuy_nut" | "ui" | "gap_xep" | "media" | "khac";

export interface KhauBaoCaoDef {
  key: KhauBaoCao;
  label: string;
  shortLabel: string;
  unit: string;
  quantityLabel: string;
  isGarmentFlow: boolean;
  description: string;
  order: number;
}

export const KHAU_BAO_CAO_DEFS: readonly KhauBaoCaoDef[] = [
  {
    key: "cat",
    label: "Cắt",
    shortLabel: "Cắt",
    unit: "SP",
    quantityLabel: "Sản lượng đã cắt (SP)",
    isGarmentFlow: true,
    description: "Tổ Cắt bàn cắt theo lệnh sản xuất",
    order: 1,
  },
  {
    key: "khuy_nut",
    label: "Khuy nút",
    shortLabel: "Khuy nút",
    unit: "SP",
    quantityLabel: "Sản lượng khuy nút (SP)",
    isGarmentFlow: true,
    description: "Đóng nút, thùa khuy hoàn thiện",
    order: 2,
  },
  {
    key: "ui",
    label: "Ủi",
    shortLabel: "Ủi",
    unit: "SP",
    quantityLabel: "Sản lượng đã ủi (SP)",
    isGarmentFlow: true,
    description: "Ủi hơi thành phẩm",
    order: 3,
  },
  {
    key: "gap_xep",
    label: "Gấp xếp",
    shortLabel: "Gấp xếp",
    unit: "SP",
    quantityLabel: "Sản lượng gấp xếp / đóng gói (SP)",
    isGarmentFlow: true,
    description: "Gấp xếp, gắn thẻ bài, đóng bao bì",
    order: 4,
  },
  {
    key: "media",
    label: "Media",
    shortLabel: "Media",
    unit: "mã ảnh",
    quantityLabel: "Số lượng mã ảnh đã hoàn tất",
    isGarmentFlow: false,
    description: "Chụp, chỉnh sửa & hoàn tất mã ảnh sản phẩm",
    order: 5,
  },
  {
    key: "khac",
    label: "Khác",
    shortLabel: "Khác",
    unit: "SP",
    quantityLabel: "Số lượng hoàn thành",
    isGarmentFlow: false,
    description: "Công việc khác (May mẫu, QC, Kho, phụ trợ...)",
    order: 6,
  },
] as const;

export const KHAU_DEF_MAP = new Map<KhauBaoCao, KhauBaoCaoDef>(
  KHAU_BAO_CAO_DEFS.map((item) => [item.key, item])
);

export type DinhMucKhauMap = Record<KhauBaoCao, number>;

export const DEFAULT_DINH_MUC_KHAU: DinhMucKhauMap = {
  cat: 0,
  khuy_nut: 0,
  ui: 0,
  gap_xep: 0,
  media: 0,
  khac: 0,
};

export const BAO_CAO_STORAGE_KEY = "mimin_bao_cao_cong_viec_v1";
export const BAO_CAO_PENDING_STORAGE_KEY = "mimin_bao_cao_cong_viec_pending_v1";
export const DINH_MUC_KHAU_STORAGE_KEY = "mimin_cau_hinh_dinh_muc_khau_v1";
export const DINH_MUC_KHAU_FALLBACK_DOC_ID = "__cau_hinh_dinh_muc_khau_v1__";

export type TrangThaiDuyetBaoCao = "da_gui" | "da_duyet";

export interface BaoCaoChiTietLoaiSP {
  aoTron: number;
  aoTru: number;
  boTron: number;
  boTru: number;
}

export interface BaoCaoCatMaItem {
  maHang: string;
  daTraiXong: boolean;
}

export interface BaoCaoCatDetail {
  soBanTrai: number;
  soMa: number;
  maList: BaoCaoCatMaItem[];
}

export interface BaoCaoKhuyNutDetail {
  soMau: number;
  tongSoAo: number;
}

export const EMPTY_CHI_TIET_LOAI_SP: BaoCaoChiTietLoaiSP = {
  aoTron: 0,
  aoTru: 0,
  boTron: 0,
  boTru: 0,
};

export function isBreakdownStage(khau: KhauBaoCao): boolean {
  return khau === "ui" || khau === "gap_xep";
}

export type NhomCongViecPhu = "kiem_hang" | "kho_van" | "khac";

export interface KhauPhuPreset {
  key: NhomCongViecPhu;
  label: string;
  shortLabel: string;
  unit: string;
  defaultTaskTitle: string;
  quantityLabel: string;
  description: string;
}

export const KHAU_PHU_PRESETS: readonly KhauPhuPreset[] = [
  {
    key: "kiem_hang",
    label: "Kiểm hàng / Gia công",
    shortLabel: "Kiểm hàng",
    unit: "SP",
    defaultTaskTitle: "Kiểm hàng / Kiểm đếm gia công",
    quantityLabel: "Số lượng đã kiểm / nhận (SP)",
    description: "Kiểm đếm hàng gia công (Áo, Quần, In/Thêu), soi lỗi & chốt đạt",
  },
  {
    key: "kho_van",
    label: "Kho / Đóng hàng giao",
    shortLabel: "Kho / Giao",
    unit: "đơn",
    defaultTaskTitle: "Kho vận / Soạn & đóng hàng giao",
    quantityLabel: "Số đơn / cây vải đã xử lý",
    description: "Nhập xuất kho vải/phụ liệu, soạn đơn & giao hàng",
  },
] as const;

export const KHAU_PHU_MAP = new Map<NhomCongViecPhu, KhauPhuPreset>(
  KHAU_PHU_PRESETS.map((p) => [p.key, p])
);

export interface BaoCaoImageItem {
  id: string;
  name: string;
  type: string;
  size: number;
  dataUrl: string;
  category: string;
  uploadedAt: string;
}

export interface BaoCaoCongViecRecord {
  id: string;
  maNV: string;
  hoTen: string;
  boPhan: string;
  ngay: string; // YYYY-MM-DD
  chamCongId?: string;
  khau: KhauBaoCao;
  nhomCongViec?: NhomCongViecPhu;
  lenhCatId?: string;
  maSP?: string;
  maHangList?: string[];
  tenCongViec?: string;
  catDetail?: BaoCaoCatDetail;
  khuyNutDetail?: BaoCaoKhuyNutDetail;
  mauSac?: string;
  chiTiet?: BaoCaoChiTietLoaiSP;
  lamChungNhom?: boolean;
  dongDoiCungLam?: string[];
  nhomBanId?: string;
  hinhAnh?: BaoCaoImageItem[];
  sanLuong: number;
  sanLuongLoi: number;
  soGioLam: number;
  dinhMucNgay: number;
  ghiChu: string;
  trangThaiDuyet: TrangThaiDuyetBaoCao;
  authUserId?: string;
  updatedBy?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface BaoCaoDraftItem {
  id?: string;
  khau: KhauBaoCao;
  nhomCongViec?: NhomCongViecPhu;
  lenhCatId?: string;
  maSP?: string;
  maHangList?: string[];
  tenCongViec?: string;
  soBanTrai?: number | string;
  soMaCat?: number | string;
  catMaList?: BaoCaoCatMaItem[];
  soMauKhuyNut?: number | string;
  tongSoAo?: number | string;
  mauSac?: string;
  chiTiet?: {
    aoTron?: number | string;
    aoTru?: number | string;
    boTron?: number | string;
    boTru?: number | string;
  };
  lamChungNhom?: boolean;
  dongDoiCungLam?: string[];
  nhomBanId?: string;
  hinhAnh?: BaoCaoImageItem[];
  sanLuong: number | string;
  sanLuongLoi?: number | string;
  soGioLam: number | string;
  ghiChu?: string;
}

export function normalizeEmpCode(code?: string | null): string {
  return String(code || "")
    .replace(/[^a-zA-Z0-9]/g, "")
    .toUpperCase();
}

export function isValidKhauBaoCao(raw: unknown): raw is KhauBaoCao {
  return (
    raw === "cat" ||
    raw === "khuy_nut" ||
    raw === "ui" ||
    raw === "gap_xep" ||
    raw === "media" ||
    raw === "khac"
  );
}

export function parseNonNegativeInt(raw: unknown): number | null {
  if (typeof raw === "number") {
    if (!Number.isFinite(raw) || raw < 0) return null;
    return Math.round(raw);
  }
  const str = String(raw ?? "").trim();
  if (!str || /^-/.test(str)) return null;
  if (/^\d{1,3}([.,\s]\d{3})+$/.test(str)) {
    const num = Number.parseInt(str.replace(/[.,\s]/g, ""), 10);
    return Number.isFinite(num) && num >= 0 ? num : null;
  }
  if (!/^\d+([.,]\d+)?$/.test(str)) return null;
  const num = Number(str.replace(",", "."));
  return Number.isFinite(num) && num >= 0 ? Math.round(num) : null;
}

export function parseWorkingHours(raw: unknown): number {
  const str = String(raw ?? "").trim().replace(",", ".");
  const num = Number(str);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.min(24, Math.round(num * 100) / 100);
}

export function mergeDinhMucKhau(
  defaults: DinhMucKhauMap,
  ...sources: Array<Record<string, unknown> | null | undefined>
): DinhMucKhauMap {
  const next: DinhMucKhauMap = { ...defaults };
  for (const src of sources) {
    if (!src || typeof src !== "object" || Array.isArray(src)) continue;
    for (const def of KHAU_BAO_CAO_DEFS) {
      if (!(def.key in src)) continue;
      const parsed = parseNonNegativeInt(src[def.key]);
      if (parsed !== null) {
        next[def.key] = parsed;
      }
    }
  }
  return next;
}

/**
 * Ước tính giờ làm thực tế từ bản ghi chấm công (trừ 1.5h nghỉ trưa nếu ca kéo dài > 6h).
 */
export function estimateAttendanceHours(record?: {
  gioVao?: string;
  gioRa?: string;
  soGioTangCa?: number;
}): number {
  const ot = Math.max(0, Number(record?.soGioTangCa) || 0);
  if (record?.gioVao && record?.gioRa) {
    const [inH, inM] = record.gioVao.split(":").map(Number);
    const [outH, outM] = record.gioRa.split(":").map(Number);
    if (
      Number.isFinite(inH) &&
      Number.isFinite(inM) &&
      Number.isFinite(outH) &&
      Number.isFinite(outM)
    ) {
      const spanHours = (outH * 60 + outM - (inH * 60 + inM)) / 60;
      if (spanHours > 0) {
        const netShift = spanHours > 6 ? Math.max(0, spanHours - 1.5) : spanHours;
        return Math.min(24, Math.round((netShift + ot) * 100) / 100);
      }
    }
  }
  return Math.min(24, Math.round((8.5 + ot) * 100) / 100);
}

export function normalizeBreakdownChiTiet(raw: unknown): BaoCaoChiTietLoaiSP {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ...EMPTY_CHI_TIET_LOAI_SP };
  }
  const obj = raw as Record<string, unknown>;
  return {
    aoTron: parseNonNegativeInt(obj.aoTron ?? obj.ao_tron) ?? 0,
    aoTru: parseNonNegativeInt(obj.aoTru ?? obj.ao_tru) ?? 0,
    boTron: parseNonNegativeInt(obj.boTron ?? obj.bo_tron) ?? 0,
    boTru: parseNonNegativeInt(obj.boTru ?? obj.bo_tru) ?? 0,
  };
}

export function sumBreakdownChiTiet(ct?: BaoCaoChiTietLoaiSP | null): number {
  if (!ct) return 0;
  return (ct.aoTron || 0) + (ct.aoTru || 0) + (ct.boTron || 0) + (ct.boTru || 0);
}

function normalizeMaHangList(rawList: unknown, fallbackMaSP?: unknown): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const pushItem = (val: unknown) => {
    const clean = String(val ?? "").trim();
    if (!clean) return;
    const key = clean.toUpperCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(clean);
    }
  };
  if (Array.isArray(rawList)) {
    rawList.forEach(pushItem);
  }
  if (out.length === 0 && typeof fallbackMaSP === "string" && fallbackMaSP.trim()) {
    fallbackMaSP
      .split(",")
      .map((s) => s.trim())
      .forEach(pushItem);
  }
  return out;
}

function normalizeCatDetail(raw: unknown): BaoCaoCatDetail | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const obj = raw as Record<string, unknown>;
  const rawMaList = obj.maList ?? obj.ma_list;
  const maList: BaoCaoCatMaItem[] = Array.isArray(rawMaList)
    ? rawMaList
        .map((item) => {
          if (!item || typeof item !== "object") return null;
          const m = item as Record<string, unknown>;
          const maHang = String(m.maHang ?? m.ma_hang ?? "").trim();
          if (!maHang) return null;
          return {
            maHang,
            daTraiXong: Boolean(m.daTraiXong ?? m.da_trai_xong),
          };
        })
        .filter((x): x is BaoCaoCatMaItem => x !== null)
    : [];
  const soBanTrai = parseNonNegativeInt(obj.soBanTrai ?? obj.so_ban_trai) ?? 0;
  const rawSoMa = parseNonNegativeInt(obj.soMa ?? obj.so_ma) ?? 0;
  const soMa = Math.max(rawSoMa, maList.length);
  if (soBanTrai <= 0 && soMa <= 0 && maList.length === 0) return undefined;
  return { soBanTrai, soMa, maList };
}

function normalizeKhuyNutDetail(raw: unknown): BaoCaoKhuyNutDetail | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const obj = raw as Record<string, unknown>;
  const soMau = parseNonNegativeInt(obj.soMau ?? obj.so_mau) ?? 0;
  const tongSoAo = parseNonNegativeInt(obj.tongSoAo ?? obj.tong_so_ao) ?? 0;
  if (soMau <= 0 && tongSoAo <= 0) return undefined;
  return { soMau, tongSoAo };
}

function normalizeNhomCongViec(raw: unknown): NhomCongViecPhu | undefined {
  const s = String(raw || "").trim();
  if (s === "kiem_hang" || s === "kho_van" || s === "khac") return s;
  return undefined;
}

function normalizeImageItems(raw: unknown): BaoCaoImageItem[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out = raw
    .map((item, idx) => {
      if (!item || typeof item !== "object") return null;
      const obj = item as Record<string, unknown>;
      const dataUrl = String(obj.dataUrl ?? obj.url ?? "").trim();
      if (!dataUrl) return null;
      return {
        id: String(obj.id || `img-${idx + 1}`),
        name: String(obj.name || `anh-bao-cao-${idx + 1}.jpg`),
        type: String(obj.type || "image/jpeg"),
        size: Number(obj.size) || 0,
        dataUrl,
        category: String(obj.category || "Báo cáo cuối ca"),
        uploadedAt: String(obj.uploadedAt || ""),
      };
    })
    .filter((x): x is BaoCaoImageItem => x !== null)
    .slice(0, 3);
  return out.length > 0 ? out : undefined;
}

function normalizePeersList(raw: unknown): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    const clean = String(item ?? "").trim();
    if (!clean) continue;
    const key = clean.toUpperCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(clean);
    }
  }
  return out.length > 0 ? out : undefined;
}

export function buildSharedTeamGroupKey(params: {
  ngay: string;
  khau: KhauBaoCao;
  selfMaNV: string;
  peers?: string[];
  maHangList?: string[];
  lenhCatId?: string;
}): string {
  const members = [normalizeEmpCode(params.selfMaNV), ...(params.peers || []).map(normalizeEmpCode)]
    .filter(Boolean)
    .sort();
  const uniqueMembers = Array.from(new Set(members)).join("+") || "TEAM";
  const orderKey =
    params.lenhCatId?.trim().toUpperCase() ||
    (params.maHangList && params.maHangList.length > 0
      ? params.maHangList.map((m) => m.trim().toUpperCase()).sort().join(",")
      : "COMMON");
  return `${params.ngay}__${params.khau}__${orderKey}__${uniqueMembers}`;
}

export function getEffectiveStageLabel(
  rec: Pick<BaoCaoCongViecRecord, "khau" | "nhomCongViec">
): string {
  if (rec.khau === "khac" && rec.nhomCongViec) {
    const preset = KHAU_PHU_MAP.get(rec.nhomCongViec);
    if (preset) return preset.label;
  }
  return KHAU_DEF_MAP.get(rec.khau)?.label || rec.khau;
}

export function getEffectiveStageUnit(
  rec: Pick<BaoCaoCongViecRecord, "khau" | "nhomCongViec">
): string {
  if (rec.khau === "khac" && rec.nhomCongViec) {
    const preset = KHAU_PHU_MAP.get(rec.nhomCongViec);
    if (preset) return preset.unit;
  }
  return KHAU_DEF_MAP.get(rec.khau)?.unit || "SP";
}

export function suggestDefaultStageForEmployee(employee?: {
  maNV?: string;
  boPhan?: string;
  chucVu?: string;
}): { khau: KhauBaoCao; nhomCongViec?: NhomCongViecPhu } | null {
  if (!employee) return null;
  const code = normalizeEmpCode(employee.maNV);
  const meta = `${employee.boPhan || ""} ${employee.chucVu || ""}`.toLowerCase();

  if (code === "NV017" || code === "NV10" || meta.includes("cắt")) {
    return { khau: "cat" };
  }
  if (code === "NV012" || meta.includes("khuy") || meta.includes("nút")) {
    return { khau: "khuy_nut" };
  }
  if (code === "NV02" || meta.includes("ủi")) {
    return { khau: "ui" };
  }
  if (code === "NV014" || meta.includes("gấp") || meta.includes("đóng gói")) {
    return { khau: "gap_xep" };
  }
  if (
    code === "NV03" ||
    code === "NV019" ||
    meta.includes("media") ||
    meta.includes("content") ||
    meta.includes("chụp") ||
    meta.includes("quay")
  ) {
    return { khau: "media" };
  }
  if (code === "NV011" || meta.includes("kiểm") || meta.includes("qc")) {
    return { khau: "khac", nhomCongViec: "kiem_hang" };
  }
  if (code === "NV018" || code === "NV06" || meta.includes("kho") || meta.includes("bán hàng") || meta.includes("sale")) {
    return { khau: "khac", nhomCongViec: "kho_van" };
  }
  return null;
}

export interface ActiveLenhCatOption {
  id: string;
  maSP: string;
  tenSP: string;
  tongSL: number;
  trangThai: string;
}

export function extractActiveLenhCatOptions(
  dsLenhCat?: Array<{
    id?: string;
    maSP?: string;
    tenSP?: string;
    tongSL?: number;
    tongSLThucTe?: number;
    trangThai?: string;
    daAn?: boolean;
  }>
): ActiveLenhCatOption[] {
  if (!Array.isArray(dsLenhCat)) return [];
  const priority: Record<string, number> = {
    DangCat: 1,
    ChuyenTiep: 2,
    DaTao: 3,
    HoanThanh: 4,
  };
  return dsLenhCat
    .filter((lc) => lc && lc.id && lc.maSP && !lc.daAn && lc.trangThai !== "Nhap")
    .map((lc) => ({
      id: String(lc.id),
      maSP: String(lc.maSP).trim(),
      tenSP: String(lc.tenSP || lc.maSP).trim(),
      tongSL: Number(lc.tongSLThucTe) > 0 ? Number(lc.tongSLThucTe) : Number(lc.tongSL) || 0,
      trangThai: String(lc.trangThai || ""),
    }))
    .sort((a, b) => (priority[a.trangThai] ?? 9) - (priority[b.trangThai] ?? 9));
}

export function detectSuspiciousReportDraft(draft: Pick<BaoCaoDraftItem, "khau" | "sanLuong" | "tongSoAo" | "chiTiet">): string | null {
  const def = KHAU_DEF_MAP.get(draft.khau);
  if (!def || !def.isGarmentFlow) return null;
  let qty = parseNonNegativeInt(draft.sanLuong) ?? 0;
  if (isBreakdownStage(draft.khau)) {
    const bd = sumBreakdownChiTiet(normalizeBreakdownChiTiet(draft.chiTiet));
    if (bd > 0) qty = bd;
  } else if (draft.khau === "khuy_nut") {
    const ao = parseNonNegativeInt(draft.tongSoAo) ?? 0;
    if (ao > 0) qty = ao;
  }
  if (qty > 0 && qty < 20) {
    return `Sản lượng khâu ${def.label} đang là ${qty} SP (khá thấp — dễ bị thiếu số 0, VD: ${qty} -> ${qty * 100}). Vui lòng kiểm tra lại.`;
  }
  return null;
}

export function serializeBaoCaoChiTietToDB(
  rec: Pick<
    BaoCaoCongViecRecord,
    | "chiTiet"
    | "tenCongViec"
    | "maHangList"
    | "catDetail"
    | "khuyNutDetail"
    | "nhomCongViec"
    | "lamChungNhom"
    | "dongDoiCungLam"
    | "nhomBanId"
    | "hinhAnh"
  >
): Record<string, unknown> {
  const payload: Record<string, unknown> = rec.chiTiet ? { ...rec.chiTiet } : {};
  if (rec.nhomCongViec) payload.nhom_cong_viec = rec.nhomCongViec;
  if (rec.tenCongViec) payload.ten_cong_viec = rec.tenCongViec;
  if (rec.maHangList && rec.maHangList.length > 0) payload.ma_hang_list = rec.maHangList;
  if (rec.catDetail) payload.cat_detail = rec.catDetail;
  if (rec.khuyNutDetail) payload.khuy_nut_detail = rec.khuyNutDetail;
  if (rec.lamChungNhom) payload.lam_chung_nhom = true;
  if (rec.dongDoiCungLam && rec.dongDoiCungLam.length > 0) {
    payload.dong_doi_cung_lam = rec.dongDoiCungLam;
  }
  if (rec.nhomBanId) payload.nhom_ban_id = rec.nhomBanId;
  if (rec.hinhAnh && rec.hinhAnh.length > 0) payload.hinh_anh = rec.hinhAnh.slice(0, 3);
  return payload;
}

export function normalizeBaoCaoFromDB(row: Record<string, unknown>): BaoCaoCongViecRecord {
  const khauRaw = String(row.khau || "").trim();
  const khau: KhauBaoCao = isValidKhauBaoCao(khauRaw) ? khauRaw : "khac";
  const rawChiTietObj =
    row.chi_tiet && typeof row.chi_tiet === "object" && !Array.isArray(row.chi_tiet)
      ? (row.chi_tiet as Record<string, unknown>)
      : row.chiTiet && typeof row.chiTiet === "object" && !Array.isArray(row.chiTiet)
        ? (row.chiTiet as Record<string, unknown>)
        : {};
  const normalizedChiTiet = normalizeBreakdownChiTiet(rawChiTietObj);
  const hasChiTiet = sumBreakdownChiTiet(normalizedChiTiet) > 0;
  const rawMaSP = (row.ma_sp ?? row.maSP) ? String(row.ma_sp ?? row.maSP).trim() : undefined;
  const maHangList = normalizeMaHangList(
    row.maHangList ?? row.ma_hang_list ?? rawChiTietObj.ma_hang_list ?? rawChiTietObj.maHangList,
    rawMaSP
  );
  const tenCongViecRaw =
    row.tenCongViec ?? row.ten_cong_viec ?? rawChiTietObj.ten_cong_viec ?? rawChiTietObj.tenCongViec;
  const tenCongViec = tenCongViecRaw ? String(tenCongViecRaw).trim() : undefined;
  const catDetail = normalizeCatDetail(
    row.catDetail ?? row.cat_detail ?? rawChiTietObj.cat_detail ?? rawChiTietObj.catDetail
  );
  const khuyNutDetail = normalizeKhuyNutDetail(
    row.khuyNutDetail ?? row.khuy_nut_detail ?? rawChiTietObj.khuy_nut_detail ?? rawChiTietObj.khuyNutDetail
  );
  const nhomCongViec = normalizeNhomCongViec(
    row.nhomCongViec ?? row.nhom_cong_viec ?? rawChiTietObj.nhom_cong_viec ?? rawChiTietObj.nhomCongViec
  );
  const lamChungNhom = Boolean(
    row.lamChungNhom ?? row.lam_chung_nhom ?? rawChiTietObj.lam_chung_nhom ?? rawChiTietObj.lamChungNhom
  );
  const dongDoiCungLam = normalizePeersList(
    row.dongDoiCungLam ?? row.dong_doi_cung_lam ?? rawChiTietObj.dong_doi_cung_lam ?? rawChiTietObj.dongDoiCungLam
  );
  const nhomBanIdRaw =
    row.nhomBanId ?? row.nhom_ban_id ?? rawChiTietObj.nhom_ban_id ?? rawChiTietObj.nhomBanId;
  const nhomBanId = nhomBanIdRaw ? String(nhomBanIdRaw).trim() : undefined;
  const hinhAnh = normalizeImageItems(
    row.hinhAnh ?? row.hinh_anh ?? rawChiTietObj.hinh_anh ?? rawChiTietObj.hinhAnh
  );

  const rawQty = parseNonNegativeInt(row.san_luong ?? row.sanLuong) ?? 0;
  const sanLuong =
    rawQty > 0
      ? rawQty
      : khuyNutDetail?.tongSoAo && khuyNutDetail.tongSoAo > 0
        ? khuyNutDetail.tongSoAo
        : sumBreakdownChiTiet(normalizedChiTiet);
  const sanLuongLoi = parseNonNegativeInt(row.san_luong_loi ?? row.sanLuongLoi) ?? 0;
  const dinhMucNgay = parseNonNegativeInt(row.dinh_muc_ngay ?? row.dinhMucNgay) ?? 0;
  const trangThaiRaw = String(row.trang_thai_duyet ?? row.trangThaiDuyet ?? "da_gui");

  return {
    id: String(row.id || ""),
    maNV: String(row.ma_nv ?? row.maNV ?? "").trim(),
    hoTen: String(row.ho_ten ?? row.hoTen ?? "").trim(),
    boPhan: String(row.bo_phan ?? row.boPhan ?? "").trim(),
    ngay: String(row.ngay || "").slice(0, 10),
    chamCongId: (row.cham_cong_id ?? row.chamCongId) ? String(row.cham_cong_id ?? row.chamCongId) : undefined,
    khau,
    nhomCongViec,
    lenhCatId: (row.lenh_cat_id ?? row.lenhCatId) ? String(row.lenh_cat_id ?? row.lenhCatId) : undefined,
    maSP: rawMaSP || (maHangList.length > 0 ? maHangList.join(", ") : undefined),
    maHangList: maHangList.length > 0 ? maHangList : undefined,
    tenCongViec: tenCongViec || undefined,
    catDetail,
    khuyNutDetail,
    mauSac: (row.mau_sac ?? row.mauSac) ? String(row.mau_sac ?? row.mauSac).trim() : undefined,
    chiTiet: hasChiTiet ? normalizedChiTiet : undefined,
    lamChungNhom: lamChungNhom || undefined,
    dongDoiCungLam,
    nhomBanId,
    hinhAnh,
    sanLuong,
    sanLuongLoi,
    soGioLam: parseWorkingHours(row.so_gio_lam ?? row.soGioLam),
    dinhMucNgay,
    ghiChu: String(row.ghi_chu ?? row.ghiChu ?? "").trim(),
    trangThaiDuyet: trangThaiRaw === "da_duyet" ? "da_duyet" : "da_gui",
    authUserId: (row.auth_user_id ?? row.authUserId) ? String(row.auth_user_id ?? row.authUserId) : undefined,
    updatedBy: (row.updated_by ?? row.updatedBy) ? String(row.updated_by ?? row.updatedBy) : undefined,
    createdAt: (row.created_at ?? row.createdAt) ? String(row.created_at ?? row.createdAt) : undefined,
    updatedAt: (row.updated_at ?? row.updatedAt) ? String(row.updated_at ?? row.updatedAt) : undefined,
  };
}

export function sanitizeReportDrafts(drafts: BaoCaoDraftItem[]): {
  valid: Array<{
    id?: string;
    khau: KhauBaoCao;
    nhomCongViec?: NhomCongViecPhu;
    lenhCatId?: string;
    maSP?: string;
    maHangList?: string[];
    tenCongViec?: string;
    catDetail?: BaoCaoCatDetail;
    khuyNutDetail?: BaoCaoKhuyNutDetail;
    mauSac?: string;
    chiTiet?: BaoCaoChiTietLoaiSP;
    lamChungNhom?: boolean;
    dongDoiCungLam?: string[];
    nhomBanId?: string;
    hinhAnh?: BaoCaoImageItem[];
    sanLuong: number;
    sanLuongLoi: number;
    soGioLam: number;
    ghiChu: string;
  }>;
  errors: string[];
} {
  const valid: Array<{
    id?: string;
    khau: KhauBaoCao;
    nhomCongViec?: NhomCongViecPhu;
    lenhCatId?: string;
    maSP?: string;
    maHangList?: string[];
    tenCongViec?: string;
    catDetail?: BaoCaoCatDetail;
    khuyNutDetail?: BaoCaoKhuyNutDetail;
    mauSac?: string;
    chiTiet?: BaoCaoChiTietLoaiSP;
    lamChungNhom?: boolean;
    dongDoiCungLam?: string[];
    nhomBanId?: string;
    hinhAnh?: BaoCaoImageItem[];
    sanLuong: number;
    sanLuongLoi: number;
    soGioLam: number;
    ghiChu: string;
  }> = [];
  const errors: string[] = [];

  if (drafts.length === 0) {
    errors.push("Vui lòng chạm chọn ít nhất 1 khâu công việc bạn đã làm hôm nay.");
    return { valid, errors };
  }

  drafts.forEach((draft, idx) => {
    const def = KHAU_DEF_MAP.get(draft.khau);
    const label = def ? def.label : draft.khau;
    if (!isValidKhauBaoCao(draft.khau)) {
      errors.push(`Dòng #${idx + 1}: Khâu không hợp lệ.`);
      return;
    }

    let chiTiet: BaoCaoChiTietLoaiSP | undefined;
    let qty = parseNonNegativeInt(draft.sanLuong);
    let cleanTenCongViec: string | undefined;
    let cleanMaHangList: string[] = [];
    let catDetail: BaoCaoCatDetail | undefined;
    let khuyNutDetail: BaoCaoKhuyNutDetail | undefined;

    if (draft.khau === "khac") {
      const nhom = normalizeNhomCongViec(draft.nhomCongViec);
      const preset = nhom ? KHAU_PHU_MAP.get(nhom) : undefined;
      cleanTenCongViec = draft.tenCongViec?.trim() || preset?.defaultTaskTitle || undefined;
      if (draft.tenCongViec !== undefined && !cleanTenCongViec) {
        errors.push(`Khâu ${preset?.label || label}: Vui lòng nhập tên công việc bạn đã làm hôm nay.`);
        return;
      }
      if (qty === null) {
        qty = String(draft.sanLuong ?? "").trim() === "" ? 0 : null;
      }
      if (qty === null || qty < 0) {
        errors.push(`Khâu ${preset?.label || label}: Số lượng hoàn thành không hợp lệ.`);
        return;
      }
      if (qty === 0 && !cleanTenCongViec) {
        errors.push(`Khâu ${preset?.label || label}: Vui lòng nhập tên công việc hoặc số lượng hoàn thành > 0.`);
        return;
      }
      cleanMaHangList = normalizeMaHangList(draft.maHangList, draft.maSP);
    } else if (draft.khau === "cat") {
      if (qty === null || qty <= 0) {
        errors.push(`Khâu ${label}: Vui lòng nhập sản lượng đã cắt > 0.`);
        return;
      }
      const cleanedCatList: BaoCaoCatMaItem[] = Array.isArray(draft.catMaList)
        ? draft.catMaList
            .map((m) => ({
              maHang: String(m.maHang || "").trim(),
              daTraiXong: Boolean(m.daTraiXong),
            }))
            .filter((m) => m.maHang.length > 0)
        : normalizeMaHangList(draft.maHangList, draft.maSP).map((maHang) => ({
            maHang,
            daTraiXong: true,
          }));
      cleanMaHangList = cleanedCatList.map((m) => m.maHang);

      const hasCatUiInputs =
        draft.soBanTrai !== undefined ||
        draft.soMaCat !== undefined ||
        draft.catMaList !== undefined;

      if (hasCatUiInputs) {
        const banParsed =
          String(draft.soBanTrai ?? "").trim() === ""
            ? null
            : parseNonNegativeInt(draft.soBanTrai);
        if (banParsed === null || banParsed < 0) {
          errors.push(`Khâu ${label}: Vui lòng nhập số bàn đã trải (>= 0).`);
          return;
        }
        const maParsedRaw =
          String(draft.soMaCat ?? "").trim() === ""
            ? cleanedCatList.length
            : (parseNonNegativeInt(draft.soMaCat) ?? -1);
        if (maParsedRaw < 0) {
          errors.push(`Khâu ${label}: Số mã cắt không hợp lệ.`);
          return;
        }
        const effectiveSoMa = Math.max(maParsedRaw, cleanedCatList.length);
        if (effectiveSoMa <= 0) {
          errors.push(`Khâu ${label}: Vui lòng nhập ít nhất 1 mã hàng hoặc số mã > 0.`);
          return;
        }
        catDetail = {
          soBanTrai: banParsed,
          soMa: effectiveSoMa,
          maList: cleanedCatList,
        };
      }
    } else if (draft.khau === "khuy_nut") {
      cleanMaHangList = normalizeMaHangList(draft.maHangList, draft.maSP);
      const cleanMauSacCheck = draft.mauSac?.trim() || "";
      if (cleanMaHangList.length === 0 && !draft.lenhCatId?.trim()) {
        errors.push(`Khâu ${label}: Vui lòng nhập ít nhất 1 Mã hàng đã làm.`);
        return;
      }
      if (!cleanMauSacCheck) {
        errors.push(`Khâu ${label}: Vui lòng nhập Màu sắc đã làm.`);
        return;
      }

      if (draft.tongSoAo !== undefined) {
        const aoParsed = parseNonNegativeInt(draft.tongSoAo);
        if (aoParsed === null || aoParsed <= 0) {
          errors.push(`Khâu ${label}: Vui lòng nhập Tổng số áo > 0.`);
          return;
        }
        qty = aoParsed;
      } else if (qty === null || qty <= 0) {
        errors.push(`Khâu ${label}: Vui lòng nhập tổng số áo > 0.`);
        return;
      }

      if (draft.soMauKhuyNut !== undefined) {
        const mauParsed = parseNonNegativeInt(draft.soMauKhuyNut);
        if (mauParsed === null || mauParsed <= 0) {
          errors.push(`Khâu ${label}: Vui lòng nhập số lượng mẫu (Khuy + Nút) > 0.`);
          return;
        }
        khuyNutDetail = {
          soMau: mauParsed,
          tongSoAo: qty!,
        };
      }
    } else if (isBreakdownStage(draft.khau)) {
      const normalized = normalizeBreakdownChiTiet(draft.chiTiet);
      const breakdownSum = sumBreakdownChiTiet(normalized);
      if (breakdownSum > 0) {
        chiTiet = normalized;
        qty = breakdownSum;
      } else if (qty === null || qty <= 0) {
        errors.push(
          `Khâu ${label}: Vui lòng nhập số lượng ít nhất 1 loại (Áo tròn, Áo trụ, Bộ tròn hoặc Bộ trụ) > 0.`
        );
        return;
      }
      cleanMaHangList = normalizeMaHangList(draft.maHangList, draft.maSP);
    } else {
      if (qty === null || qty <= 0) {
        errors.push(
          `Khâu ${label}: Vui lòng nhập ${draft.khau === "media" ? "số lượng mã ảnh" : "sản lượng"} > 0.`
        );
        return;
      }
      cleanMaHangList = normalizeMaHangList(draft.maHangList, draft.maSP);
    }

    const cleanLenhCatId = draft.lenhCatId?.trim() || undefined;
    const cleanMaSP =
      cleanMaHangList.length > 0 ? cleanMaHangList.join(", ") : draft.maSP?.trim() || undefined;
    const cleanMauSac = draft.mauSac?.trim() || undefined;
    const cleanNhom = draft.khau === "khac" ? normalizeNhomCongViec(draft.nhomCongViec) : undefined;
    const cleanPeers = draft.lamChungNhom ? normalizePeersList(draft.dongDoiCungLam) : undefined;
    const cleanImages = normalizeImageItems(draft.hinhAnh);

    const errQty =
      draft.sanLuongLoi === undefined || draft.sanLuongLoi === ""
        ? 0
        : (parseNonNegativeInt(draft.sanLuongLoi) ?? -1);
    if (errQty < 0) {
      errors.push(`Khâu ${label}: Số lượng lỗi không hợp lệ.`);
      return;
    }
    const hours = parseWorkingHours(draft.soGioLam);
    if (hours <= 0) {
      errors.push(`Khâu ${label}: Số giờ làm phải > 0.`);
      return;
    }

    valid.push({
      id: draft.id,
      khau: draft.khau,
      nhomCongViec: cleanNhom,
      lenhCatId: cleanLenhCatId,
      maSP: cleanMaSP,
      maHangList: cleanMaHangList.length > 0 ? cleanMaHangList : undefined,
      tenCongViec: cleanTenCongViec,
      catDetail,
      khuyNutDetail,
      mauSac: cleanMauSac,
      chiTiet,
      lamChungNhom: draft.lamChungNhom ? true : undefined,
      dongDoiCungLam: cleanPeers,
      nhomBanId: draft.lamChungNhom && draft.nhomBanId ? draft.nhomBanId.trim() : undefined,
      hinhAnh: cleanImages,
      sanLuong: qty!,
      sanLuongLoi: errQty,
      soGioLam: hours,
      ghiChu: String(draft.ghiChu || "").trim(),
    });
  });

  return { valid, errors };
}

export interface StageProductionStat {
  khau: KhauBaoCao;
  label: string;
  unit: string;
  isGarmentFlow: boolean;
  tongSanLuong: number;
  tongLoi: number;
  sharedGroupDedupedSP?: number;
  soBaoCao: number;
  soNhanSu: number;
  soCaNhanSu: number;
  tongGio: number;
  nangSuatGio: number;
  dinhMucNgay: number;
  tongMucTieu: number;
  tyLeDatDinhMuc: number | null;
  breakdown?: BaoCaoChiTietLoaiSP;
}

export interface StageBottleneckAlert {
  khau: KhauBaoCao;
  label: string;
  severity: "high" | "medium";
  title: string;
  detail: string;
  tonDong: number;
  suggestedExtraStaff: number | null;
}

export interface EmployeeAttendanceCandidate {
  maNV: string;
  hoTen: string;
  boPhan: string;
  chucVu?: string;
  trangThaiChamCong: string;
}

export interface CompanyProductionSummary {
  dateOrPrefix: string;
  stages: StageProductionStat[];
  tongSanLuongMayMac: number;
  tongThanhPhamGapXep: number;
  tongMaAnhMedia: number;
  tongLoiMayMac: number;
  soNguoiDiLam: number;
  soNguoiDaBaoCao: number;
  chuaBaoCao: EmployeeAttendanceCandidate[];
  bottlenecks: StageBottleneckAlert[];
}

export function filterReportsByDateOrPrefix(
  reports: BaoCaoCongViecRecord[],
  dateOrPrefix: string
): BaoCaoCongViecRecord[] {
  if (!dateOrPrefix || dateOrPrefix === "ALL") return reports;
  if (dateOrPrefix.length === 10) {
    return reports.filter((r) => r.ngay === dateOrPrefix);
  }
  return reports.filter((r) => r.ngay.startsWith(dateOrPrefix));
}

function formatChiTietTags(chiTiet?: BaoCaoChiTietLoaiSP): string[] {
  if (!chiTiet) return [];
  return [
    chiTiet.aoTron > 0 ? `Áo tròn: ${chiTiet.aoTron}` : "",
    chiTiet.aoTru > 0 ? `Áo trụ: ${chiTiet.aoTru}` : "",
    chiTiet.boTron > 0 ? `Bộ tròn: ${chiTiet.boTron}` : "",
    chiTiet.boTru > 0 ? `Bộ trụ: ${chiTiet.boTru}` : "",
  ].filter(Boolean);
}

export function formatWorkDetailsSummary(
  row: Pick<
    BaoCaoCongViecRecord,
    | "khau"
    | "nhomCongViec"
    | "lenhCatId"
    | "maSP"
    | "maHangList"
    | "tenCongViec"
    | "catDetail"
    | "khuyNutDetail"
    | "mauSac"
    | "chiTiet"
    | "lamChungNhom"
    | "dongDoiCungLam"
    | "hinhAnh"
  >
): string {
  const label = getEffectiveStageLabel(row);
  const stageHead =
    row.khau === "khac" && row.tenCongViec && row.tenCongViec !== label
      ? `${label}: ${row.tenCongViec}`
      : label;
  const maText =
    row.catDetail && row.catDetail.maList.length > 0
      ? row.catDetail.maList
          .map((m) => `${m.maHang} (${m.daTraiXong ? "Đã trải xong" : "Chưa xong"})`)
          .join(", ")
      : row.maHangList && row.maHangList.length > 0
        ? row.maHangList.join(", ")
        : row.maSP || "";
  const orderParts = [row.lenhCatId, maText].filter(Boolean).join(" · ");
  const catSummary = row.catDetail
    ? `${row.catDetail.soBanTrai} bàn · ${row.catDetail.soMa} mã`
    : "";
  const khuyNutSummary = row.khuyNutDetail
    ? [
        row.khuyNutDetail.soMau > 0 ? `${row.khuyNutDetail.soMau} mẫu` : "",
        row.khuyNutDetail.tongSoAo > 0 ? `${row.khuyNutDetail.tongSoAo} áo` : "",
      ]
        .filter(Boolean)
        .join(" · ")
    : "";
  const breakdown = formatChiTietTags(row.chiTiet).join(" · ");
  const sharedText = row.lamChungNhom
    ? row.dongDoiCungLam && row.dongDoiCungLam.length > 0
      ? `Làm chung: ${row.dongDoiCungLam.join(", ")}`
      : "Làm chung nhóm"
    : "";
  const imgText = row.hinhAnh && row.hinhAnh.length > 0 ? `${row.hinhAnh.length} ảnh` : "";
  return [
    stageHead,
    catSummary,
    orderParts || "",
    row.mauSac ? `Màu: ${row.mauSac}` : "",
    khuyNutSummary,
    breakdown,
    sharedText,
    imgText,
  ]
    .filter(Boolean)
    .join(" — ");
}

export function formatAttendanceWindow(att?: {
  gioVao?: string;
  gioRa?: string;
  soGioTangCa?: number;
}): string {
  if (!att) return "";
  const gioVao = att.gioVao ? att.gioVao.slice(0, 5) : "";
  const gioRa = att.gioRa ? att.gioRa.slice(0, 5) : "";
  const ot = Number(att.soGioTangCa) || 0;
  const shift = gioVao && gioRa ? `${gioVao}–${gioRa}` : gioVao ? `Vào ${gioVao}` : "";
  if (shift && ot > 0) return `${shift} (+${ot}h OT)`;
  if (ot > 0) return `+${ot}h OT`;
  return shift;
}

function escapeCsvCell(val: unknown): string {
  const str = String(val ?? "").replace(/\r?\n/g, " ");
  if (str.includes(",") || str.includes('"')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildWorkReportsCsv(rows: BaoCaoCongViecRecord[]): string {
  const header = [
    "Ngày",
    "Giờ làm (h)",
    "Cập nhật lúc",
    "Mã NV",
    "Họ tên",
    "Bộ phận",
    "Khâu",
    "Công việc trong ngày",
    "Sản lượng",
    "ĐVT",
    "Lỗi",
    "Ghi chú gửi công ty",
    "Trạng thái",
  ];
  const lines = [header.map(escapeCsvCell).join(",")];
  for (const r of rows) {
    lines.push(
      [
        r.ngay,
        r.soGioLam,
        r.updatedAt || r.createdAt || "",
        r.maNV,
        r.hoTen,
        r.boPhan,
        getEffectiveStageLabel(r),
        formatWorkDetailsSummary(r),
        r.sanLuong,
        getEffectiveStageUnit(r),
        r.sanLuongLoi,
        r.ghiChu || "",
        r.trangThaiDuyet === "da_duyet" ? "Đã xem" : "Mới gửi",
      ]
        .map(escapeCsvCell)
        .join(",")
    );
  }
  return "\uFEFF" + lines.join("\n");
}

export function summarizeCompanyProduction(params: {
  reports: BaoCaoCongViecRecord[];
  nhanSu: Array<{ maNV: string; hoTen: string; boPhan: string; chucVu?: string; trangThai?: string }>;
  chamCongRecords: Array<{ maNV: string; ngay: string; trangThai?: string; gioVao?: string }>;
  dateOrPrefix: string;
  quotas: DinhMucKhauMap;
}): CompanyProductionSummary {
  const { reports, nhanSu, chamCongRecords, dateOrPrefix, quotas } = params;
  const scopedReports = filterReportsByDateOrPrefix(reports, dateOrPrefix);

  const stages: StageProductionStat[] = KHAU_BAO_CAO_DEFS.map((def) => {
    const stageRows = scopedReports.filter((r) => r.khau === def.key);
    const distinctPeople = new Set<string>();
    const distinctPersonDays = new Set<string>();
    let tongSanLuong = 0;
    let tongLoi = 0;
    let tongGio = 0;
    const breakdown: BaoCaoChiTietLoaiSP = { ...EMPTY_CHI_TIET_LOAI_SP };

    const sharedGroups = new Map<
      string,
      { rawSumSL: number; maxSL: number; maxLoi: number; sampleChiTiet?: BaoCaoChiTietLoaiSP }
    >();

    for (const row of stageRows) {
      const rowSL = Number(row.sanLuong) || 0;
      const rowLoi = Number(row.sanLuongLoi) || 0;
      tongGio += Number(row.soGioLam) || 0;

      if (row.lamChungNhom) {
        const groupKey =
          row.nhomBanId?.trim() ||
          `${row.ngay}__${row.khau}__${(row.maHangList?.[0] || row.maSP || "COMMON").trim().toUpperCase()}`;
        const prev = sharedGroups.get(groupKey) || {
          rawSumSL: 0,
          maxSL: 0,
          maxLoi: 0,
          sampleChiTiet: undefined,
        };
        prev.rawSumSL += rowSL;
        if (rowSL >= prev.maxSL) {
          prev.maxSL = rowSL;
          prev.sampleChiTiet = row.chiTiet;
        }
        prev.maxLoi = Math.max(prev.maxLoi, rowLoi);
        sharedGroups.set(groupKey, prev);
      } else {
        tongSanLuong += rowSL;
        tongLoi += rowLoi;
        if (isBreakdownStage(def.key) && row.chiTiet) {
          breakdown.aoTron += Number(row.chiTiet.aoTron) || 0;
          breakdown.aoTru += Number(row.chiTiet.aoTru) || 0;
          breakdown.boTron += Number(row.chiTiet.boTron) || 0;
          breakdown.boTru += Number(row.chiTiet.boTru) || 0;
        }
      }

      const empKey = normalizeEmpCode(row.maNV);
      if (empKey) {
        distinctPeople.add(empKey);
        distinctPersonDays.add(`${empKey}__${row.ngay}`);
      }
    }

    let sharedGroupDedupedSP = 0;
    for (const grp of sharedGroups.values()) {
      tongSanLuong += grp.maxSL;
      tongLoi += grp.maxLoi;
      sharedGroupDedupedSP += Math.max(0, grp.rawSumSL - grp.maxSL);
      if (isBreakdownStage(def.key) && grp.sampleChiTiet) {
        breakdown.aoTron += Number(grp.sampleChiTiet.aoTron) || 0;
        breakdown.aoTru += Number(grp.sampleChiTiet.aoTru) || 0;
        breakdown.boTron += Number(grp.sampleChiTiet.boTron) || 0;
        breakdown.boTru += Number(grp.sampleChiTiet.boTru) || 0;
      }
    }

    const soNhanSu = distinctPeople.size;
    const soCaNhanSu = distinctPersonDays.size;
    const roundedGio = Math.round(tongGio * 100) / 100;
    const nangSuatGio = roundedGio > 0 ? Math.round((tongSanLuong / roundedGio) * 10) / 10 : 0;
    const dinhMucNgay = Number(quotas[def.key]) || 0;
    const tongMucTieu = dinhMucNgay > 0 ? dinhMucNgay * Math.max(1, soCaNhanSu) : 0;
    const tyLeDatDinhMuc =
      dinhMucNgay > 0 && soCaNhanSu > 0
        ? Math.round((tongSanLuong / (dinhMucNgay * soCaNhanSu)) * 100)
        : null;

    return {
      khau: def.key,
      label: def.label,
      unit: def.unit,
      isGarmentFlow: def.isGarmentFlow,
      tongSanLuong,
      tongLoi,
      sharedGroupDedupedSP: sharedGroupDedupedSP > 0 ? sharedGroupDedupedSP : undefined,
      soBaoCao: stageRows.length,
      soNhanSu,
      soCaNhanSu,
      tongGio: roundedGio,
      nangSuatGio,
      dinhMucNgay,
      tongMucTieu,
      tyLeDatDinhMuc,
      breakdown: isBreakdownStage(def.key) ? breakdown : undefined,
    };
  });

  const garmentStages = stages.filter((s) => s.isGarmentFlow);
  const tongSanLuongMayMac = garmentStages.reduce((s, x) => s + x.tongSanLuong, 0);
  const tongLoiMayMac = garmentStages.reduce((s, x) => s + x.tongLoi, 0);
  const tongThanhPhamGapXep = stages.find((s) => s.khau === "gap_xep")?.tongSanLuong || 0;
  const tongMaAnhMedia = stages.find((s) => s.khau === "media")?.tongSanLuong || 0;

  // Thống kê tuân thủ báo cáo cho ngày đang chọn (hoặc tháng / tất cả)
  const scopedAttendance =
    !dateOrPrefix || dateOrPrefix === "ALL"
      ? chamCongRecords
      : dateOrPrefix.length === 10
        ? chamCongRecords.filter((c) => c.ngay === dateOrPrefix)
        : chamCongRecords.filter((c) => c.ngay.startsWith(dateOrPrefix));

  const presentEmpMap = new Map<string, string>();
  for (const att of scopedAttendance) {
    const present =
      Boolean(att.gioVao) ||
      att.trangThai === "di-lam" ||
      att.trangThai === "di-tre" ||
      att.trangThai === "nua-cong";
    if (!present) continue;
    const key = normalizeEmpCode(att.maNV);
    if (key) presentEmpMap.set(key, att.trangThai || "di-lam");
  }

  const reportedEmpSet = new Set(
    scopedReports.map((r) => normalizeEmpCode(r.maNV)).filter(Boolean)
  );

  const activeNhanSu = nhanSu.filter((n) => n.trangThai !== "nghi_viec");
  const chuaBaoCao: EmployeeAttendanceCandidate[] = [];
  let soNguoiDaBaoCao = 0;

  for (const emp of activeNhanSu) {
    const key = normalizeEmpCode(emp.maNV);
    const attStatus = presentEmpMap.get(key);
    if (!attStatus) continue;
    if (reportedEmpSet.has(key)) {
      soNguoiDaBaoCao += 1;
    } else {
      chuaBaoCao.push({
        maNV: emp.maNV,
        hoTen: emp.hoTen,
        boPhan: emp.boPhan,
        chucVu: emp.chucVu,
        trangThaiChamCong: attStatus,
      });
    }
  }

  const soNguoiDiLam = presentEmpMap.size > 0
    ? activeNhanSu.filter((e) => presentEmpMap.has(normalizeEmpCode(e.maNV))).length
    : 0;

  const bottlenecks = detectStageBottlenecks(stages);

  return {
    dateOrPrefix,
    stages,
    tongSanLuongMayMac,
    tongThanhPhamGapXep,
    tongMaAnhMedia,
    tongLoiMayMac,
    soNguoiDiLam,
    soNguoiDaBaoCao,
    chuaBaoCao,
    bottlenecks,
  };
}

export function detectStageBottlenecks(stages: StageProductionStat[]): StageBottleneckAlert[] {
  const alerts: StageBottleneckAlert[] = [];
  const garmentOrder: KhauBaoCao[] = ["cat", "khuy_nut", "ui", "gap_xep"];
  const byKey = new Map(stages.map((s) => [s.khau, s]));

  for (let i = 1; i < garmentOrder.length; i += 1) {
    const prev = byKey.get(garmentOrder[i - 1]);
    const curr = byKey.get(garmentOrder[i]);
    if (!prev || !curr) continue;
    if (prev.tongSanLuong <= 0) continue;

    if (curr.soNhanSu === 0) {
      const suggested =
        curr.dinhMucNgay > 0 ? Math.max(1, Math.ceil(prev.tongSanLuong / curr.dinhMucNgay)) : null;
      alerts.push({
        khau: curr.khau,
        label: curr.label,
        severity: "high",
        title: `Khâu ${curr.label} chưa có sản lượng đầu ra`,
        detail: `Khâu ${prev.label} đã hoàn thành ${prev.tongSanLuong.toLocaleString("vi-VN")} ${prev.unit}, nhưng chưa có nhân sự báo cáo ở khâu ${curr.label}.`,
        tonDong: prev.tongSanLuong,
        suggestedExtraStaff: suggested,
      });
      continue;
    }

    const gap = prev.tongSanLuong - curr.tongSanLuong;
    if (gap > 0 && curr.tongSanLuong < prev.tongSanLuong * 0.75) {
      const suggested =
        curr.dinhMucNgay > 0 ? Math.max(1, Math.ceil(gap / curr.dinhMucNgay)) : null;
      alerts.push({
        khau: curr.khau,
        label: curr.label,
        severity: "high",
        title: `Khâu ${curr.label} đang ùn / thiếu nhân lực`,
        detail: `${prev.label} ra ${prev.tongSanLuong.toLocaleString("vi-VN")} ${prev.unit}, nhưng ${curr.label} (${curr.soNhanSu} người) mới hoàn thành ${curr.tongSanLuong.toLocaleString("vi-VN")} ${curr.unit} (chênh ${gap.toLocaleString("vi-VN")} ${curr.unit}).`,
        tonDong: gap,
        suggestedExtraStaff: suggested,
      });
    }
  }

  // Kiểm tra các khâu có cài định mức nhưng đạt < 85%
  for (const st of stages) {
    if (st.tyLeDatDinhMuc !== null && st.soCaNhanSu > 0 && st.tyLeDatDinhMuc < 85) {
      const existing = alerts.find((a) => a.khau === st.khau);
      if (existing) continue;
      const thieuSL = Math.max(0, st.tongMucTieu - st.tongSanLuong);
      alerts.push({
        khau: st.khau,
        label: st.label,
        severity: st.tyLeDatDinhMuc < 70 ? "high" : "medium",
        title: `Khâu ${st.label} đạt ${st.tyLeDatDinhMuc}% định mức`,
        detail: `Thực tế ${st.tongSanLuong.toLocaleString("vi-VN")} / mục tiêu ${st.tongMucTieu.toLocaleString("vi-VN")} ${st.unit} (${st.soNhanSu} người). Cần kiểm tra năng suất hoặc bổ sung hỗ trợ.`,
        tonDong: thieuSL,
        suggestedExtraStaff: st.dinhMucNgay > 0 && thieuSL > 0 ? Math.ceil(thieuSL / st.dinhMucNgay) : null,
      });
    }
  }

  return alerts;
}

export interface EmployeeNoteItem {
  ngay: string;
  khauLabel: string;
  noiDung: string;
}

export interface EmployeePerformanceRow {
  maNV: string;
  hoTen: string;
  boPhan: string;
  tongSP: number;
  tongMaAnh: number;
  tongLoi: number;
  tongGioBaoCao: number;
  tongGioChamCong: number;
  tongGioTangCa: number;
  nangSuatSPGio: number;
  nangSuatMediaGio: number;
  tyLeDatDinhMuc: number | null;
  soBaoCao: number;
  soNgayBaoCao: number;
  ngayGanNhat: string;
  thoiGianGuiGanNhat: string;
  congViecChiTiet: string[];
  ghiChuList: EmployeeNoteItem[];
  soChoDuyet: number;
  soDaDuyet: number;
  reportIds: string[];
  byKhau: Array<{
    khau: KhauBaoCao;
    label: string;
    unit: string;
    sanLuong: number;
    sanLuongLoi: number;
    gioLam: number;
  }>;
}

export function summarizeEmployeePerformance(params: {
  reports: BaoCaoCongViecRecord[];
  nhanSu: Array<{ maNV: string; hoTen: string; boPhan: string; trangThai?: string }>;
  chamCongRecords: Array<{
    maNV: string;
    ngay: string;
    trangThai?: string;
    gioVao?: string;
    gioRa?: string;
    soGioTangCa?: number;
  }>;
  dateOrPrefix: string;
  quotas: DinhMucKhauMap;
}): EmployeePerformanceRow[] {
  const { reports, nhanSu, chamCongRecords, dateOrPrefix, quotas } = params;
  const scopedReports = filterReportsByDateOrPrefix(reports, dateOrPrefix);
  const scopedAtt =
    !dateOrPrefix || dateOrPrefix === "ALL"
      ? chamCongRecords
      : dateOrPrefix.length === 10
        ? chamCongRecords.filter((c) => c.ngay === dateOrPrefix)
        : chamCongRecords.filter((c) => c.ngay.startsWith(dateOrPrefix));

  const empInfoMap = new Map<string, { maNV: string; hoTen: string; boPhan: string }>();
  for (const emp of nhanSu) {
    const key = normalizeEmpCode(emp.maNV);
    if (key) empInfoMap.set(key, { maNV: emp.maNV, hoTen: emp.hoTen, boPhan: emp.boPhan });
  }

  const attHoursMap = new Map<string, number>();
  const otHoursMap = new Map<string, number>();
  for (const att of scopedAtt) {
    const key = normalizeEmpCode(att.maNV);
    if (!key) continue;
    const isPresent =
      Boolean(att.gioVao) ||
      att.trangThai === "di-lam" ||
      att.trangThai === "di-tre" ||
      att.trangThai === "nua-cong";
    if (!isPresent) continue;
    const hrs = estimateAttendanceHours(att);
    attHoursMap.set(key, Math.round(((attHoursMap.get(key) || 0) + hrs) * 100) / 100);
    const ot = Math.max(0, Number(att.soGioTangCa) || 0);
    if (ot > 0) {
      otHoursMap.set(key, Math.round(((otHoursMap.get(key) || 0) + ot) * 100) / 100);
    }
  }

  const grouped = new Map<string, BaoCaoCongViecRecord[]>();
  for (const rep of scopedReports) {
    const key = normalizeEmpCode(rep.maNV);
    if (!key) continue;
    const list = grouped.get(key) || [];
    list.push(rep);
    grouped.set(key, list);
    if (!empInfoMap.has(key)) {
      empInfoMap.set(key, { maNV: rep.maNV, hoTen: rep.hoTen, boPhan: rep.boPhan });
    }
  }

  const result: EmployeePerformanceRow[] = [];
  for (const [key, list] of grouped.entries()) {
    const info = empInfoMap.get(key) || {
      maNV: list[0].maNV,
      hoTen: list[0].hoTen,
      boPhan: list[0].boPhan,
    };

    let tongSP = 0;
    let tongMaAnh = 0;
    let tongLoi = 0;
    let tongGioBaoCao = 0;
    let gioSP = 0;
    let gioMedia = 0;
    let actualForQuota = 0;
    const seenQuotaPersonDayStage = new Set<string>();
    const seenDays = new Set<string>();
    const seenWorkDetails = new Set<string>();
    const ghiChuList: EmployeeNoteItem[] = [];
    const reportIds: string[] = [];
    let ngayGanNhat = "";
    let thoiGianGuiGanNhat = "";
    let soChoDuyet = 0;
    let soDaDuyet = 0;
    let targetForQuota = 0;

    const stageMap = new Map<
      KhauBaoCao,
      { khau: KhauBaoCao; label: string; unit: string; sanLuong: number; sanLuongLoi: number; gioLam: number }
    >();

    const sortedList = [...list].sort((a, b) => {
      const dayCmp = b.ngay.localeCompare(a.ngay);
      if (dayCmp !== 0) return dayCmp;
      return String(b.updatedAt || b.createdAt || "").localeCompare(
        String(a.updatedAt || a.createdAt || "")
      );
    });

    for (const r of sortedList) {
      const def = KHAU_DEF_MAP.get(r.khau);
      const sl = Number(r.sanLuong) || 0;
      const err = Number(r.sanLuongLoi) || 0;
      const hrs = Number(r.soGioLam) || 0;
      tongLoi += err;
      tongGioBaoCao += hrs;
      reportIds.push(r.id);
      if (r.ngay) {
        seenDays.add(r.ngay);
        if (!ngayGanNhat || r.ngay > ngayGanNhat) ngayGanNhat = r.ngay;
      }
      const ts = String(r.updatedAt || r.createdAt || "");
      if (ts && (!thoiGianGuiGanNhat || ts > thoiGianGuiGanNhat)) {
        thoiGianGuiGanNhat = ts;
      }
      if (r.trangThaiDuyet === "da_duyet") soDaDuyet += 1;
      else soChoDuyet += 1;

      const workItem = formatWorkDetailsSummary(r);
      if (workItem) seenWorkDetails.add(workItem);
      if (r.ghiChu && r.ghiChu.trim()) {
        ghiChuList.push({
          ngay: r.ngay,
          khauLabel: def?.label || r.khau,
          noiDung: r.ghiChu.trim(),
        });
      }

      if (r.khau === "media") {
        tongMaAnh += sl;
        gioMedia += hrs;
      } else {
        tongSP += sl;
        gioSP += hrs;
      }

      const stageQuota = Number(quotas[r.khau]) || Number(r.dinhMucNgay) || 0;
      if (stageQuota > 0) {
        actualForQuota += sl;
        const quotaKey = `${r.ngay}__${r.khau}`;
        if (!seenQuotaPersonDayStage.has(quotaKey)) {
          seenQuotaPersonDayStage.add(quotaKey);
          targetForQuota += stageQuota;
        }
      }

      const existingStage = stageMap.get(r.khau) || {
        khau: r.khau,
        label: def?.label || r.khau,
        unit: def?.unit || "SP",
        sanLuong: 0,
        sanLuongLoi: 0,
        gioLam: 0,
      };
      existingStage.sanLuong += sl;
      existingStage.sanLuongLoi += err;
      existingStage.gioLam = Math.round((existingStage.gioLam + hrs) * 100) / 100;
      stageMap.set(r.khau, existingStage);
    }

    const roundedReportHours = Math.round(tongGioBaoCao * 100) / 100;
    const tyLeDatDinhMuc =
      targetForQuota > 0 ? Math.round((actualForQuota / targetForQuota) * 100) : null;

    result.push({
      maNV: info.maNV,
      hoTen: info.hoTen,
      boPhan: info.boPhan,
      tongSP,
      tongMaAnh,
      tongLoi,
      tongGioBaoCao: roundedReportHours,
      tongGioChamCong: attHoursMap.get(key) || 0,
      tongGioTangCa: otHoursMap.get(key) || 0,
      nangSuatSPGio: gioSP > 0 ? Math.round((tongSP / gioSP) * 10) / 10 : 0,
      nangSuatMediaGio: gioMedia > 0 ? Math.round((tongMaAnh / gioMedia) * 10) / 10 : 0,
      tyLeDatDinhMuc,
      soBaoCao: list.length,
      soNgayBaoCao: seenDays.size,
      ngayGanNhat,
      thoiGianGuiGanNhat,
      congViecChiTiet: Array.from(seenWorkDetails),
      ghiChuList,
      soChoDuyet,
      soDaDuyet,
      reportIds,
      byKhau: Array.from(stageMap.values()),
    });
  }

  return result.sort((a, b) => (b.tongSP + b.tongMaAnh * 10) - (a.tongSP + a.tongMaAnh * 10));
}

export type AdminReportViewMode = "auto" | "overview" | "detail" | "both";

export interface AdminReportSectionVisibility {
  showOverview: boolean;
  showDetail: boolean;
  isOneToOneDay: boolean;
  hasMultiReportEmployee: boolean;
}

/**
 * Avoids showing two identical tables on daily view when every employee has
 * only a single ticket (`employeeCount === reportCount`), while automatically
 * showing the per-employee summary above ticket details on multi-day scopes
 * or whenever an employee submits multiple tickets in one day.
 */
export function resolveAdminReportSections(params: {
  viewMode: AdminReportViewMode;
  scope: "day" | "month" | "all";
  employeeCount: number;
  reportCount: number;
}): AdminReportSectionVisibility {
  const hasMultiReportEmployee = params.reportCount > params.employeeCount;
  const isOneToOneDay =
    params.scope === "day" &&
    params.employeeCount > 0 &&
    params.reportCount <= params.employeeCount;

  if (params.viewMode === "overview") {
    return { showOverview: true, showDetail: false, isOneToOneDay, hasMultiReportEmployee };
  }
  if (params.viewMode === "detail") {
    return { showOverview: false, showDetail: true, isOneToOneDay, hasMultiReportEmployee };
  }
  if (params.viewMode === "both") {
    return { showOverview: true, showDetail: true, isOneToOneDay, hasMultiReportEmployee };
  }

  if (params.scope === "day" && !hasMultiReportEmployee) {
    return { showOverview: false, showDetail: true, isOneToOneDay, hasMultiReportEmployee };
  }

  return { showOverview: true, showDetail: true, isOneToOneDay, hasMultiReportEmployee };
}
