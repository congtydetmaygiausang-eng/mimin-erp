import { calculateLenhCatCogsSummary } from "../../kho-phu-lieu/bom-stats-utils";
import { isInternalTeamCode, shouldSyncPhanCongToLedger } from "../../../../lib/data/phan-cong-filter";

export interface LenhCatCongDoanInput {
  id: string;
  tenCongDoan?: string;
  loaiNguoi?: string;
  nguoiMa?: string;
  nguoiTen?: string;
  nguoiSdt?: string;
  donGia?: number;
  soLuong?: number;
  daThanhToan?: number;
  soLuongHoanThanh?: number;
  soLuongDatCuoi?: number;
  trangThaiCD?: string;
}

export interface LenhCatSummaryInput {
  id: string;
  loaiSP?: string;
  tenSP?: string;
  tongSL?: number;
  tongSLThucTe?: number;
  tongSLThucTeAo?: number;
  tongSLThucTeQuan?: number;
  phuTrachSX?: string;
  dsMau?: Array<{
    maVai?: string;
    slDuKien?: number;
    dinhMuc?: number;
    donGiaVai?: number;
    maVaiQuan?: string;
    dinhMucQuan?: number;
    donGiaVaiQuan?: number;
  }>;
  dsPhuLieu?: Array<{
    soLuong?: number;
    donGia?: number;
    apDungCho?: "ao" | "quan" | "chung";
  }>;
  phanCong?: LenhCatCongDoanInput[];
  chiPhiCoDinh?: Record<string, number>;
  bangCOGS?: {
    tongTienVai?: number;
    tongTienPhuLieu?: number;
    giaCong1SP?: number;
    tongChiPhiCoDinh?: number;
    giaVonBinhQuan?: number;
    giaVon1SP?: number;
    tongGiaVon?: number;
  };
}

export interface CongNoLedgerInput {
  id: string;
  congDoan?: string;
  nguoiPhuTrach?: {
    loai?: string;
    ma?: string;
    ten?: string;
  };
  donGiaGiao?: number;
  soLuongGiao?: number;
  daThanhToan?: number;
  trangThai?: string;
}

export interface LenhCatCostBreakdownItem {
  key: "vai" | "phuLieu" | "giaCong" | "coDinh";
  label: string;
  total: number;
  perUnit: number;
  pct: number;
}

export interface LenhCatCostSummaryResult {
  soLuongKeHoach: number;
  soLuongThucTe: number;
  soLuongTinh: number;
  tongGiaVon: number;
  giaVon1SP: number;
  tongTienVai: number;
  tongTienPhuLieu: number;
  tongGiaCong: number;
  tongChiPhiCoDinh: number;
  vai1SP: number;
  phuLieu1SP: number;
  giaCong1SP: number;
  coDinh1SP: number;
  hasData: boolean;
  items: LenhCatCostBreakdownItem[];
}

export interface LenhCatOwnerItem {
  id: string;
  tenCongDoan: string;
  nguoiMa: string;
  nguoiTen: string;
  displayName: string;
  avatar?: string;
  phone: string;
  isUnassigned: boolean;
  isInternalTeam: boolean;
  isExternalPartner: boolean;
  trangThaiCD: string;
  soLuong: number;
  donGia: number;
}

export interface LenhCatOwnersSummaryResult {
  leadCode: string;
  leadName: string;
  leadPhone: string;
  leadAvatar?: string;
  assignedCount: number;
  totalStages: number;
  uniqueOwners: number;
  owners: LenhCatOwnerItem[];
}

export type DebtRowStatusType = "da_thanh_toan" | "da_vao_so" | "chua_chot" | "noi_bo";

export interface LenhCatDebtRow {
  id: string;
  tenCongDoan: string;
  nguoiTen: string;
  nguoiMa: string;
  isInternalTeam: boolean;
  needsLedgerSync: boolean;
  soLuong: number;
  donGia: number;
  thanhTien: number;
  daThanhToan: number;
  conLai: number;
  statusLabel: string;
  statusType: DebtRowStatusType;
  fromExtraLedger?: boolean;
}

export interface LenhCatDebtSummaryResult {
  tongTienCong: number;
  tongDaThanhToan: number;
  tongConNo: number;
  tongGiaCongNgoai: number;
  tongNoiBo: number;
  soCongDoan: number;
  soCongDoanCanVaoSo: number;
  soCongDoanDaVaoSo: number;
  rows: LenhCatDebtRow[];
}

export function normalizeOwnerCode(value?: string | null): string {
  const raw = String(value || "").trim().toUpperCase();
  if (!raw) return "";
  const match = raw.match(/^([^0-9]+)0*([0-9]+)$/);
  return match ? `${match[1]}${Number(match[2])}` : raw;
}

export function normalizeVietnamesePhone(value?: string | null): string {
  const digits = String(value || "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("84") && digits.length >= 10) return `0${digits.slice(2)}`;
  return digits.startsWith("0") ? digits : `0${digits}`;
}

export function computeLenhCatCostSummary(
  lc: LenhCatSummaryInput,
  khoVaiList: Array<{ maVT?: string; donGia?: number }> = []
): LenhCatCostSummaryResult {
  const dsMau = Array.isArray(lc.dsMau) ? lc.dsMau : [];
  const dsPhuLieu = Array.isArray(lc.dsPhuLieu) ? lc.dsPhuLieu : [];
  const phanCong = Array.isArray(lc.phanCong) ? lc.phanCong : [];
  const chiPhiCoDinh = lc.chiPhiCoDinh && typeof lc.chiPhiCoDinh === "object" ? lc.chiPhiCoDinh : {};

  const soLuongColors = dsMau.reduce((sum, m) => sum + (Number(m.slDuKien) || 0), 0);
  const soLuongKeHoach = soLuongColors > 0 ? soLuongColors : Math.max(0, Number(lc.tongSL) || 0);
  const soLuongThucTe = Math.max(0, Number(lc.tongSLThucTe) || 0);
  const soLuongTinh = Math.max(1, soLuongKeHoach);

  const live = calculateLenhCatCogsSummary({
    loaiSP: lc.loaiSP,
    tongSL: soLuongKeHoach,
    dsMau,
    dsPhuLieu,
    visiblePhanCong: phanCong,
    chiPhiCoDinh,
    khoVaiList,
  });

  const saved = lc.bangCOGS;
  const hasSaved = Boolean(saved);
  const hasLiveInputs =
    dsMau.length > 0 || dsPhuLieu.length > 0 || phanCong.length > 0 || Object.keys(chiPhiCoDinh).length > 0;

  // Ưu tiên tính trực tiếp từ cấu hình hiện tại (khi có dữ liệu), fallback về bangCOGS đã lưu
  const rawTienVai = live.tongTienVai > 0 ? live.tongTienVai : (saved?.tongTienVai || 0);
  const rawTienPhuLieu =
    dsPhuLieu.length > 0 && live.tongTienPhuLieu > 0 ? live.tongTienPhuLieu : (saved?.tongTienPhuLieu || live.tongTienPhuLieu || 0);
  const rawGiaCong1SP =
    phanCong.some((pc) => (Number(pc?.donGia) || 0) > 0) ? live.giaCong1SP : (saved?.giaCong1SP || live.giaCong1SP || 0);
  const rawCoDinh1SP =
    Object.values(chiPhiCoDinh).some((v) => (Number(v) || 0) > 0)
      ? live.tongChiPhiCoDinh
      : (saved?.tongChiPhiCoDinh || live.tongChiPhiCoDinh || 0);

  const tongTienVai = Math.round(rawTienVai);
  const tongTienPhuLieu = Math.round(rawTienPhuLieu);
  // BUG FIX: tongChiPhiCoDinh trong BangCOGS là định mức cố định / 1 SP -> phải nhân soLuongTinh để ra tổng cố định cả lệnh
  const tongGiaCong = Math.round(rawGiaCong1SP * soLuongTinh);
  const tongChiPhiCoDinh = Math.round(rawCoDinh1SP * soLuongTinh);

  const sum4Blocks = tongTienVai + tongTienPhuLieu + tongGiaCong + tongChiPhiCoDinh;
  const fallbackSavedTotal = Math.round(
    saved?.tongGiaVon ?? ((saved?.giaVon1SP ?? saved?.giaVonBinhQuan ?? 0) * soLuongTinh)
  );
  const tongGiaVon = sum4Blocks > 0 ? sum4Blocks : fallbackSavedTotal;
  const giaVon1SP = Math.round(tongGiaVon / soLuongTinh);

  const vai1SP = Math.round(tongTienVai / soLuongTinh);
  const phuLieu1SP = Math.round(tongTienPhuLieu / soLuongTinh);
  const giaCong1SP = Math.round(rawGiaCong1SP);
  const coDinh1SP = Math.round(rawCoDinh1SP);

  const pct = (part: number) => (tongGiaVon > 0 ? Math.round((part / tongGiaVon) * 1000) / 10 : 0);

  return {
    soLuongKeHoach,
    soLuongThucTe,
    soLuongTinh,
    tongGiaVon,
    giaVon1SP,
    tongTienVai,
    tongTienPhuLieu,
    tongGiaCong,
    tongChiPhiCoDinh,
    vai1SP,
    phuLieu1SP,
    giaCong1SP,
    coDinh1SP,
    hasData: hasSaved || (hasLiveInputs && tongGiaVon > 0),
    items: [
      { key: "vai", label: "Chi phí vải", total: tongTienVai, perUnit: vai1SP, pct: pct(tongTienVai) },
      { key: "phuLieu", label: "Chi phí phụ liệu", total: tongTienPhuLieu, perUnit: phuLieu1SP, pct: pct(tongTienPhuLieu) },
      { key: "giaCong", label: "Chi phí gia công", total: tongGiaCong, perUnit: giaCong1SP, pct: pct(tongGiaCong) },
      { key: "coDinh", label: "Chi phí cố định", total: tongChiPhiCoDinh, perUnit: coDinh1SP, pct: pct(tongChiPhiCoDinh) },
    ],
  };
}

export function computeLenhCatOwnersSummary(
  lc: LenhCatSummaryInput,
  nhanSuList: Array<{ maNV?: string; hoTen?: string; sdt?: string; avatar?: string }> = [],
  doiTacList: Array<{ ma?: string; tenDonVi?: string; sdt?: string }> = []
): LenhCatOwnersSummaryResult {
  const phanCong = Array.isArray(lc.phanCong) ? lc.phanCong : [];
  const defaultQty = lc.tongSLThucTe || lc.tongSL || 0;

  const findEmployee = (codeRaw?: string, nameRaw?: string) => {
    const code = normalizeOwnerCode(codeRaw);
    if (code) {
      const byCode = nhanSuList.find((r) => normalizeOwnerCode(r.maNV) === code);
      if (byCode) return byCode;
    }
    const name = String(nameRaw || "").trim().toLowerCase();
    if (name) {
      return nhanSuList.find((r) => String(r.hoTen || "").trim().toLowerCase() === name);
    }
    return undefined;
  };

  const findPartner = (codeRaw?: string, nameRaw?: string) => {
    const code = normalizeOwnerCode(codeRaw);
    if (code) {
      const byCode = doiTacList.find((r) => normalizeOwnerCode(r.ma) === code);
      if (byCode) return byCode;
    }
    const name = String(nameRaw || "").trim().toLowerCase();
    if (name) {
      return doiTacList.find((r) => String(r.tenDonVi || "").trim().toLowerCase() === name);
    }
    return undefined;
  };

  const leadCode = String(lc.phuTrachSX || "").trim();
  const leadEmp = leadCode ? findEmployee(leadCode, leadCode) : undefined;
  const leadName = leadEmp?.hoTen || leadCode || "";
  const leadPhone = normalizeVietnamesePhone(leadEmp?.sdt);

  const owners: LenhCatOwnerItem[] = phanCong.map((item) => {
    const emp = findEmployee(item.nguoiMa, item.nguoiTen);
    const partner = findPartner(item.nguoiMa, item.nguoiTen);
    const nguoiMa = String(item.nguoiMa || emp?.maNV || partner?.ma || "").trim();
    const nguoiTen = String(item.nguoiTen || emp?.hoTen || partner?.tenDonVi || "").trim();
    const isUnassigned = !nguoiMa && !nguoiTen;
    const isInternalTeam =
      !isUnassigned && item.loaiNguoi !== "xuong_ngoai" && isInternalTeamCode(nguoiMa) && !partner;
    const isExternalPartner =
      !isUnassigned &&
      !isInternalTeam &&
      (item.loaiNguoi === "xuong_ngoai" ||
        Boolean(partner) ||
        nguoiMa.toUpperCase().startsWith("GC") ||
        nguoiMa.toUpperCase().startsWith("DT"));

    const phone = normalizeVietnamesePhone(item.nguoiSdt || emp?.sdt || partner?.sdt);

    const stageQty =
      item.soLuongDatCuoi ??
      item.soLuongHoanThanh ??
      (item.soLuong && item.soLuong > 0 ? item.soLuong : defaultQty);

    return {
      id: item.id,
      tenCongDoan: item.tenCongDoan || "Công đoạn",
      nguoiMa,
      nguoiTen,
      displayName: nguoiTen || "Chưa giao người phụ trách",
      avatar: emp?.avatar,
      phone,
      isUnassigned,
      isInternalTeam,
      isExternalPartner,
      trangThaiCD: String(item.trangThaiCD || "cho_giao"),
      soLuong: stageQty,
      donGia: Number(item.donGia) || 0,
    };
  });

  const assignedOwners = owners.filter((o) => !o.isUnassigned);
  const uniqueOwners = new Set(
    assignedOwners.map((o) => normalizeOwnerCode(o.nguoiMa) || o.nguoiTen.toLowerCase())
  ).size;

  return {
    leadCode,
    leadName,
    leadPhone,
    leadAvatar: leadEmp?.avatar,
    assignedCount: assignedOwners.length,
    totalStages: owners.length,
    uniqueOwners,
    owners,
  };
}

function getDefaultStageQty(lc: LenhCatSummaryInput, tenCongDoan: string): number {
  const lower = tenCongDoan.toLowerCase();
  if (lower.includes("quần")) {
    return lc.tongSLThucTeQuan ?? lc.tongSLThucTe ?? lc.tongSL ?? 0;
  }
  if (lower.includes("áo")) {
    return lc.tongSLThucTeAo ?? lc.tongSLThucTe ?? lc.tongSL ?? 0;
  }
  return lc.tongSLThucTe ?? lc.tongSL ?? 0;
}

export function computeLenhCatDebtSummary(
  lc: LenhCatSummaryInput,
  dsCongNoTrongSo: CongNoLedgerInput[] = []
): LenhCatDebtSummaryResult {
  const phanCong = Array.isArray(lc.phanCong) ? lc.phanCong : [];
  const usedLedgerIds = new Set<string>();

  const rows: LenhCatDebtRow[] = phanCong.map((pc) => {
    const tenCD = pc.tenCongDoan || "Gia công";
    const pcCode = normalizeOwnerCode(pc.nguoiMa);

    // Ưu tiên khớp đúng tên công đoạn (tránh 1 xưởng làm 2 khâu bị match nhầm!)
    let matched = dsCongNoTrongSo.find(
      (c) => !usedLedgerIds.has(c.id) && String(c.congDoan || "").trim().toLowerCase() === tenCD.trim().toLowerCase()
    );
    if (!matched) {
      matched = dsCongNoTrongSo.find((c) => !usedLedgerIds.has(c.id) && c.id.endsWith(pc.id));
    }
    if (!matched && pcCode) {
      matched = dsCongNoTrongSo.find(
        (c) => !usedLedgerIds.has(c.id) && normalizeOwnerCode(c.nguoiPhuTrach?.ma) === pcCode
      );
    }
    if (matched) usedLedgerIds.add(matched.id);

    const soLuong = matched
      ? Number(matched.soLuongGiao) || 0
      : pc.soLuongDatCuoi ??
        pc.soLuongHoanThanh ??
        (pc.soLuong && pc.soLuong > 0 ? pc.soLuong : getDefaultStageQty(lc, tenCD));
    const donGia = matched ? Number(matched.donGiaGiao) || 0 : Number(pc.donGia) || 0;
    const thanhTien = Math.round(donGia * soLuong);
    const daThanhToan = Math.round(matched ? Number(matched.daThanhToan) || 0 : Number(pc.daThanhToan) || 0);
    const conLai = Math.max(0, thanhTien - daThanhToan);

    const isInternalTeam = pc.loaiNguoi !== "xuong_ngoai" && isInternalTeamCode(pc.nguoiMa);
    const loaiNguoiLabel =
      pc.loaiNguoi === "xuong_ngoai" ||
      (pc.nguoiMa || "").toUpperCase().startsWith("GC") ||
      (pc.nguoiMa || "").toUpperCase().startsWith("DT")
        ? "Đối tác gia công"
        : undefined;
    const needsLedgerSync = shouldSyncPhanCongToLedger(pc.nguoiMa, loaiNguoiLabel);

    let statusType: DebtRowStatusType;
    let statusLabel: string;

    if (matched) {
      if (matched.trangThai === "Đã thanh toán" || (thanhTien > 0 && daThanhToan >= thanhTien)) {
        statusType = "da_thanh_toan";
        statusLabel = "Đã thanh toán";
      } else {
        statusType = "da_vao_so";
        statusLabel = daThanhToan > 0 ? "Đã trả 1 phần" : matched.trangThai || "Đã vào sổ";
      }
    } else if (thanhTien > 0 && daThanhToan >= thanhTien) {
      statusType = "da_thanh_toan";
      statusLabel = "Đã thanh toán";
    } else if (!needsLedgerSync || isInternalTeam) {
      statusType = "noi_bo";
      statusLabel = "Tổ nội bộ";
    } else {
      statusType = "chua_chot";
      statusLabel = "Chưa vào sổ";
    }

    return {
      id: pc.id,
      tenCongDoan: tenCD,
      nguoiTen: pc.nguoiTen || matched?.nguoiPhuTrach?.ten || "Chưa giao",
      nguoiMa: pc.nguoiMa || matched?.nguoiPhuTrach?.ma || "",
      isInternalTeam,
      needsLedgerSync,
      soLuong,
      donGia,
      thanhTien,
      daThanhToan,
      conLai,
      statusLabel,
      statusType,
    };
  });

  // Gộp các bản ghi công nợ thêm thủ công trong sổ cho lệnh cắt này (nếu có)
  for (const extra of dsCongNoTrongSo) {
    if (usedLedgerIds.has(extra.id)) continue;
    const soLuong = Number(extra.soLuongGiao) || 0;
    const donGia = Number(extra.donGiaGiao) || 0;
    const thanhTien = Math.round(donGia * soLuong);
    const daThanhToan = Math.round(Number(extra.daThanhToan) || 0);
    const conLai = Math.max(0, thanhTien - daThanhToan);
    const paid = extra.trangThai === "Đã thanh toán" || (thanhTien > 0 && daThanhToan >= thanhTien);

    rows.push({
      id: extra.id,
      tenCongDoan: extra.congDoan || "Công đoạn bổ sung",
      nguoiTen: extra.nguoiPhuTrach?.ten || "Chưa rõ",
      nguoiMa: extra.nguoiPhuTrach?.ma || "",
      isInternalTeam: isInternalTeamCode(extra.nguoiPhuTrach?.ma),
      needsLedgerSync: true,
      soLuong,
      donGia,
      thanhTien,
      daThanhToan,
      conLai,
      statusLabel: paid ? "Đã thanh toán" : extra.trangThai || "Đã vào sổ",
      statusType: paid ? "da_thanh_toan" : "da_vao_so",
      fromExtraLedger: true,
    });
  }

  const tongTienCong = rows.reduce((sum, r) => sum + r.thanhTien, 0);
  const tongDaThanhToan = rows.reduce((sum, r) => sum + r.daThanhToan, 0);
  const tongConNo = Math.max(0, tongTienCong - tongDaThanhToan);
  const tongGiaCongNgoai = rows.filter((r) => r.needsLedgerSync).reduce((sum, r) => sum + r.thanhTien, 0);
  const tongNoiBo = rows.filter((r) => !r.needsLedgerSync).reduce((sum, r) => sum + r.thanhTien, 0);

  const syncableRows = rows.filter((r) => r.needsLedgerSync);
  const soCongDoanCanVaoSo = syncableRows.length;
  const soCongDoanDaVaoSo = syncableRows.filter(
    (r) => r.statusType === "da_vao_so" || r.statusType === "da_thanh_toan" || r.fromExtraLedger
  ).length;

  return {
    tongTienCong,
    tongDaThanhToan,
    tongConNo,
    tongGiaCongNgoai,
    tongNoiBo,
    soCongDoan: rows.length,
    soCongDoanCanVaoSo,
    soCongDoanDaVaoSo,
    rows,
  };
}
