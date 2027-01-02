import assert from "node:assert/strict";
import test from "node:test";
import type { LenhCat } from "./data/lenh-cat-store";
import type { PhieuDatNccPhuLieu } from "./data/phieu-dat-ncc";
import type { KhoVai } from "./data/real-data";
import type { KhoVatTuInput, NhaCungCapSummary } from "./dieu-phoi-vat-tu";
import {
  buildBoOrderTargetFromLenhCats,
  consolidatePhieuDatNccOrders,
} from "./phieu-dat-bo-helpers";

const SAMPLE_KHO_PHU_LIEU: KhoVatTuInput[] = [
  {
    maVT: "BO-01",
    tenVT: "Bo cổ trơn Trắng",
    loai: "Bo cổ",
    mauSac: "Trắng",
    dvt: "bộ",
    donGia: 6500,
    tonKho: 50,
    maNCC: "NCC-BO-01",
  },
  {
    maVT: "BO-03",
    tenVT: "Bo cổ trơn Đen",
    loai: "Bo cổ",
    mauSac: "Đen",
    dvt: "bộ",
    donGia: 6500,
    tonKho: 0,
    maNCC: "NCC-BO-01",
  },
];

const SAMPLE_NCCS: NhaCungCapSummary[] = [
  {
    ma_ncc: "NCC-BO-01",
    ten_ncc: "Xưởng Dệt Bo Minh Anh",
    loai: "Bo cổ",
    chuyen_mon: "Dệt bo cổ, bo tay polo",
    sdt: "0909123456",
  },
  {
    ma_ncc: "NCC-BO-02",
    ten_ncc: "Xưởng Bo Thành Công",
    loai: "Phụ liệu",
    chuyen_mon: "Bo cổ sọc",
    sdt: "0911222333",
  },
];

function makeSampleMau(overrides: Partial<LenhCat["dsMau"][number]>): LenhCat["dsMau"][number] {
  return {
    ten: "Trắng",
    maSKU: "TRANG",
    maVai: "VAI-01",
    dinhMuc: 0.25,
    ghiChu: "",
    img: "",
    slDuKien: 300,
    phanBoSize: [],
    ...overrides,
  };
}

function makeSampleLenhCat(overrides: Partial<LenhCat>): LenhCat {
  return {
    id: "LC-2027-0001",
    maSP: "POLO-01",
    tenSP: "ÁO TRỤ PHỐI",
    loaiSP: "AoTru",
    trangThai: "Nhap",
    ngayTao: "2027-01-02",
    tongSL: 300,
    dsMau: [makeSampleMau({ ten: "Trắng", maSKU: "TRANG", slDuKien: 300, boCoTheoMau: "ao" })],
    dsPhuLieu: [],
    phanCong: [],
    ...overrides,
  } as LenhCat;
}

test("buildBoOrderTargetFromLenhCats gộp nhiều lệnh cắt (Áo trụ + Bộ tròn phối cổ)", () => {
  const lcTru = makeSampleLenhCat({
    id: "LC-2027-0010",
    loaiSP: "AoTru",
    tongSL: 300,
    dsMau: [makeSampleMau({ ten: "Trắng", maSKU: "TRANG", slDuKien: 300, boCoTheoMau: "ao" })],
  });

  const lcTronPhuSoc = makeSampleLenhCat({
    id: "LC-2027-0011",
    maSP: "TINA-27",
    tenSP: "BỘ TRÒN PHỐI TAY-CỔ",
    loaiSP: "BoCoTron",
    tongSL: 500,
    dsMau: [
      makeSampleMau({ ten: "Trắng", maSKU: "TRANG", slDuKien: 200, boCoTheoMau: "ao" }),
      makeSampleMau({
        ten: "Cỏ úa 044",
        maSKU: "CO-UA",
        slDuKien: 300,
        boCoTheoMau: "boSoc",
        boCoSoc: {
          coSoc: true,
          kieuBo: "Bo cổ sọc",
          soSoc: "1 sọc",
          mauNen: "BÒ 068",
          mauSoc: "CÀ PHÊ 03",
        },
      }),
    ],
  });

  const lcQuanOnly = makeSampleLenhCat({
    id: "LC-2027-0012",
    loaiSP: "Quan",
    dsMau: [makeSampleMau({ ten: "Đen", maSKU: "DEN", slDuKien: 150 })],
  });

  const result = buildBoOrderTargetFromLenhCats({
    selectedOrders: [lcTru, lcTronPhuSoc, lcQuanOnly],
    khoVaiList: [] as KhoVai[],
    khoPhuLieuList: SAMPLE_KHO_PHU_LIEU,
    nhaCungCapList: SAMPLE_NCCS,
    openPhieuDatList: [],
  });

  assert.deepEqual(result.lenhCatIds, ["LC-2027-0010", "LC-2027-0011"]);
  assert.deepEqual(result.skippedOrderIds, ["LC-2027-0012"]);
  assert.equal(result.lines.length, 2);

  const boTrang = result.lines.find((l) => l.sku === "BO-01");
  assert.ok(boTrang, "Phải có BO-01 Trắng được gộp từ 2 lệnh");
  assert.equal(boTrang.canDung, 500, "300 + 200 phải cộng dồn thành 500 bộ");

  const boSoc = result.lines.find((l) => l.tenVT.includes("BÒ 068"));
  assert.ok(boSoc, "Phải bóc được dòng Bo Cổ Sọc từ lệnh Bộ Tròn");
  assert.equal(boSoc.canDung, 300);

  assert.equal(result.lenhCatBreakdowns.length, 3);
});

test("consolidatePhieuDatNccOrders tự động cộng dồn số lượng theo SKU và Bo sọc trùng nhau", () => {
  const po1: PhieuDatNccPhuLieu = {
    id: "po-1",
    maPhieu: "PDN-20270102-01",
    ngayDat: "2027-01-02",
    ngayGiao: "2027-01-10",
    nguoiTao: "Cường",
    maKhachHang: "",
    maNcc: "NCC-BO-01",
    maVatTu: "BO-03",
    tenVatTu: "Bo cổ trơn Đen",
    mauSac: "Đen",
    quyCach: "Bo cổ",
    donVi: "bộ",
    soLuong: 300,
    donGiaMua: 6500,
    donGiaBan: 0,
    phiVanChuyen: 0,
    chiPhiKhac: 0,
    thueVat: 0,
    giaoThangKhach: false,
    diaChiGiao: "Kho MIMIN",
    ghiChu: "",
    hinhAnh: [],
    items: [
      {
        id: "it-1",
        maVatTu: "BO-03",
        tenVatTu: "Bo cổ trơn Đen",
        mauSac: "Đen",
        quyCach: "Bo cổ",
        donVi: "bộ",
        soLuong: 300,
        donGiaMua: 6500,
        donGiaBan: 0,
        hinhAnh: "",
      },
      {
        id: "it-2",
        maVatTu: "",
        tenVatTu: "Bo cổ 1 sọc - Nền BÒ 068 · Sọc CÀ PHÊ 03",
        mauSac: "Nền BÒ 068 · Sọc CÀ PHÊ 03",
        quyCach: "Bo cổ",
        donVi: "bộ",
        soLuong: 120,
        donGiaMua: 7500,
        donGiaBan: 0,
        hinhAnh: "",
      },
    ],
    trangThai: "Đã gửi NCC",
    createdAt: "2027-01-02T08:00:00.000Z",
    lenhCatId: "LC-2027-0010",
    lenhCatIds: ["LC-2027-0010"],
  };

  const po2: PhieuDatNccPhuLieu = {
    id: "po-2",
    maPhieu: "PDN-20270102-02",
    ngayDat: "2027-01-02",
    ngayGiao: "2027-01-07",
    nguoiTao: "Cường",
    maKhachHang: "",
    maNcc: "NCC-BO-02",
    maVatTu: "BO-03",
    tenVatTu: "Bo cổ trơn Đen",
    mauSac: "Đen",
    quyCach: "Bo cổ",
    donVi: "bộ",
    soLuong: 250,
    donGiaMua: 6500,
    donGiaBan: 0,
    phiVanChuyen: 0,
    chiPhiKhac: 0,
    thueVat: 0,
    giaoThangKhach: false,
    diaChiGiao: "Kho MIMIN",
    ghiChu: "",
    hinhAnh: [],
    items: [
      {
        id: "it-3",
        maVatTu: "BO-03",
        tenVatTu: "Bo cổ trơn Đen",
        mauSac: "Đen",
        quyCach: "Bo cổ",
        donVi: "bộ",
        soLuong: 250,
        donGiaMua: 6500,
        donGiaBan: 0,
        hinhAnh: "",
      },
      {
        id: "it-4",
        maVatTu: "",
        tenVatTu: "Bo cổ 1 sọc - Nền BÒ 068 · Sọc CÀ PHÊ 03",
        mauSac: "Nền BÒ 068 · Sọc CÀ PHÊ 03",
        quyCach: "Bo cổ",
        donVi: "bộ",
        soLuong: 180,
        donGiaMua: 7500,
        donGiaBan: 0,
        hinhAnh: "",
      },
    ],
    trangThai: "Đã gửi NCC",
    createdAt: "2027-01-02T09:00:00.000Z",
    lenhCatId: "LC-2027-0011",
    lenhCatIds: ["LC-2027-0011"],
  };

  const consolidated = consolidatePhieuDatNccOrders({
    selectedOrders: [po1, po2],
    nowIso: "2027-01-02T11:30:00.000Z",
  });

  assert.equal(consolidated.sourceOrderIds.length, 2);
  assert.equal(consolidated.hasMultipleSuppliers, true);
  assert.deepEqual(consolidated.distinctSuppliers, ["NCC-BO-01", "NCC-BO-02"]);
  assert.equal(consolidated.mergedOrder.ngayGiao, "2027-01-07", "Ưu tiên hạn giao sớm nhất");
  assert.equal(consolidated.accumulatedLines.length, 2);

  const boDen = consolidated.accumulatedLines.find((l) => l.maVatTu === "BO-03");
  assert.ok(boDen);
  assert.equal(boDen.soLuong, 550, "300 + 250 = 550 bộ BO-03");
  assert.equal(boDen.contributors.length, 2);

  const boSoc = consolidated.accumulatedLines.find((l) => !l.maVatTu);
  assert.ok(boSoc);
  assert.equal(boSoc.soLuong, 300, "120 + 180 = 300 bộ Bo sọc");

  assert.equal(consolidated.totalQuantity, 850);
  assert.deepEqual(consolidated.mergedOrder.lenhCatIds, ["LC-2027-0010", "LC-2027-0011"]);
  assert.equal(consolidated.mergedOrder.lenhCatBreakdowns?.length, 4);
});

test("buildBoOrderTargetFromLenhCats ưu tiên Bo cổ sọc từ dsMau dù dsPhuLieu còn lưu nhầm BO trơn (case LC-2026-0432 TRANG-20)", () => {
  const makeTrang20Order = (omitMauIdx: boolean) =>
    makeSampleLenhCat({
      id: "LC-2026-0432",
      maSP: "TRANG-20",
      tenSP: "ÁO TRỤ KẺ SỌC",
      loaiSP: "AoTru",
      tongSL: 160,
      dsMau: [
        makeSampleMau({
          ten: "TRẮNG",
          maSKU: "TRANG",
          slDuKien: 80,
          boCoTheoMau: "boSoc",
          boCoSoc: {
            coSoc: true,
            kieuBo: "Bo cổ sọc",
            soSoc: "1 sọc",
            mauNen: "TRẮNG",
            mauSoc: "ĐEN CM",
          },
        }),
        makeSampleMau({
          ten: "ĐEN",
          maSKU: "DEN",
          slDuKien: 80,
          boCoTheoMau: "ao",
        }),
      ],
      dsPhuLieu: [
        {
          maPL: "BO-01",
          tenPL: "Bo cổ trơn Trắng",
          soLuong: 80,
          donGia: 6500,
          dvt: "bộ",
          apDungCho: "ao",
          ...(omitMauIdx ? {} : { mauIdx: 0 }),
        },
        {
          maPL: "BO-03",
          tenPL: "Bo cổ trơn Đen",
          soLuong: 80,
          donGia: 6500,
          dvt: "bộ",
          apDungCho: "ao",
          ...(omitMauIdx ? {} : { mauIdx: 1 }),
        },
      ],
    });

  for (const omitMauIdx of [false, true]) {
    const res = buildBoOrderTargetFromLenhCats({
      selectedOrders: [makeTrang20Order(omitMauIdx)],
      khoVaiList: [] as KhoVai[],
      khoPhuLieuList: SAMPLE_KHO_PHU_LIEU,
      nhaCungCapList: SAMPLE_NCCS,
      openPhieuDatList: [],
    });

    assert.equal(res.lines.length, 2, `omitMauIdx=${omitMauIdx}: phải ra đúng 2 dòng (1 Bo sọc + 1 Bo Đen trơn)`);
    assert.equal(res.lines.some((l) => l.sku === "BO-01"), false, "Không được hiển thị BO-01 Bo trơn cho màu đã chọn Bo sọc");
    const striped = res.lines.find((l) => l.tenVT.includes("1 sọc") && l.tenVT.includes("TRẮNG") && l.tenVT.includes("ĐEN CM"));
    assert.ok(striped, "Phải hiển thị đúng Bo cổ 1 sọc - Nền TRẮNG · Sọc ĐEN CM");
    assert.equal(striped.canDung, 80);
    const solidDen = res.lines.find((l) => l.sku === "BO-03");
    assert.ok(solidDen, "Màu Bo trơn khác (Đen BO-03) vẫn giữ nguyên");
    assert.equal(solidDen.canDung, 80);
  }
});
