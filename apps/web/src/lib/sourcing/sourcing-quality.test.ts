import assert from "node:assert/strict";
import test from "node:test";
import {
  buildFacebookGroupQueries,
  extractFacebookWorkshopName,
  isAllowedFacebookB2BUrl,
  isNewsOrAggregatorDomain,
  isOffIndustryMismatch,
  parseFacebookGroupPosts,
} from "./sourcing-quality";

test("blocks financial news and general news portals", () => {
  assert.equal(isNewsOrAggregatorDomain("https://www.tinnhanhchungkhoan.vn/hau-giang-xay-dung-nha-may.html"), true);
  assert.equal(isNewsOrAggregatorDomain("https://cafef.vn/tin-det-may.chn"), true);
  assert.equal(isNewsOrAggregatorDomain("https://maymacminhanh.vn/lien-he"), false);
});

test("rejects off-industry companies like mechanical CNC and securities", () => {
  assert.equal(
    isOffIndustryMismatch(
      "Cơ Khí Nam Dũng",
      "Gia Công Cơ Khí Cho Nhà Máy, Ngành Sản Xuất Tại TP.HCM - phay cnc kim loại inox",
      "Gia Công Cơ Khí Cho Nhà Máy | Cơ Khí Nam Dũng",
    ),
    true,
  );
  assert.equal(
    isOffIndustryMismatch(
      "Xưởng May Gia Công Áo Polo Bảo Minh",
      "Nhận may gia công áo thun polo, cắt may số lượng từ 300 áo tại Quận 12",
    ),
    false,
  );
});

test("allows public Facebook groups and pages while excluding utility URLs", () => {
  assert.equal(isAllowedFacebookB2BUrl("https://www.facebook.com/groups/xuongmaygiacongtphcm/posts/123456"), true);
  assert.equal(isAllowedFacebookB2BUrl("https://www.facebook.com/xuongmayaopolohcm"), true);
  assert.equal(isAllowedFacebookB2BUrl("https://www.facebook.com/login/"), false);
  assert.equal(isAllowedFacebookB2BUrl("https://www.facebook.com/marketplace/item/12345"), false);
});

test("builds targeted Facebook Group queries and extracts workshop names cleanly", () => {
  const queries = buildFacebookGroupQueries("áo polo", "Quận 12", "SATELLITE_PROCESSOR");
  assert.equal(queries.length, 3);
  assert.ok(queries[0].includes("site:facebook.com/groups"));

  const name = extractFacebookWorkshopName(
    "(2) Hội Xưởng May Gia Công TP.HCM | Xưởng may polo Minh Phát | Facebook",
    "Nhận may gia công áo polo quận 12 zalo 0909123456",
  );
  assert.equal(name, "Xưởng may polo Minh Phát");
});

test("parses pasted private Facebook group posts and multi-line comments into partners", () => {
  const pasted = [
    "Xưởng may gia công polo Thành Phát nhận đơn 200-500 áo, đường may kỹ tại Quận 12, TP.HCM. Zalo 0909123456",
    "---",
    "Cơ sở in lụa & thêu vi tính Hoàng Gia chuyên hàng shop ở Bình Tân https://www.facebook.com/groups/inluatphcm/posts/9988 LH 0988777666",
    "---",
    "Xưởng may Thành Phát trùng SĐT 0909.123.456 nên phải được gộp không tạo trùng",
  ].join("\n");

  const parsed = parseFacebookGroupPosts(pasted, "TP.HCM", "SATELLITE_PROCESSOR");
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].phone, "0909123456");
  assert.equal(parsed[0].zaloPhone, "0909123456");
  assert.ok(parsed[0].address.includes("Quận 12"));
  assert.equal(parsed[1].phone, "0988777666");
  assert.equal(parsed[1].facebookUrl, "https://www.facebook.com/groups/inluatphcm/posts/9988");
});
