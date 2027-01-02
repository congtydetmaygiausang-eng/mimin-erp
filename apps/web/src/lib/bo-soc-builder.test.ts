import test from "node:test";
import assert from "node:assert/strict";
import {
  buildBoSocMaterialSpec,
  buildNextBoSocSku,
  formatBoCoSocOrderLabel,
  isStripedBoMaterial,
  matchStripedBoInKho,
  resolveWarehouseLoaiChiTiet,
} from "./bo-soc-builder";

test("buildNextBoSocSku sinh ma BO-SOC tuan tu khong trung lap", () => {
  assert.equal(buildNextBoSocSku([]), "BO-SOC-001");
  assert.equal(
    buildNextBoSocSku(["BO-01", "BO-SOC-001", "BO-SOC-004", "NUT-01"]),
    "BO-SOC-005"
  );
});

test("buildBoSocMaterialSpec tao ten, mau, quy cach chuan cho Bo Co Soc", () => {
  const spec = buildBoSocMaterialSpec(
    {
      kieuBo: "Bo cổ sọc",
      mauNen: "TRẮNG",
      soSoc: "2 sọc",
      mauSoc: "ĐEN CM + ĐỎ ĐÔ",
      chieuCao: "8.5cm",
    },
    ["BO-SOC-001"]
  );

  assert.equal(spec.maMau, "BO-SOC-002");
  assert.equal(spec.tenMau, "Bo cổ 2 sọc TRẮNG · Sọc ĐEN CM + ĐỎ ĐÔ");
  assert.equal(spec.category, "bo_co");
  assert.equal(spec.mauSac, "Nền TRẮNG · Sọc ĐEN CM + ĐỎ ĐÔ");
  assert.ok(spec.quyCach.includes("Cao/KT: 8.5cm"));
  assert.equal(spec.donVi, "bộ");
});

test("isStripedBoMaterial tach chuan Bo tron vs Bo soc", () => {
  assert.equal(
    isStripedBoMaterial({ maMau: "BO-01", tenMau: "Bo trơn TRẮNG", loai: "Bo cổ" }),
    false
  );
  assert.equal(
    isStripedBoMaterial({ maMau: "BO-SOC-001", tenMau: "Bo cổ 2 sọc TRẮNG", loai: "Bo cổ sọc" }),
    true
  );
  assert.equal(
    isStripedBoMaterial({ maMau: "VTSX-009", tenMau: "Bo dệt 1 sọc biên", loai: "Bo cổ" }),
    true
  );
});

test("resolveWarehouseLoaiChiTiet xep dung loai Bo co cho ma BO-SOC moi khi nhap kho MIMIN", () => {
  assert.equal(
    resolveWarehouseLoaiChiTiet({ maVatTu: "BO-SOC-001", tenVatTu: "Bo cổ 2 sọc TRẮNG" }),
    "Bo cổ"
  );
  assert.equal(
    resolveWarehouseLoaiChiTiet({ maVatTu: "NUT-10", tenVatTu: "Nút áo đen" }),
    "Nút"
  );
  assert.equal(
    resolveWarehouseLoaiChiTiet({ maVatTu: "PL-NHAN", tenVatTu: "Nhãn cổ" }),
    "Phụ liệu khác"
  );
});

test("formatBoCoSocOrderLabel va matchStripedBoInKho khop dung bo co soc tu kho", () => {
  const spec = {
    coSoc: true,
    kieuBo: "Bo cổ + Bo tay sọc" as const,
    mauNen: "KEM VÀNG",
    soSoc: "1 sọc",
    mauSoc: "XANH ĐEN CM",
  };
  assert.equal(
    formatBoCoSocOrderLabel(spec),
    "Bo cổ + Bo tay 1 sọc - Nền KEM VÀNG · Sọc XANH ĐEN CM"
  );

  const inventory = [
    { maVT: "BO-01", tenVT: "Bo cổ trơn KEM VÀNG", mauSac: "KEM VÀNG", loai: "Bo cổ", tonKho: 100 },
    { maVT: "BO-SOC-001", tenVT: "Bo cổ 1 sọc KEM VÀNG · Sọc XANH ĐEN CM", mauSac: "Nền KEM VÀNG · Sọc XANH ĐEN CM", loai: "Bo cổ sọc", tonKho: 80 },
    { maVT: "BO-SOC-002", tenVT: "Bo cổ 2 sọc XÁM CHÌ · Sọc TRẮNG", mauSac: "Nền XÁM CHÌ · Sọc TRẮNG", loai: "Bo cổ sọc", tonKho: 120 },
  ];
  assert.equal(matchStripedBoInKho(inventory, spec)?.maVT, "BO-SOC-001");
  assert.equal(
    matchStripedBoInKho(inventory, { ...spec, mauSoc: "ĐỎ ĐÔ" }),
    null
  );
});
