import assert from "node:assert/strict";
import test from "node:test";
import type { Order } from "../components/order-detail/types";
import type { PhanCongCongDoan } from "./data/cong-no";
import type { LenhCat } from "./data/lenh-cat-store";
import type { GiaoDichThuChi } from "./data/thu-chi";
import { computeDashboardMonthlySummary, filterMonthlyActiveLenhCat } from "./dashboard-stats";

function makeLenh(partial: Partial<LenhCat>): LenhCat {
  return {
    id: partial.id || "LC-2026-0001",
    loaiLenh: "HangNha",
    loaiSP: "BoTru",
    maSP: partial.maSP || "M01",
    tenSP: partial.tenSP || "Áo Polo",
    tongSL: partial.tongSL ?? 500,
    tongSLThucTe: partial.tongSLThucTe,
    hanHoanThanh: partial.hanHoanThanh || "2026-12-20",
    tiLeSize: "1:1",
    dsMau: [],
    dsPhuLieu: [],
    phanCong: [],
    chiPhiCoDinh: {},
    phuTrachCat: "Nhi",
    trangThai: partial.trangThai || "DangCat",
    phienBanDinhMuc: 1,
    ngayTao: partial.ngayTao || "2026-12-05",
    daAn: partial.daAn ?? false,
    ...partial,
  };
}

function makeOrder(partial: Partial<Order>): Order {
  const amt = partial.thanhTien ?? 10_000_000;
  return {
    id: partial.id || "ord-1",
    maDH: partial.maDH || "DH-2026-12-01-001",
    ngayDat: partial.ngayDat || "2026-12-01",
    ngayGiao: partial.ngayGiao || "2026-12-10",
    khachHang: partial.khachHang || "Khách A",
    sdt: partial.sdt || "0909123456",
    thanhTien: amt,
    trangThai: partial.trangThai || "Mới",
    items: partial.items || [
      { id: "i1", spId: "M01", spTen: "Áo Polo", soLuong: 100, donGia: amt / 100, thanhTien: amt },
    ],
    payments: partial.payments || [],
    ...partial,
  };
}

test("filterMonthlyActiveLenhCat excludes daAn=true and cutting orders from other months", () => {
  const list = [
    makeLenh({ id: "LC-DEC-1", ngayTao: "2026-12-05", tongSL: 600, tongSLThucTe: 500, trangThai: "DangCat" }),
    makeLenh({ id: "LC-DEC-HIDDEN", ngayTao: "2026-12-06", tongSL: 900, tongSLThucTe: 900, daAn: true }),
    makeLenh({ id: "LC-NOV-1", ngayTao: "2026-11-28", tongSL: 400, tongSLThucTe: 400 }),
    makeLenh({ id: "LC-DEC-DONE", ngayTao: "2026-12-08T00:00:00+00:00", tongSL: 300, trangThai: "HoanThanh" }),
  ];

  const dec = filterMonthlyActiveLenhCat(list, 12, 2026);
  assert.equal(dec.length, 2);
  assert.deepEqual(
    dec.map((l) => l.id),
    ["LC-DEC-1", "LC-DEC-DONE"]
  );

  const nov = filterMonthlyActiveLenhCat(list, 11, 2026);
  assert.equal(nov.length, 1);
  assert.equal(nov[0].id, "LC-NOV-1");
});

test("computeDashboardMonthlySummary scopes cutting orders, stage debt, thu-chi, and orders/shipping accurately", () => {
  const dsLenhCat = [
    makeLenh({ id: "LC-DEC-1", ngayTao: "2026-12-02", tongSL: 600, tongSLThucTe: 450, trangThai: "DangCat" }),
    makeLenh({ id: "LC-DEC-2", ngayTao: "2026-12-04", tongSL: 400, trangThai: "HoanThanh" }),
    makeLenh({ id: "LC-DEC-HIDDEN", ngayTao: "2026-12-05", tongSL: 1000, tongSLThucTe: 1000, daAn: true }),
    makeLenh({ id: "LC-NOV-1", ngayTao: "2026-11-20", tongSL: 500, tongSLThucTe: 500 }),
  ];

  const phanCong: PhanCongCongDoan[] = [
    {
      id: "PC-1",
      lenhCatId: "LC-DEC-1",
      congDoan: "May áo",
      nguoiPhuTrach: { loai: "Đối tác gia công", ma: "GC-1", ten: "Xưởng A" },
      donGiaGiao: 15_000,
      soLuongGiao: 450,
      donVi: "SP",
      ngayGiao: "2026-12-02",
      ngayXongDuKien: "2026-12-10",
      trangThai: "Hoàn thành",
      daThanhToan: 1_750_000,
    },
    {
      id: "PC-HIDDEN",
      lenhCatId: "LC-DEC-HIDDEN",
      congDoan: "May áo",
      nguoiPhuTrach: { loai: "Đối tác gia công", ma: "GC-1", ten: "Xưởng A" },
      donGiaGiao: 20_000,
      soLuongGiao: 1000,
      donVi: "SP",
      ngayGiao: "2026-12-05",
      ngayXongDuKien: "2026-12-15",
      trangThai: "Hoàn thành",
      daThanhToan: 0,
    },
    {
      id: "PC-NOV",
      lenhCatId: "LC-NOV-1",
      congDoan: "May áo",
      nguoiPhuTrach: { loai: "Đối tác gia công", ma: "GC-1", ten: "Xưởng A" },
      donGiaGiao: 10_000,
      soLuongGiao: 500,
      donVi: "SP",
      ngayGiao: "2026-11-20",
      ngayXongDuKien: "2026-11-25",
      trangThai: "Hoàn thành",
      daThanhToan: 0,
    },
  ];

  const dsOrder: Order[] = [
    makeOrder({
      id: "o1",
      maDH: "DH-12-01",
      ngayDat: "2026-12-01",
      trangThai: "Đã giao",
      thanhTien: 12_000_000,
      shipping: { phuongThuc: "tu-giao", trangThai: "da-giao", phiVanChuyen: 0 },
    }),
    makeOrder({
      id: "o2",
      maDH: "DH-12-02",
      ngayDat: "2026-12-03",
      trangThai: "Đang SX",
      thanhTien: 8_000_000,
      shipping: { phuongThuc: "viettel-post", trangThai: "dang-giao", phiVanChuyen: 0 },
    }),
    makeOrder({
      id: "o3",
      maDH: "DH-12-04",
      ngayDat: "2026-12-04",
      trangThai: "Mới",
      thanhTien: 5_000_000,
    }),
    makeOrder({
      id: "o4-cancel",
      maDH: "DH-12-05",
      ngayDat: "2026-12-05",
      trangThai: "Hủy",
      thanhTien: 99_000_000,
    }),
    makeOrder({
      id: "o5-nov",
      maDH: "DH-11-29",
      ngayDat: "2026-11-29",
      trangThai: "Đã giao",
      thanhTien: 40_000_000,
    }),
  ];

  const thuChiList: GiaoDichThuChi[] = [
    {
      id: "TC-1",
      loai: "thu",
      danhMuc: "khac",
      soTien: 30_000_000,
      hinhThuc: "chuyen_khoan",
      ngay: "2026-12-02",
      nguoiThucHien: "Anh Sang",
      noiDung: "Thu T12",
      ngayTao: "2026-12-02",
    },
    {
      id: "TC-2",
      loai: "chi",
      danhMuc: "tam_ung",
      loaiTamUng: "gia_cong",
      soTien: 2_000_000,
      hinhThuc: "tien_mat",
      ngay: "2026-12-04",
      nguoiThucHien: "Anh Sang",
      noiDung: "Ứng gia công T12",
      ngayTao: "2026-12-04",
    },
    {
      id: "TC-NOV",
      loai: "chi",
      danhMuc: "dien_nuoc",
      soTien: 5_000_000,
      hinhThuc: "chuyen_khoan",
      ngay: "2026-11-15",
      nguoiThucHien: "Anh Sang",
      noiDung: "Điện nước T11",
      ngayTao: "2026-11-15",
    },
  ];

  const dec = computeDashboardMonthlySummary({
    month: 12,
    year: 2026,
    dsLenhCat,
    dsOrder,
    phanCong,
    thuChiList,
    tongKetTamUng: 1_500_000,
  });

  // Lệnh cắt T12 (excludes LC-DEC-HIDDEN and LC-NOV-1)
  assert.equal(dec.tongLC, 2);
  assert.equal(dec.dangCat, 1);
  assert.equal(dec.hoanThanh, 1);
  assert.equal(dec.tongSLPlan, 1000); // 600 + 400
  assert.equal(dec.tongSLThucTe, 850); // 450 + 400
  assert.equal(dec.pct, 85);

  // Stage debt T12 (450 * 15,000 - 1,750,000 = 5,000,000; excludes hidden & Nov)
  assert.equal(dec.soPC, 1);
  assert.equal(dec.congNoGC, 5_000_000);

  // Orders & shipping T12 (excludes cancelled & Nov)
  assert.equal(dec.soDonHang, 3);
  assert.equal(dec.daGiao, 1);
  assert.equal(dec.dangGiao, 1);
  assert.equal(dec.choGiao, 1);
  assert.equal(dec.tongDoanhThuThang, 25_000_000);

  // Monthly thu-chi vs cumulative tonQuy (tinhTonQuy = tongThu - tongChi excluding tam_ung = 30M - 5M = 25M)
  assert.equal(dec.tongThu, 30_000_000);
  assert.equal(dec.tamUngGC, 2_000_000);
  assert.equal(dec.tamUngNS, 1_500_000);
  assert.equal(dec.tonQuy, 25_000_000);
});
