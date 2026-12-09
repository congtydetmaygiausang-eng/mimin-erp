import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  normalizeSyncKey,
  filterOutDuplicateWorkflowKhoRows,
  reconcileAuthoritativeRemote,
  matchesRealtimeIdentity,
  applyRealtimeRowMutation,
} from "./cross-device-product-sync";

describe("cross-device-product-sync", () => {
  it("normalizes sync keys consistently", () => {
    assert.equal(normalizeSyncKey(" tpj-292-rli "), "TPJ-292-RLI");
    assert.equal(normalizeSyncKey(null), "");
  });

  it("hides duplicate TP-LC workflow rows deterministically when manual variant exists", () => {
    const rows = [
      { id: "KTP-001", maSP: "m11", mau: "Den" },
      { id: "TP-LC-100-m11", maSP: "M11", mau: "Mac dinh" },
      { id: "TP-LC-101-m14", maSP: "M14", mau: "Trang" },
    ];
    const filtered = filterOutDuplicateWorkflowKhoRows(rows);
    assert.deepEqual(
      filtered.map((r) => r.id),
      ["KTP-001", "TP-LC-101-m14"],
    );
  });

  it("never resurrects local/default rows when remote Supabase data is authoritative", () => {
    const fallback = [{ id: "LOCAL-ONLY", maSP: "OLD" }];

    const emptyRemote = reconcileAuthoritativeRemote([], fallback);
    assert.equal(emptyRemote.isAuthoritative, true);
    assert.deepEqual(emptyRemote.rows, []);

    const validRemote = reconcileAuthoritativeRemote(
      [{ id: "SP-1", maSP: "NEW" }],
      fallback,
    );
    assert.equal(validRemote.isAuthoritative, true);
    assert.deepEqual(validRemote.rows, [{ id: "SP-1", maSP: "NEW" }]);

    const offline = reconcileAuthoritativeRemote(null, fallback);
    assert.equal(offline.isAuthoritative, false);
    assert.deepEqual(offline.rows, fallback);
  });

  it("matches realtime identities across id and dbId without cross-deleting different color variants of same maSP", () => {
    const blackVariant = { id: "KTP-1", dbId: "uuid-1", maSP: "M11" };
    const whiteVariant = { id: "KTP-2", dbId: "uuid-2", maSP: "M11" };

    assert.equal(
      matchesRealtimeIdentity(blackVariant, { id: "uuid-1" }, "id", false),
      true,
    );
    assert.equal(
      matchesRealtimeIdentity(whiteVariant, { id: "uuid-1" }, "id", false),
      false,
    );
  });

  it("applies INSERT, UPDATE, and DELETE immutably via realtime reducer", () => {
    const initial = [
      { id: "KTP-1", dbId: "uuid-1", maSP: "M11", tonKho: 10 },
      { id: "KTP-2", dbId: "uuid-2", maSP: "M11", tonKho: 20 },
    ];

    const afterInsert = applyRealtimeRowMutation(
      initial,
      "INSERT",
      { id: "KTP-3", dbId: "uuid-3", maSP: "M12", tonKho: 5 },
      null,
    );
    assert.equal(afterInsert.length, 3);
    assert.equal(afterInsert[0].id, "KTP-3");

    const afterUpdate = applyRealtimeRowMutation(
      afterInsert,
      "UPDATE",
      { id: "KTP-2", dbId: "uuid-2", maSP: "M11", tonKho: 99 },
      null,
    );
    assert.equal(afterUpdate.find((r) => r.id === "KTP-2")?.tonKho, 99);

    const afterDelete = applyRealtimeRowMutation(
      afterUpdate,
      "DELETE",
      null,
      { id: "uuid-1" },
    );
    assert.deepEqual(
      afterDelete.map((r) => r.id),
      ["KTP-3", "KTP-2"],
    );
  });
});
