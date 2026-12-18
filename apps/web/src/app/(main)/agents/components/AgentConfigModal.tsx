"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { X, Save, RotateCcw, Wifi, Loader2, Sparkles, Shield, Wrench, Database } from "lucide-react";
import {
  DEFAULT_AGENT_CONFIGS,
  type AgentConfigRecord,
  type LiveSyncSource,
} from "@/lib/ai/agent-defaults";

const LIVE_SYNC_OPTIONS: Array<{ id: LiveSyncSource; label: string }> = [
  { id: "live_production_orders", label: "Lệnh sản xuất (live_production_orders)" },
  { id: "live_qc_errors", label: "Lỗi QC (live_qc_errors)" },
  { id: "live_inventory", label: "Tồn kho (live_inventory)" },
  { id: "live_finance", label: "Tài chính / Công nợ (live_finance)" },
  { id: "live_customers", label: "Khách hàng (live_customers)" },
  { id: "knowledge_base", label: "Kiến thức thương hiệu (knowledge_base)" },
];

const TOOL_OPTIONS = [
  "getProductionOrders",
  "getQcErrors",
  "getInventoryStatus",
  "getDebtStatus",
  "getCustomers",
  "searchKnowledgeBase",
  "createAgentTask",
  "createMoneyRequest",
];

const GUARDRAIL_OPTIONS: Array<{ key: string; label: string }> = [
  { key: "no_fabrication", label: "Không tự bịa đặt số liệu ngoài LIVE_SYNC_DATA" },
  { key: "require_live_sync", label: "Bắt buộc chạy Smart Data Sync trước khi trả lời" },
  { key: "require_approval_for_money", label: "Không tự duyệt chi (tạo money_requests CHO_DUYET)" },
  { key: "no_markdown", label: "Không dùng markdown ** / * (văn phong chat tự nhiên)" },
  { key: "public_safe", label: "An toàn công khai (không lộ giá vốn, công nợ, CCCD)" },
  { key: "hide_internal_cost", label: "Ẩn giá vốn & giá gia công nội bộ" },
];

export function AgentConfigModal({
  agentId,
  agentName,
  avatar,
  onClose,
  onSaved,
}: {
  agentId: string;
  agentName: string;
  avatar: string;
  onClose: () => void;
  onSaved?: (cfg: AgentConfigRecord) => void;
}) {
  const [form, setForm] = useState<AgentConfigRecord>(
    () => DEFAULT_AGENT_CONFIGS[agentId] || DEFAULT_AGENT_CONFIGS.mavis
  );
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch(`/api/agents/${agentId}/config/`);
        const json = await res.json();
        if (active && json.ok && json.config) {
          setForm(json.config);
        }
      } catch {
        // fallback to default
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [agentId]);

  const toggleSource = (src: LiveSyncSource) => {
    setForm((prev) => {
      const has = prev.live_sync_sources.includes(src);
      return {
        ...prev,
        live_sync_sources: has
          ? prev.live_sync_sources.filter((x) => x !== src)
          : [...prev.live_sync_sources, src],
      };
    });
  };

  const toggleTool = (tool: string) => {
    setForm((prev) => {
      const has = prev.allowed_tools.includes(tool);
      return {
        ...prev,
        allowed_tools: has
          ? prev.allowed_tools.filter((x) => x !== tool)
          : [...prev.allowed_tools, tool],
      };
    });
  };

  const toggleGuardrail = (key: string) => {
    setForm((prev) => ({
      ...prev,
      guardrails: {
        ...prev.guardrails,
        [key]: !prev.guardrails?.[key],
      },
    }));
  };

  const handleRegeneratePrompt = () => {
    const def = DEFAULT_AGENT_CONFIGS[agentId];
    if (def) {
      setForm((prev) => ({ ...prev, system_prompt: def.system_prompt }));
      toast.success("Đã tạo lại System Prompt chuẩn theo vai trò!");
    }
  };

  const handleResetDefault = () => {
    const def = DEFAULT_AGENT_CONFIGS[agentId];
    if (def) {
      setForm(def);
      toast.info("Đã khôi phục thông số mặc định (bấm Lưu cấu hình để áp dụng).");
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await fetch(`/api/agents/${agentId}/config/`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const json = await res.json();
      if (!json.ok) {
        toast.error(json.error || "Lưu cấu hình thất bại");
        return;
      }
      toast.success(`Đã lưu cấu hình cho ${form.ten_agent} — có hiệu lực ngay!`);
      onSaved?.(json.config);
      onClose();
    } catch {
      toast.error("Không kết nối được server để lưu cấu hình.");
    } finally {
      setSaving(false);
    }
  };

  const handleTestConnection = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await fetch(`/api/agents/${agentId}/test-connection/`, {
        method: "POST",
      });
      const json = await res.json();
      if (json.ok) {
        const msg = `✅ Kết nối OK (${json.model} · ${json.latency_ms}ms · ${json.tokens?.total_tokens || 0} tokens): "${json.reply_preview}"`;
        setTestResult(msg);
        toast.success(`Test kết nối ${agentName} thành công!`);
      } else {
        const msg = `❌ Lỗi: ${json.error || "Không kết nối được DeepSeek"}`;
        setTestResult(msg);
        toast.error(json.error || "Test kết nối thất bại");
      }
    } catch {
      setTestResult("❌ Lỗi mạng khi gọi /test-connection");
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 md:p-6 bg-slate-950/65 backdrop-blur-xs">
      <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-3xl w-full max-h-[92vh] overflow-y-auto border border-slate-200 dark:border-slate-800 shadow-2xl p-5 md:p-6 space-y-5">
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
          <div className="flex items-center gap-3">
            <img src={avatar} alt={agentName} className="w-12 h-12 rounded-2xl object-cover border border-slate-200 bg-slate-100" />
            <div>
              <h3 className="text-lg font-extrabold text-slate-900 dark:text-slate-100">
                Năng lực &amp; Tool — {form.ten_agent}
              </h3>
              <p className="text-xs text-slate-500">{form.vai_tro}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {loading ? (
          <div className="py-12 flex items-center justify-center gap-2 text-sm text-slate-500">
            <Loader2 className="w-4 h-4 animate-spin" /> Đang tải cấu hình từ Database...
          </div>
        ) : (
          <div className="space-y-5 text-xs">
            {/* Model & Sampling */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-800">
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Model DeepSeek</label>
                <select
                  value={form.model}
                  onChange={(e) => setForm((p) => ({ ...p, model: e.target.value }))}
                  className="w-full rounded-xl border border-slate-300 bg-white dark:bg-slate-900 px-3 py-2 font-mono text-xs font-bold"
                >
                  <option value="deepseek-chat">deepseek-chat (Nhanh, Hội thoại)</option>
                  <option value="deepseek-reasoner">deepseek-reasoner (Suy luận sâu)</option>
                </select>
              </div>
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Max Tokens: <span className="font-mono text-indigo-600">{form.max_tokens}</span>
                </label>
                <input
                  type="number"
                  min={64}
                  max={4096}
                  step={10}
                  value={form.max_tokens}
                  onChange={(e) => setForm((p) => ({ ...p, max_tokens: Number(e.target.value) || 220 }))}
                  className="w-full rounded-xl border border-slate-300 bg-white dark:bg-slate-900 px-3 py-2 font-mono text-xs font-bold"
                />
              </div>

              <div>
                <div className="flex justify-between font-bold text-slate-700 dark:text-slate-300 mb-1">
                  <span>Temperature</span>
                  <span className="font-mono text-indigo-600">{form.temperature.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1.5}
                  step={0.02}
                  value={form.temperature}
                  onChange={(e) => setForm((p) => ({ ...p, temperature: Number(e.target.value) }))}
                  className="w-full accent-indigo-600"
                />
              </div>

              <div>
                <div className="flex justify-between font-bold text-slate-700 dark:text-slate-300 mb-1">
                  <span>Top P</span>
                  <span className="font-mono text-indigo-600">{form.top_p.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={0.1}
                  max={1}
                  step={0.02}
                  value={form.top_p}
                  onChange={(e) => setForm((p) => ({ ...p, top_p: Number(e.target.value) }))}
                  className="w-full accent-indigo-600"
                />
              </div>

              <div>
                <div className="flex justify-between font-bold text-slate-700 dark:text-slate-300 mb-1">
                  <span>Frequency Penalty</span>
                  <span className="font-mono text-indigo-600">{form.frequency_penalty.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={-1}
                  max={2}
                  step={0.05}
                  value={form.frequency_penalty}
                  onChange={(e) => setForm((p) => ({ ...p, frequency_penalty: Number(e.target.value) }))}
                  className="w-full accent-indigo-600"
                />
              </div>

              <div>
                <div className="flex justify-between font-bold text-slate-700 dark:text-slate-300 mb-1">
                  <span>Presence Penalty</span>
                  <span className="font-mono text-indigo-600">{form.presence_penalty.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={-1}
                  max={2}
                  step={0.05}
                  value={form.presence_penalty}
                  onChange={(e) => setForm((p) => ({ ...p, presence_penalty: Number(e.target.value) }))}
                  className="w-full accent-indigo-600"
                />
              </div>
            </div>

            {/* System Prompt */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider text-[11px]">
                  System Prompt (Hành vi &amp; Giọng điệu)
                </label>
                <button
                  type="button"
                  onClick={handleRegeneratePrompt}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-600 hover:text-indigo-700 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" /> Tự sinh theo vai trò
                </button>
              </div>
              <textarea
                rows={4}
                value={form.system_prompt}
                onChange={(e) => setForm((p) => ({ ...p, system_prompt: e.target.value }))}
                className="w-full rounded-2xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 p-3 text-xs leading-relaxed focus:border-indigo-500 focus:outline-none"
              />
            </div>

            {/* Live Sync Sources */}
            <div className="space-y-2">
              <div className="font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider text-[11px] flex items-center gap-1.5">
                <Database className="w-3.5 h-3.5 text-emerald-600" /> Nguồn dữ liệu Live Sync
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {LIVE_SYNC_OPTIONS.map((opt) => (
                  <label
                    key={opt.id}
                    className="flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-800 px-3 py-2 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40"
                  >
                    <input
                      type="checkbox"
                      checked={form.live_sync_sources.includes(opt.id)}
                      onChange={() => toggleSource(opt.id)}
                      className="accent-indigo-600 h-4 w-4"
                    />
                    <span className="font-medium text-slate-700 dark:text-slate-200">{opt.label}</span>
                  </label>
                ))}
              </div>
            </div>

            {/* Allowed Tools */}
            <div className="space-y-2">
              <div className="font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider text-[11px] flex items-center gap-1.5">
                <Wrench className="w-3.5 h-3.5 text-sky-600" /> Tool được phép gọi
              </div>
              <div className="flex flex-wrap gap-2">
                {TOOL_OPTIONS.map((tool) => {
                  const checked = form.allowed_tools.includes(tool);
                  return (
                    <label
                      key={tool}
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 font-mono text-[11px] cursor-pointer ${
                        checked
                          ? "bg-indigo-50 border-indigo-300 text-indigo-800 font-bold"
                          : "bg-white border-slate-200 text-slate-600"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleTool(tool)}
                        className="accent-indigo-600"
                      />
                      {tool}
                    </label>
                  );
                })}
              </div>
            </div>

            {/* Guardrails */}
            <div className="space-y-2">
              <div className="font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider text-[11px] flex items-center gap-1.5">
                <Shield className="w-3.5 h-3.5 text-amber-600" /> Guardrails (Ràng buộc an toàn)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {GUARDRAIL_OPTIONS.map((g) => (
                  <label
                    key={g.key}
                    className="flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-800 px-3 py-2 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(form.guardrails?.[g.key])}
                      onChange={() => toggleGuardrail(g.key)}
                      className="accent-amber-600 h-4 w-4"
                    />
                    <span className="text-slate-700 dark:text-slate-200">{g.label}</span>
                  </label>
                ))}
              </div>
            </div>

            {testResult && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 font-mono text-[11px] text-slate-800">
                {testResult}
              </div>
            )}

            {/* Footer buttons */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleResetDefault}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3 py-2 font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Khôi phục mặc định
                </button>
                <button
                  type="button"
                  disabled={testing}
                  onClick={handleTestConnection}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 px-3 py-2 font-bold text-emerald-800 cursor-pointer disabled:opacity-60"
                >
                  {testing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wifi className="w-3.5 h-3.5" />}
                  Test kết nối
                </button>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl bg-slate-100 hover:bg-slate-200 px-4 py-2 font-bold text-slate-700 cursor-pointer"
                >
                  Đóng
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSave}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 px-4 py-2 font-bold text-white shadow-sm cursor-pointer disabled:opacity-60"
                >
                  {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                  Lưu cấu hình
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
