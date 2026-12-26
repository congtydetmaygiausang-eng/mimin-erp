import assert from "node:assert/strict";
import test from "node:test";
import type { MauVai } from "./data/lenh-cat-store";
import type { KhoVai } from "./data/real-data";
import {
  matchClusterToKhoVai,
  matchLabelToKhoVai,
  resolvePartColorMatchFromAnalysis,
  type GarmentPhotoAnalysisResult,
} from "./garment-photo-analyzer";
import { applyDetectedFabricToMauSafe } from "./lenh-cat-color-assist";

function makeKhoVai(
  overrides: Partial<KhoVai> & Pick<KhoVai, "maVT" | "tenVT" | "mauSac" | "donGia" | "tonKho">
): KhoVai {
  return {
    loai: "Vải",
    dvt: "kg",
    tonToiThieu: 0,
    kho: "Kho vải",
    ghiChu: "",
    soCayNhap: 10,
    tonCay: Math.max(0, Math.round(overrides.tonKho / 20)),
    maMoi: overrides.maVT,
    tenChuan: "Vải Cá Sấu TC",
    mauChuan: overrides.mauSac,
    ...overrides,
  };
}

const SAMPLE_KHO_VAI: KhoVai[] = [
  makeKhoVai({
    maVT: "VAI-01",
    tenVT: "Vải Cá Sấu TC Trắng",
    mauSac: "TRẮNG",
    donGia: 58000,
    tonKho: 236,
  }),
  makeKhoVai({
    maVT: "VAI-02",
    tenVT: "Vải Cá Sấu Xám Trắng",
    mauSac: "XÁM TRẮNG",
    donGia: 60000,
    tonKho: 320,
  }),
  makeKhoVai({
    maVT: "VAI-06",
    tenVT: "Vải Cá Sấu Xám 005",
    mauSac: "XÁM 005",
    donGia: 62000,
    tonKho: 167,
  }),
  makeKhoVai({
    maVT: "VAI-10",
    tenVT: "Vải Cá Sấu Xám Chì 035",
    mauSac: "XÁM CHÌ 035",
    donGia: 62000,
    tonKho: 159.94,
  }),
  makeKhoVai({
    maVT: "VAI-13",
    tenVT: "Vải Cá Sấu Đen CM",
    mauSac: "ĐEN CM",
    donGia: 64000,
    tonKho: 347,
  }),
];

test("matchClusterToKhoVai differentiates Xám Trắng, Xám 005, and Xám Chì 035 via calibrated Kho Vai hex", () => {
  const xamChiMatch = matchClusterToKhoVai({ r: 58, g: 64, b: 64 }, SAMPLE_KHO_VAI, {});
  const xam005Match = matchClusterToKhoVai({ r: 84, g: 86, b: 84 }, SAMPLE_KHO_VAI, {});
  const xamTrangMatch = matchClusterToKhoVai({ r: 205, g: 205, b: 200 }, SAMPLE_KHO_VAI, {});

  assert.equal(xamChiMatch?.maVT, "VAI-10");
  assert.equal(xam005Match?.maVT, "VAI-06");
  assert.equal(xamTrangMatch?.maVT, "VAI-02");
});

test("matchClusterToKhoVai prefers in-stock SKU when two fabrics have nearly identical hex", () => {
  const inventoryWithTie: KhoVai[] = [
    makeKhoVai({
      maVT: "VAI-13",
      tenVT: "Đen CM (hết hàng)",
      mauSac: "ĐEN CM",
      donGia: 64000,
      tonKho: 0,
    }),
    makeKhoVai({
      maVT: "VAI-14",
      tenVT: "Đen Thường (còn tồn)",
      mauSac: "ĐEN THƯỜNG",
      donGia: 61000,
      tonKho: 450,
    }),
  ];

  const match = matchClusterToKhoVai({ r: 24, g: 25, b: 28 }, inventoryWithTie, {});
  assert.equal(match?.maVT, "VAI-14");
});

test("matchLabelToKhoVai uses hex to disambiguate generic Vietnamese label across multiple greys", () => {
  const matched = matchLabelToKhoVai("Xám", "#383F3E", SAMPLE_KHO_VAI, {});
  assert.equal(matched?.maVT, "VAI-10");
});

test("resolvePartColorMatchFromAnalysis selects pants cluster separately from shirt cluster when assignment maps QUAN to phoi1", () => {
  const analysis: GarmentPhotoAnalysisResult = {
    colors: [
      {
        rgb: { r: 244, g: 245, b: 247 },
        hex: "#F4F5F7",
        labelVi: "Trắng",
        ratioPct: 58,
        matchedKhoVai: { maVT: "VAI-01", tenVT: "Vải Cá Sấu TC Trắng", mauSac: "TRẮNG", tonKho: 236 },
      },
      {
        rgb: { r: 22, g: 23, b: 26 },
        hex: "#16171A",
        labelVi: "Đen CM",
        ratioPct: 42,
        matchedKhoVai: { maVT: "VAI-13", tenVT: "Vải Cá Sấu Đen CM", mauSac: "ĐEN CM", tonKho: 347 },
      },
    ],
    assignments: [
      { pieceName: "THAN TRUOC", category: "than_truoc", group: "chinh", included: true, reason: "Áo trắng" },
      { pieceName: "QUAN", category: "quan_than", group: "phoi1", included: true, reason: "Quần đen" },
    ],
    suggestedSpliceRules: [],
    garmentFeatures: {
      garmentType: "Bộ / Quần",
      collarType: "Cổ trụ",
      hasCollarTrim: true,
      hasCuffTrim: false,
      hasContrastSleeve: false,
      hasSidePanelSplice: false,
      hasColorBlockTorso: false,
      hasPlacketContrast: false,
    },
    summary: "Bộ áo trắng quần đen",
    method: "gemini-vision",
  };

  const aoResult = resolvePartColorMatchFromAnalysis(analysis, "ao", SAMPLE_KHO_VAI, {});
  const quanResult = resolvePartColorMatchFromAnalysis(analysis, "quan", SAMPLE_KHO_VAI, {});

  assert.equal(aoResult.matchedVai?.maVT, "VAI-01");
  assert.equal(quanResult.matchedVai?.maVT, "VAI-13");
  assert.deepEqual(aoResult.trimColorLabels, ["ĐEN CM"]);
});

test("applyDetectedFabricToMauSafe auto-fills empty Ao/Quan fabric without overwriting manually chosen fabric when protection enabled", () => {
  const emptyMau: MauVai = {
    ten: "",
    maSKU: "",
    maVai: "",
    dinhMuc: 0.3092,
    slDuKien: 80,
    ghiChu: "",
    img: "",
    phanBoSize: [],
  };

  const firstApply = applyDetectedFabricToMauSafe({
    mauHienTai: emptyMau,
    vai: SAMPLE_KHO_VAI[3], // VAI-10 XÁM CHÌ 035
    phan: "ao",
    suggestedTrimColors: ["TRẮNG", "XÁM CHÌ 035"],
    allowedColorNames: ["TRẮNG", "XÁM CHÌ 035", "ĐEN CM"],
    allowOverwriteExisting: false,
  });

  assert.equal(firstApply.applied, true);
  assert.equal(firstApply.nextMau.maVai, "VAI-10");
  assert.equal(firstApply.nextMau.donGiaVai, 62000);
  assert.equal(firstApply.nextMau.ten, "XÁM CHÌ 035");
  assert.equal(firstApply.nextMau.maSKU, "XÁM CHÌ 035");
  assert.deepEqual(firstApply.nextMau.mauPhoi, ["TRẮNG"]);

  const protectedApply = applyDetectedFabricToMauSafe({
    mauHienTai: firstApply.nextMau,
    vai: SAMPLE_KHO_VAI[0], // VAI-01 TRẮNG
    phan: "ao",
    allowOverwriteExisting: false,
  });

  assert.equal(protectedApply.applied, false);
  assert.equal(protectedApply.reason, "existing_fabric_kept");
  assert.equal(protectedApply.nextMau.maVai, "VAI-10");
});
