"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Wallet, CheckCircle2, XCircle, RefreshCw, ChevronDown, ChevronUp } from "lucide-react";
import { useSession } from "@/components/session-provider";
import { supabase } from "@/lib/supabase/client";

interface MoneyRequestItem {
  id: string;
  source_query: string;
  created_by_agent: string;
  assigned_to_agent: string;
  loai_lenh: string;
  so_tien_de_nghi: number;
  can_cu_du_lieu: Record<string, unknown>;
  trang_thai: string;
  nguoi_duyet: string | null;
  created_at: string;
}

export function MoneyRequestsPanel() {
  const { user } = useSession();
  const [items, setItems] = useState<MoneyRequestItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [accessNotice, setAccessNotice] = useState<string | null>(null);

  const getAuthHeaders = async (): Promise<Record<string, string>> => {
    const headers: Record<string, string> = {};
    try {
      if (supabase) {
        const { data } = await supabase.auth.getSession();
        const token = data?.session?.access_token;
        if (token) headers.Authorization = `Bearer ${token}`;
      }
    } catch {
      /* fallback to cookie session */
    }
    return headers;
  };

  const load = async () => {
    setLoading(true);
    setAccessNotice(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/money-requests/", { headers });
      const json = await res.json().catch(() => ({}));
      if (res.status === 401 || res.status === 403) {
        setItems([]);
        setAccessNotice(
          json?.error || "Chỉ tài khoản Ban Giám Đốc / Quản lý duyệt chi mới xem được mục này."
        );
        return;
      }
      if (json.ok && Array.isArray(json.items)) {
        setItems(json.items);
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [user?.email]);

  const handleDecision = async (id: string, action: "approve" | "reject") => {
    setBusyId(id);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/money-requests/${id}/${action}/`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify({
          nguoi_duyet: user?.name || user?.email || "Hồ Minh Sang",
        }),
      });
      const json = await res.json();
      if (!json.ok) {
        toast.error(json.error || "Thao tác thất bại");
        return;
      }
      toast.success(action === "approve" ? "Đã duyệt đề nghị chi tiền!" : "Đã từ chối đề nghị chi tiền.");
      await load();
    } catch {
      toast.error("Lỗi kết nối server.");
    } finally {
      setBusyId(null);
    }
  };

  const pendingCount = items.filter((i) => i.trang_thai === "CHO_DUYET").length;

  return (
    <div className="bg-white dark:bg-slate-900 rounded-3xl border border-amber-200 dark:border-amber-900/50 shadow-sm p-4 md:p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center">
            <Wallet className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm md:text-base font-extrabold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <span>Lệnh cần tiền chờ duyệt</span>
              <span className="rounded-full bg-amber-100 text-amber-900 border border-amber-300 px-2 py-0.5 text-[11px] font-black">
                {pendingCount} chờ duyệt
              </span>
            </h2>
            <p className="text-xs text-slate-500">
              AI chỉ đề xuất kèm căn cứ dữ liệu — tuyệt đối không tự duyệt chi.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={load}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} /> Tải lại
        </button>
      </div>

      {accessNotice ? (
        <div className="rounded-2xl bg-amber-50/70 dark:bg-amber-950/25 border border-amber-200/70 dark:border-amber-900/40 p-4 text-xs text-amber-800 dark:text-amber-300 text-center">
          🔒 {accessNotice}
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-800 p-4 text-xs text-slate-500 text-center">
          Chưa có đề nghị chi tiền nào từ Orchestrator Mavis.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[780px] text-xs border-collapse">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 text-left text-[11px] font-bold uppercase text-slate-500">
                <th className="py-2.5 px-3">Mã lệnh</th>
                <th className="py-2.5 px-3">Agent tạo → Xử lý</th>
                <th className="py-2.5 px-3 text-right">Số tiền đề nghị</th>
                <th className="py-2.5 px-3">Căn cứ tra cứu</th>
                <th className="py-2.5 px-3 text-center">Trạng thái</th>
                <th className="py-2.5 px-3 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {items.map((item) => {
                const isPending = item.trang_thai === "CHO_DUYET";
                const isExpanded = expandedId === item.id;
                return (
                  <tr key={item.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-3 font-mono font-bold text-slate-800 dark:text-slate-200 whitespace-nowrap">
                      <div>#{item.id.slice(0, 8)}</div>
                      <div className="text-[10px] text-slate-500">{item.loai_lenh}</div>
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <span className="font-bold text-purple-700">{item.created_by_agent}</span>
                      <span className="mx-1 text-slate-400">→</span>
                      <span className="font-bold text-amber-700">{item.assigned_to_agent}</span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-black text-rose-600 whitespace-nowrap">
                      {Number(item.so_tien_de_nghi || 0).toLocaleString("vi-VN")}đ
                    </td>
                    <td className="py-2.5 px-3 max-w-xs">
                      <div className="truncate font-medium text-slate-700 dark:text-slate-300">
                        {item.source_query}
                      </div>
                      <button
                        type="button"
                        onClick={() => setExpandedId(isExpanded ? null : item.id)}
                        className="inline-flex items-center gap-1 text-[10px] font-bold text-indigo-600 hover:underline mt-0.5 cursor-pointer"
                      >
                        {isExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                        {isExpanded ? "Ẩn căn cứ JSON" : "Xem căn cứ dữ liệu"}
                      </button>
                      {isExpanded && (
                        <pre className="mt-1.5 max-h-36 overflow-auto rounded-lg bg-slate-900 p-2 text-[10px] text-emerald-300">
                          {JSON.stringify(item.can_cu_du_lieu, null, 2)}
                        </pre>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-center whitespace-nowrap">
                      <span
                        className={`inline-block rounded-full px-2.5 py-0.5 text-[10px] font-extrabold border ${
                          item.trang_thai === "DA_DUYET"
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : item.trang_thai === "TU_CHOI"
                              ? "bg-rose-50 text-rose-700 border-rose-200"
                              : "bg-amber-50 text-amber-800 border-amber-300"
                        }`}
                      >
                        {item.trang_thai}
                      </span>
                      {item.nguoi_duyet && (
                        <div className="text-[10px] text-slate-500 mt-0.5">{item.nguoi_duyet}</div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      {isPending ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={busyId === item.id}
                            onClick={() => handleDecision(item.id, "approve")}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 px-2.5 py-1 text-[11px] font-bold text-white cursor-pointer disabled:opacity-50"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" /> Duyệt
                          </button>
                          <button
                            type="button"
                            disabled={busyId === item.id}
                            onClick={() => handleDecision(item.id, "reject")}
                            className="inline-flex items-center gap-1 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 px-2.5 py-1 text-[11px] font-bold text-rose-700 cursor-pointer disabled:opacity-50"
                          >
                            <XCircle className="w-3.5 h-3.5" /> Từ chối
                          </button>
                        </div>
                      ) : (
                        <span className="text-[11px] text-slate-400">Đã xử lý</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
