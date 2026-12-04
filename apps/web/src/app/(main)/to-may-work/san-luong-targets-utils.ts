export const SAN_LUONG_TARGET_STORAGE_KEY = "mimin_san_luong_toi_thieu_gc";
export const SAN_LUONG_FALLBACK_DOC_ID = "__san_luong_toi_thieu_gc_v1__";

export function isInternalConfigDocId(id?: string | null): boolean {
  const s = String(id || "").trim();
  return s.startsWith("__") && s.endsWith("__") && s.length > 4;
}

export function parseSanLuongTargetInput(raw: string | number): number | null {
  if (typeof raw === "number") {
    if (!Number.isFinite(raw) || raw < 0) return null;
    return Math.round(raw);
  }
  const trimmed = String(raw ?? "").trim();
  if (!trimmed || /^-/.test(trimmed)) return null;

  // Hỗ trợ "2000", "2.000", "2,000", "2 000"
  if (/^\d{1,3}([.,\s]\d{3})+$/.test(trimmed)) {
    const cleaned = trimmed.replace(/[.,\s]/g, "");
    const n = Number.parseInt(cleaned, 10);
    return Number.isFinite(n) && n >= 0 ? n : null;
  }
  if (!/^\d+([.,]\d+)?$/.test(trimmed)) {
    return null;
  }
  const normalizedNum = Number(trimmed.replace(",", "."));
  if (!Number.isFinite(normalizedNum) || normalizedNum < 0) return null;
  return Math.round(normalizedNum);
}

export function mergeSanLuongTargetMaps(
  defaults: Record<string, number>,
  localOverrides?: Record<string, unknown> | null,
  remoteOverrides?: Record<string, unknown> | null
): Record<string, number> {
  const merged: Record<string, number> = { ...defaults };
  const apply = (src?: Record<string, unknown> | null) => {
    if (!src || typeof src !== "object" || Array.isArray(src)) return;
    for (const [ma, val] of Object.entries(src)) {
      if (!ma) continue;
      const parsed =
        typeof val === "number"
          ? parseSanLuongTargetInput(val)
          : parseSanLuongTargetInput(String(val ?? ""));
      if (parsed !== null) {
        merged[ma] = parsed;
      }
    }
  };
  apply(localOverrides);
  apply(remoteOverrides);
  return merged;
}
