import test from "node:test";
import assert from "node:assert/strict";
import type { CongDoanItem, LenhCat, MauVai } from "./data/lenh-cat-store";
import { countStageWaitingQC, summarizeStageKpiCounts } from "./lenh-cat-complete";
import { previousProductionStages } from "./production-stage-order";
import { applyStageColorEntries, filterMeaningfulStageColorEntries } from "./stage-color-input";
import {
  buildDownstreamInitialInputsFromPrereq,
  buildMayInitialInputsFromPrereq,
  canStageTransferReady,
  getStageColorEditState,
  getStageMissingSupplementInfo,
  getStageTransferBlocker,
  getSupplementableMissingColorIndices,
  isNextStageNotStarted,
  prepareStageTransfer,
  shouldIncludeCompletedPCForColorModal,
  syncMissingUpstreamColorsForTransfer,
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

function makeMau(overrides: Record<string, unknown> = {}): MauVai {
  return {
    ten: "Màu test",
    maVai: "VAI-01",
    dinhMuc: 0.25,
    slDuKien: 150,
    ghiChu: "",
    img: "",
    phanBoSize: [
      { size: "XL", sl: 50 },
      { size: "2XL", sl: 50 },
      { size: "3XL", sl: 50 },
    ],
    ...overrides,
  } as unknown as MauVai;
}

test("5. buildDownstreamInitialInputsFromPrereq pulls real Set Bo min or QC/Ui sizes and never uses planned phanBoSize", () => {
  const qc = makeStage("qc", "QC (Kiểm hàng)", {
    trangThaiCD: "hoan_thanh",
    soLuongHoanThanh: 142,
    chiTietMau: [{ mau: "Đen", mauIdx: 0, soLuongNhan: 142, soLuongDat: 142, soLuongLoi: 0 }],
  });
  const ui = makeStage("ui", "Tổ Ủi", { trangThaiCD: "cho_giao" });
  const dongGoi = makeStage("dong_goi", "Tổ Đóng Gói", { trangThaiCD: "dang_lam" });

  const order: LenhCat = {
    ...makeOrder(),
    dsMau: [
      makeMau({
        ten: "Đen",
        slThucTe: 0,
        tyLeSizeChiTiet: {
          qc: [
            { size: "XL", sl: 48 },
            { size: "2XL", sl: 47 },
            { size: "3XL", sl: 47 },
          ],
        },
      }),
      makeMau({
        ten: "Trắng chưa cắt",
        slThucTe: 0,
      }),
    ],
    phanCong: [qc, ui, dongGoi],
  };

  const templateSizes = [
    { size: "XL", sl: 0 },
    { size: "2XL", sl: 0 },
    { size: "3XL", sl: 0 },
  ];

  // Màu "Đen" chưa nhập Tổ Ủi -> lùi về QC (142), không lấy kế hoạch 150
  const denPrefill = buildDownstreamInitialInputsFromPrereq({
    lc: order,
    mau: order.dsMau[0]!,
    mauIdx: 0,
    pc: dongGoi,
    templateSizes,
  });
  assert.equal(denPrefill.slNhan, 142);
  assert.deepEqual(denPrefill.sizes, [
    { size: "XL", sl: 48 },
    { size: "2XL", sl: 47 },
    { size: "3XL", sl: 47 },
  ]);

  // Màu "Trắng chưa cắt" chưa có khâu trước -> SL Nhận = 0, không nhảy về kế hoạch 150
  const trangPrefill = buildDownstreamInitialInputsFromPrereq({
    lc: order,
    mau: order.dsMau[1]!,
    mauIdx: 1,
    pc: dongGoi,
    templateSizes,
  });
  assert.equal(trangPrefill.slNhan, 0);
  assert.deepEqual(trangPrefill.sizes, templateSizes);
});

test("6. previousProductionStages keeps whole-stage completed stages and filters duplicate mauIdx accurately", () => {
  const cat = makeStage("cat", "Cắt bộ", {
    trangThaiCD: "hoan_thanh",
    soLuongHoanThanh: 145,
    chiTietMau: [],
  });
  const mayAo = makeStage("may_ao", "May áo", {
    trangThaiCD: "hoan_thanh",
    chiTietMau: [{ mau: "Trắng", mauIdx: 0, soLuongNhan: 150, soLuongDat: 145, soLuongLoi: 5 }],
  });
  const dongGoi = makeStage("dong_goi", "Đóng gói");
  const mau0 = makeMau({ ten: "Trắng", phanBoSize: [{ size: "M", sl: 150 }] });
  const mau1 = makeMau({ ten: "Trắng", phanBoSize: [{ size: "M", sl: 150 }] });

  const historyMau0 = previousProductionStages([cat, mayAo, dongGoi], [dongGoi], mau0, 0);
  assert.deepEqual(historyMau0.map((s) => s.id), ["cat", "may_ao"]);

  const historyMau1 = previousProductionStages([cat, mayAo, dongGoi], [dongGoi], mau1, 1);
  assert.deepEqual(historyMau1.map((s) => s.id), ["cat"]);
});

test("7. filterMeaningfulStageColorEntries skips untouched zero-output sibling (e.g. May ao still sewing) without recording false 100% defect", () => {
  const mayAo = { id: "may_ao", chiTietMau: [] };
  const mayQuan = { id: "may_quan", chiTietMau: [] };
  const entries = [
    {
      pcId: "may_ao",
      mauIdx: 0,
      data: { mau: "XANH NHỚT 009", mauIdx: 0, soLuongNhan: 150, soLuongDat: 0, soLuongLoi: 150, sizes: [] },
    },
    {
      pcId: "may_quan",
      mauIdx: 0,
      data: { mau: "XANH NHỚT 009", mauIdx: 0, soLuongNhan: 150, soLuongDat: 150, soLuongLoi: 0, sizes: [{ size: "XL", sl: 50 }, { size: "2XL", sl: 50 }, { size: "3XL", sl: 50 }] },
    },
  ];

  // Chỉ sửa/nhập May quần -> May áo không bị chạm tới phải được bỏ qua, không lưu 150 lỗi vào May áo
  const filteredOnlyQuan = filterMeaningfulStageColorEntries({
    entries,
    currentPCs: [mayAo, mayQuan],
    editedStageIds: new Set(["may_quan"]),
    mauIdx: 0,
    tenMau: "XANH NHỚT 009",
  });
  assert.deepEqual(filteredOnlyQuan.map((e) => e.pcId), ["may_quan"]);

  // Nếu người dùng cố tình sửa trực tiếp May áo về 0 -> giữ lại để xác nhận
  const filteredBothEdited = filterMeaningfulStageColorEntries({
    entries,
    currentPCs: [mayAo, mayQuan],
    editedStageIds: new Set(["may_ao", "may_quan"]),
    mauIdx: 0,
    tenMau: "XANH NHỚT 009",
  });
  assert.deepEqual(filteredBothEdited.map((e) => e.pcId), ["may_ao", "may_quan"]);
});

test("8. Phuong an 1: hoan_thanh stage unlocks missing/zero colors when downstream only entered earlier colors and locks running colors", () => {
  const sizes216 = [
    { size: "L", sl: 54 },
    { size: "XL", sl: 54 },
    { size: "2XL", sl: 54 },
    { size: "3XL", sl: 54 },
  ];
  const colorNames = ["TRẮNG", "XANH ĐEN CM", "RÊU 036", "ĐEN CM 030", "KEM 029"];
  const dsMau = colorNames.map((ten, idx) => ({
    ten,
    maVai: `VAI-0${idx + 1}`,
    dinhMuc: 0.25,
    ghiChu: "",
    img: "",
    slDuKien: 216,
    slThucTe: 216,
    phanBoSize: sizes216.map((s) => ({ ...s })),
    tyLeSizeChiTiet: {
      cat: sizes216.map((s) => ({ ...s })),
      ...(idx < 3
        ? {
            in_theu_ao: sizes216.map((s) => ({ ...s })),
            may_ao: sizes216.map((s) => ({ ...s })),
          }
        : {}),
    },
  })) as unknown as MauVai[];

  const inAo = makeStage("in_theu_ao", "In/Thêu", {
    trangThaiCD: "hoan_thanh",
    donGia: 5000,
    soLuong: 1080,
    soLuongHoanThanh: 648,
    soLuongDatCuoi: 648,
    soLuongLoi: 432,
    thanhTien: 648 * 5000,
    daThanhToan: 1000000,
    conLai: 648 * 5000 - 1000000,
    chiTietMau: colorNames.map((mau, idx) => ({
      mau,
      mauIdx: idx,
      soLuongNhan: 216,
      soLuongDat: idx < 3 ? 216 : 0,
      soLuongLoi: idx < 3 ? 0 : 216,
    })),
  });

  const mayAo = makeStage("may_ao", "May áo", {
    trangThaiCD: "dang_lam",
    chiTietMau: colorNames.slice(0, 3).map((mau, idx) => ({
      mau,
      mauIdx: idx,
      soLuongNhan: 216,
      soLuongDat: 216,
      soLuongLoi: 0,
    })),
  });

  const order = makeOrder({
    tongSL: 1080,
    tongSLThucTe: 1080,
    dsMau,
    phanCong: [
      makeStage("cat", "Cắt", {
        trangThaiCD: "hoan_thanh",
        chiTietMau: colorNames.map((mau, idx) => ({
          mau,
          mauIdx: idx,
          soLuongNhan: 216,
          soLuongDat: 216,
          soLuongLoi: 0,
        })),
      }),
      inAo,
      mayAo,
    ],
  });

  // Màu đã có ở Tổ May phải bị khóa bảo vệ; màu 3,4 (0 ở In/Thêu & chưa có ở May) phải mở bổ sung
  const trangState = getStageColorEditState({ lc: order, pc: inAo, mau: dsMau[0]!, mauIdx: 0 });
  assert.equal(trangState.editable, false);
  assert.equal(trangState.mode, "locked_downstream");

  const denState = getStageColorEditState({ lc: order, pc: inAo, mau: dsMau[3]!, mauIdx: 3 });
  assert.equal(denState.editable, true);
  assert.equal(denState.mode, "supplement_missing");

  assert.deepEqual(getSupplementableMissingColorIndices(order, inAo), [3, 4]);
  assert.equal(shouldIncludeCompletedPCForColorModal(order, inAo), true);
  assert.deepEqual(getStageMissingSupplementInfo(order, [inAo]), {
    count: 2,
    missingIndices: [3, 4],
    firstMissingIdx: 3,
    missingColorNames: ["ĐEN CM 030", "KEM 029"],
  });

  // Lưu bổ sung 2 màu thiếu -> giữ nguyên trạng thái hoan_thanh, cộng lại SL hoàn thành/lỗi/thành tiền và Tổ May nhận ngay SL!
  const supplemented = applyStageColorEntries(order, [
    {
      pcId: "in_theu_ao",
      mauIdx: 3,
      data: {
        mau: "ĐEN CM 030",
        mauIdx: 3,
        soLuongNhan: 216,
        soLuongDat: 216,
        soLuongLoi: 0,
        sizes: sizes216.map((s) => ({ ...s })),
      },
    },
    {
      pcId: "in_theu_ao",
      mauIdx: 4,
      data: {
        mau: "KEM 029",
        mauIdx: 4,
        soLuongNhan: 216,
        soLuongDat: 216,
        soLuongLoi: 0,
        sizes: sizes216.map((s) => ({ ...s })),
      },
    },
  ]).lc;

  const updatedInAo = supplemented.phanCong.find((p) => p.id === "in_theu_ao")!;
  assert.equal(updatedInAo.trangThaiCD, "hoan_thanh");
  assert.equal(updatedInAo.soLuongHoanThanh, 1080);
  assert.equal(updatedInAo.soLuongDatCuoi, 1080);
  assert.equal(updatedInAo.soLuongLoi, 0);
  assert.equal(updatedInAo.thanhTien, 1080 * 5000);
  assert.equal(updatedInAo.conLai, 1080 * 5000 - 1000000);
  assert.deepEqual(getSupplementableMissingColorIndices(supplemented, updatedInAo), []);
  assert.equal(shouldIncludeCompletedPCForColorModal(supplemented, updatedInAo), false);

  const mayDenPrefill = buildMayInitialInputsFromPrereq({
    lc: supplemented,
    mau: supplemented.dsMau[3]!,
    mauIdx: 3,
    pc: mayAo,
    templateSizes: sizes216.map((s) => ({ size: s.size, sl: 0 })),
  });
  assert.equal(mayDenPrefill.slNhan, 216);
  assert.deepEqual(mayDenPrefill.sizes, sizes216);

  // Khi khâu sau vẫn dang_lam nhưng màu trên khâu trước vẫn đang 0 -> vẫn mở để bổ sung (tránh deadlock không nâng trần được);
  // chỉ khóa khi khâu sau đã chốt (cho_qc / hoan_thanh) hoặc màu khâu trước đã > 0.
  const mayAlreadyStartedDen: LenhCat = {
    ...order,
    phanCong: order.phanCong.map((p) =>
      p.id === "may_ao"
        ? {
            ...p,
            chiTietMau: [
              ...(p.chiTietMau || []),
              { mau: "ĐEN CM 030", mauIdx: 3, soLuongNhan: 216, soLuongDat: 50, soLuongLoi: 166 },
            ],
          }
        : p
    ),
  };
  const denStillEditableWhileMayDangLam = getStageColorEditState({
    lc: mayAlreadyStartedDen,
    pc: inAo,
    mau: dsMau[3]!,
    mauIdx: 3,
  });
  assert.equal(denStillEditableWhileMayDangLam.editable, true);
  assert.equal(denStillEditableWhileMayDangLam.mode, "supplement_missing");
  assert.deepEqual(getSupplementableMissingColorIndices(mayAlreadyStartedDen, inAo), [3, 4]);

  const mayAlreadyFinished: LenhCat = {
    ...order,
    phanCong: order.phanCong.map((p) =>
      p.id === "may_ao" ? { ...p, trangThaiCD: "cho_qc" } : p
    ),
  };
  assert.deepEqual(getSupplementableMissingColorIndices(mayAlreadyFinished, inAo), []);
});

test("9. getStageTransferBlocker & syncMissingUpstreamColorsForTransfer unblock LC-2026-0385 when Cat only entered 3/5 colors (648) and To May entered 5/5 (1080)", () => {
  const sizes216 = [
    { size: "L", sl: 54 },
    { size: "XL", sl: 81 },
    { size: "2XL", sl: 54 },
    { size: "3XL", sl: 27 },
  ];
  const colorNames = ["TRẮNG", "XANH ĐEN CM", "RÊU 036", "ĐEN CM 030", "KEM 029"];
  const dsMau = colorNames.map((ten, idx) => ({
    ten,
    maVai: `VAI-0${idx + 1}`,
    dinhMuc: 0.28,
    ghiChu: "",
    img: "",
    slDuKien: 216,
    ...(idx < 3 ? { slThucTe: 216 } : {}),
    phanBoSize: sizes216.map((s) => ({ ...s })),
    tyLeSizeChiTiet: {
      ...(idx < 3 ? { cat: sizes216.map((s) => ({ ...s })) } : {}),
      may_ao: sizes216.map((s) => ({ ...s })),
    },
  })) as unknown as MauVai[];

  const catPc = makeStage("cat", "Cắt áo", {
    trangThaiCD: "hoan_thanh",
    soLuongHoanThanh: 648,
    soLuongDatCuoi: 648,
    soLuongLoi: 0,
    chiTietMau: colorNames.slice(0, 3).map((mau, idx) => ({
      mau,
      mauIdx: idx,
      soLuongNhan: 216,
      soLuongDat: 216,
      soLuongLoi: 0,
    })),
  });
  const mayPc = makeStage("may_ao", "May áo", {
    trangThaiCD: "dang_lam",
    soLuongHoanThanh: 1080,
    soLuongLoi: 0,
    chiTietMau: colorNames.map((mau, idx) => ({
      mau,
      mauIdx: idx,
      soLuongNhan: 216,
      soLuongDat: 216,
      soLuongLoi: 0,
    })),
  });
  const qcPc = makeStage("qc", "QC (Kiểm hàng)", { trangThaiCD: "cho_giao" });

  const lc = makeOrder({
    id: "LC-2026-0385",
    loaiSP: "AoTru",
    tongSL: 1080,
    tongSLThucTe: 648,
    dsMau,
    phanCong: [catPc, mayPc, qcPc],
  });

  // Trước khi fix: Tổ Cắt vẫn phải thấy 2 màu thiếu [3,4] để bổ sung thủ công nếu muốn
  assert.deepEqual(getSupplementableMissingColorIndices(lc, catPc), [3, 4]);

  // Trên Tổ May: canStageTransferReady = false nhưng getStageTransferBlocker chỉ rõ lý do & hỗ trợ sync bổ sung 2 màu thiếu ở Cắt áo
  assert.equal(canStageTransferReady({ lc, stage: "may", tt: "dang_lam", checkPCs: [mayPc] }), false);
  const blocker = getStageTransferBlocker({ lc, stage: "may", tt: "dang_lam", checkPCs: [mayPc] });
  assert.ok(blocker);
  assert.equal(blocker.upstreamPC?.id, "cat");
  assert.equal(blocker.canAutoSyncMissingUpstream, true);
  assert.deepEqual(blocker.missingColorNames, ["ĐEN CM 030", "KEM 029"]);
  assert.equal(blocker.upstreamCurrentTotal, 648);
  assert.equal(blocker.upstreamAfterSyncTotal, 1080);

  // Sync bổ sung Cắt áo -> 1080 SP, tongSLThucTe = 1080, chuyển May sang cho_qc thành công!
  const syncedLc = syncMissingUpstreamColorsForTransfer({
    lc,
    upstreamPC: catPc,
    currentPC: mayPc,
  });
  assert.equal(syncedLc.tongSLThucTe, 1080);
  const syncedCat = syncedLc.phanCong.find((p) => p.id === "cat")!;
  assert.equal(syncedCat.soLuongHoanThanh, 1080);
  assert.equal(syncedCat.soLuongDatCuoi, 1080);
  assert.equal(syncedLc.dsMau[3]!.slThucTe, 216);
  assert.equal(syncedLc.dsMau[4]!.slThucTe, 216);

  // Sau khi đồng bộ bổ sung Cắt: Tổ May sẵn sàng chuyển -> QC!
  assert.equal(canStageTransferReady({ lc: syncedLc, stage: "may", tt: "dang_lam", checkPCs: [mayPc] }), true);
  const transferPlan = prepareStageTransfer({ lc: syncedLc, pc: mayPc, nextStatus: "cho_qc" });
  assert.equal(transferPlan.ok, true);
  assert.equal(transferPlan.patchData?.trangThaiCD, "cho_qc");
  assert.equal(transferPlan.patchData?.soLuongHoanThanh, 1080);
});
