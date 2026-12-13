import test from "node:test";
import assert from "node:assert/strict";
import {
  buildForwardToInTheuWarning,
  buildInTheuInitialInputsFromCut,
  computeInTheuMetrics,
  findColorEntryByIdxOrName,
  isOrderEligibleForInTheu,
  matchesInTheuQuickFilter,
  pickPrimaryInTheuPC,
  resolveInTheuStageStatus,
  resolveOverallInTheuStatus,
} from "./in-theu-logic";
import type { CongDoanItem, LenhCat } from "./data/lenh-cat-store";

function makeStage(
  id: string,
  tenCongDoan: string,
  overrides: Record<string, unknown> = {}
): CongDoanItem {
  return {
    id,
    tenCongDoan,
    loaiNguoi: "gia_cong",
    nguoiMa: "GC-01",
    nguoiTen: "Xưởng In Test",
    donGia: 2000,
    soLuong: 400,
    thanhTien: 800000,
    daThanhToan: 0,
    conLai: 800000,
    trangThaiTT: "chua_tra",
    ...overrides,
  } as unknown as CongDoanItem;
}

function makeOrder(overrides: Partial<LenhCat> = {}): LenhCat {
  return {
    id: "LC-2026-TEST",
    loaiLenh: "HangNha",
    khachHang: "Nội bộ",
    loaiSP: "BoTru",
    maSP: "BPJ-341",
    tenSP: "Bộ Trụ Test",
    tongSL: 400,
    hanHoanThanh: "2026-12-30",
    tiLeSize: "1:1:1:1",
    dsMau: [
      {
        ten: "Đen",
        maVai: "V-DEN",
        dinhMuc: 0.3,
        slDuKien: 200,
        ghiChu: "",
        img: "",
        phanBoSize: [{ size: "M", sl: 100 }, { size: "L", sl: 100 }],
        tyLeSizeChiTiet: {
          cat: [{ size: "M", sl: 98 }, { size: "L", sl: 102 }],
        },
      },
      {
        ten: "",
        maVai: "V-TRANG",
        dinhMuc: 0.3,
        slDuKien: 200,
        ghiChu: "",
        img: "",
        phanBoSize: [{ size: "M", sl: 100 }, { size: "L", sl: 100 }],
        tyLeSizeChiTiet: {
          cat: [{ size: "M", sl: 95 }, { size: "L", sl: 100 }],
        },
      },
    ],
    dsPhuLieu: [],
    phanCong: [
      makeStage("cat", "Cắt bộ", { trangThaiCD: "hoan_thanh", soLuongHoanThanh: 395 }),
      makeStage("in_theu", "In/Thêu"),
    ],
    chiPhiCoDinh: {},
    phuTrachCat: "XUONG_NHA",
    trangThai: "DangCat",
    phienBanDinhMuc: 1,
    ngayTao: "2026-12-09",
    ...overrides,
  };
}

test("1. resolveInTheuStageStatus keeps newly forwarded orders as cho_giao even when lc.trangThai is DangCat", () => {
  const order = makeOrder();
  assert.equal(resolveInTheuStageStatus(order, order.phanCong[1]), "cho_giao");
  assert.equal(resolveOverallInTheuStatus(order, [order.phanCong[1]]), "cho_giao");

  const multiStageOrder = makeOrder({
    phanCong: [
      makeStage("cat", "Cắt", { trangThaiCD: "hoan_thanh" }),
      makeStage("in", "In", { trangThaiCD: "hoan_thanh" }),
      makeStage("theu", "Thêu", { trangThaiCD: "dang_lam" }),
    ],
  });
  const intd = [multiStageOrder.phanCong[1], multiStageOrder.phanCong[2]];
  assert.equal(resolveOverallInTheuStatus(multiStageOrder, intd), "dang_lam");
  assert.equal(pickPrimaryInTheuPC(multiStageOrder, intd)?.id, "theu");
});

test("2. isOrderEligibleForInTheu excludes Nhap, DaTao, and hidden orders", () => {
  assert.equal(isOrderEligibleForInTheu({ trangThai: "Nhap", daAn: false }), false);
  assert.equal(isOrderEligibleForInTheu({ trangThai: "DaTao", daAn: false }), false);
  assert.equal(isOrderEligibleForInTheu({ trangThai: "DangCat", daAn: true }), false);
  assert.equal(isOrderEligibleForInTheu({ trangThai: "DangCat", daAn: false }), true);
});

test("3. buildInTheuInitialInputsFromCut auto-cascades exact cut sizes into In/Theu (never May)", () => {
  const order = makeOrder();
  const inTheu = order.phanCong[1];
  const cascaded0 = buildInTheuInitialInputsFromCut({
    lc: order,
    mau: order.dsMau[0],
    mauIdx: 0,
    pc: inTheu,
    templateSizes: order.dsMau[0].phanBoSize || [],
  });
  assert.equal(cascaded0.cascadedFromCut, true);
  assert.equal(cascaded0.slNhan, 200);
  assert.deepEqual(cascaded0.sizes, [{ size: "M", sl: 98 }, { size: "L", sl: 102 }]);

  const cascadedEmptyName = buildInTheuInitialInputsFromCut({
    lc: order,
    mau: order.dsMau[1],
    mauIdx: 1,
    pc: inTheu,
    templateSizes: order.dsMau[1].phanBoSize || [],
  });
  assert.equal(cascadedEmptyName.slNhan, 195);
  assert.deepEqual(cascadedEmptyName.sizes, [{ size: "M", sl: 95 }, { size: "L", sl: 100 }]);

  // May stage must NEVER cascade
  const may = makeStage("may_ao", "May áo");
  const mayInit = buildInTheuInitialInputsFromCut({
    lc: order,
    mau: order.dsMau[0],
    mauIdx: 0,
    pc: may,
    templateSizes: order.dsMau[0].phanBoSize || [],
  });
  assert.equal(mayInit.cascadedFromCut, false);
  assert.equal(mayInit.slNhan, 0);
});

test("4. findColorEntryByIdxOrName finds entries cleanly by mauIdx even when color names are empty or duplicated", () => {
  const list = [
    { mau: "Đen", mauIdx: 0, soLuongNhan: 100, soLuongDat: 98, soLuongLoi: 2 },
    { mau: "Màu #2", mauIdx: 1, soLuongNhan: 200, soLuongDat: 195, soLuongLoi: 5 },
  ];
  assert.equal(findColorEntryByIdxOrName(list, 1, "")?.soLuongDat, 195);
  assert.equal(findColorEntryByIdxOrName(list, 0, "Đen")?.soLuongDat, 98);
});

test("5. buildForwardToInTheuWarning flags missing In/Theu template or empty color names", () => {
  const order = makeOrder();
  const warn = buildForwardToInTheuWarning(order, [order.phanCong[1]]);
  assert.ok(warn && warn.includes("chưa có hình mẫu In/Thêu"));
  assert.ok(warn && warn.includes("chưa đặt tên màu"));

  const cleanOrder = makeOrder({
    hinhMauInTheu: "https://example.com/logo.png",
    dsMau: [order.dsMau[0]],
  });
  assert.equal(buildForwardToInTheuWarning(cleanOrder, [cleanOrder.phanCong[1]]), null);
});

test("6. computeInTheuMetrics computes bottleneck output across parallel In + Theu stages and quick filters work", () => {
  const order = makeOrder({
    hinhMauInTheu: "",
    phanCong: [
      makeStage("cat", "Cắt", { trangThaiCD: "hoan_thanh", soLuongHoanThanh: 400 }),
      makeStage("in", "In", { trangThaiCD: "hoan_thanh", soLuongHoanThanh: 395, soLuongLoi: 5 }),
      makeStage("theu", "Thêu", { trangThaiCD: "dang_lam", soLuongHoanThanh: 380, soLuongLoi: 10 }),
    ],
  });
  const m = computeInTheuMetrics(order, [order.phanCong[1], order.phanCong[2]]);
  assert.equal(m.slHoanThanh, 380);
  assert.equal(m.slLoi, 15);
  assert.equal(m.tt, "dang_lam");
  assert.equal(m.hasMissingLogo, true);
  assert.equal(matchesInTheuQuickFilter("thieu_mau_in", { tt: m.tt, canTransfer: false, hasMissingLogo: m.hasMissingLogo }), true);
  assert.equal(matchesInTheuQuickFilter("cho_nhan", { tt: m.tt, canTransfer: false, hasMissingLogo: m.hasMissingLogo }), false);
});

test("7. buildInTheuInitialInputsFromCut giu strict khi auto-cascade nhung lay duoc phanBoSize tu Lenh cat khi bam nut allowPlanFallback", () => {
  const mauMoiTuLenhCat = {
    ten: "KEM 029",
    maVai: "VAI-03",
    dinhMuc: 0.2862,
    slDuKien: 216,
    ghiChu: "",
    img: "",
    phanBoSize: [
      { size: "L", sl: 54 },
      { size: "XL", sl: 81 },
      { size: "2XL", sl: 54 },
      { size: "3XL", sl: 27 },
    ],
    tyLeSizeChiTiet: {
      in_theu: [
        { size: "L", sl: 0 },
        { size: "XL", sl: 0 },
        { size: "2XL", sl: 0 },
        { size: "3XL", sl: 0 },
      ],
    },
  };
  const order = makeOrder({
    dsMau: [mauMoiTuLenhCat],
    phanCong: [
      makeStage("cat", "Cắt áo", { trangThaiCD: "hoan_thanh", chiTietMau: [] }),
      makeStage("in_theu", "In/Thêu", { trangThaiCD: "dang_lam" }),
    ],
  });
  const inTheu = order.phanCong[1];

  // Auto-cascade mac dinh KHONG tu dien phanBoSize khi To Cat chua nhap mau nay
  const auto = buildInTheuInitialInputsFromCut({
    lc: order,
    mau: order.dsMau[0],
    mauIdx: 0,
    pc: inTheu,
    templateSizes: order.dsMau[0].phanBoSize || [],
  });
  assert.equal(auto.slNhan, 0);
  assert.equal(auto.source, "none");

  // Khi user bam nut "Lay bang SL Cat" (allowPlanFallback: true) -> lay dung 54/81/54/27 = 216 tu Lenh cat
  const explicit = buildInTheuInitialInputsFromCut({
    lc: order,
    mau: order.dsMau[0],
    mauIdx: 0,
    pc: inTheu,
    templateSizes: order.dsMau[0].phanBoSize || [],
    allowPlanFallback: true,
  });
  assert.equal(explicit.slNhan, 216);
  assert.equal(explicit.source, "planned");
  assert.deepEqual(explicit.sizes, [
    { size: "L", sl: 54 },
    { size: "XL", sl: 81 },
    { size: "2XL", sl: 54 },
    { size: "3XL", sl: 27 },
  ]);
});
