import assert from "node:assert/strict";
import test from "node:test";
import type { MauVai } from "./data/lenh-cat-store";
import type { KhoVai } from "./data/real-data";
import {
  analyzeGarmentPixelGrid,
  createColorProbeTemplates,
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
  const xamChiMatch = matchClusterToKhoVai({ r: 83, g: 93, b: 98 }, SAMPLE_KHO_VAI, {});
  const xam005Match = matchClusterToKhoVai({ r: 80, g: 82, b: 79 }, SAMPLE_KHO_VAI, {});
  const xamTrangMatch = matchClusterToKhoVai({ r: 224, g: 224, b: 224 }, SAMPLE_KHO_VAI, {});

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
  const matched = matchLabelToKhoVai("Xám", "#535C60", SAMPLE_KHO_VAI, {});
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

function buildSyntheticPoloPixels(opts: {
  width: number;
  height: number;
  bodyRgb: [number, number, number];
  stripeRgb?: [number, number, number];
  includeCuffStripe?: boolean;
  doubleStripe?: boolean;
}): Uint8ClampedArray {
  const { width, height, bodyRgb, stripeRgb, includeCuffStripe = true, doubleStripe = false } = opts;
  const buf = new Uint8ClampedArray(width * height * 4);
  const fillPx = (x: number, y: number, rgb: [number, number, number]) => {
    const idx = (y * width + x) * 4;
    buf[idx] = rgb[0];
    buf[idx + 1] = rgb[1];
    buf[idx + 2] = rgb[2];
    buf[idx + 3] = 255;
  };

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      // Nền trắng tinh xung quanh ngoài biên áo
      fillPx(x, y, [248, 248, 248]);
      const inBody =
        x >= Math.floor(width * 0.22) &&
        x <= Math.floor(width * 0.78) &&
        y >= Math.floor(height * 0.08) &&
        y <= Math.floor(height * 0.90);
      const inSleeve =
        ((x >= Math.floor(width * 0.12) && x <= Math.floor(width * 0.24)) ||
          (x >= Math.floor(width * 0.76) && x <= Math.floor(width * 0.88))) &&
        y >= Math.floor(height * 0.22) &&
        y <= Math.floor(height * 0.56);
      if (inBody || inSleeve) {
        fillPx(x, y, bodyRgb);
      }
    }
  }

  if (stripeRgb) {
    // 2 lá bo cổ trái & phải (fg y ~ 0.04..0.20)
    const fgTop = Math.floor(height * 0.08);
    const fgH = Math.floor(height * 0.82);
    const fgLeft = Math.floor(width * 0.12);
    const fgW = Math.floor(width * 0.76);

    const stripeRow1 = fgTop + Math.floor(fgH * 0.14);
    const stripeRow2 = fgTop + Math.floor(fgH * 0.18);
    for (const [x1p, x2p] of [
      [0.37, 0.45],
      [0.55, 0.63],
    ]) {
      const xStart = fgLeft + Math.floor(fgW * x1p);
      const xEnd = fgLeft + Math.floor(fgW * x2p);
      for (let x = xStart; x <= xEnd; x++) {
        fillPx(x, stripeRow1, stripeRgb);
        if (doubleStripe) fillPx(x, stripeRow2, stripeRgb);
      }
    }

    if (includeCuffStripe) {
      const cuffRow = fgTop + Math.floor(fgH * 0.48);
      for (const [x1p, x2p] of [
        [0.09, 0.20],
        [0.80, 0.91],
      ]) {
        const xStart = fgLeft + Math.floor(fgW * x1p);
        const xEnd = fgLeft + Math.floor(fgW * x2p);
        for (let x = xStart; x <= xEnd; x++) {
          fillPx(x, cuffRow, stripeRgb);
        }
      }
    }
  }

  return buf;
}

test("analyzeGarmentPixelGrid nhan dien dung mau soc bo co tren ao polo Kem Vang & Xam Chi 035 va bo qua ao tron", () => {
  const khoWithKemAndNavy: KhoVai[] = [
    ...SAMPLE_KHO_VAI,
    makeKhoVai({
      maVT: "VAI-36",
      tenVT: "Vải Cá Sấu Kem Vàng",
      mauSac: "KEM VÀNG",
      donGia: 70000,
      tonKho: 31.58,
    }),
    makeKhoVai({
      maVT: "VAI-12",
      tenVT: "Vải Cá Sấu Xanh Đen CM",
      mauSac: "XANH ĐEN CM",
      donGia: 65000,
      tonKho: 200,
    }),
  ];

  const probe = createColorProbeTemplates("ao", false);

  // Case 1: Kem vàng + sọc Đen / Xanh đen trên bo cổ & bo tay
  const kemNavyBuf = buildSyntheticPoloPixels({
    width: 160,
    height: 160,
    bodyRgb: [224, 210, 178],
    stripeRgb: [26, 38, 66],
    includeCuffStripe: true,
  });
  const kemAnalysis = analyzeGarmentPixelGrid(kemNavyBuf, 160, 160, probe, khoWithKemAndNavy);
  assert.equal(kemAnalysis.collarSpec?.coSoc, true);
  assert.equal(kemAnalysis.collarSpec?.kieuBo, "Bo cổ + Bo tay sọc");
  assert.equal(kemAnalysis.collarSpec?.mauNen, "KEM VÀNG");
  assert.ok(
    kemAnalysis.collarSpec?.mauSoc === "XANH ĐEN CM" ||
      kemAnalysis.collarSpec?.mauSoc === "ĐEN THƯỜNG"
  );

  // Case 2: Xám chì 035 + 2 sọc Trắng trên bo cổ
  const xamTrangBuf = buildSyntheticPoloPixels({
    width: 160,
    height: 160,
    bodyRgb: [83, 93, 98],
    stripeRgb: [246, 246, 246],
    includeCuffStripe: false,
    doubleStripe: true,
  });
  const xamAnalysis = analyzeGarmentPixelGrid(xamTrangBuf, 160, 160, probe, khoWithKemAndNavy);
  assert.equal(xamAnalysis.collarSpec?.coSoc, true);
  assert.equal(xamAnalysis.collarSpec?.kieuBo, "Bo cổ sọc");
  assert.equal(xamAnalysis.collarSpec?.soSoc, "2 sọc");
  assert.equal(xamAnalysis.collarSpec?.mauNen, "XÁM CHÌ 035");
  assert.equal(xamAnalysis.collarSpec?.mauSoc, "TRẮNG");

  // Case 3: Áo polo trơn không sọc
  const plainBuf = buildSyntheticPoloPixels({
    width: 160,
    height: 160,
    bodyRgb: [83, 93, 98],
  });
  const plainAnalysis = analyzeGarmentPixelGrid(plainBuf, 160, 160, probe, khoWithKemAndNavy);
  assert.equal(plainAnalysis.collarSpec?.coSoc, false);
  assert.equal(plainAnalysis.collarSpec?.kieuBo, "Bo trơn");
});

test("applyDetectedFabricToMauSafe tu dong dien boCoSoc khi anh da chon san ma vai VAI-36 ma khong ghi de vai", () => {
  const existingKem: MauVai = {
    ten: "KEM VÀNG",
    maSKU: "KEM VÀNG",
    maVai: "VAI-36",
    dinhMuc: 0.3026,
    slDuKien: 80,
    ghiChu: "",
    img: "",
    phanBoSize: [],
  };

  const kemVai = makeKhoVai({
    maVT: "VAI-36",
    tenVT: "Vải Cá Sấu Kem Vàng",
    mauSac: "KEM VÀNG",
    donGia: 70000,
    tonKho: 31.58,
  });

  const outcome = applyDetectedFabricToMauSafe({
    mauHienTai: existingKem,
    vai: SAMPLE_KHO_VAI[3], // thử truyền nhầm VAI-10 nhưng protection bật -> không ghi đè VAI-36
    phan: "ao",
    allowOverwriteExisting: false,
    allowCollarStripeUpdate: true,
    detectedCollarSpec: {
      coSoc: true,
      kieuBo: "Bo cổ + Bo tay sọc",
      mauNen: "KEM VÀNG",
      mauNenHex: "#E0D2B2",
      soSoc: "1 sọc",
      mauSoc: "XANH ĐEN CM",
      mauSocHex: "#1A2642",
      method: "local-vision",
    },
  });

  assert.equal(outcome.applied, true);
  assert.equal(outcome.reason, "collar_stripe_updated");
  assert.equal(outcome.nextMau.maVai, "VAI-36"); // không ghi đè mã vải đang chọn
  assert.equal(outcome.nextMau.boCoTheoMau, "boSoc");
  assert.equal(outcome.nextMau.boCoSoc?.mauSoc, "XANH ĐEN CM");
  assert.deepEqual(outcome.nextMau.mauPhoi, ["XANH ĐEN CM"]);

  // Khi cùng mã vải VAI-36 vẫn giữ nguoi dùng & thêm boCoSoc
  const sameOutcome = applyDetectedFabricToMauSafe({
    mauHienTai: { ...existingKem, boCoTheoMau: "ao" },
    vai: kemVai,
    phan: "ao",
    allowOverwriteExisting: false,
    allowCollarStripeUpdate: true,
    detectedCollarSpec: {
      coSoc: true,
      kieuBo: "Bo cổ sọc",
      mauNen: "KEM VÀNG",
      mauNenHex: "#E0D2B2",
      soSoc: "1 sọc",
      mauSoc: "XANH ĐEN CM",
      method: "local-vision",
    },
  });
  // Đã chọn chủ động "Màu áo" từ trước -> không ép chuyển boCoTheoMau sang "boSoc"
  assert.equal(sameOutcome.nextMau.boCoTheoMau, "ao");
  assert.equal(sameOutcome.nextMau.boCoSoc?.mauSoc, "XANH ĐEN CM");
});

test("analyzeGarmentPixelGrid bo qua text banner top & da nguoi mau, tinh dung mau nen va so soc (1 soc vs 2 soc)", () => {
  const width = 160;
  const height = 160;
  const buildModelPhoto = (stripes: 1 | 2) => {
    const buf = new Uint8ClampedArray(width * height * 4);
    const setPx = (x: number, y: number, rgb: [number, number, number]) => {
      const i = (y * width + x) * 4;
      buf[i] = rgb[0];
      buf[i + 1] = rgb[1];
      buf[i + 2] = rgb[2];
      buf[i + 3] = 255;
    };

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        // Nền xám đường phố ngoài
        setPx(x, y, [215, 220, 224]);
        // Chữ tiêu đề vàng TRANG 02 ở mép trên ảnh (y: 4..14)
        if (y >= 4 && y <= 14 && x >= 35 && x <= 125) {
          setPx(x, y, [222, 178, 42]);
        }
        // Tóc + khuôn mặt + cổ người mẫu (y: 16..42)
        if (y >= 16 && y <= 42 && x >= 62 && x <= 98) {
          setPx(x, y, y <= 24 ? [26, 26, 28] : [218, 172, 145]);
        }
        // Thân áo + cánh tay người mẫu mặc (Bò 068 / Xanh rêu tối, y: 44..120)
        const inShirt = y >= 44 && y <= 120 && x >= 44 && x <= 116;
        const inSleeve =
          y >= 54 && y <= 88 && ((x >= 30 && x < 44) || (x > 116 && x <= 130));
        if (inShirt || inSleeve) {
          setPx(x, y, [28, 34, 30]);
        }
        // Quần jean xanh dưới thân (y: 121..152)
        if (y >= 121 && y <= 152 && x >= 48 && x <= 112) {
          setPx(x, y, [95, 130, 170]);
        }
      }
    }

    // Cổ áo gập ngay dưới cằm người mẫu (y: 44..56), vẽ 1 hoặc 2 vạch sọc TRẮNG sắc nét
    for (const [x1, x2] of [
      [58, 72],
      [88, 102],
    ]) {
      for (let x = x1; x <= x2; x++) {
        setPx(x, 46, [246, 246, 246]);
        if (stripes === 2) {
          setPx(x, 51, [246, 246, 246]);
        }
      }
    }
    return buf;
  };

  const khoModel: KhoVai[] = [
    ...SAMPLE_KHO_VAI,
    makeKhoVai({
      maVT: "VAI-22",
      tenVT: "Vải Cá Sấu Bò 068",
      mauSac: "BÒ 068",
      donGia: 76825,
      tonKho: 391,
    }),
  ];
  const probe = createColorProbeTemplates("ao", false);

  const res2 = analyzeGarmentPixelGrid(buildModelPhoto(2), width, height, probe, khoModel);
  assert.equal(res2.collarSpec?.coSoc, true);
  assert.equal(res2.collarSpec?.mauSoc, "TRẮNG");
  assert.equal(res2.collarSpec?.soSoc, "2 sọc");

  const res1 = analyzeGarmentPixelGrid(buildModelPhoto(1), width, height, probe, khoModel);
  assert.equal(res1.collarSpec?.coSoc, true);
  assert.equal(res1.collarSpec?.mauSoc, "TRẮNG");
  assert.equal(res1.collarSpec?.soSoc, "1 sọc");
});

test("analyzeGarmentPixelGrid giu dung nen Co Ua 044 khi co ao toi bong nhe va chon dung soc Kem/Trang khi co vien nhoa", () => {
  const width = 160;
  const height = 160;
  const buf = new Uint8ClampedArray(width * height * 4);
  const setPx = (x: number, y: number, rgb: [number, number, number]) => {
    const i = (y * width + x) * 4;
    buf[i] = rgb[0];
    buf[i + 1] = rgb[1];
    buf[i + 2] = rgb[2];
    buf[i + 3] = 255;
  };

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      // Nền studio xám sáng
      setPx(x, y, [224, 224, 224]);
      const inShirt = y >= 22 && y <= 142 && x >= 38 && x <= 122;
      const inCollarBand = y >= 22 && y <= 38 && x >= 52 && x <= 108;
      if (inCollarBand) {
        // Cổ áo tối bóng nhẹ của Cỏ úa 044 (dễ bị trôi sang Bò 068 #4A452E nếu so RGB thô)
        setPx(x, y, [78, 70, 42]);
      } else if (inShirt) {
        // Thân áo Cỏ úa 044 (#635832) kèm kẻ ô carô kem mảnh
        const isGrid = x % 14 === 0 || y % 14 === 0;
        setPx(x, y, isGrid ? [175, 168, 128] : [99, 88, 50]);
      }
    }
  }

  // Vẽ 1 đường sọc kem (#FBF6DB) trên 2 cánh bo cổ kèm 2 viền nhòa biên (50% hòa vào cổ tối)
  for (const [x1, x2] of [
    [54, 72],
    [88, 106],
  ]) {
    for (let x = x1; x <= x2; x++) {
      setPx(x, 28, [164, 152, 110]); // viền nhòa trên
      setPx(x, 29, [246, 240, 212]); // lõi kem thuần
      setPx(x, 30, [164, 152, 110]); // viền nhòa dưới
    }
  }

  const khoCoUa: KhoVai[] = [
    ...SAMPLE_KHO_VAI,
    makeKhoVai({
      maVT: "VAI-03",
      tenVT: "KEM 029",
      mauSac: "KEM 029",
      donGia: 74000,
      tonKho: 58,
    }),
    makeKhoVai({
      maVT: "VAI-17",
      tenVT: "CÀ PHÊ 03",
      mauSac: "CÀ PHÊ 03",
      donGia: 74000,
      tonKho: 32,
    }),
    makeKhoVai({
      maVT: "VAI-18",
      tenVT: "CỎ ÚA 044",
      mauSac: "CỎ ÚA 044",
      donGia: 71786,
      tonKho: 158,
    }),
    makeKhoVai({
      maVT: "VAI-22",
      tenVT: "BÒ 068",
      mauSac: "BÒ 068",
      donGia: 76825,
      tonKho: 391,
    }),
  ];

  const probe = createColorProbeTemplates("ao", false);
  const res = analyzeGarmentPixelGrid(buf, width, height, probe, khoCoUa);
  assert.equal(res.colors[0]?.matchedKhoVai?.maVT, "VAI-18");
  assert.equal(res.collarSpec?.coSoc, true);
  assert.equal(res.collarSpec?.mauNen, "CỎ ÚA 044");
  assert.ok(
    res.collarSpec?.mauSoc === "KEM 029" || res.collarSpec?.mauSoc === "TRẮNG",
    `Expected KEM 029 or TRẮNG, got ${res.collarSpec?.mauSoc}`
  );
  assert.equal(res.collarSpec?.soSoc, "1 sọc");
});
