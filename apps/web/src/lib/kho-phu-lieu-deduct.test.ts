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
