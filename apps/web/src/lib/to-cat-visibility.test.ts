import test from "node:test";
import assert from "node:assert/strict";
import {
  isLenhCatVisibleInToCat,
  shouldConfirmForwardToToCat,
} from "./to-cat-visibility";

test("isLenhCatVisibleInToCat hides Nhap & DaTao and only shows ChuyenTiep/DangCat/HoanThanh", () => {
  assert.equal(isLenhCatVisibleInToCat({ trangThai: "Nhap" }), false);
  assert.equal(isLenhCatVisibleInToCat({ trangThai: "DaTao" }), false);
  assert.equal(isLenhCatVisibleInToCat({ trangThai: undefined }), false);

  assert.equal(isLenhCatVisibleInToCat({ trangThai: "ChuyenTiep" }), true);
  assert.equal(isLenhCatVisibleInToCat({ trangThai: "DangCat" }), true);
  assert.equal(isLenhCatVisibleInToCat({ trangThai: "HoanThanh" }), true);

  assert.equal(
    isLenhCatVisibleInToCat({ trangThai: "ChuyenTiep", daAn: true }),
    false
  );
});

test("shouldConfirmForwardToToCat prompts only when transitioning into ChuyenTiep", () => {
  assert.equal(shouldConfirmForwardToToCat("ChuyenTiep", "Nhap"), true);
  assert.equal(shouldConfirmForwardToToCat("ChuyenTiep", "DaTao"), true);
  assert.equal(shouldConfirmForwardToToCat("ChuyenTiep", undefined), true);

  assert.equal(shouldConfirmForwardToToCat("ChuyenTiep", "ChuyenTiep"), false);
  assert.equal(shouldConfirmForwardToToCat("DaTao", "Nhap"), false);
  assert.equal(shouldConfirmForwardToToCat("Nhap", "Nhap"), false);
});
