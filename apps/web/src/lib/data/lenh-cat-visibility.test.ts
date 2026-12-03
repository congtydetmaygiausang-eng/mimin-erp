import test from "node:test";
import assert from "node:assert/strict";
import {
  computeRemainingDeletedIds,
  computeRemainingHiddenMap,
  mergeLocalOrdersWithDefaults,
  mergeRemoteOrdersWithDefaults,
  prependCreatedOrder,
  type LenhCatVisibilityRecord,
} from "./lenh-cat-visibility";

type MockOrder = LenhCatVisibilityRecord & { label: string };

const identity = (x: MockOrder): MockOrder => x;
const syncOrder = (item: MockOrder): MockOrder => item;

test("all default orders start hidden (daAn: true) on fresh load and stale-cache migration", () => {
  const defaults: MockOrder[] = [
    { id: "LC-2026-0362", label: "M01" },
    { id: "LC-2026-0363", label: "M02", daAn: false },
  ];
  const staleStored: MockOrder[] = [
    { id: "LC-2026-0362", label: "M01", daAn: false },
    { id: "LC-2026-0376", label: "Real", daAn: false },
  ];

  const migrated = mergeLocalOrdersWithDefaults({
    stored: staleStored,
    defaults,
    deletedIds: new Set(),
    hiddenMap: {},
    forceHideDefaults: true,
    sanitize: identity,
    syncWithDefault: syncOrder,
  });

  const byId = new Map(migrated.map((o) => [o.id, o]));
  assert.equal(byId.get("LC-2026-0362")?.daAn, true);
  assert.equal(byId.get("LC-2026-0363")?.daAn, true);
  assert.equal(byId.get("LC-2026-0376")?.daAn, false);
});

test("mergeRemoteOrdersWithDefaults keeps non-remote default orders stably in hidden tab instead of dropping them", () => {
  const defaults: MockOrder[] = [
    { id: "LC-2026-0362", label: "Dummy 1", daAn: true },
    { id: "LC-2026-0363", label: "Dummy 2", daAn: true },
  ];
  const remoteItems: MockOrder[] = [
    { id: "LC-2026-0376", label: "Real Active", daAn: false },
    { id: "LC-2026-0375", label: "Real Hidden", daAn: true },
  ];

  const merged = mergeRemoteOrdersWithDefaults({
    remoteItems,
    defaults,
    localItems: defaults,
    deletedIds: new Set(),
    inFlightDeletes: new Set(),
    hiddenMap: {},
    inFlightHides: new Map(),
    sanitize: identity,
    syncWithDefault: syncOrder,
  });

  assert.equal(merged.length, 4);
  assert.equal(merged.filter((o) => !o.daAn).length, 1);
  assert.equal(merged.filter((o) => Boolean(o.daAn)).length, 3);
});

test("explicit local unhide on a non-remote default order survives remote sync, and deleted dummy orders stay deleted", () => {
  const defaults: MockOrder[] = [
    { id: "LC-2026-0362", label: "Dummy 1", daAn: true },
    { id: "LC-2026-0363", label: "Dummy 2", daAn: true },
  ];
  const remoteIds = new Set(["LC-2026-0376"]);
  const defaultIds = new Set(defaults.map((d) => d.id));

  const remainingHidden = computeRemainingHiddenMap(
    { "LC-2026-0362": false, "LC-2026-0376": true },
    remoteIds,
    new Map()
  );
  assert.deepEqual(remainingHidden, { "LC-2026-0362": false });

  const remainingDeleted = computeRemainingDeletedIds(
    new Set(["LC-2026-0363", "LC-2026-0999"]),
    defaultIds,
    remoteIds,
    new Set()
  );
  assert.deepEqual(remainingDeleted, ["LC-2026-0363"]);

  const merged = mergeRemoteOrdersWithDefaults({
    remoteItems: [{ id: "LC-2026-0376", label: "Real Active", daAn: false }],
    defaults,
    localItems: defaults,
    deletedIds: new Set(remainingDeleted),
    inFlightDeletes: new Set(),
    hiddenMap: remainingHidden,
    inFlightHides: new Map(),
    sanitize: identity,
    syncWithDefault: syncOrder,
  });

  assert.deepEqual(
    merged.map((o) => ({ id: o.id, daAn: o.daAn })),
    [
      { id: "LC-2026-0376", daAn: false },
      { id: "LC-2026-0362", daAn: false },
    ]
  );
});

test("prependCreatedOrder normalizes daAn to false and mergeRemoteOrdersWithDefaults preserves in-flight creates across stale fetches", () => {
  const defaults: MockOrder[] = [
    { id: "LC-2026-0362", label: "Dummy 1", daAn: true },
  ];
  const created: MockOrder = { id: "LC-2026-0378", label: "New Order" };
  const localAfterCreate = prependCreatedOrder(defaults, created);

  assert.equal(localAfterCreate[0].id, "LC-2026-0378");
  assert.equal(localAfterCreate[0].daAn, false);

  const mergedWhileRemoteStale = mergeRemoteOrdersWithDefaults({
    remoteItems: [],
    defaults,
    localItems: localAfterCreate,
    deletedIds: new Set(),
    inFlightDeletes: new Set(),
    hiddenMap: {},
    inFlightHides: new Map(),
    inFlightCreates: new Set(["LC-2026-0378"]),
    sanitize: identity,
    syncWithDefault: syncOrder,
  });

  assert.deepEqual(
    mergedWhileRemoteStale.map((o) => ({ id: o.id, daAn: o.daAn })),
    [
      { id: "LC-2026-0378", daAn: false },
      { id: "LC-2026-0362", daAn: true },
    ]
  );
});


test("computeRemainingDeletedIds clears restored remote orders while keeping deleted defaults and in-flight deletes", () => {
  const remaining = computeRemainingDeletedIds(
    new Set(["LC-2026-0001", "LC-2026-0376", "LC-2026-0377", "LC-2026-9999"]),
    new Set(["LC-2026-0001"]),
    new Set(["LC-2026-0376", "LC-2026-0377", "LC-2026-9999"]),
    new Set(["LC-2026-9999"])
  );

  assert.deepEqual(remaining, ["LC-2026-0001", "LC-2026-9999"]);
});
