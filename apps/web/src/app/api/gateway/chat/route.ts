import { NextResponse } from "next/server";
import { deepSeekGateway } from "@/lib/ai/deepseek-gateway";
import type { ChatMessageInput } from "@/lib/ai/agent-defaults";

export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => ({}))) as {
      agentId?: string;
      sessionId?: string;
      userId?: string;
      message?: string;
      messages?: ChatMessageInput[];
      configOverride?: Record<string, unknown>;
    };

    const agentId = (body.agentId || "mavis").trim();
    const messages: ChatMessageInput[] =
      Array.isArray(body.messages) && body.messages.length > 0
        ? body.messages
        : body.message
          ? [{ role: "user", content: String(body.message) }]
          : [];

    if (messages.length === 0) {
      return NextResponse.json(
        { ok: false, error: "Thiếu messages hoặc message trong request body." },
        { status: 400 }
      );
    }

    const result = await deepSeekGateway.chat({
      agentId,
      sessionId: body.sessionId,
      userId: body.userId,
      messages,
      configOverride: body.configOverride,
    });

    return NextResponse.json(result, { status: result.ok ? 200 : 502 });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Lỗi nội bộ gateway" },
      { status: 500 }
    );
  }
}
