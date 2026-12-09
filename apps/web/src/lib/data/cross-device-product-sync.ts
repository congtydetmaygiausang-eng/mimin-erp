export interface SyncIdentityCandidate {
  id?: unknown;
  dbId?: unknown;
  maSP?: unknown;
  ma_sp?: unknown;
  [key: string]: unknown;
}

export function normalizeSyncKey(value: unknown): string {
  return String(value ?? "").trim().toUpperCase();
}

/**
 * Deduplicate workflow-generated `TP-LC-*` rows on Supabase when manual rows
 * already exist for the same `maSP`. Deterministic across all computers.
 */
export function filterOutDuplicateWorkflowKhoRows<
  T extends { id?: string; maSP?: string },
>(rows: T[]): T[] {
  const coveredProductCodes = new Set(
    rows
      .filter((row) => !String(row.id ?? "").startsWith("TP-LC-"))
      .map((row) => normalizeSyncKey(row.maSP))
      .filter(Boolean),
  );

  return rows.filter((row) => {
    if (!String(row.id ?? "").startsWith("TP-LC-")) return true;
    const code = normalizeSyncKey(row.maSP);
    return !code || !coveredProductCodes.has(code);
  });
}

/**
 * Enforce Supabase as Single Source of Truth across computers.
 * When `remoteRows` is non-null (even if `[]`), local caches / defaults / tombstones
 * must never resurrect items absent from Supabase.
 */
export function reconcileAuthoritativeRemote<T>(
  remoteRows: T[] | null,
  fallbackRows: T[],
): { rows: T[]; isAuthoritative: boolean } {
  if (remoteRows !== null) {
    return { rows: remoteRows, isAuthoritative: true };
  }
  return { rows: fallbackRows, isAuthoritative: false };
}

function collectIdentityKeys(
  record: Record<string, unknown> | null | undefined,
  primaryKey: string,
  includeProductCode = true,
): string[] {
  if (!record) return [];
  const rawValues = [
    record[primaryKey],
    record.id,
    record.dbId,
    ...(includeProductCode ? [record.maSP, record.ma_sp] : []),
  ];
  const keys: string[] = [];
  for (const val of rawValues) {
    const normalized = normalizeSyncKey(val);
    if (normalized && !keys.includes(normalized)) {
      keys.push(normalized);
    }
  }
  return keys;
}

export function matchesRealtimeIdentity(
  item: Record<string, unknown>,
  target: Record<string, unknown> | null | undefined,
  primaryKey = "id",
  includeProductCode = false,
): boolean {
  if (!target) return false;
  const targetKeys = collectIdentityKeys(target, primaryKey, includeProductCode);
  if (targetKeys.length === 0) return false;

  const itemKeys = collectIdentityKeys(item, primaryKey, includeProductCode);
  return itemKeys.some((key) => targetKeys.includes(key));
}

export function applyRealtimeRowMutation<T extends Record<string, unknown>>(
  prev: T[],
  eventType: "INSERT" | "UPDATE" | "DELETE",
  mappedRow: T | null,
  oldRow: Record<string, unknown> | null,
  primaryKey = "id",
): T[] {
  if (eventType === "DELETE") {
    const target = oldRow ?? mappedRow;
    if (!target) return prev;
    return prev.filter((item) => !matchesRealtimeIdentity(item, target, primaryKey, false));
  }

  if (!mappedRow) return prev;

  const matchIndex = prev.findIndex((item) =>
    matchesRealtimeIdentity(item, mappedRow, primaryKey, false),
  );

  if (matchIndex >= 0) {
    return prev.map((item, idx) =>
      idx === matchIndex ? { ...item, ...mappedRow } : item,
    );
  }

  return [mappedRow, ...prev];
}
