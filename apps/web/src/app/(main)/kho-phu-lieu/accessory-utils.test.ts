import test from "node:test";
import assert from "node:assert/strict";
import {
  buildAccessoryProductImageDataUrl,
  buildKhoPhuLieuInsertPayload,
  buildKhoPhuLieuPatchPayload,
  buildKhoPhuLieuUpdatePayload,
  buildRemoteAccessoryRows,
  compactAccessoryForCache,
  computeNextAccessoryCode,
  hasLegacyReplacedAccessory,
  hydrateAccessoryNotesIntoList,
  isGenericFabricSwatchUrl,
  isLegacyOldPlBoItem,
  isLegacyReplacedAccessory,
  isStandardBoSku,
  isStandardNutSku,
  isSyncedExtraBoItem,
  mergeAccessoryInventory,
  parseAccessoryNote,
  reconcileBoAndNutWithKhoVai,
  resolveRemoteAccessoryMetadata,
  serializeAccessoryNote,
  type KhoAccessoryItem,
} from "./accessory-utils";
import { BO_CO_OFFICIAL_CATALOG, resolveBoCoCatalogImage } from "../../../lib/data/bo-co-images";

test("computeNextAccessoryCode skips existing PL-066 and respects max sequence and minCount", () => {
  assert.equal(computeNextAccessoryCode([], 65), "PL-066");
  assert.equal(computeNextAccessoryCode(["PL-066"], 65), "PL-067");
  assert.equal(
    computeNextAccessoryCode(["PL-001", "pl-066", "BO-01", "PL-067"], 10),
    "PL-068"
  );
  assert.equal(computeNextAccessoryCode(["PL-039", "PL-066"], 102), "PL-103");
});

test("parseAccessoryNote unwraps nested JSON metadata without recursion", () => {
  const nested = JSON.stringify({
    note: JSON.stringify({
      note: JSON.stringify({ note: "Nut den 4 lo", imageUrl: "" }),
      imageUrl: "https://cdn.example.com/a.jpg",
    }),
    imageUrl: "",
  });

  assert.deepEqual(parseAccessoryNote(nested), {
    note: "Nut den 4 lo",
    imageUrl: "https://cdn.example.com/a.jpg",
  });

  assert.deepEqual(parseAccessoryNote("Ghi chu [IMG:https://cdn.example.com/b.png]"), {
    note: "Ghi chu",
    imageUrl: "https://cdn.example.com/b.png",
  });
});

test("serializeAccessoryNote keeps plain text or single JSON object cleanly", () => {
  assert.equal(serializeAccessoryNote("", ""), null);
  assert.equal(serializeAccessoryNote("Chi may", ""), "Chi may");

  const alreadySerialized = JSON.stringify({
    note: "Day keo 20cm",
    imageUrl: "https://cdn.example.com/old.jpg",
  });
  assert.equal(
    serializeAccessoryNote(alreadySerialized, "https://cdn.example.com/new.jpg"),
    JSON.stringify({ note: "Day keo 20cm", imageUrl: "https://cdn.example.com/new.jpg" })
  );
});

test("buildKhoPhuLieuInsertPayload and UpdatePayload omit hinh_anh and clamp negatives", () => {
  const insertPayload = buildKhoPhuLieuInsertPayload({
    maVT: "PL-067",
    tenVT: "  Thun lung 3cm  ",
    loai: "Thun",
    mauSac: "",
    dvt: "m",
    donGia: -500,
    tonKho: 0,
    tonToiThieu: 0,
    soCayNhap: 0,
    tonCay: 0,
    tyLeHaoHut: 0,
    kho: "Kho phụ liệu",
    hinhAnh: "https://cdn.example.com/thun.jpg",
    ghiChu: "Loai tot",
  });

  assert.equal("hinh_anh" in insertPayload, false);
  assert.equal(insertPayload.sku, "PL-067");
  assert.equal(insertPayload.ten_vt, "Thun lung 3cm");
  assert.equal(insertPayload.loai, "Phu lieu");
  assert.equal(insertPayload.don_gia, 0);
  assert.equal(
    insertPayload.ghi_chu,
    JSON.stringify({ note: "Loai tot", imageUrl: "https://cdn.example.com/thun.jpg" })
  );

  const updatePayload = buildKhoPhuLieuUpdatePayload(
    {
      maVT: "PL-067",
      tenVT: "Thun lung 3cm",
      loai: "Thun",
      mauSac: "",
      dvt: "m",
      donGia: 2500,
      tonKho: 10,
      tonToiThieu: 2,
      soCayNhap: 0,
      tonCay: 0,
      tyLeHaoHut: 0,
      kho: "Kho phụ liệu",
      ghiChu: "Loai tot",
    },
    "https://cdn.example.com/cached.jpg"
  );
  assert.equal("hinh_anh" in updatePayload, false);
  assert.equal(
    updatePayload.ghi_chu,
    JSON.stringify({ note: "Loai tot", imageUrl: "https://cdn.example.com/cached.jpg" })
  );
  assert.equal(updatePayload.so_cay_nhap, 0);
  assert.equal(updatePayload.ton_cay, 0);
  assert.equal(updatePayload.ty_le_hao_hut, 0);
});

test("mergeAccessoryInventory preserves PL-* items even when loai is Bo cổ or Nút", () => {
  const base = {
    mauSac: "",
    dvt: "cái",
    donGia: 1000,
    tonKho: 10,
    tonToiThieu: 5,
  };
  const standardCatalog: KhoAccessoryItem[] = [
    { maVT: "BO-01", tenVT: "Bo Cổ Trơn - Đen", loai: "Bo cổ", ...base },
    { maVT: "NUT-01", tenVT: "Nút - Đen", loai: "Nút", ...base },
    { maVT: "PL-001", tenVT: "Chỉ may đen", loai: "Chỉ may", ...base },
  ];

  const remoteList: KhoAccessoryItem[] = [
    { maVT: "BO-01", tenVT: "Bo Cổ Trơn - Đen VIP", loai: "Bo cổ", ...base, tonKho: 250, donGia: 4500, ghiChu: "Hang moi" },
    { maVT: "B2D-01", tenVT: "Bo legacy", loai: "Bo cổ", ...base },
    { maVT: "NUT-99", tenVT: "Nút legacy", loai: "Nút", ...base },
    { maVT: "PL-071", tenVT: "Bo cổ phối sọc trắng", loai: "Bo cổ", ...base, mauSac: "Trắng", tonKho: 120 },
    { maVT: "PL-072", tenVT: "Nút ngọc trai", loai: "Nút", ...base, mauSac: "Trắng ngà", tonKho: 500 },
  ];

  const merged = mergeAccessoryInventory(remoteList, standardCatalog);
  const skus = merged.map((item) => item.maVT);

  assert.equal(skus.includes("B2D-01"), false);
  assert.equal(skus.includes("NUT-99"), false);
  assert.equal(skus.includes("PL-071"), true);
  assert.equal(skus.includes("PL-072"), true);
  assert.equal(merged.find((i) => i.maVT === "BO-01")?.tenVT, "Bo Cổ Trơn - Đen VIP");
  assert.equal(merged.find((i) => i.maVT === "BO-01")?.tonKho, 250);
  assert.equal(hasLegacyReplacedAccessory([merged.find((i) => i.maVT === "PL-071")!]), false);
});

test("buildKhoPhuLieuUpdatePayload clears imageUrl when hinhAnh is explicitly empty string", () => {
  const payload = buildKhoPhuLieuUpdatePayload(
    {
      maVT: "PL-071",
      tenVT: "Bo cổ mới",
      loai: "Bo cổ",
      mauSac: "Đen",
      dvt: "cái",
      donGia: 5000,
      tonKho: 80,
      tonToiThieu: 20,
      kho: "Kho phụ liệu",
      hinhAnh: "",
      ghiChu: "Chỉ giữ ghi chú",
    },
    "https://cdn.example.com/old.jpg"
  );

  assert.equal(payload.mau_sac, "Đen");
  assert.equal(payload.ton_kho, 80);
  assert.equal(payload.ton_toi_thieu, 20);
  assert.equal(payload.ghi_chu, "Chỉ giữ ghi chú");
});

test("mergeAccessoryInventory excludes deletedSkus across custom and default catalog items", () => {
  const base = {
    mauSac: "",
    dvt: "cái",
    donGia: 1000,
    tonKho: 10,
    tonToiThieu: 5,
  };
  const standardCatalog: KhoAccessoryItem[] = [
    { maVT: "BO-01", tenVT: "Bo Cổ Trơn - Đen", loai: "Bo cổ", ...base },
    { maVT: "NUT-01", tenVT: "Nút - Đen", loai: "Nút", ...base },
    { maVT: "BAOBI_GIAY", tenVT: "Bao bì + Giấy", loai: "Phụ liệu", ...base },
  ];
  const remoteList: KhoAccessoryItem[] = [
    { maVT: "PL-069", tenVT: "TEST", loai: "Phụ liệu khác", ...base },
    { maVT: "PL-110", tenVT: "Dây thun quần", loai: "Phụ liệu khác", ...base },
  ];

  const merged = mergeAccessoryInventory(remoteList, standardCatalog, ["PL-069", "bo-01", "BAOBI_GIAY"]);
  const skus = merged.map((item) => item.maVT);

  assert.equal(skus.includes("PL-069"), false);
  assert.equal(skus.includes("BO-01"), false);
  assert.equal(skus.includes("BAOBI_GIAY"), false);
  assert.equal(skus.includes("PL-110"), true);
  assert.equal(skus.includes("NUT-01"), true);
});

test("buildKhoPhuLieuPatchPayload omits sku and preserves updated fields cleanly", () => {
  const patch = buildKhoPhuLieuPatchPayload({
    maVT: "PL-110",
    tenVT: "  Thun quần bản 3cm  ",
    loai: "Thun",
    mauSac: "Trắng",
    dvt: "kg",
    donGia: 56000,
    tonKho: 185,
    tonToiThieu: 20,
    kho: "Kho phụ liệu",
    hinhAnh: "",
    ghiChu: "Mới cập nhật",
  });

  assert.equal("sku" in patch, false);
  assert.equal(patch.ten_vt, "Thun quần bản 3cm");
  assert.equal(patch.loai_chi_tiet, "Thun");
  assert.equal(patch.don_gia, 56000);
  assert.equal(patch.ton_kho, 185);
  assert.equal(patch.ton_toi_thieu, 20);
  assert.equal(patch.ghi_chu, "Mới cập nhật");
});

test("resolveRemoteAccessoryMetadata respects cleared remote note/image on F5", () => {
  const hydratedCleared = resolveRemoteAccessoryMetadata({
    noteHydrated: true,
    remoteNote: { note: "", imageUrl: "" },
    cachedNote: { note: "Ghi chu cu", imageUrl: "https://cdn.example.com/old.jpg" },
    cachedImage: "https://cdn.example.com/old.jpg",
    fallbackNote: "Chi phi co dinh",
    fallbackImage: "https://cdn.example.com/default.jpg",
  });

  assert.deepEqual(hydratedCleared, {
    ghiChu: "",
    hinhAnh: undefined,
  });

  const unhydratedFallback = resolveRemoteAccessoryMetadata({
    noteHydrated: false,
    cachedNote: { note: "Ghi chu cache", imageUrl: "" },
    cachedImage: "https://cdn.example.com/cached.jpg",
    fallbackNote: "Fallback note",
    fallbackImage: "https://cdn.example.com/default.jpg",
  });

  assert.deepEqual(unhydratedFallback, {
    ghiChu: "Ghi chu cache",
    hinhAnh: "https://cdn.example.com/cached.jpg",
  });
});

test("buildRemoteAccessoryRows immediately renders all remote categories & stock in Phase 1 before Phase 2 note hydration", () => {
  const standardCatalog: KhoAccessoryItem[] = [
    { maVT: "BO-01", tenVT: "Bo Cổ Trơn - TRẮNG", loai: "Bo cổ", mauSac: "TRẮNG", dvt: "bộ", donGia: 6000, tonKho: 0, tonToiThieu: 0 },
    { maVT: "NUT-01", tenVT: "Nút - TRẮNG", loai: "Nút", mauSac: "TRẮNG", dvt: "cái", donGia: 100, tonKho: 0, tonToiThieu: 0 },
    { maVT: "BAOBI_GIAY", tenVT: "Bao bì + Giấy", loai: "Phụ liệu", mauSac: "", dvt: "sp", donGia: 700, tonKho: 0, tonToiThieu: 0 },
  ];

  // Phase 1: lightweight query returns all 108 SKUs including Dây kéo, Nhãn, Bao bì, Phụ liệu khác with real stock
  const phase1 = buildRemoteAccessoryRows({
    remoteRows: [
      { sku: "BO-01", ten_vt: "Bo Cổ Trơn - TRẮNG", loai_chi_tiet: "Bo cổ", mau_sac: "TRẮNG", dvt: "bộ", don_gia: 6000, ton_kho: 500 },
      { sku: "DAYKEO", ten_vt: "Dây kéo", loai_chi_tiet: "Dây kéo", mau_sac: "", dvt: "sp", don_gia: 1400, ton_kho: 20000 },
      { sku: "PL-111", ten_vt: "Nhãn size ép Polomimin", loai_chi_tiet: "Nhãn", mau_sac: "", dvt: "cái", don_gia: 350, ton_kho: 20000 },
      { sku: "PL-112", ten_vt: "Bọc Zip", loai_chi_tiet: "Bao bì", mau_sac: "", dvt: "cái", don_gia: 900, ton_kho: 15000 },
      { sku: "PL-110", ten_vt: "Thun quần", loai_chi_tiet: "Phụ liệu khác", mau_sac: "", dvt: "cái", don_gia: 1200, ton_kho: 9000 },
    ],
    standardCatalog,
    cachedMap: new Map(),
    cachedImagesMap: { "PL-111": "https://cdn.example.com/cached-pl111.jpg" },
  });

  const categories = new Set(phase1.map((i) => i.loai));
  assert.equal(categories.has("Dây kéo"), true);
  assert.equal(categories.has("Nhãn"), true);
  assert.equal(categories.has("Bao bì"), true);
  assert.equal(categories.has("Phụ liệu khác"), true);
  assert.equal(phase1.find((i) => i.maVT === "PL-110")?.tonKho, 9000);
  assert.equal(phase1.find((i) => i.maVT === "PL-111")?.hinhAnh, "https://cdn.example.com/cached-pl111.jpg");

  // Simulate user bumping PL-110 stock before Phase 2 finishes; Phase 2 must preserve stock=9500 while hydrating note/image
  const userEdited = phase1.map((i) => (i.maVT === "PL-110" ? { ...i, tonKho: 9500 } : i));
  const phase2 = hydrateAccessoryNotesIntoList(
    userEdited,
    new Set(["PL-110", "PL-111"]),
    new Map([
      ["PL-110", { note: "Thun quần bản 3cm", imageUrl: "https://cdn.example.com/thun.jpg" }],
      ["PL-111", { note: "", imageUrl: "" }],
    ])
  );

  assert.equal(phase2.find((i) => i.maVT === "PL-110")?.tonKho, 9500);
  assert.equal(phase2.find((i) => i.maVT === "PL-110")?.ghiChu, "Thun quần bản 3cm");
  assert.equal(phase2.find((i) => i.maVT === "PL-110")?.hinhAnh, "https://cdn.example.com/thun.jpg");
  assert.equal(phase2.find((i) => i.maVT === "PL-111")?.hinhAnh, undefined);
});

test("compactAccessoryForCache strips inline base64 blobs while preserving URLs and stock fields", () => {
  const inlineItem = compactAccessoryForCache({
    maVT: "PL-080",
    tenVT: "Nhãn cổ",
    loai: "Nhãn",
    mauSac: "Đen",
    dvt: "cái",
    donGia: 500,
    tonKho: 3000,
    tonToiThieu: 200,
    hinhAnh: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAA",
    ghiChu: JSON.stringify({ note: "Nhãn cổ dệt", imageUrl: "data:image/png;base64,AAAA" }),
  });

  assert.equal(inlineItem.hinhAnh, undefined);
  assert.equal(inlineItem.ghiChu, "Nhãn cổ dệt");
  assert.equal(inlineItem.tonKho, 3000);
  assert.equal(inlineItem.loai, "Nhãn");

  const urlItem = compactAccessoryForCache({
    maVT: "PL-114",
    tenVT: "Thẻ bài",
    loai: "Nhãn",
    mauSac: "",
    dvt: "cái",
    donGia: 700,
    tonKho: 30000,
    tonToiThieu: 0,
    hinhAnh: "https://cdn.example.com/pl-114.jpg",
    ghiChu: "Ghi chú thẻ bài",
  });
  assert.equal(urlItem.hinhAnh, "https://cdn.example.com/pl-114.jpg");
  assert.equal(urlItem.ghiChu, "Ghi chú thẻ bài");
});

test("isGenericFabricSwatchUrl & buildAccessoryProductImageDataUrl render exact accessory product names on image instead of MẪU VẢI POLOMIN", () => {
  assert.equal(
    isGenericFabricSwatchUrl(
      "https://ejcuqyaiwabfygyesvxj.supabase.co/storage/v1/object/public/san-pham-media/kho-vai-moi/swatch_VAI-01.jpg"
    ),
    true
  );
  assert.equal(isGenericFabricSwatchUrl("/swatches/vai-16.jpg"), true);
  assert.equal(
    isGenericFabricSwatchUrl(
      "https://ejcuqyaiwabfygyesvxj.supabase.co/storage/v1/object/public/san-pham-media/kho-phu-lieu-PL-115-123.jpg"
    ),
    false
  );

  const examples = [
    { maVT: "PL-110", tenVT: "Thun quần", loai: "Phụ liệu khác", mauSac: "" },
    { maVT: "PL-113", tenVT: "Túi lót", loai: "Phụ liệu khác", mauSac: "" },
    { maVT: "NUT-01", tenVT: "Nút - TRẮNG", loai: "Nút", mauSac: "TRẮNG" },
    { maVT: "NUT-05", tenVT: "Nút - ĐẬU (BEIGE SW7036)", loai: "Nút", mauSac: "ĐẬU (BEIGE SW7036)" },
    { maVT: "BAOBI_GIAY", tenVT: "Bao bì Polomimin", loai: "Bao bì", mauSac: "" },
    { maVT: "PL-115", tenVT: "Bao bì ManPJ", loai: "Bao bì", mauSac: "" },
    { maVT: "DAYKEO", tenVT: "Dây kéo", loai: "Dây kéo", mauSac: "" },
    { maVT: "PL-114", tenVT: "Thẻ bài", loai: "Nhãn", mauSac: "" },
    { maVT: "PL-111", tenVT: "Nhãn size ép Polomimin", loai: "Nhãn", mauSac: "" },
  ];

  for (const item of examples) {
    const uri = buildAccessoryProductImageDataUrl(item);
    assert(uri.startsWith("data:image/svg+xml;charset=utf-8,"), `Expected SVG URI for ${item.maVT}`);
    const decoded = decodeURIComponent(uri.replace("data:image/svg+xml;charset=utf-8,", ""));
    assert(!decoded.includes("MẪU VẢI POLOMIN"), `Must NOT say MẪU VẢI POLOMIN on ${item.maVT}`);
    assert(decoded.includes(item.maVT), `Must include SKU ${item.maVT}`);
    // Every word of tenVT must appear across wrapped <text> elements
    for (const token of item.tenVT.split(/\s+/)) {
      const escaped = token.replace(/&/g, "&amp;");
      assert(decoded.includes(escaped), `Expected token "${token}" in SVG for ${item.maVT}`);
    }
  }
});

test("isStandardBoSku & isStandardNutSku strictly match 01..28 and exclude 29+", () => {
  assert.equal(isStandardBoSku("BO-01"), true);
  assert.equal(isStandardBoSku("BO-28"), true);
  assert.equal(isStandardBoSku("BO-29"), false);
  assert.equal(isStandardBoSku("BO-39"), false);
  assert.equal(isStandardNutSku("NUT-01"), true);
  assert.equal(isStandardNutSku("NUT-28"), true);
  assert.equal(isStandardNutSku("NUT-29"), false);
});

test("reconcileBoAndNutWithKhoVai preserves stock, cleans legacy/deleted #29-#39, and adds missing Kho Vai colors", () => {
  const standardCatalog: KhoAccessoryItem[] = [
    {
      maVT: "BO-01",
      tenVT: "Bo Cổ Trơn - TRẮNG",
      loai: "Bo cổ",
      mauSac: "TRẮNG",
      dvt: "bộ",
      donGia: 6000,
      tonKho: 0,
      tonToiThieu: 0,
    },
    {
      maVT: "NUT-01",
      tenVT: "Nút - TRẮNG",
      loai: "Nút",
      mauSac: "TRẮNG",
      dvt: "bộ",
      donGia: 1000,
      tonKho: 0,
      tonToiThieu: 0,
    },
  ];

  const currentInventory: KhoAccessoryItem[] = [
    {
      maVT: "BO-01",
      tenVT: "Bo Cổ Trơn - TRẮNG",
      loai: "Bo cổ",
      mauSac: "TRẮNG",
      dvt: "bộ",
      donGia: 6500,
      tonKho: 820,
      tonToiThieu: 50,
      hinhAnh: "https://cdn.example.com/custom-bo-01.jpg",
    },
    {
      maVT: "NUT-01",
      tenVT: "Nút - TRẮNG",
      loai: "Nút",
      mauSac: "TRẮNG",
      dvt: "bộ",
      donGia: 1000,
      tonKho: 4500,
      tonToiThieu: 200,
    },
    // Legacy/extra BO-29 & deleted PL-099 should be cleaned
    {
      maVT: "BO-29",
      tenVT: "Bo Cổ - Cũ #29",
      loai: "Bo cổ",
      mauSac: "TÍM CŨ",
      dvt: "bộ",
      donGia: 6000,
      tonKho: 0,
      tonToiThieu: 0,
    },
    {
      maVT: "PL-099",
      tenVT: "Bo cũ đã xóa",
      loai: "Bo cổ",
      mauSac: "XANH CŨ",
      dvt: "bộ",
      donGia: 6000,
      tonKho: 0,
      tonToiThieu: 0,
    },
    {
      maVT: "PL-100",
      tenVT: "Bo Cổ Trơn - XANH LÁ",
      loai: "Bo cổ",
      mauSac: "XANH LÁ",
      dvt: "bộ",
      donGia: 6000,
      tonKho: 40,
      tonToiThieu: 0,
    },
  ];

  const result = reconcileBoAndNutWithKhoVai({
    currentInventory,
    standardCatalog,
    fabrics: [
      { sku: "VAI-01", ten_vt: "VẢI TRẮNG", mau_sac: "TRẮNG" },
      { sku: "VAI-31", ten_vt: "VẢI XANH LÁ", mau_sac: "XANH LÁ" }, // Đã có PL-100 -> không tạo trùng
      { sku: "VAI-34", ten_vt: "VẢI ĐỎ 112", mau_sac: "ĐỎ 112" },    // Còn thiếu -> bổ sung mới
    ],
    deletedSkus: ["PL-099"],
    remoteAllSkus: ["PL-100"],
  });

  // Live stock and custom image preserved on BO-01 and NUT-01
  const bo01 = result.nextInventory.find((i) => i.maVT === "BO-01");
  assert.equal(bo01?.tonKho, 820);
  assert.equal(bo01?.donGia, 6500);
  assert.equal(bo01?.tonToiThieu, 50);
  assert.equal(bo01?.hinhAnh, "https://cdn.example.com/custom-bo-01.jpg");
  assert.equal(result.nextInventory.find((i) => i.maVT === "NUT-01")?.tonKho, 4500);

  // Legacy BO-29 & deleted PL-099 removed and queued for Supabase deletion
  assert.equal(result.nextInventory.some((i) => i.maVT === "BO-29"), false);
  assert.equal(result.nextInventory.some((i) => i.maVT === "PL-099"), false);
  assert.equal(result.skusToDeleteRemote.includes("BO-29"), true);
  assert.equal(result.skusToDeleteRemote.includes("PL-099"), true);

  // Missing color VAI-34 added cleanly with sequential BO-02 SKU without duplicating VAI-31 (already PL-100)
  assert.equal(result.addedBoCount, 1);
  const addedDo112 = result.nextInventory.find((i) => i.mauSac === "ĐỎ 112");
  assert.ok(addedDo112, "Expected missing fabric color ĐỎ 112 to be added to Bo Cổ");
  assert.equal(addedDo112?.maVT, "BO-02");
  assert.equal(addedDo112?.loai, "Bo cổ");
  assert.equal(addedDo112?.tenVT, "Bo Cổ Trơn - ĐỎ 112");
  assert.equal(result.nextInventory.filter((i) => i.mauSac === "XANH LÁ").length, 1);
});

test("reconcileBoAndNutWithKhoVai renumbers active Kho Vai TP collars sequentially BO-01..BO-N while preserving live stock by color", () => {
  const currentInventory: KhoAccessoryItem[] = [
    { maVT: "BO-01", tenVT: "Bo Cổ Trơn - TRẮNG", loai: "Bo cổ", mauSac: "TRẮNG", dvt: "bộ", donGia: 5000, tonKho: 0, tonToiThieu: 0 },
    { maVT: "BO-05", tenVT: "Bo Cổ Trơn - ĐẬU (BEIGE SW7036)", loai: "Bo cổ", mauSac: "ĐẬU (BEIGE SW7036)", dvt: "bộ", donGia: 5000, tonKho: 160, tonToiThieu: 0 },
    { maVT: "BO-06", tenVT: "Bo Cổ Trơn - XÁM 005", loai: "Bo cổ", mauSac: "XÁM 005", dvt: "bộ", donGia: 5000, tonKho: 0, tonToiThieu: 0 },
    { maVT: "BO-08", tenVT: "Bo Cổ Trơn - RÊU", loai: "Bo cổ", mauSac: "RÊU", dvt: "bộ", donGia: 5000, tonKho: 926, tonToiThieu: 0 },
    { maVT: "BO-20", tenVT: "Bo Cổ Trơn - XÁM CHÌ 066", loai: "Bo cổ", mauSac: "XÁM CHÌ 066", dvt: "bộ", donGia: 6000, tonKho: 0, tonToiThieu: 0 },
    { maVT: "BO-28", tenVT: "Bo Cổ Trơn - TRẮNG IN", loai: "Bo cổ", mauSac: "TRẮNG IN", dvt: "bộ", donGia: 5000, tonKho: 0, tonToiThieu: 0 },
    { maVT: "BO-31", tenVT: "Bo Cổ Trơn - XANH LÁ 15", loai: "Bo cổ", mauSac: "XANH LÁ 15", dvt: "bộ", donGia: 5000, tonKho: 92, tonToiThieu: 0 },
    { maVT: "BO-36", tenVT: "Bo Cổ Trơn - XÁM GHI SALE", loai: "Bo cổ", mauSac: "XÁM GHI SALE", dvt: "bộ", donGia: 5000, tonKho: 0, tonToiThieu: 0 },
    { maVT: "PL-130", tenVT: "Bo sale", loai: "Bo cổ", mauSac: "", dvt: "bộ", donGia: 5000, tonKho: 4910, tonToiThieu: 0 },
  ];

  const fabrics = [
    { sku: "VAI-01", ten_vt: "TRẮNG", mau_sac: "TRẮNG" },
    { sku: "VAI-06", ten_vt: "XÁM 005", mau_sac: "XÁM 005" },
    { sku: "VAI-08", ten_vt: "RÊU", mau_sac: "RÊU" },
    { sku: "VAI-20", ten_vt: "XÁM CHÌ 066", mau_sac: "XÁM CHÌ 066" },
    { sku: "VAI-28", ten_vt: "Vải TRẮNG 075", mau_sac: "TRẮNG 075" },
    { sku: "VAI-31", ten_vt: "XANH LÁ 15", mau_sac: "XANH LÁ 15" },
    { sku: "VAI-36", ten_vt: "KEM VÀNG", mau_sac: "KEM VÀNG" },
  ];

  const res = reconcileBoAndNutWithKhoVai({
    currentInventory,
    standardCatalog: [],
    fabrics,
  });

  const skus = res.nextInventory.map((i) => i.maVT);
  assert.deepEqual(skus.filter((s) => s.startsWith("BO-")), ["BO-01", "BO-02", "BO-03", "BO-04", "BO-05", "BO-06", "BO-07"]);
  assert.equal(skus.includes("PL-130"), true);
  // RÊU moved from BO-08 -> BO-03 while preserving tonKho=926! XANH LÁ 15 moved BO-31 -> BO-06 preserving tonKho=92!
  const reu = res.nextInventory.find((i) => i.maVT === "BO-03");
  assert.equal(reu?.mauSac, "RÊU");
  assert.equal(reu?.tonKho, 926);
  const xanhLa = res.nextInventory.find((i) => i.maVT === "BO-06");
  assert.equal(xanhLa?.mauSac, "XANH LÁ 15");
  assert.equal(xanhLa?.tonKho, 92);
  assert.equal(xanhLa?.hinhAnh, "/company/bo-co/bo-23.png");
  assert.equal(res.nextInventory.find((i) => i.maVT === "BO-05")?.mauSac, "TRẮNG 075");
  assert.equal(res.nextInventory.find((i) => i.maVT === "BO-05")?.hinhAnh, "/company/bo-co/bo-22.png");
  assert.equal(res.nextInventory.find((i) => i.maVT === "BO-07")?.mauSac, "KEM VÀNG");
  assert.equal(res.nextInventory.find((i) => i.maVT === "BO-07")?.hinhAnh, "/company/bo-co/bo-27.png");
  assert.equal(res.skusToDeleteRemote.includes("BO-08"), true);
  assert.equal(res.skusToDeleteRemote.includes("BO-20"), true);
  assert.equal(res.skusToDeleteRemote.includes("BO-31"), true);
});

test("legacy PL-001..PL-039 old BO items (#29-#67) are purged while synced BO-31+ & custom PL items survive F5", () => {
  const standardCatalog: KhoAccessoryItem[] = [
    {
      maVT: "BO-01",
      tenVT: "Bo Cổ Trơn - TRẮNG",
      loai: "Bo cổ",
      mauSac: "TRẮNG",
      dvt: "bộ",
      donGia: 6000,
      tonKho: 820,
      tonToiThieu: 0,
    },
  ];

  // Confirm classification rules
  assert.equal(isLegacyOldPlBoItem({ maVT: "PL-001", tenVT: "BO TRẮNG", loai: "Bo cổ" }), true);
  assert.equal(isLegacyOldPlBoItem({ maVT: "PL-039", tenVT: "BO ĐỎ", loai: "Bo cổ" }), true);
  assert.equal(isLegacyOldPlBoItem({ maVT: "PL-005", tenVT: "Chỉ may", loai: "Chỉ may" }), false);
  assert.equal(isLegacyOldPlBoItem({ maVT: "PL-071", tenVT: "Bo cổ phối sọc trắng", loai: "Bo cổ" }), false);
  assert.equal(isSyncedExtraBoItem({ maVT: "BO-31", tenVT: "Bo Cổ Trơn - XANH LÁ", loai: "Bo cổ" }), true);
  assert.equal(isLegacyReplacedAccessory({ maVT: "BO-31", tenVT: "Bo Cổ Trơn - XANH LÁ", loai: "Bo cổ" }), false);
  assert.equal(isLegacyReplacedAccessory({ maVT: "PL-003", tenVT: "BO CAFE", loai: "Bo cổ" }), true);

  const phase1 = buildRemoteAccessoryRows({
    remoteRows: [
      { sku: "BO-01", ten_vt: "Bo Cổ Trơn - TRẮNG", loai_chi_tiet: "Bo cổ", mau_sac: "TRẮNG", dvt: "bộ", don_gia: 6000, ton_kho: 820 },
      { sku: "BO-31", ten_vt: "Bo Cổ Trơn - XANH LÁ", loai_chi_tiet: "Bo cổ", mau_sac: "XANH LÁ", dvt: "bộ", don_gia: 6000, ton_kho: 50 },
      { sku: "PL-001", ten_vt: "BO TRẮNG", loai_chi_tiet: "Bo cổ", mau_sac: "", dvt: "bộ", don_gia: 6000, ton_kho: 320 },
      { sku: "PL-003", ten_vt: "BO CAFE", loai_chi_tiet: "Bo cổ", mau_sac: "", dvt: "bộ", don_gia: 6000, ton_kho: 400 },
      { sku: "PL-039", ten_vt: "BO ĐEN", loai_chi_tiet: "Bo cổ", mau_sac: "", dvt: "bộ", don_gia: 6000, ton_kho: 0 },
      { sku: "PL-071", ten_vt: "Bo cổ phối sọc trắng", loai_chi_tiet: "Bo cổ", mau_sac: "TRẮNG", dvt: "bộ", don_gia: 6000, ton_kho: 120 },
    ],
    standardCatalog,
    cachedMap: new Map(),
    cachedImagesMap: {},
  });

  const skus = phase1.map((i) => i.maVT);
  assert.equal(skus.includes("BO-01"), true);
  assert.equal(skus.includes("BO-31"), true);
  assert.equal(skus.includes("PL-071"), true);
  assert.equal(skus.includes("PL-001"), false);
  assert.equal(skus.includes("PL-003"), false);
  assert.equal(skus.includes("PL-039"), false);
});

test("resolveBoCoCatalogImage covers all 24 official collar colors, prioritizes color over misnamed SKU, and skips striped Bo soc", () => {
  assert.equal(BO_CO_OFFICIAL_CATALOG.length, 24);

  // Color-first priority: BO-26 misnamed XANH LÁ 15 resolves to bo-23.png, NOT gray bo-26.png
  assert.equal(
    resolveBoCoCatalogImage({
      maVT: "BO-26",
      tenVT: "Bo Cổ Trơn - XANH LÁ 15",
      loai: "Bo cổ",
      mauSac: "XANH LÁ 15",
    }),
    "/company/bo-co/bo-23.png"
  );

  // Official colors & aliases (sequential BO-01..BO-27)
  assert.equal(resolveBoCoCatalogImage({ maVT: "BO-03", tenVT: "Bo Cổ Trơn - KEM 029", mauSac: "KEM 029" }), "/company/bo-co/bo-03.png");
  assert.equal(resolveBoCoCatalogImage({ maVT: "BO-11", tenVT: "Bo Cổ Trơn - ĐEN CM", mauSac: "ĐEN CM" }), "/company/bo-co/bo-11.png");
  assert.equal(resolveBoCoCatalogImage({ maVT: "BO-15", tenVT: "Bo Cổ Trơn - CÀ PHÊ 03", mauSac: "CÀ PHÊ 03" }), "/company/bo-co/bo-15.png");
  assert.equal(resolveBoCoCatalogImage({ maVT: "BO-20", tenVT: "Bo Cổ Trơn - XÁM NHẠT 05", mauSac: "XÁM NHẠT 05" }), "/company/bo-co/bo-20.png");
  assert.equal(resolveBoCoCatalogImage({ maVT: "BO-24", tenVT: "Bo Cổ Trơn - BEGI", mauSac: "BEGI" }), "/company/bo-co/bo-24.png");
  assert.equal(resolveBoCoCatalogImage({ maVT: "BO-25", tenVT: "Bo Cổ Trơn - ĐỎ ĐÔ - BM45", mauSac: "ĐỎ ĐÔ - BM45" }), "/company/bo-co/bo-25.png");
  assert.equal(resolveBoCoCatalogImage({ maVT: "BO-26", tenVT: "Bo Cổ Trơn - XÁM GHI", mauSac: "XÁM GHI" }), "/company/bo-co/bo-26.png");
  assert.equal(resolveBoCoCatalogImage({ maVT: "BO-27", tenVT: "Bo Cổ Trơn - KEM VÀNG", mauSac: "KEM VÀNG" }), "/company/bo-co/bo-27.png");

  // Striped Bo soc must return null so its own striped SVG/uploaded image stays intact
  assert.equal(
    resolveBoCoCatalogImage({
      maVT: "BO-SOC-001",
      tenVT: "Bo Cổ Sọc - Trắng Sọc Đen",
      loai: "Bo sọc",
      mauSac: "Trắng / Đen",
    }),
    null
  );

  // Remote hydration must replace legacy fabric swatches with official Bo co PNGs while preserving custom uploaded URLs
  const phase1 = buildRemoteAccessoryRows({
    remoteRows: [
      { sku: "BO-01", ten_vt: "Bo Cổ Trơn - TRẮNG", loai_chi_tiet: "Bo cổ", mau_sac: "TRẮNG", dvt: "bộ", don_gia: 6000, ton_kho: 120 },
      { sku: "BO-23", ten_vt: "Bo Cổ Trơn - XANH LÁ 15", loai_chi_tiet: "Bo cổ", mau_sac: "XANH LÁ 15", dvt: "bộ", don_gia: 6000, ton_kho: 92 },
    ],
    standardCatalog: [
      { maVT: "BO-01", tenVT: "Bo Cổ Trơn - TRẮNG", loai: "Bo cổ", mauSac: "TRẮNG", dvt: "bộ", donGia: 6000, tonKho: 0, tonToiThieu: 0, hinhAnh: "/company/bo-co/bo-01.png" },
      { maVT: "BO-23", tenVT: "Bo Cổ Trơn - XANH LÁ 15", loai: "Bo cổ", mauSac: "XANH LÁ 15", dvt: "bộ", donGia: 6000, tonKho: 0, tonToiThieu: 0, hinhAnh: "/company/bo-co/bo-23.png" },
    ],
    cachedMap: new Map(),
    cachedImagesMap: {
      "BO-01": "https://ejcuqyaiwabfygyesvxj.supabase.co/storage/v1/object/public/san-pham-media/kho-vai-moi/swatch_VAI-01.jpg",
      "BO-23": "/company/bo-co/bo-35.png",
    },
  });
  assert.equal(phase1.find((i) => i.maVT === "BO-01")?.hinhAnh, "/company/bo-co/bo-01.png");
  assert.equal(phase1.find((i) => i.maVT === "BO-23")?.hinhAnh, "/company/bo-co/bo-23.png");

  const phase2 = hydrateAccessoryNotesIntoList(
    phase1,
    new Set(["BO-01", "BO-23"]),
    new Map([
      ["BO-01", { note: "Đồng bộ từ vải VAI-01 (TRẮNG)", imageUrl: "/swatches/vai-01.jpg" }],
      ["BO-23", { note: "Đồng bộ từ vải VAI-31", imageUrl: "https://cdn.example.com/custom-real-bo23.jpg" }],
    ])
  );
  assert.equal(phase2.find((i) => i.maVT === "BO-01")?.hinhAnh, "/company/bo-co/bo-01.png");
  assert.equal(phase2.find((i) => i.maVT === "BO-23")?.hinhAnh, "https://cdn.example.com/custom-real-bo23.jpg");
});
