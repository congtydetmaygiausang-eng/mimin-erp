import { NextRequest, NextResponse } from "next/server";
import { getZaloConnectionStatus } from "@/lib/zalo/oa-client";
import {
  loadZaloSlipQueueServer,
  parseDataUrlToBuffer,
  processIncomingSlipServer,
  updateZaloSlipQueueStatusServer,
} from "@/lib/server/zalo-slip-server";
import type { ZaloSlipQueueStatus, ZaloSlipSource } from "@/lib/zalo-slip-intake";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const [queue, oaStatus] = await Promise.all([
      loadZaloSlipQueueServer(),
      getZaloConnectionStatus(req.nextUrl.origin),
    ]);
    const origin = req.nextUrl.origin.replace(/\/+$/, "");
    return NextResponse.json(
      {
        ok: true,
        items: queue.items,
        storageMode: queue.storageMode,
        oaStatus,
        webhookUrl: `${origin}/api/zalo/webhook/`,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Không tải được hàng đợi phiếu Zalo" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      imageDataUrl?: string;
      rawText?: string;
      source?: ZaloSlipSource;
      zaloSenderName?: string;
      zaloGroupName?: string;
      persist?: boolean;
    };

    if (!body?.imageDataUrl && !body?.rawText?.trim()) {
      return NextResponse.json(
        { ok: false, error: "Cần gửi ảnh phiếu hoặc nội dung tin nhắn." },
        { status: 400 }
      );
    }

    const parsedImg = body.imageDataUrl ? parseDataUrlToBuffer(body.imageDataUrl) : null;
    const result = await processIncomingSlipServer({
      source: body.source || "manual_upload",
      zaloSenderName: body.zaloSenderName,
      zaloGroupName: body.zaloGroupName,
      rawText: body.rawText,
      imageBuffer: parsedImg?.buffer,
      imageMimeType: parsedImg?.mimeType,
      persist: body.persist !== false,
    });

    return NextResponse.json({
      ok: true,
      duplicate: result.duplicate,
      item: result.item,
      reconciled: {
        qrSigValid: result.reconciled.qrSigValid,
        warnings: result.reconciled.warnings,
        colors: result.reconciled.colors,
        eligibleForAutoApply: result.reconciled.eligibleForAutoApply,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Lỗi xử lý phiếu ảnh" },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      id?: string;
      status?: ZaloSlipQueueStatus;
      reviewedBy?: string;
      appliedKiemDemId?: string;
    };
    if (!body?.id || !body?.status) {
      return NextResponse.json({ ok: false, error: "Thiếu id hoặc status" }, { status: 400 });
    }
    const res = await updateZaloSlipQueueStatusServer({
      id: body.id,
      status: body.status,
      reviewedBy: body.reviewedBy,
      appliedKiemDemId: body.appliedKiemDemId,
    });
    return NextResponse.json(res, { status: res.ok ? 200 : 500 });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Không cập nhật được trạng thái phiếu" },
      { status: 500 }
    );
  }
}
