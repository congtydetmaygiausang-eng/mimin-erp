import test from "node:test";
import assert from "node:assert/strict";
import {
  computeAccessoryDeductionPlan,
  shouldDeductAccessoryStockOnSave,
  tinhPhuLieuCanTheoMaPL,
} from "./kho-phu-lieu-deduct";

test("tinhPhuLieuCanTheoMaPL aggregates canonical SKUs, ignores PL-MOI and ignores quan when not Bo", () => {
  const kho = [
    { maVT: "PL-110" },
    { maVT: "PL-114" },
    { maVT: "BO-01" },
  ];
  const rows = [
    { maPL: "pl-110", soLuong: 300, apDungCho: "quan" as const },
    { maPL: "PL-114", soLuong: 200, apDungCho: "chung" as const },
    { maPL: "PL-114", soLuong: 100, apDungCho: "chung" as const },
    { maPL: "BO-01", soLuong: 300, apDungCho: "ao" as const },
    { maPL: "PL-MOI-123456", soLuong: 300, apDungCho: "ao" as const },
    { maPL: "", soLuong: 50, apDungCho: "ao" as const },
  ];

  // Hang Bo: keeps quan + ao + chung, merges duplicate PL-114, drops PL-MOI & empty maPL
  assert.deepEqual(tinhPhuLieuCanTheoMaPL(rows, true, kho), {
    "PL-110": 300,
    "PL-114": 300,
    "BO-01": 300,
  });

  // Hang Ao: drops quan rows completely
  assert.deepEqual(tinhPhuLieuCanTheoMaPL(rows, false, kho), {
    "PL-114": 300,
    "BO-01": 300,
  });
});

test("computeAccessoryDeductionPlan handles initial deduction, idempotent re-save, quantity edits, refunds, and partial restocks", () => {
  // 1. Initial deduction when creating Lenh Cat (need 750 PL-110, 500 PL-114)
  const step1 = computeAccessoryDeductionPlan(
    { "PL-110": 750, "PL-114": 500 },
    {},
    { "PL-110": 1000, "PL-114": 1200 }
  );
  assert.deepEqual(step1.nextPhuLieuDaTru, { "PL-110": 750, "PL-114": 500 });
  assert.equal(step1.updates.length, 2);
  assert.equal(step1.updates[0]?.tonMoi, 250);
  assert.equal(step1.updates[1]?.tonMoi, 700);

  // 2. Re-saving same order (e.g. DaTao -> ChuyenTiep) produces zero updates (no double deduction)
  const step2 = computeAccessoryDeductionPlan(
    { "PL-110": 750, "PL-114": 500 },
    step1.nextPhuLieuDaTru,
    { "PL-110": 250, "PL-114": 700 }
  );
  assert.equal(step2.updates.length, 0);
  assert.deepEqual(step2.nextPhuLieuDaTru, { "PL-110": 750, "PL-114": 500 });

  // 3. Editing order: increase PL-110 (750 -> 900) and remove PL-114 (500 -> 0 refund!)
  const step3 = computeAccessoryDeductionPlan(
    { "PL-110": 900 },
    step2.nextPhuLieuDaTru,
    { "PL-110": 250, "PL-114": 700 }
  );
  const u110 = step3.updates.find((u) => u.sku === "PL-110")!;
  const u114 = step3.updates.find((u) => u.sku === "PL-114")!;
  assert.equal(u110.thayDoi, 150);
  assert.equal(u110.tonMoi, 100);
  assert.equal(u114.thayDoi, -500);
  assert.equal(u114.tonMoi, 1200);
  assert.deepEqual(step3.nextPhuLieuDaTru, { "PL-110": 900 });

  // 4. Insufficient stock: need 750, stock only has 200 -> deducts 200 & tracks 200, then restock finishes remaining 550
  const partial = computeAccessoryDeductionPlan(
    { DAYKEO: 750 },
    {},
    { DAYKEO: 200 }
  );
  assert.equal(partial.updates[0]?.thayDoi, 200);
  assert.equal(partial.updates[0]?.tonMoi, 0);
  assert.equal(partial.updates[0]?.thieu, 550);
  assert.deepEqual(partial.nextPhuLieuDaTru, { DAYKEO: 200 });

  // After restocking 600 DAYKEO, saving again deducts only missing 550
  const finish = computeAccessoryDeductionPlan(
    { DAYKEO: 750 },
    partial.nextPhuLieuDaTru,
    { DAYKEO: 600 }
  );
  assert.equal(finish.updates[0]?.thayDoi, 550);
  assert.equal(finish.updates[0]?.tonMoi, 50);
  assert.equal(finish.updates[0]?.thieu, 0);
  assert.deepEqual(finish.nextPhuLieuDaTru, { DAYKEO: 750 });
});

test("computeAccessoryDeductionPlan reports missingInKho cleanly without poisoning phuLieuDaTru", () => {
  const plan = computeAccessoryDeductionPlan(
    { PHANTOM: 100 },
    {},
    { PHANTOM: undefined }
  );
  assert.equal(plan.updates[0]?.missingInKho, true);
  assert.equal(plan.updates[0]?.thieu, 100);
  assert.equal(plan.nextPhuLieuDaTru["PHANTOM"], undefined);
});

test("shouldDeductAccessoryStockOnSave protects drafts and untouched legacy orders", () => {
  assert.equal(shouldDeductAccessoryStockOnSave({ status: "Nhap" }), false);
  assert.equal(shouldDeductAccessoryStockOnSave({ status: "DaTao" }), true);
  assert.equal(shouldDeductAccessoryStockOnSave({ status: "ChuyenTiep" }), true);
  assert.equal(
    shouldDeductAccessoryStockOnSave({ status: "DaTao", editingTrangThai: "Nhap" }),
    true
  );
  assert.equal(
    shouldDeductAccessoryStockOnSave({ status: "ChuyenTiep", editingTrangThai: "DaTao" }),
    true
  );
  assert.equal(
    shouldDeductAccessoryStockOnSave({ status: "ChuyenTiep", editingTrangThai: "HoanThanh" }),
    false
  );
  assert.equal(
    shouldDeductAccessoryStockOnSave({
      status: "ChuyenTiep",
      editingTrangThai: "ChuyenTiep",
      editingPhuLieuDaTru: { "PL-110": 500 },
    }),
    true
  );
});

test("tinhPhuLieuCanTheoMaPL resolves PL-MOI aliases, BOCO-AUTO, name matches, and auto Bo from dsMau for AoTru/BoTru while skipping Bo for CoTron", () => {
  const kho = [
    { maVT: "PL-110", tenVT: "Dây thun quần", loai: "Phụ liệu khác", tonKho: 1000 },
    { maVT: "PL-114", tenVT: "Thẻ bài Polo Mimin", loai: "Thẻ bài", tonKho: 1000 },
    { maVT: "PL-117", tenVT: "Thẻ bài ManPJ", loai: "Thẻ bài", tonKho: 1000 },
    { maVT: "BAOBI_GIAY", tenVT: "Bao bì + Giấy", loai: "Bao bì", tonKho: 1000 },
    { maVT: "BO-01", tenVT: "Bo Cổ Trơn - ĐEN CM", loai: "Bo cổ", mauSac: "Đen", tonKho: 500 },
    { maVT: "BO-02", tenVT: "Bo Cổ Trơn - TRẮNG", loai: "Bo cổ", mauSac: "Trắng", tonKho: 500 },
  ];

  // 1. Dynamic PL-MOI-*-ALIAS + BOCO-AUTO-* resolves cleanly to warehouse SKUs
  const resolvedBoTru = tinhPhuLieuCanTheoMaPL(
    [
      { maPL: "PL-MOI-1796293672334-THUNQUAN", tenPL: "THUNQUAN", soLuong: 300, apDungCho: "quan" },
      { maPL: "PL-MOI-1796293672334-THEBAI", tenPL: "THEBAI", soLuong: 300, apDungCho: "chung" },
      { maPL: "PL-MOI-1796293672334-BAOBI_GIAY", tenPL: "BAOBI_GIAY", soLuong: 300, apDungCho: "chung" },
      { maPL: "BOCO-AUTO-0", tenPL: "Bo cổ - ĐEN CM", soLuong: 150, apDungCho: "ao" },
      { maPL: "BOCO-AUTO-1", tenPL: "Bo cổ - TRẮNG", soLuong: 150, apDungCho: "ao" },
    ],
    true,
    kho,
    { loaiSP: "BoTru", tenSP: "Bộ trụ phối vai", maSP: "M35" }
  );
  assert.deepEqual(resolvedBoTru, {
    "PL-110": 300,
    "PL-114": 300,
    "BAOBI_GIAY": 300,
    "BO-01": 150,
    "BO-02": 150,
  });

  // 2. AoTru without explicit Bo in dsPhuLieu still auto-matches Bo cổ per dsMau color
  const autoBoAoTru = tinhPhuLieuCanTheoMaPL(
    [{ maPL: "PL-MOI-999-THEBAI", tenPL: "Thẻ bài ManPJ", soLuong: 400, apDungCho: "chung" }],
    false,
    kho,
    {
      loaiSP: "AoTru",
      tenSP: "Áo trụ ManPJ",
      maSP: "TINA-01",
      thuongHieu: "ManPJ",
      dsMau: [
        { ten: "Đen", slDuKien: 250 },
        { ten: "Trắng", slDuKien: 150 },
      ],
    }
  );
  assert.deepEqual(autoBoAoTru, {
    "PL-117": 400,
    "BO-01": 250,
    "BO-02": 150,
  });

  // 3. BoCoTron ignores Bo cổ rows even if present in dsPhuLieu
  const boTron = tinhPhuLieuCanTheoMaPL(
    [
      { maPL: "PL-110", tenPL: "Dây thun quần", soLuong: 300, apDungCho: "quan" },
      { maPL: "BO-01", tenPL: "Bo Cổ Trơn - ĐEN CM", soLuong: 300, apDungCho: "ao" },
    ],
    true,
    kho,
    { loaiSP: "BoCoTron", tenSP: "Bộ tròn trơn", maSP: "M10", dsMau: [{ ten: "Đen", slDuKien: 300 }] }
  );
  assert.deepEqual(boTron, { "PL-110": 300 });
});
