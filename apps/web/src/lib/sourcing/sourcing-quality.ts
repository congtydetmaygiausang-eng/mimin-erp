// @codex T3: Bộ lọc chất lượng nguồn B2B ngành may, loại tin tức/cơ khí lệch ngành và tách bài đăng Hội nhóm Facebook.

import { cleanCompanyLegalName, cleanCompanyPostalAddress } from "../company-identity-cleaner";
import { extractVietnamPhones, normalizeVietnamPhone } from "../vietnam-phone";

export const NEWS_AND_PORTAL_DOMAINS = [
  "tinnhanhchungkhoan.vn",
  "cafef.vn",
  "vnexpress.net",
  "vietnamfinance.vn",
  "baodautu.vn",
  "vneconomy.vn",
  "thanhnien.vn",
  "tuoitre.vn",
  "dantri.com.vn",
  "nhandan.vn",
  "tapchicongthuong.vn",
  "24h.com.vn",
  "laodong.vn",
  "congthuong.vn",
  "bnews.vn",
  "stockbiz.vn",
  "fireant.vn",
  "vietstock.vn",
  "baoxaydung.com.vn",
  "baomoitruong.net.vn",
] as const;

const OFF_INDUSTRY_PATTERN = /\b(?:cơ\s*khí|chế\s*tạo\s*máy|gia\s*công\s*cnc|kim\s*loại|phay\s*cnc|tiện\s*cnc|hàn\s*xì|sắt\s*thép|chứng\s*khoán|cổ\s*phiếu|vốn\s*\d+\s*(?:tỷ|nghìn\s*tỷ)|bất\s*động\s*sản|vật\s*liệu\s*xây\s*dựng|xi\s*măng|điện\s*lạnh|nội\s*thất\s*gỗ)\b/i;
const GARMENT_IDENTITY_PATTERN = /\b(?:may\s*mặc|xưởng\s*may|nhà\s*may|dệt\s*may|vải\s*(?:thun|cotton|poly|dệt)|áo\s*(?:thun|polo|sơ\s*mi|khoác)|đồng\s*phục|thời\s*trang|in\s*(?:lụa|pet|chuyển\s*nhiệt|áo)|thêu\s*vi\s*tính|phụ\s*liệu\s*may|bo\s*cổ|khuy\s*nút|chỉ\s*may)\b/i;

const SPECIALTY_GARMENT_TERMS = [
  "Xưởng may gia công",
  "May áo polo",
  "May áo thun",
  "May đồng phục",
  "May quần",
  "Xưởng cắt",
  "In lụa",
  "In PET",
  "Thêu vi tính",
  "Xưởng dệt vải",
  "Cung cấp vải",
  "Bo cổ / phụ liệu",
  "Ủi & đóng gói",
];

function domainFromUrl(value: string): string {
  if (!value) return "";
  try {
    return new URL(value.startsWith("http") ? value : `https://${value}`).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return "";
  }
}

export function isNewsOrAggregatorDomain(url: string): boolean {
  const domain = domainFromUrl(url);
  if (!domain) return false;
  return NEWS_AND_PORTAL_DOMAINS.some((blocked) => domain === blocked || domain.endsWith(`.${blocked}`));
}

export function isOffIndustryMismatch(legalName: string, evidenceText: string, sourceTitle = ""): boolean {
  const titleAndName = `${legalName} ${sourceTitle}`;
  if (OFF_INDUSTRY_PATTERN.test(titleAndName) && !GARMENT_IDENTITY_PATTERN.test(legalName)) {
    return true;
  }
  const combined = `${titleAndName} ${evidenceText}`;
  return OFF_INDUSTRY_PATTERN.test(combined) && !GARMENT_IDENTITY_PATTERN.test(legalName);
}

export function isFacebookUrl(url: string): boolean {
  const domain = domainFromUrl(url);
  return domain === "facebook.com" || domain.endsWith(".facebook.com") || domain === "fb.com";
}

export function isAllowedFacebookB2BUrl(url: string): boolean {
  if (!isFacebookUrl(url)) return false;
  try {
    const parsed = new URL(url.startsWith("http") ? url : `https://${url}`);
    const path = parsed.pathname.toLowerCase();
    if (/^\/(?:login|recover|help|policies|watch|reel|reels|gaming|marketplace\/item|events\/|privacy|settings)/i.test(path)) {
      return false;
    }
    return path.length > 1;
  } catch {
    return false;
  }
}

export function buildFacebookGroupQueries(query: string, location: string, role: string): string[] {
  const cleanQuery = query.trim();
  const cleanLocation = location.trim();
  const roleHint =
    role === "MATERIAL_SUPPLIER"
      ? '"cung cấp" OR "xưởng dệt" OR "sỉ vải"'
      : role === "PACKAGING_FINISHER"
        ? '"ủi đóng gói" OR "hoàn thiện"'
        : '"nhận gia công" OR "xưởng may"';
  return [
    `site:facebook.com/groups ${cleanQuery} ${cleanLocation} (${roleHint})`,
    `site:facebook.com/groups "${cleanQuery}" "${cleanLocation}" zalo OR "09" OR "03" OR "07" OR "08"`,
    `site:facebook.com "${cleanQuery}" "${cleanLocation}" xưởng sdt OR zalo`,
  ];
}

export function extractFacebookWorkshopName(title: string, content: string, fallbackQuery = ""): string {
  const cleanedTitle = title
    .replace(/^\(\d+\+?\)\s*/g, "")
    .replace(/\s*\|\s*Facebook\s*$/i, "")
    .replace(/\s*[-–—]\s*(?:Bài viết|Posts|Photos|Videos|Home|Trang chủ).*$/i, "")
    .trim();

  // Nếu tiêu đề có dạng "Tên nhóm | Tên xưởng..." thì ưu tiên phần sau trước
  const titleParts = cleanedTitle.split(/\s*[|–—]\s*/).map((part) => part.trim()).filter(Boolean);
  for (const part of titleParts) {
    if (/^(?:hội|nhóm|group|cộng đồng|chợ)\b/i.test(part)) continue;
    const cleaned = cleanCompanyLegalName(part);
    if (cleaned && cleaned.length >= 4) return cleaned;
  }

  // Trích tên xưởng / công ty nếu nằm trong phần nội dung hoặc tiêu đề bài đăng nhóm
  const cleanedTitleNoGroup = titleParts.filter((part) => !/^(?:hội|nhóm|group|cộng đồng|chợ)\b/i.test(part)).join(" ");
  const body = `${cleanedTitleNoGroup}\n${content}`;
  const rawMatch = body.match(
    /\b((?:xưởng(?:\s+may|\s+in|\s+thêu|\s+cắt|\s+dệt|\s+gia\s+công)?|công\s*ty(?:\s+tnhh|\s+cổ\s*phần)?|cơ\s*sở(?:\s+may|\s+in|\s+thêu|\s+gia\s+công)?|nhà\s*may)\s+[^\n|,;!?()]{2,60})/i,
  )?.[1];
  const namedEntity = rawMatch
    ?.replace(/\s+(?:nhận\s+(?:đơn|may|gia\s*công)|chuyên\s+(?:hàng|may|nhận)|tại\s+|ở\s+|khu\s+vực|zalo|lh|sđt|sdt|liên\s*hệ|0\d{7,}).*$/i, "")
    .trim();
  if (namedEntity) {
    const cleaned = cleanCompanyLegalName(namedEntity);
    if (cleaned && cleaned.length >= 6 && !/^(?:hội|nhóm|group)\s+/i.test(cleaned)) {
      return cleaned;
    }
  }

  const lineAuthor = content
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line.length >= 4 && line.length <= 60 && !/^https?:\/\//i.test(line) && !/^(?:thích|bình luận|chia sẻ|like|comment|share)/i.test(line));
  if (lineAuthor) {
    const cleaned = cleanCompanyLegalName(lineAuthor);
    if (cleaned) return cleaned;
  }

  return fallbackQuery ? `Xưởng Facebook (${fallbackQuery})` : "";
}

export interface ParsedFacebookGroupPartner {
  legalName: string;
  phone: string;
  phones: string[];
  zaloPhone: string;
  address: string;
  province: string;
  district: string;
  capabilities: string[];
  facebookUrl: string;
  sourceUrl: string;
  sourceTitle: string;
  entityType: "COMPANY" | "HOUSEHOLD_BUSINESS" | "INDIVIDUAL_SELLER";
  companyIntroduction: string;
  confidence: number;
}

function inferCapabilitiesFromText(text: string, defaultRole: string): string[] {
  const lower = text.toLowerCase();
  const matched = SPECIALTY_GARMENT_TERMS.filter((term) => {
    const keywords = term.toLowerCase().split(/[\s/]+/).filter((w) => w.length >= 2);
    return keywords.some((kw) => lower.includes(kw));
  });
  if (matched.length > 0) return matched.slice(0, 5);
  if (defaultRole === "MATERIAL_SUPPLIER") return ["Nguồn vải / phụ liệu (Nhóm FB)"];
  if (defaultRole === "PACKAGING_FINISHER") return ["Ủi & đóng gói (Nhóm FB)"];
  return ["Gia công may mặc (Nhóm FB)"];
}

function extractAddressHint(text: string, fallbackLocation: string): { address: string; district: string; province: string } {
  const postal = cleanCompanyPostalAddress(text);
  const locMatch = text.match(/\b((?:q\.?\s*\d+|quận\s+[a-zA-ZÀ-ỹ0-9\s]{2,20}|huyện\s+[a-zA-ZÀ-ỹ0-9\s]{2,20}|tp\.?\s*hcm|hồ\s*chí\s*minh|bình\s*dương|đồng\s*nai|long\s*an|hà\s*nội|đà\s*nẵng)[^.\n|]{0,40})/i)?.[1]?.trim() ?? "";
  const address = postal || locMatch || fallbackLocation.trim();
  const district = address.match(/\b((?:quận|q\.?|huyện|thủ\s*đức)\s*[^\s,;]+(?:\s+[^\s,;]+)?)/i)?.[1]?.trim() ?? "";
  const province = /\b(?:hcm|hồ\s*chí\s*minh)\b/i.test(address)
    ? "TP.HCM"
    : address.match(/\b(bình\s*dương|đồng\s*nai|long\s*an|hà\s*nội|đà\s*nẵng)\b/i)?.[1]?.trim() ?? "";
  return { address, district, province };
}

/**
 * Tách một hoặc nhiều bài viết / bình luận copy từ Hội nhóm Facebook kín hoặc công khai
 * thành danh sách đối tác chuẩn hóa (tên xưởng, SĐT/Zalo, địa chỉ, link Facebook).
 */
export function parseFacebookGroupPosts(
  rawText: string,
  defaultLocation = "TP.HCM",
  defaultRole = "SATELLITE_PROCESSOR",
): ParsedFacebookGroupPartner[] {
  const trimmed = rawText.trim();
  if (!trimmed) return [];

  // Tách block theo dấu phân cách rõ ràng hoặc 2 dòng trống liên tiếp
  let blocks = trimmed
    .split(/\n\s*(?:---+|\*\*\*+|===+)\s*\n|\n{2,}/)
    .map((block) => block.trim())
    .filter((block) => block.length >= 10);

  // Nếu người dùng dán nhiều dòng mỗi dòng chứa 1 xưởng + 1 SĐT riêng, tách theo dòng
  if (blocks.length === 1) {
    const lines = blocks[0].split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    const linesWithPhone = lines.filter((line) => extractVietnamPhones(line).length > 0);
    if (linesWithPhone.length >= 2) {
      blocks = lines;
    }
  }

  const seenKeys = new Set<string>();
  const partners: ParsedFacebookGroupPartner[] = [];

  for (const block of blocks) {
    const phones = extractVietnamPhones(block, 5).map(normalizeVietnamPhone).filter(Boolean);
    const phone = phones[0] ?? "";
    const fbLink = block.match(/https?:\/\/(?:www\.|m\.)?(?:facebook\.com|fb\.com)\/[^\s)>]+/i)?.[0] ?? "";
    const hasWorkshopHint = /\b(?:xưởng|công\s*ty|cty|tnhh|cơ\s*sở|nhận\s*may|gia\s*công|chuyên\s*may|cung\s*cấp\s*vải|in\s*lụa|thêu)\b/i.test(block);

    // Cần ít nhất SĐT hoặc link Facebook + dấu hiệu năng lực ngành may
    if (!phone && (!fbLink || !hasWorkshopHint)) continue;

    const firstLine = block
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find((l) => l.length >= 3 && !/^https?:\/\//i.test(l) && !/^(?:thích|trả lời|phản hồi|xem thêm|\d+\s*(?:giờ|phút|ngày))/i.test(l)) ?? "";

    const rawName = extractFacebookWorkshopName(firstLine, block, phone ? `Zalo ${phone}` : "");
    const cleanName =
      rawName ||
      cleanCompanyLegalName(firstLine.replace(/0\d{8,10}/g, "").trim()) ||
      (phone ? `Xưởng gia công (${phone})` : "");

    if (!cleanName) continue;
    const dedupeKey = phone ? `phone:${phone}` : `name:${cleanName.toLowerCase()}`;
    if (seenKeys.has(dedupeKey)) continue;
    seenKeys.add(dedupeKey);

    const { address, district, province } = extractAddressHint(block, defaultLocation);
    const capabilities = inferCapabilitiesFromText(block, defaultRole);
    const isFormalCompany = /\b(?:công\s*ty|tnhh|cổ\s*phần|dntn)\b/i.test(cleanName);
    const entityType: ParsedFacebookGroupPartner["entityType"] = isFormalCompany
      ? "COMPANY"
      : /\b(?:xưởng|cơ\s*sở|nhà\s*may|hộ\s*kinh\s*doanh)\b/i.test(cleanName)
        ? "HOUSEHOLD_BUSINESS"
        : "INDIVIDUAL_SELLER";

    const zaloMatch = block.match(/zalo\s*[:#-]?\s*(0[\d.\s-]{8,13})/i)?.[1];
    const zaloPhone = zaloMatch ? normalizeVietnamPhone(zaloMatch) : phone;
    const fallbackUrl = fbLink || `https://www.facebook.com/search/top/?q=${encodeURIComponent(phone || cleanName)}`;

    partners.push({
      legalName: cleanName,
      phone,
      phones,
      zaloPhone,
      address,
      province,
      district,
      capabilities,
      facebookUrl: fbLink || fallbackUrl,
      sourceUrl: fallbackUrl,
      sourceTitle: firstLine.slice(0, 140) || cleanName,
      entityType,
      companyIntroduction: block.replace(/\s+/g, " ").trim().slice(0, 420),
      confidence: phone && address ? 86 : phone ? 76 : 62,
    });
  }

  return partners;
}
