import test from "node:test";
import assert from "node:assert/strict";
import { type KhoAccessoryItem } from "./accessory-utils";
import {
  applyBrandPackagingToPhuLieu,
  applyLenhCatAccessoryDefaults,
  applyShirtPressingDefaults,
  buildDefaultBomFromInventory,
  buildLenhCatPhuLieuFromBom,
  calculateLenhCatCogsSummary,
  findBrandHangtagInKho,
  findBrandPackagingInKho,
  findBrandSizeLabelInKho,
  findUnassignedKhoItems,
  fromSupabaseBomRow,
  getScopeWarning,
  GROUP_BO_SKU,
  GROUP_NUT_SKU,
  matchColorVariantInKho,
  reconcileBomItemWithInventory,
  reconcileDsPhuLieuWithKho,
  resolveStrictBomLenhCatPhuLieu,
  summarizeProductBom,
  syncStrictBomQuantitiesAndColors,
  toSupabaseBomRow,
  upgradeLegacyBoZipperRate,
  type BomLenhCatPhuLieuRow,
  type ProductBomItem,
} from "./bom-stats-utils";

const SAMPLE_KHO: KhoAccessoryItem[] = [
  { maVT: "BO-01", tenVT: "Bo Cổ Trơn - TRẮNG", loai: "Bo cổ", mauSac: "TRẮNG", dvt: "bộ", donGia: 6000, tonKho: 120, tonToiThieu: 0 },
  { maVT: "BO-14", tenVT: "Bo Cổ Trơn - ĐEN THƯỜNG", loai: "Bo cổ", mauSac: "ĐEN THƯỜNG", dvt: "bộ", donGia: 6000, tonKho: 80, tonToiThieu: 0 },
  { maVT: "NUT-01", tenVT: "Nút - TRẮNG", loai: "Nút", mauSac: "TRẮNG", dvt: "bộ", donGia: 1000, tonKho: 300, tonToiThieu: 0 },
  { maVT: "NUT-14", tenVT: "Nút - ĐEN THƯỜNG", loai: "Nút", mauSac: "ĐEN THƯỜNG", dvt: "bộ", donGia: 1000, tonKho: 0, tonToiThieu: 0 },
  { maVT: "BAOBI_GIAY", tenVT: "Bao bì + Giấy", loai: "Phụ liệu", mauSac: "", dvt: "sp", donGia: 700, tonKho: 500, tonToiThieu: 0 },
  { maVT: "THEBAI", tenVT: "Thẻ bài", loai: "Phụ liệu", mauSac: "", dvt: "sp", donGia: 700, tonKho: 400, tonToiThieu: 0 },
  { maVT: "DAYXOMAC", tenVT: "Dây xỏ mác", loai: "Phụ liệu", mauSac: "", dvt: "sp", donGia: 200, tonKho: 1000, tonToiThieu: 0 },
  { maVT: "GIAYCOTRON", tenVT: "Giấy cổ tròn", loai: "Phụ liệu", mauSac: "", dvt: "sp", donGia: 300, tonKho: 250, tonToiThieu: 0 },
  { maVT: "GIAYCOVUONG", tenVT: "Giấy cổ vuông", loai: "Phụ liệu", mauSac: "", dvt: "sp", donGia: 300, tonKho: 150, tonToiThieu: 0 },
  { maVT: "DAYKEO", tenVT: "Dây kéo", loai: "Phụ liệu", mauSac: "", dvt: "sp", donGia: 1400, tonKho: 220, tonToiThieu: 0 },
  { maVT: "THUNQUAN", tenVT: "Thun quần", loai: "Phụ liệu", mauSac: "", dvt: "sp", donGia: 1500, tonKho: 180, tonToiThieu: 0 },
  { maVT: "BOCMIN", tenVT: "Bọc MIN", loai: "Phụ liệu", mauSac: "", dvt: "sp", donGia: 500, tonKho: 600, tonToiThieu: 0 },
];

test("buildDefaultBomFromInventory accurately separates AoTron, AoTru, BoTron, BoTru using real warehouse items", () => {
  const bom = buildDefaultBomFromInventory(SAMPLE_KHO);

  const byType = (loaiSP: ProductBomItem["loaiSP"]) => bom.filter((b) => b.loaiSP === loaiSP);
  const codesOf = (loaiSP: ProductBomItem["loaiSP"]) => byType(loaiSP).map((b) => b.maVT);

  // Áo Cổ Tròn: giấy cổ tròn + đóng gói, KHÔNG có Bo/Nút/Quần/Giấy cổ vuông
  assert.deepEqual(codesOf("AoCoTron"), ["GIAYCOTRON", "THEBAI", "DAYXOMAC", "BAOBI_GIAY"]);

  // Áo Cổ Trụ: Bo + Nút + Giấy cổ vuông + đóng gói, KHÔNG có Dây kéo/Thun quần/Giấy cổ tròn
  assert.deepEqual(codesOf("AoTru"), [GROUP_BO_SKU, GROUP_NUT_SKU, "GIAYCOVUONG", "THEBAI", "DAYXOMAC", "BAOBI_GIAY"]);

  // Bộ Cổ Tròn: Giấy cổ tròn + Thun quần + Dây kéo + đóng gói, KHÔNG có Bo/Nút/Giấy cổ vuông
  assert.deepEqual(codesOf("BoCoTron"), ["GIAYCOTRON", "THUNQUAN", "DAYKEO", "THEBAI", "DAYXOMAC", "BAOBI_GIAY"]);

  // Bộ Cổ Trụ: đầy đủ Bo + Nút + Giấy cổ vuông + Thun quần + Dây kéo + đóng gói, KHÔNG có Giấy cổ tròn
  assert.deepEqual(codesOf("BoTru"), [GROUP_BO_SKU, GROUP_NUT_SKU, "GIAYCOVUONG", "THUNQUAN", "DAYKEO", "THEBAI", "DAYXOMAC", "BAOBI_GIAY"]);
});

test("buildDefaultBomFromInventory adapts to custom PL-* SKUs and omits phantom items", () => {
  const customKho: KhoAccessoryItem[] = [
    { maVT: "PL-110", tenVT: "Thun quần", loai: "Phụ liệu khác", mauSac: "Trắng", dvt: "kg", donGia: 54000, tonKho: 200, tonToiThieu: 10 },
    { maVT: "PL-113", tenVT: "Túi lót", loai: "Phụ liệu khác", mauSac: "", dvt: "cái", donGia: 700, tonKho: 50000, tonToiThieu: 10000 },
    { maVT: "BOCMIN", tenVT: "Bọc MIN", loai: "Phụ liệu", mauSac: "", dvt: "sp", donGia: 500, tonKho: 300, tonToiThieu: 0 },
  ];

  const bom = buildDefaultBomFromInventory(customKho);
  const boTronCodes = bom.filter((b) => b.loaiSP === "BoCoTron").map((b) => b.maVT);
  const aoTronCodes = bom.filter((b) => b.loaiSP === "AoCoTron").map((b) => b.maVT);

  assert.deepEqual(boTronCodes, ["PL-110", "PL-113", "BOCMIN"]);
  assert.deepEqual(aoTronCodes, ["BOCMIN"]);
});

test("summarizeProductBom computes live cost, bottleneck maxProducibleUnits, and missing stock", () => {
  const bom = buildDefaultBomFromInventory(SAMPLE_KHO);

  // Bộ Trụ: Bo(6000) + Nut(1000) + GiayCoVuong(300) + ThunQuan(1500) + DayKeo x2(2800) + TheBai(700) + DayXoMac(200) + BaoBi(700) = 13.200đ/sp
  // Bottleneck với SAMPLE_KHO: DAYKEO tonKho = 220 (cần 2/sp) -> max = 110 SP
  const boTru300 = summarizeProductBom("BoTru", bom, SAMPLE_KHO, 300);
  assert.equal(boTru300.summary.costPerProduct, 13200);
  assert.equal(boTru300.summary.totalBatchCost, 13200 * 300);
  assert.equal(boTru300.summary.maxProducibleUnits, 110);
  assert.equal(boTru300.summary.limitingItemName, "Dây kéo");
  // Cho lô 300 SP: BO (200 < 300), GIAYCOVUONG (150 < 300), THUNQUAN (180 < 300), DAYKEO (220 < 600) -> 4 mục thiếu
  assert.equal(boTru300.summary.shortfallItemCount, 4);

  // Kiểm tra cập nhật tồn kho / giá trực tiếp từ Kho
  const updatedKho = SAMPLE_KHO.map((item) =>
    item.maVT === "THEBAI" ? { ...item, donGia: 900, tonKho: 0 } : item
  );
  const aoTronUpdated = summarizeProductBom("AoCoTron", bom, updatedKho, 100);
  assert.equal(aoTronUpdated.summary.costPerProduct, 300 + 900 + 200 + 700);
  assert.equal(aoTronUpdated.summary.maxProducibleUnits, 0);
  assert.equal(aoTronUpdated.summary.outOfStockCount, 1);
});

test("reconcileBomItemWithInventory flags missing_in_kho and mismatched component scopes", () => {
  const customRow: ProductBomItem = {
    id: "BOM-AoCoTron-DAYKEO",
    loaiSP: "AoCoTron",
    targetType: "sku",
    maVT: "DAYKEO",
    tenVTThamChieu: "Dây kéo",
    boPhan: "quan",
    soLuong1SP: 1,
    dvtMacDinh: "sp",
    batBuoc: true,
    ghiChu: "",
    thuTu: 1,
  };

  const reconciled = reconcileBomItemWithInventory(customRow, SAMPLE_KHO, 50);
  assert.ok(reconciled.scopeWarning?.includes("không có quần"));

  const removedKho = SAMPLE_KHO.filter((item) => item.maVT !== "DAYKEO");
  const missing = reconcileBomItemWithInventory(customRow, removedKho, 50);
  assert.equal(missing.status, "missing_in_kho");
  assert.equal(missing.shortfallForBatch, 50);
  assert.ok(getScopeWarning("AoTru", "group_bo", null) === null);
  assert.ok(getScopeWarning("AoCoTron", "group_bo", null) !== null);
});

test("findUnassignedKhoItems surfaces unassigned compatible warehouse SKUs cleanly", () => {
  const bom = buildDefaultBomFromInventory(SAMPLE_KHO);

  // Với Áo Tròn: đã gắn GIAYCOTRON, THEBAI, DAYXOMAC, BAOBI_GIAY.
  // Còn dư BOCMIN (hợp lệ), còn BO-*, NUT-*, DAYKEO, THUNQUAN, GIAYCOVUONG phải bị lọc khỏi gợi ý Áo Tròn.
  const unassignedAoTron = findUnassignedKhoItems("AoCoTron", bom, SAMPLE_KHO).map((i) => i.maVT);
  assert.deepEqual(unassignedAoTron, ["BOCMIN"]);

  const unassignedBoTru = findUnassignedKhoItems("BoTru", bom, SAMPLE_KHO).map((i) => i.maVT);
  assert.deepEqual(unassignedBoTru, ["BOCMIN"]);
});

test("toSupabaseBomRow and fromSupabaseBomRow preserve BOM records identically", () => {
  const bom = buildDefaultBomFromInventory(SAMPLE_KHO);
  const roundTripped = bom.map((item, idx) => fromSupabaseBomRow(toSupabaseBomRow(item), idx + 1));
  assert.deepEqual(roundTripped, bom);
});

test("buildLenhCatPhuLieuFromBom expands 4-model BOM per color and strictly separates ao/quan/chung", () => {
  const dsMau = [
    { ten: "ĐEN THƯỜNG", maVai: "VAI-14", slDuKien: 80 },
    { ten: "TRẮNG", maVai: "VAI-01", slDuKien: 120 },
  ];

  // 1. Bộ Trụ: tách đúng BO-14/BO-01 + NUT-14/NUT-01 (ao), THUNQUAN + DAYKEO (quan), và Đóng gói (chung)
  const boTruRows = buildLenhCatPhuLieuFromBom({
    loaiSP: "BoTru",
    tongSL: 200,
    dsMau,
    khoPhuLieuList: SAMPLE_KHO,
  });
  assert.deepEqual(
    boTruRows.filter((r) => r.apDungCho === "ao").map((r) => `${r.maPL}:${r.soLuong}@${r.mauIdx}`),
    ["BO-14:80@0", "BO-01:120@1", "NUT-14:80@0", "NUT-01:120@1"]
  );
  assert.deepEqual(
    boTruRows.filter((r) => r.apDungCho === "quan").map((r) => `${r.maPL}:${r.soLuong}`),
    ["THUNQUAN:200", "DAYKEO:400"]
  );
  assert.deepEqual(
    boTruRows.filter((r) => r.apDungCho === "chung").map((r) => `${r.maPL}:${r.soLuong}`),
    ["GIAYCOVUONG:200", "THEBAI:200", "DAYXOMAC:200", "BAOBI_GIAY:200"]
  );

  // 2. Áo Trụ: KHÔNG có THUNQUAN/DAYKEO
  const aoTruRows = buildLenhCatPhuLieuFromBom({
    loaiSP: "AoTru",
    tongSL: 200,
    dsMau,
    khoPhuLieuList: SAMPLE_KHO,
  });
  assert.equal(aoTruRows.some((r) => r.apDungCho === "quan" || r.maPL === "THUNQUAN" || r.maPL === "DAYKEO"), false);

  // 3. Áo Cổ Tròn: chỉ có đóng gói chung, KHÔNG có BO/NUT/THUNQUAN/DAYKEO
  const aoTronRows = buildLenhCatPhuLieuFromBom({
    loaiSP: "AoCoTron",
    tongSL: 200,
    dsMau,
    khoPhuLieuList: SAMPLE_KHO,
  });
  assert.deepEqual(
    aoTronRows.map((r) => `${r.maPL}:${r.apDungCho}`),
    ["GIAYCOTRON:chung", "THEBAI:chung", "DAYXOMAC:chung", "BAOBI_GIAY:chung"]
  );

  // 4. Khi người dùng chỉnh sửa BOM trên Supabase (vd 2 Dây kéo / quần & dùng Bọc MIN)
  const customSavedBom = buildDefaultBomFromInventory(SAMPLE_KHO).map((item) =>
    item.loaiSP === "BoCoTron" && item.maVT === "DAYKEO"
      ? { ...item, soLuong1SP: 2 }
      : item
  );
  const customBoTronRows = buildLenhCatPhuLieuFromBom({
    loaiSP: "BoCoTron",
    tongSL: 150,
    dsMau,
    khoPhuLieuList: SAMPLE_KHO,
    bomItems: customSavedBom,
    hasBomConfig: true,
  });
  assert.equal(customBoTronRows.find((r) => r.maPL === "DAYKEO")?.soLuong, 300);
  assert.equal(customBoTronRows.some((r) => r.maPL.startsWith("BO-") || r.maPL.startsWith("NUT-")), false);
});

test("applyShirtPressingDefaults enforces EPKEOTRU+EPNHAN for Tru/Polo and EPNHAN-only for Tron in apDungCho='ao'", () => {
  const dsMau = [{ ten: "TRẮNG", maVai: "VAI-01", slDuKien: 200 }];
  const baseBoTru = buildLenhCatPhuLieuFromBom({
    loaiSP: "BoTru",
    tongSL: 200,
    dsMau,
    khoPhuLieuList: SAMPLE_KHO,
  });

  // Bộ Trụ -> Vật tư ÁO phải bao gồm EPKEOTRU (300đ) và EPNHAN (300đ)
  const boTru = applyShirtPressingDefaults(baseBoTru, "BoTru", 200, SAMPLE_KHO);
  const aoBoTruCodes = boTru.filter((r) => r.apDungCho === "ao").map((r) => r.maPL);
  assert.ok(aoBoTruCodes.includes("EPKEOTRU"));
  assert.ok(aoBoTruCodes.includes("EPNHAN"));
  assert.equal(boTru.find((r) => r.maPL === "EPKEOTRU")?.donGia, 300);
  assert.equal(boTru.find((r) => r.maPL === "EPNHAN")?.donGia, 300);

  // Áo Trụ & Áo Polo -> cũng gồm EPKEOTRU và EPNHAN trong Vật tư ÁO
  const aoTru = applyShirtPressingDefaults([] as BomLenhCatPhuLieuRow[], "AoTru", 150, SAMPLE_KHO);
  assert.deepEqual(
    aoTru.filter((r) => r.apDungCho === "ao").map((r) => `${r.maPL}:${r.soLuong}:${r.donGia}`),
    ["EPKEOTRU:150:300", "EPNHAN:150:300"]
  );
  const aoPolo = applyShirtPressingDefaults([] as BomLenhCatPhuLieuRow[], "AoPolo", 120, SAMPLE_KHO);
  assert.deepEqual(
    aoPolo.filter((r) => r.apDungCho === "ao").map((r) => r.maPL),
    ["EPKEOTRU", "EPNHAN"]
  );

  // Chuyển sang Áo Tròn hoặc Bộ Tròn -> tự bỏ EPKEOTRU, giữ lại EPNHAN trong Vật tư ÁO
  const switchedToAoTron = applyShirtPressingDefaults(aoTru, "AoCoTron", 150, SAMPLE_KHO);
  assert.deepEqual(
    switchedToAoTron.filter((r) => r.apDungCho === "ao").map((r) => r.maPL),
    ["EPNHAN"]
  );
  const switchedToBoTron = applyShirtPressingDefaults(boTru, "BoCoTron", 200, SAMPLE_KHO);
  assert.equal(switchedToBoTron.some((r) => r.maPL === "EPKEOTRU"), false);
  assert.equal(switchedToBoTron.find((r) => r.maPL === "EPNHAN")?.apDungCho, "ao");

  // Phụ kiện -> không tự thêm EPKEOTRU / EPNHAN
  const phuKien = applyShirtPressingDefaults([] as BomLenhCatPhuLieuRow[], "PhuKien", 100, SAMPLE_KHO);
  assert.equal(phuKien.length, 0);
});

test("applyShirtPressingDefaults & matchColorVariantInKho map directly to real Kho SKUs and sync zero quantity to Tong SL", () => {
  const realKho: KhoAccessoryItem[] = [
    ...SAMPLE_KHO,
    { maVT: "BO-03", tenVT: "Bo Cổ Trơn - KEM", loai: "Bo cổ", mauSac: "KEM", dvt: "bộ", donGia: 6000, tonKho: 0, tonToiThieu: 0 },
    { maVT: "BO-09", tenVT: "Bo Cổ Trơn - RÊU 036", loai: "Bo cổ", mauSac: "RÊU 036", dvt: "bộ", donGia: 6000, tonKho: 0, tonToiThieu: 0 },
    { maVT: "BO-12", tenVT: "Bo Cổ Trơn - XANH ĐEN CM", loai: "Bo cổ", mauSac: "XANH ĐEN CM", dvt: "bộ", donGia: 6000, tonKho: 0, tonToiThieu: 0 },
    { maVT: "PL-014", tenVT: "BO KEM", loai: "Bo cổ", mauSac: "", dvt: "cái", donGia: 5000, tonKho: 320, tonToiThieu: 0 },
    { maVT: "PL-111", tenVT: "Nhãn size ép Polomimin", loai: "Nhãn", mauSac: "", dvt: "cái", donGia: 350, tonKho: 20000, tonToiThieu: 0 },
    { maVT: "EPKEOTRU", tenVT: "Ép keo trụ", loai: "Phụ liệu", mauSac: "", dvt: "cái", donGia: 300, tonKho: 0, tonToiThieu: 0 },
  ];

  // Legacy/unlinked rows with soLuong = 0 must upgrade cleanly to real Kho SKUs (EPKEOTRU, PL-111) AND qty 600
  const staleRows: BomLenhCatPhuLieuRow[] = [
    { maPL: "EPKEOTRU", tenPL: "Ép keo trụ (EPKEOTRU)", soLuong: 0, donGia: 300, dvt: "cái", apDungCho: "ao" },
    { maPL: "EPNHAN", tenPL: "Ép nhãn (EPNHAN)", soLuong: 0, donGia: 300, dvt: "cái", apDungCho: "ao" },
  ];
  const upgraded = applyShirtPressingDefaults(staleRows, "AoTru", 600, realKho);
  assert.deepEqual(
    upgraded.map((r) => `${r.maPL}:${r.soLuong}:${r.donGia}`),
    ["EPKEOTRU:600:300", "PL-111:600:350"]
  );

  // matchColorVariantInKho must match LC-2026-0387's 3 collar colors to real Kho items (never BOCO-AUTO)
  const boVariants = realKho.filter((x) => x.loai === "Bo cổ");
  assert.equal(matchColorVariantInKho(boVariants, "KEM 029", "")?.maVT, "PL-014");
  assert.equal(matchColorVariantInKho(boVariants, "XANH ĐEN CM", "")?.maVT, "BO-12");
  assert.equal(matchColorVariantInKho(boVariants, "RÊU 036", "")?.maVT, "BO-09");
});

test("reconcileDsPhuLieuWithKho upgrades THEBAI -> PL-114 & THUNQUAN -> PL-110 directly from live Kho and calculateLenhCatCogsSummary matches exact average unit cost", () => {
  const liveKho: KhoAccessoryItem[] = [
    { maVT: "PL-114", tenVT: "Thẻ bài", loai: "Phụ liệu", mauSac: "", dvt: "cái", donGia: 700, tonKho: 30000, tonToiThieu: 0 },
    { maVT: "PL-110", tenVT: "Thun quần", loai: "Phụ liệu", mauSac: "", dvt: "cái", donGia: 1200, tonKho: 9000, tonToiThieu: 0 },
    { maVT: "PL-111", tenVT: "Nhãn size ép Polomimin", loai: "Phụ liệu", mauSac: "", dvt: "cái", donGia: 350, tonKho: 20000, tonToiThieu: 0 },
    { maVT: "EPKEOTRU", tenVT: "Ép keo trụ", loai: "Phụ liệu", mauSac: "", dvt: "cái", donGia: 300, tonKho: 0, tonToiThieu: 0 },
    { maVT: "BAOBI_GIAY", tenVT: "Bao bì + Giấy", loai: "Phụ liệu", mauSac: "", dvt: "sp", donGia: 700, tonKho: 0, tonToiThieu: 0 },
    { maVT: "GIAYCOVUONG", tenVT: "Giấy cổ trụ", loai: "Phụ liệu", mauSac: "", dvt: "sp", donGia: 300, tonKho: 12180, tonToiThieu: 0 },
    { maVT: "DAYXOMAC", tenVT: "Dây xỏ mác", loai: "Phụ liệu", mauSac: "", dvt: "sp", donGia: 200, tonKho: 30000, tonToiThieu: 0 },
    { maVT: "DAYKEO", tenVT: "Dây kéo", loai: "Phụ liệu", mauSac: "", dvt: "sp", donGia: 1400, tonKho: 20000, tonToiThieu: 0 },
  ];

  const staleRows: BomLenhCatPhuLieuRow[] = [
    { maPL: "THEBAI", tenPL: "Thẻ bài", soLuong: 600, donGia: 700, dvt: "sp", apDungCho: "chung" },
    { maPL: "THUNQUAN", tenPL: "Thun quần", soLuong: 400, donGia: 1500, dvt: "sp", apDungCho: "quan" },
    { maPL: "GIAYCOVUONG", tenPL: "Giấy cổ trụ", soLuong: 600, donGia: 300, dvt: "sp", apDungCho: "chung" },
  ];

  const reconciled = reconcileDsPhuLieuWithKho(staleRows, liveKho);
  assert.deepEqual(
    reconciled.map((r) => `${r.maPL}:${r.tenPL}:${r.donGia}`),
    [
      "PL-114:Thẻ bài:700",
      "PL-110:Thun quần:1200",
      "GIAYCOVUONG:Giấy cổ trụ:300",
    ]
  );

  // Kiểm tra phép tính Tổng chi phí bình quân / SP khớp 100% logic cộng từng thành phần
  const cogsBo = calculateLenhCatCogsSummary({
    loaiSP: "BoTru",
    tongSL: 400,
    dsMau: [
      { maVai: "VAI-01", slDuKien: 80, dinhMuc: 0.2632, donGiaVai: 75000, maVaiQuan: "VAI-01", dinhMucQuan: 0.2632, donGiaVaiQuan: 75000 },
      { maVai: "VAI-02", slDuKien: 80, dinhMuc: 0.2632, donGiaVai: 75265, maVaiQuan: "VAI-02", dinhMucQuan: 0.2632, donGiaVaiQuan: 75000 },
      { maVai: "VAI-03", slDuKien: 80, dinhMuc: 0.2632, donGiaVai: 71000, maVaiQuan: "VAI-03", dinhMucQuan: 0.2632, donGiaVaiQuan: 71000 },
      { maVai: "VAI-04", slDuKien: 80, dinhMuc: 0.2632, donGiaVai: 81505, maVaiQuan: "VAI-04", dinhMucQuan: 0.2632, donGiaVaiQuan: 81505 },
      { maVai: "VAI-05", slDuKien: 80, dinhMuc: 0.2632, donGiaVai: 81505, maVaiQuan: "VAI-05", dinhMucQuan: 0.2632, donGiaVaiQuan: 81505 },
    ],
    dsPhuLieu: [
      { soLuong: 400, donGia: 6000, apDungCho: "ao" },
      { soLuong: 400, donGia: 300, apDungCho: "ao" },
      { soLuong: 400, donGia: 350, apDungCho: "ao" },
      { soLuong: 400, donGia: 1200, apDungCho: "quan" },
      { soLuong: 400, donGia: 1400, apDungCho: "quan" },
      { soLuong: 400, donGia: 700, apDungCho: "chung" },
      { soLuong: 400, donGia: 700, apDungCho: "chung" },
      { soLuong: 400, donGia: 300, apDungCho: "chung" },
      { soLuong: 400, donGia: 200, apDungCho: "chung" },
    ],
    visiblePhanCong: [{ donGia: 2300 }, { donGia: 2000 }, { donGia: 15000 }, { donGia: 11000 }, { donGia: 500 }, { donGia: 750 }, { donGia: 1500 }, { donGia: 1200 }, { donGia: 500 }],
    chiPhiCoDinh: { "CHI PHI VAN HANH": "3000" },
  });

  assert.equal(Math.round(cogsBo.binhQuanVai * 1000) / 1000, 40442.522);
  assert.equal(cogsBo.binhQuanPhuLieu, 11150);
  assert.equal(cogsBo.giaCong1SP, 34750);
  assert.equal(cogsBo.tongChiPhiCoDinh, 3000);
  assert.equal(
    Math.round(cogsBo.giaVonBinhQuan * 1000) / 1000,
    Math.round((cogsBo.binhQuanVai + 11150 + 34750 + 3000) * 1000) / 1000
  );

  // AoTru không bao giờ cộng vật tư QUẦN ẩn vào giá vốn
  const cogsAo = calculateLenhCatCogsSummary({
    loaiSP: "AoTru",
    tongSL: 200,
    dsMau: [{ maVai: "VAI-01", slDuKien: 200, dinhMuc: 0.3, donGiaVai: 80000 }],
    dsPhuLieu: [
      { soLuong: 200, donGia: 300, apDungCho: "ao" },
      { soLuong: 200, donGia: 1200, apDungCho: "quan" },
      { soLuong: 200, donGia: 700, apDungCho: "chung" },
    ],
    visiblePhanCong: [{ donGia: 15000 }],
    chiPhiCoDinh: {},
  });
  assert.equal(cogsAo.binhQuanPhuLieu, 1000);
  assert.equal(cogsAo.giaVonBinhQuan, 24000 + 1000 + 15000);
});

test("applyLenhCatAccessoryDefaults always populates Dây kéo + Đóng gói & Chung for BoCoTron even when live Kho only has Thun quần", () => {
  const partialLiveKho: KhoAccessoryItem[] = [
    { maVT: "PL-110", tenVT: "Dây thun quần", loai: "Phụ liệu", mauSac: "", dvt: "kg", donGia: 54000, tonKho: 200, tonToiThieu: 0 },
  ];
  const fallbackCatalog: KhoAccessoryItem[] = [
    { maVT: "DAYKEO", tenVT: "Dây kéo", loai: "Phụ liệu", mauSac: "", dvt: "sp", donGia: 1400, tonKho: 0, tonToiThieu: 0 },
    { maVT: "GIAYCOTRON", tenVT: "Giấy cổ tròn", loai: "Phụ liệu", mauSac: "", dvt: "sp", donGia: 300, tonKho: 0, tonToiThieu: 0 },
    { maVT: "THEBAI", tenVT: "Thẻ bài", loai: "Phụ liệu", mauSac: "", dvt: "sp", donGia: 700, tonKho: 0, tonToiThieu: 0 },
    { maVT: "DAYXOMAC", tenVT: "Dây xỏ mác", loai: "Phụ liệu", mauSac: "", dvt: "sp", donGia: 200, tonKho: 0, tonToiThieu: 0 },
    { maVT: "BAOBI_GIAY", tenVT: "Bao bì + Giấy", loai: "Phụ liệu", mauSac: "", dvt: "sp", donGia: 700, tonKho: 0, tonToiThieu: 0 },
  ];

  // Simulate BoCoTron saved BOM having only Dây thun quần
  const baseBom = buildLenhCatPhuLieuFromBom({
    loaiSP: "BoCoTron",
    tongSL: 750,
    dsMau: [{ ten: "TRẮNG", maVai: "VAI-01", slDuKien: 750 }],
    khoPhuLieuList: partialLiveKho,
  });
  const withPressing = applyShirtPressingDefaults(baseBom, "BoCoTron", 750, partialLiveKho);
  const full = applyLenhCatAccessoryDefaults(withPressing, "BoCoTron", 750, partialLiveKho, fallbackCatalog);

  assert.deepEqual(
    full.filter((r) => r.apDungCho === "ao").map((r) => r.maPL),
    ["EPNHAN"]
  );
  assert.deepEqual(
    full.filter((r) => r.apDungCho === "quan").map((r) => `${r.maPL}:${r.tenPL}:${r.soLuong}`),
    ["PL-110:Dây thun quần:750", "DAYKEO:Dây kéo:1500"]
  );
  assert.deepEqual(
    full.filter((r) => r.apDungCho === "chung").map((r) => `${r.maPL}:${r.soLuong}`),
    ["GIAYCOTRON:750", "THEBAI:750", "DAYXOMAC:750", "BAOBI_GIAY:750"]
  );

  // AoCoTron must NEVER receive Thun quần or Dây kéo
  const aoTronFull = applyLenhCatAccessoryDefaults(
    applyShirtPressingDefaults([] as BomLenhCatPhuLieuRow[], "AoCoTron", 200, partialLiveKho),
    "AoCoTron",
    200,
    partialLiveKho,
    fallbackCatalog
  );
  assert.equal(aoTronFull.some((r) => r.apDungCho === "quan"), false);
  assert.deepEqual(
    aoTronFull.filter((r) => r.apDungCho === "chung").map((r) => r.maPL),
    ["GIAYCOTRON", "THEBAI", "DAYXOMAC", "BAOBI_GIAY"]
  );
});

test("applyLenhCatAccessoryDefaults & reconcileDsPhuLieuWithKho align strictly with real Kho & 4-SP BOM without phantom ngoai kho", () => {
  const realKho: KhoAccessoryItem[] = [
    { maVT: "PL-110", tenVT: "Dây thun quần", loai: "Phụ liệu", mauSac: "", dvt: "cái", donGia: 1500, tonKho: 2000, tonToiThieu: 0 },
    { maVT: "PL-111", tenVT: "Nhãn size ép / Ép nhãn", loai: "Nhãn", mauSac: "", dvt: "cái", donGia: 300, tonKho: 5000, tonToiThieu: 0 },
    { maVT: "PL-112", tenVT: "Bao bì + Giấy đóng gói", loai: "Bao bì", mauSac: "", dvt: "cái", donGia: 700, tonKho: 4000, tonToiThieu: 0 },
    { maVT: "PL-114", tenVT: "Thẻ bài MIMIN", loai: "Nhãn", mauSac: "", dvt: "cái", donGia: 700, tonKho: 3000, tonToiThieu: 0 },
    { maVT: "PL-115", tenVT: "Khóa kéo quần", loai: "Phụ liệu", mauSac: "", dvt: "cái", donGia: 1400, tonKho: 1500, tonToiThieu: 0, maMoi: "DK" },
    { maVT: "PL-116", tenVT: "Giấy lót cổ tròn", loai: "Phụ liệu", mauSac: "", dvt: "cái", donGia: 300, tonKho: 1800, tonToiThieu: 0 },
    { maVT: "PL-117", tenVT: "Dây treo mác", loai: "Phụ liệu", mauSac: "", dvt: "cái", donGia: 200, tonKho: 2200, tonToiThieu: 0 },
  ];

  const configuredBom: ProductBomItem[] = [
    { id: "BOM-BoCoTron-PL-110", loaiSP: "BoCoTron", targetType: "sku", maVT: "PL-110", tenVTThamChieu: "Dây thun quần", boPhan: "quan", soLuong1SP: 1, dvtMacDinh: "cái", batBuoc: true, ghiChu: "", thuTu: 1 },
    { id: "BOM-BoCoTron-PL-115", loaiSP: "BoCoTron", targetType: "sku", maVT: "PL-115", tenVTThamChieu: "Khóa kéo quần", boPhan: "quan", soLuong1SP: 1, dvtMacDinh: "cái", batBuoc: true, ghiChu: "", thuTu: 2 },
    { id: "BOM-BoCoTron-PL-116", loaiSP: "BoCoTron", targetType: "sku", maVT: "PL-116", tenVTThamChieu: "Giấy lót cổ tròn", boPhan: "chung", soLuong1SP: 1, dvtMacDinh: "cái", batBuoc: true, ghiChu: "", thuTu: 3 },
    { id: "BOM-BoCoTron-PL-114", loaiSP: "BoCoTron", targetType: "sku", maVT: "PL-114", tenVTThamChieu: "Thẻ bài MIMIN", boPhan: "chung", soLuong1SP: 1, dvtMacDinh: "cái", batBuoc: true, ghiChu: "", thuTu: 4 },
    { id: "BOM-BoCoTron-PL-117", loaiSP: "BoCoTron", targetType: "sku", maVT: "PL-117", tenVTThamChieu: "Dây treo mác", boPhan: "chung", soLuong1SP: 1, dvtMacDinh: "cái", batBuoc: true, ghiChu: "", thuTu: 5 },
    { id: "BOM-BoCoTron-PL-112", loaiSP: "BoCoTron", targetType: "sku", maVT: "PL-112", tenVTThamChieu: "Bao bì + Giấy đóng gói", boPhan: "chung", soLuong1SP: 1, dvtMacDinh: "cái", batBuoc: true, ghiChu: "", thuTu: 6 },
  ];

  const bomRows = buildLenhCatPhuLieuFromBom({
    loaiSP: "BoCoTron",
    tongSL: 750,
    dsMau: [{ ten: "TRẮNG", maVai: "VAI-01", slDuKien: 750 }],
    khoPhuLieuList: realKho,
    bomItems: configuredBom,
    hasBomConfig: true,
  });
  const withPressing = applyShirtPressingDefaults(bomRows, "BoCoTron", 750, realKho);
  const full = applyLenhCatAccessoryDefaults(withPressing, "BoCoTron", 750, realKho, [], {
    bomItems: configuredBom,
    preferRealKhoOnly: true,
  });

  // Every single row must resolve cleanly to a real warehouse SKU in `realKho`
  const realSkus = new Set(realKho.map((item) => item.maVT));
  assert.equal(full.length, 7);
  assert.equal(full.every((r) => realSkus.has(r.maPL)), true);
  assert.deepEqual(
    full.map((r) => `${r.maPL}:${r.apDungCho}:${r.soLuong}`),
    [
      "PL-110:quan:750",
      "PL-115:quan:750",
      "PL-116:chung:750",
      "PL-114:chung:750",
      "PL-117:chung:750",
      "PL-112:chung:750",
      "PL-111:ao:750",
    ]
  );

  // Stale fallback codes (DAYKEO, GIAYCOTRON, DAYXOMAC, BAOBI_GIAY) must upgrade directly to real PL-* SKUs
  const upgraded = reconcileDsPhuLieuWithKho(
    [
      { maPL: "DAYKEO", tenPL: "Dây kéo", soLuong: 750, donGia: 1400, dvt: "sp", apDungCho: "quan" },
      { maPL: "GIAYCOTRON", tenPL: "Giấy cổ tròn", soLuong: 750, donGia: 300, dvt: "sp", apDungCho: "chung" },
      { maPL: "DAYXOMAC", tenPL: "Dây xỏ mác", soLuong: 750, donGia: 200, dvt: "sp", apDungCho: "chung" },
      { maPL: "BAOBI_GIAY", tenPL: "Bao bì + Giấy", soLuong: 750, donGia: 700, dvt: "sp", apDungCho: "chung" },
    ] as BomLenhCatPhuLieuRow[],
    realKho,
    [],
    { loaiSP: "BoCoTron", bomItems: configuredBom }
  );
  assert.deepEqual(
    upgraded.map((r) => r.maPL),
    ["PL-115", "PL-116", "PL-117", "PL-112"]
  );
});

test("resolveStrictBomLenhCatPhuLieu & syncStrictBomQuantitiesAndColors mirror Bảng vật tư 4 mẫu SP 1-to-1 without adding/swapping items", () => {
  const liveKho: KhoAccessoryItem[] = [
    { maVT: "BO-12", tenVT: "Bo Cổ Trơn - XANH ĐEN CM", loai: "Bo cổ", mauSac: "XANH ĐEN CM", dvt: "bộ", donGia: 6000, tonKho: 0, tonToiThieu: 0, maMoi: "BT-12", tenChuan: "Bo trơn XANH ĐEN CM" },
    { maVT: "NUT-12", tenVT: "Nút - XANH ĐEN CM", loai: "Nút", mauSac: "XANH ĐEN CM", dvt: "cái", donGia: 100, tonKho: 500, tonToiThieu: 0 },
    { maVT: "BAOBI_GIAY", tenVT: "Bao bì Polomimin", loai: "Bao bì", mauSac: "", dvt: "sp", donGia: 700, tonKho: 0, tonToiThieu: 0 },
    { maVT: "PL-112", tenVT: "Bọc Zip", loai: "Bao bì", mauSac: "", dvt: "cái", donGia: 900, tonKho: 15000, tonToiThieu: 0 },
    { maVT: "GIAYCOTRON", tenVT: "Giấy cổ tròn", loai: "Bao bì", mauSac: "", dvt: "sp", donGia: 300, tonKho: 6720, tonToiThieu: 0 },
    { maVT: "GIAYCOVUONG", tenVT: "Giấy cổ trụ", loai: "Bao bì", mauSac: "", dvt: "sp", donGia: 300, tonKho: 12180, tonToiThieu: 0 },
    { maVT: "PL-110", tenVT: "Thun quần", loai: "Phụ liệu khác", mauSac: "", dvt: "cái", donGia: 1200, tonKho: 9000, tonToiThieu: 0 },
    { maVT: "DAYKEO", tenVT: "Dây kéo", loai: "Dây kéo", mauSac: "", dvt: "sp", donGia: 700, tonKho: 20000, tonToiThieu: 0 },
    { maVT: "PL-113", tenVT: "Túi lót", loai: "Phụ liệu khác", mauSac: "", dvt: "cái", donGia: 700, tonKho: 50000, tonToiThieu: 0 },
    { maVT: "PL-114", tenVT: "Thẻ bài", loai: "Nhãn", mauSac: "", dvt: "cái", donGia: 700, tonKho: 30000, tonToiThieu: 0 },
    { maVT: "DAYXOMAC", tenVT: "Dây xỏ mác", loai: "Nhãn", mauSac: "", dvt: "sp", donGia: 200, tonKho: 30000, tonToiThieu: 0 },
    { maVT: "PL-111", tenVT: "Nhãn size ép Polomimin", loai: "Nhãn", mauSac: "", dvt: "cái", donGia: 400, tonKho: 20000, tonToiThieu: 0 },
    { maVT: "EPKEOTRU", tenVT: "Ép keo trụ", loai: "Phụ liệu", mauSac: "", dvt: "cái", donGia: 300, tonKho: 0, tonToiThieu: 0 },
  ];

  // Exact BOM matching live Supabase __kho_phu_lieu_bom_v1__ (with AoCoTron intentionally omitting PL-111 to verify NO extra injection)
  const bomItems: ProductBomItem[] = [
    // AoCoTron (4 items: NO PL-111, NO EPKEOTRU)
    { id: "1", loaiSP: "AoCoTron", targetType: "sku", maVT: "GIAYCOTRON", tenVTThamChieu: "Giấy cổ tròn", boPhan: "chung", soLuong1SP: 1, dvtMacDinh: "sp", batBuoc: true, ghiChu: "", thuTu: 1 },
    { id: "2", loaiSP: "AoCoTron", targetType: "sku", maVT: "PL-114", tenVTThamChieu: "Thẻ bài", boPhan: "chung", soLuong1SP: 1, dvtMacDinh: "cái", batBuoc: true, ghiChu: "", thuTu: 2 },
    { id: "3", loaiSP: "AoCoTron", targetType: "sku", maVT: "DAYXOMAC", tenVTThamChieu: "Dây xỏ mác", boPhan: "chung", soLuong1SP: 1, dvtMacDinh: "sp", batBuoc: true, ghiChu: "", thuTu: 3 },
    { id: "4", loaiSP: "AoCoTron", targetType: "sku", maVT: "BAOBI_GIAY", tenVTThamChieu: "Bao bì + Giấy", boPhan: "chung", soLuong1SP: 1, dvtMacDinh: "sp", batBuoc: true, ghiChu: "", thuTu: 4 },
    // BoTru (11 items with NUT x2 & DAYKEO x2)
    { id: "5", loaiSP: "BoTru", targetType: "group_bo", maVT: GROUP_BO_SKU, tenVTThamChieu: "Bo cổ theo màu", boPhan: "ao", soLuong1SP: 1, dvtMacDinh: "bộ", batBuoc: true, ghiChu: "", thuTu: 1 },
    { id: "6", loaiSP: "BoTru", targetType: "group_nut", maVT: GROUP_NUT_SKU, tenVTThamChieu: "Nút áo theo màu", boPhan: "ao", soLuong1SP: 2, dvtMacDinh: "bộ", batBuoc: true, ghiChu: "", thuTu: 2 },
    { id: "7", loaiSP: "BoTru", targetType: "sku", maVT: "GIAYCOVUONG", tenVTThamChieu: "Giấy cổ trụ", boPhan: "chung", soLuong1SP: 1, dvtMacDinh: "sp", batBuoc: true, ghiChu: "", thuTu: 3 },
    { id: "8", loaiSP: "BoTru", targetType: "sku", maVT: "PL-110", tenVTThamChieu: "Thun quần", boPhan: "quan", soLuong1SP: 1, dvtMacDinh: "cái", batBuoc: true, ghiChu: "", thuTu: 4 },
    { id: "9", loaiSP: "BoTru", targetType: "sku", maVT: "DAYKEO", tenVTThamChieu: "Dây kéo", boPhan: "quan", soLuong1SP: 2, dvtMacDinh: "sp", batBuoc: true, ghiChu: "", thuTu: 5 },
    { id: "10", loaiSP: "BoTru", targetType: "sku", maVT: "PL-113", tenVTThamChieu: "Túi lót", boPhan: "quan", soLuong1SP: 1, dvtMacDinh: "cái", batBuoc: true, ghiChu: "", thuTu: 6 },
    { id: "11", loaiSP: "BoTru", targetType: "sku", maVT: "PL-114", tenVTThamChieu: "Thẻ bài", boPhan: "chung", soLuong1SP: 1, dvtMacDinh: "cái", batBuoc: true, ghiChu: "", thuTu: 7 },
    { id: "12", loaiSP: "BoTru", targetType: "sku", maVT: "DAYXOMAC", tenVTThamChieu: "Dây xỏ mác", boPhan: "chung", soLuong1SP: 1, dvtMacDinh: "sp", batBuoc: true, ghiChu: "", thuTu: 8 },
    { id: "13", loaiSP: "BoTru", targetType: "sku", maVT: "PL-111", tenVTThamChieu: "Nhãn size ép Polomimin", boPhan: "ao", soLuong1SP: 1, dvtMacDinh: "cái", batBuoc: true, ghiChu: "", thuTu: 9 },
    { id: "14", loaiSP: "BoTru", targetType: "sku", maVT: "EPKEOTRU", tenVTThamChieu: "Ép keo trụ", boPhan: "ao", soLuong1SP: 1, dvtMacDinh: "cái", batBuoc: true, ghiChu: "", thuTu: 10 },
    { id: "15", loaiSP: "BoTru", targetType: "sku", maVT: "BAOBI_GIAY", tenVTThamChieu: "Bao bì Polomimin", boPhan: "chung", soLuong1SP: 1, dvtMacDinh: "sp", batBuoc: true, ghiChu: "", thuTu: 11 },
  ];

  // 1. AoCoTron: strictly returns ONLY the 4 items in BOM (does NOT inject PL-111) and keeps BAOBI_GIAY (never swaps to PL-112 Bọc Zip)
  const aoTron = resolveStrictBomLenhCatPhuLieu({
    loaiSP: "AoCoTron",
    tongSL: 200,
    dsMau: [{ ten: "XANH ĐEN CM", maVai: "VAI-12", slDuKien: 200 }],
    khoPhuLieuList: liveKho,
    bomItems,
    hasBomConfig: true,
  });
  assert.deepEqual(
    aoTron.map((r) => `${r.maPL}:${r.tenPL}:${r.soLuong}`),
    [
      "GIAYCOTRON:Giấy cổ tròn:200",
      "PL-114:Thẻ bài:200",
      "DAYXOMAC:Dây xỏ mác:200",
      "BAOBI_GIAY:Bao bì Polomimin:200",
    ]
  );

  // 2. BoTru: initial tongSL=0, then updated to 379 (color XANH ĐEN CM = 94, second color = 285? -> let's test single color 379 & scaling 0 -> 379)
  const boTruInitial = resolveStrictBomLenhCatPhuLieu({
    loaiSP: "BoTru",
    tongSL: 0,
    dsMau: [{ ten: "XANH ĐEN CM", maVai: "VAI-12", slDuKien: 0 }],
    khoPhuLieuList: liveKho,
    bomItems,
    hasBomConfig: true,
  });
  const boTruScaled = syncStrictBomQuantitiesAndColors({
    currentRows: boTruInitial,
    loaiSP: "BoTru",
    prevTongSL: 0,
    nextTongSL: 379,
    dsMau: [{ ten: "XANH ĐEN CM", maVai: "VAI-12", slDuKien: 379 }],
    khoPhuLieuList: liveKho,
    bomItems,
    hasBomConfig: true,
    syncColorGroups: true,
  });

  // DAYKEO rate=2 -> 758 (NOT 379!), NUT-12 rate=2 -> 758, BO-12 rate=1 -> 379, BAOBI_GIAY stays Bao bì Polomimin!
  assert.equal(boTruScaled.length, 11);
  assert.equal(boTruScaled.find((r) => r.maPL === "BO-12")?.soLuong, 379);
  assert.equal(boTruScaled.find((r) => r.maPL === "NUT-12")?.soLuong, 758);
  assert.equal(boTruScaled.find((r) => r.maPL === "DAYKEO")?.soLuong, 758);
  assert.equal(boTruScaled.find((r) => r.maPL === "PL-110")?.soLuong, 379);
  assert.equal(boTruScaled.find((r) => r.maPL === "PL-113")?.soLuong, 379);
  assert.equal(boTruScaled.find((r) => r.maPL === "GIAYCOVUONG")?.tenPL, "Giấy cổ trụ");
  assert.equal(boTruScaled.find((r) => r.maPL === "BAOBI_GIAY")?.tenPL, "Bao bì Polomimin");
});

test("findBrandPackagingInKho, applyBrandPackagingToPhuLieu & resolveStrictBomLenhCatPhuLieu select exact brand packaging", () => {
  const liveKho: KhoAccessoryItem[] = [
    { maVT: "BAOBI_GIAY", tenVT: "Bao bì Polomimin", loai: "Bao bì", mauSac: "", dvt: "sp", donGia: 700, tonKho: 0, tonToiThieu: 0 },
    { maVT: "PL-115", tenVT: "Bao bì ManPJ", loai: "Bao bì", mauSac: "", dvt: "sp", donGia: 750, tonKho: 10000, tonToiThieu: 0 },
    { maVT: "PL-111", tenVT: "Nhãn size ép Polomimin", loai: "Nhãn", mauSac: "", dvt: "cái", donGia: 400, tonKho: 20000, tonToiThieu: 0 },
    { maVT: "PL-116", tenVT: "Nhãn size ép Man PJ", loai: "Nhãn", mauSac: "", dvt: "cái", donGia: 350, tonKho: 10000, tonToiThieu: 0 },
    { maVT: "PL-112", tenVT: "Bọc Zip đóng hàng", loai: "Bao bì", mauSac: "", dvt: "sp", donGia: 1500, tonKho: 200, tonToiThieu: 0 },
    { maVT: "GIAYCOTRON", tenVT: "Giấy cổ tròn", loai: "Giấy cổ", mauSac: "", dvt: "cái", donGia: 300, tonKho: 29172, tonToiThieu: 0 },
    { maVT: "PL-114", tenVT: "Thẻ bài Polomimin", loai: "Nhãn", mauSac: "", dvt: "cái", donGia: 700, tonKho: 30000, tonToiThieu: 0 },
    { maVT: "PL-117", tenVT: "Thẻ bài Man PJ", loai: "Nhãn", mauSac: "", dvt: "cái", donGia: 750, tonKho: 12000, tonToiThieu: 0 },
    { maVT: "DAYXOMAC", tenVT: "Dây xỏ mác", loai: "Phụ liệu khác", mauSac: "", dvt: "cái", donGia: 200, tonKho: 9172, tonToiThieu: 0 },
  ];

  const bomItems: ProductBomItem[] = [
    { id: "c0", loaiSP: "AoCoTron", targetType: "sku", maVT: "PL-111", tenVTThamChieu: "Nhãn size ép Polomimin", boPhan: "ao", soLuong1SP: 1, dvtMacDinh: "cái", batBuoc: true, ghiChu: "", thuTu: 0 },
    { id: "c1", loaiSP: "AoCoTron", targetType: "sku", maVT: "GIAYCOTRON", tenVTThamChieu: "Giấy cổ tròn", boPhan: "chung", soLuong1SP: 1, dvtMacDinh: "sp", batBuoc: true, ghiChu: "", thuTu: 1 },
    { id: "c2", loaiSP: "AoCoTron", targetType: "sku", maVT: "PL-114", tenVTThamChieu: "Thẻ bài Polomimin", boPhan: "chung", soLuong1SP: 1, dvtMacDinh: "cái", batBuoc: true, ghiChu: "", thuTu: 2 },
    { id: "c3", loaiSP: "AoCoTron", targetType: "sku", maVT: "DAYXOMAC", tenVTThamChieu: "Dây xỏ mác", boPhan: "chung", soLuong1SP: 1, dvtMacDinh: "sp", batBuoc: true, ghiChu: "", thuTu: 3 },
    { id: "c4", loaiSP: "AoCoTron", targetType: "sku", maVT: "BAOBI_GIAY", tenVTThamChieu: "Bao bì Polomimin", boPhan: "chung", soLuong1SP: 1, dvtMacDinh: "sp", batBuoc: true, ghiChu: "", thuTu: 4 },
  ];

  assert.equal(findBrandPackagingInKho("ManPJ", liveKho)?.maVT, "PL-115");
  assert.equal(findBrandPackagingInKho("Polomimin", liveKho)?.maVT, "BAOBI_GIAY");
  assert.equal(findBrandSizeLabelInKho("ManPJ", liveKho)?.maVT, "PL-116");
  assert.equal(findBrandSizeLabelInKho("Polomimin", liveKho)?.maVT, "PL-111");
  assert.equal(findBrandHangtagInKho("ManPJ", liveKho)?.maVT, "PL-117");
  assert.equal(findBrandHangtagInKho("Polomimin", liveKho)?.maVT, "PL-114");

  const manPjRows = resolveStrictBomLenhCatPhuLieu({
    loaiSP: "AoCoTron",
    tongSL: 200,
    dsMau: [{ ten: "TRẮNG", slDuKien: 200 }],
    khoPhuLieuList: liveKho,
    bomItems,
    hasBomConfig: true,
    thuongHieu: "ManPJ",
  });
  assert.deepEqual(
    manPjRows.map((r) => `${r.maPL}:${r.tenPL}:${r.donGia}:${r.soLuong}:${r.apDungCho}`),
    [
      "PL-116:Nhãn size ép Man PJ:350:200:ao",
      "GIAYCOTRON:Giấy cổ tròn:300:200:chung",
      "PL-117:Thẻ bài Man PJ:750:200:chung",
      "DAYXOMAC:Dây xỏ mác:200:200:chung",
      "PL-115:Bao bì ManPJ:750:200:chung",
    ]
  );

  // Switch ManPJ -> Polomimin
  const switchedToPolomimin = applyBrandPackagingToPhuLieu(manPjRows, "Polomimin", liveKho);
  assert.deepEqual(
    switchedToPolomimin.map((r) => `${r.maPL}:${r.tenPL}:${r.donGia}:${r.soLuong}:${r.apDungCho}`),
    [
      "PL-111:Nhãn size ép Polomimin:400:200:ao",
      "GIAYCOTRON:Giấy cổ tròn:300:200:chung",
      "PL-114:Thẻ bài Polomimin:700:200:chung",
      "DAYXOMAC:Dây xỏ mác:200:200:chung",
      "BAOBI_GIAY:Bao bì Polomimin:700:200:chung",
    ]
  );

  // Switch back Polomimin -> ManPJ and verify scaling preserves rate 1 when tongSL changes
  const switchedBackToManPj = applyBrandPackagingToPhuLieu(switchedToPolomimin, "ManPJ", liveKho);
  const scaledManPj = syncStrictBomQuantitiesAndColors({
    currentRows: switchedBackToManPj,
    loaiSP: "AoCoTron",
    prevTongSL: 200,
    nextTongSL: 379,
    dsMau: [{ ten: "TRẮNG", slDuKien: 379 }],
    khoPhuLieuList: liveKho,
    bomItems,
    hasBomConfig: true,
  });
  const pkgRow = scaledManPj.find((r) => r.maPL === "PL-115");
  assert.equal(pkgRow?.tenPL, "Bao bì ManPJ");
  assert.equal(pkgRow?.soLuong, 379);
  assert.equal(pkgRow?.donGia, 750);
  const labelRow = scaledManPj.find((r) => r.maPL === "PL-116");
  assert.equal(labelRow?.tenPL, "Nhãn size ép Man PJ");
  assert.equal(labelRow?.soLuong, 379);
  assert.equal(labelRow?.donGia, 350);
  assert.equal(labelRow?.apDungCho, "ao");
  const hangtagRow = scaledManPj.find((r) => r.maPL === "PL-117");
  assert.equal(hangtagRow?.tenPL, "Thẻ bài Man PJ");
  assert.equal(hangtagRow?.soLuong, 379);
  assert.equal(hangtagRow?.donGia, 750);
  assert.equal(hangtagRow?.apDungCho, "chung");
});

test("BoCoTron & BoTru strictly enforce 2 zippers (DAYKEO) per pant (e.g. 400 SP -> 800 zippers) and upgrade legacy v1 BOM", () => {
  const defaultBom = buildDefaultBomFromInventory(SAMPLE_KHO);
  assert.equal(defaultBom.find((b) => b.loaiSP === "BoCoTron" && b.maVT === "DAYKEO")?.soLuong1SP, 2);
  assert.equal(defaultBom.find((b) => b.loaiSP === "BoTru" && b.maVT === "DAYKEO")?.soLuong1SP, 2);

  // Legacy Supabase v1 BOM with BoTru DAYKEO = 1 must upgrade cleanly to 2
  const legacyV1: ProductBomItem[] = [
    { id: "BOM-BoCoTron-DAYKEO", loaiSP: "BoCoTron", targetType: "sku", maVT: "DAYKEO", tenVTThamChieu: "Dây kéo", boPhan: "quan", soLuong1SP: 1, dvtMacDinh: "sp", batBuoc: true, ghiChu: "", thuTu: 3 },
    { id: "BOM-BoTru-DAYKEO", loaiSP: "BoTru", targetType: "sku", maVT: "DAYKEO", tenVTThamChieu: "Dây kéo", boPhan: "quan", soLuong1SP: 1, dvtMacDinh: "sp", batBuoc: true, ghiChu: "", thuTu: 5 },
    { id: "BOM-BoTru-PL-110", loaiSP: "BoTru", targetType: "sku", maVT: "PL-110", tenVTThamChieu: "Thun quần", boPhan: "quan", soLuong1SP: 1, dvtMacDinh: "cái", batBuoc: true, ghiChu: "", thuTu: 4 },
  ];
  const upgraded = upgradeLegacyBoZipperRate(legacyV1);
  assert.equal(upgraded.changed, true);
  assert.equal(upgraded.items.find((b) => b.loaiSP === "BoCoTron")?.soLuong1SP, 2);
  assert.equal(upgraded.items.find((b) => b.loaiSP === "BoTru" && b.maVT === "DAYKEO")?.soLuong1SP, 2);

  for (const loaiSP of ["BoCoTron", "BoTru"] as const) {
    const resolved = resolveStrictBomLenhCatPhuLieu({
      loaiSP,
      tongSL: 400,
      dsMau: [{ ten: "TRẮNG", maVai: "VAI-01", slDuKien: 400 }],
      khoPhuLieuList: SAMPLE_KHO,
      bomItems: upgraded.items,
      hasBomConfig: true,
    });
    assert.equal(resolved.find((r) => r.maPL === "DAYKEO")?.soLuong, 800, `${loaiSP} must use 800 zippers for 400 SP`);

    const resolvedFallback = resolveStrictBomLenhCatPhuLieu({
      loaiSP,
      tongSL: 400,
      dsMau: [{ ten: "TRẮNG", maVai: "VAI-01", slDuKien: 400 }],
      khoPhuLieuList: SAMPLE_KHO,
      bomItems: [],
      hasBomConfig: false,
    });
    assert.equal(resolvedFallback.find((r) => r.maPL === "DAYKEO")?.soLuong, 800, `${loaiSP} fallback must use 800 zippers for 400 SP`);
  }
});
