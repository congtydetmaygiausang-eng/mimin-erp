"use client";

import { useState, useEffect, useCallback } from "react";
import { supabase as sb } from "@/lib/supabase/client";
import { Package, Factory, Droplets, Boxes, ArrowRight, RefreshCw } from "lucide-react";

interface LenhRow {
  id: string; trang_thai: string; ten_soi: string; ma_lo_soi: string;
  so_kg_soi: number; mau_nhuom: string; so_kg_vai_tp: number | null; ngay_tao: string;
}

const SL: Record<string, string> = {
  Dang_det: "Đang dệt", Da_det: "Vải mộc", Dang_nhuom: "Đang nhuộm", Hoan_thanh: "Hoàn thành",
};
const SC: Record<string, string> = {
  Dang_det: "bg-violet-500", Da_det: "bg-amber-500", Dang_nhuom: "bg-rose-500", Hoan_thanh: "bg-emerald-500",
};

export function Dashboard() {
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState({
    soiLoai: 0, soiKg: 0,
    dangDet: 0, daDet: 0,
    dangNhuom: 0, hoanThanh: 0,
    vaiLoai: 0, vaiKg: 0,
  });
  const [recentLenhs, setRecentLenhs] = useState<LenhRow[]>([]);

  const load = useCallback(async () => {
    if (!sb) return;
    setLoading(true);
    const [soiRes, lenhRes, vaiRes] = await Promise.all([
      sb.from("kho").select("sku,ton_kho").eq("loai", "Soi"),
      sb.from("lenh_det_nhuom").select("id,trang_thai,ten_soi,ma_lo_soi,so_kg_soi,mau_nhuom,so_kg_vai_tp,ngay_tao")
        .order("ngay_tao", { ascending: false }).limit(30),
      sb.from("kho").select("sku,ton_kho").eq("loai", "Vai"),
    ]);

    const soiAll  = soiRes.data  || [];
    const lenhAll = lenhRes.data || [];
    const vaiAll  = vaiRes.data  || [];

    setStats({
      soiLoai: soiAll.filter((s) => s.ton_kho > 0).length,
      soiKg:   soiAll.reduce((sum, s) => sum + (s.ton_kho || 0), 0),
      dangDet:   lenhAll.filter((l) => l.trang_thai === "Dang_det").length,
      daDet:     lenhAll.filter((l) => l.trang_thai === "Da_det").length,
      dangNhuom: lenhAll.filter((l) => l.trang_thai === "Dang_nhuom").length,
      hoanThanh: lenhAll.filter((l) => l.trang_thai === "Hoan_thanh").length,
      vaiLoai: vaiAll.filter((v) => v.ton_kho > 0).length,
      vaiKg:   vaiAll.filter((v) => v.ton_kho > 0).reduce((sum, v) => sum + (v.ton_kho || 0), 0),
    });
    setRecentLenhs(lenhAll.slice(0, 10));
    setLoading(false);
  }, []);

  useEffect(() => { void load(); }, [load]);

  const StatCard = ({ icon: Icon, label, value, sub, color }: {
    icon: any; label: string; value: string | number; sub: string; color: string;
  }) => (
    <div className={`rounded-2xl border p-4 ${color}`}>
      <div className="mb-2 flex items-center gap-2 opacity-70">
        <Icon className="h-4 w-4" />
        <span className="text-xs font-semibold">{label}</span>
      </div>
      <div className="text-2xl font-black">{value}</div>
      <div className="mt-0.5 text-xs opacity-60">{sub}</div>
    </div>
  );

  const FlowBubble = ({ label, count, color, sub }: { label: string; count: number; color: string; sub?: string }) => (
    <div className="flex flex-col items-center gap-1">
      <div className={`flex h-12 w-12 items-center justify-center rounded-full text-lg font-black text-white shadow-sm ${color}`}>
        {count}
      </div>
      <div className="text-center text-[11px] font-semibold leading-tight">{label}</div>
      {sub && <div className="text-[10px] opacity-50">{sub}</div>}
    </div>
  );

  return (
    <div className="space-y-4 p-3">
      {/* Stat cards */}
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        <StatCard icon={Package} label="Kho sợi" value={loading ? "..." : `${stats.soiLoai} loại`}
          sub={`${stats.soiKg.toLocaleString("vi-VN")} kg tồn`}
          color="border-blue-100 bg-blue-50 text-blue-900" />
        <StatCard icon={Factory} label="Đang dệt mộc" value={loading ? "..." : stats.dangDet + stats.daDet}
          sub={`${stats.dangDet} đang dệt · ${stats.daDet} chờ nhuộm`}
          color="border-violet-100 bg-violet-50 text-violet-900" />
        <StatCard icon={Droplets} label="Đang nhuộm" value={loading ? "..." : stats.dangNhuom}
          sub={`${stats.hoanThanh} lệnh hoàn thành`}
          color="border-rose-100 bg-rose-50 text-rose-900" />
        <StatCard icon={Boxes} label="Kho vải TP" value={loading ? "..." : `${stats.vaiLoai} loại`}
          sub={`${stats.vaiKg.toLocaleString("vi-VN")} kg còn hàng`}
          color="border-emerald-100 bg-emerald-50 text-emerald-900" />
      </div>

      {/* Flow pipeline */}
      <div className="card rounded-2xl border border-slate-200/90 bg-white/95 p-4 shadow-sm">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-700">Luồng sản xuất vải</h3>
          <button onClick={load} className="rounded-lg p-1.5 text-slate-400 hover:text-slate-600">
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
        <div className="flex items-center justify-center gap-2 overflow-x-auto pb-1">
          <FlowBubble label="Kho sợi" count={stats.soiLoai} color="bg-blue-500" sub="loại còn hàng" />
          <ArrowRight className="h-5 w-5 shrink-0 text-slate-300" />
          <FlowBubble label="Đang dệt" count={stats.dangDet} color="bg-violet-500" sub="lệnh" />
          <ArrowRight className="h-5 w-5 shrink-0 text-slate-300" />
          <FlowBubble label="Vải mộc" count={stats.daDet} color="bg-amber-500" sub="chờ nhuộm" />
          <ArrowRight className="h-5 w-5 shrink-0 text-slate-300" />
          <FlowBubble label="Đang nhuộm" count={stats.dangNhuom} color="bg-rose-500" sub="lệnh" />
          <ArrowRight className="h-5 w-5 shrink-0 text-slate-300" />
          <FlowBubble label="Kho vải TP" count={stats.vaiLoai} color="bg-emerald-500" sub="loại còn hàng" />
        </div>
      </div>

      {/* Recent lenh det nhuom */}
      <div className="card rounded-2xl border border-slate-200/90 bg-white/95 p-4 shadow-sm">
        <h3 className="mb-3 text-sm font-bold text-slate-700">Lệnh dệt nhuộm gần đây</h3>
        {loading ? (
          <p className="py-3 text-center text-xs opacity-50">Đang tải...</p>
        ) : recentLenhs.length === 0 ? (
          <p className="py-3 text-center text-xs opacity-50">
            Chưa có lệnh nào. Vào tab <b>Quy trình → Dệt mộc</b> để tạo lệnh đầu tiên.
          </p>
        ) : (
          <div className="space-y-1.5">
            {recentLenhs.map((l) => (
              <div key={l.id} className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/60 px-3 py-2 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-mono font-bold text-slate-600 shrink-0">{l.id}</span>
                  <span className="truncate text-slate-500">{l.ten_soi || l.ma_lo_soi}</span>
                  {l.mau_nhuom && <span className="shrink-0 rounded bg-slate-200 px-1.5 py-0.5 text-slate-600">{l.mau_nhuom}</span>}
                </div>
                <div className="flex items-center gap-2 shrink-0 ml-2">
                  <span className="text-slate-400">{l.so_kg_soi.toLocaleString()}kg</span>
                  {l.so_kg_vai_tp != null && (
                    <span className="text-emerald-600 font-semibold">→ {l.so_kg_vai_tp.toLocaleString()}kg</span>
                  )}
                  <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold text-white ${SC[l.trang_thai] || "bg-slate-400"}`}>
                    {SL[l.trang_thai] || l.trang_thai}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
