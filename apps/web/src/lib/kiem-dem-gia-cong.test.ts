import test from "node:test";
import assert from "node:assert/strict";
import {
  PENDING_RECOUNT_TAG,
  buildKiemDemColorSizeRows,
  buildOrderKiemDemSummary,
  extractKiemDemColorSizeRowsFromRecord,
  formatKiemDemColorSizeBreakdownNote,
  isRecordPendingRecount,
  resolveKiemDemQrAutofill,
  resolveOrderOutsourcePlan,
  stripMetadataFromKiemDemNote,
  summarizeByWorkshop,
  normalizeKiemDemFromDB,
  serializeKiemDemToDB,
  type KiemDemRecord,
} from "./kiem-dem-gia-cong";
import type { LenhCat } from "./data/lenh-cat-store";
import {
  canView,
  canCreate,
  canEdit,
  canDelete,
  getAccessibleModules,
  getDefaultLandingRoute,
  normalizeMatrix,
  getEffectivePermissions,
} from "./permissions";
import { findUserByEmail, findUserByMaNV } from "./users";

function makeCongDoan(overrides: { id: string; tenCongDoan: string; nguoiMa: string; nguoiTen: string; donGia: number }): LenhCat["phanCong"][number] {
  return {
    ...overrides,
    loaiNguoi: "xuong_ngoai",
    soLuong: 400,
    thanhTien: 0,
    soLuongHoanThanh: 0,
    daThanhToan: 0,
    conLai: 0,
    trangThaiTT: "chua_tra",
    trangThaiCD: "cho_giao",
  };
}

function makeLenhCat(overrides: Partial<LenhCat> = {}): LenhCat {
  return {
    id: "LC-2026-0004",
    loaiLenh: "HangNha",
    loaiSP: "BoCoTron",
    maSP: "M04",
    tenSP: "BỘ TRÒN PHỐI ĐÔ M04",
    tongSL: 384,
    tongSLThucTe: 0,
    tiLeSize: "1:1:1:1",
    hanHoanThanh: "2026-12-20",
    ngayTao: "2026-12-01",
    nguoiTao: "Admin",
    phuTrachCat: "Xưởng nhà",
    phuTrachSX: "Nguyễn Hoàng Giang",
    trangThai: "DangCat",
    phienBanDinhMuc: 1,
    dsMau: [],
    dsPhuLieu: [],
    phanCong: [
      makeCongDoan({ id: "in_theu", tenCongDoan: "In/Thêu", nguoiMa: "GC-IN-006", nguoiTen: "Xưởng thêu anh Vui", donGia: 1500 }),
      makeCongDoan({ id: "may_ao", tenCongDoan: "May áo", nguoiMa: "GC-TRON-003", nguoiTen: "Xưởng may tròn anh Chiến", donGia: 13000 }),
      makeCongDoan({ id: "may_quan", tenCongDoan: "May quần", nguoiMa: "GC-QUAN-004", nguoiTen: "Xưởng may quần chị Hương", donGia: 9500 }),
    ],
    chiPhiCoDinh: {},
    ...overrides,
  };
}

function makeKD(overrides: Partial<KiemDemRecord> = {}): KiemDemRecord {
  return {
    id: `KD-${Math.random().toString(36).slice(2, 8)}`,
    lenhCatId: "LC-2026-0004",
    maSP: "M04",
    tenSP: "BỘ TRÒN PHỐI ĐÔ M04",
    loaiSP: "BoCoTron",
    congDoan: "may_ao",
    maXuong: "GC-TRON-003",
    tenXuong: "Xưởng may tròn anh Chiến",
    ngayGiaoThucTe: "2026-12-10T09:30",
    kyDoiSoat: "2026-12",
    slDat: 100,
    slLoi: 0,
    chotHoanTat: false,
    lyDoChot: "",
    nguoiGiao: "Anh Chiến",
    maNvNhan: "NV-011",
    tenNvNhan: "Lục Thị Kim Chi",
    hinhAnhUrls: ["https://cdn.example.com/a1.jpg"],
    chuKyNguoiGiaoUrl: "data:image/png;base64,abc",
    chuKyNguoiNhanUrl: "data:image/png;base64,def",
    ghiChu: "",
    trangThai: "hop_le",
    createdAt: "2026-12-10T09:30:00Z",
    updatedAt: "2026-12-10T09:30:00Z",
    ...overrides,
  };
}

test("1. resolveOrderOutsourcePlan uu tien SL cat thuc te, tach dung Bo vs Ao le vs Khong In/Theu", () => {
  // Hang bo co tongSLThucTe = 405 (cat thuc te lon hon du kien 384)
  const m04 = makeLenhCat({ tongSL: 384, tongSLThucTe: 405 });
  const planBo = resolveOrderOutsourcePlan(m04);
  assert.equal(planBo.slCanGiao, 405);
  assert.equal(planBo.nguonSL, "cat_thuc_te");
  assert.equal(planBo.plans.may_ao.apDung, true);
  assert.equal(planBo.plans.may_quan.apDung, true);
  assert.equal(planBo.plans.in_theu.apDung, true);
  assert.equal(planBo.plans.may_ao.slCanGiao, 405);

  // Ao tru le M274: chi co May Ao, mien May Quan & In/Theu
  const m274 = makeLenhCat({
    id: "LC-2026-0274",
    maSP: "M274",
    loaiSP: "AoTru",
    tongSL: 400,
    tongSLThucTe: 0,
    phanCong: [
      makeCongDoan({ id: "may_ao", tenCongDoan: "May Áo", nguoiMa: "GC-TRU-007", nguoiTen: "Xưởng may anh Long", donGia: 15000 }),
    ],
  });
  const planAo = resolveOrderOutsourcePlan(m274);
  assert.equal(planAo.slCanGiao, 400);
  assert.equal(planAo.nguonSL, "du_kien");
  assert.equal(planAo.plans.may_ao.apDung, true);
  assert.equal(planAo.plans.may_quan.apDung, false);
  assert.equal(planAo.plans.in_theu.apDung, false);

  // Hang bo nhung In/Theu ghi Khong co (nhu BPJ-344)
  const bpj344 = makeLenhCat({
    id: "LC-2026-0368",
    maSP: "BPJ-344",
    ghiChu: "Bàn cắt 200 | In/Thêu: Không có.",
    phanCong: [
      makeCongDoan({ id: "may_ao", tenCongDoan: "May Áo", nguoiMa: "GC-TRU-005", nguoiTen: "Xưởng may trụ anh Thông", donGia: 15000 }),
      makeCongDoan({ id: "may_quan", tenCongDoan: "May Quần", nguoiMa: "GC-QUAN-003", nguoiTen: "Xưởng may quần anh Thơ", donGia: 9500 }),
    ],
  });
  const plan344 = resolveOrderOutsourcePlan(bpj344);
  assert.equal(plan344.plans.may_ao.apDung, true);
  assert.equal(plan344.plans.may_quan.apDung, true);
  assert.equal(plan344.plans.in_theu.apDung, false);
});

test("2. Cong don nhieu dot giao lech pha, mac dinh Thieu X can bu khi co loi, va cho phep Chot hoan tat", () => {
  const m04 = makeLenhCat({ tongSL: 400 });

  // Dot 1: In/theu giao du 400. May quan giao 2 dot = 400. May ao giao 395 dat + 5 loi.
  const recs: KiemDemRecord[] = [
    makeKD({ id: "KD-1", congDoan: "in_theu", tenXuong: "Xưởng thêu anh Vui", slDat: 400, slLoi: 0 }),
    makeKD({ id: "KD-2", congDoan: "may_quan", tenXuong: "Xưởng may quần chị Hương", slDat: 180, slLoi: 0, ngayGiaoThucTe: "2026-12-08T10:00" }),
    makeKD({ id: "KD-3", congDoan: "may_quan", tenXuong: "Xưởng may quần chị Hương", slDat: 220, slLoi: 0, ngayGiaoThucTe: "2026-12-10T14:00" }),
    makeKD({ id: "KD-4", congDoan: "may_ao", tenXuong: "Xưởng may tròn anh Chiến", slDat: 395, slLoi: 5 }),
    // 1 ban ghi nhap sai da bi Admin huy -> khong duoc tinh vao tong
    makeKD({ id: "KD-ERR", congDoan: "may_ao", slDat: 99, slLoi: 0, trangThai: "da_huy" }),
  ];

  const sum1 = buildOrderKiemDemSummary(m04, recs);
  assert.equal(sum1.stages.in_theu.status, "du");
  assert.equal(sum1.stages.may_quan.status, "du");
  assert.equal(sum1.stages.may_quan.soDotGiao, 2);
  // Mac dinh 395 dat + 5 loi < 400 dat -> Thieu 5 can bu!
  assert.equal(sum1.stages.may_ao.status, "thieu_can_bu");
  assert.equal(sum1.stages.may_ao.tongDat, 395);
  assert.equal(sum1.stages.may_ao.tongLoi, 5);
  assert.equal(sum1.stages.may_ao.conThieu, 5);
  assert.equal(sum1.overallStatus, "dang_giao_thieu");
  assert.equal(sum1.tongSoDotGiao, 4); // Bo qua ban ghi da_huy

  // Khi xuong bao het vai bu va kiem dem bam Chot hoan tat (chotHoanTat = true)
  const recsClosed: KiemDemRecord[] = [
    ...recs,
    makeKD({
      id: "KD-5",
      congDoan: "may_ao",
      slDat: 0,
      slLoi: 0,
      chotHoanTat: true,
      lyDoChot: "Xưởng báo hết vải bù 5 cái lỗi",
      ngayGiaoThucTe: "2026-12-12T16:00",
    }),
  ];
  const sum2 = buildOrderKiemDemSummary(m04, recsClosed);
  assert.equal(sum2.stages.may_ao.status, "chot_du_co_loi");
  assert.equal(sum2.stages.may_ao.daChotHoanTat, true);
  assert.equal(sum2.overallStatus, "hoan_tat_co_loi");
});

test("3. summarizeByWorkshop tong hop dung theo tung xuong & serialize DB giu nguyen anh/chu ky", () => {
  const m04 = makeLenhCat({ id: "LC-1", maSP: "M04", tongSL: 400 });
  const m274 = makeLenhCat({
    id: "LC-2",
    maSP: "M274",
    loaiSP: "AoTru",
    tongSL: 400,
    phanCong: [
      makeCongDoan({ id: "may_ao", tenCongDoan: "May Áo", nguoiMa: "GC-TRON-003", nguoiTen: "Xưởng may tròn anh Chiến", donGia: 13000 }),
    ],
  });

  const s1 = buildOrderKiemDemSummary(m04, [
    makeKD({ lenhCatId: "LC-1", congDoan: "may_ao", slDat: 400 }),
  ]);
  const s2 = buildOrderKiemDemSummary(m274, [
    makeKD({ lenhCatId: "LC-2", congDoan: "may_ao", slDat: 250, slLoi: 10 }),
  ]);

  const wsStats = summarizeByWorkshop([s1, s2]);
  const chien = wsStats.find((w) => w.tenXuong === "Xưởng may tròn anh Chiến")!;
  assert.equal(chien.soMaMayAo, 2);
  assert.equal(chien.soMaMayAoDu, 1);
  assert.equal(chien.slMayAoCan, 800);
  assert.equal(chien.slMayAoDat, 650);
  assert.equal(chien.slMayAoLoi, 10);
  assert.equal(chien.tongMaGiaoDu, 1);
  assert.equal(chien.tongMaConThieu, 1);

  const sample = makeKD({ id: "KD-DB-1" });
  const serialized = serializeKiemDemToDB(sample);
  const restored = normalizeKiemDemFromDB(serialized);
  assert.equal(restored.id, "KD-DB-1");
  assert.deepEqual(restored.hinhAnhUrls, ["https://cdn.example.com/a1.jpg"]);
  assert.equal(restored.chuKyNguoiGiaoUrl, "data:image/png;base64,abc");
  assert.equal(restored.chuKyNguoiNhanUrl, "data:image/png;base64,def");
});

test("4. Phan quyen outsource_checker cho Kim Chi (chi@mimin.vn / NV-011) va khong lo cho nhan su cham cong khac", () => {
  const chiByEmail = findUserByEmail("chi@mimin.vn");
  const chiByMa = findUserByMaNV("NV-011");
  assert.ok(chiByEmail);
  assert.equal(chiByEmail?.id, chiByMa?.id);
  assert.equal(chiByEmail?.role, "outsource_checker");

  // chi@mimin.vn chi duoc vao cham-cong & kiem-dem-gia-cong, khong co quyen xoa bang chung
  assert.deepEqual([...getAccessibleModules("outsource_checker")].sort(), ["cham-cong", "kiem-dem-gia-cong"]);
  assert.equal(canView("outsource_checker", "cham-cong"), true);
  assert.equal(canCreate("outsource_checker", "cham-cong"), true);
  assert.equal(canView("outsource_checker", "kiem-dem-gia-cong"), true);
  assert.equal(canCreate("outsource_checker", "kiem-dem-gia-cong"), true);
  assert.equal(canEdit("outsource_checker", "kiem-dem-gia-cong"), true);
  assert.equal(canDelete("outsource_checker", "kiem-dem-gia-cong"), false);
  assert.equal(canView("outsource_checker", "bang-luong"), false);
  assert.equal(canView("outsource_checker", "lenh-cat"), false);
  assert.equal(getDefaultLandingRoute("outsource_checker").replace(/\/$/, ""), "/kiem-dem-gia-cong");

  // Nhan su cham cong thuong (camthu, vi...) KHONG duoc xem kiem-dem-gia-cong
  assert.equal(canView("attendance", "kiem-dem-gia-cong"), false);

  // Auto-heal ma tran cu khong co kiem-dem-gia-cong
  const legacyMatrix = structuredClone(getEffectivePermissions());
  delete (legacyMatrix as Record<string, unknown>).outsource_checker;
  const healed = normalizeMatrix(legacyMatrix);
  assert.equal(healed.outsource_checker["kiem-dem-gia-cong"], "rcu");
  assert.equal(healed.outsource_checker["cham-cong"], "rcu");
});

test("5. resolveKiemDemQrAutofill tu dong dien SL tu cong doan Lenh cat & chong quet nham/trung", () => {
  const m04 = makeLenhCat({
    id: "LC-2026-0453",
    tongSL: 224,
    phanCong: [
      {
        ...makeCongDoan({
          id: "in_theu",
          tenCongDoan: "In/Thêu",
          nguoiMa: "GC-IN-006",
          nguoiTen: "Xưởng thêu anh Vui",
          donGia: 1500,
        }),
        trangThaiCD: "hoan_thanh",
        soLuongHoanThanh: 220,
        soLuongLoi: 4,
      },
      {
        ...makeCongDoan({
          id: "may_ao",
          tenCongDoan: "May áo",
          nguoiMa: "GC-TRU-005",
          nguoiTen: "THÔNG",
          donGia: 15500,
        }),
        trangThaiCD: "cho_giao",
        soLuongHoanThanh: 0,
      },
    ],
  });

  // Case A: Cong doan In/Theu da co so lieu thuc te (220 dat, 4 loi) tren Lenh cat -> auto lay dung 220 & 4
  const summaryA = buildOrderKiemDemSummary(m04, []);
  const resInTheu = resolveKiemDemQrAutofill({
    summary: summaryA,
    st: "in_theu",
    gc: "GC-IN-006",
    evidenceDataUrl: "data:image/jpeg;base64,slip",
  });
  assert.equal(resInTheu.ok, true);
  if (resInTheu.ok) {
    assert.equal(resInTheu.prefill.congDoan, "in_theu");
    assert.equal(resInTheu.prefill.sourceKind, "erp_stage");
    assert.equal(resInTheu.prefill.slDat, 220);
    assert.equal(resInTheu.prefill.slLoi, 4);
    assert.equal(resInTheu.prefill.nguoiGiao, "Xưởng thêu anh Vui");
    assert.equal(resInTheu.prefill.alreadyCompleted, false);
    assert.equal(resInTheu.prefill.evidenceDataUrl, "data:image/jpeg;base64,slip");
  }

  // Case B: Cong doan May Ao dang cho giao (0 SP) -> tu dong dien du 224 SP theo phieu QR
  const resMayAo = resolveKiemDemQrAutofill({
    summary: summaryA,
    st: "may_ao",
    gc: "GC-TRU-005",
  });
  assert.equal(resMayAo.ok, true);
  if (resMayAo.ok) {
    assert.equal(resMayAo.prefill.congDoan, "may_ao");
    assert.equal(resMayAo.prefill.sourceKind, "auto_remaining");
    assert.equal(resMayAo.prefill.slDat, 224);
    assert.equal(resMayAo.prefill.slLoi, 0);
    assert.equal(resMayAo.prefill.nguoiGiao, "THÔNG");
  }

  // Case C: Da nhan du 224 SP May Ao truoc do -> bao alreadyCompleted chong cong dup
  const summaryDone = buildOrderKiemDemSummary(m04, [
    makeKD({ lenhCatId: "LC-2026-0453", congDoan: "may_ao", slDat: 224, slLoi: 0 }),
  ]);
  const resDone = resolveKiemDemQrAutofill({
    summary: summaryDone,
    st: "may_ao",
    gc: "GC-TRU-005",
  });
  assert.equal(resDone.ok, true);
  if (resDone.ok) {
    assert.equal(resDone.prefill.alreadyCompleted, true);
    assert.equal(resDone.prefill.sourceKind, "already_completed");
  }

  // Case D: Quet nham phieu To Cat / QC khong phai phieu gia cong -> chan ro rang
  const resWrong = resolveKiemDemQrAutofill({
    summary: summaryA,
    st: "cat",
  });
  assert.equal(resWrong.ok, false);
});

test("6. buildKiemDemColorSizeRows va formatKiemDemColorSizeBreakdownNote tach dung mau, size va phan bo loi/thieu", () => {
  const m = makeLenhCat({
    id: "LC-2026-0453",
    loaiSP: "AoTru",
    tongSL: 224,
    dsMau: [
      {
        ten: "TRẮNG",
        maVai: "V-01",
        dinhMuc: 0.3,
        slDuKien: 224,
        ghiChu: "",
        img: "https://cdn.example.com/trang.jpg",
        phanBoSize: [
          { size: "L", sl: 56 },
          { size: "XL", sl: 84 },
          { size: "2XL", sl: 56 },
          { size: "3XL", sl: 28 },
        ],
      },
    ],
  });

  const rows = buildKiemDemColorSizeRows({
    lc: m,
    stage: "may_ao",
    slCanStage: 224,
    initialDat: 220,
    initialLoi: 2,
  });

  assert.equal(rows.length, 1);
  assert.equal(rows[0].tenMau, "TRẮNG");
  assert.equal(rows[0].sizes.length, 4);
  const sumDat = rows[0].sizes.reduce((s, z) => s + z.slDat, 0);
  const sumLoi = rows[0].sizes.reduce((s, z) => s + z.slLoi, 0);
  assert.equal(sumDat, 220);
  assert.equal(sumLoi, 2);

  const note = formatKiemDemColorSizeBreakdownNote(rows);
  assert.ok(note.includes("TRẮNG"));
  assert.ok(note.includes("3XL"));
  assert.ok(note.includes("Lỗi 2"));
  assert.ok(note.includes("Thiếu 2"));
});

test("7. Round-trip khoi phuc dung tung mau trung ten (TRẮNG x2) va trang thai Cho kiem dem lai khi chinh sua", () => {
  const lc456 = makeLenhCat({
    id: "LC-2026-0456",
    loaiSP: "BoTru",
    tongSL: 304,
    dsMau: [
      {
        ten: "TRẮNG",
        maVai: "V-01",
        dinhMuc: 0.3,
        slDuKien: 152,
        ghiChu: "",
        img: "",
        mauPhoi: ["ĐEN CM"],
        phanBoSize: [
          { size: "L", sl: 38 },
          { size: "XL", sl: 38 },
          { size: "2XL", sl: 38 },
          { size: "3XL", sl: 38 },
        ],
      },
      {
        ten: "TRẮNG",
        maVai: "V-01",
        dinhMuc: 0.3,
        slDuKien: 152,
        ghiChu: "",
        img: "",
        mauPhoi: ["CỎ ÚA 044"],
        phanBoSize: [
          { size: "L", sl: 38 },
          { size: "XL", sl: 38 },
          { size: "2XL", sl: 38 },
          { size: "3XL", sl: 38 },
        ],
      },
    ],
  });

  const rowsEdited = buildKiemDemColorSizeRows({
    lc: lc456,
    stage: "may_ao",
    slCanStage: 304,
    initialDat: 304,
    initialLoi: 0,
  });
  // Sau khi kiem dem: mau 1 thieu 2 o XL; mau 2 loi 1 o 3XL
  rowsEdited[0].sizes[1].slDat = 36;
  rowsEdited[1].sizes[3].slDat = 37;
  rowsEdited[1].sizes[3].slLoi = 1;

  const savedNote = `${PENDING_RECOUNT_TAG}\nKiểm hàng xong đợt 1\n${formatKiemDemColorSizeBreakdownNote(rowsEdited)}`;
  const rec = makeKD({
    lenhCatId: "LC-2026-0456",
    slDat: 301,
    slLoi: 1,
    ghiChu: savedNote,
  });

  assert.equal(isRecordPendingRecount(rec), true);
  assert.equal(stripMetadataFromKiemDemNote(rec.ghiChu), "Kiểm hàng xong đợt 1");

  const restored = extractKiemDemColorSizeRowsFromRecord({
    record: rec,
    lc: lc456,
    slCanStage: 304,
  });
  assert.equal(restored[0].sizes[1].slDat, 36);
  assert.equal(restored[0].sizes[1].slLoi, 0);
  assert.equal(restored[1].sizes[3].slDat, 37);
  assert.equal(restored[1].sizes[3].slLoi, 1);
});
