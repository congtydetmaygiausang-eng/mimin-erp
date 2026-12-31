import type { CongDoanItem, LenhCat, LoaiSP } from "./data/lenh-cat-store";

const LOAI_SP_LABEL_MAP: Record<LoaiSP, string> = {
  AoTru: "Áo Trụ",
  AoCoTron: "Áo Cổ Tròn",
  BoTru: "Bộ Trụ",
  BoCoTron: "Bộ Cổ Tròn",
  AoPolo: "Áo Polo",
  Quan: "Quần",
  PhuKien: "Phụ Kiện",
};

export type KiemDemStageKey = "may_ao" | "may_quan" | "in_theu";

export type KiemDemStageStatus =
  | "khong_ap_dung"
  | "chua_giao"
  | "thieu_can_bu"
  | "du"
  | "chot_du_co_loi";

export type KiemDemOverallStatus =
  | "chua_giao"
  | "dang_giao_thieu"
  | "du_toan_bo"
  | "hoan_tat_co_loi";

export interface KiemDemRecord {
  id: string;
  lenhCatId: string;
  maSP: string;
  tenSP: string;
  loaiSP: string;
  congDoan: KiemDemStageKey;
  maXuong: string;
  tenXuong: string;
  ngayGiaoThucTe: string; // ISO string YYYY-MM-DDTHH:mm[:ss]
  kyDoiSoat: string; // YYYY-MM
  slDat: number;
  slLoi: number;
  chotHoanTat: boolean;
  lyDoChot: string;
  nguoiGiao: string;
  maNvNhan: string;
  tenNvNhan: string;
  hinhAnhUrls: string[];
  chuKyNguoiGiaoUrl: string;
  chuKyNguoiNhanUrl: string;
  ghiChu: string;
  trangThai: "hop_le" | "da_huy";
  lyDoHuy?: string;
  nguoiHuy?: string;
  createdAt: string;
  updatedAt: string;
}

export interface KiemDemStagePlan {
  congDoan: KiemDemStageKey;
  label: string;
  apDung: boolean;
  lyDoKhongApDung?: string;
  maXuong: string;
  tenXuong: string;
  slCanGiao: number;
}

export interface KiemDemStageSummary extends KiemDemStagePlan {
  tongDat: number;
  tongLoi: number;
  conThieu: number;
  daChotHoanTat: boolean;
  lyDoChot: string;
  soDotGiao: number;
  pendingRecountCount: number;
  lanGiaoCuoi: string;
  phanTramDat: number;
  status: KiemDemStageStatus;
  records: KiemDemRecord[];
}

export const PENDING_RECOUNT_TAG = "[Chờ kiểm đếm lại]";

export function isRecordPendingRecount(rec: Pick<KiemDemRecord, "trangThai" | "ghiChu">): boolean {
  return rec.trangThai !== "da_huy" && String(rec.ghiChu || "").includes(PENDING_RECOUNT_TAG);
}

export interface KiemDemOrderSummary {
  lenhCatId: string;
  maSP: string;
  tenSP: string;
  loaiSP: LoaiSP | string;
  loaiSPLabel: string;
  ngayTao: string;
  hanHoanThanh: string;
  hinhAnh?: string;
  tiLeSize: string;
  slDuKien: number;
  slCatThucTe: number;
  slCanGiao: number;
  nguonSL: "cat_thuc_te" | "du_kien";
  stages: Record<KiemDemStageKey, KiemDemStageSummary>;
  overallStatus: KiemDemOverallStatus;
  overallDetail: string;
  tongSoDotGiao: number;
  tongLoiTatCa: number;
  lanGiaoGanNhat: string;
  kyLienQuan: string[];
  allRecords: KiemDemRecord[];
  lenhCat: LenhCat;
}

export interface WorkshopMonthlyStat {
  tenXuong: string;
  maXuong: string;
  soMaMayAo: number;
  soMaMayAoDu: number;
  slMayAoCan: number;
  slMayAoDat: number;
  slMayAoLoi: number;
  soMaMayQuan: number;
  soMaMayQuanDu: number;
  slMayQuanCan: number;
  slMayQuanDat: number;
  slMayQuanLoi: number;
  soMaInTheu: number;
  soMaInTheuDu: number;
  slInTheuCan: number;
  slInTheuDat: number;
  slInTheuLoi: number;
  tongSoMaThamGia: number;
  tongMaGiaoDu: number;
  tongMaConThieu: number;
}

export const KIEM_DEM_STAGE_LABELS: Record<KiemDemStageKey, string> = {
  may_ao: "Gia công May Áo",
  may_quan: "Gia công May Quần",
  in_theu: "Gia công In / Thêu",
};

export const KIEM_DEM_STAGE_KEYS: readonly KiemDemStageKey[] = [
  "may_ao",
  "may_quan",
  "in_theu",
];

function isBoOrder(loaiSP?: string): boolean {
  const s = (loaiSP || "").toLowerCase();
  return s === "botru" || s === "bocotron" || s.includes("bo") || s.includes("bộ");
}

function isPureShirtOrder(loaiSP?: string): boolean {
  const s = (loaiSP || "").toLowerCase();
  return s === "aotru" || s === "aocotron" || s === "aopolo" || (s.includes("ao") && !s.includes("bo"));
}

function cleanWorkshopName(name?: string): string {
  return String(name || "").trim();
}

function isUnassignedOrNoneWorkshop(name?: string): boolean {
  const s = cleanWorkshopName(name).toLowerCase();
  if (!s) return true;
  return (
    s.includes("không có") ||
    s.includes("khong co") ||
    s === "chưa gán" ||
    s === "chưa chọn" ||
    s === "-" ||
    s === "—"
  );
}

/** Chuẩn hóa kyDoiSoat (YYYY-MM) từ chuỗi ngày ISO bất kỳ. */
export function extractKyDoiSoat(dateStr?: string): string {
  const s = String(dateStr || "").trim();
  const m = s.match(/^(\d{4}-\d{2})/);
  if (m) return m[1];
  const d = new Date(s);
  if (!Number.isNaN(d.getTime())) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  }
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

/**
 * Tách kế hoạch 3 đầu mối gia công (May Áo, May Quần, In/Thêu) & SL chuẩn cần giao từ Lệnh cắt.
 * Ưu tiên lấy SL Cắt thực tế (`tongSLThucTe`) nếu đã nhập, nếu chưa thì dùng `tongSL` dự kiến.
 */
export function resolveOrderOutsourcePlan(lc: LenhCat): {
  slDuKien: number;
  slCatThucTe: number;
  slCanGiao: number;
  nguonSL: "cat_thuc_te" | "du_kien";
  plans: Record<KiemDemStageKey, KiemDemStagePlan>;
} {
  const slDuKien = Math.max(0, Number(lc.tongSL) || 0);
  const slCatThucTe = Math.max(0, Number(lc.tongSLThucTe) || 0);
  const slCanGiao = slCatThucTe > 0 ? slCatThucTe : slDuKien;
  const nguonSL: "cat_thuc_te" | "du_kien" = slCatThucTe > 0 ? "cat_thuc_te" : "du_kien";
  const pc = Array.isArray(lc.phanCong) ? lc.phanCong : [];
  const isBo = isBoOrder(lc.loaiSP);
  const isAoOnly = isPureShirtOrder(lc.loaiSP);

  // 1. May Áo
  const mayAoEntries = pc.filter((p) => {
    const id = String(p.id || "").toLowerCase();
    const cd = String(p.tenCongDoan || "").toLowerCase();
    return (
      id === "may_ao" ||
      (!isBo && id === "may") ||
      (cd.includes("may") && (cd.includes("áo") || (!cd.includes("quần") && !isBo)))
    );
  });
  const mayAoPrimary = mayAoEntries[0];
  const mayAoName = cleanWorkshopName(mayAoPrimary?.nguoiTen);
  const mayAoApplies = isBo || isAoOnly || mayAoEntries.length > 0;

  // 2. May Quần
  const mayQuanEntries = pc.filter((p) => {
    const id = String(p.id || "").toLowerCase();
    const cd = String(p.tenCongDoan || "").toLowerCase();
    return id === "may_quan" || (cd.includes("may") && cd.includes("quần"));
  });
  const mayQuanPrimary = mayQuanEntries[0];
  const mayQuanName = cleanWorkshopName(mayQuanPrimary?.nguoiTen);
  const mayQuanApplies = isBo || (!isAoOnly && mayQuanEntries.length > 0);

  // 3. In / Thêu (gộp các khâu in_theu / in_theu_ao / in_theu_quan nếu cùng/nhiều xưởng)
  const inTheuEntries = pc.filter((p) => {
    const id = String(p.id || "").toLowerCase();
    const cd = String(p.tenCongDoan || "").toLowerCase();
    return (
      id === "in_theu" ||
      id === "in_theu_ao" ||
      id === "in_theu_quan" ||
      cd.includes("in") ||
      cd.includes("thêu") ||
      cd.includes("dập")
    );
  });
  const hasExplicitNoInTheuFlag = (p: (typeof pc)[number]) =>
    Boolean((p as { khongCoInTheu?: boolean }).khongCoInTheu) ||
    isUnassignedOrNoneWorkshop(p.nguoiTen);
  const explicitNoInTheu =
    (inTheuEntries.length > 0 && inTheuEntries.every(hasExplicitNoInTheuFlag)) ||
    String(lc.ghiChu || "").toLowerCase().includes("in/thêu: không có") ||
    String(lc.ghiChuInTheu || "").toLowerCase().includes("không có");
  const validInTheuEntries = inTheuEntries.filter(
    (p) => !hasExplicitNoInTheuFlag(p)
  );
  const inTheuNames = Array.from(
    new Set(validInTheuEntries.map((p) => cleanWorkshopName(p.nguoiTen)).filter(Boolean))
  );
  const inTheuCodes = Array.from(
    new Set(validInTheuEntries.map((p) => String(p.nguoiMa || "").trim()).filter(Boolean))
  );
  const inTheuApplies = !explicitNoInTheu && inTheuNames.length > 0;

  const plans: Record<KiemDemStageKey, KiemDemStagePlan> = {
    may_ao: {
      congDoan: "may_ao",
      label: KIEM_DEM_STAGE_LABELS.may_ao,
      apDung: mayAoApplies,
      lyDoKhongApDung: mayAoApplies ? undefined : "Không có may áo",
      maXuong: String(mayAoPrimary?.nguoiMa || ""),
      tenXuong: mayAoApplies ? mayAoName || "Chưa gán xưởng may áo" : "Không áp dụng",
      slCanGiao: mayAoApplies ? slCanGiao : 0,
    },
    may_quan: {
      congDoan: "may_quan",
      label: KIEM_DEM_STAGE_LABELS.may_quan,
      apDung: mayQuanApplies,
      lyDoKhongApDung: mayQuanApplies
        ? undefined
        : isAoOnly
          ? "Áo lẻ (không có quần)"
          : "Không có may quần",
      maXuong: String(mayQuanPrimary?.nguoiMa || ""),
      tenXuong: mayQuanApplies ? mayQuanName || "Chưa gán xưởng may quần" : "Không áp dụng",
      slCanGiao: mayQuanApplies ? slCanGiao : 0,
    },
    in_theu: {
      congDoan: "in_theu",
      label: KIEM_DEM_STAGE_LABELS.in_theu,
      apDung: inTheuApplies,
      lyDoKhongApDung: inTheuApplies ? undefined : "Không có In/Thêu",
      maXuong: inTheuCodes.join(", "),
      tenXuong: inTheuApplies ? inTheuNames.join(" / ") : "Không có In/Thêu",
      slCanGiao: inTheuApplies ? slCanGiao : 0,
    },
  };

  return { slDuKien, slCatThucTe, slCanGiao, nguonSL, plans };
}

function summarizeStage(plan: KiemDemStagePlan, allRecords: KiemDemRecord[]): KiemDemStageSummary {
  const validRecords = allRecords
    .filter((r) => r.trangThai !== "da_huy")
    .sort((a, b) => a.ngayGiaoThucTe.localeCompare(b.ngayGiaoThucTe));

  if (!plan.apDung) {
    return {
      ...plan,
      tongDat: 0,
      tongLoi: 0,
      conThieu: 0,
      daChotHoanTat: false,
      lyDoChot: "",
      soDotGiao: 0,
      pendingRecountCount: 0,
      lanGiaoCuoi: "",
      phanTramDat: 100,
      status: "khong_ap_dung",
      records: allRecords,
    };
  }

  const tongDat = validRecords.reduce((s, r) => s + Math.max(0, Number(r.slDat) || 0), 0);
  const tongLoi = validRecords.reduce((s, r) => s + Math.max(0, Number(r.slLoi) || 0), 0);
  const conThieu = Math.max(0, plan.slCanGiao - tongDat);
  const lastCloseRecord = [...validRecords].reverse().find((r) => Boolean(r.chotHoanTat));
  const daChotHoanTat = Boolean(lastCloseRecord);
  const lyDoChot = lastCloseRecord?.lyDoChot || "";
  const deliveryRecords = validRecords.filter((r) => (r.slDat || 0) > 0 || (r.slLoi || 0) > 0);
  const pendingRecountCount = validRecords.filter(isRecordPendingRecount).length;
  const lanGiaoCuoi =
    deliveryRecords.length > 0
      ? deliveryRecords[deliveryRecords.length - 1].ngayGiaoThucTe
      : validRecords.length > 0
        ? validRecords[validRecords.length - 1].ngayGiaoThucTe
        : "";

  let status: KiemDemStageStatus = "chua_giao";
  if (plan.slCanGiao > 0 && tongDat >= plan.slCanGiao) {
    status = "du";
  } else if (daChotHoanTat) {
    status = "chot_du_co_loi";
  } else if (tongDat === 0 && tongLoi === 0) {
    status = "chua_giao";
  } else {
    status = "thieu_can_bu";
  }

  const phanTramDat =
    plan.slCanGiao > 0 ? Math.min(100, Math.round((tongDat / plan.slCanGiao) * 1000) / 10) : 0;

  return {
    ...plan,
    tongDat,
    tongLoi,
    conThieu,
    daChotHoanTat,
    lyDoChot,
    soDotGiao: deliveryRecords.length,
    pendingRecountCount,
    lanGiaoCuoi,
    phanTramDat,
    status,
    records: [...allRecords].sort((a, b) => b.ngayGiaoThucTe.localeCompare(a.ngayGiaoThucTe)),
  };
}

/**
 * Tổng hợp đầy đủ tình trạng giao nhận của 1 Mã Lệnh Cắt qua cả 3 công đoạn (May Áo, May Quần, In/Thêu).
 */
export function buildOrderKiemDemSummary(
  lc: LenhCat,
  allRecords: KiemDemRecord[]
): KiemDemOrderSummary {
  const orderRecords = allRecords.filter((r) => r.lenhCatId === lc.id);
  const { slDuKien, slCatThucTe, slCanGiao, nguonSL, plans } = resolveOrderOutsourcePlan(lc);

  const stages: Record<KiemDemStageKey, KiemDemStageSummary> = {
    may_ao: summarizeStage(
      plans.may_ao,
      orderRecords.filter((r) => r.congDoan === "may_ao")
    ),
    may_quan: summarizeStage(
      plans.may_quan,
      orderRecords.filter((r) => r.congDoan === "may_quan")
    ),
    in_theu: summarizeStage(
      plans.in_theu,
      orderRecords.filter((r) => r.congDoan === "in_theu")
    ),
  };

  const activeStages = KIEM_DEM_STAGE_KEYS.map((k) => stages[k]).filter((s) => s.apDung);
  const validRecords = orderRecords.filter((r) => r.trangThai !== "da_huy");

  let overallStatus: KiemDemOverallStatus = "chua_giao";
  let overallDetail = "Chưa có gia công nào giao hàng";

  if (activeStages.length > 0) {
    const allExactDone = activeStages.every((s) => s.status === "du");
    const allDoneOrClosed = activeStages.every(
      (s) => s.status === "du" || s.status === "chot_du_co_loi"
    );
    const noneDelivered = activeStages.every((s) => s.status === "chua_giao");

    if (allExactDone) {
      overallStatus = "du_toan_bo";
      overallDetail = `Đã giao đủ 100% (${activeStages.map((s) => s.label.replace("Gia công ", "")).join(" + ")})`;
    } else if (allDoneOrClosed) {
      overallStatus = "hoan_tat_co_loi";
      const closedParts = activeStages
        .filter((s) => s.status === "chot_du_co_loi")
        .map((s) => `${s.label.replace("Gia công ", "")} thiếu ${s.conThieu}c (đã chốt)`);
      overallDetail = `Đã chốt đủ toàn bộ · ${closedParts.join(", ")}`;
    } else if (noneDelivered) {
      overallStatus = "chua_giao";
      overallDetail = "Chưa có công đoạn nào giao hàng";
    } else {
      overallStatus = "dang_giao_thieu";
      const doneParts = activeStages
        .filter((s) => s.status === "du" || s.status === "chot_du_co_loi")
        .map((s) => s.label.replace("Gia công ", ""));
      const missingParts = activeStages
        .filter((s) => s.status === "chua_giao" || s.status === "thieu_can_bu")
        .map((s) => {
          const shortName = s.label.replace("Gia công ", "");
          return s.status === "chua_giao" ? `${shortName} (chưa giao)` : `${shortName} (thiếu ${s.conThieu}c)`;
        });
      overallDetail = [
        doneParts.length ? `Đủ: ${doneParts.join(", ")}` : "",
        missingParts.length ? `Còn thiếu: ${missingParts.join(", ")}` : "",
      ]
        .filter(Boolean)
        .join(" · ");
    }
  }

  const tongSoDotGiao = KIEM_DEM_STAGE_KEYS.reduce((s, k) => s + stages[k].soDotGiao, 0);
  const tongLoiTatCa = KIEM_DEM_STAGE_KEYS.reduce((s, k) => s + stages[k].tongLoi, 0);
  const lanGiaoGanNhat = validRecords
    .map((r) => r.ngayGiaoThucTe)
    .sort()
    .slice(-1)[0] || "";

  const kySet = new Set<string>();
  validRecords.forEach((r) => {
    if (r.kyDoiSoat) kySet.add(r.kyDoiSoat);
  });
  if (lc.ngayTao) kySet.add(extractKyDoiSoat(lc.ngayTao));
  if (lc.hanHoanThanh) kySet.add(extractKyDoiSoat(lc.hanHoanThanh));

  const loaiSPLabel =
    LOAI_SP_LABEL_MAP[lc.loaiSP as LoaiSP] || String(lc.loaiSP || "Khác");

  return {
    lenhCatId: lc.id,
    maSP: lc.maSP,
    tenSP: lc.tenSP,
    loaiSP: lc.loaiSP,
    loaiSPLabel,
    ngayTao: lc.ngayTao || "",
    hanHoanThanh: lc.hanHoanThanh || "",
    hinhAnh: lc.hinhAnh || lc.dsMau?.[0]?.img,
    tiLeSize: lc.tiLeSize || "",
    slDuKien,
    slCatThucTe,
    slCanGiao,
    nguonSL,
    stages,
    overallStatus,
    overallDetail,
    tongSoDotGiao,
    tongLoiTatCa,
    lanGiaoGanNhat,
    kyLienQuan: Array.from(kySet).sort().reverse(),
    allRecords: [...orderRecords].sort((a, b) => b.ngayGiaoThucTe.localeCompare(a.ngayGiaoThucTe)),
    lenhCat: lc,
  };
}

/**
 * Thống kê đối soát theo từng Xưởng gia công (May Áo / May Quần / In Thêu) cho bảng tổng kết cuối tháng.
 */
export function summarizeByWorkshop(summaries: KiemDemOrderSummary[]): WorkshopMonthlyStat[] {
  const map = new Map<string, WorkshopMonthlyStat & { maCodes: Set<string>; doneCodes: Set<string>; missingCodes: Set<string> }>();

  const ensure = (tenXuong: string, maXuong: string) => {
    const key = tenXuong.trim();
    if (!map.has(key)) {
      map.set(key, {
        tenXuong: key,
        maXuong,
        soMaMayAo: 0,
        soMaMayAoDu: 0,
        slMayAoCan: 0,
        slMayAoDat: 0,
        slMayAoLoi: 0,
        soMaMayQuan: 0,
        soMaMayQuanDu: 0,
        slMayQuanCan: 0,
        slMayQuanDat: 0,
        slMayQuanLoi: 0,
        soMaInTheu: 0,
        soMaInTheuDu: 0,
        slInTheuCan: 0,
        slInTheuDat: 0,
        slInTheuLoi: 0,
        tongSoMaThamGia: 0,
        tongMaGiaoDu: 0,
        tongMaConThieu: 0,
        maCodes: new Set<string>(),
        doneCodes: new Set<string>(),
        missingCodes: new Set<string>(),
      });
    }
    return map.get(key)!;
  };

  for (const order of summaries) {
    const recordStageForWorkshop = (
      stage: KiemDemStageSummary,
      prefix: "MayAo" | "MayQuan" | "InTheu"
    ) => {
      if (!stage.apDung || isUnassignedOrNoneWorkshop(stage.tenXuong)) return;
      const entry = ensure(stage.tenXuong, stage.maXuong);
      const isDone = stage.status === "du" || stage.status === "chot_du_co_loi";
      entry[`soMa${prefix}`] += 1;
      if (isDone) entry[`soMa${prefix}Du`] += 1;
      entry[`sl${prefix}Can`] += stage.slCanGiao;
      entry[`sl${prefix}Dat`] += stage.tongDat;
      entry[`sl${prefix}Loi`] += stage.tongLoi;

      entry.maCodes.add(order.lenhCatId);
      if (isDone) {
        if (!entry.missingCodes.has(order.lenhCatId)) entry.doneCodes.add(order.lenhCatId);
      } else {
        entry.doneCodes.delete(order.lenhCatId);
        entry.missingCodes.add(order.lenhCatId);
      }
    };

    recordStageForWorkshop(order.stages.may_ao, "MayAo");
    recordStageForWorkshop(order.stages.may_quan, "MayQuan");
    recordStageForWorkshop(order.stages.in_theu, "InTheu");
  }

  return Array.from(map.values())
    .map(({ maCodes, doneCodes, missingCodes, ...rest }) => ({
      ...rest,
      tongSoMaThamGia: maCodes.size,
      tongMaGiaoDu: doneCodes.size,
      tongMaConThieu: missingCodes.size,
    }))
    .sort((a, b) => {
      const totalA = a.slMayAoCan + a.slMayQuanCan + a.slInTheuCan;
      const totalB = b.slMayAoCan + b.slMayQuanCan + b.slInTheuCan;
      return totalB - totalA;
    });
}

/** Chuẩn hóa bản ghi snake_case / camelCase từ Supabase về `KiemDemRecord`. */
export function normalizeKiemDemFromDB(row: Record<string, unknown>): KiemDemRecord {
  const str = (k1: string, k2?: string) => String(row[k1] ?? (k2 ? row[k2] : undefined) ?? "").trim();
  const num = (k1: string, k2?: string) => Math.max(0, Number(row[k1] ?? (k2 ? row[k2] : undefined) ?? 0) || 0);
  const rawImgs = row.hinh_anh_urls ?? row.hinhAnhUrls;
  const imgs = Array.isArray(rawImgs)
    ? rawImgs.map((u) => String(u || "").trim()).filter(Boolean)
    : [];
  const ngayGiao = str("ngay_giao_thuc_te", "ngayGiaoThucTe") || str("created_at", "createdAt") || new Date().toISOString();
  const congDoanRaw = str("cong_doan", "congDoan");
  const congDoan: KiemDemStageKey =
    congDoanRaw === "may_quan" || congDoanRaw === "in_theu" ? congDoanRaw : "may_ao";
  const trangThaiRaw = str("trang_thai", "trangThai");

  return {
    id: str("id"),
    lenhCatId: str("lenh_cat_id", "lenhCatId"),
    maSP: str("ma_sp", "maSP"),
    tenSP: str("ten_sp", "tenSP"),
    loaiSP: str("loai_sp", "loaiSP"),
    congDoan,
    maXuong: str("ma_xuong", "maXuong"),
    tenXuong: str("ten_xuong", "tenXuong"),
    ngayGiaoThucTe: ngayGiao,
    kyDoiSoat: str("ky_doi_soat", "kyDoiSoat") || extractKyDoiSoat(ngayGiao),
    slDat: num("sl_dat", "slDat"),
    slLoi: num("sl_loi", "slLoi"),
    chotHoanTat: Boolean(row.chot_hoan_tat ?? row.chotHoanTat),
    lyDoChot: str("ly_do_chot", "lyDoChot"),
    nguoiGiao: str("nguoi_giao", "nguoiGiao"),
    maNvNhan: str("ma_nv_nhan", "maNvNhan"),
    tenNvNhan: str("ten_nv_nhan", "tenNvNhan"),
    hinhAnhUrls: imgs,
    chuKyNguoiGiaoUrl: str("chu_ky_nguoi_giao_url", "chuKyNguoiGiaoUrl"),
    chuKyNguoiNhanUrl: str("chu_ky_nguoi_nhan_url", "chuKyNguoiNhanUrl"),
    ghiChu: str("ghi_chu", "ghiChu"),
    trangThai: trangThaiRaw === "da_huy" ? "da_huy" : "hop_le",
    lyDoHuy: str("ly_do_huy", "lyDoHuy") || undefined,
    nguoiHuy: str("nguoi_huy", "nguoiHuy") || undefined,
    createdAt: str("created_at", "createdAt") || ngayGiao,
    updatedAt: str("updated_at", "updatedAt") || ngayGiao,
  };
}

/** Chuyển `KiemDemRecord` sang snake_case lưu Supabase `public.kiem_dem_gia_cong`. */
export function serializeKiemDemToDB(rec: KiemDemRecord): Record<string, unknown> {
  return {
    id: rec.id,
    lenh_cat_id: rec.lenhCatId,
    ma_sp: rec.maSP,
    ten_sp: rec.tenSP,
    loai_sp: rec.loaiSP,
    cong_doan: rec.congDoan,
    ma_xuong: rec.maXuong,
    ten_xuong: rec.tenXuong,
    ngay_giao_thuc_te: rec.ngayGiaoThucTe,
    ky_doi_soat: rec.kyDoiSoat || extractKyDoiSoat(rec.ngayGiaoThucTe),
    sl_dat: Math.max(0, Math.round(rec.slDat)),
    sl_loi: Math.max(0, Math.round(rec.slLoi)),
    chot_hoan_tat: Boolean(rec.chotHoanTat),
    ly_do_chot: rec.lyDoChot || "",
    nguoi_giao: rec.nguoiGiao || "",
    ma_nv_nhan: rec.maNvNhan || "",
    ten_nv_nhan: rec.tenNvNhan || "",
    hinh_anh_urls: rec.hinhAnhUrls || [],
    chu_ky_nguoi_giao_url: rec.chuKyNguoiGiaoUrl || "",
    chu_ky_nguoi_nhan_url: rec.chuKyNguoiNhanUrl || "",
    ghi_chu: rec.ghiChu || "",
    trang_thai: rec.trangThai === "da_huy" ? "da_huy" : "hop_le",
    ly_do_huy: rec.lyDoHuy || "",
    nguoi_huy: rec.nguoiHuy || "",
    created_at: rec.createdAt || new Date().toISOString(),
    updated_at: rec.updatedAt || new Date().toISOString(),
  };
}

export interface KiemDemQrPrefill {
  congDoan: KiemDemStageKey;
  pcId?: string;
  maXuong: string;
  tenXuong: string;
  slDat: number;
  slLoi: number;
  nguoiGiao: string;
  ghiChu: string;
  evidenceDataUrl?: string;
  alreadyCompleted: boolean;
  erpStatus?: string;
  erpReportedDat: number;
  erpReportedLoi: number;
  sourceKind: "erp_stage" | "auto_remaining" | "already_completed";
  bannerTitle: string;
  bannerDetail: string;
}

const ERP_STATUS_VI: Record<string, string> = {
  cho_giao: "Chờ giao",
  chua_bat_dau: "Chưa bắt đầu",
  dang_lam: "Đang làm",
  cho_qc: "Xưởng đã báo giao (Chờ QC)",
  co_loi: "Đang có lỗi",
  hoan_thanh: "Đã hoàn thành trên Lệnh cắt",
};

function isInternalNonOutsourceStageId(stNorm: string): boolean {
  if (!stNorm) return false;
  if (stNorm.includes("in") || stNorm.includes("theu") || stNorm.includes("thêu") || stNorm.includes("dap") || stNorm.includes("may")) {
    return false;
  }
  return (
    stNorm === "cat" ||
    stNorm.includes("to_cat") ||
    stNorm.includes("qc") ||
    stNorm.includes("khuy") ||
    stNorm.includes("nut") ||
    stNorm === "ui" ||
    stNorm.startsWith("ui_") ||
    stNorm.includes("dong") ||
    stNorm.includes("goi") ||
    stNorm.includes("hoan_thien")
  );
}

function matchPhanCongForKiemDemStage(
  lc: LenhCat,
  stageKey: KiemDemStageKey,
  st?: string,
  gc?: string
): CongDoanItem[] {
  const pcs = Array.isArray(lc.phanCong) ? lc.phanCong : [];
  const isBo = isBoOrder(lc.loaiSP);
  let pool: CongDoanItem[] = [];
  if (stageKey === "in_theu") {
    pool = pcs.filter((p) => {
      const id = String(p.id || "").toLowerCase();
      const cd = String(p.tenCongDoan || "").toLowerCase();
      return (
        id === "in_theu" ||
        id === "in_theu_ao" ||
        id === "in_theu_quan" ||
        cd.includes("in") ||
        cd.includes("thêu") ||
        cd.includes("dập")
      );
    });
  } else if (stageKey === "may_quan") {
    pool = pcs.filter((p) => {
      const id = String(p.id || "").toLowerCase();
      const cd = String(p.tenCongDoan || "").toLowerCase();
      return id === "may_quan" || (cd.includes("may") && cd.includes("quần"));
    });
  } else {
    pool = pcs.filter((p) => {
      const id = String(p.id || "").toLowerCase();
      const cd = String(p.tenCongDoan || "").toLowerCase();
      return (
        id === "may_ao" ||
        (!isBo && id === "may") ||
        (cd.includes("may") && (cd.includes("áo") || (!cd.includes("quần") && !isBo)))
      );
    });
  }

  if (st) {
    const exactId = pool.filter((p) => String(p.id || "").toLowerCase() === st.trim().toLowerCase());
    if (exactId.length > 0) return exactId;
  }
  if (gc) {
    const gcNorm = gc.trim().toUpperCase();
    const byGc = pool.filter((p) => String(p.nguoiMa || "").trim().toUpperCase() === gcNorm);
    if (byGc.length > 0) return byGc;
  }
  return pool;
}

/**
 * Tự động phân tích mã QR quét tại tab Kiểm đếm Gia công dựa theo công đoạn trên Lệnh cắt,
 * đối chiếu tiến độ/SL thực tế trên Lệnh cắt và điền sẵn toàn bộ form `Nhận Hàng Gia Công & Ký Xác Nhận`.
 */
export function resolveKiemDemQrAutofill(args: {
  summary: KiemDemOrderSummary;
  st?: string;
  gc?: string;
  evidenceDataUrl?: string;
}): { ok: true; prefill: KiemDemQrPrefill } | { ok: false; error: string } {
  const { summary, st, gc, evidenceDataUrl } = args;
  const stNorm = String(st || "").trim().toLowerCase();
  const gcNorm = String(gc || "").trim().toUpperCase();

  if (isInternalNonOutsourceStageId(stNorm)) {
    return {
      ok: false,
      error: `Phiếu QR này thuộc khâu nội bộ (${st}), không phải phiếu gia công May Áo / May Quần / In-Thêu.`,
    };
  }

  let resolvedStage: KiemDemStageKey | undefined;
  if (stNorm) {
    if (stNorm.includes("in") || stNorm.includes("theu") || stNorm.includes("thêu") || stNorm.includes("dap")) {
      resolvedStage = "in_theu";
    } else if (stNorm === "may_quan" || stNorm === "mayquan" || stNorm.includes("quan")) {
      resolvedStage = "may_quan";
    } else if (stNorm === "may_ao" || stNorm === "mayao" || stNorm === "may" || stNorm.includes("ao")) {
      resolvedStage = "may_ao";
    }
  }

  if (!resolvedStage && gcNorm) {
    resolvedStage = KIEM_DEM_STAGE_KEYS.find(
      (k) => summary.stages[k].apDung && summary.stages[k].maXuong.toUpperCase().includes(gcNorm)
    );
  }

  if (!resolvedStage) {
    resolvedStage =
      KIEM_DEM_STAGE_KEYS.find(
        (k) =>
          summary.stages[k].apDung &&
          (summary.stages[k].status === "chua_giao" || summary.stages[k].status === "thieu_can_bu")
      ) || KIEM_DEM_STAGE_KEYS.find((k) => summary.stages[k].apDung);
  }

  if (!resolvedStage) {
    return {
      ok: false,
      error: `Lệnh cắt ${summary.lenhCatId} hiện không có công đoạn gia công nào áp dụng kiểm đếm.`,
    };
  }

  const stageSummary = summary.stages[resolvedStage];
  if (!stageSummary.apDung) {
    return {
      ok: false,
      error: `Lệnh ${summary.lenhCatId} không áp dụng ${KIEM_DEM_STAGE_LABELS[resolvedStage]} (${stageSummary.lyDoKhongApDung || "Miễn"}).`,
    };
  }

  const matchedPcs = matchPhanCongForKiemDemStage(summary.lenhCat, resolvedStage, st, gc);
  const primaryPc = matchedPcs[0];
  const erpStatus = primaryPc?.trangThaiCD;

  const perPcStats = matchedPcs.map((pc) => {
    const chiTiet = Array.isArray(pc.chiTietMau) ? pc.chiTietMau : [];
    const sumChiTietDat = chiTiet.reduce((s, c) => s + Math.max(0, Number(c.soLuongDat) || 0), 0);
    const sumChiTietLoi = chiTiet.reduce((s, c) => s + Math.max(0, Number(c.soLuongLoi) || 0), 0);
    let dat = Math.max(0, Number(pc.soLuongHoanThanh) || 0, sumChiTietDat);
    if (pc.trangThaiCD === "hoan_thanh" && dat === 0) {
      dat = stageSummary.slCanGiao;
    }
    const loi = Math.max(0, Number(pc.soLuongLoi) || 0, sumChiTietLoi);
    return { dat, loi };
  });

  let erpReportedDat = 0;
  let erpReportedLoi = 0;
  if (perPcStats.length === 1) {
    erpReportedDat = perPcStats[0].dat;
    erpReportedLoi = perPcStats[0].loi;
  } else if (perPcStats.length > 1) {
    // Với Set Bộ có cả in_theu_ao và in_theu_quan khi QR không tách riêng: tránh cộng đôi SL
    const positiveDats = perPcStats.map((x) => x.dat).filter((d) => d > 0);
    erpReportedDat =
      positiveDats.length === perPcStats.length
        ? Math.min(...positiveDats)
        : positiveDats.length > 0
          ? positiveDats[0]
          : 0;
    erpReportedLoi = Math.max(...perPcStats.map((x) => x.loi));
  }

  const tenXuong =
    primaryPc?.nguoiTen && !isUnassignedOrNoneWorkshop(primaryPc.nguoiTen)
      ? cleanWorkshopName(primaryPc.nguoiTen)
      : stageSummary.tenXuong;
  const maXuong = String(primaryPc?.nguoiMa || stageSummary.maXuong || gc || "").trim();
  const erpStatusLabel = erpStatus ? ERP_STATUS_VI[erpStatus] || erpStatus : "Chưa cập nhật trên lệnh";

  if (stageSummary.status === "du" || stageSummary.status === "chot_du_co_loi") {
    return {
      ok: true,
      prefill: {
        congDoan: resolvedStage,
        pcId: primaryPc?.id,
        maXuong,
        tenXuong,
        slDat: 0,
        slLoi: 0,
        nguoiGiao: tenXuong,
        ghiChu: "",
        evidenceDataUrl,
        alreadyCompleted: true,
        erpStatus,
        erpReportedDat,
        erpReportedLoi,
        sourceKind: "already_completed",
        bannerTitle: `Công đoạn ${KIEM_DEM_STAGE_LABELS[resolvedStage]} đã nhận đủ`,
        bannerDetail: `${summary.lenhCatId} đã kiểm đếm ${stageSummary.tongDat.toLocaleString("vi-VN")}/${stageSummary.slCanGiao.toLocaleString("vi-VN")} SP (${tenXuong}).`,
      },
    };
  }

  const hasErpProgress =
    erpReportedDat > 0 ||
    erpReportedLoi > 0 ||
    erpStatus === "cho_qc" ||
    erpStatus === "hoan_thanh" ||
    erpStatus === "co_loi";

  let slDat = stageSummary.conThieu;
  let slLoi = 0;
  let sourceKind: KiemDemQrPrefill["sourceKind"] = "auto_remaining";

  if (hasErpProgress) {
    const newDatFromErp = Math.max(0, erpReportedDat - stageSummary.tongDat);
    const newLoiFromErp = Math.max(0, erpReportedLoi - stageSummary.tongLoi);
    if (newDatFromErp > 0 || newLoiFromErp > 0) {
      slDat = newDatFromErp > 0 ? Math.min(stageSummary.conThieu, newDatFromErp) : 0;
      slLoi = newLoiFromErp;
      sourceKind = "erp_stage";
    } else if (erpStatus === "cho_qc" || erpStatus === "hoan_thanh") {
      slDat = stageSummary.conThieu;
      slLoi = newLoiFromErp;
      sourceKind = "erp_stage";
    }
  }

  const stageLabel = KIEM_DEM_STAGE_LABELS[resolvedStage];
  const xuongTag = maXuong ? `${maXuong} • ${tenXuong}` : tenXuong;
  const bannerTitle =
    sourceKind === "erp_stage"
      ? `Đã khớp công đoạn ${stageLabel} từ Lệnh cắt`
      : `Đã nhận diện phiếu QR — ${stageLabel}`;
  const bannerDetail =
    sourceKind === "erp_stage"
      ? `Khâu trên lệnh cắt đang ở trạng thái "${erpStatusLabel}" (${erpReportedDat.toLocaleString("vi-VN")} Đạt${erpReportedLoi > 0 ? `, ${erpReportedLoi} Lỗi` : ""}). Tự điền sẵn SL đợt này: ${slDat.toLocaleString("vi-VN")} Đạt${slLoi > 0 ? ` / ${slLoi} Lỗi` : ""} (${xuongTag}).`
      : `Phiếu xưởng ${xuongTag} (${erpStatusLabel}) — Tự động điền đủ phần còn thiếu ${slDat.toLocaleString("vi-VN")} SP. Kiểm tra thực tế, bổ sung ảnh (nếu cần) và ký 2 bên.`;

  const ghiChu = `Quét QR ${stageLabel} (${xuongTag}) — ${
    sourceKind === "erp_stage"
      ? `Đối chiếu Lệnh cắt (${erpStatusLabel})`
      : "Tự điền đủ số cần giao theo phiếu"
  }`;

  return {
    ok: true,
    prefill: {
      congDoan: resolvedStage,
      pcId: primaryPc?.id,
      maXuong,
      tenXuong,
      slDat,
      slLoi,
      nguoiGiao: tenXuong,
      ghiChu,
      evidenceDataUrl,
      alreadyCompleted: false,
      erpStatus,
      erpReportedDat,
      erpReportedLoi,
      sourceKind,
      bannerTitle,
      bannerDetail,
    },
  };
}

export interface KiemDemSizeInput {
  size: string;
  slCan: number;
  slDat: number;
  slLoi: number;
}

export interface KiemDemColorInspectionRow {
  mauIdx: number;
  tenMau: string;
  maSKU?: string;
  imgUrl: string;
  mauPhoi: string[];
  slCanMau: number;
  sizes: KiemDemSizeInput[];
}

/**
 * Xây dựng bảng kiểm đếm chi tiết từng Màu & từng Size (Áo / Quần / In-Thêu) cho modal Nhận Hàng.
 * Hỗ trợ tự điền theo `initialDat` & `initialLoi` (khi quét QR) hoặc để 0 (khi nhập tay).
 */
export function buildKiemDemColorSizeRows(args: {
  lc: LenhCat;
  stage: KiemDemStageKey;
  slCanStage: number;
  initialDat?: number;
  initialLoi?: number;
}): KiemDemColorInspectionRow[] {
  const { lc, stage, slCanStage, initialDat = 0, initialLoi = 0 } = args;
  const dsMau = Array.isArray(lc.dsMau) ? lc.dsMau : [];
  if (dsMau.length === 0) return [];

  const rows: KiemDemColorInspectionRow[] = dsMau.map((mau, mauIdx) => {
    const isQuan = stage === "may_quan";
    const tyLeChiTiet = mau.tyLeSizeChiTiet || {};
    const stageSizes = isQuan
      ? tyLeChiTiet.may_quan || tyLeChiTiet.mayQuan || tyLeChiTiet.cat
      : tyLeChiTiet.cat || tyLeChiTiet.in_theu || tyLeChiTiet.may_ao;
    const rawSizes =
      Array.isArray(stageSizes) && stageSizes.length > 0
        ? stageSizes
        : isQuan && Array.isArray(mau.phanBoSizeQuan) && mau.phanBoSizeQuan.length > 0
          ? mau.phanBoSizeQuan
          : Array.isArray(mau.phanBoSize) && mau.phanBoSize.length > 0
            ? mau.phanBoSize
            : [];

    const validSizes = rawSizes
      .map((s) => ({ size: String(s.size || "").trim() || "Size", sl: Math.max(0, Number(s.sl) || 0) }))
      .filter((s) => s.size);

    const sizeTotal = validSizes.reduce((sum, s) => sum + s.sl, 0);
    const slCanMau =
      Math.max(0, Number(mau.slThucTe) || 0) ||
      sizeTotal ||
      Math.max(0, Number(mau.slDuKien) || 0);

    const finalSizes: KiemDemSizeInput[] =
      validSizes.length > 0 && sizeTotal > 0
        ? validSizes.map((s) => ({
            size: s.size,
            slCan: s.sl,
            slDat: 0,
            slLoi: 0,
          }))
        : [
            {
              size: "Tổng màu",
              slCan: slCanMau > 0 ? slCanMau : Math.max(0, Math.round(slCanStage / dsMau.length)),
              slDat: 0,
              slLoi: 0,
            },
          ];

    const rawImg = isQuan ? mau.imgQuan || mau.img : mau.img;
    const imgUrl =
      rawImg && !String(rawImg).includes("Phieu_Giao_Nhan") ? String(rawImg) : "";
    const mauPhoiList = (isQuan ? mau.mauPhoiQuan || mau.mauPhoi : mau.mauPhoi) || [];

    return {
      mauIdx,
      tenMau: String(mau.ten || "").trim() || `Màu ${mauIdx + 1}`,
      maSKU: mau.maSKU,
      imgUrl,
      mauPhoi: Array.isArray(mauPhoiList) ? mauPhoiList.map((x) => String(x || "").trim()).filter(Boolean) : [],
      slCanMau: finalSizes.reduce((s, z) => s + z.slCan, 0),
      sizes: finalSizes,
    };
  });

  // Phân bổ tự động initialDat & initialLoi theo năng lực từng size khi quét QR
  let remDat = Math.max(0, Math.round(initialDat));
  let remLoi = Math.max(0, Math.round(initialLoi));

  if (remDat > 0 || remLoi > 0) {
    for (const row of rows) {
      for (const sz of row.sizes) {
        if (remDat <= 0) break;
        const take = Math.min(sz.slCan, remDat);
        sz.slDat = take;
        remDat -= take;
      }
      if (remDat <= 0) break;
    }

    for (const row of rows) {
      for (const sz of row.sizes) {
        if (remLoi <= 0) break;
        const room = Math.max(0, sz.slCan - sz.slDat);
        if (room > 0) {
          const takeLoi = Math.min(room, remLoi);
          sz.slLoi = takeLoi;
          remLoi -= takeLoi;
        }
      }
      if (remLoi <= 0) break;
    }

    if (remLoi > 0 && rows.length > 0 && rows[0].sizes.length > 0) {
      rows[0].sizes[0].slLoi += remLoi;
    }
    if (remDat > 0 && rows.length > 0 && rows[0].sizes.length > 0) {
      rows[0].sizes[0].slDat += remDat;
    }
  }

  return rows;
}

/**
 * Tạo dòng tóm tắt chi tiết từng Màu & Size (đặc biệt các size thiếu / lỗi) để lưu rõ ràng vào biên bản & hiển thị trên lịch sử.
 */
export function formatKiemDemColorSizeBreakdownNote(
  rows: KiemDemColorInspectionRow[]
): string {
  if (!rows || rows.length === 0) return "";
  const parts: string[] = [];

  const nameFreq = new Map<string, number>();
  for (const r of rows) {
    const key = r.tenMau.toLowerCase();
    nameFreq.set(key, (nameFreq.get(key) || 0) + 1);
  }

  for (const row of rows) {
    const colorDat = row.sizes.reduce((s, z) => s + Math.max(0, z.slDat), 0);
    const colorLoi = row.sizes.reduce((s, z) => s + Math.max(0, z.slLoi), 0);
    if (colorDat === 0 && colorLoi === 0 && row.slCanMau > 0) continue;

    const isDupName = (nameFreq.get(row.tenMau.toLowerCase()) || 0) > 1;
    const label = isDupName
      ? `${row.tenMau} (#${row.mauIdx + 1}${row.mauPhoi[0] ? ` ${row.mauPhoi[0]}` : ""})`
      : row.tenMau;

    const hasAnyIssue = row.sizes.some(
      (z) => z.slLoi > 0 || Math.max(0, z.slCan - z.slDat - z.slLoi) > 0
    );

    if (hasAnyIssue) {
      const sizeItems = row.sizes.map((z) => {
        const thieu = Math.max(0, z.slCan - z.slDat - z.slLoi);
        const flags: string[] = [];
        if (z.slLoi > 0) flags.push(`Lỗi ${z.slLoi}`);
        if (thieu > 0) flags.push(`Thiếu ${thieu}`);
        return `${z.size}: ${z.slDat}/${z.slCan}${flags.length > 0 ? ` (${flags.join(", ")})` : ""}`;
      });
      parts.push(`${label} [${sizeItems.join(" • ")}]`);
    } else {
      const sizeStr = row.sizes.map((z) => `${z.size}:${z.slDat}`).join(", ");
      parts.push(`${label}: Đủ ${colorDat}/${row.slCanMau} (${sizeStr})`);
    }
  }

  return parts.length > 0 ? `Chi tiết màu/size: ${parts.join(" | ")}` : "";
}

/** Tách phần ghi chú tự do của người kiểm đếm (bỏ dòng Chi tiết màu/size & tag Chờ kiểm đếm lại để sửa sạch sẽ). */
export function stripMetadataFromKiemDemNote(ghiChu?: string): string {
  return String(ghiChu || "")
    .replaceAll(PENDING_RECOUNT_TAG, "")
    .split(/\r?\n/)
    .filter((line) => !line.trim().startsWith("Chi tiết màu/size:"))
    .join("\n")
    .trim();
}

/** Khôi phục chính xác số Đạt/Lỗi từng màu & từng size từ biên bản đã lưu để nhân sự chỉnh sửa lại sau khi kiểm đếm xong. */
export function extractKiemDemColorSizeRowsFromRecord(args: {
  record: KiemDemRecord;
  lc: LenhCat;
  slCanStage: number;
}): KiemDemColorInspectionRow[] {
  const { record, lc, slCanStage } = args;
  const noteStr = String(record.ghiChu || "");
  const detailLine = noteStr
    .split(/\r?\n/)
    .find((line) => line.trim().startsWith("Chi tiết màu/size:"));

  if (!detailLine) {
    return buildKiemDemColorSizeRows({
      lc,
      stage: record.congDoan,
      slCanStage,
      initialDat: record.slDat,
      initialLoi: record.slLoi,
    });
  }

  const rows = buildKiemDemColorSizeRows({
    lc,
    stage: record.congDoan,
    slCanStage,
    initialDat: 0,
    initialLoi: 0,
  });
  if (rows.length === 0) return rows;

  const segments = detailLine
    .replace(/^.*Chi tiết màu\/size:\s*/i, "")
    .split(/\s*\|\s*/)
    .map((s) => s.trim())
    .filter(Boolean);

  const usedRowIdx = new Set<number>();

  for (const seg of segments) {
    const idxMatch = seg.match(/\(#(\d+)/);
    let targetRow: KiemDemColorInspectionRow | undefined;

    if (idxMatch) {
      const idx = Math.max(0, Number(idxMatch[1]) - 1);
      if (rows[idx] && !usedRowIdx.has(idx)) {
        targetRow = rows[idx];
      }
    }

    if (!targetRow) {
      const namePrefix = seg.split(/\s*(?:\[|:\s*Đủ)/i)[0]?.trim().toLowerCase() || "";
      targetRow = rows.find(
        (r, i) => !usedRowIdx.has(i) && namePrefix.startsWith(r.tenMau.toLowerCase())
      );
    }

    if (!targetRow) continue;
    usedRowIdx.add(rows.indexOf(targetRow));

    const bracketMatch = seg.match(/\[([^\]]+)\]/);
    if (bracketMatch) {
      const items = bracketMatch[1].split(/\s*•\s*/);
      for (const item of items) {
        const m = item.match(/^([^:]+):\s*(\d+)\s*\/\s*(\d+)(?:\s*\(([^)]+)\))?/);
        if (!m) continue;
        const sizeName = m[1].trim().toLowerCase();
        const dat = Math.max(0, Number(m[2]) || 0);
        const flagStr = m[4] || "";
        const loiM = flagStr.match(/Lỗi\s+(\d+)/i);
        const loi = loiM ? Math.max(0, Number(loiM[1]) || 0) : 0;
        const szObj = targetRow.sizes.find((z) => z.size.trim().toLowerCase() === sizeName);
        if (szObj) {
          szObj.slDat = dat;
          szObj.slLoi = loi;
        }
      }
      continue;
    }

    const parenMatch = seg.match(/:\s*Đủ\s+\d+\/\d+\s*\(([^)]+)\)/i);
    if (parenMatch) {
      const pairs = parenMatch[1].split(/\s*,\s*/);
      for (const pair of pairs) {
        const pm = pair.match(/^([^:]+):(\d+)$/);
        if (!pm) continue;
        const sizeName = pm[1].trim().toLowerCase();
        const dat = Math.max(0, Number(pm[2]) || 0);
        const szObj = targetRow.sizes.find((z) => z.size.trim().toLowerCase() === sizeName);
        if (szObj) {
          szObj.slDat = dat;
          szObj.slLoi = 0;
        }
      }
    }
  }

  // Fallback an toàn nếu parse không khớp được tổng trên record
  const sumDat = rows.reduce((s, r) => s + r.sizes.reduce((a, z) => a + z.slDat, 0), 0);
  const sumLoi = rows.reduce((s, r) => s + r.sizes.reduce((a, z) => a + z.slLoi, 0), 0);
  if (sumDat !== record.slDat || sumLoi !== record.slLoi) {
    return buildKiemDemColorSizeRows({
      lc,
      stage: record.congDoan,
      slCanStage,
      initialDat: record.slDat,
      initialLoi: record.slLoi,
    });
  }

  return rows;
}
