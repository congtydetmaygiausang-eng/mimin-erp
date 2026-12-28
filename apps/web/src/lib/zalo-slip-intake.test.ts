import test from "node:test";
import assert from "node:assert/strict";
import { buildOutsourceQrUrl } from "./qr-gia-cong";
import {
  hasShortageOrDefectHint,
  isDuplicateSlipEvent,
  normalizeZaloOaWebhookBody,
  reconcileSlipWithOrder,
  type ZaloSlipQueueItem,
} from "./zalo-slip-intake";
import type { LenhCat } from "./data/lenh-cat-store";

function sampleOrder(): LenhCat {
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
      { ten: "XANH ĐEN CM", maVai: "VAI-12", dinhMuc: 0.25, slDuKien: 80, slThucTe: 80, ghiChu: "", img: "", phanBoSize: [] },
      { ten: "XANH ĐÁ 08", maVai: "VAI-16", dinhMuc: 0.25, slDuKien: 80, slThucTe: 80, ghiChu: "", img: "", phanBoSize: [] },
      { ten: "TRẮNG", maVai: "VAI-01", dinhMuc: 0.25, slDuKien: 80, slThucTe: 80, ghiChu: "", img: "", phanBoSize: [] },
      { ten: "XÁM 005", maVai: "VAI-06", dinhMuc: 0.25, slDuKien: 80, slThucTe: 80, ghiChu: "", img: "", phanBoSize: [] },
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
        trangThaiCD: "dang_lam",
      },
    ],
  } as unknown as LenhCat;
}

test("normalizeZaloOaWebhookBody extracts image + text events safely", () => {
  const ev = normalizeZaloOaWebhookBody({
    event_name: "user_send_image",
    sender: { id: "123456789", display_name: "Xưởng Vui" },
    timestamp: 1798436000000,
    message: {
      msg_id: "msg-001",
      text: "em gui phieu nha anh",
      attachments: [
        { type: "image", payload: { url: "https://cdn.zalo.me/phieu.jpg" } },
      ],
    },
  });
  assert.ok(ev);
  assert.equal(ev.msgId, "msg-001");
  assert.equal(ev.senderId, "123456789");
  assert.deepEqual(ev.imageUrls, ["https://cdn.zalo.me/phieu.jpg"]);

  assert.equal(normalizeZaloOaWebhookBody({ event_name: "follow" }), null);
});

test("isDuplicateSlipEvent prevents double counting by msgId or imageSha256", () => {
  const existing: Array<Pick<ZaloSlipQueueItem, "msgId" | "imageSha256" | "status">> = [
    { msgId: "msg-100", imageSha256: "abc123", status: "cho_duyet" },
    { msgId: "msg-ignored", imageSha256: "ignored", status: "da_bo_qua" },
  ];
  assert.equal(isDuplicateSlipEvent(existing, { msgId: "msg-100" }), true);
  assert.equal(isDuplicateSlipEvent(existing, { imageSha256: "abc123" }), true);
  assert.equal(isDuplicateSlipEvent(existing, { msgId: "msg-ignored" }), false);
  assert.equal(isDuplicateSlipEvent(existing, { msgId: "msg-101", imageSha256: "xyz" }), false);
});

test("reconcileSlipWithOrder marks clean QR slip auto-eligible and flags shortage/price mismatch", () => {
  const order = sampleOrder();
  const qrUrl = buildOutsourceQrUrl({ lc: "LC-2026-0426", st: "in_theu", gc: "GC-IN-006" });

  const cleanRes = reconcileSlipWithOrder({
    qrDetectedUrl: qrUrl,
    aiExtracted: { lenhCatId: "LC-2026-0426", donGiaVietTay: 1500, slDat: 320, confidence: 0.97 },
    order,
  });
  assert.equal(cleanRes.qrSigValid, true);
  assert.equal(cleanRes.eligibleForAutoApply, true);
  assert.equal(cleanRes.warnings.length, 0);
  assert.equal(cleanRes.matchedStage?.id, "in_theu");
  assert.equal(cleanRes.colors.length, 4);

  const mismatchRes = reconcileSlipWithOrder({
    qrDetectedUrl: qrUrl,
    rawText: "thieu 2 cai trang nha anh",
    aiExtracted: { lenhCatId: "LC-2026-0426", donGiaVietTay: 1800, slDat: 318, confidence: 0.92 },
    order,
  });
  assert.equal(mismatchRes.eligibleForAutoApply, false);
  assert.equal(hasShortageOrDefectHint("thiếu 2 cái trắng"), true);
  assert.ok(mismatchRes.warnings.some((w) => w.includes("Đơn giá viết tay")));
});
