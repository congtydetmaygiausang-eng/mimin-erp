import test from "node:test";
import assert from "node:assert/strict";
import type { CongDoanItem, LenhCat } from "./data/lenh-cat-store";
import { countStageWaitingQC, summarizeStageKpiCounts } from "./lenh-cat-complete";
import {
  buildMayInitialInputsFromPrereq,
  canStageTransferReady,
  isNextStageNotStarted,
  prepareStageTransfer,
} from "./stage-transition";

function makeStage(
  id: string,
  tenCongDoan: string,
  overrides: Record<string, unknown> = {}
): CongDoanItem {
  return {
    id,
    tenCongDoan,
    loaiNguoi: "noi_bo",
    nguoiMa: "NV01",
    nguoiTen: "Nhân sự test",
    donGia: 5000,
    soLuong: 200,
    thanhTien: 1000000,
    daThanhToan: 0,
    conLai: 1000000,
    trangThaiTT: "chua_tra",
    trangThaiCD: "cho_giao",
    ...overrides,
  } as unknown as CongDoanItem;
}

function makeOrder(overrides: Partial<LenhCat> = {}): LenhCat {
  return {
    id: "LC-2026-TEST",
    loaiLenh: "HangNha",
    loaiSP: "BoTru",
    maSP: "TEST-01",
    tenSP: "BỘ TEST IN THÊU -> MAY",
    tongSL: 200,
    hanHoanThanh: "2026-12-20",
    tiLeSize: "1:1",
    dsMau: [
      {
        ten: "Trắng",
        vai: "VAI-01",
        soKg: 25,
        phanBoSize: [
          { size: "M", sl: 100 },
          { size: "L", sl: 100 },
        ],
        tyLeSizeChiTiet: {
          cat: [
            { size: "M", sl: 100 },
            { size: "L", sl: 100 },
          ],
          in_theu_ao: [
            { size: "M", sl: 96 },
            { size: "L", sl: 98 },
          ],
        },
      },
    ],
    dsPhuLieu: [],
    phanCong: [
      makeStage("cat", "Cắt bộ", {
        trangThaiCD: "hoan_thanh",
        soLuongHoanThanh: 200,
        chiTietMau: [{ mau: "Trắng", mauIdx: 0, soLuongNhan: 200, soLuongDat: 200, soLuongLoi: 0 }],
      }),
      makeStage("in_theu_ao", "In Áo", {
        trangThaiCD: "hoan_thanh",
        soLuongHoanThanh: 194,
        soLuongLoi: 6,
        chiTietMau: [{ mau: "Trắng", mauIdx: 0, soLuongNhan: 200, soLuongDat: 194, soLuongLoi: 6 }],
      }),
      makeStage("may_ao", "May áo", { trangThaiCD: "dang_lam" }),
      makeStage("may_quan", "May quần", { trangThaiCD: "cho_giao" }),
      // Deliberately placed before QC to match legacy shuffled DB arrays
      makeStage("khuy_nut", "Khuy nút", { trangThaiCD: "cho_giao" }),
      makeStage("qc", "QC (Kiểm hàng)", { trangThaiCD: "cho_giao" }),
    ],
    chiPhiCoDinh: {},
    phuTrachCat: "NV01",
    trangThai: "DangCat",
    phienBanDinhMuc: 1,
    ngayTao: "2026-12-11",
    ...overrides,
  } as LenhCat;
}

test("1. summarizeStageKpiCounts tracks cho_qc separately and preserves mixed parallel branches", () => {
  const mixedInOrder = makeOrder({
    id: "LC-MIX",
    phanCong: [
      makeStage("cat", "Cắt", { trangThaiCD: "hoan_thanh" }),
      makeStage("in", "In", { trangThaiCD: "dang_lam" }),
      makeStage("theu", "Thêu", { trangThaiCD: "co_loi" }),
    ],
  });
  const waitingQcOrder = makeOrder({
    id: "LC-QC",
    phanCong: [
      makeStage("cat", "Cắt", { trangThaiCD: "hoan_thanh" }),
      makeStage("may_ao", "May áo", { trangThaiCD: "cho_qc" }),
    ],
  });

  const inKpi = summarizeStageKpiCounts([mixedInOrder], (lc) =>
    lc.phanCong.filter((p) => p.id === "in" || p.id === "theu")
  );
  assert.equal(inKpi.dangLam, 1);
  assert.equal(inKpi.coLoi, 1);
  assert.equal(inKpi.hoanThanh, 0);

  const mayPCsGetter = (lc: LenhCat) => lc.phanCong.filter((p) => p.id === "may_ao");
  const mayKpi = summarizeStageKpiCounts([waitingQcOrder], mayPCsGetter);
  assert.equal(mayKpi.hoanThanh, 0);
  assert.equal(countStageWaitingQC([waitingQcOrder], mayPCsGetter), 1);
});

test("2. isNextStageNotStarted follows congDoanKeTiep regardless of phanCong array order or Set Bo branch", () => {
  const order = makeOrder();
  const inAo = order.phanCong[1]!;
  // May quan already started from Cat, while May ao (direct target of in_theu_ao) has NOT started
  const orderWithQuanStarted = makeOrder({
    phanCong: order.phanCong.map((p) =>
      p.id === "may_ao" ? { ...p, trangThaiCD: "cho_giao" } : p.id === "may_quan" ? { ...p, trangThaiCD: "dang_lam" } : p
    ),
  });
  assert.equal(isNextStageNotStarted(orderWithQuanStarted, inAo), true);

  // Even though khuy_nut appears before qc in array, congDoanKeTiep of May is QC -> still editable when QC is cho_giao
  const mayAo = order.phanCong[2]!;
  assert.equal(isNextStageNotStarted(order, mayAo), true);

  const orderQcStarted = makeOrder({
    phanCong: order.phanCong.map((p) => (p.id === "qc" ? { ...p, trangThaiCD: "dang_lam" } : p)),
  });
  assert.equal(isNextStageNotStarted(orderQcStarted, mayAo), false);
});

test("3. canStageTransferReady unlocks parallel In/Theu or May branch independently once all colors entered", () => {
  const order = makeOrder({
    phanCong: [
      makeStage("cat", "Cắt", { trangThaiCD: "hoan_thanh" }),
      makeStage("in", "In", {
        trangThaiCD: "dang_lam",
        chiTietMau: [{ mau: "Trắng", mauIdx: 0, soLuongNhan: 200, soLuongDat: 200, soLuongLoi: 0 }],
      }),
      makeStage("theu", "Thêu", { trangThaiCD: "cho_giao" }),
    ],
  });

  const inTheuPCs = order.phanCong.filter((p) => p.id === "in" || p.id === "theu");
  assert.equal(
    canStageTransferReady({ lc: order, stage: "in-theu", tt: "dang_lam", checkPCs: inTheuPCs }),
    true
  );
  assert.equal(
    canStageTransferReady({ lc: order, stage: "in-theu", tt: "cho_giao", checkPCs: inTheuPCs }),
    false
  );
});

test("4. buildMayInitialInputsFromPrereq inherits In/Theu passed sizes for May ao and Cat sizes for May quan", () => {
  const order = makeOrder();
  const mau = order.dsMau[0]!;
  const mayAo = order.phanCong[2]!;
  const mayQuan = order.phanCong[3]!;
  const templateSizes = [
    { size: "M", sl: 0 },
    { size: "L", sl: 0 },
  ];

  const aoPrefill = buildMayInitialInputsFromPrereq({
    lc: order,
    mau,
    mauIdx: 0,
    pc: mayAo,
    templateSizes,
  });
  assert.equal(aoPrefill.slNhan, 194);
  assert.deepEqual(aoPrefill.sizes, [
    { size: "M", sl: 96 },
    { size: "L", sl: 98 },
  ]);

  const quanPrefill = buildMayInitialInputsFromPrereq({
    lc: order,
    mau,
    mauIdx: 0,
    pc: mayQuan,
    templateSizes,
  });
  assert.equal(quanPrefill.slNhan, 200);
  assert.deepEqual(quanPrefill.sizes, [
    { size: "M", sl: 100 },
    { size: "L", sl: 100 },
  ]);

  // prepareStageTransfer sets cho_qc + soLuongDatCuoi consistently for To May
  const mayAoWithData = makeStage("may_ao", "May áo", {
    trangThaiCD: "dang_lam",
    chiTietMau: [{ mau: "Trắng", mauIdx: 0, soLuongNhan: 194, soLuongDat: 190, soLuongLoi: 4 }],
  });
  const plan = prepareStageTransfer({ lc: order, pc: mayAoWithData, nextStatus: "cho_qc" });
  assert.equal(plan.ok, true);
  assert.equal(plan.patchData?.trangThaiCD, "cho_qc");
  assert.equal(plan.patchData?.soLuongHoanThanh, 190);
  assert.equal(plan.patchData?.soLuongDatCuoi, 190);
  assert.equal(plan.patchData?.soLuongLoi, 4);
});
