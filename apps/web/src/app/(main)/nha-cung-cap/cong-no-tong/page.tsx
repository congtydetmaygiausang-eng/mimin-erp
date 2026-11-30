"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  Wallet,
  Building2,
  DollarSign,
  AlertCircle,
  CreditCard,
  Search,
  X,
  Phone,
  ShieldAlert,
  CheckCircle2,
  ChevronRight,
  TrendingUp,
  FileText,
  ArrowUpRight,
} from "lucide-react";
import { formatVND, formatVNDShort } from "@/lib/data/real-data";
import { useSupplierRelations, EmptyRelationState } from "../supplier-relations";
import { DataViewToggle, type ViewMode } from "@/components/DataViewToggle";

export default function CongNoTongPage() {
  const { suppliers } = useSupplierRelations();
  const [search, setSearch] = useState("");
  const [filterType, setFilterType] = useState<"ALL" | "DEBT" | "NO_DEBT" | "OVER_LIMIT">("ALL");
  const [viewMode, setViewMode] = useState<ViewMode>("table");

  // Thống kê công nợ
  const stats = useMemo(() => {
    const total = suppliers.reduce((sum, s) => sum + (s.cong_no || 0), 0);
    const inDebtList = suppliers.filter((s) => (s.cong_no || 0) > 0);
    const noDebtList = suppliers.filter((s) => (s.cong_no || 0) <= 0);
    const totalLimit = suppliers.reduce((sum, s) => sum + (s.han_muc || 50_000_000), 0);
    const overLimitList = suppliers.filter((s) => (s.cong_no || 0) > (s.han_muc || 50_000_000));
    return {
      totalDebt: total,
      inDebtCount: inDebtList.length,
      noDebtCount: noDebtList.length,
      totalLimit,
      overLimitCount: overLimitList.length,
    };
  }, [suppliers]);

  // Bộ lọc
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return suppliers.filter((s) => {
      const matchQ =
        !q ||
        s.ten_ncc.toLowerCase().includes(q) ||
        (s.ma_ncc || "").toLowerCase().includes(q) ||
        (s.nguoi_lh || "").toLowerCase().includes(q) ||
        (s.sdt || "").includes(q);

      const debt = s.cong_no || 0;
      const limit = s.han_muc || 50_000_000;

      if (filterType === "DEBT" && debt <= 0) return false;
      if (filterType === "NO_DEBT" && debt > 0) return false;
      if (filterType === "OVER_LIMIT" && debt <= limit) return false;

      return matchQ;
    });
  }, [suppliers, search, filterType]);

  return (
    <div className="space-y-6 animate-fade-in pb-12 w-full max-w-full overflow-x-hidden">
      {/* ========================================================================= */}
      {/* 1. HERO HEADER BANNER ĐẲNG CẤP (THẺ XANH CHUẨN NHÂN SỰ)                    */}
      {/* ========================================================================= */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-teal-800 via-teal-700 to-cyan-800 p-5 md:p-6 text-white shadow-lg border border-teal-600/30">
        <div className="relative z-10 flex flex-col gap-6">
          {/* Top row: Tiêu đề + Hành động */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold bg-white/15 text-white backdrop-blur-md border border-white/20">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
                Quản Trị Công Nợ · Sổ Quản Lý Công Nợ Phải Trả NCC POLOMIMIN
              </div>
              <h1 className="text-2xl md:text-3xl font-black tracking-tight text-white flex items-center gap-2.5">
                <Wallet className="w-7 h-7 text-teal-200" />
                Công Nợ Tổng Nhà Cung Cấp
              </h1>
              <p className="text-xs md:text-sm text-teal-100 max-w-2xl leading-relaxed">
                Đối soát dư nợ gối đầu, kiểm soát hạn mức tín dụng và lên kế hoạch thanh toán cho các đối tác chuỗi may mặc.
              </p>
            </div>

            {/* Action buttons */}
            <div className="flex items-center gap-2.5 shrink-0 flex-wrap">
              <Link
                href="/nha-cung-cap/thanh-toan"
                className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white hover:bg-teal-50 text-teal-800 font-bold text-xs md:text-sm shadow-md transition-all hover:scale-105 active:scale-95 cursor-pointer"
              >
                <CreditCard className="w-4 h-4 text-teal-700 stroke-[2.5]" />
                Lập Phiếu Thanh Toán
              </Link>
            </div>
          </div>

          {/* Bottom row: 4 Stat Cards kính mờ đồng nhất giao diện */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4 pt-1">
            {/* Card 1: Tổng Dư Nợ */}
            <div className="p-4 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 backdrop-blur-md transition-all shadow-sm">
              <div className="flex items-center justify-between text-teal-200 text-xs">
                <span className="font-semibold flex items-center gap-1.5">
                  <DollarSign className="w-4 h-4 text-rose-300" /> Tổng dư nợ
                </span>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-rose-400/20 text-rose-200 font-medium border border-rose-300/30">
                  Phải trả
                </span>
              </div>
              <div className="text-2xl font-black text-rose-200 mt-2 tabular-nums">
                {formatVNDShort(stats.totalDebt)}
              </div>
              <div className="text-[11px] text-teal-200/80 mt-1 truncate">
                {formatVND(stats.totalDebt)}
              </div>
            </div>

            {/* Card 2: NCC Đang Nợ */}
            <div className="p-4 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 backdrop-blur-md transition-all shadow-sm">
              <div className="flex items-center justify-between text-teal-200 text-xs">
                <span className="font-semibold flex items-center gap-1.5">
                  <Building2 className="w-4 h-4 text-amber-300" /> NCC đang nợ
                </span>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-400/20 text-amber-200 font-medium border border-amber-300/30">
                  Gối đầu
                </span>
              </div>
              <div className="text-2xl font-black text-amber-200 mt-2 tabular-nums">
                {stats.inDebtCount} <span className="text-sm font-semibold text-teal-200">NCC</span>
              </div>
              <div className="text-[11px] text-teal-200/80 mt-1 truncate">
                Trên tổng {suppliers.length} đối tác
              </div>
            </div>

            {/* Card 3: Hết Công Nợ */}
            <div className="p-4 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 backdrop-blur-md transition-all shadow-sm">
              <div className="flex items-center justify-between text-teal-200 text-xs">
                <span className="font-semibold flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-300" /> Hết công nợ
                </span>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-400/20 text-emerald-200 font-medium border border-emerald-300/30">
                  Tất toán
                </span>
              </div>
              <div className="text-2xl font-black text-emerald-200 mt-2 tabular-nums">
                {stats.noDebtCount} <span className="text-sm font-semibold text-teal-200">NCC</span>
              </div>
              <div className="text-[11px] text-teal-200/80 mt-1 truncate">
                Đã thanh toán 100%
              </div>
            </div>

            {/* Card 4: Hạn Mức Cấp */}
            <div className="p-4 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 backdrop-blur-md transition-all shadow-sm">
              <div className="flex items-center justify-between text-teal-200 text-xs">
                <span className="font-semibold flex items-center gap-1.5">
                  <ShieldAlert className="w-4 h-4 text-cyan-300" /> Hạn mức tín dụng
                </span>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-white/15 text-white font-medium border border-white/10">
                  Tín dụng
                </span>
              </div>
              <div className="text-2xl font-black text-white mt-2 tabular-nums">
                {formatVNDShort(stats.totalLimit)}
              </div>
              <div className="text-[11px] text-teal-200/80 mt-1 truncate">
                {stats.overLimitCount > 0 ? `${stats.overLimitCount} NCC vượt hạn mức` : "An toàn hạn mức"}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 3. TÌM KIẾM & BỘ LỌC CÔNG NỢ */}
      <div className="card p-4 sm:p-5 bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-3xl shadow-xs space-y-3.5">
        <div className="relative w-full">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-teal-600" />
          <input
            className="w-full pl-11 pr-10 py-2.5 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500"
            placeholder="Tìm theo tên nhà cung cấp, mã NCC, người liên hệ, SĐT..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {search && (
            <button
              onClick={() => setSearch("")}
              className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 pt-1 border-t border-slate-100 dark:border-slate-800 flex-wrap">
          <div className="flex items-center gap-1.5 flex-wrap">
            {[
              { id: "ALL", label: "Tất cả NCC", count: suppliers.length },
              { id: "DEBT", label: "Đang có nợ", count: stats.inDebtCount },
              { id: "NO_DEBT", label: "Đã tất toán", count: stats.noDebtCount },
              { id: "OVER_LIMIT", label: "Vượt hạn mức", count: stats.overLimitCount },
            ].map((tab) => {
              const active = filterType === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setFilterType(tab.id as any)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 ${
                    active
                      ? "bg-teal-600 text-white shadow-xs"
                      : "bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200"
                  }`}
                >
                  <span>{tab.label}</span>
                  <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono ${active ? "bg-white/20 text-white" : "bg-slate-200 text-slate-600"}`}>
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-3">
            <span className="text-xs font-bold text-slate-500">
              Hiển thị: <b className="text-teal-700 font-mono">{filtered.length}</b> NCC
            </span>
            <DataViewToggle onChange={setViewMode} />
          </div>
        </div>
      </div>

      {/* 4. HIỂN THỊ DỮ LIỆU */}
      {filtered.length === 0 ? (
        <EmptyRelationState>Không tìm thấy nhà cung cấp phù hợp điều kiện lọc.</EmptyRelationState>
      ) : viewMode === "table" ? (
        <div className="card bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-3xl shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-xs text-left">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 font-bold bg-slate-50/80 dark:bg-slate-800/60">
                  <th className="py-3 px-4">MÃ NCC</th>
                  <th className="py-3 px-4">TÊN NHÀ CUNG CẤP</th>
                  <th className="py-3 px-4">LIÊN HỆ & SĐT</th>
                  <th className="py-3 px-4 text-right">HẠN MỨC CHO NỢ</th>
                  <th className="py-3 px-4 text-right">DƯ NỢ HIỆN TẠI</th>
                  <th className="py-3 px-4">TỶ LỆ NỢ</th>
                  <th className="py-3 px-4 text-center">TRẠNG THÁI</th>
                  <th className="py-3 px-4 text-center">THAO TÁC</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.map((s) => {
                  const debt = s.cong_no || 0;
                  const limit = s.han_muc || 50_000_000;
                  const pct = limit > 0 ? Math.min(100, Math.round((debt / limit) * 100)) : 0;
                  const isOver = debt > limit;

                  return (
                    <tr key={s.ma_ncc} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors">
                      <td className="py-3 px-4 font-mono font-bold text-teal-600">{s.ma_ncc}</td>
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-900 dark:text-white">{s.ten_ncc}</div>
                        <div className="text-[11px] text-slate-400">{s.loai || "Vật tư may mặc"}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-800 dark:text-slate-200">{s.nguoi_lh || "Đại diện"}</div>
                        <a href={`tel:${s.sdt}`} className="text-teal-600 font-mono hover:underline text-[11px]">
                          {s.sdt || "—"}
                        </a>
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-slate-600 dark:text-slate-300 tabular-nums">
                        {formatVND(limit)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-black text-rose-600 dark:text-rose-400 tabular-nums">
                        {formatVND(debt)}
                      </td>
                      <td className="py-3 px-4 w-32">
                        <div className="flex items-center justify-between text-[10px] text-slate-400 mb-1">
                          <span>{pct}%</span>
                        </div>
                        <div className="w-full h-1.5 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              isOver ? "bg-rose-600" : pct > 80 ? "bg-amber-500" : "bg-teal-500"
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </td>
                      <td className="py-3 px-4 text-center">
                        <span
                          className={`px-2.5 py-0.5 rounded-full font-bold text-[10px] ${
                            isOver
                              ? "bg-rose-100 text-rose-800 border border-rose-300"
                              : debt > 0
                              ? "bg-amber-100 text-amber-800 border border-amber-300"
                              : "bg-emerald-100 text-emerald-800 border border-emerald-300"
                          }`}
                        >
                          {isOver ? "Vượt hạn mức" : debt > 0 ? "Đang có nợ" : "Đã tất toán"}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-center">
                        <Link
                          href={`/nha-cung-cap/thanh-toan?maNcc=${s.ma_ncc}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-teal-50 text-teal-700 hover:bg-teal-100 font-bold text-[11px] border border-teal-200 transition"
                        >
                          Thanh toán <ChevronRight className="w-3 h-3" />
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((s) => {
            const debt = s.cong_no || 0;
            const limit = s.han_muc || 50_000_000;
            const pct = limit > 0 ? Math.min(100, Math.round((debt / limit) * 100)) : 0;
            const isOver = debt > limit;

            return (
              <div
                key={s.ma_ncc}
                className="card p-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 shadow-xs hover:shadow-md transition flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-teal-50 text-teal-700 border border-teal-200">
                      {s.ma_ncc}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full font-bold text-[10px] ${
                        isOver
                          ? "bg-rose-100 text-rose-800 border border-rose-200"
                          : debt > 0
                          ? "bg-amber-100 text-amber-800 border border-amber-200"
                          : "bg-emerald-100 text-emerald-800 border border-emerald-200"
                      }`}
                    >
                      {isOver ? "Vượt hạn mức" : debt > 0 ? "Đang có nợ" : "Đã tất toán"}
                    </span>
                  </div>

                  <h3 className="font-bold text-base text-slate-900 dark:text-white mt-2">{s.ten_ncc}</h3>
                  <div className="text-xs text-slate-500 mt-0.5">
                    Liên hệ: <b className="text-slate-800 dark:text-slate-200">{s.nguoi_lh || "Đại diện"}</b> (
                    {s.sdt || "—"})
                  </div>

                  <div className="mt-3 p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-400">Dư nợ hiện tại:</span>
                      <span className="font-mono font-bold text-rose-600 dark:text-rose-400 text-sm tabular-nums">
                        {formatVND(debt)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-400">Hạn mức cho nợ:</span>
                      <span className="font-mono text-slate-600 dark:text-slate-300 tabular-nums">
                        {formatVND(limit)}
                      </span>
                    </div>
                    <div className="w-full h-1.5 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden mt-1">
                      <div
                        className={`h-full rounded-full ${
                          isOver ? "bg-rose-600" : pct > 80 ? "bg-amber-500" : "bg-teal-500"
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
                  <span className="text-[11px] text-slate-400">Tỷ lệ sử dụng: {pct}%</span>
                  <Link
                    href={`/nha-cung-cap/thanh-toan?maNcc=${s.ma_ncc}`}
                    className="inline-flex items-center gap-1 text-xs font-bold text-teal-600 hover:text-teal-700"
                  >
                    Thanh toán <ChevronRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
