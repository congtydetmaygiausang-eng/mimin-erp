import test from "node:test";
import assert from "node:assert/strict";
import {
  CHUAN_NGAY_CONG_THANG,
  CHUAN_GIO_LAM_MOI_NGAY,
  TONG_GIO_CHUAN_THANG,
  HE_SO_TANG_CA_CHUAN,
  getHeSoTangCa,
  tinhDonGiaGio,
  tinhTienTangCa,
  GIO_KET_THUC_CA_CHUAN,
  GIO_BAT_DAU_TANG_CA,
  GIO_VAO_CA_CHUAN,
  GIO_VAO_CA_CHU_NHAT,
  GIO_KET_THUC_CA_CHU_NHAT,
  isWorkingSunday,
  isSundayOff,
  getShiftStartTime,
  getShiftEndTime,
  getOvertimeStartTime,
  getOvertimeTimeRange,
  isEarlyLeave,
  isLateArrival,
  isWorkingEmployee,
  filterWorkingEmployees,
  getDaysInMonth,
  mergeChamCongRecords,
  normalizeChamCongFromDB,
  applyChamCongRealtimeChange,
  buildAdminProxyAttendanceRecord,
  upsertChamCongList,
  tinhLuongTheoNgayCong,
  tinhPhanTramNgayCong,
  tinhTyLeNgayCong,
  tongHopChamCong,
  type ChamCongRecord,
  type TrangThaiChamCong,
} from "./cham-cong";
import {
  matchNhanVienThuChi,
  tinhBangLuongThang,
  tinhChiTietNghiPhieuLuong,
} from "./bang-luong-engine";
import { normalizeThuChiDateIso, type GiaoDichThuChi } from "./data/thu-chi";
import {
  formatEmployeePieceRateSummary,
  isGapXepOrUiPosition,
  isGapXepPosition,
  isUiPosition,
  parseEmployeePieceRateConfig,
  serializeEmployeePieceRateConfig,
} from "./piece-rate-pricing";
import type { BaoCaoCongViecRecord } from "./bao-cao-cong-viec-utils";
import { findUserByEmail, findUserByMaNV } from "./users";
import { USER_ACCOUNTS_SECURE } from "./user-accounts-secure";
import { verifyPasswordHash } from "./password-hash";
import { getModuleForPath } from "./route-permissions";
import {
  canView,
  canCreate,
  canEdit,
  canDelete,
  canManageAttendanceOverride,
  isPrivilegedFinanceAttendanceUser,
  getAccessibleModules,
  getDefaultLandingRoute,
  getEffectivePermissions,
  isOutsourcePartnerRole,
  normalizeMatrix,
  ALL_MODULES,
  ALL_ROLES,
  ROLE_LABELS,
  type Role,
} from "./permissions";
import { isOutsourcePartnerUser, isStageAssignedToUser, shouldFilterByAssignedUser } from "./stage-user-filter";
import { buildReauthLoginUrl, getSafeRedirectPath, isAuthExpiredError, normalizeApiUrl } from "./auth-reauth";

const TS = "2026-11-12T00:00:00.000Z";

function makeRecord(
  id: string,
  maNV: string,
  ngay: string,
  trangThai: TrangThaiChamCong,
  extra: Partial<ChamCongRecord> = {}
): ChamCongRecord {
  return {
    id,
    maNV,
    ngay,
    trangThai,
    soGioTangCa: 0,
    createdAt: TS,
    updatedAt: TS,
    ...extra,
  };
}

test("hang so ca lam viec 07:30 - 17:30 va chuan 28 ngay cong", () => {
  assert.equal(CHUAN_NGAY_CONG_THANG, 28);
  assert.equal(GIO_VAO_CA_CHUAN, "07:30:00");
  assert.equal(GIO_KET_THUC_CA_CHUAN, "17:30:00");

  assert.equal(isLateArrival("07:29:59"), false);
  assert.equal(isLateArrival("07:30:00"), false);
  assert.equal(isLateArrival("07:30:45"), false);
  assert.equal(isLateArrival("07:31:00"), true);
  assert.equal(isLateArrival("08:00:00"), true);

  assert.equal(isEarlyLeave("17:29:59"), true);
  assert.equal(isEarlyLeave("17:30:00"), false);
  assert.equal(isEarlyLeave("18:10:00"), false);
});

test("nghi phep tinh 0 cong va tong hop day du cac trang thai", () => {
  const sample: ChamCongRecord[] = [
    makeRecord("1", "NV02", "2026-11-01", "di-lam", { soGioTangCa: 2 }),
    makeRecord("2", "NV02", "2026-11-02", "di-tre"),
    makeRecord("3", "NV02", "2026-11-03", "nua-cong"),
    makeRecord("4", "NV02", "2026-11-04", "nghi-phep"),
    makeRecord("5", "NV02", "2026-11-05", "nghi-khong-phep"),
  ];

  const summary = tongHopChamCong(sample);
  assert.equal(summary.ngayCong, 2.5);
  assert.equal(summary.ngayPhep, 1);
  assert.equal(summary.ngayKhongPhep, 1);
  assert.equal(summary.soLanDiTre, 1);
  assert.equal(summary.gioTangCa, 2);
});

test("ty le ngay cong chia chuan 28 khong gioi han tran", () => {
  assert.equal(tinhTyLeNgayCong(14), 0.5);
  assert.equal(tinhPhanTramNgayCong(14), 50);
  assert.equal(tinhLuongTheoNgayCong(10_000_000, 14), 5_000_000);

  assert.equal(tinhTyLeNgayCong(28), 1);
  assert.equal(tinhPhanTramNgayCong(28), 100);
  assert.equal(tinhLuongTheoNgayCong(10_000_000, 28), 10_000_000);

  // Thang co 30 ngay di lam du 30 ngay -> tinh dung 30/28 (> 100%)
  assert.equal(tinhTyLeNgayCong(30), 30 / 28);
  assert.equal(tinhPhanTramNgayCong(30), 107.1);
  assert.equal(tinhLuongTheoNgayCong(14_000_000, 30), 15_000_000);

  assert.equal(tinhLuongTheoNgayCong(10_000_000, 0), 0);
});

test("mergeChamCongRecords giu nguyen du lieu sang/chieu cho dong bo khi F5", () => {
  const remote = [
    normalizeChamCongFromDB({
      id: "CC-NV03-2026-11-12",
      ma_nv: "NV03",
      ngay: "2026-11-12",
      trang_thai: "di-lam",
      gio_vao: "07:24:00",
      gio_ra: null,
      updated_at: "2026-11-12T00:24:00.000Z",
    }),
  ];

  const localPending: ChamCongRecord[] = [
    makeRecord("CC-NV03-2026-11-12", "nv03", "2026-11-12", "di-lam", {
      gioVao: "07:24:00",
      gioRa: "17:35:00",
      updatedAt: "2026-11-12T10:35:00.000Z",
    }),
    makeRecord("CC-NV06-2026-11-12", "NV06", "2026-11-12", "di-tre", {
      gioVao: "07:45:00",
      updatedAt: "2026-11-12T00:45:00.000Z",
    }),
  ];

  const merged = mergeChamCongRecords(remote, localPending);
  assert.equal(merged.length, 2);
  const nv03 = merged.find((r) => r.maNV === "NV03");
  const nv06 = merged.find((r) => r.maNV === "NV06");
  assert.equal(nv03?.gioRa, "17:35:00");
  assert.equal(nv06?.trangThai, "di-tre");
});

test("tinhBangLuongThang tich hop ngay cong chuan 28, ho tro NV06+ va giu tuong thich lich su", () => {
  const employees = [
    { ma: "NV02", ten: "Lê Định", boPhan: "Kho vận", donGia: 0, luongCung: 14_000_000 },
    { ma: "NV06", ten: "Nguyễn Văn A", boPhan: "Sản xuất", donGia: 0, luongCung: 7_000_000 },
    { ma: "CN01", ten: "Trần Thị May", boPhan: "Cắt", donGia: 2_000, luongCung: 0 },
  ];

  const records: ChamCongRecord[] = [
    // NV02 di lam 30 ngay (thang 11 co 30 ngay) -> 14M * 30 / 28 = 15M
    ...Array.from({ length: 30 }, (_, idx) =>
      makeRecord(`NV02-${idx + 1}`, "NV02", `2026-11-${String(idx + 1).padStart(2, "0")}`, "di-lam")
    ),
    // NV06 di lam 14 ngay + 2 ngay nghi phep huong luong -> 7M * (14 + 2) / 28 = 4M
    ...Array.from({ length: 14 }, (_, idx) =>
      makeRecord(`NV06-${idx + 1}`, "NV06", `2026-11-${String(idx + 1).padStart(2, "0")}`, "di-lam")
    ),
    makeRecord("NV06-p1", "NV06", "2026-11-15", "nghi-phep"),
    makeRecord("NV06-p2", "NV06", "2026-11-16", "nghi-phep"),
    // CN01 luong SP co tang ca 2 gio (du luongCung = 0 van duoc huong tien tang ca theo muc san co ban)
    makeRecord("CN01-1", "CN01", "2026-11-01", "di-lam", { soGioTangCa: 2 }),
  ];

  const phieu = [
    { id: "PC-1", nguoiNhan: "CN01", ngayHoanThanh: "2026-11-10", soLuongGiao: 100, soLuongDat: 100, soLuongLoi: 0 },
  ];

  const payroll = tinhBangLuongThang(11, 2026, phieu, employees, records);
  const nv02 = payroll.find((r) => r.maNV === "NV02")!;
  const nv06 = payroll.find((r) => r.maNV === "NV06")!;
  const cn01 = payroll.find((r) => r.maNV === "CN01")!;

  assert.equal(nv02.ngayCongThucTe, 30);
  assert.equal(nv02.tyLeNgayCong, 107.1);
  assert.equal(nv02.thucNhan, 15_000_000);
  assert.equal(nv02.coDuLieuChamCong, true);

  assert.equal(nv06.ngayCongThucTe, 14);
  assert.equal(nv06.ngayPhep, 2);
  assert.equal(nv06.ngayCongHuongLuong, 16);
  assert.equal(nv06.tyLeNgayCong, 57.1);
  assert.equal(nv06.thucNhan, 4_000_000);

  assert.equal(cn01.isLuongSP, true);
  assert.equal(cn01.ngayCongThucTe, 1);
  assert.equal(cn01.gioTangCa, 2);
  assert.equal(cn01.heSoTangCa, 1.5);
  assert.equal(cn01.donGiaGioTangCa, 44_118);
  assert.equal(cn01.tienTangCa, 88_236);
  assert.equal(cn01.thucNhan, 288_236);

  // Thang chua co du lieu cham cong: giu nguyen muc luong co ban lich su
  const legacyPayroll = tinhBangLuongThang(10, 2026, [], employees, []);
  const legacyNv02 = legacyPayroll.find((r) => r.maNV === "NV02")!;
  assert.equal(legacyNv02.coDuLieuChamCong, false);
  assert.equal(legacyNv02.thucNhan, 14_000_000);
});

test("quyen cham-cong mo cho toan bo nhan su noi bo va chan doi tac/khach ngoai", () => {
  const internalRoles: Role[] = [
    "admin",
    "planner",
    "warehouse",
    "sewing",
    "qc",
    "finishing",
    "accountant",
    "content",
    "cutting",
    "printing",
    "buttoning",
    "ironing",
    "packaging",
  ];
  const externalRoles: Role[] = ["partner", "supplier", "workshop_customer", "buyer_customer"];

  for (const role of internalRoles) {
    assert.equal(canView(role, "cham-cong"), true, `${role} phai xem duoc /cham-cong`);
  }
  for (const role of externalRoles) {
    assert.equal(canView(role, "cham-cong"), false, `${role} khong duoc vao /cham-cong`);
  }

  // Ma tran cu trong DB/localStorage khong co cham-cong cho warehouse/qc/content/cutting phai tu dong auto-heal
  const staleMatrix = structuredClone(getEffectivePermissions());
  staleMatrix.warehouse["cham-cong"] = "";
  staleMatrix.qc["cham-cong"] = "";
  staleMatrix.content["cham-cong"] = "";
  staleMatrix.cutting["cham-cong"] = "";
  const healed = normalizeMatrix(staleMatrix);

  assert.equal(healed.warehouse["cham-cong"], "rcu");
  assert.equal(healed.qc["cham-cong"], "rcu");
  assert.equal(healed.content["cham-cong"], "rcu");
  assert.equal(healed.cutting["cham-cong"], "rcu");
  assert.equal(healed.partner["cham-cong"], "");
});

test("role attendance chi vao duoc cham-cong va redirect mac dinh ve /cham-cong", () => {
  const attendanceRoles: Role[] = ["attendance"];
  assert.equal(canView("attendance", "cham-cong"), true);
  assert.equal(getAccessibleModules("attendance").join(","), "cham-cong");

  const blockedModules = [
    "dashboard",
    "nhan-su",
    "bang-luong",
    "lenh-cat",
    "ke-hoach-sx",
    "don-hang",
    "kho-vai",
    "kho-thanh-pham",
    "thu-chi",
    "cai-dat",
    "tin-nhan",
    "workspace",
  ] as const;
  for (const mod of blockedModules) {
    assert.equal(canView("attendance", mod), false, `attendance khong duoc xem ${mod}`);
  }

  for (const role of attendanceRoles) {
    assert.equal(getDefaultLandingRoute(role).replace(/\/$/, ""), "/cham-cong");
  }
  assert.equal(getDefaultLandingRoute("admin").replace(/\/$/, ""), "/dashboard");
  assert.equal(getDefaultLandingRoute("partner").replace(/\/$/, ""), "/trang-chu-gia-cong");
  assert.equal(getDefaultLandingRoute(null).replace(/\/$/, ""), "/login");

  const staleMatrix = structuredClone(getEffectivePermissions());
  delete (staleMatrix as Record<string, unknown>).attendance;
  const healed = normalizeMatrix(staleMatrix);
  assert.equal(healed.attendance["cham-cong"], "rcu");

  // Ma trận thiếu attendance trong DB nhưng đã có cutting/warehouse vẫn phải tự heal cho attendance
  const missingAttendanceMatrix = structuredClone(getEffectivePermissions());
  missingAttendanceMatrix.warehouse["cham-cong"] = "rcu";
  missingAttendanceMatrix.cutting["cham-cong"] = "rcu";
  delete (missingAttendanceMatrix.attendance as Record<string, unknown>)["cham-cong"];
  const healedAttendance = normalizeMatrix(missingAttendanceMatrix);
  assert.equal(healedAttendance.attendance["cham-cong"], "rcu");

  // Tai khoan Nguyen Thi Cam Thu (NV-019 - Gap Xep) dung role attendance: chi vao cham-cong & bao cao CV
  const camThuByEmail = findUserByEmail("camthu@mimin.vn");
  const camThuByMa = findUserByMaNV("NV-019");
  assert.ok(camThuByEmail);
  assert.equal(camThuByEmail?.id, camThuByMa?.id);
  assert.equal(camThuByEmail?.maNV, "NV-019");
  assert.equal(camThuByEmail?.role, "attendance");
  assert.equal(canView(camThuByEmail?.role, "cham-cong"), true);
  assert.equal(canCreate(camThuByEmail?.role, "cham-cong"), true);
  assert.equal(canEdit(camThuByEmail?.role, "cham-cong"), true);
  assert.equal(canDelete(camThuByEmail?.role, "cham-cong"), false);
  assert.equal(getDefaultLandingRoute(camThuByEmail?.role).replace(/\/$/, ""), "/cham-cong");

  // Tai khoan Le Hoang Khuong (NV-020) dung role attendance: chi vao cham-cong & bao cao cong viec hang ngay
  const khuongByEmail = findUserByEmail("khuong@mimin.vn");
  const khuongByMa = findUserByMaNV("NV-020");
  assert.ok(khuongByEmail);
  assert.equal(khuongByEmail?.id, khuongByMa?.id);
  assert.equal(khuongByEmail?.maNV, "NV-020");
  assert.equal(khuongByEmail?.role, "attendance");
  assert.deepEqual(getAccessibleModules(khuongByEmail?.role), ["cham-cong"]);
  assert.equal(canView(khuongByEmail?.role, "cham-cong"), true);
  assert.equal(canCreate(khuongByEmail?.role, "cham-cong"), true);
  assert.equal(canEdit(khuongByEmail?.role, "cham-cong"), true);
  assert.equal(canDelete(khuongByEmail?.role, "cham-cong"), false);
  assert.equal(getDefaultLandingRoute(khuongByEmail?.role).replace(/\/$/, ""), "/cham-cong");
});

test("role sales (Yen Hoa NV-018) chi truy cap dung 4 phan he: cham-cong, don-hang, kho-thanh-pham, danh-muc-sp", () => {
  const allowedModules = ["cham-cong", "danh-muc-sp", "don-hang", "kho-thanh-pham"] as const;
  assert.deepEqual([...getAccessibleModules("sales")].sort(), [...allowedModules]);

  for (const mod of allowedModules) {
    assert.equal(canView("sales", mod), true, `sales phai xem duoc ${mod}`);
    assert.equal(canCreate("sales", mod), true, `sales phai tao duoc ${mod}`);
    assert.equal(canEdit("sales", mod), true, `sales phai sua duoc ${mod}`);
    assert.equal(canDelete("sales", mod), false, `sales khong xoa truc tiep ${mod}`);
  }

  const blockedModules = [
    "dashboard",
    "nhan-su",
    "bang-luong",
    "lenh-cat",
    "ke-hoach-sx",
    "kho-vai",
    "kho-phu-lieu",
    "thu-chi",
    "cai-dat",
    "khach-hang",
    "nha-cung-cap",
    "giao-hang",
    "phan-quyen-tuy-chinh",
    "cong-no-cong-doan",
  ] as const;
  for (const mod of blockedModules) {
    assert.equal(canView("sales", mod), false, `sales khong duoc xem ${mod}`);
  }

  assert.equal(getDefaultLandingRoute("sales").replace(/\/$/, ""), "/cham-cong");

  const staleMatrixWithoutSales = structuredClone(getEffectivePermissions());
  delete (staleMatrixWithoutSales as Record<string, unknown>).sales;
  const healed = normalizeMatrix(staleMatrixWithoutSales);
  assert.equal(healed.sales["cham-cong"], "rcu");
  assert.equal(healed.sales["don-hang"], "rcu");
  assert.equal(healed.sales["kho-thanh-pham"], "rcu");
  assert.equal(healed.sales["danh-muc-sp"], "rcu");
  assert.equal(healed.sales["dashboard"], "");
});

test("admin cham ho vao lam, ket thuc, tang ca va realtime sync dong bo chinh xac voi phia nhan su", () => {
  const checkedIn = buildAdminProxyAttendanceRecord({
    employeeMaNV: "NV-018",
    boPhan: "Kinh doanh",
    adminAuthUserId: "admin-uuid",
    ngay: "2026-12-09",
    todayIso: "2026-12-09",
    nowTime: "07:25:00",
    nowIso: "2026-12-09T07:25:00.000Z",
    action: "check_in",
  });
  assert.equal(checkedIn.gioVao, "07:25:00");
  assert.equal(checkedIn.trangThai, "di-lam");
  assert.equal(checkedIn.gioRa, undefined);

  // Realtime INSERT tu Supabase dong bo ve may nhan su ngay (ke ca khi maNV khac dau gach ngang NV018 vs NV-018)
  const localStale: ChamCongRecord[] = [
    makeRecord("CC-NV018-2026-12-09", "NV018", "2026-12-09", "di-lam"),
  ];
  const afterRealtimeInsert = applyChamCongRealtimeChange(localStale, "INSERT", {
    id: checkedIn.id,
    ma_nv: "NV-018",
    ngay: "2026-12-09",
    trang_thai: "di-lam",
    gio_vao: "07:25:00",
    so_gio_tang_ca: 0,
    updated_at: "2026-12-09T07:25:00.000Z",
  });
  assert.equal(afterRealtimeInsert.length, 1);
  assert.equal(afterRealtimeInsert[0].gioVao, "07:25:00");

  // Admin bam ket thuc ho -> tu cap nhat gioRa
  const checkedOut = buildAdminProxyAttendanceRecord({
    employeeMaNV: "NV-018",
    boPhan: "Kinh doanh",
    adminAuthUserId: "admin-uuid",
    ngay: "2026-12-09",
    todayIso: "2026-12-09",
    nowTime: "17:35:00",
    nowIso: "2026-12-09T17:35:00.000Z",
    existing: checkedIn,
    action: "check_out",
  });
  assert.equal(checkedOut.gioVao, "07:25:00");
  assert.equal(checkedOut.gioRa, "17:35:00");
  assert.equal(checkedOut.trangThai, "di-lam");

  // Admin cham tang ca ho 2.5h -> cap nhat dung gio tang ca va gio vao/ra neu chua co
  const withOvertime = buildAdminProxyAttendanceRecord({
    employeeMaNV: "NV-018",
    boPhan: "Kinh doanh",
    adminAuthUserId: "admin-uuid",
    ngay: "2026-12-09",
    todayIso: "2026-12-09",
    nowTime: "20:00:00",
    nowIso: "2026-12-09T20:00:00.000Z",
    existing: checkedOut,
    action: "overtime",
    hours: 2.5,
  });
  assert.equal(withOvertime.soGioTangCa, 2.5);
  assert.equal(withOvertime.gioRa, "17:35:00");

  // Admin chon trang thai "di-lam" tren bang luoi cho ngay hom nay khi chua co gio vao -> tu dien gio vao de khoa nut ben NV
  const gridMarked = buildAdminProxyAttendanceRecord({
    employeeMaNV: "NV-018",
    ngay: "2026-12-09",
    todayIso: "2026-12-09",
    nowTime: "08:05:00",
    nowIso: "2026-12-09T08:05:00.000Z",
    action: "status_change",
    trangThai: "di-tre",
  });
  assert.equal(gridMarked.gioVao, "08:05:00");
  assert.equal(gridMarked.trangThai, "di-tre");

  // Realtime DELETE loai bo ban ghi dung cap (maNV, ngay)
  const afterDelete = applyChamCongRealtimeChange(
    upsertChamCongList([], withOvertime),
    "DELETE",
    null,
    { id: withOvertime.id, ma_nv: "NV-018", ngay: "2026-12-09" },
  );
  assert.equal(afterDelete.length, 0);
});

test("tam ung khong bi nham lan cho Luong Hoang Phi (NV04) khi noi dung chua tu 'chi phi' va han tra luong mung 10", () => {
  const employees = [
    { ma: "NV03", ten: "Nguyễn Triết Khang", boPhan: "Sản xuất", donGia: 0, luongCung: 7_000_000 },
    { ma: "NV04", ten: "Lương Hoàng Phi", boPhan: "Quản lý", donGia: 0, luongCung: 7_000_000 },
  ];

  const thuChi = [
    {
      id: "TC-20261118-002",
      loai: "chi" as const,
      danhMuc: "tam_ung" as const,
      loaiTamUng: "nhan_su" as const,
      maDoiTac: "NV03",
      tenDoiTac: "Nguyễn Triết Khang",
      soTien: 1_500_000,
      hinhThuc: "chuyen_khoan" as const,
      ngay: "2026-11-18",
      nguoiThucHien: "Anh Sang",
      nguoiNhan: "NV03 - Nguyễn Triết Khang",
      noiDung: "Tạm ứng chi phí sinh hoạt gia đình giữa tháng 11/2026",
      ngayTao: "2026-11-18T14:15:20.000Z",
    },
  ];

  const payroll = tinhBangLuongThang(11, 2026, [], employees, [], thuChi);
  const nv03 = payroll.find((r) => r.maNV === "NV03")!;
  const nv04 = payroll.find((r) => r.maNV === "NV04")!;

  // NV03 phai duoc tru dung 1.5M tam ung
  assert.equal(nv03.tamUng, 1_500_000);
  assert.equal(nv03.thucNhan, 5_500_000);
  assert.equal(nv03.ngayTra, "2026-12-10");

  // NV04 khong co tam ung (tamUng = 0, khong bi match nham tu 'chi phi')
  assert.equal(nv04.tamUng, 0);
  assert.equal(nv04.danhSachTamUng.length, 0);
  assert.equal(nv04.thucNhan, 7_000_000);
  assert.equal(nv04.ngayTra, "2026-12-10");
});

test("tinh tang ca x1.5 tu T11/2026, T12/2026 va cac thang tiep theo tren co so 238 gio chuan", () => {
  // 1. Kiem tra he so theo ky luong
  assert.equal(HE_SO_TANG_CA_CHUAN, 1.5);
  assert.equal(getHeSoTangCa(10, 2026), 1);
  assert.equal(getHeSoTangCa(11, 2026), 1.5);
  assert.equal(getHeSoTangCa(12, 2026), 1.5);
  assert.equal(getHeSoTangCa(1, 2027), 1.5);

  // 2. Kiem tra cong thuc don gia gio chuan (x1.0) va don gia gio tang ca (x1.5)
  // 28 * 8.5 = 238 gio chuan / thang
  // Luong 7,000,000 / 238 = 29,411.76 -> 29,412 d/gio; x1.5 = 44,117.65 -> 44,118 d/gio
  assert.equal(CHUAN_GIO_LAM_MOI_NGAY, 8.5);
  assert.equal(TONG_GIO_CHUAN_THANG, 238);
  assert.equal(tinhDonGiaGio(14_000_000), Math.round(14_000_000 / 238));
  assert.equal(tinhDonGiaGio(7_000_000), 29_412);
  assert.equal(tinhDonGiaGio(7_000_000, 28, 8.5, 1.5), 44_118);

  // 3. Tien tang ca = soGio * donGiaGioTangCa (mac dinh x1.5)
  // 10 gio tang ca voi muc luong 7,000,000: 10 * 44,118 = 441,180 d
  const donGiaTC7M = tinhDonGiaGio(7_000_000, 28, 8.5, 1.5); // 44,118
  assert.equal(tinhTienTangCa(10, 7_000_000), 10 * donGiaTC7M);

  // 4. Tich hop vao tinhBangLuongThang cho T11/2026, T12/2026 va T01/2027
  const employees = [
    { ma: "NV03", ten: "Nguyễn Triết Khang", boPhan: "Sản xuất", donGia: 0, luongCung: 7_000_000 },
    { ma: "NV-012", ten: "Hồ Lê Khánh Duy", boPhan: "Sản xuất", donGia: 0, luongCung: 7_000_000 },
  ];
  const chamCong = [
    makeRecord("1", "NV03", "2026-11-01", "di-lam", { soGioTangCa: 2 }),
    makeRecord("2", "NV03", "2026-11-02", "di-lam", { soGioTangCa: 3 }),
    makeRecord("3", "NV-012", "2026-11-10", "di-lam", { soGioTangCa: 11.5 }),
    makeRecord("4", "NV-012", "2026-12-10", "di-lam", { soGioTangCa: 4 }),
    makeRecord("5", "NV-012", "2027-01-10", "di-lam", { soGioTangCa: 2 }),
  ];

  const payrollNov = tinhBangLuongThang(11, 2026, [], employees, chamCong);
  const nv03 = payrollNov.find((r) => r.maNV === "NV03")!;
  const nv012Nov = payrollNov.find((r) => r.maNV === "NV-012")!;

  assert.equal(nv03.gioTangCa, 5);
  assert.equal(nv03.heSoTangCa, 1.5);
  assert.equal(nv03.donGiaGioTangCa, donGiaTC7M);
  assert.equal(nv03.tienTangCa, 220_590);
  // Tien cong 2 ngay: 7,000,000 * (2/28) = 500,000; thuc nhan = 500,000 + 220,590
  assert.equal(nv03.tienCong, 500_000);
  assert.equal(nv03.thucNhan, 720_590);

  // Case NV-012 11.5h tang ca T11/2026: 11.5 * 44,118 = 507,357 d
  assert.equal(nv012Nov.heSoTangCa, 1.5);
  assert.equal(nv012Nov.donGiaGioTangCa, 44_118);
  assert.equal(nv012Nov.tienTangCa, 507_357);

  // Thang 12/2026 va 01/2027 cung ap dung x1.5
  const payrollDec = tinhBangLuongThang(12, 2026, [], employees, chamCong);
  const nv012Dec = payrollDec.find((r) => r.maNV === "NV-012")!;
  assert.equal(nv012Dec.heSoTangCa, 1.5);
  assert.equal(nv012Dec.donGiaGioTangCa, 44_118);
  assert.equal(nv012Dec.tienTangCa, 4 * 44_118);

  const payrollJan = tinhBangLuongThang(1, 2027, [], employees, chamCong);
  const nv012Jan = payrollJan.find((r) => r.maNV === "NV-012")!;
  assert.equal(nv012Jan.heSoTangCa, 1.5);
  assert.equal(nv012Jan.donGiaGioTangCa, 44_118);
  assert.equal(nv012Jan.tienTangCa, 2 * 44_118);
});

test("quy che chu nhat cach tuan lam nua buoi (08:00 - 12:00) tinh tron 1 ngay cong", () => {
  // 1. Kiem tra tinh cach tuan:
  // Moc bat dau: 2026-11-29 (Chu Nhat tuan nay) -> LAM
  assert.equal(isWorkingSunday("2026-11-29"), true);
  assert.equal(isSundayOff("2026-11-29"), false);

  // Tuan sau: 2026-12-06 -> NGHI
  assert.equal(isWorkingSunday("2026-12-06"), false);
  assert.equal(isSundayOff("2026-12-06"), true);

  // Tuan sau nua: 2026-12-13 -> LAM
  assert.equal(isWorkingSunday("2026-12-13"), true);
  assert.equal(isSundayOff("2026-12-13"), false);

  // Tuan sau nua: 2026-12-20 -> NGHI
  assert.equal(isWorkingSunday("2026-12-20"), false);
  assert.equal(isSundayOff("2026-12-20"), true);

  // Tuan sau nua: 2026-12-27 -> LAM
  assert.equal(isWorkingSunday("2026-12-27"), true);

  // Nguoc ve qua khu:
  assert.equal(isWorkingSunday("2026-11-22"), false); // Tuan truoc nghi
  assert.equal(isWorkingSunday("2026-11-15"), true);  // Tuan truoc nua lam
  assert.equal(isWorkingSunday("2026-11-08"), false); // Tuan truoc nua nghi
  assert.equal(isWorkingSunday("2026-11-01"), true);  // Lam

  // Cac ngay trong tuan (Thu 2 - Thu 7) khong bao gio la Chu Nhat lam viec
  assert.equal(isWorkingSunday("2026-11-28"), false); // Thu 7
  assert.equal(isWorkingSunday("2026-11-30"), false); // Thu 2
  assert.equal(isWorkingSunday("2026-12-01"), false); // Thu 3

  // 2. Gio vao ca Chu Nhat bat dau luc 08:00 (thay vi 07:30):
  assert.equal(GIO_VAO_CA_CHU_NHAT, "08:00:00");
  assert.equal(GIO_KET_THUC_CA_CHU_NHAT, "12:00:00");
  assert.equal(getShiftStartTime("2026-11-29"), "08:00:00");
  assert.equal(getShiftStartTime("2026-11-30"), "07:30:00");

  // Nhan su co the cham truoc 8h sang Chu Nhat van tinh dung gio (khong tinh tre):
  assert.equal(isLateArrival("07:30:00", GIO_VAO_CA_CHU_NHAT), false);
  assert.equal(isLateArrival("07:45:00", GIO_VAO_CA_CHU_NHAT), false);
  assert.equal(isLateArrival("07:59:00", GIO_VAO_CA_CHU_NHAT), false);
  assert.equal(isLateArrival("08:00:00", GIO_VAO_CA_CHU_NHAT), false);
  // Sau 08:00 moi tinh tre:
  assert.equal(isLateArrival("08:01:00", GIO_VAO_CA_CHU_NHAT), true);
  assert.equal(isLateArrival("08:15:00", GIO_VAO_CA_CHU_NHAT), true);

  // 3. Chu Nhat lam nua buoi van duoc tinh tron 1 ngay cong (khong phai 0.5):
  const recordsSun: ChamCongRecord[] = [
    // Ngay thuong lam nua cong -> tinh 0.5
    makeRecord("1", "NV03", "2026-11-27", "nua-cong"),
    // Chu nhat lam nua buoi (du ghi nua-cong hay di-lam) -> tinh du 1.0 cong
    makeRecord("2", "NV03", "2026-11-29", "nua-cong"),
  ];

  const summary = tongHopChamCong(recordsSun);
  // 0.5 (ngay thuong) + 1.0 (Chu Nhat lam viec) = 1.5 cong
  assert.equal(summary.ngayCong, 1.5);

  // 4. normalizeChamCongFromDB tu dong chuyen nua-cong va di-tre (<= 08:00) thanh di-lam tren Chu Nhat lam viec
  const normalizedSunNuaCong = normalizeChamCongFromDB({
    id: "CC-NV08-2026-11-29",
    ma_nv: "NV08",
    ngay: "2026-11-29",
    trang_thai: "nua-cong",
    gio_vao: "07:27:27",
    gio_ra: "12:09:54",
  });
  assert.equal(normalizedSunNuaCong.trangThai, "di-lam");

  const normalizedSunDiTre = normalizeChamCongFromDB({
    id: "CC-NV-014-2026-11-29",
    ma_nv: "NV-014",
    ngay: "2026-11-29",
    trang_thai: "di-tre",
    gio_vao: "07:32:58",
  });
  assert.equal(normalizedSunDiTre.trangThai, "di-lam");

  // 5. Co cau 28 ngay cong chuan thang 11/2026: 25 ngay thuong + 3 Chu Nhat lam viec = dung 28 ngay
  const allDaysNov = getDaysInMonth("2026-11");
  assert.equal(allDaysNov.length, 30);
  let weekdaysCount = 0;
  let workingSunCount = 0;
  let offSunCount = 0;
  allDaysNov.forEach((d) => {
    if (d.getDay() === 0) {
      if (isWorkingSunday(d)) workingSunCount++;
      else offSunCount++;
    } else {
      weekdaysCount++;
    }
  });
  assert.equal(weekdaysCount, 25);
  assert.equal(workingSunCount, 3); // Ngay 1, 15, 29
  assert.equal(offSunCount, 2);     // Ngay 8, 22
  assert.equal(weekdaysCount + workingSunCount, CHUAN_NGAY_CONG_THANG); // 25 + 3 = 28 cong chuan
});

test("tinhChiTietNghiPhieuLuong chi bao khong phep theo du lieu cham cong that, khong suy dien tu 28 - ngayCong", () => {
  // Truong hop NV09 di lam 26 ngay (25 T2-T7 + CN 29/11), khong co ngay nao bi cham nghi-khong-phep hay nghi-phep
  // Thang 11/2026 truoc moc 29/11 co 26 ngay mo xuong -> bu 2 ngay CN nghi huong luong = 28/28 cong (100%)
  const daysNov = getDaysInMonth("2026-11");
  const records26: ChamCongRecord[] = daysNov
    .filter((d) => d.getDay() !== 0 || d.getDate() === 29)
    .map((d, idx) => {
      const iso = `2026-11-${String(d.getDate()).padStart(2, "0")}`;
      return makeRecord(`NV09-${idx + 1}`, "NV09", iso, "di-lam", {
        soGioTangCa: idx === 0 ? 13 : 0,
      });
    });
  const employees = [
    { ma: "NV09", ten: "Lê Tuấn Thành", boPhan: "Sản xuất", donGia: 0, luongCung: 10_000_000 },
  ];

  const payroll = tinhBangLuongThang(11, 2026, [], employees, records26);
  const nv09 = payroll.find((r) => r.maNV === "NV09")!;

  assert.equal(nv09.ngayCongThucTe, 26);
  assert.equal(nv09.ngayChuNhatNghi, 2);
  assert.equal(nv09.ngayCongHuongLuong, 28);
  assert.equal(nv09.tyLeNgayCong, 100);
  assert.equal(nv09.tienCong, 10_000_000);
  assert.equal(nv09.tienTangCa, 819_325);
  assert.equal(nv09.thucNhan, 10_819_325);
  assert.equal(nv09.ngayPhep, 0);
  assert.equal(nv09.ngayKhongPhep, 0);

  const detail = tinhChiTietNghiPhieuLuong(nv09);
  assert.equal(detail.soNgayNghiKhongPhep, 0);
  assert.equal(detail.soNgayNghiPhep, 0);
  assert.equal(detail.soNgayChuaChamHoacNghiChuNhat, 0);
  assert.equal(detail.diLamDu, true);

  // Truong hop co cham nghi-khong-phep that (1 ngay) + 27 ngay di lam
  const detailKP = tinhChiTietNghiPhieuLuong({
    ngayCongHuongLuong: 27,
    ngayCongThucTe: 27,
    ngayCongChuan: 28,
    ngayPhep: 0,
    ngayKhongPhep: 1,
    coDuLieuChamCong: true,
  });
  assert.equal(detailKP.soNgayNghiKhongPhep, 1);
  assert.equal(detailKP.soNgayChuaChamHoacNghiChuNhat, 0);
  assert.equal(detailKP.diLamDu, false);

  // Truong hop thang 2/2027 (28 ngay: 24 T2-T7 + 2 CN lam = 26 ngay mo xuong, 2 CN nghi)
  const daysFeb = getDaysInMonth("2027-02");
  const recordsFebFull: ChamCongRecord[] = daysFeb
    .filter((d) => {
      const iso = `2027-02-${String(d.getDate()).padStart(2, "0")}`;
      return d.getDay() !== 0 || isWorkingSunday(iso);
    })
    .map((d, idx) =>
      makeRecord(`FEB-${idx + 1}`, "NV09", `2027-02-${String(d.getDate()).padStart(2, "0")}`, "di-lam")
    );
  assert.equal(recordsFebFull.length, 26);
  const febPayroll = tinhBangLuongThang(2, 2027, [], employees, recordsFebFull);
  const febNv09 = febPayroll[0];
  assert.equal(febNv09.ngayCongThucTe, 26);
  assert.equal(febNv09.ngayChuNhatNghi, 2);
  assert.equal(febNv09.ngayCongHuongLuong, 28);
  assert.equal(febNv09.tienCong, 10_000_000);

  // Truong hop thang 4/2027 (30 ngay: 26 T2-T7 + 2 CN lam = 28 ngay mo xuong, 2 CN nghi) -> khong cong doi len 30/28
  const daysApr = getDaysInMonth("2027-04");
  const recordsAprFull: ChamCongRecord[] = daysApr
    .filter((d) => {
      const iso = `2027-04-${String(d.getDate()).padStart(2, "0")}`;
      return d.getDay() !== 0 || isWorkingSunday(iso);
    })
    .map((d, idx) =>
      makeRecord(`APR-${idx + 1}`, "NV09", `2027-04-${String(d.getDate()).padStart(2, "0")}`, "di-lam")
    );
  assert.equal(recordsAprFull.length, 28);
  const aprPayroll = tinhBangLuongThang(4, 2027, [], employees, recordsAprFull);
  assert.equal(aprPayroll[0].ngayCongThucTe, 28);
  assert.equal(aprPayroll[0].ngayChuNhatNghi, 0);
  assert.equal(aprPayroll[0].ngayCongHuongLuong, 28);
  assert.equal(aprPayroll[0].tienCong, 10_000_000);

  // Thang 4/2027 nghi 1 ngay khong phep (27 di lam + 1 KP) -> phai bi tru dung 1 ngay (27/28), khong duoc bu CN nghi
  const recordsApr1KP = recordsAprFull.map((r, idx) =>
    idx === 0 ? { ...r, trangThai: "nghi-khong-phep" as const } : r
  );
  const apr1KPPayroll = tinhBangLuongThang(4, 2027, [], employees, recordsApr1KP);
  assert.equal(apr1KPPayroll[0].ngayCongThucTe, 27);
  assert.equal(apr1KPPayroll[0].ngayKhongPhep, 1);
  assert.equal(apr1KPPayroll[0].ngayChuNhatNghi, 0);
  assert.equal(apr1KPPayroll[0].ngayCongHuongLuong, 27);

  // Truong hop thang chua co du lieu cham cong
  const detailNoCC = tinhChiTietNghiPhieuLuong({
    ngayCongHuongLuong: 0,
    ngayCongThucTe: 0,
    ngayCongChuan: 28,
    ngayPhep: 0,
    ngayKhongPhep: 0,
    coDuLieuChamCong: false,
  });
  assert.equal(detailNoCC.soNgayNghiKhongPhep, 0);
  assert.equal(detailNoCC.soNgayChuaChamHoacNghiChuNhat, 0);
});

test("tang ca ngay thuong bat dau tu 18:00 sau khi tan ca 17:30 va nghi 30 phut", () => {
  assert.equal(GIO_KET_THUC_CA_CHUAN, "17:30:00");
  assert.equal(GIO_BAT_DAU_TANG_CA, "18:00:00");

  // Ngay thuong (Thu 3, 01/12/2026): tan ca 17:30, nghi 30p, OT bat dau 18:00
  assert.equal(getOvertimeStartTime("2026-12-01"), "18:00:00");
  assert.deepEqual(getOvertimeTimeRange(2.5, "2026-12-01"), { start: "18:00", end: "20:30" });
  assert.deepEqual(getOvertimeTimeRange(1.5, "2026-12-01"), { start: "18:00", end: "19:30" });
  assert.deepEqual(getOvertimeTimeRange(6.5, "2026-12-01"), { start: "18:00", end: "00:30" });
  assert.equal(getOvertimeTimeRange(0, "2026-12-01"), null);

  // Chu Nhat lam nua buoi (29/11/2026): giu nguyen moc ket thuc ca 12:00
  assert.equal(getOvertimeStartTime("2026-11-29"), "12:00:00");
  assert.deepEqual(getOvertimeTimeRange(2, "2026-11-29"), { start: "12:00", end: "14:00" });

  // Khong anh huong logic ve som hay don gia 28 ngay * 8.5h
  assert.equal(isEarlyLeave("17:30:00"), false);
  assert.equal(isEarlyLeave("17:29:00"), true);
});

test("chinh gio vao/ra truc tiep tren lich (custom_times) tu tinh trang thai va bao toan tang ca", () => {
  const onTime = buildAdminProxyAttendanceRecord({
    employeeMaNV: "NV02",
    boPhan: "Kho",
    adminAuthUserId: "admin-1",
    ngay: "2026-12-09",
    todayIso: "2026-12-09",
    nowTime: "19:50:00",
    nowIso: TS,
    existing: makeRecord("1", "NV02", "2026-12-09", "di-tre", { soGioTangCa: 2 }),
    action: "custom_times",
    gioVao: "07:28",
    gioRa: "17:35",
  });
  assert.equal(onTime.gioVao, "07:28:00");
  assert.equal(onTime.gioRa, "17:35:00");
  assert.equal(onTime.trangThai, "di-lam");
  assert.equal(onTime.soGioTangCa, 2);

  const late = buildAdminProxyAttendanceRecord({
    employeeMaNV: "NV02",
    ngay: "2026-12-09",
    todayIso: "2026-12-09",
    nowTime: "19:50:00",
    nowIso: TS,
    action: "custom_times",
    gioVao: "08:15",
    gioRa: "17:30",
  });
  assert.equal(late.trangThai, "di-tre");

  const halfDay = buildAdminProxyAttendanceRecord({
    employeeMaNV: "NV02",
    ngay: "2026-12-09",
    todayIso: "2026-12-09",
    nowTime: "19:50:00",
    nowIso: TS,
    action: "custom_times",
    gioVao: "07:30",
    gioRa: "11:30",
  });
  assert.equal(halfDay.trangThai, "nua-cong");

  const sunWork = buildAdminProxyAttendanceRecord({
    employeeMaNV: "NV02",
    ngay: "2026-11-29",
    todayIso: "2026-12-09",
    nowTime: "19:50:00",
    nowIso: TS,
    action: "custom_times",
    gioVao: "08:00",
    gioRa: "12:00",
  });
  assert.equal(sunWork.trangThai, "di-lam");
});

test("ctyhaiduong@mimin.vn (supplier · xuong-det) CHI duoc xem & thao tac San xuat Soi - Det - Nhuom va vao thang Det moc", async () => {
  const haiDuong = findUserByEmail("ctyhaiduong@mimin.vn");
  const byMaNcc = findUserByMaNV("NCC-003");
  assert.ok(haiDuong);
  assert.equal(haiDuong?.id, byMaNcc?.id);
  assert.equal(haiDuong?.role, "supplier");
  assert.equal(haiDuong?.phongBan, "xuong-det");

  const secureAcc = USER_ACCOUNTS_SECURE.find((u) => u.email === "ctyhaiduong@mimin.vn");
  assert.ok(secureAcc);
  assert.equal(secureAcc?.role, "supplier");
  assert.equal(secureAcc?.phongBan, "xuong-det");
  assert.equal(secureAcc?.maNV, "NCC-003");
  assert.equal(await verifyPasswordHash("haiduong123", secureAcc!.passwordHash), true);

  // Tuyen mac dinh sau login la /san-xuat-erp/?tab=flow&step=detmoc (Buoc 02 Det moc)
  assert.equal(getDefaultLandingRoute("supplier"), "/san-xuat-erp/?tab=flow&step=detmoc");
  assert.equal(getDefaultLandingRoute("admin_restricted").replace(/\/$/, ""), "/san-xuat-erp");
  assert.equal(getModuleForPath("/san-xuat-erp"), "soi-det-nhuom");
  assert.deepEqual(getAccessibleModules("supplier"), ["soi-det-nhuom"]);

  // Duoc full quyen tren phan he San xuat Soi - Det - Nhuom
  assert.equal(canView("supplier", "soi-det-nhuom"), true);
  assert.equal(canCreate("supplier", "soi-det-nhuom"), true);
  assert.equal(canEdit("supplier", "soi-det-nhuom"), true);
  assert.equal(canDelete("supplier", "soi-det-nhuom"), true);

  // Tat ca cac module con lai phai bi chan hoan toan
  for (const mod of ALL_MODULES) {
    if (mod === "soi-det-nhuom") continue;
    assert.equal(canView("supplier", mod), false, `supplier khong duoc xem ${mod}`);
    assert.equal(canCreate("supplier", mod), false, `supplier khong duoc tao ${mod}`);
    assert.equal(canEdit("supplier", mod), false, `supplier khong duoc sua ${mod}`);
    assert.equal(canDelete("supplier", mod), false, `supplier khong duoc xoa ${mod}`);
  }

  // Cac role cu van giu nguyen quyen Soi - Det - Nhuom sau khi tach module
  assert.equal(canView("admin", "soi-det-nhuom"), true);
  assert.equal(canView("planner", "soi-det-nhuom"), true);
  assert.equal(canView("warehouse", "soi-det-nhuom"), true);
  assert.equal(canView("accountant", "soi-det-nhuom"), true);

  // Auto-heal ma tran cu trong DB: cap nhat lai supplier & admin_restricted ve chi soi-det-nhuom
  const staleMatrix = structuredClone(getEffectivePermissions());
  delete (staleMatrix.admin as Record<string, unknown>)["soi-det-nhuom"];
  delete (staleMatrix.planner as Record<string, unknown>)["soi-det-nhuom"];
  staleMatrix.supplier = {
    dashboard: "r",
    "nha-cung-cap": "r",
    "cong-no-tong": "r",
    "dat-ncc-phu-lieu": "ru",
    "tin-nhan": "ru",
  };
  staleMatrix.admin_restricted = {
    ...(staleMatrix.admin_restricted || {}),
    dashboard: "rcud",
    "lenh-cat": "rcud",
    "nha-cung-cap": "rcud",
  };
  delete (staleMatrix.admin_restricted as Record<string, unknown>)["soi-det-nhuom"];

  const healed = normalizeMatrix(staleMatrix);
  assert.equal(healed.admin["soi-det-nhuom"], "rcud");
  assert.equal(healed.planner["soi-det-nhuom"], "rcu");
  assert.equal(healed.supplier["soi-det-nhuom"], "rcud");
  assert.equal(healed.admin_restricted["soi-det-nhuom"], "rcud");
  for (const mod of ALL_MODULES) {
    if (mod === "soi-det-nhuom") continue;
    assert.equal(healed.supplier[mod], "", `healed supplier[${mod}] phai rong`);
    assert.equal(healed.admin_restricted[mod], "", `healed admin_restricted[${mod}] phai rong`);
  }
});

test("5 vai tro nhan vien bo phan moi co nhan dung, phan quyen dung bo phan + cham cong va auto-heal tu DB", () => {
  const expectedRoles: Array<{
    role: Role;
    label: string;
    deptModule: "to-cat" | "to-khuy-nut" | "to-ui" | "to-dong-goi";
    landingPath: string;
  }> = [
    { role: "cutting_staff", label: "Nhân viên xưởng cắt", deptModule: "to-cat", landingPath: "/to-cat-work" },
    { role: "buttoning_staff", label: "Nhân viên khuy nút", deptModule: "to-khuy-nut", landingPath: "ui-khuy-nut" },
    { role: "ironing_staff", label: "Nhân viên ủi", deptModule: "to-ui", landingPath: "/ui-ui" },
    { role: "packaging_staff", label: "Nhân viên đóng gói", deptModule: "to-dong-goi", landingPath: "/ui-dong-goi" },
    { role: "folding_staff", label: "Nhân viên gấp xếp", deptModule: "to-dong-goi", landingPath: "/ui-dong-goi" },
  ];

  const staleMatrix = structuredClone(getEffectivePermissions());
  for (const item of expectedRoles) {
    assert.equal(ALL_ROLES.includes(item.role), true, `${item.role} phai nam trong ALL_ROLES`);
    assert.equal(ROLE_LABELS[item.role], item.label);
    assert.deepEqual([...getAccessibleModules(item.role)].sort(), ["cham-cong", item.deptModule].sort());
    assert.equal(canView(item.role, item.deptModule), true);
    assert.equal(canEdit(item.role, item.deptModule), true);
    assert.equal(canView(item.role, "cham-cong"), true);
    assert.equal(canView(item.role, "thu-chi"), false);
    assert.equal(canView(item.role, "bang-luong"), false);
    assert.equal(canView(item.role, "dashboard"), false);
    assert.equal(
      getDefaultLandingRoute(item.role).replace(/\/$/, ""),
      item.landingPath.startsWith("/") ? item.landingPath : `/${item.landingPath}`
    );

    delete (staleMatrix as Record<string, unknown>)[item.role];
  }

  const healed = normalizeMatrix(staleMatrix);
  assert.equal(healed.cutting_staff["to-cat"], "rcu");
  assert.equal(healed.cutting_staff["cham-cong"], "rcu");
  assert.equal(healed.buttoning_staff["to-khuy-nut"], "rcu");
  assert.equal(healed.ironing_staff["to-ui"], "rcu");
  assert.equal(healed.packaging_staff["to-dong-goi"], "rcu");
  assert.equal(healed.folding_staff["to-dong-goi"], "rcu");
  assert.equal(healed.folding_staff["cham-cong"], "rcu");
});

test("normalizeApiUrl, getSafeRedirectPath, buildReauthLoginUrl va isAuthExpiredError hoat dong chinh xac", () => {
  assert.equal(normalizeApiUrl("/api/admin/users"), "/api/admin/users/");
  assert.equal(normalizeApiUrl("/api/admin/users/123?foo=bar"), "/api/admin/users/123/?foo=bar");
  assert.equal(normalizeApiUrl("/api/admin/users/123/"), "/api/admin/users/123/");
  assert.equal(normalizeApiUrl("/quan-ly-tai-khoan"), "/quan-ly-tai-khoan");

  assert.equal(getSafeRedirectPath("/quan-ly-tai-khoan/"), "/quan-ly-tai-khoan/");
  assert.equal(getSafeRedirectPath("//evil.com/phish"), null);
  assert.equal(getSafeRedirectPath("https://evil.com"), null);
  assert.equal(getSafeRedirectPath("/login/?reauth=1"), null);

  assert.equal(
    buildReauthLoginUrl("sang@mimin.vn", "/quan-ly-tai-khoan/"),
    "/login/?reauth=1&email=sang%40mimin.vn&redirect=%2Fquan-ly-tai-khoan%2F"
  );
  assert.equal(buildReauthLoginUrl(null, "https://evil.com"), "/login/?reauth=1");

  assert.equal(isAuthExpiredError(new Error("Token không hợp lệ hoặc đã hết hạn - vui lòng đăng nhập lại")), true);
  assert.equal(isAuthExpiredError("Thiếu access token"), true);
  assert.equal(isAuthExpiredError("Lỗi mạng tạm thời"), false);
});

test("doi tac gia cong (printing_partner va sewing_partner) chi thay dung khau phu trach va chi xem lenh cua xuong minh", () => {
  assert.equal(ALL_ROLES.includes("printing_partner"), true);
  assert.equal(ALL_ROLES.includes("sewing_partner"), true);
  assert.equal(ROLE_LABELS.printing_partner, "Gia công In / Thêu");
  assert.equal(ROLE_LABELS.sewing_partner, "Gia công Tổ May");
  assert.equal(isOutsourcePartnerRole("printing_partner"), true);
  assert.equal(isOutsourcePartnerRole("sewing_partner"), true);
  assert.equal(isOutsourcePartnerRole("admin"), false);

  assert.deepEqual(getAccessibleModules("printing_partner"), ["to-in-theu"]);
  assert.deepEqual(getAccessibleModules("sewing_partner"), ["to-may"]);
  assert.equal(canEdit("printing_partner", "to-in-theu"), true);
  assert.equal(canView("printing_partner", "to-may"), false);
  assert.equal(canView("printing_partner", "dashboard"), false);
  assert.equal(canView("printing_partner", "nhan-su"), false);
  assert.equal(canView("printing_partner", "cong-no-tong"), false);
  assert.equal(canView("printing_partner", "cham-cong"), false);
  assert.equal(getDefaultLandingRoute("printing_partner"), "/ui-intd/");

  assert.equal(canEdit("sewing_partner", "to-may"), true);
  assert.equal(canView("sewing_partner", "to-in-theu"), false);
  assert.equal(canView("sewing_partner", "dashboard"), false);
  assert.equal(canView("sewing_partner", "lenh-cat"), false);
  assert.equal(canView("sewing_partner", "cham-cong"), false);
  assert.equal(getDefaultLandingRoute("sewing_partner"), "/to-may-work/");

  const stale = structuredClone(getEffectivePermissions());
  delete (stale as Record<string, unknown>).printing_partner;
  (stale as Record<string, unknown>).sewing_partner = { dashboard: "rcud", "to-may": "r" };
  const healed = normalizeMatrix(stale);
  assert.equal(healed.printing_partner["to-in-theu"], "rcu");
  assert.equal(healed.printing_partner.dashboard, "");
  assert.equal(healed.sewing_partner["to-may"], "rcu");
  assert.equal(healed.sewing_partner.dashboard, "");

  const printUser = {
    id: "u-in-001",
    email: "gcbaongan@mimin.vn",
    name: "Xưởng in/thêu/dập Bảo Ngân (GC-IN-001)",
    role: "printing_partner",
    title: "Gia công In / Thêu",
    source: "supabase" as const,
    maNV: "GC-IN-001",
  };
  const sewLongUser = {
    id: "u-all-01",
    email: "gcanhlong@mimin.vn",
    name: "Xưởng may anh Long (GC-ALL-01)",
    role: "sewing_partner",
    title: "Gia công Tổ May",
    source: "supabase" as const,
    maNV: "GC-ALL-01",
  };

  assert.equal(isOutsourcePartnerUser(printUser), true);
  assert.equal(shouldFilterByAssignedUser(printUser), true);
  assert.equal(shouldFilterByAssignedUser(sewLongUser), true);

  assert.equal(isStageAssignedToUser({ nguoiMa: "GC-IN-001", nguoiTen: "Xưởng In Bảo Ngân" }, printUser), true);
  assert.equal(isStageAssignedToUser({ nguoiMa: "GC-IN-002", nguoiTen: "Xưởng thêu chị Hạnh" }, printUser), false);
  assert.equal(isStageAssignedToUser({ maXuong: "GC-ALL-01", nguoiTen: "Xưởng may anh Long" }, sewLongUser), true);
  assert.equal(isStageAssignedToUser({ nguoiMa: "NV-016", nguoiTen: "Dương Hoàng Long" }, sewLongUser), false);
});

test("chi sang@mimin.vn va phi@mimin.vn duoc dieu chinh cham cong, vao lam ho, xem thu chi, bang luong, khach hang", () => {
  assert.equal(canManageAttendanceOverride({ email: "sang@mimin.vn" }), true);
  assert.equal(canManageAttendanceOverride({ email: "PHI@MIMIN.VN " }), true);
  assert.equal(canManageAttendanceOverride({ email: "ly@mimin.vn" }), false);
  assert.equal(canManageAttendanceOverride({ email: "mrhung@mimin.vn" }), false);
  assert.equal(canManageAttendanceOverride({ email: "giau@mimin.vn" }), false);
  assert.equal(canManageAttendanceOverride({ email: "thanh@mimin.vn" }), false);
  assert.equal(canManageAttendanceOverride(null), false);
  assert.equal(canManageAttendanceOverride(undefined), false);

  const restrictedMods = ["thu-chi", "bang-luong", "khach-hang"] as const;
  const sang = { email: "sang@mimin.vn" };
  const phi = { email: "phi@mimin.vn" };
  const otherAdmin = { email: "ly@mimin.vn" };
  const hungAdmin = { email: "mrhung@mimin.vn" };

  for (const mod of restrictedMods) {
    assert.equal(canView("admin", mod, sang), true);
    assert.equal(canCreate("admin", mod, sang), true);
    assert.equal(canEdit("admin", mod, phi), true);
    assert.equal(canDelete("admin", mod, phi), true);

    // Các tài khoản admin/quản lý khác bị chặn tuyệt đối dù role === "admin"
    assert.equal(canView("admin", mod, otherAdmin), false);
    assert.equal(canCreate("admin", mod, hungAdmin), false);
    assert.equal(canView("admin", mod, null), false);

    // Các role khác cũng không có quyền
    for (const r of ["planner", "accountant", "warehouse", "sewing", "qc", "finishing", "content", "partner", "cutting"] as const) {
      assert.equal(canView(r, mod), false);
      assert.equal(canView(r, mod, otherAdmin), false);
    }
  }

  assert.equal(isPrivilegedFinanceAttendanceUser("sang@mimin.vn"), true);
  assert.equal(isPrivilegedFinanceAttendanceUser("phi@mimin.vn"), true);
  assert.equal(isPrivilegedFinanceAttendanceUser("ly@mimin.vn"), false);

  // Stale DB/localStorage matrix phải tự động tước 3 phân hệ nhạy cảm khỏi mọi role không phải admin
  const stale = structuredClone(getEffectivePermissions());
  (stale.planner as Record<string, string>)["thu-chi"] = "rcud";
  (stale.planner as Record<string, string>)["khach-hang"] = "rcu";
  (stale.accountant as Record<string, string>)["bang-luong"] = "rcud";
  (stale.accountant as Record<string, string>)["thu-chi"] = "rcud";
  (stale.accountant as Record<string, string>)["khach-hang"] = "r";
  (stale.warehouse as Record<string, string>)["thu-chi"] = "rcud";
  const healed = normalizeMatrix(stale);
  for (const r of ["planner", "accountant", "warehouse", "content", "partner"] as const) {
    assert.equal(healed[r]["thu-chi"], "");
    assert.equal(healed[r]["bang-luong"], "");
    assert.equal(healed[r]["khach-hang"], "");
  }
});

test("tab Cham cong chi hien nhan su dang lam viec, loai bo nhan su da nghi viec", () => {
  assert.equal(isWorkingEmployee({ trangThai: "dang_lam" }), true);
  assert.equal(isWorkingEmployee({ trangThai: "" }), true);
  assert.equal(isWorkingEmployee({}), true);
  assert.equal(isWorkingEmployee({ trangThai: "nghi_viec" }), false);
  assert.equal(isWorkingEmployee({ trangThai: " NGHI_VIEC " }), false);
  assert.equal(isWorkingEmployee({ trangThai: "Đã nghỉ việc" }), false);
  assert.equal(isWorkingEmployee({ trang_thai: "nghi_viec" }), false);
  assert.equal(isWorkingEmployee({ trangThai: "dang_lam", isActive: false }), false);
  assert.equal(isWorkingEmployee(null), false);

  const rawList = [
    { maNV: "NV01", hoTen: "Hồ Minh Sang", trangThai: "dang_lam" },
    { maNV: "NV05", hoTen: "Trần Lương Hùng", trangThai: "nghi_viec" },
    { maNV: "NV02", hoTen: "Lê Định", trangThai: "dang_lam" },
    { maNV: "NV99", hoTen: "Nhân sự cũ", trang_thai: "da_nghi" },
  ];
  const filtered = filterWorkingEmployees(rawList);
  assert.deepEqual(
    filtered.map((e) => e.maNV),
    ["NV01", "NV02"]
  );
});

test("nhan su Gap xep va Ui tinh luong theo san pham tu bao cao cong viec, khong tinh luong thang", () => {
  assert.equal(isGapXepPosition("Gấp Xếp (Thời Vụ)", "Sản xuất"), true);
  assert.equal(isUiPosition("Nhân Viên Ủi", "Sản xuất"), true);
  assert.equal(isGapXepOrUiPosition("Nhân Viên Xưởng Cắt", "Sản xuất"), false);
  assert.equal(isGapXepOrUiPosition("Nhân viên Kho", "Kho vận"), false);

  // Tương thích ngược giá cũ "900"
  const legacyParsed = parseEmployeePieceRateConfig("900");
  assert.equal(legacyParsed.legacyPrice, 900);
  assert.equal(formatEmployeePieceRateSummary("900"), "900 đ/sp");

  // Lưu & đọc bảng giá chi tiết Gấp xếp + Ủi (Áo Tròn, Áo Trụ, Bộ Tròn, Bộ Trụ)
  const serializedRates = serializeEmployeePieceRateConfig({
    version: 2,
    gapXep: { aoTron: 800, aoTru: 1000, boTron: 900, boTru: 1200 },
    ui: { aoTron: 700, aoTru: 850, boTron: 950, boTru: 1100 },
    legacyPrice: 900,
  });
  const parsedRates = parseEmployeePieceRateConfig(serializedRates);
  assert.equal(parsedRates.gapXep.boTron, 900);
  assert.equal(parsedRates.gapXep.boTru, 1200);
  assert.equal(parsedRates.ui.aoTron, 700);
  assert.equal(parsedRates.ui.aoTru, 850);

  const reports: BaoCaoCongViecRecord[] = [
    {
      id: "BC-1",
      maNV: "NV-019",
      hoTen: "Nguyễn Thị Cẩm Thu",
      boPhan: "Sản xuất",
      ngay: "2026-12-18",
      khau: "gap_xep",
      chiTiet: { aoTron: 0, aoTru: 0, boTron: 400, boTru: 300 },
      sanLuong: 700,
      sanLuongLoi: 0,
      soGioLam: 8.5,
      dinhMucNgay: 0,
      ghiChu: "",
      trangThaiDuyet: "da_gui",
    },
    {
      id: "BC-2",
      maNV: "NV-019",
      hoTen: "Nguyễn Thị Cẩm Thu",
      boPhan: "Sản xuất",
      ngay: "2026-12-19",
      khau: "ui",
      chiTiet: { aoTron: 100, aoTru: 50, boTron: 0, boTru: 0 },
      sanLuong: 150,
      sanLuongLoi: 0,
      soGioLam: 4,
      dinhMucNgay: 0,
      ghiChu: "",
      trangThaiDuyet: "da_duyet",
    },
  ];

  const att: ChamCongRecord[] = [
    makeRecord("CC-19-18", "NV-019", "2026-12-18", "di-lam"),
    makeRecord("CC-20-18", "NV-020", "2026-12-18", "di-lam"),
    makeRecord("CC-02-18", "NV02", "2026-12-18", "di-lam"),
  ];

  const bangLuong = tinhBangLuongThang(
    12,
    2026,
    [],
    [
      { ma: "NV-019", ten: "Nguyễn Thị Cẩm Thu", boPhan: "Sản xuất", chucVu: "Gấp Xếp (Thời Vụ)", luongCung: 0, donGiaSP: serializedRates },
      { ma: "NV-020", ten: "Lê Hoàng Khương", boPhan: "Sản xuất", chucVu: "Nhân Viên Ủi", luongCung: 7_000_000 },
      { ma: "NV02", ten: "Lê Định", boPhan: "Kho vận", chucVu: "Nhân viên", luongCung: 8_000_000 },
    ],
    att,
    [],
    reports
  );

  const thu = bangLuong.find((b) => b.maNV === "NV-019");
  assert.ok(thu);
  assert.equal(thu.isLuongSP, true);
  assert.equal(thu.luongCung, 0);
  assert.equal(thu.soLuongDat, 850);
  // Gấp xếp: 400*900 + 300*1200 = 720.000; Ủi: 100*700 + 50*850 = 112.500 -> Tổng 832.500 đ
  assert.equal(thu.tienCong, 832_500);
  assert.equal(thu.thucNhan, 832_500);
  assert.equal(thu.chiTietLuongSP?.length, 4);

  // Nhân viên Ủi chưa có báo cáo trong tháng: không tính lương tháng mặc định, tiền công = 0
  const khuong = bangLuong.find((b) => b.maNV === "NV-020");
  assert.ok(khuong);
  assert.equal(khuong.isLuongSP, true);
  assert.equal(khuong.luongCung, 0);
  assert.equal(khuong.soLuongDat, 0);
  assert.equal(khuong.tienCong, 0);

  // Nhân sự lương tháng bình thường vẫn tính lương ngày công
  const dinh = bangLuong.find((b) => b.maNV === "NV02");
  assert.ok(dinh);
  assert.equal(dinh.isLuongSP, false);
  assert.equal(dinh.luongCung, 8_000_000);
  assert.ok(dinh.tienCong > 0);
});

test("Chuyển đổi giữa tháng sang lương sản phẩm (Lê Định 05/12): trước mốc tính lương tháng + OT trước mốc, từ mốc tính lương SP & bỏ OT", () => {
  const serializedRates = serializeEmployeePieceRateConfig({
    version: 2,
    pieceRateStartDate: "2026-12-05",
    gapXep: { aoTron: 0, aoTru: 0, boTron: 0, boTru: 0 },
    ui: { aoTron: 0, aoTru: 0, boTron: 900, boTru: 900 },
  });

  const parsed = parseEmployeePieceRateConfig(serializedRates);
  assert.equal(parsed.pieceRateStartDate, "2026-12-05");
  assert.match(formatEmployeePieceRateSummary(serializedRates, { chucVu: "Nhân Viên Ủi" }), /Từ 05\/12\/2026/);

  const leDinhInput = {
    ma: "NV02",
    ten: "Lê Định",
    boPhan: "Sản xuất",
    chucVu: "Nhân Viên Ủi",
    luongCung: 8_000_000,
    donGiaSP: serializedRates,
    pieceRateStartDate: "2026-12-05",
  };

  // Tháng 12/2026: 4 công + 4h OT trước 05/12; 3h OT ngày 06/12 (từ 05/12 trở đi phải bỏ qua)
  const attDec: ChamCongRecord[] = [
    makeRecord("CC-02-1201", "NV02", "2026-12-01", "di-lam", { soGioTangCa: 2 }),
    makeRecord("CC-02-1202", "NV02", "2026-12-02", "di-lam"),
    makeRecord("CC-02-1203", "NV02", "2026-12-03", "di-lam", { soGioTangCa: 2 }),
    makeRecord("CC-02-1204", "NV02", "2026-12-04", "di-lam"),
    makeRecord("CC-02-1205", "NV02", "2026-12-05", "di-lam"),
    makeRecord("CC-02-1206", "NV02", "2026-12-06", "di-lam", { soGioTangCa: 3 }),
    makeRecord("CC-02-1207", "NV02", "2026-12-07", "di-lam"),
  ];

  const reportsDec: BaoCaoCongViecRecord[] = [
    {
      id: "BC-PRE",
      maNV: "NV02",
      hoTen: "Lê Định",
      boPhan: "Sản xuất",
      ngay: "2026-12-03", // Trước 05/12: không cộng trùng lương SP
      khau: "ui",
      chiTiet: { aoTron: 0, aoTru: 0, boTron: 0, boTru: 100 },
      sanLuong: 100,
      sanLuongLoi: 0,
      soGioLam: 8.5,
      dinhMucNgay: 0,
      ghiChu: "",
      trangThaiDuyet: "da_duyet",
    },
    {
      id: "BC-05",
      maNV: "NV02",
      hoTen: "Lê Định",
      boPhan: "Sản xuất",
      ngay: "2026-12-05",
      khau: "ui",
      chiTiet: { aoTron: 0, aoTru: 0, boTron: 0, boTru: 400 },
      sanLuong: 400,
      sanLuongLoi: 0,
      soGioLam: 8.5,
      dinhMucNgay: 0,
      ghiChu: "",
      trangThaiDuyet: "da_duyet",
    },
    {
      id: "BC-10",
      maNV: "NV02",
      hoTen: "Lê Định",
      boPhan: "Sản xuất",
      ngay: "2026-12-10",
      khau: "ui",
      chiTiet: { aoTron: 0, aoTru: 0, boTron: 600, boTru: 0 },
      sanLuong: 600,
      sanLuongLoi: 0,
      soGioLam: 8.5,
      dinhMucNgay: 0,
      ghiChu: "",
      trangThaiDuyet: "da_duyet",
    },
  ];

  const decRows = tinhBangLuongThang(12, 2026, [], [leDinhInput], attDec, [], reportsDec);
  const dec = decRows[0];
  assert.ok(dec);
  assert.equal(dec.isLuongSP, true);
  assert.equal(dec.pieceRateStartDate, "2026-12-05");
  assert.equal(dec.ngayCongLuongThangTruocSP, 4);
  const expectedPreSalary = Math.round((8_000_000 * 4) / CHUAN_NGAY_CONG_THANG);
  const expectedPreOt = tinhTienTangCa(4, 8_000_000);
  assert.equal(dec.tienLuongThangTruocSP, expectedPreSalary);
  assert.equal(dec.soLuongDat, 1000);
  assert.equal(dec.tienLuongSP, 900_000);
  assert.equal(dec.tienCong, expectedPreSalary + 900_000);
  assert.equal(dec.gioTangCa, 4);
  assert.equal(dec.tienTangCa, expectedPreOt);
  assert.equal(dec.thucNhan, expectedPreSalary + 900_000 + expectedPreOt);

  // Tháng 01/2027 (sau mốc chuyển đổi): 100% lương SP, bỏ hoàn toàn OT giờ
  const attJan: ChamCongRecord[] = [
    makeRecord("CC-02-0104", "NV02", "2027-01-04", "di-lam", { soGioTangCa: 5 }),
  ];
  const reportsJan: BaoCaoCongViecRecord[] = [
    {
      id: "BC-JAN-04",
      maNV: "NV02",
      hoTen: "Lê Định",
      boPhan: "Sản xuất",
      ngay: "2027-01-04",
      khau: "ui",
      chiTiet: { aoTron: 0, aoTru: 0, boTron: 500, boTru: 0 },
      sanLuong: 500,
      sanLuongLoi: 0,
      soGioLam: 8.5,
      dinhMucNgay: 0,
      ghiChu: "",
      trangThaiDuyet: "da_duyet",
    },
  ];
  const janRows = tinhBangLuongThang(1, 2027, [], [leDinhInput], attJan, [], reportsJan);
  const jan = janRows[0];
  assert.ok(jan);
  assert.equal(jan.isLuongSP, true);
  assert.equal(jan.luongCung, 0);
  assert.equal(jan.tienLuongThangTruocSP, undefined);
  assert.equal(jan.gioTangCa, 0);
  assert.equal(jan.tienTangCa, 0);
  assert.equal(jan.tienCong, 450_000);
  assert.equal(jan.thucNhan, 450_000);

  // Tháng 11/2026 (trước mốc chuyển đổi): tính lương tháng bình thường + OT bình thường
  const attNov: ChamCongRecord[] = [
    makeRecord("CC-02-1110", "NV02", "2026-11-10", "di-lam", { soGioTangCa: 3 }),
  ];
  const novRows = tinhBangLuongThang(11, 2026, [], [leDinhInput], attNov, [], []);
  const nov = novRows[0];
  assert.ok(nov);
  assert.equal(nov.isLuongSP, false);
  assert.equal(nov.luongCung, 8_000_000);
  assert.equal(nov.gioTangCa, 3);
  assert.equal(nov.tienTangCa, tinhTienTangCa(3, 8_000_000));
});

test("matchNhanVienThuChi & tinhBangLuongThang khop chuan xac tam ung thu chi ke ca ten ngan, ngay DD/MM/YYYY va NV-016..NV-021", () => {
  assert.equal(normalizeThuChiDateIso("25/12/2026"), "2026-12-25");
  assert.equal(normalizeThuChiDateIso("2026-12-25T14:30:00Z"), "2026-12-25");

  const staff = [
    { ma: "NV03", ten: "Nguyễn Triết Khang", boPhan: "Hành chính", luongCung: 7_000_000 },
    { ma: "NV04", ten: "Lương Hoàng Phi", boPhan: "Quản lý", luongCung: 7_000_000 },
    { ma: "NV-017", ten: "Phạm Quốc Vĩ", boPhan: "Sản xuất", luongCung: 7_000_000 },
    { ma: "NV-019", ten: "Nguyễn Thị Cẩm Thu", boPhan: "Sản xuất", luongCung: 7_000_000 },
    { ma: "NV-021", ten: "Nguyễn Anh Quốc", boPhan: "Sản xuất", luongCung: 7_000_000 },
  ];

  // Tên ngắn trong cột người nhận & danh xưng trong nội dung đều phải khớp chính xác
  assert.equal(matchNhanVienThuChi(staff[0], "Anh Khang", "ứng lương", undefined, undefined, "nhan_su"), true);
  assert.equal(matchNhanVienThuChi(staff[2], "Quốc Vĩ", "tạm ứng tuần", undefined, undefined, "nhan_su"), true);
  assert.equal(
    matchNhanVienThuChi(staff[2], "Vĩ", "tạm ứng", undefined, undefined, "nhan_su", {
      allowExactUniqueFirstName: true,
    }),
    true
  );
  // Tuyệt đối không khớp nhầm chữ "chi phí" -> "Phi", "thu chi" -> "Chi", hoặc gia công GC-
  assert.equal(matchNhanVienThuChi(staff[1], undefined, "thanh toán chi phí vận chuyển", undefined, undefined, "nhan_su"), false);
  assert.equal(matchNhanVienThuChi(staff[2], "GC-MAY-001", "tạm ứng xưởng Vĩ", "GC-MAY-001", "Xưởng Vĩ", "gia_cong"), false);

  const advances: GiaoDichThuChi[] = [
    {
      id: "TC-20261210-1001",
      loai: "chi",
      danhMuc: "tam_ung",
      soTien: 500_000,
      hinhThuc: "tien_mat",
      ngay: "10/12/2026",
      nguoiThucHien: "Thủ quỹ",
      nguoiNhan: "Vĩ",
      noiDung: "tạm ứng giữa tháng",
      ngayTao: "2026-12-10T09:00:00Z",
    },
    {
      id: "TC-20261215-1002",
      loai: "chi",
      danhMuc: "tam_ung",
      soTien: 1_000_000,
      hinhThuc: "chuyen_khoan",
      ngay: "2026-12-15T10:15:00Z",
      nguoiThucHien: "Anh Sang",
      nguoiNhan: "Chị Thu",
      noiDung: "ứng lương T12",
      ngayTao: "2026-12-15T10:15:00Z",
    },
    {
      id: "TC-20261220-1003",
      loai: "chi",
      danhMuc: "tam_ung",
      soTien: 300_000,
      hinhThuc: "tien_mat",
      ngay: "2026-12-20",
      nguoiThucHien: "Anh Sang",
      nguoiNhan: "",
      noiDung: "ứng cho anh Khang đi mua đồ, chi phí phát sinh 0đ",
      ngayTao: "2026-12-20T08:00:00Z",
    },
  ];

  const rows = tinhBangLuongThang(12, 2026, [], staff, [], advances, []);
  const viRow = rows.find((r) => r.maNV === "NV-017");
  const thuRow = rows.find((r) => r.maNV === "NV-019");
  const khangRow = rows.find((r) => r.maNV === "NV03");
  const phiRow = rows.find((r) => r.maNV === "NV04");

  assert.equal(viRow?.tamUng, 500_000);
  assert.equal(thuRow?.tamUng, 1_000_000);
  assert.equal(khangRow?.tamUng, 300_000);
  assert.equal(phiRow?.tamUng, 0);
});
