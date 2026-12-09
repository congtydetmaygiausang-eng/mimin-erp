import test from "node:test";
import assert from "node:assert/strict";
import {
  buildNhaCungCapWritePayload,
  fromDBNhaCungCap,
  isSupplierDBRow,
  isUuidString,
  normalizeNccStatus,
} from "./nha-cung-cap-utils";

test("isUuidString distinguishes PostgreSQL UUIDs from ma_ncc codes", () => {
  assert.equal(isUuidString("89eaa716-4bc9-4c5c-adfe-16fb162789a8"), true);
  assert.equal(isUuidString("NCC-006"), false);
  assert.equal(isUuidString(""), false);
});

test("buildNhaCungCapWritePayload omits id so PostgreSQL UUID is never overwritten by ma_ncc", () => {
  const payload = buildNhaCungCapWritePayload(
    {
      id: "NCC-006",
      ma_ncc: "NCC-006",
      ten_ncc: "  Hộ kinh doanh Vũ Văn Hiệp  ",
      loai: "Bo cổ",
      nguoi_lh: "Vũ Văn Hiệp",
      sdt: "0901061725",
      email: "hiepvu@gmail.com",
      dia_chi: "Gò Vấp, TP.HCM",
      mst: "0312000111",
      ngan_hang: "Vietcombank",
      so_tai_khoan: "0071001234567",
      cong_no: 0,
      han_muc: 300000000,
      rating: 4.5,
      ghi_chu: "Bo cổ trơn các loại",
      trang_thai: "Đang hợp tác",
      danh_muc_chi_tiet: ["Bo cổ trơn"],
    },
    { existingStt: 106 }
  );

  assert.equal("id" in payload, false);
  assert.equal(payload.stt, 106);
  assert.equal(payload.ma_ncc, "NCC-006");
  assert.equal(payload.ten_ncc, "Hộ kinh doanh Vũ Văn Hiệp");
  assert.equal(payload.chuyen_mon, "Bo cổ");
  assert.equal(payload.ngan_hang, "Vietcombank");
  assert.equal(payload.so_tai_khoan, "0071001234567");
  assert.equal(payload.ma_so_thue, "0312000111");
  assert.equal(payload.trang_thai, "Đang hợp tác");

  const tombstone = buildNhaCungCapWritePayload(
    {
      id: "89eaa716-4bc9-4c5c-adfe-16fb162789a8",
      stt: 106,
      ma_ncc: "NCC-006",
      ten_ncc: "Hộ kinh doanh Vũ Văn Hiệp",
      loai: "Bo cổ",
      cong_no: 0,
    },
    { forceStatus: "da_xoa" }
  );
  assert.equal(tombstone.trang_thai, "da_xoa");
  assert.equal(tombstone.stt, 106);
});

test("fromDBNhaCungCap preserves UUID id, stt, direct bank columns, and note fallback", () => {
  const mapped = fromDBNhaCungCap({
    id: "89eaa716-4bc9-4c5c-adfe-16fb162789a8",
    stt: 106,
    ma_ncc: "NCC-006",
    ten_ncc: "Hộ kinh doanh Vũ Văn Hiệp",
    loai: "Bo cổ",
    chuyen_mon: "Bo cổ",
    nguoi_lh: "Vũ Văn Hiệp",
    sdt: "0901061725",
    email: "hiepvu@gmail.com",
    dia_chi: "Gò Vấp, TP.HCM",
    so_tai_khoan: null,
    ngan_hang: null,
    ma_so_thue: "",
    trang_thai: "Đang hợp tác",
    ghi_chu: "Bo cổ trơn các loại [NH: ACB - 88990011 - VU VAN HIEP]",
    han_muc: 300000000,
    rating: 4.5,
    danh_muc_chi_tiet: [],
    cong_no: 0,
  });

  assert.equal(mapped.id, "89eaa716-4bc9-4c5c-adfe-16fb162789a8");
  assert.equal(mapped.stt, 106);
  assert.equal(mapped.ngan_hang, "ACB");
  assert.equal(mapped.so_tai_khoan, "88990011");
  assert.equal(mapped.chu_tk, "VU VAN HIEP");
});

test("isSupplierDBRow includes NCC-* & custom suppliers while excluding GC-* outsource partners", () => {
  assert.equal(isSupplierDBRow({ ma_ncc: "NCC-006", loai: "Bo cổ" }), true);
  assert.equal(isSupplierDBRow({ ma_ncc: "VAI-CUSTOM", loai: "Dệt" }), true);
  assert.equal(isSupplierDBRow({ ma_ncc: "GC-001", loai: "doi_tac_gia_cong" }), false);
  assert.equal(isSupplierDBRow({ ma_ncc: "DT-01", loai: "doi_tac_gia_cong" }), false);
  assert.equal(normalizeNccStatus("da_xoa"), "da_xoa");
});
