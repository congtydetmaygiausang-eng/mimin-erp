import test from "node:test";
import assert from "node:assert/strict";
import {
  buildKhoThanhPhamDbRowsFromPlan,
  buildSanPhamDbPayloadFromPlan,
  scanHiddenOrdersForProductSync,
  type HiddenSyncOrderInput,
} from "./hidden-lenh-cat-sync";

function makeHiddenOrder(overrides: Partial<HiddenSyncOrderInput>): HiddenSyncOrderInput {
  return {
    id: "LC-2026-0999",
    maSP: "M999",
    tenSP: "BỘ TRÒN TEST",
    loaiSP: "BoCoTron",
    daAn: true,
    tongSL: 400,
    tongSLThucTe: 400,
    tiLeSize: "1:1:1:1",
    hanHoanThanh: "2026-12-20",
    dsMau: [
      { ten: "ĐEN", maSKU: "M999-DEN", img: "https://cdn.test/1.jpg", slDuKien: 100, slThucTe: 100, phanBoSize: [{ size: "L", sl: 50 }, { size: "XL", sl: 50 }] },
      { ten: "TRẮNG", maSKU: "M999-TRANG", img: "https://cdn.test/2.jpg", slDuKien: 100, slThucTe: 100, phanBoSize: [{ size: "L", sl: 50 }, { size: "XL", sl: 50 }] },
      { ten: "XÁM", maSKU: "M999-XAM", img: "https://cdn.test/3.jpg", slDuKien: 100, slThucTe: 100, phanBoSize: [{ size: "L", sl: 50 }, { size: "XL", sl: 50 }] },
      { ten: "RÊU", maSKU: "M999-REU", img: "https://cdn.test/4.jpg", slDuKien: 100, slThucTe: 100, phanBoSize: [{ size: "L", sl: 50 }, { size: "XL", sl: 50 }] },
    ],
    bangCOGS: { giaVon1SP: 45000 },
    ...overrides,
  };
}

test("filters hidden orders with >=4 distinct color images and skips existing or alias products", () => {
  const orders: HiddenSyncOrderInput[] = [
    // Eligible with 4 distinct photos
    makeHiddenOrder({ id: "LC-1", maSP: "M25" }),
    // Skipped: already in Kho TP
    makeHiddenOrder({ id: "LC-2", maSP: "M26" }),
    // Skipped: already in Danh Muc SP via BPJ alias in parentheses
    makeHiddenOrder({
      id: "LC-3",
      maSP: "M337",
      tenSP: "BỘ TRỤ MANPJ PHỐI TINH TẾ (BPJ-337-NND)",
    }),
    // Skipped: repeats the exact same placeholder photo across all 4 colors (distinct = 1)
    makeHiddenOrder({
      id: "LC-4",
      maSP: "M29",
      dsMau: [
        { ten: "ĐEN", img: "/product-models/M29.jpg", slDuKien: 80, slThucTe: 80 },
        { ten: "TRẮNG", img: "/product-models/M29.jpg", slDuKien: 80, slThucTe: 80 },
        { ten: "XÁM", img: "/product-models/M29.jpg", slDuKien: 80, slThucTe: 80 },
        { ten: "DA", img: "/product-models/M29.jpg", slDuKien: 80, slThucTe: 80 },
      ],
    }),
    // Skipped: not hidden
    makeHiddenOrder({ id: "LC-5", maSP: "M998", daAn: false }),
  ];

  const res = scanHiddenOrdersForProductSync({
    orders,
    existingKhoRows: [{ ma_sp: "M26" }],
    existingDanhMucRows: [{ ma_sp: "BPJ-337-NND" }],
  });

  assert.equal(res.eligible.length, 1);
  assert.equal(res.eligible[0].maSP, "M25");
  assert.equal(res.skippedExisting.length, 2);
  assert.equal(res.skippedNotEnoughImages.length, 1);
  assert.equal(res.skippedNotEnoughImages[0].orderId, "LC-4");
});

test("resolves empty color names from maSKU, splits duplicate TRẮNG IN on HKAS5+..., and preserves planned qty when slThucTe is 0", () => {
  const orderSplit = makeHiddenOrder({
    id: "LC-2026-0393",
    maSP: "HKAS5 + HKAS6 + KLAS14 + KLAS17",
    tenSP: "BỘ THỂ THAO IN CHUYỂN NHIỆT",
    loaiSP: "AoTru",
    tongSL: 512,
    tongSLThucTe: 512,
    dsMau: [
      { ten: "TRẮNG IN", maSKU: "TRẮNG IN", img: "https://cdn.test/a.jpg", slDuKien: 128, slThucTe: 128 },
      { ten: "TRẮNG IN", maSKU: "TRẮNG IN", img: "https://cdn.test/b.jpg", slDuKien: 128, slThucTe: 128 },
      { ten: "TRẮNG IN", maSKU: "TRẮNG IN", img: "https://cdn.test/c.jpg", slDuKien: 128, slThucTe: 128 },
      { ten: "TRẮNG IN", maSKU: "TRẮNG IN", img: "https://cdn.test/d.jpg", slDuKien: 128, slThucTe: 128 },
    ],
  });

  const orderFallback = makeHiddenOrder({
    id: "LC-2026-0344",
    maSP: "M27",
    tenSP: "BỘ TRÒN TRƠN IN GIỬA NGỰC",
    tongSL: 416,
    tongSLThucTe: 0,
    dsMau: [
      { ten: "", maSKU: "CỔ VỊT", img: "https://cdn.test/1.jpg", slDuKien: 108, slThucTe: 0, phanBoSize: [{ size: "L", sl: 27 }, { size: "XL", sl: 27 }, { size: "XXL", sl: 27 }, { size: "3XL", sl: 27 }] },
      { ten: "", maSKU: "ĐEN", img: "https://cdn.test/2.jpg", slDuKien: 104, slThucTe: 0, phanBoSize: [{ size: "L", sl: 26 }, { size: "XL", sl: 26 }, { size: "XXL", sl: 26 }, { size: "3XL", sl: 26 }] },
      { ten: "", maSKU: "DA", img: "https://cdn.test/3.jpg", slDuKien: 104, slThucTe: 0, phanBoSize: [{ size: "L", sl: 26 }, { size: "XL", sl: 26 }, { size: "XXL", sl: 26 }, { size: "3XL", sl: 26 }] },
      { ten: "", maSKU: "TRẮNG", img: "https://cdn.test/4.jpg", slDuKien: 100, slThucTe: 0, phanBoSize: [{ size: "L", sl: 25 }, { size: "XL", sl: 25 }, { size: "XXL", sl: 25 }, { size: "3XL", sl: 25 }] },
    ],
  });

  const scan = scanHiddenOrdersForProductSync({
    orders: [orderSplit, orderFallback],
    existingKhoRows: [],
    existingDanhMucRows: [],
  });

  assert.equal(scan.eligible.length, 2);

  const planSplit = scan.eligible[0];
  assert.deepEqual(
    planSplit.variants.map((v) => v.mauTen),
    ["HKAS5", "HKAS6", "KLAS14", "KLAS17"]
  );
  const ktpSplit = buildKhoThanhPhamDbRowsFromPlan(planSplit);
  assert.equal(new Set(ktpSplit.map((r) => r.id)).size, 4);
  assert.equal(planSplit.tongSL, 512);

  const planFallback = scan.eligible[1];
  assert.deepEqual(
    planFallback.variants.map((v) => v.mauTen),
    ["CỔ VỊT", "ĐEN", "DA", "TRẮNG"]
  );
  assert.equal(planFallback.tongSL, 416);

  const spPayload = buildSanPhamDbPayloadFromPlan(planFallback);
  assert.equal(spPayload.ma_sp, "M27");
  assert.equal(spPayload.ds_mau.length, 4);
  assert.equal(spPayload.ds_mau[0].soLuongKho, 108);
});
