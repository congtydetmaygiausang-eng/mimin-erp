import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  isInternalConfigDocId,
  mergeSanLuongTargetMaps,
  parseSanLuongTargetInput,
} from "./san-luong-targets-utils";

describe("san-luong-targets", () => {
  it("parses valid integers and formatted thousands while rejecting invalid inputs", () => {
    assert.equal(parseSanLuongTargetInput("2500"), 2500);
    assert.equal(parseSanLuongTargetInput("2.500"), 2500);
    assert.equal(parseSanLuongTargetInput("2,500"), 2500);
    assert.equal(parseSanLuongTargetInput("0"), 0);
    assert.equal(parseSanLuongTargetInput(1800), 1800);

    assert.equal(parseSanLuongTargetInput(""), null);
    assert.equal(parseSanLuongTargetInput("-50"), null);
    assert.equal(parseSanLuongTargetInput("abc"), null);
  });

  it("merges defaults, local, and remote targets giving priority to remote values including 0", () => {
    const merged = mergeSanLuongTargetMaps(
      { "GC-TRU-001": 1500, "GC-TRON-001": 1200 },
      { "GC-TRU-001": 2000, "GC-TRON-006": 900 },
      { "GC-TRU-001": 3200, "GC-TRON-001": 0 }
    );

    assert.deepEqual(merged, {
      "GC-TRU-001": 3200,
      "GC-TRON-001": 0,
      "GC-TRON-006": 900,
    });
  });

  it("identifies internal Supabase JSON config doc IDs cleanly", () => {
    assert.equal(isInternalConfigDocId("__khsx_visibility_v1__"), true);
    assert.equal(isInternalConfigDocId("__lenh_cat_visibility_v1__"), true);
    assert.equal(isInternalConfigDocId("__san_luong_toi_thieu_gc_v1__"), true);
    assert.equal(isInternalConfigDocId("CHIPHÍCỐĐỊNH"), false);
    assert.equal(isInternalConfigDocId("THUN"), false);
  });
});
