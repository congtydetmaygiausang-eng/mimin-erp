import test from "node:test";
import assert from "node:assert/strict";
import {
  buildRevertedLenhCatPatch,
  canRevertForwardToLenhCat,
  describeRevertForwardAction,
  executeAtomicFabricDeduction,
  hasPendingFabricDeduction,
  planAtomicFabricDeduction,
  tinhCanhBaoThieuVaiTheoMaVai,
  tinhKgVaiCanTheoMaVai,
  type FabricStorageAdapter,
} from "./lenh-cat-stock-sync";
import type { LenhCat, MauVai } from "./data/lenh-cat-store";

function makeMau(overrides: Partial<MauVai> = {}): MauVai {
  return {
    ten: "XÁM TRẮNG",
    maSKU: "XAM_TRANG",
    slDuKien: 150,
    maVai: "VAI-02",
    dinhMuc: 0.2833,
    maVaiQuan: "VAI-02",
    dinhMucQuan: 0.2833,
    phanBoSize: [],
    ...overrides,
  } as MauVai;
}

test("1. tinhCanhBaoThieuVaiTheoMaVai gộp đủ Áo + Quần cho Hàng Bộ và cộng dồn nhiều màu trùng mã vải", () => {
  const dsMau: MauVai[] = [
    makeMau({ ten: "RÊU", maVai: "VAI-08", maVaiQuan: "VAI-08", slDuKien: 150 }),
    makeMau({ ten: "XÁM TRẮNG", maVai: "VAI-02", maVaiQuan: "VAI-02", slDuKien: 150 }),
  ];

  const { shortages, alerts } = tinhCanhBaoThieuVaiTheoMaVai({
    dsMau,
    isBo: true,
    stockBySku: {
      "VAI-08": { tonKho: 120, tenVT: "RÊU" },
      "VAI-02": { tonKho: 40, tenVT: "XÁM TRẮNG" },
    },
  });

  // Hàng Bộ: 150 * (0.2833 + 0.2833) = 84.99 kg (không phải 42.495 kg)
  assert.equal(shortages.length, 1);
  assert.equal(shortages[0]!.maVT, "VAI-02");
  assert.equal(shortages[0]!.canKg, 84.99);
  assert.equal(shortages[0]!.tonKho, 40);
  assert.equal(shortages[0]!.thieu, 44.99);
  assert.ok(alerts[0]!.includes("84,99 kg"));
  assert.ok(alerts[0]!.includes("40 kg"));
  assert.ok(alerts[0]!.includes("44,99 kg"));

  // Cộng dồn 2 màu trùng mã vải: mỗi màu áo cần 30kg (tổng 60kg), kho còn 50kg -> thiếu 10kg
  const duplicateSkuCheck = tinhCanhBaoThieuVaiTheoMaVai({
    dsMau: [
      makeMau({ ten: "MÀU A", maVai: "VAI-01", dinhMuc: 0.3, slDuKien: 100, maVaiQuan: "", dinhMucQuan: 0 }),
      makeMau({ ten: "MÀU B", maVai: "VAI-01", dinhMuc: 0.3, slDuKien: 100, maVaiQuan: "", dinhMucQuan: 0 }),
    ],
    isBo: false,
    stockBySku: { "VAI-01": { tonKho: 50, tenVT: "TRẮNG" } },
  });
  assert.equal(duplicateSkuCheck.shortages.length, 1);
  assert.equal(duplicateSkuCheck.shortages[0]!.canKg, 60);
  assert.equal(duplicateSkuCheck.shortages[0]!.thieu, 10);
});

test("2. planAtomicFabricDeduction chặn All-or-Nothing khi chỉ 1/5 mã vải thiếu, tuyệt đối không sinh lệnh trừ", () => {
  const dsMau: MauVai[] = [
    makeMau({ ten: "RÊU", maVai: "VAI-08", maVaiQuan: "VAI-08" }),
    makeMau({ ten: "CỔ VỊT", maVai: "VAI-11", maVaiQuan: "VAI-11" }),
    makeMau({ ten: "XANH ĐEN", maVai: "VAI-15", maVaiQuan: "VAI-15" }),
    makeMau({ ten: "XÁM TRẮNG", maVai: "VAI-02", maVaiQuan: "VAI-02" }),
    makeMau({ ten: "NÂU 11", maVai: "VAI-26", maVaiQuan: "VAI-26" }),
  ];
  const canBySku = tinhKgVaiCanTheoMaVai(dsMau, true);

  const plan = planAtomicFabricDeduction({
    canBySku,
    khoDaTruCu: {},
    stockBySku: {
      "VAI-08": { tonKho: 120, tenVT: "RÊU" },
      "VAI-11": { tonKho: 320, tenVT: "CỔ VỊT" },
      "VAI-15": { tonKho: 360, tenVT: "XANH ĐEN" },
      "VAI-02": { tonKho: 40, tenVT: "XÁM TRẮNG" },
      "VAI-26": { tonKho: 360, tenVT: "NÂU 11" },
    },
  });

  assert.equal(plan.canProceed, false);
  assert.equal(plan.shortages.length, 1);
  assert.equal(plan.updates.length, 0);
  assert.deepEqual(plan.nextKhoDaTru, {});
});

test("3. executeAtomicFabricDeduction giữ nguyên tồn kho khi thiếu vải, trừ đủ khi hợp lệ, và rollback nếu lỗi giữa chừng", async () => {
  const dsMau: MauVai[] = [
    makeMau({ ten: "RÊU", maVai: "VAI-08", maVaiQuan: "VAI-08" }),
    makeMau({ ten: "XÁM TRẮNG", maVai: "VAI-02", maVaiQuan: "VAI-02" }),
  ];

  // Trường hợp A: VAI-02 chỉ còn 40kg -> KHÔNG được trừ cả VAI-08 lẫn VAI-02
  const stockA: Record<string, number> = { "VAI-08": 120, "VAI-02": 40 };
  const txA: string[] = [];
  const adapterA: FabricStorageAdapter = {
    async fetchBySkus() {
      return {
        "VAI-08": { tonKho: stockA["VAI-08"]!, tenVT: "RÊU", donGia: 62000 },
        "VAI-02": { tonKho: stockA["VAI-02"]!, tenVT: "XÁM TRẮNG", donGia: 74000 },
      };
    },
    async updateStock(sku, nextTonKho) {
      stockA[sku] = nextTonKho;
      return { ok: true };
    },
    async insertTransaction(tx) {
      txA.push(tx.id);
      return { ok: true };
    },
  };

  const resA = await executeAtomicFabricDeduction({
    lenhId: "LC-2026-0389",
    dsMau,
    isBo: true,
    khoDaTruCu: {},
    nguoiThucHien: "test@mimin.vn",
    adapter: adapterA,
  });
  assert.equal(resA.ok, false);
  assert.equal(resA.blockedByShortage, true);
  assert.equal(stockA["VAI-08"], 120);
  assert.equal(stockA["VAI-02"], 40);
  assert.equal(txA.length, 0);

  // Trường hợp B: Đủ vải -> trừ chính xác từng mã & idempotent khi chạy lại
  const stockB: Record<string, number> = { "VAI-08": 120, "VAI-02": 100 };
  const txB = new Map<string, string>();
  const adapterB: FabricStorageAdapter = {
    async fetchBySkus() {
      return {
        "VAI-08": { tonKho: stockB["VAI-08"]!, tenVT: "RÊU", donGia: 62000 },
        "VAI-02": { tonKho: stockB["VAI-02"]!, tenVT: "XÁM TRẮNG", donGia: 74000 },
      };
    },
    async updateStock(sku, nextTonKho) {
      stockB[sku] = nextTonKho;
      return { ok: true };
    },
    async insertTransaction(tx) {
      txB.set(tx.id, tx.ma_vt);
      return { ok: true };
    },
    async deleteTransaction(id) {
      txB.delete(id);
    },
  };

  const resB = await executeAtomicFabricDeduction({
    lenhId: "LC-2026-0389",
    dsMau,
    isBo: true,
    khoDaTruCu: {},
    nguoiThucHien: "test@mimin.vn",
    adapter: adapterB,
  });
  assert.equal(resB.ok, true);
  assert.equal(stockB["VAI-08"], 35.01);
  assert.equal(stockB["VAI-02"], 15.01);
  assert.equal(txB.size, 2);

  // Kiểm tra hasPendingFabricDeduction (khi đủ vs khi thiếu)
  assert.equal(
    hasPendingFabricDeduction({
      loaiSP: "BoCoTron",
      dsMau,
      bangCOGS: { tongTienVai: 0, tongTienPhuLieu: 0, giaCong1SP: 0, tongChiPhiCoDinh: 0, giaVonBinhQuan: 0, khoDaTru: resB.khoDaTruMoi },
    }),
    false
  );
  assert.equal(
    hasPendingFabricDeduction({
      loaiSP: "BoCoTron",
      dsMau,
      bangCOGS: { tongTienVai: 0, tongTienPhuLieu: 0, giaCong1SP: 0, tongChiPhiCoDinh: 0, giaVonBinhQuan: 0, khoDaTru: { "VAI-08": 84.99, "VAI-02": 40 } },
    }),
    true
  );

  // Trường hợp C: Lỗi update ở mã thứ 2 -> phải rollback mã thứ 1 + xóa giao dịch
  const stockC: Record<string, number> = { "VAI-08": 120, "VAI-02": 100 };
  const txC = new Set<string>();
  let callCount = 0;
  const adapterC: FabricStorageAdapter = {
    async fetchBySkus() {
      return {
        "VAI-08": { tonKho: stockC["VAI-08"]!, tenVT: "RÊU", donGia: 62000 },
        "VAI-02": { tonKho: stockC["VAI-02"]!, tenVT: "XÁM TRẮNG", donGia: 74000 },
      };
    },
    async updateStock(sku, nextTonKho) {
      callCount += 1;
      if (callCount === 2) {
        return { ok: false, error: "Concurrent stock conflict" };
      }
      stockC[sku] = nextTonKho;
      return { ok: true };
    },
    async insertTransaction(tx) {
      txC.add(tx.id);
      return { ok: true };
    },
    async deleteTransaction(id) {
      txC.delete(id);
    },
  };

  const resC = await executeAtomicFabricDeduction({
    lenhId: "LC-2026-0389",
    dsMau,
    isBo: true,
    khoDaTruCu: {},
    nguoiThucHien: "test@mimin.vn",
    adapter: adapterC,
  });
  assert.equal(resC.ok, false);
  assert.equal(stockC["VAI-08"], 120);
  assert.equal(stockC["VAI-02"], 100);
  assert.equal(txC.size, 0);
});

test("4. Hoàn chuyển tiếp (canRevertForwardToLenhCat, buildRevertedLenhCatPatch & hoàn kho vải)", async () => {
  const baseOrder = {
    id: "LC-2026-0389",
    tenSP: "BỘ TRÒN CHẠY DÂY PHỐI BO TAY-CỔ",
    loaiSP: "BoCoTron",
    trangThai: "ChuyenTiep",
    tongSL: 750,
    tongSLThucTe: 750,
    dsMau: [makeMau()],
    phanCong: [
      {
        id: "cat",
        tenCongDoan: "Cắt bộ",
        trangThaiCD: "dang_lam",
        soLuongHoanThanh: 150,
        ngayNhanViec: "2026-12-09",
        catChiTiet: { nhanLieu: "hoan_thanh", traiVai: "hoan_thanh", catHang: "cho_lam", epNhan: "khong_can", epKeo: "cho_lam" },
      },
      { id: "in_theu", tenCongDoan: "In/Thêu", trangThaiCD: "cho_giao", soLuongHoanThanh: 0 },
      { id: "nhap_kho", tenCongDoan: "Nhập kho", trangThaiCD: "cho_giao", soLuongHoanThanh: 0 },
    ],
    bangCOGS: {
      tongTienVai: 0,
      tongTienPhuLieu: 0,
      giaCong1SP: 0,
      tongChiPhiCoDinh: 0,
      giaVonBinhQuan: 0,
      khoDaTru: { "VAI-02": 40, "VAI-08": 84.99 },
    },
  } as unknown as LenhCat;

  assert.equal(canRevertForwardToLenhCat(baseOrder).ok, true);
  assert.ok(describeRevertForwardAction(baseOrder, "DaTao").includes("VAI-02: +40 kg"));
  assert.ok(describeRevertForwardAction(baseOrder, "DaTao").includes("KHÔNG xóa mất lệnh cắt"));

  // Chặn nếu khâu sau (In/Thêu) đã nhận làm
  const activeInTheu = {
    ...baseOrder,
    phanCong: [
      baseOrder.phanCong[0]!,
      { id: "in_theu", tenCongDoan: "In/Thêu", trangThaiCD: "dang_lam", soLuongHoanThanh: 0 },
    ],
  } as LenhCat;
  assert.equal(canRevertForwardToLenhCat(activeInTheu).ok, false);
  assert.equal(canRevertForwardToLenhCat({ ...baseOrder, trangThai: "HoanThanh" } as LenhCat).ok, false);
  assert.equal(canRevertForwardToLenhCat({ ...baseOrder, trangThai: "DaTao" } as LenhCat).ok, false);

  // Hoàn trả vải về kho (delta âm -> NHAP vào kho)
  const stock: Record<string, number> = { "VAI-02": 0, "VAI-08": 35.01 };
  const txs: Array<{ loai: string; ghi_chu: string; so_luong: number }> = [];
  const refundRes = await executeAtomicFabricDeduction({
    lenhId: baseOrder.id,
    dsMau: [],
    isBo: false,
    khoDaTruCu: { "VAI-02": 40, "VAI-08": 84.99 },
    nguoiThucHien: "test@mimin.vn",
    refundGhiChu: `Hoàn vải về kho do hoàn chuyển tiếp lệnh ${baseOrder.id}`,
    adapter: {
      async fetchBySkus() {
        return {
          "VAI-02": { tonKho: stock["VAI-02"]!, tenVT: "XÁM TRẮNG", donGia: 74000 },
          "VAI-08": { tonKho: stock["VAI-08"]!, tenVT: "RÊU", donGia: 62000 },
        };
      },
      async updateStock(sku, nextTonKho) {
        stock[sku] = nextTonKho;
        return { ok: true };
      },
      async insertTransaction(tx) {
        txs.push({ loai: tx.loai, ghi_chu: tx.ghi_chu, so_luong: tx.so_luong });
        return { ok: true };
      },
    },
  });

  assert.equal(refundRes.ok, true);
  assert.equal(stock["VAI-02"], 40);
  assert.equal(stock["VAI-08"], 120);
  assert.equal(txs.length, 2);
  assert.ok(txs.every((t) => t.loai === "NHAP" && t.ghi_chu.includes("hoàn chuyển tiếp")));

  // Patch reset trạng thái về DaTao & reset khâu Cắt về cho_giao
  const patch = buildRevertedLenhCatPatch(baseOrder, {
    targetStatus: "DaTao",
    nextBangCOGS: { ...baseOrder.bangCOGS!, khoDaTru: {} },
  });
  assert.equal(patch.trangThai, "DaTao");
  assert.equal(patch.tongSLThucTe, 0);
  assert.equal(patch.phanCong?.[0]?.trangThaiCD, "cho_giao");
  assert.equal(patch.phanCong?.[0]?.catChiTiet?.nhanLieu, "cho_lam");
  assert.equal(patch.phanCong?.[0]?.catChiTiet?.epNhan, "khong_can");
  assert.deepEqual(patch.bangCOGS?.khoDaTru, {});
});
