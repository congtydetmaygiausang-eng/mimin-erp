import test from "node:test";
import assert from "node:assert/strict";
import {
  NGUON_VAI_TON_KHO_VALUE,
  PRE_IMPORT_RETURN_SOURCE,
  PRE_IMPORT_SOURCE,
  buildPreImportLedger,
  buildVaiNhapSubmissionMeta,
  formatPreImportNote,
  formatPreImportReturnNote,
  getOpenPreImportsForSku,
  planPreImportReturnAllocations,
  resolveVaiNhapSourceChange,
  resolveVaiTonKhoUnitPrice,
} from "./kho-vai-nhap-utils";

const SAMPLE_LOS = [
  {
    id: "IDLSXV-20261216-609",
    ma_lo_soi: "SOI-01",
    mau_nhuom: "TRẮNG",
    so_kg_vai_tp: 425,
    so_cay_moc: 20,
    gia_von_vai: 76000,
  },
];

test("selecting Vai ton kho preserves manual qty, resets dye-batch auto qty, and clears manual batch code", () => {
  // 1. User switches from dye batch (auto-filled 425kg) -> Vai ton kho: clears auto-filled 425kg so user enters desired amount
  const fromBatch = resolveVaiNhapSourceChange({
    nextSourceId: NGUON_VAI_TON_KHO_VALUE,
    prevSourceId: "IDLSXV-20261216-609",
    currentSoLuong: 425,
    currentGhiChu: "Lô nhuộm IDLSXV-20261216-609 (SOI-01) · TRẮNG · 20 cây",
    currentMaLoNhap: "IDLSXV-20261216-609",
    wasAutoNote: true,
    wasAutoQty: true,
    defaultMaLoNhap: "LO-261219-I-01",
    maVT: "VAI-01",
    mauSac: "TRẮNG",
    loNhuomList: SAMPLE_LOS,
  });

  assert.equal(fromBatch.selectedLoId, NGUON_VAI_TON_KHO_VALUE);
  assert.equal(fromBatch.soLuong, 0);
  assert.equal(fromBatch.maLoNhap, "");
  assert.equal(fromBatch.isAutoQty, false);
  assert.match(fromBatch.ghiChu, /Vải tồn kho|vải tồn kho/i);

  // 2. User already typed custom qty (150kg) then selects Vai ton kho: preserves 150kg
  const withTypedQty = resolveVaiNhapSourceChange({
    nextSourceId: NGUON_VAI_TON_KHO_VALUE,
    prevSourceId: "",
    currentSoLuong: 150,
    currentGhiChu: "",
    currentMaLoNhap: "LO-261219-I-01",
    wasAutoNote: false,
    wasAutoQty: false,
    defaultMaLoNhap: "LO-261219-I-01",
    maVT: "VAI-01",
    mauSac: "TRẮNG",
    loNhuomList: SAMPLE_LOS,
  });

  assert.equal(withTypedQty.soLuong, 150);
  assert.equal(withTypedQty.isAutoQty, false);
});

test("selecting dye batch still auto-fills batch kg and switching back updates cleanly", () => {
  const toBatch = resolveVaiNhapSourceChange({
    nextSourceId: "IDLSXV-20261216-609",
    prevSourceId: NGUON_VAI_TON_KHO_VALUE,
    currentSoLuong: 150,
    currentGhiChu: "Nhập vải tồn kho vào kho vải thành phẩm (VAI-01 (TRẮNG))",
    currentMaLoNhap: "",
    wasAutoNote: true,
    wasAutoQty: false,
    defaultMaLoNhap: "LO-261219-I-01",
    maVT: "VAI-01",
    mauSac: "TRẮNG",
    loNhuomList: SAMPLE_LOS,
  });

  assert.equal(toBatch.soLuong, 425);
  assert.equal(toBatch.maLoNhap, "IDLSXV-20261216-609");
  assert.equal(toBatch.isAutoQty, true);
  assert.match(toBatch.ghiChu, /IDLSXV-20261216-609/);
});

test("buildVaiNhapSubmissionMeta formats Vai ton kho source, total cost, and projected stock accurately", () => {
  const res = buildVaiNhapSubmissionMeta({
    mode: "lo",
    selectedLoId: NGUON_VAI_TON_KHO_VALUE,
    maLoNhap: "",
    nccLabel: "",
    ghiChu: "",
    soLuong: 85.5,
    donGia: 76471,
    tonKhoHienTai: 139.04,
  });

  assert.equal(res.nguonNhapFinal, "Vải tồn kho");
  assert.match(res.ghiChuClean, /\[Nguồn: Vải tồn kho\]/);
  assert.equal(res.thanhTienNhap, Math.round(85.5 * 76471));
  assert.equal(res.tonKhoSauNhap, 224.54);
});

test("resolveVaiTonKhoUnitPrice prioritizes live Kho Vai Thanh Pham unit price over stale localStorage map", () => {
  assert.equal(
    resolveVaiTonKhoUnitPrice({
      vtDonGia: 76471,
      cachedMapDonGia: 74000,
      fallbackQuyDoi: 74000,
    }),
    76471
  );
  assert.equal(
    resolveVaiTonKhoUnitPrice({
      vtDonGia: 0,
      cachedMapDonGia: 75000,
      fallbackQuyDoi: 74000,
    }),
    75000
  );
  assert.equal(
    resolveVaiTonKhoUnitPrice({
      vtDonGia: 7474040, // corrupt legacy value > 250k
      cachedMapDonGia: 0,
      fallbackQuyDoi: 74000,
    }),
    74000
  );
});

test("buildPreImportLedger tracks multiple pre-imports, partial/full returns to exact entries & FIFO, and prevents over-return", () => {
  const tx1 = {
    id: "GD-1",
    ngay: "2026-12-20",
    loai: "NHAP",
    loaiKho: "vai",
    maVT: "VAI-01",
    tenVT: "TRẮNG",
    soLuong: 120,
    donGia: 68000,
    nguonNhap: PRE_IMPORT_SOURCE,
    nguoiThucHien: "Anh Cường",
    ghiChu: formatPreImportNote({
      entryId: "NT-A1",
      lenhRef: "LC-2026-0435",
      note: "Ứng trước cắt áo trắng",
    }),
  };
  const tx2 = {
    id: "GD-2",
    ngay: "2026-12-23",
    loai: "NHAP",
    loaiKho: "vai",
    maVT: "VAI-01",
    tenVT: "TRẮNG",
    soLuong: 200,
    donGia: 68000,
    nguonNhap: PRE_IMPORT_SOURCE,
    nguoiThucHien: "Anh Cường",
    ghiChu: formatPreImportNote({
      entryId: "NT-B2",
      lenhRef: "LC-2026-0439",
      note: "Ứng thêm chờ nhuộm",
    }),
  };
  const txReturnPartial = {
    id: "GD-3",
    ngay: "2026-12-26",
    loai: "XUAT",
    loaiKho: "vai",
    maVT: "VAI-01",
    tenVT: "TRẮNG",
    soLuong: 150,
    donGia: 68000,
    nguonNhap: PRE_IMPORT_RETURN_SOURCE,
    nguoiThucHien: "Anh Cường",
    ghiChu: formatPreImportReturnNote({
      targetEntryId: "NT-B2",
      returnedToLoId: "IDLSXV-999",
      note: "Trả lô nhuộm về",
    }),
  };

  const ledger = buildPreImportLedger([tx1, tx2, txReturnPartial]);
  assert.equal(ledger.totalEntries, 2);
  assert.equal(ledger.totalOpenEntries, 2);
  assert.equal(ledger.totalOpenKg, 170);
  assert.equal(ledger.openSummaryByMaVT["VAI-01"]?.totalOpenKg, 170);
  assert.equal(ledger.openSummaryByMaVT["VAI-01"]?.openCount, 2);

  const entryB2 = ledger.entries.find((e) => e.entryId === "NT-B2")!;
  assert.equal(entryB2.daTraKg, 150);
  assert.equal(entryB2.conLaiKg, 50);
  assert.equal(entryB2.trangThai, "TRA_MOT_PHAN");
  assert.equal(entryB2.traLaiLogs[0]?.loId, "IDLSXV-999");

  const entryA1 = ledger.entries.find((e) => e.entryId === "NT-A1")!;
  assert.equal(entryA1.conLaiKg, 120);
  assert.equal(entryA1.lenhRef, "LC-2026-0435");
  assert.equal(entryA1.trangThai, "CHUA_TRA");

  const openList = getOpenPreImportsForSku(ledger.entries, "VAI-01");
  const fifoPlan = planPreImportReturnAllocations({
    openEntries: openList,
    maVT: "VAI-01",
    returnKg: 140,
  });
  assert.equal(fifoPlan.ok, true);
  assert.deepEqual(
    fifoPlan.allocations.map((a) => ({ entryId: a.entryId, kg: a.kg })),
    [
      { entryId: "NT-A1", kg: 120 },
      { entryId: "NT-B2", kg: 20 },
    ]
  );

  const overPlan = planPreImportReturnAllocations({
    openEntries: openList,
    maVT: "VAI-01",
    returnKg: 80,
    targetEntryId: "NT-B2",
  });
  assert.equal(overPlan.ok, false);
});
