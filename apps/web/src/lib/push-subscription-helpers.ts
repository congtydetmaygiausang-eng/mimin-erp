/**
 * Pure & bounded helpers for Web Push subscription state, VAPID key matching,
 * and non-blocking Service Worker resolution.
 */

export function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");

  const rawData =
    typeof window !== "undefined" && typeof window.atob === "function"
      ? window.atob(base64)
      : Buffer.from(base64, "base64").toString("binary");

  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

/**
 * Compare an existing PushSubscription's applicationServerKey with the current VAPID_PUBLIC_KEY
 * so we reuse valid subscriptions instantaneously instead of tearing down and re-subscribing every click.
 */
export function applicationServerKeysMatch(
  existingKey: ArrayBuffer | ArrayBufferView | null | undefined,
  targetKeyBase64: string
): boolean {
  if (!existingKey || !targetKeyBase64.trim()) return false;
  try {
    const expected = urlBase64ToUint8Array(targetKeyBase64.trim());
    const actual =
      existingKey instanceof ArrayBuffer
        ? new Uint8Array(existingKey)
        : new Uint8Array(existingKey.buffer, existingKey.byteOffset, existingKey.byteLength);
    if (actual.length !== expected.length) return false;
    for (let i = 0; i < actual.length; i++) {
      if (actual[i] !== expected[i]) return false;
    }
    return true;
  } catch {
    return false;
  }
}

export type BrowserNotificationPermission = NotificationPermission | "unsupported";

/**
 * Determine whether notifications are truly enabled:
 * - Browser permission (when supported) must be "granted".
 * - Explicit localStorage opt-out ("false") always wins so turning OFF never bounces back ON.
 */
export function resolveEffectivePushEnabled(params: {
  localFlag: string | null | undefined;
  permission: BrowserNotificationPermission;
  hasPushSubscription: boolean;
}): boolean {
  const { localFlag, permission, hasPushSubscription } = params;
  if (permission !== "granted" && permission !== "unsupported") {
    return false;
  }
  if (localFlag === "false") {
    return false;
  }
  if (permission === "granted") {
    return Boolean(hasPushSubscription || localFlag === "true");
  }
  return false;
}

/**
 * Bound any Promise so Service Worker or PushManager calls can never leave UI spinners stuck forever.
 */
export function withTimeout<T>(promise: Promise<T>, timeoutMs: number, fallback: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return new Promise<T>((resolve) => {
    let settled = false;
    timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(fallback);
      }
    }, Math.max(50, timeoutMs));

    promise
      .then((value) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(value);
        }
      })
      .catch(() => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(fallback);
        }
      });
  });
}
