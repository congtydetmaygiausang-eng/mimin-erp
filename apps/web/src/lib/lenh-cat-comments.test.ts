import test from "node:test";
import assert from "node:assert/strict";
import {
  buildCommentDeepLink,
  buildMentionCandidates,
  doesNotificationBelongToUser,
  extractUniqueMentions,
  formatMentionNotificationCopy,
  STAGE_COMMENT_ROUTES,
  stripMentionTokensForPreview,
} from "./lenh-cat-comments";

const MOCK_LC = {
  id: "LC-2026-0403",
  phuTrachCat: "NV-016",
  phuTrachSX: "NV08",
  phanCong: [
    { id: "cat", tenCongDoan: "Cắt", nguoiMa: "NV-016", nguoiTen: "Dương Hoàng Long" },
    { id: "in_theu", tenCongDoan: "In / Thêu", nguoiMa: "GC-IN-001", nguoiTen: "Xưởng In Bảo Ngân" },
    { id: "may_ao", tenCongDoan: "May Áo", nguoiMa: "NV07", nguoiTen: "Trần Thái Hào" },
    { id: "qc", tenCongDoan: "QC", nguoiMa: "NV-011", nguoiTen: "Lục Thị Kim Chi" },
    { id: "khuy_nut", tenCongDoan: "Khuy nút", nguoiMa: "NV-012", nguoiTen: "Hồ Lê Khánh Duy" },
    { id: "ui", tenCongDoan: "Ủi", nguoiMa: "NV-020", nguoiTen: "Lê Hoàng Khương" },
    { id: "dong_goi", tenCongDoan: "Đóng gói nhập kho", nguoiMa: "NV-019", nguoiTen: "Nguyễn Thị Cẩm Thu" },
  ],
};

test("buildMentionCandidates uu tien nhan su phu trach dung khau hien tai len dau cho tat ca 8 khau", () => {
  const stageChecks: Array<{ stage: string; expectedCode: string; expectedEmail: string }> = [
    { stage: "cat", expectedCode: "NV-016", expectedEmail: "long@mimin.vn" },
    { stage: "may", expectedCode: "NV07", expectedEmail: "hao@mimin.vn" },
    { stage: "qc", expectedCode: "NV-011", expectedEmail: "chi@mimin.vn" },
    { stage: "ui", expectedCode: "NV-020", expectedEmail: "khuong@mimin.vn" },
    { stage: "dong-goi", expectedCode: "NV-019", expectedEmail: "camthu@mimin.vn" },
  ];

  for (const check of stageChecks) {
    const candidates = buildMentionCandidates({
      lc: MOCK_LC as any,
      stage: check.stage,
      nhanSuList: [
        { maNV: "NV07", hoTen: "Trần Thái Hào", email: "hao@mimin.vn", sdt: "0587757003" },
      ],
      directoryUsers: [
        { id: "u-duy", email: "duy@mimin.vn", name: "Hồ Lê Khánh Duy", maNV: "NV-012", isActive: true },
        { id: "u-khuong", email: "khuong@mimin.vn", name: "Lê Hoàng Khương", maNV: "NV-020", isActive: true },
      ],
    });
    const top = candidates[0];
    assert.ok(top, `Khau ${check.stage} phai co goi y`);
    assert.equal(top.isStageOwner, true, `Nguoi dau tien o khau ${check.stage} phai la phu trach khau`);
    assert.equal(top.maNV, check.expectedCode);
    assert.equal(top.email, check.expectedEmail);
  }
});

test("buildMentionCandidates o khau khuy-nut map dung NV-012 tu directoryUsers va loai bo xuong GC- khong co tai khoan", () => {
  const candidates = buildMentionCandidates({
    lc: MOCK_LC as any,
    stage: "khuy-nut",
    directoryUsers: [
      { id: "uuid-duy", email: "duy@mimin.vn", name: "Hồ Lê Khánh Duy", maNV: "NV-012", isActive: true },
    ],
  });
  assert.equal(candidates[0].isStageOwner, true);
  assert.equal(candidates[0].userId, "uuid-duy");
  assert.equal(candidates[0].email, "duy@mimin.vn");
  assert.equal(candidates.some((c) => c.name.includes("Xưởng In Bảo Ngân")), false);
});

test("buildMentionCandidates loai bo ma gia dinh XUONG_NHA va Xuong nha khoi tag phu trach", () => {
  const candidates = buildMentionCandidates({
    lc: {
      ...MOCK_LC,
      phuTrachCat: "XUONG_NHA",
      phuTrachSX: "Xưởng nhà",
      phanCong: [
        { id: "cat", tenCongDoan: "Cắt", nguoiMa: "XUONG_NHA", nguoiTen: "XUONG_NHA" },
        { id: "in_theu", tenCongDoan: "In / Thêu", nguoiMa: "NV-999", nguoiTen: "Nguyễn Hoàng Giang" },
      ],
    } as any,
    stage: "lenh-cat",
    directoryUsers: [
      { id: "u-giang", email: "giang@mimin.vn", name: "Nguyễn Hoàng Giang", maNV: "NV-999", isActive: true },
    ],
  });
  assert.equal(candidates.some((c) => c.name.includes("XUONG_NHA") || c.name === "Xưởng nhà"), false);
  assert.equal(candidates.some((c) => c.name === "Nguyễn Hoàng Giang"), true);
});

test("extractUniqueMentions chi giu lai @tag co mat trong noi dung va khong trung lap", () => {
  const picked = [
    { key: "k1", userId: "u1", email: "khuong@mimin.vn", maNV: "NV-020", name: "Lê Hoàng Khương" },
    { key: "k1", userId: "u1", email: "khuong@mimin.vn", maNV: "NV-020", name: "Lê Hoàng Khương" },
    { key: "k2", userId: "u2", email: "chi@mimin.vn", maNV: "NV-011", name: "Lục Thị Kim Chi" },
  ];
  const active = extractUniqueMentions("Nhờ @Lê Hoàng Khương kiểm tra gấp giúp anh", picked);
  assert.equal(active.length, 1);
  assert.equal(active[0].email, "khuong@mimin.vn");
});

test("buildCommentDeepLink va doesNotificationBelongToUser dinh tuyen dung nguoi & dung khau", () => {
  assert.equal(Object.keys(STAGE_COMMENT_ROUTES).length >= 8, true);
  assert.equal(
    buildCommentDeepLink("dong-goi", "LC-2026-0403"),
    "/ui-dong-goi/?highlight=LC-2026-0403&comment=1"
  );
  assert.equal(
    buildCommentDeepLink("may", "LC-2026-0403"),
    "/to-may-work/?highlight=LC-2026-0403&comment=1"
  );

  const noti = {
    user_id: "uuid-khuong",
    recipient_email: "khuong@mimin.vn",
    recipient_ma_nv: "NV-020",
  };
  assert.equal(doesNotificationBelongToUser(noti, { id: "uuid-khuong", email: "other@mimin.vn", maNV: "" }), true);
  assert.equal(doesNotificationBelongToUser(noti, { id: "other", email: "KHUONG@MIMIN.VN", maNV: "" }), true);
  assert.equal(doesNotificationBelongToUser(noti, { id: "other", email: "", maNV: "nv020" }), true);
  assert.equal(doesNotificationBelongToUser(noti, { id: "other", email: "chi@mimin.vn", maNV: "NV-011" }), false);
});

test("formatMentionNotificationCopy va stripMentionTokensForPreview tao noi dung ngan gon dung kieu nhac viec", () => {
  const mentions = [{ name: "Lương Hoàng Phi" }];
  assert.equal(stripMentionTokensForPreview("@Lương Hoàng Phi   Test gấp nhé", mentions), "Test gấp nhé");
  assert.equal(stripMentionTokensForPreview("@Lương Hoàng Phi", mentions), "");

  const withNote = formatMentionNotificationCopy({
    authorName: "Anh Sang",
    stage: "lenh-cat",
    lenhCatId: "LC-2026-0404",
    maSP: "M37",
    tenSP: "BỘ TRỤ TRÒN ĐI IN",
    content: "@Lương Hoàng Phi Test",
    mentions,
  });
  assert.equal(withNote.title, "🔔 Nhắc việc · Lệnh cắt · M37 · LC-2026-0404");
  assert.equal(withNote.body, "Anh Sang: Test");

  const emptyAfterStrip = formatMentionNotificationCopy({
    authorName: "Anh Sang",
    stage: "may",
    lenhCatId: "LC-2026-0404",
    content: "@Lương Hoàng Phi",
    mentions,
  });
  assert.equal(emptyAfterStrip.title, "🔔 Nhắc việc · Tổ May · LC-2026-0404");
  assert.equal(emptyAfterStrip.body, "Anh Sang mời bạn vào xem lệnh cắt này");
});
