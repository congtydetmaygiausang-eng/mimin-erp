import assert from "node:assert/strict";
import test from "node:test";
import {
  buildZaloDatBoMessage,
  extractLenhCatIdFromOrder,
  formatDateVn,
  isValidZaloUrl,
  normalizeZaloGroupLink,
  resolveZaloGroupLink,
  type ZaloNccGroupConfig,
} from "./zalo-ncc-share";
import type { PhieuDatNccPhuLieu } from "./data/phieu-dat-ncc";
import type { LenhCat } from "./data/lenh-cat-store";

function makeSampleOrder(overrides: Partial<PhieuDatNccPhuLieu> = {}): PhieuDatNccPhuLieu {
  return {
    id: "pdn-1",
    maPhieu: "PDN-20261208-NCC-01-R1TR",
    ngayDat: "2026-12-08",
    ngayGiao: "2026-12-13",
    nguoiTao: "Hồ Minh Sang",
    maKhachHang: "POLOMIMIN",
    maNcc: "NCC-01",
    maVatTu: "",
    tenVatTu: "Bo Cổ Trơn - CÀ PHÊ (150 bộ), Bo Cổ Trơn - XÁM NHẠT 81 (150 bộ)",
    mauSac: "",
    quyCach: "Bo cổ",
    donVi: "bộ",
    soLuong: 300,
    donGiaMua: 6000,
    donGiaBan: 0,
    phiVanChuyen: 0,
    chiPhiKhac: 0,
    thueVat: 0,
    giaoThangKhach: false,
    diaChiGiao: "",
    ghiChu: "Đặt bù vật tư thiếu cho Lệnh cắt LC-2026-0391 từ Điều phối KHSX",
    hinhAnh: [],
    items: [
      {
        id: "i1",
        maVatTu: "BO-17",
        tenVatTu: "Bo Cổ Trơn - CÀ PHÊ",
        mauSac: "CÀ PHÊ",
        quyCach: "Bo cổ",
        donVi: "bộ",
        soLuong: 150,
        donGiaMua: 6000,
        donGiaBan: 0,
        hinhAnh: "",
      },
      {
        id: "i2",
        maVatTu: "BO-25",
        tenVatTu: "Bo Cổ Trơn - XÁM NHẠT 81",
        mauSac: "XÁM NHẠT 81",
        quyCach: "Bo cổ",
        donVi: "bộ",
        soLuong: 150,
        donGiaMua: 6000,
        donGiaBan: 0,
        hinhAnh: "",
      },
    ],
    trangThai: "Đã gửi NCC",
    createdAt: "2026-12-08T08:30:00.000Z",
    ...overrides,
  };
}

test("normalizeZaloGroupLink and isValidZaloUrl handle scheme prefixing", () => {
  assert.equal(normalizeZaloGroupLink("  zalo.me/g/abc123  "), "https://zalo.me/g/abc123");
  assert.equal(normalizeZaloGroupLink("chat.zalo.me/?g=xyz"), "https://chat.zalo.me/?g=xyz");
  assert.equal(normalizeZaloGroupLink("https://zalo.me/g/abc123"), "https://zalo.me/g/abc123");
  assert.equal(isValidZaloUrl("zalo.me/g/abc123"), true);
  assert.equal(isValidZaloUrl("not-a-url"), false);
  assert.equal(isValidZaloUrl(""), false);
});

test("resolveZaloGroupLink prefers NCC-specific link over default link", () => {
  const cfg: ZaloNccGroupConfig = {
    defaultGroupLink: "https://zalo.me/g/defaultgroup",
    groupLinksByNcc: {
      "NCC-01": "zalo.me/g/detbohaiau",
    },
  };
  assert.equal(resolveZaloGroupLink(cfg, "NCC-01"), "https://zalo.me/g/detbohaiau");
  assert.equal(resolveZaloGroupLink(cfg, "NCC-02"), "https://zalo.me/g/defaultgroup");
  assert.equal(resolveZaloGroupLink(cfg, ""), "https://zalo.me/g/defaultgroup");
});

test("extractLenhCatIdFromOrder finds explicit lenhCatId or falls back to ghiChu", () => {
  assert.equal(extractLenhCatIdFromOrder(makeSampleOrder()), "LC-2026-0391");
  assert.equal(
    extractLenhCatIdFromOrder(makeSampleOrder({ lenhCatId: "lc-2026-0400", ghiChu: "" })),
    "LC-2026-0400"
  );
  assert.equal(extractLenhCatIdFromOrder(makeSampleOrder({ lenhCatId: "", ghiChu: "Đặt lẻ kho" })), "");
});

test("formatDateVn converts YYYY-MM-DD to DD/MM/YYYY", () => {
  assert.equal(formatDateVn("2026-12-08"), "08/12/2026");
  assert.equal(formatDateVn("2026-12-13T09:00:00Z"), "13/12/2026");
  assert.equal(formatDateVn(""), "—");
});

test("buildZaloDatBoMessage includes cutting order ID, date, staff name, and exact Bo quantities", () => {
  const order = makeSampleOrder({ lenhCatId: "LC-2026-0391" });
  const lenhCat = {
    id: "LC-2026-0391",
    maSP: "TINA-16",
    tenSP: "BỘ TRÒN PHỐI CHÍNH LẺ VAI",
    tongSL: 750,
    tongSLThucTe: 750,
  } as LenhCat;

  const msg = buildZaloDatBoMessage({
    order,
    lenhCat,
    supplierName: "Công ty TNHH Dệt Bo Hải Âu",
    supplierPhone: "0901160485",
    staffName: "Hồ Minh Sang",
  });

  assert.match(msg, /PDN-20261208-NCC-01-R1TR/);
  assert.match(msg, /LC-2026-0391/);
  assert.match(msg, /BỘ TRÒN PHỐI CHÍNH LẺ VAI/);
  assert.match(msg, /08\/12\/2026/);
  assert.match(msg, /13\/12\/2026/);
  assert.match(msg, /Nhân sự đặt hàng: Hồ Minh Sang/);
  assert.match(msg, /Bo Cổ Trơn - CÀ PHÊ \[BO-17\]: 150 bộ/);
  assert.match(msg, /Bo Cổ Trơn - XÁM NHẠT 81 \[BO-25\]: 150 bộ/);
  assert.match(msg, /TỔNG SỐ LƯỢNG ĐẶT: 300 bộ/);
});
