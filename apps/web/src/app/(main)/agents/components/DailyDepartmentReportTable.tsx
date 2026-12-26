"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import {
  FileSpreadsheet,
  RefreshCw,
  Copy,
  CheckCircle2,
  AlertTriangle,
  Clock,
  ExternalLink,
  MessageSquare,
  BellRing,
} from "lucide-react";
import { toast } from "sonner";
import { AGENT_PERSONAS, type AgentPersona } from "@/lib/agent-personas";

export interface DepartmentDailyReportRow {
  roomCode: string;
  agentId: string;
  agentName: string;
  department: string;
  status: "on_track" | "attention" | "urgent";
  statusLabel: string;
  primaryMetrics: string[];
  detailSummary: string;
  actionNote: string;
  moduleHref: string;
  moduleLabel: string;
}

export interface FinanceBalanceSummary {
  dauRaTong: number;
  dauRaDaThu: number;
  dauRaConPhaiThu: number;
  dauVaoNhapKho: number;
  dauVaoGiaCongTong: number;
  dauVaoGiaCongDaTra: number;
  chiSoQuy: number;
  thuSoQuy: number;
  dauVaoTong: number;
  tongThuThucTe: number;
  tongChiThucTe: number;
  canDoiHoaDon: number;
  canDoiThuChi: number;
  pendingMoney: number;
}

export function DailyDepartmentReportTable({
  onOpenChat,
}: {
  onOpenChat?: (persona: AgentPersona) => void;
}) {
  const [rows, setRows] = useState<DepartmentDailyReportRow[]>([]);
  const [financeBalance, setFinanceBalance] = useState<FinanceBalanceSummary | null>(null);
  const [reportDate, setReportDate] = useState<string>("");
  const [updatedAt, setUpdatedAt] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [notifying, setNotifying] = useState(false);

  const loadReport = useCallback(async (isManual = false) => {
    if (isManual) setRefreshing(true);
    try {
      const res = await fetch("/api/agents/daily-report/", { cache: "no-store" });
      const json = await res.json();
      if (json.ok && Array.isArray(json.departments)) {
        setRows(json.departments);
        setFinanceBalance(json.financeBalance || null);
        setReportDate(String(json.date || ""));
        setUpdatedAt(String(json.updatedAt || ""));
      }
    } catch {
      /* ignore */
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  const handleNotifyNextDay = useCallback(async (force = false) => {
    if (force) setNotifying(true);
    try {
      const res = await fetch("/api/agents/notify-next-day/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ force }),
      });
      const json = await res.json();
      if (json.ok) {
        if (force) {
          if (json.sentCount > 0) {
            const names = (json.recipients || [])
              .slice(0, 4)
              .map((r: any) => `${r.name} (${r.taskCount} lệnh)`)
              .join(", ");
            toast.success(
              `Đã gửi thông báo việc ngày mai (${json.tomorrow}) cho ${json.sentCount} tài khoản: ${names}`
            );
          } else {
            toast.info("Không có tài khoản phụ trách mới cần gửi thông báo.");
          }
        }
      } else if (force) {
        toast.error(json.error || "Chưa gửi được thông báo");
      }
    } catch {
      if (force) toast.error("Lỗi kết nối khi gửi thông báo");
    } finally {
      if (force) setNotifying(false);
    }
  }, []);

  useEffect(() => {
    void loadReport(false);
    // Tự động gửi thông báo việc ngày mai 1 lần/ngày khi mở trang
    try {
      const todayKey = new Date().toISOString().slice(0, 10);
      if (localStorage.getItem("mimin_auto_notified_day") !== todayKey) {
        localStorage.setItem("mimin_auto_notified_day", todayKey);
        void handleNotifyNextDay(false);
      }
    } catch {
      /* ignore */
    }
    const timer = setInterval(() => {
      void loadReport(false);
    }, 60_000);
    return () => clearInterval(timer);
  }, [loadReport, handleNotifyNextDay]);

  const handleCopyReport = () => {
    if (rows.length === 0) return;
    const header = `BÁO CÁO NGÀY ${reportDate} — HỆ THỐNG MIMIN ERP`;
    const body = rows
      .map(
        (r) =>
          `${r.roomCode} · ${r.department} (${r.agentName}) [${r.statusLabel}]\n- Số liệu: ${r.primaryMetrics.join(" | ")}\n- Chi tiết: ${r.detailSummary}\n- Đề xuất: ${r.actionNote}`
      )
      .join("\n\n");
    void navigator.clipboard.writeText(`${header}\n\n${body}`);
    toast.success("Đã sao chép toàn bộ bảng báo cáo ngày để gửi Zalo/nhóm!");
  };

  const formatTime = (iso: string) => {
    if (!iso) return "—";
    try {
      return new Date(iso).toLocaleTimeString("vi-VN", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      });
    } catch {
      return iso;
    }
  };

  return (
    <div className="bg-white dark:bg-slate-900 rounded-3xl border border-emerald-200 dark:border-emerald-900/50 shadow-sm overflow-hidden">
      {/* Header */}
      <div className="px-5 py-4 bg-gradient-to-r from-[#062E24] via-[#0A4F3C] to-[#083D30] text-white flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="w-5 h-5 text-emerald-300" />
            <h2 className="text-base md:text-lg font-black">
              Bảng Báo Cáo Hằng Ngày Theo Từng Bộ Phận
            </h2>
            <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/25 border border-emerald-300/40 text-[11px] font-bold text-emerald-100">
              Tự động cập nhật 60s
            </span>
          </div>
          <p className="text-xs text-emerald-100/80 mt-0.5">
            Ngày {reportDate || "hôm nay"} · Đồng bộ dữ liệu thật lúc {formatTime(updatedAt)}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleNotifyNextDay(true)}
            disabled={notifying}
            className="px-3 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 shadow-xs"
            title="Tự động tổng hợp lệnh đang phụ trách và gửi thông báo việc ngày mai vào chuông tài khoản từng nhân sự"
          >
            <BellRing className={`w-3.5 h-3.5 ${notifying ? "animate-bounce" : ""}`} />
            <span>{notifying ? "Đang gửi..." : "Gửi việc ngày mai cho User"}</span>
          </button>
          <button
            type="button"
            onClick={handleCopyReport}
            disabled={rows.length === 0}
            className="px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Copy className="w-3.5 h-3.5" /> Sao chép gửi Zalo
          </button>
          <button
            type="button"
            onClick={() => void loadReport(true)}
            disabled={refreshing}
            className="px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`} />
            <span>Cập nhật ngay</span>
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-[11px] font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300">
              <th className="py-3 px-4 whitespace-nowrap">Phòng / Bộ phận</th>
              <th className="py-3 px-4 whitespace-nowrap">Agent phụ trách</th>
              <th className="py-3 px-4 whitespace-nowrap">Chỉ số hôm nay</th>
              <th className="py-3 px-4 min-w-[260px]">Tình hình &amp; Đề xuất xử lý</th>
              <th className="py-3 px-4 text-center whitespace-nowrap">Trạng thái</th>
              <th className="py-3 px-4 text-right whitespace-nowrap">Thao tác</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {loading ? (
              <tr>
                <td colSpan={6} className="py-10 text-center text-slate-400">
                  Đang tổng hợp báo cáo dữ liệu thật của 6 bộ phận...
                </td>
              </tr>
            ) : (
              rows.map((r) => {
                const persona = AGENT_PERSONAS[r.agentId];
                const statusClass =
                  r.status === "urgent"
                    ? "bg-rose-100 text-rose-700 border-rose-200"
                    : r.status === "attention"
                      ? "bg-amber-100 text-amber-800 border-amber-200"
                      : "bg-emerald-100 text-emerald-700 border-emerald-200";
                const StatusIcon =
                  r.status === "urgent"
                    ? AlertTriangle
                    : r.status === "attention"
                      ? Clock
                      : CheckCircle2;

                return (
                  <tr
                    key={r.roomCode}
                    className="hover:bg-emerald-50/30 dark:hover:bg-slate-800/30 transition-colors align-top"
                  >
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <span className="inline-block font-mono text-[10px] font-black px-2 py-0.5 rounded bg-[#0A4F3C] text-white mr-2">
                        {r.roomCode}
                      </span>
                      <span className="font-extrabold text-slate-900 dark:text-white">
                        {r.department}
                      </span>
                    </td>

                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        {persona?.avatar?.startsWith("/") && (
                          <img
                            src={persona.avatar}
                            alt={r.agentName}
                            className="w-8 h-8 rounded-full object-cover object-top border border-emerald-300 shrink-0"
                          />
                        )}
                        <div>
                          <div className="font-bold text-slate-800 dark:text-slate-100">
                            {r.agentName}
                          </div>
                          <div className="text-[10px] text-slate-400 font-mono">{r.agentId}</div>
                        </div>
                      </div>
                    </td>

                    <td className="py-3.5 px-4">
                      <div className="flex flex-col gap-1">
                        {r.primaryMetrics.map((m, idx) => (
                          <span
                            key={idx}
                            className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 font-bold text-slate-800 dark:text-slate-200 whitespace-nowrap w-fit"
                          >
                            {m}
                          </span>
                        ))}
                      </div>
                    </td>

                    <td className="py-3.5 px-4 space-y-1 text-slate-700 dark:text-slate-300">
                      <p className="leading-relaxed">{r.detailSummary}</p>
                      <p className="text-[11px] font-semibold text-[#0A4F3C] dark:text-emerald-400">
                        → {r.actionNote}
                      </p>
                    </td>

                    <td className="py-3.5 px-4 text-center whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] font-bold ${statusClass}`}
                      >
                        <StatusIcon className="w-3.5 h-3.5" />
                        {r.statusLabel}
                      </span>
                    </td>

                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {persona && onOpenChat && (
                          <button
                            type="button"
                            onClick={() => onOpenChat(persona)}
                            className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <MessageSquare className="w-3 h-3" /> Hỏi {r.agentName}
                          </button>
                        )}
                        <Link
                          href={r.moduleHref}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 text-slate-700 dark:text-slate-200 font-bold text-[11px] inline-flex items-center gap-1"
                        >
                          <span>{r.moduleLabel}</span>
                          <ExternalLink className="w-3 h-3 opacity-60" />
                        </Link>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Cân đối Hóa đơn Đầu vào - Đầu ra & Thu Chi Hệ thống Công Ty */}
      {financeBalance && (
        <div className="p-4 sm:p-5 bg-emerald-50/50 dark:bg-slate-950/60 border-t border-emerald-200 dark:border-emerald-900/40 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-black text-slate-900 dark:text-white">
                Cân Đối Hóa Đơn Đầu Vào – Đầu Ra &amp; Thu Chi Hệ Thống Công Ty
              </h3>
              <p className="text-[11px] text-slate-500">
                Tổng hợp tự động từ Đơn hàng bán ra, Nhập kho vải/phụ liệu, Công gia công ngoài và Sổ Thu Chi
              </p>
            </div>
            <div className="flex items-center gap-2 text-xs">
              <Link
                href="/thu-chi/"
                className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 font-bold text-slate-700 inline-flex items-center gap-1"
              >
                <span>Mở Sổ Thu Chi</span>
                <ExternalLink className="w-3 h-3" />
              </Link>
              <Link
                href="/ke-toan/"
                className="px-2.5 py-1 rounded-lg bg-[#0A4F3C] hover:bg-[#083d2e] font-bold text-white inline-flex items-center gap-1"
              >
                <span>Hóa đơn &amp; Kế toán</span>
                <ExternalLink className="w-3 h-3" />
              </Link>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-emerald-200 p-3.5 space-y-1 shadow-2xs">
              <div className="text-[10px] font-bold uppercase text-emerald-700">
                Hóa đơn / Doanh thu Đầu Ra
              </div>
              <div className="text-lg font-black text-slate-900 dark:text-white font-mono">
                {Math.round(financeBalance.dauRaTong).toLocaleString("vi-VN")}đ
              </div>
              <div className="text-[11px] text-slate-500">
                Đã thu: <strong className="text-emerald-700">{Math.round(financeBalance.dauRaDaThu).toLocaleString("vi-VN")}đ</strong>
                {" · "}Còn nợ: <strong className="text-amber-700">{Math.round(financeBalance.dauRaConPhaiThu).toLocaleString("vi-VN")}đ</strong>
              </div>
            </div>

            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-rose-200 p-3.5 space-y-1 shadow-2xs">
              <div className="text-[10px] font-bold uppercase text-rose-700">
                Hóa đơn / Chi phí Đầu Vào
              </div>
              <div className="text-lg font-black text-slate-900 dark:text-white font-mono">
                {Math.round(financeBalance.dauVaoTong).toLocaleString("vi-VN")}đ
              </div>
              <div className="text-[11px] text-slate-500">
                Nhập kho: <strong>{Math.round(financeBalance.dauVaoNhapKho).toLocaleString("vi-VN")}đ</strong>
                {" · "}Gia công: <strong>{Math.round(financeBalance.dauVaoGiaCongTong).toLocaleString("vi-VN")}đ</strong>
              </div>
            </div>

            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-indigo-200 p-3.5 space-y-1 shadow-2xs">
              <div className="text-[10px] font-bold uppercase text-indigo-700">
                Cân đối Đầu Ra – Đầu Vào
              </div>
              <div
                className={`text-lg font-black font-mono ${
                  financeBalance.canDoiHoaDon >= 0 ? "text-emerald-700" : "text-rose-700"
                }`}
              >
                {financeBalance.canDoiHoaDon >= 0 ? "+" : ""}
                {Math.round(financeBalance.canDoiHoaDon).toLocaleString("vi-VN")}đ
              </div>
              <div className="text-[11px] text-slate-500">
                Chênh lệch giá trị hóa đơn đầu ra trừ đầu vào
              </div>
            </div>

            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-teal-200 p-3.5 space-y-1 shadow-2xs">
              <div className="text-[10px] font-bold uppercase text-teal-700">
                Dòng tiền Thu – Chi thực tế
              </div>
              <div
                className={`text-lg font-black font-mono ${
                  financeBalance.canDoiThuChi >= 0 ? "text-teal-700" : "text-rose-700"
                }`}
              >
                {financeBalance.canDoiThuChi >= 0 ? "+" : ""}
                {Math.round(financeBalance.canDoiThuChi).toLocaleString("vi-VN")}đ
              </div>
              <div className="text-[11px] text-slate-500">
                Thực thu {Math.round(financeBalance.tongThuThucTe).toLocaleString("vi-VN")}đ · Thực chi{" "}
                {Math.round(financeBalance.tongChiThucTe).toLocaleString("vi-VN")}đ
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
