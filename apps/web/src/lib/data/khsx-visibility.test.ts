import test from "node:test";
import assert from "node:assert/strict";
import {
  applyKhsxVisibilityFlags,
  mergeKhsxVisibilitySets,
  type KhsxVisibilityRecord,
} from "./khsx-visibility";

type MockKhsx = KhsxVisibilityRecord & { label: string };

test("hiding KHSX items persists across F5 when remote visibility doc is present", () => {
  const items: MockKhsx[] = [
    { id: "KHSX-2026-TPJ-350", label: "TPJ-350" },
    { id: "KHSX-2026-M01", label: "M01" },
  ];

  const merged = mergeKhsxVisibilitySets({
    hasRemoteDoc: true,
    remoteHiddenIds: ["KHSX-2026-TPJ-350", "KHSX-2026-M01"],
    remoteDeletedIds: [],
    localHiddenIds: new Set(),
    localDeletedIds: new Set(),
    inFlightHides: new Map(),
    inFlightDeletes: new Set(),
  });

  const flagged = applyKhsxVisibilityFlags(items, merged.hiddenIds, merged.deletedIds);
  assert.deepEqual(
    flagged.map((i) => ({ id: i.id, daAn: i.daAn })),
    [
      { id: "KHSX-2026-TPJ-350", daAn: true },
      { id: "KHSX-2026-M01", daAn: true },
    ]
  );
});

test("in-flight hide/unhide overrides stale remote visibility doc during F5 or background sync", () => {
  const merged = mergeKhsxVisibilitySets({
    hasRemoteDoc: true,
    remoteHiddenIds: ["KHSX-2026-M01"],
    remoteDeletedIds: [],
    localHiddenIds: new Set(["KHSX-2026-TPJ-350"]),
    localDeletedIds: new Set(),
    inFlightHides: new Map([
      ["KHSX-2026-TPJ-350", true],
      ["KHSX-2026-M01", false],
    ]),
    inFlightDeletes: new Set(),
  });

  assert.equal(merged.hiddenIds.has("KHSX-2026-TPJ-350"), true);
  assert.equal(merged.hiddenIds.has("KHSX-2026-M01"), false);
});

test("falls back to localHiddenIds when remote visibility doc does not exist yet", () => {
  const items: MockKhsx[] = [
    { id: "KHSX-2026-TPJ-350", label: "TPJ-350" },
    { id: "KHSX-2026-M01", label: "M01" },
  ];

  const merged = mergeKhsxVisibilitySets({
    hasRemoteDoc: false,
    remoteHiddenIds: [],
    remoteDeletedIds: [],
    localHiddenIds: new Set(["KHSX-2026-TPJ-350"]),
    localDeletedIds: new Set(["KHSX-2026-M01"]),
    inFlightHides: new Map(),
    inFlightDeletes: new Set(),
  });

  const flagged = applyKhsxVisibilityFlags(items, merged.hiddenIds, merged.deletedIds);
  assert.deepEqual(flagged, [{ id: "KHSX-2026-TPJ-350", label: "TPJ-350", daAn: true }]);
});


test("dirty unsynced bulk hide of 70 KHSX items stays hidden against stale remote doc", () => {
  const items: MockKhsx[] = Array.from({ length: 70 }, (_, idx) => ({
    id: `KHSX-2026-${String(idx + 1).padStart(3, "0")}`,
    label: `SP-${idx + 1}`,
  }));

  const dirtyHides = new Map<string, boolean>(items.map((item) => [item.id, true]));
  const merged = mergeKhsxVisibilitySets({
    hasRemoteDoc: true,
    remoteHiddenIds: [],
    remoteDeletedIds: [],
    localHiddenIds: new Set(),
    localDeletedIds: new Set(),
    inFlightHides: dirtyHides,
    inFlightDeletes: new Set(),
  });

  const flagged = applyKhsxVisibilityFlags(items, merged.hiddenIds, merged.deletedIds, dirtyHides);
  assert.equal(flagged.length, 70);
  assert.equal(flagged.every((i) => i.daAn === true), true);
});
