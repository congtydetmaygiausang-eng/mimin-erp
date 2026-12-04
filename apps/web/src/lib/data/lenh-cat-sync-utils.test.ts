import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { LenhCat } from "./lenh-cat-store";
import {
  applyRealtimeDeleteLenhCat,
  applyRealtimeInsertOrUpdateLenhCat,
  normalizeRemoteDummyVisibility,
  serializeCompactLenhCatCache,
} from "./lenh-cat-sync-utils";

function makeOrder(id: string, overrides: Partial<LenhCat> = {}): LenhCat {
  return {
    id,
    loaiLenh: "HangNha",
    loaiSP: "AoTru",
    maSP: `SP-${id}`,
    tenSP: `Áo ${id}`,
    tongSL: 100,
    hanHoanThanh: "2026-12-30",
    tiLeSize: "L-3XL",
    dsMau: [],
    dsPhuLieu: [],
    phanCong: [],
    chiPhiCoDinh: {},
    phuTrachCat: "Tổ cắt",
    phuTrachSX: "Sang",
    ghiChu: "",
    trangThai: "Nhap",
    phienBanDinhMuc: 1,
    ngayTao: "2026-12-04",
    nguoiTao: "Cường",
    daAn: false,
    ...overrides,
  };
}

describe("lenh-cat-sync-utils", () => {
  it("applies Supabase Realtime INSERT/UPDATE and uses remote daAn instead of stale local flag", () => {
    const existing = [makeOrder("LC-2026-0387", { tenSP: "Cũ", daAn: false })];
    const incoming = makeOrder("LC-2026-0387", { tenSP: "Mới từ máy khác", daAn: true });

    const next = applyRealtimeInsertOrUpdateLenhCat({
      currentList: existing,
      incomingOrder: incoming,
      pendingHiddenMap: new Map(),
      pendingDeleteSet: new Set(),
      recentlyDeletedAtMap: new Map(),
    });

    assert.equal(next.length, 1);
    assert.equal(next[0].tenSP, "Mới từ máy khác");
    assert.equal(next[0].daAn, true);
  });

  it("prepends new Realtime order created on another machine and skips orders in pendingDelete", () => {
    const existing = [makeOrder("LC-2026-0387")];
    const createdRemote = makeOrder("LC-2026-0389");
    const deletingRemote = makeOrder("LC-2026-0390");

    const afterCreate = applyRealtimeInsertOrUpdateLenhCat({
      currentList: existing,
      incomingOrder: createdRemote,
      pendingHiddenMap: new Map(),
      pendingDeleteSet: new Set(["LC-2026-0390"]),
      recentlyDeletedAtMap: new Map(),
    });
    assert.deepEqual(afterCreate.map((x) => x.id), ["LC-2026-0389", "LC-2026-0387"]);

    const afterSkippedDelete = applyRealtimeInsertOrUpdateLenhCat({
      currentList: afterCreate,
      incomingOrder: deletingRemote,
      pendingHiddenMap: new Map(),
      pendingDeleteSet: new Set(["LC-2026-0390"]),
      recentlyDeletedAtMap: new Map(),
    });
    assert.deepEqual(afterSkippedDelete.map((x) => x.id), ["LC-2026-0389", "LC-2026-0387"]);
  });

  it("respects pendingHiddenMap only while client mutation is in flight, and deletes cleanly", () => {
    const existing = [makeOrder("LC-2026-0387", { daAn: true })];
    const incoming = makeOrder("LC-2026-0387", { daAn: false });

    const withPendingHide = applyRealtimeInsertOrUpdateLenhCat({
      currentList: existing,
      incomingOrder: incoming,
      pendingHiddenMap: new Map([["LC-2026-0387", true]]),
      pendingDeleteSet: new Set(),
      recentlyDeletedAtMap: new Map(),
    });
    assert.equal(withPendingHide[0].daAn, true);

    const afterDelete = applyRealtimeDeleteLenhCat(withPendingHide, "LC-2026-0387");
    assert.equal(afterDelete.length, 0);
  });

  it("strips heavy inline data URLs if compact cache exceeds localStorage limit", () => {
    const hugeBase64 = `data:image/png;base64,${"A".repeat(4000)}`;
    const order = makeOrder("LC-2026-0388", { hinhAnh: hugeBase64 });

    const serialized = serializeCompactLenhCatCache([order], new Set(), 500);
    const parsed = JSON.parse(serialized) as LenhCat[];
    assert.equal(parsed[0].id, "LC-2026-0388");
    assert.equal(parsed[0].hinhAnh, "");
  });

  it("normalizes remote dummy visibility doc cleanly", () => {
    const doc = normalizeRemoteDummyVisibility({
      hiddenMap: { "LC-M01": false, bad: "yes" },
      deletedIds: ["LC-M02", " LC-M02 ", ""],
    });
    assert.deepEqual(doc.hiddenMap, { "LC-M01": false });
    assert.deepEqual(doc.deletedIds, ["LC-M02"]);
  });
});
