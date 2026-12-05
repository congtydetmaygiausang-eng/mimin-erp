import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_CHI_PHI_CO_DINH_FALLBACK,
  matchMauChiPhiId,
  pickDefaultMauChiPhi,
  shouldAutoApplyDefaultChiPhi,
  sumChiPhiCoDinh,
} from "./mau-chi-phi-defaults";

test("pickDefaultMauChiPhi prioritizes CHI PHÍ CỐ ĐỊNH and CHI PHÍ VẬN HÀNH over other templates", () => {
  const templates = [
    { id: "cp-1", ten: "Khấu hao xưởng phụ", chiPhi: { "Khấu hao": 1200 } },
    { id: "cp-2", ten: "CHI PHÍ VẬN HÀNH", chiPhi: { "CHI PHÍ VẬN HÀNH": 4000 } },
    { id: "cp-3", ten: "CHI PHÍ CỐ ĐỊNH", chiPhi: { "CHI PHÍ VẬN HÀNH": 4000 } },
  ];

  const picked = pickDefaultMauChiPhi(templates);
  assert.equal(picked?.id, "cp-3");
  assert.deepEqual(picked?.chiPhi, { "CHI PHÍ VẬN HÀNH": 4000 });

  const onlyOp = [templates[0], templates[1]];
  assert.equal(pickDefaultMauChiPhi(onlyOp)?.id, "cp-2");

  const arbitrary = [{ id: "cp-x", ten: "Mẫu chung", chiPhi: { "Điện nước": 1500 } }];
  assert.equal(pickDefaultMauChiPhi(arbitrary)?.id, "cp-x");
  assert.equal(pickDefaultMauChiPhi([]), null);
});

test("matchMauChiPhiId restores saved ID or matches template content for existing orders", () => {
  const templates = [
    { id: "cp-fixed", ten: "CHI PHÍ CỐ ĐỊNH", chiPhi: { "CHI PHÍ VẬN HÀNH": 4000 } },
    { id: "cp-extra", ten: "Hàng xuất", chiPhi: { "Vận chuyển": 2000 } },
  ];

  assert.equal(
    matchMauChiPhiId(templates, { "CHI PHÍ VẬN HÀNH": 4000 }, "cp-fixed"),
    "cp-fixed"
  );
  // Matches by entry content even when savedMauChiPhiId was missing (legacy order)
  assert.equal(
    matchMauChiPhiId(templates, { "chi phi van hanh": 4000 }),
    "cp-fixed"
  );
  // Does not falsely match unrelated old accessory entries
  assert.equal(
    matchMauChiPhiId(templates, { DAYKEO: 1400, THUNQUAN: 1500 }),
    ""
  );
});

test("shouldAutoApplyDefaultChiPhi only auto-fills clean new orders or empty drafts without overriding user edits", () => {
  // Brand new order -> applies default
  assert.equal(
    shouldAutoApplyDefaultChiPhi({
      isOpen: true,
      isEditing: false,
      currentChiPhi: {},
      userEdited: false,
    }),
    true
  );

  // User cleared selector explicitly -> respects manual clear
  assert.equal(
    shouldAutoApplyDefaultChiPhi({
      isOpen: true,
      isEditing: false,
      currentChiPhi: {},
      userEdited: true,
    }),
    false
  );

  // Existing completed/forwarded order with empty fixed costs -> preserves history
  assert.equal(
    shouldAutoApplyDefaultChiPhi({
      isOpen: true,
      isEditing: true,
      trangThai: "ChuyenTiep",
      currentChiPhi: {},
      userEdited: false,
    }),
    false
  );

  // Draft with existing entries -> does not overwrite
  assert.equal(
    shouldAutoApplyDefaultChiPhi({
      isOpen: true,
      isEditing: true,
      trangThai: "Nhap",
      currentChiPhi: { DAYKEO: 1400 },
      userEdited: false,
    }),
    false
  );
});

test("sumChiPhiCoDinh totals arbitrary operating cost keys accurately", () => {
  assert.equal(sumChiPhiCoDinh(DEFAULT_CHI_PHI_CO_DINH_FALLBACK), 4000);
  assert.equal(sumChiPhiCoDinh({ "CHI PHÍ VẬN HÀNH": 4000, "Khấu hao": 500 }), 4500);
  assert.equal(sumChiPhiCoDinh({}), 0);
});
