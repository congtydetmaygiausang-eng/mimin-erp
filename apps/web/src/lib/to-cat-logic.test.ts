import test from "node:test";
import assert from "node:assert/strict";
import {
  buildResetToCatUnreceivedPatch,
  canResetToCatToUnreceived,
  computeToCatMetrics,
  matchesToCatQuickFilter,
  resolveToCatStageStatus,
  syncCuttingStageFromSizes,
} from "./to-cat-logic";
import {
  describeResetToCatUnreceivedBatch,
  executeResetToCatUnreceived,
} from "./lenh-cat-stock-sync";
import {
  isLenhCatVisibleInToCat,
  shouldConfirmForwardToToCat,
} from "./to-cat-visibility";
import { applyStageColorEntries } from "./stage-color-input";
import type { LenhCat, CongDoanItem } from "./data/lenh-cat-store";

function makeOrder(overrides: Partial<LenhCat> = {}): LenhCat {
  return {
    id: "LC-TEST-CAT-01",
    loaiLenh: "HangNha",
    khachHang: "Nội bộ",
    loaiSP: "AoTru",
    maSP: "AT-01",
    tenSP: "Áo trụ test",
    tongSL: 750,
    hanHoanThanh: "2026-12-30",
    tiLeSize: "1:2:2:1",
    dsMau: [
      {
        ten: "Đen",
        maVai: "V-DEN",
        dinhMuc: 0.25,
        slDuKien: 250,
        ghiChu: "",
        img: "",
        phanBoSize: [{ size: "M", sl: 125 }, { size: "L", sl: 125 }],
      },
      {
        ten: "Trắng",
        maVai: "V-TRANG",
        dinhMuc: 0.25,
        slDuKien: 250,
        ghiChu: "",
        img: "",
        phanBoSize: [{ size: "M", sl: 125 }, { size: "L", sl: 125 }],
      },
      {
        ten: "Rêu",
        maVai: "V-REU",
        dinhMuc: 0.25,
        slDuKien: 250,
        ghiChu: "",
        img: "",
        phanBoSize: [{ size: "M", sl: 125 }, { size: "L", sl: 125 }],
      },
    ],
    dsPhuLieu: [],
    phanCong: [
      {
        id: "cat",
        tenCongDoan: "Cắt",
        loaiNguoi: "noi_bo",
        nguoiMa: "XUONG_NHA",
        nguoiTen: "Xưởng nhà",
        donGia: 0,
        soLuong: 750,
        thanhTien: 0,
        daThanhToan: 0,
        conLai: 0,
        trangThaiTT: "chua_tra",
        trangThaiCD: "dang_lam",
      } as unknown as CongDoanItem,
    ],
    chiPhiCoDinh: {},
    phuTrachCat: "XUONG_NHA",
    trangThai: "DangCat",
    phienBanDinhMuc: 1,
    ngayTao: "2026-12-09",
    ...overrides,
  };
}

test("1. computeToCatMetrics returns 0 and hasCatEntered=false when no cutting qty has been entered (never falls back to phanBoSize or tongSL)", () => {
  const order = makeOrder();
  const metrics = computeToCatMetrics(order, order.phanCong[0]);
  assert.equal(metrics.hasCatEntered, false);
  assert.equal(metrics.slCatThucTe, 0);
  assert.equal(metrics.slLoi, 0);
  assert.equal(metrics.emptyColorNamesCount, 0);
});

test("2. computeToCatMetrics counts partial cut quantities accurately (e.g. 4/5 colors entered = actual sum, not 100%)", () => {
  const partialOrder = makeOrder({
    tongSL: 750,
    dsMau: [
      { ten: "Màu 1", maVai: "V1", dinhMuc: 0.2, slDuKien: 250, ghiChu: "", img: "", phanBoSize: [{ size: "M", sl: 250 }], tyLeSizeChiTiet: { cat: [{ size: "M", sl: 250 }] } },
      { ten: "Màu 2", maVai: "V2", dinhMuc: 0.2, slDuKien: 250, ghiChu: "", img: "", phanBoSize: [{ size: "M", sl: 250 }], tyLeSizeChiTiet: { cat: [{ size: "M", sl: 245 }] } },
      { ten: "", maVai: "V3", dinhMuc: 0.2, slDuKien: 250, ghiChu: "", img: "", phanBoSize: [{ size: "M", sl: 250 }] },
    ],
  });
  const metrics = computeToCatMetrics(partialOrder, partialOrder.phanCong[0]);
  assert.equal(metrics.hasCatEntered, true);
  assert.equal(metrics.slCatThucTe, 495);
  assert.equal(metrics.emptyColorNamesCount, 1);
});

test("3. resolveToCatStageStatus never fakes dang_lam when trangThaiCD is missing on ChuyenTiep/DangCat", () => {
  const uninitialized = makeOrder({
    trangThai: "ChuyenTiep",
    phanCong: [{ id: "cat", tenCongDoan: "Cắt" } as unknown as CongDoanItem],
  });
  assert.equal(resolveToCatStageStatus(uninitialized, uninitialized.phanCong[0]), "cho_giao");

  const directBypass = makeOrder({
    trangThai: "DangCat",
    phanCong: [{ id: "cat", tenCongDoan: "Cắt" } as unknown as CongDoanItem],
  });
  assert.equal(resolveToCatStageStatus(directBypass, directBypass.phanCong[0]), "cho_giao");

  const completed = makeOrder({
    trangThai: "HoanThanh",
    phanCong: [{ id: "cat", tenCongDoan: "Cắt" } as unknown as CongDoanItem],
  });
  assert.equal(resolveToCatStageStatus(completed, completed.phanCong[0]), "hoan_thanh");
});

test("4. syncCuttingStageFromSizes synchronizes TyLeSizeModal output into dsMau.slThucTe, chiTietMau, soLuongHoanThanh, and tongSLThucTe", () => {
  const order = makeOrder({
    trangThai: "ChuyenTiep",
    phanCong: [{ id: "cat", tenCongDoan: "Cắt", trangThaiCD: "cho_giao" } as unknown as CongDoanItem],
  });
  const nextDsMau = order.dsMau.map((m, idx) =>
    idx === 0
      ? { ...m, tyLeSizeChiTiet: { cat: [{ size: "M", sl: 130 }, { size: "L", sl: 120 }] } }
      : idx === 1
        ? { ...m, ten: "", tyLeSizeChiTiet: { cat: [{ size: "M", sl: 125 }, { size: "L", sl: 125 }] } }
        : m
  );

  const synced = syncCuttingStageFromSizes(order, nextDsMau);
  assert.equal(synced.tongSLThucTe, 500);
  assert.equal(synced.emptyColorNamesCount, 1);
  assert.equal(synced.dsMau[0].slThucTe, 250);
  assert.equal(synced.dsMau[1].slThucTe, 250);
  assert.equal(synced.dsMau[2].slThucTe, undefined);

  const catPc = synced.phanCong.find((p) => p.id === "cat")!;
  assert.equal(catPc.trangThaiCD, "dang_lam");
  assert.equal(catPc.soLuongHoanThanh, 500);
  assert.equal(catPc.soLuongLoi, 0);
  assert.equal(catPc.chiTietMau?.length, 2);
  assert.deepEqual(
    catPc.chiTietMau?.map((c: any) => ({ mau: c.mau, mauIdx: c.mauIdx, dat: c.soLuongDat })),
    [
      { mau: "Đen", mauIdx: 0, dat: 250 },
      { mau: "Màu #2", mauIdx: 1, dat: 250 },
    ]
  );
});

test("5. shouldConfirmForwardToToCat blocks silent skip from Nhap/DaTao into ChuyenTiep or DangCat", () => {
  assert.equal(shouldConfirmForwardToToCat("ChuyenTiep", "Nhap"), true);
  assert.equal(shouldConfirmForwardToToCat("DangCat", "Nhap"), true);
  assert.equal(shouldConfirmForwardToToCat("DangCat", "DaTao"), true);
  assert.equal(shouldConfirmForwardToToCat("DangCat", "ChuyenTiep"), false);
  assert.equal(isLenhCatVisibleInToCat({ trangThai: "Nhap" }), false);
  assert.equal(isLenhCatVisibleInToCat({ trangThai: "ChuyenTiep" }), true);
});

test("6. matchesToCatQuickFilter classifies cho_nhan, dang_cat, san_sang_chuyen, thieu_ten_mau cleanly", () => {
  assert.equal(matchesToCatQuickFilter("cho_nhan", { tt: "cho_giao", canTransfer: false, emptyColorNamesCount: 0 }), true);
  assert.equal(matchesToCatQuickFilter("dang_cat", { tt: "dang_lam", canTransfer: false, emptyColorNamesCount: 0 }), true);
  assert.equal(matchesToCatQuickFilter("dang_cat", { tt: "dang_lam", canTransfer: true, emptyColorNamesCount: 0 }), false);
  assert.equal(matchesToCatQuickFilter("san_sang_chuyen", { tt: "dang_lam", canTransfer: true, emptyColorNamesCount: 0 }), true);
  assert.equal(matchesToCatQuickFilter("thieu_ten_mau", { tt: "dang_lam", canTransfer: true, emptyColorNamesCount: 2 }), true);
});

test("7. sequential applyStageColorEntries preserves all colors including duplicate names via mauIdx and computes accurate cut metrics", () => {
  const order = makeOrder({
    trangThai: "ChuyenTiep",
    dsMau: [
      { ten: "TRẮNG", maVai: "VAI-01", dinhMuc: 0.25, slDuKien: 150, ghiChu: "", img: "", phanBoSize: [{ size: "XL", sl: 50 }, { size: "2XL", sl: 50 }, { size: "3XL", sl: 50 }] },
      { ten: "GỪNG 040", maVai: "VAI-02", dinhMuc: 0.25, slDuKien: 150, ghiChu: "", img: "", phanBoSize: [{ size: "XL", sl: 50 }, { size: "2XL", sl: 50 }, { size: "3XL", sl: 50 }] },
      { ten: "TRẮNG", maVai: "VAI-03", dinhMuc: 0.25, slDuKien: 150, ghiChu: "", img: "", phanBoSize: [{ size: "XL", sl: 50 }, { size: "2XL", sl: 50 }, { size: "3XL", sl: 50 }] },
    ],
    phanCong: [{ id: "cat", tenCongDoan: "Cắt", trangThaiCD: "cho_giao", soLuong: 450 } as unknown as CongDoanItem],
  });

  const step1 = applyStageColorEntries(order, [{
    pcId: "cat",
    mauIdx: 0,
    data: { mau: "TRẮNG", soLuongNhan: 150, sizes: [{ size: "XL", sl: 50 }, { size: "2XL", sl: 50 }, { size: "3XL", sl: 50 }], soLuongDat: 150, soLuongLoi: 0 },
  }]).lc;
  const step2 = applyStageColorEntries(step1, [{
    pcId: "cat",
    mauIdx: 1,
    data: { mau: "GỪNG 040", soLuongNhan: 150, sizes: [{ size: "XL", sl: 48 }, { size: "2XL", sl: 50 }, { size: "3XL", sl: 50 }], soLuongDat: 148, soLuongLoi: 2 },
  }]).lc;
  const step3 = applyStageColorEntries(step2, [{
    pcId: "cat",
    mauIdx: 2,
    data: { mau: "TRẮNG", soLuongNhan: 150, sizes: [{ size: "XL", sl: 49 }, { size: "2XL", sl: 50 }, { size: "3XL", sl: 50 }], soLuongDat: 149, soLuongLoi: 1 },
  }]).lc;

  const catPc = step3.phanCong.find((p) => p.id === "cat")!;
  assert.equal(catPc.trangThaiCD, "dang_lam");
  assert.equal(catPc.chiTietMau?.length, 3);
  assert.deepEqual(
    catPc.chiTietMau?.map((c: any) => ({ mauIdx: c.mauIdx, mau: c.mau, dat: c.soLuongDat })),
    [
      { mauIdx: 0, mau: "TRẮNG", dat: 150 },
      { mauIdx: 1, mau: "GỪNG 040", dat: 148 },
      { mauIdx: 2, mau: "TRẮNG", dat: 149 },
    ]
  );

  const metrics = computeToCatMetrics(step3, catPc);
  assert.equal(metrics.hasCatEntered, true);
  assert.equal(metrics.slCatThucTe, 447);
});

test("8. canResetToCatToUnreceived, buildResetToCatUnreceivedPatch & executeResetToCatUnreceived return To Cat orders cleanly to Chờ nhận việc without touching pre-closed inventory", async () => {
  const alreadyWaiting = makeOrder({
    trangThai: "ChuyenTiep",
    tongSLThucTe: 0,
    phanCong: [
      { id: "cat", tenCongDoan: "Cắt", trangThaiCD: "cho_giao", soLuong: 320, soLuongHoanThanh: 0 } as unknown as CongDoanItem,
    ],
  });
  assert.equal(canResetToCatToUnreceived(alreadyWaiting), false);

  const cuttingOrder = makeOrder({
    id: "LC-REOPEN-CAT-1",
    trangThai: "DangCat",
    tongSLThucTe: 200,
    dsMau: [
      {
        ten: "XÁM CHÌ 035",
        maVai: "VAI-10",
        dinhMuc: 0.3,
        slDuKien: 320,
        slThucTe: 200,
        ghiChu: "",
        img: "",
        phanBoSize: [{ size: "L", sl: 160 }, { size: "XL", sl: 160 }],
        tyLeSizeChiTiet: { cat: [{ size: "L", sl: 100 }, { size: "XL", sl: 100 }] },
      },
    ],
    bangCOGS: {
      tongTienVai: 0,
      tongTienPhuLieu: 0,
      giaCong1SP: 0,
      tongChiPhiCoDinh: 0,
      giaVonBinhQuan: 0,
      vatTuDaChotTruocDo: true,
    },
    phanCong: [
      {
        id: "cat",
        tenCongDoan: "Cắt",
        trangThaiCD: "dang_lam",
        soLuongHoanThanh: 200,
        ngayNhanViec: "2026-12-25",
        catChiTiet: { nhanLieu: "hoan_thanh", traiVai: "hoan_thanh", catHang: "cho_lam", epNhan: "khong_can", epKeo: "cho_lam" },
      } as unknown as CongDoanItem,
      { id: "in", tenCongDoan: "In/Thêu", trangThaiCD: "dang_lam", soLuongHoanThanh: 0 } as unknown as CongDoanItem,
    ],
  });
  assert.equal(canResetToCatToUnreceived(cuttingOrder), true);

  const summary = describeResetToCatUnreceivedBatch([cuttingOrder]);
  assert.equal(summary.total, 1);
  assert.equal(summary.stockPreservedCount, 1);
  assert.equal(summary.stockRefundCount, 0);

  let savedPatch: Partial<LenhCat> | null = null;
  const execRes = await executeResetToCatUnreceived({
    lc: cuttingOrder,
    nguoiThucHien: "anh Cường",
    user: { id: "u1", name: "Hồ Minh Sang" },
    suaLenhCat: async (_id, patch) => {
      savedPatch = patch;
    },
  });

  assert.equal(execRes.ok, true);
  assert.equal(execRes.preservedStock, true);
  assert.equal(execRes.daHoanVai.length, 0);
  assert.ok(savedPatch);
  const directPatch = buildResetToCatUnreceivedPatch(cuttingOrder);
  assert.equal(directPatch.trangThai, "ChuyenTiep");
  assert.equal(directPatch.tongSLThucTe, 0);
  assert.equal(directPatch.dsMau?.[0]?.slThucTe, 0);
  assert.equal(directPatch.dsMau?.[0]?.slDuKien, 320);
  assert.deepEqual(directPatch.dsMau?.[0]?.tyLeSizeChiTiet, {});
  assert.equal(directPatch.bangCOGS?.vatTuDaChotTruocDo, true);
  assert.equal(directPatch.phanCong?.[0]?.trangThaiCD, "cho_giao");
  assert.equal(directPatch.phanCong?.[0]?.ngayNhanViec, undefined);
  assert.equal(directPatch.phanCong?.[1]?.trangThaiCD, "cho_giao");

  const cutCompletedActiveOrder = makeOrder({
    trangThai: "DangCat",
    phanCong: [
      { id: "cat", tenCongDoan: "Cắt", trangThaiCD: "hoan_thanh", soLuongHoanThanh: 400 } as unknown as CongDoanItem,
      { id: "may", tenCongDoan: "May", trangThaiCD: "dang_lam", soLuongHoanThanh: 0 } as unknown as CongDoanItem,
    ],
  });
  assert.equal(canResetToCatToUnreceived(cutCompletedActiveOrder, undefined, "active_cutting"), false);
  assert.equal(canResetToCatToUnreceived(cutCompletedActiveOrder, undefined, "include_cut_completed"), true);

  const finishedOrder = makeOrder({ trangThai: "HoanThanh" });
  assert.equal(canResetToCatToUnreceived(finishedOrder), false);
});
