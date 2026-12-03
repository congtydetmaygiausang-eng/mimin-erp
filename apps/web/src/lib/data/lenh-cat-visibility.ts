export interface LenhCatVisibilityRecord {
  id: string;
  daAn?: boolean;
}

export function applyHiddenOverrideToOrder<T extends LenhCatVisibilityRecord>(
  item: T,
  hiddenMap: Record<string, boolean>
): T {
  if (Object.prototype.hasOwnProperty.call(hiddenMap, item.id)) {
    const override = hiddenMap[item.id];
    if (Boolean(item.daAn) !== override) {
      return { ...item, daAn: override };
    }
  }
  return item;
}

export function mergeLocalOrdersWithDefaults<T extends LenhCatVisibilityRecord>(params: {
  stored: T[] | null | undefined;
  defaults: T[];
  deletedIds: Set<string>;
  hiddenMap: Record<string, boolean>;
  forceHideDefaults?: boolean;
  sanitize: (item: T) => T;
  syncWithDefault: (item: T, defaultVer?: T) => T;
}): T[] {
  const {
    stored,
    defaults,
    deletedIds,
    hiddenMap,
    forceHideDefaults = false,
    sanitize,
    syncWithDefault,
  } = params;

  const normalizedDefaults = defaults.map((d) => ({
    ...d,
    daAn: forceHideDefaults ? true : (d.daAn ?? true),
  }));
  const defaultMap = new Map(normalizedDefaults.map((d) => [d.id, d]));

  if (!Array.isArray(stored)) {
    return normalizedDefaults
      .filter((d) => !deletedIds.has(d.id))
      .map((d) => applyHiddenOverrideToOrder(sanitize(d), hiddenMap));
  }

  const existingIds = new Set(stored.map((item) => item.id));
  const missingFromDefaults = normalizedDefaults
    .filter((d) => !existingIds.has(d.id) && !deletedIds.has(d.id))
    .map((d) => applyHiddenOverrideToOrder(sanitize(d), hiddenMap));

  const updated = stored
    .filter((item) => !deletedIds.has(item.id))
    .map((item) => {
      const synced = syncWithDefault(item, defaultMap.get(item.id));
      const migrated =
        forceHideDefaults && defaultMap.has(item.id)
          ? { ...synced, daAn: true }
          : synced;
      return applyHiddenOverrideToOrder(migrated, hiddenMap);
    });

  return [...missingFromDefaults, ...updated];
}

export function mergeRemoteOrdersWithDefaults<T extends LenhCatVisibilityRecord>(params: {
  remoteItems: T[];
  defaults: T[];
  localItems: T[];
  deletedIds: Set<string>;
  inFlightDeletes: Set<string>;
  hiddenMap: Record<string, boolean>;
  inFlightHides: Map<string, boolean>;
  inFlightCreates?: Set<string>;
  forceHideDefaults?: boolean;
  sanitize: (item: T) => T;
  syncWithDefault: (item: T, defaultVer?: T) => T;
}): T[] {
  const {
    remoteItems,
    defaults,
    localItems,
    deletedIds,
    inFlightDeletes,
    hiddenMap,
    inFlightHides,
    inFlightCreates,
    forceHideDefaults = false,
    sanitize,
    syncWithDefault,
  } = params;

  const normalizedDefaults = defaults.map((d) => ({
    ...d,
    daAn: forceHideDefaults ? true : (d.daAn ?? true),
  }));
  const defaultMap = new Map(normalizedDefaults.map((d) => [d.id, d]));
  const localMap = new Map(localItems.map((item) => [item.id, item]));
  const remoteIds = new Set(remoteItems.map((item) => item.id));

  const syncedRemote = remoteItems
    .filter((r) => !deletedIds.has(r.id) && !inFlightDeletes.has(r.id))
    .map((item) => {
      const synced = syncWithDefault(item, defaultMap.get(item.id));
      if (inFlightHides.has(synced.id)) {
        return { ...synced, daAn: Boolean(inFlightHides.get(synced.id)) };
      }
      return synced;
    });

  // Preserve locally created orders while their initial remote fetch/sync may still be racing.
  const preservedInFlightCreates = inFlightCreates && inFlightCreates.size > 0
    ? localItems.filter(
        (item) =>
          inFlightCreates.has(item.id) &&
          !remoteIds.has(item.id) &&
          !deletedIds.has(item.id) &&
          !inFlightDeletes.has(item.id)
      )
    : [];

  // Keep non-remote default orders stably (in Đã ẩn by default) so they never
  // flicker back into Tất cả on reload and disappear after Supabase sync.
  const preservedDefaults = normalizedDefaults
    .filter((d) => !remoteIds.has(d.id) && !deletedIds.has(d.id) && !inFlightDeletes.has(d.id))
    .map((d) => {
      const existingLocal = localMap.get(d.id);
      const base = existingLocal
        ? syncWithDefault(existingLocal, d)
        : sanitize(d);
      const normalized =
        forceHideDefaults || base.daAn === undefined
          ? { ...base, daAn: true }
          : base;
      const withLocalOverride = applyHiddenOverrideToOrder(normalized, hiddenMap);
      if (inFlightHides.has(withLocalOverride.id)) {
        return { ...withLocalOverride, daAn: Boolean(inFlightHides.get(withLocalOverride.id)) };
      }
      return withLocalOverride;
    });

  return [...preservedInFlightCreates, ...syncedRemote, ...preservedDefaults];
}

export function prependCreatedOrder<T extends LenhCatVisibilityRecord>(
  currentList: T[],
  createdOrder: T
): T[] {
  const normalized: T = {
    ...createdOrder,
    daAn: Boolean(createdOrder.daAn),
  };
  return [normalized, ...currentList.filter((item) => item.id !== normalized.id)];
}

export function computeRemainingHiddenMap(
  currentHiddenMap: Record<string, boolean>,
  remoteIds: Set<string>,
  inFlightHides: Map<string, boolean>
): Record<string, boolean> {
  const next: Record<string, boolean> = {};
  for (const [id, val] of Object.entries(currentHiddenMap)) {
    if (!remoteIds.has(id) || inFlightHides.has(id)) {
      next[id] = val;
    }
  }
  return next;
}

export function computeRemainingDeletedIds(
  currentDeletedIds: Set<string>,
  defaultIds: Set<string>,
  _remoteIds: Set<string>,
  inFlightDeletes: Set<string>
): string[] {
  const remaining: string[] = [];
  for (const id of currentDeletedIds) {
    // Only keep tombstones for built-in default orders (so deleted sample orders stay hidden)
    // or orders whose delete request is currently in-flight. Non-default orders restored on
    // Supabase must reappear immediately instead of staying suppressed by stale local tombstones.
    if (defaultIds.has(id) || inFlightDeletes.has(id)) {
      remaining.push(id);
    }
  }
  return remaining;
}
