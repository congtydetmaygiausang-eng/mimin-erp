import type { CongDoanItem, LenhCat, TrangThaiCongDoan } from "./data/lenh-cat-store";
import { congDoanTienQuyet, laHangBo, sanSangChoCongDoan } from "./data/cong-doan-helper";
import { resolveEffectiveStageStatus } from "./lenh-cat-complete";
import { DOI_TAC_GIA_CONG } from "./doi-tac-gia-cong";
import {
  getInTheuTarget,
  getMayComponent,
  getUiComponent,
  isInTheuStage,
  isMayStage,
  isQCStage,
  isUiStage,
} from "./production-stage-order";

export interface BoDeliveryReminderInfo {
  arrivedComponent: "ao" | "quan";
  waitingComponent: "ao" | "quan";
  arrivedLabel: string;
  waitingLabel: string;
  waitingPC: CongDoanItem;
  contractorName: string;
  contactPerson?: string;
  phone?: string;
  zaloPhoneDigits?: string;
  lastRemindedAt?: string;
  defaultMessage: string;
}

export interface InTheuScopeSummary {
  scope: "ao" | "quan" | "bo";
  badgeLabel: string;
  subHint?: string;
  tooltip: string;
}

/**
 * Tóm tắt phạm vi In/Thêu cho sản phẩm Bộ (Chỉ thêu/in Áo, Chỉ thêu/in Quần, hoặc Nguyên bộ)
 * để ở khâu In/Thêu nhận biết rõ bộ phận nào làm trước ở Tổ May (vd: Quần chuyển May quần).
 */
export function resolveInTheuScopeSummary(lc: LenhCat): InTheuScopeSummary | null {
  if (!lc || !laHangBo(lc)) return null;
  const inTheuPCs = (lc.phanCong || []).filter(isInTheuStage);
  if (inTheuPCs.length === 0) return null;

  const normalizeName = (raw?: string) =>
    (raw || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d");
  const names = inTheuPCs.map((p) => normalizeName(p.tenCongDoan || p.id));
  const hasTheu = names.some((n) => n.includes("theu"));
  const hasIn = names.some((n) => /\bin\b|intd/.test(n));
  const hasDap = names.some((n) => n.includes("dap"));

  const verb =
    hasTheu && !hasIn
      ? "thêu"
      : hasIn && !hasTheu
      ? "in"
      : hasDap && !hasIn && !hasTheu
      ? "dập"
      : "in/thêu";

  const targets = inTheuPCs.map((p) => getInTheuTarget(p));
  if (targets.every((t) => t === "ao")) {
    return {
      scope: "ao",
      badgeLabel: `Chỉ ${verb} Áo`,
      subHint: "Quần chuyển May quần",
      tooltip: `Mã Bộ này chỉ ${verb} phần Áo — phần Quần không ${verb} nên chuyển đi gia công May quần trước.`,
    };
  }
  if (targets.every((t) => t === "quan")) {
    return {
      scope: "quan",
      badgeLabel: `Chỉ ${verb} Quần`,
      subHint: "Áo chuyển May áo",
      tooltip: `Mã Bộ này chỉ ${verb} phần Quần — phần Áo không ${verb} nên chuyển đi gia công May áo trước.`,
    };
  }
  return {
    scope: "bo",
    badgeLabel: "Nguyên bộ",
    tooltip: `Mã Bộ này ${verb} cả Áo và Quần trước khi qua Tổ May.`,
  };
}

export interface BoMayBranchDetail {
  component: "ao" | "quan";
  pc: CongDoanItem;
  contractorName: string;
  ready: boolean;
  waitingPrereqLabels: string[];
  status: TrangThaiCongDoan;
}

export interface BoMayBranchesSummary {
  ao: BoMayBranchDetail;
  quan: BoMayBranchDetail;
  badgeText?: string;
  badgeTone?: "amber" | "sky" | "emerald";
}

type ContactRecord = {
  id?: string;
  ma?: string;
  maNV?: string;
  name?: string;
  hoTen?: string;
  ten?: string;
  tenDonVi?: string;
  nguoiLienHe?: string;
  sdt?: string;
  soDienThoai?: string;
  dienThoai?: string;
};

function normalizePhoneDigits(raw?: string): string | undefined {
  if (!raw) return undefined;
  const digits = String(raw).replace(/\D/g, "");
  return digits.length >= 9 ? digits : undefined;
}

function isDeliveredToQCOrDone(pc?: CongDoanItem): boolean {
  return Boolean(pc && (pc.trangThaiCD === "cho_qc" || pc.trangThaiCD === "hoan_thanh"));
}

function resolveContractorContact(
  pc: CongDoanItem,
  nhanSuList: ContactRecord[] = []
): { contractorName: string; contactPerson?: string; phone?: string } {
  const ma = (pc.nguoiMa || "").trim();
  const ten = (pc.nguoiTen || "").trim();

  const doiTac = DOI_TAC_GIA_CONG.find(
    (dt) =>
      (ma && dt.ma.toLowerCase() === ma.toLowerCase()) ||
      (ten && (dt.tenDonVi.toLowerCase() === ten.toLowerCase() || dt.tenDonVi.toLowerCase().includes(ten.toLowerCase())))
  );
  if (doiTac) {
    return {
      contractorName: doiTac.tenDonVi || ten || ma,
      contactPerson: doiTac.nguoiLienHe,
      phone: doiTac.sdt,
    };
  }

  const nv = nhanSuList.find(
    (item) =>
      (ma &&
        [item.ma, item.maNV, item.id]
          .filter(Boolean)
          .some((val) => String(val).trim().toLowerCase() === ma.toLowerCase())) ||
      (ten &&
        [item.ten, item.hoTen, item.name, item.tenDonVi]
          .filter(Boolean)
          .some((val) => String(val).trim().toLowerCase() === ten.toLowerCase()))
  );

  return {
    contractorName: nv?.tenDonVi || nv?.hoTen || nv?.ten || nv?.name || ten || ma || "Chưa phân công",
    contactPerson: nv?.nguoiLienHe || nv?.hoTen || nv?.ten || nv?.name,
    phone: nv?.sdt || nv?.soDienThoai || nv?.dienThoai,
  };
}

/**
 * Kiểm tra trạng thái giao nhận từng vế (Áo / Quần) của đơn hàng Bộ.
 * Trả về thông tin nhắc gia công khi 1 vế đã giao tới công ty (VD: Áo thêu xong hoặc May áo xong về QC)
 * nhưng vế còn lại (VD: Quần may gia công ngoài) vẫn chưa giao về.
 */
export function analyzeBoDeliveryStatus(
  lc: LenhCat,
  nhanSuList: ContactRecord[] = []
): BoDeliveryReminderInfo | null {
  if (!lc || lc.daAn || lc.trangThai === "HoanThanh" || lc.trangThai === "Nhap") return null;
  if (!laHangBo(lc)) return null;

  const phanCong = lc.phanCong || [];
  const inTheuPCs = phanCong.filter(isInTheuStage);
  const mayAoPC = phanCong.find((p) => isMayStage(p) && getMayComponent(p) === "ao");
  const mayQuanPC = phanCong.find((p) => isMayStage(p) && getMayComponent(p) === "quan");

  const inTheuAoPC = inTheuPCs.find((p) => getInTheuTarget(p) === "ao");
  const inTheuQuanPC = inTheuPCs.find((p) => getInTheuTarget(p) === "quan");

  const aoArrived =
    isDeliveredToQCOrDone(mayAoPC) || Boolean(inTheuAoPC && inTheuAoPC.trangThaiCD === "hoan_thanh");
  const quanArrived =
    isDeliveredToQCOrDone(mayQuanPC) || Boolean(inTheuQuanPC && inTheuQuanPC.trangThaiCD === "hoan_thanh");

  let arrivedComponent: "ao" | "quan" | null = null;
  let waitingComponent: "ao" | "quan" | null = null;
  let arrivedLabel = "";
  let waitingLabel = "";
  let waitingPC: CongDoanItem | undefined;

  if (aoArrived && !quanArrived) {
    waitingPC =
      inTheuQuanPC && inTheuQuanPC.trangThaiCD !== "hoan_thanh" ? inTheuQuanPC : mayQuanPC;
    if (!waitingPC || isDeliveredToQCOrDone(waitingPC)) return null;

    arrivedComponent = "ao";
    waitingComponent = "quan";
    arrivedLabel = isDeliveredToQCOrDone(mayAoPC)
      ? "Áo đã may xong / giao tới QC"
      : "Áo đã thêu xong / giao về công ty";
    waitingLabel =
      waitingPC.id === inTheuQuanPC?.id
        ? "Quần đang In/Thêu chưa giao về"
        : "Quần đang may gia công chưa giao tới";
  } else if (quanArrived && !aoArrived) {
    waitingPC =
      inTheuAoPC && inTheuAoPC.trangThaiCD !== "hoan_thanh" ? inTheuAoPC : mayAoPC;
    if (!waitingPC || isDeliveredToQCOrDone(waitingPC)) return null;

    arrivedComponent = "quan";
    waitingComponent = "ao";
    arrivedLabel = isDeliveredToQCOrDone(mayQuanPC)
      ? "Quần đã may xong / giao tới QC"
      : "Quần đã thêu xong / giao về công ty";
    waitingLabel =
      waitingPC.id === inTheuAoPC?.id
        ? "Áo đang In/Thêu chưa giao về"
        : "Áo đang may gia công chưa giao tới";
  } else {
    return null;
  }

  const contact = resolveContractorContact(waitingPC, nhanSuList);
  const slCho = waitingPC.soLuong || lc.tongSLThucTe || lc.tongSL || 0;
  const boPhan = waitingComponent === "quan" ? "Quần" : "Áo";
  const hanGiaoText = lc.hanHoanThanh ? `, hạn giao ${lc.hanHoanThanh}` : "";
  const greetingName = contact.contactPerson || contact.contractorName;
  const defaultMessage = `Chào anh/chị (${greetingName}), bên Mimin ERP hỏi tiến độ lệnh ${lc.id} (${lc.maSP || ""} - ${lc.tenSP || ""}), phần ${boPhan} (${slCho.toLocaleString("vi-VN")} SP${hanGiaoText}) bên xưởng đã làm xong chưa để bên em gom đủ bộ ạ.`;

  return {
    arrivedComponent,
    waitingComponent,
    arrivedLabel,
    waitingLabel,
    waitingPC,
    contractorName: contact.contractorName,
    contactPerson: contact.contactPerson,
    phone: contact.phone,
    zaloPhoneDigits: normalizePhoneDigits(contact.phone),
    lastRemindedAt: (waitingPC as CongDoanItem & { ngayNhacGiaCong?: string }).ngayNhacGiaCong,
    defaultMessage,
  };
}

/**
 * Tách trạng thái rõ ràng 2 nhánh May Áo & May Quần cho đơn Hàng Bộ ở Tổ May.
 * Giúp hiển thị chính xác vì sao mới mở nhánh Quần (hoặc Áo) khi khâu In/Thêu Áo/Quần chưa xong.
 */
export function summarizeBoMayBranches(
  lc: LenhCat,
  nhanSuList: ContactRecord[] = []
): BoMayBranchesSummary | null {
  if (!lc || !laHangBo(lc)) return null;
  const mayPCs = (lc.phanCong || []).filter(isMayStage);
  const mayAoPC = mayPCs.find((p) => getMayComponent(p) === "ao");
  const mayQuanPC = mayPCs.find((p) => getMayComponent(p) === "quan");
  if (!mayAoPC || !mayQuanPC) return null;

  const buildBranch = (component: "ao" | "quan", pc: CongDoanItem): BoMayBranchDetail => {
    const ready = lc.trangThai === "HoanThanh" || sanSangChoCongDoan(lc, pc);
    const waitingPrereqLabels = ready
      ? []
      : congDoanTienQuyet(lc, pc)
          .filter((req) => req?.trangThaiCD !== "hoan_thanh")
          .map((req) => (req.tenCongDoan || req.id || "Khâu trước").trim());
    const contact = resolveContractorContact(pc, nhanSuList);
    return {
      component,
      pc,
      contractorName: pc.nguoiTen?.trim() || contact.contractorName,
      ready,
      waitingPrereqLabels,
      status: resolveEffectiveStageStatus(lc, pc),
    };
  };

  const ao = buildBranch("ao", mayAoPC);
  const quan = buildBranch("quan", mayQuanPC);

  let badgeText: string | undefined;
  let badgeTone: "amber" | "sky" | "emerald" | undefined;

  const aoDelivered = ao.status === "cho_qc" || ao.status === "hoan_thanh";
  const quanDelivered = quan.status === "cho_qc" || quan.status === "hoan_thanh";

  if (!ao.ready && quan.ready) {
    const prereqText = ao.waitingPrereqLabels.join(" / ") || "In/Thêu Áo";
    badgeText = quanDelivered
      ? `Quần đã giao · Áo đang ${prereqText}`
      : `Quần may trước · Áo đang ${prereqText}`;
    badgeTone = "amber";
  } else if (!quan.ready && ao.ready) {
    const prereqText = quan.waitingPrereqLabels.join(" / ") || "In/Thêu Quần";
    badgeText = aoDelivered
      ? `Áo đã giao · Quần đang ${prereqText}`
      : `Áo may trước · Quần đang ${prereqText}`;
    badgeTone = "amber";
  } else if (quanDelivered && !aoDelivered) {
    badgeText = "Quần đã giao · Chờ Áo";
    badgeTone = "sky";
  } else if (aoDelivered && !quanDelivered) {
    badgeText = "Áo đã giao · Chờ Quần";
    badgeTone = "sky";
  }

  return { ao, quan, badgeText, badgeTone };
}

export interface BoOutsourceReminderOption {
  component: "ao" | "quan";
  label: string;
  pc: CongDoanItem;
  contractorName: string;
  contactPerson?: string;
  phone?: string;
  zaloPhoneDigits?: string;
  status: TrangThaiCongDoan;
  ready: boolean;
  lastRemindedAt?: string;
  defaultMessage: string;
}

/**
 * Danh sách tùy chọn nhắc nhở tiến độ gia công May Áo & May Quần cho đơn Hàng Bộ.
 * Hiển thị khi đơn Hàng Bộ còn ít nhất 1 vế chưa hoàn thành tại Tổ May/QC.
 */
export function resolveBoOutsourceReminderOptions(
  lc: LenhCat,
  nhanSuList: ContactRecord[] = []
): BoOutsourceReminderOption[] {
  if (!lc || lc.daAn || lc.trangThai === "HoanThanh" || lc.trangThai === "Nhap") return [];
  if (!laHangBo(lc)) return [];

  const summary = summarizeBoMayBranches(lc, nhanSuList);
  if (!summary) return [];

  const branches = [summary.ao, summary.quan];
  const anyUnfinished = branches.some((b) => b.status !== "hoan_thanh");
  if (!anyUnfinished) return [];

  return branches.map((branch) => {
    const contact = resolveContractorContact(branch.pc, nhanSuList);
    const boPhanText = branch.component === "ao" ? "May Áo" : "May Quần";
    const slCho = branch.pc.soLuong || lc.tongSLThucTe || lc.tongSL || 0;
    const hanGiaoText = lc.hanHoanThanh ? `, hạn giao ${lc.hanHoanThanh}` : "";
    const greetingName = contact.contactPerson || contact.contractorName;
    return {
      component: branch.component,
      label: `Gia công ${boPhanText}`,
      pc: branch.pc,
      contractorName: branch.contractorName || contact.contractorName,
      contactPerson: contact.contactPerson,
      phone: contact.phone,
      zaloPhoneDigits: normalizePhoneDigits(contact.phone),
      status: branch.status,
      ready: branch.ready,
      lastRemindedAt: (branch.pc as CongDoanItem & { ngayNhacGiaCong?: string }).ngayNhacGiaCong,
      defaultMessage: `Chào anh/chị (${greetingName}), bên Mimin ERP hỏi tiến độ lệnh ${lc.id} (${lc.maSP || ""} - ${lc.tenSP || ""}), phần ${boPhanText} (${slCho.toLocaleString("vi-VN")} SP${hanGiaoText}) bên xưởng làm tới đâu rồi ạ?`,
    };
  });
}

export interface BoQcBranchDetail extends BoMayBranchDetail {
  arrived: boolean;
  checked: boolean;
  waitingCheck: boolean;
  qcLabel: string;
}

export interface BoQcBranchesSummary {
  ao: BoQcBranchDetail;
  quan: BoQcBranchDetail;
  bothDelivered: boolean;
  allChecked: boolean;
}

/**
 * Tóm tắt tình trạng đã về QC / chưa về QC / đã kiểm Đạt của 2 vế Áo & Quần ở tab QC.
 * Cho phép QC kiểm tra trước vế đã về (VD: Quần) và báo rõ vế còn lại chưa về QC.
 */
export function summarizeBoQcBranches(
  lc: LenhCat,
  nhanSuList: ContactRecord[] = []
): BoQcBranchesSummary | null {
  const maySummary = summarizeBoMayBranches(lc, nhanSuList);
  if (!maySummary) return null;

  const toQcDetail = (b: BoMayBranchDetail): BoQcBranchDetail => {
    const arrived = b.status === "cho_qc" || b.status === "co_loi" || b.status === "hoan_thanh";
    const checked = b.status === "hoan_thanh";
    const waitingCheck = b.status === "cho_qc" || b.status === "co_loi";
    const qcLabel = checked
      ? "Đã kiểm Đạt"
      : b.status === "co_loi"
      ? "Đang sửa lỗi"
      : b.status === "cho_qc"
      ? "Đã về QC"
      : b.ready
      ? "Chưa về (Đang may)"
      : `Chưa về (${b.waitingPrereqLabels.join(" / ") || "Đang In/Thêu"})`;
    return {
      ...b,
      arrived,
      checked,
      waitingCheck,
      qcLabel,
    };
  };

  const ao = toQcDetail(maySummary.ao);
  const quan = toQcDetail(maySummary.quan);
  return {
    ao,
    quan,
    bothDelivered: ao.arrived && quan.arrived,
    allChecked: ao.checked && quan.checked,
  };
}

export interface BoComponentTableCardItem {
  component: "quan" | "ao";
  componentLabel: "QUẦN" | "ÁO";
  stageTitle: string;
  contractorName: string;
  slDat: number;
  slLoi: number;
  statusText: string;
  tone: "emerald" | "sky" | "amber" | "rose" | "slate";
  waitingNote?: string;
}

const MAY_STATUS_LABELS: Record<TrangThaiCongDoan, string> = {
  cho_giao: "Chờ giao",
  dang_lam: "Đang làm",
  cho_qc: "Chờ QC duyệt",
  hoan_thanh: "Hoàn thành",
  co_loi: "Có lỗi",
  chua_bat_dau: "Chờ giao",
};

/**
 * Tách công đoạn Ủi cho đơn Hàng Bộ (`Bộ Trụ` / `Bộ Tròn`) thành 2 nhánh `Ủi áo` (`ui_ao`)
 * và `Ủi quần` (`ui_quan`), tương thích ngược cả các lệnh cũ trên DB vốn chỉ có 1 item `ui`.
 */
export function expandBoUiStages(lc: LenhCat): {
  uiAo: CongDoanItem;
  uiQuan: CongDoanItem;
  usedVirtualSplit: boolean;
} | null {
  if (!lc || !laHangBo(lc)) return null;
  const uiStages = (lc.phanCong || []).filter((p) => isUiStage(p));
  if (uiStages.length === 0) return null;

  const existingAo = uiStages.find((p) => getUiComponent(p) === "ao");
  const existingQuan = uiStages.find((p) => getUiComponent(p) === "quan");
  if (existingAo && existingQuan) {
    return { uiAo: existingAo, uiQuan: existingQuan, usedVirtualSplit: false };
  }

  const baseUi = uiStages[0];
  const basePrice = Number(baseUi.donGia) || 0;
  const aoPrice = Math.round(basePrice / 2);
  const quanPrice = basePrice - aoPrice;
  const baseQty = Number(baseUi.soLuong) || Number(lc.tongSLThucTe) || Number(lc.tongSL) || 0;
  const baseStatus = baseUi.trangThaiCD || "cho_giao";

  const makeBranch = (id: "ui_ao" | "ui_quan", tenCongDoan: string, donGia: number): CongDoanItem => ({
    ...baseUi,
    id,
    tenCongDoan,
    nguoiMa: baseUi.nguoiMa || "TO_UI",
    nguoiTen: baseUi.nguoiTen || "Tổ Ủi",
    loaiNguoi: baseUi.loaiNguoi || "noi_bo",
    donGia,
    soLuong: baseQty,
    trangThaiCD: baseStatus,
    chiTietMau: baseStatus === "hoan_thanh" ? (baseUi.chiTietMau || []) : [],
    soLuongHoanThanh: baseStatus === "hoan_thanh" ? baseUi.soLuongHoanThanh : 0,
    soLuongDatCuoi: baseStatus === "hoan_thanh" ? baseUi.soLuongDatCuoi : undefined,
    soLuongLoi: baseStatus === "hoan_thanh" ? baseUi.soLuongLoi : 0,
    thanhTien: 0,
    conLai: 0,
  });

  const uiAo = existingAo || makeBranch("ui_ao", "Ủi áo", aoPrice);
  const uiQuan = existingQuan || makeBranch("ui_quan", "Ủi quần", quanPrice);
  return { uiAo, uiQuan, usedVirtualSplit: !(existingAo && existingQuan) };
}

/**
 * Chuẩn hóa `lc.phanCong` cho Hàng Bộ trước khi lưu ở Tổ Ủi / chuyển từ QC sang Tổ Ủi:
 * thay thế 1 công đoạn `ui` gộp (chưa hoàn thành) bằng cặp `[ui_ao, ui_quan]`.
 */
export function normalizeBoUiPhanCong(lc: LenhCat): LenhCat {
  if (!lc || !laHangBo(lc)) return lc;
  const expanded = expandBoUiStages(lc);
  if (!expanded || !expanded.usedVirtualSplit) return lc;

  const list = lc.phanCong || [];
  const uiIndices = list
    .map((p, idx) => ({ p, idx }))
    .filter(({ p }) => isUiStage(p));
  if (uiIndices.length === 0) return lc;
  if (uiIndices.every(({ p }) => p.trangThaiCD === "hoan_thanh")) return lc;

  const firstIdx = uiIndices[0].idx;
  const nextPhanCong: CongDoanItem[] = [];
  list.forEach((p, idx) => {
    if (idx === firstIdx) {
      nextPhanCong.push(expanded.uiAo, expanded.uiQuan);
    } else if (!isUiStage(p)) {
      nextPhanCong.push(p);
    }
  });

  return { ...lc, phanCong: nextPhanCong };
}

export interface BoUiBranchDetail {
  component: "ao" | "quan";
  pc: CongDoanItem;
  contractorName: string;
  status: TrangThaiCongDoan;
  ready: boolean;
  waitingPrereqLabels: string[];
  usedVirtualSplit: boolean;
}

export interface BoUiBranchesSummary {
  ao: BoUiBranchDetail;
  quan: BoUiBranchDetail;
  usedVirtualSplit: boolean;
}

/** Tóm tắt tình trạng 2 vế Ủi áo & Ủi quần cho đơn Hàng Bộ tại Tổ Ủi. */
export function summarizeBoUiBranches(
  lc: LenhCat,
  nhanSuList: ContactRecord[] = []
): BoUiBranchesSummary | null {
  const expanded = expandBoUiStages(lc);
  if (!expanded) return null;

  const { uiAo, uiQuan, usedVirtualSplit } = expanded;
  const buildBranch = (component: "ao" | "quan", pc: CongDoanItem): BoUiBranchDetail => {
    const prereqs = congDoanTienQuyet(lc, pc);
    const waitingPrereqs = prereqs.filter((p) => p.trangThaiCD !== "hoan_thanh");
    const ready = waitingPrereqs.length === 0;
    const contractorName =
      resolveContractorContact(pc, nhanSuList).contractorName || pc.nguoiTen || "Tổ Ủi";
    const status = resolveEffectiveStageStatus(lc, pc);
    return {
      component,
      pc,
      contractorName,
      status,
      ready,
      waitingPrereqLabels: waitingPrereqs.map((p) => p.tenCongDoan || p.id),
      usedVirtualSplit,
    };
  };

  return {
    ao: buildBranch("ao", uiAo),
    quan: buildBranch("quan", uiQuan),
    usedVirtualSplit,
  };
}

/**
 * Tách dữ liệu hiển thị 2 thẻ card độc lập (Thẻ QUẦN & Thẻ ÁO) cho đơn Bộ Trụ / Bộ Tròn
 * tại Tổ May, QC và Tổ Ủi — mỗi thẻ có SL Đạt, Lỗi/Hụt, Xưởng phụ trách và Trạng thái riêng,
 * giúp nhận biết rõ ràng mà không phụ thuộc icon quần/áo nhỏ.
 */
export function buildBoComponentTableCards(params: {
  lc: LenhCat;
  stage: string;
  nhanSuList?: ContactRecord[];
}): [BoComponentTableCardItem, BoComponentTableCardItem] | null {
  const { lc, stage, nhanSuList = [] } = params;
  if (!lc || (stage !== "may" && stage !== "qc" && stage !== "ui")) return null;

  if (stage === "ui") {
    const uiSummary = summarizeBoUiBranches(lc, nhanSuList);
    if (!uiSummary) return null;

    const mapUiBranch = (b: BoUiBranchDetail): BoComponentTableCardItem => {
      const prereqLabel = b.waitingPrereqLabels.join(" / ") || "QC";
      const statusText = !b.ready
        ? `Chờ ${prereqLabel}`
        : b.status === "hoan_thanh"
        ? "Hoàn thành"
        : b.status === "co_loi"
        ? "Có lỗi"
        : b.status === "dang_lam"
        ? "Đang ủi"
        : "Chờ nhận";
      const tone: BoComponentTableCardItem["tone"] = !b.ready
        ? "amber"
        : b.status === "hoan_thanh"
        ? "emerald"
        : b.status === "co_loi"
        ? "rose"
        : b.status === "dang_lam"
        ? "amber"
        : "slate";

      return {
        component: b.component,
        componentLabel: b.component === "quan" ? "QUẦN" : "ÁO",
        stageTitle: b.pc.tenCongDoan || (b.component === "quan" ? "Ủi quần" : "Ủi áo"),
        contractorName: b.contractorName,
        slDat: Number(b.pc.soLuongHoanThanh) || 0,
        slLoi: Number(b.pc.soLuongLoi) || 0,
        statusText,
        tone,
        waitingNote: !b.ready ? `Chờ xong ${prereqLabel} mới giao ủi` : undefined,
      };
    };

    return [mapUiBranch(uiSummary.quan), mapUiBranch(uiSummary.ao)];
  }

  if (stage === "qc") {
    const qcSummary = summarizeBoQcBranches(lc, nhanSuList);
    if (!qcSummary) return null;
    const qcPC = (lc.phanCong || []).find((p) => isQCStage(p));
    const qcDoneAll = lc.trangThai === "HoanThanh" || qcPC?.trangThaiCD === "hoan_thanh";

    const mapQcBranch = (b: BoQcBranchDetail): BoComponentTableCardItem => {
      const mayDat = Number(b.pc.soLuongHoanThanh) || 0;
      const mayLoi = Number(b.pc.soLuongLoi) || 0;
      const slDat = b.arrived || qcDoneAll ? (mayDat > 0 ? mayDat : Number(b.pc.soLuong) || 0) : 0;
      const slLoi = b.arrived || qcDoneAll ? mayLoi : 0;
      const tone: BoComponentTableCardItem["tone"] = b.checked
        ? "emerald"
        : b.status === "co_loi"
        ? "rose"
        : b.arrived
        ? "sky"
        : "amber";

      return {
        component: b.component,
        componentLabel: b.component === "quan" ? "QUẦN" : "ÁO",
        stageTitle: b.pc.tenCongDoan || (b.component === "quan" ? "May quần" : "May áo"),
        contractorName: b.contractorName,
        slDat,
        slLoi,
        statusText: b.qcLabel,
        tone,
        waitingNote: b.waitingCheck && !qcSummary.bothDelivered ? "Có thể kiểm trước" : undefined,
      };
    };

    return [mapQcBranch(qcSummary.quan), mapQcBranch(qcSummary.ao)];
  }

  const maySummary = summarizeBoMayBranches(lc, nhanSuList);
  if (!maySummary) return null;

  const mapMayBranch = (b: BoMayBranchDetail): BoComponentTableCardItem => {
    const prereqLabel = b.waitingPrereqLabels.join(" / ") || "In/Thêu";
    const statusText = !b.ready
      ? `Đang ${prereqLabel}`
      : MAY_STATUS_LABELS[b.status] || String(b.status);
    const tone: BoComponentTableCardItem["tone"] = !b.ready
      ? "amber"
      : b.status === "hoan_thanh"
      ? "emerald"
      : b.status === "co_loi"
      ? "rose"
      : b.status === "cho_qc"
      ? "sky"
      : b.status === "dang_lam"
      ? "amber"
      : "slate";

    return {
      component: b.component,
      componentLabel: b.component === "quan" ? "QUẦN" : "ÁO",
      stageTitle: b.pc.tenCongDoan || (b.component === "quan" ? "May quần" : "May áo"),
      contractorName: b.contractorName,
      slDat: Number(b.pc.soLuongHoanThanh) || 0,
      slLoi: Number(b.pc.soLuongLoi) || 0,
      statusText,
      tone,
      waitingNote: !b.ready ? `Chờ xong ${prereqLabel} mới giao may` : undefined,
    };
  };

  return [mapMayBranch(maySummary.quan), mapMayBranch(maySummary.ao)];
}
