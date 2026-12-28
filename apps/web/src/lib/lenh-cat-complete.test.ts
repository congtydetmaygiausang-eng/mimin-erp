import test from "node:test";
import assert from "node:assert/strict";
import { extractOutsourcePrintSlips } from "./phieu-gia-cong-print";
import { resolvePlanSizeRowsForColor } from "./production-stage-order";
import {
  buildCompletedOrderSyncPatch,
  buildCompletedPhanCong,
  buildReopenedOrderPatch,
  isOrderStageCompleted,
  isOrderStageEligible,
  resolveEffectiveStageStatus,
  shouldShowLenhCatInTab,
  summarizeStageKpiCounts,
} from "./lenh-cat-complete";
import { sanSangChoCongDoan } from "./data/cong-doan-helper";
import { reopenPhanCongLedgerForOrder, type PhanCongCongDoan } from "./data/cong-no";
import { resolveConsistentLenhCatStatus } from "./lenh-cat-list-helpers";
import { hasPendingFabricDeduction, reconcileLenhCatStockOnTransition } from "./lenh-cat-stock-sync";
import type { CongDoanItem, LenhCat, MauVai } from "./data/lenh-cat-store";

function makeStage(
  id: string,
  tenCongDoan: string,
  overrides: Record<string, unknown> = {}
): CongDoanItem {
  return {
    id,
    tenCongDoan,
    loaiNguoi: "noi_bo",
    nguoiMa: "NV01",
    nguoiTen: "Nhân sự test",
    donGia: 5000,
    soLuong: 400,
    thanhTien: 2000000,
    daThanhToan: 0,
    conLai: 2000000,
    trangThaiTT: "chua_tra",
    trangThaiCD: "cho_giao",
    ...overrides,
  } as unknown as CongDoanItem;
}

function makeOrder(overrides: Partial<LenhCat> = {}): LenhCat {
  return {
    id: "LC-2026-0375",
    loaiLenh: "HangNha",
    loaiSP: "BoTru",
    maSP: "BPJ-347",
    tenSP: "BỘ TRỤ PHỐI VAI TAY",
    tongSL: 400,
    hanHoanThanh: "2026-12-15",
    tiLeSize: "1:1:1:1",
    dsMau: [{ ten: "Trắng", vai: "VAI-01", soKg: 50 }],
    dsPhuLieu: [],
    phanCong: [
      makeStage("cat", "Cắt", {
        trangThaiCD: "dang_lam",
        soLuongHoanThanh: 380,
        catChiTiet: { nhanLieu: "hoan_thanh", traiVai: "cho_lam", catHang: "cho_lam", epNhan: "khong_can", epKeo: "cho_lam" },
      }),
      makeStage("in", "In lụa", { trangThaiCD: "cho_giao" }),
      makeStage("may_ao", "May áo", { trangThaiCD: "cho_giao" }),
      makeStage("qc", "QC", { trangThaiCD: "cho_giao" }),
      makeStage("khuy_nut", "Khuy nút", { trangThaiCD: "cho_giao" }),
      makeStage("ui", "Ủi", { trangThaiCD: "cho_giao" }),
      makeStage("dong_goi", "Đóng gói", { trangThaiCD: "cho_giao" }),
      makeStage("nhap_kho", "Nhập kho", { trangThaiCD: "cho_giao" }),
    ],
    chiPhiCoDinh: {},
    phuTrachCat: "NV01",
    trangThai: "DangCat",
    phienBanDinhMuc: 1,
    ngayTao: "2026-12-09",
    ...overrides,
  } as LenhCat;
}

test("1. buildCompletedPhanCong chốt toàn bộ khâu đến Hoàn Thiện Tổng Hợp và giữ nguyên số lượng đã làm", () => {
  const order = makeOrder();
  const nextStages = buildCompletedPhanCong(order, "2026-12-09");

  assert.equal(nextStages.length, order.phanCong.length);
  for (const st of nextStages) {
    assert.equal(st.trangThaiCD, "hoan_thanh");
    assert.equal(st.ngayNhanViec, "2026-12-09");
    assert.equal(st.ngayHoanThanh, "2026-12-09");
  }

  const cat = nextStages[0]!;
  assert.equal(cat.soLuongHoanThanh, 380);
  assert.deepEqual(cat.catChiTiet, {
    nhanLieu: "hoan_thanh",
    traiVai: "hoan_thanh",
    catHang: "hoan_thanh",
    epNhan: "khong_can",
    epKeo: "hoan_thanh",
  });
});

test("2. Lệnh đã HoanThanh luôn hiện ở tất cả các khâu và chỉ nằm trong mục Đã hoàn thành", () => {
  // Mô phỏng trường hợp chốt Hoàn thành trực tiếp dù các khâu giữa trước đó còn cho_giao
  const completedOrder = makeOrder({ trangThai: "HoanThanh" });

  for (const stage of completedOrder.phanCong) {
    assert.equal(isOrderStageEligible(completedOrder, [stage]), true);
    assert.equal(isOrderStageCompleted(completedOrder, [stage]), true);
    assert.equal(resolveEffectiveStageStatus(completedOrder, stage), "hoan_thanh");
  }

  // Lệnh ẩn hoặc Bản nháp vẫn không được phép hiện ở các khâu
  assert.equal(isOrderStageEligible(makeOrder({ trangThai: "Nhap" }), [completedOrder.phanCong[1]!]), false);
  assert.equal(isOrderStageEligible(makeOrder({ trangThai: "HoanThanh", daAn: true }), [completedOrder.phanCong[1]!]), false);

  // Lệnh DangCat thông thường vẫn giữ chặt quy trình tuần tự 10 bước
  const activeOrder = makeOrder({ trangThai: "DangCat" });
  assert.equal(isOrderStageEligible(activeOrder, [activeOrder.phanCong[1]!]), false);
  assert.equal(isOrderStageCompleted(activeOrder, [activeOrder.phanCong[0]!]), false);
});

test("3. summarizeStageKpiCounts chỉ tính lệnh HoanThanh vào Hoàn thành, không đếm đúp Chờ nhận / Đang làm", () => {
  const completedOrder = makeOrder({ trangThai: "HoanThanh" });
  const inProgressOrder = makeOrder({
    id: "LC-2026-0378",
    trangThai: "ChuyenTiep",
    phanCong: [
      makeStage("cat", "Cắt", { trangThaiCD: "hoan_thanh", soLuongHoanThanh: 400 }),
      makeStage("in", "In lụa", { trangThaiCD: "dang_lam" }),
    ],
  });

  const kpi = summarizeStageKpiCounts([completedOrder, inProgressOrder], (lc) =>
    lc.phanCong.filter((p) => p.id === "in")
  );
  assert.deepEqual(kpi, {
    dangLam: 1,
    choNhan: 0,
    hoanThanh: 1,
    coLoi: 0,
  });
});

test("4. shouldShowLenhCatInTab hiển thị đủ mọi trạng thái active ở Tất cả và lọc chuẩn từng tab riêng", () => {
  const dangCat = makeOrder({ trangThai: "DangCat" });
  const nhap = makeOrder({ trangThai: "Nhap" });
  const daTao = makeOrder({ trangThai: "DaTao" });
  const chuyenTiep = makeOrder({ trangThai: "ChuyenTiep" });
  const hoanThanh = makeOrder({ trangThai: "HoanThanh" });
  const daAnHoanThanh = makeOrder({ trangThai: "HoanThanh", daAn: true });
  const daAnChuyenTiep = makeOrder({ trangThai: "ChuyenTiep", daAn: true });

  // Tab Tất cả ("ALL") khớp tổng các tab trạng thái (chỉ ẩn lệnh đã cho vào Đã ẩn)
  assert.equal(shouldShowLenhCatInTab(dangCat, "ALL"), true);
  assert.equal(shouldShowLenhCatInTab(nhap, "ALL"), true);
  assert.equal(shouldShowLenhCatInTab(daTao, "ALL"), true);
  assert.equal(shouldShowLenhCatInTab(chuyenTiep, "ALL"), true);
  assert.equal(shouldShowLenhCatInTab(hoanThanh, "ALL"), true);
  assert.equal(shouldShowLenhCatInTab(daAnHoanThanh, "ALL"), false);
  assert.equal(shouldShowLenhCatInTab(daAnChuyenTiep, "ALL"), false);

  // Tab "ChuyenTiep" hiển thị đúng các lệnh đã chuyển tiếp chưa bị ẩn
  assert.equal(shouldShowLenhCatInTab(chuyenTiep, "ChuyenTiep"), true);
  assert.equal(shouldShowLenhCatInTab(nhap, "ChuyenTiep"), false);
  assert.equal(shouldShowLenhCatInTab(daAnChuyenTiep, "ChuyenTiep"), false);

  // Tab "HoanThanh" hiển thị các lệnh đã hoàn thành chưa bị ẩn
  assert.equal(shouldShowLenhCatInTab(hoanThanh, "HoanThanh"), true);
  assert.equal(shouldShowLenhCatInTab(dangCat, "HoanThanh"), false);
  assert.equal(shouldShowLenhCatInTab(daAnHoanThanh, "HoanThanh"), false);

  // Tab "DA_AN" giữ nguyên hành vi hiển thị lệnh đã ẩn
  assert.equal(shouldShowLenhCatInTab(daAnHoanThanh, "DA_AN"), true);
  assert.equal(shouldShowLenhCatInTab(daAnChuyenTiep, "DA_AN"), true);
  assert.equal(shouldShowLenhCatInTab(hoanThanh, "DA_AN"), false);
});

function makeColor(overrides: Partial<MauVai> = {}): MauVai {
  return {
    ten: "Trắng",
    maVai: "VAI-01",
    dinhMuc: 0.25,
    slDuKien: 0,
    ghiChu: "",
    img: "",
    phanBoSize: [],
    ...overrides,
  };
}

test("5. buildCompletedOrderSyncPatch điền đủ SL bị thiếu cho lệnh chưa nhập khâu nào nhưng giữ nguyên tổng SL", () => {
  const order = makeOrder({
    id: "LC-2026-0387",
    loaiSP: "AoTru",
    tongSL: 300,
    dsMau: [
      makeColor({
        ten: "XANH ĐEN",
        slDuKien: 150,
        phanBoSize: [
          { size: "L", sl: 50 },
          { size: "XL", sl: 50 },
          { size: "2XL", sl: 50 },
        ],
      }),
      makeColor({
        ten: "TRẮNG",
        slDuKien: 150,
        phanBoSize: [
          { size: "L", sl: 50 },
          { size: "XL", sl: 50 },
          { size: "2XL", sl: 50 },
        ],
      }),
    ],
    phanCong: [
      makeStage("cat", "Cắt", { trangThaiCD: "hoan_thanh" }),
      makeStage("may_ao", "May áo", { trangThaiCD: "hoan_thanh" }),
      makeStage("qc", "QC", { trangThaiCD: "hoan_thanh" }),
      makeStage("khuy_nut", "Khuy nút", { trangThaiCD: "hoan_thanh" }),
      makeStage("ui", "Ủi", { trangThaiCD: "hoan_thanh" }),
      makeStage("dong_goi", "Đóng gói", { trangThaiCD: "hoan_thanh" }),
      makeStage("nhap_kho", "Nhập kho", { trangThaiCD: "hoan_thanh" }),
    ],
  });

  const patch = buildCompletedOrderSyncPatch(order, "2026-12-14");
  assert.equal(patch.tongSLThucTe, 300);
  assert.equal(patch.dsMau[0]?.slThucTe, 150);
  assert.equal(patch.dsMau[1]?.slThucTe, 150);

  for (const stageId of ["cat", "may_ao", "qc", "khuy_nut", "ui", "dong_goi"]) {
    const st = patch.phanCong.find((p) => p.id === stageId);
    assert.ok(st, `Missing stage ${stageId}`);
    assert.equal(st.soLuongHoanThanh, 300);
    assert.equal(st.soLuongDatCuoi, 300);
    assert.equal(st.soLuongLoi, 0);
    assert.equal(st.chiTietMau?.length, 2);
    assert.deepEqual(patch.dsMau[0]?.tyLeSizeChiTiet?.[stageId], [
      { size: "L", sl: 50 },
      { size: "XL", sl: 50 },
      { size: "2XL", sl: 50 },
    ]);
  }
  const qc = patch.phanCong.find((p) => p.id === "qc");
  assert.equal((qc?.chiTietMau?.[0] as { qcSaved?: boolean })?.qcSaved, true);
  // Nhập kho giữ nguyên vai trò tổng hợp (không tự sinh chiTietMau)
  const nhapKho = patch.phanCong.find((p) => p.id === "nhap_kho");
  assert.equal(nhapKho?.chiTietMau?.length ?? 0, 0);
});

test("6. buildCompletedOrderSyncPatch bổ sung màu thiếu và hỗ trợ tên màu trùng theo mauIdx", () => {
  // Mô phỏng kết hợp LC-2026-0381 (nhập 1/2 màu) + LC-2026-0389 (trùng tên "NÂU 11" ở idx 0 & 1)
  const order = makeOrder({
    id: "LC-2026-0389",
    loaiSP: "BoCoTron",
    tongSL: 300,
    tongSLThucTe: 150,
    dsMau: [
      makeColor({
        ten: "NÂU 11",
        slDuKien: 150,
        slThucTe: 148,
        phanBoSize: [
          { size: "XL", sl: 50 },
          { size: "2XL", sl: 50 },
          { size: "3XL", sl: 50 },
        ],
        phanBoSizeQuan: [
          { size: "XL", sl: 50 },
          { size: "2XL", sl: 50 },
          { size: "3XL", sl: 50 },
        ],
        tyLeSizeChiTiet: {
          cat: [
            { size: "XL", sl: 48 },
            { size: "2XL", sl: 50 },
            { size: "3XL", sl: 50 },
          ],
        },
      }),
      makeColor({
        ten: "NÂU 11",
        slDuKien: 150,
        phanBoSize: [
          { size: "XL", sl: 50 },
          { size: "2XL", sl: 50 },
          { size: "3XL", sl: 50 },
        ],
        phanBoSizeQuan: [
          { size: "XL", sl: 50 },
          { size: "2XL", sl: 50 },
          { size: "3XL", sl: 50 },
        ],
      }),
    ],
    phanCong: [
      makeStage("cat", "Cắt bộ", { trangThaiCD: "hoan_thanh" }),
      makeStage("in_theu", "Thêu", { trangThaiCD: "hoan_thanh" }),
      makeStage("may_ao", "May áo", { trangThaiCD: "hoan_thanh" }),
      makeStage("may_quan", "May quần", { trangThaiCD: "hoan_thanh" }),
      makeStage("qc", "QC", { trangThaiCD: "hoan_thanh" }),
      makeStage("ui", "Ủi", { trangThaiCD: "hoan_thanh" }),
      makeStage("dong_goi", "Đóng gói", { trangThaiCD: "hoan_thanh" }),
    ],
  });

  const patch = buildCompletedOrderSyncPatch(order, "2026-12-14");
  assert.equal(patch.tongSLThucTe, 298);
  assert.equal(patch.dsMau[0]?.slThucTe, 148);
  assert.equal(patch.dsMau[1]?.slThucTe, 150);

  // Màu 0 giữ nguyên số cắt thực tế 148, màu 1 được bù 150 theo kế hoạch
  assert.deepEqual(patch.dsMau[0]?.tyLeSizeChiTiet?.cat, [
    { size: "XL", sl: 48 },
    { size: "2XL", sl: 50 },
    { size: "3XL", sl: 50 },
  ]);
  assert.deepEqual(patch.dsMau[1]?.tyLeSizeChiTiet?.in_theu, [
    { size: "XL", sl: 50 },
    { size: "2XL", sl: 50 },
    { size: "3XL", sl: 50 },
  ]);

  const qc = patch.phanCong.find((p) => p.id === "qc");
  assert.equal(qc?.chiTietMau?.length, 2);
  assert.equal((qc?.chiTietMau?.[0] as { mauIdx?: number })?.mauIdx, 0);
  assert.equal((qc?.chiTietMau?.[1] as { mauIdx?: number })?.mauIdx, 1);
  assert.equal(qc?.chiTietMau?.[0]?.soLuongDat, 148);
  assert.equal(qc?.chiTietMau?.[1]?.soLuongDat, 150);
});

test("7. buildCompletedOrderSyncPatch giữ nguyên key camelCase cũ và bảo toàn lỗi đã ghi nhận như LC-2026-0375", () => {
  const order = makeOrder({
    id: "LC-2026-0375",
    loaiSP: "BoTru",
    tongSL: 80,
    dsMau: [
      makeColor({
        ten: "CỔ VỊT",
        slDuKien: 80,
        phanBoSize: [
          { size: "L", sl: 20 },
          { size: "XL", sl: 20 },
          { size: "2XL", sl: 20 },
          { size: "3XL", sl: 20 },
        ],
        tyLeSizeChiTiet: {
          cat: [
            { size: "L", sl: 20 },
            { size: "XL", sl: 20 },
            { size: "2XL", sl: 20 },
            { size: "3XL", sl: 20 },
          ],
          inTheuAo: [
            { size: "L", sl: 20 },
            { size: "XL", sl: 20 },
            { size: "2XL", sl: 20 },
            { size: "3XL", sl: 20 },
          ],
          mayAo: [
            { size: "L", sl: 20 },
            { size: "XL", sl: 20 },
            { size: "2XL", sl: 20 },
            { size: "3XL", sl: 20 },
          ],
          mayQuan: [
            { size: "L", sl: 20 },
            { size: "XL", sl: 19 },
            { size: "2XL", sl: 20 },
            { size: "3XL", sl: 20 },
          ],
          qc: [
            { size: "L", sl: 20 },
            { size: "XL", sl: 20 },
            { size: "2XL", sl: 20 },
            { size: "3XL", sl: 20 },
          ],
          khuyNut: [
            { size: "L", sl: 20 },
            { size: "XL", sl: 20 },
            { size: "2XL", sl: 20 },
            { size: "3XL", sl: 20 },
          ],
          ui: [
            { size: "L", sl: 20 },
            { size: "XL", sl: 20 },
            { size: "2XL", sl: 20 },
            { size: "3XL", sl: 20 },
          ],
          dongGoi: [
            { size: "L", sl: 20 },
            { size: "XL", sl: 20 },
            { size: "2XL", sl: 20 },
            { size: "3XL", sl: 20 },
          ],
        },
      }),
    ],
    phanCong: [
      makeStage("cat", "Cắt bộ", { trangThaiCD: "hoan_thanh" }),
      makeStage("in_theu", "In/Thêu", { trangThaiCD: "hoan_thanh" }),
      makeStage("may_ao", "May áo", { trangThaiCD: "hoan_thanh" }),
      makeStage("may_quan", "May quần", { trangThaiCD: "hoan_thanh" }),
      makeStage("qc", "QC (Kiểm hàng)", { trangThaiCD: "hoan_thanh" }),
      makeStage("khuy_nut", "Khuy nút", { trangThaiCD: "hoan_thanh" }),
      makeStage("ui", "Ủi", { trangThaiCD: "hoan_thanh" }),
      makeStage("dong_goi", "Đóng gói", { trangThaiCD: "hoan_thanh" }),
    ],
  });

  const patch = buildCompletedOrderSyncPatch(order, "2026-12-14");
  assert.equal(patch.tongSLThucTe, 80);

  const mayQuan = patch.phanCong.find((p) => p.id === "may_quan");
  assert.equal(mayQuan?.soLuongHoanThanh, 79);
  assert.equal(mayQuan?.soLuongLoi, 1);
  assert.equal(mayQuan?.chiTietMau?.[0]?.soLuongNhan, 80);
  assert.equal(mayQuan?.chiTietMau?.[0]?.soLuongDat, 79);
  assert.equal(mayQuan?.chiTietMau?.[0]?.soLuongLoi, 1);
  assert.deepEqual(patch.dsMau[0]?.tyLeSizeChiTiet?.may_quan, [
    { size: "L", sl: 20 },
    { size: "XL", sl: 19 },
    { size: "2XL", sl: 20 },
    { size: "3XL", sl: 20 },
  ]);

  const inTheu = patch.phanCong.find((p) => p.id === "in_theu");
  assert.equal(inTheu?.soLuongHoanThanh, 80);
  const dongGoi = patch.phanCong.find((p) => p.id === "dong_goi");
  assert.equal(dongGoi?.soLuongHoanThanh, 80);
  const qc = patch.phanCong.find((p) => p.id === "qc");
  assert.equal(qc?.soLuongHoanThanh, 80);
  assert.equal(qc?.soLuongLoi, 0);
});

test("8. buildReopenedOrderPatch mở lại lệnh HoanThanh về Đang làm: reset các khâu & SL về 0, ẩn khỏi Hoàn thành, không trừ/cộng tồn kho & chuyển công nợ sang Đang làm", async () => {
  const completedOrder = makeOrder({
    id: "LC-2026-0391",
    trangThai: "HoanThanh",
    tongSL: 750,
    tongSLThucTe: 750,
    dsMau: [
      {
        ten: "XÁM TRẮNG",
        maVai: "VAI-02",
        dinhMuc: 0.3,
        slDuKien: 750,
        slThucTe: 750,
        kgThucTe: 225,
        ghiChu: "",
        img: "",
        phanBoSize: [{ size: "L", sl: 375 }, { size: "XL", sl: 375 }],
        tyLeSizeChiTiet: {
          cat: [{ size: "L", sl: 375 }, { size: "XL", sl: 375 }],
          may_ao: [{ size: "L", sl: 375 }, { size: "XL", sl: 375 }],
        },
        aoDuTheoSize: [{ size: "L", sl: 2 }],
      } as unknown as MauVai,
    ],
    bangCOGS: {
      tongTienVai: 10_000_000,
      tongTienPhuLieu: 1_000_000,
      giaCong1SP: 15_000,
      tongChiPhiCoDinh: 2_000_000,
      giaVonBinhQuan: 40_000,
      khoDaTru: {}, // mô phỏng lệnh cũ chưa lưu dấu vết khoDaTru
    },
    phanCong: [
      makeStage("cat", "Cắt", {
        trangThaiCD: "hoan_thanh",
        soLuongHoanThanh: 750,
        ngayHoanThanh: "2026-12-20",
        catChiTiet: { nhanLieu: "hoan_thanh", traiVai: "hoan_thanh", catHang: "hoan_thanh", epNhan: "khong_can", epKeo: "hoan_thanh" },
      }),
      makeStage("in", "In/Thêu", { trangThaiCD: "hoan_thanh", soLuongHoanThanh: 750, ngayHoanThanh: "2026-12-20" }),
      makeStage("may_ao", "May áo", { trangThaiCD: "hoan_thanh", soLuongHoanThanh: 750, ngayHoanThanh: "2026-12-20" }),
      makeStage("qc", "QC", { trangThaiCD: "hoan_thanh", soLuongHoanThanh: 750, ngayHoanThanh: "2026-12-20" }),
      makeStage("ui", "Ủi", { trangThaiCD: "hoan_thanh", soLuongHoanThanh: 750, ngayHoanThanh: "2026-12-20" }),
      makeStage("dong_goi", "Đóng gói", { trangThaiCD: "hoan_thanh", soLuongHoanThanh: 750, ngayHoanThanh: "2026-12-20" }),
    ],
  });

  const patch = buildReopenedOrderPatch(completedOrder);
  const reopened: LenhCat = { ...completedOrder, ...patch } as LenhCat;

  // 1) Trạng thái chính & tiến độ không bao giờ tự nhảy ngược thành HoanThanh
  assert.equal(reopened.trangThai, "DangCat");
  assert.equal(resolveConsistentLenhCatStatus(reopened), "DangCat");
  assert.equal(shouldShowLenhCatInTab(reopened, "HoanThanh"), false);
  assert.equal(shouldShowLenhCatInTab(reopened, "DangCat"), true);

  // 2) Toàn bộ khâu trở về dang_lam, SL = 0, hiển thị ở Đang làm và ẩn khỏi mục Hoàn thành
  assert.equal(reopened.tongSLThucTe, 0);
  assert.equal(reopened.dsMau[0]?.slThucTe, 0);
  assert.deepEqual(reopened.dsMau[0]?.tyLeSizeChiTiet, {});
  assert.equal(reopened.dsMau[0]?.aoDuTheoSize, undefined);

  for (const pc of reopened.phanCong) {
    assert.equal(pc.trangThaiCD, "cho_giao");
    assert.equal(pc.soLuongHoanThanh, 0);
    assert.equal(pc.soLuongLoi, 0);
    assert.equal(pc.ngayNhanViec, undefined);
    assert.equal(pc.ngayHoanThanh, undefined);
    assert.equal(isOrderStageCompleted(reopened, [pc]), false);
    assert.equal(resolveEffectiveStageStatus(reopened, pc), "cho_giao");
  }
  const reopenedCat = reopened.phanCong.find((p) => p.id === "cat")!;
  assert.equal(sanSangChoCongDoan(reopened, reopenedCat), true);
  assert.equal(isOrderStageEligible(reopened, [reopenedCat]), true);
  const reopenedIn = reopened.phanCong.find((p) => p.id === "in")!;
  assert.equal(sanSangChoCongDoan(reopened, reopenedIn), false);
  assert.deepEqual(reopenedCat?.catChiTiet, {
    nhanLieu: "cho_lam",
    traiVai: "cho_lam",
    catHang: "cho_lam",
    epNhan: "khong_can",
    epKeo: "cho_lam",
  });

  // 3) Khóa tồn kho 100%: không cộng lại và không trừ thêm dù khoDaTru rỗng
  assert.equal(reopened.bangCOGS?.vatTuDaChotTruocDo, true);
  assert.equal(hasPendingFabricDeduction(reopened), false);
  const stockCheck = await reconcileLenhCatStockOnTransition({
    lc: reopened,
    nguoiThucHien: "test@mimin.vn",
  });
  assert.equal(stockCheck.ok, true);
  assert.equal(stockCheck.hasChanges, false);
  assert.equal(stockCheck.daXuatVai.length, 0);
  assert.equal(stockCheck.daHoanVai.length, 0);

  // 4) Công nợ công đoạn: "Hoàn thành" -> "Đang làm" (SL = 0), giữ nguyên "Đã thanh toán"
  const ledger: PhanCongCongDoan[] = [
    {
      id: "PC-2026-0391-01",
      lenhCatId: "LC-2026-0391",
      congDoan: "May áo",
      nguoiPhuTrach: { loai: "Đối tác gia công", ma: "GC-001", ten: "Xưởng Long" },
      donGiaGiao: 10000,
      soLuongGiao: 750,
      donVi: "SP",
      ngayGiao: "2026-12-15",
      ngayXongDuKien: "2026-12-20",
      trangThai: "Hoàn thành",
      daThanhToan: 0,
    },
    {
      id: "PC-2026-0391-02",
      lenhCatId: "LC-2026-0391",
      congDoan: "In/Thêu",
      nguoiPhuTrach: { loai: "Đối tác gia công", ma: "GC-002", ten: "Xưởng Vui" },
      donGiaGiao: 5000,
      soLuongGiao: 750,
      donVi: "SP",
      ngayGiao: "2026-12-15",
      ngayXongDuKien: "2026-12-20",
      trangThai: "Đã thanh toán",
      daThanhToan: 3_750_000,
    },
  ];
  const ledgerRes = reopenPhanCongLedgerForOrder(ledger, "LC-2026-0391");
  assert.equal(ledgerRes.nextList[0]?.trangThai, "Đang làm");
  assert.equal(ledgerRes.nextList[0]?.soLuongGiao, 0);
  assert.equal(ledgerRes.nextList[1]?.trangThai, "Đã thanh toán");
  assert.equal(ledgerRes.nextList[1]?.soLuongGiao, 750);
});

test("10. LC-2026-0454 (TINA 09): bỏ qua phanBoSizeQuan lệch slDuKien để phiếu May Áo = May Quần = 548", () => {
  const sizes = (qtyPerSize: number) => [
    { size: "4X", sl: qtyPerSize },
    { size: "5X", sl: qtyPerSize },
    { size: "6X", sl: qtyPerSize },
    { size: "7X", sl: qtyPerSize },
  ];

  const order = makeOrder({
    id: "LC-2026-0454",
    maSP: "TINA 09-HÀNG ĐẶT",
    tenSP: "BỘ TRÒN CHẠY DÂY",
    loaiSP: "BoCoTron",
    tongSL: 548,
    trangThai: "Nhap",
    dsMau: [
      makeColor({ ten: "KEM 029", slDuKien: 96, phanBoSize: sizes(24), phanBoSizeQuan: sizes(37) }),
      makeColor({ ten: "TRẮNG", slDuKien: 96, phanBoSize: sizes(24), phanBoSizeQuan: sizes(37) }),
      makeColor({ ten: "ĐEN THƯỜNG", slDuKien: 80, phanBoSize: sizes(20), phanBoSizeQuan: sizes(37) }),
      makeColor({ ten: "XANH ĐEN THƯỜNG", slDuKien: 96, phanBoSize: sizes(24), phanBoSizeQuan: sizes(37) }),
      makeColor({ ten: "RÊU 036", slDuKien: 84, phanBoSize: sizes(21), phanBoSizeQuan: sizes(21) }),
      makeColor({ ten: "XANH ĐÁ 08", slDuKien: 96, phanBoSize: sizes(24), phanBoSizeQuan: sizes(24) }),
    ],
    phanCong: [
      makeStage("may_ao", "May áo", { nguoiMa: "GC-0155", loaiNguoi: "xuong_ngoai" }),
      makeStage("may_quan", "May quần", { nguoiMa: "GC-QUAN-001", loaiNguoi: "xuong_ngoai" }),
    ],
  });

  const slips = extractOutsourcePrintSlips(order);
  const mayAoSlip = slips.find((s) => s.stageId === "may_ao");
  const mayQuanSlip = slips.find((s) => s.stageId === "may_quan");
  assert.ok(mayAoSlip);
  assert.ok(mayQuanSlip);

  const tongAo = mayAoSlip.mauItems.reduce((sum, item) => sum + item.tongSL, 0);
  const tongQuan = mayQuanSlip.mauItems.reduce((sum, item) => sum + item.tongSL, 0);
  assert.equal(tongAo, 548);
  assert.equal(tongQuan, 548);
  assert.equal(mayQuanSlip.mauItems[0]?.soLop, 24);
  assert.equal(mayQuanSlip.mauItems[2]?.tongSL, 80);

  // Giữ nguyên nếu phanBoSizeQuan khớp đúng slDuKien (khác phân bố size nhưng cùng tổng SL)
  const customValidColor = makeColor({
    ten: "CUSTOM",
    slDuKien: 100,
    phanBoSize: [
      { size: "M", sl: 25 },
      { size: "L", sl: 25 },
      { size: "XL", sl: 25 },
      { size: "2XL", sl: 25 },
    ],
    phanBoSizeQuan: [
      { size: "M", sl: 20 },
      { size: "L", sl: 30 },
      { size: "XL", sl: 30 },
      { size: "2XL", sl: 20 },
    ],
  });
  assert.deepEqual(
    resolvePlanSizeRowsForColor(customValidColor, true),
    customValidColor.phanBoSizeQuan
  );
});
