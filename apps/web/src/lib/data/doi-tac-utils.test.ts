import test from "node:test";
import assert from "node:assert/strict";
import { DOI_TAC_GIA_CONG, type DoiTacGiaCong } from "../doi-tac-gia-cong";
import { mergeOutsourcePartners } from "../assignee-search";
import {
  buildDoiTacWritePayload,
  decodePartnerMeta,
  fromDBDoiTac,
  GC_META_PREFIX,
  isMissingColumnSchemaError,
  isOutsourcePartnerDBRow,
  stripExtendedDoiTacColumns,
} from "./doi-tac-utils";

test("isOutsourcePartnerDBRow strictly isolates GC/outsource partners from NCC-* material suppliers", () => {
  assert.equal(isOutsourcePartnerDBRow({ ma_ncc: "GC-IN-001", loai: "in_thêu_dập" }), true);
  assert.equal(isOutsourcePartnerDBRow({ ma_ncc: "GC-1374", loai: "doi_tac_gia_cong" }), true);
  assert.equal(isOutsourcePartnerDBRow({ ma_ncc: "DT-MAY-01", loai: "doi_tac_gia_cong" }), true);
  assert.equal(isOutsourcePartnerDBRow({ ma_ncc: "NCC-001", loai: "Bán sợi" }), false);
  assert.equal(isOutsourcePartnerDBRow({ ma_ncc: "NCC-999", loai: "doi_tac_gia_cong" }), false);
  assert.equal(isOutsourcePartnerDBRow(null), false);
});

test("buildDoiTacWritePayload persists extended partner fields even when optional schema columns are absent", () => {
  const partner: DoiTacGiaCong = {
    stt: 1,
    ma: "GC-IN-001",
    tenDonVi: "Xưởng in/thêu/dập Bảo Ngân",
    nguoiLienHe: "Bảo Ngân",
    sdt: "0978417243",
    email: "baongan@test.vn",
    diaChi: "B13/1A/15C Ấp 2, Xã Tân Vĩnh Lộc, TP.HCM",
    boPhan: "Sản xuất",
    chucVu: "Đối tác gia công",
    loaiDoiTuong: "doi_tac_gia_cong",
    trangThai: "dang_hop_tac",
    chuyenMon: "In – Dập",
    soTaiKhoan: "114624915555",
    nganHang: "VietinBank",
    maSoThue: "319004432",
    cccd: "079188007153",
    cccdNgayCap: "12/01/2022",
    ghiChu: "Giao hàng đúng hẹn",
    congNo: 12000000,
    daThanhToan: 4500000,
    conLai: 7500000,
    hanMucNo: 50000000,
    ngayHopTac: "2026-03-15",
    thoiHanThanhToan: 45,
    phuongThucTT: "Cả hai",
    rating: 4.5,
    chuyenMonChiTiet: ["In lụa", "Thêu vi tính"],
    avatar: "data:image/jpeg;base64,/9j/testAvatar",
  };

  const legacySchemaPayload = buildDoiTacWritePayload(partner, {
    includeExtendedCols: false,
    nowIso: "2026-12-11T11:30:00.000Z",
  });

  assert.equal("id" in legacySchemaPayload, false);
  assert.equal("da_thanh_toan" in legacySchemaPayload, false);
  assert.equal("avatar_url" in legacySchemaPayload, false);
  assert.equal(legacySchemaPayload.updated_at, "2026-12-11T11:30:00.000Z");
  assert.ok(legacySchemaPayload.don_gia?.startsWith(GC_META_PREFIX));

  const restoredFromLegacyDB = fromDBDoiTac(
    {
      id: "ncc_gc_in_001",
      ...legacySchemaPayload,
    },
    0,
    {
      "GC-IN-001": {
        avatar: "data:image/jpeg;base64,OLD_STALE_LOCALSTORAGE",
        daThanhToan: 0,
        conLai: 12000000,
        ngayHopTac: "2020-01-01",
        thoiHanThanhToan: 15,
        phuongThucTT: "Tiền mặt",
      },
    }
  );

  assert.equal(restoredFromLegacyDB.daThanhToan, 4500000);
  assert.equal(restoredFromLegacyDB.conLai, 7500000);
  assert.equal(restoredFromLegacyDB.hanMucNo, 50000000);
  assert.equal(restoredFromLegacyDB.ngayHopTac, "2026-03-15");
  assert.equal(restoredFromLegacyDB.thoiHanThanhToan, 45);
  assert.equal(restoredFromLegacyDB.phuongThucTT, "Cả hai");
  assert.equal(restoredFromLegacyDB.avatar, "data:image/jpeg;base64,/9j/testAvatar");
  assert.equal(restoredFromLegacyDB.rating, 4.5);
  assert.equal(restoredFromLegacyDB.cccd, "079188007153");
  assert.deepEqual(restoredFromLegacyDB.chuyenMonChiTiet, ["In lụa", "Thêu vi tính"]);
});

test("clearing avatar or date in DB metadata overrides stale localStorage extras", () => {
  const cleared = buildDoiTacWritePayload(
    {
      ...DOI_TAC_GIA_CONG[0],
      congNo: 5000000,
      daThanhToan: 5000000,
      ngayHopTac: "",
      avatar: "",
    },
    { includeExtendedCols: true }
  );

  const stripped = stripExtendedDoiTacColumns(cleared);
  assert.equal("avatar_url" in stripped, false);
  assert.ok(stripped.don_gia?.startsWith(GC_META_PREFIX));

  const restored = fromDBDoiTac(
    { id: "ncc_gc_in_001", ...stripped },
    0,
    {
      "GC-IN-001": {
        avatar: "data:image/jpeg;base64,STALE_IMAGE",
        daThanhToan: 100000,
        conLai: 4900000,
        ngayHopTac: "2024-01-01",
        thoiHanThanhToan: 30,
        phuongThucTT: "Tiền mặt",
      },
    }
  );

  assert.equal(restored.avatar, "");
  assert.equal(restored.ngayHopTac, "");
  assert.equal(restored.daThanhToan, 5000000);
  assert.equal(restored.conLai, 0);
});

test("decodePartnerMeta and schema error detection handle non-meta strings and PostgREST codes safely", () => {
  assert.deepEqual(decodePartnerMeta("45.000đ/kg"), {});
  assert.deepEqual(decodePartnerMeta(null), {});
  assert.deepEqual(decodePartnerMeta(`${GC_META_PREFIX}{invalid-json`), {});

  assert.equal(isMissingColumnSchemaError({ code: "42703", message: "column does not exist" }), true);
  assert.equal(isMissingColumnSchemaError({ code: "PGRST204", message: "Could not find the 'avatar_url' column" }), true);
  assert.equal(isMissingColumnSchemaError({ code: "23505", message: "duplicate key" }), false);
});

test("renamed or deleted built-in partner stays excluded after mergeOutsourcePartners", () => {
  const renamed: DoiTacGiaCong = {
    ...DOI_TAC_GIA_CONG[0],
    ma: "GC-IN-901",
    tenDonVi: "Xưởng Bảo Ngân (Đổi mã)",
    congNo: 3000000,
    daThanhToan: 1000000,
    conLai: 2000000,
  };

  const merged = mergeOutsourcePartners([renamed], DOI_TAC_GIA_CONG, ["GC-IN-001"]);
  assert.equal(merged.some((x) => x.ma === "GC-IN-001"), false);
  const foundRenamed = merged.find((x) => x.ma === "GC-IN-901");
  assert.ok(foundRenamed);
  assert.equal(foundRenamed.conLai, 2000000);
});
