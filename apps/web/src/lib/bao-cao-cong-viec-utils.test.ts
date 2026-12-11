import test from "node:test";
import assert from "node:assert/strict";
import {
  buildSharedTeamGroupKey,
  buildWorkReportsCsv,
  DEFAULT_DINH_MUC_KHAU,
  detectSuspiciousReportDraft,
  estimateAttendanceHours,
  extractActiveLenhCatOptions,
  filterReportsByDateOrPrefix,
  formatAttendanceWindow,
  formatWorkDetailsSummary,
  getEffectiveStageLabel,
  getEffectiveStageUnit,
  mergeDinhMucKhau,
  normalizeBaoCaoFromDB,
  resolveAdminReportSections,
  sanitizeReportDrafts,
  serializeBaoCaoChiTietToDB,
  suggestDefaultStageForEmployee,
  summarizeCompanyProduction,
  summarizeEmployeePerformance,
  type BaoCaoCongViecRecord,
} from "./bao-cao-cong-viec-utils";

test("DEFAULT_DINH_MUC_KHAU leaves every stage quota unset (0) by default and merges overrides cleanly", () => {
  assert.deepEqual(DEFAULT_DINH_MUC_KHAU, {
    cat: 0,
    khuy_nut: 0,
    ui: 0,
    gap_xep: 0,
    media: 0,
    khac: 0,
  });

  const merged = mergeDinhMucKhau(DEFAULT_DINH_MUC_KHAU, {
    ui: 250,
    media: "25",
    cat: -5,
    unknown_key: 999,
  });

  assert.equal(merged.ui, 250);
  assert.equal(merged.media, 25);
  assert.equal(merged.cat, 0);
  assert.equal(merged.khuy_nut, 0);
});

test("estimateAttendanceHours computes shift hours minus standard lunch break plus overtime", () => {
  // 07:30 -> 17:30 (10h span - 1.5h lunch = 8.5h) + 2h OT = 10.5h
  assert.equal(
    estimateAttendanceHours({ gioVao: "07:30:00", gioRa: "17:30:00", soGioTangCa: 2 }),
    10.5
  );
  // 08:00 -> 12:00 (half day / Sunday shift 4h) + 0 OT = 4h
  assert.equal(
    estimateAttendanceHours({ gioVao: "08:00:00", gioRa: "12:00:00", soGioTangCa: 0 }),
    4
  );
  // Missing checkout defaults to 8.5 + OT
  assert.equal(estimateAttendanceHours({ gioVao: "07:30:00", soGioTangCa: 1 }), 9.5);
});

test("summarizeCompanyProduction separates garment SP from Media image-code counts and detects bottlenecks + missing reporters", () => {
  const reports: BaoCaoCongViecRecord[] = [
    {
      id: "BC-1",
      maNV: "NV01",
      hoTen: "An",
      boPhan: "Tổ Cắt",
      ngay: "2026-12-04",
      khau: "cat",
      sanLuong: 600,
      sanLuongLoi: 5,
      soGioLam: 8.5,
      dinhMucNgay: 500,
      ghiChu: "",
      trangThaiDuyet: "da_gui",
    },
    {
      id: "BC-2",
      maNV: "NV02",
      hoTen: "Bình",
      boPhan: "Hoàn thiện",
      ngay: "2026-12-04",
      khau: "khuy_nut",
      sanLuong: 550,
      sanLuongLoi: 2,
      soGioLam: 8.5,
      dinhMucNgay: 500,
      ghiChu: "",
      trangThaiDuyet: "da_gui",
    },
    {
      id: "BC-3",
      maNV: "NV03",
      hoTen: "Chi",
      boPhan: "Tổ Ủi",
      ngay: "2026-12-04",
      khau: "ui",
      sanLuong: 200,
      sanLuongLoi: 0,
      soGioLam: 8.5,
      dinhMucNgay: 300,
      ghiChu: "Thiếu người ủi",
      trangThaiDuyet: "da_gui",
    },
    {
      id: "BC-4",
      maNV: "NV05",
      hoTen: "Dung",
      boPhan: "Media",
      ngay: "2026-12-04",
      khau: "media",
      sanLuong: 18,
      sanLuongLoi: 0,
      soGioLam: 8,
      dinhMucNgay: 15,
      ghiChu: "Hoàn tất 18 mã ảnh BST Tết",
      trangThaiDuyet: "da_gui",
    },
  ];

  const nhanSu = [
    { maNV: "NV01", hoTen: "An", boPhan: "Tổ Cắt", trangThai: "dang_lam" as const },
    { maNV: "NV02", hoTen: "Bình", boPhan: "Hoàn thiện", trangThai: "dang_lam" as const },
    { maNV: "NV03", hoTen: "Chi", boPhan: "Tổ Ủi", trangThai: "dang_lam" as const },
    { maNV: "NV04", hoTen: "Em", boPhan: "Gấp xếp", trangThai: "dang_lam" as const },
    { maNV: "NV05", hoTen: "Dung", boPhan: "Media", trangThai: "dang_lam" as const },
    { maNV: "NV06", hoTen: "Cũ", boPhan: "Tổ Cắt", trangThai: "nghi_viec" as const },
  ];

  const chamCong = [
    { maNV: "NV01", ngay: "2026-12-04", trangThai: "di-lam", gioVao: "07:30:00" },
    { maNV: "NV02", ngay: "2026-12-04", trangThai: "di-lam", gioVao: "07:30:00" },
    { maNV: "NV03", ngay: "2026-12-04", trangThai: "di-tre", gioVao: "08:05:00" },
    { maNV: "NV04", ngay: "2026-12-04", trangThai: "di-lam", gioVao: "07:30:00" },
    { maNV: "NV05", ngay: "2026-12-04", trangThai: "di-lam", gioVao: "07:30:00" },
  ];

  const quotas = { cat: 500, khuy_nut: 500, ui: 300, gap_xep: 250, media: 15, khac: 0 };

  const summary = summarizeCompanyProduction({
    reports,
    nhanSu,
    chamCongRecords: chamCong,
    dateOrPrefix: "2026-12-04",
    quotas,
  });

  // Garment production totals must NOT include Media image codes
  assert.equal(summary.tongSanLuongMayMac, 600 + 550 + 200);
  assert.equal(summary.tongThanhPhamGapXep, 0);
  assert.equal(summary.tongMaAnhMedia, 18);

  // Media stats
  const mediaStage = summary.stages.find((s) => s.khau === "media")!;
  assert.equal(mediaStage.unit, "mã ảnh");
  assert.equal(mediaStage.tongSanLuong, 18);
  assert.equal(mediaStage.tyLeDatDinhMuc, 120);

  // Attendance vs submitted compliance (NV04 checked in but did not report)
  assert.equal(summary.soNguoiDiLam, 5);
  assert.equal(summary.soNguoiDaBaoCao, 4);
  assert.deepEqual(
    summary.chuaBaoCao.map((e) => e.maNV),
    ["NV04"]
  );

  // Bottlenecks: Ủi is under-quota (200/300 = 67%) AND backlogged behind Khuy nút (550 - 200 = 350 SP);
  // Gấp xếp has 0 workers while Ủi already output 200 SP!
  assert.equal(
    summary.bottlenecks.some((b) => b.khau === "ui" && b.severity === "high" && b.tonDong >= 350),
    true
  );
  assert.equal(
    summary.bottlenecks.some((b) => b.khau === "gap_xep"),
    true
  );
});

test("summarizeEmployeePerformance handles multi-stage reports in one day and missing quotas cleanly", () => {
  const reports: BaoCaoCongViecRecord[] = [
    {
      id: "BC-A",
      maNV: "NV03",
      hoTen: "Chi",
      boPhan: "Hoàn thiện",
      ngay: "2026-12-04",
      khau: "ui",
      sanLuong: 150,
      sanLuongLoi: 2,
      soGioLam: 4.5,
      dinhMucNgay: 0,
      ghiChu: "",
      trangThaiDuyet: "da_gui",
    },
    {
      id: "BC-B",
      maNV: "NV03",
      hoTen: "Chi",
      boPhan: "Hoàn thiện",
      ngay: "2026-12-04",
      khau: "gap_xep",
      sanLuong: 180,
      sanLuongLoi: 0,
      soGioLam: 4,
      dinhMucNgay: 0,
      ghiChu: "",
      trangThaiDuyet: "da_gui",
    },
  ];

  const rows = summarizeEmployeePerformance({
    reports,
    nhanSu: [{ maNV: "NV03", hoTen: "Chi", boPhan: "Hoàn thiện", trangThai: "dang_lam" }],
    chamCongRecords: [{ maNV: "NV03", ngay: "2026-12-04", trangThai: "di-lam", gioVao: "07:30:00", gioRa: "17:30:00" }],
    dateOrPrefix: "2026-12-04",
    quotas: DEFAULT_DINH_MUC_KHAU,
  });

  assert.equal(rows.length, 1);
  assert.equal(rows[0].tongSP, 330);
  assert.equal(rows[0].tongMaAnh, 0);
  assert.equal(rows[0].tongGioBaoCao, 8.5);
  assert.equal(rows[0].tyLeDatDinhMuc, null); // Quotas not configured yet
  assert.equal(rows[0].byKhau.length, 2);
});

test("sanitizeReportDrafts & normalizeBaoCaoFromDB enforce strict types and non-negative quantities", () => {
  const { valid, errors } = sanitizeReportDrafts([
    { khau: "media", sanLuong: 12, sanLuongLoi: 0, soGioLam: 8, ghiChu: "12 mã áo polo" },
    { khau: "ui", sanLuong: 0, sanLuongLoi: 0, soGioLam: 4, ghiChu: "" },
  ]);
  assert.equal(valid.length, 1);
  assert.equal(errors.length, 1);

  const normalized = normalizeBaoCaoFromDB({
    id: "BC-9",
    ma_nv: "NV08",
    ho_ten: "Hà",
    ngay: "2026-12-04",
    khau: "media",
    san_luong: "24",
    san_luong_loi: "-3",
    so_gio_lam: "7.5",
    dinh_muc_ngay: "20",
  });
  assert.equal(normalized.maNV, "NV08");
  assert.equal(normalized.khau, "media");
  assert.equal(normalized.sanLuong, 24);
  assert.equal(normalized.sanLuongLoi, 0);
  assert.equal(normalized.soGioLam, 7.5);
  assert.equal(normalized.dinhMucNgay, 20);
});

test("ui & gap_xep auto-sum aoTron/aoTru/boTron/boTru and khuy_nut validates product code + color", () => {
  const { valid, errors } = sanitizeReportDrafts([
    {
      khau: "ui",
      sanLuong: 0,
      soGioLam: 4,
      chiTiet: { aoTron: 50, aoTru: 80, boTron: 20, boTru: 30 },
    },
    {
      khau: "gap_xep",
      sanLuong: 0,
      soGioLam: 4.5,
      chiTiet: { aoTron: 40, aoTru: 60, boTron: 10, boTru: 15 },
    },
    {
      khau: "khuy_nut",
      sanLuong: 200,
      maSP: "A-LONG-01",
      mauSac: "ĐEN CM, TRẮNG",
      soGioLam: 4,
    },
    {
      // Missing mauSac for khuy_nut should fail validation
      khau: "khuy_nut",
      sanLuong: 100,
      maSP: "BPJ-341",
      mauSac: "",
      soGioLam: 4,
    },
  ]);

  assert.equal(valid.length, 3);
  assert.equal(errors.length, 1);
  assert.equal(valid[0].sanLuong, 180);
  assert.deepEqual(valid[0].chiTiet, { aoTron: 50, aoTru: 80, boTron: 20, boTru: 30 });
  assert.equal(valid[1].sanLuong, 125);
  assert.equal(valid[2].maSP, "A-LONG-01");
  assert.equal(valid[2].mauSac, "ĐEN CM, TRẮNG");

  const summary = summarizeCompanyProduction({
    reports: valid.map((v, i) => ({
      id: `R-${i}`,
      maNV: "NV01",
      hoTen: "An",
      boPhan: "Hoàn thiện",
      ngay: "2026-12-04",
      khau: v.khau,
      sanLuong: v.sanLuong,
      sanLuongLoi: v.sanLuongLoi,
      soGioLam: v.soGioLam,
      dinhMucNgay: 0,
      ghiChu: "",
      trangThaiDuyet: "da_gui",
      maSP: v.maSP,
      mauSac: v.mauSac,
      chiTiet: v.chiTiet,
    })),
    nhanSu: [{ maNV: "NV01", hoTen: "An", boPhan: "Hoàn thiện", trangThai: "dang_lam" }],
    chamCongRecords: [],
    dateOrPrefix: "2026-12-04",
    quotas: DEFAULT_DINH_MUC_KHAU,
  });

  const uiStat = summary.stages.find((s) => s.khau === "ui")!;
  const gapXepStat = summary.stages.find((s) => s.khau === "gap_xep")!;
  assert.deepEqual(uiStat.breakdown, { aoTron: 50, aoTru: 80, boTron: 20, boTru: 30 });
  assert.deepEqual(gapXepStat.breakdown, { aoTron: 40, aoTru: 60, boTron: 10, boTru: 15 });

  const emptyRes = sanitizeReportDrafts([]);
  assert.equal(emptyRes.valid.length, 0);
  assert.equal(emptyRes.errors.length, 1);
});

test("summarizeEmployeePerformance & formatters aggregate notes, work details, approval counts, and ALL period", () => {
  const reports: BaoCaoCongViecRecord[] = [
    {
      id: "R-1",
      maNV: "NV08",
      hoTen: "Nguyễn Hoàng Giang",
      boPhan: "Tổ Ủi",
      ngay: "2026-12-04",
      khau: "ui",
      lenhCatId: "LC-2026-0381",
      maSP: "TINA-17",
      chiTiet: { aoTron: 60, aoTru: 0, boTron: 90, boTru: 0 },
      sanLuong: 150,
      sanLuongLoi: 2,
      soGioLam: 8.5,
      dinhMucNgay: 200,
      ghiChu: "Máy ủi hơi cần thay phớt",
      trangThaiDuyet: "da_duyet",
      updatedAt: "2026-12-04T17:35:00Z",
    },
    {
      id: "R-2",
      maNV: "NV08",
      hoTen: "Nguyễn Hoàng Giang",
      boPhan: "Tổ Ủi",
      ngay: "2026-12-05",
      khau: "gap_xep",
      maSP: "BPJ-341",
      mauSac: "ĐEN CM",
      sanLuong: 120,
      sanLuongLoi: 0,
      soGioLam: 8.5,
      dinhMucNgay: 200,
      ghiChu: "Đã đóng thùng giao kho",
      trangThaiDuyet: "da_gui",
      updatedAt: "2026-12-05T17:40:00Z",
    },
  ];

  assert.equal(filterReportsByDateOrPrefix(reports, "ALL").length, 2);
  assert.equal(
    formatWorkDetailsSummary(reports[0]),
    "Ủi — LC-2026-0381 · TINA-17 — Áo tròn: 60 · Bộ tròn: 90"
  );
  assert.equal(
    formatAttendanceWindow({ gioVao: "07:30:00", gioRa: "17:30:00", soGioTangCa: 1.5 }),
    "07:30–17:30 (+1.5h OT)"
  );

  const perf = summarizeEmployeePerformance({
    reports,
    nhanSu: [{ maNV: "NV08", hoTen: "Nguyễn Hoàng Giang", boPhan: "Tổ Ủi", trangThai: "dang_lam" }],
    chamCongRecords: [
      { maNV: "NV08", ngay: "2026-12-04", trangThai: "di-lam", gioVao: "07:30:00", gioRa: "17:30:00", soGioTangCa: 0 },
      { maNV: "NV08", ngay: "2026-12-05", trangThai: "di-lam", gioVao: "07:30:00", gioRa: "17:30:00", soGioTangCa: 1.5 },
    ],
    dateOrPrefix: "ALL",
    quotas: { ...DEFAULT_DINH_MUC_KHAU, ui: 200, gap_xep: 200 },
  });

  assert.equal(perf.length, 1);
  assert.equal(perf[0].soNgayBaoCao, 2);
  assert.equal(perf[0].ngayGanNhat, "2026-12-05");
  assert.equal(perf[0].tongGioTangCa, 1.5);
  assert.equal(perf[0].soChoDuyet, 1);
  assert.equal(perf[0].soDaDuyet, 1);
  assert.equal(perf[0].ghiChuList.length, 2);
  assert.equal(perf[0].ghiChuList[0].noiDung, "Đã đóng thùng giao kho");
  assert.equal(perf[0].congViecChiTiet.length, 2);

  const csv = buildWorkReportsCsv(reports);
  assert(csv.includes("Ghi chú gửi công ty"));
  assert(csv.includes("Máy ủi hơi cần thay phớt"));
});

test("cat spread tables/codes/status, khuy_nut models + total shirts, khac custom task & JSONB round-trip", () => {
  const { valid, errors } = sanitizeReportDrafts([
    {
      khau: "cat",
      sanLuong: 450,
      soBanTrai: 3,
      soMaCat: 2,
      catMaList: [
        { maHang: "BPJ-347", daTraiXong: true },
        { maHang: "TINA-17", daTraiXong: false },
      ],
      soGioLam: 8.5,
      ghiChu: "TINA-17 còn 1 bàn trải tiếp sáng mai",
    },
    {
      khau: "khuy_nut",
      sanLuong: "",
      soMauKhuyNut: 4,
      tongSoAo: 320,
      maHangList: ["A-LONG-01", "BPJ-341"],
      mauSac: "ĐEN CM, TRẮNG",
      soGioLam: 8.5,
    },
    {
      khau: "khac",
      tenCongViec: "Hỗ trợ tổ may kiểm hàng phụ",
      maHangList: ["BPJ-347"],
      sanLuong: "",
      soGioLam: 4,
    },
    {
      // Khác missing tenCongViec should fail validation
      khau: "khac",
      tenCongViec: "",
      sanLuong: "",
      soGioLam: 2,
    },
  ]);

  assert.equal(errors.length, 1);
  assert.equal(valid.length, 3);

  assert.equal(valid[0].sanLuong, 450);
  assert.equal(valid[0].maSP, "BPJ-347, TINA-17");
  assert.deepEqual(valid[0].catDetail, {
    soBanTrai: 3,
    soMa: 2,
    maList: [
      { maHang: "BPJ-347", daTraiXong: true },
      { maHang: "TINA-17", daTraiXong: false },
    ],
  });

  assert.equal(valid[1].sanLuong, 320);
  assert.equal(valid[1].maSP, "A-LONG-01, BPJ-341");
  assert.deepEqual(valid[1].khuyNutDetail, { soMau: 4, tongSoAo: 320 });

  assert.equal(valid[2].tenCongViec, "Hỗ trợ tổ may kiểm hàng phụ");
  assert.equal(valid[2].sanLuong, 0);

  // Round-trip through Supabase chi_tiet JSONB
  const dbRow = {
    id: "BC-NEW-1",
    ma_nv: "NV03",
    ho_ten: "Nguyễn Triết Khang",
    bo_phan: "Tổ Cắt",
    ngay: "2026-12-05",
    khau: valid[0].khau,
    ma_sp: valid[0].maSP,
    san_luong: valid[0].sanLuong,
    san_luong_loi: 0,
    so_gio_lam: valid[0].soGioLam,
    chi_tiet: serializeBaoCaoChiTietToDB(valid[0]),
  };
  const restoredCat = normalizeBaoCaoFromDB(dbRow);
  assert.deepEqual(restoredCat.catDetail, valid[0].catDetail);
  assert.equal(
    formatWorkDetailsSummary(restoredCat),
    "Cắt — 3 bàn · 2 mã — BPJ-347 (Đã trải xong), TINA-17 (Chưa xong)"
  );

  const restoredKhac = normalizeBaoCaoFromDB({
    id: "BC-NEW-3",
    ma_nv: "NV02",
    ho_ten: "Lê Định",
    bo_phan: "Kho",
    ngay: "2026-12-05",
    khau: valid[2].khau,
    ma_sp: valid[2].maSP,
    san_luong: valid[2].sanLuong,
    so_gio_lam: valid[2].soGioLam,
    chi_tiet: serializeBaoCaoChiTietToDB(valid[2]),
  });
  assert.equal(restoredKhac.tenCongViec, "Hỗ trợ tổ may kiểm hàng phụ");
  assert.equal(
    formatWorkDetailsSummary(restoredKhac),
    "Khác: Hỗ trợ tổ may kiểm hàng phụ — BPJ-347"
  );
});

test("resolveAdminReportSections hides redundant daily overview when 1 employee = 1 ticket", () => {
  // Day scope with 6 employees and 6 tickets -> auto shows detail only (no duplicate table)
  const daySingle = resolveAdminReportSections({
    viewMode: "auto",
    scope: "day",
    employeeCount: 6,
    reportCount: 6,
  });
  assert.equal(daySingle.showOverview, false);
  assert.equal(daySingle.showDetail, true);
  assert.equal(daySingle.isOneToOneDay, true);
  assert.equal(daySingle.hasMultiReportEmployee, false);

  // Day scope where at least one employee submitted >= 2 tickets -> show both for aggregation
  const dayMulti = resolveAdminReportSections({
    viewMode: "auto",
    scope: "day",
    employeeCount: 6,
    reportCount: 7,
  });
  assert.equal(dayMulti.showOverview, true);
  assert.equal(dayMulti.showDetail, true);
  assert.equal(dayMulti.hasMultiReportEmployee, true);

  // Month scope -> always show both overview (monthly summary) & detail in auto mode
  const monthAuto = resolveAdminReportSections({
    viewMode: "auto",
    scope: "month",
    employeeCount: 6,
    reportCount: 6,
  });
  assert.equal(monthAuto.showOverview, true);
  assert.equal(monthAuto.showDetail, true);

  // Explicit manual viewMode overrides remain intact
  const forcedBoth = resolveAdminReportSections({
    viewMode: "both",
    scope: "day",
    employeeCount: 6,
    reportCount: 6,
  });
  assert.equal(forcedBoth.showOverview, true);
  assert.equal(forcedBoth.showDetail, true);
});

test("suggestDefaultStageForEmployee maps staff codes & departments accurately", () => {
  assert.deepEqual(suggestDefaultStageForEmployee({ maNV: "NV-017", boPhan: "Sản xuất" }), {
    khau: "cat",
  });
  assert.deepEqual(suggestDefaultStageForEmployee({ maNV: "NV-019", boPhan: "Nhân sự" }), {
    khau: "media",
  });
  assert.deepEqual(suggestDefaultStageForEmployee({ maNV: "NV-011", boPhan: "Sản xuất" }), {
    khau: "khac",
    nhomCongViec: "kiem_hang",
  });
  assert.deepEqual(suggestDefaultStageForEmployee({ maNV: "NV-018", boPhan: "Kinh doanh" }), {
    khau: "khac",
    nhomCongViec: "kho_van",
  });
});

test("role presets (kiem_hang, kho_van) and evidence images round-trip cleanly via chi_tiet JSONB", () => {
  const { valid, errors } = sanitizeReportDrafts([
    {
      khau: "khac",
      nhomCongViec: "kiem_hang",
      tenCongViec: "Kiểm đếm hàng gia công áo trụ",
      maHangList: ["M14"],
      sanLuong: 450,
      soGioLam: 8.5,
      hinhAnh: [
        { id: "1", name: "a.jpg", type: "image/jpeg", size: 100, dataUrl: "data:image/jpeg;base64,1", category: "Báo cáo", uploadedAt: "" },
        { id: "2", name: "b.jpg", type: "image/jpeg", size: 100, dataUrl: "data:image/jpeg;base64,2", category: "Báo cáo", uploadedAt: "" },
        { id: "3", name: "c.jpg", type: "image/jpeg", size: 100, dataUrl: "data:image/jpeg;base64,3", category: "Báo cáo", uploadedAt: "" },
        { id: "4", name: "d.jpg", type: "image/jpeg", size: 100, dataUrl: "data:image/jpeg;base64,4", category: "Báo cáo", uploadedAt: "" },
      ],
    },
  ]);

  assert.equal(errors.length, 0);
  assert.equal(valid[0].khau, "khac");
  assert.equal(valid[0].nhomCongViec, "kiem_hang");
  assert.equal(valid[0].hinhAnh?.length, 3);

  const restored = normalizeBaoCaoFromDB({
    id: "BC-PRESET-1",
    ma_nv: "NV-011",
    ho_ten: "Lục Thị Kim Chi",
    bo_phan: "Sản xuất",
    ngay: "2026-12-11",
    khau: valid[0].khau,
    ma_sp: valid[0].maSP,
    san_luong: valid[0].sanLuong,
    so_gio_lam: valid[0].soGioLam,
    chi_tiet: serializeBaoCaoChiTietToDB(valid[0]),
  });

  assert.equal(restored.nhomCongViec, "kiem_hang");
  assert.equal(getEffectiveStageLabel(restored), "Kiểm hàng / Gia công");
  assert.equal(getEffectiveStageUnit(restored), "SP");
  assert.equal(restored.hinhAnh?.length, 3);
});

test("shared-team deduplication avoids double-counting company production while keeping individual KPI credit", () => {
  const groupKey = buildSharedTeamGroupKey({
    ngay: "2026-12-11",
    khau: "cat",
    selfMaNV: "NV-017",
    peers: ["NV10"],
    maHangList: ["M14"],
    lenhCatId: "LC-2026-0010",
  });

  const reports: BaoCaoCongViecRecord[] = [
    {
      id: "BC-TEAM-1",
      maNV: "NV-017",
      hoTen: "Phạm Quốc Vĩ",
      boPhan: "Sản xuất",
      ngay: "2026-12-11",
      khau: "cat",
      lenhCatId: "LC-2026-0010",
      maSP: "M14",
      lamChungNhom: true,
      dongDoiCungLam: ["NV10"],
      nhomBanId: groupKey,
      sanLuong: 1000,
      sanLuongLoi: 2,
      soGioLam: 8.5,
      dinhMucNgay: 1000,
      ghiChu: "",
      trangThaiDuyet: "da_gui",
    },
    {
      id: "BC-TEAM-2",
      maNV: "NV10",
      hoTen: "Trần Hoàng Lâm",
      boPhan: "Sản xuất",
      ngay: "2026-12-11",
      khau: "cat",
      lenhCatId: "LC-2026-0010",
      maSP: "M14",
      lamChungNhom: true,
      dongDoiCungLam: ["NV-017"],
      nhomBanId: groupKey,
      sanLuong: 1000,
      sanLuongLoi: 2,
      soGioLam: 8.5,
      dinhMucNgay: 1000,
      ghiChu: "",
      trangThaiDuyet: "da_gui",
    },
  ];

  const company = summarizeCompanyProduction({
    reports,
    nhanSu: [
      { maNV: "NV-017", hoTen: "Phạm Quốc Vĩ", boPhan: "Sản xuất" },
      { maNV: "NV10", hoTen: "Trần Hoàng Lâm", boPhan: "Sản xuất" },
    ],
    chamCongRecords: [],
    dateOrPrefix: "2026-12-11",
    quotas: { ...DEFAULT_DINH_MUC_KHAU, cat: 1000 },
  });

  const catStage = company.stages.find((s) => s.khau === "cat");
  assert.equal(catStage?.tongSanLuong, 1000);
  assert.equal(catStage?.sharedGroupDedupedSP, 1000);
  assert.equal(catStage?.soNhanSu, 2);

  const perEmp = summarizeEmployeePerformance({
    reports,
    nhanSu: [
      { maNV: "NV-017", hoTen: "Phạm Quốc Vĩ", boPhan: "Sản xuất" },
      { maNV: "NV10", hoTen: "Trần Hoàng Lâm", boPhan: "Sản xuất" },
    ],
    chamCongRecords: [],
    dateOrPrefix: "2026-12-11",
    quotas: { ...DEFAULT_DINH_MUC_KHAU, cat: 1000 },
  });
  assert.equal(perEmp.find((e) => e.maNV === "NV-017")?.tongSP, 1000);
  assert.equal(perEmp.find((e) => e.maNV === "NV10")?.tongSP, 1000);
});

test("extractActiveLenhCatOptions and detectSuspiciousReportDraft guard data quality", () => {
  const opts = extractActiveLenhCatOptions([
    { id: "LC-1", maSP: "M01", tenSP: "Draft", tongSL: 100, trangThai: "Nhap" },
    { id: "LC-2", maSP: "M14", tenSP: "Bo Tru", tongSL: 500, tongSLThucTe: 520, trangThai: "DangCat" },
    { id: "LC-3", maSP: "M15", tenSP: "Ao", tongSL: 300, trangThai: "DaTao", daAn: true },
  ]);
  assert.equal(opts.length, 1);
  assert.equal(opts[0].maSP, "M14");
  assert.equal(opts[0].tongSL, 520);

  const lowWarn = detectSuspiciousReportDraft({
    khau: "gap_xep",
    sanLuong: 8,
    chiTiet: { aoTron: 8 },
  });
  assert.ok(lowWarn && lowWarn.includes("8 SP"));
  assert.equal(detectSuspiciousReportDraft({ khau: "media", sanLuong: 8 }), null);
  assert.equal(detectSuspiciousReportDraft({ khau: "gap_xep", sanLuong: 800, chiTiet: { aoTron: 800 } }), null);
});
