import test from "node:test";
import assert from "node:assert/strict";
import {
  buildDefaultStageReceiveItems,
  buildOutsourceQrUrl,
  buildQrStagePatchAndRecord,
  doesStageMatchScope,
  parseOutsourceQrValue,
  renderQrSvgMarkup,
  resolveQrScanPlan,
  resolveQrTargetRoute,
} from "./qr-gia-cong";
import type { LenhCat } from "./data/lenh-cat-store";
import type { AppUser } from "@/components/session-provider";

function makeSampleOrder(): LenhCat {
  return {
    id: "LC-2026-0426",
    maSP: "TRANG-14",
    tenSP: "áo tròn phối đô-DÂY",
    loaiSP: "AoCoTron",
    loaiLenh: "HangNha",
    ngayTao: "2026-12-26",
    hanHoanThanh: "2027-01-01",
    tongSL: 320,
    tongSLThucTe: 320,
    tiLeSize: "L:1 XL:1 2XL:1 3XL:1",
    trangThai: "DangCat",
    tongChiPhi: 480000,
    dsMau: [
      { ten: "XANH ĐEN CM", maVai: "VAI-12", dinhMuc: 0.25, slDuKien: 80, slThucTe: 80, ghiChu: "", img: "", phanBoSize: [{ size: "L", sl: 20 }, { size: "XL", sl: 20 }, { size: "2XL", sl: 20 }, { size: "3XL", sl: 20 }] },
      { ten: "XANH ĐÁ 08", maVai: "VAI-16", dinhMuc: 0.25, slDuKien: 80, slThucTe: 80, ghiChu: "", img: "", phanBoSize: [{ size: "L", sl: 20 }, { size: "XL", sl: 20 }, { size: "2XL", sl: 20 }, { size: "3XL", sl: 20 }] },
      { ten: "TRẮNG", maVai: "VAI-01", dinhMuc: 0.25, slDuKien: 80, slThucTe: 80, ghiChu: "", img: "", phanBoSize: [{ size: "L", sl: 20 }, { size: "XL", sl: 20 }, { size: "2XL", sl: 20 }, { size: "3XL", sl: 20 }] },
      { ten: "XÁM 005", maVai: "VAI-06", dinhMuc: 0.25, slDuKien: 80, slThucTe: 80, ghiChu: "", img: "", phanBoSize: [{ size: "L", sl: 20 }, { size: "XL", sl: 20 }, { size: "2XL", sl: 20 }, { size: "3XL", sl: 20 }] },
    ],
    dsPhuLieu: [],
    phanCong: [
      {
        id: "cat",
        tenCongDoan: "Cắt",
        loaiNguoi: "noi_bo",
        nguoiMa: "NV006",
        nguoiTen: "Tổ Cắt",
        donGia: 1000,
        soLuong: 320,
        thanhTien: 320000,
        daThanhToan: 0,
        conLai: 320000,
        trangThaiTT: "chua_tra",
        trangThaiCD: "hoan_thanh",
        soLuongHoanThanh: 320,
      },
      {
        id: "in_theu",
        tenCongDoan: "Thêu",
        loaiNguoi: "gia_cong",
        nguoiMa: "GC-IN-006",
        nguoiTen: "Xưởng thêu anh Vui",
        donGia: 1500,
        soLuong: 320,
        thanhTien: 480000,
        daThanhToan: 0,
        conLai: 480000,
        trangThaiTT: "chua_tra",
        trangThaiCD: "cho_giao",
      },
      {
        id: "may",
        tenCongDoan: "May",
        loaiNguoi: "gia_cong",
        nguoiMa: "GC-TRON-002",
        nguoiTen: "Xưởng may tròn anh Trai",
        donGia: 7000,
        soLuong: 320,
        thanhTien: 2240000,
        daThanhToan: 0,
        conLai: 2240000,
        trangThaiTT: "chua_tra",
        trangThaiCD: "cho_giao",
      },
    ],
  } as unknown as LenhCat;
}

const partnerVui: AppUser = {
  id: "u-vui",
  email: "vui@mimin.vn",
  name: "Xưởng thêu anh Vui",
  role: "printing_partner",
  maNV: "GC-IN-006",
  title: "Đối tác In/Thêu",
  source: "demo",
};

const partnerOther: AppUser = {
  id: "u-other",
  email: "other@mimin.vn",
  name: "Xưởng in Bảo Ngân",
  role: "printing_partner",
  maNV: "GC-IN-001",
  title: "Đối tác In/Thêu",
  source: "demo",
};

const khoUser: AppUser = {
  id: "u-kho",
  email: "kimchi@mimin.vn",
  name: "Chị Kim Chi",
  role: "outsource_checker",
  maNV: "NV-011",
  title: "Kiểm đếm Gia công",
  source: "demo",
};

test("QR URL routes directly to stage tab and verifies signature", () => {
  const inTheuUrl = buildOutsourceQrUrl({ lc: "LC-2026-0426", st: "in_theu", gc: "GC-IN-006" });
  assert.ok(inTheuUrl.includes("/ui-intd/?"));
  assert.equal(resolveQrTargetRoute("may_ao"), "/to-may-work/");
  assert.equal(doesStageMatchScope("may_ao", "may"), true);
  assert.equal(doesStageMatchScope("in_theu", "may"), false);

  const parsed = parseOutsourceQrValue(inTheuUrl);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.sigValid, true);
  assert.equal(parsed.payload?.lc, "LC-2026-0426");
  assert.equal(parsed.payload?.st, "in_theu");
  assert.equal(parsed.payload?.gc, "GC-IN-006");

  const tampered = inTheuUrl.replace("LC-2026-0426", "LC-2026-9999");
  const parsedTampered = parseOutsourceQrValue(tampered);
  assert.equal(parsedTampered.sigValid, false);
});

test("renderQrSvgMarkup generates crisp synchronous SVG markup", () => {
  const url = buildOutsourceQrUrl({ lc: "LC-2026-0426", st: "in_theu", gc: "GC-IN-006" });
  const svg = renderQrSvgMarkup(url, { sizePx: 72 });
  assert.ok(svg.startsWith("<svg "));
  assert.ok(svg.includes("<path d="));
});

test("Partner scanning respects Partner Lock and follows cho_giao -> dang_lam -> cho_qc", () => {
  const lc = makeSampleOrder();
  const inTheu = lc.phanCong[1];

  const wrongPartner = resolveQrScanPlan({ lc, pc: inTheu, user: partnerOther, qrGcCode: "GC-IN-006" });
  assert.equal(wrongPartner.allowed, false);
  assert.equal(wrongPartner.blockedByOtherPartner, true);
  assert.equal(wrongPartner.action, "khong_co_quyen");
  assert.ok(wrongPartner.reason?.includes("Xưởng thêu anh Vui"));
  assert.ok(wrongPartner.reason?.includes("GC-IN-006"));
  assert.ok(wrongPartner.reason?.includes("Không được phép quét phiếu của gia công khác"));

  // Kể cả khi khâu của gia công khác ĐÃ hoàn thành hoặc khâu trước chưa xong, vẫn phải chặn báo sai gia công
  const wrongPartnerDone = resolveQrScanPlan({
    lc,
    pc: { ...inTheu, trangThaiCD: "hoan_thanh" },
    user: partnerOther,
    qrGcCode: "GC-IN-006",
  });
  assert.equal(wrongPartnerDone.allowed, false);
  assert.equal(wrongPartnerDone.blockedByOtherPartner, true);
  assert.equal(wrongPartnerDone.action, "khong_co_quyen");

  // Đối tác khớp theo tên đơn vị ngay cả khi thiếu mã NV vẫn được phép quét đúng phiếu của mình
  const partnerVuiByNameOnly: AppUser = {
    ...partnerVui,
    maNV: undefined,
  };
  const byNamePlan = resolveQrScanPlan({ lc, pc: inTheu, user: partnerVuiByNameOnly, qrGcCode: "GC-IN-006" });
  assert.equal(byNamePlan.allowed, true);

  const step1 = resolveQrScanPlan({ lc, pc: inTheu, user: partnerVui, qrGcCode: "GC-IN-006" });
  assert.equal(step1.allowed, true);
  assert.equal(step1.action, "nhan_viec");
  assert.equal(step1.nextStatus, "dang_lam");

  const inTheuWorking = { ...inTheu, trangThaiCD: "dang_lam" as const };
  const step2 = resolveQrScanPlan({ lc, pc: inTheuWorking, user: partnerVui, qrGcCode: "GC-IN-006" });
  assert.equal(step2.allowed, true);
  assert.equal(step2.action, "xac_nhan_nhan_hang");
  assert.equal(step2.nextStatus, "hoan_thanh");
  assert.equal(step2.totalTran, 320);

  const built = buildQrStagePatchAndRecord({
    lc,
    pc: inTheuWorking,
    user: partnerVui,
    action: "xac_nhan_nhan_hang",
    colors: buildDefaultStageReceiveItems(lc, inTheuWorking),
    nowIso: "2026-12-28T14:20:00",
  });
  assert.equal(built.ok, true);
  assert.equal(built.nextStatus, "hoan_thanh");
  assert.equal(built.patchData.soLuongHoanThanh, 320);
  assert.equal(built.patchData.soLuongDatCuoi, 320);
  assert.equal(built.kiemDemRecord?.chotHoanTat, true);
  assert.equal(built.kiemDemRecord?.congDoan, "in_theu");

  // Khâu sau (May) bị chặn nếu In/Thêu chưa hoàn thành theo quy trình 10 bước
  const blockedMay = resolveQrScanPlan({ lc, pc: lc.phanCong[2], user: khoUser });
  assert.equal(blockedMay.allowed, false);
  assert.ok(blockedMay.reason?.includes("10 bước"));
});

test("Warehouse/Checker can approve cho_qc or receive directly to hoan_thanh, and locks duplicate scans", () => {
  const lc = makeSampleOrder();
  const inTheuWaiting = { ...lc.phanCong[1], trangThaiCD: "cho_qc" as const };

  const khoPlan = resolveQrScanPlan({ lc, pc: inTheuWaiting, user: khoUser, qrGcCode: "GC-IN-006" });
  assert.equal(khoPlan.allowed, true);
  assert.equal(khoPlan.action, "xac_nhan_nhan_hang");
  assert.equal(khoPlan.nextStatus, "hoan_thanh");

  const built = buildQrStagePatchAndRecord({
    lc,
    pc: inTheuWaiting,
    user: khoUser,
    action: "xac_nhan_nhan_hang",
    colors: buildDefaultStageReceiveItems(lc, inTheuWaiting),
    nowIso: "2026-12-28T14:25:00",
  });
  assert.equal(built.ok, true);
  assert.equal(built.nextStatus, "hoan_thanh");
  assert.equal(built.patchData.soLuongDatCuoi, 320);
  assert.equal(built.patchData.thanhTien, 480000);
  assert.equal(built.kiemDemRecord?.chotHoanTat, true);

  const inTheuDone = { ...inTheuWaiting, trangThaiCD: "hoan_thanh" as const, ngayHoanThanh: "2026-12-28" };
  const duplicatePlan = resolveQrScanPlan({ lc, pc: inTheuDone, user: khoUser, qrGcCode: "GC-IN-006" });
  assert.equal(duplicatePlan.allowed, false);
  assert.equal(duplicatePlan.action, "da_hoan_thanh");
});
