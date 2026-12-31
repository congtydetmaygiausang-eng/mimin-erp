import test from "node:test";
import assert from "node:assert/strict";
import {
  buildDefaultGiaCongForModal,
  cloneGiaCongStages,
  ensureCompleteMauCongDoan,
  evaluateStageTemplateSync,
  moveStageImmutable,
  removeStageAtIndexImmutable,
  resolveMauCongDoanForLoaiSP,
  resolveMauCongDoanIdForLoaiSP,
  shouldAutoApplyMauCongDoanForLoaiSP,
  sortStagesByStandardOrder,
  STANDARD_MAU_CONG_DOAN,
  summarizeMauCongDoan,
  type StandardMauCongDoanItem,
} from "./mau-cong-doan-defaults";

test("STANDARD_MAU_CONG_DOAN defines complete ordered stages & workshops for all 4 product types", () => {
  const byId = new Map(STANDARD_MAU_CONG_DOAN.map((item) => [item.id, item]));
  assert.deepEqual([...byId.keys()], ["MCD-AO-TRON", "MCD-AO-TRU", "MCD-BO-TRON", "MCD-BO-TRU"]);

  assert.deepEqual(
    byId.get("MCD-AO-TRON")!.giaCong.map((s) => s.id),
    ["cat", "in_theu", "may_ao", "qc", "ui", "dong_goi", "nhap_kho"]
  );
  assert.deepEqual(
    byId.get("MCD-AO-TRU")!.giaCong.map((s) => s.id),
    ["cat", "in_theu", "may_ao", "qc", "khuy_nut", "ui", "dong_goi", "nhap_kho"]
  );
  assert.deepEqual(
    byId.get("MCD-BO-TRON")!.giaCong.map((s) => s.id),
    ["cat", "in_theu", "may_ao", "may_quan", "qc", "ui", "dong_goi", "nhap_kho"]
  );
  assert.deepEqual(
    byId.get("MCD-BO-TRU")!.giaCong.map((s) => s.id),
    ["cat", "in_theu", "may_ao", "may_quan", "qc", "khuy_nut", "ui", "dong_goi", "nhap_kho"]
  );

  for (const tpl of STANDARD_MAU_CONG_DOAN) {
    assert.ok(tpl.giaCong.every((s) => s.nguoiMa.trim().length > 0 && s.nguoiTen.trim().length > 0));
    assert.equal(tpl.giaCong.find((s) => s.id === "nhap_kho")?.donGia, 500);
  }
  assert.equal(byId.get("MCD-AO-TRON")!.giaCong[0].catChiTiet?.epKeo, "khong_can");
  assert.equal(byId.get("MCD-AO-TRU")!.giaCong[0].catChiTiet?.epKeo, "cho_lam");
});

test("ensureCompleteMauCongDoan restores empty/missing templates, upgrades incomplete stages, and preserves custom user edits", () => {
  // 1. Empty array -> restores all 4 standard templates cleanly
  const fromEmpty = ensureCompleteMauCongDoan([]);
  assert.equal(fromEmpty.items.length, 4);
  assert.equal(fromEmpty.upsertedStandardItems.length, 4);

  // 2. Partial + edited custom price + extra custom template
  const partialList: StandardMauCongDoanItem[] = [
    {
      id: "MCD-BO-TRU",
      ten: "Bộ trụ VIP",
      giaCong: [
        { id: "cat", loaiNguoi: "noi_bo", tenCongDoan: "Cắt bộ", nguoiMa: "XUONG_NHA", nguoiTen: "Xưởng nhà", donGia: 2300, soLuong: 0, thanhTien: 0, daThanhToan: 0, conLai: 0, trangThaiTT: "chua_tra" },
        { id: "in_theu", loaiNguoi: "xuong_ngoai", tenCongDoan: "In/Thêu", nguoiMa: "GC-IN-006", nguoiTen: "Xưởng thêu anh Vui", donGia: 2000, soLuong: 0, thanhTien: 0, daThanhToan: 0, conLai: 0, trangThaiTT: "chua_tra" },
        { id: "may_ao", loaiNguoi: "xuong_ngoai", tenCongDoan: "May áo", nguoiMa: "GC-TRU-005", nguoiTen: "Xưởng may trụ anh Thông", donGia: 16500, soLuong: 0, thanhTien: 0, daThanhToan: 0, conLai: 0, trangThaiTT: "chua_tra" },
        { id: "may_quan", loaiNguoi: "xuong_ngoai", tenCongDoan: "May quần", nguoiMa: "GC-QUAN-001", nguoiTen: "Xưởng may quần chị Dung", donGia: 10000, soLuong: 0, thanhTien: 0, daThanhToan: 0, conLai: 0, trangThaiTT: "chua_tra" },
        // Missing qc, khuy_nut, nhap_kho
        { id: "ui", loaiNguoi: "noi_bo", tenCongDoan: "Ủi", nguoiMa: "TO_UI", nguoiTen: "Tổ Ủi", donGia: 1500, soLuong: 0, thanhTien: 0, daThanhToan: 0, conLai: 0, trangThaiTT: "chua_tra" },
        { id: "dong_goi", loaiNguoi: "noi_bo", tenCongDoan: "Đóng gói", nguoiMa: "TO_DONG_GOI", nguoiTen: "Tổ Đóng Gói", donGia: 1200, soLuong: 0, thanhTien: 0, daThanhToan: 0, conLai: 0, trangThaiTT: "chua_tra" },
      ],
    },
    {
      id: "MCD-CUSTOM-1",
      ten: "Mẫu riêng trẻ em",
      giaCong: cloneGiaCongStages(STANDARD_MAU_CONG_DOAN[0].giaCong),
    },
  ];

  const reconciled = ensureCompleteMauCongDoan(partialList);
  assert.equal(reconciled.items.length, 5);
  const boTru = reconciled.items.find((m) => m.id === "MCD-BO-TRU")!;
  assert.equal(boTru.ten, "Bộ trụ VIP");
  assert.equal(boTru.giaCong.find((s) => s.id === "may_ao")?.donGia, 16500);
  assert.equal(boTru.giaCong.find((s) => s.id === "may_ao")?.nguoiMa, "GC-TRU-005");
  assert.deepEqual(
    boTru.giaCong.map((s) => s.id),
    ["cat", "in_theu", "may_ao", "may_quan", "qc", "khuy_nut", "ui", "dong_goi", "nhap_kho"]
  );
  assert.ok(reconciled.items.some((m) => m.id === "MCD-CUSTOM-1"));

  // 3. Respects explicit user deletion
  const withDeleted = ensureCompleteMauCongDoan(reconciled.items, ["MCD-AO-TRON"]);
  assert.equal(withDeleted.items.some((m) => m.id === "MCD-AO-TRON"), false);
  assert.equal(withDeleted.items.length, 4);

  // 4. Setting nhap_kho donGia = 0 MUST be preserved across F5/reconcile (never reset to 500)
  const boTruZeroNhapKho: StandardMauCongDoanItem = {
    ...boTru,
    giaCong: boTru.giaCong.map((s) => (s.id === "nhap_kho" ? { ...s, donGia: 0 } : s)),
  };
  const afterZero = ensureCompleteMauCongDoan([boTruZeroNhapKho]);
  const reloadedBoTru = afterZero.items.find((m) => m.id === "MCD-BO-TRU")!;
  assert.equal(reloadedBoTru.giaCong.find((s) => s.id === "nhap_kho")?.donGia, 0);

  // 5. Customized standard template preserves user stage deletion & custom order
  const boTruNoNhapKho: StandardMauCongDoanItem = {
    ...boTru,
    giaCong: boTru.giaCong.filter((s) => s.id !== "nhap_kho").reverse(),
  };
  const afterCustomized = ensureCompleteMauCongDoan([boTruNoNhapKho], [], ["MCD-BO-TRU"]);
  const customBoTru = afterCustomized.items.find((m) => m.id === "MCD-BO-TRU")!;
  assert.equal(customBoTru.giaCong.some((s) => s.id === "nhap_kho"), false);
  assert.equal(customBoTru.giaCong[0].id, "dong_goi");
});

test("resolveMauCongDoanIdForLoaiSP & buildDefaultGiaCongForModal map and clone immutably", () => {
  assert.equal(resolveMauCongDoanIdForLoaiSP("AoCoTron"), "MCD-AO-TRON");
  assert.equal(resolveMauCongDoanIdForLoaiSP("AoTru"), "MCD-AO-TRU");
  assert.equal(resolveMauCongDoanIdForLoaiSP("AoPolo"), "MCD-AO-TRU");
  assert.equal(resolveMauCongDoanIdForLoaiSP("BoCoTron"), "MCD-BO-TRON");
  assert.equal(resolveMauCongDoanIdForLoaiSP("BoTru"), "MCD-BO-TRU");
  assert.equal(resolveMauCongDoanIdForLoaiSP("Quan"), "MCD-QUAN");

  const quanStages = buildDefaultGiaCongForModal("Quan");
  assert.deepEqual(
    quanStages.map((s) => s.id),
    ["cat", "in_theu", "may_quan", "qc", "ui", "dong_goi", "nhap_kho"]
  );
  assert.equal(quanStages.some((s) => s.id === "may_ao"), false);

  const cloned = buildDefaultGiaCongForModal("BoCoTron");
  cloned[0].donGia = 99999;
  assert.equal(
    STANDARD_MAU_CONG_DOAN.find((m) => m.id === "MCD-BO-TRON")!.giaCong[0].donGia,
    2300
  );
});

test("summarizeMauCongDoan splits internal vs outsource costs accurately", () => {
  const boTru = STANDARD_MAU_CONG_DOAN.find((m) => m.id === "MCD-BO-TRU")!;
  const summary = summarizeMauCongDoan(boTru.giaCong);
  assert.equal(summary.totalStages, 9);
  assert.equal(summary.noiBoCount, 6);
  assert.equal(summary.ngoaiCount, 3);
  assert.equal(summary.noiBoDonGia, 6750);
  assert.equal(summary.ngoaiDonGia, 26000);
  assert.equal(summary.totalDonGia, 32750);
});

test("removeStageAtIndexImmutable, moveStageImmutable, and sortStagesByStandardOrder operate immutably", () => {
  const original = buildDefaultGiaCongForModal("AoCoTron");
  const removed = removeStageAtIndexImmutable(original, 1);
  assert.equal(original.length, 7);
  assert.equal(removed.length, 6);
  assert.equal(removed.some((s) => s.id === "in_theu"), false);

  // Out-of-bounds index safely returns shallow copy
  assert.equal(removeStageAtIndexImmutable(original, -1).length, 7);
  assert.equal(removeStageAtIndexImmutable(original, 99).length, 7);

  // Move up/down
  const swapped = moveStageImmutable(original, 1, "up");
  assert.equal(swapped[0].id, "in_theu");
  assert.equal(swapped[1].id, "cat");
  assert.equal(original[0].id, "cat");

  // Re-sort shuffled stages by 10-step order
  const reversed = [...original].reverse();
  const sorted = sortStagesByStandardOrder(reversed);
  assert.deepEqual(
    sorted.map((s) => s.id),
    ["cat", "in_theu", "may_ao", "qc", "ui", "dong_goi", "nhap_kho"]
  );
});

test("resolveMauCongDoanForLoaiSP matches AoTru from dsMauCongDoan verbatim without overwriting saved prices/workshops", () => {
  const configuredAoTru = cloneGiaCongStages(
    STANDARD_MAU_CONG_DOAN.find((m) => m.id === "MCD-AO-TRU")!.giaCong
  );
  // Customize configured template (e.g. 21.250đ total)
  const mayAo = configuredAoTru.find((s) => s.id === "may_ao")!;
  mayAo.nguoiMa = "GC-TRU-006";
  mayAo.nguoiTen = "Xưởng may trụ cô Cúc";
  mayAo.donGia = 15000;

  const customList: StandardMauCongDoanItem[] = [
    ...STANDARD_MAU_CONG_DOAN.filter((m) => m.id !== "MCD-AO-TRU"),
    { id: "MCD-AO-TRU", ten: "Áo trụ", giaCong: configuredAoTru },
  ];

  const resolvedAoTru = resolveMauCongDoanForLoaiSP(customList, "AoTru");
  assert.ok(resolvedAoTru);
  assert.equal(resolvedAoTru!.id, "MCD-AO-TRU");
  assert.equal(resolvedAoTru!.giaCong.find((s) => s.id === "may_ao")?.nguoiMa, "GC-TRU-006");
  assert.equal(resolvedAoTru!.giaCong.find((s) => s.id === "may_ao")?.donGia, 15000);
  assert.equal(summarizeMauCongDoan(resolvedAoTru!.giaCong).totalDonGia, 21250);

  // Returned stages must be cloned immutably
  resolvedAoTru!.giaCong[0].donGia = 99999;
  assert.equal(customList.find((m) => m.id === "MCD-AO-TRU")!.giaCong[0].donGia, 1400);

  // AoPolo shares AoTru template; custom ID named "Áo trụ" matches via normalized name fallback
  const byNameOnly: StandardMauCongDoanItem[] = [
    { id: "cd_custom_aotru", ten: "Áo trụ", giaCong: configuredAoTru },
  ];
  assert.equal(resolveMauCongDoanForLoaiSP(byNameOnly, "AoPolo")?.id, "cd_custom_aotru");

  // Quan resolves cleanly to MCD-QUAN (May quần, no May áo) without polluting STANDARD_MAU_CONG_DOAN
  const resolvedQuan = resolveMauCongDoanForLoaiSP(customList, "Quan");
  assert.ok(resolvedQuan);
  assert.equal(resolvedQuan!.id, "MCD-QUAN");
  assert.equal(resolvedQuan!.giaCong.some((s) => s.id === "may_quan"), true);
  assert.equal(resolvedQuan!.giaCong.some((s) => s.id === "may_ao"), false);

  // PhuKien does not force BoTru or AoTru template
  assert.equal(resolveMauCongDoanForLoaiSP(customList, "PhuKien"), null);
});

test("shouldAutoApplyMauCongDoanForLoaiSP applies on loaiSP change and drafts while protecting active orders", () => {
  // New order initial open with empty stages -> auto-apply
  assert.equal(
    shouldAutoApplyMauCongDoanForLoaiSP({
      isOpen: true,
      isEditing: false,
      draftLoaded: true,
      editLoaded: false,
      isLoaiSPChanged: false,
      isAutoAppliedSynced: false,
      currentMauCongDoan: "",
      currentPhanCongLength: 0,
      userEditedPhanCong: false,
    }),
    true
  );

  // New order after user manually edited stages (same loaiSP) -> do NOT overwrite
  assert.equal(
    shouldAutoApplyMauCongDoanForLoaiSP({
      isOpen: true,
      isEditing: false,
      draftLoaded: true,
      editLoaded: false,
      isLoaiSPChanged: false,
      isAutoAppliedSynced: false,
      currentMauCongDoan: "MCD-BO-TRU",
      currentPhanCongLength: 9,
      userEditedPhanCong: true,
    }),
    false
  );

  // User switches loaiSP (e.g. BoTru -> AoTru) -> ALWAYS switch template cleanly
  assert.equal(
    shouldAutoApplyMauCongDoanForLoaiSP({
      isOpen: true,
      isEditing: false,
      draftLoaded: true,
      editLoaded: false,
      isLoaiSPChanged: true,
      isAutoAppliedSynced: false,
      currentMauCongDoan: "MCD-BO-TRU",
      currentPhanCongLength: 9,
      userEditedPhanCong: true,
    }),
    true
  );

  // Active / non-draft order ("DaTao", "DangLam") -> NEVER auto-overwrite even if loaiSP changes
  assert.equal(
    shouldAutoApplyMauCongDoanForLoaiSP({
      isOpen: true,
      isEditing: true,
      draftLoaded: false,
      editLoaded: true,
      trangThai: "DaTao",
      isLoaiSPChanged: true,
      isAutoAppliedSynced: false,
      currentMauCongDoan: "MCD-BO-TRU",
      currentPhanCongLength: 9,
      userEditedPhanCong: false,
    }),
    false
  );

  // Draft order ("Nhap") preserves existing saved stages on initial open, updates when loaiSP changes
  assert.equal(
    shouldAutoApplyMauCongDoanForLoaiSP({
      isOpen: true,
      isEditing: true,
      draftLoaded: false,
      editLoaded: true,
      trangThai: "Nhap",
      isLoaiSPChanged: false,
      isAutoAppliedSynced: false,
      currentMauCongDoan: "MCD-AO-TRU",
      currentPhanCongLength: 8,
      userEditedPhanCong: true,
    }),
    false
  );
  assert.equal(
    shouldAutoApplyMauCongDoanForLoaiSP({
      isOpen: true,
      isEditing: true,
      draftLoaded: false,
      editLoaded: true,
      trangThai: "Nhap",
      isLoaiSPChanged: true,
      isAutoAppliedSynced: false,
      currentMauCongDoan: "MCD-BO-TRU",
      currentPhanCongLength: 9,
      userEditedPhanCong: true,
    }),
    true
  );
});

test("evaluateStageTemplateSync preserves saved AoTru stages across default BoTru -> AoTru edit hydration", () => {
  // Render 1: modal opens with default loaiSP="BoTru" while editing.loaiSP="AoTru" has just loaded
  const render1 = evaluateStageTemplateSync({
    isOpen: true,
    isEditing: true,
    draftLoaded: false,
    editLoaded: true,
    editingLoaiSP: "AoTru",
    currentLoaiSP: "BoTru",
    prevTrackedLoaiSP: null,
    trangThai: "Nhap",
    isAutoAppliedSynced: false,
    currentMauCongDoan: "MCD-AO-TRU",
    currentPhanCongLength: 8,
    userEditedPhanCong: true,
  });
  assert.equal(render1.waitingForHydration, true);
  assert.equal(render1.shouldApply, false);
  assert.equal(render1.nextTrackedLoaiSP, null);

  // Render 2: React commits loaiSP="AoTru" -> must NOT treat transition as user loaiSP change
  const render2 = evaluateStageTemplateSync({
    isOpen: true,
    isEditing: true,
    draftLoaded: false,
    editLoaded: true,
    editingLoaiSP: "AoTru",
    currentLoaiSP: "AoTru",
    prevTrackedLoaiSP: render1.nextTrackedLoaiSP,
    trangThai: "Nhap",
    isAutoAppliedSynced: false,
    currentMauCongDoan: "MCD-AO-TRU",
    currentPhanCongLength: 8,
    userEditedPhanCong: true,
  });
  assert.equal(render2.waitingForHydration, false);
  assert.equal(render2.isLoaiSPChanged, false);
  assert.equal(render2.shouldApply, false);
  assert.equal(render2.nextTrackedLoaiSP, "AoTru");

  // Render 3: user actually changes product type dropdown from AoTru to BoTru -> re-applies template
  const render3 = evaluateStageTemplateSync({
    isOpen: true,
    isEditing: true,
    draftLoaded: false,
    editLoaded: true,
    editingLoaiSP: "AoTru",
    currentLoaiSP: "BoTru",
    prevTrackedLoaiSP: render2.nextTrackedLoaiSP,
    trangThai: "Nhap",
    isAutoAppliedSynced: false,
    currentMauCongDoan: "MCD-AO-TRU",
    currentPhanCongLength: 8,
    userEditedPhanCong: true,
  });
  assert.equal(render3.waitingForHydration, false);
  assert.equal(render3.isLoaiSPChanged, true);
  assert.equal(render3.shouldApply, true);
  assert.equal(render3.nextTrackedLoaiSP, "BoTru");
});
