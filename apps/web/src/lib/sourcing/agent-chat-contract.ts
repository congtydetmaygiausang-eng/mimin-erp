export interface AgentChatMessage {
  role: "user" | "assistant";
  content: string;
}

export function buildAgentChatMessages(
  history: readonly AgentChatMessage[],
  currentMessage: string,
  maxHistoryMessages = 6,
): AgentChatMessage[] {
  const trimmed = currentMessage.trim();
  if (!trimmed) return [];

  return [
    ...history.slice(-maxHistoryMessages).map((message) => ({
      role: message.role,
      content: message.content,
    })),
    { role: "user" as const, content: trimmed },
  ];
}

/**
 * Safely parses JSON responses that may include leading/trailing whitespace
 * keepalive chunks emitted while streaming long server-side AI searches.
 */
export function safeParseStreamedJson<T = Record<string, unknown>>(rawText: string): T | null {
  const trimmed = rawText.trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed) as T;
  } catch {
    const firstBrace = trimmed.indexOf("{");
    const lastBrace = trimmed.lastIndexOf("}");
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      try {
        return JSON.parse(trimmed.slice(firstBrace, lastBrace + 1)) as T;
      } catch {
        return null;
      }
    }
    return null;
  }
}
