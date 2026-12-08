import assert from "node:assert/strict";
import test from "node:test";
import type { Order } from "../../../components/order-detail/types";
import {
  filterAndSortOrders,
  filterOrdersByBrandAndPeriod,
  getOrderFinancialBreakdown,
  groupOrderItemsForDisplay,
  groupOrdersByPeriod,
  matchesOrderListPeriod,
  resolveOrderPaymentState,
  summarizeOrdersList,
} from "./don-hang-list-utils";

function makeTestOrder(partial: Partial<Order>): Order {
  return {
    id: partial.id || "id-1",
    maDH: partial.maDH || "DH-2026-12-01-001",
    ngayDat: partial.ngayDat || "2026-12-01",
    ngayGiao: partial.ngayGiao || "2026-12-10",
    khachHang: partial.khachHang || "Khách A",
    sdt: partial.sdt || "0901000111",
    loaiDonHang: partial.loaiDonHang || "ban-le",
    thuongHieu: partial.thuongHieu || "Polomimin",
    thanhTien: partial.thanhTien ?? 10_000_000,
    trangThai: partial.trangThai || "Đã giao",
    items: partial.items || [
      {
        id: "it-1",
        spId: "M01",
        spTen: "Áo Polo",
        soLuong: 50,
        donGia: 200_000,
        thanhTien: 10_000_000,
        thuongHieuSP: partial.thuongHieu || "Polomimin",
      },
    ],
    payments: partial.payments || [],
    ...partial,
  };
}

test("matchesOrderListPeriod isolates selected month/year and specific day accurately", () => {
  const novOrder = makeTestOrder({ maDH: "DH-1", ngayDat: "2026-11-17" });
  const decOrder = makeTestOrder({ maDH: "DH-2", ngayDat: "2026-12-11" });
  const decVnFormat = makeTestOrder({ maDH: "DH-3", ngayDat: "05/12/2026" });

  // Day granularity (month view = 12/2026): must NOT include Nov orders
  assert.equal(
    matchesOrderListPeriod(novOrder, { listAllPeriods: false, granularity: "day", year: 2026, month: 12 }),
    false
  );
  assert.equal(
    matchesOrderListPeriod(decOrder, { listAllPeriods: false, granularity: "day", year: 2026, month: 12 }),
    true
  );
  assert.equal(
    matchesOrderListPeriod(decVnFormat, { listAllPeriods: false, granularity: "day", year: 2026, month: 12 }),
    true
  );

  // Exact day drilldown
  assert.equal(
    matchesOrderListPeriod(decOrder, {
      listAllPeriods: false,
      granularity: "day",
      year: 2026,
      month: 12,
      specificDate: "2026-12-05",
    }),
    false
  );
  assert.equal(
    matchesOrderListPeriod(decVnFormat, {
      listAllPeriods: false,
      granularity: "day",
      year: 2026,
      month: 12,
      specificDate: "2026-12-05",
    }),
    true
  );

  // Month/Year granularity (year 2026) includes both Nov and Dec
  assert.equal(
    matchesOrderListPeriod(novOrder, { listAllPeriods: false, granularity: "month", year: 2026, month: 12 }),
    true
  );
});

test("filterAndSortOrders & groupOrdersByPeriod separate months and days accurately", () => {
  const orders: Order[] = [
    makeTestOrder({
      id: "1",
      maDH: "DH-2026-11-12-004",
      ngayDat: "2026-11-12",
      khachHang: "Chị Hạnh",
      thanhTien: 168_675_000,
      items: [{ id: "i1", spId: "M01", spTen: "Áo Polo", soLuong: 500, donGia: 337_350, thanhTien: 168_675_000 }],
      payments: [],
    }),
    makeTestOrder({
      id: "2",
      maDH: "DH-2026-11-17-007",
      ngayDat: "2026-11-17",
      khachHang: "Chú Uyên",
      nguoiBan: "Nam Sale",
      loaiDonHang: "ban-si",
      thanhTien: 53_040_000,
      items: [{ id: "i2", spId: "M02", spTen: "Quần Tây", soLuong: 200, donGia: 265_200, thanhTien: 53_040_000 }],
      payments: [{ id: "p2", phuongThuc: "ngan-hang", soTien: 20_000_000, ngayThanhToan: "2026-11-17" }],
    }),
    makeTestOrder({
      id: "3",
      maDH: "DH-2026-12-11-006",
      ngayDat: "2026-12-11",
      khachHang: "Chú Uyên",
      nguoiBan: "Lan Sale",
      loaiDonHang: "tiktok",
      thanhTien: 40_000_000,
      items: [{ id: "i3", spId: "M03", spTen: "Set Bộ", sku: "SET-03", soLuong: 100, donGia: 400_000, thanhTien: 40_000_000 }],
      payments: [{ id: "p3", phuongThuc: "ngan-hang", soTien: 40_000_000, ngayThanhToan: "2026-12-11" }],
    }),
    makeTestOrder({
      id: "4",
      maDH: "DH-2026-12-11-007",
      ngayDat: "2026-12-11",
      khachHang: "Khách Hủy",
      trangThai: "Hủy",
      thanhTien: 99_000_000,
      items: [{ id: "i4", spId: "M03", spTen: "Set Bộ", soLuong: 100, donGia: 990_000, thanhTien: 99_000_000 }],
      payments: [],
    }),
  ];

  // 1. Default Month 12/2026 filtering only returns Dec orders (2 orders, Nov excluded!)
  const decList = filterAndSortOrders({
    orders,
    brandFilter: "Polomimin",
    listAllPeriods: false,
    granularity: "day",
    year: 2026,
    month: 12,
    tepFilter: "all",
    statusFilter: "all",
    paymentFilter: "all",
    loaiFilter: "all",
    salesFilter: "all",
    search: "",
    sortBy: "date_desc",
  });
  assert.equal(decList.length, 2);
  assert.equal(decList[0].maDH, "DH-2026-12-11-007");
  assert.equal(decList[1].maDH, "DH-2026-12-11-006");

  // Revenue summary excludes cancelled order
  const decSummary = summarizeOrdersList({ orders: decList, brandFilter: "Polomimin" });
  assert.equal(decSummary.validOrderCount, 1);
  assert.equal(decSummary.totalRevenue, 40_000_000);
  assert.equal(decSummary.totalPaid, 40_000_000);
  assert.equal(decSummary.totalDebt, 0);

  // 2. Group across all months separates 2026-12 and 2026-11 cleanly
  const all2026 = filterAndSortOrders({
    orders,
    brandFilter: "Polomimin",
    listAllPeriods: false,
    granularity: "month",
    year: 2026,
    month: 12,
    tepFilter: "all",
    statusFilter: "all",
    paymentFilter: "all",
    loaiFilter: "all",
    salesFilter: "all",
    search: "",
    sortBy: "date_desc",
  });
  const monthGroups = groupOrdersByPeriod({
    orders: all2026,
    groupMode: "auto",
    granularity: "month",
    listAllPeriods: false,
    brandFilter: "Polomimin",
    sortBy: "date_desc",
  });
  assert.equal(monthGroups.length, 2);
  assert.equal(monthGroups[0].key, "2026-12");
  assert.equal(monthGroups[0].label, "Tháng 12/2026");
  assert.equal(monthGroups[0].totalRevenue, 40_000_000); // cancelled 99M excluded
  assert.equal(monthGroups[1].key, "2026-11");
  assert.equal(monthGroups[1].label, "Tháng 11/2026");
  assert.equal(monthGroups[1].totalRevenue, 168_675_000 + 53_040_000);
  assert.equal(monthGroups[1].totalPaid, 20_000_000);
  assert.equal(monthGroups[1].totalDebt, 168_675_000 + 33_040_000);

  // 3. Payment, channel, sales & SKU search filters
  assert.equal(resolveOrderPaymentState(orders[1]), "thanh-toan-mot-phan");
  const tiktokPaid = filterAndSortOrders({
    orders,
    brandFilter: "Polomimin",
    listAllPeriods: true,
    granularity: "day",
    year: 2026,
    month: 12,
    tepFilter: "all",
    statusFilter: "all",
    paymentFilter: "thanh-toan-du",
    loaiFilter: "tiktok",
    salesFilter: "Lan Sale",
    search: "SET-03",
    sortBy: "date_desc",
  });
  assert.equal(tiktokPaid.length, 1);
  assert.equal(tiktokPaid[0].maDH, "DH-2026-12-11-006");

  // 4. Period-scoped mixed brand revenue preserves exact brand share
  const mixed = makeTestOrder({
    id: "mix-1",
    maDH: "DH-MIX",
    ngayDat: "2026-12-08",
    thanhTien: 10_000_000,
    items: [
      { id: "m1", spId: "M01", spTen: "Áo Polo", soLuong: 30, donGia: 200_000, thanhTien: 6_000_000, thuongHieuSP: "Polomimin" },
      { id: "m2", spId: "M16", spTen: "Bộ Man PJ", soLuong: 20, donGia: 200_000, thanhTien: 4_000_000, thuongHieuSP: "ManPJ" },
    ],
    payments: [{ id: "pm1", phuongThuc: "ngan-hang", soTien: 5_000_000, ngayThanhToan: "2026-12-08" }],
  });
  const mixSummary = summarizeOrdersList({ orders: [mixed], brandFilter: "Polomimin" });
  assert.equal(mixSummary.totalRevenue, 6_000_000);
  assert.equal(mixSummary.totalPaid, 3_000_000);
  assert.equal(mixSummary.totalDebt, 3_000_000);
  assert.equal(
    filterOrdersByBrandAndPeriod({
      orders: [mixed],
      brandFilter: "ManPJ",
      listAllPeriods: false,
      granularity: "day",
      year: 2026,
      month: 12,
    }).length,
    1
  );
});

test("groupOrderItemsForDisplay collapses size rows by product & brand with thumbnails and color summary", () => {
  const items = [
    { id: "1", spId: "M04", spTen: "BỘ TRÒN MIMIN M04", mauTen: "Đen", size: "L", soLuong: 12, donGia: 86_000, thanhTien: 1_032_000, thuongHieuSP: "Polomimin" as const },
    { id: "2", spId: "M04", spTen: "BỘ TRÒN MIMIN M04", mauTen: "Đen", size: "XL", soLuong: 12, donGia: 86_000, thanhTien: 1_032_000, thuongHieuSP: "Polomimin" as const },
    { id: "3", spId: "M04", spTen: "BỘ TRÒN MIMIN M04", mauTen: "Da", size: "L", soLuong: 10, donGia: 86_000, thanhTien: 860_000, thuongHieuSP: "Polomimin" as const },
    { id: "4", spId: "BPJ-336-PDT", spTen: "Bộ Trụ MANPJ", mauTen: "Đen", size: "L", soLuong: 10, donGia: 96_000, thanhTien: 960_000, thuongHieuSP: "ManPJ" as const },
  ];
  const spList = [
    { id: "M04", maSP: "M04", tenSP: "BỘ TRÒN MIMIN M04", thuongHieu: "Polomimin", hinhAnh: "/img/m04.png", dsMau: [{ ten: "Đen", img: "/img/m04-den.png" }] },
    { id: "BPJ-336-PDT", maSP: "BPJ-336-PDT", tenSP: "Bộ Trụ MANPJ", thuongHieu: "ManPJ", hinhAnh: "/img/bpj336.png" },
  ];

  const grouped = groupOrderItemsForDisplay(items, spList, "Polomimin");
  assert.equal(grouped.length, 2);
  assert.equal(grouped[0].spId, "M04");
  assert.equal(grouped[0].brand, "Polomimin");
  assert.equal(grouped[0].totalQty, 34);
  assert.equal(grouped[0].totalAmount, 2_924_000);
  assert.equal(grouped[0].lineCount, 3);
  assert.equal(grouped[0].thumbImg, "/img/m04-den.png");
  assert.equal(grouped[0].colorSummary[0].mauTen, "Đen");
  assert.equal(grouped[0].colorSummary[0].qty, 24);
  assert.equal(grouped[0].colorSummary[0].sizeSummary, "L:12, XL:12");
  assert.equal(grouped[1].spId, "BPJ-336-PDT");
  assert.equal(grouped[1].brand, "ManPJ");
  assert.equal(grouped[1].thumbImg, "/img/bpj336.png");
});

test("getOrderFinancialBreakdown computes mixed-brand VAT split, wallet custody, and cross-selling accurately", () => {
  const mixedOrder = makeTestOrder({
    maDH: "DH-2026-12-07-012",
    thuongHieu: "ManPJ",
    nguoiBan: "Nguyễn Triết Khang",
    thuongHieuNhanSu: "Polomimin",
    tyLeHoaHongBanCheo: 8,
    thueVAT: 8,
    thanhTien: 101_600_000,
    tongTien: 109_728_000,
    items: [
      { id: "p1", spId: "M04", spTen: "BỘ TRÒN MIMIN M04", soLuong: 700, donGia: 90_285.714, thanhTien: 63_200_000, thuongHieuSP: "Polomimin" },
      { id: "m1", spId: "BPJ-331", spTen: "Bộ Trụ MANPJ", soLuong: 400, donGia: 96_000, thanhTien: 38_400_000, thuongHieuSP: "ManPJ" },
    ],
    payments: [
      { id: "pay-1", phuongThuc: "ngan-hang", soTien: 50_000_000, ngayThanhToan: "2026-11-30", viNhanTien: "Polomimin" },
    ],
  });

  const breakdown = getOrderFinancialBreakdown(mixedOrder, "Polomimin");
  assert.equal(breakdown.isPartialBrandScope, true);
  assert.equal(breakdown.subtotal, 101_600_000);
  assert.equal(breakdown.vatPercent, 8);
  assert.equal(breakdown.vatAmount, 8_128_000);
  assert.equal(breakdown.scoped.fullOrderRevenue, 109_728_000);
  assert.equal(breakdown.scoped.split.polomiminRevenue, 68_256_000);
  assert.equal(breakdown.scoped.split.manpjRevenue, 41_472_000);
  assert.equal(breakdown.scoped.split.polomiminQty, 700);
  assert.equal(breakdown.scoped.split.manpjQty, 400);
  assert.equal(breakdown.paidInPolomiminWallet, 50_000_000);
  assert.equal(breakdown.paidInManpjWallet, 0);
  assert.equal(breakdown.paymentCount, 1);
  assert.equal(breakdown.crossSelling.direction, "polo-sold-manpj");
  assert.equal(breakdown.crossSelling.crossRevenue, 41_472_000);
  assert.equal(breakdown.crossSelling.commissionAmount, 3_317_760);
});
