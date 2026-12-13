import test from "node:test";
import assert from "node:assert/strict";
import {
  productionStageRank,
  isCuttingStage,
  isInTheuStage,
  isMayStage,
  isQCStage,
  isKhuyNutStage,
  isUiStage,
  isDongGoiStage,
  isNhapKhoStage,
  getInTheuTarget,
} from "./production-stage-order";
import {
  analyzeBoDeliveryStatus,
  buildBoComponentTableCards,
  expandBoUiStages,
  normalizeBoUiPhanCong,
  resolveBoOutsourceReminderOptions,
  resolveInTheuScopeSummary,
  summarizeBoMayBranches,
  summarizeBoQcBranches,
} from "./bo-delivery-status";
import {
  buildChiTietMauFromSizes,
  congDoanKeTiep,
  congDoanTienQuyet,
  congDoanTruoc,
  ghepAoQuanTheoSize,
  kiemTraKhopBo,
  kiemTraTruocHoanThanh,
  laHangBo,
  sanSangChoCongDoan,
  scaleChiTietMauByTarget,
  sortPhanCongTheoQuyTrinh,
  thongKeLoiLenhCat,
  tinhTongKetCuoiLenhCat,
  tongHopChuyenKhauTheoMau,
  tranSoLuong,
} from "./data/cong-doan-helper";
import {
  buildDownstreamInitialInputsFromPrereq,
  canStageTransferReady,
  prepareStageTransfer,
} from "./stage-transition";
import { computeStageColorEntryProgress } from "./stage-color-progress";
import { applyStageColorEntries } from "./stage-color-input";
import type { LenhCat, CongDoanItem } from "./data/lenh-cat-store";

function makeStage(
  id: string,
  tenCongDoan: string,
  overrides: Record<string, unknown> = {}
): CongDoanItem {
  return {
    id,
    tenCongDoan,
    loaiNguoi: "noi_bo",
    nguoiMa: "NV001",
    nguoiTen: "Nhân sự test",
    donGia: 5000,
    soLuong: 500,
    thanhTien: 2500000,
    daThanhToan: 0,
    conLai: 2500000,
    trangThaiTT: "chua_tra",
    trangThaiCD: "cho_giao",
    ...overrides,
  } as CongDoanItem;
}

function makeOrder(overrides: Partial<LenhCat> = {}): LenhCat {
  return {
    id: "LC-TEST-001",
    loaiLenh: "HangNha",
    khachHang: "Nội bộ",
    loaiSP: "AoTru",
    maSP: "AT-001",
    tenSP: "Áo Trụ Test",
    tongSL: 500,
    tongSLThucTe: 500,
    hanHoanThanh: "2026-12-31",
    tiLeSize: "S:M:L",
    dsMau: [
      {
        ten: "Đen",
        maVai: "V-DEN",
        dinhMuc: 0.25,
        slDuKien: 300,
        ghiChu: "",
        img: "",
        phanBoSize: [
          { size: "S", sl: 100 },
          { size: "M", sl: 100 },
          { size: "L", sl: 100 },
        ],
      },
      {
        ten: "Trắng",
        maVai: "V-TRANG",
        dinhMuc: 0.25,
        slDuKien: 200,
        ghiChu: "",
        img: "",
        phanBoSize: [
          { size: "S", sl: 50 },
          { size: "M", sl: 100 },
          { size: "L", sl: 50 },
        ],
      },
    ],
    dsPhuLieu: [],
    phanCong: [],
    chiPhiCoDinh: {},
    phuTrachCat: "NV006",
    phuTrachSX: "NV008",
    ghiChu: "",
    trangThai: "DangCat",
    phienBanDinhMuc: 1,
    ngayTao: "2026-12-01",
    nguoiTao: "Admin",
    ...overrides,
  };
}

test("1. Stage rank & matchers lock strict 10-step workflow even when phanCong array is shuffled", () => {
  const cat = makeStage("cat", "Cắt");
  const dap = makeStage("dap", "Dập");
  const theu = makeStage("theu", "Thêu");
  const mayAo = makeStage("mayAo", "May Áo");
  const mayQuan = makeStage("mayQuan", "May Quần");
  const qc = makeStage("qc", "QC (Kiểm tra chất lượng)");
  const khuyNut = makeStage("khuyNut", "Khuy nút");
  const ui = makeStage("ui", "Ủi");
  const dongGoi = makeStage("dongGoi", "Đóng gói");
  const nhapKho = makeStage("nhapKho", "Nhập kho");

  assert.equal(isCuttingStage(cat), true);
  assert.equal(isInTheuStage(dap), true);
  assert.equal(isInTheuStage(theu), true);
  assert.equal(isMayStage(mayAo), true);
  assert.equal(isMayStage(mayQuan), true);
  assert.equal(isQCStage(qc), true);
  assert.equal(isKhuyNutStage(khuyNut), true);
  assert.equal(isUiStage(ui), true);
  assert.equal(isDongGoiStage(dongGoi), true);
  assert.equal(isNhapKhoStage(nhapKho), true);

  // Shuffle order (simulating UI preset ordering bugs like Khuy nút before QC)
  const shuffled = [dongGoi, khuyNut, nhapKho, mayQuan, qc, ui, cat, theu, mayAo, dap];
  const sorted = sortPhanCongTheoQuyTrinh(shuffled);
  const ranks = sorted.map((s) => productionStageRank(s));
  assert.deepEqual(ranks, [0, 1, 1, 2, 2, 3, 4, 5, 6, 7]);

  const lc = makeOrder({ loaiSP: "BoTru", phanCong: shuffled });
  const prereqOfUi = congDoanTienQuyet(lc, ui).map((s) => s.id);
  assert.deepEqual(prereqOfUi, ["khuyNut"]);

  const prereqOfQc = congDoanTienQuyet(lc, qc).map((s) => s.id).sort();
  assert.deepEqual(prereqOfQc, ["mayAo", "mayQuan"]);
});

test("2. Full 10-step calculation audit on 500-SP shirt order with parallel In+Theu and progressive defects", () => {
  const cat = makeStage("cat", "Cắt", { trangThaiCD: "hoan_thanh" });
  const stageIn = makeStage("in", "In", {
    trangThaiCD: "hoan_thanh",
    chiTietMau: [
      { mau: "Đen", soLuongNhan: 305, soLuongDat: 302, soLuongLoi: 3 },
      { mau: "Trắng", soLuongNhan: 205, soLuongDat: 203, soLuongLoi: 2 },
    ],
  });
  const stageTheu = makeStage("theu", "Thêu", {
    trangThaiCD: "hoan_thanh",
    chiTietMau: [
      { mau: "Đen", soLuongNhan: 305, soLuongDat: 300, soLuongLoi: 5 },
      { mau: "Trắng", soLuongNhan: 205, soLuongDat: 202, soLuongLoi: 3 },
    ],
  });
  const may = makeStage("may_ao", "May áo");
  const qc = makeStage("qc", "QC Kiểm tra chất lượng");
  const khuy = makeStage("khuy_nut", "Khuy nút");
  const ui = makeStage("ui", "Tổ Ủi");
  const dongGoi = makeStage("dong_goi", "Đóng gói");
  const nhapKho = makeStage("nhap_kho", "Nhập kho");

  const lc = makeOrder({
    tongSL: 500,
    tongSLThucTe: 510,
    dsMau: [
      {
        ten: "Đen",
        maVai: "V-DEN",
        dinhMuc: 0.25,
        slDuKien: 300,
        slThucTe: 305,
        ghiChu: "",
        img: "",
        phanBoSize: [{ size: "S", sl: 100 }, { size: "M", sl: 100 }, { size: "L", sl: 100 }],
        tyLeSizeChiTiet: {
          cat: [{ size: "S", sl: 102 }, { size: "M", sl: 103 }, { size: "L", sl: 100 }],
        },
      },
      {
        ten: "Trắng",
        maVai: "V-TRANG",
        dinhMuc: 0.25,
        slDuKien: 200,
        slThucTe: 205,
        ghiChu: "",
        img: "",
        phanBoSize: [{ size: "S", sl: 50 }, { size: "M", sl: 100 }, { size: "L", sl: 50 }],
        tyLeSizeChiTiet: {
          cat: [{ size: "S", sl: 52 }, { size: "M", sl: 103 }, { size: "L", sl: 50 }],
        },
      },
    ],
    phanCong: [cat, stageIn, stageTheu, may, qc, khuy, ui, dongGoi, nhapKho],
  });

  // Step 3: Tổ Cắt derives color totals accurately from TyLeSizeModal (510 SP)
  const catChiTiet = buildChiTietMauFromSizes(lc, "cat");
  assert.deepEqual(
    catChiTiet.map((c) => ({ mau: c.mau, dat: c.soLuongDat })),
    [
      { mau: "Đen", dat: 305 },
      { mau: "Trắng", dat: 205 },
    ]
  );
  cat.chiTietMau = catChiTiet;
  assert.equal(kiemTraTruocHoanThanh(lc, cat).slDat, 510);

  // Step 4 -> 5: May sees bottleneck from min(In=505, Theu=502) = 502 (NOT 505!)
  assert.equal(congDoanTruoc(lc, may)?.id, "theu");
  assert.equal(tranSoLuong(lc, may), 502);

  // Reject if May tries to report 505 (exceeding Thêu's 502)
  may.chiTietMau = [
    { mau: "Đen", soLuongNhan: 305, soLuongDat: 305, soLuongLoi: 0 },
    { mau: "Trắng", soLuongNhan: 200, soLuongDat: 200, soLuongLoi: 0 },
  ];
  assert.equal(kiemTraTruocHoanThanh(lc, may).ok, false);

  // Valid May: 498 good + 4 defect = 502
  may.chiTietMau = [
    { mau: "Đen", soLuongNhan: 300, soLuongDat: 298, soLuongLoi: 2 },
    { mau: "Trắng", soLuongNhan: 202, soLuongDat: 200, soLuongLoi: 2 },
  ];
  may.trangThaiCD = "hoan_thanh";
  may.soLuongHoanThanh = 498;
  assert.equal(kiemTraTruocHoanThanh(lc, may).ok, true);

  // Step 6: QC approves 485 good & rejects 13 defect; color breakdown MUST sum to exactly 485 & 13
  const scaledQC = scaleChiTietMauByTarget(may.chiTietMau, 485, 13, lc.dsMau);
  assert.equal(scaledQC.reduce((s, m) => s + m.soLuongDat, 0), 485);
  assert.equal(scaledQC.reduce((s, m) => s + m.soLuongLoi, 0), 13);
  qc.chiTietMau = scaledQC;
  qc.trangThaiCD = "hoan_thanh";
  qc.soLuongHoanThanh = 485;
  qc.soLuongDatCuoi = 485;
  qc.soLuongLoi = 13;

  // Step 7: Khuy nút cannot start before QC, can start once QC done; receives max 485
  assert.equal(sanSangChoCongDoan(lc, khuy), true);
  assert.equal(tranSoLuong(lc, khuy), 485);
  khuy.chiTietMau = scaleChiTietMauByTarget(qc.chiTietMau, 482, 3, lc.dsMau);
  assert.equal(kiemTraTruocHoanThanh(lc, khuy).ok, true);
  khuy.trangThaiCD = "hoan_thanh";
  khuy.soLuongHoanThanh = 482;

  // Step 8: Ủi receives max 482
  assert.equal(tranSoLuong(lc, ui), 482);
  ui.chiTietMau = scaleChiTietMauByTarget(khuy.chiTietMau, 480, 2, lc.dsMau);
  assert.equal(kiemTraTruocHoanThanh(lc, ui).ok, true);
  ui.trangThaiCD = "hoan_thanh";
  ui.soLuongHoanThanh = 480;

  // Step 9: Đóng gói receives max 480, delivers 478 good + 2 defect
  assert.equal(tranSoLuong(lc, dongGoi), 480);
  dongGoi.chiTietMau = scaleChiTietMauByTarget(ui.chiTietMau, 478, 2, lc.dsMau);
  assert.equal(kiemTraTruocHoanThanh(lc, dongGoi).ok, true);
  dongGoi.trangThaiCD = "hoan_thanh";
  dongGoi.soLuongHoanThanh = 478;

  // Step 10: Hoàn Thiện summary math
  const summary = tinhTongKetCuoiLenhCat(lc);
  assert.equal(summary.catThucTe, 510);
  assert.equal(summary.tongDat, 478);
  assert.equal(summary.haoHutThucTe, 32); // 510 - 478 = 32
  assert.equal(summary.finalStage?.id, "dong_goi");
  assert.equal(summary.daHoanThanhCuoi, true);

  const loiReport = thongKeLoiLenhCat(lc);
  assert.equal(loiReport.tongSLCat, 510);
  assert.equal(loiReport.khauLoiNhieuNhat?.congDoanId, "qc");
  assert.equal(loiReport.khauLoiNhieuNhat?.slLoi, 13);
});

test("3. Set (Hàng Bộ) QC size-pairing & leftover prevention", () => {
  const cat = makeStage("cat", "Cắt", {
    trangThaiCD: "hoan_thanh",
    soLuongHoanThanh: 400,
    chiTietMau: [
      { mau: "Đen", soLuongNhan: 240, soLuongDat: 240, soLuongLoi: 0 },
      { mau: "Navy", soLuongNhan: 160, soLuongDat: 160, soLuongLoi: 0 },
    ],
  });
  const mayAo = makeStage("may_ao", "May áo", {
    trangThaiCD: "hoan_thanh",
    soLuongHoanThanh: 398,
    chiTietMau: [
      { mau: "Đen", soLuongNhan: 240, soLuongDat: 238, soLuongLoi: 2 },
      { mau: "Navy", soLuongNhan: 160, soLuongDat: 160, soLuongLoi: 0 },
    ],
  });
  const mayQuan = makeStage("may_quan", "May quần", {
    trangThaiCD: "hoan_thanh",
    soLuongHoanThanh: 390,
    chiTietMau: [
      { mau: "Đen", soLuongNhan: 240, soLuongDat: 235, soLuongLoi: 5 },
      { mau: "Navy", soLuongNhan: 160, soLuongDat: 155, soLuongLoi: 5 },
    ],
  });
  const qc = makeStage("qc", "QC (Kiểm tra chất lượng)");
  const khuy = makeStage("khuy_nut", "Khuy nút");

  // Note: loaiLenh is HangNha (never "bo"), loaiSP is BoTru -> laHangBo MUST return true!
  const lc = makeOrder({
    loaiLenh: "HangNha",
    loaiSP: "BoTru",
    tongSL: 400,
    tongSLThucTe: 400,
    phanCong: [cat, mayAo, mayQuan, qc, khuy],
  });
  assert.equal(laHangBo(lc), true);

  // QC itself is allowed even when May Áo (398) !== May Quần (390)
  assert.equal(kiemTraKhopBo(lc, qc).ok, true);
  assert.equal(tranSoLuong(lc, qc), 390);

  // Khuy nút CANNOT start until QC finishes
  assert.equal(sanSangChoCongDoan(lc, khuy), false);

  // Size-based set pairing at QC:
  const denPair = ghepAoQuanTheoSize(
    [{ size: "S", sl: 60 }, { size: "M", sl: 118 }, { size: "L", sl: 60 }],
    [{ size: "S", sl: 59 }, { size: "M", sl: 120 }, { size: "L", sl: 56 }]
  );
  assert.equal(denPair.tongGhep, 233); // min(60,59)=59 + min(118,120)=118 + min(60,56)=56
  assert.deepEqual(denPair.aoDuSizes, [{ size: "S", sl: 1 }, { size: "L", sl: 4 }]);
  assert.deepEqual(denPair.quanDuSizes, [{ size: "M", sl: 2 }]);

  const navyPair = ghepAoQuanTheoSize(
    [{ size: "S", sl: 40 }, { size: "M", sl: 80 }, { size: "L", sl: 40 }],
    [{ size: "S", sl: 38 }, { size: "M", sl: 77 }, { size: "L", sl: 40 }]
  );
  assert.equal(navyPair.tongGhep, 155); // 38 + 77 + 40

  const tongBoQC = denPair.tongGhep + navyPair.tongGhep; // 388 Bộ (NOT 390 naive total!)
  assert.equal(tongBoQC, 388);

  qc.trangThaiCD = "hoan_thanh";
  qc.chiTietMau = [
    { mau: "Đen", soLuongNhan: 233, soLuongDat: 233, soLuongLoi: 0 },
    { mau: "Navy", soLuongNhan: 155, soLuongDat: 155, soLuongLoi: 0 },
  ];
  qc.soLuongHoanThanh = 388;

  // Once QC completes, downstream stages pass mismatch check and cap at 388 sets
  assert.equal(sanSangChoCongDoan(lc, khuy), true);
  assert.equal(kiemTraKhopBo(lc, khuy).ok, true);
  assert.equal(tranSoLuong(lc, khuy), 388);

  // Without QC stage at all, mismatched Áo vs Quần blocks Khuy nút
  const lcNoQc = makeOrder({
    loaiSP: "BoTru",
    phanCong: [cat, mayAo, mayQuan, khuy],
  });
  assert.equal(kiemTraKhopBo(lcNoQc, khuy).ok, false);
});

test("4. Validation guards: block missing color input, zero counts, and ignore synthetic nhap_kho placeholder", () => {
  const cat = makeStage("cat", "Cắt", {
    trangThaiCD: "hoan_thanh",
    chiTietMau: [
      { mau: "Đen", soLuongNhan: 300, soLuongDat: 300, soLuongLoi: 0 },
      { mau: "Trắng", soLuongNhan: 200, soLuongDat: 200, soLuongLoi: 0 },
    ],
  });
  const may = makeStage("may_ao", "May áo", { trangThaiCD: "dang_lam" });
  const nhapKho = makeStage("nhap_kho", "Nhập kho", {
    trangThaiCD: "hoan_thanh",
    soLuongHoanThanh: 500,
  });

  const lc = makeOrder({
    phanCong: [cat, may, nhapKho],
  });

  // Missing chiTietMau when order has real colors -> blocked
  assert.equal(kiemTraTruocHoanThanh(lc, may).ok, false);

  // Zero good + zero defect -> blocked
  may.chiTietMau = [
    { mau: "Đen", soLuongNhan: 300, soLuongDat: 0, soLuongLoi: 0 },
    { mau: "Trắng", soLuongNhan: 200, soLuongDat: 0, soLuongLoi: 0 },
  ];
  assert.equal(kiemTraTruocHoanThanh(lc, may).ok, false);

  // Summary must ignore placeholder nhap_kho and report actual cutting stage (500), not premature finished state
  const summary = tinhTongKetCuoiLenhCat(lc);
  assert.equal(summary.finalStage?.id, "cat");
  assert.equal(summary.tongDat, 500);
});

test("5. Stage transfer & shortfall-as-defect recording from To Cat -> In/Theu -> To May", () => {
  const cat = makeStage("cat", "Cắt", {
    trangThaiCD: "dang_lam",
    chiTietMau: [
      { mau: "Đen", soLuongNhan: 320, soLuongDat: 300, soLuongLoi: 0 },
      { mau: "Trắng", soLuongNhan: 320, soLuongDat: 310, soLuongLoi: 0 },
    ],
  });
  const inTheu = makeStage("in_theu", "In / Thêu", { trangThaiCD: "cho_giao" });
  const mayAo = makeStage("may_ao", "May áo", { trangThaiCD: "cho_giao" });

  const lc = makeOrder({
    tongSL: 640,
    dsMau: [
      { ten: "Đen", maVai: "V-DEN", dinhMuc: 0.25, slDuKien: 320, ghiChu: "", img: "", phanBoSize: [{ size: "L", sl: 320 }] },
      { ten: "Trắng", maVai: "V-TRANG", dinhMuc: 0.25, slDuKien: 320, ghiChu: "", img: "", phanBoSize: [{ size: "L", sl: 320 }] },
    ],
    phanCong: [cat, inTheu, mayAo],
  });

  // Next stage shown MUST be In / Thêu (because lc has In/Thêu)
  assert.equal(congDoanKeTiep(lc, cat).label, "In / Thêu");

  // If order skips In/Thêu, next stage from Cắt MUST directly be May áo
  const lcNoIntd = makeOrder({ ...lc, phanCong: [cat, mayAo] });
  assert.equal(congDoanKeTiep(lcNoIntd, cat).label, "May áo");

  // Before transfer: In/Thêu is locked
  assert.equal(sanSangChoCongDoan(lc, inTheu), false);

  // All colors entered, but 610 < 640 -> shortfall 30 auto-recorded as Lỗi
  const planCat = prepareStageTransfer({
    lc,
    pc: cat,
    nextStatus: "hoan_thanh",
    userName: "Anh Sang",
  });
  assert.equal(planCat.ok, true);
  assert.equal(planCat.summary.daNhapDuMau, true);
  assert.equal(planCat.summary.slDat, 610);
  assert.equal(planCat.summary.slLoi, 30);
  assert.equal(planCat.patchData?.soLuongHoanThanh, 610);
  assert.equal(planCat.patchData?.soLuongLoi, 30);
  assert.deepEqual(
    planCat.patchData?.chiTietMau.map((c) => ({ mau: c.mau, dat: c.soLuongDat, loi: c.soLuongLoi })),
    [
      { mau: "Đen", dat: 300, loi: 20 },
      { mau: "Trắng", dat: 310, loi: 10 },
    ]
  );

  // Apply transfer to Cat -> In/Thêu immediately becomes ready & sees ceiling 610
  const catDone: CongDoanItem = { ...cat, ...(planCat.patchData as any) };
  const lcAfterCat = makeOrder({ ...lc, phanCong: [catDone, inTheu, mayAo] });
  assert.equal(sanSangChoCongDoan(lcAfterCat, inTheu), true);
  assert.equal(tranSoLuong(lcAfterCat, inTheu), 610);

  // If user tries to transfer In/Thêu with only 1 of 2 colors entered without confirming -> cancelled
  const inTheuPartial: CongDoanItem = {
    ...inTheu,
    trangThaiCD: "dang_lam",
    chiTietMau: [{ mau: "Đen", soLuongNhan: 300, soLuongDat: 295, soLuongLoi: 5 }],
  };
  const lcPartial = makeOrder({ ...lcAfterCat, phanCong: [catDone, inTheuPartial, mayAo] });
  const cancelledPlan = prepareStageTransfer({
    lc: lcPartial,
    pc: inTheuPartial,
    confirmFn: () => false,
  });
  assert.equal(cancelledPlan.ok, false);
  assert.equal(cancelledPlan.cancelled, true);

  // With confirm = true -> missing color (Trắng 310) is recorded as Lỗi so total Lỗi = 5 + 310 = 315, Đạt = 295, and transfers to May áo
  const confirmedPlan = prepareStageTransfer({
    lc: lcPartial,
    pc: inTheuPartial,
    confirmFn: () => true,
  });
  assert.equal(confirmedPlan.ok, true);
  assert.equal(confirmedPlan.nextInfo.label, "May áo");
  assert.equal(confirmedPlan.summary.slDat, 295);
  assert.equal(confirmedPlan.summary.slLoi, 315);
  assert.equal(tongHopChuyenKhauTheoMau(lcPartial, inTheuPartial).mauChuaNhap.length, 1);
});

test("6. Duplicate color names (XANH NHỚT 069 x2) track per-index quantities independently", () => {
  const cat = makeStage("cat", "Cắt", { trangThaiCD: "dang_lam" });
  const inTheu = makeStage("in_theu", "In / Thêu");
  const baseLc = makeOrder({
    tongSL: 240,
    dsMau: [
      {
        ten: "CỎ ÚA 044", maVai: "VAI-1", dinhMuc: 0.25, slDuKien: 80, ghiChu: "", img: "",
        phanBoSize: [{ size: "L", sl: 40 }, { size: "XL", sl: 40 }],
      },
      {
        ten: "XANH NHỚT 069", maVai: "VAI-2", dinhMuc: 0.25, slDuKien: 80, ghiChu: "", img: "",
        phanBoSize: [{ size: "L", sl: 40 }, { size: "XL", sl: 40 }],
      },
      {
        ten: "XANH NHỚT 069", maVai: "VAI-3", dinhMuc: 0.25, slDuKien: 80, ghiChu: "", img: "",
        phanBoSize: [{ size: "L", sl: 40 }, { size: "XL", sl: 40 }],
      },
    ],
    phanCong: [cat, inTheu],
  });

  // Save color #0 (CỎ ÚA 044)
  const step0 = applyStageColorEntries(baseLc, [{
    pcId: "cat",
    mauIdx: 0,
    data: { mau: "CỎ ÚA 044", mauIdx: 0, soLuongNhan: 80, soLuongDat: 80, soLuongLoi: 0, sizes: [{ size: "L", sl: 40 }, { size: "XL", sl: 40 }] },
  }]).lc;
  // Save color #1 (first XANH NHỚT 069)
  const step1 = applyStageColorEntries(step0, [{
    pcId: "cat",
    mauIdx: 1,
    data: { mau: "XANH NHỚT 069", mauIdx: 1, soLuongNhan: 80, soLuongDat: 78, soLuongLoi: 2, sizes: [{ size: "L", sl: 39 }, { size: "XL", sl: 39 }] },
  }]).lc;

  // Color #2 (second XANH NHỚT 069) must still be considered NOT entered yet!
  const partialCheck = tongHopChuyenKhauTheoMau(step1, step1.phanCong![0]);
  assert.equal(partialCheck.daNhapDuMau, false);
  assert.equal(partialCheck.soMauDaNhap, 2);

  // Save color #2 (second XANH NHỚT 069) -> only dsMau[2] updates, dsMau[1] stays 78
  const step2 = applyStageColorEntries(step1, [{
    pcId: "cat",
    mauIdx: 2,
    data: { mau: "XANH NHỚT 069", mauIdx: 2, soLuongNhan: 80, soLuongDat: 80, soLuongLoi: 0, sizes: [{ size: "L", sl: 40 }, { size: "XL", sl: 40 }] },
  }]).lc;

  assert.deepEqual(step2.dsMau[1].tyLeSizeChiTiet?.cat, [{ size: "L", sl: 39 }, { size: "XL", sl: 39 }]);
  assert.deepEqual(step2.dsMau[2].tyLeSizeChiTiet?.cat, [{ size: "L", sl: 40 }, { size: "XL", sl: 40 }]);

  const fullCheck = tongHopChuyenKhauTheoMau(step2, step2.phanCong![0]);
  assert.equal(fullCheck.ok, true);
  assert.equal(fullCheck.daNhapDuMau, true);
  assert.equal(fullCheck.soMauDaNhap, 3);
  assert.equal(fullCheck.slDat, 238);
  assert.equal(fullCheck.slLoi, 2);
});


test("7. Order still at To Cat does NOT unlock Hoan Thien stages (Khuy nut / Ui / Dong goi)", () => {
  const cat = makeStage("cat", "Cắt bộ", { trangThaiCD: "dang_lam" });
  const inTheu = makeStage("in_theu", "Thêu", { trangThaiCD: "cho_giao" });
  const mayAo = makeStage("may_ao", "May áo", { trangThaiCD: "cho_giao" });
  const qc = makeStage("qc", "QC (Kiểm hàng)", { trangThaiCD: "cho_giao" });
  const khuyNut = makeStage("khuy_nut", "Khuy nút", { trangThaiCD: "cho_giao" });
  const ui = makeStage("ui", "Ủi", { trangThaiCD: "cho_giao" });
  const dongGoi = makeStage("dong_goi", "Đóng gói", { trangThaiCD: "cho_giao" });
  const lc = makeOrder({
    phanCong: [cat, inTheu, mayAo, qc, khuyNut, ui, dongGoi],
  });

  const htPCs = [khuyNut, ui, dongGoi];
  assert.equal(
    htPCs.some((pc) => sanSangChoCongDoan(lc, pc)),
    false
  );

  // Only after QC completes does Khuy nut (first stage of Hoan Thien) unlock
  const catDone = makeStage("cat", "Cắt bộ", { trangThaiCD: "hoan_thanh", soLuongHoanThanh: 400 });
  const inTheuDone = makeStage("in_theu", "Thêu", { trangThaiCD: "hoan_thanh", soLuongHoanThanh: 400 });
  const mayDone = makeStage("may_ao", "May áo", { trangThaiCD: "hoan_thanh", soLuongHoanThanh: 400 });
  const qcDone = makeStage("qc", "QC (Kiểm hàng)", { trangThaiCD: "hoan_thanh", soLuongHoanThanh: 400 });
  const lcAfterQC = makeOrder({
    phanCong: [catDone, inTheuDone, mayDone, qcDone, khuyNut, ui, dongGoi],
  });
  assert.equal(sanSangChoCongDoan(lcAfterQC, khuyNut), true);
  assert.equal(sanSangChoCongDoan(lcAfterQC, ui), false);
});


test("8. Set Bo with In/Theu Chi Ao unlocks May quan straight after Cat and keeps reminder until Quan arrives for QC -> Khuy nut", () => {
  const cat = makeStage("cat", "Cắt", {
    trangThaiCD: "hoan_thanh",
    soLuongHoanThanh: 400,
    chiTietMau: [{ mau: "Đen", soLuongNhan: 400, soLuongDat: 400, soLuongLoi: 0 }],
  });
  const inTheuAo = makeStage("in_theu_ao", "Thêu Áo", { trangThaiCD: "cho_giao" });
  const mayAo = makeStage("may_ao", "May áo", { trangThaiCD: "cho_giao", nguoiMa: "GC-TRON-001", nguoiTen: "Xưởng may tròn anh Trai" });
  const mayQuan = makeStage("may_quan", "May quần", { trangThaiCD: "cho_giao", nguoiMa: "GC-QUAN-001", nguoiTen: "Xưởng may quần chị Dung" });
  const qc = makeStage("qc", "QC", { trangThaiCD: "cho_giao" });
  const khuyNut = makeStage("khuy_nut", "Khuy nút", { trangThaiCD: "cho_giao" });

  assert.equal(getInTheuTarget(inTheuAo), "ao");

  const lcAfterCat = makeOrder({
    loaiSP: "BoTru",
    phanCong: [cat, inTheuAo, mayAo, mayQuan, qc, khuyNut],
  });

  // Immediately after Cat: In/Theu Ao AND May quan are ready in parallel; May ao must wait for Thêu Áo
  assert.equal(sanSangChoCongDoan(lcAfterCat, inTheuAo), true);
  assert.equal(sanSangChoCongDoan(lcAfterCat, mayQuan), true);
  assert.equal(sanSangChoCongDoan(lcAfterCat, mayAo), false);
  assert.deepEqual(
    congDoanKeTiep(lcAfterCat, cat).stages.map((s) => s.id),
    ["in_theu_ao", "may_quan"]
  );
  assert.deepEqual(
    congDoanKeTiep(lcAfterCat, inTheuAo).stages.map((s) => s.id),
    ["may_ao"]
  );
  assert.equal(tranSoLuong(lcAfterCat, mayQuan), 400);

  // Thêu Áo finishes first (delivers to company -> To May), while May quần hasn't delivered yet
  const inTheuAoDone = makeStage("in_theu_ao", "Thêu Áo", {
    trangThaiCD: "hoan_thanh",
    soLuongHoanThanh: 395,
    chiTietMau: [{ mau: "Đen", soLuongNhan: 400, soLuongDat: 395, soLuongLoi: 5 }],
  });
  const lcAfterTheuAo = makeOrder({
    loaiSP: "BoTru",
    phanCong: [cat, inTheuAoDone, mayAo, mayQuan, qc, khuyNut],
  });
  assert.equal(sanSangChoCongDoan(lcAfterTheuAo, mayAo), true);
  assert.equal(tranSoLuong(lcAfterTheuAo, mayAo), 395);

  const reminderAfterTheu = analyzeBoDeliveryStatus(lcAfterTheuAo);
  assert.ok(reminderAfterTheu);
  assert.equal(reminderAfterTheu.arrivedComponent, "ao");
  assert.equal(reminderAfterTheu.waitingComponent, "quan");
  assert.equal(reminderAfterTheu.waitingPC.id, "may_quan");
  assert.ok(reminderAfterTheu.phone && reminderAfterTheu.phone.length >= 9);

  // May áo finishes QC, while May quần still hasn't delivered -> Khuy nút MUST stay locked & reminder remains active
  const mayAoDone = makeStage("may_ao", "May áo", { trangThaiCD: "hoan_thanh", soLuongHoanThanh: 390 });
  const lcAoAtQC = makeOrder({
    loaiSP: "BoTru",
    phanCong: [cat, inTheuAoDone, mayAoDone, mayQuan, qc, khuyNut],
  });
  assert.equal(sanSangChoCongDoan(lcAoAtQC, khuyNut), false);
  assert.equal(analyzeBoDeliveryStatus(lcAoAtQC)?.waitingComponent, "quan");

  // Once Quần arrives and passes QC (qc = hoan_thanh), Khuy nút unlocks & reminder clears
  const mayQuanDone = makeStage("may_quan", "May quần", { trangThaiCD: "hoan_thanh", soLuongHoanThanh: 392 });
  const qcDone = makeStage("qc", "QC", { trangThaiCD: "hoan_thanh", soLuongHoanThanh: 390 });
  const lcBothAtQC = makeOrder({
    loaiSP: "BoTru",
    phanCong: [cat, inTheuAoDone, mayAoDone, mayQuanDone, qcDone, khuyNut],
  });
  assert.equal(analyzeBoDeliveryStatus(lcBothAtQC), null);
  assert.equal(sanSangChoCongDoan(lcBothAtQC, khuyNut), true);
});

test("9. Set Bo with In/Theu Nguyen bo blocks BOTH May ao and May quan until In/Theu completes", () => {
  const cat = makeStage("cat", "Cắt", { trangThaiCD: "hoan_thanh", soLuongHoanThanh: 300 });
  const inTheuBo = makeStage("in_theu", "In/Thêu", { trangThaiCD: "dang_lam" });
  const mayAo = makeStage("may_ao", "May áo", { trangThaiCD: "cho_giao" });
  const mayQuan = makeStage("may_quan", "May quần", { trangThaiCD: "cho_giao" });

  assert.equal(getInTheuTarget(inTheuBo), "bo");

  const lc = makeOrder({ loaiSP: "BoTru", phanCong: [cat, inTheuBo, mayAo, mayQuan] });
  assert.equal(sanSangChoCongDoan(lc, mayAo), false);
  assert.equal(sanSangChoCongDoan(lc, mayQuan), false);
  assert.deepEqual(congDoanKeTiep(lc, inTheuBo).stages.map((s) => s.id), ["may_ao", "may_quan"]);
});

test("10. Set Bo with In/Theu Chi Quan unlocks May ao immediately after Cat while May quan waits for In/Theu Quan", () => {
  const cat = makeStage("cat", "Cắt", { trangThaiCD: "hoan_thanh", soLuongHoanThanh: 300 });
  const inTheuQuan = makeStage("in_theu_quan", "Thêu Quần", { trangThaiCD: "dang_lam" });
  const mayAo = makeStage("may_ao", "May áo", { trangThaiCD: "cho_giao" });
  const mayQuan = makeStage("may_quan", "May quần", { trangThaiCD: "cho_giao" });

  assert.equal(getInTheuTarget(inTheuQuan), "quan");

  const lc = makeOrder({ loaiSP: "BoCoTron", phanCong: [cat, inTheuQuan, mayAo, mayQuan] });
  assert.equal(sanSangChoCongDoan(lc, mayAo), true);
  assert.equal(sanSangChoCongDoan(lc, mayQuan), false);
  assert.deepEqual(congDoanKeTiep(lc, inTheuQuan).stages.map((s) => s.id), ["may_quan"]);
});

test("11. summarizeBoMayBranches separates Ao vs Quan assignees and clearly flags waiting on Theu Ao", () => {
  const cat = makeStage("cat", "Cắt bộ", { trangThaiCD: "hoan_thanh", soLuongHoanThanh: 750 });
  const inTheuAo = makeStage("in_theu_ao", "Thêu Áo", { trangThaiCD: "cho_giao", nguoiTen: "Xưởng thêu chị Hạnh" });
  const mayAo = makeStage("may_ao", "May áo", { trangThaiCD: "cho_giao", nguoiMa: "GC-TRON-001", nguoiTen: "Xưởng may tròn anh Trai" });
  const mayQuan = makeStage("may_quan", "May quần", { trangThaiCD: "cho_giao", nguoiMa: "GC-QUAN-001", nguoiTen: "Xưởng may quần chị Dung" });

  // Ngay cả khi loại SP bị chọn là AoCoTron trên BỘ, laHangBo vẫn tách rõ Áo & Quần và báo chờ Thêu Áo
  const lc = makeOrder({ loaiSP: "AoCoTron", tenSP: "BỘ TRÒN CHẠY DÂY PHỐI ĐỎ", phanCong: [cat, inTheuAo, mayAo, mayQuan] });
  const summaryInitial = summarizeBoMayBranches(lc);
  assert.ok(summaryInitial);
  assert.equal(summaryInitial.quan.ready, true);
  assert.equal(summaryInitial.quan.contractorName, "Xưởng may quần chị Dung");
  assert.equal(summaryInitial.ao.ready, false);
  assert.equal(summaryInitial.ao.contractorName, "Xưởng may tròn anh Trai");
  assert.deepEqual(summaryInitial.ao.waitingPrereqLabels, ["Thêu Áo"]);
  assert.equal(summaryInitial.badgeText, "Quần may trước · Áo đang Thêu Áo");
  assert.equal(summaryInitial.badgeTone, "amber");

  // Khi Quần đã may xong giao QC còn Thêu Áo chưa xong -> vẫn báo Quần đã giao · Áo đang Thêu Áo
  const mayQuanAtQC = makeStage("may_quan", "May quần", { trangThaiCD: "cho_qc", nguoiMa: "GC-QUAN-001", nguoiTen: "Xưởng may quần chị Dung" });
  const summaryQuanDone = summarizeBoMayBranches(makeOrder({ loaiSP: "AoCoTron", phanCong: [cat, inTheuAo, mayAo, mayQuanAtQC] }));
  assert.equal(summaryQuanDone?.badgeText, "Quần đã giao · Áo đang Thêu Áo");

  // Khi Thêu Áo đã hoàn thành -> nhánh Áo mở khóa, đồng thời nhắc Chờ Áo nếu Quần đã xong
  const inTheuAoDone = makeStage("in_theu_ao", "Thêu Áo", { trangThaiCD: "hoan_thanh" });
  const summaryAoUnlocked = summarizeBoMayBranches(makeOrder({ loaiSP: "AoCoTron", phanCong: [cat, inTheuAoDone, mayAo, mayQuanAtQC] }));
  assert.equal(summaryAoUnlocked?.ao.ready, true);
  assert.equal(summaryAoUnlocked?.badgeText, "Quần đã giao · Chờ Áo");
  assert.equal(summaryAoUnlocked?.badgeTone, "sky");
});

test("12. resolveInTheuScopeSummary flags Chi theu Ao / Chi in Quan on Bo orders and hides for single Ao orders", () => {
  const mayAo = makeStage("may_ao", "May áo");
  const mayQuan = makeStage("may_quan", "May quần");

  const boTheuAo = makeOrder({
    loaiSP: "AoCoTron",
    tenSP: "BỘ TRÒN CHẠY DÂY PHỐI ĐỎ",
    phanCong: [makeStage("in_theu_ao", "Thêu Áo"), mayAo, mayQuan],
  });
  const scopeAo = resolveInTheuScopeSummary(boTheuAo);
  assert.ok(scopeAo);
  assert.equal(scopeAo.scope, "ao");
  assert.equal(scopeAo.badgeLabel, "Chỉ thêu Áo");
  assert.equal(scopeAo.subHint, "Quần chuyển May quần");

  const boInQuan = makeOrder({
    loaiSP: "BoTru",
    phanCong: [makeStage("in_theu_quan", "In Quần"), mayAo, mayQuan],
  });
  const scopeQuan = resolveInTheuScopeSummary(boInQuan);
  assert.equal(scopeQuan?.scope, "quan");
  assert.equal(scopeQuan?.badgeLabel, "Chỉ in Quần");
  assert.equal(scopeQuan?.subHint, "Áo chuyển May áo");

  const boFull = makeOrder({
    loaiSP: "BoCoTron",
    phanCong: [makeStage("in_theu", "Thêu"), mayAo, mayQuan],
  });
  assert.equal(resolveInTheuScopeSummary(boFull)?.scope, "bo");
  assert.equal(resolveInTheuScopeSummary(boFull)?.badgeLabel, "Nguyên bộ");

  const aoLe = makeOrder({
    loaiSP: "AoTru",
    phanCong: [makeStage("in_theu", "Thêu"), mayAo],
  });
  assert.equal(resolveInTheuScopeSummary(aoLe), null);
});

test("13. resolveBoOutsourceReminderOptions returns selectable May Ao & May Quan options for Bo progress reminders", () => {
  const mayAo = makeStage("may_ao", "May áo", { trangThaiCD: "dang_lam", nguoiMa: "GC-TRON-001", nguoiTen: "Xưởng may anh Lang" });
  const mayQuan = makeStage("may_quan", "May quần", { trangThaiCD: "dang_lam", nguoiMa: "GC-QUAN-001", nguoiTen: "Xưởng may quần chị Dung" });

  const lc = makeOrder({ loaiSP: "AoCoTron", tenSP: "BỘ TRÒN CHẠY DÂY PHỐI ĐỎ", phanCong: [mayAo, mayQuan] });
  const options = resolveBoOutsourceReminderOptions(lc);
  assert.equal(options.length, 2);
  assert.deepEqual(options.map((o) => o.component), ["ao", "quan"]);
  assert.equal(options[0].label, "Gia công May Áo");
  assert.equal(options[1].label, "Gia công May Quần");
  assert.equal(options[0].contractorName, "Xưởng may anh Lang");
  assert.equal(options[1].contractorName, "Xưởng may quần chị Dung");
  assert.ok(options[1].defaultMessage.includes("May Quần"));

  // Khi cả 2 đều hoàn thành thì ẩn nút nhắc
  const lcDone = makeOrder({
    loaiSP: "BoTru",
    phanCong: [
      makeStage("may_ao", "May áo", { trangThaiCD: "hoan_thanh" }),
      makeStage("may_quan", "May quần", { trangThaiCD: "hoan_thanh" }),
    ],
  });
  assert.equal(resolveBoOutsourceReminderOptions(lcDone).length, 0);
});

test("14. summarizeBoQcBranches and QC transfer readiness support early QC check of Quan before Ao arrives", () => {
  const mayAoDoing = makeStage("may_ao", "May áo", { trangThaiCD: "dang_lam", nguoiTen: "Xưởng may anh Lang" });
  const mayQuanAtQc = makeStage("may_quan", "May quần", {
    trangThaiCD: "cho_qc",
    nguoiTen: "Xưởng may quần chị Dung",
    chiTietMau: [
      { mau: "Đen", soLuongNhan: 250, soLuongDat: 245, soLuongLoi: 5 },
      { mau: "Trắng", soLuongNhan: 250, soLuongDat: 250, soLuongLoi: 0 },
    ],
  });
  const qc = makeStage("qc", "QC", { trangThaiCD: "cho_giao" });

  const lcQuanFirst = makeOrder({
    loaiSP: "AoCoTron",
    dsMau: [
      { ten: "Đen", maVai: "VAI-01", dinhMuc: 0.25, slDuKien: 250, phanBoSize: [], ghiChu: "", img: "" },
      { ten: "Trắng", maVai: "VAI-02", dinhMuc: 0.25, slDuKien: 250, phanBoSize: [], ghiChu: "", img: "" },
    ],
    phanCong: [mayAoDoing, mayQuanAtQc, qc],
  });

  const qcSummary1 = summarizeBoQcBranches(lcQuanFirst);
  assert.ok(qcSummary1);
  assert.equal(qcSummary1.quan.arrived, true);
  assert.equal(qcSummary1.quan.qcLabel, "Đã về QC");
  assert.equal(qcSummary1.ao.arrived, false);
  assert.equal(qcSummary1.ao.qcLabel, "Chưa về (Đang may)");
  assert.equal(qcSummary1.bothDelivered, false);
  assert.equal(canStageTransferReady({ lc: lcQuanFirst, stage: "qc", tt: "cho_giao", checkPCs: [mayAoDoing, mayQuanAtQc] }), true);

  // Sau khi QC đã chốt Đạt Quần (hoan_thanh), và Áo mới chuyển về cho_qc nhưng chưa nhập SL kiểm -> chờ nhập Áo
  const mayQuanDone = makeStage("may_quan", "May quần", {
    trangThaiCD: "hoan_thanh",
    chiTietMau: mayQuanAtQc.chiTietMau,
  });
  const mayAoAtQcNoData = makeStage("may_ao", "May áo", { trangThaiCD: "cho_qc", nguoiTen: "Xưởng may anh Lang" });
  const lcAoJustArrived = { ...lcQuanFirst, phanCong: [mayAoAtQcNoData, mayQuanDone, { ...qc, trangThaiCD: "dang_lam" as const }] };
  const qcSummary2 = summarizeBoQcBranches(lcAoJustArrived);
  assert.equal(qcSummary2?.quan.qcLabel, "Đã kiểm Đạt");
  assert.equal(qcSummary2?.ao.qcLabel, "Đã về QC");
  assert.equal(qcSummary2?.bothDelivered, true);
  assert.equal(canStageTransferReady({ lc: lcAoJustArrived, stage: "qc", tt: "dang_lam", checkPCs: [mayAoAtQcNoData, mayQuanDone] }), false);
});

test("15. buildBoComponentTableCards tach 2 the QUAN va AO doc lap cho Bo Tru / Bo Tron o To May va QC", () => {
  const lc = makeOrder({
    loaiSP: "BoCoTron",
    tenSP: "BỘ TRÒN CHẠY DÂY PHỐI ĐỎ",
    phanCong: [
      makeStage("cat", "Cắt bộ", { trangThaiCD: "hoan_thanh", soLuongHoanThanh: 750 }),
      makeStage("in_theu_ao", "In Áo", { trangThaiCD: "hoan_thanh", soLuongHoanThanh: 750 }),
      makeStage("may_ao", "May áo", {
        trangThaiCD: "dang_lam",
        nguoiTen: "Xưởng may anh Long",
        soLuongHoanThanh: 0,
        soLuongLoi: 0,
      }),
      makeStage("may_quan", "May quần", {
        trangThaiCD: "hoan_thanh",
        nguoiTen: "Xưởng may quần chị Dung",
        soLuongHoanThanh: 750,
        soLuongLoi: 0,
      }),
      makeStage("qc", "QC (Kiểm hàng)", { trangThaiCD: "dang_lam" }),
    ],
  });

  const mayCards = buildBoComponentTableCards({ lc, stage: "may" });
  assert.ok(mayCards);
  assert.equal(mayCards[0].componentLabel, "QUẦN");
  assert.equal(mayCards[0].slDat, 750);
  assert.equal(mayCards[0].slLoi, 0);
  assert.equal(mayCards[0].statusText, "Hoàn thành");
  assert.equal(mayCards[0].contractorName, "Xưởng may quần chị Dung");

  assert.equal(mayCards[1].componentLabel, "ÁO");
  assert.equal(mayCards[1].slDat, 0);
  assert.equal(mayCards[1].slLoi, 0);
  assert.equal(mayCards[1].statusText, "Đang làm");
  assert.equal(mayCards[1].contractorName, "Xưởng may anh Long");

  const qcCards = buildBoComponentTableCards({ lc, stage: "qc" });
  assert.ok(qcCards);
  assert.equal(qcCards[0].componentLabel, "QUẦN");
  assert.equal(qcCards[0].slDat, 750);
  assert.equal(qcCards[0].statusText, "Đã kiểm Đạt");
  assert.equal(qcCards[1].componentLabel, "ÁO");
  assert.equal(qcCards[1].slDat, 0);
  assert.equal(qcCards[1].statusText, "Chưa về (Đang may)");
  assert.equal(buildBoComponentTableCards({ lc, stage: "lenh-cat" }), null);
});

test("16. To Ui Hang Bo tu dong tach ui_ao & ui_quan, hien 2 the QUAN/AO, ke thua SL rieng va ghep bo sang Dong goi", () => {
  const baseOrder = makeOrder({
    loaiSP: "BoCoTron",
    tenSP: "BỘ TRÒN CHẠY DÂY PHỐI ĐỎ",
    tongSL: 300,
    dsMau: [
      {
        ten: "CÀ PHÊ",
        maSKU: "VAI-17",
        slDuKien: 150,
        slThucTe: 150,
        phanBoSize: [
          { size: "XL", sl: 50 },
          { size: "2XL", sl: 50 },
          { size: "3XL", sl: 50 },
        ],
        tyLeSizeChiTiet: {
          cat: [{ size: "XL", sl: 50 }, { size: "2XL", sl: 50 }, { size: "3XL", sl: 50 }],
          may_ao: [{ size: "XL", sl: 50 }, { size: "2XL", sl: 50 }, { size: "3XL", sl: 50 }],
          may_quan: [{ size: "XL", sl: 48 }, { size: "2XL", sl: 50 }, { size: "3XL", sl: 50 }],
          qc: [{ size: "XL", sl: 48 }, { size: "2XL", sl: 50 }, { size: "3XL", sl: 50 }],
        },
      } as any,
    ],
    phanCong: [
      makeStage("cat", "Cắt bộ", { trangThaiCD: "hoan_thanh", soLuongHoanThanh: 150 }),
      makeStage("may_ao", "May áo", {
        trangThaiCD: "hoan_thanh",
        soLuongHoanThanh: 150,
        chiTietMau: [{ mau: "CÀ PHÊ", mauIdx: 0, soLuongNhan: 150, soLuongDat: 150, soLuongLoi: 0 }],
      }),
      makeStage("may_quan", "May quần", {
        trangThaiCD: "hoan_thanh",
        soLuongHoanThanh: 148,
        chiTietMau: [{ mau: "CÀ PHÊ", mauIdx: 0, soLuongNhan: 150, soLuongDat: 148, soLuongLoi: 2 }],
      }),
      makeStage("qc", "QC (Kiểm hàng)", {
        trangThaiCD: "hoan_thanh",
        soLuongHoanThanh: 148,
        chiTietMau: [{ mau: "CÀ PHÊ", mauIdx: 0, soLuongNhan: 148, soLuongDat: 148, soLuongLoi: 0 }],
      }),
      makeStage("ui", "Ủi", { trangThaiCD: "dang_lam", nguoiMa: "TO_UI", nguoiTen: "Tổ Ủi", donGia: 1500, soLuong: 150, soLuongHoanThanh: 0 }),
      makeStage("dong_goi", "Đóng gói", { trangThaiCD: "cho_giao", nguoiTen: "Tổ Đóng Gói", soLuong: 150, soLuongHoanThanh: 0 }),
    ],
  });

  // 1) Tách công đoạn Ủi cho Hàng Bộ không nhân đôi đơn giá
  const expanded = expandBoUiStages(baseOrder);
  assert.ok(expanded);
  assert.equal(expanded.usedVirtualSplit, true);
  assert.equal(expanded.uiAo.id, "ui_ao");
  assert.equal(expanded.uiAo.tenCongDoan, "Ủi áo");
  assert.equal(expanded.uiQuan.id, "ui_quan");
  assert.equal(expanded.uiQuan.tenCongDoan, "Ủi quần");
  assert.equal((expanded.uiAo.donGia || 0) + (expanded.uiQuan.donGia || 0), 1500);
  assert.equal(isUiStage(expanded.uiAo), true);
  assert.equal(isUiStage(expanded.uiQuan), true);

  // 2) Bảng danh sách Tổ Ủi tách 2 thẻ QUẦN và ÁO độc lập
  const uiCards = buildBoComponentTableCards({ lc: baseOrder, stage: "ui" });
  assert.ok(uiCards);
  assert.equal(uiCards[0].componentLabel, "QUẦN");
  assert.equal(uiCards[0].stageTitle, "Ủi quần");
  assert.equal(uiCards[0].statusText, "Đang ủi");
  assert.equal(uiCards[1].componentLabel, "ÁO");
  assert.equal(uiCards[1].stageTitle, "Ủi áo");
  assert.equal(uiCards[1].statusText, "Đang ủi");

  // 3) Chuẩn hóa khi lưu SL -> kế thừa đúng SL Nhận từng vế (Áo 150, Quần 148)
  const normalized = normalizeBoUiPhanCong(baseOrder);
  const uiAoPC = normalized.phanCong.find((p) => p.id === "ui_ao")!;
  const uiQuanPC = normalized.phanCong.find((p) => p.id === "ui_quan")!;
  assert.ok(uiAoPC && uiQuanPC);
  assert.equal(sanSangChoCongDoan(normalized, uiAoPC), true);
  assert.equal(sanSangChoCongDoan(normalized, uiQuanPC), true);

  const templateSizes = [{ size: "XL" }, { size: "2XL" }, { size: "3XL" }];
  const aoPre = buildDownstreamInitialInputsFromPrereq({
    lc: normalized,
    mau: normalized.dsMau[0],
    mauIdx: 0,
    pc: uiAoPC,
    templateSizes,
  });
  const quanPre = buildDownstreamInitialInputsFromPrereq({
    lc: normalized,
    mau: normalized.dsMau[0],
    mauIdx: 0,
    pc: uiQuanPC,
    templateSizes,
  });
  assert.equal(aoPre.slNhan, 150);
  assert.equal(quanPre.slNhan, 148);
  assert.deepEqual(aoPre.sizes, [{ size: "XL", sl: 50 }, { size: "2XL", sl: 50 }, { size: "3XL", sl: 50 }]);
  assert.deepEqual(quanPre.sizes, [{ size: "XL", sl: 48 }, { size: "2XL", sl: 50 }, { size: "3XL", sl: 50 }]);

  // 4) Tiến độ nhập SL kiểm đếm đủ 2 thẻ Áo & Quần, chuyển tiếp sang Đóng gói ghép min theo size
  const progressNone = computeStageColorEntryProgress({ lc: normalized, stage: "ui" });
  assert.equal(progressNone.status, "none");
  assert.equal(progressNone.perColor[0].expectedStageCount, 2);

  const afterSaveBoth = applyStageColorEntries(normalized, [
    {
      pcId: "ui_ao",
      mauIdx: 0,
      data: {
        mau: "CÀ PHÊ",
        mauIdx: 0,
        soLuongNhan: 150,
        soLuongDat: 149,
        soLuongLoi: 1,
        sizes: [{ size: "XL", sl: 49 }, { size: "2XL", sl: 50 }, { size: "3XL", sl: 50 }],
      },
    },
    {
      pcId: "ui_quan",
      mauIdx: 0,
      data: {
        mau: "CÀ PHÊ",
        mauIdx: 0,
        soLuongNhan: 148,
        soLuongDat: 148,
        soLuongLoi: 0,
        sizes: [{ size: "XL", sl: 48 }, { size: "2XL", sl: 50 }, { size: "3XL", sl: 50 }],
      },
    },
  ]).lc;

  const progressComplete = computeStageColorEntryProgress({ lc: afterSaveBoth, stage: "ui" });
  assert.equal(progressComplete.status, "complete");
  assert.equal(
    canStageTransferReady({
      lc: afterSaveBoth,
      stage: "ui",
      tt: "dang_lam",
      checkPCs: afterSaveBoth.phanCong.filter((p) => isUiStage(p)),
    }),
    true
  );

  const dongGoiPC = afterSaveBoth.phanCong.find((p) => p.id === "dong_goi")!;
  const dongGoiPre = buildDownstreamInitialInputsFromPrereq({
    lc: afterSaveBoth,
    mau: afterSaveBoth.dsMau[0],
    mauIdx: 0,
    pc: dongGoiPC,
    templateSizes,
  });
  // XL: min(49, 48) = 48, 2XL: min(50, 50) = 50, 3XL: min(50, 50) = 50 -> 148 Bộ
  assert.equal(dongGoiPre.slNhan, 148);
  assert.deepEqual(dongGoiPre.sizes, [{ size: "XL", sl: 48 }, { size: "2XL", sl: 50 }, { size: "3XL", sl: 50 }]);
});
