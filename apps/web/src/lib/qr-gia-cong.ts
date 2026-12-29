import QRCode from "qrcode";
import type { AppUser } from "@/components/session-provider";
import { normalizeSearchText } from "./assignee-search";
import { DOI_TAC_GIA_CONG } from "./doi-tac-gia-cong";
import { can } from "./permissions";
import { isOutsourcePartnerUser, isStageAssignedToUser } from "./stage-user-filter";
import { congDoanKeTiep, congDoanTienQuyet, sanSangChoCongDoan } from "./data/cong-doan-helper";
import { isCuttingStage } from "./production-stage-order";
import type { CongDoanItem, LenhCat, TrangThaiCongDoan } from "./data/lenh-cat-store";
import { applyStageColorEntries, type StageColorEntry } from "./stage-color-input";
import { prepareStageTransfer } from "./stage-transition";
import type { KiemDemRecord, KiemDemStageKey } from "./kiem-dem-gia-cong";
import { extractKyDoiSoat } from "./kiem-dem-gia-cong";
import { findColorEntryByIdxOrName } from "./in-theu-logic";

export const DEFAULT_QR_ORIGIN = "https://mimin.vn";
const QR_SIG_SALT = "MIMIN-ERP-QR-SALT-2026-V1";

export type QrScanActorKind = "partner" | "warehouse" | "viewer";

export type QrScanActionType =
  | "nhan_viec"
  | "bao_giao_hang"
  | "xac_nhan_nhan_hang"
  | "da_bao_giao_cho_kho"
  | "da_hoan_thanh"
  | "khong_co_quyen";

export interface OutsourceQrPayload {
  lc: string;
  st?: string;
  gc?: string;
  sig: string;
}

export interface QrColorInputItem {
  mauIdx: number;
  mau: string;
  maVai?: string;
  tranSL: number;
  slDat: number;
  slLoi: number;
  sizes: { size: string; sl: number }[];
}

export interface QrScanResolution {
  actorKind: QrScanActorKind;
  action: QrScanActionType;
  allowed: boolean;
  blockedByOtherPartner?: boolean;
  allowDirectComplete?: boolean;
  reason?: string;
  nextStatus?: TrangThaiCongDoan;
  stageLabel: string;
  xuongMa: string;
  xuongTen: string;
  nextStageLabel: string;
  totalTran: number;
  totalDat: number;
  totalLoi: number;
  defaultColors: QrColorInputItem[];
}

function normalizeCode(v?: string | null): string {
  return String(v || "").trim().toUpperCase();
}

/**
 * Tính chữ ký ngắn 8 ký tự hex chống giả mạo URL QR (chạy đồng bộ trên cả browser & Node).
 */
export function computeQrSignature(lc: string, st?: string, gc?: string): string {
  const canonical = `${normalizeCode(lc)}|${String(st || "").trim()}|${normalizeCode(gc)}|${QR_SIG_SALT}`;
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < canonical.length; i++) {
    const c = canonical.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= c + (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return `${h1.toString(16).padStart(4, "0").slice(0, 4)}${h2.toString(16).padStart(4, "0").slice(0, 4)}`;
}

export function verifyOutsourceQrSignature(payload: Pick<OutsourceQrPayload, "lc" | "st" | "gc" | "sig">): boolean {
  const sig = String(payload.sig || "").trim().toLowerCase();
  if (!payload.lc || !sig) return false;
  return sig === computeQrSignature(payload.lc, payload.st, payload.gc);
}

export type QrStageScope =
  | "all"
  | "cat"
  | "in_theu"
  | "may"
  | "qc"
  | "khuy_nut"
  | "ui"
  | "dong_goi";

/**
 * Xác định đường dẫn tab công đoạn đích cho mã QR theo đúng quy trình 10 bước (không tạo module quét riêng).
 */
export function resolveQrTargetRoute(stageId?: string): string {
  const s = String(stageId || "").trim().toLowerCase();
  if (!s) return "/kiem-dem-gia-cong/";
  if (s === "cat" || s.includes("to_cat")) return "/to-cat-work/";
  if (s.includes("in") || s.includes("theu") || s.includes("dap")) return "/ui-intd/";
  if (s.includes("may")) return "/to-may-work/";
  if (s.includes("qc")) return "/to-qc-work/";
  if (s.includes("khuy") || s.includes("nut")) return "/ui-khuy-nut/";
  if (s.includes("dong") || s.includes("goi")) return "/ui-dong-goi/";
  if (s === "ui" || s.startsWith("ui_") || s.includes("ui_")) return "/ui-ui/";
  return "/kiem-dem-gia-cong/";
}

/**
 * Kiểm tra công đoạn trên phiếu QR có thuộc đúng phạm vi tab đang mở hay không.
 */
export function doesStageMatchScope(
  stageId: string | undefined,
  scope: QrStageScope,
  stageLabel?: string
): boolean {
  if (scope === "all") return true;
  const rawId = String(stageId || "").trim().toLowerCase();
  const s = `${rawId} ${String(stageLabel || "").toLowerCase()}`;
  if (!s.trim()) return true;
  if (scope === "cat") return rawId === "cat" || s.includes("cắt");
  if (scope === "in_theu") {
    return s.includes("in") || s.includes("theu") || s.includes("thêu") || s.includes("dap") || s.includes("dập");
  }
  if (scope === "may") return s.includes("may");
  if (scope === "qc") return s.includes("qc") || s.includes("kiểm tra");
  if (scope === "khuy_nut") return s.includes("khuy") || s.includes("nút") || s.includes("nut");
  if (scope === "ui") return rawId === "ui" || rawId.startsWith("ui_") || s.includes("ủi");
  if (scope === "dong_goi") return s.includes("dong") || s.includes("đóng gói") || s.includes("nhập kho");
  return true;
}

/**
 * Sinh URL chuẩn cho mã QR trên phiếu gia công / lệnh cắt — mở thẳng đúng tab khâu tương ứng.
 */
export function buildOutsourceQrUrl(args: {
  lc: string;
  st?: string;
  gc?: string;
  origin?: string;
}): string {
  const origin = (args.origin || DEFAULT_QR_ORIGIN).replace(/\/+$/, "");
  const lc = String(args.lc || "").trim();
  const st = args.st ? String(args.st).trim() : "";
  const gc = args.gc ? String(args.gc).trim() : "";
  const sig = computeQrSignature(lc, st, gc);
  const params = new URLSearchParams();
  params.set("qr_lc", lc);
  if (st) params.set("st", st);
  if (gc) params.set("gc", gc);
  params.set("sig", sig);
  const route = resolveQrTargetRoute(st);
  return `${origin}${route}?${params.toString()}`;
}

/**
 * Đọc chuỗi QR quét được từ Camera hoặc từ ảnh chụp phiếu.
 * Hỗ trợ URL đầy đủ (`/scan/gc?...`), URL ngắn, hoặc chuỗi phân tách dấu `|` (`LC-2026-0426|in_theu|GC-IN-006`).
 */
export function parseOutsourceQrValue(raw: string): {
  ok: boolean;
  payload?: OutsourceQrPayload;
  sigValid: boolean;
  error?: string;
} {
  const trimmed = String(raw || "").trim();
  if (!trimmed) {
    return { ok: false, sigValid: false, error: "Chuỗi QR rỗng." };
  }

  // Hỗ trợ format ngắn: LC-2026-0426|in_theu|GC-IN-006
  if (!trimmed.includes("?") && trimmed.includes("|")) {
    const [lcPart, stPart, gcPart] = trimmed.split("|").map((s) => s.trim());
    if (!lcPart || !/^LC-/i.test(lcPart)) {
      return { ok: false, sigValid: false, error: "Mã QR không đúng định dạng lệnh cắt MIMIN." };
    }
    const sig = computeQrSignature(lcPart, stPart, gcPart);
    return {
      ok: true,
      sigValid: true,
      payload: {
        lc: lcPart.toUpperCase(),
        st: stPart || undefined,
        gc: gcPart ? gcPart.toUpperCase() : undefined,
        sig,
      },
    };
  }

  try {
    const url = trimmed.startsWith("http")
      ? new URL(trimmed)
      : new URL(trimmed.startsWith("/") ? trimmed : `/${trimmed}`, DEFAULT_QR_ORIGIN);
    const lc = (url.searchParams.get("qr_lc") || url.searchParams.get("lc") || "").trim();
    const st = (url.searchParams.get("st") || "").trim() || undefined;
    const gc = (url.searchParams.get("gc") || "").trim() || undefined;
    const sig = (url.searchParams.get("sig") || "").trim();

    if (!lc) {
      return { ok: false, sigValid: false, error: "Mã QR không chứa mã Lệnh cắt (lc)." };
    }

    const sigValid = sig ? verifyOutsourceQrSignature({ lc, st, gc, sig }) : false;
    return {
      ok: true,
      sigValid,
      payload: { lc, st, gc, sig },
      error: sigValid ? undefined : "Chữ ký mã QR (sig) không hợp lệ hoặc phiếu đã bị chỉnh sửa URL.",
    };
  } catch {
    return { ok: false, sigValid: false, error: "Không nhận diện được liên kết QR hợp lệ." };
  }
}

/**
 * Sinh SVG mã QR đồng bộ (vector sắc nét, không phụ thuộc mạng) để nhúng thẳng vào mẫu in A4.
 */
export function renderQrSvgMarkup(
  text: string,
  options?: { sizePx?: number; marginModules?: number; darkColor?: string; lightColor?: string }
): string {
  const sizePx = options?.sizePx ?? 74;
  const margin = options?.marginModules ?? 1;
  const darkColor = options?.darkColor ?? "#0f172a";
  const lightColor = options?.lightColor ?? "#ffffff";
  const qr = QRCode.create(text, { errorCorrectionLevel: "M" });
  const count = qr.modules.size;
  const total = count + margin * 2;
  const pathParts: string[] = [];

  for (let r = 0; r < count; r++) {
    for (let c = 0; c < count; c++) {
      if (qr.modules.get(r, c)) {
        pathParts.push(`M${c + margin} ${r + margin}h1v1h-1z`);
      }
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${sizePx}" height="${sizePx}" viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges" style="display:block;width:${sizePx}px;height:${sizePx}px;background:${lightColor};"><rect width="${total}" height="${total}" fill="${lightColor}"/><path d="${pathParts.join("")}" fill="${darkColor}"/></svg>`;
}

/**
 * Xác định vai trò quét QR: Gia công ngoài vs Kho/Kiểm đếm/Nhân sự sản xuất vs Chỉ xem.
 */
export function detectScanActorRole(user: AppUser | null | undefined): QrScanActorKind {
  if (!user) return "viewer";
  if (isOutsourcePartnerUser(user)) return "partner";
  const role = String(user.role || "").trim().toLowerCase();
  const stageStaffRoles = new Set([
    "admin",
    "admin_restricted",
    "warehouse",
    "outsource_checker",
    "planner",
    "qc",
    "cutting",
    "cutting_staff",
    "printing",
    "sewing",
    "buttoning",
    "buttoning_staff",
    "ironing",
    "ironing_staff",
    "packaging",
    "packaging_staff",
    "folding_staff",
    "finishing",
  ]);
  if (
    stageStaffRoles.has(role) ||
    can(user.role, "kiem-dem-gia-cong", "create", user) ||
    can(user.role, "lenh-cat", "edit", user) ||
    can(user.role, "to-cat", "edit", user) ||
    can(user.role, "to-may", "edit", user) ||
    can(user.role, "to-in-theu", "edit", user) ||
    can(user.role, "kiem-tra-chat-luong", "edit", user) ||
    can(user.role, "to-khuy-nut", "edit", user) ||
    can(user.role, "to-ui", "edit", user) ||
    can(user.role, "to-dong-goi", "edit", user)
  ) {
    return "warehouse";
  }
  return "viewer";
}

/**
 * Trả về mã và tên xưởng gia công đang phụ trách công đoạn (kết hợp `pc` & danh mục đối tác).
 */
export function resolveStageAssignedWorkshopLabel(
  pc: { nguoiMa?: string; nguoiTen?: string; maXuong?: string } | null | undefined,
  qrGcCode?: string
): { ma: string; ten: string; label: string } {
  const ma = normalizeCode(pc?.nguoiMa || pc?.maXuong || qrGcCode);
  const directTen = String(pc?.nguoiTen || "").trim();
  const partnerInfo = ma
    ? DOI_TAC_GIA_CONG.find((d) => normalizeCode(d.ma) === ma)
    : directTen
      ? DOI_TAC_GIA_CONG.find(
          (d) => normalizeSearchText(d.tenDonVi) === normalizeSearchText(directTen)
        )
      : undefined;
  const ten = directTen || partnerInfo?.tenDonVi || "Chưa gán xưởng";
  const label = ma && !ten.toUpperCase().includes(ma) ? `${ten} (${ma})` : ten;
  return { ma, ten, label };
}

/**
 * Kiểm tra tài khoản Gia công đang đăng nhập có khớp đúng xưởng được giao công đoạn không.
 */
export function isPartnerAllowedToScanStage(
  user: AppUser | null | undefined,
  pc: CongDoanItem | null | undefined,
  qrGcCode?: string
): boolean {
  if (!user || !pc) return false;
  if (isStageAssignedToUser(pc, user)) return true;

  const userMa = normalizeCode(user.maNV);
  const pcStage = pc as { nguoiMa?: string; nguoiTen?: string; maXuong?: string };
  const stageMa = normalizeCode(pcStage.nguoiMa || pcStage.maXuong);
  const stageTen = String(pcStage.nguoiTen || "").trim();
  const expectedQrMa = normalizeCode(qrGcCode);

  if (!stageMa && !stageTen && userMa && expectedQrMa && userMa === expectedQrMa) {
    return true;
  }

  // Fallback đối chiếu qua danh mục đối tác nếu user chỉ có tên hoặc email trùng đúng đơn vị phụ trách
  const targetCode = stageMa || expectedQrMa;
  const matchedPartner = targetCode
    ? DOI_TAC_GIA_CONG.find((d) => normalizeCode(d.ma) === targetCode)
    : stageTen
      ? DOI_TAC_GIA_CONG.find(
          (d) => normalizeSearchText(d.tenDonVi) === normalizeSearchText(stageTen)
        )
      : undefined;

  if (matchedPartner) {
    if (userMa && normalizeCode(matchedPartner.ma) === userMa) return true;
    const partnerEmail = String(matchedPartner.email || "").trim().toLowerCase();
    const userEmail = String(user.email || "").trim().toLowerCase();
    if (partnerEmail && userEmail && partnerEmail === userEmail) return true;

    const cleanUserName = String(user.name || "").replace(/\s*\(GC-[^)]+\)\s*$/i, "").trim();
    if (
      cleanUserName &&
      normalizeSearchText(cleanUserName) === normalizeSearchText(matchedPartner.tenDonVi)
    ) {
      return true;
    }
  }

  return false;
}

/**
 * Quy đổi công đoạn trên Lệnh cắt sang mã giai đoạn chuẩn của Kiểm đếm Gia công (`may_ao | may_quan | in_theu`).
 */
export function mapStageToKiemDemKey(pc: CongDoanItem, loaiSP?: string): KiemDemStageKey {
  const id = String(pc.id || "").toLowerCase();
  const cd = String(pc.tenCongDoan || "").toLowerCase();
  if (id.includes("in") || id.includes("theu") || cd.includes("in") || cd.includes("thêu") || cd.includes("dập")) {
    return "in_theu";
  }
  if (id === "may_quan" || id === "mayquan" || cd.includes("quần")) {
    return "may_quan";
  }
  const isBo = String(loaiSP || "").toLowerCase().includes("bo");
  if (!isBo && (id === "may" || cd.includes("may"))) return "may_ao";
  return "may_ao";
}

/**
 * Tạo danh sách số lượng mặc định theo từng màu của công đoạn (ưu tiên giữ số đã nhập trước đó nếu có).
 */
export function buildDefaultStageReceiveItems(lc: LenhCat, pc: CongDoanItem): QrColorInputItem[] {
  const dsMau = Array.isArray(lc.dsMau) ? lc.dsMau : [];
  const prevStages = congDoanTienQuyet(lc, pc);
  return dsMau.map((mau, mauIdx) => {
    const saved = findColorEntryByIdxOrName(pc.chiTietMau, mauIdx, mau.ten);
    const savedStageSizes = mau.tyLeSizeChiTiet?.[pc.id];
    const fallbackSizes = (mau.phanBoSize || []).map((s) => ({
      size: s.size,
      sl: Math.max(0, Number(s.sl) || 0),
    }));
    const savedSizes =
      Array.isArray(savedStageSizes) && savedStageSizes.length > 0
        ? savedStageSizes.map((s) => ({ size: s.size, sl: Math.max(0, Number(s.sl) || 0) }))
        : fallbackSizes;
    const sizeSum = savedSizes.reduce((sum, s) => sum + s.sl, 0);

    // Trần SL theo màu ưu tiên lấy số đã đạt của khâu tiền quyết -> thực tế cắt -> phân bổ size -> dự kiến
    let prevColorQty = 0;
    if (prevStages.length > 0) {
      const prevVals = prevStages
        .map((prev) => {
          const prevEntry = findColorEntryByIdxOrName(prev.chiTietMau, mauIdx, mau.ten);
          return prevEntry ? Math.max(0, Number(prevEntry.soLuongDat) || 0) : null;
        })
        .filter((v): v is number => v !== null);
      if (prevVals.length > 0) prevColorQty = Math.min(...prevVals);
    }
    const tran =
      prevColorQty > 0
        ? prevColorQty
        : Math.max(0, Number(mau.slThucTe) || 0) || sizeSum || Math.max(0, Number(mau.slDuKien) || 0);

    const slDat = saved
      ? Math.max(0, Number(saved.soLuongDat) || 0)
      : tran > 0
        ? tran
        : sizeSum;
    const slLoi = saved
      ? Math.max(0, Number(saved.soLuongLoi) || 0)
      : Math.max(0, tran - slDat);

    return {
      mauIdx,
      mau: mau.ten || `Màu ${mauIdx + 1}`,
      maVai: mau.maVai,
      tranSL: tran > 0 ? tran : slDat,
      slDat,
      slLoi,
      sizes: savedSizes,
    };
  });
}

/**
 * Giải quyết hành động hợp lệ khi quét mã QR theo đúng vai trò & trạng thái hiện tại của khâu.
 */
export function resolveQrScanPlan(args: {
  lc: LenhCat;
  pc: CongDoanItem;
  user: AppUser | null | undefined;
  qrGcCode?: string;
}): QrScanResolution {
  const { lc, pc, user, qrGcCode } = args;
  const actorKind = detectScanActorRole(user);
  const status = (pc.trangThaiCD || "cho_giao") as TrangThaiCongDoan;
  const nextInfo = congDoanKeTiep(lc, pc);
  const defaultColors = buildDefaultStageReceiveItems(lc, pc);
  const totalTran = defaultColors.reduce((s, c) => s + c.tranSL, 0);
  const totalDat = defaultColors.reduce((s, c) => s + c.slDat, 0);
  const totalLoi = defaultColors.reduce((s, c) => s + c.slLoi, 0);

  const base = {
    actorKind,
    stageLabel: pc.tenCongDoan || pc.id,
    xuongMa: String(pc.nguoiMa || qrGcCode || ""),
    xuongTen: String(pc.nguoiTen || "Chưa gán xưởng"),
    nextStageLabel: nextInfo.label,
    totalTran,
    totalDat,
    totalLoi,
    defaultColors,
  };

  if (actorKind === "viewer") {
    return {
      ...base,
      action: "khong_co_quyen",
      allowed: false,
      reason: "Tài khoản của bạn chỉ có quyền xem, không có quyền cập nhật giao nhận gia công.",
    };
  }

  // Khóa chặt đúng tên/mã gia công phụ trách TRƯỚC khi xét trạng thái hoàn thành hay khâu tiền quyết
  if (actorKind === "partner" && !isPartnerAllowedToScanStage(user, pc, qrGcCode)) {
    const owner = resolveStageAssignedWorkshopLabel(pc, qrGcCode);
    const currentActor = user?.maNV
      ? `${user.name} (${normalizeCode(user.maNV)})`
      : user?.name || "tài khoản gia công hiện tại";
    return {
      ...base,
      xuongMa: owner.ma,
      xuongTen: owner.ten,
      blockedByOtherPartner: true,
      action: "khong_co_quyen",
      allowed: false,
      reason: `Không được phép quét phiếu của gia công khác! Phiếu lệnh ${lc.id} (${base.stageLabel}) hiện do "${owner.label}" phụ trách — tài khoản "${currentActor}" không có quyền cập nhật.`,
    };
  }

  if (status === "hoan_thanh") {
    return {
      ...base,
      action: "da_hoan_thanh",
      allowed: false,
      reason: `Khâu ${pc.tenCongDoan} đã hoàn thành${pc.ngayHoanThanh ? ` ngày ${pc.ngayHoanThanh}` : ""} (đã khóa chống cộng đúp).`,
    };
  }

  // Tuân thủ quy trình 10 bước: khâu tiền quyết phải xong trước khi hoàn tất / chuyển khâu
  if (!sanSangChoCongDoan(lc, pc)) {
    const missingPre = congDoanTienQuyet(lc, pc)
      .filter((pre) => pre.trangThaiCD !== "hoan_thanh")
      .map((pre) => pre.tenCongDoan);
    return {
      ...base,
      action: "khong_co_quyen",
      allowed: false,
      reason:
        missingPre.length > 0
          ? `Chưa mở khóa theo quy trình 10 bước: Khâu trước (${missingPre.join(", ")}) chưa hoàn thành.`
          : `Khâu ${pc.tenCongDoan} chưa đủ điều kiện thực hiện từ khâu trước.`,
    };
  }

  if (actorKind === "partner") {
    if (status === "cho_giao" || status === "chua_bat_dau") {
      return {
        ...base,
        action: "nhan_viec",
        allowed: true,
        allowDirectComplete: true,
        nextStatus: "dang_lam",
      };
    }

    // Gia công trả hàng về công ty (dang_lam / co_loi / cho_qc):
    // Quét QR tự động hoàn tất khâu này -> chuyển sang khâu tiếp theo trong quy trình 10 bước!
    return {
      ...base,
      action: "xac_nhan_nhan_hang",
      allowed: true,
      nextStatus: "hoan_thanh",
    };
  }

  // actorKind === "warehouse" (Kho / Kiểm đếm / Tổ nội bộ / Quản lý)
  return {
    ...base,
    action: "xac_nhan_nhan_hang",
    allowed: true,
    allowDirectComplete: true,
    nextStatus: "hoan_thanh",
  };
}

/**
 * Tạo payload cập nhật đồng bộ cho `capNhatCongDoan` + `addRecord` (Kiểm đếm) từ thao tác quét QR.
 */
export function buildQrStagePatchAndRecord(args: {
  lc: LenhCat;
  pc: CongDoanItem;
  user: AppUser;
  action: "nhan_viec" | "bao_giao_hang" | "xac_nhan_nhan_hang";
  colors: QrColorInputItem[];
  ghiChu?: string;
  bangChungUrl?: string;
  nowIso?: string;
}): {
  ok: boolean;
  error?: string;
  nextStatus: TrangThaiCongDoan;
  patchData: {
    trangThaiCD: TrangThaiCongDoan;
    soLuongHoanThanh?: number;
    soLuongDatCuoi?: number;
    soLuongLoi?: number;
    tongSLThucTe?: number;
    chiTietMau?: NonNullable<CongDoanItem["chiTietMau"]>;
    thanhTien?: number;
    conLai?: number;
    bangChungURLs?: string[];
    lichSuNhapSL?: {
      ngay: string;
      nguoiNhap?: string;
      soLuong: number;
      loai: "nhan_viec" | "hoan_thanh";
      ghiChu: string;
    }[];
  };
  nextDsMau?: LenhCat["dsMau"];
  kiemDemRecord?: Omit<KiemDemRecord, "createdAt" | "updatedAt" | "trangThai">;
} {
  const { lc, pc, user, action, colors, ghiChu, bangChungUrl } = args;
  const nowIso = args.nowIso || new Date().toISOString();
  const today = nowIso.slice(0, 10);

  if (action === "nhan_viec") {
    return {
      ok: true,
      nextStatus: "dang_lam",
      patchData: {
        trangThaiCD: "dang_lam",
        lichSuNhapSL: [
          {
            ngay: today,
            nguoiNhap: user.name,
            soLuong: Number(pc.soLuong) || Number(lc.tongSL) || 0,
            loai: "nhan_viec",
            ghiChu: `Quét QR nhận việc tại xưởng (${pc.nguoiTen || user.name})`,
          },
        ],
      },
    };
  }

  const nextStatus: TrangThaiCongDoan = action === "bao_giao_hang" ? "cho_qc" : "hoan_thanh";
  const entries: StageColorEntry[] = colors.map((c) => {
    const slDat = Math.max(0, Number(c.slDat) || 0);
    const tran = Math.max(0, Number(c.tranSL) || 0);
    const slLoi = Math.max(0, c.slLoi !== undefined ? Number(c.slLoi) || 0 : tran - slDat);
    return {
      pcId: pc.id,
      mauIdx: c.mauIdx,
      data: {
        mau: c.mau,
        mauIdx: c.mauIdx,
        soLuongNhan: tran > 0 ? tran : slDat + slLoi,
        soLuongDat: slDat,
        soLuongLoi: slLoi,
        sizes: c.sizes.length > 0 ? c.sizes : undefined,
      },
    };
  });

  const { lc: lcWithColors } = applyStageColorEntries(lc, entries);
  const updatedPc = (lcWithColors.phanCong || []).find((x) => x.id === pc.id) || pc;
  const transferPlan = prepareStageTransfer({
    lc: lcWithColors,
    pc: updatedPc,
    nextStatus,
    forceRecordMissingAsDefect: true,
    userName: user.name,
  });

  if (!transferPlan.ok || !transferPlan.patchData) {
    return {
      ok: false,
      error: transferPlan.error || "Không tạo được dữ liệu chuyển khâu từ QR.",
      nextStatus,
      patchData: { trangThaiCD: nextStatus },
    };
  }

  const existingEvidence = Array.isArray(pc.bangChungURLs) ? pc.bangChungURLs : [];
  const nextEvidence =
    bangChungUrl && !existingEvidence.includes(bangChungUrl)
      ? [...existingEvidence, bangChungUrl]
      : existingEvidence.length > 0
        ? existingEvidence
        : undefined;

  const totalDat = colors.reduce((s, c) => s + Math.max(0, Number(c.slDat) || 0), 0);
  const totalLoi = colors.reduce((s, c) => s + Math.max(0, Number(c.slLoi) || 0), 0);
  const stageKey = mapStageToKiemDemKey(pc, lc.loaiSP);
  const maXuong = String(pc.nguoiMa || "");
  const tenXuong = String(pc.nguoiTen || "Chưa gán xưởng");

  const kiemDemRecord: Omit<KiemDemRecord, "createdAt" | "updatedAt" | "trangThai"> = {
    id: `KD-QR-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
    lenhCatId: lc.id,
    maSP: lc.maSP || "",
    tenSP: lc.tenSP || "",
    loaiSP: String(lc.loaiSP || ""),
    congDoan: stageKey,
    maXuong,
    tenXuong,
    ngayGiaoThucTe: nowIso.slice(0, 16),
    kyDoiSoat: extractKyDoiSoat(nowIso),
    slDat: totalDat,
    slLoi: totalLoi,
    chotHoanTat: action === "xac_nhan_nhan_hang",
    lyDoChot:
      action === "xac_nhan_nhan_hang"
        ? "Kho quét QR xác nhận nhận hàng"
        : "Gia công quét QR báo giao (Chờ Kho duyệt)",
    nguoiGiao: action === "bao_giao_hang" ? user.name : tenXuong,
    maNvNhan: user.maNV || user.id || "",
    tenNvNhan: action === "xac_nhan_nhan_hang" ? user.name : `${tenXuong} (Báo QR)`,
    hinhAnhUrls: bangChungUrl ? [bangChungUrl] : [],
    chuKyNguoiGiaoUrl: "",
    chuKyNguoiNhanUrl: "",
    ghiChu:
      ghiChu?.trim() ||
      (action === "bao_giao_hang"
        ? `Gia công ${tenXuong} quét QR báo giao ${totalDat} SP${totalLoi > 0 ? `, lỗi ${totalLoi}` : ""}`
        : `Kho (${user.name}) quét QR xác nhận nhận ${totalDat} SP${totalLoi > 0 ? `, lỗi ${totalLoi}` : ""}`),
  };

  return {
    ok: true,
    nextStatus,
    nextDsMau: lcWithColors.dsMau,
    patchData: {
      trangThaiCD: nextStatus,
      soLuongHoanThanh: transferPlan.patchData.soLuongHoanThanh,
      soLuongDatCuoi: action === "xac_nhan_nhan_hang" ? transferPlan.patchData.soLuongDatCuoi : undefined,
      soLuongLoi: transferPlan.patchData.soLuongLoi,
      ...(isCuttingStage(pc) && action === "xac_nhan_nhan_hang" ? { tongSLThucTe: totalDat } : {}),
      chiTietMau: transferPlan.patchData.chiTietMau,
      ...(action === "xac_nhan_nhan_hang"
        ? {
            thanhTien: transferPlan.patchData.thanhTien,
            conLai: transferPlan.patchData.conLai,
          }
        : {}),
      ...(nextEvidence ? { bangChungURLs: nextEvidence } : {}),
      lichSuNhapSL: [
        {
          ngay: today,
          nguoiNhap: user.name,
          soLuong: totalDat,
          loai: "hoan_thanh",
          ghiChu:
            action === "bao_giao_hang"
              ? `Gia công quét QR báo giao ${totalDat} SP → Chờ Kho kiểm nhận`
              : `Kho quét QR xác nhận hoàn thành ${totalDat} SP`,
        },
      ],
    },
    kiemDemRecord,
  };
}
