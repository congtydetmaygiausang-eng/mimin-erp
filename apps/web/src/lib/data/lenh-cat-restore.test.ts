import test from "node:test";
import assert from "node:assert/strict";
import {
  isCamelCaseAuditSnapshot,
  normalizeDateForLenhCat,
  prepareRestoredLenhCat,
} from "./lenh-cat-restore";
import {
  normalizeCachedLenhCatList,
  pickOptionalFiniteNumber,
} from "./lenh-cat-sync-utils";

test("1. prepareRestoredLenhCat giữ nguyên ID gốc và bảo toàn đầy đủ màu, phân công, tài liệu SX từ snapshot camelCase", () => {
  const snapshot = {
    id: "LC-2026-0375",
    loaiLenh: "HangNha",
    thuongHieu: "ManPJ",
    loaiSP: "BoTru",
    maSP: "BPJ-347",
    tenSP: "BỘ TRỤ PHỐI VAI TAY",
    tongSL: 400,
    tongSLThucTe: 400,
    tongSLThucTeAo: 400,
    hanHoanThanh: "",
    tiLeSize: "L:200,XL:200",
    dsMau: [{ mau: "Trắng", vai: "VAI-01", soKg: 50, img: "https://example.com/a.jpg" }],
    dsPhuLieu: [],
    phanCong: [
      { id: "cat", tenCongDoan: "Cắt", loaiNguoi: "noi_bo", nguoiMa: "NV01", nguoiTen: "Anh A", donGia: 2000, soLuong: 400, thanhTien: 800000, daThanhToan: 0, conLai: 800000, trangThaiTT: "chua_tra", trangThaiCD: "hoan_thanh", soLuongHoanThanh: 400 },
    ],
    chiPhiCoDinh: { cat_may: 5000 },
    bangCOGS: {
      tongTienVai: 1000000,
      tongTienPhuLieu: 200000,
      giaCong1SP: 15000,
      tongChiPhiCoDinh: 5000,
      giaVonBinhQuan: 20000,
    },
    phuTrachCat: "Tổ Cắt 1",
    trangThai: "DangCat",
    phienBanDinhMuc: 2,
    ngayTao: "08/12/2026",
    nguoiTao: "Hồ Minh Sang",
    daAn: true,
    hinhMauInTheu: "https://example.com/in.jpg",
  };

  assert.equal(isCamelCaseAuditSnapshot(snapshot), true);

  const { order, dbRow, cogsWithDocs } = prepareRestoredLenhCat(snapshot, "2026-12-09");
  assert.equal(order.id, "LC-2026-0375");
  assert.equal(order.ngayTao, "2026-12-08");
  assert.equal(order.hanHoanThanh, "");
  assert.equal(dbRow.han_hoan_thanh, null);
  assert.equal(dbRow.ngay_tao, "2026-12-08");
  assert.equal(order.daAn, true);
  assert.equal(order.thuongHieu, "ManPJ");
  assert.equal(cogsWithDocs.taiLieuSanXuat.thuongHieu, "ManPJ");
  assert.equal(cogsWithDocs.taiLieuSanXuat.daAn, true);
  assert.equal(cogsWithDocs.taiLieuSanXuat.hinhMauInTheu, "https://example.com/in.jpg");
  assert.equal(cogsWithDocs.taiLieuSanXuat.tongSLThucTeAo, 400);
  assert.equal((dbRow.chi_phi_co_dinh as Record<string, number>).cat_may, 5000);
  assert.equal(order.dsMau.length, 1);
  assert.equal(order.phanCong.length, 1);
});

test("2. prepareRestoredLenhCat tương thích snapshot đã bị snakeToCamel và snapshot snake_case từ DB", () => {
  const mixedSnapshot = {
    id: "LC-2026-0379",
    loaiLenh: "HangNha",
    loaiSp: "BoCoTron",
    maSp: "TINA-14",
    tenSp: "BỘ TRÒN RAPLAN PHỐI TAY",
    tongSl: 750,
    hanHoanThanh: "2026-12-16T00:00:00.000Z",
    tiLeSize: "1:2:2:1",
    dsMau: [{ mau: "Kem", vai: "VAI-03" }],
    phanCong: [],
    bangCogs: {
      tongTienVai: 500,
      taiLieuSanXuat: {
        thuongHieu: "Polomimin",
      },
    },
    phuTrachSx: "Nguyễn Hoàng Giang",
    ngayTao: "2026-12-09",
  };

  const { order, dbRow } = prepareRestoredLenhCat(mixedSnapshot);
  assert.equal(order.id, "LC-2026-0379");
  assert.equal(order.maSP, "TINA-14");
  assert.equal(order.tenSP, "BỘ TRÒN RAPLAN PHỐI TAY");
  assert.equal(order.tongSL, 750);
  assert.equal(order.hanHoanThanh, "2026-12-16");
  assert.equal(dbRow.han_hoan_thanh, "2026-12-16");
  assert.equal(order.phuTrachSX, "Nguyễn Hoàng Giang");
  assert.equal(order.thuongHieu, "Polomimin");
});

test("3. prepareRestoredLenhCat chặn snapshot lỗi (thiếu id hoặc chỉ là mảng ID string)", () => {
  assert.throws(() => prepareRestoredLenhCat(["LC-2026-0375", "LC-2026-0378"]), /không hợp lệ/);
  assert.throws(() => prepareRestoredLenhCat({ tenSP: "Thiếu ID" }), /Thiếu mã lệnh cắt/);
  assert.equal(normalizeDateForLenhCat(""), "");
  assert.equal(normalizeDateForLenhCat("09/12/2026"), "2026-12-09");
});

test("4. pickOptionalFiniteNumber & normalizeCachedLenhCatList giữ nguyên số 0 và vá lệnh mất tongSL", () => {
  assert.equal(pickOptionalFiniteNumber(0, undefined, 100), 0);
  assert.equal(pickOptionalFiniteNumber(null, undefined, 250), 250);
  assert.equal(pickOptionalFiniteNumber(null, undefined, ""), undefined);

  const normalized = normalizeCachedLenhCatList([
    { id: "LC-2026-0404", maSP: "M-222", tenSP: "bộ trụ", trangThai: "Nhap" },
    { id: "LC-2026-0405", tong_sl: 0, dsMau: null, phanCong: undefined },
  ]);
  assert.ok(normalized);
  assert.equal(normalized!.length, 2);
  assert.equal(normalized![0].tongSL, 0);
  assert.equal(normalized![0].tongSL.toLocaleString(), "0");
  assert.deepEqual(normalized![0].dsMau, []);
  assert.deepEqual(normalized![0].phanCong, []);
  assert.equal(normalized![1].tongSL, 0);
});
