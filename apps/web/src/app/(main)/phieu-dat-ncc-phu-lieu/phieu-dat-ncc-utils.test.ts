import test from "node:test";
import assert from "node:assert/strict";
import type { PhieuDatNccPhuLieu } from "../../../lib/data/phieu-dat-ncc";
import {
  buildPartnerReminderMessage,
  formatSupplierOptionLabel,
  getDeliveryDeadlineInfo,
  getOrderBoSummary,
  getOrderBuyAmount,
  isBoMaterialItem,
  buildAccessoryVisualLookup,
  resolveOrderItemAccessoryVisual,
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

test("getDeliveryDeadlineInfo accurately flags overdue, due_today, due_soon, and delivered states", () => {
  const overdueCompleted = getDeliveryDeadlineInfo("2026-09-28", "Hoàn thành", "2026-12-05");
  assert.equal(overdueCompleted.isOverdue, true);
  assert.equal(overdueCompleted.isUndelivered, true);
  assert.equal(overdueCompleted.state, "overdue");
  assert.equal(overdueCompleted.daysOverdue, 68);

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
    order: makeOrder({}),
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

  // Standard BO-14 falls back to catalog swatch with category=bo_co
  const visBo14 = resolveOrderItemAccessoryVisual(
    { maVatTu: "BO-14", tenVatTu: "Bo Cổ Trơn - ĐEN THƯỜNG", mauSac: "", hinhAnh: "" },
    lookup
  );
  assert.equal(visBo14.category, "bo_co");
  assert.equal(visBo14.mauSac, "ĐEN THƯỜNG");
  assert.match(visBo14.hinhAnh, /swatch_VAI-14\.jpg/);

  // Non-BO accessory keeps exact uploaded photo & color from Kho Phụ Liệu
  const visDayKeo = resolveOrderItemAccessoryVisual(
    { maVatTu: "DAYKEO", tenVatTu: "Dây kéo", mauSac: "", hinhAnh: "" },
    lookup
  );
  assert.equal(visDayKeo.category, "phu_lieu");
  assert.equal(visDayKeo.mauSac, "Đen");
  assert.equal(visDayKeo.hinhAnh, "https://example.com/kho-pl-daykeo.jpg");
});
