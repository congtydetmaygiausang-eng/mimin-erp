import test from "node:test";
import assert from "node:assert/strict";
import {
  mergeAuthoritativeBangCogs,
  planBangCogsHydrationBatches,
  preserveMediaOnLightOrder,
} from "./lenh-cat-sync-utils";
import type { LenhCat } from "./lenh-cat-store";

test("preserveMediaOnLightOrder retains cached In/Theu and diagram URLs when light row omits them", () => {
  const localOrder = {
    id: "LC-2026-0417",
    maSP: "KT 07",
    tenSP: "Áo trụ",
    hinhMauInTheu: JSON.stringify({ url: "https://cdn.example.com/in-theu.jpg" }),
    fileGocInTheu: "https://cdn.example.com/goc.ai",
    soDoAo: JSON.stringify({ file: "", image: "https://cdn.example.com/so-do-ao.jpg" }),
    soDoChinh: "https://cdn.example.com/so-do-chinh.plt",
    bangCOGS: {
      tongTienVai: 9210764,
      taiLieuSanXuat: {
        thuongHieu: "Polomimin",
        hinhMauInTheu: JSON.stringify({ url: "https://cdn.example.com/in-theu.jpg" }),
        soDoAo: JSON.stringify({ file: "", image: "https://cdn.example.com/so-do-ao.jpg" }),
      },
    },
  } as unknown as LenhCat;

  const lightMapped = {
    id: "LC-2026-0417",
    maSP: "KT 07",
    tenSP: "Áo trụ",
    hinhMauInTheu: undefined,
    fileGocInTheu: undefined,
    soDoAo: undefined,
    soDoChinh: undefined,
    bangCOGS: {
      tongTienVai: 9210764,
      taiLieuSanXuat: {
        thuongHieu: "Polomimin",
      },
    },
  } as unknown as LenhCat;

  const merged = preserveMediaOnLightOrder(lightMapped, localOrder);
  assert.equal(merged.hinhMauInTheu, localOrder.hinhMauInTheu);
  assert.equal(merged.fileGocInTheu, localOrder.fileGocInTheu);
  assert.equal(merged.soDoAo, localOrder.soDoAo);
  assert.equal(merged.soDoChinh, localOrder.soDoChinh);
  assert.equal((merged.bangCOGS as any).taiLieuSanXuat.hinhMauInTheu, localOrder.hinhMauInTheu);
});

test("mergeAuthoritativeBangCogs never wipes remote hinhMauInTheu or soDo when transitioning status to DangCat with light bangCOGS", () => {
  const remoteCogs = {
    tongTienVai: 9210764,
    giaCong1SP: 15000,
    taiLieuSanXuat: {
      thuongHieu: "Polomimin",
      daiSoDoAo: "220",
      daAn: false,
      daCoSoDo: false,
      hinhMauInTheu: JSON.stringify({ url: "https://cdn.example.com/in-theu-real.jpg" }),
      fileGocInTheu: "https://cdn.example.com/goc.pdf",
      soDoAo: JSON.stringify({ file: "", image: "https://cdn.example.com/sodo-ao.jpg" }),
      soDoQuan: JSON.stringify({ file: "", image: "https://cdn.example.com/sodo-quan.jpg" }),
    },
  };

  // Simulated light order state loaded from LENH_CAT_LIGHT_SELECT
  const lightCurrentOrder = {
    id: "LC-2026-0416",
    thuongHieu: "Polomimin",
    bangCOGS: {
      tongTienVai: 9210764,
      giaCong1SP: 15000,
      taiLieuSanXuat: {
        thuongHieu: "Polomimin",
        daiSoDoAo: "220",
        daAn: false,
        daCoSoDo: false,
      },
    },
  } as unknown as Partial<LenhCat>;

  // handleConfirmForwardToToCat patches trangThai + phanCong + bangCOGS (with khoDaTru / phuLieuDaTru)
  const patchOrder: Partial<LenhCat> = {
    trangThai: "DangCat",
    bangCOGS: {
      ...(lightCurrentOrder.bangCOGS as any),
      khoDaTru: { "VAI-01": 78.744 },
      phuLieuDaTru: { "BO-01": 44 },
    },
  };

  const merged = mergeAuthoritativeBangCogs({
    remoteCogs,
    currentOrder: lightCurrentOrder,
    patchOrder,
  });

  assert.deepEqual(merged.khoDaTru, { "VAI-01": 78.744 });
  assert.deepEqual(merged.phuLieuDaTru, { "BO-01": 44 });
  assert.equal(
    merged.taiLieuSanXuat.hinhMauInTheu,
    remoteCogs.taiLieuSanXuat.hinhMauInTheu
  );
  assert.equal(merged.taiLieuSanXuat.fileGocInTheu, remoteCogs.taiLieuSanXuat.fileGocInTheu);
  assert.equal(merged.taiLieuSanXuat.soDoAo, remoteCogs.taiLieuSanXuat.soDoAo);
  assert.equal(merged.taiLieuSanXuat.soDoQuan, remoteCogs.taiLieuSanXuat.soDoQuan);
});

test("mergeAuthoritativeBangCogs honors explicit media updates from LenhCatModal", () => {
  const remoteCogs = {
    taiLieuSanXuat: {
      hinhMauInTheu: "https://old.jpg",
      daAn: false,
    },
  };

  const merged = mergeAuthoritativeBangCogs({
    remoteCogs,
    currentOrder: { id: "LC-2026-0417" },
    patchOrder: {
      hinhMauInTheu: "https://new.jpg",
      daAn: true,
    },
  });

  assert.equal(merged.taiLieuSanXuat.hinhMauInTheu, "https://new.jpg");
  assert.equal(merged.taiLieuSanXuat.daAn, true);
});

test("planBangCogsHydrationBatches prioritizes active orders and skips unchanged cached timestamps", () => {
  const cached = new Map<string, string>([
    ["LC-417", "2026-12-19T06:30:10Z"], // cached and unchanged -> skip
    ["LC-415", "2026-12-19T05:00:00Z"], // stale timestamp -> re-hydrate
    ["LC-410", "2026-12-17T01:12:32Z"], // done and unchanged -> skip
  ]);

  const plan = planBangCogsHydrationBatches({
    rows: [
      { id: "LC-417", trang_thai: "DangCat", updated_at: "2026-12-19T06:30:10Z" },
      { id: "LC-416", trang_thai: "DangCat", updated_at: "2026-12-19T06:19:35Z" },
      { id: "LC-415", trang_thai: "DangCat", updated_at: "2026-12-19T06:19:44Z" },
      { id: "LC-413", trang_thai: "Nhap", updated_at: "2026-12-19T03:39:35Z" },
      { id: "LC-410", trang_thai: "HoanThanh", updated_at: "2026-12-17T01:12:32Z" },
      { id: "LC-409", trang_thai: "HoanThanh", updated_at: "2026-12-17T01:05:00Z" },
    ],
    cachedUpdatedAtById: cached,
    activeBatchSize: 2,
    doneBatchSize: 5,
  });

  assert.deepEqual(plan.activeBatches, [["LC-416", "LC-415"], ["LC-413"]]);
  assert.deepEqual(plan.doneBatches, [["LC-409"]]);
});
