export interface KhsxVisibilityRecord {
  id: string;
  daAn?: boolean;
}

export function mergeKhsxVisibilitySets(params: {
  hasRemoteDoc: boolean;
  remoteHiddenIds: Iterable<string>;
  remoteDeletedIds: Iterable<string>;
  localHiddenIds: Set<string>;
  localDeletedIds: Set<string>;
  inFlightHides: Map<string, boolean>;
  inFlightDeletes: Set<string>;
}): { hiddenIds: Set<string>; deletedIds: Set<string> } {
  const {
    hasRemoteDoc,
    remoteHiddenIds,
    remoteDeletedIds,
    localHiddenIds,
    localDeletedIds,
    inFlightHides,
    inFlightDeletes,
  } = params;

  const hiddenIds = hasRemoteDoc
    ? new Set(remoteHiddenIds)
    : new Set(localHiddenIds);

  const deletedIds = hasRemoteDoc
    ? new Set(remoteDeletedIds)
    : new Set(localDeletedIds);

  for (const [id, hidden] of inFlightHides.entries()) {
    if (hidden) hiddenIds.add(id);
    else hiddenIds.delete(id);
  }

  for (const id of inFlightDeletes) {
    deletedIds.add(id);
    hiddenIds.delete(id);
  }

  return { hiddenIds, deletedIds };
}

export function applyKhsxVisibilityFlags<T extends KhsxVisibilityRecord>(
  items: T[],
  hiddenIds: Set<string>,
  deletedIds: Set<string>,
  inFlightHides?: Map<string, boolean>
): T[] {
  return items
    .filter((item) => !deletedIds.has(item.id))
    .map((item) => {
      const nextHidden =
        inFlightHides && inFlightHides.has(item.id)
          ? Boolean(inFlightHides.get(item.id))
          : hiddenIds.has(item.id);
      if (Boolean(item.daAn) === nextHidden) return item;
      return { ...item, daAn: nextHidden };
    });
}
