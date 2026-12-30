import test from "node:test";
import assert from "node:assert/strict";
import {
  buildPartnerCuttingLotsMap,
  collectPartnerLotMonthOptions,
  filterPartnerLotsByMonth,
  formatMonthLabelVi,
  summarizePartnerLots,
} from "./doi-tac-lots-utils";
import type { DoiTacGiaCong } from "./doi-tac-gia-cong";
import type { LenhCat } from "./data/lenh-cat-store";

const makePartner = (ma: string, tenDonVi: string): DoiTacGiaCong => ({
  stt: 1,
  ma,
  tenDonVi,
  boPhan: "Gia công ngoài",
  chucVu: "Xưởng gia công",
  chuyenMon: "In – Dập",
  nguoiLienHe: "Test",
  sdt: "0900000000",
  diaChi: "HCM",
  loaiDoiTuong: "doi_tac_gia_cong",
  trangThai: "dang_hop_tac",
});

const makeOrder = (overrides: Partial<LenhCat>): LenhCat => ({
  id: "LC-2026-0001",
  loaiLenh: "HangNha",
  loaiSP: "BoTru",
  maSP: "M01",
  tenSP: "Bộ Trụ Test",
  tongSL: 400,
  hanHoanThanh: "2027-01-10",
  tiLeSize: "1:1:1:1",
  dsMau: [],
  dsPhuLieu: [],
  phanCong: [],
  chiPhiCoDinh: {},
  phuTrachCat: "NV01",
  trangThai: "DangCat",
  phienBanDinhMuc: 1,
  ngayTao: "2026-12-20",
  ...overrides,
});

test("buildPartnerCuttingLotsMap groups monthly lots cleanly and summarizes quantities + amounts", () => {
  const partners = [makePartner("GC-IN-001", "Xưởng in/thêu/dập Bảo Ngân")];
  const orders: LenhCat[] = [
    makeOrder({
      id: "LC-2026-0400",
      ngayTao: "2026-11-22",
      trangThai: "HoanThanh",
      phanCong: [
        {
          id: "st1",
          tenCongDoan: "In / Thêu",
          donGia: 5000,
          soLuong: 400,
          thanhTien: 2000000,
          daThanhToan: 0,
          conLai: 2000000,
          trangThaiTT: "chua_tra",
          loaiNguoi: "xuong_ngoai",
          nguoiMa: "GC-IN-001",
          nguoiTen: "Xưởng in/thêu/dập Bảo Ngân",
          trangThaiCD: "hoan_thanh",
          ngayHoanThanh: "2026-11-28",
          soLuongHoanThanh: 400,
          soLuongDatCuoi: 400,
        },
      ],
    }),
    makeOrder({
      id: "LC-2026-0454",
      ngayTao: "2026-12-26",
      tongSLThucTe: 548,
      trangThai: "DangCat",
      phanCong: [
        {
          id: "st2",
          tenCongDoan: "In / Thêu",
          donGia: 6000,
          soLuong: 548,
          thanhTien: 3288000,
          daThanhToan: 0,
          conLai: 3288000,
          trangThaiTT: "chua_tra",
          loaiNguoi: "xuong_ngoai",
          nguoiMa: "GC-IN-001",
          nguoiTen: "Xưởng in/thêu/dập Bảo Ngân",
          trangThaiCD: "dang_lam",
        },
      ],
    }),
  ];

  const lotsMap = buildPartnerCuttingLotsMap(partners, orders);
  const lots = lotsMap.get("GC-IN-001") || [];
  assert.equal(lots.length, 2);

  const months = collectPartnerLotMonthOptions(lotsMap, "2026-12");
  assert.deepEqual(months, ["2026-12", "2026-11"]);
  assert.equal(formatMonthLabelVi("2026-12"), "Tháng 12/2026");

  const decLots = filterPartnerLotsByMonth(lots, "2026-12");
  assert.equal(decLots.length, 1);
  assert.equal(decLots[0].lc.id, "LC-2026-0454");

  const decSummary = summarizePartnerLots(decLots);
  assert.deepEqual(decSummary, {
    totalLots: 1,
    receivingLots: 1,
    completedLots: 0,
    totalQty: 548,
    completedQty: 0,
    estimatedAmount: 548 * 6000,
  });

  const allSummary = summarizePartnerLots(lots);
  assert.equal(allSummary.totalLots, 2);
  assert.equal(allSummary.receivingLots, 1);
  assert.equal(allSummary.completedLots, 1);
  assert.equal(allSummary.totalQty, 948);
  assert.equal(allSummary.completedQty, 400);
});
