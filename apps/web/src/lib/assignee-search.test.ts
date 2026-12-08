import test from "node:test";
import assert from "node:assert/strict";
import { DOI_TAC_GIA_CONG, type DoiTacGiaCong } from "./doi-tac-gia-cong";
import {
  filterAssigneeOptions,
  filterOutsourceDirectory,
  matchesPartnerCategory,
  mergeOutsourcePartners,
  type AssigneeOption,
} from "./assignee-search";

test("DOI_TAC_GIA_CONG places GC-TRON-006 Xưởng may tròn cô Liên right after GC-TRON-005", () => {
  const idx005 = DOI_TAC_GIA_CONG.findIndex((dt) => dt.ma === "GC-TRON-005");
  const idx006 = DOI_TAC_GIA_CONG.findIndex((dt) => dt.ma === "GC-TRON-006");

  assert.ok(idx005 >= 0, "Expected GC-TRON-005 in DOI_TAC_GIA_CONG");
  assert.equal(idx006, idx005 + 1, "Expected GC-TRON-006 right after GC-TRON-005");
  assert.equal(DOI_TAC_GIA_CONG[idx006].tenDonVi, "Xưởng may tròn cô Liên");
  assert.equal(DOI_TAC_GIA_CONG[idx006].nguoiLienHe, "Cô Liên");
  assert.ok(DOI_TAC_GIA_CONG[idx006].chuyenMonChiTiet?.includes("May áo tròn"));
});

test("filterAssigneeOptions supports accent-insensitive Vietnamese search by name, code, and phone", () => {
  const options: AssigneeOption[] = DOI_TAC_GIA_CONG.map((dt) => ({
    ma: dt.ma,
    ten: `${dt.ma} - ${dt.tenDonVi} (Gia công)`,
    keywords: `${dt.nguoiLienHe} ${dt.sdt} ${dt.ghiChu}`,
  }));

  const byAccentlessName = filterAssigneeOptions(options, "co lien");
  assert.equal(byAccentlessName.length, 1);
  assert.equal(byAccentlessName[0].ma, "GC-TRON-006");

  const byAccentName = filterAssigneeOptions(options, "cô Liên");
  assert.equal(byAccentName.length, 1);
  assert.equal(byAccentName[0].ma, "GC-TRON-006");

  const byCode = filterAssigneeOptions(options, "gc-tron-006");
  assert.equal(byCode.length, 1);
  assert.equal(byCode[0].ma, "GC-TRON-006");

  const byPhone = filterAssigneeOptions(options, "0937522934");
  assert.equal(byPhone.length, 1);
  assert.equal(byPhone[0].ma, "GC-TRON-006");

  const multiTerm = filterAssigneeOptions(options, "xuong tron co lien");
  assert.equal(multiTerm.length, 1);
  assert.equal(multiTerm[0].ma, "GC-TRON-006");
});

test("mergeOutsourcePartners upgrades legacy Cô Liên alias, keeps newly added live partners, and sorts by stt", () => {
  const cachedLegacyCoLien: DoiTacGiaCong = {
    stt: 36,
    ma: "GC-TRON-006",
    tenDonVi: "GC cô Liên cổ tròn",
    nguoiLienHe: "Cô Liên",
    sdt: "0937522934",
    diaChi: "Hóc Môn",
    chuyenMon: "May áo tròn",
    trangThai: "dang_hop_tac",
    boPhan: "Sản xuất",
    chucVu: "Đối tác gia công",
    loaiDoiTuong: "doi_tac_gia_cong",
  };
  const customNewPartner: DoiTacGiaCong = {
    stt: 99,
    ma: "GC-TRON-999",
    tenDonVi: "Xưởng may tròn mới test",
    nguoiLienHe: "Anh Test",
    sdt: "0909000999",
    diaChi: "Bình Chánh",
    chuyenMon: "May áo tròn",
    trangThai: "dang_hop_tac",
    chuyenMonChiTiet: ["May áo tròn"],
    boPhan: "Sản xuất",
    chucVu: "Đối tác gia công",
    loaiDoiTuong: "doi_tac_gia_cong",
  };

  const merged = mergeOutsourcePartners(
    [cachedLegacyCoLien, customNewPartner],
    DOI_TAC_GIA_CONG
  );

  const coLien = merged.find((x) => x.ma === "GC-TRON-006");
  assert.ok(coLien);
  assert.equal(coLien.tenDonVi, "Xưởng may tròn cô Liên");
  assert.equal(coLien.stt, 17);

  const added = merged.find((x) => x.ma === "GC-TRON-999");
  assert.ok(added);
  assert.equal(added.tenDonVi, "Xưởng may tròn mới test");
});

test("filterOutsourceDirectory supports accentless search and multi-specialty categories", () => {
  const tronList = filterOutsourceDirectory(DOI_TAC_GIA_CONG, {
    category: "GC-TRON",
  });
  assert.ok(tronList.some((d) => d.ma === "GC-TRON-006"));
  assert.ok(tronList.some((d) => d.ma === "GC-TRU-008"), "Multi-specialty GC-TRU-008 should appear under May áo tròn");

  const searchCoLien = filterOutsourceDirectory(DOI_TAC_GIA_CONG, {
    search: "co lien hoc mon",
    category: "ALL",
  });
  assert.equal(searchCoLien.length, 1);
  assert.equal(searchCoLien[0].ma, "GC-TRON-006");

  const allActive = filterOutsourceDirectory(DOI_TAC_GIA_CONG, {
    trangThai: "dang_hop_tac",
  });
  assert.equal(allActive.length, DOI_TAC_GIA_CONG.length);
  assert.ok(matchesPartnerCategory(DOI_TAC_GIA_CONG.find((x) => x.ma === "GC-TRON-006")!, "GC-TRON"));
});

test("mergeOutsourcePartners excludes deleted built-in partners and preserves edited fields", () => {
  const editedLanh: DoiTacGiaCong = {
    stt: 36,
    ma: "GC-TRON-015",
    tenDonVi: "Xưởng may áo tròn anh Lanh (Đã cập nhật)",
    nguoiLienHe: "Anh Lanh",
    sdt: "0909888777",
    email: "lanh@test.vn",
    diaChi: "Địa chỉ mới",
    soTaiKhoan: "11223344",
    nganHang: "MB Bank",
    maSoThue: "031999888",
    chuyenMon: "May áo tròn",
    trangThai: "ngung_hop_tac",
    boPhan: "Sản xuất",
    chucVu: "Đối tác gia công",
    loaiDoiTuong: "doi_tac_gia_cong",
    ghiChu: "Đã sửa ghi chú",
  };
  const softDeletedPartner: DoiTacGiaCong = {
    ...DOI_TAC_GIA_CONG[0],
    trangThai: "da_xoa" as unknown as DoiTacGiaCong["trangThai"],
  };

  const merged = mergeOutsourcePartners(
    [editedLanh, softDeletedPartner],
    DOI_TAC_GIA_CONG,
    ["GC-IN-002"]
  );

  assert.equal(merged.some((x) => x.ma === DOI_TAC_GIA_CONG[0].ma), false);
  assert.equal(merged.some((x) => x.ma === "GC-IN-002"), false);

  const lanh = merged.find((x) => x.ma === "GC-TRON-015");
  assert.ok(lanh);
  assert.equal(lanh.tenDonVi, "Xưởng may áo tròn anh Lanh (Đã cập nhật)");
  assert.equal(lanh.soTaiKhoan, "11223344");
  assert.equal(lanh.nganHang, "MB Bank");
  assert.equal(lanh.trangThai, "ngung_hop_tac");
});
