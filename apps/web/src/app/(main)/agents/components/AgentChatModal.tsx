"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { CameraCaptureButton } from "@/components/CameraCaptureButton";
import {
  Send,
  X,
  Loader2,
  Scissors,
  ExternalLink,
  ImagePlus,
  CheckCircle2,
  FileSpreadsheet,
} from "lucide-react";
import { fetchFormattedDailyReport } from "@/lib/ai/format-daily-report";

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

function extractLenhCatCodes(text: string): string[] {
  const matches = text.match(/\bLC-\d{4}-\d+\b/gi) || [];
  return Array.from(new Set(matches.map((m) => m.toUpperCase())));
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Không đọc được file ảnh"));
    reader.readAsDataURL(file);
  });
}

const VY_QUICK_CHIPS = [
  "Giá trị của POLOMIMIN & MAN PJ",
  "Mặc có mát & bị xù lông không?",
  "Quy mô xưởng & Chứng nhận CR",
  "Chính sách Sỉ & Đại lý OEM",
];

interface ChatMsg {
  role: "user" | "assistant";
  content: string;
  imageUrl?: string;
  visionAction?: VisionParsedAction;
  visionExecuted?: boolean;
  visionResultLink?: string;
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
  const isMavis = agentId === "mavis";
  const [sessionId] = useState(() => `dash-${agentId}-${Date.now()}`);
  const [messages, setMessages] = useState<ChatMsg[]>([
    {
      role: "assistant",
      content: isVy
        ? "Dạ em chào anh/chị ạ! Em là Vy (Mia), nhân viên tư vấn của POLOMIMIN & MAN PJ đây ạ. Anh/chị cần em tư vấn chất liệu vải, giá trị thương hiệu hay chính sách sỉ/OEM để em hỗ trợ mình nhé?"
        : isMavis
          ? "Chào anh Cường! Em là Mavis — Trợ lý Điều phối AI (Orchestrator). Anh cứ hỏi bất kỳ việc gì (tồn kho, sản xuất, công nợ, đối tác, duyệt chi...), em sẽ tự trích xuất dữ liệu ERP và điều phối sang đúng Agent xử lý ngay ạ."
          : greeting,
    },
  ]);
  const [input, setInput] = useState("");
  const [attachedImage, setAttachedImage] = useState<string | null>(null);
  const [executingIdx, setExecutingIdx] = useState<number | null>(null);
  const [sending, setSending] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, sending]);

  const chips = isVy ? VY_QUICK_CHIPS : quickPrompts.slice(0, 4);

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

  const handleExecuteVisionAction = async (msgIdx: number, action: VisionParsedAction) => {
    setExecutingIdx(msgIdx);
    try {
      const res = await fetch("/api/agents/vision-import/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          agentId,
          instruction: action.title,
          confirmExecute: true,
          parsedAction: action,
        }),
      });
      const json = await res.json();
      setMessages((prev) =>
        prev.map((m, i) =>
          i === msgIdx
            ? {
                ...m,
                visionExecuted: Boolean(json.ok),
                visionResultLink: json.link,
                content: json.ok
                  ? `${m.content}\n\n✅ ${json.message}`
                  : `${m.content}\n\n⚠️ ${json.message || json.error || "Chưa nhập liệu được"}`,
              }
            : m
        )
      );
      if (json.ok) onAfterMessage?.();
    } catch {
      /* ignore */
    } finally {
      setExecutingIdx(null);
    }
  };

  const handleSendDailyReport = async () => {
    if (sending) return;
    setMessages((prev) => [
      ...prev,
      { role: "user", content: "Gửi bảng báo cáo tổng hợp hôm nay của tất cả bộ phận" },
    ]);
    setSending(true);
    try {
      const report = await fetchFormattedDailyReport();
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: report.text,
          meta: "Mavis · Báo cáo tổng hợp 6 bộ phận & Cân đối Thu Chi",
        },
      ]);
      onAfterMessage?.();
    } finally {
      setSending(false);
    }
  };

  const handleSend = async (textOverride?: string) => {
    const q = (textOverride ?? input).trim();
    const imgToSend = textOverride ? null : attachedImage;
    if ((!q && !imgToSend) || sending) return;

    const userText = q || "Đọc ảnh này và đề xuất nhập liệu giúp anh";
    const nextHistory: ChatMsg[] = [
      ...messages,
      { role: "user", content: userText, ...(imgToSend ? { imageUrl: imgToSend } : {}) },
    ];
    setMessages(nextHistory);
    if (!textOverride) {
      setInput("");
      setAttachedImage(null);
    }
    setSending(true);

    try {
      // Nếu có ảnh đính kèm -> gọi Vision API đọc ảnh & chuẩn bị lệnh nhập liệu
      if (imgToSend) {
        const res = await fetch("/api/agents/vision-import/", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            agentId,
            instruction: userText,
            imageDataUrl: imgToSend,
          }),
        });
        const json = await res.json();
        if (json.ok && json.parsedAction) {
          const act = json.parsedAction as VisionParsedAction;
          const fieldLines = Object.entries(act.fields || {})
            .filter(([, v]) => v !== "" && v !== null && v !== undefined)
            .map(([k, v]) => `• ${k}: ${v}`)
            .join("\n");
          const replyText = `${act.title}\n${act.summary}${fieldLines ? `\n\nDữ liệu trích xuất:\n${fieldLines}` : ""}`;
          setMessages((prev) => [
            ...prev,
            {
              role: "assistant",
              content: replyText,
              visionAction: act.action_type !== "doc_thong_tin" ? act : undefined,
              meta: "Vision AI · Đã đọc xong ảnh",
            },
          ]);
        } else {
          setMessages((prev) => [
            ...prev,
            {
              role: "assistant",
              content: `Chưa đọc được ảnh (${json.error || "lỗi kết nối"}). Anh thử gửi ảnh rõ hơn giúp em nhé!`,
            },
          ]);
        }
        return;
      }

      if (isMavis) {
        const res = await fetch("/api/orchestrator/route/", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            query: q,
            sessionId,
          }),
        });
        const json = await res.json();
        if (json.ok) {
          const routed = Array.isArray(json.classification?.target_agents)
            ? json.classification.target_agents.join(" + ")
            : "mavis";
          const totalTokens = Array.isArray(json.responses)
            ? json.responses.reduce((s: number, r: any) => s + Number(r?.metadata?.tokens?.total_tokens || 0), 0)
            : 0;
          const moneyBadge = json.money_request
            ? ` · 💰 Đã tạo lệnh cần tiền ${json.money_request.id || ""}`
            : "";
          const metaText = `Mavis điều phối → [${routed}] · ${totalTokens} tok${moneyBadge}`;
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
              content: `Dạ hiện Mavis điều phối đang bận (${json.error || "lỗi kết nối"}). Anh thử lại giúp em nhé!`,
            },
          ]);
        }
        return;
      }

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
    <div
      onPaste={handlePaste}
      className="fixed inset-0 z-50 flex items-center justify-center p-3 md:p-6 bg-slate-950/60 backdrop-blur-xs"
    >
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
          <div className="flex items-center gap-1.5">
            {isMavis && (
              <button
                type="button"
                disabled={sending}
                onClick={() => void handleSendDailyReport()}
                className="rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 px-2.5 py-1.5 text-[11px] font-black inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 shadow-xs"
                title="Mavis tổng hợp & gửi bảng báo cáo 6 bộ phận + Thu Chi"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Gửi báo cáo</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg bg-white/15 p-1.5 text-white hover:bg-white/25 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Messages */}
        <div className="p-4 space-y-3 h-[420px] max-h-[65vh] overflow-y-auto bg-slate-50">
          {messages.map((m, idx) => {
            const lcCodes = m.role === "assistant" ? extractLenhCatCodes(m.content) : [];
            return (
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
                  {m.imageUrl && (
                    <img
                      src={m.imageUrl}
                      alt="Ảnh gửi Agent"
                      className="mb-2 max-h-44 rounded-xl border border-white/20 object-contain bg-black/10"
                    />
                  )}
                  {m.content}
                </div>
                {m.visionAction && !m.visionExecuted && (
                  <div className="mt-1.5 max-w-[85%]">
                    <button
                      type="button"
                      disabled={executingIdx === idx}
                      onClick={() => void handleExecuteVisionAction(idx, m.visionAction!)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 text-xs font-bold shadow-sm cursor-pointer disabled:opacity-60"
                    >
                      {executingIdx === idx ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      )}
                      <span>Xác nhận nhập liệu vào ERP</span>
                    </button>
                  </div>
                )}
                {m.visionResultLink && (
                  <div className="mt-1.5">
                    <Link
                      href={m.visionResultLink}
                      className="inline-flex items-center gap-1 rounded-xl bg-teal-600 hover:bg-teal-700 text-white px-2.5 py-1 text-[11px] font-bold"
                    >
                      <span>Mở trang kiểm tra dữ liệu</span>
                      <ExternalLink className="w-3 h-3" />
                    </Link>
                  </div>
                )}
                {lcCodes.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mt-1.5 max-w-[85%]">
                    {lcCodes.map((code) => (
                      <Link
                        key={code}
                        href={`/lenh-cat/?id=${encodeURIComponent(code)}`}
                        className="inline-flex items-center gap-1 rounded-xl bg-teal-600 hover:bg-teal-700 text-white px-2.5 py-1 text-[11px] font-bold shadow-xs transition"
                      >
                        <Scissors className="w-3 h-3" />
                        <span>Mở lệnh {code}</span>
                        <ExternalLink className="w-2.5 h-2.5 opacity-80" />
                      </Link>
                    ))}
                  </div>
                )}
                {m.meta && (
                  <span className="text-[10px] text-slate-400 mt-1 px-1 font-mono">
                    {m.meta}
                  </span>
                )}
              </div>
            );
          })}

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

        {/* Attached Image Preview */}
        {attachedImage && (
          <div className="border-t border-slate-200 bg-slate-50 px-3 pt-2.5 flex items-center gap-2.5">
            <div className="relative">
              <img
                src={attachedImage}
                alt="Ảnh chuẩn bị gửi"
                className="h-14 w-14 rounded-xl object-cover border border-emerald-400"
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
            <div className="text-[11px] text-slate-600">
              <div className="font-bold text-slate-800">Đã đính kèm ảnh</div>
              <div>Gõ câu lệnh (vd: Nhập kho vải theo phiếu này) rồi bấm Gửi</div>
            </div>
          </div>
        )}

        {/* Input */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSend();
          }}
          className="border-t border-slate-200 bg-white p-3 flex items-center gap-2"
        >
          <input
            ref={fileInputRef}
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
            onClick={() => fileInputRef.current?.click()}
            title="Up ảnh hoặc dán Ctrl+V để Agent đọc & nhập liệu"
            className="rounded-xl border border-slate-200 bg-slate-50 hover:bg-emerald-50 hover:border-emerald-300 text-slate-700 p-2.5 cursor-pointer shrink-0 transition"
          >
            <ImagePlus className="w-4 h-4 text-emerald-700" />
          </button>
          <CameraCaptureButton
            size="sm"
            disabled={sending}
            onCapture={(dataUrl) => setAttachedImage(dataUrl)}
          />
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              isVy
                ? "Nhắn cho Vy hoặc dán ảnh Ctrl+V..."
                : `Nhập câu lệnh cho ${agentName} hoặc dán ảnh (Ctrl+V)...`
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
