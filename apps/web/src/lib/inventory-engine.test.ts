import test from "node:test";
import assert from "node:assert/strict";
import {
  addDeletedVaiSku,
  addNewVai,
  deleteInventoryItem,
  fromSupabaseKhoRow,
  getInventory,
  getInventoryByMaVT,
  nhapKho,
  readDeletedVaiSkus,
  resetInventory,
  syncInventoryWithSupabase,
  toSupabaseKhoRow,
  updateVaiInfo,
  upsertInventoryItem,
} from "./inventory-engine";
import { safeSet } from "./safe-storage";

function createMockStorage() {
  const store = new Map<string, string>();
  return {
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
    removeItem(key: string) {
      store.delete(key);
    },
  };
}

function createFakeSupabaseClient(options: {
  deleteResult?: { data: any; error: any };
  checkResult?: { data: any; error: any };
  upsertResult?: { data: any; error: any };
}) {
  return {
    from: (_table: string) => ({
      upsert: (_row: any, _opts?: any) => ({
        select: async () => options.upsertResult ?? { data: [{ sku: "VAI-99" }], error: null },
      }),
      delete: () => ({
        eq: (_col: string, _val: string) => ({
          select: async () => options.deleteResult ?? { data: [{ sku: "VAI-99" }], error: null },
        }),
      }),
      select: () => ({
        eq: (_col: string, _val: string) => ({
          maybeSingle: async () => options.checkResult ?? { data: null, error: null },
        }),
      }),
    }),
  } as any;
}

test("kho-vai Supabase edit & delete lifecycle: upserts cleanly, deletes atomically, and blocks fake local delete on RLS/FK failures", async () => {
  const originalWindow = (globalThis as any).window;
  const originalLocalStorage = (globalThis as any).localStorage;
  const mockStorage = createMockStorage();

  (globalThis as any).window = {
    dispatchEvent: () => true,
    CustomEvent: class CustomEvent {
      constructor(public type: string, public detail?: any) {}
    },
  };
  (globalThis as any).localStorage = mockStorage;

  try {
    const sample = {
      maVT: "VAI-99",
      tenVT: "Cá sấu test",
      mauSac: "Xanh test",
      donGia: 74000,
      tonToiThieu: 0,
      loai: "Vải",
      dvt: "kg",
      tonKho: 120,
      ghiChu: "",
      kho: "Kho vải",
      soCayNhap: 6,
      tonCay: 6,
      tyLeHaoHut: 0,
    };

    assert.equal(addNewVai(sample), true);
    assert.equal(
      updateVaiInfo("VAI-99", { tenVT: "Cá sấu sửa", donGia: 82000 }, { skipRemoteSync: true }),
      true
    );

    const okClient = createFakeSupabaseClient({});
    await upsertInventoryItem({ ...sample, tenVT: "Cá sấu sửa", donGia: 82000 }, { client: okClient });
    assert.equal(getInventory()["VAI-99"]?.donGia, 82000);

    // 1. RLS rejects upsert (0 rows returned) -> must throw
    const rlsUpsertClient = createFakeSupabaseClient({
      upsertResult: { data: [], error: null },
    });
    await assert.rejects(
      () => upsertInventoryItem(sample, { client: rlsUpsertClient }),
      /RLS/
    );

    // 2. RLS blocks delete (0 rows deleted, row still exists on server) -> must throw & keep local cache!
    const rlsDeleteClient = createFakeSupabaseClient({
      deleteResult: { data: [], error: null },
      checkResult: { data: { sku: "VAI-99" }, error: null },
    });
    await assert.rejects(
      () => deleteInventoryItem("VAI-99", { client: rlsDeleteClient }),
      /RLS/
    );
    assert.equal(getInventory()["VAI-99"]?.maVT, "VAI-99");

    // 3. FK constraint error 23503 -> must throw clear message & keep local cache!
    const fkDeleteClient = createFakeSupabaseClient({
      deleteResult: { data: null, error: { code: "23503", message: "violates fk" } },
    });
    await assert.rejects(
      () => deleteInventoryItem("VAI-99", { client: fkDeleteClient }),
      /dữ liệu liên kết/
    );
    assert.equal(getInventory()["VAI-99"]?.maVT, "VAI-99");

    // 4. Successful delete removes from cache & records deleted tombstone
    await deleteInventoryItem("VAI-99", { client: okClient });
    assert.equal(getInventory()["VAI-99"], undefined);
    assert.deepEqual(readDeletedVaiSkus(), ["VAI-99"]);

    // 5. Re-creating clears deleted tombstone
    assert.equal(addNewVai(sample), true);
    assert.deepEqual(readDeletedVaiSkus(), []);

    // 6. Mã Màu & Mã Màu (Ptn) round-trip via Supabase ghi_chu metadata & clearing back to ""
    const withCodes = {
      ...sample,
      maMau: "029",
      maMauPtn: "19-4024 TCX",
      ghiChu: "Ghi chú mẫu",
    };
    const supaRow = toSupabaseKhoRow(withCodes);
    const restored = fromSupabaseKhoRow(supaRow as any, sample);
    assert.equal(restored.maMau, "029");
    assert.equal(restored.maMauPtn, "19-4024 TCX");
    assert.equal(restored.ghiChu, "Ghi chú mẫu");

    const clearedRow = toSupabaseKhoRow({ ...withCodes, maMau: "", maMauPtn: "" });
    const restoredCleared = fromSupabaseKhoRow(clearedRow as any, withCodes);
    assert.equal(restoredCleared.maMau, "");
    assert.equal(restoredCleared.maMauPtn, "");
  } finally {
    (globalThis as any).window = originalWindow;
    (globalThis as any).localStorage = originalLocalStorage;
  }
});

test("syncInventoryWithSupabase luôn đồng bộ lại mã vải có thật trên server (VAI-33) kể cả khi máy cục bộ từng giữ deleted tombstone", async () => {
  const originalWindow = (globalThis as any).window;
  const originalLocalStorage = (globalThis as any).localStorage;
  const mockStorage = createMockStorage();

  (globalThis as any).window = {
    dispatchEvent: () => true,
    CustomEvent: class CustomEvent {
      constructor(public type: string, public detail?: any) {}
    },
  };
  (globalThis as any).localStorage = mockStorage;

  try {
    // Giả lập máy khác từng xóa VAI-33 trong localStorage nhưng Supabase hiện đang có VAI-33
    addDeletedVaiSku("VAI-33");
    assert.deepEqual(readDeletedVaiSkus(), ["VAI-33"]);

    const remoteSyncClient = {
      from: (_table: string) => ({
        select: (_cols: string) => ({
          eq: async (_col: string, _val: string) => ({
            data: [
              {
                sku: "VAI-33",
                ten_vt: "BEIGE",
                loai: "Vai",
                loai_chi_tiet: "Cá sấu poly",
                mau_sac: "BEIGE",
                dvt: "kg",
                don_gia: 74000,
                ton_kho: 18.52,
                ton_toi_thieu: 0,
                so_cay_nhap: 0,
                ton_cay: 4,
                ty_le_hao_hut: 4,
                kho: "Kho vải",
                ghi_chu: null,
              },
            ],
            error: null,
          }),
        }),
      }),
    } as any;

    await syncInventoryWithSupabase({ client: remoteSyncClient });

    assert.deepEqual(readDeletedVaiSkus(), []);
    assert.equal(getInventory()["VAI-33"]?.tonKho, 18.52);
    assert.equal(getInventoryByMaVT("vai-33")?.maVT, "VAI-33");
  } finally {
    (globalThis as any).window = originalWindow;
    (globalThis as any).localStorage = originalLocalStorage;
  }
});

test("nhapKho VAI-33 vẫn thành công khi localStorage bị đầy quota hoặc bị xóa sau khi sync", async () => {
  const originalWindow = (globalThis as any).window;
  const originalLocalStorage = (globalThis as any).localStorage;
  const store = new Map<string, string>();
  const quotaMockStorage = {
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    setItem(_key: string, _value: string) {
      const err = new Error("QuotaExceededError");
      (err as any).name = "QuotaExceededError";
      throw err;
    },
    removeItem(key: string) {
      store.delete(key);
    },
  };

  (globalThis as any).window = {
    dispatchEvent: () => true,
    CustomEvent: class CustomEvent {
      constructor(public type: string, public detail?: any) {}
    },
  };
  (globalThis as any).localStorage = quotaMockStorage;

  try {
    resetInventory();
    const remoteSyncClient = {
      from: (_table: string) => ({
        select: (_cols: string) => ({
          eq: async (_col: string, _val: string) => ({
            data: [
              {
                sku: "VAI-33",
                ten_vt: "BEIGE",
                loai: "Vai",
                loai_chi_tiet: "Cá sấu poly",
                mau_sac: "BEIGE",
                dvt: "kg",
                don_gia: 74000,
                ton_kho: 4.62,
                ton_toi_thieu: 0,
                so_cay_nhap: 0,
                ton_cay: 4,
                ty_le_hao_hut: 4,
                kho: "Kho vải",
                ghi_chu: null,
              },
            ],
            error: null,
          }),
        }),
      }),
    } as any;

    await syncInventoryWithSupabase({ client: remoteSyncClient });

    // localStorage bị từ chối ghi (null), nhưng memoryInventory vẫn giữ VAI-33
    assert.equal(quotaMockStorage.getItem("mimin_kho_vai_inventory"), null);
    assert.equal(getInventory()["VAI-33"]?.tonKho, 4.62);

    const resQuota = nhapKho("VAI-33", 360, null, "test quota", {
      donGia: 74000,
      skipRemoteSync: true,
    });
    assert.equal(resQuota.ok, true);
    assert.equal(resQuota.tonKhoSau, 364.62);
    assert.equal(getInventoryByMaVT("VAI-33")?.tonKho, 364.62);

    // Giả lập localStorage đã ghi thành công rồi bị xóa sạch khóa mimin_kho_vai_inventory
    const writableStorage = createMockStorage();
    (globalThis as any).localStorage = writableStorage;
    resetInventory();
    await syncInventoryWithSupabase({ client: remoteSyncClient });
    assert.ok(writableStorage.getItem("mimin_kho_vai_inventory"));
    writableStorage.removeItem("mimin_kho_vai_inventory");

    const resAfterWipe = nhapKho("VAI-33", 10, null, "test wiped", {
      donGia: 74000,
      skipRemoteSync: true,
    });
    assert.equal(resAfterWipe.ok, true);
    assert.equal(resAfterWipe.tonKhoSau, 14.62);
    assert.equal(getInventoryByMaVT("VAI-33")?.tonKho, 14.62);
  } finally {
    (globalThis as any).window = originalWindow;
    (globalThis as any).localStorage = originalLocalStorage;
  }
});

test("nhapKho VAI-33 dùng fallbackItem khi cache hoàn toàn trống và safeSet không xóa mimin_kho_vai_inventory khi đầy quota", () => {
  const originalWindow = (globalThis as any).window;
  const originalLocalStorage = (globalThis as any).localStorage;
  const mockStorage = createMockStorage();

  (globalThis as any).window = {
    dispatchEvent: () => true,
    CustomEvent: class CustomEvent {
      constructor(public type: string, public detail?: any) {}
    },
  };
  (globalThis as any).localStorage = mockStorage;

  try {
    resetInventory();
    const vai33 = {
      maVT: "VAI-33",
      tenVT: "BEIGE",
      mauSac: "BEIGE",
      donGia: 74000,
      tonToiThieu: 0,
      loai: "Cá sấu poly",
      dvt: "kg",
      tonKho: 4.62,
      ghiChu: "",
      kho: "Kho vải",
      soCayNhap: 0,
      tonCay: 4,
      tyLeHaoHut: 4,
    };

    const resFallback = nhapKho("VAI-33", 100, null, "test fallback", {
      fallbackItem: vai33,
      donGia: 74000,
      skipRemoteSync: true,
    });
    assert.equal(resFallback.ok, true);
    assert.equal(resFallback.tonKhoSau, 104.62);
    assert.equal(getInventoryByMaVT("VAI-33")?.tonKho, 104.62);

    // Đảm bảo safeSet khi đầy quota không bao giờ xóa mimin_kho_vai_inventory
    const savedKhoVai = JSON.stringify({ "VAI-33": { ...vai33, tonKho: 104.62 } });
    const quotaStore = new Map<string, string>([
      ["mimin_kho_vai_inventory", savedKhoVai],
      ["mimin_lenh_cat_v4", "large-cache-payload"],
    ]);
    const failingSetStorage = {
      getItem(key: string) {
        return quotaStore.has(key) ? quotaStore.get(key)! : null;
      },
      setItem(key: string, value: string) {
        if (key === "mimin_kho_vai_v2") {
          const err = new Error("QuotaExceededError");
          (err as any).name = "QuotaExceededError";
          throw err;
        }
        quotaStore.set(key, String(value));
      },
      removeItem(key: string) {
        quotaStore.delete(key);
      },
    };
    (globalThis as any).localStorage = failingSetStorage;

    const ok = safeSet("mimin_kho_vai_v2", JSON.stringify([{ id: 1 }]));
    assert.equal(ok, false);
    assert.equal(quotaStore.get("mimin_kho_vai_inventory"), savedKhoVai);
    assert.equal(quotaStore.get("mimin_lenh_cat_v4"), undefined);
  } finally {
    (globalThis as any).window = originalWindow;
    (globalThis as any).localStorage = originalLocalStorage;
  }
});
