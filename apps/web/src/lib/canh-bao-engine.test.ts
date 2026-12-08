import assert from "node:assert/strict";
import test from "node:test";
import type { Order } from "../components/order-detail/types";
import { filterAlertsByModulePermission, tinhTatCaCanhBao } from "./canh-bao-engine";

test("Cách A: tinhTatCaCanhBao excludes hidden (daAn=true) and prior-month cutting orders & phanCong", () => {
  const now = new Date(2026, 11, 8, 12, 0, 0); // 2026-12-08
  const lenhCat = [
    {
      id: "LC-2026-0338",
      tenSP: "Bộ Trụ Ẩn Cũ",
      ngayTao: "2026-10-01",
      hanHoanThanh: "2026-10-11",
      tongSL: 800,
      trangThai: "DangCat",
      daAn: true,
    },
    {
      id: "LC-2026-0374",
      tenSP: "Bộ Trụ Tháng 11",
      ngayTao: "2026-11-25",
      hanHoanThanh: "2026-11-30",
      tongSL: 400,
      trangThai: "DangCat",
      daAn: false,
    },
    {
      id: "LC-2026-0381",
      tenSP: "Bộ Tròn Tháng 12 Trễ",
      ngayTao: "2026-12-02",
      hanHoanThanh: "2026-12-04",
      tongSL: 600,
      trangThai: "DangCat",
      tongSLThucTe: 0,
      daAn: false,
    },
  ];

  const phanCong = [
    {
      id: "PC-OLD",
      lenhCatId: "LC-2026-0338",
      congDoan: "May áo",
      ngayGiao: "2026-10-02",
      ngayXongDuKien: "2026-10-10",
      soLuongGiao: 800,
      trangThai: "Đang làm",
      nguoiPhuTrach: { ten: "Xưởng cũ" },
    },
  ];

  const alerts = tinhTatCaCanhBao([], [], [], lenhCat, [], phanCong, { now, month: 12, year: 2026 });

  assert.equal(alerts.some((a) => a.id.includes("LC-2026-0338")), false);
  assert.equal(alerts.some((a) => a.id.includes("LC-2026-0374")), false);
  assert.equal(alerts.some((a) => a.id.includes("PC-OLD")), false);

  const overdueDec = alerts.find((a) => a.id === "lc-qua-han-LC-2026-0381");
  assert.ok(overdueDec);
  assert.equal(overdueDec.giaTri, 4); // 2026-12-08 - 2026-12-04
  assert.equal(overdueDec.module, "lenh-cat");

  const uncutDec = alerts.find((a) => a.id === "lc-chua-chot-cat-LC-2026-0381");
  assert.ok(uncutDec);
  assert.equal(uncutDec.module, "to-cat");
});

test("tinhTatCaCanhBao tracks real fabric/accessory stock, month orders, NCC limits, thu-chi, and permission filtering", () => {
  const now = new Date(2026, 11, 8, 12, 0, 0);
  const kho = [
    { sku: "V-DENNANO", ten: "Vải Đen Nano", sl: 0, donVi: "kg", tonThap: 100, loaiKho: "vai" as const },
    { sku: "V-TRANG003", ten: "Vải Trắng Ngà", sl: 35, donVi: "kg", tonThap: 80, loaiKho: "vai" as const },
    { sku: "NUT-01", ten: "Nút Đen", sl: 0, donVi: "cái", tonThap: 500, loaiKho: "phu-lieu" as const },
    { sku: "BO-02", ten: "Bo Trắng", sl: 120, donVi: "kg", tonThap: 200, loaiKho: "phu-lieu" as const },
  ];

  const orders: Order[] = [
    {
      id: "ord-dec-late",
      maDH: "DH-2026-12-01-001",
      ngayDat: "2026-12-01",
      ngayGiao: "2026-12-04",
      khachHang: "Chị Lan",
      sdt: "0909",
      thanhTien: 12_000_000,
      trangThai: "Đang SX",
      items: [],
      payments: [],
    },
    {
      id: "ord-nov-ignored",
      maDH: "DH-2026-11-10-001",
      ngayDat: "2026-11-10",
      ngayGiao: "2026-11-15",
      khachHang: "Khách T11",
      sdt: "0908",
      thanhTien: 10_000_000,
      trangThai: "Mới",
      items: [],
      payments: [],
    },
  ];

  const nccList = [
    { ma_ncc: "NCC-01", ten_ncc: "Dệt Tinh Mann", cong_no: 150_000_000, han_muc: 100_000_000 },
  ];

  const thuChiList = [
    {
      id: "TC-12-01",
      loai: "chi",
      soTien: 20_000_000,
      noiDung: "Thanh toán tiền vải",
      nguoiThucHien: "Anh Sang",
      ngay: "2026-12-05",
    },
    {
      id: "TC-11-01",
      loai: "chi",
      soTien: 50_000_000,
      noiDung: "Chi tháng 11",
      nguoiThucHien: "Anh Sang",
      ngay: "2026-11-20",
    },
  ];

  const alerts = tinhTatCaCanhBao([], kho, [], [], [], [], {
    now,
    month: 12,
    year: 2026,
    orders,
    nccList,
    thuChiList,
  });

  assert.ok(alerts.some((a) => a.id === "kho-phu-lieu-tong-hop" && a.module === "kho-phu-lieu" && a.mucDo === "cao"));
  assert.ok(alerts.some((a) => a.id === "kho-vai-V-DENNANO" && a.module === "kho-vai" && a.mucDo === "cao"));
  assert.ok(alerts.some((a) => a.id === "dh-tre-giao-DH-2026-12-01-001" && a.module === "don-hang" && a.giaTri === 4));
  assert.equal(alerts.some((a) => a.id.includes("DH-2026-11-10-001")), false);
  assert.ok(alerts.some((a) => a.id === "ncc-vuot-han-muc-NCC-01" && a.module === "nha-cung-cap"));
  assert.ok(alerts.some((a) => a.id.includes("TC-12-01") && a.module === "thu-chi"));
  assert.equal(alerts.some((a) => a.id.includes("TC-11-01")), false);

  // Ready for Step 2 (per-user/role filtering): warehouse user only sees warehouse alerts
  const warehouseOnly = filterAlertsByModulePermission(
    alerts,
    (mod) => mod === "kho-vai" || mod === "kho-phu-lieu"
  );
  assert.equal(warehouseOnly.length, 3); // 1 phụ liệu + 2 vải
  assert.equal(warehouseOnly.every((a) => a.module === "kho-vai" || a.module === "kho-phu-lieu"), true);
});
