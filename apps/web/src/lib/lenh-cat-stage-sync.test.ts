import assert from "node:assert/strict";
import test from "node:test";
import type { MauVai, PhanCongGiaCong } from "./data/lenh-cat-store";
import type { KhoVai } from "./data/real-data";
import {
  applySelectedFabricToMau,
  buildUniqueFabricColorChoices,
  filterFabricColorChoices,
  filterKhoVaiOptions,
  findFabricColorChoice,
  isMayAoStageEntry,
  isMayQuanStageEntry,
  mergeManualOutsourceIntoTemplateStages,
  resolveFabricColorForSku,
  updateStageEntryInPhanCong,
  upsertOutsourceStageInPhanCong,
} from "./lenh-cat-stage-sync";

function makeStage(
  id: string,
  tenCongDoan: string,
  nguoiMa = "",
  nguoiTen = "",
  donGia = 0
): PhanCongGiaCong[number] {
  return {
    id,
    tenCongDoan,
    loaiNguoi: nguoiMa.startsWith("GC-") ? "xuong_ngoai" : "noi_bo",
    nguoiMa,
    nguoiTen,
    donGia,
    soLuong: 0,
    thanhTien: 0,
    daThanhToan: 0,
    conLai: 0,
    trangThaiTT: "chua_tra",
  };
}

test("upsertOutsourceStageInPhanCong updates May Ao, May Quan, In/Theu even on custom template IDs without duplicating rows", () => {
  const customTemplate: PhanCongGiaCong = [
    makeStage("cd_1", "Cắt bộ", "XUONG_NHA", "Xưởng nhà", 2300),
    makeStage("cd_2", "In/Thêu", "GC-IN-006", "Xưởng thêu anh Vui", 1500),
    makeStage("cd_3", "May áo", "GC-TRON-001", "Xưởng may tròn anh Trai", 13000),
    makeStage("cd_4", "May quần", "GC-QUAN-001", "Xưởng may quần chị Dung", 9500),
    makeStage("cd_5", "QC (Kiểm hàng)", "TO_QC", "Tổ QC", 500),
  ];

  let next = upsertOutsourceStageInPhanCong(
    customTemplate,
    "may_ao",
    { nguoiMa: "GC-ALL-01", nguoiTen: "Xưởng may anh Long" },
    "BoCoTron"
  );
  next = upsertOutsourceStageInPhanCong(next, "may_ao", { donGia: 9000 }, "BoCoTron");
  next = upsertOutsourceStageInPhanCong(next, "may_quan", { donGia: 10000 }, "BoCoTron");
  next = upsertOutsourceStageInPhanCong(
    next,
    "in_theu",
    { nguoiMa: "GC-IN-007", nguoiTen: "Xưởng in anh Trung Nha Trang", donGia: 1800 },
    "BoCoTron"
  );

  assert.equal(next.length, 5, "Must update existing rows in place, never append duplicate stages");
  const inTheu = next.find((s) => s.id === "cd_2");
  const mayAo = next.find((s) => s.id === "cd_3");
  const mayQuan = next.find((s) => s.id === "cd_4");
  assert.equal(inTheu?.nguoiMa, "GC-IN-007");
  assert.equal(inTheu?.donGia, 1800);
  assert.equal(mayAo?.nguoiMa, "GC-ALL-01");
  assert.equal(mayAo?.nguoiTen, "Xưởng may anh Long");
  assert.equal(mayAo?.donGia, 9000);
  assert.equal(mayAo?.loaiNguoi, "xuong_ngoai");
  assert.equal(mayQuan?.donGia, 10000);

  assert.equal(isMayAoStageEntry(mayAo!), true);
  assert.equal(isMayAoStageEntry(mayQuan!), false);
  assert.equal(isMayQuanStageEntry(mayQuan!), true);
});

test("upsertOutsourceStageInPhanCong inserts stages in workflow order when starting from empty phanCong", () => {
  let stages: PhanCongGiaCong = [];
  stages = upsertOutsourceStageInPhanCong(
    stages,
    "may_quan",
    { nguoiMa: "GC-QUAN-001", nguoiTen: "Xưởng may quần chị Dung", donGia: 10000 },
    "BoCoTron"
  );
  stages = upsertOutsourceStageInPhanCong(
    stages,
    "may_ao",
    { nguoiMa: "GC-ALL-01", nguoiTen: "Xưởng may anh Long", donGia: 9000 },
    "BoCoTron"
  );
  stages = upsertOutsourceStageInPhanCong(
    stages,
    "in_theu",
    { donGia: 1500, inTheuType: "In", loaiInTheu: "bo" },
    "BoCoTron"
  );

  assert.deepEqual(
    stages.map((s) => s.id),
    ["in_theu", "may_ao", "may_quan"]
  );
  assert.equal(stages[0]?.donGia, 1500);
  assert.equal(stages[1]?.nguoiMa, "GC-ALL-01");
  assert.equal(stages[2]?.donGia, 10000);
});

test("mergeManualOutsourceIntoTemplateStages preserves user-selected outsource stages when template is chosen afterwards", () => {
  let manual: PhanCongGiaCong = [];
  manual = upsertOutsourceStageInPhanCong(
    manual,
    "may_ao",
    { nguoiMa: "GC-ALL-01", nguoiTen: "Xưởng may anh Long", donGia: 9000 },
    "BoCoTron"
  );
  manual = upsertOutsourceStageInPhanCong(
    manual,
    "may_quan",
    { nguoiMa: "GC-QUAN-004", nguoiTen: "Xưởng may quần chị Hương", donGia: 10500 },
    "BoCoTron"
  );

  const template: PhanCongGiaCong = [
    makeStage("cat", "Cắt bộ", "XUONG_NHA", "Xưởng nhà", 2300),
    makeStage("in_theu", "In/Thêu", "GC-IN-007", "Xưởng in anh Trung Nha Trang", 1500),
    makeStage("may_ao", "May áo", "GC-TRON-001", "Xưởng may tròn anh Trai", 13000),
    makeStage("may_quan", "May quần", "GC-QUAN-001", "Xưởng may quần chị Dung", 9500),
    makeStage("qc", "QC (Kiểm hàng)", "TO_QC", "Tổ QC", 500),
  ];

  const merged = mergeManualOutsourceIntoTemplateStages(template, manual, "BoCoTron");
  assert.equal(merged.length, 5);
  assert.equal(merged.find((s) => s.id === "cat")?.nguoiMa, "XUONG_NHA");
  assert.equal(merged.find((s) => s.id === "in_theu")?.nguoiMa, "GC-IN-007");
  assert.equal(merged.find((s) => s.id === "may_ao")?.nguoiMa, "GC-ALL-01");
  assert.equal(merged.find((s) => s.id === "may_ao")?.donGia, 9000);
  assert.equal(merged.find((s) => s.id === "may_quan")?.nguoiMa, "GC-QUAN-004");
  assert.equal(merged.find((s) => s.id === "may_quan")?.donGia, 10500);
});

test("resolveFabricColorForSku and filterKhoVaiOptions match fabric color names accurately", () => {
  const kho: KhoVai[] = [
    { maVT: "VAI-11", tenVT: "Vải CỔ VỊT 012", loai: "Vải", dvt: "kg", donGia: 74000, tonKho: 400, tonToiThieu: 0, kho: "Kho vải", mauSac: "CỔ VỊT 012", ghiChu: "", soCayNhap: 20, tonCay: 20, maMoi: "VAI-11", mauChuan: "CỔ VỊT 012" },
    { maVT: "VAI-17", tenVT: "Vải CÀ PHÊ", loai: "Vải", dvt: "kg", donGia: 74000, tonKho: 400, tonToiThieu: 0, kho: "Kho vải", mauSac: "CÀ PHÊ", ghiChu: "", soCayNhap: 20, tonCay: 20, maMoi: "VAI-17", mauChuan: "CÀ PHÊ" },
    { maVT: "VAI-23", tenVT: "Vải XANH NHỚT 069", loai: "Vải", dvt: "kg", donGia: 74000, tonKho: 200, tonToiThieu: 0, kho: "Kho vải", mauSac: "XANH NHỚT 069", ghiChu: "", soCayNhap: 10, tonCay: 10, maMoi: "VAI-23", mauChuan: "XANH NHỚT 069" },
  ];

  assert.equal(resolveFabricColorForSku(kho[0]), "CỔ VỊT 012");
  assert.equal(resolveFabricColorForSku(kho[1]), "CÀ PHÊ");

  assert.deepEqual(
    filterKhoVaiOptions(kho, "co vit 012").map((k) => k.maVT),
    ["VAI-11"]
  );
  assert.deepEqual(
    filterKhoVaiOptions(kho, "vai-17").map((k) => k.maVT),
    ["VAI-17"]
  );
  assert.deepEqual(
    filterKhoVaiOptions(kho, "xanh nhot").map((k) => k.maVT),
    ["VAI-23"]
  );
});

test("applySelectedFabricToMau syncs both ten and maSKU when choosing Ao fabric without breaking Quan fabric", () => {
  const vaiKem: KhoVai = {
    maVT: "VAI-03",
    tenVT: "KEM 029",
    loai: "Vải",
    dvt: "kg",
    donGia: 74000,
    tonKho: 400,
    tonToiThieu: 0,
    kho: "Kho vải",
    mauSac: "KEM 029",
    ghiChu: "",
    soCayNhap: 20,
    tonCay: 20,
    maMoi: "VAI-03",
    mauChuan: "KEM 029",
  };
  const vaiQuanDen: KhoVai = {
    maVT: "VAI-12",
    tenVT: "XANH ĐEN CM",
    loai: "Vải",
    dvt: "kg",
    donGia: 74000,
    tonKho: 400,
    tonToiThieu: 0,
    kho: "Kho vải",
    mauSac: "XANH ĐEN CM",
    ghiChu: "",
    soCayNhap: 20,
    tonCay: 20,
    maMoi: "VAI-12",
    mauChuan: "XANH ĐEN CM",
  };

  // Trường hợp màu có sẵn "TRẮNG" (từ danh mục SP), đổi ÁO - Kho Vải sang KEM 029
  const initialMau: MauVai = {
    ten: "TRẮNG",
    maSKU: "",
    maVai: "",
    dinhMuc: 0.28,
    slDuKien: 92,
    ghiChu: "",
    img: "https://example.com/ao.jpg",
    phanBoSize: [],
  };

  const afterAo = applySelectedFabricToMau(initialMau, vaiKem, "ao");
  assert.equal(afterAo.ten, "KEM 029");
  assert.equal(afterAo.maSKU, "KEM 029");
  assert.equal(afterAo.maVai, "VAI-03");
  assert.equal(afterAo.donGiaVai, 74000);
  assert.equal(afterAo.img, "https://example.com/ao.jpg");

  // Chọn QUẦN - Kho Vải sau đó phải giữ nguyên tên màu & SKU của ÁO
  const afterQuan = applySelectedFabricToMau(afterAo, vaiQuanDen, "quan");
  assert.equal(afterQuan.ten, "KEM 029");
  assert.equal(afterQuan.maSKU, "KEM 029");
  assert.equal(afterQuan.maVaiQuan, "VAI-12");
  assert.equal(afterQuan.donGiaVaiQuan, 74000);
});

test("updateStageEntryInPhanCong updates In/Theu & May Ao assignee and rate cleanly without side effects", () => {
  const stages: PhanCongGiaCong = [
    makeStage("cat", "Cắt áo", "XUONG_NHA", "Xưởng nhà", 0),
    makeStage("in_theu", "In/Thêu", "GC-IN-004", "Xưởng in chuyển nhiệt Tiến Đạt", 5000),
    makeStage("may_ao", "May áo", "GC-TRU-006", "Xưởng may trụ cô Cúc", 13500),
  ];

  const afterInTheu = updateStageEntryInPhanCong(
    stages,
    { id: "in_theu", tenCongDoan: "In/Thêu" },
    { nguoiMa: "GC-IN-006", nguoiTen: "Xưởng thêu anh Vui", donGia: 1500 }
  );
  const afterMayAo = updateStageEntryInPhanCong(
    afterInTheu,
    { id: "may_ao", tenCongDoan: "May áo" },
    { nguoiMa: "NV01", nguoiTen: "Tổ may nội bộ", donGia: 9000 }
  );

  assert.equal(afterMayAo[1].nguoiMa, "GC-IN-006");
  assert.equal(afterMayAo[1].nguoiTen, "Xưởng thêu anh Vui");
  assert.equal(afterMayAo[1].donGia, 1500);
  assert.equal(afterMayAo[1].loaiNguoi, "xuong_ngoai");

  assert.equal(afterMayAo[2].nguoiMa, "NV01");
  assert.equal(afterMayAo[2].nguoiTen, "Tổ may nội bộ");
  assert.equal(afterMayAo[2].donGia, 9000);
  assert.equal(afterMayAo[2].loaiNguoi, "noi_bo");

  // Original input array remains immutable
  assert.equal(stages[1].nguoiMa, "GC-IN-004");
  assert.equal(stages[2].donGia, 13500);
});

test("buildUniqueFabricColorChoices va filterFabricColorChoices loc dung mau bo co tu Kho Vai", () => {
  const khoSample = [
    {
      maVT: "VAI-18",
      tenVT: "Vải Cỏ Úa 044",
      mauSac: "CỎ ÚA 044",
      maMau: "#555837",
      donGia: 71786,
      tonKho: 158,
      kho: "Kho Vải",
      dvt: "kg",
      tonToiThieu: 0,
      loai: "Vải",
      soCayNhap: 10,
      tonCay: 10,
    },
    {
      maVT: "VAI-22",
      tenVT: "Vải Bò 068",
      mauSac: "BÒ 068",
      maMau: "#2F3D34",
      donGia: 76825,
      tonKho: 391,
      kho: "Kho Vải",
      dvt: "kg",
      tonToiThieu: 0,
      loai: "Vải",
      soCayNhap: 20,
      tonCay: 20,
    },
    {
      maVT: "VAI-29",
      tenVT: "Vải Cà Phê 03",
      mauSac: "CÀ PHÊ 03",
      maMau: "#6E4A35",
      donGia: 74000,
      tonKho: 0,
      kho: "Kho Vải",
      dvt: "kg",
      tonToiThieu: 0,
      loai: "Vải",
      soCayNhap: 0,
      tonCay: 0,
    },
    {
      maVT: "VAI-22B",
      tenVT: "Vải Bò 068 lô 2",
      mauSac: "BÒ 068",
      donGia: 76825,
      tonKho: 25,
      kho: "Kho Vải",
      dvt: "kg",
      tonToiThieu: 0,
      loai: "Vải",
      soCayNhap: 1,
      tonCay: 1,
    },
  ] as KhoVai[];

  const choices = buildUniqueFabricColorChoices(khoSample);
  assert.equal(choices.length, 3);
  // Còn tồn kho lên trước, cộng dồn tồn kho khi trùng tên màu
  assert.equal(choices[0].colorName, "BÒ 068");
  assert.equal(choices[0].tonKho, 416);
  assert.equal(choices[0].maMau, "#2F3D34");
  assert.equal(choices[2].colorName, "CÀ PHÊ 03");
  assert.equal(choices[2].tonKho, 0);

  // Tìm kiếm không dấu theo tên màu hoặc mã VAI
  assert.equal(filterFabricColorChoices(choices, "ca phe").length, 1);
  assert.equal(filterFabricColorChoices(choices, "ca phe")[0].colorName, "CÀ PHÊ 03");
  assert.equal(filterFabricColorChoices(choices, "vai-18")[0].colorName, "CỎ ÚA 044");

  assert.equal(findFabricColorChoice(choices, "BÒ 068")?.maVT, "VAI-22");
  assert.equal(findFabricColorChoice(choices, "vai-29")?.colorName, "CÀ PHÊ 03");

  // Khi DB ghi maMau dạng mã Pantone (MVA-D0-...) chứ không phải hex #RRGGBB, phải tự tra đúng hex hiệu chuẩn + swatchUrl Kho Vải
  const pantoneKho = [
    {
      maVT: "VAI-17",
      tenVT: "CÀ PHÊ 03",
      mauSac: "CÀ PHÊ 03",
      maMau: "MVA-D0-BR-0-01-00-0068",
      donGia: 74000,
      tonKho: 32,
      kho: "Kho Vải",
      dvt: "kg",
      tonToiThieu: 0,
      loai: "Vải",
      soCayNhap: 2,
      tonCay: 2,
    },
    {
      maVT: "VAI-22",
      tenVT: "BÒ 068",
      mauSac: "BÒ 068",
      maMau: "",
      donGia: 76825,
      tonKho: 391,
      kho: "Kho Vải",
      dvt: "kg",
      tonToiThieu: 0,
      loai: "Vải",
      soCayNhap: 20,
      tonCay: 20,
    },
  ] as KhoVai[];
  const calibratedChoices = buildUniqueFabricColorChoices(pantoneKho);
  const caPhe = findFabricColorChoice(calibratedChoices, "CÀ PHÊ 03");
  const bo068 = findFabricColorChoice(calibratedChoices, "BÒ 068");
  assert.equal(caPhe?.maMau, "#D3AE6D");
  assert.ok(caPhe?.swatchUrl && caPhe.swatchUrl.length > 0);
  assert.equal(bo068?.maMau, "#4A452E");
  assert.ok(bo068?.swatchUrl && bo068.swatchUrl.length > 0);
});
