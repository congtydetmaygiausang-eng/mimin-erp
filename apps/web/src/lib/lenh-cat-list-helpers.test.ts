import test from "node:test";
import assert from "node:assert/strict";
import type { CongDoanItem, LenhCat, MauVai } from "./data/lenh-cat-store";
import {
  computeLenhCatFabricBreakdown,
  computeLenhCatFabricKg,
  extractYearMonthKey,
  formatMonthKeyLabel,
  formatMonthRangeLabel,
  getLenhCatPieceMultiplier,
  getLenhCatStatusSelectClasses,
  isOrderMissingDiagram,
  isOrderUrgentOrOverdue,
  matchesLenhCatLoaiSPFilter,
  resolveCanonicalLoaiSP,
  resolveConsistentLenhCatStatus,
  resolveLenhCatBrand,
  resolveLenhCatMonthKey,
  resolveLoaiSPInfo,
  summarizeFilteredLenhCatProduction,
  summarizeLenhCatStageTimeline,
  summarizeLenhCatWorkflowProgress,
} from "./lenh-cat-list-helpers";

function makeMau(overrides: Partial<MauVai> = {}): MauVai {
  return {
    ten: "Đen",
    maVai: "VAI-DEN",
    donGiaVai: 100000,
    dinhMuc: 0.25,
    slDuKien: 200,
    slThucTe: 0,
    ghiChu: "",
    img: "",
    phanBoSize: [],
    ...overrides,
  };
}

function makeStage(
  overrides: Partial<CongDoanItem> & { id: string; tenCongDoan: string }
): CongDoanItem {
  return {
    loaiNguoi: "noi_bo",
    nguoiMa: "NV01",
    nguoiTen: "Nhân sự test",
    donGia: 0,
    soLuong: 400,
    thanhTien: 0,
    daThanhToan: 0,
    conLai: 0,
    trangThaiTT: "chua_tra",
    trangThaiCD: "cho_giao",
    ...overrides,
  };
}

function makeOrder(overrides: Partial<LenhCat> = {}): LenhCat {
  return {
    id: "LC-2026-0410",
    loaiLenh: "HangNha",
    loaiSP: "AoTru",
    maSP: "M35",
    tenSP: "ÁO TRỤ PHỐI VAI",
    tongSL: 400,
    hanHoanThanh: "2026-12-20",
    ngayTao: "2026-12-10",
    trangThai: "DaTao",
    tiLeSize: "M:100, L:100",
    dsMau: [
      makeMau({ ten: "Đen", slDuKien: 200, dinhMuc: 0.25 }),
      makeMau({ ten: "Trắng", slDuKien: 200, dinhMuc: 0.25 }),
    ],
    dsPhuLieu: [],
    phanCong: [],
    chiPhiCoDinh: {},
    phuTrachCat: "NV01",
    phienBanDinhMuc: 1,
    ...overrides,
  };
}

test("computeLenhCatFabricKg tinh dung dinh muc cho Ao va Hang Bo", () => {
  const aoOrder = makeOrder({
    loaiSP: "AoTru",
    dsMau: [
      makeMau({ slDuKien: 608, dinhMuc: 0.25, dinhMucQuan: 0.2 }),
    ],
  });
  assert.equal(computeLenhCatFabricKg(aoOrder), 152);

  const boOrder = makeOrder({
    loaiSP: "BoTru",
    dsMau: [
      makeMau({ slDuKien: 100, dinhMuc: 0.25, dinhMucQuan: 0.2 }),
      makeMau({ slDuKien: 50, dinhMuc: 0.3, dinhMucQuan: 0.25 }),
    ],
  });
  // 100*(0.25+0.2) + 50*(0.3+0.25) = 45 + 27.5 = 72.5
  assert.equal(computeLenhCatFabricKg(boOrder), 72.5);

  const exactOrder = makeOrder({
    loaiSP: "BoTru",
    dsMau: [
      makeMau({ slDuKien: 152, slThucTe: 0, dinhMuc: 0.2763, dinhMucQuan: 0.2763 }),
      makeMau({ slDuKien: 152, slThucTe: 0, dinhMuc: 0.2763, dinhMucQuan: 0.2763 }),
      makeMau({ slDuKien: 152, slThucTe: 0, dinhMuc: 0.2763, dinhMucQuan: 0.2763 }),
      makeMau({ slDuKien: 152, slThucTe: 0, dinhMuc: 0.2763, dinhMucQuan: 0.2763 }),
    ],
  });
  const breakdown = computeLenhCatFabricBreakdown(exactOrder);
  assert.equal(breakdown.tongKgAo, 167.99);
  assert.equal(breakdown.tongKgQuan, 167.99);
  assert.equal(breakdown.tongKg, 335.981);
});

test("summarizeLenhCatWorkflowProgress loai bo nhap_kho, sap xep dung quy trinh va xac dinh khau hien tai", () => {
  const nhapOrder = makeOrder({
    trangThai: "Nhap",
    phanCong: [
      makeStage({ id: "nhap_kho", tenCongDoan: "Nhập kho thành phẩm", trangThaiCD: "cho_giao", nguoiTen: "Kho" }),
      makeStage({ id: "may", tenCongDoan: "Tổ May", trangThaiCD: "cho_giao", nguoiTen: "Xưởng A" }),
      makeStage({ id: "cat", tenCongDoan: "Tổ Cắt", trangThaiCD: "cho_giao", nguoiTen: "Cắt" }),
    ],
  });
  const nhapSummary = summarizeLenhCatWorkflowProgress(nhapOrder);
  assert.equal(nhapSummary.totalCount, 2);
  assert.equal(nhapSummary.doneCount, 0);
  assert.equal(nhapSummary.currentLabel, "Chưa chuyển (Cắt)");

  const activeOrder = makeOrder({
    trangThai: "ChuyenTiep",
    phanCong: [
      makeStage({ id: "nhap_kho", tenCongDoan: "Nhập kho", trangThaiCD: "cho_giao", nguoiTen: "Kho" }),
      makeStage({ id: "may_ao", tenCongDoan: "May Áo", trangThaiCD: "dang_lam", nguoiTen: "Xưởng Áo" }),
      makeStage({ id: "in_theu", tenCongDoan: "In / Thêu", trangThaiCD: "hoan_thanh", nguoiTen: "Xưởng In" }),
      makeStage({ id: "cat", tenCongDoan: "Tổ Cắt", trangThaiCD: "hoan_thanh", nguoiTen: "Cắt" }),
      makeStage({ id: "qc", tenCongDoan: "QC", trangThaiCD: "cho_giao", nguoiTen: "QC" }),
    ],
  });
  const activeSummary = summarizeLenhCatWorkflowProgress(activeOrder);
  assert.equal(activeSummary.totalCount, 4);
  assert.equal(activeSummary.doneCount, 2);
  assert.equal(activeSummary.percent, 50);
  assert.equal(activeSummary.statusKind, "dang_lam");
  assert.equal(activeSummary.currentLabel, "Đang ở: May Áo");

  const doneOrder = makeOrder({
    trangThai: "HoanThanh",
    phanCong: activeOrder.phanCong,
  });
  const doneSummary = summarizeLenhCatWorkflowProgress(doneOrder);
  assert.equal(doneSummary.percent, 100);
  assert.equal(doneSummary.statusKind, "hoan_tat");
  assert.equal(doneSummary.currentLabel, "Hoàn tất toàn bộ");
});

test("resolveConsistentLenhCatStatus va summarizeLenhCatWorkflowProgress phan biet ro Ban nhap / Chuyen tiep / Dang lam / Hoan thanh", () => {
  const draftOrder = makeOrder({
    trangThai: "Nhap",
    phanCong: [
      makeStage({ id: "cat", tenCongDoan: "Tổ Cắt", trangThaiCD: "cho_giao" }),
      makeStage({ id: "in_theu", tenCongDoan: "In / Thêu", trangThaiCD: "cho_giao" }),
    ],
  });
  assert.equal(resolveConsistentLenhCatStatus(draftOrder), "Nhap");
  assert.equal(summarizeLenhCatWorkflowProgress(draftOrder).currentLabel, "Chưa chuyển (Cắt)");

  const forwardedWaitingCut = makeOrder({
    trangThai: "ChuyenTiep",
    phanCong: draftOrder.phanCong,
  });
  assert.equal(resolveConsistentLenhCatStatus(forwardedWaitingCut), "ChuyenTiep");
  assert.equal(summarizeLenhCatWorkflowProgress(forwardedWaitingCut).currentLabel, "Đã chuyển Cắt · Chờ nhận");

  const stuckDraftWithProgress = makeOrder({
    trangThai: "Nhap",
    tongSLThucTe: 750,
    phanCong: [
      makeStage({ id: "cat", tenCongDoan: "Tổ Cắt", trangThaiCD: "hoan_thanh", soLuongHoanThanh: 750 }),
      makeStage({ id: "in_theu", tenCongDoan: "In / Thêu", trangThaiCD: "cho_giao" }),
    ],
  });
  assert.equal(resolveConsistentLenhCatStatus(stuckDraftWithProgress), "DangCat");
  assert.equal(summarizeLenhCatWorkflowProgress(stuckDraftWithProgress).currentLabel, "Xong Cắt → Chờ In/Thêu");

  const allDoneStillDangCat = makeOrder({
    trangThai: "DangCat",
    phanCong: [
      makeStage({ id: "cat", tenCongDoan: "Tổ Cắt", trangThaiCD: "hoan_thanh" }),
      makeStage({ id: "dong_goi", tenCongDoan: "Đóng gói", trangThaiCD: "hoan_thanh" }),
      makeStage({ id: "nhap_kho", tenCongDoan: "Nhập kho", trangThaiCD: "cho_giao" }),
    ],
  });
  assert.equal(resolveConsistentLenhCatStatus(allDoneStillDangCat), "HoanThanh");
  assert.equal(summarizeLenhCatWorkflowProgress(allDoneStillDangCat).currentLabel, "Hoàn tất toàn bộ");
});

test("summarizeLenhCatWorkflowProgress uu tien bao loi co_loi va cho_qc", () => {
  const errorOrder = makeOrder({
    trangThai: "ChuyenTiep",
    phanCong: [
      makeStage({ id: "cat", tenCongDoan: "Tổ Cắt", trangThaiCD: "hoan_thanh", nguoiTen: "Cắt" }),
      makeStage({ id: "qc", tenCongDoan: "QC", trangThaiCD: "co_loi", nguoiTen: "QC" }),
    ],
  });
  assert.equal(summarizeLenhCatWorkflowProgress(errorOrder).statusKind, "co_loi");
  assert.equal(summarizeLenhCatWorkflowProgress(errorOrder).currentLabel, "Lỗi: QC");

  const waitQcOrder = makeOrder({
    trangThai: "ChuyenTiep",
    phanCong: [
      makeStage({ id: "cat", tenCongDoan: "Tổ Cắt", trangThaiCD: "hoan_thanh", nguoiTen: "Cắt" }),
      makeStage({ id: "in_theu", tenCongDoan: "In / Thêu", trangThaiCD: "cho_qc", nguoiTen: "In" }),
    ],
  });
  assert.equal(summarizeLenhCatWorkflowProgress(waitQcOrder).statusKind, "cho_qc");
  assert.equal(summarizeLenhCatWorkflowProgress(waitQcOrder).currentLabel, "Chờ QC: In/Thêu");
});

test("getLenhCatStatusSelectClasses tra ve style khac nhau cho 5 trang thai lenh cat", () => {
  const styles = new Set([
    getLenhCatStatusSelectClasses("Nhap"),
    getLenhCatStatusSelectClasses("DaTao"),
    getLenhCatStatusSelectClasses("ChuyenTiep"),
    getLenhCatStatusSelectClasses("DangCat"),
    getLenhCatStatusSelectClasses("HoanThanh"),
  ]);
  assert.equal(styles.size, 5);
});

test("isOrderUrgentOrOverdue nhan dien dung han <= 3 ngay, qua han, va bo qua lenh da hoan thanh / an", () => {
  const today = "2026-12-11";
  assert.equal(isOrderUrgentOrOverdue(makeOrder({ hanHoanThanh: "2026-12-10" }), today), true); // quá hạn 1 ngày
  assert.equal(isOrderUrgentOrOverdue(makeOrder({ hanHoanThanh: "2026-12-11" }), today), true); // hôm nay
  assert.equal(isOrderUrgentOrOverdue(makeOrder({ hanHoanThanh: "14/12/2026" }), today), true); // đúng +3 ngày (DD/MM/YYYY)
  assert.equal(isOrderUrgentOrOverdue(makeOrder({ hanHoanThanh: "2026-12-15" }), today), false); // +4 ngày
  assert.equal(isOrderUrgentOrOverdue(makeOrder({ hanHoanThanh: "2026-12-10", trangThai: "HoanThanh" }), today), false);
  assert.equal(isOrderUrgentOrOverdue(makeOrder({ hanHoanThanh: "2026-12-10", daAn: true }), today), false);
});

test("isOrderMissingDiagram kiem tra dung tinh trang thieu so do", () => {
  assert.equal(isOrderMissingDiagram(makeOrder()), true);
  assert.equal(isOrderMissingDiagram(makeOrder({ soDoChinh: "   " })), true);
  assert.equal(isOrderMissingDiagram(makeOrder({ daCoSoDo: true })), false);
  assert.equal(isOrderMissingDiagram(makeOrder({ pdfSoDoChinh: "https://example.com/sodo.pdf" })), false);
  assert.equal(isOrderMissingDiagram(makeOrder({ soDoAo: "https://example.com/ao.jpg" })), false);
  assert.equal(isOrderMissingDiagram(makeOrder({ trangThai: "HoanThanh" })), false);
  assert.equal(isOrderMissingDiagram(makeOrder({ daAn: true })), false);
});

test("resolveLoaiSPInfo phan biet chinh xac Bo Co Tron / Bo Tru voi Ao Co Tron / Ao Tru va Quan", () => {
  assert.equal(resolveLoaiSPInfo({ loaiSP: "BoCoTron", tenSP: "BỘ TRÒN CHẠY DÂY" }).label, "Bộ Cổ Tròn");
  assert.equal(resolveLoaiSPInfo({ loaiSP: "BoTru", tenSP: "BỘ TRỤ PHỐI VAI" }).label, "Bộ Trụ");
  assert.equal(resolveLoaiSPInfo({ loaiSP: "AoCoTron", tenSP: "ÁO TRÒN TRƠN" }).label, "Áo Cổ Tròn");
  assert.equal(resolveLoaiSPInfo({ loaiSP: "AoTru", tenSP: "ÁO TRỤ PHỐI" }).label, "Áo Trụ");
  assert.equal(resolveLoaiSPInfo({ loaiSP: "Quan", tenSP: "QUẦN HÀNG CHUYỂN NHIỆT" }).label, "Quần");
  assert.equal(resolveLoaiSPInfo({ tenSP: "QUẦN HÀNG CHUYỂN NHIỆT" }).label, "Quần");
});

test("summarizeLenhCatStageTimeline phan biet dung nhanh song song, khau cho nhan va khau chua toi", () => {
  const tpj337Order = makeOrder({
    id: "LC-2026-0407",
    loaiSP: "BoCoTron",
    trangThai: "DangCat",
    phanCong: [
      makeStage({ id: "cat", tenCongDoan: "Cắt bộ", trangThaiCD: "hoan_thanh", soLuongHoanThanh: 400, nguoiTen: "Xưởng nhà" }),
      makeStage({ id: "in_theu_ao", tenCongDoan: "In Áo", trangThaiCD: "cho_giao", nguoiTen: "Xưởng in anh Trung Nha Trang" }),
      makeStage({ id: "may_ao", tenCongDoan: "May áo", trangThaiCD: "cho_giao", nguoiTen: "Xưởng may tròn chị Hằng" }),
      makeStage({ id: "may_quan", tenCongDoan: "May quần", trangThaiCD: "dang_lam", nguoiTen: "Xưởng may quần anh Thơ" }),
      makeStage({ id: "qc", tenCongDoan: "QC (Kiểm hàng)", trangThaiCD: "cho_giao", nguoiTen: "Tổ QC" }),
      makeStage({ id: "ui", tenCongDoan: "Ủi", trangThaiCD: "cho_giao", nguoiTen: "Tổ Ủi" }),
      makeStage({ id: "dong_goi", tenCongDoan: "Đóng gói", trangThaiCD: "cho_giao", nguoiTen: "Tổ Đóng gói" }),
      makeStage({ id: "nhap_kho", tenCongDoan: "Nhập kho", trangThaiCD: "cho_giao", nguoiTen: "Kho" }),
    ],
  });

  const timeline = summarizeLenhCatStageTimeline(tpj337Order);
  assert.equal(timeline.totalCount, 7);
  assert.equal(timeline.doneCount, 1);
  assert.equal(timeline.percent, 14);
  assert.equal(timeline.summaryTone, "amber");
  assert.equal(timeline.summaryText, "Đang: May Quần");

  const byId = Object.fromEntries(timeline.segments.map((s) => [s.id, s]));
  assert.equal(byId.cat.status, "hoan_thanh");
  assert.equal(byId.cat.qtyDone, 400);
  assert.equal(byId.in_theu_ao.status, "cho_giao");
  assert.equal(byId.in_theu_ao.code, "In Áo");
  assert.equal(byId.may_ao.status, "chua_toi");
  assert.equal(byId.may_quan.status, "dang_lam");
  assert.equal(byId.qc.status, "chua_toi");
});

test("summarizeLenhCatStageTimeline xu ly dung nhieu khau cho nhan, 8 khau dang chay, loi va hoan thanh", () => {
  const m38Order = makeOrder({
    id: "LC-2026-0405",
    loaiSP: "BoCoTron",
    trangThai: "DangCat",
    phanCong: [
      makeStage({ id: "cat", tenCongDoan: "Cắt bộ", trangThaiCD: "hoan_thanh" }),
      makeStage({ id: "in_theu_ao", tenCongDoan: "Dập Áo", trangThaiCD: "cho_giao" }),
      makeStage({ id: "may_ao", tenCongDoan: "May áo", trangThaiCD: "cho_giao" }),
      makeStage({ id: "may_quan", tenCongDoan: "May quần", trangThaiCD: "cho_giao" }),
      makeStage({ id: "qc", tenCongDoan: "QC", trangThaiCD: "cho_giao" }),
      makeStage({ id: "ui", tenCongDoan: "Ủi", trangThaiCD: "cho_giao" }),
      makeStage({ id: "dong_goi", tenCongDoan: "Đóng gói", trangThaiCD: "cho_giao" }),
    ],
  });
  const m38Timeline = summarizeLenhCatStageTimeline(m38Order);
  assert.equal(m38Timeline.doneCount, 1);
  assert.equal(m38Timeline.summaryTone, "indigo");
  assert.equal(m38Timeline.summaryText, "Chờ nhận: Dập Áo, May Quần");

  const tina14Order = makeOrder({
    id: "LC-2026-0379",
    loaiSP: "BoCoTron",
    trangThai: "DangCat",
    phanCong: [
      makeStage({ id: "cat", tenCongDoan: "Cắt bộ", trangThaiCD: "dang_lam" }),
      makeStage({ id: "in_theu", tenCongDoan: "Thêu", trangThaiCD: "dang_lam" }),
      makeStage({ id: "may_ao", tenCongDoan: "May áo", trangThaiCD: "dang_lam" }),
      makeStage({ id: "may_quan", tenCongDoan: "May quần", trangThaiCD: "dang_lam" }),
      makeStage({ id: "qc", tenCongDoan: "QC", trangThaiCD: "dang_lam" }),
      makeStage({ id: "ui_ao", tenCongDoan: "Ủi áo", trangThaiCD: "dang_lam" }),
      makeStage({ id: "ui_quan", tenCongDoan: "Ủi quần", trangThaiCD: "dang_lam" }),
      makeStage({ id: "dong_goi", tenCongDoan: "Đóng gói", trangThaiCD: "dang_lam" }),
    ],
  });
  const tina14Timeline = summarizeLenhCatStageTimeline(tina14Order);
  assert.equal(tina14Timeline.totalCount, 8);
  assert.equal(tina14Timeline.doneCount, 0);
  assert.equal(tina14Timeline.percent, 0);
  assert.equal(tina14Timeline.summaryTone, "amber");
  assert.equal(tina14Timeline.summaryText, "Đang: Cắt, Thêu +6");

  const doneTimeline = summarizeLenhCatStageTimeline({
    ...tina14Order,
    trangThai: "HoanThanh",
  });
  assert.equal(doneTimeline.percent, 100);
  assert.equal(doneTimeline.summaryTone, "emerald");
  assert.equal(doneTimeline.summaryText, "Hoàn tất toàn bộ");
  assert.ok(doneTimeline.segments.every((s) => s.status === "hoan_thanh"));
});

test("resolveLenhCatBrand va resolveLenhCatMonthKey loc theo thang tu ngay nhap lenh den cuoi thang", () => {
  assert.equal(resolveLenhCatBrand({ thuongHieu: "ManPJ" }), "ManPJ");
  assert.equal(resolveLenhCatBrand({ thuongHieu: "Man PJ" as any }), "ManPJ");
  assert.equal(resolveLenhCatBrand({ thuongHieu: "Polomimin" }), "Polomimin");
  assert.equal(resolveLenhCatBrand({}), "Polomimin");

  assert.equal(extractYearMonthKey("2026-12-31"), "2026-12");
  assert.equal(extractYearMonthKey("31/12/2026"), "2026-12");
  assert.equal(extractYearMonthKey("2027-01-04T00:00:00+00:00"), "2027-01");
  assert.equal(formatMonthKeyLabel("2026-12"), "Tháng 12/2026");
  assert.equal(formatMonthRangeLabel("2026-12"), "01/12 – 31/12/2026");
  assert.equal(formatMonthRangeLabel("2026-11"), "01/11 – 30/11/2026");
  assert.equal(formatMonthRangeLabel("2024-02"), "01/02 – 29/02/2024");
  assert.equal(formatMonthRangeLabel("2026-02"), "01/02 – 28/02/2026");

  // Tạo lệnh ngày 01/12/2026 -> thuộc Tháng 12/2026 dù hạn giao sang Tháng 01/2027
  const decStartOrder = makeOrder({
    ngayTao: "2026-12-01",
    hanHoanThanh: "2027-01-05",
  });
  assert.equal(resolveLenhCatMonthKey(decStartOrder), "2026-12");

  // Tạo lệnh ngày 30/12/2026 (cuối tháng) -> vẫn thuộc Tháng 12/2026 dù hạn giao 13/01/2027 hay cắt xong 02/01/2027
  const decEndOrderCutInJan = makeOrder({
    ngayTao: "2026-12-30",
    hanHoanThanh: "2027-01-13",
    phanCong: [
      makeStage({
        id: "cat",
        tenCongDoan: "Cắt",
        trangThaiCD: "hoan_thanh",
        ngayHoanThanh: "2027-01-02",
      }),
    ],
  });
  assert.equal(resolveLenhCatMonthKey(decEndOrderCutInJan), "2026-12");

  // Sang ngày 01/01/2027 -> sang Tháng 01/2027
  const janOrder = makeOrder({
    ngayBatDau: "2027-01-01",
    ngayTao: "2027-01-01",
    hanHoanThanh: "2027-01-15",
  });
  assert.equal(resolveLenhCatMonthKey(janOrder), "2027-01");
});

test("matchesLenhCatLoaiSPFilter va getLenhCatPieceMultiplier tach rieng Bo Tron/Bo Tru (x2) voi Ao Tru/Ao Tron/Quan (x1)", () => {
  const boTron = makeOrder({ loaiSP: "BoCoTron", tenSP: "BỘ TRÒN CHẠY DÂY" });
  const boTru = makeOrder({ loaiSP: "BoTru", tenSP: "BỘ TRỤ PHỐI VAI" });
  const aoTru = makeOrder({ loaiSP: "AoTru", tenSP: "ÁO TRỤ" });
  const aoPolo = makeOrder({ loaiSP: "AoPolo", tenSP: "ÁO POLO" });
  const aoTron = makeOrder({ loaiSP: "AoCoTron", tenSP: "ÁO CỔ TRÒN" });
  const quan = makeOrder({ loaiSP: "Quan", tenSP: "QUẦN ĐÙI" });

  assert.equal(resolveCanonicalLoaiSP(boTron), "BoCoTron");
  assert.equal(resolveCanonicalLoaiSP(aoPolo), "AoTru");
  assert.equal(getLenhCatPieceMultiplier(boTron), 2);
  assert.equal(getLenhCatPieceMultiplier(boTru), 2);
  assert.equal(getLenhCatPieceMultiplier(aoTru), 1);
  assert.equal(getLenhCatPieceMultiplier(aoTron), 1);
  assert.equal(getLenhCatPieceMultiplier(quan), 1);

  assert.equal(matchesLenhCatLoaiSPFilter(boTron, "BoCoTron"), true);
  assert.equal(matchesLenhCatLoaiSPFilter(boTru, "BoCoTron"), false);
  assert.equal(matchesLenhCatLoaiSPFilter(aoTron, "BoCoTron"), false);
  assert.equal(matchesLenhCatLoaiSPFilter(boTron, "AoCoTron"), false);

  assert.equal(matchesLenhCatLoaiSPFilter(boTron, "GROUP_BO"), true);
  assert.equal(matchesLenhCatLoaiSPFilter(boTru, "GROUP_BO"), true);
  assert.equal(matchesLenhCatLoaiSPFilter(aoTru, "GROUP_BO"), false);

  assert.equal(matchesLenhCatLoaiSPFilter(aoTru, "GROUP_AO_LE"), true);
  assert.equal(matchesLenhCatLoaiSPFilter(aoPolo, "GROUP_AO_LE"), true);
  assert.equal(matchesLenhCatLoaiSPFilter(aoTron, "GROUP_AO_LE"), true);
  assert.equal(matchesLenhCatLoaiSPFilter(boTron, "GROUP_AO_LE"), false);
});

test("summarizeFilteredLenhCatProduction tinh chinh xac SL cat quy doi x2 cho Bo Tron/Bo Tru va tach rieng Ao Tru/Ao Tron", () => {
  const boCoTronOrder = makeOrder({
    id: "LC-2026-0391",
    thuongHieu: "ManPJ",
    loaiSP: "BoCoTron",
    tongSL: 750,
    dsMau: [
      makeMau({
        ten: "Đen",
        slDuKien: 750,
        slThucTe: 750,
        tyLeSizeChiTiet: { cat: [{ size: "L", sl: 750 }] },
      }),
    ],
  });
  const boTruOrder = makeOrder({
    id: "LC-2026-0377",
    thuongHieu: "ManPJ",
    loaiSP: "BoTru",
    tongSL: 400,
    dsMau: [
      makeMau({
        ten: "Trắng",
        slDuKien: 400,
        slThucTe: 400,
        tyLeSizeChiTiet: { cat: [{ size: "L", sl: 400 }] },
      }),
    ],
  });
  const aoTruOrder = makeOrder({
    id: "LC-2026-0403",
    thuongHieu: "ManPJ",
    loaiSP: "AoTru",
    tongSL: 800,
    dsMau: [
      makeMau({
        ten: "Navy",
        slDuKien: 800,
        slThucTe: 800,
        tyLeSizeChiTiet: { cat: [{ size: "L", sl: 800 }] },
      }),
    ],
  });
  const aoTronOrder = makeOrder({
    id: "LC-2026-0418",
    thuongHieu: "Polomimin",
    loaiSP: "AoCoTron",
    tongSL: 320,
    dsMau: [
      makeMau({
        ten: "Xám",
        slDuKien: 320,
        slThucTe: 320,
        tyLeSizeChiTiet: { cat: [{ size: "L", sl: 320 }] },
      }),
    ],
  });

  const summary = summarizeFilteredLenhCatProduction([
    boCoTronOrder,
    boTruOrder,
    aoTruOrder,
    aoTronOrder,
  ]);

  assert.equal(summary.orderCount, 4);
  assert.equal(summary.hasBoOrders, true);
  // Gốc: 750 + 400 + 800 + 320 = 2270
  assert.equal(summary.tongKeHoachGoc, 2270);
  assert.equal(summary.tongCatGoc, 2270);
  // Quy đổi SP (Bộ Tròn & Bộ Trụ ×2 = 1500 + 800 = 2300; Áo Trụ 800 + Áo Tròn 320 = 1120 -> 3420 SP)
  assert.equal(summary.tongCatBoGoc, 1150);
  assert.equal(summary.tongCatBoSP, 2300);
  assert.equal(summary.tongCatLeSP, 1120);
  assert.equal(summary.tongCatSP, 3420);
  assert.equal(summary.tongKeHoachSP, 3420);
  assert.equal(summary.tyLeCat, 100);

  assert.equal(summary.byLoai.BoCoTron.catGoc, 750);
  assert.equal(summary.byLoai.BoCoTron.catSP, 1500);
  assert.equal(summary.byLoai.BoTru.catGoc, 400);
  assert.equal(summary.byLoai.BoTru.catSP, 800);
  assert.equal(summary.byLoai.AoTru.catSP, 800);
  assert.equal(summary.byLoai.AoCoTron.catSP, 320);
});
