import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { LenhCat } from "./data/lenh-cat-store";
import { generatePhieuKiemDemA4HTML } from "./phieu-kiem-dem-print";

function makeSampleLenhCat(overrides: Partial<LenhCat> = {}): LenhCat {
  return {
    id: "LC-2026-0387",
    loaiLenh: "HangNha",
    loaiSP: "AoTru",
    maSP: "A LONG 01 HÀNG ĐẶT",
    tenSP: "ÁO TRỤ PHỐI SƯỜN-LẺ",
    tongSL: 600,
    hanHoanThanh: "2026-12-17",
    tiLeSize: "2:3:2:1",
    dsMau: [
      {
        ten: "ĐEN CM 030",
        maSKU: "ĐEN CM",
        maVai: "VAI-13",
        dinhMuc: 0.311,
        slDuKien: 200,
        ghiChu: "",
        img: "",
        phanBoSize: [
          { size: "L", sl: 50 },
          { size: "XL", sl: 75 },
          { size: "2XL", sl: 50 },
          { size: "3XL", sl: 25 },
        ],
      },
      {
        ten: "KEM 029",
        maSKU: "KEM",
        maVai: "VAI-14",
        dinhMuc: 0.311,
        slDuKien: 200,
        ghiChu: "",
        img: "",
        phanBoSize: [
          { size: "L", sl: 50 },
          { size: "XL", sl: 75 },
          { size: "2XL", sl: 50 },
          { size: "3XL", sl: 25 },
        ],
      },
      {
        ten: "TRẮNG",
        maSKU: "TRẮNG",
        maVai: "VAI-15",
        dinhMuc: 0.311,
        slDuKien: 200,
        ghiChu: "",
        img: "",
        phanBoSize: [
          { size: "L", sl: 50 },
          { size: "XL", sl: 75 },
          { size: "2XL", sl: 50 },
          { size: "3XL", sl: 25 },
        ],
      },
    ],
    dsPhuLieu: [],
    phanCong: [],
    chiPhiCoDinh: {},
    phuTrachCat: "Tổ cắt",
    phuTrachSX: "Nguyễn Hoàng Anh",
    ghiChu: "",
    trangThai: "Nhap",
    phienBanDinhMuc: 1,
    ngayTao: "2026-12-04",
    nguoiTao: "Cường",
    ...overrides,
  };
}

describe("phieu-kiem-dem-print Section 2 layout", () => {
  it("renders roomy cell heights (min-height >= 29px) and wider Ký tên / Xác nhận (21%) on AoTru 3-color QC slip", () => {
    const html = generatePhieuKiemDemA4HTML(makeSampleLenhCat());
    assert.match(html, /2\. THEO DÕI CÁC KHÂU & SẢN LƯỢNG/);
    assert.match(html, /tracking-table/);
    assert.match(html, /width: 21%;[^>]*>Ký tên \/ Xác nhận/);
    assert.match(html, /min-height:\s*29px/);
    assert.match(html, /width: 14\.33%/);
  });

  it("keeps compact 1-page A4 spacing on BoTru set slips while still expanding Section 2 cells (min-height >= 21px)", () => {
    const html3 = generatePhieuKiemDemA4HTML(
      makeSampleLenhCat({ loaiSP: "BoTru", tenSP: "BỘ TRỤ PHỐI SƯỜN" })
    );
    assert.match(html3, /3\. THEO DÕI CÁC KHÂU & SẢN LƯỢNG/);
    assert.match(html3, /min-height:\s*24px/);

    const sample4Colors = [
      ...makeSampleLenhCat().dsMau,
      { ...makeSampleLenhCat().dsMau[0], ten: "XÁM" },
    ];
    const html4 = generatePhieuKiemDemA4HTML(
      makeSampleLenhCat({ loaiSP: "BoTru", tenSP: "BỘ TRỤ 4 MÀU", dsMau: sample4Colors })
    );
    assert.match(html4, /min-height:\s*21px/);
  });
});
