import test from "node:test";
import assert from "node:assert/strict";
import {
  extractOutsourcePrintSlips,
  filterPhuLieuForStage,
  generatePhieuGiaCongHTML,
  type PrintLenhCatInput,
} from "./phieu-gia-cong-print";
import { generatePhieuLenhCatA4HTML } from "./phieu-lenh-cat-print";
import { generatePhieuKiemDemA4HTML } from "./phieu-kiem-dem-print";

test("extractOutsourcePrintSlips splits external workshops accurately and scopes Shirt vs Pants vs In/Theu", () => {
  const sampleOrder: PrintLenhCatInput = {
    id: "LC-2026-0377",
    loaiSP: "BoTru",
    maSP: "341",
    tenSP: "BỘ TRỤ PHỐI TAY",
    tongSL: 400,
    tiLeSize: "1:1:1:1",
    hanHoanThanh: "2026-12-15",
    ghiChu: "Kiểm tra kỹ phối tay",
    ghiChuInTheu: "Thêu logo ngực trái 4cm",
    ghiChuKyThuat: "May 2 kim lai áo",
    dsMau: [
      {
        ten: "ĐEN THƯỜNG",
        maSKU: "341-DEN",
        maVai: "V-DENCAMMAU",
        dinhMuc: 0.26,
        slDuKien: 80,
        ghiChu: "Bo cổ cà phê",
        img: "",
        phanBoSize: [
          { size: "L", sl: 20 },
          { size: "XL", sl: 20 },
          { size: "2XL", sl: 20 },
          { size: "3XL", sl: 20 },
        ],
        maVaiQuan: "V-DENCAMMAU",
        tenVaiQuan: "ĐEN THƯỜNG",
        mauPhoi: ["CÀ PHÊ", "BO CÀ PHÊ"],
      },
    ],
    dsPhuLieu: [
      { maPL: "BO-17", tenPL: "Bo Cổ Trơn - CÀ PHÊ", soLuong: 80, donGia: 6000, dvt: "bộ", apDungCho: "ao", mauIdx: 0 },
      { maPL: "THUNQUAN", tenPL: "Thun quần", soLuong: 400, donGia: 1500, dvt: "sp", apDungCho: "quan" },
      { maPL: "THEBAI", tenPL: "Thẻ bài", soLuong: 400, donGia: 700, dvt: "sp" },
    ],
    phanCong: [
      { id: "cat", tenCongDoan: "Cắt bộ", loaiNguoi: "noi_bo", nguoiMa: "XUONG_NHA", nguoiTen: "Xưởng nhà", donGia: 3000, soLuong: 400, thanhTien: 1200000, daThanhToan: 0, conLai: 1200000, trangThaiTT: "chua_tra" },
      { id: "in_theu_ao", tenCongDoan: "Thêu (Chỉ Áo)", loaiNguoi: "xuong_ngoai", nguoiMa: "GC-IN-006", nguoiTen: "Xưởng thêu anh Vui", donGia: 3000, soLuong: 400, thanhTien: 1200000, daThanhToan: 0, conLai: 1200000, trangThaiTT: "chua_tra" },
      { id: "may_ao", tenCongDoan: "May áo", loaiNguoi: "xuong_ngoai", nguoiMa: "GC-TRON-015", nguoiTen: "Xưởng may áo tròn anh Lanh", donGia: 13000, soLuong: 400, thanhTien: 5200000, daThanhToan: 0, conLai: 5200000, trangThaiTT: "chua_tra" },
      { id: "may_quan", tenCongDoan: "May quần", loaiNguoi: "xuong_ngoai", nguoiMa: "GC-QUAN-004", nguoiTen: "Xưởng may quần chị Hương", donGia: 9500, soLuong: 400, thanhTien: 3800000, daThanhToan: 0, conLai: 3800000, trangThaiTT: "chua_tra" },
      { id: "qc", tenCongDoan: "QC", loaiNguoi: "noi_bo", nguoiMa: "TO_QC", nguoiTen: "Tổ QC", donGia: 1000, soLuong: 400, thanhTien: 400000, daThanhToan: 0, conLai: 400000, trangThaiTT: "chua_tra" },
    ],
  };

  const slips = extractOutsourcePrintSlips(sampleOrder);
  assert.equal(slips.length, 3);

  const [inTheuSlip, mayAoSlip, mayQuanSlip] = slips;
  assert.equal(inTheuSlip.category, "in_theu");
  assert.equal(inTheuSlip.componentScope, "ao");
  assert.equal(inTheuSlip.phuLieuItems.length, 0);
  assert.equal(inTheuSlip.xuongSDT, "0373779959");

  assert.equal(mayAoSlip.category, "may");
  assert.equal(mayAoSlip.componentScope, "ao");
  assert.equal(mayAoSlip.xuongSDT, "0868344679");
  assert.match(mayAoSlip.xuongDiaChi, /Vĩnh Lộc/);
  assert.equal(mayAoSlip.mauItems[0].soLop, 20);
  assert.equal(mayAoSlip.phuLieuItems.some((p) => p.maPL === "BO-17"), true);
  assert.equal(mayAoSlip.phuLieuItems.some((p) => p.maPL === "THUNQUAN"), false);

  assert.equal(mayQuanSlip.category, "may");
  assert.equal(mayQuanSlip.componentScope, "quan");
  assert.equal(mayQuanSlip.phuLieuItems.some((p) => p.maPL === "THUNQUAN"), true);
  assert.equal(mayQuanSlip.phuLieuItems.some((p) => p.maPL === "BO-17"), false);

  const html = generatePhieuGiaCongHTML(sampleOrder, slips);
  assert.equal(html.includes("page-break-after: always"), true);
  assert.equal(html.includes("Thêu logo ngực trái 4cm"), true);
  assert.equal(html.includes("13.000"), false);
  assert.equal(filterPhuLieuForStage(sampleOrder.dsPhuLieu!, "in_theu", "bo").length, 0);
});

test("all 3 print templates share A4 portrait sizing, Lenh Cat font stack, and larger sample images", () => {
  const m17Order: PrintLenhCatInput = {
    id: "LC-2026-0017",
    loaiSP: "BoTru",
    maSP: "M17",
    tenSP: "BỘ TRỤ RAPLAN PHỐI TAY",
    tongSL: 400,
    tiLeSize: "1:1:1:1",
    hanHoanThanh: "2026-11-20",
    dsMau: [
      {
        ten: "TRẮNG",
        maSKU: "VAI-TRANG",
        maVai: "VAI-01",
        dinhMuc: 0.25,
        slDuKien: 100,
        ghiChu: "Phối tay raplan",
        img: "https://cdn.example.com/m17-trang.jpg",
        phanBoSize: [
          { size: "L", sl: 25 },
          { size: "XL", sl: 25 },
          { size: "2XL", sl: 25 },
          { size: "3XL", sl: 25 },
        ],
      },
    ],
    phanCong: [
      {
        id: "may_ao",
        tenCongDoan: "May Áo (Trụ / Tròn)",
        loaiNguoi: "xuong_ngoai",
        nguoiMa: "XUONG-MAY-TRU-TY-SON",
        nguoiTen: "Xưởng may trụ chị Tý Sơn",
        donGia: 15000,
        soLuong: 400,
        thanhTien: 6000000,
        daThanhToan: 0,
        conLai: 6000000,
        trangThaiTT: "chua_tra",
      },
    ],
  };

  const lenhCatHtml = generatePhieuLenhCatA4HTML(m17Order);
  const kiemDemHtml = generatePhieuKiemDemA4HTML(m17Order);
  const slips = extractOutsourcePrintSlips(m17Order);
  const giaCongHtml = generatePhieuGiaCongHTML(m17Order, slips);

  const expectedFont = 'font-family: Arial, "Helvetica Neue", Helvetica, "Segoe UI", Roboto, sans-serif;';
  for (const doc of [lenhCatHtml, kiemDemHtml, giaCongHtml]) {
    assert.equal(doc.includes(expectedFont), true);
    assert.equal(doc.includes("size: A4 portrait;"), true);
    assert.equal(doc.includes("width: 198mm;"), true);
    assert.equal(doc.includes("/product-models/M17.png"), true);
  }

  assert.equal(lenhCatHtml.includes("max-height: 274px;"), true);
  assert.equal(lenhCatHtml.includes("width: 76px; height: 76px;"), true);
  assert.equal(kiemDemHtml.includes("banner-sample-box"), true);
  assert.equal(kiemDemHtml.includes("width: 62px; height: 72px;"), true);
  assert.equal(giaCongHtml.includes("max-height:275px;"), true);
  assert.equal(giaCongHtml.includes("width:76px;height:76px;"), true);

  for (const doc of [lenhCatHtml, kiemDemHtml, giaCongHtml]) {
    assert.equal(doc.includes("object-fit: cover;"), true);
    assert.equal(doc.includes("padding: 0;"), true);
  }
});

test("May Ao strictly excludes pants accessories (DAYKEO/THUNQUAN) even if mistagged ao, and May Quan excludes BO-*", () => {
  const mistaggedOrder: PrintLenhCatInput = {
    id: "LC-2026-0377",
    loaiSP: "BoTru",
    maSP: "BPJ-341",
    tenSP: "BỘ TRỤ PHỐI TAY",
    tongSL: 400,
    tiLeSize: "1:1:1:1",
    dsMau: [
      { ten: "ĐEN THƯỜNG", maSKU: "341-DEN", maVai: "VAI-14", dinhMuc: 0.25, slDuKien: 80, phanBoSize: [{ size: "L", sl: 20 }, { size: "XL", sl: 20 }, { size: "2XL", sl: 20 }, { size: "3XL", sl: 20 }], ghiChu: "", img: "" },
      { ten: "KEM VÀNG", maSKU: "341-KEM", maVai: "VAI-24", dinhMuc: 0.25, slDuKien: 80, phanBoSize: [{ size: "L", sl: 20 }, { size: "XL", sl: 20 }, { size: "2XL", sl: 20 }, { size: "3XL", sl: 20 }], ghiChu: "", img: "" },
      { ten: "TRẮNG", maSKU: "341-TRG", maVai: "VAI-01", dinhMuc: 0.25, slDuKien: 80, phanBoSize: [{ size: "L", sl: 20 }, { size: "XL", sl: 20 }, { size: "2XL", sl: 20 }, { size: "3XL", sl: 20 }], ghiChu: "", img: "" },
      { ten: "CỔ VỊT 012", maSKU: "341-CV", maVai: "VAI-11", dinhMuc: 0.25, slDuKien: 80, phanBoSize: [{ size: "L", sl: 20 }, { size: "XL", sl: 20 }, { size: "2XL", sl: 20 }, { size: "3XL", sl: 20 }], ghiChu: "", img: "" },
      { ten: "XANH NHỚT 069", maSKU: "341-XN", maVai: "VAI-23", dinhMuc: 0.25, slDuKien: 80, phanBoSize: [{ size: "L", sl: 20 }, { size: "XL", sl: 20 }, { size: "2XL", sl: 20 }, { size: "3XL", sl: 20 }], ghiChu: "", img: "" },
    ],
    dsPhuLieu: [0, 1, 2, 3, 4].flatMap((mauIdx) => [
      { maPL: `BO-1${mauIdx}`, tenPL: `Bo Cổ Trơn - Màu ${mauIdx}`, soLuong: 80, donGia: 6000, dvt: "bộ", apDungCho: "ao" as const, mauIdx },
      // Cố tình gán nhầm apDungCho: "ao" giống dữ liệu cũ bị lỗi
      { maPL: "DAYKEO", tenPL: "Dây kéo", soLuong: 80, donGia: 1400, dvt: "sp", apDungCho: "ao" as const, mauIdx },
      { maPL: "THUNQUAN", tenPL: "Thun quần", soLuong: 80, donGia: 1500, dvt: "sp", apDungCho: "ao" as const, mauIdx },
    ]),
    phanCong: [
      { id: "may_ao", tenCongDoan: "May áo", loaiNguoi: "xuong_ngoai", nguoiMa: "GC-TRU-002", nguoiTen: "Xưởng may trụ chị Tý Sơn", donGia: 15000, soLuong: 400, thanhTien: 6000000, daThanhToan: 0, conLai: 6000000, trangThaiTT: "chua_tra" },
      { id: "may_quan", tenCongDoan: "May quần", loaiNguoi: "xuong_ngoai", nguoiMa: "GC-QUAN-004", nguoiTen: "Xưởng may quần chị Hương", donGia: 9500, soLuong: 400, thanhTien: 3800000, daThanhToan: 0, conLai: 3800000, trangThaiTT: "chua_tra" },
    ],
  };

  const slips = extractOutsourcePrintSlips(mistaggedOrder);
  const mayAo = slips.find((s) => s.componentScope === "ao")!;
  const mayQuan = slips.find((s) => s.componentScope === "quan")!;

  assert.equal(mayAo.phuLieuItems.length, 5);
  assert.equal(mayAo.phuLieuItems.every((p) => p.maPL.startsWith("BO-")), true);
  assert.equal(mayAo.mauItems.some((m) => m.boDay.includes("Dây kéo") || m.boDay.includes("Thun quần")), false);

  assert.equal(mayQuan.phuLieuItems.length, 10);
  assert.equal(mayQuan.phuLieuItems.every((p) => p.maPL === "DAYKEO" || p.maPL === "THUNQUAN"), true);
  assert.equal(mayQuan.mauItems.some((m) => m.boDay.includes("Bo Cổ")), false);

  const mayAoHtml = generatePhieuGiaCongHTML(mistaggedOrder, [mayAo]);
  const mayQuanHtml = generatePhieuGiaCongHTML(mistaggedOrder, [mayQuan]);
  assert.equal(mayAoHtml.includes("THÔNG TIN VẬT TƯ / BO / PHỤ LIỆU XUẤT KÈM (5 MỤC)"), true);
  assert.equal(mayAoHtml.includes("Dây kéo"), false);
  assert.equal(mayAoHtml.includes("Thun quần"), false);
  assert.equal(mayAoHtml.includes("height: 286mm; max-height: 286mm;"), true);
  assert.equal(mayQuanHtml.includes("TÊN VẬT TƯ / MÀU"), true);
  assert.equal(mayQuanHtml.includes("Bo Cổ Trơn"), false);
});

test("filterPhuLieuForStage keeps apDungCho='chung' packing items out of May Ao and May Quan slips", () => {
  const bomFilledOrder: PrintLenhCatInput = {
    id: "LC-2026-0382",
    loaiSP: "BoTru",
    maSP: "M17",
    tenSP: "BỘ TRỤ PHỐI TAY",
    tongSL: 400,
    tiLeSize: "1:1:1:1",
    dsMau: [
      { ten: "ĐEN THƯỜNG", maSKU: "M17-DEN", maVai: "VAI-14", dinhMuc: 0.25, slDuKien: 200, phanBoSize: [{ size: "L", sl: 50 }, { size: "XL", sl: 50 }, { size: "2XL", sl: 50 }, { size: "3XL", sl: 50 }], ghiChu: "", img: "" },
      { ten: "TRẮNG", maSKU: "M17-TRG", maVai: "VAI-01", dinhMuc: 0.25, slDuKien: 200, phanBoSize: [{ size: "L", sl: 50 }, { size: "XL", sl: 50 }, { size: "2XL", sl: 50 }, { size: "3XL", sl: 50 }], ghiChu: "", img: "" },
    ],
    dsPhuLieu: [
      { maPL: "BO-14", tenPL: "Bo Cổ Trơn - ĐEN THƯỜNG", soLuong: 200, donGia: 6000, dvt: "bộ", apDungCho: "ao", mauIdx: 0 },
      { maPL: "BO-01", tenPL: "Bo Cổ Trơn - TRẮNG", soLuong: 200, donGia: 6000, dvt: "bộ", apDungCho: "ao", mauIdx: 1 },
      { maPL: "NUT-14", tenPL: "Nút - ĐEN THƯỜNG", soLuong: 200, donGia: 1000, dvt: "bộ", apDungCho: "ao", mauIdx: 0 },
      { maPL: "NUT-01", tenPL: "Nút - TRẮNG", soLuong: 200, donGia: 1000, dvt: "bộ", apDungCho: "ao", mauIdx: 1 },
      { maPL: "THUNQUAN", tenPL: "Thun quần", soLuong: 400, donGia: 1500, dvt: "sp", apDungCho: "quan" },
      { maPL: "DAYKEO", tenPL: "Dây kéo", soLuong: 400, donGia: 1400, dvt: "sp", apDungCho: "quan" },
      { maPL: "GIAYCOVUONG", tenPL: "Giấy cổ vuông", soLuong: 400, donGia: 300, dvt: "sp", apDungCho: "chung" },
      { maPL: "THEBAI", tenPL: "Thẻ bài", soLuong: 400, donGia: 700, dvt: "sp", apDungCho: "chung" },
      { maPL: "BAOBI_GIAY", tenPL: "Bao bì + Giấy", soLuong: 400, donGia: 700, dvt: "sp", apDungCho: "chung" },
    ],
    phanCong: [
      { id: "in_theu", tenCongDoan: "Thêu", loaiNguoi: "xuong_ngoai", nguoiMa: "GC-IN-006", nguoiTen: "Xưởng thêu anh Vui", donGia: 1500, soLuong: 400, thanhTien: 600000, daThanhToan: 0, conLai: 600000, trangThaiTT: "chua_tra" },
      { id: "may_ao", tenCongDoan: "May áo", loaiNguoi: "xuong_ngoai", nguoiMa: "GC-TRU-002", nguoiTen: "Xưởng may trụ chị Tý Sơn", donGia: 15000, soLuong: 400, thanhTien: 6000000, daThanhToan: 0, conLai: 6000000, trangThaiTT: "chua_tra" },
      { id: "may_quan", tenCongDoan: "May quần", loaiNguoi: "xuong_ngoai", nguoiMa: "GC-QUAN-004", nguoiTen: "Xưởng may quần chị Hương", donGia: 9500, soLuong: 400, thanhTien: 3800000, daThanhToan: 0, conLai: 3800000, trangThaiTT: "chua_tra" },
    ],
  };

  const slips = extractOutsourcePrintSlips(bomFilledOrder);
  const inTheu = slips.find((s) => s.category === "in_theu")!;
  const mayAo = slips.find((s) => s.componentScope === "ao")!;
  const mayQuan = slips.find((s) => s.componentScope === "quan")!;

  assert.equal(inTheu.phuLieuItems.length, 0);
  assert.deepEqual(mayAo.phuLieuItems.map((p) => p.maPL), ["BO-14", "BO-01", "NUT-14", "NUT-01"]);
  assert.deepEqual(mayQuan.phuLieuItems.map((p) => p.maPL), ["THUNQUAN", "DAYKEO"]);

  // Áo Trụ lẻ (1 áo): May áo vẫn lọc bỏ apDungCho: "chung" & vật tư quần
  const aoTruOrder: PrintLenhCatInput = {
    ...bomFilledOrder,
    id: "LC-2026-0383",
    loaiSP: "AoTru",
    phanCong: [
      { id: "may_ao", tenCongDoan: "May áo", loaiNguoi: "xuong_ngoai", nguoiMa: "GC-TRU-002", nguoiTen: "Xưởng may trụ chị Tý Sơn", donGia: 15000, soLuong: 400, thanhTien: 6000000, daThanhToan: 0, conLai: 6000000, trangThaiTT: "chua_tra" },
    ],
  };
  const aoTruSlips = extractOutsourcePrintSlips(aoTruOrder);
  assert.equal(aoTruSlips.length, 1);
  assert.deepEqual(aoTruSlips[0].phuLieuItems.map((p) => p.maPL), ["BO-14", "BO-01", "NUT-14", "NUT-01"]);
});

test("In/Theu slip renders MÀU PHỐI column alongside MÃ VẢI with aligned colspan=4 total row", () => {
  const inTheuOrder: PrintLenhCatInput = {
    id: "LC-2026-0437",
    loaiSP: "AoTru",
    maSP: "TRANG-25",
    tenSP: "ÁO TRỤ CÓ TÚI",
    tongSL: 160,
    tiLeSize: "1:1:1:1",
    dsMau: [
      {
        ten: "XANH ĐEN CM",
        maSKU: "TRANG-25-XD",
        maVai: "VAI-12",
        dinhMuc: 0.25,
        slDuKien: 80,
        ghiChu: "",
        img: "",
        mauPhoi: ["KEM 029", "TRẮNG"],
        phanBoSize: [
          { size: "L", sl: 20 },
          { size: "XL", sl: 20 },
          { size: "2XL", sl: 20 },
          { size: "3XL", sl: 20 },
        ],
      },
      {
        ten: "TRẮNG",
        maSKU: "TRANG-25-TRG",
        maVai: "VAI-01",
        dinhMuc: 0.25,
        slDuKien: 80,
        ghiChu: "",
        img: "",
        mauPhoi: ["ĐEN CM"],
        phanBoSize: [
          { size: "L", sl: 20 },
          { size: "XL", sl: 20 },
          { size: "2XL", sl: 20 },
          { size: "3XL", sl: 20 },
        ],
      },
    ],
    phanCong: [
      {
        id: "in_theu",
        tenCongDoan: "Thêu",
        loaiNguoi: "xuong_ngoai",
        nguoiMa: "GC-IN-006",
        nguoiTen: "Xưởng thêu anh Vui",
        donGia: 2000,
        soLuong: 160,
        thanhTien: 320000,
        daThanhToan: 0,
        conLai: 320000,
        trangThaiTT: "chua_tra",
      },
    ],
  };

  const slips = extractOutsourcePrintSlips(inTheuOrder);
  assert.equal(slips.length, 1);
  assert.equal(slips[0].category, "in_theu");
  assert.equal(slips[0].mauItems[0].mauPhoi, "KEM 029, TRẮNG");
  assert.equal(slips[0].mauItems[1].mauPhoi, "ĐEN CM");

  const html = generatePhieuGiaCongHTML(inTheuOrder, slips);
  assert.equal(html.includes('<th style="width:105px;">MÀU PHỐI</th>'), true);
  assert.equal(html.includes('<th style="width:82px;">MÃ VẢI</th>'), true);
  assert.equal(html.includes("KEM 029, TRẮNG"), true);
  assert.equal(html.includes("ĐEN CM"), true);
  assert.equal(html.includes("VAI-12"), true);
  assert.equal(html.includes('<td colspan="4" class="text-center" style="color:#065f46;">TỔNG CỘNG GIAO</td>'), true);
  assert.equal(html.includes('colspan="3" class="text-center" style="color:#065f46;">TỔNG CỘNG GIAO'), false);
});
