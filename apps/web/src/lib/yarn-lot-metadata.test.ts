import test from "node:test";
import assert from "node:assert/strict";
import {
  buildYarnLotNoteWithMeta,
  createDefaultYarnLotMetadata,
  findVnFactoryPreset,
  formatYarnColorLabel,
  formatYarnOriginLabel,
  formatYarnOriginShortBadge,
  formatYarnSpecsChips,
  parseYarnLotMeta,
  stripYarnMetaTag,
} from "./yarn-lot-metadata";
import { parseYarnLabelOcrText } from "./yarn-label-ocr";

test("round-trips BILLION DTY 167dtex/144f Vietnamese yarn carton label metadata cleanly", () => {
  const preset = findVnFactoryPreset("BILLION");
  assert.ok(preset, "Expected BILLION preset to be matched");
  assert.equal(preset.name, "Billion Industrial Vietnam (Bách Long)");
  assert.match(preset.address, /KCN Phước Đông/);

  const meta = createDefaultYarnLotMetadata();
  meta.specs = {
    spec: "167dtex/144f",
    machineNo: "B813",
    grade: "AA",
    qtyPerCarton: 6,
    grossWeight: 38.44,
    colorCode: "11-1001TCX",
    colorName: "RAW WHITE",
    luster: "SD",
    yarnType: "SIS",
    twist: "S",
    barcode: "240607518723981",
  };
  meta.origin = {
    ...meta.origin,
    xuatXu: "viet_nam",
    nhaMayVN: preset.name,
    diaChiNhaMayVN: preset.address,
    soCoa: "COA-BL-2026-09",
  };

  const note = buildYarnLotNoteWithMeta(
    ["LSXV: IDLSXV-20261222-001", "NCC: Sammoon", "10 thùng × 36kg"],
    meta
  );
  assert.ok(note.includes("[YARN_META:"), "Expected compact YARN_META tag in note");
  assert.ok(note.includes("Billion Industrial Vietnam (Bách Long)"));
  assert.ok(note.includes("KCN Phước Đông"));
  assert.ok(note.includes("167dtex/144f"));

  const stripped = stripYarnMetaTag(note);
  assert.ok(!stripped.includes("YARN_META"), "Stripped note must not leak raw JSON tag");
  assert.ok(!stripped.endsWith("|"), "Stripped note must not leave trailing separator");
  assert.ok(stripped.includes("LSXV: IDLSXV-20261222-001"));

  const parsed = parseYarnLotMeta(note);
  assert.ok(parsed);
  assert.deepEqual(parsed, meta);

  assert.equal(formatYarnColorLabel(parsed.specs), "RAW WHITE (11-1001TCX)");
  assert.equal(formatYarnOriginShortBadge(parsed.origin), "VN · Billion Industrial Vietnam (Bách Long)");
  const chips = formatYarnSpecsChips(parsed.specs);
  assert.ok(chips.includes("SPEC: 167dtex/144f"));
  assert.ok(chips.includes("Grade: AA"));
  assert.ok(chips.includes("Máy: B813"));
  assert.ok(chips.includes("Luster: SD"));
  assert.ok(chips.includes("Type: SIS"));
  assert.ok(chips.includes("Twist: S"));
  assert.ok(chips.includes("6 ống/thùng"));
  assert.ok(chips.includes("G.WT: 38.44kg"));
  assert.ok(chips.includes("Barcode: 240607518723981"));
});

test("round-trips imported yarn lot metadata with C/O, TKHQ, B/L, and Container fields", () => {
  const meta = createDefaultYarnLotMetadata();
  meta.specs.spec = "150D/144F";
  meta.specs.grade = "AA";
  meta.origin = {
    xuatXu: "nhap_khau",
    nhaMayVN: "",
    diaChiNhaMayVN: "",
    soCoa: "",
    quocGiaNhapKhau: "Trung Quốc",
    nhaMayNuocNgoai: "Hengli Chemical Fiber Co., Ltd",
    formCO: "Form E (Trung Quốc - ACFTA)",
    soCO: "E261234567890",
    soToKhaiHQ: "106543219870",
    ngayThongQuan: "2026-12-20",
    soVanDon: "COSU6391827364",
    soContainer: "MSCU4829104",
    donViNhapKhau: "Công ty TNHH TM Quốc tế Sammoon",
  };

  const note = buildYarnLotNoteWithMeta(["LSXV: IDLSXV-20261222-002"], meta);
  const parsed = parseYarnLotMeta(note);
  assert.ok(parsed);
  assert.deepEqual(parsed, meta);

  const label = formatYarnOriginLabel(parsed.origin);
  assert.ok(label.includes("Nhập khẩu (Trung Quốc)"));
  assert.ok(label.includes("Hengli Chemical Fiber Co., Ltd"));
  assert.ok(label.includes("E261234567890"));
  assert.ok(label.includes("106543219870"));
  assert.ok(label.includes("COSU6391827364"));
  assert.ok(label.includes("MSCU4829104"));
  assert.equal(formatYarnOriginShortBadge(parsed.origin), "NK · Trung Quốc · Hengli Chemical Fiber Co., Ltd");
});

test("parseYarnLotMeta returns null safely for legacy plain notes and malformed tags", () => {
  assert.equal(parseYarnLotMeta(null), null);
  assert.equal(parseYarnLotMeta("LSXV: IDLSXV-20261201-001 | NCC: Sammoon"), null);
  assert.equal(parseYarnLotMeta("broken [YARN_META:{not-json}]"), null);
  assert.equal(stripYarnMetaTag("  NCC: Sammoon | "), "NCC: Sammoon");
  assert.equal(findVnFactoryPreset("unknown mill xyz"), undefined);
});

test("parseYarnLabelOcrText parses noisy BILLION DTY 167dtex/144f carton label accurately", () => {
  const sampleOcr = `
    POLYESTER TEXTURED YARN (DTY)
    SPEC. | 167dtex/144f | Machine No. | B813
    LOT NO. | 19S0580W | GRADE | AA
    Q'TY | 6 | COLOR# | 11-1001TCX
    N.WT | 36.00 KGS | COLOR | RAW WHITE
    G.WT | 38.44 KGS | LUSTER | SD
    TYPE | SIS | TWIS | S
    BILLION
    240607518723981
  `;
  const parsed = parseYarnLabelOcrText(sampleOcr);
  assert.ok(parsed);
  assert.equal(parsed.loaiSoi, "Polyester Textured Yarn (DTY) 167dtex/144f");
  assert.equal(parsed.maLoSoi, "19S0580W");
  assert.equal(parsed.spec, "167dtex/144f");
  assert.equal(parsed.machineNo, "B813");
  assert.equal(parsed.grade, "AA");
  assert.equal(parsed.qtyPerCarton, 6);
  assert.equal(parsed.kgMoiThung, 36);
  assert.equal(parsed.soKg, 36);
  assert.equal(parsed.grossWeight, 38.44);
  assert.equal(parsed.colorCode, "11-1001TCX");
  assert.equal(parsed.colorName, "RAW WHITE");
  assert.equal(parsed.luster, "SD");
  assert.equal(parsed.yarnType, "SIS");
  assert.equal(parsed.twist, "S");
  assert.equal(parsed.barcode, "240607518723981");
  assert.equal(parsed.xuatXu, "viet_nam");
  assert.equal(parsed.nhaMay, "Billion Industrial Vietnam (Bách Long)");
  assert.match(parsed.diaChiNhaMay || "", /KCN Phước Đông/);
});

test("parseYarnLabelOcrText parses imported MADE IN CHINA carton label", () => {
  const sampleOcr = `
    POLYESTER FDY
    SPEC: 150D/144F
    LOT NO.: CN26088
    GRADE: A
    N.WT 30.00 KGS
    G.WT 32.10 KGS
    LUSTER: FULL DULL
    TYPE: HIM
    TWIST: Z
    MADE IN CHINA
  `;
  const parsed = parseYarnLabelOcrText(sampleOcr);
  assert.ok(parsed);
  assert.equal(parsed.maLoSoi, "CN26088");
  assert.equal(parsed.spec, "150D/144F");
  assert.equal(parsed.grade, "A");
  assert.equal(parsed.kgMoiThung, 30);
  assert.equal(parsed.grossWeight, 32.1);
  assert.equal(parsed.luster, "FD");
  assert.equal(parsed.yarnType, "HIM");
  assert.equal(parsed.twist, "Z");
  assert.equal(parsed.xuatXu, "nhap_khau");
  assert.equal(parsed.quocGiaNhapKhau, "Trung Quốc");
});
