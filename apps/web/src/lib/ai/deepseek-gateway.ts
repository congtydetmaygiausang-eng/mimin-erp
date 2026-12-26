import "server-only";
import { supabaseAdmin, supabaseRead } from "@/lib/supabase/admin";
import {
  DEFAULT_AGENT_CONFIGS,
  type AgentConfigRecord,
  type GatewayChatInput,
  type GatewayChatResult,
  type LiveSyncSource,
} from "./agent-defaults";
import { runSmartDataSync } from "./smart-data-sync";

function estimateDeepSeekCostUsd(
  model: string,
  promptTokens: number,
  completionTokens: number
): number {
  const isReasoner = model.includes("reasoner");
  const inputRatePerM = isReasoner ? 0.55 : 0.27;
  const outputRatePerM = isReasoner ? 2.19 : 1.1;
  const cost =
    (promptTokens / 1_000_000) * inputRatePerM +
    (completionTokens / 1_000_000) * outputRatePerM;
  return Number(cost.toFixed(6));
}

function getDeepSeekEnv(): { apiKey: string; baseUrl: string } {
  const apiKey = (process.env.DEEPSEEK_API_KEY || "").trim();
  const baseUrl = (process.env.DEEPSEEK_BASE_URL || "https://api.deepseek.com")
    .trim()
    .replace(/\/+$/, "");
  return { apiKey, baseUrl };
}

const CLEAN_FORMAT_RULE =
  "QUY TẮC HIỂN THỊ BẮT BUỘC: Trả lời bằng tiếng Việt ngắn gọn, rõ ràng, dễ đọc cho người quản lý xưởng. TUYỆT ĐỐI KHÔNG dùng ký tự markdown như **, *, ##, ###, hoặc kẻ bảng |---|. Nêu rõ mã lệnh (ví dụ LC-2026-0342), số lượng, hạn giao, người phụ trách và hướng xử lý theo từng dòng ngắn.";

function sanitizeCleanReply(raw: string): string {
  const lines = raw
    .replace(/\*\*/g, "")
    .replace(/__/g, "")
    .replace(/`+/g, "")
    .split(/\r?\n/);

  const cleaned: string[] = [];
  for (let line of lines) {
    const trimmed = line.trim();
    // Bỏ dòng kẻ bảng markdown |---|---|
    if (/^\|?[\s:-]+\|[\s|:-]*$/.test(trimmed)) continue;
    // Bỏ dấu # tiêu đề markdown
    line = line.replace(/^\s{0,3}#{1,6}\s*/, "");
    // Chuyển dòng bảng | a | b | c | thành dạng gạch nối dễ đọc
    if (trimmed.startsWith("|") && trimmed.endsWith("|")) {
      const cells = trimmed
        .slice(1, -1)
        .split("|")
        .map((c) => c.trim())
        .filter(Boolean);
      if (cells.length > 0) {
        line = `• ${cells.join(" · ")}`;
      }
    } else {
      // Đổi dấu * đầu dòng thành •, bỏ * đơn lẻ còn sót
      line = line.replace(/^\s*\*\s+/, "• ").replace(/\*/g, "");
    }
    cleaned.push(line);
  }
  return cleaned.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

function mergeConfig(
  agentId: string,
  dbRow?: Partial<AgentConfigRecord> | null,
  override?: Partial<AgentConfigRecord>
): AgentConfigRecord {
  const base = DEFAULT_AGENT_CONFIGS[agentId] || {
    ...DEFAULT_AGENT_CONFIGS.mavis,
    agent_id: agentId,
    ten_agent: agentId,
  };
  const merged: AgentConfigRecord = {
    ...base,
    ...(dbRow || {}),
    ...(override || {}),
    agent_id: agentId,
    temperature: Number(override?.temperature ?? dbRow?.temperature ?? base.temperature),
    top_p: Number(override?.top_p ?? dbRow?.top_p ?? base.top_p),
    frequency_penalty: Number(
      override?.frequency_penalty ?? dbRow?.frequency_penalty ?? base.frequency_penalty
    ),
    presence_penalty: Number(
      override?.presence_penalty ?? dbRow?.presence_penalty ?? base.presence_penalty
    ),
    max_tokens: Number(override?.max_tokens ?? dbRow?.max_tokens ?? base.max_tokens),
    live_sync_sources: (override?.live_sync_sources ||
      dbRow?.live_sync_sources ||
      base.live_sync_sources) as LiveSyncSource[],
    allowed_tools: override?.allowed_tools || dbRow?.allowed_tools || base.allowed_tools,
    guardrails: override?.guardrails || dbRow?.guardrails || base.guardrails,
  };
  return merged;
}

class DeepSeekGatewayService {
  async listAgents(): Promise<AgentConfigRecord[]> {
    const db = supabaseAdmin || supabaseRead;
    const { data, error } = await db
      .from("agent_configs")
      .select("*")
      .order("agent_id", { ascending: true });

    if (!error && Array.isArray(data) && data.length > 0) {
      return data.map((row) => mergeConfig(String(row.agent_id), row as Partial<AgentConfigRecord>));
    }
    return Object.values(DEFAULT_AGENT_CONFIGS);
  }

  async getAgentConfig(agentId: string): Promise<AgentConfigRecord | null> {
    const id = agentId.trim();
    const db = supabaseAdmin || supabaseRead;
    const { data, error } = await db
      .from("agent_configs")
      .select("*")
      .eq("agent_id", id)
      .maybeSingle();

    if (!error && data) {
      return mergeConfig(id, data as Partial<AgentConfigRecord>);
    }
    return DEFAULT_AGENT_CONFIGS[id] ? mergeConfig(id) : null;
  }

  async updateAgentConfig(
    agentId: string,
    patch: Partial<AgentConfigRecord>
  ): Promise<{ ok: boolean; config?: AgentConfigRecord; error?: string }> {
    if (!supabaseAdmin) {
      return { ok: false, error: "Thiếu SUPABASE_SERVICE_ROLE_KEY trên server." };
    }
    const existing = await this.getAgentConfig(agentId);
    if (!existing) {
      return { ok: false, error: `Không tìm thấy agent "${agentId}".` };
    }
    const next = mergeConfig(agentId, existing, {
      ...patch,
      updated_at: new Date().toISOString(),
    });

    const { data, error } = await supabaseAdmin
      .from("agent_configs")
      .upsert(
        {
          agent_id: next.agent_id,
          ten_agent: next.ten_agent,
          vai_tro: next.vai_tro,
          model: next.model,
          temperature: next.temperature,
          top_p: next.top_p,
          frequency_penalty: next.frequency_penalty,
          presence_penalty: next.presence_penalty,
          max_tokens: next.max_tokens,
          system_prompt: next.system_prompt,
          live_sync_sources: next.live_sync_sources,
          allowed_tools: next.allowed_tools,
          guardrails: next.guardrails,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "agent_id" }
      )
      .select("*")
      .single();

    if (error) {
      return { ok: false, error: error.message };
    }
    return { ok: true, config: mergeConfig(agentId, data as Partial<AgentConfigRecord>) };
  }

  async testConnection(agentId: string): Promise<{
    ok: boolean;
    agent_id: string;
    model: string;
    latency_ms: number;
    tokens?: { prompt_tokens: number; completion_tokens: number; total_tokens: number };
    reply_preview?: string;
    error?: string;
  }> {
    const config = (await this.getAgentConfig(agentId)) || mergeConfig(agentId);
    const { apiKey, baseUrl } = getDeepSeekEnv();
    if (!apiKey) {
      return {
        ok: false,
        agent_id: config.agent_id,
        model: config.model,
        latency_ms: 0,
        error: "Chưa cấu hình DEEPSEEK_API_KEY trong môi trường server.",
      };
    }

    const startedAt = Date.now();
    try {
      const res = await fetch(`${baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: config.model,
          messages: [
            { role: "system", content: "Bạn là trợ lý kiểm tra kết nối. Trả lời đúng 1 câu ngắn." },
            { role: "user", content: `Xác nhận kết nối cho ${config.ten_agent}.` },
          ],
          max_tokens: 32,
          ...(config.model.includes("reasoner") ? {} : { temperature: 0.1 }),
        }),
      });

      const latencyMs = Date.now() - startedAt;
      if (!res.ok) {
        const errText = await res.text().catch(() => "");
        return {
          ok: false,
          agent_id: config.agent_id,
          model: config.model,
          latency_ms: latencyMs,
          error: `DeepSeek HTTP ${res.status}: ${errText.slice(0, 180)}`,
        };
      }

      const json = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
        usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
      };

      const promptTokens = Number(json.usage?.prompt_tokens || 0);
      const completionTokens = Number(json.usage?.completion_tokens || 0);
      const totalTokens = Number(json.usage?.total_tokens || promptTokens + completionTokens);

      return {
        ok: true,
        agent_id: config.agent_id,
        model: config.model,
        latency_ms: latencyMs,
        tokens: { prompt_tokens: promptTokens, completion_tokens: completionTokens, total_tokens: totalTokens },
        reply_preview: (json.choices?.[0]?.message?.content || "").trim(),
      };
    } catch (err) {
      return {
        ok: false,
        agent_id: config.agent_id,
        model: config.model,
        latency_ms: Date.now() - startedAt,
        error: err instanceof Error ? err.message : "Lỗi kết nối DeepSeek",
      };
    }
  }

  async chat(input: GatewayChatInput): Promise<GatewayChatResult> {
    const startedAt = Date.now();
    const agentId = (input.agentId || "mavis").trim();
    const dbConfig = await this.getAgentConfig(agentId);
    const config = mergeConfig(agentId, dbConfig, input.configOverride);

    const userMessages = (input.messages || []).filter((m) => m.role !== "system");
    const lastUserMessage =
      [...userMessages].reverse().find((m) => m.role === "user")?.content || "";

    // 1. Chạy Smart Data Sync 4 bước trước khi gửi lên DeepSeek
    const sync = await runSmartDataSync({
      agentId: config.agent_id,
      query: lastUserMessage,
      allowedSources: config.live_sync_sources,
    });

    const { apiKey, baseUrl } = getDeepSeekEnv();
    if (!apiKey) {
      return {
        ok: false,
        reply: "",
        error: "Chưa cấu hình DEEPSEEK_API_KEY trên server.",
        metadata: {
          agent: config.agent_id,
          ten_agent: config.ten_agent,
          model: config.model,
          tokens: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 },
          latency_ms: Date.now() - startedAt,
          estimated_cost_usd: 0,
          flags: { need_human: true, needs_money: false },
          live_sync: {
            sources_queried: sync.sourcesQueried,
            total_records: sync.totalRecords,
            warnings: sync.warnings,
          },
        },
      };
    }

    // 2. Ghép system_prompt + rule định dạng sạch + LIVE_SYNC_DATA + lịch sử chat
    const payloadMessages = [
      {
        role: "system" as const,
        content: `${config.system_prompt}\n\n${CLEAN_FORMAT_RULE}\n\n${sync.systemMessageJson}`,
      },
      ...userMessages.map((m) => ({
        role: m.role,
        content: m.content,
      })),
    ];

    const isReasoner = config.model.includes("reasoner");
    const effectiveMaxTokens =
      config.agent_id === "vy" ? config.max_tokens : Math.max(config.max_tokens, 700);
    const requestBody: Record<string, unknown> = {
      model: config.model,
      messages: payloadMessages,
      max_tokens: effectiveMaxTokens,
    };
    if (!isReasoner) {
      requestBody.temperature = config.temperature;
      requestBody.top_p = config.top_p;
      requestBody.frequency_penalty = config.frequency_penalty;
      requestBody.presence_penalty = config.presence_penalty;
    }

    // 3. Gọi DeepSeek Chat Completions API
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(requestBody),
    });

    const latencyMs = Date.now() - startedAt;

    if (!res.ok) {
      const errBody = await res.text().catch(() => "");
      return {
        ok: false,
        reply: "",
        error: `DeepSeek API lỗi (${res.status}): ${errBody.slice(0, 200)}`,
        metadata: {
          agent: config.agent_id,
          ten_agent: config.ten_agent,
          model: config.model,
          tokens: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 },
          latency_ms: latencyMs,
          estimated_cost_usd: 0,
          flags: { need_human: true, needs_money: false },
          live_sync: {
            sources_queried: sync.sourcesQueried,
            total_records: sync.totalRecords,
            warnings: sync.warnings,
          },
        },
      };
    }

    const data = (await res.json()) as {
      choices?: Array<{
        message?: { content?: string; reasoning_content?: string };
      }>;
      usage?: {
        prompt_tokens?: number;
        completion_tokens?: number;
        total_tokens?: number;
      };
    };

    const rawReply = (data.choices?.[0]?.message?.content || "").trim();
    const reply = sanitizeCleanReply(rawReply);
    const reasoning = data.choices?.[0]?.message?.reasoning_content?.trim();
    const promptTokens = Number(data.usage?.prompt_tokens || 0);
    const completionTokens = Number(data.usage?.completion_tokens || 0);
    const totalTokens = Number(data.usage?.total_tokens || promptTokens + completionTokens);
    const estimatedCostUsd = estimateDeepSeekCostUsd(config.model, promptTokens, completionTokens);

    const needsMoney =
      /chi tiền|thanh toán|tạm ứng|duyệt chi|chuyển khoản|công nợ|đề nghị chi/i.test(
        `${lastUserMessage}\n${reply}`
      );
    const needHuman =
      sync.needHuman ||
      /chuyển sang nhân viên|nhân viên hỗ trợ|không đủ dữ liệu|chưa có dữ liệu/i.test(reply);

    // 4. Ghi log vào agent_usage_logs + lưu chat_sessions / chat_messages
    if (supabaseAdmin) {
      try {
        await supabaseAdmin.from("agent_usage_logs").insert({
          agent_id: config.agent_id,
          session_id: input.sessionId || null,
          prompt_tokens: promptTokens,
          completion_tokens: completionTokens,
          total_tokens: totalTokens,
          latency_ms: latencyMs,
          estimated_cost_usd: estimatedCostUsd,
        });

        if (input.sessionId) {
          await supabaseAdmin.from("chat_sessions").upsert(
            {
              id: input.sessionId,
              agent_id: config.agent_id,
              user_id: input.userId || null,
              title: lastUserMessage.slice(0, 80) || config.ten_agent,
              updated_at: new Date().toISOString(),
            },
            { onConflict: "id" }
          );

          const toInsert = [];
          if (lastUserMessage) {
            toInsert.push({
              session_id: input.sessionId,
              role: "user",
              content: lastUserMessage,
              metadata: { agent_id: config.agent_id },
            });
          }
          if (reply) {
            toInsert.push({
              session_id: input.sessionId,
              role: "assistant",
              content: reply,
              metadata: {
                agent_id: config.agent_id,
                model: config.model,
                tokens: totalTokens,
                latency_ms: latencyMs,
                need_human: needHuman,
                needs_money: needsMoney,
              },
            });
          }
          if (toInsert.length > 0) {
            await supabaseAdmin.from("chat_messages").insert(toInsert);
          }
        }
      } catch {
        // Không làm sập response nếu ghi log phụ trợ gặp lỗi
      }
    }

    return {
      ok: true,
      reply,
      ...(reasoning ? { reasoning } : {}),
      metadata: {
        agent: config.agent_id,
        ten_agent: config.ten_agent,
        model: config.model,
        tokens: {
          prompt_tokens: promptTokens,
          completion_tokens: completionTokens,
          total_tokens: totalTokens,
        },
        latency_ms: latencyMs,
        estimated_cost_usd: estimatedCostUsd,
        flags: {
          need_human: needHuman,
          needs_money: needsMoney,
        },
        live_sync: {
          sources_queried: sync.sourcesQueried,
          total_records: sync.totalRecords,
          warnings: sync.warnings,
        },
      },
    };
  }
}

export const deepSeekGateway = new DeepSeekGatewayService();
