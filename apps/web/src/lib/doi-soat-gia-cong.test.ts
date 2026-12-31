import test from "node:test";
import assert from "node:assert/strict";
import {
  buildMonthlyOutsourceReconciliation,
  buildPayrollPeriodInfo,
  canonicalizeWorkshop,
  resolveOrderThumbUrl,
  shiftPayrollMonth,
  type GiaCongAdjustmentItem,
} from "./doi-soat-gia-cong";
import {
  buildWorkshopPayrollPrintHtml,
  formatPhoneVN,
  numberToVietnameseWords,
} from "./doi-soat-gia-cong-export";
import { DOI_TAC_GIA_CONG } from "./doi-tac-gia-cong";
import type { LenhCat } from "./data/lenh-cat-store";
import type { KiemDemRecord } from "./kiem-dem-gia-cong";

function makeOrder(partial: Partial<LenhCat> & Pick<LenhCat, "id" | "maSP" | "loaiSP" | "trangThai" | "ngayTao" | "phanCong">): LenhCat {
  return {
    loaiLenh: "SanXuat",
    tenSP: partial.maSP,
    tongSL: 400,
    hanHoanThanh: partial.ngayTao,
    tiLeSize: "1:2:2:1",
    dsMau: [],
    dsPhuLieu: [],
    chiPhiCoDinh: {},
    phuTrachCat: "NV01",
    phienBanDinhMuc: 1,
    ...partial,
  } as LenhCat;
}

function makeStage(partial: Record<string, unknown>) {
  return {
    id: "may_ao",
    tenCongDoan: "May áo",
    donGia: 9000,
    soLuong: 400,
    thanhTien: 0, // mô phỏng dữ liệu thật hay lưu thanhTien = 0
    daThanhToan: 0,
    conLai: 0,
    trangThaiTT: "chua_thanh_toan",
    loaiNguoi: "xuong_ngoai",
    nguoiMa: "GC-TRON-001",
    nguoiTen: "Xưởng may tròn anh Trai",
    ...partial,
  } as any;
}

test("buildPayrollPeriodInfo & shiftPayrollMonth tính đúng ngày cuối tháng và ngày phát lương ngày 10 tháng sau", () => {
  const dec = buildPayrollPeriodInfo("2026-12");
  assert.equal(dec.tuNgay, "2026-12-01");
  assert.equal(dec.denNgay, "2026-12-31");
  assert.equal(dec.ngayPhatLuong, "2027-01-10");
  assert.equal(dec.ngayPhatLuongLabel, "10/01/2027");
  assert.equal(dec.lastDayOfMonth, 31);

  const feb = buildPayrollPeriodInfo("2026-02");
  assert.equal(feb.denNgay, "2026-02-28");
  assert.equal(feb.ngayPhatLuong, "2026-03-10");

  assert.equal(shiftPayrollMonth("2026-12", 1), "2027-01");
  assert.equal(shiftPayrollMonth("2027-01", -1), "2026-12");
});

test("canonicalizeWorkshop gộp chuẩn mã cũ, sửa xung đột mã/tên (Bảo Ngân vs Trung Nha Trang) và giữ xưởng mới", () => {
  const dung1 = canonicalizeWorkshop("GC-MAYQUAN-01", "Xưởng may quần chị Dung", DOI_TAC_GIA_CONG);
  const dung2 = canonicalizeWorkshop("XUONG-MAY-QUAN-DUNG", "Xưởng may quần chị Dung", DOI_TAC_GIA_CONG);
  const dung3 = canonicalizeWorkshop("GC-QUAN-001", "NGUYỄN THỊ NGỌC DUNG", DOI_TAC_GIA_CONG);
  assert.equal(dung1.maXuong, "GC-QUAN-001");
  assert.equal(dung2.maXuong, "GC-QUAN-001");
  assert.equal(dung3.maXuong, "GC-QUAN-001");

  // Xung đột trên LC-2026-0001: nguoiMa=GC-IN-007 nhưng tên là Bảo Ngân -> phải về GC-IN-001
  const baoNgan = canonicalizeWorkshop("GC-IN-007", "Xưởng in/thêu Bảo Ngân", DOI_TAC_GIA_CONG);
  assert.equal(baoNgan.maXuong, "GC-IN-001");

  const trung = canonicalizeWorkshop("GC-IN-007", "Xưởng in anh Trung Nha Trang", DOI_TAC_GIA_CONG);
  assert.equal(trung.maXuong, "GC-IN-007");

  const custom = canonicalizeWorkshop("GC-2658", "Xưởng may quần Tâm Đoàn", DOI_TAC_GIA_CONG);
  assert.equal(custom.maXuong, "GC-2658");
  assert.equal(custom.isCustomWorkshop, true);
});

test("buildMonthlyOutsourceReconciliation tính đúng công nợ đóng gói nhập kho, tách đơn đang làm, trừ tạm ứng và cảnh báo thiếu giá", () => {
  const orders: LenhCat[] = [
    // 1. Lệnh đã HoanThanh, dong_goi ngày 14/12/2026, thanhTien=0 -> PHẢI tính donGia * soLuong
    makeOrder({
      id: "LC-2026-0389",
      maSP: "TINA-13",
      loaiSP: "BoCoTron",
      trangThai: "HoanThanh",
      ngayTao: "2026-12-07",
      tongSL: 750,
      tongSLThucTe: 750,
      phanCong: [
        makeStage({ id: "cat", tenCongDoan: "Cắt bộ", loaiNguoi: "noi_bo", nguoiMa: "XUONG_NHA", nguoiTen: "Xưởng nhà", donGia: 2300, soLuongHoanThanh: 750 }),
        makeStage({ id: "in_theu", tenCongDoan: "Thêu", nguoiMa: "GC-IN-002", nguoiTen: "Xưởng thêu chị Hạnh", donGia: 2000, soLuongDatCuoi: 750, ngayHoanThanh: "2026-12-14" }),
        makeStage({ id: "may_ao", tenCongDoan: "May áo", nguoiMa: "GC-TRON-006", nguoiTen: "Xưởng may tròn cô Liên", donGia: 9000, soLuongDatCuoi: 750, ngayHoanThanh: "2026-12-14" }),
        makeStage({ id: "may_quan", tenCongDoan: "May quần", nguoiMa: "GC-QUAN-001", nguoiTen: "NGUYỄN THỊ NGỌC DUNG", donGia: 11000, soLuongDatCuoi: 750, ngayHoanThanh: "2026-12-14" }),
        makeStage({ id: "dong_goi", tenCongDoan: "Đóng gói", loaiNguoi: "noi_bo", nguoiMa: "TO_DONG_GOI", nguoiTen: "Tổ Đóng Gói", trangThaiCD: "hoan_thanh", soLuongHoanThanh: 750, ngayHoanThanh: "2026-12-14" }),
      ],
    }),
    // 2. Lệnh DangCat nhưng dong_goi & nhap_kho đã hoan_thanh (mẫu LC-2026-0391) -> PHẢI được chốt lương
    makeOrder({
      id: "LC-2026-0391",
      maSP: "TINA-16",
      loaiSP: "BoCoTron",
      trangThai: "DangCat",
      ngayTao: "2026-12-09",
      tongSL: 750,
      tongSLThucTe: 750,
      phanCong: [
        makeStage({ id: "may_quan", tenCongDoan: "May quần", nguoiMa: "GC-MAYQUAN-01", nguoiTen: "Xưởng may quần chị Dung", donGia: 10000, soLuongHoanThanh: 750 }),
        makeStage({ id: "dong_goi", tenCongDoan: "Đóng gói", loaiNguoi: "noi_bo", nguoiMa: "TO_DONG_GOI", nguoiTen: "Tổ Đóng Gói", trangThaiCD: "hoan_thanh", soLuongHoanThanh: 750, ngayHoanThanh: "2026-12-14" }),
        makeStage({ id: "nhap_kho", tenCongDoan: "Nhập kho", loaiNguoi: "noi_bo", nguoiMa: "KHO_THANH_PHAM", nguoiTen: "Kho thành phẩm", trangThaiCD: "hoan_thanh", ngayHoanThanh: "2026-12-14" }),
      ],
    }),
    // 3. Lệnh DangCat CHƯA đóng gói nhập kho -> đếm vào tổng mã lệnh nhưng KHÔNG cộng vào tiền chốt kỳ
    makeOrder({
      id: "LC-2026-0413",
      maSP: "TPJ-351",
      loaiSP: "BoCoTron",
      trangThai: "DangCat",
      ngayTao: "2026-12-20",
      tongSL: 400,
      phanCong: [
        makeStage({ id: "may_quan", tenCongDoan: "May quần", nguoiMa: "GC-QUAN-001", nguoiTen: "Xưởng may quần chị Dung", donGia: 11000 }),
        makeStage({ id: "dong_goi", tenCongDoan: "Đóng gói", loaiNguoi: "noi_bo", nguoiMa: "TO_DONG_GOI", nguoiTen: "Tổ Đóng Gói" }),
      ],
    }),
    // 4. Lệnh tạo tháng 11 nhưng đóng gói nhập kho tháng 12 -> tính vào kỳ 12 khi createdMonthOnly=false, loại khi createdMonthOnly=true
    makeOrder({
      id: "LC-2026-0300",
      maSP: "M300",
      loaiSP: "AoTru",
      trangThai: "HoanThanh",
      ngayTao: "2026-11-20",
      tongSL: 500,
      tongSLThucTe: 500,
      phanCong: [
        makeStage({ id: "may_ao", tenCongDoan: "May áo", nguoiMa: "GC-TRU-008", nguoiTen: "GC chị Vân cổ tròn trụ", donGia: 0, soLuongHoanThanh: 500 }),
        makeStage({ id: "dong_goi", tenCongDoan: "Đóng gói", loaiNguoi: "noi_bo", nguoiMa: "TO_DONG_GOI", nguoiTen: "Tổ Đóng Gói", trangThaiCD: "hoan_thanh", soLuongHoanThanh: 500, ngayHoanThanh: "2026-12-10" }),
      ],
    }),
    // 5. Lệnh đóng gói ở tháng 11 -> KHÔNG tính vào kỳ 12
    makeOrder({
      id: "LC-2026-0200",
      maSP: "M200",
      loaiSP: "AoCoTron",
      trangThai: "HoanThanh",
      ngayTao: "2026-11-01",
      tongSL: 300,
      phanCong: [
        makeStage({ id: "may_ao", tenCongDoan: "May áo", nguoiMa: "GC-TRON-001", nguoiTen: "Xưởng may tròn anh Trai", donGia: 9000, soLuongHoanThanh: 300, ngayHoanThanh: "2026-11-25" }),
        makeStage({ id: "dong_goi", tenCongDoan: "Đóng gói", loaiNguoi: "noi_bo", nguoiMa: "TO_DONG_GOI", nguoiTen: "Tổ Đóng Gói", trangThaiCD: "hoan_thanh", soLuongHoanThanh: 300, ngayHoanThanh: "2026-11-26" }),
      ],
    }),
    // 6. Lệnh Nháp & lệnh bị ẩn -> LOẠI HOÀN TOÀN
    makeOrder({
      id: "LC-2026-0422",
      maSP: "TRANG-10",
      loaiSP: "AoCoTron",
      trangThai: "Nhap",
      ngayTao: "2026-12-21",
      phanCong: [
        makeStage({ id: "may_ao", tenCongDoan: "May áo", nguoiMa: "GC-QUAN-001", nguoiTen: "Xưởng may quần chị Dung", donGia: 9000 }),
      ],
    }),
    makeOrder({
      id: "LC-2026-0423",
      maSP: "HIDDEN",
      loaiSP: "AoCoTron",
      trangThai: "HoanThanh",
      daAn: true,
      ngayTao: "2026-12-10",
      phanCong: [
        makeStage({ id: "may_ao", tenCongDoan: "May áo", nguoiMa: "GC-QUAN-001", nguoiTen: "Xưởng may quần chị Dung", donGia: 9000, soLuongHoanThanh: 100 }),
      ],
    }),
  ];

  // Kiểm đếm thực tế ghi đè SL đạt cho LC-2026-0389 may_quan (740 thay vì 750)
  const kiemDemRecords: KiemDemRecord[] = [
    {
      id: "KD-1",
      lenhCatId: "LC-2026-0389",
      maSP: "TINA-13",
      tenSP: "TINA-13",
      loaiSP: "BoCoTron",
      congDoan: "may_quan",
      maXuong: "GC-QUAN-001",
      tenXuong: "Xưởng may quần chị Dung",
      ngayGiaoThucTe: "2026-12-15T10:00:00",
      kyDoiSoat: "2026-12",
      slDat: 740,
      slLoi: 10,
      chotHoanTat: true,
      lyDoChot: "",
      nguoiGiao: "Dung",
      maNvNhan: "NV01",
      tenNvNhan: "Kim Chi",
      hinhAnhUrls: [],
      chuKyNguoiGiaoUrl: "",
      chuKyNguoiNhanUrl: "",
      ghiChu: "",
      trangThai: "hop_le",
      createdAt: "2026-12-15T10:00:00",
      updatedAt: "2026-12-15T10:00:00",
    },
  ];

  const thuChiList = [
    {
      id: "TC-20261212-001",
      loai: "chi" as const,
      danhMuc: "tam_ung",
      soTien: 5000000,
      ngay: "2026-12-12",
      nguoiNhan: "GC-QUAN-001 - Xưởng may quần chị Dung",
      noiDung: "Tạm ứng may quần tháng 12",
      loaiTamUng: "gia_cong" as const,
    },
    {
      id: "TC-20261112-001",
      loai: "chi" as const,
      danhMuc: "tam_ung",
      soTien: 2000000,
      ngay: "2026-11-12",
      nguoiNhan: "GC-QUAN-001 - Xưởng may quần chị Dung",
      noiDung: "Tạm ứng tháng 11 (không trừ kỳ 12)",
      loaiTamUng: "gia_cong" as const,
    },
  ];

  const res = buildMonthlyOutsourceReconciliation({
    ky: "2026-12",
    orders,
    partners: DOI_TAC_GIA_CONG,
    kiemDemRecords,
    thuChiList,
    createdMonthOnly: false,
  });

  const dung = res.workshops.find((w) => w.maXuong === "GC-QUAN-001");
  assert.ok(dung, "Phải có xưởng chị Dung (GC-QUAN-001)");
  assert.equal(dung.tongMaLenhTrongThang, 3); // 0389, 0391 (đã chốt) + 0413 (đang làm); loại 0422 & 0423
  assert.equal(dung.soMaLenhDaChot, 2);
  assert.equal(dung.soMaLenhChuaChot, 1);
  // 0389: 740 (từ kiểm đếm) * 11,000 = 8,140,000
  // 0391: 750 * 10,000 = 7,500,000
  assert.equal(dung.tongTienChot, 15_640_000);
  assert.equal(dung.tongTienDuKienChuaChot, 4_400_000); // 400 * 11,000
  assert.equal(dung.daTamUngTrongKy, 5_000_000); // chỉ trừ tạm ứng tháng 12
  assert.equal(dung.conPhaiTraNgay10, 10_640_000);

  // Kiểm tra xưởng chị Vân (LC-2026-0300) bị đánh dấu thiếu đơn giá (= 0)
  const van = res.workshops.find((w) => w.maXuong === "GC-TRU-008");
  assert.ok(van);
  assert.equal(van.soMaLenhDaChot, 1);
  assert.equal(van.soDongThieuDonGia, 1);
  assert.equal(van.linesDaChot[0].thieuDonGia, true);

  // Kiểm tra anh Trai (LC-2026-0200 đóng gói tháng 11) không lọt vào kỳ tháng 12
  const trai = res.workshops.find((w) => w.maXuong === "GC-TRON-001");
  assert.equal(trai?.tongMaLenhTrongThang, 0);

  // Chế độ "Chỉ lệnh tạo trong tháng": loại LC-2026-0300 (tạo tháng 11)
  const resCreatedOnly = buildMonthlyOutsourceReconciliation({
    ky: "2026-12",
    orders,
    partners: DOI_TAC_GIA_CONG,
    kiemDemRecords,
    thuChiList,
    createdMonthOnly: true,
  });
  const vanCreatedOnly = resCreatedOnly.workshops.find((w) => w.maXuong === "GC-TRU-008");
  assert.equal(vanCreatedOnly?.soMaLenhDaChot, 0);
});

test("formatPhoneVN, numberToVietnameseWords và buildWorkshopPayrollPrintHtml chuẩn A4 đầy đủ thông tin công ty", () => {
  assert.equal(formatPhoneVN("383373415"), "0383373415");
  assert.equal(formatPhoneVN("0909802852"), "0909802852");
  assert.equal(formatPhoneVN(""), "");

  assert.equal(numberToVietnameseWords(0), "Không đồng");
  assert.equal(
    numberToVietnameseWords(36639000),
    "Ba mươi sáu triệu sáu trăm ba mươi chín nghìn đồng"
  );
  assert.equal(
    numberToVietnameseWords(168794000),
    "Một trăm sáu mươi tám triệu bảy trăm chín mươi bốn nghìn đồng"
  );
  assert.equal(
    numberToVietnameseWords(1005000),
    "Một triệu không trăm lẻ năm nghìn đồng"
  );

  const period = buildPayrollPeriodInfo("2026-12");
  const rec = buildMonthlyOutsourceReconciliation({
    ky: "2026-12",
    orders: [
      makeOrder({
        id: "LC-2026-0389",
        maSP: "TINA-13",
        loaiSP: "BoCoTron",
        trangThai: "HoanThanh",
        ngayTao: "2026-12-07",
        tongSL: 750,
        tongSLThucTe: 750,
        phanCong: [
          makeStage({
            id: "may_quan",
            tenCongDoan: "May quần",
            nguoiMa: "GC-QUAN-001",
            nguoiTen: "NGUYỄN THỊ NGỌC DUNG",
            donGia: 11000,
            soLuongDatCuoi: 750,
            ngayHoanThanh: "2026-12-14",
          }),
          makeStage({
            id: "dong_goi",
            tenCongDoan: "Đóng gói",
            loaiNguoi: "noi_bo",
            nguoiMa: "TO_DONG_GOI",
            nguoiTen: "Tổ Đóng Gói",
            trangThaiCD: "hoan_thanh",
            soLuongHoanThanh: 750,
            ngayHoanThanh: "2026-12-14",
          }),
        ],
      }),
    ],
    partners: DOI_TAC_GIA_CONG,
  });

  const dung = rec.workshops.find((w) => w.maXuong === "GC-QUAN-001");
  assert.ok(dung);
  const html = buildWorkshopPayrollPrintHtml(dung, period, {
    origin: "https://mimin.vn",
    printedAtLabel: "21/12/2026 16:30",
  });

  assert.ok(html.includes("CÔNG TY TNHH DỆT MAY GIÀU SANG"));
  assert.ok(html.includes("0318507560"));
  assert.ok(html.includes("13/4E2, ấp 3, Đường Xuân Thới Sơn 19"));
  assert.ok(html.includes("0774480916"));
  assert.ok(html.includes("size: A4 portrait"));
  assert.ok(html.includes("min-height: 277mm"));
  assert.ok(html.includes('<base href="https://mimin.vn/" />'));
  assert.ok(html.includes("HỒ MINH SANG"));
  assert.ok(html.includes("Tám triệu hai trăm năm mươi nghìn đồng"));
});

test("resolveOrderThumbUrl & buildMonthlyOutsourceReconciliation trích xuất đúng ảnh SP, bỏ PDF /phieu-cat/, thương hiệu, khách hàng và danh sách màu", () => {
  // Ưu tiên hinhAnh hợp lệ
  assert.equal(
    resolveOrderThumbUrl({
      maSP: "TPJ-337",
      hinhAnh: "https://cdn.example.com/tpj-337.jpg",
      hinhMauInTheu: "https://cdn.example.com/print.png",
      dsMau: [{ ten: "Đen", img: "https://cdn.example.com/mau-den.jpg" } as any],
    }),
    "https://cdn.example.com/tpj-337.jpg"
  );

  // Bỏ qua /phieu-cat/ (PDF sơ đồ) -> lấy từ dsMau[].img hợp lệ
  assert.equal(
    resolveOrderThumbUrl({
      maSP: "TPJ-338",
      hinhAnh: "/phieu-cat/so-do-tpj-338.pdf",
      dsMau: [
        { ten: "Đen", img: "/phieu-cat/mau-den.pdf" } as any,
        { ten: "Trắng", img: "https://cdn.example.com/mau-trang.jpg" } as any,
      ],
    }),
    "https://cdn.example.com/mau-trang.jpg"
  );

  // Không có ảnh hinhAnh / dsMau -> lấy hinhMauInTheu
  assert.equal(
    resolveOrderThumbUrl({
      maSP: "TPJ-339",
      hinhAnh: "",
      hinhMauInTheu: "https://cdn.example.com/in-theu.png",
      dsMau: [],
    }),
    "https://cdn.example.com/in-theu.png"
  );

  // Không có ảnh nào -> fallback /product-models/${maSP}.png
  assert.equal(
    resolveOrderThumbUrl({
      maSP: "tpj-340 ",
      hinhAnh: "/phieu-cat/only-pdf.pdf",
      dsMau: [],
    }),
    "/product-models/TPJ-340.png"
  );

  // Kiểm tra populate trên GiaCongOrderLineItem (dùng brandScope: "all" vì lệnh test là ManPJ)
  const rec = buildMonthlyOutsourceReconciliation({
    ky: "2026-12",
    brandScope: "all",
    orders: [
      makeOrder({
        id: "LC-2026-0500",
        maSP: "TINA-20",
        tenSP: "Bộ cổ tròn Tina 20",
        loaiSP: "BoCoTron",
        thuongHieu: "ManPJ",
        khachHang: "Chị Tina",
        hinhAnh: "/phieu-cat/tina-20.pdf",
        dsMau: [
          { ten: "Đen", img: "https://cdn.example.com/tina20-den.jpg" } as any,
          { ten: "Trắng", img: "https://cdn.example.com/tina20-trang.jpg" } as any,
          { ten: "đen", img: "" } as any, // trùng khác hoa/thường -> loại bỏ
        ],
        trangThai: "HoanThanh",
        ngayTao: "2026-12-08",
        tongSL: 500,
        phanCong: [
          makeStage({
            id: "may_quan",
            tenCongDoan: "May quần",
            nguoiMa: "GC-QUAN-001",
            nguoiTen: "NGUYỄN THỊ NGỌC DUNG",
            donGia: 11000,
            soLuongDatCuoi: 500,
            ngayHoanThanh: "2026-12-15",
          }),
          makeStage({
            id: "dong_goi",
            tenCongDoan: "Đóng gói",
            loaiNguoi: "noi_bo",
            nguoiMa: "TO_DONG_GOI",
            nguoiTen: "Tổ Đóng Gói",
            trangThaiCD: "hoan_thanh",
            soLuongHoanThanh: 500,
            ngayHoanThanh: "2026-12-15",
          }),
        ],
      }),
    ],
    partners: DOI_TAC_GIA_CONG,
  });

  const dung = rec.workshops.find((w) => w.maXuong === "GC-QUAN-001");
  assert.ok(dung);
  const line = dung.linesDaChot[0];
  assert.ok(line);
  assert.equal(line.hinhAnh, "https://cdn.example.com/tina20-den.jpg");
  assert.equal(line.thuongHieu, "ManPJ");
  assert.equal(line.khachHang, "Chị Tina");
  assert.deepEqual(line.dsMauNames, ["Đen", "Trắng"]);
});

test("tách riêng Man PJ khỏi tổng chi ngày 10 của Polomimin và tách đúng tạm ứng theo thương hiệu", () => {
  const orders: LenhCat[] = [
    makeOrder({
      id: "LC-POLO-01",
      maSP: "POLO-01",
      loaiSP: "AoTru",
      thuongHieu: "Polomimin",
      trangThai: "HoanThanh",
      ngayTao: "2026-12-02",
      tongSL: 500,
      tongSLThucTe: 500,
      phanCong: [
        makeStage({ id: "may_ao", tenCongDoan: "May áo", nguoiMa: "GC-TRU-001", nguoiTen: "NGUYỄN THỊ NGỌC LIỄU", donGia: 10000, soLuongDatCuoi: 500, ngayHoanThanh: "2026-12-12" }),
        makeStage({ id: "dong_goi", tenCongDoan: "Đóng gói", loaiNguoi: "noi_bo", nguoiMa: "TO_DONG_GOI", nguoiTen: "Tổ Đóng Gói", trangThaiCD: "hoan_thanh", soLuongHoanThanh: 500, ngayHoanThanh: "2026-12-12" }),
      ],
    }),
    makeOrder({
      id: "LC-MPJ-01",
      maSP: "MPJ-01",
      loaiSP: "AoTru",
      thuongHieu: "ManPJ",
      coCheManPJ: "tinh-ho-khong-chi",
      trangThai: "HoanThanh",
      ngayTao: "2026-12-03",
      tongSL: 300,
      tongSLThucTe: 300,
      phanCong: [
        makeStage({ id: "may_ao", tenCongDoan: "May áo", nguoiMa: "GC-TRU-001", nguoiTen: "NGUYỄN THỊ NGỌC LIỄU", donGia: 10000, soLuongDatCuoi: 300, ngayHoanThanh: "2026-12-15" }),
        makeStage({ id: "dong_goi", tenCongDoan: "Đóng gói", loaiNguoi: "noi_bo", nguoiMa: "TO_DONG_GOI", nguoiTen: "Tổ Đóng Gói", trangThaiCD: "hoan_thanh", soLuongHoanThanh: 300, ngayHoanThanh: "2026-12-15" }),
      ],
    }),
    makeOrder({
      id: "LC-MPJ-02",
      maSP: "MPJ-02",
      loaiSP: "AoTru",
      thuongHieu: "ManPJ",
      coCheManPJ: "chi-ho-thu-lai",
      trangThai: "HoanThanh",
      ngayTao: "2026-12-04",
      tongSL: 200,
      tongSLThucTe: 200,
      phanCong: [
        makeStage({ id: "may_ao", tenCongDoan: "May áo", nguoiMa: "GC-TRU-001", nguoiTen: "NGUYỄN THỊ NGỌC LIỄU", donGia: 10000, soLuongDatCuoi: 200, ngayHoanThanh: "2026-12-16" }),
        makeStage({ id: "dong_goi", tenCongDoan: "Đóng gói", loaiNguoi: "noi_bo", nguoiMa: "TO_DONG_GOI", nguoiTen: "Tổ Đóng Gói", trangThaiCD: "hoan_thanh", soLuongHoanThanh: 200, ngayHoanThanh: "2026-12-16" }),
      ],
    }),
  ];

  const thuChiList = [
    {
      id: "TC-POLO",
      loai: "chi" as const,
      danhMuc: "tam_ung",
      soTien: 1000000,
      ngay: "2026-12-10",
      loaiTamUng: "gia_cong" as const,
      maDoiTac: "GC-TRU-001",
      tenDoiTac: "NGUYỄN THỊ NGỌC LIỄU",
      maLenhCat: "LC-POLO-01",
      noiDung: "Tạm ứng Polo",
    },
    {
      id: "TC-MPJ",
      loai: "chi" as const,
      danhMuc: "tam_ung",
      soTien: 500000,
      ngay: "2026-12-11",
      loaiTamUng: "gia_cong" as const,
      maDoiTac: "GC-TRU-001",
      tenDoiTac: "NGUYỄN THỊ NGỌC LIỄU",
      maLenhCat: "LC-MPJ-02",
      noiDung: "Tạm ứng Man PJ",
    },
  ];

  // Mặc định: polomimin -> tuyệt đối KHÔNG cộng Man PJ
  const polo = buildMonthlyOutsourceReconciliation({
    ky: "2026-12",
    orders,
    partners: DOI_TAC_GIA_CONG,
    thuChiList,
  });
  assert.equal(polo.brandScope, "polomimin");
  assert.equal(polo.totals.tongTienChot, 5_000_000);
  assert.equal(polo.totals.tongDaTamUng, 1_000_000);
  assert.equal(polo.totals.tongConPhaiTraNgay10, 4_000_000);
  assert.equal(polo.manPjSummary.soMaLenhDaChot, 2);
  assert.equal(polo.manPjSummary.tongTienChot, 5_000_000);
  assert.equal(polo.manPjSummary.tongTienTuChi, 3_000_000);
  assert.equal(polo.manPjSummary.tongTienChiHo, 2_000_000);

  // Man PJ riêng
  const mpj = buildMonthlyOutsourceReconciliation({
    ky: "2026-12",
    brandScope: "manpj",
    orders,
    partners: DOI_TAC_GIA_CONG,
    thuChiList,
  });
  assert.equal(mpj.totals.tongTienChot, 5_000_000);
  assert.equal(mpj.totals.tongDaTamUng, 500_000);
  assert.equal(mpj.totals.tongConPhaiTraNgay10, 4_500_000);
  assert.equal(mpj.totals.tongConPhaiTraNgay10Polomimin, 0);

  // Tất cả 2 hãng: vẫn tách đúng tongConPhaiTraNgay10Polomimin = 4.000.000
  const all = buildMonthlyOutsourceReconciliation({
    ky: "2026-12",
    brandScope: "all",
    orders,
    partners: DOI_TAC_GIA_CONG,
    thuChiList,
  });
  assert.equal(all.totals.tongTienChot, 10_000_000);
  assert.equal(all.totals.tongTienChotPolomimin, 5_000_000);
  assert.equal(all.totals.tongTienChotManPJ, 5_000_000);
  assert.equal(all.totals.tongConPhaiTraNgay10Polomimin, 4_000_000);
});

test("bắt chính xác 5 cờ kiểm toán sai lệch, phát hiện phiếu chi khác nghi tạm ứng và tính đúng điều chỉnh (+/-) + in A4", () => {
  const orders: LenhCat[] = [
    makeOrder({
      id: "LC-AUDIT-01",
      maSP: "AU-01",
      loaiSP: "AoTru",
      trangThai: "HoanThanh",
      ngayTao: "2026-12-05",
      tongSL: 750,
      tongSLThucTe: 750,
      phanCong: [
        // Cắt 750, đóng gói 730, đơn giá bất thường 90.000 đ/áo, trùng 2 dòng may_ao
        makeStage({ id: "may_ao_1", tenCongDoan: "May áo", nguoiMa: "GC-TRU-001", nguoiTen: "NGUYỄN THỊ NGỌC LIỄU", donGia: 90000, soLuongDatCuoi: 0, soLuongHoanThanh: 0 }),
        makeStage({ id: "may_ao_2", tenCongDoan: "May áo", nguoiMa: "GC-TRU-001", nguoiTen: "NGUYỄN THỊ NGỌC LIỄU", donGia: 9000, soLuongDatCuoi: 0, soLuongHoanThanh: 0 }),
        makeStage({ id: "dong_goi", tenCongDoan: "Đóng gói", loaiNguoi: "noi_bo", nguoiMa: "TO_DONG_GOI", nguoiTen: "Tổ Đóng Gói", trangThaiCD: "hoan_thanh", soLuongHoanThanh: 730, ngayHoanThanh: "" }),
      ],
    }),
  ];

  // gán ngày cập nhật fallback trên lệnh
  (orders[0] as unknown as { updatedAt: string }).updatedAt = "2026-12-18T09:00:00Z";

  const thuChiList = [
    {
      id: "TC-KHAC-01",
      loai: "chi" as const,
      danhMuc: "khac",
      soTien: 2000000,
      ngay: "2026-12-14",
      nguoiNhan: "Chị Liễu",
      noiDung: "Ứng trước tiền may GC-TRU-001",
    },
  ];

  const adjustments: GiaCongAdjustmentItem[] = [
    {
      id: "ADJ-1",
      ky: "2026-12",
      maXuong: "GC-TRU-001",
      brandScope: "polomimin",
      loai: "cong",
      nhom: "cong_sua_thuong",
      soTien: 500000,
      lyDo: "Thưởng tiến độ gấp",
      ngay: "2026-12-20",
      createdAt: "2026-12-20T09:00:00Z",
    },
    {
      id: "ADJ-2",
      ky: "2026-12",
      maXuong: "GC-TRU-001",
      brandScope: "polomimin",
      loai: "tru",
      nhom: "den_loi",
      soTien: 1200000,
      lyDo: "Khấu trừ 10 áo rách vải",
      maLenhCat: "LC-AUDIT-01",
      ngay: "2026-12-20",
      createdAt: "2026-12-20T09:05:00Z",
    },
    // Khác kỳ -> phải bị bỏ qua
    {
      id: "ADJ-OLD",
      ky: "2026-11",
      maXuong: "GC-TRU-001",
      brandScope: "polomimin",
      loai: "tru",
      nhom: "khac",
      soTien: 9999999,
      lyDo: "Tháng 11",
      ngay: "2026-11-25",
      createdAt: "2026-11-25T09:00:00Z",
    },
  ];

  const customPartners = DOI_TAC_GIA_CONG.map((p) =>
    p.ma === "GC-TRU-001" ? { ...p, soTaiKhoan: "" } : p
  );

  const rec = buildMonthlyOutsourceReconciliation({
    ky: "2026-12",
    orders,
    partners: customPartners,
    thuChiList,
    adjustments,
  });

  const lieu = rec.workshops.find((w) => w.maXuong === "GC-TRU-001");
  assert.ok(lieu);
  assert.equal(lieu.thieuSTK, true);
  assert.equal(lieu.dsChiNghiTamUng.length, 1);
  assert.equal(lieu.dsChiNghiTamUng[0].id, "TC-KHAC-01");
  assert.equal(rec.auditSummary.suspectThuChiCount, 1);
  assert.equal(rec.auditSummary.missingBankWorkshopCount, 1);
  assert.equal(rec.auditSummary.priceIssueCount, 1); // 90.000 đ/áo bất thường
  assert.equal(rec.auditSummary.fallbackDateCount, 2); // cả 2 dòng dùng updatedAt
  assert.equal(rec.auditSummary.duplicateStageCount, 2); // 2 dòng may_ao trùng nhau
  assert.equal(rec.auditSummary.qtyMismatchCount, 2); // 730 != 750

  // Điều chỉnh net = +500.000 - 1.200.000 = -700.000
  assert.equal(lieu.tongCongThem, 500_000);
  assert.equal(lieu.tongKhauTru, 1_200_000);
  assert.equal(lieu.tongDieuChinhNet, -700_000);
  // 730 * (90.000 + 9.000) = 72.270.000 - 700.000 = 71.570.000
  assert.equal(lieu.tongTienChot, 72_270_000);
  assert.equal(lieu.conPhaiTraNgay10, 71_570_000);
  assert.equal(lieu.soDuChuyenKySau, 0);

  // Phiếu in A4 phải hiển thị mục Điều chỉnh công nợ & nhãn POLOMIMIN
  const html = buildWorkshopPayrollPrintHtml(lieu, rec.period, {
    origin: "https://mimin.vn",
    printedAtLabel: "21/12/2026 17:40",
    brandScope: "polomimin",
  });
  assert.ok(html.includes("POLOMIMIN"));
  assert.ok(html.includes("Điều chỉnh công nợ kỳ này"));
  assert.ok(html.includes("Thưởng tiến độ gấp"));
  assert.ok(html.includes("Khấu trừ 10 áo rách vải"));
  assert.ok(html.includes("71.570.000 đ"));
});

test("matchesPhraseBoundary không bắt nhầm 'Đồ ship anh Sang' thành xưởng 'anh Sản' và bỏ qua chi vận hành nội bộ", () => {
  const rec = buildMonthlyOutsourceReconciliation({
    ky: "2026-12",
    orders: [],
    partners: DOI_TAC_GIA_CONG,
    thuChiList: [
      {
        id: "TC-20261201-5095",
        loai: "chi",
        danhMuc: "khac",
        soTien: 90000,
        ngay: "2026-12-01",
        nguoiNhan: "",
        noiDung: "Đồ ship anh Sang",
      },
      {
        id: "TC-NOI-BO-AN-UONG",
        loai: "chi",
        danhMuc: "an_uong",
        soTien: 350000,
        ngay: "2026-12-05",
        nguoiNhan: "",
        noiDung: "Cơm trưa anh Long",
      },
      {
        id: "TC-EXPLICIT-GC",
        loai: "chi",
        danhMuc: "khac",
        soTien: 1500000,
        ngay: "2026-12-08",
        nguoiNhan: "GC-TRU-007",
        noiDung: "Chuyển tạm ứng xưởng GC-TRU-007",
      },
    ],
  });

  assert.equal(rec.auditSummary.suspectThuChiCount, 1);
  const san = rec.workshops.find((w) => w.maXuong === "GC-TRU-007");
  assert.ok(san);
  assert.deepEqual(san.dsChiNghiTamUng.map((x) => x.id), ["TC-EXPLICIT-GC"]);
  const longW = rec.workshops.find((w) => w.maXuong === "GC-ALL-01");
  assert.equal(longW?.dsChiNghiTamUng.length ?? 0, 0);
});

test("chế độ 'all' hiển thị đủ PING-05 (Man PJ) cho xưởng Thông & tách rõ tiền Polo vs Man PJ, đồng thời cảnh báo khi lọc Polo", () => {
  const orders: LenhCat[] = [
    makeOrder({
      id: "LC-2026-0383",
      maSP: "A LONG 05",
      loaiSP: "AoTru",
      thuongHieu: "Polomimin",
      trangThai: "HoanThanh",
      ngayTao: "2026-12-03",
      tongSL: 432,
      tongSLThucTe: 432,
      phanCong: [
        makeStage({ id: "may_ao", tenCongDoan: "May áo", nguoiMa: "GC-TRU-005", nguoiTen: "Xưởng may trụ anh Thông", donGia: 18000, soLuongDatCuoi: 432, ngayHoanThanh: "2026-12-09" }),
        makeStage({ id: "dong_goi", tenCongDoan: "Đóng gói", loaiNguoi: "noi_bo", nguoiMa: "TO_DONG_GOI", nguoiTen: "Tổ Đóng Gói", trangThaiCD: "hoan_thanh", soLuongHoanThanh: 432, ngayHoanThanh: "2026-12-09" }),
      ],
    }),
    makeOrder({
      id: "LC-2026-0387",
      maSP: "A LONG 01 HÀNG DẶT",
      loaiSP: "AoTru",
      thuongHieu: "Polomimin",
      trangThai: "HoanThanh",
      ngayTao: "2026-12-03",
      tongSL: 648,
      tongSLThucTe: 648,
      phanCong: [
        makeStage({ id: "may_ao", tenCongDoan: "May áo", nguoiMa: "GC-TRU-005", nguoiTen: "THÔNG THƯƠNG", donGia: 15000, soLuongDatCuoi: 648, ngayHoanThanh: "2026-12-09" }),
        makeStage({ id: "dong_goi", tenCongDoan: "Đóng gói", loaiNguoi: "noi_bo", nguoiMa: "TO_DONG_GOI", nguoiTen: "Tổ Đóng Gói", trangThaiCD: "hoan_thanh", soLuongHoanThanh: 648, ngayHoanThanh: "2026-12-09" }),
      ],
    }),
    makeOrder({
      id: "LC-2026-0403",
      maSP: "PING-05",
      loaiSP: "AoTru",
      thuongHieu: "ManPJ",
      coCheManPJ: "tinh-ho-khong-chi",
      trangThai: "HoanThanh",
      ngayTao: "2026-12-13",
      tongSL: 800,
      tongSLThucTe: 800,
      phanCong: [
        makeStage({ id: "may_ao", tenCongDoan: "May áo", nguoiMa: "GC-TRU-005", nguoiTen: "THÔNG THƯƠNG", donGia: 15000, soLuongDatCuoi: 800, ngayHoanThanh: "2026-12-29" }),
        makeStage({ id: "dong_goi", tenCongDoan: "Đóng gói", loaiNguoi: "noi_bo", nguoiMa: "TO_DONG_GOI", nguoiTen: "Tổ Đóng Gói", trangThaiCD: "hoan_thanh", soLuongHoanThanh: 800, ngayHoanThanh: "2026-12-29" }),
      ],
    }),
  ];

  const allRes = buildMonthlyOutsourceReconciliation({
    ky: "2026-12",
    brandScope: "all",
    orders,
    partners: DOI_TAC_GIA_CONG,
  });
  const thongAll = allRes.workshops.find((w) => w.maXuong === "GC-TRU-005");
  assert.ok(thongAll);
  assert.equal(thongAll.soMaLenhDaChot, 3);
  assert.equal(thongAll.tongSLDaChot, 1880);
  assert.equal(thongAll.tongTienChot, 29_496_000);
  assert.equal(thongAll.tongTienChotPolomimin, 17_496_000);
  assert.equal(thongAll.tongTienChotManPJ, 12_000_000);
  assert.equal(thongAll.soMaLenhDaChotPolomimin, 2);
  assert.equal(thongAll.soMaLenhDaChotManPJ, 1);
  assert.ok(thongAll.linesDaChot.some((l) => l.lenhCatId === "LC-2026-0403" && l.maSP === "PING-05"));

  const poloRes = buildMonthlyOutsourceReconciliation({
    ky: "2026-12",
    brandScope: "polomimin",
    orders,
    partners: DOI_TAC_GIA_CONG,
  });
  const thongPolo = poloRes.workshops.find((w) => w.maXuong === "GC-TRU-005");
  assert.ok(thongPolo);
  assert.equal(thongPolo.soMaLenhDaChot, 2);
  assert.equal(thongPolo.tongTienChot, 17_496_000);
  assert.equal(thongPolo.otherBrandSummary.manpj.soMaDaChot, 1);
  assert.equal(thongPolo.otherBrandSummary.manpj.tongTienChot, 12_000_000);
});
