"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  Activity,
  AlertTriangle,
  Boxes,
  Building2,
  CheckCircle2,
  Factory,
  RefreshCw,
  Search,
  Sparkles,
  X,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import PageHeader from "@/components/ui/PageHeader";
import { AiDiscoveryTab } from "@/components/sourcing/AiDiscoveryTab";
import { type ProductionPartnerRole } from "@/lib/production-network";
import { supabase } from "@/lib/supabase/client";
import type { TokenStatus } from "@/lib/sourcing/token-checker";

const ROLE_CARDS: Array<{
  role: ProductionPartnerRole;
  title: string;
  desc: string;
  icon: typeof Factory;
  activeCls: string;
  iconCls: string;
}> = [
  {
    role: "SATELLITE_PROCESSOR",
    title: "Tìm Xưởng Gia Công",
    desc: "Cắt, may trụ/tròn, in lụa, thêu, wash...",
    icon: Factory,
    activeCls: "bg-teal-700 text-white border-teal-700 shadow-sm",
    iconCls: "text-teal-600",
  },
  {
    role: "MATERIAL_SUPPLIER",
    title: "Tìm Nguồn Nguyên Liệu",
    desc: "Vải cotton, cá sấu, bo cổ, chỉ, khóa kéo...",
    icon: Boxes,
    activeCls: "bg-amber-600 text-white border-amber-600 shadow-sm",
    iconCls: "text-amber-600",
  },
  {
    role: "PACKAGING_FINISHER",
    title: "Tìm Xưởng Đóng Gói",
    desc: "Ủi hơi, gấp gói, kiểm QC, thùng carton...",
    icon: Sparkles,
    activeCls: "bg-cyan-700 text-white border-cyan-700 shadow-sm",
    iconCls: "text-cyan-600",
  },
  {
    role: "CUSTOMER",
    title: "Tìm Khách Hàng B2B",
    desc: "Local Brand, đồng phục, đại lý đặt sỉ...",
    icon: Building2,
    activeCls: "bg-indigo-700 text-white border-indigo-700 shadow-sm",
    iconCls: "text-indigo-600",
  },
];

function TimDoiTacContent() {
  const searchParams = useSearchParams();
  const overrideRole = searchParams.get("role");

  const initialRole: ProductionPartnerRole =
    overrideRole === "CUSTOMER" ||
    overrideRole === "MATERIAL_SUPPLIER" ||
    overrideRole === "PACKAGING_FINISHER" ||
    overrideRole === "SATELLITE_PROCESSOR"
      ? overrideRole
      : "SATELLITE_PROCESSOR";

  const [role, setRole] = useState<ProductionPartnerRole>(initialRole);
  const [checkingApi, setCheckingApi] = useState(false);
  const [apiModalOpen, setApiModalOpen] = useState(false);
  const [apiStatuses, setApiStatuses] = useState<{
    services: TokenStatus[];
    okCount: number;
    totalCount: number;
    checkedAt: string;
  } | null>(null);

  const runApiCheck = async () => {
    setApiModalOpen(true);
    setCheckingApi(true);
    try {
      const token = (await supabase?.auth.getSession())?.data.session?.access_token;
      if (!token) throw new Error("Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại");
      const res = await fetch("/api/v1/sourcing/status", {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Không kiểm tra được trạng thái API");
      setApiStatuses(data);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Lỗi kiểm tra API");
    } finally {
      setCheckingApi(false);
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        moduleLabel="MIMIN GROUP · SOURCING HUB"
        title="Tìm Đối Tác AI"
        subtitle="Kết hợp tìm kiếm đa nguồn (Tavily, Brave, Google Maps, Gemini) & AI Agent hội thoại để tìm, xác minh và lưu hồ sơ đối tác may mặc toàn quốc."
        icon={<Search className="w-5 h-5" />}
        actions={
          <button
            type="button"
            onClick={() => void runApiCheck()}
            disabled={checkingApi}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-white/15 hover:bg-white/25 text-white border border-white/25 backdrop-blur-xs transition cursor-pointer disabled:opacity-60"
          >
            {checkingApi ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Activity className="w-3.5 h-3.5" />
            )}
            <span>Kiểm tra API Tìm Kiếm</span>
          </button>
        }
      />

      {/* Bộ chọn 4 nhóm đối tác */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        {ROLE_CARDS.map((card) => {
          const Icon = card.icon;
          const active = role === card.role;
          return (
            <button
              key={card.role}
              type="button"
              onClick={() => setRole(card.role)}
              className={`text-left rounded-2xl border p-3 sm:p-3.5 transition-all cursor-pointer flex items-start gap-2.5 ${
                active
                  ? card.activeCls
                  : "bg-white/95 dark:bg-slate-900/95 border-slate-200 dark:border-slate-800 hover:border-teal-300 text-slate-800 dark:text-slate-100 shadow-2xs"
              }`}
            >
              <div
                className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                  active ? "bg-white/20 text-white" : "bg-slate-100 dark:bg-slate-800"
                }`}
              >
                <Icon className={`w-4.5 h-4.5 ${active ? "text-white" : card.iconCls}`} />
              </div>
              <div className="min-w-0">
                <div className="text-xs sm:text-sm font-black leading-tight truncate">{card.title}</div>
                <div
                  className={`text-[11px] mt-0.5 leading-snug line-clamp-2 ${
                    active ? "text-white/85" : "text-slate-500 dark:text-slate-400"
                  }`}
                >
                  {card.desc}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Trạm tìm kiếm & thẩm định AI */}
      <AiDiscoveryTab role={role} onCheckApiStatus={() => void runApiCheck()} />

      {/* Modal trạng thái các API tìm kiếm */}
      {apiModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs animate-fade-in"
          onClick={() => setApiModalOpen(false)}
        >
          <div
            className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl w-full max-w-lg overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-slate-800/50">
              <div className="flex items-center gap-2">
                <Activity className="w-4.5 h-4.5 text-teal-600" />
                <div>
                  <h3 className="font-black text-sm text-slate-900 dark:text-white">
                    Trạng thái kết nối API Tìm Kiếm
                  </h3>
                  {apiStatuses && (
                    <p className="text-[11px] text-slate-500">
                      Sẵn sàng {apiStatuses.okCount}/{apiStatuses.totalCount} dịch vụ · Cập nhật{" "}
                      {new Date(apiStatuses.checkedAt).toLocaleTimeString("vi-VN")}
                    </p>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void runApiCheck()}
                  disabled={checkingApi}
                  className="p-1.5 rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
                  title="Kiểm tra lại"
                >
                  <RefreshCw className={`w-4 h-4 ${checkingApi ? "animate-spin" : ""}`} />
                </button>
                <button
                  type="button"
                  onClick={() => setApiModalOpen(false)}
                  className="p-1.5 rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="p-4 max-h-[65vh] overflow-y-auto space-y-2">
              {checkingApi && !apiStatuses ? (
                <div className="py-10 text-center text-xs text-slate-500 flex flex-col items-center gap-2">
                  <RefreshCw className="w-6 h-6 animate-spin text-teal-600" />
                  <span>Đang ping kiểm tra 9 API tìm kiếm & AI...</span>
                </div>
              ) : apiStatuses ? (
                apiStatuses.services.map((svc) => (
                  <div
                    key={svc.name}
                    className="flex items-center justify-between gap-3 rounded-xl border border-slate-200/80 dark:border-slate-800 px-3.5 py-2.5 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {svc.status === "OK" ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      ) : svc.status === "NOT_CONFIGURED" ? (
                        <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
                      ) : (
                        <XCircle className="w-4 h-4 text-rose-600 shrink-0" />
                      )}
                      <span className="font-bold text-slate-800 dark:text-slate-100">{svc.name}</span>
                    </div>
                    <span
                      className={`text-[11px] font-medium truncate max-w-[230px] ${
                        svc.status === "OK"
                          ? "text-emerald-700 dark:text-emerald-400"
                          : svc.status === "NOT_CONFIGURED"
                            ? "text-amber-700 dark:text-amber-400"
                            : "text-rose-700 dark:text-rose-400"
                      }`}
                      title={svc.message}
                    >
                      {svc.message}
                    </span>
                  </div>
                ))
              ) : (
                <div className="py-8 text-center text-xs text-slate-400">
                  Bấm Làm mới để kiểm tra trạng thái API.
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function TimDoiTacPage() {
  return (
    <Suspense fallback={<div className="card p-10 text-center opacity-60">Đang tải...</div>}>
      <TimDoiTacContent />
    </Suspense>
  );
}
