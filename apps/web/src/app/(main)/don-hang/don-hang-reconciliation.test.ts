import assert from "node:assert/strict";
import test from "node:test";
import type { Order } from "../../../components/order-detail/types";
import type { LenhCat } from "../../../lib/data/lenh-cat-store";
import type { PhanCongCongDoan } from "../../../lib/data/cong-no";
import { computeOrderDashboardAnalytics } from "./don-hang-analytics";
import { computeTwoBrandReconciliation } from "./don-hang-reconciliation";
import { detectOrderItemBrand } from "../../../components/order-detail/helpers";

test("mixed-brand order splits proportionally between Polomimin and ManPJ without mixing revenues", () => {
  const mixedOrder: Order = {
    id: "DH-MIX-1",
    maDH: "DH-2026-12-01-001",
    ngayDat: "2026-12-01",
    ngayGiao: "2026-12-05",
    khachHang: "Shop Đa Thương Hiệu",
    sdt: "0909111222",
    thanhTien: 10_000_000,
    thueVAT: 10, // +1M -> Total = 11M
    trangThai: "Đã giao",
    thuongHieuNhanSu: "Polomimin",
    nguoiBan: "Trần Lương Hùng",
    tyLeHoaHongBanCheo: 5,
    items: [
      {
        id: "i1",
        spId: "M01",
        spTen: "Áo Polo Polomimin",
        soLuong: 40,
        donGia: 150_000,
        thanhTien: 6_000_000,
        thuongHieuSP: "Polomimin",
      },
      {
        id: "i2",
        spId: "M16",
        spTen: "Bộ Thể Thao Man PJ",
        soLuong: 20,
        donGia: 200_000,
        thanhTien: 4_000_000,
        thuongHieuSP: "ManPJ",
      },
    ],
    payments: [
      {
        id: "p1",
        phuongThuc: "ngan-hang",
        soTien: 11_000_000,
        ngayThanhToan: "2026-12-01",
        viNhanTien: "Polomimin", // Polomimin wallet received ALL 11M including 4.4M ManPJ goods!
      },
    ],
  };

  const analytics = computeOrderDashboardAnalytics({
    orders: [mixedOrder],
    brandFilter: "Polomimin",
    granularity: "day",
    year: 2026,
    month: 12,
  });

  // Exact proportional split of 11M: 60% = 6.6M Polomimin, 40% = 4.4M ManPJ
  assert.equal(analytics.polomiminSummary.revenue, 6_600_000);
  assert.equal(analytics.manpjSummary.revenue, 4_400_000);
  assert.equal(analytics.combinedAllTimeSummary.revenue, 11_000_000);
  assert.equal(analytics.periodSummary.totalQty, 40);
  assert.equal(analytics.topProducts.length, 1);
  assert.ok(analytics.topProducts[0].name.includes("Áo Polo Polomimin"));
});

test("computeTwoBrandReconciliation reconciles ManPJ ERP fee, NVL/debt chi-ho vs tinh-ho, cross-selling & wallet custody accurately", () => {
  const orders: Order[] = [
    // Sale Polomimin sold 4M ManPJ goods + 6M Polo goods, customer transferred 10M into Polomimin wallet
    {
      id: "o1",
      maDH: "DH-1",
      ngayDat: "2026-12-02",
      ngayGiao: "2026-12-05",
      khachHang: "Khách A",
      sdt: "0901",
      thanhTien: 10_000_000,
      trangThai: "Đã giao",
      nguoiBan: "Sale Polomimin",
      thuongHieuNhanSu: "Polomimin",
      tyLeHoaHongBanCheo: 10, // 10% on 4M ManPJ = 400k commission ManPJ owes Polomimin
      items: [
        { id: "1", spId: "M01", spTen: "Áo Polo", soLuong: 30, donGia: 200_000, thanhTien: 6_000_000, thuongHieuSP: "Polomimin" },
        { id: "2", spId: "M16", spTen: "Bộ Man PJ", soLuong: 20, donGia: 200_000, thanhTien: 4_000_000, thuongHieuSP: "ManPJ" },
      ],
      payments: [
        { id: "pay1", phuongThuc: "ngan-hang", soTien: 10_000_000, ngayThanhToan: "2026-12-02", viNhanTien: "Polomimin" },
      ],
    },
    // Sale ManPJ sold 5M Polomimin goods, customer transferred 5M into ManPJ wallet
    {
      id: "o2",
      maDH: "DH-2",
      ngayDat: "2026-12-03",
      ngayGiao: "2026-12-06",
      khachHang: "Khách B",
      sdt: "0902",
      thanhTien: 5_000_000,
      trangThai: "Đã giao",
      nguoiBan: "Sale Man PJ",
      thuongHieuNhanSu: "ManPJ",
      tyLeHoaHongBanCheo: 10, // 10% on 5M Polo = 500k commission Polomimin owes ManPJ
      items: [
        { id: "3", spId: "M02", spTen: "Quần Polo", soLuong: 25, donGia: 200_000, thanhTien: 5_000_000, thuongHieuSP: "Polomimin" },
      ],
      payments: [
        { id: "pay2", phuongThuc: "ngan-hang", soTien: 5_000_000, ngayThanhToan: "2026-12-03", viNhanTien: "ManPJ" },
      ],
    },
  ];

  const lenhCats = [
    // Polomimin production lot
    {
      id: "LC-POLO-1",
      loaiLenh: "HangNha",
      thuongHieu: "Polomimin",
      loaiSP: "AoTru",
      maSP: "M01",
      tenSP: "Áo Polo",
      tongSL: 100,
      hanHoanThanh: "2026-12-10",
      tiLeSize: "1:1",
      dsMau: [],
      dsPhuLieu: [],
      phanCong: [],
      chiPhiCoDinh: { cat: 0, ui: 0, dongGoi: 0, vanHanh: 0, khac: 0 },
      ngayTao: "2026-12-01",
      bangCOGS: {
        tongTienVai: 3_000_000,
        tongTienPhuLieu: 500_000,
        giaCong1SP: 15_000,
        tongChiPhiCoDinh: 200_000,
        giaVonBinhQuan: 52_000,
      },
    },
    // ManPJ lot A: Polomimin chi hộ NVL (2M) + gia công (1M) + ERP 10k x 100 = 1M -> recoverable = 4M
    {
      id: "LC-MPJ-1",
      loaiLenh: "HangDat",
      thuongHieu: "ManPJ",
      donGiaPhiERP: 10_000,
      coCheManPJ: "chi-ho-thu-lai",
      loaiSP: "BoCoTron",
      maSP: "M16",
      tenSP: "Bộ Man PJ",
      tongSL: 100,
      tongSLThucTe: 100,
      hanHoanThanh: "2026-12-12",
      tiLeSize: "1:1",
      dsMau: [],
      dsPhuLieu: [],
      phanCong: [],
      chiPhiCoDinh: { cat: 0, ui: 0, dongGoi: 0, vanHanh: 0, khac: 0 },
      ngayTao: "2026-12-02",
      bangCOGS: {
        tongTienVai: 1_500_000,
        tongTienPhuLieu: 500_000,
        giaCong1SP: 10_000,
        tongChiPhiCoDinh: 0,
        giaVonBinhQuan: 30_000,
      },
    },
    // ManPJ lot B: ManPJ tự trả NVL & gia công, Polomimin chỉ ăn ERP 12k x 50 = 600k
    {
      id: "LC-MPJ-2",
      loaiLenh: "HangDat",
      thuongHieu: "ManPJ",
      donGiaPhiERP: 12_000,
      coCheManPJ: "tinh-ho-khong-chi",
      loaiSP: "BoCoTron",
      maSP: "M17",
      tenSP: "Áo Man PJ",
      tongSL: 50,
      hanHoanThanh: "2026-12-15",
      tiLeSize: "1:1",
      dsMau: [],
      dsPhuLieu: [],
      phanCong: [],
      chiPhiCoDinh: { cat: 0, ui: 0, dongGoi: 0, vanHanh: 0, khac: 0 },
      ngayTao: "2026-12-03",
      bangCOGS: {
        tongTienVai: 1_000_000,
        tongTienPhuLieu: 200_000,
        giaCong1SP: 10_000,
        tongChiPhiCoDinh: 0,
        giaVonBinhQuan: 34_000,
      },
    },
  ] as unknown as LenhCat[];

  const phanCongList: PhanCongCongDoan[] = [
    {
      id: "PC-1",
      lenhCatId: "LC-POLO-1",
      congDoan: "May áo",
      nguoiPhuTrach: { loai: "Đối tác gia công", ma: "GC-TRU-001", ten: "Chị Liễu" },
      donGiaGiao: 15_000,
      soLuongGiao: 100,
      donVi: "cái",
      ngayGiao: "2026-12-01",
      ngayXongDuKien: "2026-12-05",
      trangThai: "Hoàn thành",
      daThanhToan: 500_000,
    },
    {
      id: "PC-2",
      lenhCatId: "LC-MPJ-1",
      congDoan: "May áo",
      nguoiPhuTrach: { loai: "Đối tác gia công", ma: "GC-TRON-001", ten: "Anh Trai" },
      donGiaGiao: 10_000,
      soLuongGiao: 100,
      donVi: "cái",
      ngayGiao: "2026-12-02",
      ngayXongDuKien: "2026-12-06",
      trangThai: "Hoàn thành",
      daThanhToan: 0,
    },
    {
      id: "PC-3",
      lenhCatId: "LC-MPJ-2",
      congDoan: "May áo",
      nguoiPhuTrach: { loai: "Đối tác gia công", ma: "GC-TRON-002", ten: "Chị Hằng" },
      donGiaGiao: 10_000,
      soLuongGiao: 50,
      donVi: "cái",
      ngayGiao: "2026-12-03",
      ngayXongDuKien: "2026-12-08",
      trangThai: "Hoàn thành",
      daThanhToan: 0,
    },
  ];

  const report = computeTwoBrandReconciliation({
    orders,
    lenhCats,
    phanCongList,
    granularity: "month",
    year: 2026,
    month: 12,
  });

  // Polomimin summary
  assert.equal(report.polomimin.orderSalesRevenue, 11_000_000); // 6M + 5M
  assert.equal(report.polomimin.collectedInPoloWallet, 6_000_000);
  assert.equal(report.polomimin.materialCost, 3_500_000);
  assert.equal(report.polomimin.stageDebtTotal, 1_500_000);
  assert.equal(report.polomimin.stageDebtRemain, 1_000_000);
  assert.equal(report.polomimin.estimatedNetMargin, 11_000_000 - 3_500_000 - 1_500_000 - 200_000);

  // ManPJ summary
  assert.equal(report.manpj.totalUnitsProduced, 150);
  assert.equal(report.manpj.erpFeeRevenue, 1_600_000); // 10k*100 + 12k*50
  assert.equal(report.manpj.materialCostChiHo, 2_000_000);
  assert.equal(report.manpj.materialCostAll, 3_200_000);
  assert.equal(report.manpj.stageDebtChiHoTotal, 1_000_000);
  assert.equal(report.manpj.stageDebtTinhHoTotal, 500_000);

  // Cross-selling & Wallet Custody
  assert.equal(report.crossSelling.poloTeamSoldManpjRevenue, 4_000_000);
  assert.equal(report.crossSelling.poloTeamCommissionEarned, 400_000);
  assert.equal(report.crossSelling.manpjTeamSoldPoloRevenue, 5_000_000);
  assert.equal(report.crossSelling.manpjTeamCommissionEarned, 500_000);
  assert.equal(report.crossSelling.poloWalletHeldForManPJ, 4_000_000);
  assert.equal(report.crossSelling.manpjWalletHeldForPolo, 5_000_000);

  // Net Settlement ManPJ owes Polomimin:
  // ERP fee (1.6M) + NVL chi hộ (2.0M) + Stage debt chi hộ (1.0M) + Custody diff (5M - 4M = +1M) + Comm diff (400k - 500k = -100k)
  // = 5,500,000đ
  assert.equal(report.netSettlementManpjOwesPolomimin, 5_500_000);
});

test("hidden cutting orders (daAn=true) exclude both lenhCat costs and linked phanCong stage debt", () => {
  const report = computeTwoBrandReconciliation({
    orders: [],
    lenhCats: [
      {
        id: "LC-HIDDEN-1",
        loaiLenh: "HangNha",
        thuongHieu: "Polomimin",
        loaiSP: "BoTru",
        maSP: "M01",
        tenSP: "Bộ Ẩn",
        tongSL: 100,
        hanHoanThanh: "2026-11-30",
        tiLeSize: "1:1",
        dsMau: [],
        dsPhuLieu: [],
        phanCong: [],
        chiPhiCoDinh: {},
        ngayTao: "2026-11-15",
        daAn: true,
        bangCOGS: {
          tongTienVai: 5_000_000,
          tongTienPhuLieu: 500_000,
          giaCong1SP: 10_000,
          tongChiPhiCoDinh: 200_000,
          giaVonBinhQuan: 67_000,
        },
      } as unknown as LenhCat,
    ],
    phanCongList: [
      {
        id: "PC-HIDDEN-1",
        lenhCatId: "LC-HIDDEN-1",
        congDoan: "May áo",
        nguoiPhuTrach: { loai: "Đối tác gia công", ma: "GC-TRU-001", ten: "Chị Liễu" },
        donGiaGiao: 15_000,
        soLuongGiao: 100,
        donVi: "cái",
        ngayGiao: "2026-11-15",
        ngayXongDuKien: "2026-11-20",
        trangThai: "Hoàn thành",
        daThanhToan: 0,
      },
    ],
    granularity: "day",
    year: 2026,
    month: 11,
  });

  assert.equal(report.polomimin.lenhCatCount, 0);
  assert.equal(report.polomimin.materialCost, 0);
  assert.equal(report.polomimin.stageDebtTotal, 0);
  assert.equal(report.polomimin.estimatedNetMargin, 0);
});

test("detectOrderItemBrand handles snakeToCamel thuongHieuSp key from Supabase", () => {
  const brand = detectOrderItemBrand({
    spId: "CUSTOM-1",
    spTen: "Áo mẫu chưa gán danh mục",
    thuongHieuSp: "ManPJ",
  } as unknown as Order["items"][number]);
  assert.equal(brand, "ManPJ");
});

test("ManPJ staff selling Polomimin order updates crossSelling.manpjTeamSoldPolo and deducts commission", () => {
  const report = computeTwoBrandReconciliation({
    orders: [
      {
        id: "o-mpj-sell-polo",
        maDH: "DH-2026-11-28-001",
        ngayDat: "2026-11-28",
        ngayGiao: "2026-11-30",
        khachHang: "Khách Sỉ C",
        sdt: "0903",
        thuongHieu: "Polomimin",
        nguoiBan: "Sale Man PJ",
        thuongHieuNhanSu: "ManPJ",
        tyLeHoaHongBanCheo: 8,
        thanhTien: 10_000_000,
        trangThai: "Đã duyệt",
        items: [
          {
            id: "it-1",
            spId: "M04",
            spTen: "Bộ Tròn Mimin M04",
            soLuong: 100,
            donGia: 100_000,
            thanhTien: 10_000_000,
            thuongHieuSP: "Polomimin",
          },
        ],
        payments: [],
      },
    ],
    lenhCats: [],
    phanCongList: [],
    granularity: "day",
    year: 2026,
    month: 11,
  });

  assert.equal(report.crossSelling.manpjTeamSoldPoloOrders, 1);
  assert.equal(report.crossSelling.manpjTeamSoldPoloRevenue, 10_000_000);
  assert.equal(report.crossSelling.manpjTeamCommissionEarned, 800_000);
  assert.equal(report.crossSelling.rows[0].direction, "manpj-sold-polo");
  assert.equal(report.netSettlementManpjOwesPolomimin, -800_000);
});
