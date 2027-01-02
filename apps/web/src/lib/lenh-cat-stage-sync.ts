import type { MauVai, PhanCongGiaCong } from "./data/lenh-cat-store";
import type { KhoVai } from "./data/real-data";
import { normalizeSearchText } from "./assignee-search";
import {
  readCustomFabricHexOverrides,
  resolveKnownKhoVaiColorHex,
} from "./fabric-color-palette";
import { getFabricSwatchImage } from "./fabric-swatches";
import { isInTheuStageEntry } from "./in-theu-display";

export type OutsourceStageRole = "in_theu" | "may_ao" | "may_quan";

export type PhanCongStage = PhanCongGiaCong[number];

export interface UpsertOutsourceStagePatch {
  nguoiMa?: string;
  nguoiTen?: string;
  donGia?: number;
  inTheuType?: string;
  loaiInTheu?: "bo" | "ao" | "quan";
}

const STAGE_ORDER_WEIGHT: Record<string, number> = {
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

/**
 * Xác định dòng công đoạn có phải là khâu May áo (hoặc May chung cho hàng lẻ) hay không,
 * hỗ trợ cả mã id chuẩn lẫn tên công đoạn trong các mẫu tự tạo.
 */
export function isMayAoStageEntry(
  stage?: Pick<PhanCongStage, "id" | "tenCongDoan"> | null
): boolean {
  if (!stage) return false;
  const id = String(stage.id || "").trim().toLowerCase();
  const ten = normalizeSearchText(stage.tenCongDoan || "");

  if (id === "mayao" || id === "may_ao" || id === "may") {
    return true;
  }
  if (id === "mayquan" || id === "may_quan" || ten.includes("quan")) {
    return false;
  }
  return ten.includes("may");
}

/**
 * Xác định dòng công đoạn có phải là khâu May quần hay không.
 */
export function isMayQuanStageEntry(
  stage?: Pick<PhanCongStage, "id" | "tenCongDoan"> | null
): boolean {
  if (!stage) return false;
  const id = String(stage.id || "").trim().toLowerCase();
  const ten = normalizeSearchText(stage.tenCongDoan || "");

  if (id === "mayquan" || id === "may_quan") {
    return true;
  }
  return ten.includes("may") && ten.includes("quan");
}

/**
 * Kiểm tra dòng công đoạn có khớp với nhóm gia công đang đồng bộ hay không.
 */
export function matchesOutsourceRole(
  stage: Pick<PhanCongStage, "id" | "tenCongDoan"> | null | undefined,
  role: OutsourceStageRole
): boolean {
  if (!stage) return false;
  if (role === "in_theu") return isInTheuStageEntry(stage);
  if (role === "may_ao") return isMayAoStageEntry(stage);
  return isMayQuanStageEntry(stage);
}

function getStageOrderWeight(stage: Pick<PhanCongStage, "id" | "tenCongDoan">): number {
  if (isInTheuStageEntry(stage)) return STAGE_ORDER_WEIGHT.in_theu;
  if (isMayQuanStageEntry(stage)) return STAGE_ORDER_WEIGHT.may_quan;
  if (isMayAoStageEntry(stage)) return STAGE_ORDER_WEIGHT.may_ao;

  const id = String(stage.id || "").trim().toLowerCase();
  const ten = normalizeSearchText(stage.tenCongDoan || "");
  if (id === "cat" || ten.includes("cat")) return STAGE_ORDER_WEIGHT.cat;
  if (id === "qc" || ten.includes("qc") || ten.includes("kiem")) return STAGE_ORDER_WEIGHT.qc;
  if (id === "khuy_nut" || ten.includes("khuy") || ten.includes("nut")) return STAGE_ORDER_WEIGHT.khuy_nut;
  if (id === "ui" || ten === "ui") return STAGE_ORDER_WEIGHT.ui;
  if (id === "dong_goi" || ten.includes("dong goi")) return STAGE_ORDER_WEIGHT.dong_goi;
  if (id === "nhap_kho" || ten.includes("kho")) return STAGE_ORDER_WEIGHT.nhap_kho;
  return 999;
}

function createDefaultOutsourceStage(
  role: OutsourceStageRole,
  loaiSP: string | undefined,
  patch: UpsertOutsourceStagePatch
): PhanCongStage {
  const isBo = Boolean(loaiSP?.toLowerCase().includes("bo"));
  const nguoiMa = patch.nguoiMa ?? "";
  const isOutsource = !nguoiMa || nguoiMa.startsWith("GC-");

  if (role === "in_theu") {
    const baseName = patch.inTheuType || "In";
    const target = patch.loaiInTheu || "bo";
    const suffix = isBo ? (target === "ao" ? " Áo" : target === "quan" ? " Quần" : "") : "";
    const targetId = isBo ? (target === "ao" ? "in_theu_ao" : target === "quan" ? "in_theu_quan" : "in_theu") : "in_theu";
    return {
      id: targetId,
      tenCongDoan: `${baseName}${suffix}`,
      loaiNguoi: isOutsource ? "xuong_ngoai" : "noi_bo",
      nguoiMa,
      nguoiTen: patch.nguoiTen ?? "",
      donGia: patch.donGia ?? 0,
      soLuong: 0,
      thanhTien: 0,
      daThanhToan: 0,
      conLai: 0,
      trangThaiTT: "chua_tra",
    };
  }

  if (role === "may_ao") {
    return {
      id: isBo ? "may_ao" : "may",
      tenCongDoan: isBo ? "May áo" : "May",
      loaiNguoi: isOutsource ? "xuong_ngoai" : "noi_bo",
      nguoiMa,
      nguoiTen: patch.nguoiTen ?? "",
      donGia: patch.donGia ?? 0,
      soLuong: 0,
      thanhTien: 0,
      daThanhToan: 0,
      conLai: 0,
      trangThaiTT: "chua_tra",
      trangThaiCD: "chua_bat_dau",
    };
  }

  return {
    id: "may_quan",
    tenCongDoan: "May quần",
    loaiNguoi: isOutsource ? "xuong_ngoai" : "noi_bo",
    nguoiMa,
    nguoiTen: patch.nguoiTen ?? "",
    donGia: patch.donGia ?? 0,
    soLuong: 0,
    thanhTien: 0,
    daThanhToan: 0,
    conLai: 0,
    trangThaiTT: "chua_tra",
    trangThaiCD: "chua_bat_dau",
  };
}

function insertStageInWorkflowOrder(
  stages: PhanCongStage[],
  newStage: PhanCongStage
): PhanCongStage[] {
  const newWeight = getStageOrderWeight(newStage);
  const insertAt = stages.findIndex((s) => getStageOrderWeight(s) > newWeight);
  if (insertAt === -1) {
    return [...stages, newStage];
  }
  return [
    ...stages.slice(0, insertAt),
    newStage,
    ...stages.slice(insertAt),
  ];
}

/**
 * Cập nhật hoặc chèn đúng vị trí khâu Gia công Áo / Quần / In-Thêu vào danh sách phanCong
 * mà không tạo dòng trùng và giữ nguyên thứ tự quy trình.
 */
export function upsertOutsourceStageInPhanCong(
  stages: PhanCongGiaCong | undefined,
  role: OutsourceStageRole,
  patch: UpsertOutsourceStagePatch,
  loaiSP?: string
): PhanCongGiaCong {
  const current = Array.isArray(stages) ? [...stages] : [];
  const existingIdx = current.findIndex((stage) => matchesOutsourceRole(stage, role));

  if (existingIdx >= 0) {
    const existing = current[existingIdx];
    const hasNguoiUpdate = patch.nguoiMa !== undefined;
    const nextNguoiMa = hasNguoiUpdate ? patch.nguoiMa! : existing.nguoiMa;
    const nextLoaiNguoi = hasNguoiUpdate
      ? (nextNguoiMa
          ? (nextNguoiMa.startsWith("GC-") ? "xuong_ngoai" : "noi_bo")
          : existing.loaiNguoi)
      : existing.loaiNguoi;

    const updated: PhanCongStage = {
      ...existing,
      ...(hasNguoiUpdate
        ? {
            nguoiMa: nextNguoiMa,
            nguoiTen: patch.nguoiTen ?? (nextNguoiMa ? nextNguoiMa : ""),
            loaiNguoi: nextLoaiNguoi,
          }
        : {}),
      ...(patch.donGia !== undefined ? { donGia: patch.donGia } : {}),
    };

    return current.map((item, idx) => (idx === existingIdx ? updated : item));
  }

  const created = createDefaultOutsourceStage(role, loaiSP, patch);
  return insertStageInWorkflowOrder(current, created);
}

/**
 * Khi người dùng đã chọn tay Gia công Áo / Quần / In-Thêu trước rồi mới bấm chọn Mẫu công đoạn
 * (từ trạng thái chưa có mẫu), bảo toàn các xưởng & đơn giá đã chọn thay vì bị mẫu ghi đè.
 */
export function mergeManualOutsourceIntoTemplateStages(
  templateStages: PhanCongGiaCong,
  currentStages: PhanCongGiaCong,
  loaiSP?: string
): PhanCongGiaCong {
  let merged = (Array.isArray(templateStages) ? templateStages : []).map((s) => ({ ...s }));
  const manual = Array.isArray(currentStages) ? currentStages : [];

  const roles: OutsourceStageRole[] = ["in_theu", "may_ao", "may_quan"];
  for (const role of roles) {
    const manualStage = manual.find((s) => matchesOutsourceRole(s, role));
    if (!manualStage) continue;

    const hasManualAssignee = Boolean(manualStage.nguoiMa?.trim());
    const hasManualPrice = Number(manualStage.donGia) > 0;
    if (!hasManualAssignee && !hasManualPrice) continue;

    merged = upsertOutsourceStageInPhanCong(
      merged,
      role,
      {
        ...(hasManualAssignee
          ? { nguoiMa: manualStage.nguoiMa, nguoiTen: manualStage.nguoiTen }
          : {}),
        ...(hasManualPrice ? { donGia: manualStage.donGia } : {}),
      },
      loaiSP
    );
  }

  return merged;
}

/**
 * Lấy tên màu vải chuẩn để tự động hiển thị vào Mã SKU Biến Thể khi chọn ÁO - Kho Vải.
 */
export function resolveFabricColorForSku(
  vai?: Pick<KhoVai, "mauSac" | "mauChuan" | "tenChuan" | "tenVT"> | null
): string {
  if (!vai) return "";
  return (vai.mauSac || vai.mauChuan || vai.tenChuan || vai.tenVT || "").trim();
}

export interface KhoVaiColorChoice {
  colorName: string;
  maVT: string;
  maMoi?: string;
  maMau?: string;
  swatchUrl?: string;
  tonKho: number;
  donGia: number;
  skus: string[];
}

const isValidCssHex = (val?: string | null): val is string =>
  Boolean(val && /^#[0-9a-fA-F]{6}$/.test(val.trim()));

/**
 * Gom nhóm danh sách màu vải duy nhất từ Kho Vải (ưu tiên màu đang còn tồn lên trước)
 * để chọn nhanh cho Màu nền bo / Màu sọc trên bo, kèm mã hex & ảnh swatch chuẩn của Kho Vải.
 */
export function buildUniqueFabricColorChoices(
  options: KhoVai[],
  customHexOverrides?: Record<string, string>
): KhoVaiColorChoice[] {
  const overrides = customHexOverrides ?? readCustomFabricHexOverrides();
  const byColor = new Map<string, KhoVaiColorChoice>();

  for (const kv of options) {
    const colorName = resolveFabricColorForSku(kv);
    if (!colorName) continue;
    const key = normalizeSearchText(colorName);
    if (!key) continue;

    const sku = (kv.maMoi || kv.maVT || "").trim();
    const ton = Number(kv.tonKho) || 0;
    const calibratedHex = resolveKnownKhoVaiColorHex(kv, overrides);
    const validRawHex = isValidCssHex(kv.maMau) ? kv.maMau.trim().toUpperCase() : undefined;
    const resolvedHex = validRawHex || calibratedHex || undefined;
    const rawImg = (kv.hinhAnh || (kv as { imageUrl?: string }).imageUrl || "").trim();
    const resolvedSwatchUrl = rawImg || getFabricSwatchImage(colorName, sku || kv.maVT);

    const existing = byColor.get(key);
    if (existing) {
      existing.tonKho += ton;
      if (sku && !existing.skus.includes(sku)) existing.skus.push(sku);
      if (!existing.maMau && resolvedHex) existing.maMau = resolvedHex;
      if (!existing.swatchUrl && resolvedSwatchUrl) existing.swatchUrl = resolvedSwatchUrl;
      if (!existing.donGia && kv.donGia) existing.donGia = kv.donGia;
      if (ton > 0 && existing.tonKho === ton) {
        existing.maVT = kv.maVT;
        existing.maMoi = kv.maMoi;
        if (resolvedHex) existing.maMau = resolvedHex;
        if (resolvedSwatchUrl) existing.swatchUrl = resolvedSwatchUrl;
      }
    } else {
      byColor.set(key, {
        colorName,
        maVT: kv.maVT,
        maMoi: kv.maMoi,
        maMau: resolvedHex,
        swatchUrl: resolvedSwatchUrl,
        tonKho: ton,
        donGia: kv.donGia || 0,
        skus: sku ? [sku] : [],
      });
    }
  }

  return Array.from(byColor.values()).sort((a, b) => {
    if ((a.tonKho > 0) !== (b.tonKho > 0)) return a.tonKho > 0 ? -1 : 1;
    return a.colorName.localeCompare(b.colorName, "vi");
  });
}

/**
 * Lọc danh sách màu Kho Vải theo mã VAI-... hoặc tên màu (không dấu).
 */
export function filterFabricColorChoices(
  choices: KhoVaiColorChoice[],
  query: string
): KhoVaiColorChoice[] {
  const normalizedQuery = normalizeSearchText(query);
  if (!normalizedQuery) return choices;

  const terms = normalizedQuery.split(/\s+/).filter(Boolean);
  return choices.filter((item) => {
    const haystack = normalizeSearchText(
      [item.colorName, item.maVT, item.maMoi, ...item.skus].filter(Boolean).join(" ")
    );
    return terms.every((term) => haystack.includes(term));
  });
}

/**
 * Tìm mục màu trong Kho Vải khớp chính xác tên màu hoặc mã VAI-... đang lưu.
 */
export function findFabricColorChoice(
  choices: KhoVaiColorChoice[],
  rawValue?: string | null
): KhoVaiColorChoice | undefined {
  const normalized = normalizeSearchText(rawValue || "");
  if (!normalized) return undefined;
  return choices.find(
    (c) =>
      normalizeSearchText(c.colorName) === normalized ||
      normalizeSearchText(c.maVT) === normalized ||
      (c.maMoi ? normalizeSearchText(c.maMoi) === normalized : false)
  );
}

/**
 * Cập nhật thông tin màu vải vừa chọn vào thẻ màu:
 * - Khi chọn ÁO - Kho Vải: đồng bộ cả Tên màu (ten) và Mã SKU Biến Thể (maSKU) theo đúng màu vải vừa chọn.
 * - Khi chọn QUẦN - Kho Vải: giữ nguyên Tên màu & Mã SKU của Áo nếu đã có, chỉ điền Tên màu khi đang trống.
 */
export function applySelectedFabricToMau(
  mauHienTai: MauVai,
  vai: Pick<KhoVai, "maVT" | "donGia" | "mauSac" | "mauChuan" | "tenChuan" | "tenVT">,
  phan: "ao" | "quan"
): MauVai {
  const donGiaKho = vai.donGia || 0;
  const tenMauTuVai = resolveFabricColorForSku(vai);

  if (phan === "quan") {
    return {
      ...mauHienTai,
      ...(!mauHienTai.ten?.trim() && tenMauTuVai ? { ten: tenMauTuVai } : {}),
      maVaiQuan: vai.maVT,
      donGiaVaiQuan: donGiaKho,
    };
  }

  return {
    ...mauHienTai,
    ...(tenMauTuVai ? { ten: tenMauTuVai, maSKU: tenMauTuVai } : {}),
    maVai: vai.maVT,
    donGiaVai: donGiaKho,
  };
}

/**
 * Lọc danh sách vải trong Kho Vải theo mã vải, màu sắc, tên vải, đơn giá hoặc tồn kho
 * (hỗ trợ gõ tiếng Việt không dấu).
 */
export function filterKhoVaiOptions(options: KhoVai[], query: string): KhoVai[] {
  const normalizedQuery = normalizeSearchText(query);
  if (!normalizedQuery) return options;

  const terms = normalizedQuery.split(/\s+/).filter(Boolean);
  return options.filter((kv) => {
    const haystack = normalizeSearchText(
      [
        kv.maVT,
        kv.maMoi,
        kv.mauSac,
        kv.mauChuan,
        kv.tenChuan,
        kv.tenVT,
        kv.donGia ? String(kv.donGia) : "",
      ]
        .filter(Boolean)
        .join(" ")
    );
    return terms.every((term) => haystack.includes(term));
  });
}

export interface StageRowPatch {
  nguoiMa?: string;
  nguoiTen?: string;
  donGia?: number;
}

/**
 * Cập nhật 1 dòng công đoạn (In/Thêu, May áo, Cắt, QC...) trong mảng `phanCong`
 * theo `id` hoặc `tenCongDoan`, tự động đồng bộ `loaiNguoi` (`xuong_ngoai` khi mã bắt đầu bằng `GC-`).
 */
export function updateStageEntryInPhanCong(
  stages: PhanCongGiaCong | undefined,
  target: { id?: string; tenCongDoan?: string },
  patch: StageRowPatch
): PhanCongGiaCong {
  const current = Array.isArray(stages) ? [...stages] : [];
  let idx = target.id ? current.findIndex((s) => s.id === target.id) : -1;
  if (idx === -1 && target.tenCongDoan) {
    idx = current.findIndex((s) => s.tenCongDoan === target.tenCongDoan);
  }
  if (idx === -1) return current;

  const existing = current[idx];
  const hasNguoiUpdate = patch.nguoiMa !== undefined;
  const nextNguoiMa = hasNguoiUpdate ? patch.nguoiMa! : existing.nguoiMa;
  const nextLoaiNguoi = hasNguoiUpdate
    ? (nextNguoiMa
        ? (nextNguoiMa.startsWith("GC-") ? "xuong_ngoai" : "noi_bo")
        : existing.loaiNguoi)
    : existing.loaiNguoi;

  current[idx] = {
    ...existing,
    ...(hasNguoiUpdate
      ? {
          nguoiMa: nextNguoiMa,
          nguoiTen: patch.nguoiTen ?? existing.nguoiTen ?? nextNguoiMa,
          loaiNguoi: nextLoaiNguoi,
        }
      : {}),
    ...(patch.donGia !== undefined ? { donGia: patch.donGia } : {}),
  };

  return current;
}

