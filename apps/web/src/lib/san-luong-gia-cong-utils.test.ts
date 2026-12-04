import assert from "node:assert/strict";
import test from "node:test";
import type { LenhCat } from "./data/lenh-cat-store";
import type { DoiTacGiaCong } from "./doi-tac-gia-cong";
import {
  computeAllPartnerMonthlyStats,
  extractMonthKey,
  getCurrentMonthKey,
  isMatchOutsourcePartner,
  resolveStageQuantityForPartner,
} from "./san-luong-gia-cong-utils";

const makePartner = (
  stt: number,
  ma: string,
  tenDonVi: string,
  nguoiLienHe: string,
  chuyenMon: DoiTacGiaCong["chuyenMon"]
): DoiTacGiaCong => ({
  stt,
  ma,
  tenDonVi,
  nguoiLienHe,
  sdt: "0901",
  diaChi: "",
  boPhan: "Sản xuất",
  chucVu: "Gia công",
  loaiDoiTuong: "doi_tac_gia_cong",
  trangThai: "dang_hop_tac",
  chuyenMon,
});

const PARTNERS: DoiTacGiaCong[] = [
  makePartner(1, "GC-TRON-001", "Xưởng may tròn anh Trai", "Anh Trai", "May áo tròn"),
  makePartner(2, "GC-TRON-003", "Xưởng may tròn anh Chiến", "Anh Chiến", "May áo tròn"),
  makePartner(3, "GC-QUAN-001", "Xưởng may quần chị Dung", "Chị Dung", "May quần"),
  makePartner(4, "GC-IN-007", "Xưởng in anh Trung Nha Trang", "Anh Trung", "In"),
];

function makeOrder(overrides: Partial<LenhCat>): LenhCat {
  return {
    id: "LC-2026-0001",
    loaiLenh: "HangNha",
    loaiSP: "BoCoTron",
    maSP: "TINA-12",
    tenSP: "Bộ Tròn",
    tongSL: 750,
    hanHoanThanh: "2026-12-20",
    tiLeSize: "1:2:2:1",
    dsMau: [],
    dsPhuLieu: [],
    phanCong: [],
    chiPhiCoDinh: {},
    phuTrachCat: "XUONG_NHA",
    trangThai: "DaTao",
    phienBanDinhMuc: 1,
    ngayTao: "2026-12-04",
    ngayBatDau: "2026-12-04",
    ...overrides,
  };
}

test("extractMonthKey normalizes ISO and DD/MM/YYYY formats accurately", () => {
  assert.equal(extractMonthKey("2026-12-04"), "2026-12");
  assert.equal(extractMonthKey("2026-12-04T15:00:00Z"), "2026-12");
  assert.equal(extractMonthKey("04/12/2026"), "2026-12");
  assert.equal(extractMonthKey("4/9/2026"), "2026-09");
  assert.equal(extractMonthKey(""), "");
  assert.match(getCurrentMonthKey(new Date(2026, 11, 4)), /^2026-12$/);
});

test("isMatchOutsourcePartner avoids false positives on empty nguoiTen or distinct GC codes", () => {
  const [trai, chien] = PARTNERS;
  assert.equal(isMatchOutsourcePartner("", "GC-UNKNOWN-999", trai), false);
  assert.equal(isMatchOutsourcePartner("", "GC-TRON-003", trai), false);
  assert.equal(isMatchOutsourcePartner("Xưởng may tròn anh Trai", "GC-TRON-003", trai), false);
  assert.equal(isMatchOutsourcePartner("", "GC-TRON-001", trai), true);
  assert.equal(isMatchOutsourcePartner("Anh Chiến", "", chien), true);
});

test("computeAllPartnerMonthlyStats aggregates 1-month LenhCat orders across 3 outsource stages and excludes daAn", () => {
  const orders: LenhCat[] = [
    // Lệnh tháng 12 đang hiển thị: Bộ Tròn 750 SP (In + May áo + May quần)
    makeOrder({
      id: "LC-2026-8398",
      tongSL: 750,
      ngayBatDau: "04/12/2026",
      phanCong: [
        { id: "in_theu", tenCongDoan: "In/Thêu", loaiNguoi: "xuong_ngoai", nguoiMa: "GC-IN-007", nguoiTen: "Xưởng in anh Trung Nha Trang", donGia: 1500, soLuong: 0, thanhTien: 0, daThanhToan: 0, conLai: 0, trangThaiTT: "chua_tra" },
        { id: "may_ao", tenCongDoan: "May áo", loaiNguoi: "xuong_ngoai", nguoiMa: "GC-TRON-001", nguoiTen: "Xưởng may tròn anh Trai", donGia: 13000, soLuong: 0, thanhTien: 0, daThanhToan: 0, conLai: 0, trangThaiTT: "chua_tra" },
        { id: "may_quan", tenCongDoan: "May quần", loaiNguoi: "xuong_ngoai", nguoiMa: "GC-QUAN-001", nguoiTen: "Xưởng may quần chị Dung", donGia: 9500, soLuong: 0, thanhTien: 0, daThanhToan: 0, conLai: 0, trangThaiTT: "chua_tra" },
      ],
    }),
    // Lệnh tháng 12 thứ 2 cho May áo anh Trai (SL thực tế áo = 900)
    makeOrder({
      id: "LC-2026-8400",
      tongSL: 800,
      tongSLThucTeAo: 900,
      ngayBatDau: "2026-12-10",
      phanCong: [
        { id: "may_ao", tenCongDoan: "May áo", loaiNguoi: "xuong_ngoai", nguoiMa: "GC-TRON-001", nguoiTen: "Xưởng may tròn anh Trai", donGia: 13000, soLuong: 0, thanhTien: 0, daThanhToan: 0, conLai: 0, trangThaiTT: "chua_tra" },
      ],
    }),
    // Lệnh tháng 11 -> KHÔNG tính vào tháng 12
    makeOrder({
      id: "LC-2026-7000",
      tongSL: 1000,
      ngayBatDau: "2026-11-25",
      phanCong: [
        { id: "may_ao", tenCongDoan: "May áo", loaiNguoi: "xuong_ngoai", nguoiMa: "GC-TRON-003", nguoiTen: "Xưởng may tròn anh Chiến", donGia: 13000, soLuong: 0, thanhTien: 0, daThanhToan: 0, conLai: 0, trangThaiTT: "chua_tra" },
      ],
    }),
    // Lệnh đã ẩn daAn: true -> KHÔNG tính
    makeOrder({
      id: "LC-2026-9999",
      daAn: true,
      tongSL: 5000,
      ngayBatDau: "2026-12-01",
      phanCong: [
        { id: "may_quan", tenCongDoan: "May quần", loaiNguoi: "xuong_ngoai", nguoiMa: "GC-QUAN-001", nguoiTen: "Xưởng may quần chị Dung", donGia: 9500, soLuong: 0, thanhTien: 0, daThanhToan: 0, conLai: 0, trangThaiTT: "chua_tra" },
      ],
    }),
  ];

  // Targets cập nhật từ tab Sản lượng gia công
  const targets = {
    "GC-TRON-001": 1500,
    "GC-TRON-003": 1200,
    "GC-QUAN-001": 2200,
    "GC-IN-007": 1500,
  };

  const { byPartnerCode } = computeAllPartnerMonthlyStats({
    dsLenhCat: orders,
    partners: PARTNERS,
    targets,
    monthKey: "2026-12",
  });

  // Anh Trai: 750 + 900 = 1650 >= 1500 -> DU_HANG (+150)
  assert.equal(byPartnerCode["GC-TRON-001"].sanLuongDaNhan, 1650);
  assert.equal(byPartnerCode["GC-TRON-001"].sanLuongToiThieu, 1500);
  assert.equal(byPartnerCode["GC-TRON-001"].chenhLech, 150);
  assert.equal(byPartnerCode["GC-TRON-001"].trangThai, "DU_HANG");

  // Anh Chiến: 0 < 1200 -> THIEU_HANG (-1200)
  assert.equal(byPartnerCode["GC-TRON-003"].sanLuongDaNhan, 0);
  assert.equal(byPartnerCode["GC-TRON-003"].chenhLech, -1200);
  assert.equal(byPartnerCode["GC-TRON-003"].trangThai, "THIEU_HANG");

  // Chị Dung: 750 < 2200 -> THIEU_HANG (-1450), không bị cộng lệnh ẩn 5000 SP
  assert.equal(byPartnerCode["GC-QUAN-001"].sanLuongDaNhan, 750);
  assert.equal(byPartnerCode["GC-QUAN-001"].chenhLech, -1450);
  assert.equal(byPartnerCode["GC-QUAN-001"].trangThai, "THIEU_HANG");

  // Xưởng in anh Trung: 750 < 1500 -> THIEU_HANG (-750)
  assert.equal(byPartnerCode["GC-IN-007"].sanLuongDaNhan, 750);
  assert.equal(byPartnerCode["GC-IN-007"].chenhLech, -750);
});

test("resolveStageQuantityForPartner uses dsMau sum when tongSL and pc.soLuong are unset", () => {
  const qty = resolveStageQuantityForPartner(
    {
      tongSL: 0,
      dsMau: [
        { ten: "Đen", maVai: "V1", dinhMuc: 0.25, slDuKien: 300, ghiChu: "", img: "", phanBoSize: [] },
        { ten: "Trắng", maVai: "V2", dinhMuc: 0.25, slDuKien: 450, ghiChu: "", img: "", phanBoSize: [] },
      ],
    },
    { id: "in_theu", tenCongDoan: "In", soLuong: 0 }
  );
  assert.equal(qty, 750);
});
