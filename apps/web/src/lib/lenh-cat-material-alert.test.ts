import test from "node:test";
import assert from "node:assert/strict";
import type { LenhCat } from "./data/lenh-cat-store";
import type { KhoVatTuInput } from "./dieu-phoi-vat-tu";
import {
  evaluateLenhCatMaterialShortage,
  type LenhCatWithDeductedStock,
} from "./lenh-cat-material-alert";

const KHO_VAI: KhoVatTuInput[] = [
  { maVT: "VAI-TRANG", tenVT: "Cá sấu CVC Trắng", loai: "Vải", mauSac: "Trắng", dvt: "kg", tonKho: 30 },
  { maVT: "VAI-DEN", tenVT: "Cá sấu CVC Đen", loai: "Vải", mauSac: "Đen", dvt: "kg", tonKho: 100 },
];

const KHO_PHU_LIEU: KhoVatTuInput[] = [
  { maVT: "BO-CO-TRANG", tenVT: "Bo cổ Trắng", loai: "Bo cổ", mauSac: "Trắng", dvt: "cái", tonKho: 150 },
  { maVT: "BO-CO-DEN", tenVT: "Bo cổ Đen", loai: "Bo cổ", mauSac: "Đen", dvt: "cái", tonKho: 500 },
  { maVT: "PL-MAC-MIMIN", tenVT: "Nhãn cổ dệt MIMIN", loai: "Nhãn", dvt: "cái", tonKho: 100 },
  { maVT: "PL-TUI-ZIP", tenVT: "Túi zip đóng gói", loai: "Túi zip", dvt: "cái", tonKho: 500 },
];

function makeOrder(overrides: Partial<LenhCatWithDeductedStock> = {}): LenhCatWithDeductedStock {
  return {
    id: "LC-2026-0402",
    loaiLenh: "HangNha",
    loaiSP: "BoTru",
    maSP: "M35",
    tenSP: "BỘ TRỤ PHỐI VAI TAY",
    tongSL: 300,
    hanHoanThanh: "2026-12-25",
    tiLeSize: "1:1:1",
    dsMau: [
      {
        ten: "Trắng",
        maVai: "VAI-TRANG",
        dinhMuc: 0.25,
        slDuKien: 300,
      },
    ],
    dsPhuLieu: [
      { maPL: "PL-MAC-MIMIN", tenPL: "Nhãn cổ dệt MIMIN", soLuong: 300, dvt: "cái", donGia: 500 },
      { maPL: "PL-TUI-ZIP", tenPL: "Túi zip đóng gói", soLuong: 300, dvt: "cái", donGia: 800 },
    ],
    phanCong: [],
    chiPhiCoDinh: {},
    phuTrachCat: "NV01",
    trangThai: "DaTao",
    phienBanDinhMuc: 1,
    ngayTao: "2026-12-11",
    ...overrides,
  } as LenhCatWithDeductedStock;
}

test("1. evaluateLenhCatMaterialShortage reports exact Vai, auto-matched Bo, and Phu Lieu deficits", () => {
  const order = makeOrder();
  const res = evaluateLenhCatMaterialShortage(order, {
    khoVaiList: KHO_VAI,
    khoPhuLieuList: KHO_PHU_LIEU,
  });

  assert.equal(res.hasShortage, true);
  assert.equal(res.vaiCount, 1); // Needs 75kg VAI-TRANG, only 30kg -> short 45kg
  assert.equal(res.boCount, 1); // BoTru Trắng needs 300 BO-CO-TRANG, only 150 -> short 150
  assert.equal(res.nvtCount, 1); // Needs 300 PL-MAC-MIMIN, only 100 -> short 200 (PL-TUI-ZIP ok: 500 >= 300)
  assert.equal(res.totalCount, 3);

  const vai = res.items.find((i) => i.nhom === "vai");
  assert.ok(vai);
  assert.equal(vai.thieu, 45);
  assert.equal(vai.tonKho, 30);

  const bo = res.items.find((i) => i.nhom === "bo");
  assert.ok(bo);
  assert.equal(bo.sku, "BO-CO-TRANG");
  assert.equal(bo.thieu, 150);

  const nvt = res.items.find((i) => i.nhom === "nvt");
  assert.ok(nvt);
  assert.equal(nvt.sku, "PL-MAC-MIMIN");
  assert.equal(nvt.thieu, 200);
});

test("2. evaluateLenhCatMaterialShortage respects khoDaTru and phuLieuDaTru on active DangCat orders", () => {
  const order = makeOrder({
    trangThai: "DangCat",
    khoDaTru: { "VAI-TRANG": 75 },
    phuLieuDaTru: { "BO-CO-TRANG": 300, "PL-MAC-MIMIN": 300, "PL-TUI-ZIP": 300 },
  });

  const res = evaluateLenhCatMaterialShortage(order, {
    khoVaiList: KHO_VAI,
    khoPhuLieuList: KHO_PHU_LIEU,
  });

  assert.equal(res.hasShortage, false);
  assert.equal(res.totalCount, 0);
});

test("3. BoCoTron / AoCoTron do not trigger false missing Bo cổ alerts", () => {
  const roundNeckOrder = makeOrder({
    loaiSP: "BoCoTron",
    dsMau: [
      { ten: "Đen", maVai: "VAI-DEN", dinhMuc: 0.25, slDuKien: 200, ghiChu: "", img: "", phanBoSize: [] },
    ],
    dsPhuLieu: [
      { maPL: "PL-TUI-ZIP", tenPL: "Túi zip đóng gói", soLuong: 200, dvt: "cái", donGia: 800 },
    ],
  });

  const res = evaluateLenhCatMaterialShortage(roundNeckOrder, {
    khoVaiList: KHO_VAI,
    khoPhuLieuList: KHO_PHU_LIEU,
  });

  assert.equal(res.hasShortage, false);
});

test("4. HoanThanh and hidden orders suppress material shortage badges", () => {
  assert.equal(
    evaluateLenhCatMaterialShortage(makeOrder({ trangThai: "HoanThanh" }), {
      khoVaiList: KHO_VAI,
      khoPhuLieuList: KHO_PHU_LIEU,
    }).hasShortage,
    false
  );
  assert.equal(
    evaluateLenhCatMaterialShortage(makeOrder({ daAn: true }), {
      khoVaiList: KHO_VAI,
      khoPhuLieuList: KHO_PHU_LIEU,
    }).hasShortage,
    false
  );
});
