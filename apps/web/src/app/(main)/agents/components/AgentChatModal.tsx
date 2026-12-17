"use client";

import { useEffect, useRef, useState } from "react";
import { Send, X, Loader2 } from "lucide-react";

const VY_QUICK_CHIPS = [
  "Giá trị của POLOMIMIN & MAN PJ",
  "Mặc có mát & bị xù lông không?",
  "Quy mô xưởng & Chứng nhận CR",
  "Chính sách Sỉ & Đại lý OEM",
];

interface ChatMsg {
  role: "user" | "assistant";
  content: string;
  meta?: string;
}

export function AgentChatModal({
  agentId,
  agentName,
  roleTitle,
  avatar,
  greeting,
  quickPrompts,
  onClose,
  onAfterMessage,
}: {
  agentId: string;
  agentName: string;
  roleTitle: string;
  avatar: string;
  greeting: string;
  quickPrompts: string[];
  onClose: () => void;
  onAfterMessage?: () => void;
}) {
  const isVy = agentId === "vy";
  const [sessionId] = useState(() => `dash-${agentId}-${Date.now()}`);
  const [messages, setMessages] = useState<ChatMsg[]>([
    {
      role: "assistant",
      content: isVy
        ? "Dạ em chào anh/chị ạ! Em là Vy (Mia), nhân viên tư vấn của POLOMIMIN & MAN PJ đây ạ. Anh/chị cần em tư vấn chất liệu vải, giá trị thương hiệu hay chính sách sỉ/OEM để em hỗ trợ mình nhé?"
        : greeting,
    },
  ]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, sending]);

  const chips = isVy ? VY_QUICK_CHIPS : quickPrompts.slice(0, 4);

  const handleSend = async (textOverride?: string) => {
    const q = (textOverride ?? input).trim();
    if (!q || sending) return;

    const nextHistory: ChatMsg[] = [...messages, { role: "user", content: q }];
    setMessages(nextHistory);
    if (!textOverride) setInput("");
    setSending(true);

    try {
      // Gửi tối đa 10 lượt chat gần nhất theo session
      const last10 = nextHistory.slice(-10).map((m) => ({
        role: m.role,
        content: m.content,
      }));

      const res = await fetch("/api/gateway/chat/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          agentId,
          sessionId,
          messages: last10,
        }),
      });
      const json = await res.json();

      if (json.ok) {
        const m = json.metadata;
        const metaText = `${m.model} · ${m.tokens.total_tokens} tok · ${m.latency_ms}ms${m.flags?.needs_money ? " · 💰 Cần duyệt chi" : ""}${m.flags?.need_human ? " · 👤 Cần người kiểm tra" : ""}`;
        setMessages((prev) => [
          ...prev,
          { role: "assistant", content: json.reply, meta: metaText },
        ]);
        onAfterMessage?.();
      } else {
        setMessages((prev) => [
          ...prev,
          {
            role: "assistant",
            content: `Dạ hiện hệ thống AI đang bận (${json.error || "lỗi kết nối"}). Anh/chị thử lại giúp em nhé!`,
          },
        ]);
      }
    } catch {
      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: "Không kết nối được /api/gateway/chat/." },
      ]);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 md:p-6 bg-slate-950/60 backdrop-blur-xs">
      <div className="w-full max-w-xl rounded-3xl border border-emerald-200 bg-white shadow-2xl overflow-hidden flex flex-col">
        {/* Header */}
        <div
          className={`px-4 py-3.5 text-white flex items-center justify-between gap-3 ${
            isVy
              ? "bg-gradient-to-r from-[#062E22] to-[#0A4F3C]"
              : "bg-gradient-to-r from-indigo-900 to-purple-800"
          }`}
        >
          <div className="flex items-center gap-3">
            <img
              src={avatar}
              alt={agentName}
              className="h-10 w-10 rounded-full border-2 border-emerald-300 object-cover bg-white"
            />
            <div>
              <div className="font-black text-sm">
                {isVy ? "Nhân viên tư vấn POLOMIMIN (Vy)" : agentName}
              </div>
              <div className="text-[11px] text-emerald-200 flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-emerald-400 inline-block" />
                {isVy ? "Trực tuyến · Hỗ trợ đối tác & khách hàng" : roleTitle}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-white/15 p-1.5 text-white hover:bg-white/25 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Messages */}
        <div className="p-4 space-y-3 h-[420px] max-h-[65vh] overflow-y-auto bg-slate-50">
          {messages.map((m, idx) => (
            <div
              key={idx}
              className={`flex flex-col ${m.role === "user" ? "items-end" : "items-start"}`}
            >
              <div
                className={`max-w-[85%] whitespace-pre-line rounded-2xl px-3.5 py-2.5 text-[13px] leading-relaxed ${
                  m.role === "user"
                    ? isVy
                      ? "bg-[#0A4F3C] text-white"
                      : "bg-indigo-600 text-white"
                    : "bg-white border border-slate-200 text-slate-800 shadow-2xs"
                }`}
              >
                {m.content}
              </div>
              {m.meta && (
                <span className="text-[10px] text-slate-400 mt-1 px-1 font-mono">
                  {m.meta}
                </span>
              )}
            </div>
          ))}

          {sending && (
            <div className="flex justify-start">
              <div className="rounded-2xl bg-white border border-slate-200 px-3.5 py-2 text-xs text-slate-500 italic inline-flex items-center gap-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                {isVy ? "Vy đang trả lời..." : `${agentName} đang xử lý...`}
              </div>
            </div>
          )}

          {/* Quick chips */}
          <div className="flex flex-wrap gap-1.5 pt-1">
            {chips.map((chip) => (
              <button
                key={chip}
                type="button"
                onClick={() => handleSend(chip)}
                className={`rounded-full border px-3 py-1.5 text-[11px] font-bold cursor-pointer transition ${
                  isVy
                    ? "border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-[#0A4F3C]"
                    : "border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700"
                }`}
              >
                {chip}
              </button>
            ))}
          </div>
          <div ref={endRef} />
        </div>

        {/* Input */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSend();
          }}
          className="border-t border-slate-200 bg-white p-3 flex items-center gap-2"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              isVy ? "Nhắn cho Vy POLOMIMIN..." : `Nhập câu hỏi cho ${agentName}...`
            }
            className="flex-1 rounded-xl border border-slate-200 px-3.5 py-2 text-[13px] focus:border-[#0A4F3C] focus:outline-none"
          />
          <button
            type="submit"
            disabled={sending}
            className={`rounded-xl p-2.5 text-white cursor-pointer disabled:opacity-50 ${
              isVy
                ? "bg-[#0A4F3C] hover:bg-[#083F30]"
                : "bg-indigo-600 hover:bg-indigo-700"
            }`}
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
}
