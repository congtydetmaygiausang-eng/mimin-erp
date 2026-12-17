// safe-storage.ts — localStorage wrapper with quota management
// Supabase is source of truth; localStorage is a cache only.
// When quota is exceeded: trim oldest records, then clear other mimin_ caches.

const MIMIN_CACHE_KEYS_OLD = [
  "mimin_lenh_cat_v3",
  "mimin_lenh_cat_v2",
  "mimin_lenh_cat",
  "mimin_don_hang_v2",
  "mimin_don_hang_v1",
  "mimin_phieu_dat_ncc_v1",
  "mimin_partner_leads_v1",
  "mimin_audit_log_v1",
  "mimin_partner_leads_v1",
];

// All large array caches — ordered by how safe it is to trim them
const MIMIN_CACHE_KEYS_TRIMMABLE = [
  "mimin_lenh_cat_v4",
  "mimin_don_hang_v3",
  "mimin_phieu_dat_ncc_phu_lieu_v1",
  "mimin_kho_vai_v2",
  "mimin_khach_hang_v2",
  "mimin_kho_vai_inventory",
  "mimin_thu_chi_noi_bo",
  "mimin_lo_soi",
  "mimin_lo_moc",
];

function clearOldCaches() {
  for (const key of MIMIN_CACHE_KEYS_OLD) {
    try { localStorage.removeItem(key); } catch {}
  }
}

function tryFreeSpace() {
  clearOldCaches();
  for (const key of MIMIN_CACHE_KEYS_TRIMMABLE) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 200) {
        localStorage.setItem(key, JSON.stringify(parsed.slice(0, 200)));
      }
    } catch {}
  }
}

function nukeLargestCaches() {
  // Last resort: remove entire caches for stores that re-sync from Supabase anyway
  const removable = ["mimin_lo_soi", "mimin_lo_moc", "mimin_audit_log_v1", "mimin_notified_keys_v1"];
  for (const key of removable) {
    try { localStorage.removeItem(key); } catch {}
  }
  // Trim the main stores down to 50 items
  for (const key of MIMIN_CACHE_KEYS_TRIMMABLE) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 50) {
        localStorage.setItem(key, JSON.stringify(parsed.slice(0, 50)));
      }
    } catch {}
  }
}

/**
 * Safe localStorage.setItem with quota management.
 * Falls back gracefully — never throws.
 */
export function safeSet(key: string, value: string): boolean {
  if (typeof window === "undefined") return false;
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    // 1. Clear old version caches
    clearOldCaches();
    try {
      localStorage.setItem(key, value);
      return true;
    } catch {
      // 2. Trim large arrays in all known caches
      tryFreeSpace();
      try {
        localStorage.setItem(key, value);
        return true;
      } catch {
        // 3. Nuclear option: remove optional caches + trim everything to 50
        nukeLargestCaches();
        try {
          localStorage.setItem(key, value);
          return true;
        } catch {
          // 4. Trim this payload itself if it's a JSON array
          try {
            const parsed = JSON.parse(value);
            if (Array.isArray(parsed) && parsed.length > 50) {
              const trimmed = JSON.stringify(parsed.slice(0, 50));
              localStorage.setItem(key, trimmed);
              console.warn(`[safeSet] Quota exceeded — trimmed ${key} to 50 records`);
              return true;
            }
          } catch {}
          // Give up — Supabase is source of truth
          console.warn(`[safeSet] localStorage quota exceeded for key: ${key} — skipping cache`);
          return false;
        }
      }
    }
  }
}

export function safeGet(key: string): string | null {
  if (typeof window === "undefined") return null;
  try { return localStorage.getItem(key); } catch { return null; }
}

export function safeRemove(key: string): void {
  if (typeof window === "undefined") return;
  try { localStorage.removeItem(key); } catch {}
}

/** One-time startup cleanup: remove all stale/old keys to reclaim space */
export function clearStaleCaches(): void {
  if (typeof window === "undefined") return;
  clearOldCaches();
}

/** Returns current localStorage usage in KB (approximate) */
export function getStorageUsageKB(): number {
  if (typeof window === "undefined") return 0;
  let total = 0;
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i) || "";
      const val = localStorage.getItem(key) || "";
      total += key.length + val.length;
    }
  } catch {}
  return Math.round(total * 2 / 1024); // UTF-16 = 2 bytes per char
}
