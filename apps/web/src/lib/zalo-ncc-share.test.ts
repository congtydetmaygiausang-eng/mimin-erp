import assert from "node:assert/strict";
import test from "node:test";
import {
  buildZaloDatBoMessage,
  buildZaloShareBoPlan,
  extractLenhCatBoBreakdownForShare,
  extractLenhCatIdFromOrder,
  extractLenhCatIdsFromOrder,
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
  assert.match(msg, /Người đặt: Hồ Minh Sang/);
  assert.match(msg, /Bo Cổ Trơn - CÀ PHÊ: 150 bộ/);
  assert.match(msg, /Bo Cổ Trơn - XÁM NHẠT 81: 150 bộ/);
  assert.match(msg, /Tổng SL: 300 bộ/);
});

test("extractLenhCatBoBreakdownForShare extracts each Bo type, color, and cutting quantity", () => {
  const lenhCat = {
    id: "LC-2026-0386",
    loaiSP: "AoTru",
    maSP: "A LONG 02",
    tenSP: "ÁO TRỤ PHỐI VAI",
    tongSL: 640,
    dsMau: [
      {
        ten: "KEM 023",
        maVai: "VAI-03",
        dinhMuc: 0.25,
        slDuKien: 216,
        ghiChu: "",
        img: "https://example.com/ao-kem.jpg",
        boCoTheoMau: "phoiAo",
        mauPhoi: ["XANH ĐEN CM"],
        phanBoSize: [],
      },
      {
        ten: "XANH ĐEN CM",
        maVai: "VAI-12",
        dinhMuc: 0.25,
        slDuKien: 216,
        ghiChu: "",
        img: "https://example.com/ao-xanhden.jpg",
        boCoTheoMau: "phoiAo",
        mauPhoi: ["TRẮNG"],
        phanBoSize: [],
      },
      {
        ten: "RÊU 036",
        maVai: "VAI-09",
        dinhMuc: 0.25,
        slDuKien: 208,
        ghiChu: "",
        img: "https://example.com/ao-reu.jpg",
        boCoTheoMau: "phoiAo",
        mauPhoi: ["TRẮNG"],
        phanBoSize: [],
      },
    ],
    dsPhuLieu: [],
  } as unknown as LenhCat;

  const khoPl = [
    { maVT: "BO-12", tenVT: "Bo Cổ Trơn - XANH ĐEN CM", loai: "Bo cổ", mauSac: "XANH ĐEN CM", dvt: "bộ", tonKho: 0 },
    { maVT: "BO-01", tenVT: "Bo Cổ Trơn - TRẮNG", loai: "Bo cổ", mauSac: "TRẮNG", dvt: "bộ", tonKho: 820 },
  ];

  const bd = extractLenhCatBoBreakdownForShare(lenhCat, khoPl);
  assert.equal(bd.coBoCo, true);
  assert.equal(bd.perColorRows.length, 3);
  assert.equal(bd.perColorRows[0].mauAo, "KEM 023");
  assert.equal(bd.perColorRows[0].mauBo, "XANH ĐEN CM");
  assert.equal(bd.perColorRows[0].slBoCan, 216);
  assert.equal(bd.perColorRows[0].skuBo, "BO-12");

  const boTrangSummary = bd.boSummaryLines.find((b) => b.sku === "BO-01");
  assert.equal(boTrangSummary?.canDung, 424);
  const boXanhDenSummary = bd.boSummaryLines.find((b) => b.sku === "BO-12");
  assert.equal(boXanhDenSummary?.canDung, 216);
});

test("extractLenhCatIdsFromOrder & buildZaloDatBoMessage support consolidated multi-LC PO", () => {
  const order = makeSampleOrder({
    maPhieu: "PDN-GOP-099",
    lenhCatId: undefined,
    lenhCatIds: ["LC-2026-0386", "LC-2026-0387"],
    lenhCatBreakdowns: [
      {
        lenhCatId: "LC-2026-0386",
        tenSP: "ÁO TRỤ PHỐI VAI",
        sku: "BO-17",
        tenVT: "Bo Cổ Trơn - CÀ PHÊ",
        soLuong: 90,
      },
      {
        lenhCatId: "LC-2026-0387",
        tenSP: "ÁO TRỤ PHỐI SƯỜN",
        sku: "BO-17",
        tenVT: "Bo Cổ Trơn - CÀ PHÊ",
        soLuong: 60,
      },
    ],
    ghiChu: "Đặt gộp 2 lệnh cắt",
  });

  assert.deepEqual(extractLenhCatIdsFromOrder(order), ["LC-2026-0386", "LC-2026-0387"]);

  const msg = buildZaloDatBoMessage({
    order,
    lenhCat: null,
    supplierName: "Hộ KD Vũ Văn Hiệp",
    staffName: "Hồ Minh Sang",
  });

  assert.match(msg, /Đơn gộp 2 phiếu \(LC-2026-0386, LC-2026-0387\)/);
  assert.match(msg, /Phân bổ theo từng phiếu cắt:/);
  assert.match(msg, /LC-2026-0386 · Bo Cổ Trơn - CÀ PHÊ: 90/);
  assert.match(msg, /LC-2026-0387 · Bo Cổ Trơn - CÀ PHÊ: 60/);
});

test("buildZaloShareBoPlan hides in-stock Bo colors and keeps single accurate order table", () => {
  const lenhCat = {
    id: "LC-2026-0385",
    loaiSP: "AoTru",
    maSP: "A LONG 03",
    tenSP: "ÁO TRỤ PHỐI CHÍNH - LẺ",
    tongSL: 600,
    dsMau: [
      {
        ten: "TRẮNG IN 150/144 (THƯA) (16/1)",
        maVai: "VAI-28",
        dinhMuc: 0.25,
        slDuKien: 200,
        ghiChu: "",
        img: "https://example.com/ao-trang-in.jpg",
        boCoTheoMau: "phoiAo",
        mauPhoi: ["XANH ĐEN CM"],
        phanBoSize: [],
      },
      {
        ten: "XANH ĐEN CM",
        maVai: "VAI-12",
        dinhMuc: 0.25,
        slDuKien: 200,
        ghiChu: "",
        img: "https://example.com/ao-xanhden.jpg",
        boCoTheoMau: "phoiAo",
        mauPhoi: ["TRẮNG"],
        phanBoSize: [],
      },
      {
        ten: "RÊU 036",
        maVai: "VAI-09",
        dinhMuc: 0.25,
        slDuKien: 200,
        ghiChu: "",
        img: "https://example.com/ao-reu.jpg",
        boCoTheoMau: "phoiAo",
        mauPhoi: ["TRẮNG"],
        phanBoSize: [],
      },
    ],
    dsPhuLieu: [],
  } as unknown as LenhCat;

  const khoPl = [
    { maVT: "BO-12", tenVT: "Bo Cổ Trơn - XANH ĐEN CM", loai: "Bo cổ", mauSac: "XANH ĐEN CM", dvt: "bộ", tonKho: 0 },
    { maVT: "BO-01", tenVT: "Bo Cổ Trơn - TRẮNG", loai: "Bo cổ", mauSac: "TRẮNG", dvt: "bộ", tonKho: 400 },
  ];

  const order = makeSampleOrder({
    maPhieu: "PDN-20261208-NCC-00-PQSA",
    lenhCatId: "LC-2026-0385",
    tenVatTu: "Bo Cổ Trơn - XANH ĐEN CM",
    soLuong: 200,
    items: [
      {
        id: "i-bo12",
        maVatTu: "BO-12",
        tenVatTu: "Bo Cổ Trơn - XANH ĐEN CM",
        mauSac: "XANH ĐEN CM",
        quyCach: "Bo cổ",
        donVi: "bộ",
        soLuong: 200,
        donGiaMua: 6000,
        donGiaBan: 0,
        hinhAnh: "",
      },
    ],
  });

  const plan = buildZaloShareBoPlan({ order, lenhCat, khoPhuLieuList: khoPl });
  assert.equal(plan.coBoCo, true);
  // Chỉ giữ lại duy nhất màu cần đặt (BO-12), ẩn 2 màu áo dùng BO-01 vì kho đã có sẵn 400 bộ
  assert.equal(plan.visibleColorRows.length, 1);
  assert.equal(plan.visibleColorRows[0].skuBo, "BO-12");
  assert.equal(plan.visibleColorRows[0].mauAo, "TRẮNG IN 150/144 (THƯA) (16/1)");
  assert.equal(plan.visibleColorRows[0].slBoDat, 200);

  // Chỉ 1 bảng duy nhất cho item đặt NCC, không hiện BO-01 đã có sẵn
  assert.equal(plan.orderTableRows.length, 1);
  assert.equal(plan.orderTableRows[0].maVatTu, "BO-12");
  assert.equal(plan.orderTableRows[0].soLuong, 200);
  assert.match(plan.orderTableRows[0].aoDetail || "", /TRẮNG IN 150\/144/);
});

test("buildZaloShareBoPlan adjusts card slBoDat accurately when warehouse has partial stock", () => {
  const lenhCat = {
    id: "LC-2026-0399",
    loaiSP: "AoTru",
    maSP: "A1",
    tenSP: "ÁO TRỤ",
    tongSL: 200,
    dsMau: [
      {
        ten: "TRẮNG",
        maVai: "VAI-01",
        dinhMuc: 0.25,
        slDuKien: 200,
        ghiChu: "",
        img: "",
        boCoTheoMau: "phoiAo",
        mauPhoi: ["XANH ĐEN CM"],
        phanBoSize: [],
      },
    ],
    dsPhuLieu: [],
  } as unknown as LenhCat;

  const khoPl = [
    { maVT: "BO-12", tenVT: "Bo Cổ Trơn - XANH ĐEN CM", loai: "Bo cổ", mauSac: "XANH ĐEN CM", dvt: "bộ", tonKho: 50 },
  ];

  const order = makeSampleOrder({
    lenhCatId: "LC-2026-0399",
    soLuong: 150,
    items: [
      {
        id: "i1",
        maVatTu: "BO-12",
        tenVatTu: "Bo Cổ Trơn - XANH ĐEN CM",
        mauSac: "XANH ĐEN CM",
        quyCach: "Bo cổ",
        donVi: "bộ",
        soLuong: 150,
        donGiaMua: 6000,
        donGiaBan: 0,
        hinhAnh: "",
      },
    ],
  });

  const plan = buildZaloShareBoPlan({ order, lenhCat, khoPhuLieuList: khoPl });
  assert.equal(plan.visibleColorRows.length, 1);
  assert.equal(plan.visibleColorRows[0].tonKhoBo, 50);
  assert.equal(plan.visibleColorRows[0].slBoDat, 150);
  assert.equal(plan.orderTableRows[0].tonKho, 50);
  assert.equal(plan.orderTableRows[0].soLuong, 150);
});
