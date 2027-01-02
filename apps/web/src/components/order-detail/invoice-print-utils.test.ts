import test from "node:test";
import assert from "node:assert/strict";
import { groupOrderItemsForInvoice, resolveInvoiceLoaiSpLabel } from "./invoice-print-utils";
import type { Order } from "./types";

function makeBaseOrder(
  overrides: Partial<Pick<Order, "items" | "loaiDonHang" | "loaiDon" | "thuongHieu">> = {}
): Pick<Order, "items" | "loaiDonHang" | "loaiDon" | "thuongHieu"> {
  return {
    loaiDon: "ban-si",
    loaiDonHang: "ban-si",
    thuongHieu: "Polomimin",
    items: [],
    ...overrides,
  };
}

test("resolveInvoiceLoaiSpLabel classifies shirt, round-neck, set, and pants names accurately", () => {
  assert.equal(resolveInvoiceLoaiSpLabel(undefined, "Áo Trụ Trơn"), "Áo Trụ");
  assert.equal(resolveInvoiceLoaiSpLabel(undefined, "Áo Tròn Phối Tay"), "Áo Cổ Tròn");
  assert.equal(resolveInvoiceLoaiSpLabel(undefined, "BỘ TRÒN MIMIN M04"), "Bộ Cổ Tròn");
  assert.equal(resolveInvoiceLoaiSpLabel("AoCoTron", "Sản phẩm bất kỳ"), "Áo Cổ Tròn");
  assert.equal(resolveInvoiceLoaiSpLabel(undefined, "Chi phí vận chuyển"), "");
});

test("keeps distinct CUSTOM SKUs separate, strips CUSTOM display code, preserves mauImg & enriches Phan loai", () => {
  const order = makeBaseOrder({
    items: [
      {
        id: "i1",
        spId: "CUSTOM",
        sku: "Trang-01",
        spTen: "Áo Trụ Trơn",
        mauImg: "data:image/jpeg;base64,AAA111",
        soLuong: 360,
        donGia: 55000,
        thanhTien: 19800000,
        thuongHieuSP: "Polomimin",
      },
      {
        id: "i2",
        spId: "CUSTOM",
        sku: "Trang-02",
        spTen: "Áo Trụ Trơn",
        mauImg: "data:image/jpeg;base64,BBB222",
        soLuong: 360,
        donGia: 55000,
        thanhTien: 19800000,
        thuongHieuSP: "Polomimin",
      },
      {
        id: "i3",
        spId: "CUSTOM",
        sku: "Trang-06",
        spTen: "Áo Tròn Phối Tay",
        mauImg: "data:image/jpeg;base64,CCC333",
        soLuong: 320,
        donGia: 47692,
        thanhTien: 15261440,
        thuongHieuSP: "Polomimin",
      },
    ],
  });

  const rows = groupOrderItemsForInvoice(order, {
    lenhCatList: [
      {
        id: "LC-2026-0396",
        maSP: "TRANG 02-HÀNG ĐẶT",
        tenSP: "Áo Trụ Trơn",
        loaiSP: "AoTru",
        thuongHieu: "Polomimin",
        tiLeSize: "1:1:1:1",
        dsMau: [{ ten: "Đen" }, { ten: "Trắng" }, { ten: "Xanh Đen" }],
      },
    ],
  });

  assert.equal(rows.length, 3);
  assert.equal(rows[0].displayCode, "Trang-01");
  assert.equal(rows[0].thumbImg, "data:image/jpeg;base64,AAA111");
  assert.equal(rows[0].loaiSpLabel, "Áo Trụ");
  assert.equal(rows[0].hasExplicitVariants, false);
  assert.match(rows[0].fallbackClassification, /Bán sỉ/);

  assert.equal(rows[1].displayCode, "Trang-02");
  assert.equal(rows[1].thumbImg, "data:image/jpeg;base64,BBB222");
  assert.deepEqual(rows[1].lotColors, ["Đen", "Trắng", "Xanh Đen"]);
  assert.equal(rows[1].tiLeSize, "1:1:1:1");
  assert.match(rows[1].fallbackClassification, /3 màu/);

  assert.equal(rows[2].displayCode, "Trang-06");
  assert.equal(rows[2].loaiSpLabel, "Áo Cổ Tròn");
});

test("groups catalog variants by product + unit price and resolves image fallback from DanhMucSP", () => {
  const order = makeBaseOrder({
    loaiDonHang: "ban-le",
    items: [
      {
        id: "v1",
        spId: "M04",
        spTen: "BỘ TRÒN MIMIN M04",
        mauTen: "Trắng",
        size: "L",
        soLuong: 100,
        donGia: 86000,
        thanhTien: 8600000,
      },
      {
        id: "v2",
        spId: "M04",
        spTen: "BỘ TRÒN MIMIN M04",
        mauTen: "Đen",
        size: "XL",
        soLuong: 120,
        donGia: 86000,
        thanhTien: 10320000,
      },
    ],
  });

  const rows = groupOrderItemsForInvoice(order, {
    spList: [
      {
        id: "M04",
        maSP: "M04",
        tenSP: "BỘ TRÒN MIMIN M04",
        loaiSP: "BoCoTron",
        hinhAnh: "/product-models/M04.png",
        dsMau: [{ ten: "Trắng", img: "/product-models/M04-trang.png" }],
      },
    ],
  });

  assert.equal(rows.length, 1);
  assert.equal(rows[0].displayCode, "M04");
  assert.equal(rows[0].thumbImg, "/product-models/M04-trang.png");
  assert.equal(rows[0].loaiSpLabel, "Bộ Cổ Tròn");
  assert.equal(rows[0].hasExplicitVariants, true);
  assert.equal(rows[0].soLuong, 220);
  assert.equal(rows[0].variants.length, 2);
});
