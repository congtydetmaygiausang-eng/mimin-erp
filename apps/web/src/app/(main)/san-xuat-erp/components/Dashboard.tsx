"use client";

import { useState, useEffect, useCallback } from "react";
import { supabase as sb } from "@/lib/supabase/client";
import { Package, Factory, Droplets, Boxes, ArrowRight, RefreshCw } from "lucide-react";

interface LenhRow {
  id: string; trang_thai: string; ten_soi: string; ma_lo_soi: string;
  so_kg_soi: number; so_kg_det_thuc_te?: number | null; ghi_chu?: string | null;
  mau_nhuom: string; so_kg_vai_tp: number | null; ngay_tao: string;
}

const SL: Record<string, string> = {
  Dang_det: "Đang dệt", Da_det: "Vải mộc", Dang_nhuom: "Đang nhuộm", Hoan_thanh: "Hoàn thành",
};
const SC: Record<string, string> = {
  Dang_det: "bg-cyan-50 text-cyan-800 border-cyan-200",
  Da_det: "bg-amber-50 text-amber-800 border-amber-200",
  Dang_nhuom: "bg-rose-50 text-rose-700 border-rose-200",
  Hoan_thanh: "bg-emerald-50 text-emerald-700 border-emerald-200",
};

export function Dashboard() {
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState({
    soiLoai: 0, soiKg: 0, soiNhapKg: 0,
    dangDet: 0, daDet: 0, daDetTotalCount: 0, daDetKg: 0,
    dangNhuom: 0, hoanThanh: 0, daNhuomKg: 0,
    vaiLoai: 0, vaiKg: 0, vaiTien: 0,
  });
  const [recentLenhs, setRecentLenhs] = useState<LenhRow[]>([]);

  const load = useCallback(async () => {
    if (!sb) return;
    setLoading(true);
    const [soiRes, soiGdRes, lenhRes, vaiRes] = await Promise.all([
      sb.from("kho").select("sku,ton_kho,don_gia").ilike("loai", "%soi%"),
      sb.from("giao_dich_kho").select("so_luong").ilike("loai", "%soi%").eq("loai_gd", "nhap"),
      sb.from("lenh_det_nhuom").select("id,trang_thai,ten_soi,ma_lo_soi,so_kg_soi,so_kg_det_thuc_te,ghi_chu,mau_nhuom,so_kg_vai_tp,ngay_tao")
        .order("ngay_tao", { ascending: false }).limit(200),
      sb.from("kho").select("sku,ton_kho,don_gia").eq("loai", "Vai"),
    ]);

    const soiAll  = soiRes.data   || [];
    const soiGds  = soiGdRes.data || [];
    const lenhAll = lenhRes.data  || [];
    const vaiAll  = vaiRes.data   || [];

    let doneMap: Record<string, { kgTP?: number }> = {};
    try {
      const raw = typeof window !== "undefined" ? localStorage.getItem("mimin_nhuom_da_xong_ids") : null;
      if (raw) doneMap = JSON.parse(raw);
    } catch { /* ignore */ }

    const soiKg = soiAll.reduce((sum, s) => sum + (Number(s.ton_kho) || 0), 0);
    const soiNhapFromGd = soiGds.reduce((sum, g) => sum + (Number(g.so_luong) || 0), 0);
    const soiXuatLenh = lenhAll.reduce((sum, l) => sum + (Number(l.so_kg_soi) || 0), 0);
    const soiNhapKg = soiNhapFromGd > 0 ? soiNhapFromGd : (soiKg + soiXuatLenh);

    const detCompleted = lenhAll.filter((l) => ["Da_det", "Dang_nhuom", "Hoan_thanh"].includes(l.trang_thai));
    const daDetKg = detCompleted.reduce((sum, l) => {
      let kgMoc = Number(l.so_kg_det_thuc_te) || 0;
      try {
        const idx = String(l.ghi_chu || "").indexOf("[CAY_MOC]:");
        if (idx >= 0) {
          const parsed = JSON.parse(String(l.ghi_chu).slice(idx + 10));
          if (Array.isArray(parsed) && parsed.length > 0) {
            kgMoc = parsed.reduce((s: number, c: any) => s + (Number(c?.kg) || 0), 0);
          }
        }
      } catch { /* ignore */ }
      return sum + kgMoc;
    }, 0);

    const nhuomDone = lenhAll.filter((l) => l.trang_thai === "Hoan_thanh");
    const daNhuomKg = nhuomDone.reduce((sum, l) => {
      const kgTP = Number(doneMap?.[l.id]?.kgTP) || Number(l.so_kg_vai_tp) || 0;
      return sum + kgTP;
    }, 0);

    const vaiActive = vaiAll.filter((v) => (Number(v.ton_kho) || 0) > 0);
    const vaiKg = vaiActive.reduce((sum, v) => sum + (Number(v.ton_kho) || 0), 0);
    const vaiTien = vaiActive.reduce((sum, v) => sum + (Number(v.ton_kho) || 0) * (Number(v.don_gia) || 0), 0);

    setStats({
      soiLoai: soiAll.filter((s) => (Number(s.ton_kho) || 0) > 0).length,
      soiKg: Math.round(soiKg * 10) / 10,
      soiNhapKg: Math.round(soiNhapKg * 10) / 10,
      dangDet:   lenhAll.filter((l) => l.trang_thai === "Dang_det").length,
      daDet:     lenhAll.filter((l) => l.trang_thai === "Da_det").length,
      daDetTotalCount: detCompleted.length,
      daDetKg: Math.round(daDetKg * 10) / 10,
      dangNhuom: lenhAll.filter((l) => l.trang_thai === "Dang_nhuom").length,
      hoanThanh: nhuomDone.length,
      daNhuomKg: Math.round(daNhuomKg * 10) / 10,
      vaiLoai: vaiActive.length,
      vaiKg: Math.round(vaiKg * 100) / 100,
      vaiTien: Math.round(vaiTien),
    });
    setRecentLenhs(lenhAll.slice(0, 10));
    setLoading(false);
  }, []);

  useEffect(() => { void load(); }, [load]);

  const StatCard = ({
    icon: Icon,
    label,
    badge,
    value,
    sub,
    valueColor,
    badgeColor,
    accentBg,
  }: {
    icon: any;
    label: string;
    badge: string;
    value: string | number;
    sub: string;
    valueColor: string;
    badgeColor: string;
    accentBg: string;
  }) => (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 p-4 sm:p-5 shadow-sm hover:shadow-md hover:border-teal-400 transition-all min-h-[128px] flex flex-col justify-between">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-500 truncate">
          <Icon className={`h-4 w-4 shrink-0 ${valueColor}`} />
          <span className="truncate">{label}</span>
        </span>
        <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold border shrink-0 ${badgeColor}`}>
          {badge}
        </span>
      </div>
      <div className={`text-2xl lg:text-3xl font-extrabold tracking-tight tabular-nums mt-2 ${valueColor}`}>{value}</div>
      <div className={`mt-2 px-2.5 py-1.5 rounded-xl border text-xs font-medium ${accentBg}`}>
        {sub}
      </div>
    </div>
  );

  const flowStages = [
    { label: "Kho sợi", count: stats.soiLoai, sub: `${stats.soiKg.toLocaleString("vi-VN")} kg`, dot: "bg-sky-500", text: "text-sky-700" },
    { label: "Đang dệt", count: stats.dangDet, sub: "lệnh dệt mộc", dot: "bg-cyan-500", text: "text-cyan-700" },
    { label: "Vải mộc", count: stats.daDet, sub: "chờ xuất nhuộm", dot: "bg-amber-500", text: "text-amber-700" },
    { label: "Đang nhuộm", count: stats.dangNhuom, sub: "mẻ đang xử lý", dot: "bg-rose-500", text: "text-rose-700" },
    { label: "Kho vải TP", count: stats.vaiLoai, sub: `${stats.vaiKg.toLocaleString("vi-VN")} kg`, dot: "bg-emerald-500", text: "text-emerald-700" },
  ];

  return (
    <div className="space-y-5">
      {/* 4 Thẻ KPI chuẩn Vải Thành Phẩm */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatCard
          icon={Package}
          label="Kho sợi (Tồn / Đã nhập)"
          badge={`${stats.soiLoai} loại`}
          value={loading ? "..." : `${stats.soiKg.toLocaleString("vi-VN")} kg`}
          sub={`Tổng sợi đã nhập: ${stats.soiNhapKg.toLocaleString("vi-VN")} kg`}
          valueColor="text-sky-700"
          badgeColor="bg-sky-50 text-sky-700 border-sky-200"
          accentBg="bg-slate-50 border-slate-100 text-slate-600"
        />
        <StatCard
          icon={Factory}
          label="Lệnh đã dệt"
          badge="Gia công dệt"
          value={loading ? "..." : `${stats.daDetTotalCount} lệnh`}
          sub={`Tổng kg đã dệt: ${stats.daDetKg.toLocaleString("vi-VN")} kg mộc`}
          valueColor="text-teal-700"
          badgeColor="bg-teal-50 text-teal-700 border-teal-200"
          accentBg="bg-teal-50/60 border-teal-100 text-teal-800"
        />
        <StatCard
          icon={Droplets}
          label="Nhuộm hoàn thành"
          badge="1 kg ≈ 2 m"
          value={loading ? "..." : `${stats.hoanThanh} lệnh`}
          sub={`${stats.daNhuomKg.toLocaleString("vi-VN")} kg đã nhuộm · ~${Math.round(stats.daNhuomKg * 2).toLocaleString("vi-VN")} m`}
          valueColor="text-amber-700"
          badgeColor="bg-amber-50 text-amber-700 border-amber-200"
          accentBg="bg-slate-50 border-slate-100 text-slate-600"
        />
        <StatCard
          icon={Boxes}
          label={`Kho vải TP (${stats.vaiLoai} loại)`}
          badge="Thành phẩm"
          value={loading ? "..." : `${stats.vaiKg.toLocaleString("vi-VN")} kg`}
          sub={`Tổng giá trị: ${stats.vaiTien.toLocaleString("vi-VN")}đ`}
          valueColor="text-emerald-700"
          badgeColor="bg-emerald-50 text-emerald-700 border-emerald-200"
          accentBg="bg-emerald-50/60 border-emerald-100 text-emerald-800"
        />
      </div>

      {/* Luồng sản xuất vải (card grid sạch, đồng bộ desktop & mobile) */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 p-4 sm:p-5 shadow-sm">
        <div className="mb-4 flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm sm:text-base font-bold text-slate-800 flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-teal-600" />
              Luồng sản xuất chuỗi vải
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">Theo dõi số lượng lệnh và vật tư tại từng công đoạn</p>
          </div>
          <button
            type="button"
            onClick={load}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-600 hover:border-teal-400 hover:bg-teal-50 hover:text-teal-800 transition cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin text-teal-600" : ""}`} />
            <span>Làm mới</span>
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 sm:gap-3">
          {flowStages.map((stage, idx) => (
            <div
              key={stage.label}
              className="relative rounded-2xl border border-slate-200/80 bg-slate-50/70 hover:bg-white hover:border-teal-400 hover:shadow-sm p-3.5 transition-all flex flex-col justify-between"
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-xs font-semibold text-slate-600 flex items-center gap-1.5 truncate">
                  <span className={`w-2 h-2 rounded-full shrink-0 ${stage.dot}`} />
                  <span className="truncate">{stage.label}</span>
                </span>
                <span className="tabular-nums text-[11px] font-bold text-slate-400">0{idx + 1}</span>
              </div>
              <div className={`mt-2 text-2xl font-extrabold tracking-tight tabular-nums ${stage.text}`}>
                {loading ? "..." : stage.count}
              </div>
              <div className="mt-1 text-xs font-medium text-slate-500 truncate">{stage.sub}</div>
              {idx < flowStages.length - 1 && (
                <ArrowRight className="hidden sm:block h-3.5 w-3.5 text-teal-400/80 absolute -right-2.5 top-1/2 -translate-y-1/2 z-10 bg-white rounded-full" />
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Lệnh dệt nhuộm gần đây */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 p-4 sm:p-5 shadow-sm">
        <div className="flex items-center justify-between mb-3.5">
          <h3 className="text-sm sm:text-base font-bold text-slate-800 flex items-center gap-2">
            <span>Lệnh dệt nhuộm gần đây</span>
            <span className="px-2 py-0.5 rounded-full text-[11px] tabular-nums font-bold bg-teal-50 text-teal-700 border border-teal-200">
              {recentLenhs.length}
            </span>
          </h3>
          <span className="text-xs text-slate-400 hidden sm:inline">Tự động cập nhật 10 lệnh mới nhất</span>
        </div>

        {loading ? (
          <p className="py-6 text-center text-xs text-slate-400">Đang tải dữ liệu...</p>
        ) : recentLenhs.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-400">
            Chưa có lệnh nào. Vào tab <b className="text-teal-700">Quy trình Sợi - Dệt - Nhuộm</b> để tạo lệnh đầu tiên.
          </p>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
            {recentLenhs.map((l) => (
              <div
                key={l.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-2xl border border-slate-200/80 bg-slate-50/50 hover:bg-white hover:border-teal-400 hover:shadow-sm px-3.5 py-3 text-xs transition-all"
              >
                <div className="flex items-center gap-2 min-w-0 flex-wrap">
                  <span className="tabular-nums font-bold text-xs bg-slate-100 px-2 py-0.5 rounded-md text-slate-700 border border-slate-200 shrink-0">
                    {l.id}
                  </span>
                  <span className="font-semibold text-slate-700 truncate">{l.ten_soi || l.ma_lo_soi}</span>
                  {l.mau_nhuom && (
                    <span className="shrink-0 rounded-full bg-teal-50 border border-teal-200 px-2 py-0.5 text-[11px] font-semibold text-teal-700">
                      {l.mau_nhuom}
                    </span>
                  )}
                </div>
                <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                  <div className="tabular-nums font-semibold text-xs text-slate-500">
                    <span>{l.so_kg_soi.toLocaleString()} kg</span>
                    {l.so_kg_vai_tp != null && (
                      <span className="text-emerald-700 font-bold ml-1.5">→ {l.so_kg_vai_tp.toLocaleString()} kg TP</span>
                    )}
                  </div>
                  <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${SC[l.trang_thai] || "bg-slate-100 text-slate-600 border-slate-200"}`}>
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
