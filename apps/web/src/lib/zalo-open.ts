import { toast } from "sonner";

export type ZaloOpenMode = "desktop" | "web";

export const ZALO_OPEN_MODE_STORAGE_KEY = "mimin_zalo_open_mode_v1";
export const ZALO_DESKTOP_SCHEME = "zalo://";

export interface ZaloOpenTargetInput {
  phone?: string | null;
  groupUrl?: string | null;
  mode?: ZaloOpenMode;
  isDesktop?: boolean;
}

export interface ResolvedZaloTarget {
  kind: ZaloOpenMode;
  href: string;
  webUrl: string;
  phoneDigits: string;
}

const MOBILE_UA_RE = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i;

export function normalizeZaloPhoneDigits(phone?: string | null): string {
  return String(phone || "").replace(/\D/g, "");
}

export function buildZaloWebUrl(target: {
  phone?: string | null;
  groupUrl?: string | null;
}): string {
  const cleanGroup = String(target.groupUrl || "").trim();
  if (cleanGroup) {
    if (/^https?:\/\//i.test(cleanGroup)) return cleanGroup;
    if (/^(zalo\.me|chat\.zalo\.me)\//i.test(cleanGroup)) return `https://${cleanGroup}`;
  }
  const digits = normalizeZaloPhoneDigits(target.phone);
  return digits ? `https://zalo.me/${digits}` : "";
}

export function isLikelyDesktopPlatform(userAgent?: string): boolean {
  const ua =
    userAgent !== undefined
      ? userAgent
      : typeof navigator !== "undefined"
        ? navigator.userAgent || ""
        : "";
  if (!ua) return true;
  return !MOBILE_UA_RE.test(ua);
}

export function getZaloOpenMode(): ZaloOpenMode {
  if (typeof window === "undefined") return "desktop";
  try {
    const saved = localStorage.getItem(ZALO_OPEN_MODE_STORAGE_KEY);
    if (saved === "web" || saved === "desktop") return saved;
  } catch {
    // ignore storage access issues
  }
  return "desktop";
}

export function setZaloOpenMode(mode: ZaloOpenMode): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(ZALO_OPEN_MODE_STORAGE_KEY, mode);
  } catch {
    // ignore storage access issues
  }
}

export function resolveZaloOpenTarget(input: ZaloOpenTargetInput): ResolvedZaloTarget {
  const phoneDigits = normalizeZaloPhoneDigits(input.phone);
  const webUrl = buildZaloWebUrl({ phone: input.phone, groupUrl: input.groupUrl });
  const isDesktop = input.isDesktop ?? isLikelyDesktopPlatform();
  const mode = input.mode ?? getZaloOpenMode();

  if (isDesktop && mode === "desktop") {
    return {
      kind: "desktop",
      href: ZALO_DESKTOP_SCHEME,
      webUrl,
      phoneDigits,
    };
  }

  return {
    kind: "web",
    href: webUrl || ZALO_DESKTOP_SCHEME,
    webUrl,
    phoneDigits,
  };
}

function triggerProtocolLink(uri: string): void {
  if (typeof document === "undefined") return;
  const anchor = document.createElement("a");
  anchor.href = uri;
  anchor.style.display = "none";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

async function tryCopyText(text: string): Promise<boolean> {
  if (!text || typeof navigator === "undefined" || !navigator.clipboard?.writeText) {
    return false;
  }
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export interface OpenZaloOptions extends ZaloOpenTargetInput {
  copyText?: string;
  preserveClipboard?: boolean;
  label?: string;
  silentToast?: boolean;
}

/**
 * Mở Zalo ưu tiên nhảy thẳng qua ứng dụng Zalo Desktop (`zalo://`) trên PC
 * mà không cần mở tab Zalo Web trung gian; tự fallback sang `https://zalo.me/...`
 * khi dùng trên điện thoại hoặc khi user chuyển sang chế độ Zalo Web.
 */
export function openZaloTarget(options: OpenZaloOptions): ResolvedZaloTarget {
  const resolved = resolveZaloOpenTarget(options);

  if (resolved.kind === "desktop") {
    triggerProtocolLink(ZALO_DESKTOP_SCHEME);

    if (!options.preserveClipboard) {
      const textToCopy = options.copyText || resolved.phoneDigits;
      if (textToCopy) {
        void tryCopyText(textToCopy).then((copied) => {
          if (options.silentToast) return;
          if (options.copyText && copied) {
            toast.success(
              `Đã sao chép tin nhắn & mở Zalo Desktop${options.label ? ` (${options.label})` : ""}! Bấm Ctrl+V để gửi.`
            );
          } else if (resolved.phoneDigits) {
            toast.success(
              copied
                ? `Đã mở Zalo Desktop & copy SĐT ${resolved.phoneDigits} (bấm Ctrl+V vào ô tìm kiếm).`
                : `Đã mở Zalo Desktop (${resolved.phoneDigits}).`
            );
          }
        });
      }
    }
    return resolved;
  }

  if (typeof window !== "undefined" && resolved.webUrl) {
    window.open(resolved.webUrl, "_blank", "noopener,noreferrer");
  }
  return resolved;
}

/**
 * Dùng cho các thẻ `<a href="https://zalo.me/...">`: chặn mở tab Zalo Web
 * trên desktop và bật thẳng Zalo Desktop (vẫn giữ `href` làm fallback).
 */
export function handleZaloAnchorClick(
  event: { preventDefault: () => void; stopPropagation: () => void },
  options: { phone?: string | null; groupUrl?: string | null; label?: string; stopPropagation?: boolean }
): void {
  if (options.stopPropagation) {
    event.stopPropagation();
  }
  const resolved = resolveZaloOpenTarget({ phone: options.phone, groupUrl: options.groupUrl });
  if (resolved.kind === "desktop") {
    event.preventDefault();
    openZaloTarget({
      phone: options.phone,
      groupUrl: options.groupUrl,
      label: options.label,
    });
  }
}
