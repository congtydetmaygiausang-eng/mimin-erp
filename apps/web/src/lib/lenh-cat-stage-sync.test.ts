import assert from "node:assert/strict";
import test from "node:test";
import type { PhanCongGiaCong } from "./data/lenh-cat-store";
import type { KhoVai } from "./data/real-data";
import {
  filterKhoVaiOptions,
  isMayAoStageEntry,
  isMayQuanStageEntry,
  mergeManualOutsourceIntoTemplateStages,
  resolveFabricColorForSku,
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
