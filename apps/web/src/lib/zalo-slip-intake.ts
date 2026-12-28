import type { CongDoanItem, LenhCat } from "./data/lenh-cat-store";
import {
  buildDefaultStageReceiveItems,
  parseOutsourceQrValue,
  type QrColorInputItem,
} from "./qr-gia-cong";

export type ZaloSlipSource = "zalo_oa" | "zalo_group" | "manual_upload";
export type ZaloSlipQueueStatus = "cho_duyet" | "da_cap_nhat" | "da_bo_qua" | "loi";
export type ZaloSlipExtractionMethod = "qr_exact" | "qr_plus_ai" | "ai_vision" | "text_only";

export interface ExtractedSlipData {
  lenhCatId?: string;
  stageId?: string;
  stageLabel?: string;
  maXuong?: string;
  tenXuong?: string;
  slDat?: number;
  slLoi?: number;
  donGiaVietTay?: number;
  thanhTienVietTay?: number;
  ngayGiaoVietTay?: string;
  ghiChu?: string;
  colorBreakdown?: Array<{ mau: string; slDat: number; slLoi?: number }>;
  confidence: number;
  extractionMethod: ZaloSlipExtractionMethod;
}

export interface ZaloSlipQueueItem {
  id: string;
  source: ZaloSlipSource;
  msgId?: string;
  imageSha256?: string;
  zaloUserId?: string;
  zaloSenderName?: string;
  zaloGroupId?: string;
  zaloGroupName?: string;
  rawText?: string;
  imageUrl?: string;
  qrDetectedUrl?: string;
  qrSigValid?: boolean;
  extracted: ExtractedSlipData;
  warnings: string[];
  matchedStageId?: string;
  matchedStageLabel?: string;
  matchedXuongMa?: string;
  matchedXuongTen?: string;
  eligibleForAutoApply?: boolean;
  status: ZaloSlipQueueStatus;
  createdAt: string;
  reviewedAt?: string;
  reviewedBy?: string;
  appliedKiemDemId?: string;
}

export interface ZaloOaIncomingEvent {
  eventName: string;
  msgId: string;
  senderId: string;
  senderName?: string;
  timestamp: number;
  text: string;
  imageUrls: string[];
}

const SHORTAGE_KEYWORDS = [
  "thiếu",
  "thieu",
  "lỗi",
  "loi",
  "hư",
  "rách",
  "bù",
  "tạm",
  "đợt 1",
  "dot 1",
  "còn lại",
  "con lai",
  "sửa lại",
];

export function hasShortageOrDefectHint(text?: string): boolean {
  const s = String(text || "").toLowerCase();
  if (!s) return false;
  return SHORTAGE_KEYWORDS.some((kw) => s.includes(kw));
}

/**
 * Chuẩn hóa payload webhook từ Zalo Official Account (`user_send_text`, `user_send_image`, ...).
 */
export function normalizeZaloOaWebhookBody(rawBody: unknown): ZaloOaIncomingEvent | null {
  if (!rawBody || typeof rawBody !== "object") return null;
  const body = rawBody as Record<string, any>;
  const eventName = String(body.event_name || "").trim();
  if (!eventName.startsWith("user_send_")) return null;

  const senderId = String(body.sender?.id || body.from_id || "").trim();
  const msgId = String(body.message?.msg_id || "").trim();
  if (!senderId || !msgId) return null;

  const text = String(body.message?.text || "").trim();
  const attachments = Array.isArray(body.message?.attachments) ? body.message.attachments : [];
  const imageUrls: string[] = [];

  for (const att of attachments) {
    if (!att || typeof att !== "object") continue;
    if (att.type === "image" || att.type === "file") {
      const url = String(att.payload?.url || att.payload?.thumbnail || "").trim();
      if (url && (att.type === "image" || /\.(png|jpe?g|webp)/i.test(url))) {
        imageUrls.push(url);
      }
    }
  }

  return {
    eventName,
    msgId,
    senderId,
    senderName: String(body.sender?.display_name || "").trim() || undefined,
    timestamp: Number(body.timestamp) || Date.now(),
    text,
    imageUrls,
  };
}

/**
 * Kiểm tra sự kiện webhook / ảnh phiếu đã được xử lý trước đó chưa (chống cộng đúp).
 */
export function isDuplicateSlipEvent(
  existingQueue: ReadonlyArray<Pick<ZaloSlipQueueItem, "msgId" | "imageSha256" | "status">>,
  candidate: { msgId?: string; imageSha256?: string }
): boolean {
  const msgId = String(candidate.msgId || "").trim();
  const sha = String(candidate.imageSha256 || "").trim();
  return existingQueue.some((item) => {
    if (item.status === "da_bo_qua") return false;
    if (msgId && item.msgId === msgId) return true;
    if (sha && item.imageSha256 && item.imageSha256 === sha) return true;
    return false;
  });
}

function findMatchingStage(
  lc: LenhCat,
  extracted: ExtractedSlipData
): CongDoanItem | undefined {
  const phanCong = Array.isArray(lc.phanCong) ? lc.phanCong : [];
  if (phanCong.length === 0) return undefined;

  if (extracted.stageId) {
    const exact = phanCong.find((p) => p.id === extracted.stageId);
    if (exact) return exact;
  }

  const maXuong = String(extracted.maXuong || "").trim().toUpperCase();
  if (maXuong) {
    const byWorkshop = phanCong.find((p) => String(p.nguoiMa || "").trim().toUpperCase() === maXuong);
    if (byWorkshop) return byWorkshop;
  }

  const stageHint = String(extracted.stageLabel || "").toLowerCase();
  if (stageHint) {
    if (stageHint.includes("in") || stageHint.includes("thêu") || stageHint.includes("dập")) {
      const found = phanCong.find(
        (p) =>
          p.id.toLowerCase().includes("in") ||
          p.tenCongDoan.toLowerCase().includes("in") ||
          p.tenCongDoan.toLowerCase().includes("thêu")
      );
      if (found) return found;
    }
    if (stageHint.includes("may") && stageHint.includes("quần")) {
      const found = phanCong.find((p) => p.id === "may_quan" || p.tenCongDoan.toLowerCase().includes("quần"));
      if (found) return found;
    }
    if (stageHint.includes("may")) {
      const found = phanCong.find((p) => p.id.toLowerCase().includes("may") || p.tenCongDoan.toLowerCase().includes("may"));
      if (found) return found;
    }
  }

  return phanCong.find((p) => p.trangThaiCD !== "hoan_thanh") || phanCong[0];
}

/**
 * Đối chiếu dữ liệu đọc được từ QR + AI Vision với Lệnh cắt thực tế, sinh cảnh báo sai lệch
 * và bảng số lượng theo từng màu sẵn sàng cho bước Duyệt / Auto-Apply.
 */
export function reconcileSlipWithOrder(args: {
  qrDetectedUrl?: string;
  aiExtracted?: Partial<ExtractedSlipData>;
  rawText?: string;
  order?: LenhCat | null;
}): {
  extracted: ExtractedSlipData;
  qrSigValid: boolean;
  warnings: string[];
  matchedStage?: CongDoanItem;
  colors: QrColorInputItem[];
  eligibleForAutoApply: boolean;
} {
  const { qrDetectedUrl, aiExtracted, rawText, order } = args;
  const warnings: string[] = [];

  const qrParsed = qrDetectedUrl ? parseOutsourceQrValue(qrDetectedUrl) : null;
  const qrPayload = qrParsed?.ok ? qrParsed.payload : undefined;
  const qrSigValid = Boolean(qrParsed?.sigValid);

  if (qrDetectedUrl && !qrSigValid) {
    warnings.push("Chữ ký QR không hợp lệ hoặc link bị chỉnh sửa.");
  }

  const lenhCatId = qrPayload?.lc || aiExtracted?.lenhCatId;
  const stageId = qrPayload?.st || aiExtracted?.stageId;
  const maXuong = qrPayload?.gc || aiExtracted?.maXuong;

  const extractionMethod: ZaloSlipExtractionMethod = qrPayload && aiExtracted?.lenhCatId
    ? "qr_plus_ai"
    : qrPayload
      ? "qr_exact"
      : aiExtracted?.lenhCatId
        ? "ai_vision"
        : "text_only";

  const confidence = qrSigValid
    ? Math.max(0.95, Number(aiExtracted?.confidence) || 0.96)
    : Number(aiExtracted?.confidence) || (lenhCatId ? 0.72 : 0.3);

  const extracted: ExtractedSlipData = {
    ...aiExtracted,
    lenhCatId: lenhCatId ? String(lenhCatId).toUpperCase() : undefined,
    stageId,
    maXuong: maXuong ? String(maXuong).toUpperCase() : undefined,
    confidence,
    extractionMethod,
  };

  if (hasShortageOrDefectHint(rawText) || hasShortageOrDefectHint(aiExtracted?.ghiChu)) {
    warnings.push("Có ghi chú báo thiếu hàng, sửa tay hoặc có sản phẩm lỗi — cần Kho kiểm tra trước khi chốt.");
  }

  if (!order) {
    if (extracted.lenhCatId) {
      warnings.push(`Chưa tìm thấy lệnh ${extracted.lenhCatId} trong bộ dữ liệu hiện tại.`);
    } else {
      warnings.push("Không nhận diện được Mã Lệnh Cắt (LC-...) từ ảnh/tin nhắn.");
    }
    return {
      extracted,
      qrSigValid,
      warnings,
      colors: [],
      eligibleForAutoApply: false,
    };
  }

  const matchedStage = findMatchingStage(order, extracted);
  if (!matchedStage) {
    warnings.push(`Lệnh ${order.id} không có công đoạn phù hợp.`);
    return { extracted, qrSigValid, warnings, colors: [], eligibleForAutoApply: false };
  }

  if (matchedStage.trangThaiCD === "hoan_thanh") {
    warnings.push(`Khâu "${matchedStage.tenCongDoan}" đã Hoàn thành trước đó (chặn cộng đúp).`);
  }

  if (
    maXuong &&
    matchedStage.nguoiMa &&
    maXuong.toUpperCase() !== String(matchedStage.nguoiMa).trim().toUpperCase()
  ) {
    warnings.push(
      `Mã xưởng trên phiếu (${maXuong}) khác xưởng được phân công (${matchedStage.nguoiMa} — ${matchedStage.nguoiTen}).`
    );
  }

  const stagePrice = Number(matchedStage.donGia) || 0;
  const handPrice = Number(extracted.donGiaVietTay) || 0;
  if (handPrice > 0 && stagePrice > 0 && handPrice !== stagePrice) {
    warnings.push(
      `Đơn giá viết tay (${handPrice.toLocaleString("vi-VN")}đ) khác đơn giá lệnh (${stagePrice.toLocaleString("vi-VN")}đ).`
    );
  }

  const baseColors = buildDefaultStageReceiveItems(order, matchedStage);
  const aiBreakdown = Array.isArray(extracted.colorBreakdown) ? extracted.colorBreakdown : [];
  const colors = baseColors.map((item) => {
    if (aiBreakdown.length === 0) return item;
    const normMau = item.mau.toLowerCase().trim();
    const matchedColor = aiBreakdown.find((c) => {
      const n = String(c.mau || "").toLowerCase().trim();
      return n === normMau || normMau.includes(n) || n.includes(normMau);
    });
    if (!matchedColor) return item;
    const slDat = Math.max(0, Math.round(Number(matchedColor.slDat) || 0));
    const slLoi =
      matchedColor.slLoi !== undefined
        ? Math.max(0, Math.round(Number(matchedColor.slLoi) || 0))
        : Math.max(0, item.tranSL - slDat);
    return { ...item, slDat, slLoi };
  });

  const totalTran = colors.reduce((s, c) => s + c.tranSL, 0);
  const aiTotalDat = Number(extracted.slDat) || 0;
  if (aiTotalDat > 0 && totalTran > 0 && aiTotalDat < totalTran && !hasShortageOrDefectHint(rawText)) {
    warnings.push(
      `SL đọc từ phiếu (${aiTotalDat}) ít hơn định mức khâu (${totalTran}) — kiểm tra giao từng đợt hoặc hàng lỗi.`
    );
  }

  const eligibleForAutoApply =
    qrSigValid &&
    confidence >= 0.9 &&
    warnings.length === 0 &&
    matchedStage.trangThaiCD !== "hoan_thanh";

  return {
    extracted: {
      ...extracted,
      stageId: matchedStage.id,
      stageLabel: matchedStage.tenCongDoan,
      maXuong: matchedStage.nguoiMa || extracted.maXuong,
      tenXuong: matchedStage.nguoiTen || extracted.tenXuong,
      slDat: extracted.slDat ?? colors.reduce((s, c) => s + c.slDat, 0),
      slLoi: extracted.slLoi ?? colors.reduce((s, c) => s + c.slLoi, 0),
    },
    qrSigValid,
    warnings,
    matchedStage,
    colors,
    eligibleForAutoApply,
  };
}
