import assert from "node:assert/strict";
import test from "node:test";
import {
  computeLenhCatCostSummary,
  computeLenhCatDebtSummary,
  computeLenhCatOwnersSummary,
  type LenhCatSummaryInput,
} from "./lenh-cat-summary-utils";

const sampleOrder: LenhCatSummaryInput = {
  id: "LC-2026-0391",
  loaiSP: "BoCoTron",
  tenSP: "BỘ TRÒN PHỐI CHÍNH LÉ VAI",
  tongSL: 750,
  phuTrachSX: "NV008",
  dsMau: [],
  dsPhuLieu: [],
  chiPhiCoDinh: { "CHI PHÍ VẬN HÀNH": 4000 },
  phanCong: [
    { id: "cat", tenCongDoan: "Cắt bộ", loaiNguoi: "noi_bo", nguoiMa: "XUONG_NHA", nguoiTen: "Xưởng nhà", donGia: 2300, soLuong: 750, daThanhToan: 0, trangThaiCD: "cho_giao" },
    { id: "in", tenCongDoan: "In/Thêu", loaiNguoi: "xuong_ngoai", nguoiMa: "GC-IN-002", nguoiTen: "Xưởng thêu chị Hạnh", donGia: 2000, soLuong: 750, daThanhToan: 0, trangThaiCD: "cho_giao" },
    { id: "may_ao", tenCongDoan: "May áo", loaiNguoi: "xuong_ngoai", nguoiMa: "GC-TRON-001", nguoiTen: "Xưởng may tròn anh Trai", donGia: 13000, soLuong: 750, daThanhToan: 0, trangThaiCD: "cho_giao" },
    { id: "may_quan", tenCongDoan: "May quần", loaiNguoi: "xuong_ngoai", nguoiMa: "GC-QUAN-001", nguoiTen: "Xưởng may quần chị Dung", donGia: 9500, soLuong: 750, daThanhToan: 0, trangThaiCD: "cho_giao" },
    { id: "qc", tenCongDoan: "QC (Kiểm hàng)", loaiNguoi: "noi_bo", nguoiMa: "TO_QC", nguoiTen: "Tổ QC", donGia: 600, soLuong: 750, daThanhToan: 0, trangThaiCD: "cho_giao" },
    { id: "ui", tenCongDoan: "Ủi", loaiNguoi: "noi_bo", nguoiMa: "TO_UI", nguoiTen: "Tổ Ủi", donGia: 1200, soLuong: 750, daThanhToan: 0, trangThaiCD: "cho_giao" },
    { id: "dong_goi", tenCongDoan: "Đóng gói", loaiNguoi: "noi_bo", nguoiMa: "TO_DONG_GOI", nguoiTen: "Tổ Đóng Gói", donGia: 900, soLuong: 750, daThanhToan: 0, trangThaiCD: "cho_giao" },
    { id: "nhap_kho", tenCongDoan: "Nhập kho", loaiNguoi: "noi_bo", nguoiMa: "KHO_THANH_PHAM", nguoiTen: "Kho thành phẩm", donGia: 1000, soLuong: 750, daThanhToan: 0, trangThaiCD: "cho_giao" },
  ],
  bangCOGS: {
    tongTienVai: 33188440.05,
    tongTienPhuLieu: 4575000,
    giaCong1SP: 30500,
    tongChiPhiCoDinh: 4000,
    giaVonBinhQuan: 84851.2534,
  },
};

test("computeLenhCatCostSummary multiplies per-unit fixed cost by quantity and reconciles total", () => {
  const cost = computeLenhCatCostSummary(sampleOrder);
  assert.equal(cost.tongChiPhiCoDinh, 3000000);
  assert.equal(cost.coDinh1SP, 4000);
  assert.equal(cost.tongGiaCong, 22875000);
  assert.equal(cost.tongTienVai, 33188440);
  assert.equal(cost.tongTienPhuLieu, 4575000);
  assert.equal(
    cost.tongTienVai + cost.tongTienPhuLieu + cost.tongGiaCong + cost.tongChiPhiCoDinh,
    cost.tongGiaVon
  );
  assert.equal(cost.tongGiaVon, 63638440);
  assert.equal(cost.giaVon1SP, 84851);
});

test("computeLenhCatDebtSummary aggregates all stages even before ledger sync and splits internal vs external", () => {
  const debt = computeLenhCatDebtSummary(sampleOrder, []);
  assert.equal(debt.tongTienCong, 22875000);
  assert.equal(debt.tongDaThanhToan, 0);
  assert.equal(debt.tongConNo, 22875000);
  assert.equal(debt.tongGiaCongNgoai, 18375000); // 1.5M + 9.75M + 7.125M
  assert.equal(debt.tongNoiBo, 4500000); // 1.725M + 450k + 900k + 675k + 750k
  assert.equal(debt.soCongDoanCanVaoSo, 3);
  assert.equal(debt.soCongDoanDaVaoSo, 0);
  assert.equal(debt.rows[0].statusType, "noi_bo");
  assert.equal(debt.rows[1].statusType, "chua_chot");
});

test("computeLenhCatDebtSummary matches by stage name first without double-matching same owner code", () => {
  const twoStageSameOwner: LenhCatSummaryInput = {
    id: "LC-2026-0400",
    tongSL: 100,
    phanCong: [
      { id: "may_ao", tenCongDoan: "May áo", loaiNguoi: "xuong_ngoai", nguoiMa: "GC-01", nguoiTen: "Xưởng A", donGia: 10000, soLuong: 100 },
      { id: "may_quan", tenCongDoan: "May quần", loaiNguoi: "xuong_ngoai", nguoiMa: "GC-01", nguoiTen: "Xưởng A", donGia: 8000, soLuong: 100 },
    ],
  };
  const debt = computeLenhCatDebtSummary(twoStageSameOwner, [
    {
      id: "PC-2026-0400-01",
      congDoan: "May áo",
      nguoiPhuTrach: { ma: "GC-01", ten: "Xưởng A" },
      donGiaGiao: 10000,
      soLuongGiao: 100,
      daThanhToan: 1000000,
      trangThai: "Đã thanh toán",
    },
  ]);
  assert.equal(debt.rows[0].statusType, "da_thanh_toan");
  assert.equal(debt.rows[1].statusType, "chua_chot");
  assert.equal(debt.tongTienCong, 1800000);
  assert.equal(debt.tongDaThanhToan, 1000000);
  assert.equal(debt.tongConNo, 800000);
});

test("computeLenhCatOwnersSummary resolves lead owner, internal teams, and normalized partner phones", () => {
  const owners = computeLenhCatOwnersSummary(
    sampleOrder,
    [{ maNV: "NV008", hoTen: "Nguyễn Hoàng Giang", sdt: "0909123456" }],
    [{ ma: "GC-IN-002", tenDonVi: "Xưởng thêu chị Hạnh", sdt: "+84 374 592 476" }]
  );
  assert.equal(owners.leadName, "Nguyễn Hoàng Giang");
  assert.equal(owners.leadPhone, "0909123456");
  assert.equal(owners.assignedCount, 8);
  assert.equal(owners.uniqueOwners, 8);
  assert.equal(owners.owners[0].isInternalTeam, true);
  assert.equal(owners.owners[1].isExternalPartner, true);
  assert.equal(owners.owners[1].phone, "0374592476");
});
