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

export const EMPTY_CHI_TIET_LOAI_SP: BaoCaoChiTietLoaiSP = {
  aoTron: 0,
  aoTru: 0,
  boTron: 0,
  boTru: 0,
};

export function isBreakdownStage(khau: KhauBaoCao): boolean {
  return khau === "ui" || khau === "gap_xep";
}

export interface BaoCaoCongViecRecord {
  id: string;
  maNV: string;
  hoTen: string;
  boPhan: string;
  ngay: string; // YYYY-MM-DD
  chamCongId?: string;
  khau: KhauBaoCao;
  lenhCatId?: string;
  maSP?: string;
  mauSac?: string;
  chiTiet?: BaoCaoChiTietLoaiSP;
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
  lenhCatId?: string;
  maSP?: string;
  mauSac?: string;
  chiTiet?: {
    aoTron?: number | string;
    aoTru?: number | string;
    boTron?: number | string;
    boTru?: number | string;
  };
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

export function normalizeBaoCaoFromDB(row: Record<string, unknown>): BaoCaoCongViecRecord {
  const khauRaw = String(row.khau || "").trim();
  const khau: KhauBaoCao = isValidKhauBaoCao(khauRaw) ? khauRaw : "khac";
  const normalizedChiTiet = normalizeBreakdownChiTiet(row.chi_tiet ?? row.chiTiet);
  const hasChiTiet = sumBreakdownChiTiet(normalizedChiTiet) > 0;
  const rawQty = parseNonNegativeInt(row.san_luong ?? row.sanLuong) ?? 0;
  const sanLuong = rawQty > 0 ? rawQty : sumBreakdownChiTiet(normalizedChiTiet);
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
    lenhCatId: (row.lenh_cat_id ?? row.lenhCatId) ? String(row.lenh_cat_id ?? row.lenhCatId) : undefined,
    maSP: (row.ma_sp ?? row.maSP) ? String(row.ma_sp ?? row.maSP) : undefined,
    mauSac: (row.mau_sac ?? row.mauSac) ? String(row.mau_sac ?? row.mauSac).trim() : undefined,
    chiTiet: hasChiTiet ? normalizedChiTiet : undefined,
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
    lenhCatId?: string;
    maSP?: string;
    mauSac?: string;
    chiTiet?: BaoCaoChiTietLoaiSP;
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
    lenhCatId?: string;
    maSP?: string;
    mauSac?: string;
    chiTiet?: BaoCaoChiTietLoaiSP;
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

    if (isBreakdownStage(draft.khau)) {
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
    } else if (qty === null || qty <= 0) {
      errors.push(
        `Khâu ${label}: Vui lòng nhập ${draft.khau === "media" ? "số lượng mã ảnh" : "sản lượng"} > 0.`
      );
      return;
    }

    const cleanLenhCatId = draft.lenhCatId?.trim() || undefined;
    const cleanMaSP = draft.maSP?.trim() || undefined;
    const cleanMauSac = draft.mauSac?.trim() || undefined;

    if (draft.khau === "khuy_nut") {
      if (!cleanMaSP && !cleanLenhCatId) {
        errors.push(`Khâu ${label}: Vui lòng chọn hoặc nhập Mã hàng đã làm.`);
        return;
      }
      if (!cleanMauSac) {
        errors.push(`Khâu ${label}: Vui lòng nhập Màu sắc đã làm.`);
        return;
      }
    }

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
      lenhCatId: cleanLenhCatId,
      maSP: cleanMaSP,
      mauSac: cleanMauSac,
      chiTiet,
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
  row: Pick<BaoCaoCongViecRecord, "khau" | "lenhCatId" | "maSP" | "mauSac" | "chiTiet">
): string {
  const def = KHAU_DEF_MAP.get(row.khau);
  const label = def?.label || row.khau;
  const orderParts = [row.lenhCatId, row.maSP].filter(Boolean).join(" · ");
  const breakdown = formatChiTietTags(row.chiTiet).join(" · ");
  return [
    label,
    orderParts || "",
    row.mauSac ? `Màu: ${row.mauSac}` : "",
    breakdown,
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
    const def = KHAU_DEF_MAP.get(r.khau);
    lines.push(
      [
        r.ngay,
        r.soGioLam,
        r.updatedAt || r.createdAt || "",
        r.maNV,
        r.hoTen,
        r.boPhan,
        def?.label || r.khau,
        formatWorkDetailsSummary(r),
        r.sanLuong,
        def?.unit || "SP",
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

    for (const row of stageRows) {
      tongSanLuong += Number(row.sanLuong) || 0;
      tongLoi += Number(row.sanLuongLoi) || 0;
      tongGio += Number(row.soGioLam) || 0;
      if (isBreakdownStage(def.key) && row.chiTiet) {
        breakdown.aoTron += Number(row.chiTiet.aoTron) || 0;
        breakdown.aoTru += Number(row.chiTiet.aoTru) || 0;
        breakdown.boTron += Number(row.chiTiet.boTron) || 0;
        breakdown.boTru += Number(row.chiTiet.boTru) || 0;
      }
      const empKey = normalizeEmpCode(row.maNV);
      if (empKey) {
        distinctPeople.add(empKey);
        distinctPersonDays.add(`${empKey}__${row.ngay}`);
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
