/**
 * Public Web Push VAPID key shared between Service Worker (`/sw.js`),
 * browser PushManager subscription (`NotificationToggle`), and server `web-push`.
 * Public key is safe to expose to browsers; private key stays strictly in server env (`VAPID_PRIVATE_KEY`).
 */
export const VAPID_PUBLIC_KEY =
  (process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || "").trim() ||
  "BFhU0LGu19lZu_KHREYlvJeVgm-GFcafL0LfCiiyfy1C9lG4wm4BsoMjWBBjy6DhM1dmqTY5aKocT4zAMhNruOo";
