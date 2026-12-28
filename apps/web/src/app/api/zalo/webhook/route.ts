import { after, NextRequest, NextResponse } from "next/server";
import { normalizeZaloOaWebhookBody } from "@/lib/zalo-slip-intake";
import {
  isZaloWebhookSecretConfigured,
  sendZaloOaTextMessage,
  verifyZaloOaWebhookSignature,
} from "@/lib/zalo/oa-client";

export const dynamic = "force-dynamic";
export const preferredRegion = "sin1";
export const maxDuration = 60;

/**
 * Endpoint kiểm tra kết nối Webhook từ Zalo Developers Dashboard.
 */
export async function GET() {
  return NextResponse.json({ ok: true, service: "mimin-erp-zalo-oa-webhook" });
}

/**
 * Nhận sự kiện Webhook khi xưởng gửi ảnh phiếu / nhắn tin vào Zalo OA POLOMIMIN.
 * - Phản hồi 200 OK tức thì (<100ms) để Zalo không timeout 408 hay retry nhiều lần.
 * - Xử lý tải ảnh, giải mã QR (`sharp` + `jsQR`), đọc AI Vision & lưu hàng đợi trong `after()`.
 */
export async function POST(req: NextRequest) {
  try {
    const rawBody = await req.text();
    if (!rawBody.trim()) {
      return NextResponse.json({ ok: true, ping: true });
    }

    let bodyObj: Record<string, unknown> = {};
    try {
      bodyObj = JSON.parse(rawBody) as Record<string, unknown>;
    } catch {
      return NextResponse.json({ ok: true, ping: true });
    }

    const sigHeader = req.headers.get("x-zevent-signature") || req.headers.get("X-ZEvent-Signature");
    if (sigHeader && isZaloWebhookSecretConfigured()) {
      const valid = verifyZaloOaWebhookSignature({
        rawBody,
        signatureHeader: sigHeader,
        appId: String(bodyObj.app_id || ""),
        timestamp: String(bodyObj.timestamp || ""),
      });
      if (!valid) {
        return NextResponse.json({ ok: false, error: "Invalid Zalo signature" }, { status: 401 });
      }
    }

    const event = normalizeZaloOaWebhookBody(bodyObj);
    if (!event || (event.imageUrls.length === 0 && !event.text)) {
      return NextResponse.json({ ok: true, ping: true });
    }

    after(async () => {
      try {
        let imageBuffer: Buffer | undefined;
        let imageMimeType = "image/jpeg";
        const remoteImageUrl = event.imageUrls[0];
        if (remoteImageUrl) {
          try {
            const imgRes = await fetch(remoteImageUrl);
            if (imgRes.ok) {
              imageMimeType = imgRes.headers.get("content-type") || "image/jpeg";
              imageBuffer = Buffer.from(await imgRes.arrayBuffer());
            }
          } catch (err) {
            console.warn("[zalo/webhook] Không tải được ảnh từ CDN Zalo:", err);
          }
        }

        const { processIncomingSlipServer } = await import("@/lib/server/zalo-slip-server");
        const { item, duplicate } = await processIncomingSlipServer({
          source: "zalo_oa",
          msgId: event.msgId,
          zaloUserId: event.senderId,
          zaloSenderName: event.senderName,
          rawText: event.text,
          imageBuffer,
          imageMimeType,
          remoteImageUrl,
          persist: true,
        });

        if (duplicate) return;

        const lcId = item.extracted.lenhCatId;
        const stageText = item.matchedStageLabel || item.extracted.stageLabel || "Gia công";
        const qtyText = item.extracted.slDat ? `${item.extracted.slDat} SP` : "";
        const replyText = lcId
          ? `✅ MIMIN ERP đã nhận phiếu ${lcId} (${stageText}${qtyText ? ` · ${qtyText}` : ""}). Bộ phận Kho sẽ kiểm nhận và cập nhật hoàn thành ngay ạ.`
          : imageBuffer
            ? "📸 MIMIN ERP đã nhận ảnh của anh/chị nhưng chưa đọc rõ mã QR / mã Lệnh Cắt. Anh/chị nhắn giúp em mã LC (vd: LC-2026-0426) hoặc chụp rõ góc trên bên phải của phiếu nhé!"
            : "";

        if (replyText) {
          await sendZaloOaTextMessage(event.senderId, replyText).catch(() => {});
        }
      } catch (bgErr) {
        console.error("[zalo/webhook] Background processing error:", bgErr);
      }
    });

    return NextResponse.json({ ok: true, queued: true, msgId: event.msgId });
  } catch (err) {
    console.error("[zalo/webhook] Error:", err);
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Webhook error" },
      { status: 500 }
    );
  }
}
