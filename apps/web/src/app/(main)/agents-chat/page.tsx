"use client";

import { useState, useEffect, useRef } from "react";
import { Send, Bot, User, Sparkles, MessageSquare, ArrowLeft, CheckCircle2, Trash2, Volume2, VolumeX, Settings2, ImagePlus, X, ExternalLink, Loader2, FileSpreadsheet } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AGENT_PERSONAS, AgentPersona, getDefaultAgentIdForRole } from "@/lib/agent-personas";
import { useSession } from "@/components/session-provider";
import { AgentCuttingOrderButtons, AgentStagesHeaderBar } from "@/components/AgentCuttingOrderButtons";
import { CameraCaptureButton } from "@/components/CameraCaptureButton";
import { fetchFormattedDailyReport } from "@/lib/ai/format-daily-report";
import { speakWithConfig, loadTtsConfig, saveTtsConfig } from "@/lib/tts-config";

interface VisionParsedAction {
  action_type:
    | "nhap_kho_vai"
    | "xuat_kho_vai"
    | "ghi_thu_chi"
    | "tao_lenh_can_tien"
    | "doc_thong_tin";
  title: string;
  summary: string;
  fields: Record<string, string | number>;
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Không đọc được file ảnh"));
    reader.readAsDataURL(file);
  });
}

interface Message {
  id: string;
  sender: "user" | "agent";
  text: string;
  imageUrl?: string;
  visionAction?: VisionParsedAction;
  visionExecuted?: boolean;
  visionResultLink?: string;
  timestamp: string;
}

// Ảnh avatar là ảnh nhân vật full-thân chụp trên phông màu riêng của từng
// agent (studio gray cho Mavis, cam nhạt cho Minh...) - object-cover center
// mặc định sẽ cắt trúng bụng/chân thay vì mặt. Card lớn dùng object-top +
// mask-image mờ dần phía dưới, nền card khớp tông màu ảnh gốc để chỗ mờ
// không bị lộ viền cắt cứng, tạo cảm giác "đã xoá phông" mà không cần tách
// nền pixel thật (không có công cụ tách nền AI trong môi trường này).
const AGENT_CARD_BG: Record<string, string> = {
  mavis: "bg-gradient-to-b from-slate-300 to-slate-400",
  minh: "bg-gradient-to-b from-orange-100 to-orange-200",
  lan: "bg-gradient-to-b from-stone-300 to-stone-400",
  ha: "bg-gradient-to-b from-pink-100 to-purple-200",
  vy: "bg-gradient-to-b from-slate-50 to-slate-200",
  "mimin-help": "bg-gradient-to-b from-rose-50 to-rose-100",
};
const AVATAR_FADE_MASK = "linear-gradient(to bottom, black 58%, transparent 96%)";

// Trước đây lịch sử chat chỉ nằm trong useState - refresh trang hoặc chuyển
// tab là mất sạch. Anh Sang yêu cầu giữ lại lịch sử tối đa 1 ngày, tự xoá
// sau đó, và có nút xoá tay bất cứ lúc nào. Lưu localStorage (không phải
// Supabase - đây là UI state cá nhân, chưa cần đồng bộ nhiều thiết bị).
const CHAT_HISTORY_KEY = "mimin_agents_chat_history_v1";
const CHAT_HISTORY_TTL_MS = 24 * 60 * 60 * 1000;

// Đọc to câu trả lời bằng Web Speech API (giọng trình duyệt, miễn phí, không
// cần API key) - anh Sang chọn phương án này thay vì TTS AI trả phí. Markdown
// (**đậm**, `code`, gạch đầu dòng...) trong câu trả lời phải bỏ trước khi đọc,
// không thì giọng đọc luôn cả ký tự "sao sao" nghe rất kỳ.
function stripMarkdownForSpeech(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^[-•]\s+/gm, "")
    .replace(/\n{2,}/g, ". ")
    .replace(/\n/g, " ")
    .trim();
}

// "Đã từng gặp agent này chưa" - QUYẾT ĐỊNH RIÊNG với lịch sử chat 24h ở trên:
// lịch sử tin nhắn có thể tự xoá sau 1 ngày, nhưng KHÔNG có nghĩa là "quên"
// đã từng làm việc với agent - giống nhân sự thật, không tự nhiên "quên mặt"
// đồng nghiệp chỉ vì qua 1 ngày. Lưu riêng, không có hạn.
const AGENTS_MET_KEY = "mimin_agents_met_v1";

function loadMetAgents(): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = localStorage.getItem(AGENTS_MET_KEY);
    const arr = raw ? (JSON.parse(raw) as string[]) : [];
    return new Set(Array.isArray(arr) ? arr : []);
  } catch {
    return new Set();
  }
}

function markAgentMet(agentId: string) {
  if (typeof window === "undefined") return;
  const met = loadMetAgents();
  if (met.has(agentId)) return;
  met.add(agentId);
  try {
    localStorage.setItem(AGENTS_MET_KEY, JSON.stringify(Array.from(met)));
  } catch {}
}

// Gọi /api/v1/orchestrator/query và trả về text thuần - dùng chung cho cả
// tin nhắn thật (handleSend) lẫn lời chào động theo dữ liệu (tier 3). Tách
// riêng để không lặp lại đoạn parse SSE của nhánh Gemini (mỗi dòng "data: "
// là 1 sự kiện nhỏ, không phải 1 khối JSON chat-completion duy nhất).
async function callOrchestrator(userId: string, content: string, agentId: string): Promise<string> {
  const isMavis = agentId === "mavis";
  const endpoint = isMavis ? "/api/orchestrator/route/" : "/api/gateway/chat/";
  const body = isMavis
    ? { query: content, userId, sessionId: `agents-chat-${agentId}` }
    : {
        agentId,
        userId,
        sessionId: `agents-chat-${agentId}`,
        messages: [{ role: "user", content }],
      };

  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.ok === false) {
    throw new Error(data.error || `HTTP ${res.status}`);
  }
  return String(data.reply || "Không có phản hồi");
}

// Lời chào "biết tình hình thật" (tier 3) - agent tự tra dữ liệu qua tool
// của mình rồi chào ngắn gọn theo đúng chuyên môn, thay vì câu chào ngắn
// tĩnh (greetingShort) không đổi. Chỉ áp dụng cho lần mở chat SAU (đã từng
// gặp) - lần đầu vẫn dùng greeting tĩnh để giới thiệu danh tính trước đã.
const DYNAMIC_GREETING_PROMPT =
  "Đây là tin nhắn tự động khi mở lại phiên chat, KHÔNG phải câu hỏi thật của người dùng - không trả lời như đang trả lời câu hỏi. Nếu có tool tra cứu dữ liệu thuộc chuyên môn của bạn, hãy dùng thử để xem hôm nay có gì đáng chú ý không. Sau đó chào ngắn gọn 1-2 câu đúng phong cách riêng của bạn (KHÔNG giới thiệu lại tên/vai trò vì đã từng nói chuyện rồi), chủ động nhắc điểm đáng chú ý nếu tìm thấy, và hỏi hôm nay muốn xử lý gì trước. Trả lời ngắn gọn, không dùng markdown.";

function loadStoredMessages(): { savedAt: number; messages: Record<string, Message[]> } | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(CHAT_HISTORY_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { savedAt: number; messages: Record<string, Message[]> };
    if (!parsed?.savedAt || Date.now() - parsed.savedAt > CHAT_HISTORY_TTL_MS) {
      localStorage.removeItem(CHAT_HISTORY_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export default function AgentsChatPage() {
  const { user } = useSession();
  const searchParams = useSearchParams();
  const agentsList = Object.values(AGENT_PERSONAS);
  const [selectedAgent, setSelectedAgent] = useState<AgentPersona>(agentsList[0]);
  const [autoSelected, setAutoSelected] = useState(false);

  // Gộp làm 1 effect (không tách 2 effect riêng): tách riêng bị race - cả 2
  // effect cùng chạy trong 1 lượt render với "autoSelected" đọc từ closure
  // CŨ (false), nên effect theo vai trò luôn ghi đè mất kết quả của effect
  // đọc ?agent= dù nó chạy sau và set autoSelected=true trước đó. Bấm card
  // agent ở Dashboard Agents (/agents) hoặc nút "Chat với..." ở trang chi
  // tiết đều điều hướng sang đây kèm ?agent=<id> - ưu tiên param này cao
  // nhất; chỉ dùng agent mặc định theo vai trò khi KHÔNG có param.
  useEffect(() => {
    if (autoSelected) return;
    const agentIdFromUrl = searchParams.get("agent");
    const promptFromUrl = searchParams.get("prompt");
    if (promptFromUrl) {
      setInput(promptFromUrl);
    }
    if (agentIdFromUrl) {
      const match = agentsList.find((a) => a.agent_id === agentIdFromUrl);
      if (match) {
        setSelectedAgent(match);
        setAutoSelected(true);
      }
      return;
    }
    if (!user) return;
    const defaultId = getDefaultAgentIdForRole(user.role);
    const match = agentsList.find((a) => a.agent_id === defaultId);
    if (match) setSelectedAgent(match);
    setAutoSelected(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, autoSelected, searchParams]);

  const [messages, setMessages] = useState<Record<string, Message[]>>(() => {
    const stored = loadStoredMessages();
    return (
      stored?.messages || {
        "mimin-orchestrator": [
          { id: "1", sender: "agent", text: "Xin chào! Tôi là Mavis, trợ lý AI điều phối tổng quan MIMIN ERP. Bạn cần hỗ trợ gì hôm nay?", timestamp: "10:00" },
        ],
      }
    );
  });
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [autoRead, setAutoRead] = useState(() => {
    if (typeof window === "undefined") return false;
    return loadTtsConfig().autoRead;
  });
  const [metAgents, setMetAgents] = useState<Set<string>>(() => loadMetAgents());
  // Lời chào tier 3 (theo dữ liệu thật) - KHÔNG persist, phải gọi lại mỗi
  // lần mở chat theo đúng yêu cầu, không lưu vĩnh viễn như lịch sử hội thoại.
  const [dynamicGreetings, setDynamicGreetings] = useState<Record<string, string>>({});
  const [greetingLoadingId, setGreetingLoadingId] = useState<string | null>(null);

  // Đọc to 1 tin nhắn bằng Web Speech API (giọng trình duyệt - miễn phí,
  // không cần API key, làm được ngay). Huỷ câu đang đọc trước khi đọc câu
  // mới, tránh chồng giọng khi bấm liên tục.
  const speak = (text: string, messageId: string) => {
    if (typeof window === "undefined" || !window.speechSynthesis) return;
    window.speechSynthesis.cancel();
    if (speakingId === messageId) {
      setSpeakingId(null);
      return;
    }
    setSpeakingId(messageId);
    speakWithConfig(
      text,
      undefined,
      () => setSpeakingId(null),
      () => setSpeakingId(null)
    );
  };

  // Tắt trang/đổi agent thì phải dừng giọng đọc đang phát dở, không để nó
  // tự đọc tiếp trong nền sau khi người dùng đã rời màn hình.
  useEffect(() => {
    return () => {
      if (typeof window !== "undefined" && window.speechSynthesis) window.speechSynthesis.cancel();
    };
  }, []);

  // Ghi lại mỗi khi tin nhắn đổi - giữ nguyên savedAt gốc nếu còn hạn (hết
  // đúng 24h kể từ tin nhắn đầu, không phải "24h kể từ lần chat gần nhất").
  useEffect(() => {
    if (typeof window === "undefined") return;
    const existing = loadStoredMessages();
    const savedAt = existing?.savedAt || Date.now();
    try {
      localStorage.setItem(CHAT_HISTORY_KEY, JSON.stringify({ savedAt, messages }));
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages]);

  const handleClearHistory = () => {
    if (!window.confirm("Xoá toàn bộ lịch sử chat với tất cả agent? Không thể hoàn tác.")) return;
    localStorage.removeItem(CHAT_HISTORY_KEY);
    setMessages({});
  };

  // Lời chào mở đầu (hiện trước khi gọi API):
  // - Lần ĐẦU gặp agent: giới thiệu đầy đủ (greeting), không gọi AI.
  // - Lần sau: đang tra dữ liệu (loading) -> chào "biết tình hình thật"
  //   (dynamicGreetings, tier 3) nếu gọi được -> rơi về chào ngắn tĩnh
  //   (greetingShort) nếu lỗi/chưa xong. Không lặp lại y hệt như đang nói
  //   chuyện với 1 agent duy nhất đổi avatar.
  const agentId = selectedAgent.agent_id;
  const hasRealHistory = !!messages[agentId]?.length;
  let initGreetingText = selectedAgent.greeting;
  let greetingIsLoading = false;
  if (metAgents.has(agentId)) {
    if (dynamicGreetings[agentId]) {
      initGreetingText = dynamicGreetings[agentId];
    } else if (greetingLoadingId === agentId) {
      greetingIsLoading = true;
      initGreetingText = "";
    } else {
      initGreetingText = selectedAgent.greetingShort;
    }
  }
  const currentMessages = hasRealHistory
    ? messages[agentId]
    : greetingIsLoading
    ? []
    : [{ id: "init", sender: "agent" as const, text: initGreetingText, timestamp: "Vừa xong" }];

  // Chào theo dữ liệu thật (tier 3) - chỉ cho agent đã từng gặp, và chỉ khi
  // chưa có hội thoại thật nào trong phiên hiện tại (không ghi đè lịch sử
  // đang xem). Không lưu vào messages[] persisted - phải gọi lại MỖI LẦN mở
  // chat như anh Sang yêu cầu, không phải 1 lần duy nhất rồi lưu mãi.
  useEffect(() => {
    if (!metAgents.has(agentId)) return;
    if (hasRealHistory) return;
    if (dynamicGreetings[agentId]) return;
    if (greetingLoadingId === agentId) return;

    let cancelled = false;
    setGreetingLoadingId(agentId);
    callOrchestrator(user?.email || "guest", DYNAMIC_GREETING_PROMPT, agentId)
      .then((text) => {
        if (cancelled || !text) return;
        setDynamicGreetings((prev) => ({ ...prev, [agentId]: text }));
        if (autoRead) speak(text, `dyn-greeting-${agentId}`);
      })
      .catch(() => {
        // Im lặng rơi về greetingShort tĩnh - không cần báo lỗi cho 1 lời chào phụ.
      })
      .finally(() => {
        if (!cancelled) setGreetingLoadingId((id) => (id === agentId ? null : id));
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agentId, metAgents, hasRealHistory]);

  const [attachedImage, setAttachedImage] = useState<string | null>(null);
  const [executingId, setExecutingId] = useState<string | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);

  const handleImageFile = async (file?: File | null) => {
    if (!file || !file.type.startsWith("image/")) return;
    try {
      const dataUrl = await fileToDataUrl(file);
      setAttachedImage(dataUrl);
    } catch {
      /* ignore */
    }
  };

  const handlePaste = async (e: React.ClipboardEvent) => {
    const items = Array.from(e.clipboardData?.items || []);
    const imgItem = items.find((it) => it.type.startsWith("image/"));
    if (imgItem) {
      e.preventDefault();
      await handleImageFile(imgItem.getAsFile());
    }
  };

  const handleExecuteVisionAction = async (msgId: string, action: VisionParsedAction) => {
    setExecutingId(msgId);
    try {
      const res = await fetch("/api/agents/vision-import/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          agentId: selectedAgent.agent_id,
          instruction: action.title,
          confirmExecute: true,
          parsedAction: action,
        }),
      });
      const json = await res.json();
      setMessages((prev) => ({
        ...prev,
        [selectedAgent.agent_id]: (prev[selectedAgent.agent_id] || []).map((m) =>
          m.id === msgId
            ? {
                ...m,
                visionExecuted: Boolean(json.ok),
                visionResultLink: json.link,
                text: json.ok
                  ? `${m.text}\n\n✅ ${json.message}`
                  : `${m.text}\n\n⚠️ ${json.message || json.error || "Chưa nhập liệu được"}`,
              }
            : m
        ),
      }));
    } catch {
      /* ignore */
    } finally {
      setExecutingId(null);
    }
  };

  const handleSendDailyReport = async () => {
    if (loading) return;
    const now = new Date().toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
    setMessages((prev) => ({
      ...prev,
      [selectedAgent.agent_id]: [
        ...(prev[selectedAgent.agent_id] || []),
        {
          id: Date.now().toString(),
          sender: "user",
          text: "Gửi bảng báo cáo tổng hợp hôm nay của tất cả bộ phận",
          timestamp: now,
        },
      ],
    }));
    setLoading(true);
    try {
      const report = await fetchFormattedDailyReport();
      setMessages((prev) => ({
        ...prev,
        [selectedAgent.agent_id]: [
          ...(prev[selectedAgent.agent_id] || []),
          {
            id: (Date.now() + 1).toString(),
            sender: "agent",
            text: report.text,
            timestamp: new Date().toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" }),
          },
        ],
      }));
    } finally {
      setLoading(false);
    }
  };

  const handleSend = async () => {
    if ((!input.trim() && !attachedImage) || loading) return;
    const userText = input.trim() || "Đọc ảnh này và đề xuất nhập liệu giúp anh";
    const imgToSend = attachedImage;
    const now = new Date().toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });

    const userMsg: Message = {
      id: Date.now().toString(),
      sender: "user",
      text: userText,
      ...(imgToSend ? { imageUrl: imgToSend } : {}),
      timestamp: now,
    };

    setMessages((prev) => {
      const existing = prev[selectedAgent.agent_id] || [];
      const greetingMsg: Message[] =
        existing.length === 0 && initGreetingText
          ? [{ id: `greeting-${selectedAgent.agent_id}`, sender: "agent", text: initGreetingText, timestamp: "Vừa xong" }]
          : [];
      return {
        ...prev,
        [selectedAgent.agent_id]: [...greetingMsg, ...existing, userMsg],
      };
    });
    markAgentMet(selectedAgent.agent_id);
    setMetAgents((prev) => (prev.has(selectedAgent.agent_id) ? prev : new Set(prev).add(selectedAgent.agent_id)));
    setInput("");
    setAttachedImage(null);
    setLoading(true);

    try {
      if (imgToSend) {
        const res = await fetch("/api/agents/vision-import/", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            agentId: selectedAgent.agent_id,
            instruction: userText,
            imageDataUrl: imgToSend,
          }),
        });
        const json = await res.json();
        const ts = new Date().toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
        if (json.ok && json.parsedAction) {
          const act = json.parsedAction as VisionParsedAction;
          const fieldLines = Object.entries(act.fields || {})
            .filter(([, v]) => v !== "" && v !== null && v !== undefined)
            .map(([k, v]) => `• ${k}: ${v}`)
            .join("\n");
          const replyText = `${act.title}\n${act.summary}${fieldLines ? `\n\nDữ liệu trích xuất:\n${fieldLines}` : ""}`;
          setMessages((prev) => ({
            ...prev,
            [selectedAgent.agent_id]: [
              ...(prev[selectedAgent.agent_id] || []),
              {
                id: (Date.now() + 1).toString(),
                sender: "agent",
                text: replyText,
                visionAction: act.action_type !== "doc_thong_tin" ? act : undefined,
                timestamp: ts,
              },
            ],
          }));
        } else {
          setMessages((prev) => ({
            ...prev,
            [selectedAgent.agent_id]: [
              ...(prev[selectedAgent.agent_id] || []),
              {
                id: (Date.now() + 1).toString(),
                sender: "agent",
                text: `Chưa đọc được ảnh (${json.error || "lỗi kết nối"}). Anh thử gửi ảnh rõ hơn giúp em nhé!`,
                timestamp: ts,
              },
            ],
          }));
        }
        return;
      }
      // Gọi đúng API route thật (server-side, đọc key bí mật đúng cách) - trước đây
      // trang này gọi callAgentV2() chạy thẳng trong trình duyệt, đọc
      // process.env.DEEPSEEK_API_KEY phía client luôn ra rỗng (Next.js không đưa
      // biến môi trường không có tiền tố NEXT_PUBLIC_ vào bundle client, đúng theo
      // bảo mật) -> mọi câu hỏi đều rơi vào nhánh mock, không bao giờ gọi AI thật.
      // FloatingAI.tsx đã dùng đúng route /api/v1/orchestrator/query này từ trước.
      const responseText = await callOrchestrator(user?.email || "guest", userText, selectedAgent.agent_id);

      const agentMsg: Message = {
        id: (Date.now() + 1).toString(),
        sender: "agent",
        text: responseText,
        timestamp: new Date().toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" }),
      };

      setMessages((prev) => ({
        ...prev,
        [selectedAgent.agent_id]: [...(prev[selectedAgent.agent_id] || []), agentMsg],
      }));
      if (autoRead) speak(agentMsg.text, agentMsg.id);
    } catch (e: any) {
      console.error(e);
      const errMsg: Message = {
        id: (Date.now() + 1).toString(),
        sender: "agent",
        text: `❌ Lỗi khi gọi AI: ${e?.message || "Không rõ nguyên nhân"}`,
        timestamp: new Date().toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" }),
      };
      setMessages((prev) => ({
        ...prev,
        [selectedAgent.agent_id]: [...(prev[selectedAgent.agent_id] || []), errMsg],
      }));
    } finally {
      setLoading(false);
    }
  };

  // Vào chat qua ?agent=<id> (bấm card ở Dashboard Agents hoặc nút "Chat
  // với...") -> xem như đang vào 1-1 riêng với agent đó, ẩn thanh 6 agent
  // bên trái cho gọn màn hình (theo yêu cầu anh Sang), thay vì luôn hiện
  // switcher. Vào thẳng /agents-chat (không kèm param) vẫn giữ switcher như
  // cũ để người dùng tự do chuyển qua lại giữa các agent.
  const isFocusedChat = !!searchParams.get("agent");

  return (
    <div className="flex h-[calc(100vh-80px)] bg-slate-50">
      {/* Sidebar Danh sách 9 Agent - ẩn khi vào chat riêng 1 agent (focused) */}
      <div className={`w-80 bg-white border-r border-slate-200 flex-col ${isFocusedChat ? "hidden" : "flex"}`}>
        <div className="p-4 border-b border-slate-200">
          <div className="flex items-center justify-between">
            <Link href="/agents" className="text-xs text-sky-600 flex items-center gap-1 font-semibold mb-2 hover:underline">
              <ArrowLeft className="w-3.5 h-3.5" /> Dashboard Agents
            </Link>
            <button
              onClick={handleClearHistory}
              title="Xoá lịch sử chat (lưu tối đa 1 ngày)"
              className="text-xs text-slate-400 hover:text-rose-600 flex items-center gap-1 mb-2 transition"
            >
              <Trash2 className="w-3.5 h-3.5" /> Xoá lịch sử
            </button>
          </div>
          <h2 className="font-bold text-slate-800 text-lg flex items-center gap-2">
            <Bot className="w-5 h-5 text-sky-500" /> Chat {agentsList.length} Nhân viên AI
          </h2>
          <p className="text-xs text-slate-500">Chọn nhân viên AI để trao đổi trực tiếp · lưu lịch sử tối đa 1 ngày</p>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-3">
          {agentsList.map((agent) => {
            const isSelected = selectedAgent.agent_id === agent.agent_id;
            const isImg = agent.avatar.startsWith("/avatars/");
            const isReplyingHere = loading && isSelected;
            return (
              <button
                key={agent.agent_id}
                onClick={() => setSelectedAgent(agent)}
                className={`w-full text-left rounded-2xl transition flex items-stretch overflow-hidden border ${
                  isSelected ? "border-sky-300 shadow-md ring-2 ring-sky-100" : "border-slate-200 hover:border-slate-300 hover:shadow-sm"
                }`}
              >
                <div className={`relative w-20 shrink-0 overflow-hidden ${AGENT_CARD_BG[agent.agent_id] || "bg-slate-100"}`}>
                  {isImg ? (
                    <img
                      src={agent.avatar}
                      alt={agent.name}
                      className="absolute inset-0 w-full h-full object-cover object-top"
                      style={{ maskImage: AVATAR_FADE_MASK, WebkitMaskImage: AVATAR_FADE_MASK }}
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-4xl">{agent.avatar}</div>
                  )}
                  {isReplyingHere && (
                    <span className="absolute inset-0 ring-4 ring-sky-400/70 rounded-none animate-pulse" />
                  )}
                </div>
                <div className={`flex-1 min-w-0 p-3 flex flex-col justify-center gap-1 ${isSelected ? "bg-sky-50" : "bg-white"}`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-sm text-slate-900 truncate">{agent.name}</span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-mono uppercase shrink-0">
                      {agent.provider}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 truncate">{agent.role_title}</div>
                  {isReplyingHere && (
                    <div className="text-[11px] text-sky-600 font-medium flex items-center gap-1">
                      <Sparkles className="w-3 h-3 animate-spin" /> Đang trả lời...
                    </div>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Giao diện Chat chính */}
      <div className="flex-1 flex flex-col">
        {/* Header Agent đang chọn - "hero card" full chiều rộng, theo đúng tông
            màu phông ảnh của agent (khớp card bên sidebar) thay vì thanh nhỏ
            trung tính trước đây - bấm card nào bên trái, cả khung chat đổi
            "danh tính" theo agent đó. */}
        <div className={`relative overflow-hidden border-b border-slate-200 shadow-sm ${AGENT_CARD_BG[selectedAgent.agent_id] || "bg-white"}`}>
          {isFocusedChat && (
            <div className="px-6 pt-3">
              <Link
                href="/agents"
                className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 bg-white/50 hover:bg-white/70 px-2.5 py-1 rounded-full transition"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> Dashboard Agents
              </Link>
            </div>
          )}
          <div className="relative flex items-center gap-4 px-6 py-5">
            <button
              onClick={() => speak(initGreetingText || selectedAgent.greetingShort, `intro-${selectedAgent.agent_id}`)}
              title="Bấm để nghe agent tự giới thiệu"
              className="relative w-20 h-20 rounded-2xl bg-white/40 flex items-center justify-center overflow-hidden shrink-0 ring-2 ring-white/70 shadow-md text-4xl cursor-pointer hover:ring-sky-300 transition group/avatar"
            >
              {selectedAgent.avatar.startsWith("/avatars/") ? (
                <img src={selectedAgent.avatar} alt={selectedAgent.name} className="w-full h-full object-cover object-top" />
              ) : (
                selectedAgent.avatar
              )}
              <span className="absolute inset-0 bg-black/0 group-hover/avatar:bg-black/20 flex items-center justify-center transition">
                <Volume2 className={`w-6 h-6 text-white opacity-0 group-hover/avatar:opacity-100 transition ${speakingId === `intro-${selectedAgent.agent_id}` ? "opacity-100 animate-pulse" : ""}`} />
              </span>
            </button>
            <div>
              <h3 className="font-extrabold text-slate-900 text-xl flex items-center gap-2 drop-shadow-sm">
                {selectedAgent.name} <span className="text-sm text-slate-700 font-medium">({selectedAgent.role_title})</span>
              </h3>
              <div className="flex items-center gap-2 text-xs text-slate-700 mt-1">
                <span className="flex items-center gap-1 text-emerald-700 font-semibold bg-white/50 px-2 py-0.5 rounded-full">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Sẵn sàng
                </span>
                <span className="bg-white/50 px-2 py-0.5 rounded-full">Model: <b>{selectedAgent.model}</b></span>
              </div>
            </div>
            <div className="hidden xl:flex flex-1 min-w-0 px-2">
              <AgentStagesHeaderBar />
            </div>
            <button
              onClick={() => {
                if (autoRead && typeof window !== "undefined") window.speechSynthesis?.cancel();
                const next = !autoRead;
                setAutoRead(next);
                saveTtsConfig({ autoRead: next });
              }}
              title={autoRead ? "Đang tự động đọc câu trả lời - bấm để tắt" : "Bật tự động đọc câu trả lời bằng giọng nói"}
              className={`ml-auto xl:ml-0 shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition ${
                autoRead ? "bg-sky-600 text-white shadow" : "bg-white/50 text-slate-700 hover:bg-white/70"
              }`}
            >
              {autoRead ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
              {autoRead ? "Đang đọc tự động" : "Đọc tự động"}
            </button>
            <button
              onClick={() => window.dispatchEvent(new Event("mimin_toggle_voice_config"))}
              title="Cài đặt giọng đọc AI"
              className="shrink-0 flex items-center gap-1 px-2 py-1.5 rounded-full text-xs font-semibold transition bg-white/50 text-slate-700 hover:bg-white/70"
            >
              <Settings2 className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="xl:hidden mt-2.5 pt-2 border-t border-white/30">
            <AgentStagesHeaderBar />
          </div>
        </div>

        {/* Khung tin nhắn */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {greetingIsLoading && (
            <div className="flex gap-3">
              <div className="w-8 h-8 rounded-full overflow-hidden shrink-0">
                {selectedAgent.avatar.startsWith("/avatars/") ? (
                  <img src={selectedAgent.avatar} alt={selectedAgent.name} className="w-full h-full object-cover object-top" />
                ) : (
                  <div className="w-full h-full bg-sky-500 text-white flex items-center justify-center"><Bot className="w-4 h-4" /></div>
                )}
              </div>
              <div className="bg-white border border-slate-200 rounded-2xl p-4 text-xs text-slate-500 shadow-sm flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-sky-500 animate-spin" />
                <span>{selectedAgent.name} đang xem tình hình hôm nay...</span>
              </div>
            </div>
          )}
          {currentMessages.map((msg) => {
            const isUser = msg.sender === "user";
            const isAgentImg = !isUser && selectedAgent.avatar.startsWith("/avatars/");
            return (
              <div key={msg.id} className={`flex gap-3 ${isUser ? "flex-row-reverse" : ""}`}>
                <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 overflow-hidden ${isUser ? "bg-slate-200 text-slate-700" : "bg-sky-500 text-white"}`}>
                  {isUser ? (
                    <User className="w-4 h-4" />
                  ) : isAgentImg ? (
                    <img src={selectedAgent.avatar} alt={selectedAgent.name} className="w-full h-full object-cover object-top" />
                  ) : (
                    <Bot className="w-4 h-4" />
                  )}
                </div>
                <div className={`max-w-xl rounded-2xl p-4 text-sm ${isUser ? "bg-sky-500 text-white" : "bg-white border border-slate-200 text-slate-800 shadow-sm"}`}>
                  {msg.imageUrl && (
                    <img
                      src={msg.imageUrl}
                      alt="Ảnh gửi Agent"
                      className="mb-2 max-h-52 rounded-xl border border-white/20 object-contain bg-black/10"
                    />
                  )}
                  <div className="whitespace-pre-wrap leading-relaxed">{msg.text}</div>
                  {!isUser && msg.visionAction && !msg.visionExecuted && (
                    <div className="mt-2">
                      <button
                        type="button"
                        disabled={executingId === msg.id}
                        onClick={() => void handleExecuteVisionAction(msg.id, msg.visionAction!)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 text-xs font-bold shadow-sm cursor-pointer disabled:opacity-60"
                      >
                        {executingId === msg.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        )}
                        <span>Xác nhận nhập liệu vào ERP</span>
                      </button>
                    </div>
                  )}
                  {!isUser && msg.visionResultLink && (
                    <div className="mt-1.5">
                      <Link
                        href={msg.visionResultLink}
                        className="inline-flex items-center gap-1 rounded-xl bg-teal-600 hover:bg-teal-700 text-white px-2.5 py-1 text-[11px] font-bold"
                      >
                        <span>Mở trang kiểm tra dữ liệu</span>
                        <ExternalLink className="w-3 h-3" />
                      </Link>
                    </div>
                  )}
                  {!isUser && <AgentCuttingOrderButtons text={msg.text} />}
                  <div className={`flex items-center gap-2 mt-1 ${isUser ? "justify-end" : "justify-between"}`}>
                    {!isUser && (
                      <button
                        onClick={() => speak(msg.text, msg.id)}
                        title={speakingId === msg.id ? "Dừng đọc" : "Đọc to tin nhắn này"}
                        className={`flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded transition ${
                          speakingId === msg.id ? "bg-sky-100 text-sky-700" : "text-slate-400 hover:text-sky-600 hover:bg-sky-50"
                        }`}
                      >
                        {speakingId === msg.id ? <Volume2 className="w-3 h-3 animate-pulse" /> : <Volume2 className="w-3 h-3" />}
                      </button>
                    )}
                    <div className={`text-[10px] ${isUser ? "text-sky-100" : "text-slate-400"}`}>
                      {msg.timestamp}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
          {loading && (
            <div className="flex gap-3">
              <div className="relative w-8 h-8 rounded-full bg-sky-500 text-white flex items-center justify-center shrink-0 overflow-hidden">
                {selectedAgent.avatar.startsWith("/avatars/") ? (
                  <img src={selectedAgent.avatar} alt={selectedAgent.name} className="w-full h-full object-cover object-top" />
                ) : (
                  <Bot className="w-4 h-4" />
                )}
                <span className="absolute inset-0 rounded-full ring-2 ring-sky-400 animate-ping" />
              </div>
              <div className="bg-white border border-slate-200 rounded-2xl p-4 text-xs text-slate-500 shadow-sm flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-sky-500 animate-spin" />
                <span>{selectedAgent.name} đang suy nghĩ...</span>
              </div>
            </div>
          )}
        </div>

        {/* Khung nhập liệu */}
        <div onPaste={handlePaste} className="p-4 bg-white border-t border-slate-200 space-y-2.5">
          {attachedImage && (
            <div className="flex items-center gap-3 rounded-xl bg-slate-50 border border-emerald-400 p-2.5">
              <div className="relative shrink-0">
                <img
                  src={attachedImage}
                  alt="Ảnh chuẩn bị gửi"
                  className="h-14 w-14 rounded-lg object-cover border border-emerald-400"
                />
                <button
                  type="button"
                  onClick={() => setAttachedImage(null)}
                  className="absolute -top-1.5 -right-1.5 rounded-full bg-rose-600 text-white p-0.5 shadow cursor-pointer"
                  title="Xóa ảnh"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
              <div className="text-xs text-slate-600">
                <div className="font-bold text-slate-800">Đã đính kèm ảnh</div>
                <div>Gõ câu lệnh (vd: Nhập kho vải theo phiếu này) rồi bấm Gửi</div>
              </div>
            </div>
          )}
          <div className="flex items-center gap-2">
            <input
              ref={imageInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                void handleImageFile(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            <button
              type="button"
              onClick={() => imageInputRef.current?.click()}
              disabled={loading}
              title="Up ảnh hoặc dán Ctrl+V để Agent đọc & nhập liệu"
              className="w-11 h-11 rounded-xl border border-slate-300 bg-slate-50 hover:bg-emerald-50 hover:border-emerald-400 flex items-center justify-center shrink-0 transition cursor-pointer disabled:opacity-40"
            >
              <ImagePlus className="w-5 h-5 text-emerald-600" />
            </button>
            <CameraCaptureButton
              disabled={loading}
              onCapture={(dataUrl) => setAttachedImage(dataUrl)}
            />
            {selectedAgent.agent_id === "mavis" && (
              <button
                type="button"
                disabled={loading}
                onClick={() => void handleSendDailyReport()}
                title="Mavis tổng hợp & gửi bảng báo cáo 6 bộ phận + Thu Chi"
                className="px-3 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold text-xs rounded-xl flex items-center gap-1.5 shrink-0 transition cursor-pointer"
              >
                <FileSpreadsheet className="w-4 h-4" />
                <span className="hidden sm:inline">Gửi báo cáo</span>
              </button>
            )}
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleSend()}
              placeholder={`Hỏi ${selectedAgent.name} hoặc dán ảnh Ctrl+V để nhập liệu...`}
              className="flex-1 px-4 py-2.5 border border-slate-300 rounded-xl outline-none focus:border-sky-500 text-sm"
            />
            <button
              onClick={handleSend}
              disabled={loading || (!input.trim() && !attachedImage)}
              className="px-5 py-2.5 bg-sky-500 hover:bg-sky-600 disabled:opacity-50 text-white font-semibold text-sm rounded-xl flex items-center gap-2 transition cursor-pointer"
            >
              <Send className="w-4 h-4" /> Gửi
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
