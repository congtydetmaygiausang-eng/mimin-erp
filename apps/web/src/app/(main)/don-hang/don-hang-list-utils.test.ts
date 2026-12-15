import assert from "node:assert/strict";
import test from "node:test";
import type { Order } from "../../../components/order-detail/types";
import { calcOrderRemain, calcOrderRevenueTotal } from "../../../components/order-detail/helpers";
import {
  calcOrderCompanyVatSupportAmount,
  calcVatCreditShirtEquivalent,
  getCustomerVatCreditSummary,
  upsertOrderVatAutoNote,
} from "../../../components/order-detail/vat-credit-utils";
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

test("VAT split (6% customer / 2% company) & subsequent order credit deduction preserve inventory qty and compute accurate totals", () => {
  const orderA = makeTestOrder({
    id: "ord-a",
    maDH: "DH-2026-12-12-016",
    khachHang: "CHỊ LAN ANH - GÒ VẤP",
    sdt: "0909888777",
    thueVAT: 8,
    vatKhachChiu: 6,
    vatCongTyChiu: 2,
    thanhTien: 94_240_000,
    items: [
      { id: "a1", spId: "M01", spTen: "Áo Polo", soLuong: 1060, donGia: 88_905.66, thanhTien: 94_240_000 },
    ],
  });

  // Phương án A: đơn A thu đủ 8% VAT = 101.779.200đ, phần Cty hỗ trợ 2% = 1.884.800đ
  assert.equal(calcOrderRevenueTotal(orderA), 101_779_200);
  assert.equal(calcOrderCompanyVatSupportAmount(orderA), 1_884_800);

  const cancelledOrder = makeTestOrder({
    id: "ord-cancel",
    maDH: "DH-2026-12-12-017",
    khachHang: "CHỊ LAN ANH - GÒ VẤP",
    sdt: "0909888777",
    trangThai: "Hủy",
    thueVAT: 8,
    vatKhachChiu: 6,
    vatCongTyChiu: 2,
    thanhTien: 50_000_000,
    items: [{ id: "c1", spId: "M01", spTen: "Áo Polo", soLuong: 500, donGia: 100_000, thanhTien: 50_000_000 }],
  });

  // Sổ quỹ của khách chỉ tính đơn hợp lệ (không tính đơn huỷ)
  const summaryBeforeB = getCustomerVatCreditSummary([orderA, cancelledOrder], {
    khachHang: "Chị Lan Anh - Gò Vấp",
    sdt: "0909 888 777",
  });
  assert.equal(summaryBeforeB.totalEarned, 1_884_800);
  assert.equal(summaryBeforeB.availableBalance, 1_884_800);
  assert.equal(summaryBeforeB.sourceOrders.length, 1);

  // Quy đổi sang số lượng áo tham khảo tại đơn giá 100.000đ/áo
  const eq = calcVatCreditShirtEquivalent(summaryBeforeB.availableBalance, 100_000);
  assert.equal(eq.exactShirts, 18.8);
  assert.equal(eq.roundedDownShirts, 18);
  assert.equal(eq.roundedShirtAmount, 1_800_000);
  assert.equal(eq.remainderAfterWholeShirts, 84_800);

  // Đơn sau (Đơn B): giữ nguyên 500 áo để trừ tồn kho đúng, trừ 1.800.000đ (tròn 18 áo)
  const orderB = makeTestOrder({
    id: "ord-b",
    maDH: "DH-2026-12-20-001",
    khachHang: "CHỊ LAN ANH - GÒ VẤP",
    sdt: "0909888777",
    thueVAT: 0,
    vatCreditGiamTru: 1_800_000,
    vatCreditQuyDoi: {
      soLuongAo: 18,
      donGiaQuyDoi: 100_000,
      nguonMaDH: ["DH-2026-12-12-016"],
    },
    thanhTien: 50_000_000,
    items: [{ id: "b1", spId: "M01", spTen: "Áo Polo", soLuong: 500, donGia: 100_000, thanhTien: 50_000_000 }],
  });

  assert.equal(orderB.items[0].soLuong, 500);
  assert.equal(calcOrderRevenueTotal(orderB), 48_200_000);
  assert.equal(calcOrderRemain(orderB), 48_200_000);

  const breakdownB = getOrderFinancialBreakdown(orderB, "all");
  assert.equal(breakdownB.vatCreditGiamTru, 1_800_000);
  assert.equal(breakdownB.scoped.fullOrderRevenue, 48_200_000);

  // Số dư còn lại sau khi đơn B trừ 1.800.000đ là 84.800đ
  const summaryAfterB = getCustomerVatCreditSummary([orderA, orderB], {
    khachHang: "CHỊ LAN ANH - GÒ VẤP",
  });
  assert.equal(summaryAfterB.totalUsed, 1_800_000);
  assert.equal(summaryAfterB.availableBalance, 84_800);

  // Kiểm tra auto ghi chú VAT không bị lặp lại khi lưu nhiều lần
  const note1 = upsertOrderVatAutoNote("Giao giờ hành chính", {
    ...orderA,
    tienVatCongTyChiu: 1_884_800,
  });
  const note2 = upsertOrderVatAutoNote(note1, {
    ...orderA,
    tienVatCongTyChiu: 1_884_800,
  });
  assert.equal(note1, note2);
  assert.match(note2, /\[VAT\] Khách chịu đủ 8%/);
  assert.match(note2, /Giao giờ hành chính/);

  const clearedNote = upsertOrderVatAutoNote(note2, { ...orderA, vatCongTyChiu: 0, tienVatCongTyChiu: 0 });
  assert.equal(clearedNote, "Giao giờ hành chính");
});

test("sortBy created_desc places newly created orders at the top regardless of backdated ngayDat", () => {
  const olderOrderWithDecDate = makeTestOrder({
    id: "old-1",
    maDH: "DH-2026-12-10-015",
    ngayDat: "2026-12-10",
    createdAt: "2026-12-10T08:39:03.000Z",
  });
  const newerBackdatedOrder = makeTestOrder({
    id: "new-1",
    maDH: "DH-2026-12-12-016",
    ngayDat: "2026-11-12",
    createdAt: "2026-12-12T07:48:59.000Z",
  });
  const newestLocalOrderNoSeqGap = makeTestOrder({
    id: "new-2",
    maDH: "DH-2026-12-14-017",
    ngayDat: "2026-11-28",
    createdAt: "2026-12-14T11:30:00.000Z",
  });

  const sorted = filterAndSortOrders({
    orders: [olderOrderWithDecDate, newerBackdatedOrder, newestLocalOrderNoSeqGap],
    brandFilter: "Polomimin",
    listAllPeriods: true,
    granularity: "day",
    year: 2026,
    month: 12,
    tepFilter: "all",
    statusFilter: "all",
    paymentFilter: "all",
    loaiFilter: "all",
    salesFilter: "all",
    search: "",
    sortBy: "created_desc",
  });

  assert.deepEqual(
    sorted.map((o) => o.maDH),
    ["DH-2026-12-14-017", "DH-2026-12-12-016", "DH-2026-12-10-015"]
  );

  // In auto group mode with created_desc, returns a single top-ordered flat group
  // so backdated newly created orders are not pushed below older December orders.
  const groups = groupOrdersByPeriod({
    orders: sorted,
    groupMode: "auto",
    granularity: "day",
    listAllPeriods: true,
    brandFilter: "Polomimin",
    sortBy: "created_desc",
  });
  assert.equal(groups.length, 1);
  assert.equal(groups[0].mode, "flat");
  assert.equal(groups[0].orders[0].maDH, "DH-2026-12-14-017");
  assert.equal(groups[0].orders[1].maDH, "DH-2026-12-12-016");
});
