import assert from "node:assert/strict";
import test from "node:test";
import type { Order } from "../../../components/order-detail/types";
import { detectThuongHieuOrder } from "../../../components/order-detail/helpers";
import {
  computeOrderDashboardAnalytics,
  daysInMonth,
  findLatestPeriodForBrand,
  hasOrdersInBrandPeriod,
  parseOrderDateParts,
} from "./don-hang-analytics";

function makeOrder(partial: Partial<Order>): Order {
  return {
    id: partial.id || "id-1",
    maDH: partial.maDH || "DH-2026-11-01-001",
    ngayDat: partial.ngayDat || "2026-11-01",
    ngayGiao: partial.ngayGiao || "2026-11-05",
    khachHang: partial.khachHang || "Khách A",
    sdt: partial.sdt || "0900000000",
    thanhTien: partial.thanhTien ?? 10_000_000,
    trangThai: partial.trangThai || "Đã giao",
    items: partial.items || [
      {
        id: "it-1",
        spId: "M01",
        spTen: "Áo Polo Polomimin",
        soLuong: 100,
        donGia: 100_000,
        thanhTien: 10_000_000,
      },
    ],
    payments: partial.payments || [],
    ...partial,
  };
}

test("parseOrderDateParts handles YYYY-MM-DD and DD/MM/YYYY deterministically", () => {
  const p1 = parseOrderDateParts("2026-11-30");
  assert.deepEqual(p1, {
    year: 2026,
    month: 11,
    day: 30,
    isoDate: "2026-11-30",
  });

  const p2 = parseOrderDateParts("2024-02-29T08:30:00Z");
  assert.deepEqual(p2, {
    year: 2024,
    month: 2,
    day: 29,
    isoDate: "2024-02-29",
  });

  const p3 = parseOrderDateParts("05/12/2026");
  assert.deepEqual(p3, {
    year: 2026,
    month: 12,
    day: 5,
    isoDate: "2026-12-05",
  });

  assert.equal(parseOrderDateParts("2025-02-29"), null); // 2025 is non-leap
  assert.equal(daysInMonth(2024, 2), 29);
  assert.equal(daysInMonth(2026, 2), 28);
});

test("detectThuongHieuOrder separates explicit, product catalog, and keyword ManPJ orders", () => {
  const explicitPolo = makeOrder({ thuongHieu: "Polomimin", khachHang: "Shop Man PJ" });
  assert.equal(detectThuongHieuOrder(explicitPolo), "Polomimin");

  const packedManPJ = makeOrder({
    thuongHieu: undefined,
    shipping: {
      phuongThuc: "tu-giao",
      phiVanChuyen: 0,
      trangThai: "da-giao",
      xthuonghieu: "ManPJ",
    } as Order["shipping"],
  });
  assert.equal(detectThuongHieuOrder(packedManPJ), "ManPJ");

  const catalogManPJ = makeOrder({
    items: [{ id: "1", spId: "M99", spTen: "Bộ Thể Thao", soLuong: 50, donGia: 120_000, thanhTien: 6_000_000 }],
  });
  assert.equal(
    detectThuongHieuOrder(catalogManPJ, [], [{ maSP: "M99", tenSP: "Bộ Thể Thao", thuongHieu: "ManPJ" }]),
    "ManPJ"
  );

  const keywordTina = makeOrder({ khachHang: "Kho TINA - Man PJ", items: [] });
  assert.equal(detectThuongHieuOrder(keywordTina), "ManPJ");

  const defaultPolo = makeOrder({ khachHang: "Chú Uyên sale" });
  assert.equal(detectThuongHieuOrder(defaultPolo), "Polomimin");
});

test("computeOrderDashboardAnalytics isolates Polomimin vs ManPJ revenue and excludes cancelled orders", () => {
  const orders: Order[] = [
    makeOrder({
      id: "1",
      maDH: "DH-1",
      ngayDat: "2026-11-12",
      thuongHieu: "Polomimin",
      khachHang: "Chú Uyên sale",
      items: [{ id: "a", spId: "M01", spTen: "Bộ Polo", soLuong: 50, donGia: 200_000, thanhTien: 10_000_000 }],
      payments: [{ id: "p1", phuongThuc: "ngan-hang", soTien: 4_000_000, ngayThanhToan: "2026-11-12" }],
    }),
    makeOrder({
      id: "2",
      maDH: "DH-2",
      ngayDat: "2026-11-30",
      thuongHieu: "Polomimin",
      khachHang: "Chú Uyên sale",
      items: [{ id: "b", spId: "M02", spTen: "Áo Cổ Tròn", soLuong: 100, donGia: 150_000, thanhTien: 15_000_000 }],
      payments: [{ id: "p2", phuongThuc: "tien-mat", soTien: 15_000_000, ngayThanhToan: "2026-11-30" }],
    }),
    makeOrder({
      id: "3",
      maDH: "DH-3",
      ngayDat: "2026-11-20",
      thuongHieu: "ManPJ",
      khachHang: "Xưởng Man PJ",
      items: [{ id: "c", spId: "M16", spTen: "Bộ Tina Man PJ", soLuong: 500, donGia: 120_000, thanhTien: 60_000_000 }],
      payments: [{ id: "p3", phuongThuc: "ngan-hang", soTien: 20_000_000, ngayThanhToan: "2026-11-21" }],
    }),
    makeOrder({
      id: "4",
      maDH: "DH-4",
      ngayDat: "2026-11-25",
      thuongHieu: "Polomimin",
      trangThai: "Hủy",
      khachHang: "Khách hủy",
      items: [{ id: "d", spId: "M01", spTen: "Bộ Polo", soLuong: 20, donGia: 200_000, thanhTien: 4_000_000 }],
    }),
  ];

  // 1. Polomimin-only day view (November 2026)
  const poloMonth = computeOrderDashboardAnalytics({
    orders,
    brandFilter: "Polomimin",
    granularity: "day",
    year: 2026,
    month: 11,
  });

  assert.equal(poloMonth.polomiminSummary.revenue, 25_000_000);
  assert.equal(poloMonth.polomiminSummary.paid, 19_000_000);
  assert.equal(poloMonth.polomiminSummary.debt, 6_000_000);
  assert.equal(poloMonth.polomiminSummary.cancelledCount, 1);

  // Man PJ is strictly tracked separately and never mixed into periodSummary
  assert.equal(poloMonth.manpjSummary.revenue, 60_000_000);
  assert.equal(poloMonth.periodSummary.revenue, 25_000_000);
  assert.equal(poloMonth.series.length, 30); // Nov has 30 days
  assert.equal(poloMonth.series[11].revenue, 10_000_000); // Nov 12
  assert.equal(poloMonth.series[29].revenue, 15_000_000); // Nov 30

  // Top customers & top products reflect Polomimin only
  assert.equal(poloMonth.topCustomers.length, 1);
  assert.equal(poloMonth.topCustomers[0].name, "Chú Uyên sale");
  assert.equal(poloMonth.topCustomers[0].revenue, 25_000_000);

  // 2. Single specific day drilldown
  const singleDay = computeOrderDashboardAnalytics({
    orders,
    brandFilter: "Polomimin",
    granularity: "day",
    year: 2026,
    month: 11,
    specificDate: "2026-11-30",
  });
  assert.equal(singleDay.periodSummary.revenue, 15_000_000);
  assert.equal(singleDay.periodSummary.orderCount, 1);
  assert.equal(singleDay.previousPeriodRevenue, 0);

  // 3. Combined comparison view ("all") shows Polomimin vs ManPJ donut shares accurately
  const compareMonth = computeOrderDashboardAnalytics({
    orders,
    brandFilter: "all",
    granularity: "month",
    year: 2026,
    month: 11,
  });
  assert.equal(compareMonth.periodSummary.revenue, 85_000_000);
  assert.equal(compareMonth.series.length, 12);
  assert.equal(compareMonth.series[10].polomiminRevenue, 25_000_000);
  assert.equal(compareMonth.series[10].manpjRevenue, 60_000_000);
  assert.equal(compareMonth.donutSlices[0].id, "ManPJ");
  assert.equal(compareMonth.donutSlices[1].id, "Polomimin");

  // 4. Year view computes growth across years accurately
  const multiYearOrders: Order[] = [
    ...orders,
    makeOrder({
      id: "5",
      maDH: "DH-2025-10-01",
      ngayDat: "2025-10-01",
      thuongHieu: "Polomimin",
      items: [{ id: "e", spId: "M01", spTen: "Bộ Polo", soLuong: 100, donGia: 200_000, thanhTien: 20_000_000 }],
    }),
  ];
  const yearView = computeOrderDashboardAnalytics({
    orders: multiYearOrders,
    brandFilter: "Polomimin",
    granularity: "year",
    year: 2026,
    month: 11,
  });
  assert.deepEqual(yearView.availableYears, [2025, 2026]);
  assert.equal(yearView.series[0].label, "2025");
  assert.equal(yearView.series[0].revenue, 20_000_000);
  assert.equal(yearView.series[1].label, "2026");
  assert.equal(yearView.series[1].revenue, 25_000_000);
  assert.equal(yearView.growthPercent, 25); // (25M - 20M) / 20M = +25%
});

test("findLatestPeriodForBrand anchors Polomimin to Nov 2026 even when ManPJ has a Dec 2026 order", () => {
  const orders: Order[] = [
    makeOrder({
      id: "dh-polo-nov",
      maDH: "DH-2026-11-30-011",
      ngayDat: "2026-11-30",
      thuongHieu: "Polomimin",
      items: [{ id: "1", spId: "M01", spTen: "Áo Polo", soLuong: 100, donGia: 100_000, thanhTien: 10_000_000 }],
    }),
    makeOrder({
      id: "dh-mixed-nov",
      maDH: "DH-2026-12-07-012",
      ngayDat: "2026-11-29",
      items: [
        { id: "2", spId: "M04", spTen: "Bộ Polo", soLuong: 100, donGia: 86_000, thanhTien: 8_600_000, thuongHieuSP: "Polomimin" },
        { id: "3", spId: "BPJ-336", spTen: "Bộ Man PJ", soLuong: 100, donGia: 96_000, thanhTien: 9_600_000, thuongHieuSP: "ManPJ" },
      ],
    }),
    makeOrder({
      id: "dh-manpj-dec",
      maDH: "DH-2026-11-12-006",
      ngayDat: "2026-12-11",
      thuongHieu: "ManPJ",
      items: [{ id: "4", spId: "CUSTOM", spTen: "Áo Sale", soLuong: 1000, donGia: 40_000, thanhTien: 40_000_000 }],
    }),
  ];

  const poloLatest = findLatestPeriodForBrand({ orders, brandFilter: "Polomimin" });
  assert.equal(poloLatest?.year, 2026);
  assert.equal(poloLatest?.month, 11);
  assert.equal(
    hasOrdersInBrandPeriod({ orders, brandFilter: "Polomimin", granularity: "day", year: 2026, month: 12 }),
    false
  );
  assert.equal(
    hasOrdersInBrandPeriod({ orders, brandFilter: "Polomimin", granularity: "day", year: 2026, month: 11 }),
    true
  );

  const manpjLatest = findLatestPeriodForBrand({ orders, brandFilter: "ManPJ" });
  assert.equal(manpjLatest?.year, 2026);
  assert.equal(manpjLatest?.month, 12);
});
