import assert from "node:assert/strict";
import test from "node:test";
import { getRemainingOrderQtyForLine, phanTichVatTuLenhCat, tinhTongHopThieuVatTuToanCuc, type KhoVatTuInput, type NhaCungCapSummary } from "./dieu-phoi-vat-tu";
import type { LenhCat } from "./data/lenh-cat-store";
import type { PhieuDatNccPhuLieu } from "./data/phieu-dat-ncc";

const MOCK_KHO_VAI: KhoVatTuInput[] = [
  { maVT: "VAI-01", tenVT: "TRẮNG COTTON", loai: "Vai", mauSac: "TRẮNG", dvt: "kg", donGia: 75000, tonKho: 120, tonToiThieu: 20, hinhAnh: "https://example.com/vai-01.jpg" },
  { maVT: "VAI-14", tenVT: "ĐEN THƯỜNG", loai: "Vai", mauSac: "ĐEN THƯỜNG", dvt: "kg", donGia: 74000, tonKho: 30, tonToiThieu: 20, hinhAnh: "https://example.com/vai-14.jpg" },
  { maVT: "VAI-12", tenVT: "XANH ĐEN CM", loai: "Vai", mauSac: "XANH ĐEN CM", dvt: "kg", donGia: 74000, tonKho: 400, tonToiThieu: 20, hinhAnh: "https://example.com/vai-12.jpg" },
];

const MOCK_KHO_PL: KhoVatTuInput[] = [
  { maVT: "BO-01", tenVT: "Bo Cổ Trơn - TRẮNG", loai: "Bo cổ", mauSac: "TRẮNG", dvt: "bộ", donGia: 6000, tonKho: 820, hinhAnh: "https://example.com/bo-01.jpg" },
  { maVT: "BO-14", tenVT: "Bo Cổ Trơn - ĐEN THƯỜNG", loai: "Bo cổ", mauSac: "ĐEN THƯỜNG", dvt: "bộ", donGia: 6000, tonKho: 100, hinhAnh: "https://example.com/bo-14.jpg" },
  { maVT: "PL-013", tenVT: "BO ĐEN", loai: "Bo cổ", mauSac: "ĐEN THƯỜNG", dvt: "cái", donGia: 5000, tonKho: 0 },
  { maVT: "NUT-01", tenVT: "Nút - TRẮNG", loai: "Nút", mauSac: "TRẮNG", dvt: "cái", donGia: 100, tonKho: 4500, hinhAnh: "https://example.com/nut-01.jpg" },
  { maVT: "PL-110", tenVT: "Thun quần", loai: "Phụ liệu khác", dvt: "cái", donGia: 1200, tonKho: 500 },
  { maVT: "DAYKEO", tenVT: "Dây kéo", loai: "Dây kéo", dvt: "sp", donGia: 700, tonKho: 2000 },
  { maVT: "PL-117", tenVT: "Thẻ bài Man PJ", loai: "Phụ liệu khác", dvt: "cái", donGia: 1200, tonKho: 200 },
  { maVT: "PL-116", tenVT: "Nhãn size ép Man PJ", loai: "Nhãn", dvt: "cái", donGia: 350, tonKho: 750 },
  { maVT: "BAOBI_GIAY", tenVT: "Bao bì Polomimin", loai: "Bao bì", dvt: "sp", donGia: 750, tonKho: 10000 },
];

const MOCK_NCC: NhaCungCapSummary[] = [
  { ma_ncc: "NCC-006", ten_ncc: "Hộ KD Vũ Văn Hiệp", loai: "Bo cổ", sdt: "0901061725" },
  { ma_ncc: "NCC-007", ten_ncc: "Phụ liệu Tường Vy", loai: "Phụ liệu", sdt: "0901074070" },
  { ma_ncc: "NCC-011", ten_ncc: "Nhãn mác Hải Nam", loai: "Nhãn", sdt: "0901123450" },
];

function makeLenhCat(partial: Partial<LenhCat>): LenhCat {
  return {
    id: "LC-TEST-001",
    loaiLenh: "HangNha",
    loaiSP: "BoCoTron",
    maSP: "TINA-16",
    tenSP: "BỘ TRÒN PHỐI CHÍNH",
    tongSL: 300,
    hanHoanThanh: "2026-12-20",
    tiLeSize: "1:1:1",
    dsMau: [],
    dsPhuLieu: [],
    phanCong: [],
    chiPhiCoDinh: {},
    phuTrachCat: "NV1",
    trangThai: "DaTao",
    phienBanDinhMuc: 1,
    ngayTao: "2026-12-01",
    ...partial,
  };
}

test("boc tach vai ao + quan, cong don cung ma vai va tinh thieu chinh xac", () => {
  const lc = makeLenhCat({
    id: "LC-2026-0391",
    loaiSP: "BoCoTron",
    dsMau: [
      {
        ten: "ĐEN THƯỜNG",
        maVai: "VAI-14",
        dinhMuc: 0.3,
        slDuKien: 100,
        maVaiQuan: "VAI-14",
        dinhMucQuan: 0.25,
        ghiChu: "",
        img: "",
        phanBoSize: [],
      },
      {
        ten: "TRẮNG",
        maVai: "VAI-01",
        dinhMuc: 0.3,
        slDuKien: 100,
        slThucTe: 120,
        maVaiQuan: "VAI-12",
        dinhMucQuan: 0.2,
        ghiChu: "",
        img: "",
        phanBoSize: [],
      },
    ],
  });

  const kq = phanTichVatTuLenhCat(lc, {
    khoVaiList: MOCK_KHO_VAI,
    khoPhuLieuList: MOCK_KHO_PL,
    nhaCungCapList: MOCK_NCC,
  });

  const v14 = kq.vaiItems.find((v) => v.sku === "VAI-14");
  assert.ok(v14);
  assert.equal(v14.canDung, 55);
  assert.equal(v14.tonKho, 30);
  assert.equal(v14.thieu, 25);
  assert.equal(v14.trangThai, "thieu");

  const v01 = kq.vaiItems.find((v) => v.sku === "VAI-01");
  assert.ok(v01);
  assert.equal(v01.canDung, 36);
  assert.equal(v01.thieu, 0);
  assert.equal(kq.isDuVaiTheoKho, false);
});

test("gop bo co trung SKU trong dsPhuLieu va boc tach alias PL-MOI-* & PO dang dat", () => {
  const openPos: PhieuDatNccPhuLieu[] = [
    {
      id: "po1",
      maPhieu: "PDN-001",
      ngayDat: "2026-12-05",
      ngayGiao: "2026-12-15",
      nguoiTao: "Sang",
      maKhachHang: "POLOMIMIN",
      maNcc: "NCC-006",
      maVatTu: "BO-14",
      tenVatTu: "Bo Cổ Trơn - ĐEN THƯỜNG",
      mauSac: "ĐEN THƯỜNG",
      quyCach: "",
      donVi: "bộ",
      soLuong: 200,
      donGiaMua: 6000,
      donGiaBan: 0,
      phiVanChuyen: 0,
      chiPhiKhac: 0,
      thueVat: 0,
      giaoThangKhach: false,
      diaChiGiao: "",
      ghiChu: "",
      lenhCatId: "LC-2026-0386",
      hinhAnh: [],
      trangThai: "Đã gửi NCC",
      createdAt: "2026-12-05T00:00:00Z",
    },
    {
      id: "po-draft-0931",
      maPhieu: "PO-20261205-0931",
      ngayDat: "2026-12-05",
      ngayGiao: "2026-12-12",
      nguoiTao: "Sang",
      maKhachHang: "",
      maNcc: "NCC-006",
      maVatTu: "BO-14",
      tenVatTu: "Bo Cổ Trơn - ĐEN THƯỜNG",
      mauSac: "ĐEN THƯỜNG",
      quyCach: "",
      donVi: "bộ",
      soLuong: 1400,
      donGiaMua: 6000,
      donGiaBan: 0,
      phiVanChuyen: 0,
      chiPhiKhac: 0,
      thueVat: 0,
      giaoThangKhach: false,
      diaChiGiao: "",
      ghiChu: "[Đặt cho MIMIN] Mã hàng A LONG",
      hinhAnh: [],
      trangThai: "Nháp",
      createdAt: "2026-12-05T00:00:00Z",
    },
    {
      id: "po2",
      maPhieu: "PDN-CANCELLED",
      ngayDat: "2026-12-05",
      ngayGiao: "2026-12-15",
      nguoiTao: "Sang",
      maKhachHang: "POLOMIMIN",
      maNcc: "NCC-006",
      maVatTu: "BO-14",
      tenVatTu: "Bo Cổ Trơn - ĐEN THƯỜNG",
      mauSac: "ĐEN THƯỜNG",
      quyCach: "",
      donVi: "bộ",
      soLuong: 999,
      donGiaMua: 6000,
      donGiaBan: 0,
      phiVanChuyen: 0,
      chiPhiKhac: 0,
      thueVat: 0,
      giaoThangKhach: false,
      diaChiGiao: "",
      ghiChu: "",
      hinhAnh: [],
      trangThai: "Đã hủy",
      createdAt: "2026-12-05T00:00:00Z",
    },
  ];

  const lc = makeLenhCat({
    id: "LC-2026-0386",
    loaiSP: "AoTru",
    tenSP: "BỘ TRỤ MANPJ",
    dsPhuLieu: [
      { maPL: "BO-01", tenPL: "Bo Cổ Trơn - TRẮNG", soLuong: 216, donGia: 6000, dvt: "bộ" },
      { maPL: "BO-01", tenPL: "Bo Cổ Trơn - TRẮNG", soLuong: 208, donGia: 6000, dvt: "bộ" },
      { maPL: "BO-14", tenPL: "Bo Cổ Trơn - ĐEN THƯỜNG", soLuong: 250, donGia: 6000, dvt: "bộ" },
      { maPL: "PL-MOI-1796293672334-THUNQUAN", tenPL: "THUNQUAN", soLuong: 750, donGia: 1200, dvt: "cái" },
      { maPL: "PL-MOI-1796293672334-THEBAI", tenPL: "THEBAI", soLuong: 750, donGia: 1200, dvt: "cái" },
      { maPL: "PL-MOI-1796293672334-BAOBI_GIAY", tenPL: "BAOBI_GIAY", soLuong: 750, donGia: 750, dvt: "cái" },
    ],
  });

  const kq = phanTichVatTuLenhCat(lc, {
    khoVaiList: MOCK_KHO_VAI,
    khoPhuLieuList: MOCK_KHO_PL,
    nhaCungCapList: MOCK_NCC,
    phieuDatNccList: openPos,
  });

  const bo01 = kq.boItems.find((b) => b.sku === "BO-01");
  assert.equal(bo01?.canDung, 424);
  assert.equal(bo01?.tonKho, 820);
  assert.equal(bo01?.thieu, 0);

  const bo14 = kq.boItems.find((b) => b.sku === "BO-14");
  assert.equal(bo14?.canDung, 250);
  assert.equal(bo14?.thieu, 150);
  assert.equal(bo14?.daDatNccSL, 200);
  assert.equal(bo14?.nccGoiY[0]?.ma_ncc, "NCC-006");

  const thun = kq.nvtItems.find((n) => n.sku === "PL-110");
  assert.equal(thun?.canDung, 750);
  assert.equal(thun?.tonKho, 500);
  assert.equal(thun?.thieu, 250);

  const theBai = kq.nvtItems.find((n) => n.sku === "PL-117");
  assert.equal(theBai?.thieu, 550);
});

test("BoCoTron va AoCoTron KHONG co bo co, chi AoTru va BoTru moi co bo co", () => {
  const boCoTron = makeLenhCat({
    id: "LC-2026-0391",
    loaiSP: "BoCoTron",
    tenSP: "BỘ TRÒN PHỐI CHÍNH LẺ VAI",
    dsMau: [
      { ten: "ĐEN THƯỜNG", maVai: "VAI-14", dinhMuc: 0.3, slDuKien: 150, ghiChu: "", img: "https://example.com/ao-den.jpg", imgQuan: "https://example.com/quan-den.jpg", mauPhoi: ["XANH ĐÁ 08"], phanBoSize: [] },
      { ten: "TRẮNG", maVai: "VAI-01", dinhMuc: 0.3, slDuKien: 150, ghiChu: "", img: "https://example.com/ao-trang.jpg", imgQuan: "https://example.com/quan-trang.jpg", phanBoSize: [] },
    ],
    dsPhuLieu: [
      { maPL: "DAYKEO", tenPL: "Dây kéo", soLuong: 600, donGia: 700, dvt: "sp", apDungCho: "quan" },
      { maPL: "NUT-01", tenPL: "Nút - TRẮNG", soLuong: 300, donGia: 100, dvt: "cái", apDungCho: "ao" },
    ],
  });

  const kqTron = phanTichVatTuLenhCat(boCoTron, {
    khoVaiList: MOCK_KHO_VAI,
    khoPhuLieuList: MOCK_KHO_PL,
    nhaCungCapList: MOCK_NCC,
  });

  assert.equal(kqTron.coBoCo, false);
  assert.equal(kqTron.boItems.length, 0);
  assert.equal(kqTron.tongBoCan, 0);
  assert.equal(kqTron.tongBoThieu, 0);
  assert.equal(kqTron.isDuBoTheoKho, true);
  assert.equal(kqTron.canhBaoBoTay, false);

  const vaiDen = kqTron.vaiItems.find((v) => v.sku === "VAI-14");
  assert.equal(vaiDen?.hinhAnhVatTu, "https://example.com/vai-14.jpg");
  assert.equal(vaiDen?.mauAoChiTiet?.[0]?.img, "https://example.com/ao-den.jpg");
  assert.equal(vaiDen?.mauAoChiTiet?.[0]?.boPhan, "ao");

  const dayKeo = kqTron.nvtItems.find((n) => n.sku === "DAYKEO");
  assert.equal(dayKeo?.mauAoChiTiet?.[0]?.img, "https://example.com/quan-den.jpg");
  assert.equal(dayKeo?.mauAoChiTiet?.[0]?.boPhan, "quan");

  const nutTrang = kqTron.nvtItems.find((n) => n.sku === "NUT-01");
  assert.equal(nutTrang?.hinhAnhVatTu, "https://example.com/nut-01.jpg");
  assert.equal(nutTrang?.mauAoChiTiet?.[0]?.img, "https://example.com/ao-trang.jpg");

  // AoTru / BoTru moi tu dong suy ra Bo co tu dsMau khi chua nhap ma BO-*
  const boTru = makeLenhCat({
    id: "LC-2026-0389",
    loaiSP: "BoTru",
    tenSP: "BỘ TRỤ CHẠY DÂY PHỐI BO TAY-CỔ",
    dsMau: [
      { ten: "ĐEN THƯỜNG", maVai: "VAI-14", dinhMuc: 0.3, slDuKien: 150, ghiChu: "", img: "https://example.com/ao-den.jpg", mauPhoi: ["XANH ĐÁ 08"], phanBoSize: [] },
      { ten: "TRẮNG", maVai: "VAI-01", dinhMuc: 0.3, slDuKien: 150, ghiChu: "", img: "https://example.com/ao-trang.jpg", phanBoSize: [] },
    ],
    dsPhuLieu: [],
  });

  const kqTru = phanTichVatTuLenhCat(boTru, {
    khoVaiList: MOCK_KHO_VAI,
    khoPhuLieuList: MOCK_KHO_PL,
    nhaCungCapList: MOCK_NCC,
  });

  assert.equal(kqTru.coBoCo, true);
  assert.equal(kqTru.boItems.length, 2);
  const boDen = kqTru.boItems.find((b) => b.sku === "BO-14");
  assert.equal(boDen?.thieu, 50);
  assert.equal(boDen?.hinhAnhVatTu, "https://example.com/bo-14.jpg");
  assert.equal(boDen?.mauAoChiTiet?.[0]?.img, "https://example.com/ao-den.jpg");
  assert.deepEqual(boDen?.mauAoChiTiet?.[0]?.mauPhoi, ["XANH ĐÁ 08"]);
  assert.equal(kqTru.boItems.find((b) => b.sku === "BO-01")?.thieu, 0);
  assert.equal(kqTru.canhBaoBoTay, true);
  assert.equal(kqTru.isDuBoTheoKho, false);
});

test("tinh tong thieu gop chung tren nhieu lenh cat", () => {
  const bd1 = phanTichVatTuLenhCat(
    makeLenhCat({
      id: "LC-1",
      loaiSP: "BoTru",
      dsMau: [{ ten: "ĐEN THƯỜNG", maVai: "VAI-14", dinhMuc: 0.25, slDuKien: 100, ghiChu: "", img: "", phanBoSize: [] }],
    }),
    { khoVaiList: MOCK_KHO_VAI, khoPhuLieuList: MOCK_KHO_PL, nhaCungCapList: MOCK_NCC }
  );
  const bd2 = phanTichVatTuLenhCat(
    makeLenhCat({
      id: "LC-2",
      loaiSP: "AoTru",
      dsMau: [{ ten: "ĐEN THƯỜNG", maVai: "VAI-14", dinhMuc: 0.25, slDuKien: 100, ghiChu: "", img: "", phanBoSize: [] }],
    }),
    { khoVaiList: MOCK_KHO_VAI, khoPhuLieuList: MOCK_KHO_PL, nhaCungCapList: MOCK_NCC }
  );

  const summary = tinhTongHopThieuVatTuToanCuc([bd1, bd2]);
  const bo14 = summary.find((x) => x.sku === "BO-14");
  assert.equal(bo14?.tongCanAllLenh, 200);
  assert.equal(bo14?.tonKhoHienTai, 100);
  assert.equal(bo14?.tongThieuCanDat, 100);
  assert.equal(bo14?.soLenhAnhHuong, 2);

  const v14 = summary.find((x) => x.sku === "VAI-14");
  assert.equal(v14?.tongCanAllLenh, 50);
  assert.equal(v14?.tongThieuCanDat, 20);
});

test("chong dat trung bo theo PO da mo va co lap theo lenhCatId", () => {
  const poFor386: PhieuDatNccPhuLieu = {
    id: "po-386",
    maPhieu: "PDN-386",
    ngayDat: "2026-12-08",
    ngayGiao: "2026-12-13",
    nguoiTao: "Hồ Minh Sang",
    maKhachHang: "",
    maNcc: "NCC-006",
    maVatTu: "BO-14",
    tenVatTu: "Bo Cổ Trơn - ĐEN THƯỜNG",
    mauSac: "ĐEN THƯỜNG",
    quyCach: "Bo cổ",
    donVi: "bộ",
    soLuong: 150,
    donGiaMua: 6000,
    donGiaBan: 0,
    phiVanChuyen: 0,
    chiPhiKhac: 0,
    thueVat: 0,
    giaoThangKhach: false,
    diaChiGiao: "",
    ghiChu: "Đặt bù cho LC-2026-0386",
    lenhCatId: "LC-2026-0386",
    hinhAnh: [],
    trangThai: "Đã gửi NCC",
    createdAt: "2026-12-08T00:00:00Z",
  };

  const lc386 = makeLenhCat({
    id: "LC-2026-0386",
    loaiSP: "AoTru",
    dsPhuLieu: [{ maPL: "BO-14", tenPL: "Bo Cổ Trơn - ĐEN THƯỜNG", soLuong: 250, donGia: 6000, dvt: "bộ" }],
  });
  const lc385 = makeLenhCat({
    id: "LC-2026-0385",
    loaiSP: "AoTru",
    dsPhuLieu: [{ maPL: "BO-14", tenPL: "Bo Cổ Trơn - ĐEN THƯỜNG", soLuong: 200, donGia: 6000, dvt: "bộ" }],
  });

  // LC-2026-0386 đã đặt đủ 150 bộ thiếu -> còn thiếu cần đặt thêm = 0 (chặn đặt trùng)
  const kq386 = phanTichVatTuLenhCat(lc386, {
    khoVaiList: MOCK_KHO_VAI,
    khoPhuLieuList: MOCK_KHO_PL,
    nhaCungCapList: MOCK_NCC,
    phieuDatNccList: [poFor386],
  });
  const bo386 = kq386.boItems[0];
  assert.equal(bo386.daDatNccSL, 150);
  assert.equal(getRemainingOrderQtyForLine(bo386), 0);

  // PO của LC-2026-0386 không chặn LC-2026-0385
  const kq385 = phanTichVatTuLenhCat(lc385, {
    khoVaiList: MOCK_KHO_VAI,
    khoPhuLieuList: MOCK_KHO_PL,
    nhaCungCapList: MOCK_NCC,
    phieuDatNccList: [poFor386],
  });
  const bo385 = kq385.boItems[0];
  assert.equal(bo385.daDatNccSL, 0);
  assert.equal(getRemainingOrderQtyForLine(bo385), 100);

  // Khi xóa PO trong Đặt NCC phụ liệu (phieuDatNccList rỗng), LC-2026-0386 tự đồng bộ lại trạng thái chưa đặt
  const kqAfterDelete = phanTichVatTuLenhCat(lc386, {
    khoVaiList: MOCK_KHO_VAI,
    khoPhuLieuList: MOCK_KHO_PL,
    nhaCungCapList: MOCK_NCC,
    phieuDatNccList: [],
  });
  assert.equal(kqAfterDelete.boItems[0].dsPhieuDatOpen.length, 0);
  assert.equal(getRemainingOrderQtyForLine(kqAfterDelete.boItems[0]), 150);
});
