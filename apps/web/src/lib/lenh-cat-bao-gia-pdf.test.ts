import test from "node:test";
import assert from "node:assert/strict";
import {
  buildBatchQuotationHtml,
  buildBatchQuotationTitleDefault,
  computeBatchQuotationData,
  resolveMauHexColor,
} from "./lenh-cat-bao-gia-pdf";
import type { LenhCat } from "./data/lenh-cat-store";

function makeSampleOrder(overrides: Partial<LenhCat> = {}): LenhCat {
  return {
    id: "LC-2026-0396",
    loaiLenh: "HangNha",
    loaiSP: "AoTru",
    maSP: "TRANG 02- HÀNG ĐẶT",
    tenSP: "AO TRỤ TRƠN",
    tongSL: 360,
    tongSLThucTe: 360,
    hanHoanThanh: "2026-12-19",
    tiLeSize: "1:1:1:1",
    phuTrachCat: "XUONG_NHA",
    phuTrachSX: "NV08",
    trangThai: "HoanThanh",
    phienBanDinhMuc: 1,
    ngayTao: "2026-12-12",
    nguoiTao: "Hồ Minh Sang",
    hinhAnh: "/product-models/TRANG02.png",
    dsMau: [
      {
        ten: "TRẮNG",
        maVai: "VAI-01",
        slDuKien: 180,
        slThucTe: 180,
        dinhMuc: 0.25,
        donGiaVai: 80000,
        ghiChu: "",
        img: "",
        phanBoSize: [],
      },
      {
        ten: "ĐEN CM",
        maVai: "VAI-13",
        slDuKien: 180,
        slThucTe: 180,
        dinhMuc: 0.25,
        donGiaVai: 90000,
        ghiChu: "",
        img: "",
        phanBoSize: [],
      },
    ],
    dsPhuLieu: [
      {
        tenPL: "Bo cổ TRẮNG",
        maPL: "BO-01",
        donGia: 5000,
        soLuong: 360,
        dvt: "cái",
      },
      {
        tenPL: "Dây lưng quần (bỏ qua nếu áo)",
        maPL: "PL-QUAN",
        donGia: 2000,
        soLuong: 360,
        dvt: "cái",
        apDungCho: "quan",
      },
    ],
    phanCong: [
      {
        id: "cat",
        tenCongDoan: "Cắt",
        loaiNguoi: "noi_bo",
        nguoiMa: "XUONG_NHA",
        nguoiTen: "Xưởng nhà",
        donGia: 1500,
        soLuong: 360,
        thanhTien: 540000,
        daThanhToan: 0,
        conLai: 540000,
        trangThaiTT: "chua_tra",
        trangThaiCD: "hoan_thanh",
      },
      {
        id: "may",
        tenCongDoan: "May áo",
        loaiNguoi: "xuong_ngoai",
        nguoiMa: "GC-01",
        nguoiTen: "Xưởng May A",
        donGia: 12000,
        soLuong: 360,
        thanhTien: 4320000,
        daThanhToan: 0,
        conLai: 4320000,
        trangThaiTT: "chua_tra",
        trangThaiCD: "hoan_thanh",
      },
    ],
    chiPhiCoDinh: {
      "Bao bì": 2000,
      "CHI PHÍ VẢI CẦM MÀU": 3000,
    },
    ...overrides,
  } as LenhCat;
}

test("resolveMauHexColor detects light white fabric vs dark fabric", () => {
  const white = resolveMauHexColor({ maVai: "VAI-01", ten: "TRẮNG" });
  const dark = resolveMauHexColor({ maVai: "VAI-13", ten: "ĐEN CM" });

  assert.equal(white.isLight, true);
  assert.match(white.hex, /^#[0-9A-F]{6}$/i);
  assert.equal(dark.isLight, false);
  assert.notEqual(white.hex, dark.hex);
});

test("computeBatchQuotationData aggregates fabric, active accessories, workshops, fixed costs & margin", () => {
  const order1 = makeSampleOrder();
  // Fabric: 180*(0.25*80000=20000)=3,600,000 + 180*(0.25*90000=22500)=4,050,000 => 7,650,000
  // PL (excl apDungCho==='quan'): 5,000/sp => 1,800,000
  // GC: 1500 + 12000 = 13,500/sp => 4,860,000
  // Fixed: 2000 + 3000 = 5,000/sp => 1,800,000
  // Total COGS = 7,650,000 + 1,800,000 + 4,860,000 + 1,800,000 = 16,110,000 (44,750/sp)

  const order2 = makeSampleOrder({
    id: "LC-2026-0418",
    loaiSP: "BoCoTron",
    maSP: "TRANG-06",
    tenSP: "BỘ TRÒN PHỐI",
    tongSL: 100,
    tongSLThucTe: 100,
    dsMau: [
      {
        ten: "XANH ĐEN",
        maVai: "VAI-10",
        maVaiQuan: "VAI-13",
        slDuKien: 100,
        slThucTe: 100,
        dinhMuc: 0.25,
        donGiaVai: 80000,
        dinhMucQuan: 0.2,
        donGiaVaiQuan: 90000,
        ghiChu: "",
        img: "",
        phanBoSize: [],
      },
    ],
    dsPhuLieu: [
      {
        tenPL: "Túi PP",
        maPL: "PL-01",
        donGia: 1000,
        soLuong: 100,
        dvt: "cái",
      },
      {
        tenPL: "Dây lưng quần",
        maPL: "PL-QUAN",
        donGia: 2000,
        soLuong: 100,
        dvt: "cái",
        apDungCho: "quan",
      },
    ],
    phanCong: [
      {
        id: "in",
        tenCongDoan: "In / Thêu",
        loaiNguoi: "xuong_ngoai",
        nguoiMa: "GC-IN",
        nguoiTen: "Xưởng In B",
        donGia: 3000,
        soLuong: 100,
        thanhTien: 300000,
        daThanhToan: 0,
        conLai: 300000,
        trangThaiTT: "chua_tra",
        trangThaiCD: "hoan_thanh",
      },
    ],
    chiPhiCoDinh: { "Bao bì": 4000 },
  });
  // order2 fabric: 100 * (0.25*80000 + 0.2*90000) = 100 * 38,000 = 3,800,000
  // order2 PL: (1000 + 2000) * 100 = 300,000 (apDungCho='quan' INCLUDED for BoCoTron)
  // order2 GC: 3,000 * 100 = 300,000
  // order2 Fixed: 4,000 * 100 = 400,000
  // order2 COGS = 4,800,000

  const summary = computeBatchQuotationData([order1, order2], { profitMarginPct: 10 });

  assert.equal(summary.totalOrders, 2);
  assert.equal(summary.totalSl, 460);
  assert.equal(summary.totalColorsCount, 3);
  assert.equal(summary.orders[0].phuLieuItemCount, 1);
  assert.equal(summary.orders[1].phuLieuItemCount, 2);
  assert.equal(summary.totalTienVai, 7650000 + 3800000);
  assert.equal(summary.totalTienPhuLieu, 1800000 + 300000);
  assert.equal(summary.totalTienGiaCong, 4860000 + 300000);
  assert.equal(summary.totalTienCoDinh, 1800000 + 400000);
  assert.equal(summary.grandTotalCogs, 16110000 + 4800000);
  assert.equal(summary.orders[0].giaBanDeXuatPerSp, Math.round(summary.orders[0].giaVonPerSp * 1.1));
  assert.ok(summary.grandTotalSale > summary.grandTotalCogs);
  assert.equal(summary.workshops.length, 3);
  assert.equal(summary.colorVariants[2].dinhMucQuan, 0.2);
});

test("buildBatchQuotationTitleDefault & buildBatchQuotationHtml render full color chips & cost tables", () => {
  const orders = [
    makeSampleOrder({ id: "LC-1", maSP: "TRANG 01" }),
    makeSampleOrder({ id: "LC-2", maSP: "TRANG 02" }),
    makeSampleOrder({ id: "LC-3", maSP: "TRANG 03" }),
    makeSampleOrder({ id: "LC-4", maSP: "TRANG-06" }),
  ];

  assert.match(buildBatchQuotationTitleDefault(orders), /TRANG 01 ĐẾN TRANG-06 \(4 MÃ\)/);

  const summary = computeBatchQuotationData(orders.slice(0, 2));
  const htmlWithColors = buildBatchQuotationHtml(summary, {
    docNumber: "BG-TEST-01",
    customerLabel: "Anh Cường Test",
    includeColorTable: true,
    logoUrl: "/company/logo-polomimin.jpg",
  });

  assert.match(htmlWithColors, /BG-TEST-01/);
  assert.match(htmlWithColors, /Anh Cường Test/);
  assert.match(htmlWithColors, /c-dot light/);
  assert.match(htmlWithColors, /TRẮNG \(180\)/);
  assert.match(htmlWithColors, /ĐEN CM \(180\)/);
  assert.match(htmlWithColors, /II\. Bảng đối chiếu giá vốn chi tiết theo từng màu vải/);
  assert.match(htmlWithColors, /CÔNG TY TNHH DỆT MAY GIÀU SANG/);

  const htmlNoSection2 = buildBatchQuotationHtml(summary, { includeColorTable: false });
  assert.doesNotMatch(htmlNoSection2, /II\. Bảng đối chiếu giá vốn chi tiết theo từng màu vải/);
});
