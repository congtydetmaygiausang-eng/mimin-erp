import type { DirectSearchCandidate } from "@/lib/production-discovery";
import type { ProductionPartnerRole } from "@/lib/production-network";
import { safeParseStreamedJson } from "./agent-chat-contract";

export interface AgentCandidateItem extends DirectSearchCandidate {
  role: ProductionPartnerRole;
  roleLabel: string;
  resultIndex: number;
  searchQuery?: string;
  provider?: string;
}

export interface AgentTurnSeedItem {
  role: ProductionPartnerRole;
  candidate: DirectSearchCandidate;
  searchQuery: string;
  provider: string;
}

export interface AgentSearchResultsPayload {
  candidates: AgentCandidateItem[];
  diagnostics: unknown[];
  provider: string[];
  center?: {
    label: string;
    source: "GPS" | "ADDRESS";
    accuracy?: number;
    validationStatus: "VERIFIED";
    validationConfidence: "HIGH" | "MEDIUM";
    placeType: string;
    validatedAt: string;
  } | null;
  radiusKm?: number;
}

interface ChatMessagePayload {
  role: string;
  content: string | null;
  tool_calls?: Array<{
    id: string;
    type: string;
    function?: { name?: string; arguments?: string };
  }>;
  tool_call_id?: string;
}

export async function runAgentConversationTurn(params: {
  token: string;
  messages: ChatMessagePayload[];
  seedResults: AgentCandidateItem[] | DirectSearchCandidate[];
  fallbackRole: ProductionPartnerRole;
  activeRole?: ProductionPartnerRole;
  defaultQuery?: string;
  defaultProvider?: string;
  onToolProgress?: (label: string) => void;
  onSearchArgsParsed?: (args: Record<string, unknown>) => void;
}): Promise<{
  reply: string;
  results: AgentSearchResultsPayload | null;
  lastSearchArgs: Record<string, unknown> | null;
}> {
  const {
    token,
    messages: initialMessages,
    seedResults,
    fallbackRole,
    activeRole,
    defaultQuery = "",
    defaultProvider = "",
    onToolProgress,
    onSearchArgsParsed,
  } = params;

  const messages: ChatMessagePayload[] = [...initialMessages];
  let turnResults: AgentTurnSeedItem[] = seedResults.map((item) => {
    const asAgent = item as Partial<AgentCandidateItem>;
    return {
      role: asAgent.role ?? fallbackRole,
      candidate: item,
      searchQuery: asAgent.searchQuery ?? defaultQuery,
      provider: asAgent.provider ?? defaultProvider,
    };
  });

  let aggregatedResults: AgentSearchResultsPayload | null = null;
  let lastSearchArgs: Record<string, unknown> | null = null;
  let finalReply = "";
  let loopCount = 0;

  while (loopCount < 5) {
    loopCount += 1;
    const chatResponse = await fetch("/api/v1/mimin-group/agent/chat", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ messages, activeRole }),
    });

    const chatText = await chatResponse.text();
    const chatData = safeParseStreamedJson<{
      message?: ChatMessagePayload;
      error?: string;
    }>(chatText);

    if (!chatResponse.ok) {
      throw new Error(chatData?.error ?? `AI Agent lỗi (${chatResponse.status})`);
    }
    if (chatData?.error) {
      throw new Error(chatData.error);
    }

    const message = chatData?.message;
    if (!message) {
      throw new Error("Không nhận được phản hồi hợp lệ từ AI Agent");
    }
    messages.push(message);

    if (!message.tool_calls || message.tool_calls.length === 0) {
      finalReply = (message.content || "").trim() || "Đã xử lý xong.";
      break;
    }

    onToolProgress?.("Đang quét nguồn dữ liệu và đối chiếu hồ sơ đối tác...");

    const toolsResponse = await fetch("/api/v1/mimin-group/agent/tools", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ toolCalls: message.tool_calls, turnResults }),
    });

    const toolsText = await toolsResponse.text();
    const toolsData = safeParseStreamedJson<{
      toolMessages?: ChatMessagePayload[];
      turnResults?: AgentTurnSeedItem[];
      results?: AgentSearchResultsPayload | null;
      error?: string;
    }>(toolsText);

    if (!toolsResponse.ok) {
      throw new Error(toolsData?.error ?? `Thực thi tìm kiếm lỗi (${toolsResponse.status})`);
    }
    if (toolsData?.error) {
      throw new Error(toolsData.error);
    }

    if (Array.isArray(toolsData?.turnResults)) {
      turnResults = toolsData.turnResults;
    }
    if (Array.isArray(toolsData?.toolMessages)) {
      messages.push(...toolsData.toolMessages);
    }

    const searchCall = message.tool_calls.find((c) => c.function?.name === "search_partners");
    if (searchCall?.function?.arguments) {
      try {
        const parsedArgs = JSON.parse(searchCall.function.arguments) as Record<string, unknown>;
        lastSearchArgs = parsedArgs;
        onSearchArgsParsed?.(parsedArgs);
      } catch {
        // ignore invalid json args from model
      }
    }

    if (toolsData?.results) {
      aggregatedResults = toolsData.results;
    }
  }

  if (!finalReply) {
    finalReply =
      "Đã hoàn thành tìm kiếm. Anh có thể lọc kết quả ở cột bên phải hoặc nhắn thêm điều kiện để thu hẹp.";
  }

  return {
    reply: finalReply,
    results: aggregatedResults,
    lastSearchArgs,
  };
}
