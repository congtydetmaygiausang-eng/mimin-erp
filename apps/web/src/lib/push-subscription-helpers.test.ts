import test from "node:test";
import assert from "node:assert/strict";
import {
  applicationServerKeysMatch,
  resolveEffectivePushEnabled,
  urlBase64ToUint8Array,
  withTimeout,
} from "./push-subscription-helpers";
import { VAPID_PUBLIC_KEY } from "./push-vapid";

test("urlBase64ToUint8Array va applicationServerKeysMatch nhan dien dung VAPID key de tai su dung subscription", () => {
  const bytes = urlBase64ToUint8Array(VAPID_PUBLIC_KEY);
  assert.ok(bytes.length > 0);
  // P-256 uncompressed public key luon dai 65 bytes
  assert.equal(bytes.length, 65);
  assert.equal(applicationServerKeysMatch(bytes.buffer, VAPID_PUBLIC_KEY), true);
  assert.equal(applicationServerKeysMatch(bytes, VAPID_PUBLIC_KEY), true);

  const different = new Uint8Array(bytes);
  different[0] = different[0] ^ 0xff;
  assert.equal(applicationServerKeysMatch(different.buffer, VAPID_PUBLIC_KEY), false);
  assert.equal(applicationServerKeysMatch(null, VAPID_PUBLIC_KEY), false);
});

test("resolveEffectivePushEnabled dong bo dung trang thai Bat/Tat va khong bat ao khi bi chan quyen", () => {
  // User da chu dong Tat -> luon false du van con subscription cu trong SW
  assert.equal(
    resolveEffectivePushEnabled({
      localFlag: "false",
      permission: "granted",
      hasPushSubscription: true,
    }),
    false
  );

  // Trinh duyet dang chan hoac chua cap quyen -> luon false du localFlag = true
  assert.equal(
    resolveEffectivePushEnabled({
      localFlag: "true",
      permission: "denied",
      hasPushSubscription: true,
    }),
    false
  );
  assert.equal(
    resolveEffectivePushEnabled({
      localFlag: "true",
      permission: "default",
      hasPushSubscription: false,
    }),
    false
  );

  // Trinh duyet da cap quyen + localFlag = true hoac co pushSubscription -> true
  assert.equal(
    resolveEffectivePushEnabled({
      localFlag: "true",
      permission: "granted",
      hasPushSubscription: false,
    }),
    true
  );
  assert.equal(
    resolveEffectivePushEnabled({
      localFlag: null,
      permission: "granted",
      hasPushSubscription: true,
    }),
    true
  );
  assert.equal(
    resolveEffectivePushEnabled({
      localFlag: null,
      permission: "granted",
      hasPushSubscription: false,
    }),
    false
  );
});

test("withTimeout giai phong nhanh khi ServiceWorker/PushManager bi treo hoac loi", async () => {
  const hungPromise = new Promise<string>(() => {
    // Khong bao gio resolve (giong navigator.serviceWorker.ready khi SW chua kich hoat)
  });

  const startedAt = Date.now();
  const result = await withTimeout(hungPromise, 80, "timeout-fallback");
  const elapsed = Date.now() - startedAt;

  assert.equal(result, "timeout-fallback");
  assert.ok(elapsed < 400, `Timeout khong duoc cham (${elapsed}ms)`);

  const rejected = Promise.reject(new Error("Push blocked"));
  assert.equal(await withTimeout(rejected, 500, "err-fallback"), "err-fallback");

  const resolved = Promise.resolve("ok");
  assert.equal(await withTimeout(resolved, 500, "fallback"), "ok");
});
