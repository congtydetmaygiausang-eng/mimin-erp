import test from "node:test";
import assert from "node:assert/strict";
import { isInternalTeamCode, shouldSyncPhanCongToLedger } from "./phan-cong-filter";

test("isInternalTeamCode identifies synthetic internal workshop/team codes", () => {
  for (const code of [
    "XUONG_NHA",
    "xuong-nha",
    "TO_CAT",
    "TO_QC",
    "TO_KHUY_NUT",
    "TO_UI",
    "TO_DONG_GOI",
    "KHO_THANH_PHAM",
    "NV006",
    "THO-cat",
    "",
  ]) {
    assert.equal(isInternalTeamCode(code), true, `Expected ${code} to be internal team code`);
  }
});

test("isInternalTeamCode does not treat real employees or external partners as synthetic teams", () => {
  for (const code of ["NV01", "NV04", "NV-017", "GC-IN-002", "GC-TRU-002", "GC-ALL-01", "DT-001"]) {
    assert.equal(isInternalTeamCode(code), false, `Expected ${code} not to be synthetic team code`);
  }
});

test("shouldSyncPhanCongToLedger skips internal teams and keeps external partners & real employees", () => {
  assert.equal(shouldSyncPhanCongToLedger("XUONG_NHA", "Nhân viên nội bộ"), false);
  assert.equal(shouldSyncPhanCongToLedger("TO_KHUY_NUT", "Nhân viên nội bộ"), false);
  assert.equal(shouldSyncPhanCongToLedger("TO_DONG_GOI", "Nhân viên nội bộ"), false);
  assert.equal(shouldSyncPhanCongToLedger("TO_QC", "Nhân viên nội bộ"), false);
  assert.equal(shouldSyncPhanCongToLedger("TO_UI", "Nhân viên nội bộ"), false);
  assert.equal(shouldSyncPhanCongToLedger("KHO_THANH_PHAM", "Nhân viên nội bộ"), false);

  assert.equal(shouldSyncPhanCongToLedger("NV03", "Nhân viên nội bộ"), true);
  assert.equal(shouldSyncPhanCongToLedger("NV-012", "Nhân viên nội bộ"), true);
  assert.equal(shouldSyncPhanCongToLedger("GC-IN-002", "Đối tác gia công"), true);
  assert.equal(shouldSyncPhanCongToLedger("GC-ALL-01"), true);
});
