import assert from "node:assert/strict";
import test from "node:test";
import type { KhoAccessoryItem } from "../../app/(main)/kho-phu-lieu/accessory-utils";
import {
  normalizeAccessoryImagesMap,
  resolvePhuLieuCategoryKind,
  resolvePhuLieuVisual,
} from "./phu-lieu-visual-utils";

function makeKhoItem(partial: Partial<KhoAccessoryItem>): KhoAccessoryItem {
  return {
    maVT: partial.maVT || "PL-116",
    tenVT: partial.tenVT || "Nhãn size ép Man PJ",
    loai: partial.loai || "Nhãn mác",
    mauSac: partial.mauSac || "Đen",
    dvt: partial.dvt || "cái",
    donGia: partial.donGia ?? 350,
    tonKho: partial.tonKho ?? 1200,
    tonToiThieu: partial.tonToiThieu ?? 200,
    ...partial,
  };
}

test("resolvePhuLieuCategoryKind classifies accessory rows accurately", () => {
  assert.equal(resolvePhuLieuCategoryKind({ ten: "Nhãn size ép Man PJ (PL-116)" }), "tag");
  assert.equal(resolvePhuLieuCategoryKind({ ten: "Thẻ bài Man PJ" }), "tag");
  assert.equal(resolvePhuLieuCategoryKind({ ten: "Dây xỏ mác" }), "tag");
  assert.equal(resolvePhuLieuCategoryKind({ ten: "Bao bì ManPJ" }), "packaging");
  assert.equal(resolvePhuLieuCategoryKind({ ten: "Giấy cổ tròn" }), "paper");
  assert.equal(resolvePhuLieuCategoryKind({ ten: "Bo cổ đen CM", loai: "Bo cổ" }), "collar");
  assert.equal(resolvePhuLieuCategoryKind({ ten: "Nút áo Polo 2 lỗ" }), "button");
  assert.equal(resolvePhuLieuCategoryKind({ ten: "Thun quần", apDungCho: "quan" }), "elastic");
  assert.equal(resolvePhuLieuCategoryKind({ ten: "Dây kéo" }), "elastic");
});

test("resolvePhuLieuVisual prefers hydrated Supabase photo, then kho hinhAnh, ignores generic swatch, and falls back cleanly", () => {
  const khoWithNote = makeKhoItem({
    maVT: "PL-117",
    tenVT: "Thẻ bài Man PJ",
    hinhAnh: "/kho-vai-moi/swatch_legacy.jpg",
    ghiChu: JSON.stringify({ note: "Hàng đẹp", imageUrl: "https://cdn.example.com/the-bai.jpg" }),
  });

  // 1. Hydrated map overrides everything when present
  const hydratedRes = resolvePhuLieuVisual({
    maPL: "PL-117",
    tenPL: "Thẻ bài Man PJ",
    apDungCho: "chung",
    matchedKho: khoWithNote,
    hydratedImages: { "PL-117": "https://cdn.example.com/fresh-the-bai.jpg" },
  });
  assert.equal(hydratedRes.isRealPhoto, true);
  assert.equal(hydratedRes.realPhotoUrl, "https://cdn.example.com/fresh-the-bai.jpg");
  assert.equal(hydratedRes.previewImageUrl, "https://cdn.example.com/fresh-the-bai.jpg");

  // 2. Ignores legacy generic swatch URL and falls back to parsed ghiChu imageUrl
  const noteRes = resolvePhuLieuVisual({
    maPL: "PL-117",
    tenPL: "Thẻ bài Man PJ",
    apDungCho: "chung",
    matchedKho: khoWithNote,
  });
  assert.equal(noteRes.isRealPhoto, true);
  assert.equal(noteRes.realPhotoUrl, "https://cdn.example.com/the-bai.jpg");

  // 3b. normalizeAccessoryImagesMap handles mixed-case keys cleanly
  const normalized = normalizeAccessoryImagesMap({
    DayKeo: "https://cdn.example.com/day-keo.jpg",
    legacy: "/kho-vai-moi/swatch_1.jpg",
  });
  assert.equal(normalized.DAYKEO, "https://cdn.example.com/day-keo.jpg");
  assert.equal(normalized.LEGACY, undefined);

  // 4. No real photo -> falls back to generated SVG card for preview, keeping isRealPhoto = false
  const noPhotoKho = makeKhoItem({
    maVT: "GIAYCOTRON",
    tenVT: "Giấy cổ tròn",
    loai: "Đóng gói",
    hinhAnh: undefined,
    ghiChu: undefined,
  });
  const fallbackRes = resolvePhuLieuVisual({
    maPL: "GIAYCOTRON",
    tenPL: "Giấy cổ tròn",
    apDungCho: "chung",
    matchedKho: noPhotoKho,
  });
  assert.equal(fallbackRes.isRealPhoto, false);
  assert.equal(fallbackRes.realPhotoUrl, "");
  assert.ok(fallbackRes.previewImageUrl.startsWith("data:image/svg+xml"));
  assert.equal(fallbackRes.categoryKind, "paper");
});
