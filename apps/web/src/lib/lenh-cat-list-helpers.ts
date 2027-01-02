import type {
  CongDoanItem,
  LenhCat,
  ThuongHieuLenhCat,
  TrangThaiLenhCat,
} from "./data/lenh-cat-store";
import { computeToCatMetrics } from "./to-cat-logic";
import {
  sanSangChoCongDoan,
  soLuongDatCuaCongDoan,
  sortPhanCongTheoQuyTrinh,
} from "./data/cong-doan-helper";
import {
  getInTheuTarget,
  getMayComponent,
  getUiComponent,
  isCuttingStage,
  isDongGoiStage,
  isInTheuStage,
  isKhuyNutStage,
  isMayStage,
  isNhapKhoStage,
  isQCStage,
  isUiStage,
} from "./production-stage-order";

export type LenhCatQuickFilterKey = "ALL" | "THIEU_VAT_TU" | "GAP_QUA_HAN" | "CHUA_SO_DO";

export type LenhCatWorkflowStatusKind =
  | "hoan_tat"
  | "co_loi"
  | "dang_lam"
  | "cho_qc"
  | "cho_giao"
  | "chua_phan_cong";

export type LenhCatWorkflowProgressSummary = {
  doneCount: number;
  totalCount: number;
  percent: number;
  currentLabel: string;
  currentStageName: string;
  statusKind: LenhCatWorkflowStatusKind;
};

export type LenhCatTimelineSegmentStatus =
  | "hoan_thanh"
  | "dang_lam"
  | "cho_qc"
  | "co_loi"
  | "cho_giao"
  | "chua_toi";

export interface LenhCatTimelineSegment {
  id: string;
  code: string;
  fullName: string;
  status: LenhCatTimelineSegmentStatus;
  ownerName: string;
  qtyDone: number;
  qtyLoi: number;
  qtyPlan: number;
}

export interface LenhCatStageTimelineSummary {
  doneCount: number;
  totalCount: number;
  percent: number;
  summaryText: string;
  summaryTone: "emerald" | "rose" | "sky" | "amber" | "indigo" | "slate";
  segments: LenhCatTimelineSegment[];
}

const roundTo3Decimals = (value: number): number =>
  Math.round((Number(value) || 0) * 1000) / 1000;

export function isBoLenhCat(loaiSP?: string | null): boolean {
  const normalized = (loaiSP || "").trim().toLowerCase();
  return (
    loaiSP === "BoTru" ||
    loaiSP === "BoCoTron" ||
    normalized.startsWith("bo") ||
    normalized.includes("bộ")
  );
}

/**
 * Bóc tách tổng khối lượng vải chính xác (tới 3 chữ số thập phân = 1g)
 * cho cả phần Áo và phần Quần, tính theo SL thực cắt nếu đã cắt hoặc SL dự kiến,
 * cộng thêm % hao hụt nếu có. Khớp 100% với `phanTichVatTuLenhCat`.
 */
export function computeLenhCatFabricBreakdown(
  lc: Pick<LenhCat, "loaiSP" | "dsMau">
): { tongKg: number; tongKgAo: number; tongKgQuan: number } {
  const isBo = isBoLenhCat(lc.loaiSP);
  let rawAo = 0;
  let rawQuan = 0;
  for (const mau of lc.dsMau || []) {
    const slThucTe = Number(mau?.slThucTe) || 0;
    const slDuKien = Number(mau?.slDuKien) || 0;
    const sl = slThucTe > 0 ? slThucTe : slDuKien;
    if (sl <= 0) continue;
    const haoHutMultiplier = 1 + (Number(mau?.haoHut) || 0) / 100;
    const dmAo = Number(mau?.dinhMuc) || 0;
    if (dmAo > 0) {
      rawAo += sl * dmAo * haoHutMultiplier;
    }
    const dmQuan = Number(mau?.dinhMucQuan) || 0;
    if ((isBo || Boolean(mau?.maVaiQuan?.trim())) && dmQuan > 0) {
      rawQuan += sl * dmQuan * haoHutMultiplier;
    }
  }
  return {
    tongKg: roundTo3Decimals(rawAo + rawQuan),
    tongKgAo: roundTo3Decimals(rawAo),
    tongKgQuan: roundTo3Decimals(rawQuan),
  };
}

/**
 * Tổng số kg vải của lệnh cắt (giữ chính xác tới 3 chữ số thập phân).
 */
export function computeLenhCatFabricKg(
  lc: Pick<LenhCat, "loaiSP" | "dsMau">
): number {
  return computeLenhCatFabricBreakdown(lc).tongKg;
}

export function formatShortStageLabel(stage: Pick<CongDoanItem, "id" | "tenCongDoan">): string {
  if (isCuttingStage(stage)) return "Cắt";
  if (isInTheuStage(stage)) return "In/Thêu";
  if (isMayStage(stage)) {
    const raw = (stage.tenCongDoan || "").toLowerCase();
    const id = (stage.id || "").toLowerCase();
    if (raw.includes("áo") || raw.includes("ao") || id.includes("may_ao") || id.endsWith("_ao")) {
      return "May Áo";
    }
    if (raw.includes("quần") || raw.includes("quan") || id.includes("may_quan") || id.endsWith("_quan")) {
      return "May Quần";
    }
    return "Tổ May";
  }
  if (isQCStage(stage)) return "QC";
  if (isKhuyNutStage(stage)) return "Khuy nút";
  if (isUiStage(stage)) return "Ủi";
  if (isDongGoiStage(stage)) return "Đóng gói";
  return (stage.tenCongDoan || stage.id || "Khác").trim();
}

export function formatTimelineStageCode(
  stage: Pick<CongDoanItem, "id" | "tenCongDoan">
): string {
  if (isCuttingStage(stage)) return "Cắt";
  if (isInTheuStage(stage)) {
    const raw = (stage.tenCongDoan || "").toLowerCase();
    const target = getInTheuTarget(stage);
    const kind = raw.includes("dập") || raw.includes("dap")
      ? "Dập"
      : raw.includes("thêu") || raw.includes("theu")
      ? "Thêu"
      : "In";
    if (target === "ao") return `${kind} Áo`;
    if (target === "quan") return `${kind} Quần`;
    return kind === "In" && (raw.includes("thêu") || !raw.trim()) ? "In/Thêu" : kind;
  }
  if (isMayStage(stage)) {
    const comp = getMayComponent(stage);
    if (comp === "ao") return "May Áo";
    if (comp === "quan") return "May Quần";
    return "May";
  }
  if (isQCStage(stage)) return "QC";
  if (isKhuyNutStage(stage)) return "Khuy";
  if (isUiStage(stage)) {
    const comp = getUiComponent(stage);
    if (comp === "ao") return "Ủi Áo";
    if (comp === "quan") return "Ủi Quần";
    return "Ủi";
  }
  if (isDongGoiStage(stage)) return "ĐG";
  return (stage.tenCongDoan || stage.id || "Khác").trim();
}

function summarizeSegmentCodes(prefix: string, items: LenhCatTimelineSegment[]): string {
  const codes = Array.from(new Set(items.map((item) => item.code)));
  const head = codes.slice(0, 2).join(", ");
  return codes.length > 2 ? `${prefix}: ${head} +${codes.length - 2}` : `${prefix}: ${head}`;
}

/**
 * Tạo dữ liệu thanh tiến trình đa đoạn (live từng công đoạn trong `lc.phanCong`),
 * phân biệt chính xác khâu đã xong, đang chạy song song, chờ QC, đang mở chờ nhận việc
 * và khâu còn khóa chưa tới lượt.
 */
export function summarizeLenhCatStageTimeline(
  lc: Pick<LenhCat, "trangThai" | "phanCong" | "tongSL" | "tongSLThucTe" | "dsMau">,
  resolveOwnerName?: (rawName?: string) => string
): LenhCatStageTimelineSummary {
  const stages = sortPhanCongTheoQuyTrinh(
    (lc.phanCong || []).filter((pc) => !isNhapKhoStage(pc))
  );
  const totalCount = stages.length;
  const effectiveStatus = resolveConsistentLenhCatStatus(lc);
  const isOrderDone = effectiveStatus === "HoanThanh";
  const isDraftOrder = effectiveStatus === "Nhap" || effectiveStatus === "DaTao";

  const segments: LenhCatTimelineSegment[] = stages.map((pc) => {
    let status: LenhCatTimelineSegmentStatus;
    const rawTT = pc.trangThaiCD;
    if (isOrderDone || rawTT === "hoan_thanh") {
      status = "hoan_thanh";
    } else if (rawTT === "co_loi") {
      status = "co_loi";
    } else if (rawTT === "cho_qc") {
      status = "cho_qc";
    } else if (rawTT === "dang_lam") {
      status = "dang_lam";
    } else if (!isDraftOrder && sanSangChoCongDoan(lc as LenhCat, pc)) {
      status = "cho_giao";
    } else {
      status = "chua_toi";
    }

    const declaredQty = soLuongDatCuaCongDoan(lc as LenhCat, pc);
    const qtyDone = declaredQty ?? (Number(pc.soLuongHoanThanh) || 0);
    const qtyLoi = Number(pc.soLuongLoi) || 0;
    const qtyPlan = Number(pc.soLuong) || Number(lc.tongSLThucTe) || Number(lc.tongSL) || 0;
    const rawOwner = pc.nguoiTen?.trim() || "Chưa phân công";
    const ownerName = resolveOwnerName ? resolveOwnerName(rawOwner) : rawOwner;

    return {
      id: pc.id,
      code: formatTimelineStageCode(pc),
      fullName: (pc.tenCongDoan || pc.id || "Công đoạn").trim(),
      status,
      ownerName,
      qtyDone,
      qtyLoi,
      qtyPlan,
    };
  });

  const doneCount = segments.filter((s) => s.status === "hoan_thanh").length;
  const percent =
    totalCount === 0
      ? 0
      : isOrderDone || doneCount === totalCount
      ? 100
      : Math.round((doneCount / totalCount) * 100);

  if (totalCount === 0) {
    return {
      doneCount: 0,
      totalCount: 0,
      percent: isOrderDone ? 100 : 0,
      summaryText: isOrderDone ? "Hoàn tất toàn bộ" : "Chưa phân công",
      summaryTone: isOrderDone ? "emerald" : "slate",
      segments: [],
    };
  }

  if (isOrderDone || doneCount === totalCount) {
    return {
      doneCount: totalCount,
      totalCount,
      percent: 100,
      summaryText: "Hoàn tất toàn bộ",
      summaryTone: "emerald",
      segments,
    };
  }

  const errorSegments = segments.filter((s) => s.status === "co_loi");
  if (errorSegments.length > 0) {
    return {
      doneCount,
      totalCount,
      percent,
      summaryText: summarizeSegmentCodes("Lỗi", errorSegments),
      summaryTone: "rose",
      segments,
    };
  }

  const runningSegments = segments.filter((s) => s.status === "dang_lam");
  if (runningSegments.length > 0) {
    return {
      doneCount,
      totalCount,
      percent,
      summaryText: summarizeSegmentCodes("Đang", runningSegments),
      summaryTone: "amber",
      segments,
    };
  }

  const qcSegments = segments.filter((s) => s.status === "cho_qc");
  if (qcSegments.length > 0) {
    return {
      doneCount,
      totalCount,
      percent,
      summaryText: summarizeSegmentCodes("Chờ QC", qcSegments),
      summaryTone: "sky",
      segments,
    };
  }

  const waitingSegments = segments.filter((s) => s.status === "cho_giao");
  if (waitingSegments.length > 0) {
    return {
      doneCount,
      totalCount,
      percent,
      summaryText: summarizeSegmentCodes("Chờ nhận", waitingSegments),
      summaryTone: "indigo",
      segments,
    };
  }

  return {
    doneCount,
    totalCount,
    percent,
    summaryText: "Chờ triển khai",
    summaryTone: "slate",
    segments,
  };
}

/**
 * Tóm tắt tiến độ qua các công đoạn thực tế (bỏ qua placeholder `nhap_kho`),
 * sắp xếp đúng theo thứ tự quy trình 10 bước.
 */
export function summarizeLenhCatWorkflowProgress(
  lc: Pick<LenhCat, "trangThai" | "phanCong"> &
    Partial<Pick<LenhCat, "tongSLThucTe" | "dsMau">>
): LenhCatWorkflowProgressSummary {
  const stages = sortPhanCongTheoQuyTrinh(
    (lc.phanCong || []).filter((pc) => !isNhapKhoStage(pc))
  );
  const totalCount = stages.length;
  const doneCount = stages.filter((pc) => pc.trangThaiCD === "hoan_thanh").length;
  const effectiveStatus = resolveConsistentLenhCatStatus(lc);

  if (effectiveStatus === "HoanThanh" || (totalCount > 0 && doneCount === totalCount)) {
    return {
      doneCount: totalCount > 0 ? totalCount : doneCount,
      totalCount,
      percent: 100,
      currentLabel: "Hoàn tất toàn bộ",
      currentStageName: "Hoàn tất toàn bộ",
      statusKind: "hoan_tat",
    };
  }

  if (totalCount === 0) {
    return {
      doneCount: 0,
      totalCount: 0,
      percent: 0,
      currentLabel:
        effectiveStatus === "ChuyenTiep"
          ? "Chờ nhận (Tổ Cắt)"
          : effectiveStatus === "DaTao"
          ? "Đã tạo · Chờ chuyển"
          : effectiveStatus === "DangCat"
          ? "Đang làm"
          : "Chưa chuyển (Cắt)",
      currentStageName: "",
      statusKind: effectiveStatus === "DangCat" ? "dang_lam" : "chua_phan_cong",
    };
  }

  const percent = Math.max(0, Math.min(100, Math.round((doneCount / totalCount) * 100)));

  const errorStage = stages.find((pc) => pc.trangThaiCD === "co_loi");
  if (errorStage) {
    const stageName = formatShortStageLabel(errorStage);
    return {
      doneCount,
      totalCount,
      percent,
      currentLabel: `Lỗi: ${stageName}`,
      currentStageName: stageName,
      statusKind: "co_loi",
    };
  }

  const activeStages = stages.filter((pc) => pc.trangThaiCD === "dang_lam");
  if (activeStages.length > 0) {
    const activeNames = Array.from(new Set(activeStages.map((s) => formatShortStageLabel(s))));
    const stageName = activeNames[0]!;
    const label = activeNames.length > 1 ? `Đang ở: ${activeNames.slice(0, 2).join(" · ")}` : `Đang ở: ${stageName}`;
    return {
      doneCount,
      totalCount,
      percent,
      currentLabel: label,
      currentStageName: stageName,
      statusKind: "dang_lam",
    };
  }

  const choQcStage = stages.find((pc) => pc.trangThaiCD === "cho_qc");
  if (choQcStage) {
    const stageName = formatShortStageLabel(choQcStage);
    return {
      doneCount,
      totalCount,
      percent,
      currentLabel: `Chờ QC: ${stageName}`,
      currentStageName: stageName,
      statusKind: "cho_qc",
    };
  }

  if (doneCount > 0) {
    const lastDoneStage = [...stages].reverse().find((pc) => pc.trangThaiCD === "hoan_thanh");
    const pendingStage = stages.find((pc) => pc.trangThaiCD !== "hoan_thanh") || stages[0];
    const pendingName = formatShortStageLabel(pendingStage);
    const label = lastDoneStage
      ? `Xong ${formatShortStageLabel(lastDoneStage)} → Chờ ${pendingName}`
      : `Chờ: ${pendingName}`;
    return {
      doneCount,
      totalCount,
      percent,
      currentLabel: label,
      currentStageName: pendingName,
      statusKind: "cho_giao",
    };
  }

  const firstLabel = formatShortStageLabel(stages[0]);
  if (effectiveStatus === "Nhap") {
    return {
      doneCount,
      totalCount,
      percent,
      currentLabel: `Chưa chuyển (${firstLabel})`,
      currentStageName: firstLabel,
      statusKind: "chua_phan_cong",
    };
  }

  if (effectiveStatus === "DaTao") {
    return {
      doneCount,
      totalCount,
      percent,
      currentLabel: `Đã tạo · Chờ chuyển ${firstLabel}`,
      currentStageName: firstLabel,
      statusKind: "chua_phan_cong",
    };
  }

  if (effectiveStatus === "ChuyenTiep") {
    return {
      doneCount,
      totalCount,
      percent,
      currentLabel: `Đã chuyển ${firstLabel} · Chờ nhận`,
      currentStageName: firstLabel,
      statusKind: "cho_giao",
    };
  }

  return {
    doneCount,
    totalCount,
    percent,
    currentLabel: `Đang ở: ${firstLabel}`,
    currentStageName: firstLabel,
    statusKind: "dang_lam",
  };
}

/**
 * Chuẩn hóa trạng thái chính (`Nhap` / `DaTao` / `ChuyenTiep` / `DangCat` / `HoanThanh`)
 * khớp 100% với tiến độ công đoạn thực tế trong `phanCong` và số lượng cắt thực tế:
 * - Nếu tất cả công đoạn (bỏ `nhap_kho`) đều `hoan_thanh` -> `HoanThanh`.
 * - Nếu đã có công đoạn chạy (`dang_lam`, `cho_qc`, `co_loi`, `hoan_thanh`) hoặc đã có SL cắt thật > 0 -> `DangCat` (`Đang làm`).
 * - Nếu chưa có công đoạn nào chạy -> giữ `ChuyenTiep` (đã chuyển sang Tổ Cắt chờ nhận), `DaTao`, hoặc `Nhap` (Bản nháp).
 */
export function resolveConsistentLenhCatStatus(
  lc: Pick<LenhCat, "trangThai" | "phanCong"> &
    Partial<Pick<LenhCat, "tongSLThucTe" | "dsMau">>
): TrangThaiLenhCat {
  if (lc.trangThai === "HoanThanh") return "HoanThanh";

  const stages = sortPhanCongTheoQuyTrinh(
    (lc.phanCong || []).filter((pc) => !isNhapKhoStage(pc))
  );
  const doneCount = stages.filter((pc) => pc.trangThaiCD === "hoan_thanh").length;
  if (stages.length > 0 && doneCount === stages.length) {
    return "HoanThanh";
  }

  const hasStartedStage = stages.some(
    (pc) =>
      pc.trangThaiCD === "dang_lam" ||
      pc.trangThaiCD === "cho_qc" ||
      pc.trangThaiCD === "co_loi" ||
      pc.trangThaiCD === "hoan_thanh" ||
      (Number(pc.soLuongHoanThanh) || 0) > 0
  );
  const hasRealCutQty =
    (Number(lc.tongSLThucTe) || 0) > 0 ||
    (Array.isArray(lc.dsMau) && lc.dsMau.some((m) => (Number(m?.slThucTe) || 0) > 0));

  if (hasStartedStage || hasRealCutQty) {
    return "DangCat";
  }

  return lc.trangThai || "Nhap";
}

export function getLenhCatStatusSelectClasses(trangThai: TrangThaiLenhCat): string {
  switch (trangThai) {
    case "Nhap":
      return "border-slate-300 bg-slate-100/90 text-slate-700";
    case "DaTao":
      return "border-sky-300 bg-sky-50 text-sky-800";
    case "ChuyenTiep":
      return "border-violet-300 bg-violet-50 text-violet-800";
    case "DangCat":
      return "border-amber-300 bg-amber-50 text-amber-800";
    case "HoanThanh":
      return "border-emerald-300 bg-emerald-50 text-emerald-800";
    default:
      return "border-slate-200 bg-white text-slate-700";
  }
}

function parseDateToUtcDay(raw?: string | null): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  const isoMatch = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(trimmed);
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = Number(isoMatch[2]);
    const d = Number(isoMatch[3]);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return Date.UTC(y, m - 1, d);
    }
  }
  const vnMatch = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(trimmed);
  if (vnMatch) {
    const d = Number(vnMatch[1]);
    const m = Number(vnMatch[2]);
    const y = Number(vnMatch[3]);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return Date.UTC(y, m - 1, d);
    }
  }
  return null;
}

export function getLocalTodayIsoDate(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Lệnh cắt được coi là Gấp / Quá hạn khi:
 * - Chưa hoàn thành (`trangThai !== "HoanThanh"`) và chưa bị ẩn (`!daAn`)
 * - Có `hanHoanThanh` hợp lệ và còn <= `thresholdDays` ngày (mặc định 3 ngày, bao gồm quá hạn < 0)
 */
export function isOrderUrgentOrOverdue(
  lc: Pick<LenhCat, "trangThai" | "daAn" | "hanHoanThanh">,
  todayIso: string,
  thresholdDays = 3
): boolean {
  if (lc.daAn || lc.trangThai === "HoanThanh") return false;
  const todayUtc = parseDateToUtcDay(todayIso);
  const dueUtc = parseDateToUtcDay(lc.hanHoanThanh);
  if (todayUtc === null || dueUtc === null) return false;
  const diffDays = Math.floor((dueUtc - todayUtc) / 86_400_000);
  return diffDays <= thresholdDays;
}

/**
 * Lệnh cắt được coi là Chưa có sơ đồ khi:
 * - Chưa hoàn thành (`trangThai !== "HoanThanh"`) và chưa bị ẩn (`!daAn`)
 * - Chưa tick `daCoSoDo` và không có đường dẫn ảnh/PDF sơ đồ nào
 */
export function isOrderMissingDiagram(
  lc: Pick<
    LenhCat,
    "trangThai" | "daAn" | "daCoSoDo" | "soDoChinh" | "pdfSoDoChinh" | "soDoAo" | "soDoPhoi" | "pdfSoDoPhoi"
  >
): boolean {
  if (lc.daAn || lc.trangThai === "HoanThanh") return false;
  if (lc.daCoSoDo) return false;
  const fields = [lc.soDoChinh, lc.pdfSoDoChinh, lc.soDoAo, lc.soDoPhoi, lc.pdfSoDoPhoi];
  return !fields.some((val) => typeof val === "string" && val.trim().length > 0);
}

const LOAI_SP_TEXT_MAP: Record<string, string> = {
  AoTru: "Áo Trụ",
  AoCoTron: "Áo Cổ Tròn",
  BoTru: "Bộ Trụ",
  BoCoTron: "Bộ Cổ Tròn",
  AoPolo: "Áo Polo",
  Quan: "Quần",
  PhuKien: "Phụ Kiện",
};

function inferLoaiKeyFromName(text: string): string {
  const s = (text || "").toLowerCase();
  if (s.includes("bộ polo") || s.includes("bo polo") || s.includes("bộ trụ") || s.includes("bo tru")) return "BoTru";
  if (s.includes("bộ tròn") || s.includes("bộ cổ tròn") || s.includes("bo tron") || s.includes("bo co tron")) return "BoCoTron";
  if (s.includes("bộ") || s.includes("bo")) return "BoTru";
  if (s.includes("áo polo") || s.includes("ao polo") || s.includes("áo trụ") || s.includes("ao tru") || s.includes("cổ trụ") || s.includes("co tru")) return "AoTru";
  if (s.includes("áo tròn") || s.includes("áo cổ tròn") || s.includes("cổ tròn") || s.includes("co tron")) return "AoCoTron";
  if (s.includes("quần") || s.includes("quan")) return "Quan";
  if (s.includes("phụ kiện") || s.includes("phu kien")) return "PhuKien";
  if (s.includes("áo thun") || s.includes("áo") || s.includes("ao")) return "AoCoTron";
  return "BoTru";
}

/**
 * Chuẩn hóa nhãn hiển thị & màu pill cho Loại SP.
 * Lưu ý kiểm tra hàng Bộ ("Bộ Trụ", "Bộ Cổ Tròn") TRƯỚC hàng Áo
 * để "Bộ Cổ Tròn" không bao giờ bị khớp nhầm chuỗi con "Cổ Tròn" thành "Áo Cổ Tròn".
 */
export function resolveLoaiSPInfo(
  lc: Pick<Partial<LenhCat>, "loaiSP" | "tenSP">
): { label: string; style: string } {
  const loaiKey = lc.loaiSP || inferLoaiKeyFromName(lc.tenSP || "");
  const rawLabel = LOAI_SP_TEXT_MAP[loaiKey] || loaiKey || "";
  const lower = rawLabel.toLowerCase();

  if (
    rawLabel === "Bộ Trụ" ||
    rawLabel === "BoTru" ||
    (lower.includes("bộ") && lower.includes("trụ"))
  ) {
    return {
      label: "Bộ Trụ",
      style: "bg-purple-50 text-purple-800 border-purple-200/90",
    };
  }
  if (
    rawLabel === "Bộ Cổ Tròn" ||
    rawLabel === "Bộ Tròn" ||
    rawLabel === "BoCoTron" ||
    (lower.includes("bộ") && lower.includes("tròn"))
  ) {
    return {
      label: "Bộ Cổ Tròn",
      style: "bg-amber-50 text-amber-800 border-amber-200/90",
    };
  }
  if (
    !rawLabel ||
    rawLabel === "Áo Trụ" ||
    rawLabel === "AoTru" ||
    rawLabel === "Áo Polo" ||
    rawLabel === "AoPolo" ||
    (lower.includes("trụ") && !lower.includes("bộ"))
  ) {
    return {
      label: "Áo Trụ",
      style: "bg-blue-50 text-blue-800 border-blue-200/90",
    };
  }
  if (
    rawLabel === "Áo Cổ Tròn" ||
    rawLabel === "AoCoTron" ||
    (lower.includes("tròn") && !lower.includes("bộ"))
  ) {
    return {
      label: "Áo Cổ Tròn",
      style: "bg-teal-50 text-teal-800 border-teal-200/90",
    };
  }

  if (
    rawLabel === "Quần" ||
    rawLabel === "Quan" ||
    (lower.includes("quần") && !lower.includes("bộ"))
  ) {
    return {
      label: "Quần",
      style: "bg-emerald-50 text-emerald-800 border-emerald-200/90",
    };
  }

  return {
    label: rawLabel || "---",
    style: "bg-slate-50 text-slate-700 border-slate-200",
  };
}

export type LenhCatBrandFilter = "ALL" | ThuongHieuLenhCat;

export type CanonicalLoaiSPKey =
  | "BoCoTron"
  | "BoTru"
  | "AoTru"
  | "AoCoTron"
  | "Quan"
  | "PhuKien";

export type LenhCatLoaiSPFilter =
  | "ALL"
  | CanonicalLoaiSPKey
  | "GROUP_BO"
  | "GROUP_AO_LE"
  | string;

export interface LenhCatLoaiSPBucket {
  key: CanonicalLoaiSPKey;
  label: string;
  multiplier: 1 | 2;
  orders: number;
  keHoachGoc: number;
  keHoachSP: number;
  catGoc: number;
  catSP: number;
  loi: number;
}

export interface LenhCatFilteredProductionSummary {
  orderCount: number;
  cutOrderCount: number;
  hasBoOrders: boolean;
  tongKeHoachGoc: number;
  tongKeHoachSP: number;
  tongCatGoc: number;
  tongCatSP: number;
  tongCatBoGoc: number;
  tongCatBoSP: number;
  tongCatLeSP: number;
  tongLoi: number;
  tongKgVai: number;
  tyLeCat: number;
  byLoai: Record<CanonicalLoaiSPKey, LenhCatLoaiSPBucket>;
}

/**
 * Chuẩn hóa thương hiệu của lệnh cắt về `"ManPJ"` hoặc `"Polomimin"`.
 * Lệnh cũ chưa gắn `thuongHieu` thuộc hàng nhà Polomimin.
 */
export function resolveLenhCatBrand(
  lc: Pick<Partial<LenhCat>, "thuongHieu">
): ThuongHieuLenhCat {
  const norm = String(lc?.thuongHieu || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "");
  if (norm === "manpj" || norm === "mpj") return "ManPJ";
  return "Polomimin";
}

/**
 * Trích xuất khóa tháng `YYYY-MM` từ chuỗi ngày ISO (`YYYY-MM-DD...`) hoặc `DD/MM/YYYY`.
 */
export function extractYearMonthKey(raw?: string | null): string | null {
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim();
  const isoMatch = /^(\d{4})-(\d{1,2})(?:-\d{1,2})?/.exec(trimmed);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    if (year >= 2000 && month >= 1 && month <= 12) {
      return `${year}-${String(month).padStart(2, "0")}`;
    }
  }
  const vnMatch = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(trimmed);
  if (vnMatch) {
    const month = Number(vnMatch[2]);
    const year = Number(vnMatch[3]);
    if (year >= 2000 && month >= 1 && month <= 12) {
      return `${year}-${String(month).padStart(2, "0")}`;
    }
  }
  return null;
}

/**
 * Xác định tháng của lệnh cắt (`YYYY-MM`) tính bắt đầu từ ngày nhập/tạo lệnh cắt đến cuối tháng
 * (từ mùng 01 đến ngày 28/29/30/31 của tháng đó):
 * - Ưu tiên `ngayBatDau` -> `ngayTao` (ngày nhập lệnh cắt trên phiếu), để mọi lệnh tạo trong
 *   khoảng `01/MM/YYYY` – cuối tháng `MM/YYYY` luôn gom đúng vào `Tháng MM/YYYY`, không bị nhảy tháng
 *   khi hạn giao hoặc ngày cắt xong sang đầu tháng sau.
 * - Chỉ fallback sang `created_at` / `hanHoanThanh` / `cat.ngayHoanThanh` nếu lệnh thiếu ngày nhập.
 */
export function resolveLenhCatMonthKey(
  lc: Pick<Partial<LenhCat>, "phanCong" | "hanHoanThanh" | "ngayBatDau" | "ngayTao"> & {
    createdAt?: string | null;
    created_at?: string | null;
  }
): string | null {
  const stages = Array.isArray(lc?.phanCong) ? lc.phanCong : [];
  const cutStage = stages.find((pc) => isCuttingStage(pc));
  const candidates = [
    lc?.ngayBatDau,
    lc?.ngayTao,
    lc?.createdAt,
    lc?.created_at,
    lc?.hanHoanThanh,
    cutStage?.ngayHoanThanh,
  ];
  for (const c of candidates) {
    const key = extractYearMonthKey(c);
    if (key) return key;
  }
  return null;
}

export function formatMonthKeyLabel(monthKey: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(monthKey);
  if (!match) return monthKey;
  return `Tháng ${match[2]}/${match[1]}`;
}

/**
 * Trả về khoảng ngày đầy đủ của tháng (`01/MM – DD/MM/YYYY`) để hiển thị rõ phạm vi bộ lọc.
 */
export function formatMonthRangeLabel(monthKey: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(monthKey);
  if (!match) return "";
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (!year || month < 1 || month > 12) return "";
  const lastDay = new Date(year, month, 0).getDate();
  const mm = String(month).padStart(2, "0");
  const dd = String(lastDay).padStart(2, "0");
  return `01/${mm} – ${dd}/${mm}/${year}`;
}

/**
 * Phân tách rõ ràng 6 nhóm sản phẩm chuẩn:
 * - `BoCoTron`: Bộ Cổ Tròn (gồm Áo + Quần) -> x2 SP
 * - `BoTru`: Bộ Trụ (gồm Áo + Quần) -> x2 SP
 * - `AoTru`: Áo Trụ / Áo Polo lẻ -> x1 SP
 * - `AoCoTron`: Áo Cổ Tròn lẻ -> x1 SP
 * - `Quan`: Quần lẻ -> x1 SP
 * - `PhuKien`: Phụ kiện -> x1 SP
 */
export function resolveCanonicalLoaiSP(
  lc: Pick<Partial<LenhCat>, "loaiSP" | "tenSP">
): CanonicalLoaiSPKey {
  const raw = String(lc?.loaiSP || "").trim();
  if (raw === "PhuKien") return "PhuKien";
  const label = resolveLoaiSPInfo(lc).label;
  switch (label) {
    case "Bộ Cổ Tròn":
      return "BoCoTron";
    case "Bộ Trụ":
      return "BoTru";
    case "Áo Cổ Tròn":
      return "AoCoTron";
    case "Quần":
      return "Quan";
    case "Phụ Kiện":
      return "PhuKien";
    case "Áo Trụ":
    default:
      return "AoTru";
  }
}

/**
 * Quy đổi số lượng sản phẩm trên mỗi đơn vị lệnh cắt:
 * - Bộ Tròn (`BoCoTron`) & Bộ Trụ (`BoTru`) = `2` (tính cả Áo và Quần).
 * - Áo Trụ, Áo Cổ Tròn, Quần, Phụ Kiện = `1`.
 */
export function getLenhCatPieceMultiplier(
  lc: Pick<Partial<LenhCat>, "loaiSP" | "tenSP">
): 1 | 2 {
  const key = resolveCanonicalLoaiSP(lc);
  return key === "BoCoTron" || key === "BoTru" ? 2 : 1;
}

export function matchesLenhCatLoaiSPFilter(
  lc: Pick<Partial<LenhCat>, "loaiSP" | "tenSP">,
  filter: LenhCatLoaiSPFilter
): boolean {
  if (!filter || filter === "ALL") return true;
  const key = resolveCanonicalLoaiSP(lc);
  if (filter === "GROUP_BO") {
    return key === "BoCoTron" || key === "BoTru";
  }
  if (filter === "GROUP_AO_LE") {
    return key === "AoTru" || key === "AoCoTron";
  }
  if (filter === "AoPolo") return key === "AoTru";
  return key === filter;
}

function makeEmptyLoaiBucket(
  key: CanonicalLoaiSPKey,
  label: string,
  multiplier: 1 | 2
): LenhCatLoaiSPBucket {
  return {
    key,
    label,
    multiplier,
    orders: 0,
    keHoachGoc: 0,
    keHoachSP: 0,
    catGoc: 0,
    catSP: 0,
    loi: 0,
  };
}

/**
 * Tổng hợp sản lượng cắt của danh sách lệnh cắt (đã lọc theo Thương hiệu / Tháng / Loại SP):
 * - Bộ Cổ Tròn & Bộ Trụ tự động nhân ×2 (gồm Áo + Quần).
 * - Áo Trụ, Áo Cổ Tròn, Quần, Phụ Kiện giữ nguyên ×1 và tách riêng từng nhóm.
 */
export function summarizeFilteredLenhCatProduction(
  list: LenhCat[]
): LenhCatFilteredProductionSummary {
  const byLoai: Record<CanonicalLoaiSPKey, LenhCatLoaiSPBucket> = {
    BoCoTron: makeEmptyLoaiBucket("BoCoTron", "Bộ Cổ Tròn", 2),
    BoTru: makeEmptyLoaiBucket("BoTru", "Bộ Trụ", 2),
    AoTru: makeEmptyLoaiBucket("AoTru", "Áo Trụ", 1),
    AoCoTron: makeEmptyLoaiBucket("AoCoTron", "Áo Cổ Tròn", 1),
    Quan: makeEmptyLoaiBucket("Quan", "Quần", 1),
    PhuKien: makeEmptyLoaiBucket("PhuKien", "Phụ Kiện", 1),
  };

  let cutOrderCount = 0;
  let tongKeHoachGoc = 0;
  let tongKeHoachSP = 0;
  let tongCatGoc = 0;
  let tongCatSP = 0;
  let tongCatBoGoc = 0;
  let tongCatBoSP = 0;
  let tongCatLeSP = 0;
  let tongLoi = 0;
  let tongKgVai = 0;

  for (const lc of list) {
    const key = resolveCanonicalLoaiSP(lc);
    const bucket = byLoai[key];
    const multiplier = bucket.multiplier;
    const keHoachGoc = Number(lc.tongSL) || 0;
    const metrics = computeToCatMetrics(lc);
    const catGoc = Number(metrics.slCatThucTe) || 0;
    const loi = Number(metrics.slLoi) || 0;

    if (catGoc > 0) cutOrderCount += 1;

    const keHoachSP = keHoachGoc * multiplier;
    const catSP = catGoc * multiplier;

    bucket.orders += 1;
    bucket.keHoachGoc += keHoachGoc;
    bucket.keHoachSP += keHoachSP;
    bucket.catGoc += catGoc;
    bucket.catSP += catSP;
    bucket.loi += loi;

    tongKeHoachGoc += keHoachGoc;
    tongKeHoachSP += keHoachSP;
    tongCatGoc += catGoc;
    tongCatSP += catSP;
    if (multiplier === 2) {
      tongCatBoGoc += catGoc;
      tongCatBoSP += catSP;
    } else {
      tongCatLeSP += catSP;
    }
    tongLoi += loi;
    tongKgVai += computeLenhCatFabricKg(lc);
  }

  const hasBoOrders = byLoai.BoCoTron.orders > 0 || byLoai.BoTru.orders > 0;
  const tyLeCat = tongKeHoachSP > 0 ? Math.round((tongCatSP / tongKeHoachSP) * 100) : 0;

  return {
    orderCount: list.length,
    cutOrderCount,
    hasBoOrders,
    tongKeHoachGoc,
    tongKeHoachSP,
    tongCatGoc,
    tongCatSP,
    tongCatBoGoc,
    tongCatBoSP,
    tongCatLeSP,
    tongLoi,
    tongKgVai: roundTo3Decimals(tongKgVai),
    tyLeCat,
    byLoai,
  };
}
