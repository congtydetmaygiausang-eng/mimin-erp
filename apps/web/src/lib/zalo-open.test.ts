import assert from "node:assert/strict";
import test from "node:test";
import {
  buildZaloWebUrl,
  isLikelyDesktopPlatform,
  normalizeZaloPhoneDigits,
  resolveZaloOpenTarget,
  ZALO_DESKTOP_SCHEME,
} from "./zalo-open";

test("normalizeZaloPhoneDigits and buildZaloWebUrl handle phone and group URLs", () => {
  assert.equal(normalizeZaloPhoneDigits("0901-024 690"), "0901024690");
  assert.equal(buildZaloWebUrl({ phone: "0901 024 690" }), "https://zalo.me/0901024690");
  assert.equal(buildZaloWebUrl({ groupUrl: "zalo.me/g/abc123" }), "https://zalo.me/g/abc123");
  assert.equal(
    buildZaloWebUrl({ phone: "0901024690", groupUrl: "https://zalo.me/g/nhom1" }),
    "https://zalo.me/g/nhom1"
  );
  assert.equal(buildZaloWebUrl({}), "");
});

test("isLikelyDesktopPlatform distinguishes desktop Windows/macOS from mobile user agents", () => {
  assert.equal(
    isLikelyDesktopPlatform(
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36"
    ),
    true
  );
  assert.equal(
    isLikelyDesktopPlatform(
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148"
    ),
    false
  );
  assert.equal(
    isLikelyDesktopPlatform(
      "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36"
    ),
    false
  );
});

test("resolveZaloOpenTarget prioritizes zalo:// on desktop and falls back to zalo.me on web mode or mobile", () => {
  const desktopPhone = resolveZaloOpenTarget({
    phone: "0901.024.690",
    mode: "desktop",
    isDesktop: true,
  });
  assert.equal(desktopPhone.kind, "desktop");
  assert.equal(desktopPhone.href, ZALO_DESKTOP_SCHEME);
  assert.equal(desktopPhone.webUrl, "https://zalo.me/0901024690");
  assert.equal(desktopPhone.phoneDigits, "0901024690");

  const desktopGroup = resolveZaloOpenTarget({
    groupUrl: "https://zalo.me/g/nhom123",
    mode: "desktop",
    isDesktop: true,
  });
  assert.equal(desktopGroup.kind, "desktop");
  assert.equal(desktopGroup.href, ZALO_DESKTOP_SCHEME);
  assert.equal(desktopGroup.webUrl, "https://zalo.me/g/nhom123");

  const webFallback = resolveZaloOpenTarget({
    phone: "0901024690",
    mode: "web",
    isDesktop: true,
  });
  assert.equal(webFallback.kind, "web");
  assert.equal(webFallback.href, "https://zalo.me/0901024690");

  const mobileFallback = resolveZaloOpenTarget({
    phone: "0901024690",
    mode: "desktop",
    isDesktop: false,
  });
  assert.equal(mobileFallback.kind, "web");
  assert.equal(mobileFallback.href, "https://zalo.me/0901024690");
});
