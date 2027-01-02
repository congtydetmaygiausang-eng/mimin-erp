import test from "node:test";
import assert from "node:assert/strict";
import type { PhieuDatNccPhuLieu } from "../../../lib/data/phieu-dat-ncc";
import {
  SUPPLIER_STAGE_STEPS,
  buildPartnerReminderMessage,
  buildPhieuDatPrintHtml,
  computeSupplierDashboardStats,
  computeSupplierDebtReconciliation,
  filterOrdersForSupplierIsolation,
  formatOrderMaterialShortLabel,
  formatSupplierOptionLabel,
  getDeliveryDeadlineInfo,
  getNextSupplierWorkflowStatus,
  getOrderBoSummary,
  getOrderBuyAmount,
  getOrderDefectSummary,
  getOrderLenhCatDetail,
  getSupplierDisplayStatusLabel,
  getSupplierStageIndex,
  isBoMaterialItem,
  isOrderOwnedBySupplier,
  buildAccessoryVisualLookup,
  resolveColorSwatchMeta,
  resolveOrderColorGallery,
  resolveOrderItemAccessoryVisual,
  sanitizeDisplaySku,
} from "./phieu-dat-ncc-utils";

function makeOrder(overrides: Partial<PhieuDatNccPhuLieu>): PhieuDatNccPhuLieu {
  return {
    id: "po-1",
    maPhieu: "PO-20260921-5078",
    ngayDat: "2026-09-21",
    ngayGiao: "2026-09-28",
    maKhachHang: "",
    maNcc: "NCC-005",
    maVatTu: "BO-12",
    tenVatTu: "Bo navy",
    mauSac: "NAVY",
    quyCach: "",
    donVi: "bộ",
    soLuong: 1900,
    donGiaMua: 9000,
    donGiaBan: 0,
    phiVanChuyen: 0,
    chiPhiKhac: 0,
    thueVat: 0,
    giaoThangKhach: false,
    diaChiGiao: "Kho phụ liệu MIMIN",
    ghiChu: "",
    hinhAnh: [],
    trangThai: "Hoàn thành",
    createdAt: "2026-09-21T08:00:00Z",
    ...overrides,
  };
}

test("getDeliveryDeadlineInfo accurately flags overdue, due_today, due_soon, and delivered/completed states", () => {
  const overdueConfirmed = getDeliveryDeadlineInfo("2026-09-28", "NCC xác nhận", "2026-12-05");
  assert.equal(overdueConfirmed.isOverdue, true);
  assert.equal(overdueConfirmed.isUndelivered, true);
  assert.equal(overdueConfirmed.state, "overdue");
  assert.equal(overdueConfirmed.daysOverdue, 68);

  const completedPastDue = getDeliveryDeadlineInfo("2026-09-28", "Hoàn thành", "2026-12-05");
  assert.equal(completedPastDue.isOverdue, false);
  assert.equal(completedPastDue.isUndelivered, false);
  assert.equal(completedPastDue.state, "delivered");

  const deliveredPastDue = getDeliveryDeadlineInfo("2026-09-28", "Đã giao", "2026-12-05");
  assert.equal(deliveredPastDue.isOverdue, false);
  assert.equal(deliveredPastDue.isUndelivered, false);
  assert.equal(deliveredPastDue.state, "delivered");

  const dueToday = getDeliveryDeadlineInfo("2026-12-05", "Đang dệt", "2026-12-05");
  assert.equal(dueToday.state, "due_today");
  assert.equal(dueToday.isOverdue, false);
  assert.equal(dueToday.isUndelivered, true);

  const dueSoon = getDeliveryDeadlineInfo("2026-12-07", "NCC xác nhận", "2026-12-05");
  assert.equal(dueSoon.state, "due_soon");
  assert.equal(dueSoon.daysRemaining, 2);
});

test("isBoMaterialItem and getOrderBoSummary isolate Bo cổ items without false positives", () => {
  assert.equal(isBoMaterialItem({ maVatTu: "BO-23", tenVatTu: "Bo trơn XANH NHỚT 069" }), true);
  assert.equal(isBoMaterialItem({ maVatTu: "BT-09", tenVatTu: "Bo cổ trụ RÊU 036" }), true);
  assert.equal(isBoMaterialItem({ maVatTu: "", tenVatTu: "Bo navy" }), true);

  assert.equal(isBoMaterialItem({ maVatTu: "PL-115", tenVatTu: "Bao bì ManPJ" }), false);
  assert.equal(isBoMaterialItem({ maVatTu: "GIAYCOVUONG", tenVatTu: "Giấy cổ trụ" }), false);
  assert.equal(isBoMaterialItem({ maVatTu: "NUT-01", tenVatTu: "Nút - TRẮNG" }), false);
  assert.equal(isBoMaterialItem({ maVatTu: "PL-114", tenVatTu: "Thẻ bài Polomimin" }), false);

  const multiOrder = makeOrder({
    items: [
      { id: "1", maVatTu: "BO-23", tenVatTu: "Bo trơn XANH NHỚT 069", mauSac: "XANH", quyCach: "", donVi: "bộ", soLuong: 340, donGiaMua: 6000, donGiaBan: 0, hinhAnh: "" },
      { id: "2", maVatTu: "PL-115", tenVatTu: "Bao bì ManPJ", mauSac: "", quyCach: "", donVi: "cái", soLuong: 340, donGiaMua: 750, donGiaBan: 0, hinhAnh: "" },
    ],
  });
  const summary = getOrderBoSummary(multiOrder);
  assert.equal(summary.isBoOrder, true);
  assert.deepEqual(summary.boCodes, ["BO-23"]);
  assert.equal(summary.totalBoQty, 340);
  assert.equal(getOrderBuyAmount(multiOrder), 340 * 6000 + 340 * 750);
});

test("formatSupplierOptionLabel includes full name and phone number", () => {
  assert.equal(
    formatSupplierOptionLabel({ ma_ncc: "NCC-006", ten_ncc: "Hộ kinh doanh Vũ Văn Hiệp", sdt: "0901061725" }),
    "Hộ kinh doanh Vũ Văn Hiệp — SĐT: 0901061725 (NCC-006)"
  );
  assert.equal(
    formatSupplierOptionLabel({ ma_ncc: "NCC-005", ten_ncc: "Công ty Cổ phần Dệt Nhuộm Phú Long", sdt: "" }),
    "Công ty Cổ phần Dệt Nhuộm Phú Long (NCC-005)"
  );
});

test("buildPartnerReminderMessage generates clear overdue Bo reminder text", () => {
  const msg = buildPartnerReminderMessage({
    order: makeOrder({ trangThai: "NCC xác nhận" }),
    supplierName: "Công ty Cổ phần Dệt Nhuộm Phú Long",
    todayStr: "2026-12-05",
  });
  assert.match(msg, /PO-20260921-5078/);
  assert.match(msg, /BO-12 - Bo navy/);
  assert.match(msg, /quá hạn 68 ngày/);
  assert.match(msg, /Công ty Cổ phần Dệt Nhuộm Phú Long/);
});

test("buildAccessoryVisualLookup & resolveOrderItemAccessoryVisual resolve live Kho Phu Lieu photo & color accurately", () => {
  const lookup = buildAccessoryVisualLookup(
    [
      {
        maVT: "BO-12",
        tenVT: "Bo Cổ Trơn - XANH ĐEN CM",
        mauSac: "XANH ĐEN CM",
        loai: "Bo cổ",
        hinhAnh: "https://example.com/kho-pl-bo12.jpg",
      },
      {
        maVT: "DAYKEO",
        tenVT: "Dây kéo",
        mauSac: "Đen",
        loai: "Phụ liệu",
        hinhAnh: "https://example.com/kho-pl-daykeo.jpg",
      },
    ],
    { "BO-12": "https://example.com/kho-pl-bo12-uploaded.jpg" }
  );

  // Order item lacking stored image resolves uploaded image & color from Kho Phụ Liệu
  const visBo12 = resolveOrderItemAccessoryVisual(
    { maVatTu: "BO-12", tenVatTu: "Bo Cổ Trơn - XANH ĐEN CM", mauSac: "", hinhAnh: "" },
    lookup
  );
  assert.equal(visBo12.category, "bo_co");
  assert.equal(visBo12.mauSac, "XANH ĐEN CM");
  assert.equal(visBo12.hinhAnh, "https://example.com/kho-pl-bo12-uploaded.jpg");

  // Standard BO-14 falls back to catalog image/swatch with category=bo_co
  const visBo14 = resolveOrderItemAccessoryVisual(
    { maVatTu: "BO-14", tenVatTu: "Bo Cổ Trơn - XANH ĐÁ 08", mauSac: "", hinhAnh: "" },
    lookup
  );
  assert.equal(visBo14.category, "bo_co");
  assert.equal(visBo14.mauSac, "XANH ĐÁ 08");
  assert.match(visBo14.hinhAnh, /bo-14\.png|swatch_VAI-16\.jpg/);

  // Non-BO accessory keeps exact uploaded photo & color from Kho Phụ Liệu
  const visDayKeo = resolveOrderItemAccessoryVisual(
    { maVatTu: "DAYKEO", tenVatTu: "Dây kéo", mauSac: "", hinhAnh: "" },
    lookup
  );
  assert.equal(visDayKeo.category, "phu_lieu");
  assert.equal(visDayKeo.mauSac, "Đen");
  assert.equal(visDayKeo.hinhAnh, "https://example.com/kho-pl-daykeo.jpg");
});

test("getOrderLenhCatDetail and buildPhieuDatPrintHtml render linked cutting orders and all Bo lines clearly", () => {
  const singleLcOrder = makeOrder({
    maPhieu: "PDN-20261216-NCC-00-OPV7",
    ghiChu: "[Đặt cho MIMIN] Đặt bù vật tư thiếu cho Lệnh cắt LC-2026-0404 từ Điều phối KHSX",
    lenhCatId: undefined,
    items: [
      { id: "1", maVatTu: "BO-13", tenVatTu: "Bo Cổ Trơn - ĐEN CM 030", mauSac: "ĐEN CM 030", quyCach: "Bo cổ", donVi: "bộ", soLuong: 804, donGiaMua: 5400, donGiaBan: 0, hinhAnh: "" },
      { id: "2", maVatTu: "BO-01", tenVatTu: "Bo Cổ Trơn - TRẮNG", mauSac: "TRẮNG", quyCach: "Bo cổ", donVi: "bộ", soLuong: 452, donGiaMua: 5400, donGiaBan: 0, hinhAnh: "" },
    ],
  });

  const singleDetail = getOrderLenhCatDetail(singleLcOrder, [
    { id: "LC-2026-0404", maSP: "M37", tenSP: "BỘ TRỤ TRƠN ĐI IN", hanHoanThanh: "2026-12-27" },
  ]);
  assert.deepEqual(singleDetail.lenhCatIds, ["LC-2026-0404"]);
  assert.equal(singleDetail.groups.length, 1);
  assert.equal(singleDetail.groups[0].maSP, "M37");
  assert.equal(singleDetail.groups[0].tenSP, "BỘ TRỤ TRƠN ĐI IN");
  assert.equal(singleDetail.groups[0].boItems.length, 2);
  assert.equal(singleDetail.groups[0].totalBoQty, 1256);
  assert.equal(
    formatOrderMaterialShortLabel(singleDetail.groups[0].boItems[1]),
    "[BO-01] Bo Cổ Trơn - TRẮNG — 452 bộ"
  );

  const mergedOrder = makeOrder({
    maPhieu: "PDN-20261219-NCC-00-GOP1",
    lenhCatIds: ["LC-2026-0412", "LC-2026-0416"],
    lenhCatBreakdowns: [
      { lenhCatId: "LC-2026-0412", tenSP: "BỘ TRỤ", sku: "BO-12", tenVT: "Bo Cổ Trơn - XANH ĐEN CM", mauSac: "XANH ĐEN CM", soLuong: 204 },
      { lenhCatId: "LC-2026-0416", tenSP: "ÁO TRỤ LẺ VAI", sku: "BO-34", tenVT: "Bo Cổ Trơn - ĐỎ ĐÔ", mauSac: "ĐỎ ĐÔ - BM45", soLuong: 72 },
    ],
    items: [
      { id: "1", maVatTu: "BO-12", tenVatTu: "Bo Cổ Trơn - XANH ĐEN CM", mauSac: "XANH ĐEN CM", quyCach: "Bo cổ", donVi: "bộ", soLuong: 204, donGiaMua: 5000, donGiaBan: 0, hinhAnh: "" },
      { id: "2", maVatTu: "BO-34", tenVatTu: "Bo Cổ Trơn - ĐỎ ĐÔ", mauSac: "ĐỎ ĐÔ - BM45", quyCach: "Bo cổ", donVi: "bộ", soLuong: 72, donGiaMua: 5000, donGiaBan: 0, hinhAnh: "" },
    ],
  });

  const mergedDetail = getOrderLenhCatDetail(mergedOrder);
  assert.deepEqual(mergedDetail.lenhCatIds, ["LC-2026-0412", "LC-2026-0416"]);
  assert.equal(mergedDetail.groups[0].boItems[0].maVatTu, "BO-12");
  assert.equal(mergedDetail.groups[1].boItems[0].maVatTu, "BO-34");

  const html = buildPhieuDatPrintHtml({
    order: singleLcOrder,
    target: "ncc",
    supplier: { ten_ncc: "Hộ kinh doanh Vũ Văn Hiệp", sdt: "0974513950", dia_chi: "Bình Tân" },
    subtotal: 1256 * 5400,
    lenhCatList: [{ id: "LC-2026-0404", maSP: "M37", tenSP: "BỘ TRỤ TRƠN ĐI IN" }],
  });
  assert.match(html, /LC-2026-0404/);
  assert.match(html, /BỘ TRỤ TRƠN ĐI IN/);
  assert.match(html, /BO-13/);
  assert.match(html, /BO-01/);
  assert.match(html, /804/);
  assert.match(html, /452/);
  assert.match(html, /white-space:\s*nowrap/);
  // Single-LC table has 5 columns and tfoot uses colspan="2" (+3 remaining = 5)
  assert.doesNotMatch(html, /<th>Lệnh cắt<\/th>/);
  assert.match(html, /<td colspan="2">Tổng cộng/);

  const multiLcHtml = buildPhieuDatPrintHtml({
    order: mergedOrder,
    target: "ncc",
    supplier: { ten_ncc: "Hộ kinh doanh Vũ Văn Hiệp", sdt: "0974513950", dia_chi: "Bình Tân" },
    subtotal: 276 * 5000,
    lenhCatList: [
      { id: "LC-2026-0412", maSP: "KT03", tenSP: "BỘ TRỤ" },
      { id: "LC-2026-0416", maSP: "M39", tenSP: "ÁO TRỤ LẺ VAI" },
    ],
  });
  assert.match(multiLcHtml, /<th>Lệnh cắt<\/th>/);
  assert.match(multiLcHtml, /<td colspan="3">Tổng cộng/);
  assert.match(multiLcHtml, /LC-2026-0412/);
  assert.match(multiLcHtml, /LC-2026-0416/);
});

test("resolveColorSwatchMeta resolves solid Bo colors, light white borders, and striped Bo collars accurately", () => {
  const xamChi = resolveColorSwatchMeta({
    maVatTu: "BO-17",
    tenVatTu: "Bo Cổ Trơn - XÁM CHÌ 066",
    mauSac: "XÁM CHÌ 066",
  });
  assert.equal(xamChi.isStriped, false);
  assert.equal(xamChi.primaryHex, "#565B58");
  assert.equal(xamChi.displayColorName, "XÁM CHÌ 066");
  assert.equal(xamChi.isLight, false);

  const whiteBo = resolveColorSwatchMeta({
    maVatTu: "BO-01",
    tenVatTu: "Bo Cổ Trơn - TRẮNG",
    mauSac: "TRẮNG",
  });
  assert.equal(whiteBo.primaryHex, "#FFFFFF");
  assert.equal(whiteBo.isLight, true);

  const stripedBo = resolveColorSwatchMeta({
    maVatTu: "BO-SOC-001",
    tenVatTu: "Bo cổ 1 sọc TRẮNG · Sọc ĐEN CM",
    mauSac: "Nền TRẮNG · Sọc ĐEN CM",
    quyCach: "Bo cổ sọc · Nền: TRẮNG · Kiểu: 1 sọc · Màu sọc: ĐEN CM",
  });
  assert.equal(stripedBo.isStriped, true);
  assert.equal(stripedBo.primaryHex, "#FFFFFF");
  assert.equal(stripedBo.stripeHex, "#121212");
  assert.equal(stripedBo.nenName, "TRẮNG");
  assert.equal(stripedBo.socName, "ĐEN CM");
});

test("computeSupplierDashboardStats & getOrderDefectSummary aggregate revenue, counts, period filters, and defect handling", () => {
  const orders: PhieuDatNccPhuLieu[] = [
    makeOrder({
      id: "o-new",
      maPhieu: "PDN-NEW",
      ngayDat: "2027-01-02",
      ngayGiao: "2027-01-07",
      trangThai: "Đã gửi NCC",
      soLuong: 320,
      donGiaMua: 5250,
    }),
    makeOrder({
      id: "o-weave",
      maPhieu: "PDN-WEAVE",
      ngayDat: "2027-01-01",
      ngayGiao: "2026-12-30",
      trangThai: "Đang dệt",
      soLuong: 200,
      donGiaMua: 5000,
      loiPhatSinh: [
        {
          id: "err-1",
          ngayBao: "2027-01-01T10:00:00Z",
          nguoiBao: "MIMIN QC",
          loaiLoi: "Lệch màu / Sọc bo",
          soLuongLoi: 12,
          maVatTu: "BO-10",
          mauSac: "XANH ĐEN CM",
          moTa: "Ánh hơi nhạt so với vải",
          trangThai: "cho_xu_ly",
        },
        {
          id: "err-2",
          ngayBao: "2026-12-31T08:00:00Z",
          nguoiBao: "NCC",
          loaiLoi: "Thiếu số lượng",
          soLuongLoi: 5,
          moTa: "Thiếu 5 bộ",
          trangThai: "da_khac_phuc",
          cachXuLy: "Đã dệt bù",
        },
      ],
    }),
    makeOrder({
      id: "o-done-prev-month",
      maPhieu: "PDN-DONE",
      ngayDat: "2026-12-20",
      ngayGiao: "2026-12-26",
      trangThai: "Đã giao",
      soLuong: 400,
      donGiaMua: 6000,
    }),
  ];

  const allStats = computeSupplierDashboardStats(orders, { period: "all", todayStr: "2027-01-02" });
  assert.equal(allStats.totalOrders, 3);
  assert.equal(allStats.newWaitingCount, 1);
  assert.equal(allStats.inProgressCount, 1);
  assert.equal(allStats.completedDeliveredCount, 1);
  assert.equal(allStats.overdueCount, 1);
  assert.equal(allStats.realizedRevenue, 400 * 6000);
  assert.equal(allStats.inProgressRevenue, 320 * 5250 + 200 * 5000);
  assert.equal(allStats.totalRevenue, 320 * 5250 + 200 * 5000 + 400 * 6000);
  assert.equal(allStats.openDefectCount, 1);
  assert.equal(allStats.resolvedDefectCount, 1);
  assert.equal(allStats.defectUnitsCount, 17);
  assert.equal(allStats.ordersWithOpenDefectCount, 1);

  const monthStats = computeSupplierDashboardStats(orders, { period: "month", todayStr: "2027-01-02" });
  assert.equal(monthStats.totalOrders, 2);
  assert.equal(monthStats.realizedRevenue, 0);
  assert.equal(monthStats.totalRevenue, 320 * 5250 + 200 * 5000);

  const todayStats = computeSupplierDashboardStats(orders, { period: "today", todayStr: "2027-01-02" });
  assert.equal(todayStats.totalOrders, 1);
  assert.equal(todayStats.newWaitingCount, 1);

  const defectSum = getOrderDefectSummary(orders[1]);
  assert.equal(defectSum.hasOpenDefect, true);
  assert.equal(defectSum.openDefectUnits, 12);

  const printWithDefect = buildPhieuDatPrintHtml({
    order: orders[1],
    target: "ncc",
    subtotal: 200 * 5000,
  });
  assert.match(printWithDefect, /swatch-dot/);
  assert.match(printWithDefect, /Lệch màu \/ Sọc bo/);
  assert.match(printWithDefect, /Đã dệt bù/);
});

test("sanitizeDisplaySku, resolveOrderColorGallery & A4/A5/A6 print layouts match full shirt & collar images cleanly", () => {
  assert.equal(sanitizeDisplaySku("bo::BO CO 1 SOC - NEN TRANG - SOC DEN CM"), "BO-SỌC");
  assert.equal(sanitizeDisplaySku("BO-17"), "BO-17");

  const labelClean = formatOrderMaterialShortLabel({
    maVatTu: "bo::BO CO 1 SOC - NEN TRANG - SOC DEN CM",
    tenVatTu: "Bo cổ 1 sọc - Nền TRẮNG · Sọc ĐEN CM",
    mauSac: "Nền TRẮNG · Sọc ĐEN CM",
    soLuong: 80,
    donVi: "bộ",
  });
  assert.doesNotMatch(labelClean, /bo::/i);
  assert.match(labelClean, /\[BO-SỌC\]/);

  const lcOrder = makeOrder({
    maPhieu: "PDN-20270102-NCC-00-71KE",
    lenhCatId: "LC-2026-0432",
    lenhCatIds: ["LC-2026-0432"],
    maNcc: "NCC-006",
    items: [
      { id: "i1", maVatTu: "BO-17", tenVatTu: "Bo Cổ Trơn - XÁM CHÌ 066", mauSac: "XÁM CHÌ 066", quyCach: "Bo cổ", donVi: "bộ", soLuong: 80, donGiaMua: 5000, donGiaBan: 0, hinhAnh: "" },
      { id: "i2", maVatTu: "BO-10", tenVatTu: "Bo Cổ Trơn - XANH ĐEN CM", mauSac: "XANH ĐEN CM", quyCach: "Bo cổ", donVi: "bộ", soLuong: 80, donGiaMua: 5000, donGiaBan: 0, hinhAnh: "" },
      { id: "i3", maVatTu: "BO-13", tenVatTu: "Bo Cổ Trơn - XANH ĐEN THƯỜNG", mauSac: "XANH ĐEN THƯỜNG", quyCach: "Bo cổ", donVi: "bộ", soLuong: 80, donGiaMua: 5000, donGiaBan: 0, hinhAnh: "" },
      { id: "i4", maVatTu: "bo::BO CO 1 SOC - NEN TRANG - SOC DEN CM", tenVatTu: "Bo cổ 1 sọc - Nền TRẮNG · Sọc ĐEN CM", mauSac: "Nền TRẮNG · Sọc ĐEN CM", quyCach: "Bo cổ 1 sọc", donVi: "bộ", soLuong: 80, donGiaMua: 6000, donGiaBan: 0, hinhAnh: "https://cdn.example.com/trang-shirt.jpg" },
    ],
  });

  const lenhCatList = [
    {
      id: "LC-2026-0432",
      maSP: "TRANG-20",
      tenSP: "ÁO TRỤ CÓ TÚI",
      hanHoanThanh: "2027-01-03",
      dsMau: [
        { ten: "XÁM CHÌ 066", img: "https://cdn.example.com/xam-chi-066.jpg" },
        { ten: "XANH ĐEN CM", img: "https://cdn.example.com/xanh-den-cm.jpg" },
        { ten: "XANH ĐEN THƯỜNG", img: "https://cdn.example.com/xanh-den-thuong.jpg" },
        {
          ten: "TRẮNG",
          img: "https://cdn.example.com/trang-shirt.jpg",
          boCoTheoMau: "boSoc",
          boCoSoc: { coSoc: true, mauNen: "TRẮNG", mauSoc: "ĐEN CM", soSoc: "1 sọc" },
        },
      ],
    },
  ];

  const lookup = buildAccessoryVisualLookup([]);
  const gallery = resolveOrderColorGallery(lcOrder, lenhCatList, lookup);

  assert.equal(gallery.length, 4);
  assert.equal(gallery[0].garmentImage, "https://cdn.example.com/xam-chi-066.jpg");
  assert.equal(gallery[0].collarImage, "/company/bo-co/bo-17.png");
  assert.equal(gallery[1].garmentImage, "https://cdn.example.com/xanh-den-cm.jpg");
  assert.equal(gallery[1].collarImage, "/company/bo-co/bo-10.png");
  assert.equal(gallery[2].garmentImage, "https://cdn.example.com/xanh-den-thuong.jpg");
  assert.equal(gallery[2].collarImage, "/company/bo-co/bo-13.png");
  assert.equal(gallery[3].displaySku, "BO-SỌC");
  assert.equal(gallery[3].garmentImage, "https://cdn.example.com/trang-shirt.jpg");

  const a4Html = buildPhieuDatPrintHtml({
    order: lcOrder,
    target: "ncc",
    supplier: { ten_ncc: "Hộ kinh doanh Vũ Văn Hiệp", sdt: "0974513950", dia_chi: "Bình Tân" },
    subtotal: 1680000,
    lenhCatList,
    visualLookup: lookup,
    paperSize: "A4",
    originUrl: "https://mimin.vn",
  });
  assert.match(a4Html, /@page\{size:A4 portrait/);
  assert.match(a4Html, /HÌNH ẢNH MÀU ÁO &amp; MẪU BO CỔ ĐỐI CHIẾU \(4 màu\)/);
  assert.match(a4Html, /https:\/\/cdn\.example\.com\/xanh-den-cm\.jpg/);
  assert.match(a4Html, /https:\/\/mimin\.vn\/company\/bo-co\/bo-10\.png/);
  assert.match(a4Html, /gal-collar-zoom/);
  assert.doesNotMatch(a4Html, /data:image\/svg\+xml/);
  assert.match(a4Html, /CÔNG TY TNHH DỆT MAY GIÀU SANG/);
  assert.doesNotMatch(a4Html, /bo::/i);

  const a5Html = buildPhieuDatPrintHtml({
    order: lcOrder,
    target: "ncc",
    subtotal: 1680000,
    lenhCatList,
    visualLookup: lookup,
    paperSize: "A5",
  });
  assert.match(a5Html, /@page\{size:A5 portrait/);
  assert.match(a5Html, /repeat\(4,minmax\(0,1fr\)\)/);

  const a6Html = buildPhieuDatPrintHtml({
    order: lcOrder,
    target: "ncc",
    subtotal: 1680000,
    lenhCatList,
    visualLookup: lookup,
    paperSize: "A6",
  });
  assert.match(a6Html, /@page\{size:A6 portrait/);
  assert.match(a6Html, /Khổ giấy A6/);

  // Case thực tế PDN-20270102-NCC-00-71KE: ghép đúng từng cặp [Bo... -> Ao-...] trong order.hinhAnh
  // kể cả khi user NCC không nhìn thấy đầy đủ Lệnh cắt hoặc màu phối khác màu thân áo
  const realAttachedOrder = makeOrder({
    maPhieu: "PDN-20270102-NCC-00-71KE",
    lenhCatId: "LC-2026-0432",
    lenhCatIds: ["LC-2026-0432"],
    hinhAnh: [
      { id: "h0", name: "Bo Cổ Trơn - XÁM CHÌ 066.jpg", size: 0, type: "image/jpeg", dataUrl: "/company/bo-co/bo-17.png", category: "Ảnh sản phẩm", uploadedAt: "2027-01-02T00:00:00Z" },
      { id: "h1", name: "Ao-BÒ 068.jpg", size: 0, type: "image/jpeg", dataUrl: "https://cdn.example.com/ao-bo-068.jpg", category: "Ảnh sản phẩm", uploadedAt: "2027-01-02T00:00:00Z" },
      { id: "h2", name: "Bo Cổ Trơn - XANH ĐEN CM.jpg", size: 0, type: "image/jpeg", dataUrl: "/company/bo-co/bo-10.png", category: "Ảnh sản phẩm", uploadedAt: "2027-01-02T00:00:00Z" },
      { id: "h3", name: "Ao-XÁM CHÌ 035.jpg", size: 0, type: "image/jpeg", dataUrl: "https://cdn.example.com/ao-xam-chi-035.jpg", category: "Ảnh sản phẩm", uploadedAt: "2027-01-02T00:00:00Z" },
      { id: "h4", name: "Bo Cổ Trơn - XANH ĐEN THƯỜNG.jpg", size: 0, type: "image/jpeg", dataUrl: "/company/bo-co/bo-13.png", category: "Ảnh sản phẩm", uploadedAt: "2027-01-02T00:00:00Z" },
      { id: "h5", name: "Ao-ĐEN CM.jpg", size: 0, type: "image/jpeg", dataUrl: "https://cdn.example.com/ao-den-cm.jpg", category: "Ảnh sản phẩm", uploadedAt: "2027-01-02T00:00:00Z" },
    ],
    items: [
      { id: "1", maVatTu: "BO-17", tenVatTu: "Bo Cổ Trơn - XÁM CHÌ 066", mauSac: "XÁM CHÌ 066", quyCach: "Bo cổ", donVi: "bộ", soLuong: 80, donGiaMua: 5000, donGiaBan: 0, hinhAnh: "/company/bo-co/bo-17.png" },
      { id: "2", maVatTu: "BO-10", tenVatTu: "Bo Cổ Trơn - XANH ĐEN CM", mauSac: "XANH ĐEN CM", quyCach: "Bo cổ", donVi: "bộ", soLuong: 80, donGiaMua: 5000, donGiaBan: 0, hinhAnh: "/company/bo-co/bo-10.png" },
      { id: "3", maVatTu: "BO-13", tenVatTu: "Bo Cổ Trơn - XANH ĐEN THƯỜNG", mauSac: "XANH ĐEN THƯỜNG", quyCach: "Bo cổ", donVi: "bộ", soLuong: 80, donGiaMua: 5000, donGiaBan: 0, hinhAnh: "/company/bo-co/bo-13.png" },
      { id: "4", maVatTu: "", tenVatTu: "Bo cổ 1 sọc - Nền TRẮNG · Sọc ĐEN CM", mauSac: "Nền TRẮNG · Sọc ĐEN CM", quyCach: "Bo cổ", donVi: "bộ", soLuong: 80, donGiaMua: 6000, donGiaBan: 0, hinhAnh: "https://cdn.example.com/ao-trang-soc.jpg" },
    ],
  });

  const resolvedReal = resolveOrderColorGallery(realAttachedOrder, [], lookup);
  assert.equal(resolvedReal[0].garmentImage, "https://cdn.example.com/ao-bo-068.jpg");
  assert.equal(resolvedReal[1].garmentImage, "https://cdn.example.com/ao-xam-chi-035.jpg");
  assert.equal(resolvedReal[2].garmentImage, "https://cdn.example.com/ao-den-cm.jpg");
  assert.equal(resolvedReal[3].garmentImage, "https://cdn.example.com/ao-trang-soc.jpg");
  assert.equal(resolvedReal[3].useCollarCropFromGarment, true);
  assert.equal(resolvedReal[0].useCollarCropFromGarment, false);

  const printWithRealCollarCrop = buildPhieuDatPrintHtml({
    order: realAttachedOrder,
    target: "ncc",
    subtotal: 1680000,
    visualLookup: lookup,
    croppedCollarOverrides: { 3: "data:image/jpeg;base64,/9j/cropped-collar" },
  });
  assert.match(printWithRealCollarCrop, /data:image\/jpeg;base64,\/9j\/cropped-collar/);
  assert.match(printWithRealCollarCrop, /<span>Cổ áo<\/span>/);
  assert.doesNotMatch(printWithRealCollarCrop, /data:image\/svg\+xml/);
});

test("4-step supplier workflow (Chờ nhận -> Xác nhận -> Giao hàng -> Hoàn thành) & strict per-NCC isolation", () => {
  assert.deepEqual(
    SUPPLIER_STAGE_STEPS.map((s) => s.label),
    ["Chờ nhận", "Xác nhận", "Giao hàng", "Hoàn thành"]
  );
  assert.equal(getSupplierStageIndex("Đã gửi NCC"), 0);
  assert.equal(getSupplierStageIndex("NCC xác nhận"), 1);
  assert.equal(getSupplierStageIndex("Đang dệt"), 1); // legacy status maps to Xác nhận
  assert.equal(getSupplierStageIndex("Đã giao"), 2);
  assert.equal(getSupplierStageIndex("Hoàn thành"), 3);

  assert.equal(getSupplierDisplayStatusLabel("Đã gửi NCC"), "Chờ nhận");
  assert.equal(getSupplierDisplayStatusLabel("NCC xác nhận"), "Xác nhận");
  assert.equal(getSupplierDisplayStatusLabel("Đã giao"), "Giao hàng");
  assert.equal(getSupplierDisplayStatusLabel("Hoàn thành"), "Hoàn thành");

  assert.equal(getNextSupplierWorkflowStatus({ trangThai: "Đã gửi NCC" }, "accessory_supplier"), "NCC xác nhận");
  assert.equal(getNextSupplierWorkflowStatus({ trangThai: "NCC xác nhận" }, "accessory_supplier"), "Đã giao");
  assert.equal(getNextSupplierWorkflowStatus({ trangThai: "Đang dệt" }, "accessory_supplier"), "Đã giao");
  assert.equal(getNextSupplierWorkflowStatus({ trangThai: "Đã giao" }, "accessory_supplier"), "Hoàn thành");
  assert.equal(getNextSupplierWorkflowStatus({ trangThai: "Hoàn thành" }, "accessory_supplier"), null);

  const mixedOrders: PhieuDatNccPhuLieu[] = [
    makeOrder({ id: "o1", maPhieu: "PDN-HIEP-1", maNcc: "NCC-006", trangThai: "Đã gửi NCC" }),
    makeOrder({ id: "o2", maPhieu: "PDN-HIEP-DRAFT", maNcc: "NCC-006", trangThai: "Nháp" }),
    makeOrder({ id: "o3", maPhieu: "PDN-OTHER-1", maNcc: "NCC-005", trangThai: "Đã gửi NCC" }),
    makeOrder({
      id: "o4",
      maPhieu: "PDN-OTHER-ORG",
      maNcc: "NCC-007",
      supplierOrganizationId: "ncc:NCC-007",
      trangThai: "NCC xác nhận",
    }),
  ];

  // User NCC-006 (Vũ Văn Hiệp) ONLY sees own sent/active orders, NEVER drafts or other NCCs (even with spurious SYSTEM workspace)
  const hiepUser = { id: "u-hiep", role: "accessory_supplier", maNV: "NCC-006", email: "hiep@ncc.vn" };
  const hiepOrders = filterOrdersForSupplierIsolation(
    mixedOrders,
    hiepUser,
    [{ id: "ws-sys", code: "MIMIN", dataScope: "SYSTEM" }]
  );
  assert.deepEqual(
    hiepOrders.map((o) => o.maPhieu),
    ["PDN-HIEP-1"]
  );
  assert.equal(isOrderOwnedBySupplier(mixedOrders[0], hiepUser), true);
  assert.equal(isOrderOwnedBySupplier(mixedOrders[2], hiepUser), false);

  // User NCC-005 only sees NCC-005 orders
  const ncc005User = { id: "u-005", role: "accessory_supplier", maNV: "NCC-005" };
  assert.deepEqual(
    filterOrdersForSupplierIsolation(mixedOrders, ncc005User).map((o) => o.maPhieu),
    ["PDN-OTHER-1"]
  );

  // External supplier with missing maNV fails closed (0 orders leaked)
  const brokenSupplier = { id: "u-broken", role: "accessory_supplier", email: "broken@ncc.vn" };
  assert.equal(filterOrdersForSupplierIsolation(mixedOrders, brokenSupplier).length, 0);

  // Internal MIMIN admin sees all orders
  const adminUser = { id: "u-admin", role: "admin", email: "sang@mimin.vn" };
  assert.equal(filterOrdersForSupplierIsolation(mixedOrders, adminUser).length, 4);
});

test("computeSupplierDebtReconciliation computes defect deductions (open, compensated, confirmed deduction) & net NCC debt accurately", () => {
  const deliveredOrder = makeOrder({
    id: "po-delivered",
    maPhieu: "PDN-DELIV-01",
    maNcc: "NCC-006",
    trangThai: "Đã giao",
    items: [
      {
        id: "it-bo17",
        maVatTu: "BO-17",
        tenVatTu: "Bo Cổ Trơn - XÁM CHÌ 066",
        mauSac: "XÁM CHÌ 066",
        quyCach: "Bo cổ",
        donVi: "bộ",
        soLuong: 80,
        donGiaMua: 5000,
        donGiaBan: 0,
        hinhAnh: "",
      },
      {
        id: "it-soc",
        maVatTu: "BO-SOC-01",
        tenVatTu: "Bo cổ 1 sọc",
        mauSac: "Nền TRẮNG · Sọc ĐEN CM",
        quyCach: "Bo cổ",
        donVi: "bộ",
        soLuong: 80,
        donGiaMua: 6000,
        donGiaBan: 0,
        hinhAnh: "",
      },
    ],
    loiPhatSinh: [
      {
        id: "loi-open",
        ngayBao: "2027-01-02T09:00:00Z",
        nguoiBao: "Hồ Minh Sang",
        loaiLoi: "Lệch màu / Sọc bo",
        soLuongLoi: 10,
        maVatTu: "BO-17",
        mauSac: "XÁM CHÌ 066",
        moTa: "10 bộ bị lỗi sợi",
        trangThai: "cho_xu_ly",
      },
      {
        id: "loi-compensated",
        ngayBao: "2027-01-02T08:00:00Z",
        nguoiBao: "Hồ Minh Sang",
        loaiLoi: "Thiếu số lượng",
        soLuongLoi: 5,
        maVatTu: "BO-SOC-01",
        mauSac: "Nền TRẮNG · Sọc ĐEN CM",
        moTa: "Thiếu 5 bộ",
        trangThai: "da_khac_phuc",
        hinhThucXuLy: "doi_bu_hang",
        cachXuLy: "Đã dệt bù 5 bộ đạt",
      },
    ],
  });

  const activeOrder = makeOrder({
    id: "po-active",
    maPhieu: "PDN-ACTIVE-02",
    maNcc: "NCC-006",
    trangThai: "NCC xác nhận",
    items: [
      {
        id: "it-bo10",
        maVatTu: "BO-10",
        tenVatTu: "Bo Cổ Trơn - XANH ĐEN CM",
        mauSac: "XANH ĐEN CM",
        quyCach: "Bo cổ",
        donVi: "bộ",
        soLuong: 100,
        donGiaMua: 5000,
        donGiaBan: 0,
        hinhAnh: "",
      },
    ],
    loiPhatSinh: [
      {
        id: "loi-deduct-confirmed",
        ngayBao: "2027-01-02T09:30:00Z",
        nguoiBao: "Hồ Minh Sang",
        loaiLoi: "Lỗi dệt / Xước sợi",
        soLuongLoi: 4,
        maVatTu: "BO-10",
        mauSac: "XANH ĐEN CM",
        moTa: "Chốt trừ 4 bộ hỏng",
        trangThai: "da_khac_phuc",
        hinhThucXuLy: "tru_cong_no",
      },
    ],
  });

  // Gross delivered = 80*5000 + 80*6000 = 880.000
  // Delivered deduction = 10*5000 (open) + 0 (doi_bu_hang) = 50.000
  // Active pending gross = 100*5000 = 500.000, confirmed deduction = 4*5000 = 20.000
  const recon = computeSupplierDebtReconciliation({
    orders: [deliveredOrder, activeOrder],
    baseCatalogDebt: 2_000_000,
    payments: [
      { maNcc: "NCC-006", ngay: "2027-01-01", soTien: 500_000 },
      { maNcc: "NCC-005", ngay: "2027-01-01", soTien: 999_999 }, // ignored (other NCC)
    ],
    supplierCode: "NCC-006",
  });

  assert.equal(recon.deliveredGrossAmount, 880_000);
  assert.equal(recon.deliveredDefectDeduction, 50_000);
  assert.equal(recon.deliveredNetAmount, 830_000);
  assert.equal(recon.pendingGrossAmount, 500_000);
  assert.equal(recon.pendingDefectDeduction, 20_000);
  assert.equal(recon.totalDefectDeduction, 70_000);
  assert.equal(recon.totalDefectUnits, 19);
  assert.equal(recon.openDefectUnits, 10);
  assert.equal(recon.totalPaid, 500_000);
  // 2.000.000 + 880.000 - 50.000 - 500.000 = 2.330.000
  assert.equal(recon.netPayableDebt, 2_330_000);
  // 2.000.000 + 880.000 + 500.000 - 70.000 - 500.000 = 2.810.000
  assert.equal(recon.projectedNetDebtWithPending, 2_810_000);
  assert.equal(recon.defectLedger.length, 3);
});
