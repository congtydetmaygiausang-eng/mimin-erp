import test from "node:test";
import assert from "node:assert/strict";
import {
  extractOutsourcePrintSlips,
  filterPhuLieuForStage,
  generatePhieuGiaCongHTML,
  type PrintLenhCatInput,
} from "./phieu-gia-cong-print";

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
