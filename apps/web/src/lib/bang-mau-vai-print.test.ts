import test from "node:test";
import assert from "node:assert/strict";
import {
  buildBangMauVaiPages,
  COLORS_PER_A4_PAGE,
  generateBangMauVaiYellowA4HTML,
  resolveFabricPrintColorName,
  STANDARD_KHO_VAI_BANG_MAU,
  type KhoVaiPrintInput,
} from "./bang-mau-vai-print";

test("buildBangMauVaiPages splits Kho Vai items cleanly into 10 colors per A4 sheet", () => {
  const sample: KhoVaiPrintInput[] = Array.from({ length: 23 }, (_, i) => ({
    maVT: `VAI-${String(i + 1).padStart(2, "0")}`,
    tenVT: `Vải màu ${i + 1}`,
    mauSac: i === 2 ? "Kem" : `Màu ${i + 1}`,
  }));

  const pages = buildBangMauVaiPages(sample);
  assert.equal(COLORS_PER_A4_PAGE, 10);
  assert.equal(pages.length, 3);
  assert.equal(pages[0].items.length, 10);
  assert.equal(pages[1].items.length, 10);
  assert.equal(pages[2].items.length, 3);
  assert.equal(pages[0].items[2].tenMau, "KEM");
});

test("resolveFabricPrintColorName prioritizes live mauSac and strips Vải prefix", () => {
  assert.equal(
    resolveFabricPrintColorName({ maVT: "VAI-31", mauSac: "Xanh Lá", tenVT: "Vải Xanh Lá" }),
    "XANH LÁ"
  );
  assert.equal(
    resolveFabricPrintColorName({ maVT: "VAI-39", mauSac: "", tenVT: "Vải Xanh Bích" }),
    "XANH BÍCH"
  );
});

test("generateBangMauVaiYellowA4HTML outputs full-bleed 210mm x 297mm A4 sheets with 10 rows each", () => {
  const html = generateBangMauVaiYellowA4HTML(STANDARD_KHO_VAI_BANG_MAU);
  const sheetCount = (html.match(/class="a4-sheet"/g) || []).length;
  const rowCount = (html.match(/class="color-row/g) || []).length;

  assert.equal(sheetCount, Math.ceil(STANDARD_KHO_VAI_BANG_MAU.length / 10));
  assert.equal(rowCount, sheetCount * 10);
  assert.ok(html.includes("size: A4 portrait;"));
  assert.ok(html.includes("grid-template-rows: repeat(10, minmax(0, 1fr));"));
  assert.ok(html.includes("XANH ĐÁ 08"));
  assert.ok(html.includes("CỔ VỊT 012"));
});
