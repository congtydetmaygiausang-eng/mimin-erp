export interface StandardCatChiTiet {
  nhanLieu: "cho_lam" | "hoan_thanh" | "khong_can";
  traiVai: "cho_lam" | "hoan_thanh" | "khong_can";
  catHang: "cho_lam" | "hoan_thanh" | "khong_can";
  epNhan: "cho_lam" | "hoan_thanh" | "khong_can";
  epKeo: "cho_lam" | "hoan_thanh" | "khong_can";
}

export interface StandardCongDoanItem {
  id: string;
  tenCongDoan: string;
  loaiNguoi: "noi_bo" | "xuong_ngoai";
  nguoiMa: string;
  nguoiTen: string;
  donGia: number;
  soLuong: number;
  thanhTien: number;
  daThanhToan: number;
  conLai: number;
  trangThaiTT: "chua_tra" | "tra_mot_phan" | "da_tra_du";
  catChiTiet?: StandardCatChiTiet;
}

export interface StandardMauCongDoanItem {
  id: string;
  ten: string;
  giaCong: StandardCongDoanItem[];
}

export const STANDARD_MAU_CONG_DOAN: StandardMauCongDoanItem[] = [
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
      { id: "nhap_kho", loaiNguoi: "noi_bo", tenCongDoan: "Nhập kho", nguoiMa: "KHO_THANH_PHAM", nguoiTen: "Kho thành phẩm", donGia: 500, soLuong: 0, thanhTien: 0, daThanhToan: 0, conLai: 0, trangThaiTT: "chua_tra" },
    ],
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
      { id: "nhap_kho", loaiNguoi: "noi_bo", tenCongDoan: "Nhập kho", nguoiMa: "KHO_THANH_PHAM", nguoiTen: "Kho thành phẩm", donGia: 500, soLuong: 0, thanhTien: 0, daThanhToan: 0, conLai: 0, trangThaiTT: "chua_tra" },
    ],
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
      { id: "nhap_kho", loaiNguoi: "noi_bo", tenCongDoan: "Nhập kho", nguoiMa: "KHO_THANH_PHAM", nguoiTen: "Kho thành phẩm", donGia: 500, soLuong: 0, thanhTien: 0, daThanhToan: 0, conLai: 0, trangThaiTT: "chua_tra" },
    ],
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
      { id: "nhap_kho", loaiNguoi: "noi_bo", tenCongDoan: "Nhập kho", nguoiMa: "KHO_THANH_PHAM", nguoiTen: "Kho thành phẩm", donGia: 500, soLuong: 0, thanhTien: 0, daThanhToan: 0, conLai: 0, trangThaiTT: "chua_tra" },
    ],
  },
];

export const STANDARD_MAU_CONG_DOAN_IDS = new Set(
  STANDARD_MAU_CONG_DOAN.map((item) => item.id)
);

const STAGE_RANK: Record<string, number> = {
  cat: 10,
  in_theu: 20,
  may_ao: 30,
  may_quan: 40,
  qc: 50,
  khuy_nut: 60,
  ui: 70,
  dong_goi: 80,
  nhap_kho: 90,
};

function normalizeStageKey(stage: { id?: string; tenCongDoan?: string }): string {
  const id = String(stage.id || "").trim().toLowerCase();
  const ten = String(stage.tenCongDoan || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .toLowerCase();

  if (id === "cat" || ten.includes("cat")) return "cat";
  if (id === "in_theu" || id === "in" || id === "theu" || /\bin\b|theu|dap/.test(ten)) return "in_theu";
  if (id === "may_quan" || id === "mayquan" || (ten.includes("may") && ten.includes("quan"))) return "may_quan";
  if (id === "may_ao" || id === "mayao" || id === "may" || ten.includes("may")) return "may_ao";
  if (id === "qc" || /\bqc\b|kiem hang|kiem tra/.test(ten)) return "qc";
  if (id === "khuy_nut" || id === "khuynut" || /khuy|nut/.test(ten)) return "khuy_nut";
  if (id === "ui" || /\bui\b/.test(ten)) return "ui";
  if (id === "dong_goi" || id === "donggoi" || /dong goi|gap/.test(ten)) return "dong_goi";
  if (id === "nhap_kho" || id === "nhapkho" || ten.includes("nhap kho")) return "nhap_kho";
  return id;
}

export function cloneGiaCongStages<T extends StandardCongDoanItem>(stages: readonly T[]): T[] {
  return (stages || []).map((stage) => ({
    ...stage,
    ...(stage.catChiTiet ? { catChiTiet: { ...stage.catChiTiet } } : {}),
  }));
}

export function cloneMauCongDoanItem<T extends StandardMauCongDoanItem>(template: T): T {
  return {
    ...template,
    giaCong: cloneGiaCongStages(template.giaCong),
  };
}

export const DEFAULT_QUAN_GIA_CONG: StandardCongDoanItem[] = [
  { id: "cat", loaiNguoi: "noi_bo", tenCongDoan: "Cắt quần", nguoiMa: "XUONG_NHA", nguoiTen: "Xưởng nhà", donGia: 1200, soLuong: 0, thanhTien: 0, daThanhToan: 0, conLai: 0, trangThaiTT: "chua_tra", catChiTiet: { nhanLieu: "cho_lam", traiVai: "cho_lam", catHang: "cho_lam", epNhan: "cho_lam", epKeo: "khong_can" } },
  { id: "in_theu", loaiNguoi: "xuong_ngoai", tenCongDoan: "In/Thêu", nguoiMa: "GC-IN-007", nguoiTen: "Xưởng in anh Trung Nha Trang", donGia: 1500, soLuong: 0, thanhTien: 0, daThanhToan: 0, conLai: 0, trangThaiTT: "chua_tra" },
  { id: "may_quan", loaiNguoi: "xuong_ngoai", tenCongDoan: "May quần", nguoiMa: "GC-QUAN-001", nguoiTen: "Xưởng may quần chị Dung", donGia: 9500, soLuong: 0, thanhTien: 0, daThanhToan: 0, conLai: 0, trangThaiTT: "chua_tra" },
  { id: "qc", loaiNguoi: "noi_bo", tenCongDoan: "QC (Kiểm hàng)", nguoiMa: "TO_QC", nguoiTen: "Tổ QC", donGia: 500, soLuong: 0, thanhTien: 0, daThanhToan: 0, conLai: 0, trangThaiTT: "chua_tra" },
  { id: "ui", loaiNguoi: "noi_bo", tenCongDoan: "Ủi", nguoiMa: "TO_UI", nguoiTen: "Tổ Ủi", donGia: 900, soLuong: 0, thanhTien: 0, daThanhToan: 0, conLai: 0, trangThaiTT: "chua_tra" },
  { id: "dong_goi", loaiNguoi: "noi_bo", tenCongDoan: "Đóng gói", nguoiMa: "TO_DONG_GOI", nguoiTen: "Tổ Đóng Gói", donGia: 700, soLuong: 0, thanhTien: 0, daThanhToan: 0, conLai: 0, trangThaiTT: "chua_tra" },
  { id: "nhap_kho", loaiNguoi: "noi_bo", tenCongDoan: "Nhập kho", nguoiMa: "KHO_THANH_PHAM", nguoiTen: "Kho thành phẩm", donGia: 500, soLuong: 0, thanhTien: 0, daThanhToan: 0, conLai: 0, trangThaiTT: "chua_tra" },
];

export function resolveMauCongDoanIdForLoaiSP(loaiSP?: string): string {
  const normalized = String(loaiSP || "").trim();
  if (normalized === "AoCoTron") return "MCD-AO-TRON";
  if (normalized === "AoTru" || normalized === "AoPolo") return "MCD-AO-TRU";
  if (normalized === "BoCoTron") return "MCD-BO-TRON";
  if (normalized === "Quan") return "MCD-QUAN";
  return "MCD-BO-TRU";
}

export function buildDefaultGiaCongForModal(loaiSP?: string): StandardCongDoanItem[] {
  const targetId = resolveMauCongDoanIdForLoaiSP(loaiSP);
  if (targetId === "MCD-QUAN") {
    return cloneGiaCongStages(DEFAULT_QUAN_GIA_CONG);
  }
  const found = STANDARD_MAU_CONG_DOAN.find((item) => item.id === targetId) || STANDARD_MAU_CONG_DOAN[3];
  return cloneGiaCongStages(found.giaCong);
}

export function inferStageLoaiNguoi(tenCongDoan: string): "noi_bo" | "xuong_ngoai" {
  const key = normalizeStageKey({ tenCongDoan });
  return key === "in_theu" || key === "may_ao" || key === "may_quan" ? "xuong_ngoai" : "noi_bo";
}

/**
 * Repairs or upgrades an existing standard `MCD-*` template while preserving valid
 * user-customized workshop assignments and unit prices on existing stages.
 */
export function reconcileStandardMauCongDoan(
  existing: Partial<StandardMauCongDoanItem> | null | undefined,
  standard: StandardMauCongDoanItem,
  options?: { preserveDeletedAndOrder?: boolean }
): { item: StandardMauCongDoanItem; updated: boolean } {
  const existingStages = Array.isArray(existing?.giaCong) ? existing.giaCong : [];
  const hasAnyAssignee = existingStages.some((stage) => Boolean(stage?.nguoiMa));
  if (existingStages.length === 0 || (!hasAnyAssignee && !options?.preserveDeletedAndOrder)) {
    return { item: cloneMauCongDoanItem(standard), updated: true };
  }

  let updated = false;
  const standardByKey = new Map(standard.giaCong.map((stage) => [stage.id, stage]));
  const existingByKey = new Map<string, StandardCongDoanItem>();
  const preservedOrderStages: StandardCongDoanItem[] = [];
  const extras: StandardCongDoanItem[] = [];

  for (const rawStage of existingStages) {
    if (!rawStage || typeof rawStage !== "object") continue;
    const key = normalizeStageKey(rawStage);
    const stdMatch = standardByKey.get(key);
    if (stdMatch && !existingByKey.has(key)) {
      const nextLoaiNguoi = rawStage.loaiNguoi || stdMatch.loaiNguoi;
      const nextNguoiMa = rawStage.nguoiMa || stdMatch.nguoiMa;
      const nextNguoiTen = rawStage.nguoiTen || stdMatch.nguoiTen;
      const nextDonGia =
        Number.isFinite(Number(rawStage.donGia)) && Number(rawStage.donGia) >= 0
          ? Number(rawStage.donGia)
          : stdMatch.donGia;
      if (
        rawStage.id !== stdMatch.id ||
        !rawStage.loaiNguoi ||
        !rawStage.nguoiMa
      ) {
        updated = true;
      }
      const normalizedStage: StandardCongDoanItem = {
        ...stdMatch,
        ...rawStage,
        id: stdMatch.id,
        loaiNguoi: nextLoaiNguoi,
        nguoiMa: nextNguoiMa,
        nguoiTen: nextNguoiTen,
        donGia: nextDonGia,
        catChiTiet: rawStage.catChiTiet
          ? { ...stdMatch.catChiTiet, ...rawStage.catChiTiet }
          : stdMatch.catChiTiet
            ? { ...stdMatch.catChiTiet }
            : undefined,
      };
      existingByKey.set(key, normalizedStage);
      preservedOrderStages.push(normalizedStage);
    } else {
      const extraStage: StandardCongDoanItem = {
        ...rawStage,
        id: rawStage.id || `cd_${extras.length + 1}`,
        tenCongDoan: rawStage.tenCongDoan || "Công đoạn khác",
        loaiNguoi: rawStage.loaiNguoi || inferStageLoaiNguoi(rawStage.tenCongDoan || ""),
        nguoiMa: rawStage.nguoiMa || "",
        nguoiTen: rawStage.nguoiTen || "",
        donGia: Number(rawStage.donGia) || 0,
        soLuong: Number(rawStage.soLuong) || 0,
        thanhTien: Number(rawStage.thanhTien) || 0,
        daThanhToan: Number(rawStage.daThanhToan) || 0,
        conLai: Number(rawStage.conLai) || 0,
        trangThaiTT: rawStage.trangThaiTT || "chua_tra",
      };
      extras.push(extraStage);
      preservedOrderStages.push(extraStage);
    }
  }

  let combined: StandardCongDoanItem[];
  if (options?.preserveDeletedAndOrder) {
    combined = preservedOrderStages;
  } else {
    const orderedStandard: StandardCongDoanItem[] = [];
    for (const stdStage of standard.giaCong) {
      const existingStage = existingByKey.get(stdStage.id);
      if (existingStage) {
        orderedStandard.push(existingStage);
      } else {
        orderedStandard.push({
          ...stdStage,
          ...(stdStage.catChiTiet ? { catChiTiet: { ...stdStage.catChiTiet } } : {}),
        });
        updated = true;
      }
    }

    combined = [...orderedStandard, ...extras].sort(
      (a, b) => (STAGE_RANK[a.id] ?? 999) - (STAGE_RANK[b.id] ?? 999)
    );
    if (combined.length !== existingStages.length) {
      updated = true;
    }
  }

  const nextTen = String(existing?.ten || "").trim() || standard.ten;
  if (nextTen !== existing?.ten) updated = true;

  return {
    item: {
      id: standard.id,
      ten: nextTen,
      giaCong: combined,
    },
    updated,
  };
}

/**
 * Ensures all 4 canonical product templates (`Áo tròn`, `Áo trụ`, `Bộ tròn`, `Bộ trụ`)
 * exist cleanly in `dsMauCongDoan` unless explicitly deleted after this version,
 * while preserving user-created custom templates and user-customized stage deletions/order.
 */
export function ensureCompleteMauCongDoan<T extends StandardMauCongDoanItem>(
  existingList: readonly T[] | null | undefined,
  deletedStandardIds: Iterable<string> = [],
  customizedStandardIds: Iterable<string> = []
): {
  items: T[];
  changed: boolean;
  upsertedStandardItems: T[];
} {
  const deletedSet = new Set(Array.from(deletedStandardIds).map((id) => String(id).trim()));
  const customizedSet = new Set(Array.from(customizedStandardIds).map((id) => String(id).trim()));
  const list = Array.isArray(existingList) ? existingList : [];
  const byId = new Map<string, T>();
  for (const entry of list) {
    if (entry && typeof entry.id === "string" && entry.id.trim()) {
      byId.set(entry.id, entry);
    }
  }

  let changed = false;
  const standardOutput: T[] = [];
  const upsertedStandardItems: T[] = [];

  for (const std of STANDARD_MAU_CONG_DOAN) {
    if (deletedSet.has(std.id)) {
      if (byId.has(std.id)) changed = true;
      continue;
    }
    const existing = byId.get(std.id);
    const reconciled = reconcileStandardMauCongDoan(existing, std, {
      preserveDeletedAndOrder: customizedSet.has(std.id),
    });
    const nextItem = reconciled.item as T;
    standardOutput.push(nextItem);
    if (!existing || reconciled.updated) {
      changed = true;
      upsertedStandardItems.push(nextItem);
    }
  }

  const customItems = list.filter(
    (entry) =>
      entry &&
      typeof entry.id === "string" &&
      entry.id.trim() &&
      !STANDARD_MAU_CONG_DOAN_IDS.has(entry.id) &&
      !deletedSet.has(entry.id)
  );

  const nextItems = [...standardOutput, ...customItems];
  if (nextItems.length !== list.length) {
    changed = true;
  }

  return {
    items: nextItems,
    changed,
    upsertedStandardItems,
  };
}

export interface MauCongDoanSummary {
  totalStages: number;
  totalDonGia: number;
  noiBoCount: number;
  ngoaiCount: number;
  noiBoDonGia: number;
  ngoaiDonGia: number;
}

export function isStageOutsourceType(stage: {
  loaiNguoi?: string;
  tenCongDoan?: string;
  nguoiMa?: string;
}): boolean {
  if (stage.loaiNguoi === "xuong_ngoai") return true;
  if (stage.loaiNguoi === "noi_bo") return false;
  if (String(stage.nguoiMa || "").startsWith("GC-")) return true;
  return inferStageLoaiNguoi(String(stage.tenCongDoan || "")) === "xuong_ngoai";
}

export function summarizeMauCongDoan(
  stages: readonly {
    loaiNguoi?: string;
    tenCongDoan?: string;
    nguoiMa?: string;
    donGia?: number;
  }[] | null | undefined
): MauCongDoanSummary {
  const list = Array.isArray(stages) ? stages : [];
  let totalDonGia = 0;
  let noiBoCount = 0;
  let ngoaiCount = 0;
  let noiBoDonGia = 0;
  let ngoaiDonGia = 0;

  for (const stage of list) {
    if (!stage) continue;
    const price = Number.isFinite(Number(stage.donGia)) ? Math.max(0, Number(stage.donGia)) : 0;
    totalDonGia += price;
    if (isStageOutsourceType(stage)) {
      ngoaiCount += 1;
      ngoaiDonGia += price;
    } else {
      noiBoCount += 1;
      noiBoDonGia += price;
    }
  }

  return {
    totalStages: list.length,
    totalDonGia,
    noiBoCount,
    ngoaiCount,
    noiBoDonGia,
    ngoaiDonGia,
  };
}

export function removeStageAtIndexImmutable<T>(
  stages: readonly T[],
  index: number
): T[] {
  if (!Array.isArray(stages)) return [];
  if (index < 0 || index >= stages.length) return [...stages];
  return stages.filter((_, idx) => idx !== index);
}

export function moveStageImmutable<T>(
  stages: readonly T[],
  index: number,
  direction: "up" | "down"
): T[] {
  if (!Array.isArray(stages)) return [];
  const targetIndex = direction === "up" ? index - 1 : index + 1;
  if (index < 0 || index >= stages.length || targetIndex < 0 || targetIndex >= stages.length) {
    return [...stages];
  }
  const next = [...stages];
  const moved = next[index];
  next[index] = next[targetIndex];
  next[targetIndex] = moved;
  return next;
}

export function sortStagesByStandardOrder<T extends { id?: string; tenCongDoan?: string }>(
  stages: readonly T[]
): T[] {
  if (!Array.isArray(stages)) return [];
  return stages
    .map((stage, originalIndex) => {
      const key = normalizeStageKey(stage);
      const rank = STAGE_RANK[key] ?? 999;
      return { stage, originalIndex, rank };
    })
    .sort((a, b) => a.rank - b.rank || a.originalIndex - b.originalIndex)
    .map((entry) => entry.stage);
}

function normalizeTemplateLabel(value?: string): string {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .trim()
    .toLowerCase();
}

const LOAI_SP_TEMPLATE_SPEC: Record<string, { id: string; aliases: readonly string[] }> = {
  AoCoTron: { id: "MCD-AO-TRON", aliases: ["ao tron", "ao co tron"] },
  AoTru: { id: "MCD-AO-TRU", aliases: ["ao tru", "ao polo"] },
  AoPolo: { id: "MCD-AO-TRU", aliases: ["ao tru", "ao polo"] },
  BoCoTron: { id: "MCD-BO-TRON", aliases: ["bo tron", "bo co tron"] },
  BoTru: { id: "MCD-BO-TRU", aliases: ["bo tru", "bo co tru"] },
  Quan: { id: "MCD-QUAN", aliases: ["quan", "may quan"] },
};

/**
 * Resolves the configured stage template from `dsMauCongDoan` matching `loaiSP`
 * (preferring canonical ID such as `MCD-AO-TRU`, with accent-insensitive name fallback),
 * returning an immutable clone of its stages or `null` when `loaiSP` has no template mapping.
 */
export function resolveMauCongDoanForLoaiSP<T extends StandardMauCongDoanItem>(
  templates: readonly T[] | null | undefined,
  loaiSP?: string
): { id: string; template: T; giaCong: StandardCongDoanItem[] } | null {
  const key = String(loaiSP || "").trim();
  const spec = LOAI_SP_TEMPLATE_SPEC[key];
  if (!spec || !Array.isArray(templates)) {
    return null;
  }

  const byId = templates.find((item) => item && item.id === spec.id);
  const byExactName =
    byId ||
    templates.find((item) => {
      if (!item?.ten) return false;
      const normalizedName = normalizeTemplateLabel(item.ten);
      return spec.aliases.some((alias) => normalizedName === alias);
    });
  const matched =
    byExactName ||
    templates.find((item) => {
      if (!item?.ten) return false;
      const normalizedName = normalizeTemplateLabel(item.ten);
      return spec.aliases.some((alias) => normalizedName.includes(alias));
    });

  if (!matched) {
    if (key === "Quan") {
      const giaCong = cloneGiaCongStages(DEFAULT_QUAN_GIA_CONG);
      return {
        id: "MCD-QUAN",
        template: { id: "MCD-QUAN", ten: "Quần", giaCong } as T,
        giaCong,
      };
    }
    return null;
  }

  return {
    id: matched.id,
    template: matched,
    giaCong: cloneGiaCongStages(matched.giaCong),
  };
}

export interface ShouldAutoApplyMauCongDoanParams {
  isOpen: boolean;
  isEditing: boolean;
  draftLoaded: boolean;
  editLoaded: boolean;
  trangThai?: string;
  isLoaiSPChanged: boolean;
  isAutoAppliedSynced: boolean;
  currentMauCongDoan?: string;
  currentPhanCongLength: number;
  userEditedPhanCong: boolean;
}

/**
 * Determines whether selecting or initializing `loaiSP` should populate `mauCongDoan`
 * and `phanCong` from `dsMauCongDoan`, while protecting non-draft orders and manual edits.
 */
export function shouldAutoApplyMauCongDoanForLoaiSP(
  params: ShouldAutoApplyMauCongDoanParams
): boolean {
  if (!params.isOpen) return false;

  if (params.isEditing) {
    if (!params.editLoaded) return false;
    const isDraftEdit = !params.trangThai || params.trangThai === "Nhap";
    if (!isDraftEdit) return false;
    if (params.isLoaiSPChanged) return true;
    if (params.isAutoAppliedSynced && !params.userEditedPhanCong) return true;
    return (
      !params.userEditedPhanCong &&
      !String(params.currentMauCongDoan || "").trim() &&
      params.currentPhanCongLength === 0
    );
  }

  if (!params.draftLoaded) return false;
  if (params.isLoaiSPChanged) return true;
  if (params.isAutoAppliedSynced && !params.userEditedPhanCong) return true;

  return (
    !params.userEditedPhanCong &&
    !String(params.currentMauCongDoan || "").trim() &&
    params.currentPhanCongLength === 0
  );
}

export interface EvaluateStageTemplateSyncParams {
  isOpen: boolean;
  isEditing: boolean;
  draftLoaded: boolean;
  editLoaded: boolean;
  editingLoaiSP?: string;
  currentLoaiSP: string;
  prevTrackedLoaiSP: string | null;
  trangThai?: string;
  isAutoAppliedSynced: boolean;
  currentMauCongDoan?: string;
  currentPhanCongLength: number;
  userEditedPhanCong: boolean;
}

export interface StageTemplateSyncDecision {
  waitingForHydration: boolean;
  isLoaiSPChanged: boolean;
  nextTrackedLoaiSP: string | null;
  shouldApply: boolean;
}

/**
 * Pure transition guard for modal stage-template synchronization.
 * Waits until React state (`currentLoaiSP`) catches up with `editingLoaiSP`
 * after loading an existing order so the default-state -> saved-type transition
 * is never mistaken for a manual product-type change that wipes saved stages.
 */
export function evaluateStageTemplateSync(
  params: EvaluateStageTemplateSyncParams
): StageTemplateSyncDecision {
  if (!params.isOpen) {
    return {
      waitingForHydration: true,
      isLoaiSPChanged: false,
      nextTrackedLoaiSP: params.prevTrackedLoaiSP,
      shouldApply: false,
    };
  }

  if (!params.isEditing && !params.draftLoaded) {
    return {
      waitingForHydration: true,
      isLoaiSPChanged: false,
      nextTrackedLoaiSP: params.prevTrackedLoaiSP,
      shouldApply: false,
    };
  }

  if (params.isEditing) {
    if (!params.editLoaded) {
      return {
        waitingForHydration: true,
        isLoaiSPChanged: false,
        nextTrackedLoaiSP: params.prevTrackedLoaiSP,
        shouldApply: false,
      };
    }
    if (
      params.prevTrackedLoaiSP === null &&
      params.editingLoaiSP &&
      params.currentLoaiSP !== params.editingLoaiSP
    ) {
      return {
        waitingForHydration: true,
        isLoaiSPChanged: false,
        nextTrackedLoaiSP: null,
        shouldApply: false,
      };
    }
  }

  const isLoaiSPChanged =
    params.prevTrackedLoaiSP !== null &&
    params.prevTrackedLoaiSP !== params.currentLoaiSP;

  const shouldApply = shouldAutoApplyMauCongDoanForLoaiSP({
    isOpen: params.isOpen,
    isEditing: params.isEditing,
    draftLoaded: params.draftLoaded,
    editLoaded: params.editLoaded,
    trangThai: params.trangThai,
    isLoaiSPChanged,
    isAutoAppliedSynced: params.isAutoAppliedSynced,
    currentMauCongDoan: params.currentMauCongDoan,
    currentPhanCongLength: params.currentPhanCongLength,
    userEditedPhanCong: params.userEditedPhanCong,
  });

  return {
    waitingForHydration: false,
    isLoaiSPChanged,
    nextTrackedLoaiSP: params.currentLoaiSP,
    shouldApply,
  };
}
