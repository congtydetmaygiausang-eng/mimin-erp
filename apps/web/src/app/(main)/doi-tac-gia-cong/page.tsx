// Trang quản lý 35 đối tác gia công thật (từ CSV chị Giàu 2026-07-28)
// 7 in/thêu/dập + 4 may quần + 14 may áo tròn + 10 may áo trụ

"use client";

import { useState, useMemo } from "react";
import {
  Users, Search, Phone, MapPin, Building2, CreditCard, FileText,
  CheckCircle2, XCircle, Briefcase, Filter, Scissors, Shirt,
  Hash, Banknote, Shield, AlertTriangle, X, Plus, Edit2, Trash2, Star,
  Layers, Wallet
} from "lucide-react";
import { DOI_TAC_GIA_CONG, thongKeDoiTac, type DoiTacGiaCong, type LoaiDoiTac } from "@/lib/doi-tac-gia-cong";
import { formatVNDShort } from "@/lib/data/real-data";
import { usePermission } from "@/components/PermissionGuard";
import { DataViewToggle, type ViewMode } from "@/components/DataViewToggle";
import { Avatar } from "@/components/Avatar";
import { EntityCard, EntityCardGrid } from "@/components/EntityCard";
import { DanhMucDuLieuTabs } from "@/components/danh-muc-tabs";
import { toast } from "sonner";

import { useDoiTac } from "@/lib/data/doi-tac-store";

const LOAI_TABS: { key: LoaiDoiTac | "ALL"; label: string; icon: any; color: string }[] = [
  { key: "ALL", label: "Tất cả", icon: Users, color: "bg-slate-500" },
  { key: "GC-IN", label: "In / Thêu / Dập", icon: Scissors, color: "bg-violet-500" },
  { key: "GC-QUAN", label: "May quần", icon: Shirt, color: "bg-blue-500" },
  { key: "GC-TRON", label: "May áo tròn", icon: Shirt, color: "bg-emerald-500" },
  { key: "GC-TRU", label: "May áo trụ", icon: Shirt, color: "bg-amber-500" },
];

export default function DoiTacGiaCongPage() {
  const { list, themDoiTac, suaDoiTac, xoaDoiTac, loading } = useDoiTac();
  const [search, setSearch] = useState("");
  const [loaiFilter, setLoaiFilter] = useState<LoaiDoiTac | "ALL">("ALL");
  const [trangThaiFilter, setTrangThaiFilter] = useState<"ALL" | "dang_hop_tac" | "ngung_hop_tac">("ALL");
  const [viewMode, setViewMode] = useState<ViewMode>("table");
  const [selected, setSelected] = useState<DoiTacGiaCong | null>(null);
  const [showForm, setShowForm] = useState<{ mode: "add" | "edit"; dt?: DoiTacGiaCong } | null>(null);
  const perm = usePermission();

  const stats = useMemo(() => {
    return {
      tong: list.length,
      inTheuDap: list.filter(d => d.ma.startsWith("GC-IN-")).length,
      mayQuan: list.filter(d => d.ma.startsWith("GC-QUAN-")).length,
      mayTron: list.filter(d => d.ma.startsWith("GC-TRON-")).length,
      mayTru: list.filter(d => d.ma.startsWith("GC-TRU-")).length,
      dangHopTac: list.filter(d => d.trangThai === "dang_hop_tac").length,
      ngungHopTac: list.filter(d => d.trangThai === "ngung_hop_tac").length,
    }
  }, [list]);

  const filtered = useMemo(() => {
    return list.filter((d) => {
      const matchSearch = [d.tenDonVi, d.nguoiLienHe, d.sdt, d.diaChi, d.ma, d.maSoThue].some(
        (y) => (y || "").toLowerCase().includes(search.toLowerCase())
      );
      const matchLoai = loaiFilter === "ALL" || d.ma.startsWith(loaiFilter + "-");
      const matchTrangThai = trangThaiFilter === "ALL" || d.trangThai === trangThaiFilter;
      return matchSearch && matchLoai && matchTrangThai;
    });
  }, [list, search, loaiFilter, trangThaiFilter]);

  return (
    <div className="space-y-5 animate-fade-in pb-12 w-full max-w-full overflow-x-hidden">
      {/* Tab navigation chuyển nhanh giữa các trang Danh Mục Dữ Liệu */}
      <DanhMucDuLieuTabs />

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
                Quản Trị Gia Công · Mạng Lưới Sản Xuất Outside POLOMIMIN
              </div>
              <h1 className="text-2xl md:text-3xl font-black tracking-tight text-white flex items-center gap-2.5">
                <Users className="w-7 h-7 text-teal-200" />
                Đối Tác Gia Công Outside
              </h1>
              <p className="text-xs md:text-sm text-teal-100 max-w-2xl leading-relaxed">
                Quản lý {stats.tong} đối tác xưởng & vệ tinh · <b className="text-emerald-200 font-bold">{stats.dangHopTac} đang hợp tác</b> · In ấn, ráp quần, áo thun và áo polo.
              </p>
            </div>

            {/* Action buttons */}
            <div className="flex items-center gap-2.5 shrink-0 flex-wrap">
              <button
                onClick={() => setShowForm({ mode: "add" })}
                className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white hover:bg-teal-50 text-teal-800 font-bold text-xs md:text-sm shadow-md transition-all hover:scale-105 active:scale-95 cursor-pointer"
              >
                <Plus className="w-4 h-4 text-teal-700 stroke-[3]" />
                Thêm đối tác mới
              </button>
            </div>
          </div>

          {/* Bottom row: 5 Stat Cards kính mờ đồng nhất giao diện */}
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3 md:gap-4 pt-1">
            {/* KPI 1: Tổng đối tác */}
            <div className="p-4 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 backdrop-blur-md transition-all shadow-sm">
              <div className="flex items-center justify-between text-teal-200 text-xs">
                <span className="font-semibold flex items-center gap-1.5">
                  <Users className="w-4 h-4" /> Tổng đối tác
                </span>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-white/15 text-white font-medium border border-white/10">
                  Xưởng
                </span>
              </div>
              <div className="text-2xl font-black text-white mt-2 tabular-nums">
                {stats.tong} <span className="text-sm font-semibold text-teal-200">đơn vị</span>
              </div>
              <div className="text-[11px] text-teal-200/80 mt-1 truncate">
                {stats.dangHopTac} đang hợp tác
              </div>
            </div>

            {/* KPI 2: In / Thêu / Dập */}
            <div className="p-4 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 backdrop-blur-md transition-all shadow-sm">
              <div className="flex items-center justify-between text-teal-200 text-xs">
                <span className="font-semibold flex items-center gap-1.5">
                  <Scissors className="w-4 h-4 text-violet-300" /> In / Thêu / Dập
                </span>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-violet-400/20 text-violet-200 font-medium border border-violet-300/30">
                  In ấn
                </span>
              </div>
              <div className="text-2xl font-black text-violet-200 mt-2 tabular-nums">
                {stats.inTheuDap} <span className="text-sm font-semibold text-teal-200">xưởng</span>
              </div>
              <div className="text-[11px] text-teal-200/80 mt-1 truncate">
                In lụa, ép decal, thêu vi tính
              </div>
            </div>

            {/* KPI 3: May quần */}
            <div className="p-4 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 backdrop-blur-md transition-all shadow-sm">
              <div className="flex items-center justify-between text-teal-200 text-xs">
                <span className="font-semibold flex items-center gap-1.5">
                  <Shirt className="w-4 h-4 text-blue-300" /> May quần
                </span>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-blue-400/20 text-blue-200 font-medium border border-blue-300/30">
                  Ráp quần
                </span>
              </div>
              <div className="text-2xl font-black text-blue-200 mt-2 tabular-nums">
                {stats.mayQuan} <span className="text-sm font-semibold text-teal-200">xưởng</span>
              </div>
              <div className="text-[11px] text-teal-200/80 mt-1 truncate">
                Shorts, jogger, thể thao
              </div>
            </div>

            {/* KPI 4: May áo tròn */}
            <div className="p-4 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 backdrop-blur-md transition-all shadow-sm">
              <div className="flex items-center justify-between text-teal-200 text-xs">
                <span className="font-semibold flex items-center gap-1.5">
                  <Shirt className="w-4 h-4 text-emerald-300" /> May áo cổ tròn
                </span>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-400/20 text-emerald-200 font-medium border border-emerald-300/30">
                  T-Shirt
                </span>
              </div>
              <div className="text-2xl font-black text-emerald-200 mt-2 tabular-nums">
                {stats.mayTron} <span className="text-sm font-semibold text-teal-200">xưởng</span>
              </div>
              <div className="text-[11px] text-teal-200/80 mt-1 truncate">
                Áo phông, thun trơn, raglan
              </div>
            </div>

            {/* KPI 5: May áo trụ */}
            <div className="p-4 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 backdrop-blur-md transition-all shadow-sm">
              <div className="flex items-center justify-between text-teal-200 text-xs">
                <span className="font-semibold flex items-center gap-1.5">
                  <Shirt className="w-4 h-4 text-amber-300" /> May áo cổ trụ
                </span>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-400/20 text-amber-200 font-medium border border-amber-300/30">
                  Polo
                </span>
              </div>
              <div className="text-2xl font-black text-amber-200 mt-2 tabular-nums">
                {stats.mayTru} <span className="text-sm font-semibold text-teal-200">xưởng</span>
              </div>
              <div className="text-[11px] text-teal-200/80 mt-1 truncate">
                Polo cổ bẻ, nẹp cúc
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Filters & Search */}
      <div className="rounded-3xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5 flex-1">
            {LOAI_TABS.map((tab) => {
              const Icon = tab.icon;
              const count = tab.key === "ALL" ? stats.tong :
                tab.key === "GC-IN" ? stats.inTheuDap :
                tab.key === "GC-QUAN" ? stats.mayQuan :
                tab.key === "GC-TRON" ? stats.mayTron : stats.mayTru;
              const active = loaiFilter === tab.key;
              return (
                <button
                  key={tab.key}
                  onClick={() => setLoaiFilter(tab.key)}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 ${
                    active
                      ? "bg-teal-600 text-white shadow-xs"
                      : "bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300"
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {tab.label}
                  <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono ${active ? "bg-white/20 text-white" : "bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300"}`}>
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <select
              value={trangThaiFilter}
              onChange={(e) => setTrangThaiFilter(e.target.value as any)}
              className="px-3 py-1.5 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 focus:outline-none focus:ring-2 focus:ring-teal-500"
            >
              <option value="ALL">Tất cả trạng thái</option>
              <option value="dang_hop_tac">🟢 Đang hợp tác</option>
              <option value="ngung_hop_tac">🔴 Ngừng hợp tác</option>
            </select>
            <DataViewToggle onChange={setViewMode} />
          </div>
        </div>

        {/* Thanh tìm kiếm toàn năng */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800/60 flex flex-col sm:flex-row items-center gap-3">
          <div className="relative w-full flex-1">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-teal-600 dark:text-teal-400" />
            <input
              className="w-full pl-11 pr-10 py-2.5 rounded-xl bg-slate-50/80 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-semibold text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-transparent transition"
              placeholder="Tìm tên xưởng, mã đối tác, người liên hệ, SĐT, địa chỉ, MST..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          <span className="text-xs font-bold text-slate-500 dark:text-slate-400 whitespace-nowrap self-end sm:self-center">
            Hiển thị: <b className="text-teal-700 dark:text-teal-400 font-mono">{filtered.length}</b> / {list.length} xưởng
          </span>
        </div>
      </div>

      {/* Table view & Mobile Cards */}
      {viewMode === "table" && (
        <div className="card overflow-hidden">
          {/* Desktop Table */}
          <div className="overflow-x-auto hidden md:block">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left border-b bg-slate-50" style={{ borderColor: "var(--border)" }}>
                  <th className="p-3 font-semibold">Mã</th>
                  <th className="p-3 font-semibold">Tên đơn vị / Người LH</th>
                  <th className="p-3 font-semibold">Loại</th>
                  <th className="p-3 font-semibold">SĐT</th>
                  <th className="p-3 font-semibold">Địa chỉ</th>
                  <th className="p-3 font-semibold">MST</th>
                  <th className="p-3 font-semibold text-center">Trạng thái</th>
                  <th className="p-3 font-semibold text-center">Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {filtered.length === 0 ? (
                  <tr><td colSpan={8} className="p-8 text-center text-slate-500 text-sm">Không tìm thấy đối tác nào</td></tr>
                ) : filtered.map((d) => (
                  <tr key={d.ma} className="border-b last:border-0 hover:bg-slate-50/50" style={{ borderColor: "var(--border)" }}>
                    <td className="p-3 font-mono text-xs">
                      <div className="font-semibold text-brand-600">{d.ma}</div>
                      <div className="text-[10px] text-slate-400">STT {d.stt}</div>
                    </td>
                    <td className="p-3">
                      <div className="font-medium">{d.tenDonVi}</div>
                      <div className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
                        <Users className="w-3 h-3" /> {d.nguoiLienHe}
                      </div>
                    </td>
                    <td className="p-3 text-xs">
                      <span className="px-2 py-0.5 rounded bg-violet-500/10 text-violet-700">{d.chuyenMon}</span>
                    </td>
                    <td className="p-3 text-xs">
                      {d.sdt ? (
                        <a href={`tel:${d.sdt}`} className="flex items-center gap-1 text-brand-600 hover:underline">
                          <Phone className="w-3 h-3" /> {d.sdt}
                        </a>
                      ) : <span className="text-slate-400">—</span>}
                    </td>
                    <td className="p-3 text-xs max-w-xs">
                      {d.diaChi ? (
                        <div className="flex items-start gap-1 text-slate-700">
                          <MapPin className="w-3 h-3 mt-0.5 flex-shrink-0" />
                          <span className="line-clamp-2">{d.diaChi}</span>
                        </div>
                      ) : <span className="text-slate-400">—</span>}
                    </td>
                    <td className="p-3 text-xs font-mono text-slate-600">{d.maSoThue && d.maSoThue !== "---" ? d.maSoThue : <span className="text-slate-400">—</span>}</td>
                    <td className="p-3 text-center">
                      {d.trangThai === "dang_hop_tac" ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs bg-emerald-100 text-emerald-700">
                          <CheckCircle2 className="w-3 h-3" /> Đang hợp tác
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs bg-rose-100 text-rose-700">
                          <XCircle className="w-3 h-3" /> Ngừng
                        </span>
                      )}
                    </td>
                    <td className="p-3 text-center">
                      <button
                        onClick={() => setSelected(d)}
                        className="text-xs px-2.5 py-1 rounded bg-brand-500 text-white hover:bg-brand-600"
                      >
                        Xem chi tiết
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          
          {/* Mobile Cards for Table View */}
          <div className="md:hidden flex flex-col gap-2 p-2 bg-slate-50">
            {filtered.length === 0 ? (
              <div className="p-8 text-center text-slate-500 text-sm">Không tìm thấy đối tác nào</div>
            ) : filtered.map((d) => (
              <div key={d.ma} className="bg-white border rounded-xl p-3 shadow-sm flex flex-col gap-2">
                <div className="flex justify-between items-start">
                  <div>
                    <div className="font-semibold text-brand-700">{d.tenDonVi}</div>
                    <div className="text-[10px] text-slate-500 flex items-center gap-1 mt-0.5">
                      <span className="font-mono">{d.ma}</span> • <Users className="w-3 h-3" /> {d.nguoiLienHe}
                    </div>
                  </div>
                  {d.trangThai === "dang_hop_tac" ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-700">
                      <CheckCircle2 className="w-3 h-3" /> Đang hợp tác
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-700">
                      <XCircle className="w-3 h-3" /> Ngừng
                    </span>
                  )}
                </div>
                
                <div className="flex flex-wrap items-center gap-2 mt-1">
                  <span className="px-2 py-0.5 rounded bg-violet-500/10 text-violet-700 text-[10px] font-medium">{d.chuyenMon}</span>
                  {d.sdt && (
                    <a href={`tel:${d.sdt}`} className="flex items-center gap-1 text-[11px] text-brand-600 hover:underline">
                      <Phone className="w-3 h-3" /> {d.sdt}
                    </a>
                  )}
                </div>

                <div className="flex justify-between items-center mt-2 pt-2 border-t border-slate-100">
                  <div className="text-[11px] text-slate-500 flex items-start gap-1 max-w-[70%]">
                    <MapPin className="w-3 h-3 mt-0.5 flex-shrink-0" />
                    <span className="line-clamp-1">{d.diaChi || "Chưa có địa chỉ"}</span>
                  </div>
                  <button
                    onClick={() => setSelected(d)}
                    className="text-[10px] px-2 py-1 rounded bg-brand-50 text-brand-600 hover:bg-brand-100 font-semibold"
                  >
                    Chi tiết
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Card view */}
      {viewMode === "card" && (
        <EntityCardGrid cols={4}>
          {filtered.map((d) => (
            <EntityCard
              key={d.ma}
              name={d.tenDonVi}
              avatarSize="lg"
              contactPhone={d.sdt}
              badges={[
                { label: d.chuyenMon, bg: "bg-violet-500/15", color: "text-violet-700" },
                {
                  label: d.trangThai === "dang_hop_tac" ? "Đang hợp tác" : "Ngừng",
                  bg: d.trangThai === "dang_hop_tac" ? "bg-emerald-500/15" : "bg-rose-500/15",
                  color: d.trangThai === "dang_hop_tac" ? "text-emerald-700" : "text-rose-700",
                },
              ]}
              subtitle={<span className="font-mono text-[10px]">{d.ma} · {d.nguoiLienHe}</span>}
              stats={[
                { label: "SĐT", value: d.sdt || "—", icon: Phone },
                { label: "MST", value: d.maSoThue && d.maSoThue !== "---" ? d.maSoThue : "—", icon: FileText },
                { label: "NH", value: d.nganHang || "—", icon: Banknote },
                { label: "Số lô đã làm", value: "—", icon: Layers },
                { label: "Công nợ", value: d.congNo && d.congNo > 0 ? formatVNDShort(d.congNo) : "—", icon: Wallet },
              ]}
              onView={() => setSelected(d)}
            />
          ))}
        </EntityCardGrid>
      )}

      {/* Detail Modal */}
      {selected && <DoiTacDetail dt={selected} onClose={() => setSelected(null)} onEdit={(dt) => { setSelected(null); setShowForm({ mode: "edit", dt }); }} onDelete={async (dt) => { if(confirm(`Xoá đối tác ${dt.tenDonVi}?`)) { const ok = await xoaDoiTac(dt.ma); if(ok) { toast.success(`Đã xoá ${dt.tenDonVi}`); setSelected(null); } else toast.error("Lỗi khi xoá"); } }} />}
      {showForm && (
        <DoiTacFormModal
          mode={showForm.mode}
          dt={showForm.dt}
          onClose={() => setShowForm(null)}
          onSave={async (newDt) => {
            if (showForm.mode === "add") {
              const ok = await themDoiTac(newDt);
              if (ok) toast.success("Thêm đối tác gia công mới thành công");
              else toast.error("Lỗi khi thêm đối tác");
            } else {
              const ok = await suaDoiTac(newDt);
              if (ok) toast.success("Cập nhật thành công");
              else toast.error("Lỗi khi cập nhật đối tác");
            }
            setShowForm(null);
          }}
        />
      )}
    </div>
  );
}

function DoiTacFormModal({ mode, dt, onClose, onSave }: { mode: "add" | "edit"; dt?: DoiTacGiaCong; onClose: () => void; onSave: (d: any) => void }) {
  const [form, setForm] = useState<any>(dt || {
    ma: `GC-${Date.now().toString().slice(-4)}`,
    tenDonVi: "",
    nguoiLienHe: "",
    chuyenMon: "In-Thêu",
    sdt: "",
    email: "",
    diaChi: "",
    soTaiKhoan: "",
    nganHang: "",
    maSoThue: "",
    trangThai: "dang_hop_tac",
    ghiChu: "",
    avatar: "",
    // === P0/P1 - 2026-08-07 - Cong no gia cong ===
    congNo: 0,
    daThanhToan: 0,
    conLai: 0,
    hanMucNo: 0,
    ngayHopTac: new Date().toISOString().substring(0, 10),
    thoiHanThanhToan: 30,
    phuongThucTT: "Chuyển khoản",
    rating: 4.0,
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.tenDonVi || !form.sdt) return toast.error("Vui lòng nhập Tên xưởng và SĐT");
    onSave(form);
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/70 backdrop-blur-md animate-fade-in" onClick={onClose}>
      <div className="w-full sm:w-[96%] sm:max-w-2xl sm:max-w-3xl rounded-t-3xl sm:rounded-3xl p-5 sm:p-7 min-h-[90vh] sm:min-h-0 max-h-[90vh] sm:max-h-[85vh] overflow-y-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl space-y-5" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-violet-500/10 text-violet-600 dark:text-violet-400 flex items-center justify-center font-bold">
              {mode === "add" ? <Plus className="w-6 h-6" /> : <Edit2 className="w-6 h-6" />}
            </div>
            <div>
              <h3 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white">
                {mode === "add" ? "Thêm Đối Tác Gia Công mới" : `Chỉnh sửa: ${dt?.tenDonVi}`}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">Xưởng Thêu, In, Giặt, May ngoài gia công cho MIMIN</p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 transition">
            <X className="w-6 h-6" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Avatar Upload Header */}
          <div className="flex flex-col sm:flex-row items-center gap-4 p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/80">
            <div className="relative group cursor-pointer">
              <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-full border-4 border-violet-500/30 shadow-md overflow-hidden bg-gradient-to-br from-violet-500 to-indigo-600 flex items-center justify-center text-white text-2xl font-bold">
                {form.avatar ? (
                  <img src={form.avatar} alt={form.tenDonVi} className="w-full h-full object-cover" />
                ) : (
                  <span>{form.tenDonVi ? form.tenDonVi.charAt(0).toUpperCase() : "GC"}</span>
                )}
              </div>
              <label className="absolute inset-0 rounded-full bg-black/40 flex items-center justify-center text-white opacity-0 group-hover:opacity-100 transition cursor-pointer">
                <span className="text-xs font-semibold">Tải Logo</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      const reader = new FileReader();
                      reader.onload = (ev) => setForm({ ...form, avatar: ev.target?.result as string });
                      reader.readAsDataURL(file);
                    }
                  }}
                />
              </label>
            </div>

            <div className="text-center sm:text-left space-y-1">
              <div className="text-sm font-semibold text-slate-900 dark:text-white">Logo / Ảnh Xưởng Gia Công</div>
              <div className="text-xs text-slate-500 dark:text-slate-400">Tải logo biển hiệu xưởng thêu/in hoặc ảnh đại diện chủ xưởng</div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">Mã đối tác *</label>
              <input required className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm font-semibold focus:ring-2 focus:ring-violet-500" value={form.ma} onChange={(e) => setForm({ ...form, ma: e.target.value })} />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">Tên Xưởng / Đơn vị gia công *</label>
              <input required className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm font-semibold focus:ring-2 focus:ring-violet-500" value={form.tenDonVi} onChange={(e) => setForm({ ...form, tenDonVi: e.target.value })} placeholder="VD: Xưởng Thêu Minh Tâm..." />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">Người đại diện liên hệ</label>
              <input className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm font-medium focus:ring-2 focus:ring-violet-500" value={form.nguoiLienHe} onChange={(e) => setForm({ ...form, nguoiLienHe: e.target.value })} placeholder="Họ tên chủ xưởng / quản lý..." />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">Loại gia công *</label>
              <select className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm font-semibold focus:ring-2 focus:ring-violet-500" value={form.chuyenMon} onChange={(e) => setForm({ ...form, chuyenMon: e.target.value })}>
                <option value="In">In</option>
                <option value="Thêu">Thêu</option>
                <option value="Wash">Wash (Giặt)</option>
                <option value="May">May</option>
                <option value="In-Thêu">In + Thêu</option>
                <option value="In-Thêu-May">In + Thêu + May</option>
                <option value="Wash-May">Wash + May</option>
                <option value="Khác">Khác</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">SĐT liên hệ *</label>
              <input required className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm font-semibold focus:ring-2 focus:ring-violet-500" value={form.sdt} onChange={(e) => setForm({ ...form, sdt: e.target.value })} placeholder="0901234567" />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">Email</label>
              <input type="email" className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm font-medium focus:ring-2 focus:ring-violet-500" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="xuonggiacong@example.com" />
            </div>
          </div>

          <div>
            <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">Địa chỉ xưởng gia công</label>
            <input className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm font-medium focus:ring-2 focus:ring-violet-500" value={form.diaChi} onChange={(e) => setForm({ ...form, diaChi: e.target.value })} placeholder="Địa chỉ xưởng gia công..." />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div>
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">Số tài khoản</label>
              <input className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm font-medium focus:ring-2 focus:ring-violet-500 font-mono" value={form.soTaiKhoan} onChange={(e) => setForm({ ...form, soTaiKhoan: e.target.value })} />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">Ngân hàng</label>
              <input className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm font-medium focus:ring-2 focus:ring-violet-500" value={form.nganHang} onChange={(e) => setForm({ ...form, nganHang: e.target.value })} placeholder="MB, Vietcombank..." />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">Mã số thuế</label>
              <input className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm font-medium focus:ring-2 focus:ring-violet-500 font-mono" value={form.maSoThue} onChange={(e) => setForm({ ...form, maSoThue: e.target.value })} />
            </div>
          </div>

          <div>
            <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">Ghi chú điều khoản xưởng</label>
            <textarea className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm font-medium focus:ring-2 focus:ring-violet-500 min-h-[70px]" value={form.ghiChu} onChange={(e) => setForm({ ...form, ghiChu: e.target.value })} placeholder="Ghi chú thêm về đơn giá thêu/in, thời gian giao trả hàng..." />
          </div>

          {/* === P0/P1 - 2026-08-07 - Cong no & Thanh toan === */}
          <div className="rounded-2xl border-2 border-rose-200 dark:border-rose-800/50 bg-rose-50/50 dark:bg-rose-950/20 p-4 space-y-3">
            <div className="flex items-center gap-2 pb-2 border-b border-rose-200 dark:border-rose-800/50">
              <Banknote className="w-4 h-4 text-rose-600" />
              <h4 className="text-sm font-bold text-rose-700 dark:text-rose-300">Công nợ gia công & Thanh toán</h4>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div>
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">Công nợ hiện tại (₫)</label>
                <input type="number" min="0" step="1000" className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm font-semibold focus:ring-2 focus:ring-rose-500" value={form.congNo || 0} onChange={(e) => setForm({ ...form, congNo: Number(e.target.value), conLai: Number(e.target.value) - (form.daThanhToan || 0) })} placeholder="0" />
              </div>
              <div>
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">Đã thanh toán (₫)</label>
                <input type="number" min="0" step="1000" className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm font-semibold focus:ring-2 focus:ring-rose-500" value={form.daThanhToan || 0} onChange={(e) => setForm({ ...form, daThanhToan: Number(e.target.value), conLai: (form.congNo || 0) - Number(e.target.value) })} placeholder="0" />
              </div>
              <div>
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">Còn lại (₫)</label>
                <div className={`w-full px-3.5 py-2.5 rounded-xl border bg-slate-50 dark:bg-slate-800/50 text-sm font-bold ${(form.conLai || 0) > 0 ? "text-rose-600" : "text-emerald-600"}`}>
                  {(form.conLai || 0).toLocaleString("vi-VN")} ₫
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">Hạn mức cho nợ (₫)</label>
                <input type="number" min="0" step="10000" className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm font-medium focus:ring-2 focus:ring-rose-500" value={form.hanMucNo || 0} onChange={(e) => setForm({ ...form, hanMucNo: Number(e.target.value) })} placeholder="VD: 50000000" />
                {(form.hanMucNo || 0) > 0 && (form.congNo || 0) > (form.hanMucNo || 0) && (
                  <p className="text-[10px] text-rose-600 mt-1 font-semibold">⚠️ Vượt hạn mức {(form.hanMucNo || 0).toLocaleString("vi-VN")} ₫</p>
                )}
              </div>
              <div>
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">Phương thức thanh toán</label>
                <select className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm font-medium focus:ring-2 focus:ring-rose-500" value={form.phuongThucTT || "Chuyển khoản"} onChange={(e) => setForm({ ...form, phuongThucTT: e.target.value })}>
                  <option value="Chuyển khoản">Chuyển khoản</option>
                  <option value="Tiền mặt">Tiền mặt</option>
                  <option value="Cả hai">Cả hai</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">Ngày bắt đầu hợp tác</label>
                <input type="date" className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm font-medium focus:ring-2 focus:ring-rose-500" value={form.ngayHopTac || ""} onChange={(e) => setForm({ ...form, ngayHopTac: e.target.value })} />
              </div>
              <div>
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">Thời hạn thanh toán (ngày)</label>
                <input type="number" min="0" max="180" className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm font-medium focus:ring-2 focus:ring-rose-500" value={form.thoiHanThanhToan || 30} onChange={(e) => setForm({ ...form, thoiHanThanhToan: Number(e.target.value) })} placeholder="30" />
              </div>
            </div>

            <div>
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">Đánh giá xưởng (1-5 ⭐)</label>
              <div className="flex items-center gap-1.5">
                {[1, 2, 3, 4, 5].map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setForm({ ...form, rating: s })}
                    className="p-1 hover:scale-110 transition"
                  >
                    <Star className={`w-6 h-6 ${s <= (form.rating || 0) ? "fill-amber-400 text-amber-400" : "text-slate-300"}`} />
                  </button>
                ))}
                <span className="ml-2 text-sm font-bold text-amber-600">{(form.rating || 0).toFixed(1)}/5</span>
              </div>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-col-reverse sm:flex-row gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="w-full sm:w-1/3 py-3.5 rounded-2xl font-bold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 transition"
            >
              Hủy
            </button>
            <button
              type="submit"
              className="w-full sm:w-2/3 py-3.5 rounded-2xl font-bold bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-700 hover:to-indigo-700 text-white shadow-lg shadow-violet-500/25 transition flex items-center justify-center gap-2 text-base"
            >
              {mode === "add" ? <Plus className="w-5 h-5" /> : <Edit2 className="w-5 h-5" />}
              {mode === "add" ? "Thêm Đối Tác mới" : "Lưu thay đổi"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function DoiTacDetail({ dt, onClose, onEdit, onDelete }: { dt: DoiTacGiaCong; onClose: () => void; onEdit?: (dt: DoiTacGiaCong) => void; onDelete?: (dt: DoiTacGiaCong) => void }) {
  return (
    <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/70 backdrop-blur-md animate-fade-in" onClick={onClose}>
      <div className="w-full sm:w-[96%] sm:max-w-2xl rounded-t-3xl sm:rounded-3xl p-6 min-h-[85vh] sm:min-h-0 max-h-[97vh] sm:max-h-[90vh] overflow-y-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-4 pb-3 border-b" style={{ borderColor: "var(--border)" }}>
          <div>
            <div className="text-xs font-mono text-brand-600">{dt.ma}</div>
            <h3 className="text-lg font-bold">{dt.tenDonVi}</h3>
            <p className="text-sm text-slate-500 mt-0.5">Người liên hệ: <b className="text-slate-700">{dt.nguoiLienHe}</b></p>
          </div>
          <div className="flex items-center gap-2">
            {onEdit && (
              <button onClick={() => onEdit(dt)} className="p-2 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-lg transition-colors">
                <Edit2 className="w-4 h-4" />
              </button>
            )}
            {onDelete && (
              <button onClick={() => onDelete(dt)} className="p-2 bg-rose-50 hover:bg-rose-100 text-rose-600 rounded-lg transition-colors">
                <Trash2 className="w-4 h-4" />
              </button>
            )}
            <button onClick={onClose} className="p-2 hover:bg-slate-100 rounded-lg transition-colors"><X className="w-5 h-5" /></button>
          </div>
        </div>

        <div className="space-y-3 text-sm">
          <Section title="Phân loại">
            <Field icon={Briefcase} label="Loại hình" value={dt.chuyenMon} />
            <Field icon={Users} label="Loại đối tượng" value="Đối tác gia công" />
            <Field icon={Shield} label="Trạng thái" value={dt.trangThai === "dang_hop_tac" ? "Đang hợp tác" : "Ngừng hợp tác"}
              valueClass={dt.trangThai === "dang_hop_tac" ? "text-emerald-600" : "text-rose-600"} />
          </Section>

          <Section title="Liên hệ">
            <Field icon={Phone} label="SĐT" value={dt.sdt || "—"} mono />
            <Field icon={MapPin} label="Địa chỉ" value={dt.diaChi || "—"} />
            <Field icon={FileText} label="Email" value={dt.email || "—"} />
          </Section>

          <Section title="Tài chính">
            <Field icon={CreditCard} label="Số tài khoản" value={dt.soTaiKhoan || "—"} mono />
            <Field icon={Banknote} label="Ngân hàng" value={dt.nganHang || "—"} />
            <Field icon={Hash} label="Mã số thuế" value={dt.maSoThue || "—"} mono />
          </Section>

          {/* === P0/P1 - 2026-08-07 - Cong no gia cong === */}
          <Section title="💰 Công nợ gia công">
            <Field icon={Banknote} label="Công nợ hiện tại" value={`${(dt.congNo || 0).toLocaleString("vi-VN")} ₫`} mono valueClass={dt.congNo && dt.congNo > 0 ? "text-rose-600 font-bold" : "text-slate-600"} />
            <Field icon={CheckCircle2} label="Đã thanh toán" value={`${(dt.daThanhToan || 0).toLocaleString("vi-VN")} ₫`} mono valueClass="text-emerald-600" />
            <Field icon={AlertTriangle} label="Còn lại" value={`${(dt.conLai ?? ((dt.congNo || 0) - (dt.daThanhToan || 0))).toLocaleString("vi-VN")} ₫`} mono valueClass={(dt.conLai || 0) > 0 ? "text-rose-700 font-extrabold" : "text-emerald-600 font-bold"} />
            {dt.hanMucNo !== undefined && dt.hanMucNo > 0 && (
              <Field icon={Shield} label="Hạn mức cho nợ" value={`${dt.hanMucNo.toLocaleString("vi-VN")} ₫`} mono valueClass={(dt.congNo || 0) > dt.hanMucNo ? "text-rose-600 font-bold" : "text-slate-700"} />
            )}
            {dt.phuongThucTT && <Field icon={CreditCard} label="Phương thức TT" value={dt.phuongThucTT} />}
            {dt.thoiHanThanhToan !== undefined && <Field icon={FileText} label="Thời hạn thanh toán" value={`${dt.thoiHanThanhToan} ngày`} />}
            {dt.ngayHopTac && <Field icon={FileText} label="Bắt đầu hợp tác" value={dt.ngayHopTac} />}
            {dt.rating !== undefined && (
              <div className="flex items-center gap-2 pl-2">
                <span className="text-[10px] text-slate-500">Đánh giá:</span>
                <div className="flex items-center gap-0.5">
                  {[1, 2, 3, 4, 5].map((s) => (
                    <Star key={s} className={`w-3.5 h-3.5 ${s <= Math.round(dt.rating || 0) ? "fill-amber-400 text-amber-400" : "text-slate-300"}`} />
                  ))}
                </div>
                <span className="text-sm font-bold text-amber-600">{(dt.rating || 0).toFixed(1)}/5</span>
              </div>
            )}
          </Section>

          {dt.cccd && (
            <Section title="Giấy tờ tùy thân">
              <Field icon={Shield} label="CCCD" value={dt.cccd} mono />
              {dt.cccdNgayCap && <Field icon={FileText} label="Ngày cấp" value={dt.cccdNgayCap} />}
            </Section>
          )}

          {dt.ghiChu && (
            <div className="bg-slate-50 rounded-lg p-3 text-xs text-slate-600">
              <b>Ghi chú:</b> {dt.ghiChu}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <div className="text-xs font-bold text-slate-500 uppercase tracking-wide">{title}</div>
      <div className="space-y-1.5 pl-1 border-l-2 border-slate-200">{children}</div>
    </div>
  );
}

function Field({ icon: Icon, label, value, mono, valueClass }: { icon: any; label: string; value: string; mono?: boolean; valueClass?: string }) {
  return (
    <div className="flex items-start gap-2 text-sm pl-2">
      <Icon className="w-3.5 h-3.5 text-slate-400 mt-1 flex-shrink-0" />
      <div className="flex-1 min-w-0">
        <div className="text-[10px] text-slate-500">{label}</div>
        <div className={`${mono ? "font-mono" : ""} ${valueClass || "text-slate-800"}`}>{value}</div>
      </div>
    </div>
  );
}
