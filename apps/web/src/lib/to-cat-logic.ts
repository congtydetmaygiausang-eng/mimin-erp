import type {
  CongDoanItem,
  LenhCat,
  MauVai,
  TrangThaiCongDoan,
} from "./data/lenh-cat-store";
import { buildChiTietMauFromSizes, type ChiTietMauCongDoan } from "./data/cong-doan-helper";
import { buildResetStagesAndColorsFields } from "./lenh-cat-complete";
import { isCuttingStage } from "./production-stage-order";
import { isLenhCatVisibleInToCat } from "./to-cat-visibility";

export interface ToCatMetricsResult {
  hasCatEntered: boolean;
  slCatThucTe: number;
  slLoi: number;
  emptyColorNamesCount: number;
}

function resolveCatSizeKey(
  mau: MauVai,
  lcPhanCong: CongDoanItem[] | undefined,
  pcCat?: CongDoanItem | null
): string | undefined {
  const details = mau?.tyLeSizeChiTiet;
  if (!details) return undefined;
  if (pcCat?.id && Array.isArray(details[pcCat.id])) return pcCat.id;
  return Object.keys(details).find(
    (k) =>
      k.toLowerCase().includes("cat") ||
      (lcPhanCong?.find((p) => p.id === k)?.tenCongDoan || "")
        .toLowerCase()
        .includes("cắt")
  );
}

/**
 * Tính chính xác số lượng Tổ Cắt ĐÃ NHẬP THỰC TẾ.
 * Tuyệt đối KHÔNG lấy fallback từ `phanBoSize` / `slDuKien` / `tongSL` (SL kế hoạch)
 * làm "SL Đạt" của Tổ Cắt — chỉ tính từ dữ liệu cắt thực tế đã nhập (`tyLeSizeChiTiet`,
 * `slThucTe`, `chiTietMau` hoặc `soLuongHoanThanh`).
 */
export function computeToCatMetrics(
  lc: Pick<LenhCat, "dsMau" | "phanCong" | "tongSL" | "tongSLThucTe">,
  pcCat?: CongDoanItem | null
): ToCatMetricsResult {
  const dsMau = Array.isArray(lc?.dsMau) ? lc.dsMau : [];
  const catStage =
    pcCat || (lc.phanCong || []).find((p) => isCuttingStage(p)) || null;
  const chiTietList = Array.isArray(catStage?.chiTietMau)
    ? catStage!.chiTietMau!
    : [];

  let totalFromColors = 0;
  let hasAnyColorEntry = false;
  let emptyColorNamesCount = 0;

  dsMau.forEach((mau, idx) => {
    const cleanName = (mau?.ten || "").trim();
    if (!cleanName) emptyColorNamesCount += 1;

    const catKey = resolveCatSizeKey(mau, lc.phanCong, catStage);
    const catSizes = catKey ? mau.tyLeSizeChiTiet?.[catKey] : undefined;
    const catSizeSum = Array.isArray(catSizes)
      ? catSizes.reduce((s, r) => s + (Number(r?.sl) || 0), 0)
      : 0;

    const ct = chiTietList.find(
      (c: any) =>
        (typeof c.mauIdx === "number" && c.mauIdx === idx) ||
        (typeof c.mauIdx !== "number" &&
          cleanName !== "" &&
          c.mau === mau.ten)
    );

    const mauSlThucTe = Number(mau?.slThucTe) || 0;
    const ctDat = Number(ct?.soLuongDat) || 0;
    const ctLoi = Number(ct?.soLuongLoi) || 0;

    if (catSizeSum > 0) {
      hasAnyColorEntry = true;
      totalFromColors += catSizeSum;
    } else if (mauSlThucTe > 0) {
      hasAnyColorEntry = true;
      totalFromColors += mauSlThucTe;
    } else if (ct && (ctDat > 0 || ctLoi > 0)) {
      hasAnyColorEntry = true;
      totalFromColors += ctDat;
    }
  });

  const pcHoanThanh = Number(catStage?.soLuongHoanThanh) || 0;
  const hasCatEntered = hasAnyColorEntry || pcHoanThanh > 0;
  const slCatThucTe = hasAnyColorEntry
    ? totalFromColors
    : pcHoanThanh > 0
      ? pcHoanThanh
      : 0;

  return {
    hasCatEntered,
    slCatThucTe,
    slLoi: Number(catStage?.soLuongLoi) || 0,
    emptyColorNamesCount,
  };
}

/**
 * Chuẩn hóa trạng thái hiển thị của khâu Tổ Cắt.
 * Nếu `pcCat.trangThaiCD` chưa được khởi tạo (undefined hoặc "chua_bat_dau")
 * thì chỉ coi là "hoan_thanh" nếu `lc.trangThai === "HoanThanh"`, còn lại
 * luôn giữ "cho_giao" (Chờ nhận) để Tổ Cắt thấy nút Nhận việc và xuất kho chuẩn.
 */
export function resolveToCatStageStatus(
  lc: Pick<LenhCat, "trangThai">,
  pcCat?: Pick<CongDoanItem, "trangThaiCD"> | null
): TrangThaiCongDoan {
  if (lc.trangThai === "HoanThanh") return "hoan_thanh";
  const rawTT = pcCat?.trangThaiCD as TrangThaiCongDoan | undefined;
  if (
    rawTT === "dang_lam" ||
    rawTT === "hoan_thanh" ||
    rawTT === "cho_qc" ||
    rawTT === "co_loi" ||
    rawTT === "cho_giao"
  ) {
    return rawTT;
  }
  return "cho_giao";
}

export type ToCatQuickFilterKey =
  | "ALL"
  | "cho_nhan"
  | "dang_cat"
  | "san_sang_chuyen"
  | "thieu_ten_mau";

/**
 * Phân loại lệnh trong tab "Đang chờ / Đang làm" của Tổ Cắt để lọc nhanh.
 */
export function matchesToCatQuickFilter(
  filter: ToCatQuickFilterKey,
  params: {
    tt: TrangThaiCongDoan;
    canTransfer: boolean;
    emptyColorNamesCount: number;
  }
): boolean {
  if (filter === "ALL") return true;
  if (filter === "cho_nhan") return params.tt === "cho_giao";
  if (filter === "san_sang_chuyen") return params.tt === "dang_lam" && params.canTransfer;
  if (filter === "dang_cat") return params.tt === "dang_lam" && !params.canTransfer;
  if (filter === "thieu_ten_mau") return params.emptyColorNamesCount > 0;
  return true;
}

/**
 * Kiểm tra một lệnh cắt đang hiển thị ở Tổ Cắt có thể quay lại trạng thái "Chưa nhận việc"
 * (`ChuyenTiep` / `cho_giao`) để cập nhật lại từ đầu hay không.
 */
export function canResetToCatToUnreceived(
  lc?: Pick<
    LenhCat,
    "trangThai" | "daAn" | "phanCong" | "tongSLThucTe" | "dsMau"
  > | null,
  pcCat?: Pick<CongDoanItem, "trangThaiCD" | "soLuongHoanThanh"> | null,
  scope: "include_cut_completed" | "active_cutting" = "include_cut_completed"
): boolean {
  if (!lc || !isLenhCatVisibleInToCat(lc)) return false;
  if (lc.trangThai === "HoanThanh") return false;

  const catStage =
    pcCat || (lc.phanCong || []).find((p) => isCuttingStage(p)) || null;
  const catTT = resolveToCatStageStatus(lc, catStage);
  if (scope === "active_cutting" && catTT === "hoan_thanh") {
    return false;
  }
  if (catTT !== "cho_giao") return true;
  if (lc.trangThai === "DangCat") return true;
  if ((Number(lc.tongSLThucTe) || 0) > 0) return true;

  const hasStartedAnyStage = (lc.phanCong || []).some((p) => {
    const rawTT = p?.trangThaiCD;
    if (
      rawTT === "dang_lam" ||
      rawTT === "hoan_thanh" ||
      rawTT === "cho_qc" ||
      rawTT === "co_loi"
    ) {
      return true;
    }
    if ((Number(p?.soLuongHoanThanh) || 0) > 0) return true;
    if (
      p?.catChiTiet &&
      Object.values(p.catChiTiet).some((v) => v === "hoan_thanh")
    ) {
      return true;
    }
    return false;
  });
  if (hasStartedAnyStage) return true;

  return (lc.dsMau || []).some(
    (m) =>
      (Number(m?.slThucTe) || 0) > 0 ||
      Boolean(m?.tyLeSizeChiTiet && Object.keys(m.tyLeSizeChiTiet).length > 0)
  );
}

/**
 * Tạo patch đưa lệnh cắt trong Tổ Cắt quay lại đúng trạng thái lúc Chưa nhận việc (`ChuyenTiep` / `cho_giao`)
 * để cập nhật lại từng mã từ đầu.
 */
export function buildResetToCatUnreceivedPatch(
  lc: LenhCat,
  nextBangCOGS?: LenhCat["bangCOGS"]
): Partial<LenhCat> {
  const resetFields = buildResetStagesAndColorsFields(lc);
  return {
    trangThai: "ChuyenTiep",
    ...resetFields,
    ...(nextBangCOGS !== undefined
      ? { bangCOGS: nextBangCOGS }
      : lc.bangCOGS
        ? { bangCOGS: lc.bangCOGS }
        : {}),
  };
}

/**
 * Đồng bộ ngược từ bảng size cắt thực tế (`tyLeSizeChiTiet`) sang `dsMau[i].slThucTe`,
 * `phanCong[cat].chiTietMau`, `soLuongHoanThanh`, `soLuongLoi` và `tongSLThucTe`
 * để dữ liệu giữa `TyLeSizeModal` và `ChiTietMauHistoryModal` ("Nhập SL") luôn
 * nhất quán tuyệt đối ở cả `/lenh-cat/` lẫn `/to-cat-work/`.
 */
export function syncCuttingStageFromSizes(
  lc: LenhCat,
  nextDsMau: MauVai[],
  basePhanCong?: CongDoanItem[]
): {
  dsMau: MauVai[];
  phanCong: CongDoanItem[];
  tongSLThucTe: number;
  chiTietMau: ChiTietMauCongDoan[];
  emptyColorNamesCount: number;
} {
  const today = new Date().toISOString().slice(0, 10);
  const workingPhanCong: CongDoanItem[] = [...(basePhanCong ?? lc.phanCong ?? [])];

  let catStage = workingPhanCong.find((pc) => isCuttingStage(pc));
  if (!catStage) {
    catStage = {
      id: "cat",
      tenCongDoan: "Cắt",
      loaiNguoi: "noi_bo",
      nguoiMa: lc.phuTrachCat || "XUONG_NHA",
      nguoiTen: "Xưởng nhà",
      donGia: 0,
      soLuong: lc.tongSL,
      thanhTien: 0,
      daThanhToan: 0,
      conLai: 0,
      trangThaiTT: "chua_tra",
      trangThaiCD: "dang_lam",
      ngayNhanViec: today,
      chiTietMau: [],
    } as unknown as CongDoanItem;
    workingPhanCong.unshift(catStage);
  }

  const catStageId = catStage.id || "cat";
  let tongSLThucTe = 0;
  let emptyColorNamesCount = 0;

  const syncedDsMau: MauVai[] = nextDsMau.map((mau) => {
    if (!(mau.ten || "").trim()) emptyColorNamesCount += 1;
    const catKey = resolveCatSizeKey(mau, workingPhanCong, catStage) || catStageId;
    const sizes = mau.tyLeSizeChiTiet?.[catKey];
    const sumCat = Array.isArray(sizes)
      ? sizes.reduce((s, r) => s + (Number(r?.sl) || 0), 0)
      : 0;
    tongSLThucTe += sumCat;
    return {
      ...mau,
      slThucTe: sumCat > 0 ? sumCat : undefined,
    };
  });

  const derivedChiTiet = buildChiTietMauFromSizes(
    { ...lc, dsMau: syncedDsMau, phanCong: workingPhanCong },
    catStageId
  );

  // Gắn mauIdx để hỗ trợ cả các lệnh có tên màu trùng hoặc rỗng không bị đè nhầm
  const indexedChiTiet: ChiTietMauCongDoan[] = [];
  syncedDsMau.forEach((mau, idx) => {
    const catKey = resolveCatSizeKey(mau, workingPhanCong, catStage) || catStageId;
    const sizes = mau.tyLeSizeChiTiet?.[catKey];
    const sumCat = Array.isArray(sizes)
      ? sizes.reduce((s, r) => s + (Number(r?.sl) || 0), 0)
      : 0;
    if (sumCat > 0) {
      indexedChiTiet.push({
        mau: (mau.ten || "").trim() || `Màu #${idx + 1}`,
        mauIdx: idx,
        soLuongNhan: sumCat,
        soLuongDat: sumCat,
        soLuongLoi: 0,
      } as ChiTietMauCongDoan);
    }
  });

  const finalChiTietMau =
    indexedChiTiet.length > 0 ? indexedChiTiet : derivedChiTiet;

  const syncedPhanCong = workingPhanCong.map((pc) => {
    if (pc.id !== catStage!.id) return pc;
    const nextTrangThai =
      !pc.trangThaiCD ||
      pc.trangThaiCD === "cho_giao" ||
      pc.trangThaiCD === "chua_bat_dau"
        ? tongSLThucTe > 0
          ? "dang_lam"
          : pc.trangThaiCD
        : pc.trangThaiCD;
    return {
      ...pc,
      trangThaiCD: nextTrangThai,
      ngayNhanViec:
        nextTrangThai === "dang_lam" && !pc.ngayNhanViec
          ? today
          : pc.ngayNhanViec,
      chiTietMau: finalChiTietMau,
      soLuongHoanThanh: tongSLThucTe,
      soLuongLoi: 0,
    };
  });

  return {
    dsMau: syncedDsMau,
    phanCong: syncedPhanCong,
    tongSLThucTe,
    chiTietMau: finalChiTietMau,
    emptyColorNamesCount,
  };
}
