import test from "node:test";
import assert from "node:assert/strict";
import { resolveProductDisplayMedia } from "./product-media-utils";

test("resolveProductDisplayMedia matches card cover image with detail modal initial color for TPJ-292-RLI", () => {
  const media = resolveProductDisplayMedia({
    id: "TPJ-292-RLI",
    maSP: "TPJ-292-RLI",
    hinhAnh: "https://cdn.example.com/trang.jpg",
    dsMau: [
      { ten: "Đen", img: "https://cdn.example.com/den.jpg", video: "https://cdn.example.com/den.mp4" },
      { ten: "Trắng", img: "https://cdn.example.com/trang.jpg", video: "https://cdn.example.com/trang.mp4" },
      { ten: "Rêu", img: "https://cdn.example.com/reu.jpg" },
    ],
  });

  assert.equal(media.coverImage, "https://cdn.example.com/trang.jpg");
  assert.equal(media.initialColorIndex, 1);
  assert.equal(media.initialVideo, "https://cdn.example.com/trang.mp4");
});

test("resolveProductDisplayMedia prefers real variant image over placeholder /product-models path", () => {
  const media = resolveProductDisplayMedia({
    id: "M10",
    hinhAnh: "/product-models/M10.png",
    dsMau: [
      { ten: "Đen", img: "" },
      { ten: "Trắng", img: "https://cdn.example.com/m10-trang.jpg" },
    ],
  });

  assert.equal(media.coverImage, "https://cdn.example.com/m10-trang.jpg");
  assert.equal(media.initialColorIndex, 1);
});

test("resolveProductDisplayMedia falls back cleanly when sp has only fallback model path", () => {
  const media = resolveProductDisplayMedia({
    id: "M99",
    hinhAnh: "",
    dsMau: [{ ten: "Đen", img: "" }],
  });

  assert.equal(media.coverImage, "/product-models/M99.png");
  assert.equal(media.initialColorIndex, 0);
});
