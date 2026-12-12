import test from "node:test";
import assert from "node:assert/strict";
import {
  buildCompletedPhanCong,
  isOrderStageCompleted,
  isOrderStageEligible,
  resolveEffectiveStageStatus,
  shouldShowLenhCatInTab,
  summarizeStageKpiCounts,
} from "./lenh-cat-complete";
import type { CongDoanItem, LenhCat } from "./data/lenh-cat-store";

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

test("4. shouldShowLenhCatInTab ẩn lệnh HoanThanh và ChuyenTiep khỏi tab Tất cả nhưng hiện ở tab riêng", () => {
  const dangCat = makeOrder({ trangThai: "DangCat" });
  const nhap = makeOrder({ trangThai: "Nhap" });
  const daTao = makeOrder({ trangThai: "DaTao" });
  const chuyenTiep = makeOrder({ trangThai: "ChuyenTiep" });
  const hoanThanh = makeOrder({ trangThai: "HoanThanh" });
  const daAnHoanThanh = makeOrder({ trangThai: "HoanThanh", daAn: true });
  const daAnChuyenTiep = makeOrder({ trangThai: "ChuyenTiep", daAn: true });

  // Tab mặc định Tất cả ("ALL") ở Lệnh cắt chỉ giữ lệnh đang ở khâu Lệnh cắt, ẩn lệnh Chuyển tiếp & Hoàn thành
  assert.equal(shouldShowLenhCatInTab(dangCat, "ALL"), true);
  assert.equal(shouldShowLenhCatInTab(nhap, "ALL"), true);
  assert.equal(shouldShowLenhCatInTab(daTao, "ALL"), true);
  assert.equal(shouldShowLenhCatInTab(chuyenTiep, "ALL"), false);
  assert.equal(shouldShowLenhCatInTab(hoanThanh, "ALL"), false);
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
